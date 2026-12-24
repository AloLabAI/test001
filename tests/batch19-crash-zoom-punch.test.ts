import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  auditMediaFrameMaxPush,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  deriveStructuralSfxCues,
  emitARollCameraScript,
  lintStoryboard,
  recommendMediaCameraMode,
} from '@studio/compiler';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

function makePngBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(32);
  // 8-byte PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR length + type
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function createMiniDom() {
  class FakeClassList {
    el: FakeEl;
    constructor(el: FakeEl) {
      this.el = el;
    }
    private tokens(): string[] {
      return this.el.className.split(/\s+/).filter(Boolean);
    }
    toggle(cls: string, force?: boolean): boolean {
      const set = new Set(this.tokens());
      const next = force === undefined ? !set.has(cls) : Boolean(force);
      if (next) set.add(cls);
      else set.delete(cls);
      this.el.className = Array.from(set).join(' ');
      return next;
    }
    add(cls: string) {
      this.toggle(cls, true);
    }
    remove(cls: string) {
      this.toggle(cls, false);
    }
  }

  class FakeEl {
    nodeType = 1;
    tagName: string;
    id = '';
    className = '';
    textContent = '';
    src = '';
    alt = '';
    videoWidth = 1920;
    videoHeight = 1080;
    attrs: Record<string, string> = {};
    style: Record<string, any> = {
      setProperty(k: string, v: string) {
        this[k] = v;
      },
    };
    children: FakeEl[] = [];
    parentElement: FakeEl | null = null;
    classList: FakeClassList;

    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
      this.classList = new FakeClassList(this);
    }
    appendChild(child: FakeEl) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    setAttribute(k: string, v: string) {
      if (k === 'class') this.className = String(v);
      else if (k === 'id') this.id = String(v);
      else if (k === 'src') {
        this.src = String(v);
        this.attrs[k] = String(v);
      } else this.attrs[k] = String(v);
    }
    getAttribute(k: string) {
      if (k === 'class') return this.className;
      if (k === 'id') return this.id;
      return this.attrs[k] ?? null;
    }
    querySelector(sel: string): FakeEl | null {
      const wantTag = sel.toUpperCase();
      for (const c of this.children) {
        if (sel.startsWith('.')) {
          if (c.className.split(/\s+/).includes(sel.slice(1))) return c;
        } else if (c.tagName === wantTag) {
          return c;
        }
        const deep = c.querySelector(sel);
        if (deep) return deep;
      }
      return null;
    }
    querySelectorAll(sel: string): FakeEl[] {
      const out: FakeEl[] = [];
      const walk = (n: FakeEl) => {
        for (const c of n.children) {
          if (sel.startsWith('.')) {
            if (c.className.split(/\s+/).includes(sel.slice(1))) out.push(c);
          } else if (c.tagName === sel.toUpperCase()) {
            out.push(c);
          }
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    addEventListener() {}
  }

  const body = new FakeEl('body');
  const byId = new Map<string, FakeEl>();

  function findById(node: FakeEl, id: string): FakeEl | null {
    if (node.id === id) return node;
    for (const c of node.children) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  }

  const document = {
    body,
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    getElementById: (id: string) => byId.get(id) ?? findById(body, id),
    querySelectorAll: () => [],
  };

  function snap(node: FakeEl): any {
    const cleanStyle: Record<string, string> = {};
    for (const [k, v] of Object.entries(node.style)) {
      if (typeof v === 'string' && v !== '' && k !== 'setProperty') cleanStyle[k] = v;
    }
    return {
      tag: node.tagName,
      cls: node.className,
      txt: node.textContent,
      attrs: { ...node.attrs },
      style: cleanStyle,
      children: node.children.map(snap),
    };
  }

  return { FakeEl, document, byId, snap };
}

function parseScaleFromTransform(tf: string | undefined): number {
  const m = /scale\(\s*([0-9.]+)/.exec(tf || '');
  return m ? Number(m[1]) : 1;
}

test('Batch 19-1: media-crash-zoom (rebound & slam, 16:9 & 9:16) is token-pure, zero-blur at rest/slam, and backward-seek deterministic', () => {
  const cssPath = path.join(STUDIO_ROOT, 'ui-lib/components/media-crash-zoom.css');
  const cssSrc = fs.readFileSync(cssPath, 'utf8');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(cssSrc), 'media-crash-zoom.css must not hardcode #hex colors');
  assert.ok(!/\brgba?\s*\(|\bhsla?\s*\(/i.test(cssSrc), 'media-crash-zoom.css must not hardcode rgb()/rgba()/hsl()');
  assert.ok(!/@keyframes\b/.test(cssSrc), 'media-crash-zoom.css must not define @keyframes');

  const kfTimelineSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
  const kfSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/kf.js'), 'utf8');
  const compSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/components/media-crash-zoom.js'), 'utf8');

  const { FakeEl, document, snap } = createMiniDom();
  const sandbox: any = {
    window: {} as any,
    document,
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    isFinite,
    parseFloat,
    parseInt,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfTimelineSrc, sandbox);
  vm.runInContext(kfSrc, sandbox);
  vm.runInContext(compSrc, sandbox);

  const KFTl = sandbox.window.KFTimeline;
  const KF = sandbox.window.KF;
  assert.equal(typeof KF['media-crash-zoom'], 'function');

  // 1. Rebound mode (16:9 + 9:16)
  for (const ratio of ['16:9', '9:16'] as const) {
    const mount = new FakeEl('div');
    const tl = KFTl.timeline({ paused: true });
    KF['media-crash-zoom']({
      id: ratio === '16:9' ? 'cz-rebound-w' : 'cz-rebound-v',
      variant: 'rebound',
      mount,
      tl,
      at: 0,
      dur: 4.0,
      ratio,
      props: {
        media: 'assets/projects.png',
        target: { x: 42, y: 48, w: 30, h: 28, radius: 10, label: 'Efficient Models', tag: 'FOCUS' },
        scale: 2.34,
        pushAt: 1.0,
        pushDur: 0.2,
        overshoot: 0.06,
        sideReadout: {
          side: 'right',
          kicker: 'IN FOCUS',
          metric: '-41%',
          headline: '推理成本直降',
          sub: '按请求智能路由',
        },
      },
    });

    const camera = mount.querySelector('.kf-media-crash-zoom-camera')!;
    const sheet = mount.querySelector('.kf-media-crash-zoom-sheet')!;
    const readout = mount.querySelector('.kf-media-crash-zoom-readout')!;
    assert.ok(camera && sheet && readout, `media-crash-zoom DOM nodes should mount cleanly for ${ratio}`);

    // Overview pre-hold: zoom < 1, zero blur
    tl.seek(0.4, false);
    assert.ok(parseScaleFromTransform(camera.style.transform) < 1.0, 'overview should stay wide before pushAt');
    assert.equal(sheet.style.filter || '', '', 'overview must have zero motion blur');

    // Mid-push (1.14s inside [1.0, 1.2)): motion blur active, zoom accelerating
    tl.seek(1.14, false);
    assert.ok(
      String(sheet.style.filter || '').includes('url(#kf-media-crash-zoom-'),
      `expected velocity motion blur during 6f push (${ratio}), got "${sheet.style.filter}"`,
    );

    // Hit frame (1.20s): peak overshoot ~ 2.34 * 1.06 = 2.4804, strictly ZERO blur!
    tl.seek(1.2, false);
    const hitScale = parseScaleFromTransform(camera.style.transform);
    assert.ok(hitScale > 2.44 && hitScale < 2.52, `rebound hit peak should overshoot ~2.48x, got ${hitScale}`);
    assert.equal(sheet.style.filter || '', '', 'hit frame must immediately clear motion blur');

    // Settled hold (2.6s): rebounds back near 2.34x, readout visible, strictly ZERO blur
    tl.seek(2.6, false);
    const settledScale = parseScaleFromTransform(camera.style.transform);
    assert.ok(settledScale >= 2.33 && settledScale <= 2.39, `rebound should settle near 2.34x, got ${settledScale}`);
    assert.equal(sheet.style.filter || '', '', 'settled frame must have zero motion blur');
    assert.ok(Number(readout.style.opacity) > 0.9, 'sideReadout should be visible after shift');

    // Bit-exact backward seek check
    const snapMid1 = JSON.stringify(snap(mount));
    tl.seek(4.0, false);
    tl.seek(0.0, false);
    tl.seek(1.14, false);
    tl.seek(2.6, false);
    const snapMid2 = JSON.stringify(snap(mount));
    assert.equal(snapMid2, snapMid1, `media-crash-zoom rebound (${ratio}) backward seek must be bit-exact`);
  }

  // 2. Slam mode (scanHops + hiresSrc + clear shake + shockwaves + zero rebound)
  {
    const mount = new FakeEl('div');
    const tl = KFTl.timeline({ paused: true });
    KF['media-crash-zoom']({
      id: 'cz-slam',
      variant: 'slam',
      mount,
      tl,
      at: 0,
      dur: 4.0,
      ratio: '16:9',
      props: {
        media: 'assets/projects.png',
        target: { x: 35, y: 40, w: 30, h: 30, radius: 8, label: '核心模块', tag: 'P0' },
        hiresSrc: 'assets/card4-hires.png',
        scale: 2.35,
        pushAt: 1.0,
        pushDur: 0.2,
        shakePx: 14,
        scanHops: [
          { x: 10, y: 12, w: 24, h: 20, tag: '01' },
          { x: 64, y: 18, w: 24, h: 20, tag: '05' },
        ],
      },
    });

    const camera = mount.querySelector('.kf-media-crash-zoom-camera')!;
    const sheet = mount.querySelector('.kf-media-crash-zoom-sheet')!;
    const shakeWrap = mount.querySelector('.kf-media-crash-zoom-shake')!;
    const hiresImg = mount.querySelector('.kf-media-crash-zoom-hires');
    const shockwaves = mount.querySelectorAll('.kf-media-crash-zoom-shockwave');
    assert.ok(hiresImg && hiresImg.src === 'assets/card4-hires.png', 'hiresSrc texture overlay must mount');
    assert.equal(shockwaves.length, 2, 'slam mode must create 2 shockwave rings');

    // Mid-push blur active
    tl.seek(1.15, false);
    assert.ok(String(sheet.style.filter || '').includes('url(#kf-media-crash-zoom-'), 'slam push must blur during 6f travel');

    // Slam impact (1.20s): exact targetScale (zero overshoot!), crisp shake active, ZERO blur!
    tl.seek(1.2, false);
    const slamScale = parseScaleFromTransform(camera.style.transform);
    assert.ok(Math.abs(slamScale - 2.35) < 0.005, `slam must stop cleanly at 2.35x without rebound, got ${slamScale}`);
    assert.equal(sheet.style.filter || '', '', 'slam shake must remain razor sharp with zero motion blur');
    assert.ok(
      String(shakeWrap.style.transform || '').includes('translate('),
      `slam impact must shake screen, got "${shakeWrap.style.transform}"`,
    );

    // After shake decay (1.85s): dead stop, zero shake, zero blur
    tl.seek(1.85, false);
    assert.equal(shakeWrap.style.transform || '', '', 'slam shake must decay to dead stop');
    assert.equal(sheet.style.filter || '', '', 'slam settled frame must have zero blur');

    const s1 = JSON.stringify(snap(mount));
    tl.seek(3.9, false);
    tl.seek(0.0, false);
    tl.seek(1.2, false);
    tl.seek(1.85, false);
    const s2 = JSON.stringify(snap(mount));
    assert.equal(s2, s1, 'media-crash-zoom slam backward seek must be bit-exact');
  }
});

test('Batch 19-2: A-roll cameraMove crash-zoom-punch & MIT HyperFrames compile work end-to-end with zero black edges and zero GSAP', () => {
  // Part A: Run A-roll camera script directly in VM to verify exact crash-zoom scale, blur window, & zero-black-edge clamping
  const kfTimelineSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
  const arollSrc = emitARollCameraScript();
  const { FakeEl, document, byId } = createMiniDom();

  const box = new FakeEl('div');
  box.id = 'aroll-camera';
  const video = new FakeEl('video');
  video.id = 'a-roll-master';
  byId.set('aroll-camera', box);
  byId.set('a-roll-master', video);

  const sandbox: any = {
    window: {} as any,
    document,
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    isFinite,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfTimelineSrc, sandbox);
  vm.runInContext(arollSrc, sandbox);

  const tl = sandbox.window.KFTimeline.timeline({ paused: true });
  const schedule = [
    {
      segmentId: 'seg-01',
      startSec: 0,
      endSec: 3.0,
      transitionIn: 'hard-cut',
      cameraMove: 'crash-zoom-punch',
      rect: {
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        radiusPx: 0,
        scale: 1,
        visible: true,
        featherLeftPct: 0,
        featherRightPct: 0,
        featherTopPct: 0,
        featherBottomPct: 0,
      },
    },
  ];
  sandbox.setupARollCamera(tl, 3.0, schedule, { x: 0.62, y: 0.35 });

  tl.seek(0, false);
  assert.ok(Math.abs(parseScaleFromTransform(video.style.transform) - 1.0) < 0.002);
  assert.equal(video.style.filter || '', '');

  tl.seek(0.14, false);
  const midSc = parseScaleFromTransform(video.style.transform);
  assert.ok(midSc > 1.04 && midSc < 1.24, `expected mid-push scale between 1.04 and 1.24, got ${midSc}`);
  assert.ok(String(video.style.filter || '').includes('blur('), 'expected brief motion blur during 6f A-roll push');

  tl.seek(0.2, false);
  const peakSc = parseScaleFromTransform(video.style.transform);
  assert.ok(Math.abs(peakSc - 1.24) < 0.004, `expected A-roll hit peak ~1.24x, got ${peakSc}`);
  assert.equal(video.style.filter || '', '', 'A-roll hit frame must clear motion blur immediately');

  tl.seek(1.2, false);
  const restSc = parseScaleFromTransform(video.style.transform);
  assert.ok(Math.abs(restSc - 1.18) < 0.004, `expected A-roll settled scale ~1.18x, got ${restSc}`);
  assert.equal(video.style.filter || '', '');

  // Backward seek exactness
  const tfAtRest = video.style.transform;
  tl.seek(2.9, false);
  tl.seek(0, false);
  tl.seek(0.2, false);
  tl.seek(1.2, false);
  assert.equal(video.style.transform, tfAtRest, 'A-roll crash-zoom-punch backward seek must be bit-exact');

  // Part B: Full compile pipeline in MIT mode (A-roll cameraMove + slot enterEffect + media-frame crashZoom)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b19-cz-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'page.png'), makePngBuffer(3840, 2160));

    const project = ProjectConfigSchema.parse({
      projectId: 'b19-cz',
      title: 'Batch 19 Crash Zoom Punch',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'espresso-amber',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 10,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'b19-cz',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 10,
      cues: [
        { index: 1, startSec: 0, endSec: 3, text: '先看真人强观点急推爆点' },
        { index: 2, startSec: 3, endSec: 6.5, text: '盯紧这个核心模块，一拍急推看清楚' },
        { index: 3, startSec: 6.5, endSec: 10, text: '最后一张卡片撞停砸入收尾' },
      ],
    });
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b19-cz',
      title: 'Batch 19 Crash Zoom Punch',
      aspectRatio: '16:9',
      durationSec: 10,
      approvedByUser: true,
      directorNotes: ['验证 crash-zoom-punch 跨层全链路编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 3,
          transcriptExcerpt: '先看真人强观点急推爆点',
          visualSubject: '真人急推断言',
          speakerLayout: 'full-center',
          layoutRationale: '开场爆点',
          cameraMove: 'crash-zoom-punch',
          transitionIn: 'hard-cut',
          bRoll: { mode: 'none', props: {}, motionRationale: '纯真人 6f 急推' },
        },
        {
          id: 'seg-02',
          startSec: 3,
          endSec: 6.5,
          transcriptExcerpt: '盯紧这个核心模块，一拍急推看清楚',
          visualSubject: '产品界面急推点名',
          speakerLayout: 'pip-canvas',
          layoutRationale: '全出血演示窗',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'media-crash-zoom',
            variant: 'rebound',
            props: {
              media: 'assets/page.png',
              target: { x: 40, y: 35, w: 32, h: 28, label: '路由引擎', tag: 'P0' },
              scale: 2.35,
            },
            motionRationale: '真实界面全景 6f 急推到目标模块',
          },
        },
        {
          id: 'seg-03',
          startSec: 6.5,
          endSec: 10,
          transcriptExcerpt: '最后一张卡片撞停砸入收尾',
          visualSubject: '要点卡撞停砸入',
          speakerLayout: 'pip-corner',
          layoutRationale: '居中强调卡',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'brace-expand',
            enterEffect: 'crash-zoom-punch',
            exitEffect: 'crash-zoom-punch',
            props: {
              crashLanding: 'slam',
              kicker: 'KEY TAKEAWAY',
              word: '核心结论',
              subtitle: '一拍锁定重点',
            },
            motionRationale: '槽位级 crash-zoom-punch 撞停砸入',
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript, projectDir: tmpDir });
    const res = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });

    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const compCss = fs.readFileSync(path.join(res.outDir, 'ui-lib', 'components', 'media-crash-zoom.css'), 'utf8');
    assert.ok(stageJs.includes('crashZoomMoveScale'), 'stage.js must include A-roll crashZoomMoveScale');
    assert.ok(stageJs.includes('attachCrashZoomPunch'), 'stage.js must include slot attachCrashZoomPunch');
    assert.ok(html.includes('ui-lib/components/media-crash-zoom.js'), 'index.html must include media-crash-zoom.js');
    assert.ok(compCss.includes('.kf-media-crash-zoom'), 'media-crash-zoom.css must include tokenized styles');
    assert.ok(!html.includes('gsap.min.js'), 'compiled MIT output must remain zero-GSAP');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 19-3: maxPush audit, overuse lint, SFX auto-derivation, semantic recommender & Skill docs are wired', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b19-lint-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'lowres.png'), makePngBuffer(640, 360));
    fs.writeFileSync(path.join(tmpDir, 'assets', 'card-hires.png'), makePngBuffer(2400, 1600));

    const makeSeg = (
      id: string,
      startSec: number,
      endSec: number,
      componentId: 'media-crash-zoom' | 'media-stage',
      props: Record<string, unknown>,
      variant?: string,
      cameraMove: 'static' | 'crash-zoom-punch' = 'static',
    ) => ({
      id,
      startSec,
      endSec,
      transcriptExcerpt: '看这个模块',
      visualSubject: '重点模块',
      speakerLayout: 'pip-canvas' as const,
      layoutRationale: '测试',
      cameraMove,
      transitionIn: 'hard-cut' as const,
      bRoll: {
        mode: 'library' as const,
        componentId,
        ...(variant ? { variant } : {}),
        props,
        motionRationale: '急推测试',
      },
    });

    // 1. maxPush warning on lowres base without hiresSrc; cleared once hiresSrc is supplied
    const sbLow = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b19-mp',
      title: 'maxPush Check',
      aspectRatio: '16:9',
      durationSec: 4,
      approvedByUser: true,
      directorNotes: ['检查 media-crash-zoom 清晰度'],
      segments: [
        makeSeg('seg-01', 0, 4, 'media-crash-zoom', {
          media: 'assets/lowres.png',
          target: { x: 30, y: 30, w: 30, h: 30 },
          scale: 2.4,
        }, 'rebound'),
      ],
    });
    const lowWarns = auditMediaFrameMaxPush(tmpDir, sbLow);
    assert.ok(lowWarns.length >= 1 && lowWarns[0]!.message.includes('hiresSrc'), 'expected maxPush warning with hiresSrc hint');

    const sbHi = StoryboardSchema.parse({
      ...sbLow,
      segments: [
        makeSeg('seg-01', 0, 4, 'media-crash-zoom', {
          media: 'assets/lowres.png',
          target: { x: 30, y: 30, w: 30, h: 30 },
          hiresSrc: 'assets/card-hires.png',
          scale: 2.4,
        }, 'slam'),
      ],
    });
    const hiWarns = auditMediaFrameMaxPush(tmpDir, sbHi);
    assert.equal(hiWarns.length, 0, 'supplying high-res hiresSrc should satisfy maxPush clarity audit');

    // 2. Storyboard overuse lint (> 2 crash zooms triggers warning)
    const sbOver = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b19-over',
      title: 'Overuse Check',
      aspectRatio: '16:9',
      durationSec: 12,
      approvedByUser: false,
      directorNotes: ['检查单期急推次数节制'],
      segments: [
        makeSeg('seg-01', 0, 4, 'media-crash-zoom', { media: 'assets/lowres.png' }, 'rebound'),
        makeSeg('seg-02', 4, 8, 'media-crash-zoom', { media: 'assets/lowres.png' }, 'slam'),
        makeSeg('seg-03', 8, 12, 'media-stage', { media: 'assets/lowres.png' }, 'clean', 'crash-zoom-punch'),
      ],
    });
    const lintReport = lintStoryboard(sbOver, { projectDir: tmpDir });
    assert.ok(
      lintReport.warnings.some((w) => w.kind === 'crash-zoom-overuse'),
      'expected crash-zoom-overuse warning when > 2 crash zooms are used in one episode',
    );

    // 3. SFX auto-derivation aligns whoosh + impact to media-crash-zoom hitAt
    const sfxCues = deriveStructuralSfxCues(sbHi);
    assert.ok(sfxCues.some((c) => c.cat === 'whoosh' && c.note?.includes('crash-zoom')), 'expected media-crash-zoom whoosh cue');
    assert.ok(sfxCues.some((c) => c.cat === 'impact' && c.note?.includes('撞停震屏')), 'expected media-crash-zoom slam impact cue');

    // 4. Semantic recommender surfaces media-crash-zoom on emphatic callout copy
    const camRec = recommendMediaCameraMode('大家盯紧这个核心模块，一拍急推看清楚数据变化', ['evidence-ui'], true);
    assert.equal(camRec?.mode, 'media-crash-zoom');

    // 5. Skill knowledge layer & license attribution
    const camDoc = fs.readFileSync(
      path.join(STUDIO_ROOT, '.agents/skills/talking-head-editor/references/camera-and-transitions.md'),
      'utf8',
    );
    const selDoc = fs.readFileSync(
      path.join(STUDIO_ROOT, '.agents/skills/talking-head-editor/references/component-selection-policy.md'),
      'utf8',
    );
    const routeDoc = fs.readFileSync(
      path.join(STUDIO_ROOT, '.agents/skills/talking-head-editor/references/rhetoric-routing.md'),
      'utf8',
    );
    const licDoc = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/THIRD-PARTY-LICENSES.md'), 'utf8');
    assert.ok(camDoc.includes('crash-zoom-punch'), 'camera-and-transitions.md must document crash-zoom-punch');
    assert.ok(selDoc.includes('media-crash-zoom'), 'component-selection-policy.md must document media-crash-zoom');
    assert.ok(routeDoc.includes('media-crash-zoom') && routeDoc.includes('crash-zoom-punch'), 'rhetoric-routing.md must route media-crash-zoom & crash-zoom-punch');
    assert.ok(licDoc.includes('crash-zoom-punch'), 'THIRD-PARTY-LICENSES.md must attribute crash-zoom-punch');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
