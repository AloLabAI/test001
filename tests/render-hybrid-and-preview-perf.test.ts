import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import {
  ALL_SPEAKER_LAYOUT_PRESETS,
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
  type ProjectConfig,
  type Timeline,
  type TranscriptFile,
} from '@studio/schema';
import {
  analyzeCameraSlice,
  buildAudioPreviewProxy,
  buildCameraSchedule,
  buildFFmpegARollCameraFilter,
  buildRenderPlan,
  buildVideoSpriteProxy,
  cleanProjectCache,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  computeFFmpegARollPlacement,
  emitARollCameraScript,
  evaluateCameraFrameAt,
  renderProjectHybrid,
  resolveHeadlessChromePath,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();
const HF_BIN = path.join(STUDIO_ROOT, 'node_modules', '.bin', 'hyperframes');

function makeMockEl(tag: string, id = '') {
  const attrs = new Map<string, string>();
  const classes = new Set<string>();
  const el: any = {
    id,
    tagName: tag.toUpperCase(),
    nodeType: 1,
    style: {},
    innerHTML: '',
    textContent: '',
    videoWidth: 1920,
    videoHeight: 1080,
    readyState: 4,
    currentTime: 0,
    paused: true,
    classList: {
      add: (...names: string[]) => names.forEach((n) => classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
      toggle: (name: string, force?: boolean) => {
        const on = force === undefined ? !classes.has(name) : Boolean(force);
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
      contains: (name: string) => classes.has(name),
    },
    setAttribute: (k: string, v: string) => attrs.set(k, String(v)),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    removeAttribute: (k: string) => attrs.delete(k),
    addEventListener: () => {},
  };
  return el;
}

test('Batch 27-1: kf-timeline.js incremental diffing skips redundant DOM writes & inactive callbacks while staying backward-seek bit-exact', () => {
  const kfSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'packages', 'runtime', 'kf-timeline.js'), 'utf8');
  const sandbox: any = { window: null, Math, Array, Object, String, Number, Boolean, RegExp, Map, Set, isFinite, console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfSrc, sandbox, { filename: 'kf-timeline.js' });

  const tl = sandbox.KFTimeline.timeline({ paused: true });
  const domEls = Array.from({ length: 12 }, (_, i) => makeMockEl('div', `slot-${i}`));
  const cbCounts = new Array<number>(12).fill(0);
  const clocks = Array.from({ length: 12 }, () => ({ p: 0 }));

  for (let i = 0; i < 12; i += 1) {
    const start = i * 2;
    tl.fromTo(domEls[i], { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5, ease: 'softLand' }, start);
    tl.fromTo(
      clocks[i],
      { p: 0 },
      {
        p: 1,
        duration: 0.5,
        ease: 'none',
        onUpdate: () => {
          cbCounts[i] = (cbCounts[i] ?? 0) + 1;
        },
      },
      start,
    );
  }
  tl.duration(24);

  // First render at t=0 initializes everything
  tl.seek(0, false);
  const snapAt0 = domEls.map((e) => ({ ...e.style }));
  const clocksAt0 = clocks.map((c) => c.p);

  // Seek through hold region (t=0.8 -> 1.5) where slot-0 finished at 0.5 and slot-1 starts at 2.0
  tl.seek(0.8, false);
  const countsAfterSettle = cbCounts.slice();
  tl.seek(1.1, false);
  assert.equal(tl.lastRenderStats().domChanged, false, 'hold frame must not dirty DOM');
  assert.equal(tl.lastRenderStats().activeObjectCallbacks, 0, 'inactive callbacks must be skipped during hold');
  assert.deepEqual(cbCounts, countsAfterSettle, 'no inactive component callback should fire during hold');

  // Jump forward into slot-6 active animation (t=12.25), then jump backward to t=0
  tl.seek(12.25, false);
  assert.equal(tl.lastRenderStats().domChanged, true, 'active animation frame must mark DOM dirty');
  assert.ok(clocks[6]!.p > 0.4 && clocks[6]!.p < 0.6);

  tl.seek(0, false);
  assert.deepEqual(
    domEls.map((e) => ({ ...e.style })),
    snapAt0,
    'backward seek to t=0 must match initial DOM snapshot bit-for-bit',
  );
  assert.deepEqual(
    clocks.map((c) => c.p),
    clocksAt0,
    'backward seek to t=0 must match initial clock values bit-for-bit',
  );
});

test('Batch 27-2: 4x4 sprite sheets + zero-video-decoder AAC audio proxy + overlay hole DOM + .render-cache cleanup', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b27-proxy-'));
  try {
    const assetsDir = path.join(tmpDir, 'assets');
    const distDir = path.join(tmpDir, 'dist-hf');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.mkdirSync(distDir, { recursive: true });

    // Generate a 2s real video WITH an AAC audio track
    const realVideo = path.join(assetsDir, 'a-roll.mp4');
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'color=c=0x262629:s=640x360:r=30:d=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-shortest',
      realVideo,
    ]);

    // 1. Default sprite proxy now uses 4x4 (16 frames/sheet = 1080p max instead of 4K 8x8)
    const sprite = buildVideoSpriteProxy({
      projectDir: tmpDir,
      distDir,
      sourceAbsPath: realVideo,
      sourceRel: 'assets/a-roll.mp4',
      role: 'aroll',
      aspectRatio: '16:9',
    });
    assert.ok(sprite);
    assert.equal(sprite.cols, 4);
    assert.equal(sprite.rows, 4);
    assert.equal(sprite.framesPerSheet, 16);

    // 2. Pure audio preview proxy extracts lightweight .m4a via stream copy & caches warmly
    const audio1 = buildAudioPreviewProxy({
      projectDir: tmpDir,
      distDir,
      sourceAbsPath: realVideo,
    });
    assert.ok(audio1, 'should extract AAC audio preview proxy');
    assert.equal(audio1.copiedStream, true);
    assert.equal(fs.existsSync(path.join(distDir, audio1.audioRel)), true);

    const audio2 = buildAudioPreviewProxy({
      projectDir: tmpDir,
      distDir,
      sourceAbsPath: realVideo,
    });
    assert.equal(audio2?.cacheKey, audio1.cacheKey);

    // 3. Full compile emits zero-double-decode bootstrap, #layer-under-aroll, SVG hole mask & preview-lite toggle
    const project: ProjectConfig = ProjectConfigSchema.parse({
      projectId: 'b27-compile',
      title: 'Batch 27 Preview & Overlay Test',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 2,
      sourceWidth: 640,
      sourceHeight: 360,
      speakerFocus: { x: 0.5, y: 0.36 },
    });
    const transcript: TranscriptFile = TranscriptFileSchema.parse({
      projectId: 'b27-compile',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 2,
      cues: [{ index: 1, startSec: 0, endSec: 2, text: '测试零双解码预览与单层挖洞' }],
    });
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b27-compile',
      title: 'Batch 27 Preview & Overlay Test',
      aspectRatio: '16:9',
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      durationSec: 2,
      approvedByUser: true,
      directorNotes: ['verify preview audio proxy & overlay hole DOM'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 2,
          transcriptExcerpt: '测试零双解码预览与单层挖洞',
          visualSubject: '纯口播',
          speakerLayout: 'full-center',
          layoutRationale: '测试',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: { mode: 'none', motionRationale: '纯口播呼吸镜' },
        },
      ],
    });
    const tl = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    const compiled = compileTimelineToHyperFrames({ studioRoot: STUDIO_ROOT, projectDir: tmpDir, timeline: tl });
    assert.ok(compiled.audioProxy, 'compile must emit audioProxy for real video with audio');
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(compiled.outDir, 'styles.css'), 'utf8');
    const stageJs = fs.readFileSync(path.join(compiled.outDir, 'stage.js'), 'utf8');

    assert.match(html, /id="a-roll-audio"/);
    assert.match(html, /id="layer-under-aroll"/);
    assert.match(html, /id="studio-aroll-hole-mask"/);
    assert.match(css, /data-render-layer="overlay"/);
    assert.match(css, /data-preview-lite="true"/);
    assert.match(stageJs, /流畅预览/);

    // 4. cleanProjectCache cleans `.render-cache` alongside other caches
    fs.mkdirSync(path.join(tmpDir, '.render-cache'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '.render-cache', 'abc123.mp4'), Buffer.alloc(4096, 1));
    const cleaned = cleanProjectCache(tmpDir);
    assert.equal(cleaned.removedDirs.includes('.render-cache'), true);
    assert.equal(fs.existsSync(path.join(tmpDir, '.render-cache')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 27-3: aroll-camera-math.ts matches browser aroll-camera.ts within <0.5px across all 13 layouts & reframe-slide', () => {
  const focus = { x: 0.48, y: 0.34 };
  const segments: Timeline['aRoll']['segments'] = ALL_SPEAKER_LAYOUT_PRESETS.map((layout, idx) => ({
    segmentId: `seg-${idx}`,
    startSec: idx * 2,
    endSec: (idx + 1) * 2,
    layout,
    cameraMove: idx % 3 === 1 ? 'slow-push' : 'static',
    transitionIn: idx > 0 && idx % 2 === 1 ? 'reframe-slide' : 'hard-cut',
  }));
  const timeline: Timeline = {
    version: '1.0',
    projectId: 'cam-parity',
    title: 'Camera Parity',
    aspectRatio: '16:9',
    width: 1920,
    height: 1080,
    fps: 30,
    durationSec: segments.length * 2,
    themeId: 'matte-charcoal',
    subtitleStyle: 'cinema-clean',
    motionEngine: 'mit',
    filmTexture: false,
    aRoll: { src: 'assets/a-roll.mp4', speakerFocus: focus, segments },
    bRollTrack: [],
    subtitleTrack: [],
    audioTrack: [],
  };

  const schedule = buildCameraSchedule(timeline);

  // Execute browser-side aroll-camera.ts inside vm sandbox
  const box = makeMockEl('div', 'aroll-camera');
  const video = makeMockEl('video', 'a-roll-master');
  const byId = new Map<string, any>([
    ['aroll-camera', box],
    ['a-roll-master', video],
  ]);
  const sandbox: any = {
    window: null,
    STAGE_DATA: { width: 1920, height: 1080 },
    document: { getElementById: (id: string) => byId.get(id) ?? null },
    Math,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    isFinite,
    console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    fs.readFileSync(path.join(STUDIO_ROOT, 'packages', 'runtime', 'kf-timeline.js'), 'utf8'),
    sandbox,
  );
  vm.runInContext(emitARollCameraScript(), sandbox);
  const tl = sandbox.KFTimeline.timeline({ paused: true });
  tl.duration(timeline.durationSec);
  sandbox.setupARollCamera(tl, timeline.durationSec, schedule, focus);

  // Sample every layout mid-point AND every reframe-slide mid-point (t = start + 0.23s)
  for (const seg of segments) {
    for (const sampleT of [seg.startSec + 0.23, seg.startSec + 1.0]) {
      tl.seek(sampleT, false);
      const ev = evaluateCameraFrameAt(schedule, focus, 16 / 9, sampleT);
      const pl = computeFFmpegARollPlacement(ev, 1920, 1080, 1920, 1080);

      const domLeftPx = (parseFloat(box.style.left) / 100) * 1920;
      const domTopPx = (parseFloat(box.style.top) / 100) * 1080;
      const domWPx = (parseFloat(box.style.width) / 100) * 1920;
      const domHPx = (parseFloat(box.style.height) / 100) * 1080;

      assert.ok(Math.abs(domLeftPx - pl.boxPx.x) < 0.5, `left mismatch at ${seg.layout} @ ${sampleT}s`);
      assert.ok(Math.abs(domTopPx - pl.boxPx.y) < 0.5, `top mismatch at ${seg.layout} @ ${sampleT}s`);
      assert.ok(Math.abs(domWPx - pl.boxPx.w) < 0.5, `width mismatch at ${seg.layout} @ ${sampleT}s`);
      assert.ok(Math.abs(domHPx - pl.boxPx.h) < 0.5, `height mismatch at ${seg.layout} @ ${sampleT}s`);
      assert.ok(Math.abs(parseFloat(box.style.opacity) - ev.opacity) < 0.01);
    }
  }

  // Verify FFmpeg dynamic filter generation succeeds for static, slow-push, and reframe-slide
  const staticAnalysis = analyzeCameraSlice({
    schedule, focus, stageW: 1920, stageH: 1080, srcW: 1920, srcH: 1080,
    startSec: 0, endSec: 2, fps: 30,
  });
  assert.equal(staticAnalysis.isStatic, true);
  assert.match(
    buildFFmpegARollCameraFilter({
      inLabel: 'in0', outLabel: 'out0', analysis: staticAnalysis,
      stageW: 1920, stageH: 1080, fps: 30, durSec: 2,
    }),
    /crop=.*scale=1920:1080/,
  );

  const reframeAnalysis = analyzeCameraSlice({
    schedule, focus, stageW: 1920, stageH: 1080, srcW: 1920, srcH: 1080,
    startSec: 6.0, endSec: 6.46, fps: 30,
  });
  assert.equal(reframeAnalysis.isStatic, false);
  assert.match(
    buildFFmpegARollCameraFilter({
      inLabel: 'in0', outLabel: 'out0', analysis: reframeAnalysis,
      stageW: 1920, stageH: 1080, fps: 30, durSec: 0.46,
    }),
    /eval=frame/,
  );
});

test('Batch 27-4: render-planner.ts routes 4 tracks accurately and keeps segment hash changes strictly localized', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b27-plan-'));
  try {
    const baseTimeline: Timeline = {
      version: '1.0',
      projectId: 'plan-test',
      title: 'Render Planner Routing',
      aspectRatio: '16:9',
      width: 1920,
      height: 1080,
      fps: 30,
      durationSec: 16,
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      motionEngine: 'mit',
      filmTexture: true,
      aRoll: {
        src: 'assets/a-roll.mp4',
        speakerFocus: { x: 0.5, y: 0.36 },
        segments: [
          { segmentId: 'seg-01', startSec: 0, endSec: 4, layout: 'full-center', cameraMove: 'static', transitionIn: 'hard-cut' },
          { segmentId: 'seg-02', startSec: 4, endSec: 8, layout: 'cutaway-full-broll', cameraMove: 'static', transitionIn: 'hard-cut' },
          { segmentId: 'seg-03', startSec: 8, endSec: 12, layout: 'pip-canvas', cameraMove: 'static', transitionIn: 'reframe-slide' },
          { segmentId: 'seg-04', startSec: 12, endSec: 16, layout: 'full-center', cameraMove: 'static', transitionIn: 'hard-cut' },
        ],
      },
      bRollTrack: [
        {
          id: 'b-cutaway',
          segmentId: 'seg-02',
          mode: 'library',
          componentId: 'clean-heading',
          slotPlacement: 'fullscreen',
          startSec: 4,
          endSec: 8,
          animateDurSec: 1.5,
          exitFadeSec: 0.28,
          enterEffect: 'fade',
          exitEffect: 'fade',
          props: { title: '全屏切页' },
        },
        {
          id: 'b-pip',
          segmentId: 'seg-03',
          mode: 'library',
          componentId: 'stat-card',
          slotPlacement: 'primary',
          startSec: 8,
          endSec: 12,
          animateDurSec: 1.5,
          exitFadeSec: 0.28,
          enterEffect: 'fade',
          exitEffect: 'fade',
          props: { value: '100x', label: '提速' },
        },
        {
          id: 'b-video-fallback',
          segmentId: 'seg-04',
          mode: 'library',
          componentId: 'media-stage',
          slotPlacement: 'primary',
          startSec: 12,
          endSec: 16,
          animateDurSec: 1.2,
          exitFadeSec: 0.28,
          enterEffect: 'fade',
          exitEffect: 'fade',
          props: { media: { src: 'assets/demo.mp4', kind: 'video' } },
        },
      ],
      subtitleTrack: [
        { index: 1, startSec: 0.2, endSec: 3.8, rawText: '第一段纯口播字幕', lines: ['第一段纯口播字幕'], emphasisWords: [], avoidCollision: false },
        { index: 2, startSec: 8.2, endSec: 11.8, rawText: '第三段画中画字幕', lines: ['第三段画中画字幕'], emphasisWords: [], avoidCollision: false },
      ],
      audioTrack: [],
    };

    const plan1 = buildRenderPlan({ timeline: baseTimeline, projectDir: tmpDir });
    const modes = new Set(plan1.slices.map((s) => s.mode));
    assert.equal(modes.has('ffmpeg-direct'), true, 'pure talking-head must route to ffmpeg-direct');
    assert.equal(modes.has('chrome-opaque'), true, 'full cutaway without video must route to chrome-opaque');
    assert.equal(modes.has('hybrid-composite'), true, 'pip-canvas + reframe-slide must route to hybrid-composite');
    assert.equal(modes.has('hyperframes-fallback'), true, 'B-roll video clip must route to hyperframes-fallback');

    // Frame continuity check: slices must tile [0, totalFrames) with zero gaps or overlaps
    assert.equal(plan1.slices[0]!.startFrame, 0);
    assert.equal(plan1.slices[plan1.slices.length - 1]!.endFrame, plan1.totalFrames);
    for (let i = 1; i < plan1.slices.length; i += 1) {
      assert.equal(plan1.slices[i]!.startFrame, plan1.slices[i - 1]!.endFrame);
    }

    // Mutate ONLY subtitle #1 in seg-01 -> ONLY seg-01's slice hash must change!
    const editedTimeline: Timeline = structuredClone(baseTimeline);
    editedTimeline.subtitleTrack[0]!.lines = ['修改后的第一段字幕'];
    const plan2 = buildRenderPlan({ timeline: editedTimeline, projectDir: tmpDir });
    assert.equal(plan2.slices.length, plan1.slices.length);
    let changedCount = 0;
    for (let i = 0; i < plan1.slices.length; i += 1) {
      if (plan1.slices[i]!.sliceHash !== plan2.slices[i]!.sliceHash) {
        changedCount += 1;
        assert.deepEqual(plan2.slices[i]!.segmentIds, ['seg-01']);
      }
    }
    assert.equal(changedCount, 1, 'editing 1 subtitle must invalidate strictly 1 segment hash');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 27-5a: Pure FFmpeg direct hybrid render (0 Chrome frames) works offline & hits 100% segment cache on 2nd run', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b27-ffdirect-'));
  try {
    const assetsDir = path.join(tmpDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const aRollPath = path.join(assetsDir, 'a-roll.mp4');

    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=2.0',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2.0',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-shortest',
      aRollPath,
    ]);

    const timeline: Timeline = {
      version: '1.0',
      projectId: 'b27-ffdirect',
      title: 'FFmpeg Direct E2E',
      aspectRatio: '16:9',
      width: 1280,
      height: 720,
      fps: 30,
      durationSec: 2.0,
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      motionEngine: 'mit',
      filmTexture: true,
      aRoll: {
        src: 'assets/a-roll.mp4',
        speakerFocus: { x: 0.5, y: 0.36 },
        segments: [
          { segmentId: 'seg-01', startSec: 0, endSec: 1.0, layout: 'full-center', cameraMove: 'static', transitionIn: 'hard-cut' },
          { segmentId: 'seg-02', startSec: 1.0, endSec: 2.0, layout: 'full-punch-in', cameraMove: 'slow-push', transitionIn: 'hard-cut' },
        ],
      },
      bRollTrack: [],
      subtitleTrack: [],
      audioTrack: [],
    };
    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });

    const outMp4 = path.join(tmpDir, 'output', 'b27-ffdirect.mp4');
    const r1 = await renderProjectHybrid({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      distDir: compiled.outDir,
      timeline,
      outputFile: outMp4,
      hyperframesBin: HF_BIN,
    });
    assert.equal(r1.capturedChromeFrames, 0, 'pure A-roll without subtitles must launch 0 Chrome captures');
    assert.equal(r1.cacheHits, 0);
    assert.equal(fs.existsSync(outMp4), true);

    const r2 = await renderProjectHybrid({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      distDir: compiled.outDir,
      timeline,
      outputFile: outMp4,
      hyperframesBin: HF_BIN,
    });
    assert.equal(r2.cacheHits, r2.plan.slices.length);
    assert.equal(r2.cacheMisses, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

async function canLaunchHeadlessChrome(): Promise<boolean> {
  try {
    const chromePath = resolveHeadlessChromePath();
    const req = createRequire(path.join(STUDIO_ROOT, 'package.json'));
    const pupEntry = req.resolve('puppeteer-core');
    const pup = (await import(pathToFileURL(pupEntry).href)) as {
      default?: { launch: (o: Record<string, unknown>) => Promise<any> };
      launch?: (o: Record<string, unknown>) => Promise<any>;
    };
    const launch = pup.default?.launch ?? pup.launch;
    if (typeof launch !== 'function') return false;
    const browser = await launch({
      executablePath: chromePath,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
    await browser.close();
    return true;
  } catch {
    return false;
  }
}

test('Batch 27-5: End-to-end hybrid render produces valid playable MP4, skips hold frames, and hits 100% cache on 2nd run', async (t) => {
  if (!(await canLaunchHeadlessChrome())) {
    t.skip('sandbox forbids headless Chrome launch; verified in host mode');
    return;
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b27-e2e-'));
  try {
    const assetsDir = path.join(tmpDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const aRollPath = path.join(assetsDir, 'a-roll.mp4');

    // Synthesize a 4.5s 1080p 30fps A-roll with AAC audio
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=4.5',
      '-f', 'lavfi', '-i', 'sine=frequency=520:duration=4.5',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-shortest',
      aRollPath,
    ]);

    const project: ProjectConfig = ProjectConfigSchema.parse({
      projectId: 'b27-e2e',
      title: 'Hybrid E2E Smoke',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 4.5,
      sourceWidth: 1920,
      sourceHeight: 1080,
      speakerFocus: { x: 0.5, y: 0.36 },
    });
    const transcript: TranscriptFile = TranscriptFileSchema.parse({
      projectId: 'b27-e2e',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 4.5,
      cues: [
        { index: 1, startSec: 0, endSec: 1.5, text: '第一镜纯口播字幕' },
        { index: 2, startSec: 1.5, endSec: 3.2, text: '第二镜画中画缩进角落' },
        { index: 3, startSec: 3.2, endSec: 4.5, text: '第三镜全屏切页' },
      ],
    });
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b27-e2e',
      title: 'Hybrid E2E Smoke',
      aspectRatio: '16:9',
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      durationSec: 4.5,
      approvedByUser: true,
      directorNotes: ['end-to-end hybrid render smoke test'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 1.5,
          transcriptExcerpt: '第一镜纯口播字幕',
          visualSubject: '纯口播',
          speakerLayout: 'full-center',
          layoutRationale: '测试 ffmpeg-direct + 字幕 ROI',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: { mode: 'none', motionRationale: '纯口播呼吸镜' },
        },
        {
          id: 'seg-02',
          startSec: 1.5,
          endSec: 3.2,
          transcriptExcerpt: '第二镜画中画缩进角落',
          visualSubject: '画中画卡片',
          speakerLayout: 'pip-canvas',
          layoutRationale: '测试 reframe-slide + SVG 挖洞 + 脏帧去重',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            slotPlacement: 'primary',
            durSec: 1.0,
            props: { title: '分层混合引擎' },
            motionRationale: '测试静态保持帧跳过',
          },
        },
        {
          id: 'seg-03',
          startSec: 3.2,
          endSec: 4.5,
          transcriptExcerpt: '第三镜全屏切页',
          visualSubject: '全屏切页',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '测试 chrome-opaque JPEG 捕获',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            slotPlacement: 'fullscreen',
            durSec: 0.6,
            props: { title: '完成' },
            motionRationale: '全屏切页',
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });

    const outMp4 = path.join(tmpDir, 'output', 'b27-e2e.mp4');
    const r1 = await renderProjectHybrid({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      distDir: compiled.outDir,
      timeline,
      outputFile: outMp4,
      hyperframesBin: HF_BIN,
    });

    assert.equal(fs.existsSync(outMp4), true);
    assert.equal(r1.cacheHits, 0);
    assert.equal(r1.cacheMisses, r1.plan.slices.length);
    assert.ok(
      r1.capturedChromeFrames < r1.totalFrames,
      `dirty-frame dedup + ROI must capture fewer Chrome frames (${r1.capturedChromeFrames}) than total (${r1.totalFrames})`,
    );

    // Probe rendered MP4 video + audio streams
    const probeJson = JSON.parse(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', outMp4],
        { encoding: 'utf8' },
      ),
    ) as {
      streams: Array<{ codec_type: string; width?: number; height?: number; nb_frames?: string }>;
      format: { duration?: string };
    };
    const vStream = probeJson.streams.find((s) => s.codec_type === 'video');
    const aStream = probeJson.streams.find((s) => s.codec_type === 'audio');
    assert.ok(vStream, 'output must contain video stream');
    assert.ok(aStream, 'output must contain audio stream');
    assert.equal(vStream.width, 1920);
    assert.equal(vStream.height, 1080);
    assert.ok(Math.abs(Number(probeJson.format.duration) - 4.5) < 0.15, `duration drift: ${probeJson.format.duration}`);

    // Second render MUST hit 100% segment cache and capture 0 Chrome frames!
    const r2 = await renderProjectHybrid({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      distDir: compiled.outDir,
      timeline,
      outputFile: outMp4,
      hyperframesBin: HF_BIN,
    });
    assert.equal(r2.cacheHits, r2.plan.slices.length);
    assert.equal(r2.cacheMisses, 0);
    assert.equal(r2.capturedChromeFrames, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 27-6: video backdropMedia uses sprite-sheet proxy with zero preview <video> decoders, lite-blur cap & seamless conform toggle', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b27-backdrop-'));
  try {
    const assetsDir = path.join(tmpDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const realVideo = path.join(assetsDir, 'a-roll.mp4');
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'color=c=0x1e2028:s=640x360:r=30:d=3',
      '-f', 'lavfi', '-i', 'sine=frequency=330:duration=3',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-shortest',
      realVideo,
    ]);
    // Tiny valid 1x1 PNG for crisp (blurPx=0) image backdrop verification
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    fs.writeFileSync(path.join(assetsDir, 'bg-crisp.png'), png1x1);

    const project: ProjectConfig = ProjectConfigSchema.parse({
      projectId: 'b27-backdrop',
      title: 'Batch 27 Backdrop Sprite Proxy Test',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 3,
      sourceWidth: 640,
      sourceHeight: 360,
      speakerFocus: { x: 0.5, y: 0.36 },
    });
    const transcript: TranscriptFile = TranscriptFileSchema.parse({
      projectId: 'b27-backdrop',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 3,
      cues: [{ index: 1, startSec: 0, endSec: 3, text: '测试视频背景雪碧图代理与流畅模糊降级' }],
    });
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b27-backdrop',
      title: 'Batch 27 Backdrop Sprite Proxy Test',
      aspectRatio: '16:9',
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      durationSec: 3,
      approvedByUser: true,
      directorNotes: ['verify backdropMedia video proxy & lite blur cap'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 1.5,
          transcriptExcerpt: '视频背景测试',
          visualSubject: '虚化自口播背景',
          speakerLayout: 'pip-canvas',
          layoutRationale: '测试视频背景',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          backdropMedia: { src: 'assets/a-roll.mp4', blurPx: 22, dimOpacity: 0.72, kenBurns: true },
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            props: { title: '背景代理' },
            motionRationale: '测试卡槽',
          },
        },
        {
          id: 'seg-02',
          startSec: 1.5,
          endSec: 3,
          transcriptExcerpt: '零模糊图片背景',
          visualSubject: '清晰图背景',
          speakerLayout: 'pip-canvas',
          layoutRationale: '验证 blurPx=0 不被误加模糊',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          backdropMedia: { src: 'assets/bg-crisp.png', blurPx: 0, dimOpacity: 0.5, kenBurns: false },
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            props: { title: '清晰背景' },
            motionRationale: '测试卡槽',
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    const compiled = compileTimelineToHyperFrames({ studioRoot: STUDIO_ROOT, projectDir: tmpDir, timeline });
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(compiled.outDir, 'styles.css'), 'utf8');

    // 1. HTML emits lazy video (NO static src, NO preload="auto") + proxy canvas + capped lite-blur CSS var
    const vidMatch = html.match(/<video id="studio-backdrop-vid-seg-01"[^>]*>/);
    assert.ok(vidMatch, 'must emit studio-backdrop-vid-seg-01');
    assert.ok(!/\ssrc="/.test(vidMatch[0]), 'proxied video backdrop must NOT carry static src in HTML');
    assert.ok(!/preload="auto"/.test(vidMatch[0]), 'proxied video backdrop must NOT carry preload="auto"');
    assert.ok(vidMatch[0].includes('data-src="assets/a-roll.mp4"'), 'must carry data-src for conform');
    assert.ok(vidMatch[0].includes('--studio-backdrop-lite-blur:5px'), 'heavy blurPx=22 must cap lite blur to 5px');
    assert.match(html, /<canvas id="studio-backdrop-proxy-seg-01"[^>]*studio-backdrop-proxy/);
    assert.ok(
      html.includes('src="assets/bg-crisp.png"') && html.includes('--studio-backdrop-lite-blur:0px'),
      'blurPx=0 image backdrop must preserve 0px in lite mode',
    );
    assert.match(css, /#root\[data-preview-lite="true"\] \.studio-backdrop-media/);

    // 2. hyperframes lint must pass with 0 errors
    if (fs.existsSync(HF_BIN)) {
      const lintOut = execFileSync(HF_BIN, ['lint', compiled.outDir], { encoding: 'utf8' });
      assert.match(lintOut, /0 error\(s\)/, `hyperframes lint should have 0 errors:\n${lintOut}`);
    }

    // 3. Runtime verification of setupBackdropMedia in interactive sprite-preview, conform toggle, and overlay modes
    const kfSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'packages', 'runtime', 'kf-timeline.js'), 'utf8');
    const stageRuntimeSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'packages', 'runtime', 'stage-runtime.js'), 'utf8');

    const runScenario = (opts: { overlay?: boolean; headless?: boolean }) => {
      const underLayer = makeMockEl('div', 'layer-under-aroll');
      const wrap = makeMockEl('div', 'studio-backdrop-seg-01');
      const vid = makeMockEl('video', 'studio-backdrop-vid-seg-01');
      vid.setAttribute('data-src', 'assets/a-roll.mp4');
      vid.duration = 3;
      const canvas = makeMockEl('canvas', 'studio-backdrop-proxy-seg-01');
      wrap.querySelector = (sel: string) => {
        if (sel === 'video.studio-backdrop-media') return vid;
        if (sel === 'canvas.studio-backdrop-proxy') return canvas;
        return null;
      };

      const spriteSeeks: number[] = [];
      let mediaMode = opts.headless ? 'smart-conform' : 'sprite-preview';
      const toggleListeners: Array<() => void> = [];
      const docMap: Record<string, any> = {
        'layer-under-aroll': underLayer,
        'studio-backdrop-seg-01': wrap,
      };
      const sandbox: any = {
        window: null,
        navigator: { webdriver: Boolean(opts.headless) },
        location: { search: opts.overlay ? '?renderLayer=overlay' : '' },
        document: { getElementById: (id: string) => docMap[id] ?? null },
        Math, Array, Object, String, Number, Boolean, RegExp, Map, Set, isFinite, console,
      };
      sandbox.window = sandbox;
      sandbox.KFSpritePlayer = {
        getMediaMode: () => mediaMode,
        getProxyManifest: (src: string) => (src === 'assets/a-roll.mp4' ? { cols: 4, rows: 4, sheets: ['s1.jpg'] } : null),
        createCanvasPlayer: (_m: any, o: any) => ({
          el: o.canvas,
          seek: (sec: number) => {
            spriteSeeks.push(sec);
          },
        }),
        registerToggleListener: (fn: () => void) => toggleListeners.push(fn),
      };
      vm.createContext(sandbox);
      vm.runInContext(kfSrc, sandbox);
      vm.runInContext(stageRuntimeSrc, sandbox);
      const tl = sandbox.KFTimeline.timeline({ paused: true });
      sandbox.setupBackdropMedia(tl, 3, [
        { segmentId: 'seg-01', startSec: 0, endSec: 1.5, src: 'assets/a-roll.mp4', isVideo: true, blurPx: 22, dimOpacity: 0.72, kenBurns: true },
      ]);
      tl.duration(3);
      return {
        tl,
        underLayer,
        wrap,
        vid,
        canvas,
        spriteSeeks,
        setMediaMode: (next: string) => {
          mediaMode = next;
          toggleListeners.forEach((fn) => fn());
        },
      };
    };

    // Scenario A: Interactive sprite-preview -> 0 <video> decoders, canvas active, seamless toggle to original
    const sA = runScenario({});
    sA.tl.seek(0.75, false);
    assert.equal(sA.vid.getAttribute('src'), null, 'interactive preview must keep backdrop <video> detached');
    assert.equal(sA.vid.style.display, 'none');
    assert.equal(sA.canvas.style.display, 'block');
    assert.ok(sA.spriteSeeks.some((t) => Math.abs(t - 0.75) < 0.01), 'sprite player must seek to localSec=0.75');
    assert.match(String(sA.canvas.style.transform || ''), /^scale\(/, 'Ken Burns must transform active proxy canvas');

    // Toggle to 原片模式 -> lazily restores <video src> and seeks video.currentTime
    sA.setMediaMode('smart-conform');
    sA.tl.seek(1.1, false);
    assert.equal(sA.vid.getAttribute('src'), 'assets/a-roll.mp4');
    assert.equal(sA.vid.getAttribute('data-start'), '0');
    assert.equal(sA.vid.style.display, 'block');
    assert.equal(sA.canvas.style.display, 'none');
    assert.ok(Math.abs(sA.vid.currentTime - 1.1) < 0.05);

    // Scenario B: Headless render -> immediately attaches <video src> for full-res export
    const sB = runScenario({ headless: true });
    sB.tl.seek(0.5, false);
    assert.equal(sB.vid.getAttribute('src'), 'assets/a-roll.mp4');
    assert.equal(sB.canvas.style.display, 'none');

    // Scenario C: Hybrid overlay layer -> hides self-A-roll backdrop, 0 decoders, punches transparent backdrop class
    const sC = runScenario({ overlay: true });
    sC.tl.seek(0.6, false);
    assert.equal(sC.wrap.style.display, 'none');
    assert.equal(sC.vid.getAttribute('src'), null);
    assert.equal(sC.underLayer.classList.contains('is-transparent-backdrop'), true);
    sC.tl.seek(2.2, false);
    assert.equal(sC.underLayer.classList.contains('is-transparent-backdrop'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
