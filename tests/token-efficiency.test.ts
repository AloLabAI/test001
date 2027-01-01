import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  AudioProsodySchema,
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  buildEpisodeBrief,
  compileStoryboardToTimeline,
  formatCompactTranscriptJson,
  formatEpisodeBriefMarkdown,
  formatInspectMarkdown,
  inspectCatalogItems,
  lintStoryboard,
  loadChannelProfile,
  resolveTranscriptProsody,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

test('Batch 23-1: prosodyPath externalization has 100% parity with inline prosody and shrinks transcript.json', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b23-prosody-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    const cues = Array.from({ length: 12 }, (_, idx) => ({
      index: idx + 1,
      startSec: Number((idx * 3.0).toFixed(2)),
      endSec: Number(((idx + 1) * 3.0 - 0.1).toFixed(2)),
      text: idx === 0 ? '同样用工具，你和高手之间只差这 8 个关键技巧' : `第 ${idx + 1} 个实用要点，帮你把效率直接拉满`,
    }));
    const prosody = AudioProsodySchema.parse({
      sampleRate: 8000,
      windowSec: 0.05,
      medianDb: -18.5,
      emphasisPeaks: [
        { atSec: 0.45, dbAboveMedian: 10.5, strength: 'high', suggestedMove: 'punch-in', cueIndex: 1 },
        { atSec: 3.12, dbAboveMedian: 9.8, strength: 'high', suggestedMove: 'punch-in', cueIndex: 2 },
        { atSec: 6.2, dbAboveMedian: 9.2, strength: 'high', suggestedMove: 'punch-in', cueIndex: 3 },
      ],
      pauseBreaks: [{ startSec: 2.9, endSec: 3.7, durationSec: 0.8, suggestedAction: 'reframe-slide' }],
      paceProfile: cues.map((c) => ({ cueIndex: c.index, charsPerSec: 6.8, pace: 'normal' as const })),
    });

    fs.writeFileSync(path.join(tmpDir, 'assets', 'prosody.json'), JSON.stringify(prosody) + '\n', 'utf8');

    const inlineTranscript = TranscriptFileSchema.parse({
      projectId: 'b23-prosody',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 36,
      cues,
      prosody,
    });
    const externalTranscript = TranscriptFileSchema.parse({
      projectId: 'b23-prosody',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 36,
      cues,
      prosodyPath: 'assets/prosody.json',
    });

    // 1. Compact serialization + external prosody shrinks transcript.json dramatically
    const legacyPrettyBytes = Buffer.byteLength(JSON.stringify(inlineTranscript, null, 2), 'utf8');
    const compactExtJson = formatCompactTranscriptJson(externalTranscript);
    const compactExtBytes = Buffer.byteLength(compactExtJson, 'utf8');
    assert.deepEqual(TranscriptFileSchema.parse(JSON.parse(compactExtJson)), externalTranscript);
    assert.ok(
      compactExtBytes < legacyPrettyBytes * 0.45,
      `expected >55% size reduction (${compactExtBytes}B vs ${legacyPrettyBytes}B)`,
    );

    // 2. resolveTranscriptProsody works identically for both inline and externalized prosody
    assert.deepEqual(resolveTranscriptProsody(tmpDir, externalTranscript), prosody);
    assert.deepEqual(resolveTranscriptProsody(undefined, inlineTranscript), prosody);

    // 3. buildProjectComponentCandidates & markdown brief produce identical prosody signals
    const project = ProjectConfigSchema.parse({
      projectId: 'b23-prosody',
      title: 'Token Efficiency Prosody Parity',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 36,
      sourceWidth: 1920,
      sourceHeight: 1080,
      speakerFocus: { x: 0.57, y: 0.34 },
    });

    const briefInline = buildEpisodeBrief({ projectId: 'b23-prosody', studioRoot: STUDIO_ROOT, transcript: inlineTranscript, project });
    const briefExt = buildEpisodeBrief({
      projectId: 'b23-prosody',
      studioRoot: STUDIO_ROOT,
      transcript: externalTranscript,
      project,
      projectDir: tmpDir,
    });
    assert.deepEqual(briefExt.prosodySummary, briefInline.prosodySummary);
    assert.deepEqual(briefExt.blocks, briefInline.blocks);

    const mdExt = formatEpisodeBriefMarkdown(briefExt);
    assert.ok(mdExt.includes('声学韵律探针'), 'external prosody must appear in brief baseline');

    // 4. compileStoryboardToTimeline snapToBeat + storyboard-lint camera-monotony both consume prosodyPath
    const segments = Array.from({ length: 6 }, (_, i) => ({
      id: `seg-0${i + 1}`,
      startSec: i * 6,
      endSec: (i + 1) * 6,
      recipe: 'speaker-sidebar' as const,
      transcriptExcerpt: cues[i * 2]!.text,
      visualSubject: `要点 ${i + 1}`,
      speakerLayout: 'full-center' as const,
      layoutRationale: '测试外部韵律消费',
      cameraMove: 'static' as const,
      transitionIn: 'hard-cut' as const,
      bRoll: {
        mode: 'library' as const,
        componentId: i % 2 === 0 ? 'beat-stack' : 'clean-heading',
        snapToBeat: i === 0,
        durSec: 4.5,
        props: i % 2 === 0 ? { items: ['A', 'B'] } : { title: '测试' },
        motionRationale: '测试外部韵律踩拍',
      },
      subtitleEmphasisWords: [],
      requiredUserInputs: [],
    }));
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b23-prosody',
      title: 'Prosody Parity Test',
      aspectRatio: '16:9',
      durationSec: 36,
      approvedByUser: true,
      directorNotes: ['验证 prosodyPath 全链路等价'],
      segments,
    });

    const tlInline = compileStoryboardToTimeline({ project, storyboard: sb, transcript: inlineTranscript });
    const tlExt = compileStoryboardToTimeline({
      project,
      storyboard: sb,
      transcript: externalTranscript,
      projectDir: tmpDir,
    });
    assert.equal(tlExt.bRollTrack[0]?.startSec, tlInline.bRollTrack[0]?.startSec);

    const lintExt = lintStoryboard(sb, { project, projectDir: tmpDir, transcript: externalTranscript });
    assert.ok(
      lintExt.warnings.some((w) => w.kind === 'camera-monotony' && w.message.includes('高重音峰')),
      'storyboard-lint must read prosodyPath high peaks for camera-monotony check',
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 23-2: Compact episode brief and inspect --compact save tokens while keeping full signals', () => {
  // 1. 55-cue long transcript brief stays well under 24KB with full core palette + natural blocks
  const cues = Array.from({ length: 55 }, (_, i) => ({
    index: i + 1,
    startSec: Number((i * 2.6).toFixed(2)),
    endSec: Number(((i + 1) * 2.6 - 0.05).toFixed(2)),
    text:
      i === 0
        ? '同样用工具，你和高手之间只差这 8 个技能'
        : i % 10 === 0
          ? `第 ${i / 10} 个核心能力，看官网页面截图实测对比`
          : `它的特点是能把复杂步骤自动跑通并保持稳定输出`,
  }));
  const transcript = TranscriptFileSchema.parse({
    projectId: 'b23-long',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 145,
    cues,
  });
  const profile = loadChannelProfile(STUDIO_ROOT);
  const brief = buildEpisodeBrief({
    projectId: 'b23-long',
    studioRoot: STUDIO_ROOT,
    transcript,
    pacingProfile: 'fast-tech',
    componentTiers: profile.componentTiers,
  });
  const md = formatEpisodeBriefMarkdown(brief);
  const briefBytes = Buffer.byteLength(md, 'utf8');
  assert.ok(
    briefBytes < 24_000,
    `expected compact 55-cue brief (<24KB), got ${briefBytes}B`,
  );
  assert.ok(md.includes('## 三、频道主力组件菜单'), 'core component menu must remain present');
  assert.ok(md.includes('npm run inspect --'), 'inspect quick guidance must remain present');

  // 2. inspect --compact mode is strictly smaller than default while keeping exact headers & JSON template
  const batch = inspectCatalogItems(STUDIO_ROOT, [
    'clean-heading',
    'beat-stack',
    'media-stage',
    'crashZoom',
    'flip-to-next',
    'annotations',
  ]);
  const normalMd = formatInspectMarkdown(batch);
  const compactMd = formatInspectMarkdown(batch, { compact: true });
  assert.ok(
    Buffer.byteLength(compactMd, 'utf8') < Buffer.byteLength(normalMd, 'utf8') * 0.7,
    `expected compact inspect <70% of normal (${Buffer.byteLength(compactMd, 'utf8')}B vs ${Buffer.byteLength(normalMd, 'utf8')}B)`,
  );
  assert.ok(compactMd.includes('### `clean-heading` · [ui-lib 组件]'));
  assert.ok(compactMd.includes('### `media-crash-zoom` · [ui-lib 组件]'));
  assert.ok(compactMd.includes('### `annotations` · [卡槽编排与标注]'));

  const cliCompact = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'cli/studio.mjs', 'inspect', '--compact', 'clean-heading', 'media-stage'],
    { cwd: STUDIO_ROOT, encoding: 'utf8' },
  );
  assert.equal(cliCompact.status, 0, `inspect --compact CLI failed: ${cliCompact.stderr}`);
  assert.ok(cliCompact.stdout.includes('### `clean-heading` · [ui-lib 组件]'));
  assert.ok(cliCompact.stdout.includes('### `media-stage` · [ui-lib 组件]'));
});
