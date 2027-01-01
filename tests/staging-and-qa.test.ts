import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ProjectConfigSchema,
  STAGING_GEOMETRY,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  auditMediaFrameMaxPush,
  buildCameraSchedule,
  buildOverviewTimestamps,
  buildReviewGroups,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  computeMaxPush,
  computeSpeakerCropBox,
  detectFrozenIntervals,
  generateReviewPack,
  probeImageDimensions,
  runMotionCheck,
} from '../packages/compiler/src/index.ts';

function makeMinimalPngHeader(width: number, height: number): Buffer {
  const buf = Buffer.alloc(32);
  // PNG 8-byte signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR chunk length (13) + type 'IHDR' + width + height
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

test('side-feather-left and side-feather-right compile with feather masks on 16:9 and 9:16', () => {
  assert.ok(STAGING_GEOMETRY['16:9']['side-feather-right'].aroll.featherLeftPct! > 0);
  assert.ok(STAGING_GEOMETRY['16:9']['side-feather-left'].aroll.featherRightPct! > 0);
  assert.ok(STAGING_GEOMETRY['9:16']['side-feather-right'].aroll.featherTopPct! > 0);
  assert.ok(STAGING_GEOMETRY['9:16']['side-feather-left'].aroll.featherBottomPct! > 0);

  const project = ProjectConfigSchema.parse({
    projectId: 'feather-demo',
    title: '单侧羽化融底单测',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-dark',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 10,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'feather-demo',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 10,
    cues: [
      { index: 1, startSec: 0, endSec: 5, text: '人物在右、左侧柔雾融底' },
      { index: 2, startSec: 5, endSec: 10, text: '人物在左、右侧柔雾融底' },
    ],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'feather-demo',
    title: '单侧羽化融底单测',
    aspectRatio: '16:9',
    durationSec: 10,
    approvedByUser: true,
    directorNotes: ['验证 side-feather-right 与 side-feather-left'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 5,
        transcriptExcerpt: '人物在右、左侧柔雾融底',
        visualSubject: '右侧人像柔雾融底 + 左侧要点',
        speakerLayout: 'side-feather-right',
        layoutRationale: '人物偏右时左羽化融底更自然',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'beat-stack',
          variant: 'transparent',
          props: { items: ['融底自然', '无框通透'] },
          motionRationale: '左侧无框要点',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 5,
        endSec: 10,
        transcriptExcerpt: '人物在左、右侧柔雾融底',
        visualSubject: '左侧人像柔雾融底 + 右侧拟真截图演示',
        speakerLayout: 'side-feather-left',
        layoutRationale: '左右交替防止视觉疲劳',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'media-stage',
          props: {
            media: 'assets/demo.png',
            frame: 'bleed',
            marks: [{ type: 'circle', x: 30, y: 40, w: 30, h: 20, at: 0.6 }],
          },
          motionRationale: '无框截图叠加随图圈选演示',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.bRollTrack[0]!.enterEffect, 'push-from-left');
  assert.equal(timeline.bRollTrack[0]!.exitEffect, 'slide-left-out');
  assert.equal(timeline.bRollTrack[1]!.enterEffect, 'push-from-right');
  assert.equal(timeline.bRollTrack[1]!.exitEffect, 'slide-right-out');

  const schedule = buildCameraSchedule(timeline);
  assert.equal(schedule[0]!.rect.featherLeftPct, 28);
  assert.equal(schedule[1]!.rect.featherRightPct, 28);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-feather-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'demo.png'), makeMinimalPngHeader(2400, 1350));

    const res = compileTimelineToHyperFrames({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      timeline,
    });
    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const stylesCss = fs.readFileSync(path.join(res.outDir, 'styles.css'), 'utf8');
    const mediaStageCss = fs.readFileSync(path.join(res.outDir, 'ui-lib', 'components', 'media-stage.css'), 'utf8');

    assert.ok(stageJs.includes("box.classList.toggle('is-feathered'"));
    assert.ok(html.includes('ui-lib/components/media-stage.js'));
    assert.ok(stylesCss.includes('#aroll-camera.is-feathered'));
    assert.ok(mediaStageCss.includes('.kf-media-stage-shell.is-bleed'));
    assert.ok(mediaStageCss.includes('.kf-media-stage-mark-path'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('probeImageDimensions and auditMediaFrameMaxPush catch low-res blur risk and pass high-res screenshots', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-maxpush-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    const smallPath = path.join(tmpDir, 'assets', 'small.png');
    const largePath = path.join(tmpDir, 'assets', 'large.png');
    fs.writeFileSync(smallPath, makeMinimalPngHeader(800, 450));
    fs.writeFileSync(largePath, makeMinimalPngHeader(3200, 1800));

    assert.deepEqual(probeImageDimensions(smallPath), { width: 800, height: 450 });
    assert.deepEqual(probeImageDimensions(largePath), { width: 3200, height: 1800 });
    assert.equal(computeMaxPush(3200, 1600), 2);

    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'maxpush-check',
      title: '清晰度校验单测',
      aspectRatio: '16:9',
      durationSec: 10,
      approvedByUser: true,
      directorNotes: ['校验截图推近上限'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 5,
          transcriptExcerpt: '放大低清截图',
          visualSubject: '低清截图推近',
          speakerLayout: 'pip-corner',
          layoutRationale: '测试低清预警',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            props: {
              media: 'assets/small.png',
              focus: [{ x: 10, y: 20, w: 30, h: 15, scale: 2.2 }],
            },
            motionRationale: '高倍推近低清图',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
        {
          id: 'seg-02',
          startSec: 5,
          endSec: 10,
          transcriptExcerpt: '放大高清截图',
          visualSubject: '高清截图推近',
          speakerLayout: 'pip-corner',
          layoutRationale: '测试高清放行',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            props: {
              media: 'assets/large.png',
              focus: [{ x: 10, y: 20, w: 30, h: 15, scale: 1.9 }],
            },
            motionRationale: '安全倍数推近高清图',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
      ],
    });

    const warns = auditMediaFrameMaxPush(tmpDir, storyboard);
    assert.equal(warns.length, 1);
    assert.equal(warns[0]!.segmentId, 'seg-01');
    assert.ok(warns[0]!.maxPush < 0.7);
    assert.ok(warns[0]!.message.includes('maxPush'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('review-pack planning helpers and frozen-speaker detector work accurately', () => {
  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'qa-unit',
    title: '质检辅助单测',
    aspectRatio: '16:9',
    durationSec: 24,
    approvedByUser: true,
    directorNotes: ['校验分段与抽帧逻辑'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 8,
        transcriptExcerpt: '开场结论',
        visualSubject: '开场强视觉大字钩子',
        speakerLayout: 'cutaway-full-broll',
        layoutRationale: '开场定调',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'library', componentId: 'title-card', props: { title: '测试' }, motionRationale: '开场' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 8,
        endSec: 16,
        transcriptExcerpt: '中段展开',
        visualSubject: '核心方法论拆解',
        speakerLayout: 'side-feather-right',
        layoutRationale: '人景融合',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: { mode: 'none', motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-03',
        startSec: 16,
        endSec: 24,
        transcriptExcerpt: '收尾行动',
        visualSubject: '片尾转化卡',
        speakerLayout: 'full-center',
        layoutRationale: '收尾',
        cameraMove: 'slow-push',
        transitionIn: 'reframe-slide',
        bRoll: { mode: 'none', motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });

  const groups = buildReviewGroups(storyboard, 6);
  assert.equal(groups.length, 3);
  assert.equal(groups[0]!.label, 'seg-01-opening');
  assert.equal(groups[0]!.sampleTimes.length, 6);
  // Neutral goal only — never leaks production rationale
  assert.equal(groups[0]!.goal, '开场强视觉大字钩子');

  const overviewTimes = buildOverviewTimestamps(24, 4, 64);
  assert.ok(overviewTimes.length >= 6);

  const crop = computeSpeakerCropBox({
    width: 1920,
    height: 1080,
    speakerFocus: { x: 0.62, y: 0.34 },
  });
  assert.match(crop, /^\d+:\d+:\d+:\d+$/);

  // Synthetic grayscale frames at 2fps (10s total = 20 frames):
  // - 0..3s (frames 0..5): frozen, but inside cutaway ignore window -> ignored
  // - 3..5s (frames 6..9): active motion
  // - 5..8s (frames 10..15): frozen speaker -> MUST be flagged!
  // - 8..10s (frames 16..19): active motion
  const frames: Uint8Array[] = [];
  for (let i = 0; i < 20; i += 1) {
    const val =
      i <= 5
        ? 40
        : i >= 10 && i <= 15
          ? 120
          : (i * 47) % 255;
    frames.push(new Uint8Array(48 * 48).fill(val));
  }

  const frozen = detectFrozenIntervals(frames, {
    fps: 2,
    threshold: 1.0,
    minFreezeSec: 2.0,
    ignoreWindows: [{ startSec: 0, endSec: 3.0 }],
  });
  assert.equal(frozen.length, 1);
  assert.ok(frozen[0]!.startSec >= 5.0 && frozen[0]!.endSec <= 8.5);
});

test('generateReviewPack and runMotionCheck run end-to-end on real MP4 fixture', () => {
  const fixtureMp4 = path.join(process.cwd(), 'projects', '_fixtures', 'aroll-16x9.mp4');
  if (!fs.existsSync(fixtureMp4)) return;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-review-e2e-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.copyFileSync(fixtureMp4, path.join(tmpDir, 'assets', 'a-roll.mp4'));

    const project = ProjectConfigSchema.parse({
      projectId: 'e2e-qa',
      title: '端到端质检包测试',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'dark',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 6,
      sourceWidth: 1280,
      sourceHeight: 720,
      speakerFocus: { x: 0.5, y: 0.35 },
    });

    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'e2e-qa',
      title: '端到端质检包测试',
      aspectRatio: '16:9',
      durationSec: 6,
      approvedByUser: true,
      directorNotes: ['端到端验证 review-pack 与 motion-check'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 3,
          transcriptExcerpt: '开场段',
          visualSubject: '开场对比基准',
          speakerLayout: 'full-center',
          layoutRationale: '开场',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: { mode: 'none', motionRationale: '无' },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
        {
          id: 'seg-02',
          startSec: 3,
          endSec: 6,
          transcriptExcerpt: '中段',
          visualSubject: '中段对比候选',
          speakerLayout: 'side-feather-right',
          layoutRationale: '融底',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: { mode: 'none', motionRationale: '无' },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
      ],
    });

    fs.writeFileSync(path.join(tmpDir, 'project.json'), JSON.stringify(project, null, 2));
    fs.writeFileSync(path.join(tmpDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2));

    const manifest = generateReviewPack({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      videoPath: path.join(tmpDir, 'assets', 'a-roll.mp4'),
      intervalSec: 1.5,
      framesPerStrip: 4,
    });

    assert.equal(manifest.sourceMode, 'mp4');
    assert.equal(manifest.groups.length, 2);
    assert.ok(fs.existsSync(manifest.overviewPath));
    assert.ok(fs.existsSync(manifest.mobilePreviewPath));
    assert.ok(fs.existsSync(manifest.groups[0]!.stripPath));
    assert.ok(fs.existsSync(manifest.groups[1]!.pairAPath!));
    assert.ok(fs.existsSync(manifest.groups[1]!.pairBPath!));
    assert.ok(fs.existsSync(path.join(tmpDir, 'snapshots', 'review', 'manifest.json')));

    const motionRes = runMotionCheck({
      projectDir: tmpDir,
      videoPath: path.join(tmpDir, 'assets', 'a-roll.mp4'),
    });
    assert.ok(motionRes.totalFrames >= 8);
    assert.match(motionRes.crop, /^\d+:\d+:\d+:\d+$/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
