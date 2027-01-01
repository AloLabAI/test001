/**
 * Single source of truth for effective B-roll clip timing windows, media video detection,
 * and stageDim blur computation shared across `compile.ts` and `render-planner.ts`.
 */
import { isLightThemeId, type Timeline } from '@studio/schema';
import { extractClipMediaRefs } from './media-slots.ts';
import { isStageDimEnabled, resolveSlotRect, type SlotRect } from './slot-layout.ts';

export const OVERLAY_PIP_EXPAND_DELAY_SEC = 0.36;

export function isFullScreenSpeakerLayout(layout?: string): boolean {
  return layout === 'full-center' || layout === 'full-punch-in';
}

export function isPipSpeakerLayout(layout?: string): boolean {
  return (
    layout === 'pip-corner' ||
    layout === 'pip-canvas' ||
    layout === 'pip-canvas-right' ||
    layout === 'pip-rect-right' ||
    layout === 'pip-rect-left'
  );
}

export function inferFocalStageRect(
  clip: Timeline['bRollTrack'][number],
  slotRect: { x: number; y: number; w: number; h: number },
): { x: number; y: number; w: number; h: number } {
  const projectBox = (raw: unknown): { x: number; y: number; w: number; h: number } | null => {
    if (!raw || typeof raw !== 'object') return null;
    const b = raw as Record<string, unknown>;
    const bx = Number(b.x);
    const by = Number(b.y);
    const bw = Number(b.w);
    const bh = Number(b.h);
    if (![bx, by, bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) return null;
    return {
      x: Number((slotRect.x + (bx / 100) * slotRect.w).toFixed(2)),
      y: Number((slotRect.y + (by / 100) * slotRect.h).toFixed(2)),
      w: Number(((bw / 100) * slotRect.w).toFixed(2)),
      h: Number(((bh / 100) * slotRect.h).toFixed(2)),
    };
  };
  if (clip.props && (clip.componentId === 'media-crash-zoom' || clip.componentId === 'media-stage')) {
    const p = clip.props as Record<string, unknown>;
    const rawFocus = p.focus;
    const focusList = Array.isArray(rawFocus)
      ? rawFocus
      : rawFocus && typeof rawFocus === 'object'
        ? [rawFocus]
        : [];
    const inferred = projectBox(p.target) ?? projectBox(focusList[focusList.length - 1]);
    if (inferred) return inferred;
  }
  return {
    x: Number((slotRect.x + slotRect.w * 0.26).toFixed(2)),
    y: Number((slotRect.y + slotRect.h * 0.26).toFixed(2)),
    w: Number((slotRect.w * 0.48).toFixed(2)),
    h: Number((slotRect.h * 0.48).toFixed(2)),
  };
}

export interface ComputedClipWindow {
  clip: Timeline['bRollTrack'][number];
  rectLayer: SlotRect['layer'];
  holdBehindExpand: boolean;
  delayOverlayAfterPipExpand: boolean;
  effectiveStartSec: number;
  effectiveAnimateDurSec: number;
  effectiveEndSec: number;
  hasVideo: boolean;
  stageDimBlurPx: number;
  hasBlurStageDim: boolean;
}

export function computeClipEffectiveWindow(
  timeline: Timeline,
  clip: Timeline['bRollTrack'][number],
  options?: {
    rectLayer?: SlotRect['layer'];
    resolvedSharedOut?: Timeline['bRollTrack'][number]['sharedTransition'];
    themeOverride?: string;
  },
): ComputedClipWindow {
  const rectLayer = options?.rectLayer ?? resolveSlotRect(timeline, clip).layer;
  const segIdx = timeline.aRoll.segments.findIndex((s) => s.segmentId === clip.segmentId);
  const prevSeg = segIdx > 0 ? timeline.aRoll.segments[segIdx - 1] : null;
  const currSeg = segIdx >= 0 ? timeline.aRoll.segments[segIdx] : null;
  const afterSeg = timeline.aRoll.segments.find((s) => s.startSec >= clip.endSec - 0.05) ?? null;

  const holdBehindExpand =
    rectLayer === 'back' &&
    afterSeg?.transitionIn === 'reframe-slide' &&
    isFullScreenSpeakerLayout(afterSeg.layout);
  const isCurtainExit = clip.exitEffect === 'curtain-up';
  const isCarouselExit =
    clip.exitEffect === 'carousel-left' ||
    clip.exitEffect === 'carousel-right' ||
    clip.exitEffect === 'carousel-up' ||
    clip.exitEffect === 'carousel-down';
  const endsAtStageEnd = clip.endSec >= timeline.durationSec - 0.01;

  const st = options?.resolvedSharedOut !== undefined ? options.resolvedSharedOut : clip.sharedTransition;
  const isExitShared = Boolean(st && st.mode !== 'expand-from' && st.role !== 'enter');
  const keepThroughSegment =
    isExitShared &&
    st &&
    (st.mode === 'demote-backdrop' ||
      st.mode === 'dock' ||
      (st.mode === 'absorb' && st.keepSource === true)) &&
    currSeg &&
    clip.endSec < currSeg.endSec - 0.05;
  const defaultKeepEnd =
    keepThroughSegment && currSeg ? currSeg.endSec : clip.endSec + (st?.durSec ?? 0.48);
  const sharedEnd =
    isExitShared && st
      ? Math.max(clip.endSec + st.durSec, st.keepVisibleUntilSec ?? defaultKeepEnd)
      : clip.endSec;

  const effectiveEndSec = isExitShared
    ? Math.min(timeline.durationSec, Number(sharedEnd.toFixed(3)))
    : isCurtainExit || holdBehindExpand || (isCarouselExit && !endsAtStageEnd)
      ? Math.min(timeline.durationSec, Number((clip.endSec + 0.46).toFixed(3)))
      : clip.endSec;

  const rawCues = Array.isArray(clip.props?.cues)
    ? (clip.props.cues as unknown[]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    : [];
  const maxCue = rawCues.length > 0 ? Math.max(...rawCues) : -1;
  const remainingIfDelayed = clip.endSec - (clip.startSec + OVERLAY_PIP_EXPAND_DELAY_SEC);
  const delayOverlayAfterPipExpand = Boolean(
    !clip.sharedTransitionIn &&
      clip.slotPlacement.startsWith('overlay-') &&
      isPipSpeakerLayout(prevSeg?.layout) &&
      currSeg?.transitionIn === 'reframe-slide' &&
      isFullScreenSpeakerLayout(currSeg.layout) &&
      remainingIfDelayed >= 1.2 &&
      (maxCue < 0 || maxCue + 0.2 < remainingIfDelayed),
  );

  const effectiveStartSec = delayOverlayAfterPipExpand
    ? Number((clip.startSec + OVERLAY_PIP_EXPAND_DELAY_SEC).toFixed(3))
    : Math.max(0, clip.startSec);
  const effectiveAnimateDurSec = delayOverlayAfterPipExpand
    ? Number(
        Math.max(
          maxCue >= 0 ? maxCue + 0.15 : 0.4,
          Math.min(clip.animateDurSec, Math.max(0.4, remainingIfDelayed - 0.12)),
        ).toFixed(3),
      )
    : clip.animateDurSec;

  const hasVideo = extractClipMediaRefs(
    clip.componentId,
    clip.props as Record<string, unknown> | undefined,
  ).some((ref) => ref.kind === 'video');

  const effectiveTheme = currSeg?.themeOverride ?? options?.themeOverride ?? timeline.themeId;
  const isLight = isLightThemeId(effectiveTheme);
  const dimEnabled = isStageDimEnabled(clip.stageDim);
  const stageDimBlurPx =
    dimEnabled &&
    typeof clip.stageDim === 'object' &&
    clip.stageDim !== null &&
    typeof clip.stageDim.blurPx === 'number'
      ? clip.stageDim.blurPx
      : dimEnabled
        ? isLight
          ? 0
          : 8
        : 0;

  return {
    clip,
    rectLayer,
    holdBehindExpand,
    delayOverlayAfterPipExpand,
    effectiveStartSec,
    effectiveAnimateDurSec,
    effectiveEndSec: Math.min(timeline.durationSec, Math.max(effectiveStartSec + 0.05, effectiveEndSec)),
    hasVideo,
    stageDimBlurPx,
    hasBlurStageDim: dimEnabled && stageDimBlurPx >= 0.15,
  };
}

export function computeTimelineClipWindows(
  timeline: Timeline,
  options?: { themeOverride?: string },
): ComputedClipWindow[] {
  return timeline.bRollTrack.map((clip) =>
    computeClipEffectiveWindow(timeline, clip, { themeOverride: options?.themeOverride }),
  );
}
