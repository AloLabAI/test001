import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  ProjectConfigSchema,
  STAGING_GEOMETRY,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  deriveStructuralSfxCues,
} from '../packages/compiler/src/index.ts';

function loadMitRuntimeWithMockDom() {
  class MockStyle {
    [k: string]: string;
  }
  class MockElement {
    nodeType = 1;
    tagName: string;
    className = '';
    textContent = '';
    innerHTML = '';
    style = new MockStyle();
    attrs: Record<string, string> = {};
    children: MockElement[] = [];
    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
    }
    setAttribute(k: string, v: string) {
      this.attrs[k] = String(v);
    }
    getAttribute(k: string) {
      return this.attrs[k] ?? null;
    }
    appendChild(child: MockElement) {
      this.children.push(child);
      return child;
    }
  }

  const sandbox: Record<string, unknown> = {
    window: {},
    document: {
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

test('KFTimeline.motion state-machine helpers (beats, morphRect, typeText, strokeProgress, pathPointAt, countValue) are 100% deterministic', () => {
  const { KFTimeline, MockElement } = loadMitRuntimeWithMockDom();
  const M = KFTimeline.motion;

  // 1. beats()
  const b0 = M.beats(0.2, [0, 2.5, 4.5, 6.8, 9.0]);
  assert.equal(b0.index, 0);
  assert.equal(b0.active(0), true);
  assert.equal(b0.reached(1), false);
  assert.equal(b0.progress(1, 0.5), 0);

  const b3 = M.beats(7.1, [0, 2.5, 4.5, 6.8, 9.0]);
  assert.equal(b3.index, 3);
  assert.equal(b3.reached(2), true);
  assert.equal(b3.active(3), true);
  assert.ok(b3.progress(3, 0.6) > 0.5 && b3.progress(3, 0.6) < 1);
  assert.equal(b3.progress(2, 0.5), 1);

  // 2. morphRect() + applyMorphRect() backward-seek exactness
  const kfs = [
    { at: 0, x: 56, y: 38, w: 14, h: 30, rot: -5, opacity: 1, radius: 18 },
    { at: 2.5, dur: 0.5, ease: 'cameraInOut', x: 58, y: 32, w: 11, h: 24, rot: 0 },
    { at: 6.8, dur: 0.5, ease: 'cameraInOut', x: 36, y: 26, w: 13, h: 22, rot: 0, radius: 14 },
  ];
  const el = new MockElement('div');
  const sEarly = M.morphRect(kfs, 1.0);
  const sMid = M.morphRect(kfs, 2.75);
  const sLate = M.morphRect(kfs, 8.0);
  const sBack = M.morphRect(kfs, 1.0);
  assert.deepEqual(sEarly, sBack);
  assert.equal(sEarly.rot, -5);
  assert.ok(sMid.rot > -5 && sMid.rot < 0);
  assert.equal(sLate.x, 36);
  assert.equal(sLate.radius, 14);

  M.applyMorphRect(el, sLate);
  assert.equal(el.style.left, '36.000%');
  assert.equal(el.style.width, '13.000%');
  assert.equal(el.style.borderRadius, '14.00px');

  // 3. typeText() Unicode-safe slicing
  const typedHalf = M.typeText('你最期待 AI 接管哪件事？', 0.5);
  assert.equal(typedHalf.count, 7);
  assert.equal(typedHalf.text, '你最期待 AI');
  assert.equal(typedHalf.caretVisible, true);
  const typedFull = M.typeText('你最期待 AI 接管哪件事？', 1);
  assert.equal(typedFull.text, '你最期待 AI 接管哪件事？');
  assert.equal(typedFull.caretVisible, false);

  // 4. strokeProgress()
  const pathEl = new MockElement('path');
  const sp = M.strokeProgress(pathEl, 0.4, 100);
  assert.equal(sp.dashOffset, 60);
  assert.equal(pathEl.getAttribute('stroke-dashoffset'), '60.000');

  // 5. pathPointAt() quadratic Bezier
  const ptStart = M.pathPointAt([{ x: 0, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 100 }], 0);
  const ptMid = M.pathPointAt([{ x: 0, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 100 }], 0.5);
  const ptEnd = M.pathPointAt([{ x: 0, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 100 }], 1);
  assert.equal(ptStart.x, 0);
  assert.equal(ptMid.x, 50);
  assert.equal(ptMid.y, 50);
  assert.equal(ptMid.angleDeg, 0);
  assert.equal(ptEnd.x, 100);

  // 6. countValue()
  assert.equal(M.countValue(0, 10, 0.5, { decimals: 1, suffix: ' 亿' }), '5.0 亿');
  assert.equal(M.countValue(0, 1500, 1, { separator: ',', prefix: '$' }), '$1,500');
});

test('KFPrimitives creates token-driven UI shells, cursor, characters, physical metaphors, and editorial overlay', () => {
  const { KFPrimitives, MockElement } = loadMitRuntimeWithMockDom();
  const host = new MockElement('div');

  const cursor = KFPrimitives.createCursor(host, {
    path: [
      { at: 0.5, x: 20, y: 30 },
      { at: 1.5, x: 75, y: 60 },
    ],
    clicks: [1.6],
    exitAt: 2.4,
  });
  cursor.update(0.0);
  assert.equal(cursor.el.style.opacity, '0');
  cursor.update(1.5);
  assert.equal(cursor.el.style.opacity, '1.000');
  assert.equal(cursor.el.style.left, '75.000%');

  const phone = KFPrimitives.createPhoneShell({ title: 'Muse', statusText: 'online' });
  assert.equal(phone.el.className, 'kfp-phone');
  assert.ok(phone.bodyEl);

  const win = KFPrimitives.createWindowShell({ title: '云端电脑', badge: '演示中' });
  assert.equal(win.badgeEl.textContent, '演示中');

  const stamp = KFPrimitives.createStamp({ text: '门槛最低', tone: 'success' });
  stamp.update(0);
  assert.equal(stamp.el.style.opacity, '0');
  stamp.update(1);
  assert.equal(stamp.el.style.opacity, '1.000');

  const strike = KFPrimitives.createStrikeLine({ tone: 'danger' });
  strike.update(0.75);
  assert.equal(strike.pathEl.getAttribute('stroke-dashoffset'), '25.00');

  const robot = KFPrimitives.createRobotSvg({ mood: 'working', arms: true });
  robot.update(0.5);
  assert.ok(robot.el.style.transform.includes('translateY('));

  const hurdle = KFPrimitives.createHurdleSvg({ heightPct: 0.9, label: '最高' });
  hurdle.update({ tipped: true, label: '价格门槛 = 0' });
  assert.ok(hurdle.el);

  const wall = KFPrimitives.createBrickWallSvg({ build: 0.5 });
  wall.update({ build: 1, collapse: 0.5 });
  assert.ok(wall.el);

  const battery = KFPrimitives.createBatterySvg({ level: 0.9 });
  battery.update(0.15);
  assert.ok(battery.el);

  const editorial = KFPrimitives.createEditorialOverlay({
    eyebrow: 'BOTTOM LINE',
    title: '真正好用的 AI',
    accentWord: 'AI',
    strikeText: '高深的技术',
    items: [{ tag: '01', title: '省下琐事时间', sub: '还给真正的生活' }],
    bottomPill: '门槛最低的 Agent 形态',
  });
  editorial.update(2.5, { itemCues: [0.5], bottomPillAt: 1.5 });
  assert.equal(editorial.titleEl.style.opacity, '1.000');
  assert.equal(editorial.bottomPillEl.style.opacity, '1.000');
});

test('tech-light theme, pip-canvas, carousel-left zero-gap handoff, directional scrim, stageChrome & subTabs, and beats compile end-to-end', () => {
  assert.equal(STAGING_GEOMETRY['16:9']['pip-canvas'].brollSlot!.w, 100);
  assert.equal(STAGING_GEOMETRY['16:9']['pip-canvas'].brollSlot!.h, 100);
  assert.equal(STAGING_GEOMETRY['9:16']['pip-canvas'].brollSlot!.w, 100);

  const project = ProjectConfigSchema.parse({
    projectId: 'macro-test',
    title: 'Personal Agent 深度盘点',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-light',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 18,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'macro-test',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 18,
    cues: [
      { index: 1, startSec: 0, endSec: 6, text: '这是一期 Personal Agent 的深度盘点' },
      { index: 2, startSec: 6, endSec: 12, text: '先看价格与使用门槛的对比' },
      { index: 3, startSec: 12, endSec: 18, text: '一句话总结：真正好用的 AI 融入生活' },
    ],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'macro-test',
    title: 'Personal Agent 深度盘点',
    aspectRatio: '16:9',
    themeId: 'tech-light',
    durationSec: 18,
    approvedByUser: true,
    directorNotes: ['验证 tech-light + pip-canvas + carousel-left + stageChrome + Scrim'],
    stageChrome: {
      enabled: true,
      brandLabel: 'AI 工作室',
      topicLabel: 'PERSONAL AGENT 深度盘点',
      showChapters: true,
    },
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        chapter: '01 开场',
        transcriptExcerpt: '这是一期 Personal Agent 的深度盘点',
        visualSubject: '全出血白板开场状态机演进',
        speakerLayout: 'pip-canvas',
        layoutRationale: '开场白板全出血空间承接多态演进',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'bento-grid',
          variant: 'card',
          beats: [
            { atSec: 0.0, label: '封面斜排卡片' },
            { atSec: 2.2, label: '归组对比态' },
            { atSec: 4.1, label: '展开三列矩阵' },
          ],
          props: {
            title: 'Personal Agent',
            hero: { tag: '3 款产品', value: '7×24', label: '全天候云端助理' },
            tiles: [
              { title: 'Muse', sub: '生活助理' },
              { title: 'Grok Bot', sub: '多 Agent 协作' },
            ],
          },
          motionRationale: '多拍连贯开场',
        },
        subtitleEmphasisWords: ['Personal Agent'],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 6,
        endSec: 12,
        chapter: '02 价格与门槛',
        subTabs: { items: ['Muse', 'Grok Bot', 'Dots'], activeIndex: 1 },
        transcriptExcerpt: '先看价格与使用门槛的对比',
        visualSubject: '无黑缝水平横推进入门槛对比白板',
        speakerLayout: 'pip-canvas',
        layoutRationale: '连续 pip-canvas 自动触发 carousel-left 无缝横推',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'tier-compare',
          variant: 'card',
          props: {
            title: '价格与门槛',
            tiers: [
              { name: 'Muse', price: '$0', perks: ['免费使用', '需网络'] },
              { name: 'Grok Bot', price: '$20/月', perks: ['免折腾网络', '含 Cursor'], featured: true },
            ],
          },
          motionRationale: '横推接棒展示门槛对比',
        },
        subtitleEmphasisWords: ['价格与门槛'],
        requiredUserInputs: [],
      },
      {
        id: 'seg-03',
        startSec: 12,
        endSec: 18,
        chapter: '03 总结',
        scrim: 'auto',
        transcriptExcerpt: '一句话总结：真正好用的 AI 融入生活',
        visualSubject: '圆头像平滑展开回真人全屏 + 左侧自动 Scrim 压底无框叠层',
        speakerLayout: 'full-center',
        layoutRationale: '回归真人温度收束，左侧负空间浮排结论',
        cameraMove: 'slow-push',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'beat-stack',
          variant: 'overlay',
          slotPlacement: 'overlay-left',
          props: {
            kicker: 'IN ONE LINE',
            items: [
              { title: '省下琐事时间', tag: '01' },
              { title: '还给真正的生活', tag: '02' },
            ],
            cues: [0.4, 2.2],
          },
          motionRationale: '左侧无框要点配合自动单侧柔暗 Scrim',
        },
        subtitleEmphasisWords: ['融入生活'],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.themeId, 'tech-light');
  assert.equal(timeline.stageChrome?.brandLabel, 'AI 工作室');
  assert.equal(timeline.aRoll.segments[0]!.chapter, '01 开场');
  assert.deepEqual(timeline.aRoll.segments[1]!.subTabs, { items: ['Muse', 'Grok Bot', 'Dots'], activeIndex: 1 });

  // Adjacent pip-canvas auto-infers carousel-left seamless handoff, and pip-canvas -> full-center reframe-slide infers exitEffect: none
  assert.equal(timeline.bRollTrack[0]!.enterEffect, 'none');
  assert.equal(timeline.bRollTrack[0]!.exitEffect, 'carousel-left');
  assert.equal(timeline.bRollTrack[1]!.enterEffect, 'carousel-left');
  assert.equal(timeline.bRollTrack[1]!.exitEffect, 'none');

  // Auto-SFX derivation recognizes carousel handoff + bRoll.beats
  const derivedSfx = deriveStructuralSfxCues(storyboard);
  assert.ok(derivedSfx.some((c) => c.cat === 'whoosh' && c.segmentId === 'seg-02'));
  assert.ok(derivedSfx.some((c) => c.cat === 'pop' && c.note?.includes('归组对比态')));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-macro-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const res = compileTimelineToHyperFrames({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      timeline,
    });
    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const stylesCss = fs.readFileSync(path.join(res.outDir, 'styles.css'), 'utf8');

    assert.ok(fs.existsSync(path.join(res.outDir, 'runtime', 'kf-primitives.js')));
    assert.ok(fs.existsSync(path.join(res.outDir, 'runtime', 'kf-primitives.css')));
    assert.ok(html.includes('runtime/kf-primitives.js'));
    assert.ok(html.includes('runtime/kf-primitives.css'));
    assert.ok(html.includes('id="aroll-scrim"'));
    assert.ok(html.includes('id="layer-stage-chrome"'));
    assert.ok(html.includes('AI 工作室'));
    assert.ok(stageJs.includes('setupARollScrim'));
    assert.ok(stageJs.includes('setupStageChrome'));
    assert.ok(stageJs.includes("exitEffect === 'carousel-left'"));
    assert.ok(stylesCss.includes('.studio-chrome-bar'));
    assert.ok(stylesCss.includes('.studio-subtab-pill.is-active'));
    assert.ok(stylesCss.includes('.studio-aroll-scrim.is-left'));
    // Verify seg-01 carousel-left extended effectiveEndSec by 0.46s (6 -> 6.46) for zero-gap push
    assert.ok(html.includes('data-start="0" data-duration="6.460"'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
