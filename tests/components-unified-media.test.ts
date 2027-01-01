import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  extractClipMediaRefs,
  getComponentMediaPolicy,
  inspectCatalogItems,
  lintStoryboard,
  MEDIA_OPTIONAL_COMPONENTS,
  MEDIA_REQUIRED_COMPONENTS,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function createDomSandbox(extraGlobals: Record<string, unknown> = {}) {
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
    contains(cls: string) {
      return this.tokens().includes(cls);
    }
  }

  class FakeEl {
    nodeType = 1;
    tagName: string;
    id = '';
    className = '';
    hidden = false;
    textContent = '';
    src = '';
    alt = '';
    muted = false;
    playsInline = false;
    preload = '';
    readyState = 2;
    duration = 10;
    currentTime = 0;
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
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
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
      for (const c of this.children) {
        if (sel.startsWith('.')) {
          if (c.className.split(/\s+/).includes(sel.slice(1))) return c;
        } else if (c.tagName === sel.toUpperCase()) {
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

  const document = {
    body: new FakeEl('body'),
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    createTextNode: (t: string) => {
      const n = new FakeEl('#text');
      n.textContent = String(t);
      return n;
    },
    getElementById: () => null,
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
      hidden: node.hidden,
      txt: node.textContent,
      src: node.src,
      attrs: { ...node.attrs },
      style: cleanStyle,
      children: node.children.map(snap),
    };
  }

  const sandbox: Record<string, any> = {
    window: {},
    document,
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Map,
    Set,
    RegExp,
    JSON,
    Error,
    isFinite,
    parseFloat,
    parseInt,
    ...extraGlobals,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const load = (rel: string) => {
    vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, rel), 'utf8'), sandbox, { filename: rel });
  };
  load('packages/runtime/kf-timeline.js');
  load('ui-lib/kf.js');

  return { sandbox, FakeEl, snap, load };
}

test('Batch 26-1: 4 unified media-* components enforce token purity, metadata contract, auto-bleed on fullscreen/world-backdrop, and schema rejects legacy mode:media-frame', () => {
  const { sandbox, load } = createDomSandbox();
  const requiredIds = Array.from(MEDIA_REQUIRED_COMPONENTS).sort();
  assert.deepEqual(requiredIds, ['media-crash-zoom', 'media-grid-hero', 'media-live-bento', 'media-stage']);

  for (const id of requiredIds) {
    const css = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib', 'components', `${id}.css`), 'utf8');
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), `${id}.css must not hardcode #hex colors`);
    assert.ok(!/\brgba?\s*\(|\bhsla?\s*\(/i.test(css), `${id}.css must not hardcode rgb()/hsl()`);
    assert.ok(!/@keyframes\b/.test(css), `${id}.css must not define @keyframes`);

    load(`ui-lib/components/${id}.js`);
    const info = sandbox.KF.info(id);
    assert.ok(info, `${id} must register via KF.define`);
    assert.equal(info.mediaPolicy, 'required');
    assert.ok(Array.isArray(info.mediaSlots) && info.mediaSlots.length > 0);
    assert.ok(Array.isArray(info.capabilities) && info.capabilities.includes('video-sync'));
    assert.equal(getComponentMediaPolicy(id), 'required');
  }

  // Schema strictly rejects legacy mode: "media-frame" in Storyboard & Timeline
  assert.throws(() =>
    StoryboardSchema.parse({
      version: '1.0',
      projectId: 'legacy-reject',
      title: 'Legacy Reject',
      aspectRatio: '16:9',
      durationSec: 4,
      directorNotes: ['test'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: '旧模式',
          visualSubject: '旧模式',
          speakerLayout: 'pip-canvas',
          layoutRationale: 'test',
          bRoll: { mode: 'media-frame', props: { mediaSrc: 'assets/a.png' }, motionRationale: 'legacy' },
        },
      ],
    }),
  );
  assert.throws(() =>
    TimelineSchema.parse({
      version: '1.0',
      projectId: 'legacy-tl',
      title: 'Legacy TL',
      aspectRatio: '16:9',
      width: 1920,
      height: 1080,
      fps: 30,
      durationSec: 4,
      aRoll: { src: 'assets/a-roll.mp4', segments: [] },
      bRollTrack: [
        {
          id: 'c1',
          segmentId: 'seg-01',
          mode: 'media-frame',
          componentId: 'media-frame',
          startSec: 0,
          endSec: 4,
          animateDurSec: 3.5,
          slotPlacement: 'primary',
        },
      ],
      subtitleTrack: [],
    }),
  );

  // Compiler auto-injects frame: "bleed" for fullscreen / world-backdrop media-* while preserving card default on split-primary
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b26-bleed-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'shot.png'), 'stub');

    const project = ProjectConfigSchema.parse({
      projectId: 'b26-bleed',
      title: 'Auto Bleed & Focal Handoff',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 8,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'b26-bleed',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 8,
      cues: [
        { index: 1, startSec: 0, endSec: 4, text: '全屏自动脱框并从焦点框推穿下镜' },
        { index: 2, startSec: 4, endSec: 8, text: '分屏保持卡片外壳' },
      ],
    });
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b26-bleed',
      title: 'Auto Bleed & Focal Handoff',
      aspectRatio: '16:9',
      durationSec: 8,
      approvedByUser: true,
      directorNotes: ['验证自动 bleed 与 focus 自动焦点传递'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: '全屏自动脱框并从焦点框推穿下镜',
          visualSubject: '全屏截图焦点推穿',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全屏演示',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            slotPlacement: 'fullscreen',
            props: {
              media: 'assets/shot.png',
              focus: { x: 40, y: 30, w: 30, h: 25, scale: 1.5, tag: '01', label: '核心区' },
            },
            sharedTransition: { mode: 'zoom-into-target', durSec: 0.48 },
            motionRationale: '验证省略 targetRect 自动继承 media-stage.focus',
          },
        },
        {
          id: 'seg-02',
          startSec: 4,
          endSec: 8,
          transcriptExcerpt: '分屏保持卡片外壳',
          visualSubject: '分屏卡片',
          speakerLayout: 'split-primary',
          layoutRationale: '左人右图',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            props: { media: 'assets/shot.png', sourceTag: 'DEMO' },
            motionRationale: '分屏默认 card 外壳',
          },
        },
      ],
    });

    const tl = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    const res = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline: tl,
      buildProxies: false,
    });
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const match = stageJs.match(/var STAGE_DATA = (\{[\s\S]*?\n\});/);
    assert.ok(match);
    const stageData = JSON.parse(match[1]!);
    const clip1 = stageData.clips.find((c: { segmentId: string }) => c.segmentId === 'seg-01');
    const clip2 = stageData.clips.find((c: { segmentId: string }) => c.segmentId === 'seg-02');

    assert.equal(clip1.props.frame, 'bleed', 'fullscreen media-stage must auto-inject frame:"bleed"');
    assert.equal(clip2.props.frame, undefined, 'split-primary media-stage must keep default card frame');
    assert.deepEqual(clip1.sharedTransition.targetRect, { x: 40, y: 30, w: 30, h: 25 }, 'omitted targetRect must infer from media-stage.focus');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 26-2: media-stage 3-layer shell clips camera-space focus (clampToViewport) & all 4 mark types inside .camera with bit-exact seek', () => {
  const { sandbox, FakeEl, snap, load } = createDomSandbox();
  load('ui-lib/components/media-stage.js');

  const css = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib', 'components', 'media-stage.css'), 'utf8');
  assert.match(css, /\.kf-media-stage-viewport\s*\{[\s\S]*?overflow:\s*hidden;/, 'Layer 2 viewport MUST enforce overflow: hidden');

  const mount = new FakeEl('div');
  const tl = sandbox.KFTimeline.timeline({ paused: true });
  sandbox.KF['media-stage']({
    id: 'stage-focus-marks',
    variant: 'clean',
    mount,
    tl,
    at: 0,
    dur: 4.0,
    ratio: '16:9',
    props: {
      media: 'assets/ui.png',
      sourceTag: 'BENCHMARK',
      clampToViewport: true,
      // Extreme top-left corner target at 2.0x — would expose blank edges without clampToViewport
      focus: [{ x: 0, y: 0, w: 16, h: 14, scale: 2.0, at: 0.6, moveDur: 0.5, tag: 'CORNER', label: '边缘锁定' }],
      marks: [
        { type: 'highlight', x: 10, y: 20, w: 30, h: 8, at: 0.8, dur: 0.4, tone: 'warning' },
        { type: 'circle', x: 50, y: 20, w: 24, h: 18, at: 1.2, dur: 0.4, tone: 'accent' },
        { type: 'underline', x: 12, y: 60, w: 40, h: 6, at: 1.6, dur: 0.4, tone: 'success' },
        { type: 'box', x: 58, y: 58, w: 28, h: 22, at: 2.0, dur: 0.4, tone: 'accent' },
      ],
    },
  });

  const viewport = mount.querySelector('.kf-media-stage-viewport')!;
  const camera = viewport.querySelector('.kf-media-stage-camera')!;
  const marksLayer = camera.querySelector('.kf-media-stage-marks')!;
  const cutoutSvg = camera.querySelector('.kf-media-stage-cutout')!;
  const hud = mount.querySelector('.kf-media-stage-hud')!;
  assert.ok(viewport && camera && marksLayer && cutoutSvg && hud);
  assert.equal(marksLayer.parentElement, camera, 'marks MUST live inside .camera so they move in lockstep with media zoom/pan');
  assert.notEqual(hud.parentElement, camera, 'HUD MUST stay pinned outside .camera');
  assert.equal(marksLayer.children.length, 4, 'all 4 mark types must mount');

  // At t = 2.6s (focus settled at 2.0x + all 4 marks drawn)
  tl.seek(2.6, false);
  const m = /translate\(([-\d.]+)%,\s*([-\d.]+)%\)\s*scale\(([-\d.]+)\)/.exec(camera.style.transform || '');
  assert.ok(m, `expected camera translate+scale transform, got "${camera.style.transform}"`);
  const tx = Number(m[1]);
  const ty = Number(m[2]);
  const sc = Number(m[3]);
  const maxPan = (sc - 1) * 50;
  assert.ok(Math.abs(tx) <= maxPan + 0.05 && Math.abs(ty) <= maxPan + 0.05, `clampToViewport violated: tx=${tx}, ty=${ty}, max=${maxPan}`);
  assert.equal(Number(marksLayer.children[0]!.style.opacity), 1);
  assert.ok(String(marksLayer.children[0]!.style.transform).includes('scaleX(1.0000)'));
  assert.equal(Number(marksLayer.children[3]!.style.opacity), 1);

  // Backward seek to t = 0 resets deterministically
  tl.seek(0, false);
  const s0a = JSON.stringify(snap(mount));
  tl.seek(2.6, false);
  const sMidA = JSON.stringify(snap(mount));
  tl.seek(3.9, false);
  tl.seek(2.6, false);
  assert.equal(JSON.stringify(snap(mount)), sMidA);
  tl.seek(0, false);
  assert.equal(JSON.stringify(snap(mount)), s0a);
});

test('Batch 26-3: KF.mountMedia uses KFSpritePlayer adapter for videos and extractClipMediaRefs discovers nested media across all components', () => {
  const seekLog: Array<{ src: string; t: number }> = [];
  const { sandbox, FakeEl, load } = createDomSandbox();
  sandbox.KFSpritePlayer = {
    createMediaSurface(opts: { src: string }) {
      const el = new FakeEl('canvas');
      return {
        el,
        syncAt(t: number) {
          seekLog.push({ src: opts.src, t });
        },
        setHeroActive() {},
      };
    },
  };
  load('ui-lib/components/media-live-bento.js');
  load('ui-lib/components/media-grid-hero.js');

  const mount = new FakeEl('div');
  const tl = sandbox.KFTimeline.timeline({ paused: true });
  sandbox.KF['media-live-bento']({
    id: 'live-bento-video',
    variant: 'hero-left',
    mount,
    tl,
    at: 0,
    dur: 4.0,
    ratio: '16:9',
    props: {
      items: [
        { src: 'assets/demo-a.mp4', label: 'A' },
        { src: 'assets/demo-b.mp4', label: 'B' },
        { src: 'assets/shot-c.png', label: 'C' },
      ],
    },
  });
  tl.seek(1.5, false);
  assert.ok(seekLog.some((e) => e.src === 'assets/demo-a.mp4' && Math.abs(e.t - 1.5) < 0.05));
  assert.ok(seekLog.some((e) => e.src === 'assets/demo-b.mp4' && Math.abs(e.t - 1.5) < 0.05));

  // Verify extractClipMediaRefs across required & optional components
  const bentoRefs = extractClipMediaRefs('media-live-bento', {
    items: [{ src: 'assets/demo-a.mp4' }, { media: { src: 'assets/demo-b.mp4' } }],
  });
  assert.deepEqual(bentoRefs.map((r) => r.src), ['assets/demo-a.mp4', 'assets/demo-b.mp4']);

  const stackRefs = extractClipMediaRefs('card-stack', {
    items: [{ title: 'A', media: 'assets/card1.png' }, { title: 'B', imageSrc: 'assets/card2.mp4' }],
  });
  assert.deepEqual(stackRefs.map((r) => r.src), ['assets/card1.png', 'assets/card2.mp4']);
  assert.equal(stackRefs[1]?.kind, 'video');
});

test('Batch 26-4: all optional hybrid ui-lib components declare mediaPolicy:optional, fallback gracefully, and follow 3-state lint semantics', () => {
  const { sandbox, FakeEl, load } = createDomSandbox();
  const optionalIds = Array.from(MEDIA_OPTIONAL_COMPONENTS).sort();
  assert.ok(optionalIds.length >= 10, `expected >= 10 optional hybrids, got ${optionalIds.length}`);
  assert.ok(optionalIds.includes('drift-wall'), 'expected drift-wall in MEDIA_OPTIONAL_COMPONENTS');

  for (const id of optionalIds) {
    load(`ui-lib/components/${id}.js`);
    const info = sandbox.KF.info(id);
    assert.ok(info, `${id} must load`);
    assert.equal(info.mediaPolicy, 'optional', `${id} must declare mediaPolicy:"optional"`);
    assert.ok(Array.isArray(info.mediaSlots) && info.mediaSlots.length > 0, `${id} must declare mediaSlots`);

    // 1. Mount without any media -> fallback UI renders with zero broken img
    const mount = new FakeEl('div');
    const tl = sandbox.KFTimeline.timeline({ paused: true });
    sandbox.KF[id]({
      id: `opt-${id}`,
      mount,
      tl,
      at: 0,
      dur: 3.0,
      ratio: '16:9',
      variant: info.defaults?.variant ?? info.variants[0],
      props: info.demo?.props ?? {},
    });
    tl.seek(1.5, false);
    assert.ok(mount.children.length > 0, `${id} fallback UI must render`);
  }

  // 2. Mount hybrid with unified `media` prop -> mounts real media node via KF.mountMedia
  const csMount = new FakeEl('div');
  const tl2 = sandbox.KFTimeline.timeline({ paused: true });
  sandbox.KF['card-stack']({
    id: 'cs-unified',
    mount: csMount,
    tl: tl2,
    at: 0,
    dur: 3.0,
    ratio: '16:9',
    props: {
      items: [
        { title: '图卡一', media: 'assets/template-a.png' },
        { title: '纯文卡二', sub: '无图自动退化卡片' },
        { title: '纯文卡三', sub: '对称居中布局' },
      ],
    },
  });
  const imgs = csMount.querySelectorAll('img');
  assert.equal(imgs.length, 1);
  assert.equal(imgs[0]!.src, 'assets/template-a.png');

  // 3. Catalog inspect surfaces mediaPolicy & mediaSlots cleanly
  const inspected = inspectCatalogItems(STUDIO_ROOT, ['media-stage', 'card-stack', 'clean-heading']);
  assert.equal(inspected[0]?.entry?.mediaPolicy, 'required');
  assert.equal(inspected[1]?.entry?.mediaPolicy, 'optional');
  assert.equal(inspected[2]?.entry?.mediaPolicy, 'none');

  // 4. storyboard-lint 3-state mediaPolicy rules
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b26-lint-'));
  try {
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b26-lint',
      title: '3-State Media Policy Lint',
      aspectRatio: '16:9',
      durationSec: 12,
      approvedByUser: true,
      directorNotes: ['校验 3 态 mediaPolicy 文件检查'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: 'required 缺少素材',
          visualSubject: 'media-stage 无素材告警',
          speakerLayout: 'pip-canvas',
          layoutRationale: 'test',
          bRoll: { mode: 'library', componentId: 'media-stage', props: {}, motionRationale: 'test' },
        },
        {
          id: 'seg-02',
          startSec: 4,
          endSec: 8,
          transcriptExcerpt: 'optional 不传素材完全放行',
          visualSubject: 'card-stack 纯矢量',
          speakerLayout: 'split-primary',
          layoutRationale: 'test',
          bRoll: {
            mode: 'library',
            componentId: 'card-stack',
            props: { items: [{ title: '卡片一' }, { title: '卡片二' }, { title: '卡片三' }] },
            motionRationale: 'test',
          },
        },
        {
          id: 'seg-03',
          startSec: 8,
          endSec: 12,
          transcriptExcerpt: 'optional 显式传了不存在的路径必须告警',
          visualSubject: 'card-stack 缺失图告警',
          speakerLayout: 'split-secondary',
          layoutRationale: 'test',
          bRoll: {
            mode: 'library',
            componentId: 'card-stack',
            props: { items: [{ title: '卡片一', media: 'assets/does-not-exist.png' }, { title: '卡片二' }, { title: '卡片三' }] },
            motionRationale: 'test',
          },
        },
      ],
    });
    const report = lintStoryboard(sb, { projectDir: tmpDir });
    const unresolved = report.warnings.filter((w) => w.kind === 'unresolved-input');
    assert.ok(unresolved.some((w) => w.segmentId === 'seg-01'), 'required media-stage without media must warn');
    assert.ok(!unresolved.some((w) => w.segmentId === 'seg-02'), 'optional card-stack without media must NOT warn');
    assert.ok(unresolved.some((w) => w.segmentId === 'seg-03' && w.message.includes('does-not-exist.png')), 'optional card-stack with missing explicit media path MUST warn');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
