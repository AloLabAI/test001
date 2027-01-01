import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  StoryboardSchema,
  type ProjectConfig,
  type Storyboard,
  type TranscriptFile,
} from '@studio/schema';
import {
  buildComponentCatalogEntries,
  buildEpisodeBrief,
  filterComponentCatalog,
  formatComponentCatalogMarkdown,
  formatEpisodeBriefMarkdown,
  getComponentMinProtectiveDur,
  getComponentSlotCompatibility,
  lintStoryboard,
  loadChannelProfile,
} from '@studio/compiler';

const STUDIO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeSegment(
  idx: number,
  startSec: number,
  endSec: number,
  overrides: Partial<Storyboard['segments'][number]> = {},
): Storyboard['segments'][number] {
  return {
    id: `seg-${String(idx).padStart(2, '0')}`,
    startSec,
    endSec,
    recipe: 'text-window',
    visualSubject: `Subject ${idx}`,
    speakerLayout: 'pip-canvas',
    layoutRationale: 'test layout',
    cameraMove: 'static',
    transitionIn: idx === 1 ? 'hard-cut' : 'reframe-slide',
    bRoll: {
      mode: 'library',
      componentId: 'kpi-row',
      durSec: Math.max(1.5, endSec - startSec - 0.5),
      motionRationale: 'test motion',
      props: { items: [{ label: 'A', value: 10 }, { label: 'B', value: 20 }] },
    },
    subtitleEmphasisWords: [],
    requiredUserInputs: [],
    ...overrides,
  };
}

function makeStoryboard(
  segments: Storyboard['segments'],
  overrides: Partial<Storyboard> = {},
): Storyboard {
  const durationSec = segments.length > 0 ? segments[segments.length - 1]!.endSec : 10;
  return {
    version: '1.0',
    projectId: 'test-brief-guardrails',
    title: 'Test Brief & Guardrails',
    aspectRatio: '16:9',
    durationSec,
    approvedByUser: false,
    directorNotes: ['保持克制与节奏对比'],
    segments,
    ...overrides,
  };
}

test('single-source component catalog derives live parity, tiers, INDEX.md text, slot & min-dur tags', () => {
  const profile = loadChannelProfile(STUDIO_ROOT);
  const all = buildComponentCatalogEntries({
    studioRoot: STUDIO_ROOT,
    componentTiers: profile.componentTiers,
    crossEpisodeCooldown: ['clean-heading', 'kpi-row'],
  });

  // Live parity: covers all 94 usable components (never includes sample)
  assert.ok(all.length >= 94, `expected >=94 components, got ${all.length}`);
  assert.equal(all.some((e) => e.id === 'sample'), false);

  // Syncs live INDEX.md wording (e.g. updated title-card description)
  const titleCard = all.find((e) => e.id === 'title-card');
  assert.ok(titleCard);
  assert.match(titleCard.indexDesc, /大章节切换/);

  // Signature exempt from cooldown tag; preferred gets cooldown tag
  const cleanHeading = all.find((e) => e.id === 'clean-heading');
  const kpiRow = all.find((e) => e.id === 'kpi-row');
  assert.equal(cleanHeading?.tier, 'signature');
  assert.equal(cleanHeading?.inCrossEpisodeCooldown, undefined);
  assert.equal(kpiRow?.tier, 'preferred');
  assert.equal(kpiRow?.inCrossEpisodeCooldown, true);

  // Core filter matches signature + preferred exactly and never leaks banned/caution/unset
  const core = filterComponentCatalog(all, { tier: 'core' });
  const expectedCoreCount =
    (profile.componentTiers?.signature?.length ?? 0) +
    (profile.componentTiers?.preferred?.length ?? 0);
  assert.equal(core.length, expectedCoreCount);
  assert.ok(core.every((e) => e.tier === 'signature' || e.tier === 'preferred'));

  // Slot & min-duration metadata
  assert.equal(getComponentSlotCompatibility('clean-heading'), 'narrow-ok');
  assert.equal(getComponentSlotCompatibility('terminal-3d'), 'wide-only');
  assert.equal(getComponentMinProtectiveDur('terminal-3d'), 6.0);
  assert.equal(getComponentMinProtectiveDur('timeline-travel'), 3.8);

  const narrowOnly = filterComponentCatalog(all, { tier: 'all', slot: 'narrow' });
  assert.ok(narrowOnly.some((e) => e.id === 'beat-stack'));
  assert.equal(narrowOnly.some((e) => e.id === 'bento-grid'), false);

  const mediaReq = filterComponentCatalog(all, { tier: 'all', media: 'required' });
  assert.equal(mediaReq.length, 4);
  assert.ok(mediaReq.every((e) => e.category === 'media'));

  const md = formatComponentCatalogMarkdown(core, { totalCount: all.length, tierFilter: 'core' });
  assert.match(md, /timeline-travel.*招牌.*仅宽幅.*≥3\.8s/);
  assert.match(md, /kpi-row.*常用.*近期高频/);
});

test('objective episode brief emits physical anchors & natural blocks without pre-baked component anchoring', () => {
  const profile = loadChannelProfile(STUDIO_ROOT);
  const project: ProjectConfig = {
    projectId: 'ep-brief-test',
    title: 'Brief Test',
    aspectRatio: '16:9',
    themeId: 'matte-charcoal',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subs.srt',
    durationSec: 28,
    fps: 30,
    sourceWidth: 1920,
    sourceHeight: 1080,
    filmTexture: true,
    speakerFocus: { x: 0.62, y: 0.34 },
    faceSafeZone: { x: 0.46, y: 0.12, w: 0.30, h: 0.42 },
  };
  const transcript: TranscriptFile = {
    projectId: 'ep-brief-test',
    sourceSrt: 'assets/subs.srt',
    durationSec: 22,
    cues: [
      { index: 1, startSec: 0, endSec: 3.5, text: '以前做一期口播动效要熬通宵' },
      { index: 2, startSec: 3.6, endSec: 7.0, text: '现在喝口咖啡的功夫就能出初版' },
      { index: 3, startSec: 7.9, endSec: 12.2, text: '核心原因在于把确定性工作交给引擎' },
      { index: 4, startSec: 12.4, endSec: 17.0, text: '而审美和节奏编排彻底还给导演' },
      { index: 5, startSec: 17.2, endSec: 22.0, text: '我们来看这套真实工程的运行结果' },
    ],
    prosody: {
      sampleRate: 16000,
      windowSec: 0.1,
      medianDb: -18,
      emphasisPeaks: [{ atSec: 4.1, dbAboveMedian: 6.4, strength: 'high', suggestedMove: 'punch-in' }],
      pauseBreaks: [{ startSec: 7.0, endSec: 7.9, durationSec: 0.9, suggestedAction: 'reframe-slide' }],
      paceProfile: [
        { cueIndex: 1, charsPerSec: 4.5, pace: 'normal' },
        { cueIndex: 2, charsPerSec: 6.8, pace: 'fast' },
        { cueIndex: 5, charsPerSec: 2.5, pace: 'slow' },
      ],
    },
    roughCutJumpCuts: [
      { atSec: 12.38, removedSec: 2.4, visualJumpRisk: 'high' },
    ],
  };

  const brief = buildEpisodeBrief({
    projectId: 'ep-brief-test',
    studioRoot: STUDIO_ROOT,
    project,
    transcript,
    tasteRules: profile.tasteRules,
    componentTiers: profile.componentTiers,
    disabledLayouts: profile.disabledLayouts,
    crossEpisodeCooldown: ['kpi-row'],
  });

  // Objective speaker geometry & natural physical splits (opening -> long-pause at 7.0s -> jump-cut at 12.35s)
  assert.equal(brief.speaker.bias, 'right');
  assert.equal(brief.speaker.safeOverlaySide, 'overlay-left');
  assert.equal(brief.blocks.length, 3);
  assert.equal(brief.blocks[0]!.boundaryReason, 'opening');
  assert.equal(brief.blocks[1]!.boundaryReason, 'long-pause');
  assert.equal(brief.blocks[2]!.boundaryReason, 'jump-cut');
  assert.equal(brief.jumpCuts.highRisk.length, 1);

  const md = formatEpisodeBriefMarkdown(brief);
  assert.match(md, /人物偏右.*overlay-left/);
  assert.match(md, /x:46% y:12% w:30% h:42%/);
  assert.match(md, /高风险跳切·必遮蔽 @12\.4s\(-2\.4s\)/);
  assert.match(md, /🎙️重音 @4\.1s\(\+6\.4dB\)/);
  assert.match(md, /⏸️气口 0\.90s/);
  assert.match(md, /⚡快语速/);
  assert.match(md, /🐢慢语速/);
  // Anchoring-free guarantee: does not emit legacy per-window Top-3 machine table
  assert.doesNotMatch(md, /逐窗 3 轨并行导演简报/);

  // Fallback to all non-banned when channel has empty componentTiers
  const emptyTierBrief = buildEpisodeBrief({
    projectId: 'ep-empty-tiers',
    studioRoot: STUDIO_ROOT,
    project,
    transcript,
    componentTiers: { signature: [], preferred: [], caution: [], banned: [] },
  });
  assert.equal(emptyTierBrief.catalog.tierFilter, 'all');
  assert.ok(emptyTierBrief.catalog.activeEntries.length >= 94);
});

test('StoryboardSchema accepts optional directorPlan and rejects unknown keys strictly', () => {
  const withPlan = makeStoryboard([makeSegment(1, 0, 5)], {
    directorPlan: {
      visualPalette: ['clean-heading', 'beat-stack', 'kpi-row', 'timeline-travel'],
      highlightSpans: ['0:08-0:20 sequence[] 工具对比长镜'],
      breatherStrategy: '每 3-4 个信息镜穿插 1 处 R0 纯人像呼吸或轻负空间短语',
      evidenceNotes: 'seg-03 使用真实官网抓图 media-stage',
    },
  });
  const parsed = StoryboardSchema.parse(withPlan);
  assert.deepEqual(parsed.directorPlan?.visualPalette, [
    'clean-heading',
    'beat-stack',
    'kpi-row',
    'timeline-travel',
  ]);

  // Backward compatible when omitted
  const withoutPlan = makeStoryboard([makeSegment(1, 0, 5)]);
  assert.equal(StoryboardSchema.parse(withoutPlan).directorPlan, undefined);

  // Strict schema rejects unknown directorPlan fields
  assert.throws(() =>
    StoryboardSchema.parse({
      ...withPlan,
      directorPlan: { ...withPlan.directorPlan, unknownField: true },
    }),
  );
});

test('storyboard-lint enforces component-min-duration, visual-breathing, and palette-cohesion guardrails', () => {
  // 1. component-min-duration: standalone short terminal-3d & short sequence act timeline-travel
  const shortHeavySb = makeStoryboard([
    makeSegment(1, 0, 3.2, {
      bRoll: {
        mode: 'library',
        componentId: 'terminal-3d',
        durSec: 2.8,
        motionRationale: '3d cli',
        props: {},
      },
    }),
    makeSegment(2, 3.2, 8.0, {
      bRoll: {
        mode: 'library',
        motionRationale: 'multi-act',
        props: {},
        sequence: [
          {
            mode: 'library',
            componentId: 'timeline-travel',
            startOffsetSec: 0,
            durSec: 1.8,
            props: {},
          },
          {
            mode: 'library',
            componentId: 'kpi-row',
            startOffsetSec: 2.0,
            durSec: 2.4,
            props: {},
          },
        ],
      },
    }),
  ]);
  const durReport = lintStoryboard(shortHeavySb);
  const durWarnings = durReport.warnings.filter((w) => w.kind === 'component-min-duration');
  assert.equal(durWarnings.length, 2);
  assert.match(durWarnings[0]!.message, /terminal-3d.*≥6s/);
  assert.match(durWarnings[1]!.message, /timeline-travel.*≥3\.8s/);

  // Properly sized terminal-3d passes component-min-duration cleanly
  const okDurSb = makeStoryboard([
    makeSegment(1, 0, 7.2, {
      bRoll: {
        mode: 'library',
        componentId: 'terminal-3d',
        durSec: 6.4,
        motionRationale: '3d cli',
        props: {},
      },
    }),
  ]);
  assert.equal(
    lintStoryboard(okDurSb).warnings.filter((w) => w.kind === 'component-min-duration').length,
    0,
  );

  // 2. visual-breathing: 6 consecutive heavy segments trigger warning; inserting R0 clears it
  const heavyWallSegs = Array.from({ length: 6 }, (_, i) =>
    makeSegment(i + 1, i * 4, (i + 1) * 4, {
      recipe: 'triptych',
      speakerLayout: i % 2 === 0 ? 'pip-canvas' : 'split-primary',
      bRoll: {
        mode: 'library',
        componentId: i % 2 === 0 ? 'kpi-row' : 'comparison-split',
        durSec: 3.4,
        motionRationale: 'heavy card',
        props: {},
      },
    }),
  );
  const wallReport = lintStoryboard(makeStoryboard(heavyWallSegs));
  assert.ok(
    wallReport.warnings.some((w) => w.kind === 'visual-breathing'),
    'expected visual-breathing warning for 6 consecutive heavy shots',
  );

  // Adding a pure-speaker breather in the middle clears the consecutive wall warning
  const balancedSegs = [...heavyWallSegs];
  balancedSegs[3] = makeSegment(4, 12, 16, {
    recipe: 'pure-speaker',
    speakerLayout: 'full-center',
    cameraMove: 'punch-in',
    bRoll: { mode: 'none', motionRationale: '纯人像呼吸留白', props: {} },
  });
  const balancedReport = lintStoryboard(makeStoryboard(balancedSegs));
  assert.equal(
    balancedReport.warnings.filter((w) => w.kind === 'visual-breathing').length,
    0,
  );

  // 3. palette-cohesion: 14 distinct presentation components trigger sprawl warning; declared palette drift triggers drift warning
  const sprawlComponents = [
    'kpi-row', 'big-left', 'bar-chart-grow', 'rank-bars', 'line-chart',
    'donut-breakdown', 'comparison-split', 'vs-table', 'tier-compare', 'bento-grid',
    'num-list', 'checklist-pop', 'three-step-flow', 'cause-chain',
  ];
  const sprawlSegs = sprawlComponents.map((compId, i) =>
    makeSegment(i + 1, i * 4, (i + 1) * 4, {
      bRoll: {
        mode: 'library',
        componentId: compId,
        durSec: 3.4,
        motionRationale: 'sprawl test',
        props: {},
      },
    }),
  );
  const sprawlReport = lintStoryboard(
    makeStoryboard(sprawlSegs, {
      directorPlan: { visualPalette: ['clean-heading', 'kpi-row', 'comparison-split'] },
    }),
  );
  const paletteWarnings = sprawlReport.warnings.filter((w) => w.kind === 'palette-cohesion');
  assert.equal(paletteWarnings.length, 2, 'expected both sprawl and declared-palette drift warnings');
  assert.ok(paletteWarnings.some((w) => w.message.includes('单期视觉语汇发散')));
  assert.ok(paletteWarnings.some((w) => w.message.includes('语汇包偏离')));

  // Cohesive episode adhering to declared palette (+ exempt media-stage / lower-third) produces zero palette warnings
  const cohesiveSegs = [
    makeSegment(1, 0, 4, {
      bRoll: { mode: 'library', componentId: 'clean-heading', durSec: 3.2, motionRationale: 'hook', props: {} },
    }),
    makeSegment(2, 4, 8, {
      bRoll: { mode: 'library', componentId: 'lower-third', durSec: 2.5, motionRationale: 'bio', props: {} },
    }),
    makeSegment(3, 8, 12, {
      bRoll: { mode: 'library', componentId: 'kpi-row', durSec: 3.2, motionRationale: 'kpi', props: {} },
    }),
    makeSegment(4, 12, 16, {
      bRoll: { mode: 'library', componentId: 'media-stage', durSec: 3.4, motionRationale: 'proof', props: {} },
    }),
    makeSegment(5, 16, 20, {
      bRoll: { mode: 'library', componentId: 'comparison-split', durSec: 3.4, motionRationale: 'cmp', props: {} },
    }),
    makeSegment(6, 20, 24, {
      bRoll: { mode: 'library', componentId: 'beat-stack', durSec: 3.2, motionRationale: 'recap', props: {} },
    }),
  ];
  const cohesiveReport = lintStoryboard(
    makeStoryboard(cohesiveSegs, {
      directorPlan: { visualPalette: ['clean-heading', 'kpi-row', 'comparison-split', 'beat-stack'] },
    }),
  );
  assert.equal(
    cohesiveReport.warnings.filter((w) => w.kind === 'palette-cohesion').length,
    0,
  );
});
