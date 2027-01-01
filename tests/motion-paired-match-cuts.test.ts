import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  ProjectConfigSchema,
  SharedTransitionSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  CAMERA_MOVE_SPECS,
  SHARED_TRANSITION_SPECS,
  SLOT_EFFECT_SPECS,
  SPEAKER_LAYOUT_SPECS,
  TRANSITION_IN_SPECS,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  deriveStructuralSfxCues,
  emitSlotMountChoreographyScript,
  formatInspectMarkdown,
  inspectCatalogItem,
  inspectCatalogItems,
  lintStoryboard,
  searchCatalog,
} from '@studio/compiler';

function makeMockProject() {
  return ProjectConfigSchema.parse({
    projectId: 'b21-match-cuts',
    title: 'Batch 21 Paired Cross-Segment Match Cuts',
    aspectRatio: '16:9',
    themeId: 'studio-obsidian',
    subtitleStyle: 'cinema-clean',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'subtitles.srt',
    durationSec: 16,
    fps: 30,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.35 },
  });
}

function makeMockTranscript() {
  return TranscriptFileSchema.parse({
    projectId: 'b21-match-cuts',
    sourceSrt: 'subtitles.srt',
    durationSec: 16,
    cues: [
      { index: 1, startSec: 0, endSec: 4, text: '先看真实网页里的这一块核心数据，我们把它单独抽出来讲' },
      { index: 2, startSec: 4, endSec: 8, text: '表面上看起来很省事，其实翻过来真相完全相反' },
      { index: 3, startSec: 8, endSec: 12, text: '接下来直接点进去看这四个核心模块里的第二个功能' },
      { index: 4, startSec: 12, endSec: 16, text: '翻开背面就能看到真实的量化提效成果' },
    ],
  });
}

function makeChainedStoryboard() {
  return StoryboardSchema.parse({
    version: '1.0',
    projectId: 'b21-match-cuts',
    title: 'Batch 21 Paired Cross-Segment Match Cuts',
    aspectRatio: '16:9',
    themeId: 'studio-obsidian',
    subtitleStyle: 'cinema-clean',
    durationSec: 16,
    approvedByUser: true,
    directorNotes: ['验证 extract-box / flip-to-next / zoom-into-target 链式自动配对与跨镜运行时'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 4,
        transcriptExcerpt: '先看真实网页里的这一块核心数据，我们把它单独抽出来讲',
        visualSubject: '网页聚焦后焦点框原地抽离',
        speakerLayout: 'pip-canvas',
        layoutRationale: '全出血画布展示网页证据',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'media-stage',
          durSec: 3.6,
          sharedTransition: {
            mode: 'extract-box',
            durSec: 0.5,
            accentRim: true,
          },
          props: {
            media: 'assets/page.png',
            focus: [{ x: 54, y: 48, w: 38, h: 26, scale: 1.5, tag: 'KEY', label: '核心区', at: 0.5 }],
          },
          motionRationale: '高亮焦点框抽离切入下镜 KPI',
        },
      },
      {
        id: 'seg-02',
        startSec: 4,
        endSec: 8,
        transcriptExcerpt: '表面上看起来很省事，其实翻过来真相完全相反',
        visualSubject: '抽离后主卡再 3D 翻面切真相',
        speakerLayout: 'pip-canvas',
        layoutRationale: '连续白板展示被抽离的核心数据并翻面反转',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'kpi-row',
          durSec: 3.5,
          sharedTransition: {
            mode: 'flip-to-next',
            axis: 'y',
            direction: 1,
            durSec: 0.54,
          },
          props: {
            items: [
              { value: '68%', label: '耗时降低' },
              { value: '3.2x', label: '产能提升' },
            ],
          },
          motionRationale: '接收抽离焦点框，镜尾 3D 翻面切至下一镜',
        },
      },
      {
        id: 'seg-03',
        startSec: 8,
        endSec: 12,
        transcriptExcerpt: '接下来直接点进去看这四个核心模块里的第二个功能',
        visualSubject: '多格模块朝局部靶点推穿',
        speakerLayout: 'pip-canvas',
        layoutRationale: '连续白板展示模块总览并局部推穿',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'bento-grid',
          durSec: 3.5,
          sharedTransition: {
            mode: 'zoom-into-target',
            targetRect: { x: 58, y: 22, w: 30, h: 28 },
            durSec: 0.48,
          },
          props: {
            cells: [
              { tag: '01', title: '粗剪', body: '声学三件套' },
              { tag: '02', title: '分镜', body: '四轨路由' },
              { tag: '03', title: '动效', body: '确定性引擎' },
              { tag: '04', title: '渲染', body: '离线混音' },
            ],
          },
          motionRationale: '翻面落地后朝右上模块推穿切入下镜',
        },
      },
      {
        id: 'seg-04',
        startSec: 12,
        endSec: 16,
        transcriptExcerpt: '翻开背面就能看到真实的量化提效成果',
        visualSubject: '推穿吐出详情成果卡',
        speakerLayout: 'pip-canvas',
        layoutRationale: '承接推穿动量展示详细成果',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'card-flip-reveal',
          durSec: 3.6,
          props: {
            cards: [
              { frontTag: 'ACTION', frontTitle: '自动分镜', backMetric: '-68%', backLabel: '手调耗时' },
              { frontTag: 'ACTION', frontTitle: '离线混音', backMetric: '-14 LUFS', backLabel: '母带达标' },
            ],
          },
          motionRationale: '承接 zoom-into-target 动量落位',
        },
      },
    ],
  });
}

test('Batch 21-1: SharedTransitionSchema validates all 8 modes and rect requirements', () => {
  assert.equal(SharedTransitionSchema.parse({ mode: 'flip-to-next' }).mode, 'flip-to-next');
  assert.equal(SharedTransitionSchema.parse({ mode: 'zoom-into-target', zoomScale: 3.0 }).zoomScale, 3.0);
  assert.equal(SharedTransitionSchema.parse({ mode: 'extract-box', accentRim: false }).accentRim, false);
  assert.equal(SharedTransitionSchema.parse({ mode: 'swap' }).mode, 'swap');
  assert.equal(SharedTransitionSchema.parse({ mode: 'demote-backdrop', scale: 0.94 }).scale, 0.94);
  // absorb & expand-from allow omitted rects so compiler can auto-resolve from paired / primary slot
  assert.equal(SharedTransitionSchema.parse({ mode: 'absorb', keepSource: true }).keepSource, true);
  assert.equal(SharedTransitionSchema.parse({ mode: 'expand-from' }).mode, 'expand-from');

  assert.throws(() => SharedTransitionSchema.parse({ mode: 'dock' }), /targetRect/);
});

test('Batch 21-2: Compiler auto-pairs chained match-cuts, infers media-frame focal rect, and preserves lean bundles', () => {
  const project = makeMockProject();
  const transcript = makeMockTranscript();
  const sb = makeChainedStoryboard();

  const timeline = compileStoryboardToTimeline({ project, transcript, storyboard: sb });
  assert.equal(timeline.bRollTrack.length, 4);

  const [c1, c2, c3, c4] = timeline.bRollTrack;
  assert.equal(c1!.sharedTransition?.mode, 'extract-box');
  assert.equal(c1!.sharedTransition?.role, 'exit');
  assert.equal(c1!.exitEffect, 'none');

  assert.equal(c2!.sharedTransitionIn?.mode, 'extract-box');
  assert.equal(c2!.sharedTransitionIn?.role, 'enter');
  assert.equal(c2!.enterEffect, 'none');
  assert.equal(c2!.sharedTransition?.mode, 'flip-to-next');
  assert.equal(c2!.sharedTransition?.role, 'exit');
  assert.equal(c2!.exitEffect, 'none');

  assert.equal(c3!.sharedTransitionIn?.mode, 'flip-to-next');
  assert.equal(c3!.sharedTransitionIn?.role, 'enter');
  assert.equal(c3!.sharedTransition?.mode, 'zoom-into-target');
  assert.equal(c3!.sharedTransition?.role, 'exit');

  assert.equal(c4!.sharedTransitionIn?.mode, 'zoom-into-target');
  assert.equal(c4!.sharedTransitionIn?.role, 'enter');
  assert.equal(c4!.enterEffect, 'none');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b21-compile-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'mock-mp4');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'page.png'), 'mock-png');

    const { outDir } = compileTimelineToHyperFrames({
      timeline,
      projectDir: tmpDir,
      studioRoot: process.cwd(),
      buildProxies: false,
    });
    const stageJs = fs.readFileSync(path.join(outDir, 'stage.js'), 'utf8');
    assert.ok(stageJs.includes('attachSharedTransition'));
    assert.ok(stageJs.includes("mode === 'extract-box'"));
    assert.ok(stageJs.includes("mode === 'flip-to-next'"));
    assert.ok(stageJs.includes("mode === 'zoom-into-target'"));

    // Verify media-frame stop { x: 54, y: 48, w: 38, h: 26 } was auto-inferred & propagated onto c2.sharedTransitionIn
    const stageMatch = /var STAGE_DATA = (\{[\s\S]*?\n\});/.exec(stageJs);
    assert.ok(stageMatch, 'STAGE_DATA JSON should be embedded in stage.js');
    const stageData = JSON.parse(stageMatch[1]!);
    assert.deepEqual(stageData.clips[0].sharedTransition.targetRect, { x: 54, y: 48, w: 38, h: 26 });
    assert.deepEqual(stageData.clips[1].sharedTransitionIn.targetRect, { x: 54, y: 48, w: 38, h: 26 });
    assert.equal(stageData.clips[0].effectiveEndSec, 4.5);
    assert.equal(stageData.clips[1].effectiveEndSec, 8.54);
    assert.equal(stageData.clips[2].effectiveEndSec, 12.48);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Lean emission check: when no sharedTransition is used, attachSharedTransition is omitted
  const leanScript = emitSlotMountChoreographyScript(
    { cameraInOut: 'cameraInOut', snapSettle: 'snapSettle', softLand: 'softLand', accelExit: 'accelExit' },
    { usedEffects: new Set(['wipe-up', 'push-from-right']) },
  );
  assert.ok(!leanScript.includes('function attachSharedTransition'), 'unused sharedTransition should be tree-shaken');
});

test('Batch 21-3: Deterministic runtime scrubbing across extract-box, flip-to-next, and zoom-into-target', () => {
  const kfTimelineCode = fs.readFileSync(path.join(process.cwd(), 'packages/runtime/kf-timeline.js'), 'utf8');
  const slotScript = emitSlotMountChoreographyScript({
    cameraInOut: 'cameraInOut',
    snapSettle: 'snapSettle',
    softLand: 'softLand',
    accelExit: 'accelExit',
  });

  const makeSlotEl = (id: string) => ({
    id,
    nodeType: 1,
    style: {
      opacity: '',
      transform: '',
      transformOrigin: '',
      borderRadius: '',
      boxShadow: '',
      zIndex: '',
      filter: '',
    },
    setAttribute() {},
    appendChild() {},
  });

  const slots: Record<string, ReturnType<typeof makeSlotEl>> = {
    'slot-c1': makeSlotEl('slot-c1'),
    'slot-c2': makeSlotEl('slot-c2'),
    'slot-c3': makeSlotEl('slot-c3'),
    'slot-c4': makeSlotEl('slot-c4'),
  };

  const sandbox: Record<string, unknown> = {
    window: {} as Record<string, unknown>,
    document: {
      getElementById: (id: string) => slots[id] ?? null,
    },
    STAGE_DATA: {
      width: 1920,
      height: 1080,
      durationSec: 16,
      clips: [
        {
          id: 'c1',
          mode: 'library',
          componentId: 'mock',
          startSec: 0,
          endSec: 4,
          effectiveStartSec: 0,
          effectiveEndSec: 4.5,
          animateDurSec: 3.6,
          enterEffect: 'none',
          exitEffect: 'none',
          rect: { x: 0, y: 0, w: 100, h: 100, ratio: '16:9' },
          sharedTransition: { mode: 'extract-box', role: 'exit', durSec: 0.5, targetRect: { x: 54, y: 48, w: 38, h: 26 }, accentRim: true },
        },
        {
          id: 'c2',
          mode: 'library',
          componentId: 'mock',
          startSec: 4,
          endSec: 8,
          effectiveStartSec: 4,
          effectiveEndSec: 8.54,
          animateDurSec: 3.5,
          enterEffect: 'none',
          exitEffect: 'none',
          rect: { x: 0, y: 0, w: 100, h: 100, ratio: '16:9' },
          sharedTransitionIn: { mode: 'extract-box', role: 'enter', durSec: 0.5, targetRect: { x: 54, y: 48, w: 38, h: 26 }, accentRim: true },
          sharedTransition: { mode: 'flip-to-next', role: 'exit', durSec: 0.54, axis: 'y', direction: 1 },
        },
        {
          id: 'c3',
          mode: 'library',
          componentId: 'mock',
          startSec: 8,
          endSec: 12,
          effectiveStartSec: 8,
          effectiveEndSec: 12.48,
          animateDurSec: 3.5,
          enterEffect: 'none',
          exitEffect: 'none',
          rect: { x: 0, y: 0, w: 100, h: 100, ratio: '16:9' },
          sharedTransitionIn: { mode: 'flip-to-next', role: 'enter', durSec: 0.54, axis: 'y', direction: 1 },
          sharedTransition: { mode: 'zoom-into-target', role: 'exit', durSec: 0.48, targetRect: { x: 58, y: 22, w: 30, h: 28 } },
        },
        {
          id: 'c4',
          mode: 'library',
          componentId: 'mock',
          startSec: 12,
          endSec: 16,
          effectiveStartSec: 12,
          effectiveEndSec: 16,
          animateDurSec: 3.6,
          enterEffect: 'none',
          exitEffect: 'none',
          rect: { x: 0, y: 0, w: 100, h: 100, ratio: '16:9' },
          sharedTransitionIn: { mode: 'zoom-into-target', role: 'enter', durSec: 0.48, targetRect: { x: 58, y: 22, w: 30, h: 28 } },
        },
      ],
    },
    Math,
    Number,
    String,
    Array,
    Object,
    isFinite,
  };
  (sandbox.window as Record<string, unknown>).KF = { mock: () => {} };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfTimelineCode, sandbox);
  vm.runInContext(
    `var tl = window.KFTimeline.timeline({ paused: true });
     tl.duration(16);
     ${slotScript}
     tl.set({}, {}, 16);
     window.__tl = tl;`,
    sandbox,
  );

  const tl = (sandbox.window as { __tl: { seek: (t: number) => void } }).__tl;

  // 1. Mid extract-box (t = 4.25): c1 recedes below (zIndex 24), c2 detaches above (zIndex 30) with accent rim
  tl.seek(4.25);
  assert.equal(slots['slot-c1']!.style.zIndex, '24');
  assert.match(slots['slot-c1']!.style.transform, /scale\(0\.9/);
  assert.equal(slots['slot-c2']!.style.zIndex, '30');
  assert.ok(slots['slot-c2']!.style.boxShadow.includes('--kf-color-accent'));
  assert.equal(Number(slots['slot-c2']!.style.opacity), 1);

  // 2. Flip-to-next first half (t = 8.15, p < 0.5): c2 rotates >0deg, c3 strictly hidden
  tl.seek(8.15);
  assert.equal(Number(slots['slot-c2']!.style.opacity), 1);
  assert.match(slots['slot-c2']!.style.transform, /rotateY\([0-9.]+deg\)/);
  assert.equal(Number(slots['slot-c3']!.style.opacity), 0);

  // 3. Flip-to-next second half (t = 8.40, p > 0.5): c2 strictly hidden, c3 rotates from negative deg -> 0
  tl.seek(8.40);
  assert.equal(Number(slots['slot-c2']!.style.opacity), 0);
  assert.equal(Number(slots['slot-c3']!.style.opacity), 1);
  assert.match(slots['slot-c3']!.style.transform, /rotateY\(-[0-9.]+deg\)/);

  // 4. Zoom-into-target first phase (t = 12.12, p = 0.25 < 0.34): c3 zooms in, c4 still hidden
  tl.seek(12.12);
  assert.match(slots['slot-c3']!.style.transform, /scale\(1\./);
  assert.equal(Number(slots['slot-c4']!.style.opacity), 0);

  // 5. Zoom-into-target second phase (t = 12.35): c4 emerging with forward momentum scale < 1
  tl.seek(12.35);
  assert.ok(Number(slots['slot-c4']!.style.opacity) > 0.5);
  assert.match(slots['slot-c4']!.style.transform, /scale\(0\./);

  // 6. Reverse scrub from t = 13.5 back to steady middle of c2 (t = 6.0): zero residual transform/shadow/blur
  tl.seek(13.5);
  tl.seek(6.0);
  assert.equal(Number(slots['slot-c2']!.style.opacity), 1);
  assert.equal(slots['slot-c2']!.style.transform, '');
  assert.equal(slots['slot-c2']!.style.boxShadow, '');
  assert.equal(slots['slot-c2']!.style.borderRadius, '');
  assert.equal(Number(slots['slot-c1']!.style.opacity), 0);
  assert.equal(Number(slots['slot-c3']!.style.opacity), 0);
  assert.equal(Number(slots['slot-c4']!.style.opacity), 0);
});

test('Batch 21-4: Structural SFX and lint warnings cover the 3 new match-cut modes', () => {
  const sb = makeChainedStoryboard();
  const sfxCues = deriveStructuralSfxCues(sb);
  assert.ok(sfxCues.some((c) => c.segmentId === 'seg-01' && c.cat === 'pop'), 'extract-box should emit pop lift cue');
  assert.ok(sfxCues.some((c) => c.segmentId === 'seg-02' && c.cat === 'flip'), 'flip-to-next should emit flip SFX');
  assert.ok(sfxCues.some((c) => c.segmentId === 'seg-03' && c.cat === 'whoosh'), 'zoom-into-target should emit whoosh SFX');

  // Lint warns when flip-to-next is on the final segment or followed by mode: "none"
  const badSb = StoryboardSchema.parse({
    ...sb,
    segments: [
      { ...sb.segments[0]!, bRoll: { ...sb.segments[0]!.bRoll, sharedTransition: { mode: 'flip-to-next' } } },
      { ...sb.segments[1]!, bRoll: { mode: 'none', motionRationale: '空镜' } },
      { ...sb.segments[2]! },
      { ...sb.segments[3]!, bRoll: { ...sb.segments[3]!.bRoll, sharedTransition: { mode: 'extract-box' } } },
    ],
  });
  const lint = lintStoryboard(badSb);
  assert.ok(
    lint.warnings.some((w) => w.segmentId === 'seg-01' && w.kind === 'scene-continuity'),
    'should warn when flip-to-next is followed by mode="none"',
  );
  assert.ok(
    lint.warnings.some((w) => w.segmentId === 'seg-04' && w.kind === 'scene-continuity'),
    'should warn when extract-box is declared on the last segment',
  );
});

test('Batch 21-5: Unified catalog-inspect covers all slot choreography modes + annotations + camera/transition/slot/layout grammar', () => {
  const root = process.cwd();
  assert.equal(SHARED_TRANSITION_SPECS.length, 10);
  assert.equal(TRANSITION_IN_SPECS.length, 4);
  assert.equal(SLOT_EFFECT_SPECS.length, 23);
  assert.equal(CAMERA_MOVE_SPECS.length, 9);
  assert.equal(SPEAKER_LAYOUT_SPECS.length, 13);

  // Direct lookup for the paired match-cut & choreography modes
  const res = inspectCatalogItems(root, ['zoom-into-target', 'flip-to-next', 'extract-box', 'swap', 'demote-backdrop', 'annotations']);
  assert.equal(res.every((r) => r.found && r.entry?.kind === 'shared-transition'), true);
  const md = formatInspectMarkdown(res);
  assert.ok(md.includes('### `zoom-into-target` · [卡槽编排与标注]'));
  assert.ok(md.includes('### `flip-to-next` · [卡槽编排与标注]'));
  assert.ok(md.includes('### `extract-box` · [卡槽编排与标注]'));
  assert.ok(md.includes('### `demote-backdrop` · [卡槽编排与标注]'));
  assert.ok(md.includes('### `annotations` · [卡槽编排与标注]'));

  // Explicit prefix disambiguation for cross-layer crash-zoom-punch
  assert.equal(inspectCatalogItem(root, 'crash-zoom-punch').entry?.kind, 'library');
  assert.equal(inspectCatalogItem(root, 'crash-zoom-punch').entry?.id, 'media-crash-zoom');
  assert.equal(inspectCatalogItem(root, 'camera-move:crash-zoom-punch').entry?.kind, 'camera-move');
  assert.equal(inspectCatalogItem(root, 'slot-effect:crash-zoom-punch').entry?.kind, 'slot-effect');

  // Kind filter & Chinese semantic search
  assert.equal(searchCatalog(root, { kind: 'shared' }).length, 9);
  assert.equal(searchCatalog(root, { kind: 'transition' }).length, 4);
  assert.equal(searchCatalog(root, { kind: 'slot-effect' }).length, 23);
  assert.equal(searchCatalog(root, { kind: 'camera-move' }).length, 10);
  assert.equal(searchCatalog(root, { kind: 'layout' }).length, 13);

  const matchCutHits = searchCatalog(root, { query: '匹配切' });
  const ids = matchCutHits.map((e) => e.id);
  assert.ok(ids.includes('zoom-into-target'));
  assert.ok(ids.includes('extract-box'));
});

test('Batch 21-6: extract-box with accentRim:false suppresses outer slot shadow/fade and pairs cleanly with handoff props', () => {
  const kfTimelineCode = fs.readFileSync(
    path.join(process.cwd(), 'packages/runtime/kf-timeline.js'),
    'utf8',
  );
  const slotScript = emitSlotMountChoreographyScript({
    cameraInOut: 'cameraInOut',
    snapSettle: 'snapSettle',
    softLand: 'softLand',
    accelExit: 'accelExit',
  });

  interface FakeEl {
    id: string;
    nodeType: number;
    style: Record<string, string>;
    dataset: Record<string, string>;
    getAttribute: (k: string) => string | null;
    setAttribute: (k: string, v: string) => void;
    removeAttribute: (k: string) => void;
    appendChild: (c: unknown) => unknown;
    cloneNode: () => FakeEl;
  }
  const makeEl = (id: string): FakeEl => {
    const attrs: Record<string, string> = {};
    const el: FakeEl = {
      id,
      nodeType: 1,
      style: { opacity: '0', transform: '', transformOrigin: '', boxShadow: '', borderRadius: '', filter: '', zIndex: '' },
      dataset: {},
      getAttribute: (k: string) => attrs[k] ?? null,
      setAttribute: (k: string, v: string) => {
        attrs[k] = String(v);
      },
      removeAttribute: (k: string) => {
        delete attrs[k];
      },
      appendChild: (c: unknown) => c,
      cloneNode: () => makeEl(`${id}-clone`),
    };
    return el;
  };

  const slots: Record<string, FakeEl> = {
    'slot-g1': makeEl('slot-g1'),
    'slot-r2': makeEl('slot-r2'),
  };
  const stageData = {
    width: 1920,
    height: 1080,
    durationSec: 6,
    clips: [
      {
        id: 'g1',
        segmentId: 'seg-01',
        role: 'primary',
        mode: 'library',
        componentId: 'circular-gallery',
        startSec: 0,
        endSec: 2,
        animateDurSec: 2,
        effectiveStartSec: 0,
        effectiveAnimateDurSec: 2,
        effectiveEndSec: 2.5,
        enterEffect: 'none',
        exitEffect: 'none',
        rect: { x: 0, y: 0, w: 100, h: 100, ratio: '16:9', layer: 'front' },
        sharedTransition: {
          mode: 'extract-box',
          role: 'exit',
          durSec: 0.5,
          targetRect: { x: 30, y: 10, w: 40, h: 76 },
          accentRim: false,
        },
        props: {},
      },
      {
        id: 'r2',
        segmentId: 'seg-02',
        role: 'primary',
        mode: 'library',
        componentId: 'reflective-card',
        startSec: 2,
        endSec: 6,
        animateDurSec: 4,
        effectiveStartSec: 2,
        effectiveAnimateDurSec: 4,
        effectiveEndSec: 6,
        enterEffect: 'none',
        exitEffect: 'none',
        rect: { x: 5, y: 14, w: 34, h: 66, ratio: '9:16', layer: 'front' },
        sharedTransitionIn: {
          mode: 'extract-box',
          role: 'enter',
          durSec: 0.5,
          targetRect: { x: 30, y: 10, w: 40, h: 76 },
          accentRim: false,
        },
        props: {},
      },
    ],
  };

  const sandbox: Record<string, unknown> = {
    window: {},
    document: {
      getElementById: (id: string) => slots[id] ?? null,
    },
    STAGE_DATA: stageData,
    createCarouselBlurController: () => ({ setBlur: () => {} }),
    easeTokens: {
      snapSettle: 'power3.out',
      softLand: 'power2.out',
      accelExit: 'power2.in',
      cameraInOut: 'power2.inOut',
    },
    Math,
    Number,
    String,
    Array,
    Object,
    isFinite,
    console,
  };
  (sandbox.window as Record<string, unknown>).KF = {
    'circular-gallery': () => {},
    'reflective-card': () => {},
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfTimelineCode, sandbox);
  vm.runInContext(
    `var tl = window.KFTimeline.timeline({ paused: true });
     tl.duration(6);
     ${slotScript}
     tl.set({}, {}, 6);
     window.__tl = tl;`,
    sandbox,
  );

  const tl = (sandbox.window as { __tl: { seek: (t: number) => void } }).__tl;

  // Early handoff (t = 2.02, p = 0.04): solid opacity 1, zero outer-slot boxShadow & borderRadius
  tl.seek(2.02);
  assert.equal(Number(slots['slot-r2']!.style.opacity), 1);
  assert.equal(slots['slot-r2']!.style.boxShadow, '');
  assert.equal(slots['slot-r2']!.style.borderRadius, '');
  assert.equal(slots['slot-r2']!.style.zIndex, '30');
  assert.equal(slots['slot-g1']!.style.zIndex, '24');

  // Mid-flight (t = 2.25, p = 0.5): still zero outer-slot shadow box
  tl.seek(2.25);
  assert.equal(slots['slot-r2']!.style.boxShadow, '');
  assert.equal(Number(slots['slot-r2']!.style.opacity), 1);

  // Reverse scrub back before handoff (t = 1.0): clean reset
  tl.seek(1.0);
  assert.equal(Number(slots['slot-g1']!.style.opacity), 1);
  assert.equal(Number(slots['slot-r2']!.style.opacity), 0);

  // Verify component handoff props & responsive slot padding in ui-lib
  const galleryJs = fs.readFileSync(path.join(process.cwd(), 'ui-lib/components/circular-gallery.js'), 'utf8');
  const reflectiveJs = fs.readFileSync(path.join(process.cwd(), 'ui-lib/components/reflective-card.js'), 'utf8');
  const reflectiveCss = fs.readFileSync(path.join(process.cwd(), 'ui-lib/components/reflective-card.css'), 'utf8');
  assert.ok(galleryJs.includes("'extractExit'"), 'circular-gallery should support extractExit');
  assert.ok(reflectiveJs.includes("'skipEnter'"), 'reflective-card should support skipEnter');
  assert.ok(reflectiveJs.includes("'cardScale'"), 'reflective-card should support cardScale');
  assert.match(reflectiveCss, /padding:\s*5\.5%\s+5%/, 'reflective-card 9:16 padding should scale to slot width');
  assert.match(reflectiveCss, /overflow:\s*visible/, 'reflective-card root should allow 3D tilt overflow');
});

test('Batch 21-7: dock suppresses outer-slot boxShadow when shadow:false or borderRadiusPx:0 while preserving default card shadow', () => {
  const parsedNoShadow = SharedTransitionSchema.parse({
    mode: 'dock',
    targetRect: { x: 4, y: 16, w: 36, h: 30 },
    shadow: false,
  });
  assert.equal(parsedNoShadow.shadow, false);

  const kfTimelineCode = fs.readFileSync(
    path.join(process.cwd(), 'packages/runtime/kf-timeline.js'),
    'utf8',
  );
  const slotScript = emitSlotMountChoreographyScript({
    cameraInOut: 'cameraInOut',
    snapSettle: 'snapSettle',
    softLand: 'softLand',
    accelExit: 'accelExit',
  });

  interface FakeEl {
    id: string;
    nodeType: number;
    style: Record<string, string>;
    dataset: Record<string, string>;
    getAttribute: (k: string) => string | null;
    setAttribute: (k: string, v: string) => void;
    removeAttribute: (k: string) => void;
    appendChild: (c: unknown) => unknown;
    cloneNode: () => FakeEl;
  }
  const makeEl = (id: string): FakeEl => {
    const attrs: Record<string, string> = {};
    return {
      id,
      nodeType: 1,
      style: { opacity: '0', transform: '', transformOrigin: '', boxShadow: '', borderRadius: '', filter: '', zIndex: '' },
      dataset: {},
      getAttribute: (k: string) => attrs[k] ?? null,
      setAttribute: (k: string, v: string) => {
        attrs[k] = String(v);
      },
      removeAttribute: (k: string) => {
        delete attrs[k];
      },
      appendChild: (c: unknown) => c,
      cloneNode: () => makeEl(`${id}-clone`),
    };
  };

  const slots: Record<string, FakeEl> = {
    'slot-d-rad0': makeEl('slot-d-rad0'),
    'slot-d-shadow-false': makeEl('slot-d-shadow-false'),
    'slot-d-default': makeEl('slot-d-default'),
  };

  const makeDockClip = (id: string, stExtra: Record<string, unknown>) => ({
    id,
    segmentId: 'seg-01',
    role: 'primary',
    mode: 'library',
    componentId: 'clean-heading',
    startSec: 0,
    endSec: 1.5,
    animateDurSec: 1.5,
    effectiveStartSec: 0,
    effectiveAnimateDurSec: 1.5,
    effectiveEndSec: 4,
    enterEffect: 'none',
    exitEffect: 'none',
    rect: { x: 10, y: 10, w: 80, h: 64, ratio: '16:9', layer: 'front' },
    sharedTransition: {
      mode: 'dock',
      targetRect: { x: 2, y: 16, w: 40, h: 32 },
      durSec: 0.48,
      keepVisibleUntilSec: 4,
      ...stExtra,
    },
    props: {},
  });

  const stageData = {
    width: 1920,
    height: 1080,
    durationSec: 4,
    clips: [
      makeDockClip('d-rad0', { borderRadiusPx: 0 }),
      makeDockClip('d-shadow-false', { borderRadiusPx: 16, shadow: false }),
      makeDockClip('d-default', { borderRadiusPx: 16 }),
    ],
  };

  const sandbox: Record<string, unknown> = {
    window: {},
    document: { getElementById: (id: string) => slots[id] ?? null },
    STAGE_DATA: stageData,
    createCarouselBlurController: () => ({ setBlur: () => {} }),
    easeTokens: {
      snapSettle: 'power3.out',
      softLand: 'power2.out',
      accelExit: 'power2.in',
      cameraInOut: 'power2.inOut',
    },
    Math,
    Number,
    String,
    Array,
    Object,
    isFinite,
    console,
  };
  (sandbox.window as Record<string, unknown>).KF = {
    'clean-heading': () => {},
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfTimelineCode, sandbox);
  vm.runInContext(
    `var tl = window.KFTimeline.timeline({ paused: true });
     tl.duration(4);
     ${slotScript}
     tl.set({}, {}, 4);
     window.__tl = tl;`,
    sandbox,
  );

  const tl = (sandbox.window as { __tl: { seek: (t: number) => void } }).__tl;

  // Docked settled state (t = 2.5, past 1.5 + 0.48)
  tl.seek(2.5);
  assert.equal(slots['slot-d-rad0']!.style.boxShadow, '');
  assert.equal(slots['slot-d-rad0']!.style.borderRadius, '');
  assert.equal(slots['slot-d-shadow-false']!.style.boxShadow, '');
  assert.equal(slots['slot-d-shadow-false']!.style.borderRadius, '16.0px');
  assert.match(slots['slot-d-default']!.style.boxShadow ?? '', /var\(--kf-color-shadow\)/);
});
