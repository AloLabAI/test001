import {
  CANVAS_DIMENSIONS,
  TimelineSchema,
  type ARollCameraSegment,
  type AudioClip,
  type AudioMixConfig,
  type BRollClip,
  type ProjectConfig,
  type SceneCue,
  type SlotMotionEffect,
  type Storyboard,
  type Timeline,
  type TranscriptFile,
} from '@studio/schema';
import { buildSubtitleTrack } from './subtitles.ts';
import { loadTermDictionary, type TermDictionary } from './terms.ts';
import { loadSfxIndex } from './sfx-lib.ts';
import { deriveStructuralSfxCues, planSfxCues } from './sfx-plan.ts';

const DEFAULT_COMPONENT_DURS: Record<string, number> = {
  'number-roll': 2.4,
  'split-flap': 3.0,
  'stack-count': 4.0,
  'skeleton-fill': 4.8,
  'world-canvas': 13.87,
  'line-swap': 8.4,
  'title-card': 2.2,
  'clean-heading': 2.2,
  'keyword-callout': 1.8,
  'lower-third': 2.2,
  'comparison-split': 3.4,
  'beat-stack': 2.6,
  'cta-endcard': 2.8,
  'line-chart': 3.2,
  'donut-breakdown': 3.2,
  'myth-vs-fact': 3.0,
  'equation-card': 3.2,
  'chat-thread': 3.4,
  'alert-banner': 2.2,
  'chapter-toc': 3.0,
  'branch-tree': 3.4,
  'text-highlight': 3.0,
  'social-card': 2.8,
  'annotation-cue': 2.0,
  'icon-pop': 2.0,
  'layer-stack': 3.2,
  'io-pipeline': 3.4,
  'code-diff': 3.4,
  'countdown-cue': 3.0,
  'word-slot-cycle': 3.0,
  'title-demote': 3.4,
  'error-retype': 3.2,
  'danmu-praise': 3.0,
  'rack-focus-pair': 3.2,
  'media-frame': 2.5,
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
      componentId === 'word-slot-cycle') &&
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
  return layout === 'pip-canvas' || layout === 'pip-canvas-right';
}

function inferSlotMotionEffects(
  seg: Storyboard['segments'][number],
  prevSeg: Storyboard['segments'][number] | undefined,
  nextSeg: Storyboard['segments'][number] | undefined,
  slotPlacement: BRollClip['slotPlacement'],
): { enterEffect: SlotMotionEffect; exitEffect: SlotMotionEffect } {
  let enterEffect: SlotMotionEffect = 'wipe-up';
  let exitEffect: SlotMotionEffect = 'wipe-up';

  if (slotPlacement === 'fullscreen' || slotPlacement === 'behind-speaker') {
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
      exitEffect = seg.speakerLayout === 'side-feather-right' ? 'slide-left-out' : 'wipe-up';
    } else if (seg.speakerLayout === 'split-primary' || seg.speakerLayout === 'side-feather-left') {
      enterEffect = 'push-from-right';
      exitEffect = seg.speakerLayout === 'side-feather-left' ? 'slide-right-out' : 'wipe-up';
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
      if (
        isPipCanvasLayout(prevSeg?.speakerLayout) &&
        prevSeg?.bRoll.mode !== 'none' &&
        prevSeg?.bRoll.mode !== 'continue'
      ) {
        enterEffect = 'carousel-left';
      } else if (!prevSeg) {
        enterEffect = 'none';
      } else if (isFullScreenLayout(prevSeg.speakerLayout)) {
        enterEffect = 'page-peel';
      } else {
        enterEffect = 'zoom-through';
      }

      if (
        isPipCanvasLayout(nextSeg?.speakerLayout) &&
        nextSeg?.bRoll.mode !== 'none' &&
        nextSeg?.bRoll.mode !== 'continue'
      ) {
        exitEffect = 'carousel-left';
      } else if (nextSeg?.transitionIn === 'reframe-slide' && isFullScreenLayout(nextSeg.speakerLayout)) {
        exitEffect = 'none';
      } else {
        exitEffect = 'wipe-up';
      }
    }
  } else if (slotPlacement === 'overlay-left') {
    enterEffect = 'slide-left-in';
    exitEffect = 'slide-left-out';
  } else if (slotPlacement === 'overlay-right') {
    enterEffect = 'slide-right-in';
    exitEffect = 'slide-right-out';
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
    // Normalize deprecated cameraMove: 'reframe-slide' -> 'static' (reframe animation is driven by transitionIn)
    const normalizedCameraMove = seg.cameraMove === 'reframe-slide' ? 'static' : seg.cameraMove;
    const inferredScrim =
      seg.scrim ??
      (isFullScreenLayout(seg.speakerLayout) && normalizedCameraMove === 'push-pan-left'
        ? 'right'
        : isFullScreenLayout(seg.speakerLayout) && normalizedCameraMove === 'push-pan-right'
          ? 'left'
          : undefined);
    return {
      segmentId: seg.id,
      startSec: seg.startSec,
      endSec: seg.endSec,
      layout: seg.speakerLayout,
      cameraMove: normalizedCameraMove,
      transitionIn: seg.transitionIn,
      ...(seg.chapter ? { chapter: seg.chapter } : {}),
      ...(seg.subTabs ? { subTabs: seg.subTabs } : {}),
      ...(inferredScrim ? { scrim: inferredScrim } : {}),
    };
  });

  // Index segments by ID and group persistent-scene continuation cues (`mode === 'continue'`)
  const segmentById = new Map(storyboard.segments.map((s) => [s.id, s]));
  const continuationsByScene = new Map<string, Storyboard['segments'][number][]>();
  for (const seg of storyboard.segments) {
    if (seg.bRoll.mode === 'continue' && seg.bRoll.sceneRef) {
      const list = continuationsByScene.get(seg.bRoll.sceneRef) ?? [];
      list.push(seg);
      continuationsByScene.set(seg.bRoll.sceneRef, list);
    }
  }

  const prosodyPeaks = transcript.prosody?.emphasisPeaks ?? [];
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

  for (let i = 0; i < storyboard.segments.length; i += 1) {
    const seg = storyboard.segments[i]!;
    const prevSeg = i > 0 ? storyboard.segments[i - 1] : undefined;
    const segDur = Math.max(0.5, seg.endSec - seg.startSec);

    if (seg.bRoll.mode !== 'none' && seg.bRoll.mode !== 'continue') {
      const compId = seg.bRoll.mode === 'media-frame' ? 'media-frame' : seg.bRoll.componentId;
      if (!compId) {
        throw new Error(`分镜 ${seg.id} 的 bRoll.mode=${seg.bRoll.mode} 但缺少 componentId`);
      }

      const sceneId = seg.bRoll.sceneId;
      const contSegs = sceneId ? (continuationsByScene.get(sceneId) ?? []) : [];
      const spanTargetEnd = seg.bRoll.spanToSegmentId
        ? segmentById.get(seg.bRoll.spanToSegmentId)?.endSec
        : undefined;
      const contMaxEnd = contSegs.reduce((acc, s) => Math.max(acc, s.endSec), seg.endSec);
      const rawEndSec = Math.max(
        seg.endSec,
        seg.bRoll.spanEndSec ?? seg.endSec,
        spanTargetEnd ?? seg.endSec,
        contMaxEnd,
      );
      const clipEndSec = Math.min(storyboard.durationSec, rawEndSec);
      const clipStartSec = snapStartToProsody(seg.startSec, clipEndSec, seg.bRoll.snapToBeat);
      const afterSpanSeg = storyboard.segments.find((s) => s.startSec >= clipEndSec - 0.05);
      const clipSpanDur = Math.max(0.5, clipEndSec - clipStartSec);
      const fallbackDur = DEFAULT_COMPONENT_DURS[compId] ?? Math.min(clipSpanDur, 2.5);
      const animateDurSec = Math.min(
        clipSpanDur,
        seg.bRoll.durSec ?? (contSegs.length > 0 ? clipSpanDur : Math.min(fallbackDur, Math.max(1.2, clipSpanDur - 0.3))),
      );
      const slotPlacement = inferSlotPlacement(
        compId,
        seg.speakerLayout,
        seg.bRoll.variant,
        project.speakerFocus.x,
        seg.bRoll.slotPlacement,
        seg.cameraMove,
      );
      const effects = inferSlotMotionEffects(seg, prevSeg, afterSpanSeg, slotPlacement);

      // Assemble deterministic cross-segment sceneCues for persistent worlds
      const sceneCues: SceneCue[] = [];
      if (sceneId && (seg.bRoll.sceneState || seg.bRoll.sceneCamera || contSegs.length > 0)) {
        sceneCues.push({
          atSec: clipStartSec,
          segmentId: seg.id,
          ...(seg.bRoll.sceneState ? { state: seg.bRoll.sceneState } : { state: 'intro' }),
          label: seg.visualSubject,
          ...(seg.bRoll.sceneCamera ? { camera: seg.bRoll.sceneCamera } : {}),
          ...(seg.bRoll.sceneData ? { data: seg.bRoll.sceneData } : {}),
        });
        for (const cSeg of contSegs) {
          sceneCues.push({
            atSec: snapStartToProsody(cSeg.startSec, clipEndSec, cSeg.bRoll.snapToBeat),
            segmentId: cSeg.id,
            ...(cSeg.bRoll.sceneState ? { state: cSeg.bRoll.sceneState } : {}),
            label: cSeg.visualSubject,
            ...(cSeg.bRoll.sceneCamera ? { camera: cSeg.bRoll.sceneCamera } : {}),
            ...(cSeg.bRoll.sceneData ? { data: cSeg.bRoll.sceneData } : {}),
          });
        }
        sceneCues.sort((a, b) => a.atSec - b.atSec);
      }

      bRollTrack.push({
        id: `${seg.id}-${compId}`.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
        segmentId: seg.id,
        ...(sceneId ? { sceneId } : {}),
        mode: seg.bRoll.mode,
        componentId: compId,
        variant: seg.bRoll.variant,
        startSec: clipStartSec,
        endSec: clipEndSec,
        animateDurSec: Number(animateDurSec.toFixed(3)),
        slotPlacement,
        props: applyCueLead(seg.bRoll.props ?? {}, seg.bRoll.cueLeadSec, animateDurSec),
        ...(sceneCues.length > 0 ? { sceneCues } : {}),
        enterEffect: effects.enterEffect,
        exitEffect: effects.exitEffect,
        ...(seg.bRoll.sharedTransition ? { sharedTransition: seg.bRoll.sharedTransition } : {}),
        exitFadeSec: Math.min(0.28, clipSpanDur * 0.15),
      });
    }

    // Composable multi-layer overlays (`bRoll.overlays[]`)
    if (Array.isArray(seg.bRoll.overlays) && seg.bRoll.overlays.length > 0) {
      seg.bRoll.overlays.forEach((ov, ovIdx) => {
        const ovStart = Number(
          Math.min(Math.max(seg.startSec, seg.endSec - 0.4), seg.startSec + (ov.startOffsetSec ?? 0)).toFixed(3),
        );
        const ovSpan = Math.max(0.4, seg.endSec - ovStart);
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
        const defaultEnter: SlotMotionEffect =
          ovPlacement === 'overlay-left'
            ? 'slide-left-in'
            : ovPlacement === 'overlay-right'
              ? 'slide-right-in'
              : ovPlacement === 'behind-speaker'
                ? 'zoom-through'
                : 'wipe-up';
        const defaultExit: SlotMotionEffect =
          ovPlacement === 'overlay-left'
            ? 'slide-left-out'
            : ovPlacement === 'overlay-right'
              ? 'slide-right-out'
              : ovPlacement === 'behind-speaker'
                ? 'zoom-through'
                : 'wipe-up';
        const rawId = ov.id ?? `${seg.id}-ov${ovIdx + 1}-${ov.componentId}`;
        bRollTrack.push({
          id: rawId.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
          segmentId: seg.id,
          mode: ov.mode ?? 'library',
          componentId: ov.componentId,
          variant: ov.variant,
          startSec: ovStart,
          endSec: seg.endSec,
          animateDurSec: Number(animateDurSec.toFixed(3)),
          slotPlacement: ovPlacement,
          props: ov.props ?? {},
          enterEffect: ov.enterEffect ?? defaultEnter,
          exitEffect: ov.exitEffect ?? defaultExit,
          exitFadeSec: Math.min(0.24, ovSpan * 0.15),
        });
      });
    }

    if (seg.bRoll.secondaryOverlay) {
      const sec = seg.bRoll.secondaryOverlay;
      const fallbackDur = DEFAULT_COMPONENT_DURS[sec.componentId] ?? 2.2;
      const animateDurSec = Math.min(segDur, sec.durSec ?? Math.min(fallbackDur, segDur));
      const secPlacement =
        seg.speakerLayout === 'center-wings'
          ? 'overlay-right'
          : sec.componentId === 'clean-heading'
            ? 'overlay-top'
            : inferSlotPlacement(
                sec.componentId,
                seg.speakerLayout,
                sec.variant,
                project.speakerFocus.x,
                undefined,
                seg.cameraMove,
              );
      bRollTrack.push({
        id: `${seg.id}-sec-${sec.componentId}`.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
        segmentId: seg.id,
        mode: 'library',
        componentId: sec.componentId,
        variant: sec.variant,
        startSec: seg.startSec,
        endSec: seg.endSec,
        animateDurSec: Number(animateDurSec.toFixed(3)),
        slotPlacement: secPlacement,
        props: sec.props ?? {},
        enterEffect: seg.speakerLayout === 'center-wings' ? 'push-from-right' : 'wipe-up',
        exitEffect: seg.speakerLayout === 'center-wings' ? 'slide-right-out' : 'wipe-up',
        exitFadeSec: Math.min(0.25, segDur * 0.15),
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
    (resolvedThemeId === 'warm-cream' ? 'soft-paper' : 'dark-pill');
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
    subtitleTrack,
    audioTrack,
    ...(audioMix ? { audioMix } : {}),
  };

  return TimelineSchema.parse(timeline);
}
