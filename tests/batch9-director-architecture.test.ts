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
  type ProjectConfig,
  type Storyboard,
  type TranscriptFile,
} from '@studio/schema';
import {
  analyzeAudioProsodyFromPcm,
  buildProjectComponentCandidates,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  deriveStructuralSfxCues,
  getCrossEpisodeCooldownComponents,
  lintStoryboard,
  loadChannelProfile,
  recordEpisodeToChannel,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function makeMockProject(overrides?: Partial<ProjectConfig>): ProjectConfig {
  return ProjectConfigSchema.parse({
    projectId: 'batch9-demo',
    title: 'Batch 9 Director Architecture Verification',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'espresso-amber',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 18,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.35 },
    ...overrides,
  });
}

function makeMockTranscript(overrides?: Partial<TranscriptFile>): TranscriptFile {
  return TranscriptFileSchema.parse({
    projectId: 'batch9-demo',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 18,
    cues: [
      { index: 1, startSec: 0, endSec: 5, text: '先鸟瞰整个系统的三大核心架构' },
      { index: 2, startSec: 5, endSec: 10, text: '再把镜头推近到第一层核心转化引擎' },
      { index: 3, startSec: 10, endSec: 14, text: '紧接着拉出原图证据并叠加结论角标' },
      { index: 4, startSec: 14, endSec: 18, text: '最后让巨型标题穿梭在人物背后定调' },
    ],
    ...overrides,
  });
}

test('Persistent multi-segment scene (sceneId + mode:continue) compiles ordered sceneCues, extends span, derives SFX, and passes lint', () => {
  const project = makeMockProject();
  const transcript = makeMockTranscript();
  const storyboard: Storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: project.projectId,
    title: project.title,
    aspectRatio: '16:9',
    themeId: 'espresso-amber',
    durationSec: 18,
    approvedByUser: true,
    directorNotes: ['验证跨段持久化世界舞台 + 可组合多叠层 + 废弃字段归一化'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 5,
        transcriptExcerpt: '先鸟瞰整个系统的三大核心架构',
        visualSubject: '无限画布全景鸟瞰',
        speakerLayout: 'pip-canvas',
        layoutRationale: '全画布世界舞台',
        cameraMove: 'reframe-slide', // deprecated -> should normalize to static & emit warning
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'world-canvas',
          sceneId: 'arch-world',
          sceneState: 'overview',
          sceneCamera: { x: 50, y: 50, scale: 0.9 },
          props: { title: '架构全景' },
          motionRationale: '建立跨段持久世界舞台',
        },
      },
      {
        id: 'seg-02',
        startSec: 5,
        endSec: 10,
        transcriptExcerpt: '再把镜头推近到第一层核心转化引擎',
        visualSubject: '俯冲聚焦节点 A',
        speakerLayout: 'pip-canvas-right',
        layoutRationale: '真人切右下圆头避开左侧焦点',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'continue',
          sceneRef: 'arch-world',
          sceneState: 'focus-node-a',
          sceneCamera: { x: 25, y: 40, scale: 1.45 },
          sceneData: { activeStep: 1 },
          motionRationale: '不销毁 DOM，沿同一世界舞台推进镜头',
          overlays: [
            {
              componentId: 'keyword-callout',
              slotPlacement: 'overlay-top',
              startOffsetSec: 1.0,
              props: { keyword: '核心转化 ×3.2' },
            },
          ],
        },
      },
      {
        id: 'seg-03',
        startSec: 10,
        endSec: 18,
        transcriptExcerpt: '紧接着拉出原图证据并叠加结论角标',
        visualSubject: '实证截图 + 双轻叠层',
        speakerLayout: 'full-center',
        layoutRationale: '推进左移展示右侧证据',
        cameraMove: 'push-pan-left',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'media-frame',
          props: { mediaSrc: 'assets/proof.png' },
          motionRationale: '真实素材摄影机配原生轻叠层组合',
          overlays: [
            {
              componentId: 'lower-third',
              slotPlacement: 'overlay-bottom',
              startOffsetSec: 0.8,
              props: { name: '实测报告', role: 'N = 48 样本' },
            },
            {
              componentId: 'clean-heading',
              slotPlacement: 'overlay-top',
              startOffsetSec: 1.5,
              props: { title: '效率提升 3.4×' },
            },
          ],
        },
      },
    ],
  });

  // 1. Lint: valid sceneRef passes with 0 errors, catches deprecated cameraMove warning
  const lint = lintStoryboard(storyboard, { project, transcript });
  assert.equal(lint.pass, true);
  assert.ok(lint.warnings.some((w) => w.kind === 'deprecated-field'));

  // 2. Compile storyboard -> timeline
  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });

  // Deprecated cameraMove normalized to 'static'
  assert.equal(timeline.aRoll.segments[0]?.cameraMove, 'static');

  // Persistent scene clip spans seg-01 + seg-02 (0..10s) and carries 2 ordered sceneCues
  const worldClip = timeline.bRollTrack.find((c) => c.sceneId === 'arch-world');
  assert.ok(worldClip);
  assert.equal(worldClip.startSec, 0);
  assert.equal(worldClip.endSec, 10);
  assert.equal(worldClip.sceneCues?.length, 2);
  assert.equal(worldClip.sceneCues?.[0]?.state, 'overview');
  assert.equal(worldClip.sceneCues?.[1]?.state, 'focus-node-a');
  assert.equal(worldClip.sceneCues?.[1]?.camera?.scale, 1.45);

  // Continuation segment did NOT create duplicate primary clip, but DID mount its overlay at startSec + 1.0 = 6.0s
  const contOverlay = timeline.bRollTrack.find((c) => c.segmentId === 'seg-02' && c.componentId === 'keyword-callout');
  assert.ok(contOverlay);
  assert.equal(contOverlay.startSec, 6);
  assert.equal(contOverlay.slotPlacement, 'overlay-top');

  // seg-03 mounted primary media-frame + 2 staggered composable overlays
  const seg3Clips = timeline.bRollTrack.filter((c) => c.segmentId === 'seg-03');
  assert.equal(seg3Clips.length, 3);
  assert.ok(seg3Clips.some((c) => c.mode === 'media-frame'));
  assert.ok(seg3Clips.some((c) => c.componentId === 'lower-third' && c.startSec === 10.8));
  assert.ok(seg3Clips.some((c) => c.componentId === 'clean-heading' && c.startSec === 11.5));

  // Auto-SFX derives continuation transition cue
  const sfxCues = deriveStructuralSfxCues(storyboard);
  assert.ok(sfxCues.some((c) => c.segmentId === 'seg-02' && c.note?.includes('持续舞台推进')));
});

test('Storyboard lint catches orphan continue sceneRef, overlay clutter (>2), and missing depth-sandwich matte', () => {
  const project = makeMockProject(); // no aRollMattePath
  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: project.projectId,
    title: project.title,
    aspectRatio: '16:9',
    durationSec: 12,
    approvedByUser: false,
    directorNotes: ['校验异常分支'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        transcriptExcerpt: '测试孤立续接与三明治告警',
        visualSubject: '孤立 continue',
        speakerLayout: 'full-center',
        layoutRationale: '测试',
        bRoll: {
          mode: 'continue',
          sceneRef: 'missing-scene',
          motionRationale: '应报 scene-continuity error',
        },
      },
      {
        id: 'seg-02',
        startSec: 6,
        endSec: 12,
        transcriptExcerpt: '测试过多叠层与无抠像三明治',
        visualSubject: '景深巨字 + 3 叠层',
        speakerLayout: 'full-center',
        layoutRationale: '测试',
        bRoll: {
          mode: 'library',
          componentId: 'clean-heading',
          slotPlacement: 'behind-speaker',
          props: { title: '100×' },
          motionRationale: '测试景深层告警',
          overlays: [
            { componentId: 'lower-third', slotPlacement: 'overlay-bottom', props: {} },
            { componentId: 'keyword-callout', slotPlacement: 'overlay-top', props: {} },
            { componentId: 'icon-pop', slotPlacement: 'overlay-left', props: {} },
          ],
        },
      },
    ],
  });

  const lint = lintStoryboard(storyboard, { project });
  assert.equal(lint.pass, false);
  assert.ok(lint.errors.some((e) => e.kind === 'scene-continuity'));
  assert.ok(lint.warnings.some((w) => w.kind === 'overlay-density'));
  assert.ok(lint.warnings.some((w) => w.kind === 'depth-sandwich'));
});

test('2.5D Depth Sandwich (#layer-broll-behind-speaker + #layer-aroll-fg matte) & omitUnusedPrimitives compile cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b9-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'mock-mp4');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'speaker-matte.webm'), 'mock-webm');

    const project = makeMockProject({ aRollMattePath: 'assets/speaker-matte.webm' });
    const transcript = makeMockTranscript();
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: project.projectId,
      title: project.title,
      aspectRatio: '16:9',
      durationSec: 8,
      approvedByUser: true,
      directorNotes: ['验证 2.5D 景深三明治与按需裁剪 primitives'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 8,
          transcriptExcerpt: '让巨型标题穿梭在人物背后定调',
          visualSubject: '人物背后巨字',
          speakerLayout: 'full-center',
          layoutRationale: '景深三明治测试',
          cameraMove: 'slow-push',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            slotPlacement: 'behind-speaker',
            props: { title: '100× FASTER' },
            motionRationale: '验证 behind-speaker 图层落在 z:19 且人物前景抠像落在 z:22',
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
    assert.equal(timeline.aRoll.matteSrc, 'assets/speaker-matte.webm');

    const res = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      omitUnusedPrimitives: true,
    });

    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(res.outDir, 'styles.css'), 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');

    // Depth sandwich HTML + CSS + Matte copy + camera lockstep verified
    assert.ok(html.includes('id="layer-broll-behind-speaker"'));
    assert.ok(html.includes('id="layer-aroll-fg"'));
    assert.ok(html.includes('id="a-roll-fg-matte"'));
    assert.ok(html.includes('assets/a-roll-matte.webm'));
    assert.ok(fs.existsSync(path.join(res.outDir, 'assets', 'a-roll-matte.webm')));
    assert.ok(css.includes('#layer-broll-behind-speaker'));
    assert.ok(css.includes('#layer-aroll-fg'));
    assert.ok(stageJs.includes("document.getElementById('aroll-camera-fg')"));

    // Tree-shaking omitUnusedPrimitives skips kf-primitives when only library components exist
    assert.equal(fs.existsSync(path.join(res.outDir, 'runtime', 'kf-primitives.js')), false);
    assert.ok(!html.includes('runtime/kf-primitives.js'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Audio prosody analyzer detects vocal emphasis peaks, pause breaks, pace profile, and snapToBeat aligns startSec', () => {
  const sampleRate = 8000;
  const totalSec = 10;
  const samples = new Float32Array(sampleRate * totalSec);

  // Fill baseline speech (~0.10 amplitude) with:
  // - Loud emphasis burst (+10dB, amp 0.35) around 2.15s
  // - Dramatic pause (silence amp 0.0005) from 4.5s to 5.3s (0.8s duration -> reframe-slide)
  // - Second loud peak around 7.05s
  for (let i = 0; i < samples.length; i += 1) {
    const t = i / sampleRate;
    let amp = 0.09;
    if (t >= 2.05 && t <= 2.30) amp = 0.36;
    if (t >= 4.50 && t <= 5.30) amp = 0.0005;
    if (t >= 6.95 && t <= 7.20) amp = 0.32;
    samples[i] = amp * Math.sin(2 * Math.PI * 220 * t);
  }

  const cues = [
    { index: 1, startSec: 0, endSec: 4.5, text: '这句正常语速讲解背景和重点' },
    { index: 2, startSec: 5.3, endSec: 10.0, text: '紧接着一口气抛出非常多高密度要点清单和结论数据' },
  ];
  const prosody = analyzeAudioProsodyFromPcm(samples, { sampleRate, cues });

  assert.ok(prosody.emphasisPeaks.length >= 2);
  assert.ok(prosody.emphasisPeaks.some((p) => Math.abs(p.atSec - 2.15) < 0.2 && p.strength === 'high' && p.suggestedMove === 'punch-in'));
  assert.ok(prosody.pauseBreaks.some((b) => b.startSec >= 4.4 && b.endSec <= 5.4 && b.suggestedAction === 'reframe-slide'));
  assert.equal(prosody.paceProfile.length, 2);

  // Verify snapToBeat aligns a segment starting at 2.0s to the 2.15s vocal peak
  const project = makeMockProject({ durationSec: 10 });
  const transcript = makeMockTranscript({ durationSec: 10, cues, prosody });
  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: project.projectId,
    title: project.title,
    aspectRatio: '16:9',
    durationSec: 10,
    approvedByUser: true,
    directorNotes: ['声学重音吸附验证'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 2,
        transcriptExcerpt: '前奏',
        visualSubject: '开场',
        speakerLayout: 'full-center',
        layoutRationale: '铺垫',
        bRoll: { mode: 'none', motionRationale: '纯口播' },
      },
      {
        id: 'seg-02',
        startSec: 2.0,
        endSec: 10,
        transcriptExcerpt: '重音出卡',
        visualSubject: '重音卡',
        speakerLayout: 'split-primary',
        layoutRationale: '分屏强调',
        bRoll: {
          mode: 'library',
          componentId: 'number-roll',
          snapToBeat: true,
          props: { from: 0, to: 100 },
          motionRationale: '自动吸附重音峰值',
        },
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  const snappedClip = timeline.bRollTrack.find((c) => c.segmentId === 'seg-02');
  assert.ok(snappedClip);
  assert.ok(Math.abs(snappedClip.startSec - 2.175) < 0.2);
  assert.notEqual(snappedClip.startSec, 2.0);
});

test('Channel Director Brain persists episode history, audits visual weight budget, and applies cross-episode cooldown', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-channel-'));
  try {
    const sb1 = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'ep-prev-01',
      title: '上期视频',
      aspectRatio: '16:9',
      themeId: 'espresso-amber',
      durationSec: 20,
      approvedByUser: true,
      directorNotes: ['历史一期'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 10,
          transcriptExcerpt: '横向排行榜对比三大模型效率',
          visualSubject: '排行榜',
          speakerLayout: 'split-primary',
          layoutRationale: '分屏',
          bRoll: { mode: 'library', componentId: 'rank-bars', props: {}, motionRationale: '排行' },
        },
        {
          id: 'seg-02',
          startSec: 10,
          endSec: 20,
          transcriptExcerpt: '截图展示网页原图',
          visualSubject: '重截图',
          speakerLayout: 'pip-canvas',
          layoutRationale: '白板',
          bRoll: { mode: 'media-frame', props: { mediaSrc: 'assets/a.png' }, motionRationale: '证据' },
        },
      ],
    });

    const rec = recordEpisodeToChannel(tmpRoot, sb1);
    assert.equal(rec.entry.openingComponent, 'rank-bars');
    // 50% media-frame > default 35% budget -> triggers budget warning
    assert.ok(rec.budgetWarnings.some((w) => w.includes('media-frame')));

    const loaded = loadChannelProfile(tmpRoot);
    assert.equal(loaded.recentEpisodes.length, 1);
    const cooldown = getCrossEpisodeCooldownComponents(loaded, 'ep-new-02');
    assert.ok(cooldown.includes('rank-bars'));

    // Recommender applies cross-episode cooldown penalty on rank-bars for the next episode
    const tr2 = makeMockTranscript({
      projectId: 'ep-new-02',
      cues: [{ index: 1, startSec: 0, endSec: 6, text: '横向排名榜对比前五名成绩和分数差异' }],
    });
    const noCool = buildProjectComponentCandidates({ transcript: tr2, topK: 5 })[0]!;
    const withCool = buildProjectComponentCandidates({
      transcript: tr2,
      crossEpisodeCooldown: cooldown,
      topK: 5,
    })[0]!;
    const sNo = noCool.candidates.find((c) => c.id === 'rank-bars')!;
    const sYes = withCool.candidates.find((c) => c.id === 'rank-bars')!;
    assert.ok(sYes.score < sNo.score);
    assert.ok(sYes.reasons.some((r) => r.includes('跨期冷却')));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('KFPrimitives v1.5.0 exposes sharedProps and deterministic bindSceneCues camera/state interpolation', () => {
  const sandbox: Record<string, unknown> = {
    window: {},
    document: { createElement: () => ({ style: {}, className: '', appendChild() {} }) },
    Math,
    Number,
    String,
    Array,
    Object,
    isFinite,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-primitives.js'), 'utf8'),
    sandbox,
  );

  const KFP = (sandbox.window as { KFPrimitives: Record<string, unknown> }).KFPrimitives as {
    version: string;
    sharedProps: { cursorArrowPath: string; cursorHandPath: string };
    bindSceneCues: (opts: Record<string, unknown>) => {
      evaluateAt: (absSec: number) => {
        index: number;
        cue: { state?: string };
        camera: { x: number; y: number; scale: number };
      };
    };
  };

  assert.equal(KFP.version, '1.5.0');
  assert.ok(KFP.sharedProps.cursorArrowPath.length > 20);
  assert.ok(KFP.sharedProps.cursorHandPath.length > 20);

  const ctrl = KFP.bindSceneCues({
    at: 0,
    dur: 10,
    transitionDur: 0.5,
    sceneCues: [
      { atSec: 0, segmentId: 'seg-01', state: 'overview', camera: { x: 50, y: 50, scale: 1 } },
      { atSec: 5, segmentId: 'seg-02', state: 'zoom-a', camera: { x: 20, y: 30, scale: 1.6 } },
    ],
  });

  const atStart = ctrl.evaluateAt(1.0);
  assert.equal(atStart.index, 0);
  assert.equal(atStart.cue.state, 'overview');
  assert.equal(atStart.camera.scale, 1);

  const midTrans = ctrl.evaluateAt(5.25);
  assert.equal(midTrans.index, 1);
  assert.equal(midTrans.cue.state, 'zoom-a');
  assert.ok(midTrans.camera.scale > 1.05 && midTrans.camera.scale < 1.55);

  const settled = ctrl.evaluateAt(6.0);
  assert.equal(settled.camera.x, 20);
  assert.equal(settled.camera.scale, 1.6);

  // Backward seek determinism
  const rewound = ctrl.evaluateAt(1.0);
  assert.equal(rewound.camera.scale, 1);
});
