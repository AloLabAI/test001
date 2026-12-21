import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BgmConfigSchema,
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  auditProjectSfx,
  buildSfxLibrary,
  compileStoryboardToTimeline,
  deriveStructuralSfxCues,
  evaluateSfxAudit,
  initStarterSfxLibrary,
  loadSfxIndex,
  mixProjectAudio,
  planSfxCues,
  renderSfxTimelineSvg,
  writeWav16Stereo,
} from '../packages/compiler/src/index.ts';

function generateWarmBgmWav(outPath: string, durationSec = 5): void {
  const sr = 48000;
  const n = Math.round(durationSec * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const freqs = [220, 277.18, 329.63]; // warm A major pad
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    let s = 0;
    for (const f of freqs) s += Math.sin(2 * Math.PI * f * t) * 0.08;
    L[i] = s;
    R[i] = s * 0.95;
  }
  writeWav16Stereo(outPath, L, R, sr);
}

test('initStarterSfxLibrary generates 18x4 normalized MIT procedural WAVs and buildSfxLibrary imports + honors rejects.txt', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-sfx-lib-'));
  try {
    const starterDir = path.join(tmpDir, 'starter');
    const starterRes = initStarterSfxLibrary(starterDir);
    assert.equal(starterRes.categoryCount, 18);
    assert.equal(starterRes.fileCount, 72);
    assert.ok(fs.existsSync(starterRes.indexPath));

    const index = loadSfxIndex(starterDir);
    assert.ok(index);
    assert.equal(index.cats.whoosh!.items.length, 4);
    // Whoosh peakAt should lie cleanly inside its duration (not 0 and not past end)
    const firstWhoosh = index.cats.whoosh!.items[0]!;
    assert.ok(firstWhoosh.p > 0.03 && firstWhoosh.p < firstWhoosh.d);
    assert.ok(fs.existsSync(path.join(starterDir, firstWhoosh.f)));

    // Now test buildSfxLibrary importing from a raw folder with Kenney prefix + category folder + rejects.txt
    const rawDir = path.join(tmpDir, 'raw');
    const builtDir = path.join(tmpDir, 'built');
    fs.mkdirSync(path.join(rawDir, 'whoosh'), { recursive: true });
    fs.mkdirSync(path.join(rawDir, 'kenney-ui'), { recursive: true });
    fs.copyFileSync(path.join(starterDir, 'whoosh/whoosh_01.wav'), path.join(rawDir, 'whoosh/a.wav'));
    fs.copyFileSync(path.join(starterDir, 'whoosh/whoosh_02.wav'), path.join(rawDir, 'whoosh/b.wav'));
    fs.copyFileSync(path.join(starterDir, 'click/click_01.wav'), path.join(rawDir, 'kenney-ui/click_001.wav'));
    fs.mkdirSync(builtDir, { recursive: true });
    fs.writeFileSync(path.join(builtDir, 'rejects.txt'), 'whoosh_02\n', 'utf8');

    const built = buildSfxLibrary({ sourceDir: rawDir, outDir: builtDir });
    assert.equal(built.importedCount, 2); // whoosh_01 + click_01 (whoosh_02 rejected)
    const builtIndex = loadSfxIndex(builtDir);
    assert.ok(builtIndex);
    assert.equal(builtIndex.cats.whoosh!.items.length, 1);
    assert.equal(builtIndex.cats.click!.items.length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('planSfxCues is deterministic, peak-aligns whoosh/riser, avoids repeats, and respects tier gain hierarchy', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-sfx-plan-'));
  try {
    initStarterSfxLibrary(tmpDir);
    const index = loadSfxIndex(tmpDir)!;

    const cues = [
      { at: 2.0, cat: 'whoosh' as const, tier: 'main' as const },
      { at: 4.0, cat: 'whoosh' as const, tier: 'main' as const },
      { at: 6.0, cat: 'whoosh' as const, tier: 'main' as const },
      { at: 6.5, cat: 'pop' as const, tier: 'support' as const, size: 's' as const },
      { at: 7.5, cat: 'pop' as const, tier: 'ambient' as const, size: 'l' as const },
    ];

    const planA = planSfxCues(cues, index, { seed: 42, gain: 0.55 });
    const planB = planSfxCues(cues, index, { seed: 42, gain: 0.55 });
    assert.deepEqual(planA, planB, 'fixed seed must yield bit-exact identical SFX plan');

    // Whoosh is peak-aligned so startSec < atSec
    assert.ok(planA[0]!.startSec < planA[0]!.atSec!, 'whoosh must pre-roll before atSec');
    assert.ok(
      Math.abs(planA[0]!.atSec! - (planA[0]!.startSec + (planA[0]!.peakAtSec ?? 0))) < 0.005,
      'whoosh peakAt must land cleanly on atSec',
    );

    // Anti-repeat: 3 consecutive whoosh picks out of 4 variants must all be distinct
    const whooshFiles = new Set([planA[0]!.src, planA[1]!.src, planA[2]!.src]);
    assert.equal(whooshFiles.size, 3);

    // Tier hierarchy: main volume > support volume > ambient volume
    assert.ok(planA[0]!.volume > planA[3]!.volume);
    assert.ok(planA[3]!.volume > planA[4]!.volume);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('evaluateSfxAudit catches masking, dense, collision, and repeat hazards and generates valid SVG', () => {
  const voiceDb = new Float32Array(200).fill(-20); // 10s active speech at -20 dBFS
  const hotCurve = new Float32Array(200).fill(-5); // +15 dB over voice -> triggers masking!
  const calmCurve = new Float32Array(200).fill(-26);

  const badClips = [
    { id: 's1', kind: 'sfx' as const, src: 'whoosh/whoosh_01.wav', startSec: 1.0, atSec: 1.0, peakAtSec: 0, durationSec: 0.3, volume: 0.8, cat: 'whoosh' as const, tier: 'main' as const },
    { id: 's2', kind: 'sfx' as const, src: 'pop/pop_01.wav', startSec: 1.1, atSec: 1.1, peakAtSec: 0, durationSec: 0.1, volume: 0.5, cat: 'pop' as const, tier: 'main' as const }, // collision (<0.25s)
    { id: 's3', kind: 'sfx' as const, src: 'ding/ding_01.wav', startSec: 2.0, atSec: 2.0, peakAtSec: 0, durationSec: 0.3, volume: 0.5, cat: 'ding' as const, tier: 'main' as const },
    { id: 's4', kind: 'sfx' as const, src: 'whoosh/whoosh_01.wav', startSec: 3.0, atSec: 3.0, peakAtSec: 0, durationSec: 0.3, volume: 0.5, cat: 'whoosh' as const, tier: 'main' as const }, // dense (4 in 4s) + repeat (<8s)
  ];

  const report = evaluateSfxAudit({
    clips: badClips,
    voiceDb,
    sfxClipDbCurves: [hotCurve, calmCurve, calmCurve, calmCurve],
    durationSec: 10,
  });

  assert.equal(report.pass, false);
  const kinds = new Set(report.warnings.map((w) => w.kind));
  assert.ok(kinds.has('masking'), 'should catch voice masking');
  assert.ok(kinds.has('collision'), 'should catch <0.25s main collision');
  assert.ok(kinds.has('dense'), 'should catch >3 mains in 4s');
  assert.ok(kinds.has('repeat'), 'should catch duplicate file within 8s');

  const svg = renderSfxTimelineSvg({
    title: '单元测试检查图',
    clips: badClips,
    voiceDb,
    warnings: report.warnings,
    durationSec: 10,
  });
  assert.ok(svg.startsWith('<svg ') && svg.includes('</svg>'));
  assert.ok(svg.includes('#E5484D'));
});

test('storyboard audio compilation + auditProjectSfx + mixProjectAudio run end-to-end on real MP4 with BGM ducking and -14 LUFS mastering', () => {
  const fixtureMp4 = path.join(process.cwd(), 'projects', '_fixtures', 'aroll-16x9.mp4');
  if (!fs.existsSync(fixtureMp4)) return;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-audio-e2e-'));
  try {
    const sfxDir = path.join(tmpDir, 'sfx-lib');
    initStarterSfxLibrary(sfxDir);

    const projDir = path.join(tmpDir, 'proj');
    fs.mkdirSync(path.join(projDir, 'assets'), { recursive: true });
    fs.copyFileSync(fixtureMp4, path.join(projDir, 'assets', 'a-roll.mp4'));
    const bgmPath = path.join(projDir, 'assets', 'bgm.wav');
    generateWarmBgmWav(bgmPath, 4);

    const project = ProjectConfigSchema.parse({
      projectId: 'audio-e2e',
      title: '声音闭环端到端测试',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'dark',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 6,
      sourceWidth: 1280,
      sourceHeight: 720,
    });

    const transcript = TranscriptFileSchema.parse({
      projectId: 'audio-e2e',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 6,
      cues: [
        { index: 1, startSec: 0, endSec: 3, text: '开场强钩子切入' },
        { index: 2, startSec: 3, endSec: 6, text: '切到分屏讲三点' },
      ],
    });

    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'audio-e2e',
      title: '声音闭环端到端测试',
      aspectRatio: '16:9',
      durationSec: 6,
      approvedByUser: true,
      directorNotes: ['验证自动派生音效、数字替耳体检与离线混音'],
      audio: {
        enabled: true,
        autoFromStoryboard: true,
        seed: 7,
        sfxGain: 0.5,
        cues: [],
        bgm: BgmConfigSchema.parse({ src: 'assets/bgm.wav', diffDb: 5.4 }),
      },
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 3,
          transcriptExcerpt: '开场强钩子切入',
          visualSubject: '开场标题',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '开场定调',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'title-card',
            variant: 'hook',
            props: { title: '音频闭环测试' },
            motionRationale: '开场',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
        {
          id: 'seg-02',
          startSec: 3,
          endSec: 6,
          transcriptExcerpt: '切到分屏讲三点',
          visualSubject: '三点要点',
          speakerLayout: 'side-feather-right',
          layoutRationale: '融底切入',
          cameraMove: 'reframe-slide',
          transitionIn: 'chapter-wipe',
          bRoll: {
            mode: 'library',
            componentId: 'beat-stack',
            variant: 'transparent',
            props: { items: ['音效', '闪避', '响度'], cues: [0.4, 1.2, 2.0] },
            motionRationale: '三拍跟词',
          },
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
      ],
    });

    const derived = deriveStructuralSfxCues(storyboard);
    assert.ok(derived.length >= 4);

    const timeline = compileStoryboardToTimeline({
      project,
      storyboard,
      transcript,
      projectDir: projDir,
      sfxLibDir: sfxDir,
    });
    assert.ok(timeline.audioTrack.length >= 4);
    assert.ok(timeline.audioMix?.bgm);

    const svgPath = path.join(projDir, 'snapshots', 'audio', 'sfx-timeline.svg');
    const audit = auditProjectSfx({
      voiceVideoOrAudioPath: path.join(projDir, 'assets', 'a-roll.mp4'),
      sfxLibDir: sfxDir,
      clips: timeline.audioTrack,
      durationSec: timeline.durationSec,
      outSvgPath: svgPath,
    });
    assert.ok(fs.existsSync(svgPath));
    assert.equal(audit.totalClips, timeline.audioTrack.length);

    // Dry run check
    const outMp4 = path.join(projDir, 'output', 'mastered.mp4');
    const dryRes = mixProjectAudio({
      videoPath: path.join(projDir, 'assets', 'a-roll.mp4'),
      outVideoPath: outMp4,
      projectDir: projDir,
      durationSec: timeline.durationSec,
      clips: timeline.audioTrack,
      sfxLibDir: sfxDir,
      bgm: timeline.audioMix?.bgm,
      dryRun: true,
    });
    assert.equal(dryRes.dryRun, true);
    assert.equal(dryRes.hasBgm, true);
    assert.equal(typeof dryRes.bgmGainDb, 'number');
    assert.equal(fs.existsSync(outMp4), false);

    // Real mix + mastering check
    const mixRes = mixProjectAudio({
      videoPath: path.join(projDir, 'assets', 'a-roll.mp4'),
      outVideoPath: outMp4,
      projectDir: projDir,
      durationSec: timeline.durationSec,
      clips: timeline.audioTrack,
      sfxLibDir: sfxDir,
      bgm: timeline.audioMix?.bgm,
    });
    assert.equal(mixRes.dryRun, false);
    assert.ok(fs.existsSync(outMp4));
    assert.equal(mixRes.hasBgm, true);
    assert.ok(
      typeof mixRes.finalLufs === 'number' && mixRes.finalLufs > -18 && mixRes.finalLufs < -10,
      `expected mastered LUFS near -14, got ${mixRes.finalLufs}`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
