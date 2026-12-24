import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  ALL_SPEAKER_LAYOUT_PRESETS,
  getEnabledSpeakerLayouts,
  ProjectConfigSchema,
  STAGING_GEOMETRY,
  StoryboardSchema,
  TranscriptFileSchema,
  type SpeakerLayoutPreset,
} from '@studio/schema';
import {
  buildProjectComponentCandidates,
  detectMacroStructures,
  emitARollCameraScript,
  formatComponentCandidatesMarkdown,
  getDisabledSpeakerLayouts,
  lintStoryboard,
  loadChannelProfile,
  setSpeakerLayoutDisabled,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

class MockClassList {
  private set = new Set<string>();
  toggle(name: string, force?: boolean): boolean {
    if (force === undefined) {
      if (this.set.has(name)) {
        this.set.delete(name);
        return false;
      }
      this.set.add(name);
      return true;
    }
    if (force) this.set.add(name);
    else this.set.delete(name);
    return force;
  }
  contains(name: string): boolean {
    return this.set.has(name);
  }
}

class MockNode {
  tagName: string;
  style: Record<string, string> = {};
  classList = new MockClassList();
  videoWidth = 1920;
  videoHeight = 1080;
  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  addEventListener(_ev: string, _fn: () => void): void {}
}

function createCameraSandbox(videoWidth = 1920, videoHeight = 1080) {
  const box = new MockNode('div');
  const video = new MockNode('video');
  video.videoWidth = videoWidth;
  video.videoHeight = videoHeight;
  const byId = new Map<string, MockNode>([
    ['aroll-camera', box],
    ['a-roll-master', video],
  ]);
  const sandbox: Record<string, unknown> = {
    window: {},
    document: {
      getElementById: (id: string) => byId.get(id) ?? null,
    },
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    isFinite,
    parseFloat,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8'), sandbox);
  vm.runInContext(emitARollCameraScript(), sandbox);
  return { sandbox, box, video };
}

function parseTransform(tf: string): { txPct: number; tyPct: number; scale: number } {
  const m = /translate\(([-\d.]+)%,\s*([-\d.]+)%\)\s*scale\(([-\d.]+)\)/.exec(tf);
  assert.ok(m, `unexpected transform: ${tf}`);
  return {
    txPct: Number(m[1]),
    tyPct: Number(m[2]),
    scale: Number(m[3]),
  };
}

function parsePctPair(s: string): { x: number; y: number } {
  const m = /([-\d.]+)%\s+([-\d.]+)%/.exec(s);
  assert.ok(m, `unexpected pct pair: ${s}`);
  return { x: Number(m[1]) / 100, y: Number(m[2]) / 100 };
}

test('Batch 15-1: channel-profile disabledLayouts schema, workspace config, and reversible toggle roundtrip', () => {
  // Workspace channel-profile.json disables the 3 requested layouts while preserving side-feather-left & side-feather-right
  const workspaceProfile = loadChannelProfile(STUDIO_ROOT);
  const wsDisabled = getDisabledSpeakerLayouts(workspaceProfile);
  assert.deepEqual(wsDisabled, ['pip-canvas-right', 'pip-rect-right', 'pip-rect-left']);

  const wsEnabled = getEnabledSpeakerLayouts(wsDisabled);
  assert.equal(wsEnabled.length, ALL_SPEAKER_LAYOUT_PRESETS.length - 3);
  assert.ok(wsEnabled.includes('side-feather-left'));
  assert.ok(wsEnabled.includes('side-feather-right'));
  assert.ok(wsEnabled.includes('pip-corner'));
  assert.ok(wsEnabled.includes('pip-canvas'));

  // Reversible toggle roundtrip in isolated temp dir
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b15-layouts-'));
  try {
    const r1 = setSpeakerLayoutDisabled(tmpRoot, 'pip-rect-right', true);
    assert.equal(r1.changed, true);
    assert.deepEqual(r1.profile.disabledLayouts, ['pip-rect-right']);

    const r1Dup = setSpeakerLayoutDisabled(tmpRoot, 'pip-rect-right', true);
    assert.equal(r1Dup.changed, false);

    const r2 = setSpeakerLayoutDisabled(tmpRoot, 'pip-canvas-right', true);
    assert.deepEqual(r2.profile.disabledLayouts, ['pip-canvas-right', 'pip-rect-right']);

    const r3 = setSpeakerLayoutDisabled(tmpRoot, 'pip-rect-right', false);
    assert.equal(r3.changed, true);
    assert.deepEqual(r3.profile.disabledLayouts, ['pip-canvas-right']);

    const reloaded = loadChannelProfile(tmpRoot);
    assert.deepEqual(reloaded.disabledLayouts, ['pip-canvas-right']);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Batch 15-2: component-semantics never emits disabledLayouts, skips orphaned sidecar, and updates macro/markdown hints', () => {
  const disabledLayouts: SpeakerLayoutPreset[] = ['pip-canvas-right', 'pip-rect-right', 'pip-rect-left'];
  const disabledSet = new Set(disabledLayouts);

  const project = ProjectConfigSchema.parse({
    projectId: 'b15-suggest',
    title: 'Disabled Layout Filter Test',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'espresso-amber',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 28,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.62, y: 0.34 }, // right-biased speaker (would normally prefer pip-canvas-right / pip-rect-left)
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'b15-suggest',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 28,
    cues: [
      { index: 1, startSec: 0, endSec: 5, text: '打开官网页面实测看这个编辑器的具体按钮和界面' },
      { index: 2, startSec: 5, endSec: 10, text: '第一步准备素材并搭建底层系统架构全景图' },
      { index: 3, startSec: 10, endSec: 15, text: '第二步用工作台自动生成时间线与动态预览' },
      { index: 4, startSec: 15, endSec: 20, text: '第三步检查导出并回顾上一节空间中枢过渡到下一章' },
      { index: 5, startSec: 20, endSec: 28, text: '很多人以为只要堆特效就行，其实真相恰恰相反，核心金句是少即是多' },
    ],
  });

  const suggestions = buildProjectComponentCandidates({
    transcript,
    project,
    pacingProfile: 'deep-dive',
    disabledLayouts,
  });

  assert.ok(suggestions.length >= 4);
  for (const s of suggestions) {
    const layout = s.directorAdvice?.staging.layout;
    assert.ok(layout, `expected layout for ${s.windowId}`);
    assert.equal(
      disabledSet.has(layout),
      false,
      `${s.windowId} must not recommend disabled layout "${layout}"`,
    );
    if (s.directorAdvice?.overlayPairing) {
      assert.notEqual(
        s.directorAdvice.overlayPairing.slotPlacement,
        'sidecar',
        `${s.windowId} must not attach orphaned sidecar when pip-rect-* are disabled`,
      );
    }
  }

  // Real webpage window falls back cleanly to pip-canvas
  assert.equal(suggestions[0]!.directorAdvice?.staging.layout, 'pip-canvas');

  // Macro stepper hint adapts away from disabled pip-rect-right/left
  const macroHints = detectMacroStructures(suggestions, { disabledLayouts });
  const stepper = macroHints.find((h) => h.kind === 'workflow-stepper');
  assert.ok(stepper, 'expected workflow-stepper macro hint');
  assert.ok(!stepper.recommendation.includes('pip-rect'), `stepper should not mention disabled pip-rect: ${stepper.recommendation}`);
  assert.ok(stepper.recommendation.includes('pip-canvas'));

  // Markdown brief surfaces disabled layouts and strips them from speakerFocus bias line
  const md = formatComponentCandidatesMarkdown('b15-suggest', suggestions, {
    project,
    transcript,
    macroHints,
    disabledLayouts,
  });
  assert.ok(md.includes('当前禁用站位'));
  assert.ok(md.includes('`pip-rect-right`'));
  const biasLine = md.split('\n').find((l) => l.includes('机位与画幅基线')) ?? '';
  assert.ok(biasLine.includes('`side-feather-right`'), 'enabled side-feather-right should stay in right-bias baseline');
  assert.ok(!biasLine.includes('`pip-rect-left`'), 'disabled pip-rect-left must be omitted from baseline');
  assert.ok(!biasLine.includes('`pip-canvas-right`'), 'disabled pip-canvas-right must be omitted from baseline');
});

test('Batch 15-3: storyboard-lint hard-blocks disabled layouts by default and clears when re-enabled', () => {
  const sb = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'b15-lint',
    title: 'Disabled Layout Lint Test',
    aspectRatio: '16:9',
    durationSec: 12,
    approvedByUser: true,
    directorNotes: ['校验禁用站位硬拦截'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 4,
        transcriptExcerpt: '看这个工具界面',
        visualSubject: '软件演示',
        speakerLayout: 'pip-rect-right',
        layoutRationale: '测试禁用站位',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'library', componentId: 'kpi-row', props: {}, motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 4,
        endSec: 8,
        transcriptExcerpt: '右边人像羽化',
        visualSubject: '观点展示',
        speakerLayout: 'side-feather-right',
        layoutRationale: '保留启用站位',
        cameraMove: 'slow-push',
        transitionIn: 'reframe-slide',
        bRoll: { mode: 'library', componentId: 'quote-card', props: {}, motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-03',
        startSec: 8,
        endSec: 12,
        transcriptExcerpt: '全出血白板',
        visualSubject: '机制演进',
        speakerLayout: 'pip-canvas-right',
        layoutRationale: '测试禁用站位',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: { mode: 'library', componentId: 'three-step-flow', props: {}, motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });

  const disabledLayouts: SpeakerLayoutPreset[] = ['pip-canvas-right', 'pip-rect-right', 'pip-rect-left'];

  // Default level = error -> pass === false, catches seg-01 & seg-03, ignores enabled seg-02 (side-feather-right)
  const hardReport = lintStoryboard(sb, { disabledLayouts });
  assert.equal(hardReport.pass, false);
  assert.equal(hardReport.errors.length, 2);
  assert.deepEqual(
    hardReport.errors.map((e) => e.segmentId),
    ['seg-01', 'seg-03'],
  );
  assert.ok(hardReport.errors.every((e) => e.kind === 'disabled-layout'));

  // Warning mode (used by validate:all legacy scan) keeps pass === true
  const warnReport = lintStoryboard(sb, { disabledLayouts, disabledLayoutLevel: 'warning' });
  assert.equal(warnReport.pass, true);
  assert.equal(warnReport.warnings.filter((w) => w.kind === 'disabled-layout').length, 2);

  // Re-enabling clears all disabled-layout issues
  const cleanReport = lintStoryboard(sb, { disabledLayouts: [] });
  assert.equal(cleanReport.pass, true);
  assert.equal(cleanReport.errors.length, 0);
});

test('Batch 15-4: 360px circular PiP geometry + exact 16:9->1:1 & 9:16->1:1 centering with head-and-shoulders anchor and zero black edges', () => {
  // 16:9 geometry checks (360x360px, scale 1.08)
  for (const preset of ['pip-corner', 'pip-canvas', 'pip-canvas-right'] as const) {
    const aroll = STAGING_GEOMETRY['16:9'][preset].aroll;
    assert.equal(Math.round((aroll.w / 100) * 1920), 360, `${preset} width should be 360px`);
    assert.equal(Math.round((aroll.h / 100) * 1080), 360, `${preset} height should be 360px`);
    assert.equal(aroll.radiusPx, 180, `${preset} radiusPx should be 180`);
    assert.equal(aroll.scale, 1.08, `${preset} scale should be 1.08`);
  }
  assert.equal(STAGING_GEOMETRY['16:9']['pip-canvas'].aroll.x, 2.2);
  assert.equal(
    Number((STAGING_GEOMETRY['16:9']['pip-canvas-right'].aroll.x + STAGING_GEOMETRY['16:9']['pip-canvas-right'].aroll.w).toFixed(2)),
    97.8,
  );

  // 9:16 geometry checks (clears 15% right interaction rail)
  for (const preset of ['pip-canvas', 'pip-canvas-right'] as const) {
    const aroll = STAGING_GEOMETRY['9:16'][preset].aroll;
    assert.equal(aroll.scale, 1.08);
    assert.ok(aroll.x + aroll.w <= 85, `9:16 ${preset} must clear right 15% rail`);
  }

  // Verify exact horizontal centering & zero black edges across diverse speakerFocus points on 16:9 video
  const testFoci = [
    { x: 0.35, y: 0.30 },
    { x: 0.48, y: 0.33 },
    { x: 0.54, y: 0.35 },
    { x: 0.65, y: 0.40 },
    { x: 0.78, y: 0.28 },
  ];

  for (const focus of testFoci) {
    const { sandbox, box, video } = createCameraSandbox(1920, 1080);
    const tl = (sandbox as unknown as { KFTimeline: { timeline: (o: unknown) => { time: (t: number) => void } } })
      .KFTimeline.timeline({ paused: true });
    const schedule = [
      {
        segmentId: 'seg-01',
        startSec: 0,
        endSec: 3,
        transitionIn: 'hard-cut',
        cameraMove: 'static',
        rect: { ...STAGING_GEOMETRY['16:9']['full-center'].aroll, featherLeftPct: 0, featherRightPct: 0, featherTopPct: 0, featherBottomPct: 0 },
      },
      {
        segmentId: 'seg-02',
        startSec: 3,
        endSec: 6,
        transitionIn: 'reframe-slide',
        cameraMove: 'static',
        rect: { ...STAGING_GEOMETRY['16:9']['pip-canvas'].aroll, featherLeftPct: 0, featherRightPct: 0, featherTopPct: 0, featherBottomPct: 0 },
      },
    ];
    (sandbox as unknown as { setupARollCamera: (...args: unknown[]) => void }).setupARollCamera(tl, 6, schedule, focus);

    // Steady circular PiP at t = 4.5s
    tl.time(4.5);
    assert.equal(box.classList.contains('is-circle'), true);
    const objPos = parsePctPair(video.style.objectPosition ?? '');
    const origin = parsePctPair(video.style.transformOrigin ?? '');
    const { txPct, tyPct, scale } = parseTransform(video.style.transform ?? '');
    assert.ok(Math.abs(scale - 1.08) < 1e-3);

    // Zero black-edge invariant on normalized <video> element edges [0, 1]
    const tx = txPct / 100;
    const ty = tyPct / 100;
    const xLeft = origin.x - origin.x * scale + tx;
    const xRight = origin.x + (1 - origin.x) * scale + tx;
    const yTop = origin.y - origin.y * scale + ty;
    const yBot = origin.y + (1 - origin.y) * scale + ty;
    assert.ok(xLeft <= 1e-4 && xRight >= 1 - 1e-4, `horizontal black edge for focus=${JSON.stringify(focus)}: [${xLeft}, ${xRight}]`);
    assert.ok(yTop <= 1e-4 && yBot >= 1 - 1e-4, `vertical black edge for focus=${JSON.stringify(focus)}: [${yTop}, ${yBot}]`);

    // For all focus.x inside [0.28125, 0.71875], speaker face must land at exact 50% horizontal center!
    const bxAfterCover = (16 / 9) * focus.x - (7 / 9) * objPos.x;
    const finalFaceX = origin.x + (bxAfterCover - origin.x) * scale + tx;
    if (focus.x >= 0.29 && focus.x <= 0.71) {
      assert.ok(Math.abs(finalFaceX - 0.5) < 0.005, `expected centered face at 0.5 for focus.x=${focus.x}, got ${finalFaceX}`);
    }

    // Backward-seek determinism check across reframe-slide midpoint
    tl.time(3.23);
    const midTransform1 = video.style.transform;
    const midObjPos1 = video.style.objectPosition;
    tl.time(5.5);
    tl.time(3.23);
    assert.equal(video.style.transform, midTransform1);
    assert.equal(video.style.objectPosition, midObjPos1);
  }

  // Portrait 9:16 video inside 9:16 pip-canvas circle uses vertical objectPosition centering to y=0.35
  {
    const { sandbox, video } = createCameraSandbox(1080, 1920);
    const tl = (sandbox as unknown as { KFTimeline: { timeline: (o: unknown) => { time: (t: number) => void } } })
      .KFTimeline.timeline({ paused: true });
    const focus = { x: 0.5, y: 0.30 };
    const schedule = [
      {
        segmentId: 'seg-01',
        startSec: 0,
        endSec: 4,
        transitionIn: 'hard-cut',
        cameraMove: 'static',
        rect: { ...STAGING_GEOMETRY['9:16']['pip-canvas'].aroll, featherLeftPct: 0, featherRightPct: 0, featherTopPct: 0, featherBottomPct: 0 },
      },
    ];
    (sandbox as unknown as { setupARollCamera: (...args: unknown[]) => void }).setupARollCamera(tl, 4, schedule, focus);
    tl.time(2.0);
    const objPos = parsePctPair(video.style.objectPosition ?? '');
    const byAfterCover = (16 / 9) * focus.y - (7 / 9) * objPos.y;
    assert.ok(Math.abs(byAfterCover - 0.35) < 0.005, `portrait source should center focus.y at 0.35, got ${byAfterCover}`);
  }
});
