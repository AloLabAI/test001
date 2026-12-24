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
  TimelineSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  auditMediaFrameMaxPush,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  deriveStructuralSfxCues,
  emitPrimitivesJs,
  emitARollCameraScript,
  resolveSlotRect,
} from '../packages/compiler/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

class MockClassList {
  private set = new Set<string>();
  add(...names: string[]) {
    for (const n of names) {
      if (n) this.set.add(n);
    }
  }
  remove(...names: string[]) {
    for (const n of names) this.set.delete(n);
  }
  toggle(name: string, force?: boolean) {
    if (force === undefined) {
      if (this.set.has(name)) this.set.delete(name);
      else this.set.add(name);
    } else if (force) {
      this.set.add(name);
    } else {
      this.set.delete(name);
    }
  }
  contains(name: string) {
    return this.set.has(name);
  }
  get value() {
    return Array.from(this.set).join(' ');
  }
}

class MockNode {
  nodeType = 1;
  tagName: string;
  id = '';
  className = '';
  classList = new MockClassList();
  style: { transform: string; height: string; opacity: string; [key: string]: string } = {
    transform: '',
    height: '',
    opacity: '',
  };
  attrs: Record<string, string> = {};
  children: MockNode[] = [];
  parentNode: MockNode | null = null;
  textContent = '';
  src = '';
  alt = '';
  muted = false;
  playsInline = false;
  preload = '';
  readyState = 0;
  duration = 0;
  currentTime = 0;

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  appendChild(child: MockNode) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  remove() {
    if (!this.parentNode) return;
    const i = this.parentNode.children.indexOf(this);
    if (i >= 0) this.parentNode.children.splice(i, 1);
    this.parentNode = null;
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
    if (k === 'class') this.className = String(v);
    if (k === 'id') this.id = String(v);
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 1920, height: 1080 };
  }
}

function createDomSandbox() {
  const byId = new Map<string, MockNode>();
  const doc = {
    createElement: (tag: string) => new MockNode(tag),
    createElementNS: (_ns: string, tag: string) => new MockNode(tag),
    createTextNode: (text: string) => {
      const n = new MockNode('#text');
      n.textContent = text;
      return n;
    },
    getElementById: (id: string) => byId.get(id) ?? null,
    head: new MockNode('head'),
    body: new MockNode('body'),
  };
  const win: Record<string, unknown> = {
    document: doc,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    JSON,
    RegExp,
    Error,
    isFinite,
    parseFloat,
    parseInt,
    console,
  };
  win.window = win;
  win.globalThis = win;
  return { sandbox: vm.createContext(win), byId, doc };
}

test('Batch 1: unified media-* ui-lib components load cleanly and resolveSlotRect handles new layouts', () => {
  for (const id of ['media-stage', 'media-crash-zoom', 'media-grid-hero', 'media-live-bento']) {
    const css = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib', 'components', `${id}.css`), 'utf8');
    const js = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib', 'components', `${id}.js`), 'utf8');
    assert.ok(css.includes(`.kf-${id}`), `${id}.css must define .kf-${id} selectors`);
    assert.doesNotThrow(() => new vm.Script(js, { filename: `${id}.js` }));
  }

  const tl = TimelineSchema.parse({
    version: '1.0',
    projectId: 'slot-geom-test',
    title: 'Slot Geometry Test',
    aspectRatio: '16:9',
    width: 1920,
    height: 1080,
    fps: 30,
    durationSec: 8,
    aRoll: {
      src: 'assets/a-roll.mp4',
      segments: [
        {
          segmentId: 'seg-01',
          startSec: 0,
          endSec: 4,
          layout: 'pip-canvas-right',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
        },
        {
          segmentId: 'seg-02',
          startSec: 4,
          endSec: 8,
          layout: 'center-wings',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
        },
      ],
    },
    bRollTrack: [
      {
        id: 'clip-01',
        segmentId: 'seg-01',
        mode: 'library',
        componentId: 'title-card',
        startSec: 0,
        endSec: 4,
        animateDurSec: 3.5,
        slotPlacement: 'primary',
      },
      {
        id: 'clip-02',
        segmentId: 'seg-02',
        mode: 'library',
        componentId: 'keyword-callout',
        startSec: 4,
        endSec: 8,
        animateDurSec: 3.5,
        slotPlacement: 'overlay-left',
      },
      {
        id: 'clip-03',
        segmentId: 'seg-02',
        mode: 'library',
        componentId: 'keyword-callout',
        startSec: 4,
        endSec: 8,
        animateDurSec: 3.5,
        slotPlacement: 'overlay-right',
      },
    ],
    subtitleTrack: [],
  });

  const r1 = resolveSlotRect(tl, tl.bRollTrack[0]!);
  assert.equal(r1.layer, 'back');
  assert.equal(r1.w, 100);
  const r2 = resolveSlotRect(tl, tl.bRollTrack[1]!);
  const r3 = resolveSlotRect(tl, tl.bRollTrack[2]!);
  assert.equal(r2.x, 2.5);
  assert.equal(r2.w, 26.5);
  assert.equal(r3.x, 71);
  assert.equal(r3.w, 26.5);
});

test('Batch 2: push-pan-left/right, slow-pull, slow-pan stay black-edge-free & backward-seek exact', () => {
  const { sandbox, byId } = createDomSandbox();
  const box = new MockNode('div');
  const video = new MockNode('video');
  byId.set('aroll-camera', box);
  byId.set('a-roll-master', video);

  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8'), sandbox);
  vm.runInContext(emitARollCameraScript(), sandbox);

  const focus = { x: 0.5, y: 0.36 };
  const schedule = [
    {
      segmentId: 'seg-01',
      startSec: 0,
      endSec: 3,
      transitionIn: 'hard-cut',
      cameraMove: 'push-pan-left',
      rect: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
    },
    {
      segmentId: 'seg-02',
      startSec: 3,
      endSec: 6,
      transitionIn: 'reframe-slide',
      cameraMove: 'push-pan-right',
      rect: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
    },
    {
      segmentId: 'seg-03',
      startSec: 6,
      endSec: 9,
      transitionIn: 'hard-cut',
      cameraMove: 'slow-pull',
      rect: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
    },
    {
      segmentId: 'seg-04',
      startSec: 9,
      endSec: 12,
      transitionIn: 'hard-cut',
      cameraMove: 'slow-pan',
      rect: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
    },
  ];

  const tl = (sandbox as unknown as { KFTimeline: { timeline: (o: unknown) => { time: (t: number) => void } } })
    .KFTimeline.timeline({ paused: true });
  (sandbox as unknown as { setupARollCamera: (...args: unknown[]) => void }).setupARollCamera(
    tl,
    12,
    schedule,
    focus,
  );

  function parseTransform(tf: string) {
    const m = tf.match(/translate\(([-\d.]+)%,\s*([-\d.]+)%\)\s*scale\(([-\d.]+)\)/);
    assert.ok(m, `unexpected transform: ${tf}`);
    return { tx: Number(m[1]), ty: Number(m[2]), scale: Number(m[3]) };
  }

  // Verify black-edge-free clamp at every sampled timestamp
  for (const t of [0, 0.25, 1.5, 3.2, 4.5, 6.0, 7.5, 9.0, 10.5, 11.9]) {
    tl.time(t);
    const { tx, scale } = parseTransform(video.style.transform);
    const maxDelta = Math.max(0, scale - 1);
    const minTx = -(1 - focus.x) * maxDelta * 100 - 0.01;
    const maxTx = focus.x * maxDelta * 100 + 0.01;
    assert.ok(tx >= minTx && tx <= maxTx, `t=${t}s tx=${tx} violated safe bounds [${minTx}, ${maxTx}]`);
  }

  // push-pan-left shifts speaker negative X (left); push-pan-right shifts positive X (right)
  tl.time(1.5);
  const leftSample = parseTransform(video.style.transform);
  assert.ok(leftSample.tx < -5, `expected push-pan-left tx < -5, got ${leftSample.tx}`);
  assert.ok(leftSample.scale > 1.15);

  tl.time(4.8);
  const rightSample = parseTransform(video.style.transform);
  assert.ok(rightSample.tx > 5, `expected push-pan-right tx > 5, got ${rightSample.tx}`);

  // Backward seek determinism
  tl.time(11.5);
  tl.time(1.5);
  const leftAfterBack = parseTransform(video.style.transform);
  assert.equal(leftAfterBack.tx, leftSample.tx);
  assert.equal(leftAfterBack.scale, leftSample.scale);

  // slow-pull decreases scale across [6..9]
  tl.time(6.05);
  const spStart = parseTransform(video.style.transform).scale;
  tl.time(8.95);
  const spEnd = parseTransform(video.style.transform).scale;
  assert.ok(spStart > spEnd + 0.04);
});

test('Batch 2 + 3: push-pan auto-scrim/placement, carousel-up/down, iris-reveal, and sharedTransition compile cleanly', () => {
  const project = ProjectConfigSchema.parse({
    projectId: 'director-b23',
    title: 'Director Batch 2+3',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-light',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.35 },
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'director-b23',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0, endSec: 4, text: '先全屏左移让出右侧叠层' },
      { index: 2, startSec: 4, endSec: 8, text: '再看纵向无缝推页与共享缩略停靠' },
      { index: 3, startSec: 8, endSec: 12, text: '最后双翼对比加虹膜圆扩收束' },
    ],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'director-b23',
    title: 'Director Batch 2+3',
    aspectRatio: '16:9',
    durationSec: 12,
    approvedByUser: true,
    directorNotes: ['Batch 2+3 integration'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 4,
        transcriptExcerpt: '先全屏左移让出右侧叠层',
        visualSubject: '全屏左移偏置推镜 + 右侧关键词叠层',
        speakerLayout: 'full-center',
        layoutRationale: '测试 push-pan-left 自动落位 overlay-right 与右侧 Scrim',
        cameraMove: 'push-pan-left',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'keyword-callout',
          variant: 'banner',
          props: { text: '全屏偏置推镜' },
          motionRationale: '自动落右侧留白',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 4,
        endSec: 8,
        transcriptExcerpt: '再看纵向无缝推页与共享缩略停靠',
        visualSubject: '右下圆头像白板 + 纵向推页 + 共享缩略停靠',
        speakerLayout: 'pip-canvas-right',
        layoutRationale: '右下圆头像避开左下停靠区',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'title-card',
          variant: 'chapter',
          enterEffect: 'carousel-up',
          exitEffect: 'carousel-up',
          sharedTransition: {
            targetRect: { x: 4, y: 68, w: 24, h: 20 },
            durSec: 0.48,
            keepVisibleUntilSec: 11.2,
          },
          props: { title: '纵向推页与共享停靠' },
          motionRationale: '退场缩小停靠左下角',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-03',
        startSec: 8,
        endSec: 12,
        transcriptExcerpt: '最后双翼对比加虹膜圆扩收束',
        visualSubject: '居中双翼对比 + 虹膜圆扩',
        speakerLayout: 'center-wings',
        layoutRationale: '人物居中左右对比',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'keyword-callout',
          variant: 'banner',
          enterEffect: 'iris-reveal',
          props: { text: '左翼旧法', irisOrigin: { x: 30, y: 40 } },
          motionRationale: '虹膜揭幕',
          overlays: [
            {
              mode: 'library',
              componentId: 'keyword-callout',
              variant: 'banner',
              slotPlacement: 'overlay-right',
              enterEffect: 'push-from-right',
              props: { text: '右翼新法' },
            },
          ],
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.aRoll.segments[0]!.scrim, 'right');
  assert.equal(timeline.bRollTrack[0]!.slotPlacement, 'overlay-right');
  assert.equal(timeline.bRollTrack[1]!.sharedTransition?.keepVisibleUntilSec, 11.2);
  assert.equal(timeline.bRollTrack[3]!.slotPlacement, 'overlay-right');
  assert.equal(timeline.bRollTrack[3]!.enterEffect, 'push-from-right');

  const sfx = deriveStructuralSfxCues(storyboard);
  assert.ok(sfx.some((c) => c.segmentId === 'seg-02' && c.cat === 'whoosh'));
  assert.ok(sfx.some((c) => c.segmentId === 'seg-03' && c.cat === 'whoosh'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b23-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const res = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
    });
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    assert.doesNotThrow(() => new vm.Script(stageJs, { filename: 'stage.js' }));
    assert.ok(stageJs.includes('attachIrisReveal'));
    assert.ok(stageJs.includes('attachSharedTransition'));
    assert.ok(stageJs.includes("enterEffect === 'carousel-up'"));
    // seg-02 sharedTransition extended slot duration to 11.2 - 4 = 7.200s
    assert.ok(html.includes('data-start="4" data-duration="7.200"'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 4: media-grid-hero, media-stage (phone + marks) run deterministically and media-grid-hero maxPush audits', () => {
  const { sandbox } = createDomSandbox();
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/kf.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/components/media-grid-hero.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/components/media-stage.js'), 'utf8'), sandbox);

  const tl = (sandbox as unknown as { KFTimeline: { timeline: (o: unknown) => { time: (t: number) => void } } })
    .KFTimeline.timeline({ paused: true });
  const KF = (sandbox as unknown as { KF: Record<string, (o: unknown) => void> }).KF;

  const findAllByClass = (root: MockNode, cls: string): MockNode[] => {
    const out: MockNode[] = [];
    const walk = (n: MockNode) => {
      if (n.className.split(/\s+/).includes(cls) || n.classList.contains(cls)) out.push(n);
      for (const ch of n.children) walk(ch);
    };
    walk(root);
    return out;
  };

  // 1. media-grid-hero (3 items morph)
  const mountGal = new MockNode('div');
  KF['media-grid-hero']!({
    id: 'gal-morph',
    variant: 'morph',
    mount: mountGal,
    tl,
    at: 0,
    dur: 4,
    ratio: '16:9',
    props: {
      items: [
        { src: 'assets/a.png', title: '首页' },
        { src: 'assets/b.png', title: '对比' },
        { src: 'assets/c.png', title: '复盘' },
      ],
      heroIndex: 1,
    },
  });
  tl.time(1.2);
  const galCards = findAllByClass(mountGal, 'kf-media-grid-hero-card');
  assert.equal(galCards.length, 3);
  const midTransform = galCards[0]!.style.transform;
  tl.time(3.6);
  tl.time(1.2);
  assert.equal(galCards[0]!.style.transform, midTransform);

  // 2. media-stage variant: 'phone' + camera-space highlight marks
  const mountPhone = new MockNode('div');
  KF['media-stage']!({
    id: 'stage-phone',
    variant: 'phone',
    mount: mountPhone,
    tl,
    at: 0,
    dur: 3,
    ratio: '16:9',
    props: {
      media: 'assets/mobile.png',
      tiltDeg: -6,
      marks: [
        { type: 'highlight', x: 10, y: 24, w: 60, h: 8, at: 0.4, dur: 0.4, tone: 'warning' },
      ],
    },
  });
  const shells = findAllByClass(mountPhone, 'kf-media-stage-shell');
  assert.equal(shells.length, 1);
  assert.ok(shells[0]!.classList.contains('is-phone'));
  const marks = findAllByClass(mountPhone, 'kf-media-stage-mark');
  assert.equal(marks.length, 1);
  tl.time(0.2);
  assert.equal(marks[0]!.style.opacity, '0');
  tl.time(1.2);
  assert.equal(marks[0]!.style.opacity, '1');
  assert.ok(marks[0]!.style.transform.includes('scaleX(1.0000)'));

  // 3. auditMediaFrameMaxPush catches low-res media-grid-hero image
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-gal-probe-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    // Create a minimal valid 24-byte PNG header with width=400, height=300
    const png = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
    png.writeUInt32BE(400, 16);
    png.writeUInt32BE(300, 20);
    fs.writeFileSync(path.join(tmpDir, 'assets', 'tiny.png'), png);

    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'gal-probe',
      title: 'Gallery Probe',
      aspectRatio: '16:9',
      durationSec: 4,
      directorNotes: ['test'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: '看几张截图',
          visualSubject: '多图变形画廊',
          speakerLayout: 'pip-corner',
          layoutRationale: '居中多图',
          bRoll: {
            mode: 'library',
            componentId: 'media-grid-hero',
            props: {
              items: [{ src: 'assets/tiny.png' }, { src: 'assets/tiny.png' }],
            },
            motionRationale: '多图变形主位展示',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
      ],
    });
    const warns = auditMediaFrameMaxPush(tmpDir, sb);
    assert.ok(warns.length >= 1, 'expected maxPush warning for 400px media-grid-hero image');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 5: KFPrimitives v1.4 director primitives and ui-lib optional media props work deterministically', () => {
  const { sandbox } = createDomSandbox();
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8'), sandbox);
  vm.runInContext(emitPrimitivesJs(), sandbox);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/kf.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/components/social-card.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/components/rank-bars.js'), 'utf8'), sandbox);

  const P = (sandbox as unknown as { KFPrimitives: Record<string, (o: unknown) => Record<string, unknown>> })
    .KFPrimitives;

  // 1. createInfiniteCanvas
  const ic = P.createInfiniteCanvas!({
    width: 1920,
    height: 1080,
    nodes: [
      { x: 400, y: 300, tag: 'A', title: '获客' },
      { x: 1400, y: 700, tag: 'B', title: '留存' },
    ],
    paths: [{ d: 'M400 300 L1400 700', startAt: 0.5, dur: 0.6 }],
    keyframes: [
      { at: 0, x: 960, y: 540, scale: 0.8 },
      { at: 1.5, x: 400, y: 300, scale: 1.4 },
      { at: 3.0, x: 1400, y: 700, scale: 1.4 },
    ],
  }) as { worldEl: MockNode; update: (t: number) => void };
  ic.update(1.5);
  const tfAt15 = ic.worldEl.style.transform;
  ic.update(3.0);
  assert.notEqual(ic.worldEl.style.transform, tfAt15);
  ic.update(1.5);
  assert.equal(ic.worldEl.style.transform, tfAt15);

  // 2. createKineticTypo
  const kt = P.createKineticTypo!({
    beats: [
      { at: 0, text: '不是你剪得慢', mode: 'slam' },
      { at: 1.0, strikeText: '堆卡片', text: '而是', emphasis: '演画面', mode: 'strike-swap' },
    ],
  }) as { beatEls: MockNode[]; update: (t: number) => void };
  kt.update(0.4);
  assert.equal(kt.beatEls[0]!.style.opacity, '1.000');
  assert.equal(kt.beatEls[1]!.style.opacity, '0');
  kt.update(1.4);
  assert.equal(kt.beatEls[0]!.style.opacity, '0');
  assert.equal(kt.beatEls[1]!.style.opacity, '1.000');

  // 3. createPaperCutout with 12fps quantization
  const pc = P.createPaperCutout!({
    header: 'ANNUAL REPORT',
    quantizeFps: 12,
    segments: [
      { text: '团队花费了 ' },
      { text: '72% 的时间', highlightAt: 0.5, highlightDur: 0.4 },
    ],
  }) as { markEls: MockNode[]; update: (t: number) => void };
  pc.update(0.1);
  assert.equal(pc.markEls[0]!.style.transform, 'scaleX(0.0000)');
  pc.update(1.2);
  assert.equal(pc.markEls[0]!.style.transform, 'scaleX(1.0000)');

  // 4. createDataAxisCollapse
  const da = P.createDataAxisCollapse!({
    title: '效率对比',
    revealAt: 1.0,
    revealDur: 0.6,
    items: [
      { label: '旧法', value: 60, unit: 'x' },
      { label: '模板', value: 100, unit: 'x' },
      { label: 'AI流', value: 1000, unit: 'x', highlight: true },
    ],
  }) as { barEls: MockNode[]; update: (t: number) => void };
  da.update(0.8);
  const hBefore = parseFloat(da.barEls[1]!.style.height);
  da.update(1.8);
  const hAfter = parseFloat(da.barEls[1]!.style.height);
  const hHero = parseFloat(da.barEls[2]!.style.height);
  assert.ok(hBefore > 60, `expected bar[1] tall before collapse, got ${hBefore}`);
  assert.ok(hAfter < 20, `expected bar[1] crushed after 10x collapse, got ${hAfter}`);
  assert.ok(hHero > 70, `expected hero bar tall after reveal, got ${hHero}`);
  // Backward seek restores tall bar
  da.update(0.8);
  assert.equal(parseFloat(da.barEls[1]!.style.height), hBefore);

  // 5. ui-lib social-card (avatarSrc) & rank-bars (logoSrc) + graceful fallback
  const KF = (sandbox as unknown as { KF: Record<string, (o: unknown) => void> }).KF;
  const tl = (sandbox as unknown as { KFTimeline: { timeline: (o: unknown) => unknown } })
    .KFTimeline.timeline({ paused: true });

  const scMount = new MockNode('div');
  KF['social-card']!({
    id: 'sc-with-avatar',
    mount: scMount,
    tl,
    at: 0,
    dur: 2.8,
    ratio: '16:9',
    variant: 'card',
    props: { author: '林澈', content: '实拍头像测试', avatarSrc: 'assets/avatars/linche.png' },
  });
  const scTree = JSON.stringify(scMount, (k, v) => (k === 'parentNode' ? undefined : v));
  assert.ok(scTree.includes('assets/avatars/linche.png'));

  const rbMount = new MockNode('div');
  KF['rank-bars']!({
    id: 'rb-with-logo',
    mount: rbMount,
    tl,
    at: 0,
    dur: 3.4,
    ratio: '16:9',
    variant: 'card',
    props: {
      title: '工具排行',
      rows: [
        { label: 'Claude', value: 96, logoSrc: 'assets/logos/claude.svg' },
        { label: 'Plain', value: 78 },
      ],
    },
  });
  const rbTree = JSON.stringify(rbMount, (k, v) => (k === 'parentNode' ? undefined : v));
  assert.ok(rbTree.includes('assets/logos/claude.svg'));
});
