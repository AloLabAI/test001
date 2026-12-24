import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  analyzeAudioProsodyFromPcm,
  buildProjectComponentCandidates,
  compileStoryboardToTimeline,
  detectMetaphorHelpers,
  detectSemanticHints,
  formatComponentCandidatesMarkdown,
  lintStoryboard,
  recommendComponentsForWindow,
  recommendMediaCameraMode,
  scanProjectAssets,
} from '@studio/compiler';

function makeMinimalPng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  // PNG 8-byte signature + IHDR chunk length/type + width/height
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

test('Batch 14-1: eliminates accent-cue fallback hijack, false venn-overlap on 文字重叠, missing 期 quantifier, and unlocks conceptual metaphors', () => {
  // 1. Neutral narration fallback must NOT let annotation-cue or icon-pop hijack Top-1
  const neutral = recommendComponentsForWindow({
    text: '而且每一条的质量都超级超级高',
    position: 'any',
    recentUsedIds: [],
    topK: 3,
  });
  assert.equal(neutral.hint.isFallback, true);
  assert.notEqual(neutral.candidates[0]?.id, 'annotation-cue');
  assert.notEqual(neutral.candidates[0]?.id, 'icon-pop');

  // 2. "文字重叠" in QA context must surface media-stage / media-grid-hero, NEVER venn-overlap
  const qaCopy = '有没有黑屏、闪帧、文字重叠，最后封面一次出好几版';
  const qaRec = recommendComponentsForWindow({ text: qaCopy, position: 'any', recentUsedIds: [], topK: 3 });
  assert.ok(
    !qaRec.candidates.some((c) => c.id === 'venn-overlap'),
    `文字重叠 must not recommend venn-overlap, got [${qaRec.candidates.map((c) => c.id).join(',')}]`,
  );
  assert.ok(
    qaRec.candidates.some((c) => c.id === 'media-stage' || c.id === 'media-grid-hero'),
    `QA screenshot copy should surface media-stage/media-grid-hero, got [${qaRec.candidates.map((c) => c.id).join(',')}]`,
  );
  assert.equal(recommendMediaCameraMode(qaCopy, qaRec.hint.tags, qaRec.hint.suggestsMedia)?.mode, 'media-stage');

  // 3. "发80期视频" / "发了90期视频" must detect data-metric ("期") and NOT false-trigger evidence-ui
  const metricHint = detectSemanticHints('我过往四个月一共才发80期视频，最近一个月发了90期视频');
  assert.ok(metricHint.tags.includes('data-metric'));
  assert.equal(metricHint.hasNumbers, true);
  assert.ok(!metricHint.tags.includes('evidence-ui'), '发80期视频 must not false-trigger evidence-ui');

  // 4. Conceptual rhetorical phrasing (without literal graphic shape names) unlocks specialized components & primitives
  const conceptualProbes: Array<{ copy: string; expected: string[] }> = [
    { copy: '选题、节奏和情绪这三件事相辅相成、缺一不可，共同决定爆款', expected: ['venn-overlap', 'equation-card'] },
    { copy: '能力成长是从基础到高阶逐层递进的，越往上越稀缺', expected: ['pyramid-layers'] },
    { copy: '我们按高价值和低成本这两个维度把所有工具做象限分布', expected: ['quadrant-matrix'] },
    { copy: '今天逐个盘点这几款工具箱全家桶，接下来看下一款', expected: ['app-dock-hub'] },
    { copy: '这一套机制能形成正向循环，越用越好自我强化', expected: ['iteration-loop'] },
    { copy: '各渠道季度销量和月均产能对比差距一目了然', expected: ['bar-chart-grow'] },
    { copy: '记住最重要的一句话，彻底打破老套模板', expected: ['kinetic-phrase'] },
    { copy: '回顾上一节的结论，现在我们进入下一章', expected: ['chapter-toc', 'title-card'] },
  ];
  for (const probe of conceptualProbes) {
    const rec = recommendComponentsForWindow({ text: probe.copy, position: 'any', recentUsedIds: [], topK: 3 });
    const ids = rec.candidates.map((c) => c.id);
    assert.ok(
      probe.expected.some((id) => ids.includes(id)),
      `copy "${probe.copy}" expected one of [${probe.expected.join(',')}] in Top-3, got [${ids.join(',')}]`,
    );
  }
});

test('Batch 14-2: adaptive vocal prosody promotes top-percentile emphasis peaks on loudness-compressed voiceovers', () => {
  const sampleRate = 8000;
  const totalSec = 20;
  const samples = new Float32Array(sampleRate * totalSec);

  // Baseline amp 0.10 (-20 dB). Create 6 compressed peaks between +4.6 dB and +6.2 dB (all < 7.2 dB absolute)
  const peakSpecs = [
    { t: 2.0, amp: 0.17 },
    { t: 5.0, amp: 0.202 }, // +6.1 dB
    { t: 8.0, amp: 0.172 },
    { t: 11.0, amp: 0.198 }, // +5.9 dB
    { t: 14.0, amp: 0.171 },
    { t: 17.0, amp: 0.175 },
  ];
  for (let i = 0; i < samples.length; i += 1) {
    const t = i / sampleRate;
    let amp = 0.10;
    for (const pk of peakSpecs) {
      if (Math.abs(t - pk.t) <= 0.12) {
        amp = pk.amp;
      }
    }
    samples[i] = amp * Math.sin(2 * Math.PI * 220 * t);
  }

  const prosody = analyzeAudioProsodyFromPcm(samples, { sampleRate });
  assert.ok(prosody.emphasisPeaks.length >= 5);
  const highPeaks = prosody.emphasisPeaks.filter((p) => p.strength === 'high');
  assert.ok(
    highPeaks.length >= 2 && highPeaks.length <= 3,
    `expected 2..3 adaptively promoted high peaks, got ${highPeaks.length}`,
  );
  assert.ok(highPeaks.some((p) => Math.abs(p.atSec - 5.0) < 0.25 && p.suggestedMove === 'punch-in'));
  assert.ok(highPeaks.some((p) => Math.abs(p.atSec - 11.0) < 0.25 && p.suggestedMove === 'punch-in'));
});

test('Batch 14-3: asset scanner, pacingProfile, duration fit, mascot awareness, and echoBlur unlock', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b14-assets-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets', 'pages', 'docs-home'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'assets', 'logos'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'aroll');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'vertical-poster.png'), makeMinimalPng(1080, 1920));
    fs.writeFileSync(path.join(tmpDir, 'assets', 'wide-chart.png'), makeMinimalPng(1920, 1080));
    fs.writeFileSync(path.join(tmpDir, 'assets', 'demo-old.mp4'), 'v1');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'demo-new.mp4'), 'v2');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'logos', 'brand.svg'), '<svg/>');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'pages', 'docs-home', 'page.png'), makeMinimalPng(2560, 4800));
    fs.writeFileSync(
      path.join(tmpDir, 'assets', 'pages', 'docs-home', 'targets.json'),
      JSON.stringify({ mediaFrameStops: [{ x: 10, y: 10, w: 40, h: 12 }, { x: 10, y: 40, w: 40, h: 12 }] }),
    );

    const project = ProjectConfigSchema.parse({
      projectId: 'b14-assets',
      title: 'Asset Context Test',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'studio-obsidian',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 30,
      sourceWidth: 1920,
      sourceHeight: 1080,
      mascotAsset: 'assets/mascot.png',
    });

    const inv = scanProjectAssets(tmpDir, project);
    assert.equal(inv.portraitImages.length, 1);
    assert.equal(inv.landscapeImages.length, 1);
    assert.equal(inv.videos.length, 2);
    assert.equal(inv.webCaptures.length, 1);
    assert.equal(inv.webCaptures[0]?.stopCount, 2);
    assert.equal(inv.hasLogosOrIcons, true);
    assert.equal(inv.hasMascot, true);

    // Portrait vertical screenshot unlocks media-stage (phone) on copy AND on portrait-only assets in 16:9
    const phoneByCopy = recommendMediaCameraMode('看这张竖屏截图海报的真实效果', ['evidence-ui'], true, {
      aspectRatio: '16:9',
    });
    assert.equal(phoneByCopy?.mode, 'media-stage (phone)');
    assert.equal(phoneByCopy?.frameStyle, 'card');

    const phoneByAsset = recommendMediaCameraMode('看这份实证截图', ['evidence-ui'], true, {
      aspectRatio: '16:9',
      assets: { ...inv, images: inv.portraitImages, landscapeImages: [], videos: [], webCaptures: [] },
    });
    assert.equal(phoneByAsset?.mode, 'media-stage (phone)');
    assert.ok(phoneByAsset?.assetHint?.includes('vertical-poster.png'));

    // Duration fit penalizes 13.87s world-canvas on 2.0s short window vs 9.0s long window
    const shortRec = recommendComponentsForWindow({
      text: '一步一步走完整套导览路线',
      position: 'any',
      recentUsedIds: [],
      durSec: 2.0,
      topK: 10,
    });
    const longRec = recommendComponentsForWindow({
      text: '一步一步走完整套导览路线',
      position: 'any',
      recentUsedIds: [],
      durSec: 12.0,
      topK: 10,
    });
    const wcShort = shortRec.allScored.find((c) => c.id === 'world-canvas')!;
    const wcLong = longRec.allScored.find((c) => c.id === 'world-canvas')!;
    assert.ok(wcLong.score > wcShort.score + 0.8, 'long window should score world-canvas significantly higher');

    // pacingProfile changes window segmentation density
    const tr = TranscriptFileSchema.parse({
      projectId: 'b14-pacing',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 16,
      cues: [
        { index: 1, startSec: 0, endSec: 2, text: '我用AI做了90条视频涨了3万粉' },
        { index: 2, startSec: 2, endSec: 4, text: '而且效果提升非常明显' },
        { index: 3, startSec: 4, endSec: 6, text: '第一步先把脚本结构拆清' },
        { index: 4, startSec: 6, endSec: 8, text: '第二步用工作台对齐画面' },
        { index: 5, startSec: 8, endSec: 10, text: '第三步检查黑屏闪帧文字重叠' },
        { index: 6, startSec: 10, endSec: 12, text: '最后一键输出发布' },
      ],
    });
    const fastWins = buildProjectComponentCandidates({ transcript: tr, project, projectDir: tmpDir, pacingProfile: 'fast-tech' });
    const deepWins = buildProjectComponentCandidates({ transcript: tr, project, projectDir: tmpDir, pacingProfile: 'deep-dive' });
    assert.ok(fastWins.length > deepWins.length, 'fast-tech should cut tighter windows than deep-dive');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 14-4: 4-track parallel recall, composable pairings, metaphor helpers, and unlocked layouts/cameras/transitions', () => {
  const project = ProjectConfigSchema.parse({
    projectId: 'b14-tracks',
    title: '4-Track Director Brief',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'espresso-amber',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 36,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.34 },
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'b14-tracks',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 36,
    cues: [
      { index: 1, startSec: 0, endSec: 4.5, text: '今天揭秘一套让口播质感翻倍的导演系统' },
      { index: 2, startSec: 4.5, endSec: 9.5, text: '打开官网页面实测看这个编辑器的具体按钮，顺便看关键数据指标 95%' },
      { index: 3, startSec: 9.5, endSec: 14.5, text: '继续在工作台向下穿透拆到底层子模块的原理' },
      { index: 4, startSec: 14.5, endSec: 19.5, text: '我们把四个核心卖点做成亮点总览展示出来' },
      { index: 5, startSec: 19.5, endSec: 25.0, text: '价格门槛像跨栏一样，再加上红砖墙阻隔和算力电量告急' },
      { index: 6, startSec: 25.0, endSec: 30.5, text: '说白了，换句话说最核心的道理其实特别简单，慢慢讲给你听' },
      { index: 7, startSec: 30.5, endSec: 36.0, text: '回顾上一节后，我们用空间桥进入下一章并聊聊你的想法' },
    ],
  });

  const sugg = buildProjectComponentCandidates({ transcript, project });
  assert.ok(sugg.every((w) => w.tracks !== undefined), 'every window must expose 4-track parallel recall');

  // Opening hook must get cutaway-full-broll + curtain-up instead of being hijacked into split-primary
  assert.equal(sugg[0]!.directorAdvice?.staging.layout, 'cutaway-full-broll');
  assert.equal(sugg[0]!.directorAdvice?.transition.exitEffect, 'curtain-up');

  // Real webpage workbench must include first-class sidecar overlayPairing
  assert.equal(sugg[1]!.directorAdvice?.staging.layout, 'pip-rect-right');
  assert.equal(sugg[1]!.directorAdvice?.overlayPairing?.slotPlacement, 'sidecar');

  // Top-down drill-down inside workbench/canvas unlocks carousel-down
  assert.equal(sugg[2]!.directorAdvice?.transition.enterEffect, 'carousel-down');

  // Bento/showcase triggers pip-corner
  assert.equal(sugg[3]!.directorAdvice?.staging.layout, 'pip-corner');

  // Metaphor helpers surface KFPrimitives Tier-3 helpers
  const helpers = detectMetaphorHelpers(sugg[4]!.text);
  assert.ok(helpers.some((h) => h.api.includes('createHurdleSvg')));
  assert.ok(helpers.some((h) => h.api.includes('createBrickWallSvg')));
  assert.ok(sugg[4]!.tracks?.metaphorHelpers && sugg[4]!.tracks.metaphorHelpers.length > 0);

  // Tension release unlocks punch-out
  assert.equal(sugg[5]!.directorAdvice?.camera.move, 'punch-out');

  const md = formatComponentCandidatesMarkdown('b14-tracks', sugg, { project, transcript });
  assert.ok(md.includes('3 轨并行导演简报'));
  assert.ok(md.includes('🧭 平行轨:'));
  assert.ok(md.includes('➕ 组合: `sidecar`'));
  assert.ok(md.includes('🧩 隐喻积木:'));
});

test('Batch 14-5: storyboard-lint diversity/semantic-coverage/anti-reinvention upgrades and split directional exits', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b14-lint-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'custom-components'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'custom-components', 'diy-composer.js'),
      `KF.define('diy-composer', { build() { function createArrowCursor() {} }, animate() {} });`,
    );

    const project = ProjectConfigSchema.parse({
      projectId: 'b14-lint',
      title: 'Lint V2 Test',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'espresso-amber',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 32,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });

    const transcript = TranscriptFileSchema.parse({
      projectId: 'b14-lint',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 32,
      cues: [
        { index: 1, startSec: 0, endSec: 8, text: '第一步准备素材，第二步自动生成，第三步上线发布' },
        { index: 2, startSec: 8, endSec: 16, text: '以前手动要20小时，现在只要30分钟，暴涨10倍量级差距悬殊' },
        { index: 3, startSec: 16, endSec: 24, text: '打开官网首页看这个页面的后台数据录屏演示' },
        { index: 4, startSec: 24, endSec: 32, text: '整体总结收尾' },
      ],
    });

    const segments = Array.from({ length: 8 }, (_, i) => ({
      id: `seg-0${i + 1}`,
      startSec: i * 4,
      endSec: (i + 1) * 4,
      transcriptExcerpt: `第 ${i + 1} 段`,
      visualSubject: `主题 ${i + 1}`,
      speakerLayout: i % 2 === 0 ? ('full-center' as const) : ('split-primary' as const),
      layoutRationale: '测试',
      cameraMove: i % 2 === 0 ? ('slow-push' as const) : ('static' as const),
      transitionIn: 'reframe-slide' as const,
      bRoll:
        i === 0
          ? { mode: 'custom' as const, componentId: 'diy-composer', props: {}, motionRationale: '手写' }
          : { mode: 'library' as const, componentId: i % 2 === 0 ? 'quote-card' : 'concept-spotlight', props: {}, motionRationale: '测试' },
      subtitleEmphasisWords: [],
      requiredUserInputs: [],
    }));

    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b14-lint',
      title: 'Lint V2 Test',
      aspectRatio: '16:9',
      durationSec: 32,
      approvedByUser: true,
      directorNotes: ['校验多样性与语义覆盖'],
      segments,
    });

    const report = lintStoryboard(sb, { project, projectDir: tmpDir, transcript });
    const kinds = new Set(report.warnings.map((w) => w.kind));
    assert.ok(kinds.has('layout-diversity'), '8 segments with only 2 layouts should trigger layout-diversity');
    assert.ok(kinds.has('camera-monotony'), '4 full-screen segments locked onto single slow-push should trigger camera-monotony');
    assert.ok(kinds.has('primitive-reinvention'), 'hand-rolled createArrowCursor should trigger primitive-reinvention');
    const semWarnings = report.warnings.filter((w) => w.kind === 'semantic-coverage').map((w) => w.message);
    assert.ok(semWarnings.some((m) => m.includes('多步序数流程')), 'should flag missing multi-step workflow');
    assert.ok(semWarnings.some((m) => m.includes('量级/效率反差')), 'should flag missing quant contrast visual');
    assert.ok(semWarnings.some((m) => m.includes('media-stage')), 'should flag missing real-world evidence component');

    // Verify fast-tech exempts layout-diversity
    const fastSb = StoryboardSchema.parse({ ...sb, pacingProfile: 'fast-tech' });
    const fastReport = lintStoryboard(fastSb, { project, projectDir: tmpDir, transcript });
    assert.equal(fastReport.warnings.some((w) => w.kind === 'layout-diversity'), false);

    // Verify directional split exits in compileStoryboardToTimeline
    const splitSb = StoryboardSchema.parse({
      ...sb,
      segments: [
        { ...segments[0]!, id: 'seg-01', startSec: 0, endSec: 4, speakerLayout: 'split-primary', bRoll: { mode: 'library', componentId: 'kpi-row', props: {}, motionRationale: '右侧主槽' } },
        { ...segments[1]!, id: 'seg-02', startSec: 4, endSec: 8, speakerLayout: 'split-secondary', bRoll: { mode: 'library', componentId: 'num-list', props: {}, motionRationale: '左侧主槽' } },
      ],
    });
    const tl = compileStoryboardToTimeline({ project, storyboard: splitSb, transcript });
    assert.equal(tl.bRollTrack[0]?.exitEffect, 'wipe-right');
    assert.equal(tl.bRollTrack[1]?.exitEffect, 'wipe-left');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
