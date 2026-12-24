import {
  CANVAS_DIMENSIONS,
  TimelineSchema,
  type ARollCameraSegment,
  type AudioClip,
  type AudioMixConfig,
  type BRollClip,
  type ChromeCue,
  type ProjectConfig,
  type SharedTransition,
  type SlotMotionEffect,
  type StageAnnotationClip,
  type Storyboard,
  type Timeline,
  type TranscriptFile,
} from '@studio/schema';
import { buildSubtitleTrack } from './subtitles.ts';
import { loadTermDictionary, type TermDictionary } from './terms.ts';
import { loadSfxIndex } from './sfx-lib.ts';
import { deriveStructuralSfxCues, planSfxCues } from './sfx-plan.ts';
import { resolveTranscriptProsody } from './audio-prosody.ts';

export const DEFAULT_COMPONENT_DURS: Record<string, number> = {
  // framing (17)
  'title-card': 2.2,
  'clean-heading': 2.2,
  'keyword-callout': 1.8,
  'lower-third': 2.2,
  'beat-stack': 2.6,
  'cta-endcard': 2.8,
  'chapter-toc': 3.0,
  'word-slot-cycle': 3.0,
  'title-demote': 3.4,
  'app-dock-hub': 2.6,
  'kinetic-phrase': 1.8,
  'platform-cta': 2.8,
  'archive-stamp': 2.4,
  'number-arc-hook': 3.0,
  'logo-reveal': 2.4,
  'brace-expand': 3.2,
  'avatar-slot-cycle': 4.4,
  'true-focus': 3.2,
  // num (15)
  'number-roll': 2.4,
  'split-flap': 3.0,
  'stack-count': 4.0,
  'kpi-row': 3.0,
  'ring-gauge': 3.0,
  'gauge-meter': 3.2,
  'big-left': 3.4,
  'bar-chart-grow': 3.0,
  'rank-bars': 3.4,
  'cell-grid': 3.2,
  'funnel-stages': 3.4,
  'line-chart': 3.2,
  'donut-breakdown': 3.2,
  'slider-pill': 2.0,
  'metric-sparkline': 2.8,
  // info (15)
  'checklist-pop': 3.0,
  'num-list': 3.4,
  'spec-fill': 3.4,
  'line-swap': 8.4,
  'skeleton-fill': 4.8,
  'bento-grid': 3.4,
  'comparison-split': 3.4,
  'vs-table': 3.4,
  'tier-compare': 3.4,
  'concept-spotlight': 2.8,
  'myth-vs-fact': 3.0,
  'error-retype': 3.2,
  'rack-focus-pair': 3.2,
  'chip-select': 3.2,
  'entity-card': 3.2,
  'card-flip-reveal': 4.6,
  'card-stack': 5.0,
  // logic (16)
  'three-step-flow': 3.4,
  'timeline-scan': 3.4,
  'cause-chain': 3.4,
  'iteration-loop': 3.4,
  'pyramid-layers': 3.4,
  'quadrant-matrix': 3.4,
  'venn-overlap': 3.4,
  'spectrum-scale': 3.4,
  'nested-rings': 3.4,
  'world-canvas': 13.87,
  'equation-card': 3.2,
  'branch-tree': 3.4,
  'layer-stack': 3.2,
  'io-pipeline': 3.4,
  'clock-timeline-case': 6.0,
  'map-route': 3.4,
  'timeline-travel': 4.5,
  // evidence (12)
  'quote-card': 3.0,
  'terminal-window': 3.4,
  'chat-thread': 3.4,
  'text-highlight': 3.0,
  'social-card': 2.8,
  'code-diff': 3.4,
  'danmu-praise': 3.0,
  'daw-waveform-editor': 4.8,
  'feedback-to-doc': 5.5,
  'multi-phone-showcase': 4.8,
  'creator-follow-card': 3.2,
  'code-walk': 3.6,
  'scroll-brake': 4.5,
  'terminal-3d': 7.2,
  'scan-verify': 4.2,
  // accent (5)
  'alert-banner': 2.2,
  'annotation-cue': 2.0,
  'icon-pop': 2.0,
  'countdown-cue': 3.0,
  'audio-wave-overlay': 2.4,
  // media (4)
  'media-stage': 3.6,
  'media-crash-zoom': 3.8,
  'media-grid-hero': 4.4,
  'media-live-bento': 4.6,
};

function inferSlotPlacement(
  componentId: string,
  layout: Storyboard['segments'][number]['speakerLayout'],
  variant?: string,
  speakerFocusX = 0.5,
  explicitPlacement?: BRollClip['slotPlacement'],
  cameraMove?: Storyboard['segments'][number]['cameraMove'],
): BRollClip['slotPlacement'] {
  if (explicitPlacement) {
    return explicitPlacement;
  }
  if (layout === 'cutaway-full-broll') {
    return 'fullscreen';
  }
  if ((layout === 'full-center' || layout === 'full-punch-in') && cameraMove === 'push-pan-left') {
    return 'overlay-right';
  }
  if ((layout === 'full-center' || layout === 'full-punch-in') && cameraMove === 'push-pan-right') {
    return 'overlay-left';
  }
  if (componentId === 'lower-third') {
    return 'overlay-bottom';
  }
  if (
    (componentId === 'beat-stack' ||
      componentId === 'clean-heading' ||
      componentId === 'alert-banner' ||
      componentId === 'chat-thread' ||
      componentId === 'social-card' ||
      componentId === 'annotation-cue' ||
      componentId === 'icon-pop' ||
      componentId === 'countdown-cue' ||
      componentId === 'danmu-praise' ||
      componentId === 'word-slot-cycle' ||
      componentId === 'kinetic-phrase' ||
      componentId === 'slider-pill' ||
      componentId === 'audio-wave-overlay' ||
      componentId === 'archive-stamp' ||
      componentId === 'metric-sparkline' ||
      componentId === 'platform-cta' ||
      componentId === 'creator-follow-card' ||
      componentId === 'logo-reveal' ||
      componentId === 'brace-expand' ||
      componentId === 'avatar-slot-cycle' ||
      componentId === 'true-focus') &&
    (layout === 'full-center' || layout === 'full-punch-in')
  ) {
    return speakerFocusX <= 0.44 ? 'overlay-right' : 'overlay-left';
  }
  if (componentId === 'keyword-callout' && (layout === 'full-center' || layout === 'full-punch-in')) {
    if (speakerFocusX >= 0.56) return 'overlay-left';
    if (speakerFocusX <= 0.44) return 'overlay-right';
    return 'overlay-top';
  }
  return 'primary';
}

function isFullScreenLayout(
  layout?: Storyboard['segments'][number]['speakerLayout'],
): boolean {
  return layout === 'full-center' || layout === 'full-punch-in';
}

function isPipCanvasLayout(
  layout?: Storyboard['segments'][number]['speakerLayout'],
): boolean {
  return (
    layout === 'pip-canvas' ||
    layout === 'pip-canvas-right' ||
    layout === 'pip-rect-right' ||
    layout === 'pip-rect-left'
  );
}

function inferSlotMotionEffects(
  seg: Storyboard['segments'][number],
  prevSeg: Storyboard['segments'][number] | undefined,
  nextSeg: Storyboard['segments'][number] | undefined,
  slotPlacement: BRollClip['slotPlacement'],
): { enterEffect: SlotMotionEffect; exitEffect: SlotMotionEffect } {
  let enterEffect: SlotMotionEffect = 'wipe-up';
  let exitEffect: SlotMotionEffect = 'wipe-up';

  if (slotPlacement === 'world-backdrop') {
    enterEffect = 'none';
    exitEffect = 'none';
  } else if (slotPlacement === 'fullscreen' || slotPlacement === 'behind-speaker') {
    enterEffect = slotPlacement === 'behind-speaker' ? 'zoom-through' : 'none';
    exitEffect =
      slotPlacement === 'behind-speaker'
        ? 'zoom-through'
        : nextSeg?.transitionIn === 'chapter-wipe'
          ? 'curtain-up'
          : 'wipe-up';
  } else if (slotPlacement === 'primary') {
    if (seg.speakerLayout === 'split-secondary' || seg.speakerLayout === 'side-feather-right') {
      enterEffect = 'push-from-left';
      exitEffect = seg.speakerLayout === 'side-feather-right' ? 'slide-left-out' : 'wipe-left';
    } else if (seg.speakerLayout === 'split-primary' || seg.speakerLayout === 'side-feather-left') {
      enterEffect = 'push-from-right';
      exitEffect = seg.speakerLayout === 'side-feather-left' ? 'slide-right-out' : 'wipe-right';
    } else if (seg.speakerLayout === 'pip-corner') {
      enterEffect = 'drop-from-top';
      exitEffect =
        nextSeg?.transitionIn === 'reframe-slide' && isFullScreenLayout(nextSeg.speakerLayout)
          ? 'none'
          : 'wipe-up';
    } else if (seg.speakerLayout === 'center-wings') {
      enterEffect = 'push-from-left';
      exitEffect = 'slide-left-out';
    } else if (isPipCanvasLayout(seg.speakerLayout)) {
      if (isPipCanvasLayout(prevSeg?.speakerLayout) && prevSeg?.bRoll.mode !== 'none') {
        enterEffect = 'carousel-left';
      } else if (!prevSeg) {
        enterEffect = 'none';
      } else if (isFullScreenLayout(prevSeg.speakerLayout)) {
        enterEffect = 'page-peel';
      } else {
        enterEffect = 'zoom-through';
      }

      if (isPipCanvasLayout(nextSeg?.speakerLayout) && nextSeg?.bRoll.mode !== 'none') {
        exitEffect = 'carousel-left';
      } else if (nextSeg?.transitionIn === 'reframe-slide' && isFullScreenLayout(nextSeg.speakerLayout)) {
        exitEffect = 'none';
      } else {
        exitEffect = 'wipe-up';
      }
    }
  } else if (slotPlacement === 'sidecar') {
    const isLeftSidecar = seg.speakerLayout === 'pip-rect-left';
    enterEffect = isLeftSidecar ? 'slide-left-in' : 'slide-right-in';
    exitEffect = isLeftSidecar ? 'slide-left-out' : 'slide-right-out';
  } else if (slotPlacement === 'overlay-left' || slotPlacement === 'column-left' || slotPlacement === 'window-left') {
    enterEffect = 'slide-left-in';
    exitEffect = 'slide-left-out';
  } else if (slotPlacement === 'overlay-right' || slotPlacement === 'column-right' || slotPlacement === 'window-right') {
    enterEffect = 'slide-right-in';
    exitEffect = 'slide-right-out';
  } else if (slotPlacement === 'overlay-center') {
    enterEffect = 'zoom-through';
    exitEffect = 'pullback-cool';
  } else if (slotPlacement === 'overlay-bottom-center') {
    enterEffect = 'wipe-up';
    exitEffect = 'pullback-cool';
  }

  return {
    enterEffect: seg.bRoll.enterEffect ?? enterEffect,
    exitEffect: seg.bRoll.exitEffect ?? exitEffect,
  };
}

function applyCueLead(
  props: Record<string, unknown>,
  cueLeadSec: number | undefined,
  animateDurSec: number,
): Record<string, unknown> {
  if (!cueLeadSec || cueLeadSec <= 0 || !Array.isArray(props.cues)) {
    return props;
  }
  const rawCues = props.cues as unknown[];
  if (!rawCues.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    return props;
  }
  const maxAllowed = Math.max(0.08, animateDurSec - 0.08);
  const shifted: number[] = [];
  for (let i = 0; i < rawCues.length; i += 1) {
    const raw = rawCues[i] as number;
    const minVal = i === 0 ? 0.02 : shifted[i - 1]! + 0.04;
    const candidate = Math.max(minVal, raw - cueLeadSec);
    shifted.push(Number(Math.min(maxAllowed, candidate).toFixed(3)));
  }
  // Guard against clamping breaking strict monotonicity on ultra-short clips
  for (let i = 1; i < shifted.length; i += 1) {
    if (shifted[i]! <= shifted[i - 1]!) {
      return props;
    }
  }
  return { ...props, cues: shifted };
}

export function compileStoryboardToTimeline(params: {
  project: ProjectConfig;
  storyboard: Storyboard;
  transcript: TranscriptFile;
  projectDir?: string;
  termDictionary?: TermDictionary;
  sfxLibDir?: string;
}): Timeline {
  const { project, storyboard, transcript, projectDir, termDictionary, sfxLibDir } = params;
  const resolvedDict = termDictionary ?? loadTermDictionary(projectDir);
  const dims = CANVAS_DIMENSIONS[storyboard.aspectRatio];

  const aRollSegments: ARollCameraSegment[] = storyboard.segments.map((seg) => {
    const inferredScrim =
      seg.scrim ??
      (isFullScreenLayout(seg.speakerLayout) && seg.cameraMove === 'push-pan-left'
        ? 'right'
        : isFullScreenLayout(seg.speakerLayout) && seg.cameraMove === 'push-pan-right'
          ? 'left'
          : undefined);
    // Collect optional intra-segment chromeCues from bRoll.sequence[] for zero-flicker header/subTab refresh
    const chromeCues: ChromeCue[] = [];
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      for (const act of seg.bRoll.sequence) {
        if (act.sectionHeader || act.subTabs) {
          chromeCues.push({
            atSec: Number((seg.startSec + act.startOffsetSec).toFixed(3)),
            ...(act.sectionHeader ? { sectionHeader: act.sectionHeader } : {}),
            ...(act.subTabs ? { subTabs: act.subTabs } : {}),
          });
        }
      }
      chromeCues.sort((a, b) => a.atSec - b.atSec);
    }
    return {
      segmentId: seg.id,
      startSec: seg.startSec,
      endSec: seg.endSec,
      layout: seg.speakerLayout,
      cameraMove: seg.cameraMove,
      ...(seg.cameraBeats && seg.cameraBeats.length > 0 ? { cameraBeats: seg.cameraBeats } : {}),
      transitionIn: seg.transitionIn,
      ...(seg.chapter ? { chapter: seg.chapter } : {}),
      ...(seg.subTabs ? { subTabs: seg.subTabs } : {}),
      ...(inferredScrim ? { scrim: inferredScrim } : {}),
      ...(seg.scrimStrength ? { scrimStrength: seg.scrimStrength } : {}),
      ...(seg.accentOverride ? { accentOverride: seg.accentOverride } : {}),
      ...(seg.themeOverride ? { themeOverride: seg.themeOverride } : {}),
      ...(seg.backdropMedia ? { backdropMedia: seg.backdropMedia } : {}),
      ...(seg.sectionHeader ? { sectionHeader: seg.sectionHeader } : {}),
      ...(chromeCues.length > 0 ? { chromeCues } : {}),
    };
  });

  const prosodyPeaks = resolveTranscriptProsody(projectDir, transcript)?.emphasisPeaks ?? [];
  const snapStartToProsody = (rawStartSec: number, maxEndSec: number, enabled?: boolean): number => {
    if (!enabled || prosodyPeaks.length === 0) return rawStartSec;
    let bestPeakSec: number | null = null;
    let bestDist = 0.26;
    for (const peak of prosodyPeaks) {
      const d = Math.abs(peak.atSec - rawStartSec);
      if (d <= bestDist) {
        bestDist = d;
        bestPeakSec = peak.atSec;
      }
    }
    if (bestPeakSec === null) return rawStartSec;
    return Number(Math.max(0, Math.min(maxEndSec - 0.45, bestPeakSec)).toFixed(3));
  };

  const bRollTrack: BRollClip[] = [];
  const annotationTrack: StageAnnotationClip[] = [];
  const PAIRED_SHARED_MODES = new Set(['zoom-into-target', 'flip-to-next', 'extract-box', 'swap']);
  const pairedIncomingBySegment = new Map<string, SharedTransition>();
  const hasPrimaryActs = (s: Storyboard['segments'][number] | undefined): boolean =>
    Boolean(s && (s.bRoll.mode !== 'none' || (Array.isArray(s.bRoll.sequence) && s.bRoll.sequence.length > 0)));

  for (let i = 0; i < storyboard.segments.length; i += 1) {
    const seg = storyboard.segments[i]!;
    const prevSeg = i > 0 ? storyboard.segments[i - 1] : undefined;
    const nextSeg = i < storyboard.segments.length - 1 ? storyboard.segments[i + 1] : undefined;

    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      // Intra-segment sequential primary slot queue (strictly non-overlapping -> spatial uniqueness guaranteed)
      const seq = seg.bRoll.sequence;
      let pendingIntraIn: SharedTransition | undefined = pairedIncomingBySegment.get(seg.id);

      for (let k = 0; k < seq.length; k += 1) {
        const act = seq[k]!;
        const isFirstAct = k === 0;
        const isLastAct = k === seq.length - 1;
        const compId = act.componentId;
        if (!compId) {
          throw new Error(`分镜 ${seg.id}.sequence[${k}] 的 mode=${act.mode} 但缺少 componentId`);
        }

        const actStartSec = Number(Math.min(seg.endSec - 0.3, seg.startSec + act.startOffsetSec).toFixed(3));
        const rawEnd =
          typeof act.endOffsetSec === 'number'
            ? seg.startSec + act.endOffsetSec
            : !isLastAct
              ? seg.startSec + seq[k + 1]!.startOffsetSec
              : seg.endSec;
        const actEndSec = Number(Math.min(storyboard.durationSec, Math.max(actStartSec + 0.3, rawEnd)).toFixed(3));
        const actSpanDur = Math.max(0.3, actEndSec - actStartSec);

        const ownShared = act.sharedTransition;
        const ownIsEnter = Boolean(ownShared && (ownShared.mode === 'expand-from' || ownShared.role === 'enter'));
        const autoSharedIn = pendingIntraIn && !ownIsEnter ? pendingIntraIn : undefined;
        pendingIntraIn = undefined;

        const isPairedExit = Boolean(
          ownShared && PAIRED_SHARED_MODES.has(ownShared.mode) && ownShared.role !== 'enter',
        );
        const normalizedSharedOut: SharedTransition | undefined = ownShared
          ? isPairedExit
            ? { ...ownShared, role: 'exit' }
            : ownShared
          : undefined;

        if (isPairedExit && ownShared) {
          if (!isLastAct) {
            pendingIntraIn = { ...ownShared, role: 'enter' };
          } else if (nextSeg && hasPrimaryActs(nextSeg)) {
            pairedIncomingBySegment.set(nextSeg.id, { ...ownShared, role: 'enter' });
          }
        }

        const fallbackDur = DEFAULT_COMPONENT_DURS[compId] ?? Math.min(actSpanDur, 2.5);
        const animateDurSec = Math.min(
          actSpanDur,
          act.durSec ?? Math.min(fallbackDur, Math.max(0.8, actSpanDur - 0.2)),
        );
        const slotPlacement = inferSlotPlacement(
          compId,
          seg.speakerLayout,
          act.variant,
          project.speakerFocus.x,
          act.slotPlacement ?? seg.bRoll.slotPlacement,
          seg.cameraMove,
        );
        const effects = inferSlotMotionEffects(
          seg,
          isFirstAct ? prevSeg : undefined,
          isLastAct ? nextSeg : undefined,
          slotPlacement,
        );
        const resolvedEnterEffect: SlotMotionEffect =
          act.enterEffect ?? (autoSharedIn || ownIsEnter ? 'none' : effects.enterEffect);
        const resolvedExitEffect: SlotMotionEffect =
          act.exitEffect ?? (isPairedExit || ownShared?.mode === 'demote-backdrop' || ownShared?.mode === 'dock' || ownShared?.mode === 'absorb' ? 'none' : effects.exitEffect);
        const rawId = act.id ?? `${seg.id}-seq${k + 1}-${compId}`;

        const actStageDim = act.stageDim ? act.stageDim : undefined;
        bRollTrack.push({
          id: rawId.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
          segmentId: seg.id,
          role: 'primary',
          mode: act.mode,
          componentId: compId,
          variant: act.variant,
          startSec: actStartSec,
          endSec: actEndSec,
          animateDurSec: Number(animateDurSec.toFixed(3)),
          slotPlacement,
          props: applyCueLead(act.props ?? {}, act.cueLeadSec, animateDurSec),
          enterEffect: resolvedEnterEffect,
          exitEffect: resolvedExitEffect,
          ...(normalizedSharedOut ? { sharedTransition: normalizedSharedOut } : {}),
          ...(autoSharedIn ? { sharedTransitionIn: autoSharedIn } : {}),
          ...(actStageDim ? { stageDim: actStageDim } : {}),
          exitFadeSec: Math.min(0.24, actSpanDur * 0.15),
          ...(act.typeScale ? { typeScale: act.typeScale } : {}),
        });
      }
    } else if (seg.bRoll.mode !== 'none') {
      const compId = seg.bRoll.componentId;
      if (!compId) {
        throw new Error(`分镜 ${seg.id} 的 bRoll.mode=${seg.bRoll.mode} 但缺少 componentId`);
      }

      const clipEndSec = Math.min(storyboard.durationSec, seg.endSec);
      const pendingSharedIn = pairedIncomingBySegment.get(seg.id);
      const ownShared = seg.bRoll.sharedTransition;
      const ownIsEnter = Boolean(ownShared && (ownShared.mode === 'expand-from' || ownShared.role === 'enter'));
      const autoSharedIn = pendingSharedIn && !ownIsEnter ? pendingSharedIn : undefined;
      // Keep incoming paired match-cut frame-locked to the exact segment cut boundary
      const clipStartSec = autoSharedIn
        ? seg.startSec
        : snapStartToProsody(seg.startSec, clipEndSec, seg.bRoll.snapToBeat);
      const isPairedExit = Boolean(
        ownShared && PAIRED_SHARED_MODES.has(ownShared.mode) && ownShared.role !== 'enter',
      );
      const normalizedSharedOut: SharedTransition | undefined = ownShared
        ? isPairedExit
          ? { ...ownShared, role: 'exit' }
          : ownShared
        : undefined;
      if (isPairedExit && ownShared && nextSeg && hasPrimaryActs(nextSeg)) {
        pairedIncomingBySegment.set(nextSeg.id, {
          ...ownShared,
          role: 'enter',
        });
      }
      const clipSpanDur = Math.max(0.5, clipEndSec - clipStartSec);
      const fallbackDur = DEFAULT_COMPONENT_DURS[compId] ?? Math.min(clipSpanDur, 2.5);
      const animateDurSec = Math.min(
        clipSpanDur,
        seg.bRoll.durSec ?? Math.min(fallbackDur, Math.max(1.2, clipSpanDur - 0.3)),
      );
      const slotPlacement = inferSlotPlacement(
        compId,
        seg.speakerLayout,
        seg.bRoll.variant,
        project.speakerFocus.x,
        seg.bRoll.slotPlacement,
        seg.cameraMove,
      );
      const effects = inferSlotMotionEffects(seg, prevSeg, nextSeg, slotPlacement);
      const resolvedEnterEffect: SlotMotionEffect =
        seg.bRoll.enterEffect ?? (autoSharedIn || ownIsEnter ? 'none' : effects.enterEffect);
      const resolvedExitEffect: SlotMotionEffect =
        seg.bRoll.exitEffect ?? (isPairedExit || ownShared?.mode === 'demote-backdrop' || ownShared?.mode === 'dock' || ownShared?.mode === 'absorb' ? 'none' : effects.exitEffect);

      const segStageDim = seg.bRoll.stageDim ? seg.bRoll.stageDim : undefined;
      bRollTrack.push({
        id: `${seg.id}-${compId}`.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
        segmentId: seg.id,
        role: 'primary',
        mode: seg.bRoll.mode,
        componentId: compId,
        variant: seg.bRoll.variant,
        startSec: clipStartSec,
        endSec: clipEndSec,
        animateDurSec: Number(animateDurSec.toFixed(3)),
        slotPlacement,
        props: applyCueLead(seg.bRoll.props ?? {}, seg.bRoll.cueLeadSec, animateDurSec),
        enterEffect: resolvedEnterEffect,
        exitEffect: resolvedExitEffect,
        ...(normalizedSharedOut ? { sharedTransition: normalizedSharedOut } : {}),
        ...(autoSharedIn ? { sharedTransitionIn: autoSharedIn } : {}),
        ...(segStageDim ? { stageDim: segStageDim } : {}),
        exitFadeSec: Math.min(0.28, clipSpanDur * 0.15),
        ...(seg.bRoll.typeScale ? { typeScale: seg.bRoll.typeScale } : {}),
      });
    }

    // Composable multi-layer overlays (`bRoll.overlays[]`, now supporting endOffsetSec + absorb into primary slot)
    if (Array.isArray(seg.bRoll.overlays) && seg.bRoll.overlays.length > 0) {
      seg.bRoll.overlays.forEach((ov, ovIdx) => {
        const ovStart = Number(
          Math.min(Math.max(seg.startSec, seg.endSec - 0.4), seg.startSec + (ov.startOffsetSec ?? 0)).toFixed(3),
        );
        const ovEnd = Number(
          (typeof ov.endOffsetSec === 'number'
            ? Math.min(seg.endSec, Math.max(ovStart + 0.3, seg.startSec + ov.endOffsetSec))
            : seg.endSec
          ).toFixed(3),
        );
        const ovSpan = Math.max(0.3, ovEnd - ovStart);
        const fallbackDur = DEFAULT_COMPONENT_DURS[ov.componentId] ?? 2.0;
        const animateDurSec = Math.min(ovSpan, ov.durSec ?? Math.min(fallbackDur, ovSpan));
        const ovPlacement =
          ov.slotPlacement ??
          (ov.componentId === 'clean-heading'
            ? 'overlay-top'
            : inferSlotPlacement(
                ov.componentId,
                seg.speakerLayout,
                ov.variant,
                project.speakerFocus.x,
                undefined,
                seg.cameraMove,
              ));
        const isLeftSide = ovPlacement === 'column-left' || ovPlacement === 'window-left';
        const isRightSide = ovPlacement === 'column-right' || ovPlacement === 'window-right';
        const defaultEnter: SlotMotionEffect =
          isLeftSide
            ? 'slide-left-in'
            : isRightSide
              ? 'slide-right-in'
              : ovPlacement === 'overlay-left'
                ? 'slide-left-in'
                : ovPlacement === 'overlay-right'
                  ? 'slide-right-in'
                  : ovPlacement === 'sidecar'
                    ? seg.speakerLayout === 'pip-rect-left'
                      ? 'slide-left-in'
                      : 'slide-right-in'
                    : ovPlacement === 'behind-speaker' || ovPlacement === 'overlay-center'
                      ? 'zoom-through'
                      : 'wipe-up';
        const defaultExit: SlotMotionEffect =
          isLeftSide
            ? 'slide-left-out'
            : isRightSide
              ? 'slide-right-out'
              : ovPlacement === 'overlay-left'
                ? 'slide-left-out'
                : ovPlacement === 'overlay-right'
                  ? 'slide-right-out'
                  : ovPlacement === 'sidecar'
                    ? seg.speakerLayout === 'pip-rect-left'
                      ? 'slide-left-out'
                      : 'slide-right-out'
                    : ovPlacement === 'behind-speaker'
                      ? 'zoom-through'
                      : ovPlacement === 'overlay-center' || ovPlacement === 'overlay-bottom-center'
                        ? 'pullback-cool'
                        : 'wipe-up';
        const rawId = ov.id ?? `${seg.id}-ov${ovIdx + 1}-${ov.componentId}`;
        const ovShared = ov.sharedTransition;
        const ovStageDim = ov.stageDim ? ov.stageDim : undefined;
        const absorbToPrimary = Boolean(ovShared?.mode === 'absorb' && !ovShared.targetRect);
        bRollTrack.push({
          id: rawId.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
          segmentId: seg.id,
          role: 'overlay',
          mode: ov.mode ?? 'library',
          componentId: ov.componentId,
          variant: ov.variant,
          startSec: ovStart,
          endSec: ovEnd,
          animateDurSec: Number(animateDurSec.toFixed(3)),
          slotPlacement: ovPlacement,
          props: ov.props ?? {},
          enterEffect: ov.enterEffect ?? (ovShared?.mode === 'expand-from' ? 'none' : defaultEnter),
          exitEffect: ov.exitEffect ?? (ovShared && ovShared.mode !== 'expand-from' ? 'none' : defaultExit),
          ...(ovShared ? { sharedTransition: ovShared } : {}),
          ...(ovStageDim ? { stageDim: ovStageDim } : {}),
          ...(absorbToPrimary ? { absorbToPrimary: true } : {}),
          exitFadeSec: Math.min(0.24, ovSpan * 0.15),
          ...(ov.typeScale ? { typeScale: ov.typeScale } : {}),
        });
      });
    }

    // Zero-code stage annotations (`bRoll.annotations`: cursor + curved-arrow / sticky callouts)
    if (
      seg.bRoll.annotations &&
      (seg.bRoll.annotations.cursor ||
        (Array.isArray(seg.bRoll.annotations.callouts) && seg.bRoll.annotations.callouts.length > 0))
    ) {
      annotationTrack.push({
        id: `${seg.id}-ann`,
        segmentId: seg.id,
        startSec: seg.startSec,
        endSec: seg.endSec,
        ...(seg.bRoll.annotations.cursor ? { cursor: seg.bRoll.annotations.cursor } : {}),
        ...(seg.bRoll.annotations.callouts ? { callouts: seg.bRoll.annotations.callouts } : {}),
      });
    }
  }

  const subtitleTrack = buildSubtitleTrack({
    cues: transcript.cues,
    aspectRatio: storyboard.aspectRatio,
    aRollSegments,
    bRollClips: bRollTrack,
    storyboardSegments: storyboard.segments,
    termDictionary: resolvedDict,
  });

  let audioTrack: AudioClip[] = [];
  let audioMix: AudioMixConfig | undefined;

  if (storyboard.audio && storyboard.audio.enabled !== false) {
    const seed = storyboard.audio.seed ?? 7;
    const sfxGain = storyboard.audio.sfxGain ?? 0.55;
    audioMix = {
      seed,
      sfxGain,
      ...(storyboard.audio.bgm ? { bgm: storyboard.audio.bgm } : {}),
    };

    const rawCues = [
      ...(storyboard.audio.autoFromStoryboard ? deriveStructuralSfxCues(storyboard) : []),
      ...(storyboard.audio.cues ?? []),
    ];

    if (rawCues.length > 0 && sfxLibDir) {
      const sfxIndex = loadSfxIndex(sfxLibDir);
      if (sfxIndex) {
        audioTrack = planSfxCues(rawCues, sfxIndex, { seed, gain: sfxGain });
      }
    }
  }

  const resolvedThemeId = storyboard.themeId ?? project.themeId;
  const resolvedSubtitleStyle =
    storyboard.subtitleStyle ??
    project.subtitleStyle ??
    (resolvedThemeId === 'warm-cream'
      ? 'soft-paper'
      : resolvedThemeId === 'studio-obsidian' ||
          resolvedThemeId === 'matte-charcoal' ||
          resolvedThemeId === 'smoked-ember'
        ? 'cinema-clean'
        : 'dark-pill');
  const resolvedMascotSrc = project.mascotAsset
    ? project.mascotAsset.startsWith('assets/')
      ? project.mascotAsset
      : `assets/${project.mascotAsset.replace(/^\/+/, '')}`
    : undefined;
  const resolvedMatteSrc = project.aRollMattePath
    ? project.aRollMattePath.startsWith('assets/')
      ? project.aRollMattePath
      : `assets/${project.aRollMattePath.replace(/^\/+/, '')}`
    : undefined;

  const timeline: Timeline = {
    version: '1.0',
    projectId: project.projectId,
    title: storyboard.title,
    aspectRatio: storyboard.aspectRatio,
    width: dims.width,
    height: dims.height,
    fps: project.fps,
    durationSec: Number(Math.max(project.durationSec, storyboard.durationSec).toFixed(3)),
    themeId: resolvedThemeId,
    subtitleStyle: resolvedSubtitleStyle,
    ...(resolvedMascotSrc ? { mascotSrc: resolvedMascotSrc } : {}),
    motionEngine: project.motionEngine,
    filmTexture: project.filmTexture ?? true,
    ...(storyboard.stageChrome ? { stageChrome: storyboard.stageChrome } : {}),
    aRoll: {
      src: 'assets/a-roll.mp4',
      ...(resolvedMatteSrc ? { matteSrc: resolvedMatteSrc } : {}),
      speakerFocus: project.speakerFocus,
      segments: aRollSegments,
    },
    bRollTrack,
    ...(annotationTrack.length > 0 ? { annotationTrack } : {}),
    subtitleTrack,
    ...(transcript.words && transcript.words.length > 0
      ? { words: transcript.words }
      : transcript.wordsPath
        ? { wordsPath: transcript.wordsPath }
        : {}),
    audioTrack,
    ...(audioMix ? { audioMix } : {}),
  };

  return TimelineSchema.parse(timeline);
}
