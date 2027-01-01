/**
 * Slot-aware type scale (clean-room MIT).
 *
 * Problem: every KF component sizes its text in `cqw` relative to the slot it is mounted into,
 * so a component placed in a half-width split slot or a 42% side overlay renders its text at
 * roughly half the size it was designed for. Many components also cap font sizes with px
 * clamps tuned for a ~1280px preview, which then hit the ceiling on a 1920px stage.
 *
 * Solution (compile-time, zero edits to ui-lib component sources):
 *   1. `scaleComponentCss()` rewrites every `font-size` declaration (and custom properties
 *      that are used purely as font sizes) to multiply by `var(--kf-type-scale, 1)`, and
 *      multiplies px bounds by `var(--kf-px-scale, 1)`.
 *   2. The compiler writes `--kf-type-scale` (slot factor) and `--kf-px-scale`
 *      (resolution factor) onto each slot div.
 * Only text grows; card widths, gaps and geometry stay untouched.
 */
import type { SlotRect } from './slot-layout.ts';

export interface TypeScaleConfig {
  /** Master switch (default true). */
  autoScale: boolean;
  /** Softening exponent applied to the ref/slot width ratio (default 0.85). */
  exponent: number;
  /** Lower bound of the slot factor; lifts full-bleed text too (default 1.35). */
  minScale: number;
  /** Upper bound of the automatic slot factor (default 1.7). */
  maxScale: number;
  /** Channel-wide multiplier applied on top of the automatic factor (default 1). */
  boost: number;
  /**
   * Display cap as a fraction of stage height (default 0.08 → 86px at 1080p): text is never
   * scaled beyond this size, and text already larger than it keeps its authored size, so
   * headline numbers / hero titles never overflow.
   */
  displayCap: number;
}

export const DEFAULT_TYPE_SCALE_CONFIG: TypeScaleConfig = {
  autoScale: true,
  exponent: 0.85,
  minScale: 1.35,
  maxScale: 1.7,
  boost: 1,
  displayCap: 0.08,
};

/** Short side (px) that ui-lib px bounds were authored against (~1280×720 preview). */
export const PX_REFERENCE_SHORT_SIDE = 720;

/** Pragma that lets a component author opt a whole stylesheet out of type scaling. */
export const TYPE_SCALE_OFF_PRAGMA = /kf-type-scale\s*:\s*off/;

/**
 * Per-component ceilings for geometry-bound diagrams whose labels sit at fixed positions inside
 * SVG / absolutely placed shapes (rings, circles, axes, single-line sentence slots). Found by
 * `npm run studio -- slot-gallery` A/B review; larger factors make labels collide.
 */
export const COMPONENT_TYPE_SCALE_CAPS: Readonly<Record<string, number>> = {
  'nested-rings': 1,
  'venn-overlap': 1,
  'spectrum-scale': 1.15,
  'line-chart': 1.15,
  'quadrant-matrix': 1.25,
  'map-route': 1.25,
  'avatar-slot-cycle': 1,
  'drift-wall': 1.15,
  'circular-gallery': 1.15,
  'reflective-card': 1.15,
  'card-stack': 1.15,
  'terminal-3d': 1.1,
  'multi-phone-showcase': 1.1,
  'daw-waveform-editor': 1.1,
  'scroll-brake': 1.2,
  'timeline-travel': 1.2,
};

/** Applies the per-component ceiling (manual overrides bypass it). */
export function capComponentTypeScale(componentId: string, scale: number, hasOverride = false): number {
  if (hasOverride) return scale;
  const cap = COMPONENT_TYPE_SCALE_CAPS[componentId];
  return typeof cap === 'number' ? Math.min(scale, cap) : scale;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function resolveTypeScaleConfig(partial?: Partial<TypeScaleConfig> | null): TypeScaleConfig {
  return { ...DEFAULT_TYPE_SCALE_CONFIG, ...(partial ?? {}) };
}

/**
 * Slot factor: 16:9 slots are compared against the stage long side, 9:16 slots against the
 * stage short side (the width each layout was designed to fill). Clamped to [minScale, maxScale].
 * An explicit per-clip override always wins (and bypasses autoScale).
 */
export function computeSlotTypeScale(
  rect: Pick<SlotRect, 'w' | 'ratio'>,
  stage: { width: number; height: number },
  config?: Partial<TypeScaleConfig> | null,
  override?: number,
): number {
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return round2(override);
  }
  const cfg = resolveTypeScaleConfig(config);
  if (!cfg.autoScale) return 1;
  const slotW = (Math.max(1, rect.w) / 100) * stage.width;
  const refW =
    rect.ratio === '9:16' ? Math.min(stage.width, stage.height) : Math.max(stage.width, stage.height);
  const raw = Math.pow(refW / slotW, cfg.exponent);
  const lo = Math.min(cfg.minScale, cfg.maxScale);
  return round2(Math.min(cfg.maxScale, Math.max(lo, raw)) * cfg.boost);
}

/** Display cap in px (text above it keeps its authored size). Effectively off when autoScale is off. */
export function computeTypeCapPx(
  stage: { width: number; height: number },
  config?: Partial<TypeScaleConfig> | null,
): number {
  const cfg = resolveTypeScaleConfig(config);
  if (!cfg.autoScale) return 100000;
  return Math.round(Math.min(stage.width, stage.height) * cfg.displayCap);
}

/** Resolution factor for px bounds (1080p → 1.5). Returns 1 when autoScale is disabled. */
export function computePxScale(
  stage: { width: number; height: number },
  config?: Partial<TypeScaleConfig> | null,
): number {
  const cfg = resolveTypeScaleConfig(config);
  if (!cfg.autoScale) return 1;
  return round2(Math.min(stage.width, stage.height) / PX_REFERENCE_SHORT_SIDE);
}

interface CssDecl {
  start: number;
  end: number;
  prop: string;
  value: string;
}

// A declaration starts right after `{` or `;` and ends right before `;` or `}`.
// Selectors never match because they are followed by `{` (excluded from the value class).
const DECL_RE = /([{;]\s*)([A-Za-z-][A-Za-z0-9_-]*)\s*:\s*([^;{}]+?)\s*(?=[;}])/g;
const VAR_REF_RE = /var\(\s*(--[A-Za-z0-9_-]+)/g;
const PX_RE = /(-?(?:\d+\.?\d*|\.\d+))px\b/g;
// em/rem/% already follow a (possibly scaled) parent; keywords cannot be multiplied.
const SKIP_VALUE_RE = /\b(?:inherit|initial|unset|revert|larger|smaller)\b|\d(?:r?em|%)/;

function varRefs(value: string): string[] {
  const out: string[] = [];
  for (const m of value.matchAll(VAR_REF_RE)) out.push(m[1]!);
  return out;
}

function scaleValue(value: string): string {
  let core = value;
  let important = '';
  const impIdx = core.search(/!important\s*$/);
  if (impIdx >= 0) {
    important = ' !important';
    core = core.slice(0, impIdx).trim();
  }
  const withPx = core.replace(PX_RE, (_m, n: string) => `calc(${n}px * var(--kf-px-scale, 1))`);
  // Grow by the slot factor, but never past the display cap; text already above the cap keeps
  // its authored size (hero numbers / headline titles stay exactly as designed).
  return (
    `min(calc((${withPx}) * var(--kf-type-scale, 1)), ` +
    `max(${withPx}, var(--kf-type-cap, 100000px)))${important}`
  );
}

/**
 * Rewrites font sizes in a component stylesheet so they follow the slot type scale.
 * Idempotent; comments are preserved; files carrying the off-pragma are returned untouched.
 */
export function scaleComponentCss(css: string): string {
  if (!css || TYPE_SCALE_OFF_PRAGMA.test(css) || css.includes('--kf-type-scale')) return css;

  // Mask comments (same length) so the scanner never edits inside them.
  const masked = css.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));

  const decls: CssDecl[] = [];
  for (const m of masked.matchAll(DECL_RE)) {
    const lead = m[1]!;
    const prop = m[2]!;
    const value = m[3]!;
    const declStart = m.index! + lead.length;
    const valueStart = masked.indexOf(value, declStart + prop.length);
    decls.push({ start: valueStart, end: valueStart + value.length, prop, value });
  }

  const usedInFont = new Set<string>();
  const usedElsewhere = new Set<string>();
  const defRefsVar = new Set<string>();
  for (const d of decls) {
    const refs = varRefs(d.value);
    if (d.prop === 'font-size') {
      refs.forEach((r) => usedInFont.add(r));
    } else if (d.prop.startsWith('--')) {
      // Chained custom-property use counts as geometry use (conservative).
      refs.forEach((r) => usedElsewhere.add(r));
      if (refs.length > 0) defRefsVar.add(d.prop);
    } else {
      refs.forEach((r) => usedElsewhere.add(r));
    }
  }

  const scaleDefVars = new Set<string>();
  const frozenVars = new Set<string>();
  const sharedVars = new Set<string>();
  for (const v of usedInFont) {
    if (usedElsewhere.has(v)) sharedVars.add(v);
    else if (defRefsVar.has(v)) frozenVars.add(v);
    else scaleDefVars.add(v);
  }

  const edits: Array<{ start: number; end: number; text: string }> = [];
  for (const d of decls) {
    if (SKIP_VALUE_RE.test(d.value)) continue;
    if (d.prop === 'font-size') {
      const refs = varRefs(d.value);
      if (refs.length === 0 || refs.some((r) => sharedVars.has(r))) {
        if (refs.some((r) => frozenVars.has(r) || scaleDefVars.has(r))) continue;
        edits.push({ start: d.start, end: d.end, text: scaleValue(d.value) });
      }
      // Pure-font vars are scaled at their definitions; frozen vars stay as authored.
    } else if (scaleDefVars.has(d.prop)) {
      edits.push({ start: d.start, end: d.end, text: scaleValue(d.value) });
    }
  }

  if (edits.length === 0) return css;
  edits.sort((a, b) => b.start - a.start);
  let out = css;
  for (const e of edits) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}

/** Inline style fragment written onto each slot div. */
export function slotTypeScaleStyle(typeScale: number, pxScale: number, capPx: number): string {
  return `--kf-type-scale:${typeScale};--kf-px-scale:${pxScale};--kf-type-cap:${capPx}px;`;
}
