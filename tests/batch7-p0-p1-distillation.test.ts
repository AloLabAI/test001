import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  COMPONENT_SEMANTIC_CATALOG,
  analyzeFrameRateHealth,
  buildLoudnormFilterExpr,
  buildPageCleanupScript,
  emitPrimitivesJs,
  buildProjectComponentCandidates,
  buildSelectorMeasureScript,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  computeFaceFocusAndSafeZone,
  computeMediaFrameStopsFromTargets,
  countTranscriptSpeechGaps,
  detectDuplicateFrameSignature,
  detectSemanticHints,
  estimateAudioLagSamples,
  evaluatePostMixAudibility,
  formatComponentCandidatesMarkdown,
  initStarterSfxLibrary,
  lintStoryboard,
  loadSfxIndex,
  mixProjectAudio,
  parseLoudnormPass1Json,
  planSfxCues,
  recordWebCaptureSource,
  writeWav16Stereo,
} from '../packages/compiler/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

test('P0-1: 2-pass linear loudnorm parser/builder and end-to-end linear mastering work cleanly', () => {
  const sampleLog = `
[Parsed_loudnorm_0 @ 0x1] {
  "input_i" : "-21.40",
  "input_tp" : "-4.20",
  "input_lra" : "6.80",
  "input_thresh" : "-32.10",
  "target_offset" : "0.35"
}`;
  const stats = parseLoudnormPass1Json(sampleLog);
  assert.ok(stats);
  assert.equal(stats.inputI, -21.4);
  assert.equal(stats.targetOffset, 0.35);

  const linear = buildLoudnormFilterExpr({ targetLufs: -14, truePeakDb: -1.5, pass1: stats });
  assert.equal(linear.mode, 'linear-2pass');
  assert.ok(linear.expr.includes('linear=true'));
  assert.ok(linear.expr.includes('measured_I=-21.4'));

  // Non-finite silent stream gracefully falls back
  const silentLog = `{ "input_i" : "-inf", "input_tp" : "-inf", "input_lra" : "0.00", "input_thresh" : "-inf", "target_offset" : "inf" }`;
  assert.equal(parseLoudnormPass1Json(silentLog), null);
  const fallback = buildLoudnormFilterExpr({ targetLufs: -14, truePeakDb: -1.5, pass1: null });
  assert.equal(fallback.mode, 'dynamic-fallback');
  assert.ok(!fallback.expr.includes('linear=true'));

  // End-to-end 2-pass linear mixProjectAudio on a synthetic 3s MP4 fixture
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-2pass-'));
  try {
    const voiceWav = path.join(tmpDir, 'voice.wav');
    const sr = 48000;
    const n = sr * 3;
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const t = i / sr;
      const env = t < 1.2 || t > 1.9 ? 0.14 : 0.0005;
      const s = Math.sin(2 * Math.PI * 220 * t) * env;
      L[i] = s;
      R[i] = s;
    }
    writeWav16Stereo(voiceWav, L, R, sr);

    const mp4In = path.join(tmpDir, 'in.mp4');
    execFileSync('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x1e2430:s=320x180:d=3:r=24',
      '-i', voiceWav,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-shortest', mp4In,
    ]);

    const sfxDir = path.join(tmpDir, 'sfx');
    initStarterSfxLibrary(sfxDir);
    const index = loadSfxIndex(sfxDir)!;
    const clips = planSfxCues([{ at: 1.5, cat: 'pop', tier: 'main' }], index, { seed: 3, gain: 0.5 });

    const mp4Out = path.join(tmpDir, 'out.mp4');
    const res = mixProjectAudio({
      videoPath: mp4In,
      outVideoPath: mp4Out,
      projectDir: tmpDir,
      durationSec: 3,
      clips,
      sfxLibDir: sfxDir,
    });
    assert.equal(res.loudnormMode, 'linear-2pass');
    assert.ok(fs.existsSync(mp4Out));
    assert.ok(typeof res.finalLufs === 'number' && Number.isFinite(res.finalLufs));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P0-1: post-mix residual audibility verifier recovers lag and grades UNMASKED vs MASKED accurately', () => {
  const sr = 16000;
  const dur = 4;
  const n = sr * dur;
  const voice = new Float32Array(n);
  const mix = new Float32Array(n);
  const lag = 32; // +2ms priming offset

  // Speech active at 0.0..1.2s and 2.2..3.8s; breath gap at 1.2..2.2s
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const speaking = t < 1.2 || t > 2.2;
    voice[i] = speaking ? Math.sin(2 * Math.PI * 190 * t) * 0.16 : 0;
  }
  for (let i = 0; i < n; i += 1) {
    const srcIdx = i - lag;
    mix[i] = srcIdx >= 0 && srcIdx < n ? voice[srcIdx]! * 1.15 : 0;
  }

  // Cue 1 at 1.5s inside quiet gap -> UNMASKED
  for (let i = Math.round(1.5 * sr) + lag; i < Math.round(1.7 * sr) + lag; i += 1) {
    const t = i / sr;
    mix[i] = mix[i]! + Math.sin(2 * Math.PI * 880 * t) * 0.18;
  }
  // Cue 2 at 2.8s buried silently under voice -> MASKED
  for (let i = Math.round(2.8 * sr) + lag; i < Math.round(3.0 * sr) + lag; i += 1) {
    const t = i / sr;
    mix[i] = mix[i]! + Math.sin(2 * Math.PI * 660 * t) * 0.002;
  }

  const detectedLag = estimateAudioLagSamples(mix, voice, sr);
  assert.ok(Math.abs(detectedLag - lag) <= 2, `expected lag near ${lag}, got ${detectedLag}`);

  const gaps = countTranscriptSpeechGaps([
    { index: 1, startSec: 0, endSec: 1.2, text: '第一句' },
    { index: 2, startSec: 2.2, endSec: 3.8, text: '第二句' },
  ]);
  assert.equal(gaps.length, 1);

  const report = evaluatePostMixAudibility({
    mixSamples: mix,
    voiceSamples: voice,
    durationSec: dur,
    sr,
    speechGapCount: gaps.length,
    clips: [
      { id: 'c1', kind: 'sfx', cat: 'pop', src: 'pop.wav', startSec: 1.5, atSec: 1.5, durationSec: 0.2, volume: 0.5 },
      { id: 'c2', kind: 'sfx', cat: 'click', src: 'click.wav', startSec: 2.8, atSec: 2.8, durationSec: 0.2, volume: 0.5 },
    ],
  });

  assert.equal(report.unmaskedCount, 1);
  assert.equal(report.maskedCount, 1);
  assert.equal(report.cues[0]!.grade, 'unmasked');
  assert.equal(report.cues[1]!.grade, 'masked');
  assert.equal(report.minUnmaskedRequired, 1);
  assert.equal(report.pass, true);
});

test('P0-2 & P1-7: VFR check, duplicate-frame cadence signature, and face safe-zone computation work accurately', () => {
  const cfr = analyzeFrameRateHealth('30000/1001', '30000/1001');
  assert.equal(cfr.isVfr, false);
  assert.equal(cfr.nearestStdFps, 29.97);

  const vfr = analyzeFrameRateHealth('30/1', '28.4/1');
  assert.equal(vfr.isVfr, true);
  assert.ok(vfr.warning && vfr.warning.includes('VFR'));

  // 25fps repeated into 30fps -> every 6th frame diff drops near zero
  const dupDiffs = Array.from({ length: 48 }, (_, i) => (i % 6 === 2 ? 0.05 : 4.2 + (i % 3) * 0.4));
  const sig = detectDuplicateFrameSignature(dupDiffs, 30);
  assert.equal(sig.found, true);
  assert.equal(sig.period, 6);
  assert.equal(sig.impliedRealFps, 25);

  // Normal continuous motion should not trigger dup signature
  const smoothDiffs = Array.from({ length: 48 }, (_, i) => 3.5 + Math.sin(i * 0.4) * 0.7);
  assert.equal(detectDuplicateFrameSignature(smoothDiffs, 30).found, false);

  // Automated face focus & expanded union safe-zone
  const face = computeFaceFocusAndSafeZone(
    [
      { x: 0.52, y: 0.22, w: 0.16, h: 0.24 },
      { x: 0.54, y: 0.24, w: 0.16, h: 0.24 },
      { x: 0.53, y: 0.23, w: 0.16, h: 0.24 },
    ],
    4,
  );
  assert.ok(face);
  assert.ok(face.speakerFocus.x > 0.58 && face.speakerFocus.x < 0.64);
  assert.equal(face.faceSafeZone.detectRate, 0.75);
  assert.ok(face.faceSafeZone.y < 0.22, 'safe zone must expand upward for hair clearance');
  assert.ok(face.faceSafeZone.w > 0.18);
});

test('P0-2: storyboard-lint catches tail-guard, rotation, face collision, light-theme craft, and semantic gaps', () => {
  const project = ProjectConfigSchema.parse({
    projectId: 'lint-test',
    title: 'Lint Test',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'warm-cream',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 24,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.28, y: 0.34 },
    faceSafeZone: { x: 0.16, y: 0.12, w: 0.24, h: 0.46, detectRate: 1, sampleCount: 6 },
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'lint-test',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 24,
    cues: [
      { index: 1, startSec: 0, endSec: 4, text: '大家好我是阿明，今天测三款工具' },
      { index: 2, startSec: 4, endSec: 24, text: '觉得有用记得点赞关注一键三连' },
    ],
  });

  const sb = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'lint-test',
    title: 'Lint Test',
    aspectRatio: '16:9',
    themeId: 'warm-cream',
    subtitleStyle: 'dark-pill',
    durationSec: 24,
    approvedByUser: true,
    directorNotes: ['测试门禁拦截'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 4,
        transcriptExcerpt: '测试1',
        visualSubject: '主体1',
        speakerLayout: 'full-center',
        layoutRationale: '测试',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'num-list',
          slotPlacement: 'overlay-left', // collides with speaker on left (x: 0.16..0.40)
          beats: [{ atSec: 3.8, label: '尾拍被吞' }], // 0.2s < 0.5s tail guard
          props: { items: ['A', 'B'] },
          motionRationale: '测试',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 4,
        endSec: 8,
        transcriptExcerpt: '测试2',
        visualSubject: '主体2',
        speakerLayout: 'split-primary',
        layoutRationale: '测试',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: { mode: 'library', componentId: 'num-list', props: { items: ['A', 'B'] }, motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-03',
        startSec: 8,
        endSec: 12,
        transcriptExcerpt: '测试3',
        visualSubject: '主体3',
        speakerLayout: 'split-primary',
        layoutRationale: '测试',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'library', componentId: 'num-list', props: { items: ['A', 'B'] }, motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-04',
        startSec: 12,
        endSec: 16,
        transcriptExcerpt: '测试4',
        visualSubject: '主体4',
        speakerLayout: 'split-primary',
        layoutRationale: '测试',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'library', componentId: 'media-stage', props: { media: 'assets/missing.png' }, motionRationale: '测试' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });

  const report = lintStoryboard(sb, { project, projectDir: os.tmpdir(), transcript });
  const kinds = new Set(report.warnings.map((w) => w.kind));
  assert.ok(kinds.has('tail-guard'), 'must catch beat < 0.5s before segment end');
  assert.ok(kinds.has('layout-rotation'), 'must catch 3 consecutive split-primary');
  assert.ok(kinds.has('component-rotation'), 'must catch 3 consecutive num-list');
  assert.ok(kinds.has('face-collision'), 'must catch overlay-left colliding with faceSafeZone');
  assert.ok(kinds.has('unresolved-input'), 'must catch missing media-frame asset on approved storyboard');
  assert.ok(kinds.has('light-theme-craft'), 'must flag warm-cream + dark-pill');
  assert.ok(kinds.has('semantic-coverage'), 'must flag missing lower-third and cta-endcard');
});

test('P1-4: web-capture DOM-to-percentage stops converter, scripts, and sources.md ledger work cleanly', () => {
  const stops = computeMediaFrameStopsFromTargets(
    [
      { selector: 'h1', x: 128, y: 200, w: 640, h: 100, textSnippet: 'Hero Title' },
      { selector: '.missing', missing: true },
    ],
    1280,
    2000,
  );
  assert.equal(stops.length, 1);
  assert.equal(stops[0]!.x, 10);
  assert.equal(stops[0]!.y, 10);
  assert.equal(stops[0]!.w, 50);
  assert.equal(stops[0]!.h, 5);
  assert.equal(stops[0]!.centerYPct, 12.5);

  // Verify emitted browser scripts are syntactically valid JS
  assert.doesNotThrow(() => new Function(`return ${buildPageCleanupScript()}`));
  assert.doesNotThrow(() => new Function(`return ${buildSelectorMeasureScript(['h1', '.card'])}`));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-sources-'));
  try {
    const ledger = recordWebCaptureSource(tmpDir, {
      url: 'https://example.com/report',
      slug: 'report-2026',
      capturedAt: '2026-12-20T00:00:00.000Z',
      viewportWidth: 1280,
      viewportHeight: 800,
      dpr: 2,
      pageWidthCss: 1280,
      pageHeightCss: 2400,
      imageWidthPx: 2560,
      imageHeightPx: 4800,
      imageRelPath: 'assets/pages/report-2026/page.png',
      targets: [],
      mediaFrameStops: stops,
    });
    const text = fs.readFileSync(ledger, 'utf8');
    assert.ok(text.includes('report-2026'));
    assert.ok(text.includes('2560×4800'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P1-6: semantic component catalog has 1:1 parity with all ui-lib components and recommends with rotation penalty', () => {
  const uiLibComps = fs
    .readdirSync(path.join(STUDIO_ROOT, 'ui-lib', 'components'))
    .filter((f) => f.endsWith('.js') && f !== 'sample.js')
    .map((f) => f.replace(/\.js$/, ''))
    .sort();

  const catalogIds = new Set(COMPONENT_SEMANTIC_CATALOG.map((c) => c.id));
  for (const comp of uiLibComps) {
    assert.ok(catalogIds.has(comp), `ui-lib component "${comp}" is missing from COMPONENT_SEMANTIC_CATALOG`);
  }
  assert.ok(catalogIds.has('media-stage'));
  assert.ok(catalogIds.has('media-crash-zoom'));
  assert.ok(catalogIds.has('media-grid-hero'));
  assert.ok(catalogIds.has('media-live-bento'));

  const introHint = detectSemanticHints('大家好我是小明，专注 AI 工程效率', 'opening');
  assert.ok(introHint.tags.includes('intro-self'));

  const transcript = TranscriptFileSchema.parse({
    projectId: 'sem-test',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 18,
    cues: [
      { index: 1, startSec: 0, endSec: 5, text: '大家好我是小明，今天分享实战干货' },
      { index: 2, startSec: 5, endSec: 11, text: '很多人以为提示词越长越好，其实恰恰相反' },
      { index: 3, startSec: 11, endSec: 18, text: '如果觉得有启发，欢迎点赞关注一键三连' },
    ],
  });

  const suggestions = buildProjectComponentCandidates({ transcript });
  assert.equal(suggestions.length, 3);
  assert.equal(suggestions[0]!.candidates[0]!.id, 'lower-third');
  assert.ok(
    suggestions[1]!.candidates.some((c) => c.id === 'myth-vs-fact' || c.id === 'error-retype'),
    'turn-myth copy should surface myth-vs-fact or error-retype',
  );
  assert.ok(
    suggestions[2]!.candidates[0]!.id === 'platform-cta' || suggestions[2]!.candidates[0]!.id === 'cta-endcard',
    'closing triple-action copy should rank platform-cta or cta-endcard first',
  );
  assert.ok(
    suggestions[2]!.candidates.some((c) => c.id === 'cta-endcard'),
    'cta-endcard should remain in top closing candidates',
  );

  const md = formatComponentCandidatesMarkdown('sem-test', suggestions);
  assert.ok(md.includes('lower-third') && md.includes('cta-endcard'));
});

test('P1-5 & P1-8: media-frame new modes compile cleanly and G5 createSchematicStage animates deterministically', () => {
  // 1. Test G5 createSchematicStage in MIT sandbox
  class MockStyle { [k: string]: string; }
  class MockClassList {
    set = new Set<string>();
    toggle(c: string, force?: boolean) {
      const next = force === undefined ? !this.set.has(c) : Boolean(force);
      if (next) this.set.add(c);
      else this.set.delete(c);
      return next;
    }
    contains(c: string) { return this.set.has(c); }
  }
  class MockEl {
    tagName: string;
    className = '';
    textContent = '';
    style = new MockStyle();
    attrs: Record<string, string> = {};
    children: MockEl[] = [];
    classList = new MockClassList();
    constructor(tag: string) { this.tagName = tag.toUpperCase(); }
    setAttribute(k: string, v: string) { this.attrs[k] = String(v); }
    getAttribute(k: string) { return this.attrs[k] ?? null; }
    appendChild(ch: MockEl) { this.children.push(ch); return ch; }
  }

  const sandbox: Record<string, any> = {
    document: {
      createElement: (t: string) => new MockEl(t),
      createElementNS: (_ns: string, t: string) => new MockEl(t),
    },
    Math, Number, String, Array, Object, Boolean, Error,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8'), sandbox);
  vm.runInNewContext(emitPrimitivesJs(), sandbox);

  const KFP = sandbox.KFPrimitives;
  assert.match(KFP.version, /^1\.[3-9]\./);
  const stage = KFP.createSchematicStage({ width: 960, height: 540, frostedPanel: true });
  assert.ok(stage.iconNames.length >= 12);

  stage.addPath({ d: 'M80 120 H880', at: 0.1, dur: 0.4, tone: 'muted' });
  const conn = stage.addConnector({ from: { x: 180, y: 270 }, to: { x: 480, y: 270 }, bow: -35, at: 0.4, dur: 0.4, tone: 'accent' });
  const nodeB = stage.addNode({ x: 480, y: 270, label: '推理引擎', at: 0.2, arriveAt: conn.arriveAt, tone: 'accent' });
  stage.addIcon({ name: 'cpu', x: 180, y: 270, at: 0.1, dur: 0.3 });
  const dot = stage.addTraveller({ from: { x: 180, y: 270 }, to: { x: 480, y: 270 }, bow: -35, at: 0.4, dur: 0.4 });

  stage.update(0.3);
  assert.equal(nodeB.classList.contains('is-lit'), false, 'node must stay unlit before connector arrives');
  assert.equal(dot.style.opacity, '0');

  stage.update(0.6);
  assert.ok(Number(dot.style.opacity) > 0.5, 'traveller dot must be visible mid-flight');

  stage.update(0.95);
  assert.equal(nodeB.classList.contains('is-lit'), true, 'node must light up when connector arrives');
  assert.equal(Number(conn.arrowEl.style.opacity), 1);

  // Backward seek reverts lit state cleanly
  stage.update(0.3);
  assert.equal(nodeB.classList.contains('is-lit'), false, 'backward seek must unlight node deterministically');

  // 2. Compile media-frame with scrollTour, magnifier, echoBlur, splitSlider, frameStyle + 5 new ui-lib components
  const tmpProj = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-batch7-compile-'));
  try {
    fs.mkdirSync(path.join(tmpProj, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpProj, 'assets/a-roll.mp4'), 'stub');
    fs.writeFileSync(path.join(tmpProj, 'assets/page.png'), 'stub');
    fs.writeFileSync(path.join(tmpProj, 'assets/after.png'), 'stub');

    const proj = ProjectConfigSchema.parse({
      projectId: 'batch7-demo',
      title: 'Batch 7 Integration',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'tech-light',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 21,
      sourceWidth: 1920,
      sourceHeight: 1080,
      speakerFocus: { x: 0.62, y: 0.34 },
    });
    const tr = TranscriptFileSchema.parse({
      projectId: 'batch7-demo',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 21,
      cues: [
        { index: 1, startSec: 0, endSec: 7, text: '先看网页长图滚动拍摄与放大镜' },
        { index: 2, startSec: 7, endSec: 14, text: '再看滑块对比与竖图同源模糊底床' },
        { index: 3, startSec: 14, endSec: 21, text: '最后看句法字卡与评论区弹幕共鸣' },
      ],
    });
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'batch7-demo',
      title: 'Batch 7 Integration',
      aspectRatio: '16:9',
      durationSec: 21,
      approvedByUser: true,
      directorNotes: ['验证 P1 media-frame 扩展模式与 5 个新组件编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: '网页滚动拍摄',
          visualSubject: '长网页滚动',
          speakerLayout: 'pip-corner',
          layoutRationale: '全幅看网页',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            variant: 'tilt-reveal',
            props: {
              media: 'assets/page.png',
              sourceTag: 'DOCS',
              focus: [{ x: 10, y: 24, w: 70, h: 20, scale: 1.45, label: '关键条款' }],
            },
            motionRationale: '验证 media-stage tilt-reveal + focus',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
        {
          id: 'seg-02',
          startSec: 4,
          endSec: 8,
          transcriptExcerpt: '放大镜与模糊底床',
          visualSubject: '局部放大',
          speakerLayout: 'split-primary',
          layoutRationale: '边讲边看',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'media-crash-zoom',
            variant: 'rebound',
            props: {
              media: 'assets/page.png',
              target: { x: 42, y: 35, w: 28, h: 24, label: '核心数据' },
              scale: 2.2,
            },
            motionRationale: '验证 media-crash-zoom',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
        {
          id: 'seg-03',
          startSec: 8,
          endSec: 12,
          transcriptExcerpt: '滑块对比',
          visualSubject: '改前改后对比',
          speakerLayout: 'pip-canvas',
          layoutRationale: '全白板对比',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'media-grid-hero',
            variant: 'morph',
            props: {
              items: [
                { src: 'assets/page.png', title: '改前' },
                { src: 'assets/after.png', title: '改后' },
              ],
              heroIndex: 1,
            },
            motionRationale: '验证 media-grid-hero',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
        {
          id: 'seg-04',
          startSec: 12,
          endSec: 16,
          transcriptExcerpt: '词槽轮换',
          visualSubject: '词槽轮换',
          speakerLayout: 'full-center',
          layoutRationale: '侧边叠层',
          cameraMove: 'slow-push',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'word-slot-cycle',
            props: { prefix: '一键搞定', words: ['分镜', '动效', '混音'] },
            motionRationale: '验证 word-slot-cycle',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
        {
          id: 'seg-05',
          startSec: 16,
          endSec: 21,
          transcriptExcerpt: '评论弹幕',
          visualSubject: '弹幕共鸣',
          speakerLayout: 'full-punch-in',
          layoutRationale: '侧边弹幕',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'danmu-praise',
            props: { items: ['太实用了', '终于开源合规', '马上安排！'] },
            motionRationale: '验证 danmu-praise',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
      ],
    });

    const tl = compileStoryboardToTimeline({ project: proj, storyboard: sb, transcript: tr, projectDir: tmpProj });
    assert.equal(tl.bRollTrack[3]!.slotPlacement, 'overlay-left', 'word-slot-cycle auto-places in negative space left when speaker is on right');
    assert.equal(tl.bRollTrack[4]!.slotPlacement, 'overlay-left', 'danmu-praise auto-places in negative space left');

    const res = compileTimelineToHyperFrames({ studioRoot: STUDIO_ROOT, projectDir: tmpProj, timeline: tl });
    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    assert.ok(html.includes('ui-lib/components/media-stage.js'));
    assert.ok(html.includes('ui-lib/components/media-crash-zoom.js'));
    assert.ok(html.includes('ui-lib/components/media-grid-hero.js'));
    assert.ok(html.includes('ui-lib/components/word-slot-cycle.js'));
    assert.ok(html.includes('ui-lib/components/danmu-praise.js'));

    // Verify emitted stage.js is 100% syntactically valid JS
    assert.doesNotThrow(() => new Function(stageJs), 'compiled stage.js must be syntactically valid');
  } finally {
    fs.rmSync(tmpProj, { recursive: true, force: true });
  }
});
