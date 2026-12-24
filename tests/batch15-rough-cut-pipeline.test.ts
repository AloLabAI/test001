import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  ChannelTasteRuleCategorySchema,
  ProjectConfigSchema,
  RoughCutMapSchema,
  RoughCutPlanSchema,
  StoryboardSchema,
  TranscriptFileSchema,
  type RoughCutPlan,
  type TranscriptWord,
} from '@studio/schema';
import {
  alignEnhancedAudioToVideo,
  applyAnchorSafeSnap,
  auditRoughCutPlan,
  buildAcousticTrackFromPcm,
  buildAudioPreviewPackage,
  buildProjectComponentCandidates,
  buildRoughCutMap,
  buildSubtitlesFromWords,
  buildTakesPackedMarkdown,
  buildWhisperPromptHint,
  cleanProjectCache,
  compareSeamTranscript,
  computeBandSpectralFlatness,
  estimateThreePointAudioOffsetMs,
  formatComponentCandidatesMarkdown,
  generateImpromptuReviewMarkdown,
  isMandarinSoftTailWord,
  lintStoryboard,
  lookupEditedTimestamp,
  mapEditedToSource,
  mapSourceToEdited,
  mapTextOverridesToEditedTimeline,
  mergeTermDictionaries,
  parseImpromptuReviewMarkdown,
  parseTimecodeToSec,
  remapWordsToEditedTimeline,
  renderRoughCutProject,
  spliceStereoPcmByPlan,
  DEFAULT_TERM_DICTIONARY,
} from '@studio/compiler';

function makeHarmonicSpeech(sr: number, durSec: number, amp = 0.25, f0 = 220): Float32Array {
  const n = Math.round(sr * durSec);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    // Harmonic Mandarin-like vowel energy inside 250–3500Hz
    out[i] =
      amp *
      (0.55 * Math.sin(2 * Math.PI * (f0 * 2) * t) +
        0.3 * Math.sin(2 * Math.PI * (f0 * 4) * t) +
        0.15 * Math.sin(2 * Math.PI * (f0 * 7) * t));
  }
  return out;
}

function makeDeterministicWhiteNoise(sr: number, durSec: number, amp = 0.25): Float32Array {
  const n = Math.round(sr * durSec);
  const out = new Float32Array(n);
  let state = 123456789;
  for (let i = 0; i < n; i += 1) {
    state = (1664525 * state + 1013904223) >>> 0;
    const u = state / 0xffffffff;
    out[i] = (u * 2 - 1) * amp;
  }
  return out;
}

function concatFloat32(parts: Float32Array[]): Float32Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function hasFfmpeg(): boolean {
  const r = spawnSync('ffmpeg', ['-version'], { stdio: 'pipe' });
  return r.status === 0;
}

test('Stage 0 schemas, taste-rule rough-cut category, and terms whisper hint', () => {
  assert.equal(ChannelTasteRuleCategorySchema.parse('rough-cut'), 'rough-cut');

  const plan = RoughCutPlanSchema.parse({
    projectId: 'ep-demo-rc',
    sourceVideo: '/tmp/raw.mp4',
    segments: [
      { id: 'rc-01', kind: 'keep', srcStartSec: 0.2, srcEndSec: 3.1, anchorStartText: '今天我们', anchorEndText: '体系' },
      { id: 'rc-02', kind: 'gap', gapDurationSec: 1.5 },
      { id: 'rc-03', kind: 'insert', srcStartSec: 0, srcEndSec: 2.0, insertSrc: 'assets/clip.mp4', insertHasAudio: true },
    ],
  });
  assert.equal(plan.approvedByUser, false);
  assert.equal(plan.pacingPolicy.inlinePauseKeepMaxSec, 0.8);
  assert.equal(plan.pacingPolicy.sectionPauseTargetSec, 0.42);
  assert.equal(plan.pacingPolicy.seamFadeMs, 20);

  // Invalid gap without gapDurationSec must reject
  assert.throws(() =>
    RoughCutPlanSchema.parse({
      projectId: 'ep-bad',
      sourceVideo: '/tmp/raw.mp4',
      segments: [{ id: 'rc-01', kind: 'gap' }],
    }),
  );

  // Extended ProjectConfig & TranscriptFile accept roughCut handoff metadata
  const proj = ProjectConfigSchema.parse({
    projectId: 'ep-demo-rc',
    title: 'Demo',
    aspectRatio: '16:9',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 10,
    sourceWidth: 1920,
    sourceHeight: 1080,
    roughCut: {
      enabled: true,
      sourceVideo: '/tmp/raw.mp4',
      jumpCutCount: 2,
      removedDurationSec: 4.5,
    },
  });
  assert.equal(proj.roughCut?.jumpCutCount, 2);

  const tr = TranscriptFileSchema.parse({
    projectId: 'ep-demo-rc',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 10,
    cues: [{ index: 1, startSec: 0, endSec: 3, text: '测试字幕' }],
    roughCutJumpCuts: [{ atSec: 3.1, removedSec: 2.4, cutType: 'ng-retake', visualJumpRisk: 'high' }],
  });
  assert.equal(tr.roughCutJumpCuts?.length, 1);

  const merged = mergeTermDictionaries(DEFAULT_TERM_DICTIONARY, { hint: ['MyCustomTool'] });
  const hint = buildWhisperPromptHint(merged, ['ExtraTerm']);
  assert.ok(hint.includes('Claude'));
  assert.ok(hint.includes('HyperFrames'));
  assert.ok(hint.includes('MyCustomTool'));
  assert.ok(hint.includes('ExtraTerm'));
});

test('Enhanced-voice 3-point cross-correlation alignment measures lag and flags clock drift', () => {
  const sr = 16000;
  // Build 12s speech-like pulsed waveform
  const parts: Float32Array[] = [];
  for (let i = 0; i < 12; i += 1) {
    parts.push(makeHarmonicSpeech(sr, 0.35, i % 2 === 0 ? 0.3 : 0.12, 200 + i * 15));
    parts.push(new Float32Array(Math.round(sr * 0.65)));
  }
  const ref = concatFloat32(parts);

  // Shift enhanced voice LATE by +45ms (prepend 45ms silence)
  const lagSamples = Math.round(0.045 * sr);
  const late = concatFloat32([new Float32Array(lagSamples), ref.subarray(0, ref.length - lagSamples)]);
  const est = estimateThreePointAudioOffsetMs(ref, late, { sampleRate: sr });
  assert.ok(Math.abs(est.offsetMs - 45) <= 5, `expected ~45ms, got ${est.offsetMs}ms`);
  assert.equal(est.driftWarning, undefined);

  // Simulate progressive clock drift (0ms early, +60ms late) -> driftWarning must trigger
  const drifted = new Float32Array(ref.length);
  for (let i = 0; i < ref.length; i += 1) {
    const shift = Math.round((i / ref.length) * 0.06 * sr);
    const srcIdx = i - shift;
    drifted[i] = srcIdx >= 0 && srcIdx < ref.length ? ref[srcIdx]! : 0;
  }
  const estDrift = estimateThreePointAudioOffsetMs(ref, drifted, { sampleRate: sr, driftThresholdMs: 15 });
  assert.ok(estDrift.threePointSpreadMs > 15, `expected spread > 15ms, got ${estDrift.threePointSpreadMs}ms`);
  assert.ok(Boolean(estDrift.driftWarning));
});

test('Chinese Acoustic Trio: spectral flatness separates voiced speech from breath & protects soft tails', () => {
  const sr = 16000;
  const voiced = makeHarmonicSpeech(sr, 1.0, 0.25, 240);
  const breath = makeDeterministicWhiteNoise(sr, 1.0, 0.22);

  const fVoiced = computeBandSpectralFlatness(voiced, 1000, sr, 250, 3500);
  const fBreath = computeBandSpectralFlatness(breath, 1000, sr, 250, 3500);
  assert.ok(fVoiced < 0.22, `voiced flatness should be <0.22, got ${fVoiced}`);
  assert.ok(fBreath > 0.35, `breath/noise flatness should be >0.35, got ${fBreath}`);

  assert.equal(isMandarinSoftTailWord('体系'), true);
  assert.equal(isMandarinSoftTailWord('的'), true);
  assert.equal(isMandarinSoftTailWord('了'), true);
  assert.equal(isMandarinSoftTailWord('视频'), false);

  // Layout: [0..0.5 quiet] [0.5..2.0 voiced] [2.0..2.6 breath noise] [2.6..3.2 quiet] [3.2..4.5 voiced] [4.5..5.5 quiet]
  const timelinePcm = concatFloat32([
    new Float32Array(Math.round(0.5 * sr)),
    makeHarmonicSpeech(sr, 1.5, 0.24, 230),
    makeDeterministicWhiteNoise(sr, 0.6, 0.16),
    new Float32Array(Math.round(0.6 * sr)),
    makeHarmonicSpeech(sr, 1.3, 0.24, 260),
    new Float32Array(Math.round(1.0 * sr)),
  ]);
  const track = buildAcousticTrackFromPcm(timelinePcm, { sampleRate: sr });

  // Inside breath region (2.3s), voiced mask must be 0 despite energy
  assert.equal(track.voiced[Math.round(2.3 / track.hopSec)], 0);
  // Inside harmonic speech (1.2s), voiced mask must be 1
  assert.equal(track.voiced[Math.round(1.2 / track.hopSec)], 1);

  const words: TranscriptWord[] = [
    { word: '这是', startSec: 0.55, endSec: 1.0 },
    { word: '认知', startSec: 1.0, endSec: 1.75 },
    { word: '体系', startSec: 1.75, endSec: 2.0 },
    { word: '非常', startSec: 3.25, endSec: 4.0 }, // elongated word 0.75s >= 0.65s
    { word: '重要', startSec: 4.0, endSec: 4.45 },
  ];

  // Deliberately clip soft tail "体系" at 1.92s and onset "非常" at 3.28s
  const plan: RoughCutPlan = RoughCutPlanSchema.parse({
    projectId: 'ep-ac',
    sourceVideo: '/tmp/s.mp4',
    segments: [
      { id: 'rc-01', kind: 'keep', srcStartSec: 0.4, srcEndSec: 1.92, anchorStartText: '这是', anchorEndText: '体系' },
      { id: 'rc-02', kind: 'keep', srcStartSec: 3.28, srcEndSec: 4.6, anchorStartText: '非常', anchorEndText: '重要' },
    ],
  });

  const report = auditRoughCutPlan({ plan, track, words });
  assert.equal(report.pass, false);
  assert.ok(report.issues.some((i) => i.kind === 'tail-clipped'), 'expected tail-clipped on soft tail 体系');
  assert.ok(report.issues.some((i) => i.kind === 'onset-clipped'), 'expected onset-clipped on 非常');
  assert.ok(report.issues.some((i) => i.kind === 'elongated-word'), 'expected elongated-word on 非常(0.75s)');
  assert.ok(report.issues.some((i) => i.kind === 'end-abrupt'), 'expected end-abrupt for short tail hold');

  // Unidirectional in-point rule: suggested rc-02 start must move BACKWARD (<= 3.28s), never forward over onset!
  const rc02Sug = report.suggestions.find((s) => s.segmentId === 'rc-02');
  assert.ok(rc02Sug && rc02Sug.suggestedSrcStartSec < 3.28);

  // Anchor-safe snap applies within tolerance and skips stale out-of-tolerance entries
  const applied = applyAnchorSafeSnap(plan, report.suggestions);
  assert.ok(applied.appliedCount >= 1);
  const stale = applyAnchorSafeSnap(plan, [
    {
      segmentId: 'rc-01',
      origSrcStartSec: 10.0,
      origSrcEndSec: 12.0,
      suggestedSrcStartSec: 9.8,
      suggestedSrcEndSec: 12.1,
      reasons: ['stale'],
    },
  ]);
  assert.equal(stale.appliedCount, 0);
  assert.equal(stale.skipped.length, 1);

  // Seam transcript diff normalizes terms (Cloud vs Claude is NOT flagged, real extra retake IS flagged)
  const cleanDiff = compareSeamTranscript('我们用Claude来做视频', '我们用claude来做视频');
  assert.equal(cleanDiff.extra.length, 0);
  assert.equal(cleanDiff.missing.length, 0);

  const retakeDiff = compareSeamTranscript('但是这一次效果很好', '但是但是这一次效果很好');
  assert.ok(retakeDiff.extra.length > 0);
});

test('Packed view, impromptu strikethrough round-trip, bidirectional map, and word-level subtitle rebuild', () => {
  const words: TranscriptWord[] = [
    { word: '大家', startSec: 0.2, endSec: 0.5 },
    { word: '好，', startSec: 0.5, endSec: 0.8 },
    { word: '呃那个', startSec: 1.4, endSec: 1.9 },
    { word: '今天', startSec: 3.0, endSec: 3.4 },
    { word: '聊聊', startSec: 3.4, endSec: 3.8 },
    { word: 'get Hub', startSec: 3.8, endSec: 4.3 },
    { word: '和', startSec: 4.3, endSec: 4.5 },
    { word: 'Claude。', startSec: 4.5, endSec: 5.0 },
  ];

  const packed = buildTakesPackedMarkdown(words, { projectId: 'ep-pack' });
  assert.ok(packed.markdown.includes('大家'));
  assert.ok(packed.phrases.length >= 2);

  // Impromptu review markdown -> strike out filler line -> edit text on kept line -> parse back
  const reviewMd = generateImpromptuReviewMarkdown(words, { projectId: 'ep-pack' });
  const editedMd = reviewMd
    .replace(/- \[1\.40-1\.90\] .*/, '- [1.40-1.90] ~~呃那个~~')
    .replace('大家好，', '大家好呀，');

  const basePlan = RoughCutPlanSchema.parse({
    projectId: 'ep-pack',
    sourceVideo: '/tmp/raw.mp4',
    sourceFingerprint: { sizeBytes: 100, mtimeMs: 100, durationSec: 6.0, width: 1920, height: 1080, fps: 30 },
    segments: [{ id: 'rc-01', kind: 'keep', srcStartSec: 0, srcEndSec: 6.0 }],
  });

  const synced = parseImpromptuReviewMarkdown(editedMd, basePlan, packed.phrases);
  assert.equal(synced.droppedLineCount, 1);
  assert.equal(synced.plan.segments.length, 2);
  assert.equal(synced.overrideCount, 1);

  // Bidirectional map + word-level remapping
  const cutMap = buildRoughCutMap(synced.plan, { sourceDurationSec: 6.0 });
  assert.equal(cutMap.jumpCuts.length, 1);
  assert.ok(cutMap.removedDurationSec > 1.5);

  const forward = mapSourceToEdited(cutMap, 3.4);
  assert.ok(forward !== null);
  const reverse = mapEditedToSource(cutMap, forward!.editedSec);
  assert.ok(reverse && Math.abs((reverse.srcSec ?? 0) - 3.4) < 0.01);

  const remappedWords = remapWordsToEditedTimeline(words, cutMap);
  assert.ok(!remappedWords.some((w) => w.word.includes('呃那个')), 'dropped filler must never leak into edited words');
  assert.ok(remappedWords.some((w) => w.word.includes('Claude')));

  const subs = buildSubtitlesFromWords(remappedWords, {
    aspectRatio: '16:9',
    textOverrides: mapTextOverridesToEditedTimeline(synced.plan.textOverrides, cutMap),
  });
  assert.ok(subs.srtText.includes('GitHub'), 'terms.ts auto rule should canonicalize get Hub -> GitHub');
  assert.ok(subs.srtText.includes('大家好呀'), 'subtitle-only textOverride should apply across multi-word phrase');
  assert.ok(!subs.srtText.includes('呃那个'));

  const lookup = lookupEditedTimestamp(cutMap, parseTimecodeToSec('0:01.00'), {
    sourceWords: words,
    editedCues: subs.cues,
  });
  assert.equal(lookup.outOfRange, false);
  assert.ok(lookup.segment !== undefined);
});

test('Sample-accurate stereo splice applies fades ONLY at discontinuous cut seams', () => {
  const sr = 1000; // 1kHz for fast exact math check
  const srcL = new Float32Array(5000).fill(1.0);
  const srcR = new Float32Array(5000).fill(1.0);

  const plan = RoughCutPlanSchema.parse({
    projectId: 'ep-splice',
    sourceVideo: '/tmp/s.mp4',
    pacingPolicy: { seamFadeMs: 20 },
    segments: [
      { id: 'rc-01', kind: 'keep', srcStartSec: 0.0, srcEndSec: 1.0 },
      // Contiguous with rc-01 -> NO seam fade between rc-01 and rc-02!
      { id: 'rc-02', kind: 'keep', srcStartSec: 1.0, srcEndSec: 2.0 },
      // Gap -> exact silence
      { id: 'rc-03', kind: 'gap', gapDurationSec: 0.5 },
      // Discontinuous jump -> fade-in & fade-out applied
      { id: 'rc-04', kind: 'keep', srcStartSec: 3.5, srcEndSec: 4.5 },
    ],
  });

  const res = spliceStereoPcmByPlan({ sourceLeft: srcL, sourceRight: srcR, plan, sampleRate: sr });
  assert.equal(res.durationSec, 3.5);
  // Check contiguous joint at sample 1000 stayed full amplitude 1.0 (zero click/dip)
  assert.equal(res.left[999], 1.0);
  assert.equal(res.left[1000], 1.0);
  // Check gap region [2000..2500) is exact 0
  assert.equal(res.left[2250], 0);
  // Check discontinuous jump start at 2500 fades from 0 upward
  assert.equal(res.left[2500], 0);
  assert.ok(res.left[2510]! > 0.3 && res.left[2510]! < 0.7);
  assert.equal(res.seamFadeCount, 4); // rc-01 head, rc-02 tail, rc-04 head, rc-04 tail
});

test('Downstream handoff: suggest surfaces jump cuts and storyboard-lint catches smooth move across jump cut', () => {
  const tr = TranscriptFileSchema.parse({
    projectId: 'ep-handoff',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0, endSec: 5.5, text: '以前我们手动剪片非常耗时间' },
      { index: 2, startSec: 5.5, endSec: 11.5, text: '现在用这套工作流效率直接提升十倍' },
    ],
    roughCutJumpCuts: [
      { atSec: 3.0, removedSec: 2.8, cutType: 'ng-retake', visualJumpRisk: 'high' },
    ],
  });

  const cands = buildProjectComponentCandidates({ transcript: tr });
  assert.ok(cands.some((w) => (w.roughCutJumpCuts?.length ?? 0) > 0));
  const md = formatComponentCandidatesMarkdown('ep-handoff', cands, { transcript: tr });
  assert.ok(md.includes('粗剪物理跳切图谱'));
  assert.ok(md.includes('✂️ 粗剪跳切'));

  const sb = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'ep-handoff',
    title: 'Handoff Test',
    aspectRatio: '16:9',
    durationSec: 12,
    approvedByUser: false,
    directorNotes: ['test'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6.0,
        transcriptExcerpt: '以前我们手动剪片非常耗时间',
        visualSubject: '主讲人开场',
        speakerLayout: 'full-center',
        layoutRationale: '开场建立信任',
        cameraMove: 'slow-push',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'none', motionRationale: '纯人像呼吸' },
      },
      {
        id: 'seg-02',
        startSec: 6.0,
        endSec: 12.0,
        transcriptExcerpt: '现在用这套工作流效率直接提升十倍',
        visualSubject: '效率对比',
        speakerLayout: 'split-primary',
        layoutRationale: '切换分屏',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: { mode: 'library', componentId: 'number-roll', props: { to: 10 }, motionRationale: '数字滚动' },
      },
    ],
  });

  const lint = lintStoryboard(sb, { transcript: tr });
  assert.ok(
    lint.warnings.some((w) => w.kind === 'jump-cut-continuity'),
    'expected jump-cut-continuity warning when full-center slow-push crosses @3.0s high-risk jump cut',
  );
});

test('End-to-end FFmpeg rough-cut: Gate 0 guard, audio preview, hash-cached render, and clean cache safety', { skip: !hasFfmpeg() }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-rc-e2e-'));
  try {
    const rawMp4 = path.join(tmpDir, 'raw.mp4');
    // Generate 5s 320x180 30fps test video with 440Hz tone
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=5:size=320x180:rate=30',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=5:sample_rate=48000',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        rawMp4,
      ],
      { stdio: 'pipe' },
    );

    // Also test alignEnhancedAudioToVideo on a delayed WAV
    const delayedWav = path.join(tmpDir, 'enhanced-late.wav');
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-i',
        rawMp4,
        '-vn',
        '-af',
        'adelay=40|40',
        '-ac',
        '2',
        '-ar',
        '48000',
        '-c:a',
        'pcm_s16le',
        delayedWav,
      ],
      { stdio: 'pipe' },
    );
    const alignedWav = path.join(tmpDir, 'rough-cut', 'voice-aligned.wav');
    const alignRes = alignEnhancedAudioToVideo({
      sourceVideoPath: rawMp4,
      enhancedAudioPath: delayedWav,
      outWavPath: alignedWav,
    });
    assert.ok(fs.existsSync(alignRes.outWavPath));

    const sourceWords: TranscriptWord[] = [
      { word: '第一句', startSec: 0.2, endSec: 1.0 },
      { word: '口误废话', startSec: 1.8, endSec: 2.8 },
      { word: '第二句', startSec: 3.3, endSec: 4.4 },
    ];

    const unapprovedPlan = RoughCutPlanSchema.parse({
      projectId: 'ep-e2e',
      sourceVideo: rawMp4,
      approvedByUser: false,
      segments: [
        { id: 'rc-01', kind: 'keep', srcStartSec: 0.0, srcEndSec: 1.4, anchorStartText: '第一句' },
        { id: 'rc-02', kind: 'keep', srcStartSec: 3.1, srcEndSec: 4.8, anchorStartText: '第二句', cutType: 'ng-retake' },
      ],
      droppedItems: [
        { srcStartSec: 1.4, srcEndSec: 3.1, text: '口误废话', category: 'retake', rationale: '重录废稿' },
      ],
    });

    // Gate 0 MUST block unapproved render
    assert.throws(
      () => renderRoughCutProject({ projectDir: tmpDir, plan: unapprovedPlan, sourceWords }),
      /门禁 0 拦截/,
    );

    // Audio-first preview bundle must succeed before video render
    const preMap = buildRoughCutMap(unapprovedPlan, { sourceDurationSec: 5.0 });
    const preCues = buildSubtitlesFromWords(remapWordsToEditedTimeline(sourceWords, preMap)).cues;
    const prevPkg = buildAudioPreviewPackage({
      sourceAudioOrVideoPath: rawMp4,
      plan: unapprovedPlan,
      cutMap: preMap,
      editedCues: preCues,
      projectDir: tmpDir,
      chunkSec: 120,
    });
    assert.ok(fs.existsSync(prevPkg.wavPath));
    assert.ok(fs.existsSync(prevPkg.fullMp3Path));
    assert.equal(prevPkg.chunkPaths.length, 1);
    assert.ok(fs.existsSync(prevPkg.reviewHtmlPath));
    assert.ok(fs.readFileSync(prevPkg.reviewHtmlPath, 'utf8').includes('试听接缝'));

    // Approve Gate 0 -> render #1 (cache misses) -> render #2 (100% cache hits!)
    const approvedPlan: RoughCutPlan = { ...unapprovedPlan, approvedByUser: true };
    const r1 = renderRoughCutProject({ projectDir: tmpDir, plan: approvedPlan, sourceWords });
    assert.equal(r1.cacheMisses, 2);
    assert.equal(r1.cacheHits, 0);
    assert.ok(fs.existsSync(r1.editedVideoPath));
    assert.ok(fs.existsSync(r1.editedSrtPath));
    assert.ok(fs.existsSync(r1.originalSrtPath));
    assert.ok(fs.existsSync(r1.editedWordsPath));
    assert.ok(fs.existsSync(r1.cutMapPath));
    assert.ok(fs.existsSync(r1.lockedPlanPath));
    assert.ok(r1.cutMap.loudness !== undefined);
    assert.equal(r1.cutMap.jumpCuts.length, 1);
    assert.ok(!fs.readFileSync(r1.editedSrtPath, 'utf8').includes('口误废话'));

    const parsedMap = RoughCutMapSchema.parse(JSON.parse(fs.readFileSync(r1.cutMapPath, 'utf8')));
    assert.equal(parsedMap.editedDurationSec, 3.1);

    const r2 = renderRoughCutProject({ projectDir: tmpDir, plan: approvedPlan, sourceWords });
    assert.equal(r2.cacheHits, 2);
    assert.equal(r2.cacheMisses, 0);

    // `cleanProjectCache` must remove `.rough-cut-cache` while strictly preserving `rough-cut/` outputs
    const cleaned = cleanProjectCache(tmpDir);
    assert.ok(cleaned.removedDirs.includes('.rough-cut-cache'));
    assert.ok(fs.existsSync(r1.editedVideoPath));
    assert.ok(fs.existsSync(r1.cutMapPath));
    assert.ok(fs.existsSync(r1.lockedPlanPath));
  } finally {
    // Restore write permission on read-only locked plan before temp cleanup
    const locked = path.join(tmpDir, 'rough-cut', 'cut-plan.final.json');
    if (fs.existsSync(locked)) {
      try {
        fs.chmodSync(locked, 0o644);
      } catch {
        // Ignore
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
