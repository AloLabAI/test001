/**
 * Machine-enforceable Storyboard Preflight Gates (clean-room MIT):
 * 1. Tail-guard check: beats / cues within < 0.5s of segment end risk being swallowed by transitions
 * 2. Layout & presentation component rotation check: catches monotonous consecutive layouts or overuse > 1/3
 * 3. Face safe-zone overlap check: catches full-screen overlays colliding with detected speaker faceSafeZone
 * 4. Unresolved required media check: warns when approved storyboard references missing media-frame assets
 * 5. Light-theme craft check: catches mismatched dark-pill subtitles on warm-cream theme
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  isLightThemeId,
  type ProjectConfig,
  type ChannelComponentTiers,
  type SpeakerLayoutPreset,
  type Storyboard,
  type TranscriptFile,
} from '@studio/schema';
import { resolveOverlaySlotRect } from './slot-layout.ts';
import { buildComponentTierMap, getComponentTier } from './channel-brain.ts';
import { resolveTranscriptProsody } from './audio-prosody.ts';
import { extractClipMediaRefs, getComponentMediaPolicy, isMediaRequiredComponent } from './media-slots.ts';
import {
  HEAVY_NARROW_SLOT_COMPONENTS,
  getComponentMinProtectiveDur,
} from './component-catalog.ts';
import { DEFAULT_COMPONENT_DURS } from './storyboard-to-timeline.ts';

export type StoryboardLintKind =
  | 'disabled-layout'
  | 'tail-guard'
  | 'layout-rotation'
  | 'layout-diversity'
  | 'component-rotation'
  | 'face-collision'
  | 'unresolved-input'
  | 'light-theme-craft'
  | 'semantic-coverage'
  | 'deprecated-field'
  | 'scene-continuity'
  | 'overlay-density'
  | 'depth-sandwich'
  | 'sequence-pacing'
  | 'camera-monotony'
  | 'crash-zoom-overuse'
  | 'primitive-reinvention'
  | 'jump-cut-continuity'
  | 'component-tier'
  | 'recipe-missing'
  | 'recipe-mismatch'
  | 'visual-density'
  | 'component-min-duration'
  | 'visual-breathing'
  | 'palette-cohesion';

export interface StoryboardLintIssue {
  level: 'warning' | 'error';
  kind: StoryboardLintKind;
  segmentId?: string;
  message: string;
}

export interface StoryboardLintReport {
  errors: StoryboardLintIssue[];
  warnings: StoryboardLintIssue[];
  pass: boolean;
}

const NON_PRESENTATION_COMPONENTS = new Set([
  'lower-third',
  'keyword-callout',
  'alert-banner',
  'annotation-cue',
  'icon-pop',
  'clean-heading',
  'title-card',
  'kinetic-phrase',
  'slider-pill',
  'audio-wave-overlay',
]);

const FACE_COLLISION_SLOTS = new Set([
  'overlay-top',
  'overlay-left',
  'overlay-right',
  'column-left',
  'column-right',
  'window-left',
  'window-right',
]);

function rectOverlapArea(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  return (x1 - x0) * (y1 - y0);
}

const HERO_TYPE_IDS = new Set([
  'clean-heading',
  'number-arc-hook',
  'title-card',
  'kinetic-phrase',
  'brace-expand',
  'logo-reveal',
  'true-focus',
  'split-flap',
  'kpi-row',
  'card-stack',
  'avatar-slot-cycle',
  'reflective-card',
  'media-live-bento',
  'media-stage',
]);
const TRIPTYCH_IDS = new Set([
  'kpi-row',
  'bento-grid',
  'three-step-flow',
  'card-flip-reveal',
  'tier-compare',
  'big-left',
  'bar-chart-grow',
  'rank-bars',
  'donut-breakdown',
  'cell-grid',
  'line-chart',
  'metric-sparkline',
  'comparison-split',
  'vs-table',
  'drift-wall',
  'circular-gallery',
  'reflective-card',
  'card-stack',
  'media-grid-hero',
  'media-live-bento',
]);
const CHAPTER_IDS = new Set([
  'clean-heading',
  'title-card',
  'chapter-toc',
  'title-demote',
  'app-dock-hub',
  'brace-expand',
  'archive-stamp',
  'timeline-travel',
]);
const LIGHT_BREATHING_OVERLAY_IDS = new Set([
  'clean-heading',
  'kinetic-phrase',
  'keyword-callout',
  'lower-third',
  'beat-stack',
  'slider-pill',
  'audio-wave-overlay',
  'true-focus',
  'alert-banner',
  'annotation-cue',
  'icon-pop',
  'archive-stamp',
]);
const PALETTE_UTILITY_EXEMPT_IDS = new Set([
  'lower-third',
  'cta-endcard',
  'platform-cta',
  'alert-banner',
  'annotation-cue',
  'icon-pop',
  'audio-wave-overlay',
  'media-stage',
  'media-crash-zoom',
  'media-grid-hero',
  'media-live-bento',
]);
const SELF_CONTAINED_FULLBLEED_RECIPES = new Set([
  'pure-speaker',
  'hero-type',
  'triptych',
  'chapter-page',
]);

/** Returns a human-readable mismatch reason when a segment's declared recipe structure is not met. */
export function checkRecipeStructure(
  seg: Storyboard['segments'][number],
  hasGlobalChrome = false,
): string | null {
  if (!seg.recipe) return null;
  const hasSeq = Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0;
  const seqFirst = seg.bRoll.sequence?.[0];
  const primary = seqFirst?.componentId ?? seg.bRoll.componentId ?? '';
  const isCustomPrimary = (seqFirst?.mode ?? seg.bRoll.mode) === 'custom';
  const placements = [
    seg.bRoll.slotPlacement,
    ...(seg.bRoll.sequence ?? []).map((a) => a.slotPlacement),
    ...(seg.bRoll.overlays ?? []).map((o) => o.slotPlacement),
  ].filter(Boolean) as string[];
  const isFull = seg.speakerLayout === 'full-center' || seg.speakerLayout === 'full-punch-in';
  const isFeather = seg.speakerLayout === 'side-feather-left' || seg.speakerLayout === 'side-feather-right';
  switch (seg.recipe) {
    case 'pure-speaker':
      if (!(isFull || isFeather)) {
        return 'recipe="pure-speaker"（R0 纯人像呼吸）应使用全屏或羽化真人站位（full-center / full-punch-in / side-feather-*）';
      }
      return seg.bRoll.mode === 'none' && !hasSeq
        ? null
        : `recipe="pure-speaker"（R0 纯人像呼吸）用于无主 B-roll 的纯口播镜，当前为 "${primary || seg.bRoll.mode}"`;
    case 'hero-type':
      if (isCustomPrimary) return null;
      return HERO_TYPE_IDS.has(primary)
        ? null
        : `recipe="hero-type"（R1 巨字宣言）主组件应为 ${[...HERO_TYPE_IDS].join(' / ')}，当前为 "${primary || seg.bRoll.mode}"`;
    case 'speaker-sidebar': {
      const sideSlot = placements.some((p) => /^(overlay|column)-(left|right)$/.test(p)) || isFeather;
      if (!(isFull || isFeather)) return 'recipe="speaker-sidebar"（R2 真人侧栏）应使用全屏真人站位（full-center / full-punch-in）或羽化站位';
      return sideSlot ? null : 'recipe="speaker-sidebar"（R2 真人侧栏）需要把文字栏放在 overlay-left/right 或 column-left/right';
    }
    case 'text-window': {
      const hasWindow = placements.some((p) => p.startsWith('window-'));
      const hasColumn = placements.some((p) => p.startsWith('column-'));
      return hasWindow && hasColumn
        ? null
        : 'recipe="text-window"（R3 左文右窗）需要 1 个 window-* 主窗 + 1 个 column-* 文字栏（主窗放素材，文字栏为无卡底纯排印）';
    }
    case 'tutorial-console': {
      const stepper = hasGlobalChrome || Boolean(seg.subTabs);
      const pip = seg.speakerLayout === 'pip-canvas' || seg.speakerLayout === 'pip-corner';
      return stepper && pip
        ? null
        : 'recipe="tutorial-console"（R4 教程控制台）需要 pip-canvas / pip-corner 站位 + stageChrome(stepper) 或 subTabs 常驻步骤导航';
    }
    case 'triptych':
      if (isCustomPrimary) return null;
      return TRIPTYCH_IDS.has(primary)
        ? null
        : `recipe="triptych"（R5 三联）主组件应为 ${[...TRIPTYCH_IDS].join(' / ')}，当前为 "${primary || seg.bRoll.mode}"`;
    case 'chapter-page':
      if (isCustomPrimary) return null;
      return CHAPTER_IDS.has(primary)
        ? null
        : `recipe="chapter-page"（R6 章节页）主组件应为 ${[...CHAPTER_IDS].join(' / ')}，当前为 "${primary || seg.bRoll.mode}"`;
    default:
      return null;
  }
}

/**
 * Runs deterministic preflight gates on a storyboard before compile/render.
 */
export function lintStoryboard(
  storyboard: Storyboard,
  options?: {
    project?: ProjectConfig | null;
    projectDir?: string;
    transcript?: TranscriptFile | null;
    tailGuardSec?: number;
    disabledLayouts?: SpeakerLayoutPreset[];
    disabledLayoutLevel?: 'error' | 'warning';
    /** Channel component tiers: banned → error, caution without rationale → warning. */
    componentTiers?: ChannelComponentTiers | null;
    /** Severity for banned components (default 'error'; validate --all uses 'warning' for archived episodes). */
    bannedComponentLevel?: 'error' | 'warning';
  },
): StoryboardLintReport {
  const errors: StoryboardLintIssue[] = [];
  const warnings: StoryboardLintIssue[] = [];
  const tailGuardSec =
    options?.tailGuardSec ?? (storyboard.pacingProfile === 'fast-tech' ? 0.35 : 0.5);
  const project = options?.project ?? null;
  const projectDir = options?.projectDir;
  const disabledSet = new Set<SpeakerLayoutPreset>(options?.disabledLayouts ?? []);
  const disabledLayoutLevel = options?.disabledLayoutLevel ?? 'error';
  const segments = storyboard.segments;

  let consecutiveLayout = '';
  let consecutiveLayoutCount = 0;
  let consecutiveComp = '';
  let consecutiveCompCount = 0;
  let consecutiveLightComp = '';
  let consecutiveLightCompCount = 0;
  const presentationCompCounts = new Map<string, number>();
  const mediaStageMediaSources = new Set<string>();
  let totalPrimaryUnits = 0;
  let crashZoomCount = 0;
  const hasPrimaryActs = (s: Storyboard['segments'][number] | undefined): boolean =>
    Boolean(s && (s.bRoll.mode !== 'none' || (Array.isArray(s.bRoll.sequence) && s.bRoll.sequence.length > 0)));

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const effEnd = seg.endSec;

    // 0. Disabled speaker layout guard (configured in channel-profile.json)
    if (disabledSet.has(seg.speakerLayout)) {
      const issue: StoryboardLintIssue = {
        level: disabledLayoutLevel,
        kind: 'disabled-layout',
        segmentId: seg.id,
        message: `${seg.id}: 站位 "${seg.speakerLayout}" 已在 channel-profile.json 中禁用；请改用当前启用站位（或执行 npm run studio -- layouts enable ${seg.speakerLayout} 恢复）`,
      };
      if (disabledLayoutLevel === 'error') {
        errors.push(issue);
      } else {
        warnings.push(issue);
      }
    }

    // 0a. Paired cross-segment sharedTransition target check (supports single primary & last act of sequence[])
    const lastSeqAct = seg.bRoll.sequence?.[seg.bRoll.sequence.length - 1];
    const outgoingShared = lastSeqAct?.sharedTransition ?? seg.bRoll.sharedTransition;
    if (
      outgoingShared &&
      outgoingShared.role !== 'enter' &&
      (outgoingShared.mode === 'zoom-into-target' ||
        outgoingShared.mode === 'flip-to-next' ||
        outgoingShared.mode === 'extract-box' ||
        outgoingShared.mode === 'swap')
    ) {
      const nextSeg = segments[i + 1];
      const stMode = outgoingShared.mode;
      if (!nextSeg) {
        warnings.push({
          level: 'warning',
          kind: 'scene-continuity',
          segmentId: seg.id,
          message: `${seg.id}: 末尾镜头声明了跨镜匹配切 sharedTransition.mode="${stMode}"，但后续已无下一镜可衔接`,
        });
      } else if ((stMode === 'flip-to-next' || stMode === 'extract-box' || stMode === 'swap') && !hasPrimaryActs(nextSeg)) {
        warnings.push({
          level: 'warning',
          kind: 'scene-continuity',
          segmentId: seg.id,
          message: `${seg.id}: sharedTransition.mode="${stMode}" 需要下一镜 ${nextSeg.id} 挂载新 B-roll 卡槽承接（当前下一镜为 mode="${nextSeg.bRoll.mode}"）`,
        });
      }
    }

    // 0a-2. Intra-segment sequence[] act pacing check
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      const seq = seg.bRoll.sequence;
      for (let k = 0; k < seq.length; k += 1) {
        const act = seq[k]!;
        const actStart = seg.startSec + act.startOffsetSec;
        const actEnd =
          typeof act.endOffsetSec === 'number'
            ? seg.startSec + act.endOffsetSec
            : k < seq.length - 1
              ? seg.startSec + seq[k + 1]!.startOffsetSec
              : seg.endSec;
        if (actEnd - actStart < 0.8) {
          warnings.push({
            level: 'warning',
            kind: 'sequence-pacing',
            segmentId: seg.id,
            message: `${seg.id}.sequence[${k}] 停留仅 ${(actEnd - actStart).toFixed(2)}s（建议 ≥ 0.8s），避免闪屏看不清`,
          });
        }
      }
    }

    const usesCrashZoom =
      seg.cameraMove === 'crash-zoom-punch' ||
      (seg.cameraBeats?.some((b) => b.move === 'crash-zoom-punch') ?? false) ||
      seg.bRoll.enterEffect === 'crash-zoom-punch' ||
      seg.bRoll.componentId === 'media-crash-zoom' ||
      (seg.bRoll.sequence?.some((a) => a.componentId === 'media-crash-zoom' || a.enterEffect === 'crash-zoom-punch') ?? false);
    if (usesCrashZoom) {
      crashZoomCount += 1;
    }

    // 0c. Multi-layer overlay density guard
    const overlayCount = seg.bRoll.overlays?.length ?? 0;
    if (overlayCount > 2) {
      warnings.push({
        level: 'warning',
        kind: 'overlay-density',
        segmentId: seg.id,
        message: `${seg.id}: 单镜同时挂载了 ${overlayCount} 个叠层（建议 ≤ 2 个），避免画面过密分散口播注意力`,
      });
    }

    // 0d. Depth sandwich matte availability guard
    const usesBehindSpeaker =
      seg.bRoll.slotPlacement === 'behind-speaker' ||
      (seg.bRoll.sequence?.some((a) => a.slotPlacement === 'behind-speaker') ?? false) ||
      (seg.bRoll.overlays?.some((ov) => ov.slotPlacement === 'behind-speaker') ?? false);
    if (usesBehindSpeaker && project && !project.aRollMattePath) {
      warnings.push({
        level: 'warning',
        kind: 'depth-sandwich',
        segmentId: seg.id,
        message: `${seg.id}: 使用了 slotPlacement="behind-speaker"（2.5D 景深三明治），但 project.json 未配置 aRollMattePath 人物前景抠像通道；无抠像通道时该层将位于整张 A-roll 背后`,
      });
    }

    // 1. Tail-guard check on bRoll.beats, props.cues, sequence[].props.cues, and overlays[].props.cues
    const checkCueTailGuard = (
      rawCues: unknown,
      spanDur: number,
      labelPrefix: string,
    ) => {
      if (!Array.isArray(rawCues)) return;
      for (let ci = 0; ci < rawCues.length; ci += 1) {
        const cueVal = Number(rawCues[ci]);
        if (!Number.isFinite(cueVal)) continue;
        const remaining = spanDur - cueVal;
        if (remaining >= 0 && remaining < tailGuardSec) {
          warnings.push({
            level: 'warning',
            kind: 'tail-guard',
            segmentId: seg.id,
            message: `${labelPrefix}: props.cues[${ci}] (+${cueVal.toFixed(2)}s) 距镜尾仅 ${remaining.toFixed(2)}s < ${tailGuardSec}s，建议提前落位`,
          });
        }
      }
    };

    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      const seq = seg.bRoll.sequence;
      for (let k = 0; k < seq.length; k += 1) {
        const act = seq[k]!;
        const actStart = seg.startSec + act.startOffsetSec;
        const actEnd =
          typeof act.endOffsetSec === 'number'
            ? seg.startSec + act.endOffsetSec
            : k < seq.length - 1
              ? seg.startSec + seq[k + 1]!.startOffsetSec
              : effEnd;
        checkCueTailGuard(
          (act.props as Record<string, unknown>)?.cues,
          Math.max(0.1, actEnd - actStart),
          `${seg.id}.sequence[${k}]`,
        );
      }
    } else if (seg.bRoll.mode !== 'none') {
      const beats = seg.bRoll.beats ?? [];
      for (const beat of beats) {
        const remaining = effEnd - beat.atSec;
        if (remaining >= 0 && remaining < tailGuardSec) {
          warnings.push({
            level: 'warning',
            kind: 'tail-guard',
            segmentId: seg.id,
            message: `${seg.id}: 节拍「${beat.label}」(${beat.atSec.toFixed(2)}s) 距镜尾 (${effEnd.toFixed(2)}s) 仅 ${remaining.toFixed(2)}s < ${tailGuardSec}s，易被转场吞掉，建议提前或挪入下镜`,
          });
        }
      }
      checkCueTailGuard(
        (seg.bRoll.props as Record<string, unknown>)?.cues,
        Math.max(0.1, effEnd - seg.startSec),
        seg.id,
      );
    }

    if (Array.isArray(seg.bRoll.overlays)) {
      seg.bRoll.overlays.forEach((ov, oi) => {
        const ovStart = seg.startSec + (ov.startOffsetSec ?? 0);
        const ovEnd =
          typeof ov.endOffsetSec === 'number'
            ? Math.min(effEnd, seg.startSec + ov.endOffsetSec)
            : effEnd;
        checkCueTailGuard(
          (ov.props as Record<string, unknown>)?.cues,
          Math.max(0.1, ovEnd - ovStart),
          `${seg.id}.overlays[${oi}]`,
        );
      });
    }

    // 2. Layout rotation check (allow continuous pip-canvas* / pip-rect-* workbenches)
    if (
      seg.speakerLayout === 'pip-canvas' ||
      seg.speakerLayout === 'pip-canvas-right' ||
      seg.speakerLayout === 'pip-rect-right' ||
      seg.speakerLayout === 'pip-rect-left'
    ) {
      consecutiveLayout = '';
      consecutiveLayoutCount = 0;
    } else if (seg.speakerLayout === consecutiveLayout) {
      consecutiveLayoutCount += 1;
      if (consecutiveLayoutCount === 3) {
        const rotationHints = [
          !disabledSet.has('side-feather-left') || !disabledSet.has('side-feather-right')
            ? 'side-feather-*'
            : null,
          !disabledSet.has('split-primary') || !disabledSet.has('split-secondary') ? 'split-*' : null,
          !disabledSet.has('pip-corner') ? 'pip-corner' : null,
          !disabledSet.has('pip-canvas') ? 'pip-canvas' : null,
        ].filter(Boolean);
        warnings.push({
          level: 'warning',
          kind: 'layout-rotation',
          segmentId: seg.id,
          message: `${seg.id}: 站位 "${seg.speakerLayout}" 已连续使用 ≥3 镜，建议穿插其他站位（如 ${rotationHints.join(' / ')}）保持版式轮换`,
        });
      }
    } else {
      consecutiveLayout = seg.speakerLayout;
      consecutiveLayoutCount = 1;
    }

    // 3. Presentation component rotation & overuse check across primary, sequence[], and overlays[]
    const primaryUnits: Array<{
      compKey: string | null;
      label: string;
      props?: Record<string, unknown>;
    }> = [];
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      seg.bRoll.sequence.forEach((act, idx) => {
        const key =
          act.slotPlacement === 'world-backdrop'
            ? null
            : act.mode === 'library' && act.componentId
              ? act.componentId
              : null;
        primaryUnits.push({
          compKey: key,
          label: `${seg.id}.sequence[${idx}]`,
          props: act.props as Record<string, unknown> | undefined,
        });
      });
    } else {
      const key =
        seg.bRoll.slotPlacement === 'world-backdrop'
          ? null
          : seg.bRoll.mode === 'library' && seg.bRoll.componentId
            ? seg.bRoll.componentId
            : null;
      primaryUnits.push({
        compKey: key,
        label: seg.id,
        props: seg.bRoll.props as Record<string, unknown> | undefined,
      });
    }

    for (const unit of primaryUnits) {
      totalPrimaryUnits += 1;
      const compKey = unit.compKey;
      if (compKey === 'media-stage') {
        for (const ref of extractClipMediaRefs('media-stage', unit.props)) {
          if (ref.src) mediaStageMediaSources.add(ref.src);
        }
      }
      if (compKey && !NON_PRESENTATION_COMPONENTS.has(compKey)) {
        consecutiveLightComp = '';
        consecutiveLightCompCount = 0;
        presentationCompCounts.set(compKey, (presentationCompCounts.get(compKey) ?? 0) + 1);
        if (compKey === consecutiveComp) {
          consecutiveCompCount += 1;
          if (consecutiveCompCount === 3 && compKey !== 'media-stage') {
            warnings.push({
              level: 'warning',
              kind: 'component-rotation',
              segmentId: seg.id,
              message: `${unit.label}: 呈现组件 "${compKey}" 已连续使用 ≥3 次，建议换用不同语义呈现形式防视觉疲劳`,
            });
          }
        } else {
          consecutiveComp = compKey;
          consecutiveCompCount = 1;
        }
      } else {
        consecutiveComp = '';
        consecutiveCompCount = 0;
        if (compKey && NON_PRESENTATION_COMPONENTS.has(compKey)) {
          if (compKey === consecutiveLightComp) {
            consecutiveLightCompCount += 1;
            if (consecutiveLightCompCount === 4) {
              warnings.push({
                level: 'warning',
                kind: 'component-rotation',
                segmentId: seg.id,
                message: `${unit.label}: 轻文字组件 "${compKey}" 已连续单调使用 ≥4 镜，建议穿插结构卡片、实拍素材或纯人像呼吸打破重复感`,
              });
            }
          } else {
            consecutiveLightComp = compKey;
            consecutiveLightCompCount = 1;
          }
        } else {
          consecutiveLightComp = '';
          consecutiveLightCompCount = 0;
        }
      }
    }

    for (const ov of seg.bRoll.overlays ?? []) {
      if (ov.mode === 'library' && ov.componentId && !NON_PRESENTATION_COMPONENTS.has(ov.componentId)) {
        presentationCompCounts.set(ov.componentId, (presentationCompCounts.get(ov.componentId) ?? 0) + 1);
      }
    }

    // 4. Face safe-zone collision check for full-screen overlays (primary, sequence[], and overlays[])
    const faceZone = project?.faceSafeZone;
    if (
      faceZone &&
      (seg.speakerLayout === 'full-center' || seg.speakerLayout === 'full-punch-in')
    ) {
      const slotsToCheck: Array<{ slot: string | undefined; label: string }> = [];
      if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
        seg.bRoll.sequence.forEach((act, idx) => {
          slotsToCheck.push({
            slot: act.slotPlacement ?? seg.bRoll.slotPlacement,
            label: `${seg.id}.sequence[${idx}]`,
          });
        });
      } else if (seg.bRoll.mode !== 'none') {
        slotsToCheck.push({ slot: seg.bRoll.slotPlacement, label: seg.id });
      }
      (seg.bRoll.overlays ?? []).forEach((ov, idx) => {
        slotsToCheck.push({ slot: ov.slotPlacement, label: `${seg.id}.overlays[${idx}]` });
      });

      const faceArea = Math.max(1e-4, faceZone.w * faceZone.h);
      for (const entry of slotsToCheck) {
        const slot = entry.slot;
        if (!slot || !FACE_COLLISION_SLOTS.has(slot)) continue;
        const clearedByPushPan =
          (seg.cameraMove === 'push-pan-left' &&
            (slot === 'overlay-right' || slot === 'column-right' || slot === 'window-right')) ||
          (seg.cameraMove === 'push-pan-right' &&
            (slot === 'overlay-left' || slot === 'column-left' || slot === 'window-left'));
        if (clearedByPushPan) continue;
        const overlayRectPct = resolveOverlaySlotRect(storyboard.aspectRatio, seg.speakerLayout, slot as any);
        if (!overlayRectPct) continue;
        const slotNorm = {
          x: overlayRectPct.x / 100,
          y: overlayRectPct.y / 100,
          w: overlayRectPct.w / 100,
          h: overlayRectPct.h / 100,
        };
        const overlapRatio = rectOverlapArea(slotNorm, faceZone) / faceArea;
        if (overlapRatio > 0.12) {
          const suggestSide =
            (project?.speakerFocus?.x ?? 0.5) >= 0.5 ? 'overlay-left' : 'overlay-right';
          warnings.push({
            level: 'warning',
            kind: 'face-collision',
            segmentId: seg.id,
            message: `${entry.label}: 叠层槽位 "${slot}" 与实测人脸安全区重叠 ${Math.round(overlapRatio * 100)}%，建议改落负空间 "${suggestSide}"`,
          });
        }
      }
    }

    // 5. Unresolved media asset check once approved (driven by component mediaPolicy: required vs optional)
    if (storyboard.approvedByUser && projectDir) {
      const checkMediaEntries: Array<{
        componentId?: string;
        props?: Record<string, unknown>;
        label: string;
      }> = [];
      if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
        seg.bRoll.sequence.forEach((act, idx) => {
          checkMediaEntries.push({
            componentId: act.componentId,
            props: act.props as Record<string, unknown> | undefined,
            label: `${seg.id}.sequence[${idx}]`,
          });
        });
      } else if (seg.bRoll.mode !== 'none') {
        checkMediaEntries.push({
          componentId: seg.bRoll.componentId,
          props: seg.bRoll.props as Record<string, unknown> | undefined,
          label: seg.id,
        });
      }
      for (const ov of seg.bRoll.overlays ?? []) {
        checkMediaEntries.push({
          componentId: ov.componentId,
          props: ov.props as Record<string, unknown> | undefined,
          label: `${seg.id}(overlay:${ov.componentId})`,
        });
      }

      for (const entry of checkMediaEntries) {
        const policy = getComponentMediaPolicy(entry.componentId);
        const refs = extractClipMediaRefs(entry.componentId, entry.props);
        if (policy === 'required' && refs.length === 0) {
          warnings.push({
            level: 'warning',
            kind: 'unresolved-input',
            segmentId: seg.id,
            message: `${entry.label}: 实拍素材组件 "${entry.componentId}" 缺少必填素材路径（props.media / props.items[].media），请补充素材或改用矢量组件`,
          });
          continue;
        }
        for (const ref of refs) {
          const resolved = path.isAbsolute(ref.src) ? ref.src : path.resolve(projectDir, ref.src);
          if (!fs.existsSync(resolved)) {
            const hint =
              policy === 'optional'
                ? '请补充文件或留空走组件自带卡片兜底'
                : '请先补充素材或改用降级方案';
            warnings.push({
              level: 'warning',
              kind: 'unresolved-input',
              segmentId: seg.id,
              message: `${entry.label}: "${entry.componentId}" (${ref.fieldPath}) 引用的素材文件不存在 (${ref.src})，${hint}`,
            });
          }
        }
      }
    }
    if (storyboard.approvedByUser && projectDir && seg.backdropMedia?.src) {
      const bgSrc = seg.backdropMedia.src;
      const resolvedBg = path.isAbsolute(bgSrc) ? bgSrc : path.resolve(projectDir, bgSrc);
      if (!fs.existsSync(resolvedBg)) {
        warnings.push({
          level: 'warning',
          kind: 'unresolved-input',
          segmentId: seg.id,
          message: `${seg.id}: backdropMedia 引用的氛围底床素材不存在 (${bgSrc})，请补充图片/视频或移除 backdropMedia`,
        });
      }
    }
  }

  // Overall presentation component share > 1/3 when >= 6 segments
  if (crashZoomCount > 2) {
    warnings.push({
      level: 'warning',
      kind: 'crash-zoom-overuse',
      message: `急推节制提醒：全片共使用了 ${crashZoomCount} 次 crash-zoom-punch / media-crash-zoom（建议单期 ≤ 2 次，留给真正需要“点名”的高能爆点，其余推近改用 media-stage focus 或 punch-in）`,
    });
  }
  const denomUnits = Math.max(segments.length, totalPrimaryUnits);
  if (denomUnits >= 6) {
    for (const [comp, count] of presentationCompCounts.entries()) {
      // media-stage is a real-footage camera container: carrying distinct real assets across
      // tutorial/evidence shots is fresh visual content, not a repeated vector template.
      if (comp === 'media-stage' && mediaStageMediaSources.size >= Math.max(2, Math.ceil(count / 2))) {
        continue;
      }
      if (count / denomUnits > 1 / 3 + 1e-6) {
        warnings.push({
          level: 'warning',
          kind: 'component-rotation',
          message: `全片轮换提醒：呈现组件 "${comp}" 出现 ${count}/${denomUnits} 镜/幕（超过 1/3 上限），建议分散使用多类呈现形式`,
        });
      }
    }
  }

  // 6. Light-theme subtitle craft reminder (covers warm-cream, light, and tech-light)
  const resolvedTheme = storyboard.themeId ?? project?.themeId;
  const resolvedSubStyle = storyboard.subtitleStyle ?? project?.subtitleStyle;
  if (resolvedTheme && isLightThemeId(resolvedTheme) && resolvedSubStyle === 'dark-pill') {
    warnings.push({
      level: 'warning',
      kind: 'light-theme-craft',
      message: `浅色皮肤 "${resolvedTheme}" 不建议配深黑底 dark-pill 字幕，推荐改用 "soft-paper"、"float-clean" 或 "cinema-clean"`,
    });
  }

  // 6b. Layout diversity advisory on medium/long episodes (exempt fast-tech 3-camera minimalism)
  if (segments.length >= 8 && storyboard.pacingProfile !== 'fast-tech') {
    const distinctLayouts = new Set(segments.map((s) => s.speakerLayout));
    if (distinctLayouts.size <= 2) {
      const divHints = [
        !disabledSet.has('side-feather-left') || !disabledSet.has('side-feather-right')
          ? 'side-feather-*'
          : null,
        !disabledSet.has('split-primary') || !disabledSet.has('split-secondary') ? 'split-*' : null,
        !disabledSet.has('pip-corner') ? 'pip-corner' : null,
        !disabledSet.has('pip-canvas') ? 'pip-canvas' : null,
        !disabledSet.has('center-wings') ? 'center-wings' : null,
        !disabledSet.has('pip-rect-right') || !disabledSet.has('pip-rect-left') ? 'pip-rect-*' : null,
      ].filter(Boolean);
      warnings.push({
        level: 'warning',
        kind: 'layout-diversity',
        message: `站位多样性提醒：全片 ${segments.length} 镜仅使用了 ${distinctLayouts.size} 种站位（${Array.from(distinctLayouts).join(' / ')}），建议按修辞意图穿插 ${divHints.join(' / ')} 丰富视觉节奏`,
      });
    }
  }

  // 7. Semantic capability coverage advisories when transcript is provided (all suppressible via directorNotes)
  if (options?.transcript && options.transcript.cues.length > 0) {
    const allText = options.transcript.cues.map((c) => c.text).join('\n');
    const usedComps = new Set<string>();
    let hasMediaFrameOrEvidence = false;
    for (const seg of segments) {
      if (seg.bRoll.componentId) {
        usedComps.add(seg.bRoll.componentId);
        if (isMediaRequiredComponent(seg.bRoll.componentId)) hasMediaFrameOrEvidence = true;
      }
      if (Array.isArray(seg.bRoll.sequence)) {
        for (const act of seg.bRoll.sequence) {
          if (act.componentId) {
            usedComps.add(act.componentId);
            if (isMediaRequiredComponent(act.componentId)) hasMediaFrameOrEvidence = true;
          }
        }
      }
      if (Array.isArray(seg.bRoll.overlays)) {
        for (const ov of seg.bRoll.overlays) {
          usedComps.add(ov.componentId);
          if (isMediaRequiredComponent(ov.componentId)) {
            hasMediaFrameOrEvidence = true;
          }
        }
      }
    }
    const notesJoined = storyboard.directorNotes.join(' ');
    const hasSelfIntro = /(?:大家好[，,\s]*)?(?:我是|我叫)[\u4e00-\u9fa5A-Za-z0-9]{1,8}/.test(allText);
    if (
      hasSelfIntro &&
      !usedComps.has('lower-third') &&
      !/人名条|lower-third|不展示身份|省略自我介绍/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播含自我介绍句，但分镜未安排 lower-third 人名条（如刻意省略请在 directorNotes 说明）`,
      });
    }
    const hasCta = /(?:点赞|一键三连|关注我|订阅频道|评论区(?:留言|扣|领取))/.test(allText);
    if (
      hasCta &&
      !usedComps.has('cta-endcard') &&
      !usedComps.has('platform-cta') &&
      !/不放片尾卡|cta-endcard|platform-cta|省略三连/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播含互动/三连号召句，但分镜未安排 cta-endcard 或 platform-cta 片尾转化卡（如刻意省略请在 directorNotes 说明）`,
      });
    }

    // Multi-step workflow coverage (第一步 + 第二步 + 第三步)
    const hasMultiStep = /第一步/.test(allText) && /第二步/.test(allText) && /第三步/.test(allText);
    const hasProcessStructure =
      storyboard.stageChrome?.style === 'stepper' ||
      segments.some((s) => Boolean(s.subTabs)) ||
      [
        'three-step-flow',
        'timeline-scan',
        'clock-timeline-case',
        'app-dock-hub',
        'io-pipeline',
        'chapter-toc',
        'world-canvas',
      ].some((id) => usedComps.has(id));
    if (
      hasMultiStep &&
      !hasProcessStructure &&
      !/步进|stepper|流程|省略流程/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播含明显多步序数流程（第一步…第三步），建议启用 stageChrome.style="stepper" / subTabs 或流程类组件串联`,
      });
    }

    // Strong quantitative contrast coverage (e.g. 暴涨/翻倍/量级/20小时→30分钟)
    const hasQuantContrast =
      /(?:量级|差距悬殊|暴涨.*\d+倍|翻了?\s*\d+倍|以前.*?\d+.*?(?:小时|天|个月).*?现在.*?\d+.*?(?:分钟|秒|小时))/.test(
        allText,
      );
    const hasQuantVisual = [
      'number-roll',
      'kpi-row',
      'bar-chart-grow',
      'line-chart',
      'rank-bars',
      'comparison-split',
      'slider-pill',
      'big-left',
      'split-flap',
      'stack-count',
      'donut-breakdown',
      'ring-gauge',
      'cell-grid',
      'gauge-meter',
    ].some((id) => usedComps.has(id));
    if (
      hasQuantContrast &&
      !hasQuantVisual &&
      segments.length >= 4 &&
      !/不放数据图|省略图表/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播存在显著量级/效率反差，但全片未使用数据对比组件（如刻意省略请在 directorNotes 说明）`,
      });
    }

    // Real-world UI/webpage evidence coverage
    const hasExplicitRealEvidence = /(?:官网首页|网页截图|后台数据|录屏演示|打开官网|看这个页面)/.test(allText);
    if (
      hasExplicitRealEvidence &&
      !hasMediaFrameOrEvidence &&
      segments.length >= 4 &&
      !/无真实素材|跳过截图|降级矢量|media-stage|media-crash-zoom/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播明确提及官网/后台/录屏实证，但分镜未使用 media-stage / media-crash-zoom 实拍素材组件（如已确认跳过补图请在 directorNotes 说明）`,
      });
    }
  }

  // 8. Camera monotony advisory when prosody high peaks or multiple full-screen segments exist
  if (segments.length >= 6) {
    const staticCount = segments.filter(
      (s) => (s.cameraMove ?? 'static') === 'static' && !(s.cameraBeats && s.cameraBeats.length > 0),
    ).length;
    const fullScreenSegs = segments.filter(
      (s) => s.speakerLayout === 'full-center' || s.speakerLayout === 'full-punch-in',
    );
    const fullScreenCount = fullScreenSegs.length;
    const distinctFullMoves = new Set<string>();
    for (const s of fullScreenSegs) {
      distinctFullMoves.add(s.cameraMove ?? 'static');
      for (const b of s.cameraBeats ?? []) distinctFullMoves.add(b.move);
    }
    const resolvedProsody = resolveTranscriptProsody(projectDir, options?.transcript);
    const highPeakCount =
      resolvedProsody?.emphasisPeaks?.filter((p) => p.strength === 'high').length ?? 0;
    if (staticCount / segments.length > 0.8 && (highPeakCount >= 2 || fullScreenCount >= 3)) {
      warnings.push({
        level: 'warning',
        kind: 'camera-monotony',
        message: `运镜单调提醒：全片 ${staticCount}/${segments.length} 镜均为 static${highPeakCount >= 2 ? `（且声学探针检出 ${highPeakCount} 处高重音峰）` : ''}，建议在全屏/收束段适当运用 punch-in / punch-out / slow-pull / slow-pan / push-pan-* 或长镜头 cameraBeats[] 增强呼吸感`,
      });
    } else if (fullScreenCount >= 4 && distinctFullMoves.size === 1) {
      warnings.push({
        level: 'warning',
        kind: 'camera-monotony',
        message: `运镜单调提醒：全片 ${fullScreenCount} 个全屏真人镜头全部锁定单一运镜 "${Array.from(distinctFullMoves)[0]}"，建议按语速与情绪交替使用 punch-in / punch-out / slow-pull / slow-pan / push-pan-* 或 cameraBeats[]`,
      });
    }
  }

  // 9. Anti-reinvention advisory: detect custom-components hand-coding internal helpers or zero-code annotations
  if (projectDir) {
    const customDir = path.join(projectDir, 'custom-components');
    if (fs.existsSync(customDir)) {
      const usedCustomIds = new Set(
        segments.filter((s) => s.bRoll.mode === 'custom' && s.bRoll.componentId).map((s) => s.bRoll.componentId!),
      );
      const reinventionRules: Array<{ re: RegExp; hint: string }> = [
        { re: /function\s+create(?:Arrow)?Cursor/i, hint: 'bRoll.annotations.cursor 或 KFPrimitives.createCursor' },
        { re: /M0\s+0\s+L0\s+29\s+L7\.5\s+22\.5/, hint: 'bRoll.annotations.cursor / KFPrimitives.sharedProps.cursorArrowPath' },
        { re: /function\s+create(?:Custom)?SpotlightCutout/i, hint: 'media-stage (props.focus) 或 KFPrimitives.createSpotlightCutout' },
        { re: /function\s+create(?:Custom)?CurvedArrow/i, hint: 'bRoll.annotations.callouts[].arrowTo 或 KFPrimitives.createCurvedArrow' },
        { re: /function\s+create(?:Custom)?StickyTag/i, hint: 'bRoll.annotations.callouts[] 或 KFPrimitives.createStickyTag' },
      ];
      for (const compId of usedCustomIds) {
        const jsPath = path.join(customDir, `${compId}.js`);
        if (!fs.existsSync(jsPath)) continue;
        const src = fs.readFileSync(jsPath, 'utf8');
        if (src.includes('KFPrimitives')) continue;
        for (const rule of reinventionRules) {
          if (rule.re.test(src)) {
            warnings.push({
              level: 'warning',
              kind: 'primitive-reinvention',
              message: `自绘组件 "${compId}" 疑似手写了已有标注或底层零件能力，建议优先改用 ${rule.hint}`,
            });
            break;
          }
        }
      }
    }
  }

  // 10. Rough-cut jump-cut continuity check: warn when a continuous full-screen smooth move crosses a major jump cut
  const rcJumpCuts = options?.transcript?.roughCutJumpCuts ?? [];
  if (rcJumpCuts.length > 0) {
    for (const seg of segments) {
      const isFull = seg.speakerLayout === 'full-center' || seg.speakerLayout === 'full-punch-in';
      const isSmoothMove =
        seg.cameraMove === 'slow-push' || seg.cameraMove === 'slow-pull' || seg.cameraMove === 'slow-pan';
      if (!isFull || !isSmoothMove) continue;
      for (const jc of rcJumpCuts) {
        const insideMiddle = jc.atSec > seg.startSec + 0.45 && jc.atSec < seg.endSec - 0.45;
        const significantCut = jc.removedSec >= 1.5 || jc.visualJumpRisk === 'high';
        if (insideMiddle && significantCut) {
          warnings.push({
            level: 'warning',
            kind: 'jump-cut-continuity',
            segmentId: seg.id,
            message: `${seg.id}: 全屏平滑运镜 (${seg.cameraMove}) 中段跨越粗剪大跳切 @${jc.atSec.toFixed(2)}s（删去 ${jc.removedSec.toFixed(1)}s），人像易出现瞬移；建议在此跳切处切分分镜并配合换站位 / punch-in / B-roll 遮蔽`,
          });
        }
      }
    }
  }

  // Composition recipes (R0–R6) presence & structure check + full-bleed single-layer density reminder
  const hasGlobalChrome = Boolean(storyboard.stageChrome?.enabled);
  for (const seg of segments) {
    if (!seg.recipe) {
      warnings.push({
        level: 'warning',
        kind: 'recipe-missing',
        segmentId: seg.id,
        message: `${seg.id}: 未声明构图配方 segment.recipe（请按 channel-style-guide.md 填写 R0–R6：pure-speaker / hero-type / speaker-sidebar / text-window / tutorial-console / triptych / chapter-page）`,
      });
    } else {
      const issue = checkRecipeStructure(seg, hasGlobalChrome);
      if (issue) {
        warnings.push({ level: 'warning', kind: 'recipe-mismatch', segmentId: seg.id, message: `${seg.id}: ${issue}` });
      }
    }
    // Narrow auxiliary slot guard (column-left / column-right / sidecar should carry light typography, never wide heavy cards)
    const narrowSlotEntries: Array<{ slot?: string; componentId?: string; label: string }> = [
      { slot: seg.bRoll.slotPlacement, componentId: seg.bRoll.componentId, label: seg.id },
      ...(seg.bRoll.sequence ?? []).map((act, idx) => ({
        slot: act.slotPlacement ?? seg.bRoll.slotPlacement,
        componentId: act.componentId,
        label: `${seg.id}.sequence[${idx}]`,
      })),
      ...(seg.bRoll.overlays ?? []).map((ov, idx) => ({
        slot: ov.slotPlacement,
        componentId: ov.componentId,
        label: `${seg.id}.overlays[${idx}]`,
      })),
    ];
    for (const ne of narrowSlotEntries) {
      if (
        (ne.slot === 'column-left' || ne.slot === 'column-right' || ne.slot === 'sidecar') &&
        ne.componentId &&
        HEAVY_NARROW_SLOT_COMPONENTS.has(ne.componentId)
      ) {
        warnings.push({
          level: 'warning',
          kind: 'recipe-mismatch',
          segmentId: seg.id,
          message: `${ne.label}: 窄辅栏槽位 "${ne.slot}" 塞入了宽幅高密度组件 "${ne.componentId}"，易拥挤裁切；辅栏仅建议放无卡底轻排印（如 clean-heading / beat-stack / kinetic-phrase / num-list / true-focus）`,
        });
      }
    }

    const fullBleed = seg.speakerLayout === 'pip-canvas' || seg.speakerLayout === 'cutaway-full-broll';
    const hasSeq = Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length >= 2;
    const layerCount =
      (seg.bRoll.mode !== 'none' || hasSeq ? 1 : 0) +
      (hasSeq ? 1 : 0) +
      (seg.bRoll.overlays?.length ?? 0) +
      (seg.bRoll.annotations ? 1 : 0);
    if (
      fullBleed &&
      (seg.bRoll.mode !== 'none' || hasSeq) &&
      layerCount <= 1 &&
      !SELF_CONTAINED_FULLBLEED_RECIPES.has(seg.recipe ?? '') &&
      !seg.backdropMedia &&
      !seg.sectionHeader &&
      !hasGlobalChrome
    ) {
      warnings.push({
        level: 'warning',
        kind: 'visual-density',
        segmentId: seg.id,
        message: `${seg.id}: 全出血镜头（${seg.speakerLayout}）只有 1 层主组件，画面易显空；建议按 channel-style-guide.md 补 1 个辅助层（overlays / sequence[] / annotations / column-* 文字栏）、底床（backdropMedia）或常驻导航（stageChrome / sectionHeader）`,
      });
    }
  }

  // Channel component tiers (banned → error, caution without explicit rationale → warning)
  const tierMap = buildComponentTierMap(options?.componentTiers);
  if (tierMap.size > 0) {
    const RATIONALE_RE = /慎用理由|慎用|破例|例外|特例|不可替代|唯一适合/;
    for (const seg of segments) {
      const layers: Array<{ componentId: string; mode?: string; label: string }> = [];
      if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
        for (const act of seg.bRoll.sequence) {
          if (act.componentId) {
            layers.push({ componentId: act.componentId, mode: act.mode, label: '主队列组件' });
          }
        }
      } else if (seg.bRoll.componentId) {
        layers.push({ componentId: seg.bRoll.componentId, mode: seg.bRoll.mode, label: '主组件' });
      }
      for (const ov of seg.bRoll.overlays ?? []) {
        layers.push({ componentId: ov.componentId, mode: ov.mode, label: '叠层' });
      }
      for (const layer of layers) {
        const tier = getComponentTier(tierMap, layer.componentId);
        if (tier === 'banned') {
          const bannedLevel = options?.bannedComponentLevel ?? 'error';
          (bannedLevel === 'error' ? errors : warnings).push({
            level: bannedLevel,
            kind: 'component-tier',
            segmentId: seg.id,
            message: `${seg.id}: ${layer.label} "${layer.componentId}" 已被频道列为禁用（channel-profile.json componentTiers.banned），请换用招牌/常用组件，或用 npm run tier -- clear ${layer.componentId} 解除`,
          });
        } else if (tier === 'caution' && !RATIONALE_RE.test(seg.bRoll.motionRationale ?? '')) {
          warnings.push({
            level: 'warning',
            kind: 'component-tier',
            segmentId: seg.id,
            message: `${seg.id}: ${layer.label} "${layer.componentId}" 属频道慎用组件，请在 bRoll.motionRationale 写明必须使用它的理由（如“慎用理由：……”），否则优先换用招牌/常用组件`,
          });
        }
      }
    }
  }

  // 11. Component minimum protective duration check (replaces manual table memorization)
  for (const seg of segments) {
    const segDur = Math.max(0, seg.endSec - seg.startSec);
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      const seq = seg.bRoll.sequence;
      for (let i = 0; i < seq.length; i += 1) {
        const act = seq[i]!;
        if (act.mode !== 'library' || !act.componentId) continue;
        const minDur = getComponentMinProtectiveDur(act.componentId, DEFAULT_COMPONENT_DURS[act.componentId]);
        if (minDur === undefined) continue;
        const actStart = act.startOffsetSec ?? 0;
        const nextStart = i + 1 < seq.length ? (seq[i + 1]!.startOffsetSec ?? segDur) : segDur;
        const actSpan = Math.max(0, nextStart - actStart);
        if (actSpan < minDur - 0.15) {
          warnings.push({
            level: 'warning',
            kind: 'component-min-duration',
            segmentId: seg.id,
            message: `${seg.id}.sequence[${i}]: 组件 "${act.componentId}" 保护最小时长 ≥${minDur}s，但该幕仅分得 ${actSpan.toFixed(1)}s；建议延长该幕时间或换用轻量载体`,
          });
        }
      }
    } else if (seg.bRoll.mode === 'library' && seg.bRoll.componentId) {
      const compId = seg.bRoll.componentId;
      const minDur = getComponentMinProtectiveDur(compId, DEFAULT_COMPONENT_DURS[compId]);
      if (minDur !== undefined) {
        if (segDur < minDur - 0.1) {
          warnings.push({
            level: 'warning',
            kind: 'component-min-duration',
            segmentId: seg.id,
            message: `${seg.id}: 组件 "${compId}" 属中长节拍载体（保护最小时长 ≥${minDur}s），但本镜仅 ${segDur.toFixed(1)}s，易播不完或显得局促；建议合并邻窗拉长时长或改用轻量组件`,
          });
        } else if (typeof seg.bRoll.durSec === 'number' && seg.bRoll.durSec < minDur - 0.1) {
          warnings.push({
            level: 'warning',
            kind: 'component-min-duration',
            segmentId: seg.id,
            message: `${seg.id}: 组件 "${compId}" 保护最小时长 ≥${minDur}s，但 bRoll.durSec 仅设 ${seg.bRoll.durSec.toFixed(1)}s；建议拉齐 bRoll.durSec 以确保动效舒展落定`,
          });
        }
      }
    }
  }

  // 12. Visual breathing & over-editing guardrail (prevents wall-to-wall PPT fatigue)
  const directorNotesText = storyboard.directorNotes.join(' ');
  const suppressBreathing = /高密度快剪|全片满铺|无留白|不设呼吸/.test(directorNotesText);
  if (segments.length >= 6 && !suppressBreathing) {
    const isBreathingSeg = (seg: Storyboard['segments'][number]): boolean => {
      const hasMultiSeq = Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length >= 2;
      if (seg.recipe === 'pure-speaker') return true;
      if (seg.bRoll.mode === 'none' && !(Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0)) {
        return true;
      }
      const isSpeakerLead =
        seg.speakerLayout === 'full-center' ||
        seg.speakerLayout === 'full-punch-in' ||
        seg.speakerLayout === 'side-feather-left' ||
        seg.speakerLayout === 'side-feather-right';
      if (
        isSpeakerLead &&
        !hasMultiSeq &&
        seg.bRoll.mode === 'library' &&
        seg.bRoll.componentId &&
        LIGHT_BREATHING_OVERLAY_IDS.has(seg.bRoll.componentId) &&
        (seg.bRoll.overlays?.length ?? 0) <= 1
      ) {
        return true;
      }
      return false;
    };

    let breathingCount = 0;
    let curRunStart = -1;
    let curRunLen = 0;
    let bestRunStart = -1;
    let bestRunLen = 0;
    for (let i = 0; i < segments.length; i += 1) {
      if (isBreathingSeg(segments[i]!)) {
        breathingCount += 1;
        curRunStart = -1;
        curRunLen = 0;
      } else {
        if (curRunStart < 0) curRunStart = i;
        curRunLen += 1;
        if (curRunLen > bestRunLen) {
          bestRunLen = curRunLen;
          bestRunStart = curRunStart;
        }
      }
    }

    if (bestRunLen >= 6 && bestRunStart >= 0) {
      const firstSeg = segments[bestRunStart]!;
      const lastSeg = segments[bestRunStart + bestRunLen - 1]!;
      warnings.push({
        level: 'warning',
        kind: 'visual-breathing',
        segmentId: firstSeg.id,
        message: `视觉呼吸感提醒：${firstSeg.id}..${lastSeg.id} 连续 ${bestRunLen} 镜均为高密信息/全画布视觉，缺乏真人呼吸留白；建议穿插 1 处 R0 pure-speaker 或全屏轻负空间短语（如 kinetic-phrase / clean-heading）调节节奏`,
      });
    } else if (segments.length >= 8 && storyboard.durationSec >= 45 && breathingCount === 0) {
      warnings.push({
        level: 'warning',
        kind: 'visual-breathing',
        message: `视觉呼吸感提醒：全片 ${segments.length} 镜（${storyboard.durationSec.toFixed(0)}s）无一处 R0 纯人像呼吸或全屏轻叠层留白镜；建议留出 20%–35% 呼吸节奏以凸显高光段反差（如刻意全片满铺请在 directorNotes 说明）`,
      });
    }
  }

  // 13. Episode palette cohesion guardrail (encourages locking 6–10 cohesive components per episode)
  const suppressPalette = /组件展示|多组件盘点|不限语汇|showcase/i.test(directorNotesText);
  if (!suppressPalette && (segments.length >= 6 || Boolean(storyboard.directorPlan?.visualPalette?.length))) {
    const usedPresentationIds = new Set<string>();
    const collectComp = (mode?: string, id?: string) => {
      if (mode !== 'library' || !id) return;
      if (PALETTE_UTILITY_EXEMPT_IDS.has(id)) return;
      usedPresentationIds.add(id);
    };
    for (const seg of segments) {
      if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
        for (const act of seg.bRoll.sequence) collectComp(act.mode, act.componentId);
      } else {
        collectComp(seg.bRoll.mode, seg.bRoll.componentId);
      }
      for (const ov of seg.bRoll.overlays ?? []) {
        collectComp(ov.mode ?? 'library', ov.componentId);
      }
    }

    if (
      segments.length >= 8 &&
      usedPresentationIds.size >= 14 &&
      usedPresentationIds.size > Math.ceil(segments.length * 0.85)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'palette-cohesion',
        message: `单期视觉语汇发散提醒：本片 ${segments.length} 镜调用了 ${usedPresentationIds.size} 种不同的非素材类展示组件，易导致频道视觉风格割裂；建议在 directorPlan.visualPalette 锁定 6–10 个核心主力组件并通过 sequence[] / variant 形成套系感`,
      });
    }

    const declaredPalette = storyboard.directorPlan?.visualPalette;
    if (declaredPalette && declaredPalette.length > 0) {
      const declaredSet = new Set(declaredPalette.map((id) => id.trim().toLowerCase()));
      const drifted = [...usedPresentationIds].filter((id) => !declaredSet.has(id.toLowerCase()));
      if (drifted.length >= 3) {
        warnings.push({
          level: 'warning',
          kind: 'palette-cohesion',
          message: `语汇包偏离提醒：分镜实际使用了 ${drifted.length} 个未在 directorPlan.visualPalette 声明的展示组件（${drifted.join('、')}）；建议收敛回已锁定语汇包，或同步更新 directorPlan.visualPalette`,
        });
      }
    }
  }

  return {
    errors,
    warnings,
    pass: errors.length === 0,
  };
}
