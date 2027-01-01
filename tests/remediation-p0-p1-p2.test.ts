import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  LIGHT_THEME_IDS,
  ProjectConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  applyStoryboardPatch,
  buildEpisodeBrief,
  buildRenderPlan,
  checkRecipeStructure,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  emitAnnotationPrimitivesCss,
  emitAnnotationPrimitivesJs,
  emitPrimitivesCss,
  emitPrimitivesJs,
  filterReviewGroupsBySegments,
  formatEpisodeBriefMarkdown,
  normalizeWhisperSplitTokens,
  validateStoryboardComponents,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function makeMinimalProject(id = 'rem-test') {
  return ProjectConfigSchema.parse({
    projectId: id,
    title: 'Remediation Test',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'matte-charcoal',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.35 },
  });
}

test('P0-1: render-planner honors themeOverride/typography in sliceHash, preserves brandLogoSrc, and detects video in steps[]/outputs[]', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-rem-p0-'));
  try {
    const baseTimeline = TimelineSchema.parse({
      version: '1.0',
      projectId: 'rem-p0',
      title: 'Hybrid Planner Hardening',
      aspectRatio: '16:9',
      width: 1920,
      height: 1080,
      fps: 30,
      durationSec: 12,
      themeId: 'matte-charcoal',
      subtitleStyle: 'cinema-clean',
      aRoll: {
        src: 'assets/a-roll.mp4',
        speakerFocus: { x: 0.5, y: 0.35 },
        segments: [
          {
            segmentId: 'seg-01',
            startSec: 0,
            endSec: 4,
            layout: 'full-center',
            cameraMove: 'static',
            transitionIn: 'hard-cut',
          },
          {
            segmentId: 'seg-02',
            startSec: 4,
            endSec: 8,
            layout: 'pip-canvas',
            cameraMove: 'static',
            transitionIn: 'hard-cut',
          },
          {
            segmentId: 'seg-03',
            startSec: 8,
            endSec: 12,
            layout: 'pip-corner',
            cameraMove: 'static',
            transitionIn: 'reframe-slide',
            backdropMedia: {
              src: 'assets/a-roll.mp4',
              mediaType: 'video',
              blurPx: 14,
              dimOpacity: 0.65,
              kenBurns: true,
            },
          },
        ],
      },
      bRollTrack: [
        {
          id: 'b-step-vid',
          segmentId: 'seg-02',
          mode: 'library',
          componentId: 'clock-timeline-case',
          startSec: 4,
          endSec: 8,
          animateDurSec: 3.5,
          slotPlacement: 'primary',
          props: {
            steps: [{ time: '09:00', title: '录制', media: 'assets/demo.mp4' }],
          },
        },
      ],
      subtitleTrack: [
        {
          index: 1,
          startSec: 0.2,
          endSec: 3.8,
          rawText: '第一句测试字幕',
          lines: ['第一句测试字幕'],
          emphasisWords: [],
          avoidCollision: false,
        },
      ],
      audioTrack: [],
    });

    // 1. Without brandLogoSrc, seg-01 routes to ffmpeg-direct; seg-02 routes to hyperframes-fallback (video inside steps[]);
    //    seg-03 reframe-slide over self aRollBackdrop routes to hyperframes-fallback during the 0.46s morph window.
    const planDark = buildRenderPlan({
      timeline: baseTimeline,
      projectDir: tmpDir,
      studioRoot: STUDIO_ROOT,
    });
    assert.equal(planDark.slices[0]?.mode, 'ffmpeg-direct');
    const seg02Slice = planDark.slices.find((s) => s.segmentIds.includes('seg-02'));
    assert.equal(seg02Slice?.mode, 'hyperframes-fallback', 'video inside steps[].media must trigger hyperframes-fallback');
    const seg03Reframe = planDark.slices.find((s) => s.segmentIds.includes('seg-03') && s.startSec < 8.1);
    assert.equal(seg03Reframe?.mode, 'hyperframes-fallback', 'reframe-slide + aRollBackdrop must use hyperframes-fallback');

    // 2. Switching themeOverride or typography MUST change sliceHash on graphic/subtitle slices
    const planLight = buildRenderPlan({
      timeline: baseTimeline,
      projectDir: tmpDir,
      studioRoot: STUDIO_ROOT,
      themeOverride: 'warm-cream',
    });
    assert.notEqual(planDark.slices[0]?.sliceHash, planLight.slices[0]?.sliceHash);
    assert.ok(LIGHT_THEME_IDS.includes('warm-cream'));

    const planBigType = buildRenderPlan({
      timeline: baseTimeline,
      projectDir: tmpDir,
      studioRoot: STUDIO_ROOT,
      typography: { autoScale: true, boost: 1.25 },
    });
    assert.notEqual(planDark.slices[0]?.sliceHash, planBigType.slices[0]?.sliceHash);

    // 3. Adding brandLogoSrc MUST prevent ffmpeg-direct from dropping #studio-brand-bug
    const withLogo = TimelineSchema.parse({
      ...baseTimeline,
      stageChrome: { enabled: true, brandLogoSrc: 'assets/logo.png' },
    });
    const planLogo = buildRenderPlan({
      timeline: withLogo,
      projectDir: tmpDir,
      studioRoot: STUDIO_ROOT,
    });
    assert.equal(planLogo.slices[0]?.mode, 'hybrid-composite', 'brandLogoSrc must route fullscreen A-roll through hybrid-composite so logo is never dropped');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P0-2: Strict Zod schemas reject hallucinated fields while accepting pure-speaker recipe & optional transcriptExcerpt', () => {
  const validSb = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'strict-ok',
    title: 'Strict Schema Check',
    aspectRatio: '16:9',
    durationSec: 6,
    approvedByUser: false,
    directorNotes: ['验证严格 Schema 与 R0 纯人像配方'],
    stageChrome: { enabled: true, brandLabel: 'AI Studio', showChapters: true },
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        recipe: 'pure-speaker',
        visualSubject: '纯人像呼吸收束',
        speakerLayout: 'full-center',
        layoutRationale: '眼神连接',
        cameraMove: 'slow-pull',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'none',
          motionRationale: '纯人像留白',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });
  assert.equal(validSb.segments[0]?.transcriptExcerpt, undefined);
  assert.equal(checkRecipeStructure(validSb.segments[0]!), null);

  // Unknown keys like stageChrome.brandTitle or stageChrome.chapters MUST throw
  assert.throws(
    () =>
      StoryboardSchema.parse({
        ...validSb,
        stageChrome: { enabled: true, brandTitle: 'Hallucinated', chapters: ['A', 'B'] },
      }),
    /Unrecognized key/,
  );

  // Custom primary component under hero-type recipe should not produce false recipe-mismatch warning
  const customSb = StoryboardSchema.parse({
    ...validSb,
    segments: [
      {
        ...validSb.segments[0]!,
        recipe: 'hero-type',
        bRoll: {
          mode: 'custom',
          componentId: 'my-custom-opener',
          motionRationale: '自绘开场',
        },
      },
    ],
  });
  assert.equal(checkRecipeStructure(customSb.segments[0]!), null);
});

test('P0-3: Pre-compile component contract validator catches missing components, bad variants, and valid props cleanly', () => {
  const mkSb = (bRoll: Record<string, unknown>) =>
    StoryboardSchema.parse({
      version: '1.0',
      projectId: 'contract-test',
      title: 'Contract Gate',
      aspectRatio: '16:9',
      durationSec: 5,
      approvedByUser: false,
      directorNotes: ['契约预检'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 5,
          visualSubject: '标题展示',
          speakerLayout: 'full-center',
          layoutRationale: '测试',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll,
          subtitleEmphasisWords: [],
          requiredUserInputs: [],
        },
      ],
    });

  const ok = validateStoryboardComponents(
    STUDIO_ROOT,
    mkSb({
      mode: 'library',
      componentId: 'clean-heading',
      variant: 'hero',
      props: { eyebrow: 'TEST', title: '有效标题' },
      motionRationale: '合法契约',
    }),
  );
  assert.equal(ok.pass, true);
  assert.equal(ok.errors.length, 0);

  const badComp = validateStoryboardComponents(
    STUDIO_ROOT,
    mkSb({
      mode: 'library',
      componentId: 'nonexistent-widget-xyz',
      props: {},
      motionRationale: '非法组件',
    }),
  );
  assert.equal(badComp.pass, false);
  assert.equal(badComp.errors[0]?.kind, 'missing-component');

  const badVariant = validateStoryboardComponents(
    STUDIO_ROOT,
    mkSb({
      mode: 'library',
      componentId: 'clean-heading',
      variant: 'neon-rainbow-fake',
      props: { title: '测试' },
      motionRationale: '非法变体',
    }),
  );
  assert.equal(badVariant.pass, false);
  assert.equal(badVariant.errors[0]?.kind, 'invalid-variant');

  // Out-of-range cues on beat-stack MUST be caught at pre-compile contract check
  const badProps = validateStoryboardComponents(
    STUDIO_ROOT,
    mkSb({
      mode: 'library',
      componentId: 'beat-stack',
      props: { items: ['A', 'B'], cues: [0.5, 9.9] },
      motionRationale: '非法越界 cues',
    }),
  );
  assert.equal(badProps.pass, false);
  assert.equal(badProps.errors[0]?.kind, 'mount-error');
});

test('P1-1: Annotation-only episodes bundle slim ~27KB kf-primitives instead of 224KB full primitives', () => {
  const fullBytes = Buffer.byteLength(emitPrimitivesJs() + emitPrimitivesCss(), 'utf8');
  const slimBytes = Buffer.byteLength(emitAnnotationPrimitivesJs() + emitAnnotationPrimitivesCss(), 'utf8');
  assert.ok(fullBytes > 180_000, `expected full primitives > 180KB, got ${fullBytes}B`);
  assert.ok(slimBytes < 35_000, `expected slim annotation primitives < 35KB, got ${slimBytes}B`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-rem-slim-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = makeMinimalProject('rem-slim');
    const transcript = TranscriptFileSchema.parse({
      projectId: 'rem-slim',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 6,
      cues: [{ index: 1, startSec: 0, endSec: 6, text: '用光标圈出重点' }],
    });
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'rem-slim',
      title: 'Slim Annotations',
      aspectRatio: '16:9',
      durationSec: 6,
      approvedByUser: true,
      directorNotes: ['纯标注轻量包测试'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 6,
          visualSubject: '标注重绘',
          speakerLayout: 'pip-canvas',
          layoutRationale: '测试',
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            props: { title: '轻量标注' },
            annotations: {
              cursor: { path: [{ at: 0.4, x: 30, y: 40 }, { at: 2, x: 65, y: 55 }], clicks: [2] },
              callouts: [{ at: 1.0, x: 60, y: 30, text: '关键点', arrowTo: { x: 40, y: 50 } }],
            },
            motionRationale: '零代码标注',
          },
        },
      ],
    });
    const tl = compileStoryboardToTimeline({ project, storyboard: sb, transcript });
    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline: tl,
      buildProxies: false,
    });
    const bundledJs = fs.readFileSync(path.join(compiled.outDir, 'runtime', 'kf-primitives.js'), 'utf8');
    const bundledCss = fs.readFileSync(path.join(compiled.outDir, 'runtime', 'kf-primitives.css'), 'utf8');
    assert.ok(bundledJs.includes('createCursor') && bundledJs.includes('createCurvedArrow') && bundledJs.includes('createStickyTag'));
    assert.equal(bundledJs.includes('createRobotSvg'), false, 'annotation-only bundle should not include full metaphor primitives');
    assert.ok(Buffer.byteLength(bundledJs + bundledCss, 'utf8') < 40_000);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P2-1: Whisper split-token normalization in episode brief, patch-seg, and review-pack --segs', () => {
  // 1. Whisper token normalization (also applied inside buildEpisodeBrief cues)
  assert.equal(normalizeWhisperSplitTokens('用 S kill 在 Can vas 里调 A I 的 A P I 和 G itHub'), '用 Skill 在 Canvas 里调 AI 的 API 和 GitHub');

  // 2. Episode brief normalizes Whisper tokens and groups uninterrupted cues into compact natural blocks
  const narrativeCues = Array.from({ length: 10 }, (_, i) => ({
    index: i + 1,
    startSec: i * 4,
    endSec: (i + 1) * 4 - 0.1,
    text: i === 0 ? '打开 G itHub 仓库看这个 C L I 界面截图' : '大家平时每天都会聊起这个日常习惯和节奏',
  }));
  const tr = TranscriptFileSchema.parse({
    projectId: 'fold-test',
    sourceSrt: 'a.srt',
    durationSec: 40,
    cues: narrativeCues,
  });
  const brief = buildEpisodeBrief({ projectId: 'fold-test', studioRoot: STUDIO_ROOT, transcript: tr });
  const md = formatEpisodeBriefMarkdown(brief);
  assert.ok(md.includes('打开 GitHub 仓库看这个 CLI 界面截图'), 'episode brief should normalize Whisper split tokens');
  assert.ok(brief.blocks.length <= 4, 'natural blocks should keep 40s uninterrupted narrative compact');
  assert.ok(md.includes('# AI 导演客观传感通告单'));
  assert.ok(md.includes('--compact'));

  // 3. applyStoryboardPatch & patch-seg CLI
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-rem-patch-'));
  try {
    const sbInit = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'patch-ep',
      title: 'Patch Test',
      aspectRatio: '16:9',
      durationSec: 8,
      approvedByUser: false,
      directorNotes: ['测试 patch-seg'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 8,
          recipe: 'hero-type',
          visualSubject: '标题',
          speakerLayout: 'full-center',
          layoutRationale: '开场',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            props: { title: '旧标题' },
            motionRationale: '大标题',
          },
        },
      ],
    });
    const patched = applyStoryboardPatch(sbInit, {
      segmentId: 'seg-01',
      segmentPatch: { cameraMove: 'slow-push', bRoll: { props: { title: '新标题' } } },
      approve: true,
    });
    assert.equal(patched.approvedByUser, true);
    assert.equal(patched.segments[0]?.cameraMove, 'slow-push');
    assert.equal((patched.segments[0]?.bRoll.props as Record<string, unknown>).title, '新标题');
    assert.equal(patched.segments[0]?.bRoll.componentId, 'clean-heading');

    // Reject unknown field via patch-seg
    assert.throws(
      () =>
        applyStoryboardPatch(sbInit, {
          topPatch: { stageChrome: { brandTitle: 'bad' } },
        }),
      /Unrecognized key/,
    );

    // End-to-end CLI test with STUDIO_PROJECTS_DIR
    const epDir = path.join(tmpDir, 'patch-ep');
    fs.mkdirSync(epDir, { recursive: true });
    fs.writeFileSync(path.join(epDir, 'storyboard.json'), JSON.stringify(sbInit, null, 2), 'utf8');
    const cliRes = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        path.join(STUDIO_ROOT, 'cli', 'studio.mjs'),
        'patch-seg',
        'patch-ep',
        'seg-01',
        '--json',
        '{"cameraMove":"punch-in"}',
        '--approve',
      ],
      { cwd: STUDIO_ROOT, env: { ...process.env, STUDIO_PROJECTS_DIR: tmpDir }, encoding: 'utf8' },
    );
    assert.equal(cliRes.status, 0, `patch-seg CLI failed: ${cliRes.stderr}`);
    const saved = JSON.parse(fs.readFileSync(path.join(epDir, 'storyboard.json'), 'utf8'));
    assert.equal(saved.approvedByUser, true);
    assert.equal(saved.segments[0].cameraMove, 'punch-in');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 4. filterReviewGroupsBySegments keeps baseline + targeted segments ±1
  const mockGroups = ['seg-01', 'seg-02', 'seg-03', 'seg-04', 'seg-05', 'seg-06'].map((id, i) => ({
    id,
    label: id,
    startSec: i * 4,
    endSec: (i + 1) * 4,
    goal: id,
    sampleTimes: [i * 4 + 1],
  }));
  const filtered = filterReviewGroupsBySegments(mockGroups, ['seg-05']);
  assert.deepEqual(
    filtered.map((g) => g.id),
    ['seg-01', 'seg-04', 'seg-05', 'seg-06'],
  );
});

test('P2-2: Stage 2 mandatory docs stay lean (<24KB), truth sources synced, and puppeteer-core explicitly declared', () => {
  const stage2Files = [
    '.agents/skills/talking-head-editor/SKILL.md',
    'channel-style-guide.md',
    '.agents/skills/talking-head-editor/references/director-playbook.md',
  ];
  const totalBytes = stage2Files.reduce(
    (sum, rel) => sum + Buffer.byteLength(fs.readFileSync(path.join(STUDIO_ROOT, rel), 'utf8'), 'utf8'),
    0,
  );
  assert.ok(totalBytes < 24_000, `expected Stage 2 mandatory docs < 24KB, got ${totalBytes}B`);

  const tasteMd = fs.readFileSync(path.join(STUDIO_ROOT, 'channel-taste-rules.md'), 'utf8');
  assert.equal(tasteMd.includes('mode:primitive'), false);
  assert.equal(tasteMd.includes('media-frame'), false);

  const briefMd = fs.readFileSync(path.join(STUDIO_ROOT, 'channel-brief-template.md'), 'utf8');
  assert.ok(briefMd.includes('matte-charcoal（默认'));

  const pkg = JSON.parse(fs.readFileSync(path.join(STUDIO_ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies['puppeteer-core'], 'puppeteer-core must be declared in package.json');
  assert.equal(pkg.dependencies.gsap, undefined);
  assert.equal(pkg.dependencies.remotion, undefined);
});
