import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
} from '../packages/compiler/src/index.ts';

function loadMitRuntimeWithMockDom() {
  class MockStyle {
    [k: string]: string;
  }
  const byId = new Map<string, MockElement>();
  class MockElement {
    nodeType = 1;
    tagName: string;
    className = '';
    textContent = '';
    innerHTML = '';
    src = '';
    alt = '';
    style = new MockStyle();
    attrs: Record<string, string> = {};
    children: MockElement[] = [];
    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
    }
    get childNodes() {
      return this.children;
    }
    get firstChild(): MockElement | null {
      return this.children[0] ?? null;
    }
    setAttribute(k: string, v: string) {
      this.attrs[k] = String(v);
      if (k === 'id') byId.set(String(v), this);
    }
    getAttribute(k: string) {
      return this.attrs[k] ?? null;
    }
    appendChild(child: MockElement) {
      this.children.push(child);
      return child;
    }
    insertBefore(child: MockElement, ref: MockElement | null) {
      const idx = ref ? this.children.indexOf(ref) : -1;
      if (idx >= 0) this.children.splice(idx, 0, child);
      else this.children.push(child);
      return child;
    }
    querySelector(sel: string): MockElement | null {
      const tag = sel.toUpperCase();
      for (const ch of this.children) {
        if (ch.tagName === tag) return ch;
        const found = ch.querySelector(sel);
        if (found) return found;
      }
      return null;
    }
  }

  const body = new MockElement('body');
  const sandbox: Record<string, unknown> = {
    window: {},
    __STUDIO_MASCOT_SRC__: 'assets/cat-mascot.png',
    document: {
      body,
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
      createTextNode: (txt: string) => ({ nodeType: 3, textContent: String(txt) }),
    },
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Map,
    Set,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const tlSrc = fs.readFileSync(path.join(process.cwd(), 'packages/runtime/kf-timeline.js'), 'utf8');
  const primSrc = fs.readFileSync(path.join(process.cwd(), 'packages/runtime/kf-primitives.js'), 'utf8');
  vm.runInNewContext(tlSrc, sandbox);
  vm.runInNewContext(primSrc, sandbox);
  return {
    KFTimeline: sandbox.KFTimeline as any,
    KFPrimitives: sandbox.KFPrimitives as any,
    MockElement,
  };
}

test('KFTimeline supports 3D transforms, 3D morphRect, and deterministic velocity directional blur (without createCameraRig)', () => {
  const { KFTimeline, MockElement } = loadMitRuntimeWithMockDom();
  const M = KFTimeline.motion;

  // Explicitly ensure createCameraRig is NOT included
  assert.equal(M.createCameraRig, undefined);

  // 1. Timeline DOM 3D tweening & backward-seek determinism
  const tl = KFTimeline.timeline({ paused: true });
  const card = new MockElement('div');
  tl.fromTo(
    card,
    { perspective: 1200, rotateX: 0, rotateY: 0, rotateZ: 0, z: 0 },
    { perspective: 1200, rotateX: 46, rotateY: -12, rotateZ: -14, z: 40, duration: 1, ease: 'none' },
    0,
  );
  tl.seek(0.5);
  const midTransform = card.style.transform ?? '';
  assert.ok(midTransform.includes('perspective(1200.0px)'));
  assert.ok(midTransform.includes('translate3d(0.000px, 0.000px, 20.000px)'));
  assert.ok(midTransform.includes('rotateX(23.000deg)'));
  assert.ok(midTransform.includes('rotateY(-6.000deg)'));
  assert.ok(midTransform.includes('rotate(-7.000deg)'));

  tl.seek(1.0);
  tl.seek(0.5);
  assert.equal(card.style.transform, midTransform);

  // 2. morphRect 3D fields
  const kfs = [
    { at: 0, x: 10, y: 20, perspective: 1300, rotX: 0, rotZ: 0, z: 0 },
    { at: 1.0, dur: 1.0, ease: 'none', x: 10, y: 20, perspective: 1300, rotX: 44, rotZ: -14, z: 30 },
  ];
  const rectMid = M.morphRect(kfs, 1.5);
  assert.equal(rectMid.rotX, 22);
  assert.equal(rectMid.rotZ, -7);
  assert.equal(rectMid.z, 15);
  const el = new MockElement('div');
  M.applyMorphRect(el, rectMid);
  const morphTransform = el.style.transform ?? '';
  assert.ok(morphTransform.includes('perspective(1300.0px)'));
  assert.ok(morphTransform.includes('rotateX(22.000deg)'));
  assert.ok(morphTransform.includes('translate3d(0.000%, 0.000%, 15.00px)'));

  // 3. velocityBlur returns exact zero at rest and bounded directional blur during rapid motion
  const rest = M.velocityBlur(2, 0, { scale: 0.02, threshold: 0.4, maxBlur: 6 });
  assert.equal(rest.dx, 0);
  assert.equal(rest.dy, 0);
  assert.equal(rest.active, false);

  const fast = M.velocityBlur(420, 10, { scale: 0.02, threshold: 0.4, maxBlur: 6 });
  assert.equal(fast.active, true);
  assert.equal(fast.dx, 6);
  assert.equal(fast.dy, 0);

  // 4. ensureDirectionalBlurSvg sets and clears filter cleanly
  const target = new MockElement('div');
  const flt = M.ensureDirectionalBlurSvg('test-blur-1');
  flt.setBlur(4.2, 0, target);
  assert.equal(target.style.filter, 'url(#test-blur-1)');
  flt.setBlur(0, 0, target);
  assert.equal(target.style.filter, '');
});

test('KFPrimitives v1.1 anti-AI tactile primitives & pointer cursor work deterministically', () => {
  const { KFPrimitives, MockElement } = loadMitRuntimeWithMockDom();
  const host = new MockElement('div');

  // 1. Cursor pointer switch + ripple around clicks
  const cursor = KFPrimitives.createCursor(host, {
    path: [
      { at: 0.5, x: 20, y: 30, shape: 'arrow' },
      { at: 1.5, x: 65, y: 55, shape: 'pointer' },
    ],
    clicks: [1.6],
  });
  cursor.update(1.65);
  assert.equal(cursor.el.style.opacity, '1.000');

  // 2. Curved organic arrow
  const arrow = KFPrimitives.createCurvedArrow({
    from: { x: 20, y: 20 },
    to: { x: 70, y: 60 },
    bend: -0.25,
    tone: 'accent',
  });
  arrow.update(0.5);
  assert.equal(arrow.curvePath.getAttribute('stroke-dashoffset'), '50.00');
  assert.equal(arrow.headPath.style.opacity, '0.000');
  arrow.update(1);
  assert.equal(arrow.curvePath.getAttribute('stroke-dashoffset'), '0.00');
  assert.equal(arrow.headPath.style.opacity, '1.000');

  // 3. Sticky tilted paper tag with strike-through
  const tag = KFPrimitives.createStickyTag({
    text: '注册账号',
    tiltDeg: -2.8,
    tone: 'danger',
    strike: true,
  });
  tag.update(1, 0.8);
  assert.equal(tag.el.style.opacity, '1.000');
  assert.ok(tag.el.style.transform.includes('rotate(-2.80deg)'));
  assert.equal(tag.strikeCtrl.pathEl.getAttribute('stroke-dashoffset'), '20.00');

  // 4. Multi-window inverse cutout spotlight
  const cutout = KFPrimitives.createSpotlightCutout({ maxHoles: 2, tone: 'accent' });
  cutout.update(0.9, [
    { x: 10, y: 20, w: 30, h: 40, r: 14 },
    { x: 55, y: 20, w: 30, h: 40, r: 14 },
  ]);
  assert.equal(cutout.holes[0].getAttribute('x'), '100.0');
  assert.equal(cutout.holes[1].getAttribute('x'), '550.0');
  assert.equal(cutout.rings[0].style.left, '10.000%');
  assert.equal(cutout.rings[1].style.opacity, '0.900');

  // 5. 2.5D Isometric thick slab + alignment guides
  const slab = KFPrimitives.createIsometricSlab({ perspective: 1350, targetRotX: 46, targetRotZ: -14 });
  slab.update({ tiltP: 1, liftPx: 32, opacity: 1 });
  assert.ok(slab.el.style.transform.includes('rotateX(46.00deg)'));
  assert.ok(slab.el.style.transform.includes('rotateZ(-14.00deg)'));
  const guides = slab.createAlignmentGuides([{ x: 25, y1: 20, y2: 65 }]);
  guides.update(0.85);
  assert.equal(guides.el.style.opacity, '0.850');

  // 6. Evidence popup with extracted metric chip
  const ev = KFPrimitives.createEvidencePop({
    badge: '网页原图',
    metricText: '耗时 23 分 27 秒',
    metricTone: 'accent',
  });
  ev.update(1, 1, { dx: 12, dy: -8 });
  assert.equal(ev.badgeEl.textContent, '网页原图');
  assert.equal(ev.el.style.opacity, '1.000');
  assert.equal(ev.chipEl.style.opacity, '1.000');

  // 7. Spatial Desk-Return Hub (auto-reads __STUDIO_MASCOT_SRC__)
  const hub = KFPrimitives.createSpatialHub({
    chapterTitle: '使用参考视频',
    chapterSub: '不套模板做主案例',
    accentTag: 'CHAPTER 02',
    prevLabel: '上一节：模板拆解',
  });
  hub.update(1, 0);
  assert.equal(hub.cardEl.style.opacity, '1.000');
  assert.equal(hub.prevEl.style.opacity, '1.000');
  assert.equal(hub.mascotEl.style.opacity, '1.000');
});

test('warm-cream theme, soft-paper subtitles, mascotAsset, media-frame cutout/video/callouts, and carousel blur compile end-to-end', () => {
  const project = ProjectConfigSchema.parse({
    projectId: 'tactile-test',
    title: '去 AI 味实操演示',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'warm-cream',
    mascotAsset: 'assets/mascot.svg',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'tactile-test',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0, endSec: 6, text: '先看真实录屏上的真镂空聚光效果' },
      { index: 2, startSec: 6, endSec: 12, text: '横推切到下一张暖奶油编辑画布' },
    ],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'tactile-test',
    title: '去 AI 味实操演示',
    aspectRatio: '16:9',
    themeId: 'warm-cream',
    durationSec: 12,
    approvedByUser: true,
    directorNotes: ['验证 warm-cream + soft-paper + cutout spotlight + video media-frame + mascotAsset'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        transcriptExcerpt: '先看真实录屏上的真镂空聚光效果',
        visualSubject: '录屏真镂空双窗对比与倾斜便签标注',
        speakerLayout: 'pip-canvas',
        layoutRationale: '全出血暖奶油舞台展示高清界面',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'media-frame',
          props: {
            mediaSrc: 'assets/demo-screen.mp4',
            mediaType: 'video',
            spotlightMode: 'cutout',
            reflection: true,
            chrome: false,
            stops: [
              {
                x: 12,
                y: 18,
                w: 32,
                h: 26,
                scale: 1.5,
                secondaryBox: { x: 56, y: 18, w: 32, h: 26 },
                label: '换图前后对比',
              },
            ],
            callouts: [
              { at: 1.2, x: 76, y: 24, text: '无需配环境', tiltDeg: -2.5, strikeAt: 2.0, arrowTo: { x: 46, y: 34 } },
            ],
            cursor: {
              path: [{ at: 0.6, x: 24, y: 30, shape: 'pointer' }],
              clicks: [1.0],
            },
          },
          motionRationale: '真实录屏配真镂空聚光灯与悬浮便签',
        },
        subtitleEmphasisWords: ['真镂空'],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 6,
        endSec: 12,
        transcriptExcerpt: '横推切到下一张暖奶油编辑画布',
        visualSubject: '带方向模糊的横推进入卡片汇总',
        speakerLayout: 'pip-canvas',
        layoutRationale: '连续 pip-canvas 自动触发 carousel-left 与方向动态模糊',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'bento-grid',
          variant: 'card',
          props: {
            title: '去 AI 味要点',
            hero: { tag: '6 条', value: '0%', label: '机械点阵与霓虹发光' },
            tiles: [{ title: '暖奶油纸感', sub: '柔和实体阴影' }],
          },
          motionRationale: '连续画布承接总结',
        },
        subtitleEmphasisWords: ['暖奶油'],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.themeId, 'warm-cream');
  // warm-cream defaults cleanly to soft-paper subtitle style
  assert.equal(timeline.subtitleStyle, 'soft-paper');
  assert.equal(timeline.mascotSrc, 'assets/mascot.svg');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-tactile-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'demo-screen.mp4'), 'stub');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'mascot.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    const res = compileTimelineToHyperFrames({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      timeline,
    });
    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const stylesCss = fs.readFileSync(path.join(res.outDir, 'styles.css'), 'utf8');

    // Ensure emitted stage.js parses cleanly with zero JS/regex syntax errors
    new vm.Script(stageJs);

    assert.ok(html.includes('data-kf-theme="warm-cream"'));
    assert.ok(html.includes('data-subtitle-style="soft-paper"'));
    assert.ok(fs.existsSync(path.join(res.outDir, 'assets', 'mascot.svg')));
    assert.ok(stageJs.includes('window.__STUDIO_MASCOT_SRC__'));
    assert.ok(stageJs.includes('attachHorizontalSwipeBlur'));
    assert.ok(stageJs.includes('studio-media-cutout-svg'));
    assert.ok(stageJs.includes('studio-media-callout-tag'));
    assert.ok(stageJs.includes('isVideoMediaSrc'));
    assert.ok(stylesCss.includes('[data-subtitle-style="soft-paper"]'));
    assert.ok(stylesCss.includes('[data-subtitle-style="float-clean"]'));
    assert.ok(stylesCss.includes('.studio-media-reflection'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
