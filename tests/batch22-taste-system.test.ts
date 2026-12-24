import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ChannelProfileSchema, StoryboardSchema } from '@studio/schema';
import {
  DEFAULT_TYPE_SCALE_CONFIG,
  buildComponentTierMap,
  capComponentTypeScale,
  checkRecipeStructure,
  recommendRecipeForWindow,
  resolveOverlaySlotRect,
  getComponentTier,
  getCrossEpisodeCooldownComponents,
  lintStoryboard,
  recommendComponentsForWindow,
  computePxScale,
  computeSlotTypeScale,
  computeTypeCapPx,
  scaleComponentCss,
  slotTypeScaleStyle,
} from '@studio/compiler';

const STAGE = { width: 1920, height: 1080 };

// ---------------------------------------------------------------------------
// P1 · slot-aware type scale
// ---------------------------------------------------------------------------

test('computeSlotTypeScale: full-bleed gets minScale, half split ≈1.69, narrow slots cap at maxScale', () => {
  assert.equal(computeSlotTypeScale({ w: 100, ratio: '16:9' }, STAGE), DEFAULT_TYPE_SCALE_CONFIG.minScale);
  assert.equal(computeSlotTypeScale({ w: 54, ratio: '16:9' }, STAGE), 1.69);
  assert.equal(computeSlotTypeScale({ w: 42, ratio: '16:9' }, STAGE), 1.7);
  // 9:16 sidecar compares against the stage short side
  assert.equal(computeSlotTypeScale({ w: 24, ratio: '9:16' }, STAGE), 1.7);
  // portrait stage, full portrait slot
  assert.equal(computeSlotTypeScale({ w: 100, ratio: '9:16' }, { width: 1080, height: 1920 }), 1.35);
});

test('computeSlotTypeScale: autoScale off → 1, explicit override wins, boost multiplies', () => {
  assert.equal(computeSlotTypeScale({ w: 54, ratio: '16:9' }, STAGE, { autoScale: false }), 1);
  assert.equal(computeSlotTypeScale({ w: 54, ratio: '16:9' }, STAGE, { autoScale: false }, 1.2), 1.2);
  assert.equal(computeSlotTypeScale({ w: 54, ratio: '16:9' }, STAGE, { boost: 1.1 }), 1.86);
});

test('computePxScale / computeTypeCapPx follow the stage short side', () => {
  assert.equal(computePxScale(STAGE), 1.5);
  assert.equal(computePxScale({ width: 1280, height: 720 }), 1);
  assert.equal(computePxScale(STAGE, { autoScale: false }), 1);
  assert.equal(computeTypeCapPx(STAGE), 86);
  assert.ok(computeTypeCapPx(STAGE, { autoScale: false }) > 10000);
  assert.equal(slotTypeScaleStyle(1.69, 1.5, 86), '--kf-type-scale:1.69;--kf-px-scale:1.5;--kf-type-cap:86px;');
});

test('scaleComponentCss: plain cqw and clamp px font sizes are wrapped with scale + cap', () => {
  const out = scaleComponentCss('.a { font-size: 2.35cqw; }\n.b { font-size: clamp(15px, 2.1cqw, 26px); }');
  assert.ok(
    out.includes(
      'font-size: min(calc((2.35cqw) * var(--kf-type-scale, 1)), max(2.35cqw, var(--kf-type-cap, 100000px)));',
    ),
    out,
  );
  assert.ok(out.includes('clamp(calc(15px * var(--kf-px-scale, 1)), 2.1cqw, calc(26px * var(--kf-px-scale, 1)))'));
});

test('scaleComponentCss: pure font-size custom properties are scaled at their definition', () => {
  const css = '.c { --kf-c-text-size: 2.35cqw; --kf-c-pad: 3cqw; }\n.c-t { font-size: var(--kf-c-text-size); padding: var(--kf-c-pad); }';
  const out = scaleComponentCss(css);
  assert.ok(out.includes('--kf-c-text-size: min(calc((2.35cqw) * var(--kf-type-scale, 1))'));
  assert.ok(out.includes('--kf-c-pad: 3cqw;'), 'geometry vars stay untouched');
  assert.ok(out.includes('font-size: var(--kf-c-text-size);'), 'declaration itself is not double-wrapped');
});

test('scaleComponentCss: shared geometry vars are not scaled; their font-size declarations are', () => {
  const css = '.s { --u: 1cqw; width: calc(10 * var(--u)); font-size: calc(2 * var(--u)); }';
  const out = scaleComponentCss(css);
  assert.ok(out.includes('--u: 1cqw;'));
  assert.ok(out.includes('width: calc(10 * var(--u));'));
  assert.ok(out.includes('font-size: min(calc((calc(2 * var(--u))) * var(--kf-type-scale, 1))'));
});

test('scaleComponentCss: geometry-tied font vars (e.g. split-flap digits) stay frozen', () => {
  const css = '.f { --tile: 5cqw; --digit: calc(var(--tile) * 0.6); width: var(--tile); }\n.f-d { font-size: var(--digit); }';
  assert.equal(scaleComponentCss(css), css);
});

test('scaleComponentCss: em / keywords / comments / pragma / selectors are left alone; idempotent', () => {
  assert.equal(scaleComponentCss('.e { font-size: 1.2em; }'), '.e { font-size: 1.2em; }');
  assert.equal(scaleComponentCss('.e { font-size: inherit; }'), '.e { font-size: inherit; }');
  const pragma = '/* kf-type-scale: off */\n.p { font-size: 2cqw; }';
  assert.equal(scaleComponentCss(pragma), pragma);
  const withComment = '/* font-size: 12px; */\n.a:hover { font-size: 2cqw; }';
  const out = scaleComponentCss(withComment);
  assert.ok(out.startsWith('/* font-size: 12px; */\n.a:hover {'));
  assert.ok(out.includes('var(--kf-type-scale, 1)'));
  assert.equal(scaleComponentCss(out), out);
});

test('scaleComponentCss: every ui-lib component stylesheet rewrites with balanced parentheses', () => {
  const dir = path.join(process.cwd(), 'ui-lib', 'components');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.css'));
  assert.ok(files.length >= 80);
  let rewrites = 0;
  for (const f of files) {
    const out = scaleComponentCss(fs.readFileSync(path.join(dir, f), 'utf8'));
    const open = (out.match(/\(/g) ?? []).length;
    const close = (out.match(/\)/g) ?? []).length;
    assert.equal(open, close, `${f}: unbalanced parentheses after rewrite`);
    rewrites += (out.match(/--kf-type-scale/g) ?? []).length;
  }
  assert.ok(rewrites > 500, `expected broad coverage, got ${rewrites}`);
});

test('channel profile: typography defaults load for legacy profiles without the field', () => {
  const p = ChannelProfileSchema.parse({});
  assert.equal(p.typography.autoScale, true);
  assert.equal(p.typography.minScale, 1.35);
  assert.equal(p.typography.maxScale, 1.7);
  assert.equal(p.typography.displayCap, 0.08);
});

// ---------------------------------------------------------------------------
// P2 · channel component tiers
// ---------------------------------------------------------------------------

test('component tiers: buildComponentTierMap / getComponentTier resolve unified ids and strictest tier', () => {
  const tiers = ChannelProfileSchema.parse({
    componentTiers: {
      signature: ['clean-heading', 'media-stage'],
      preferred: ['kpi-row'],
      caution: ['terminal-3d', 'kpi-row'],
      banned: ['brace-expand'],
    },
  }).componentTiers;
  const map = buildComponentTierMap(tiers);
  assert.equal(getComponentTier(map, 'clean-heading'), 'signature');
  assert.equal(getComponentTier(map, 'kpi-row'), 'caution', 'stricter tier wins on duplicates');
  assert.equal(getComponentTier(map, 'media-stage'), 'signature');
  assert.equal(getComponentTier(map, 'media-grid-hero'), undefined);
  assert.equal(getComponentTier(map, 'brace-expand'), 'banned');
});

test('component tiers: scoring boosts signature, penalizes caution, drops banned, signature skips cooldown', () => {
  const text = '三个核心指标：完播率 68%，涨粉 3 万，单期耗时 30 分钟';
  const base = recommendComponentsForWindow({ text, position: 'any', recentUsedIds: [], topK: 50 });
  const baseIds = base.allScored.map((c) => c.id);
  assert.ok(baseIds.includes('kpi-row'));
  const target = 'kpi-row';
  const baseScore = base.allScored.find((c) => c.id === target)!.score;

  const sig = recommendComponentsForWindow({
    text, position: 'any', recentUsedIds: [], topK: 50, crossEpisodeCooldown: [target],
    componentTiers: { signature: [target], preferred: [], caution: [], banned: [] },
  });
  const sigEntry = sig.allScored.find((c) => c.id === target)!;
  assert.ok(Math.abs(sigEntry.score - (baseScore + 1.2)) < 0.01, 'signature +1.2 and cooldown waived');
  assert.ok(sigEntry.reasons.includes('频道招牌'));

  const caution = recommendComponentsForWindow({
    text, position: 'any', recentUsedIds: [], topK: 50,
    componentTiers: { signature: [], preferred: [], caution: [target], banned: [] },
  });
  assert.ok(Math.abs(caution.allScored.find((c) => c.id === target)!.score - (baseScore - 1.5)) < 0.01);

  const banned = recommendComponentsForWindow({
    text, position: 'any', recentUsedIds: [], topK: 50,
    componentTiers: { signature: [], preferred: [], caution: [], banned: [target] },
  });
  assert.ok(!banned.allScored.some((c) => c.id === target));
});

test('component tiers: cross-episode cooldown never includes signature components', () => {
  const profile = ChannelProfileSchema.parse({
    cooldownEpisodes: 2,
    componentTiers: { signature: ['kpi-row'] },
    recentEpisodes: [
      {
        projectId: 'ep-a', title: 'A', recordedAt: '2026-12-20', durationSec: 60,
        openingComponent: 'kpi-row', topComponents: ['kinetic-phrase', 'kpi-row'],
        modeRatios: { library: 1, mediaFrame: 0, custom: 0, none: 0 },
      },
    ],
  });
  const cd = getCrossEpisodeCooldownComponents(profile, 'ep-b');
  assert.ok(!cd.includes('kpi-row'));
  assert.ok(cd.includes('kinetic-phrase'));
});

function tierStoryboard(motionRationale: string, componentId = 'terminal-3d') {
  return StoryboardSchema.parse({
    version: '1.0', projectId: 'b22-tier', title: 'tier lint', aspectRatio: '16:9', durationSec: 8,
    approvedByUser: false, directorNotes: ['tier lint'],
    segments: [{
      id: 'seg-01', startSec: 0, endSec: 8, transcriptExcerpt: '演示', visualSubject: '演示',
      speakerLayout: 'pip-canvas', layoutRationale: '演示',
      bRoll: { mode: 'library', componentId, durSec: 7.2, props: {}, motionRationale },
    }],
  });
}

test('component tiers: lint errors on banned, warns on caution without rationale', () => {
  const componentTiers = { signature: [], preferred: [], caution: ['terminal-3d'], banned: ['brace-expand'] };
  const warn = lintStoryboard(tierStoryboard('多窗口巡航'), { componentTiers });
  assert.ok(warn.warnings.some((w) => w.kind === 'component-tier'));
  const ok = lintStoryboard(tierStoryboard('慎用理由：本镜唯一的多终端并行演示'), { componentTiers });
  assert.ok(!ok.warnings.some((w) => w.kind === 'component-tier'));
  const banned = lintStoryboard(tierStoryboard('开场', 'brace-expand'), { componentTiers });
  assert.ok(banned.errors.some((e) => e.kind === 'component-tier'));
  const archived = lintStoryboard(tierStoryboard('开场', 'brace-expand'), {
    componentTiers, bannedComponentLevel: 'warning',
  });
  assert.equal(archived.errors.filter((e) => e.kind === 'component-tier').length, 0);
});

test('capComponentTypeScale: geometry-bound diagrams are capped, manual overrides bypass caps', () => {
  assert.equal(capComponentTypeScale('nested-rings', 1.69), 1);
  assert.equal(capComponentTypeScale('line-chart', 1.69), 1.15);
  assert.equal(capComponentTypeScale('kpi-row', 1.69), 1.69);
  assert.equal(capComponentTypeScale('nested-rings', 1.4, true), 1.4);
});

// ---------------------------------------------------------------------------
// P3 · composition recipes, new slots, strong scrim, density
// ---------------------------------------------------------------------------

test('recipe slots: column/window rects, avatar clearance in pip layouts, 9:16 bands', () => {
  assert.deepEqual(resolveOverlaySlotRect('16:9', 'cutaway-full-broll', 'column-left'), {
    x: 5, y: 14, w: 34, h: 66, ratio: '9:16', layer: 'front',
  });
  const pipCol = resolveOverlaySlotRect('16:9', 'pip-canvas', 'column-left')!;
  assert.ok(pipCol.y + pipCol.h <= 63.8, 'column-left clears the bottom-left avatar');
  const pipWin = resolveOverlaySlotRect('16:9', 'pip-canvas', 'window-left')!;
  assert.ok(pipWin.y + pipWin.h <= 63.8, 'window-left clears the bottom-left avatar');
  assert.equal(resolveOverlaySlotRect('16:9', 'pip-canvas', 'window-right')!.x, 42);
  assert.equal(resolveOverlaySlotRect('9:16', 'pip-canvas', 'column-right')!.w, 88);
});

function recipeSeg(extra: Record<string, unknown>) {
  return StoryboardSchema.parse({
    version: '1.0', projectId: 'b22-recipe', title: 'recipe', aspectRatio: '16:9', durationSec: 6,
    approvedByUser: false, directorNotes: ['recipe lint'],
    segments: [{
      id: 'seg-01', startSec: 0, endSec: 6, transcriptExcerpt: '演示', visualSubject: '演示',
      speakerLayout: 'pip-canvas', layoutRationale: '演示',
      bRoll: { mode: 'library', componentId: 'concept-spotlight', durSec: 3, props: {}, motionRationale: '演示' },
      ...extra,
    }],
  });
}

test('recipe lint: text-window requires window + column; density warns on single-layer full-bleed', () => {
  const bad = lintStoryboard(recipeSeg({ recipe: 'text-window' }));
  assert.ok(bad.warnings.some((w) => w.kind === 'recipe-mismatch'));
  const good = lintStoryboard(
    recipeSeg({
      recipe: 'text-window',
      bRoll: {
        mode: 'library', componentId: 'bar-chart-grow', slotPlacement: 'window-right', durSec: 3, props: {},
        motionRationale: '主窗', overlays: [{ componentId: 'rank-bars', slotPlacement: 'column-left', props: {} }],
      },
    }),
  );
  assert.ok(!good.warnings.some((w) => w.kind === 'recipe-mismatch'));
  const sparse = lintStoryboard(recipeSeg({}));
  assert.ok(sparse.warnings.some((w) => w.kind === 'visual-density'));
  assert.ok(!good.warnings.some((w) => w.kind === 'visual-density'));
  assert.equal(checkRecipeStructure(recipeSeg({ recipe: 'hero-type' }).segments[0]!) !== null, true);
});

test('recipe recommendation: opening → hero-type, evidence → text-window, metrics → triptych', () => {
  assert.equal(recommendRecipeForWindow({ tags: [], suggestsMedia: false, position: 'opening' }), 'hero-type');
  assert.equal(recommendRecipeForWindow({ tags: ['evidence-ui'], suggestsMedia: false, position: 'any' }), 'text-window');
  assert.equal(recommendRecipeForWindow({ tags: ['data-metric'], suggestsMedia: false, position: 'any' }), 'triptych');
  assert.equal(recommendRecipeForWindow({ tags: ['process'], suggestsMedia: false, position: 'any' }), 'tutorial-console');
  assert.equal(recommendRecipeForWindow({ tags: ['list'], suggestsMedia: false, position: 'any' }), 'speaker-sidebar');
});

test('strong scrim: timeline carries scrimStrength and stage css ships the strong gradient', () => {
  const sb = recipeSeg({ speakerLayout: 'full-center', scrim: 'right', scrimStrength: 'strong' });
  assert.equal(sb.segments[0]!.scrimStrength, 'strong');
  assert.ok(fs.readFileSync(path.join(process.cwd(), 'packages', 'compiler', 'src', 'stage-css.ts'), 'utf8').includes('.studio-aroll-scrim.is-right.is-strong'));
  assert.ok(fs.readFileSync(path.join(process.cwd(), 'packages', 'runtime', 'stage-runtime.js'), 'utf8').includes("'is-strong'"));
});
