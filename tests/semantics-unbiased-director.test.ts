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
  buildEpisodeBrief,
  compileStoryboardToTimeline,
  formatEpisodeBriefMarkdown,
  lintStoryboard,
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

    const tr = TranscriptFileSchema.parse({
      projectId: 'b14-assets',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 12,
      cues: [
        { index: 1, startSec: 0, endSec: 6, text: '先看这张竖屏海报和两段真实对比录屏' },
        { index: 2, startSec: 6, endSec: 12, text: '再看抓取下来的官网文档测点' },
      ],
    });
    const brief = buildEpisodeBrief({
      projectId: 'b14-assets',
      projectDir: tmpDir,
      project,
      transcript: tr,
      assets: inv,
      pacingProfile: 'fast-tech',
    });
    const md = formatEpisodeBriefMarkdown(brief);
    assert.ok(md.includes('vertical-poster.png'));
    assert.ok(md.includes('demo-old.mp4'));
    assert.ok(md.includes('assets/pages/docs-home/page.png'));
    assert.ok(md.includes('assets/mascot.png'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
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
