/**
 * Segment-Level Hybrid Render Planner (Option C):
 * Partition a compiled Timeline into contiguous, frame-exact RenderPlanSlice[]
 * and automatically route each slice to the fastest zero-loss channel:
 *
 *  1. `ffmpeg-direct`: Pure full-screen A-roll (static or smooth push/pull/pan) with no B-roll
 *     clips/annotations — 0 Chrome A-roll decoding; only 1 ROI PNG per subtitle cue!
 *  2. `chrome-opaque`: Fullscreen B-roll cutaways with NO A-roll & NO B-roll `<video>` —
 *     fast warm-Chrome opaque JPEG capture with dirty-frame deduplication.
 *  3. `hybrid-composite`: Visible A-roll + HTML/CSS/SVG/Image B-roll (including PiP, split,
 *     side-feather, overlays, and pure-CSS reframe-slide!) — single-pass SVG transparent hole
 *     in warm Chrome (with dirty-frame dedup & ROI clip) composited over FFmpeg hardware A-roll.
 *  4. `hyperframes-fallback`: Exact time windows with real B-roll `<video>` (liveBento/spatialWall/
 *     media-frame video), backdrop video, 2.5D matteSrc, real backdrop-filter stageDim blur,
 *     crash-zoom-punch blur, or cross-dissolve — delegated cleanly to `hyperframes render --start --end`.
 *
 * Also computes deterministic content-addressed `sliceHash` per slice for `.render-cache/` reuse.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Timeline } from '@studio/schema';
import { buildCameraSchedule, type CompiledCameraKeyframe } from './aroll-camera.ts';
import { REFRAME_SLIDE_DUR_SEC } from './aroll-camera-math.ts';
import { loadChannelProfile } from './channel-brain.ts';
import { computeTimelineClipWindows, isFullScreenSpeakerLayout } from './clip-windows.ts';
import { isLikelyVideoPath, normalizeAssetRelKey } from './video-proxy.ts';

export type RenderSliceMode =
  | 'ffmpeg-direct'
  | 'chrome-opaque'
  | 'hybrid-composite'
  | 'hyperframes-fallback';

export interface RenderPlanSlice {
  index: number;
  mode: RenderSliceMode;
  reason: string;
  startFrame: number;
  endFrame: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  frameCount: number;
  segmentIds: string[];
  hasSubtitles: boolean;
  hasOverlays: boolean;
  /** Suggested tight-capture hint when only subtitles are active in an `ffmpeg-direct` slice */
  subtitleOnlyOverlay: boolean;
  /** True when the speaker A-roll box is visible inside this slice */
  aRollVisible: boolean;
  /** Present when segment uses `a-roll.mp4` itself as blurred+dimmed backdrop (handled in FFmpeg!) */
  aRollBackdrop?: {
    blurPx: number;
    dimOpacity: number;
    kenBurns: boolean;
  };
  /** Present when fullscreen A-roll has stageDim blur handled natively by FFmpeg fast-blur */
  stageDimBlurPx?: number;
  /** Content-addressed SHA-1 slice hash for `.render-cache/<sliceHash>.mp4` */
  sliceHash: string;
}

export interface RenderPlan {
  engineVersion: string;
  fps: number;
  width: number;
  height: number;
  durationSec: number;
  totalFrames: number;
  slices: RenderPlanSlice[];
  summary: Record<RenderSliceMode, { sliceCount: number; frameCount: number; durationSec: number }>;
}

export const HYBRID_RENDER_ENGINE_VERSION = 'hybrid-v4';

const DEFAULT_STUDIO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
);

export function collectGlobalRuntimeFingerprints(studioRoot: string): string[] {
  const candidates: string[] = [
    path.join(studioRoot, 'packages', 'themes', 'extra-themes.css'),
    path.join(studioRoot, 'ui-lib', 'skin', 'tokens.css'),
    path.join(studioRoot, 'ui-lib', 'skin', 'base.css'),
    path.join(studioRoot, 'ui-lib', 'kf.js'),
  ];

  // Include every top-level static runtime script/stylesheet (kf-timeline, aroll-camera-math, stage-runtime, etc.)
  const runtimeDir = path.join(studioRoot, 'packages', 'runtime');
  if (fs.existsSync(runtimeDir)) {
    const runtimeFiles = fs
      .readdirSync(runtimeDir, { withFileTypes: true })
      .filter((e) => e.isFile() && (e.name.endsWith('.js') || e.name.endsWith('.css')) && !e.name.startsWith('.'))
      .map((e) => path.join(runtimeDir, e.name))
      .sort();
    candidates.push(...runtimeFiles);
  }
  const slotEffectsDir = path.join(runtimeDir, 'slot-effects');
  if (fs.existsSync(slotEffectsDir)) {
    const slotEffectFiles = fs
      .readdirSync(slotEffectsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith('.js') && !e.name.startsWith('.'))
      .map((e) => path.join(slotEffectsDir, e.name))
      .sort();
    candidates.push(...slotEffectFiles);
  }

  // Include compiler modules whose code directly affects generated dist-hf/stage.js, styles.css, or FFmpeg camera filters
  const compilerEmitters = [
    'compile.ts',
    'aroll-camera.ts',
    'aroll-camera-math.ts',
    'clip-windows.ts',
    'runtime-bundles.ts',
    'runtime-scripts.ts',
    'slot-effects.ts',
    'slot-layout.ts',
    'stage-annotations.ts',
    'stage-css.ts',
    'type-scale.ts',
  ];
  for (const name of compilerEmitters) {
    const full = path.join(studioRoot, 'packages', 'compiler', 'src', name);
    if (fs.existsSync(full)) {
      candidates.push(full);
    }
  }

  return candidates.map((p) => fileFingerprint(p));
}

function collectSliceComponentFingerprints(
  studioRoot: string,
  clips: readonly Timeline['bRollTrack'][number][],
  hasAnns: boolean,
): string[] {
  const fps: string[] = [];
  const libIds = Array.from(
    new Set(clips.filter((c) => c.mode === 'library').map((c) => c.componentId)),
  ).sort();
  for (const id of libIds) {
    fps.push(fileFingerprint(path.join(studioRoot, 'ui-lib', 'components', `${id}.js`)));
    fps.push(fileFingerprint(path.join(studioRoot, 'ui-lib', 'components', `${id}.css`)));
  }
  const hasCustom = clips.some((c) => c.mode === 'custom');
  if (hasCustom || hasAnns) {
    const primDir = path.join(studioRoot, 'packages', 'runtime', 'primitives');
    if (fs.existsSync(primDir)) {
      const files = fs
        .readdirSync(primDir)
        .filter((f) => (f.endsWith('.js') || f.endsWith('.css')) && !f.startsWith('.'))
        .sort();
      for (const f of files) {
        if (!hasCustom && !f.startsWith('01')) continue;
        fps.push(fileFingerprint(path.join(primDir, f)));
      }
    }
  }
  return fps;
}

function fileFingerprint(absPath: string | null): string {
  if (!absPath || !fs.existsSync(absPath)) return 'missing';
  try {
    const st = fs.statSync(absPath);
    return `${path.resolve(absPath)}:${st.size}:${Math.floor(st.mtimeMs)}`;
  } catch {
    return 'err';
  }
}

function collectReferencedAssetPaths(
  projectDir: string,
  clips: readonly Timeline['bRollTrack'][number][],
  segments: readonly Timeline['aRoll']['segments'][number][],
  stageChrome: Timeline['stageChrome'],
  mascotSrc?: string,
): string[] {
  const found = new Set<string>();
  const addRel = (raw: unknown) => {
    if (typeof raw !== 'string' || !raw.trim() || /^https?:\/\//i.test(raw) || raw.startsWith('data:')) {
      return;
    }
    const clean = raw.trim().replace(/^\/+/, '');
    const candidates = [
      path.isAbsolute(raw.trim()) ? raw.trim() : path.resolve(projectDir, clean),
      path.join(projectDir, 'assets', path.basename(clean)),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        found.add(path.resolve(c));
        break;
      }
    }
  };

  if (mascotSrc) addRel(mascotSrc);
  if (stageChrome?.brandLogoSrc) addRel(stageChrome.brandLogoSrc);
  if (stageChrome?.brandLogoDarkSrc) addRel(stageChrome.brandLogoDarkSrc);
  for (const s of segments) {
    if (s.backdropMedia?.src) addRel(s.backdropMedia.src);
  }
  for (const c of clips) {
    if (c.mode === 'custom') {
      for (const ext of ['.js', '.css']) {
        const p = path.join(projectDir, 'custom-components', `${c.componentId}${ext}`);
        if (fs.existsSync(p)) found.add(path.resolve(p));
      }
    }
    const serialized = JSON.stringify(c.props ?? {});
    const matches = serialized.match(/(?:assets\/[^"\\]+|[^"\\]+\.(?:png|jpe?g|webp|svg|gif|mp4|webm|mov))/gi);
    if (matches) {
      for (const m of matches) addRel(m);
    }
  }
  return Array.from(found).sort();
}

export function buildRenderPlan(options: {
  timeline: Timeline;
  projectDir: string;
  studioRoot?: string;
  themeOverride?: string;
  typography?: unknown;
  aRollSourceAbs?: string;
  fpsOverride?: number;
  bitrate?: string;
}): RenderPlan {
  const { timeline, projectDir, themeOverride, aRollSourceAbs, bitrate = '10M' } = options;
  const studioRoot = options.studioRoot ?? DEFAULT_STUDIO_ROOT;
  const effectiveThemeId = themeOverride ?? timeline.themeId;
  const typographyForHash =
    options.typography !== undefined
      ? options.typography
      : loadChannelProfile(studioRoot).typography ?? null;
  const globalRuntimeFp = collectGlobalRuntimeFingerprints(studioRoot);
  const fps = options.fpsOverride ?? timeline.fps ?? 30;
  const totalFrames = Math.max(1, Math.round(timeline.durationSec * fps));
  const schedule: CompiledCameraKeyframe[] = buildCameraSchedule(timeline);
  const clipWindows = computeTimelineClipWindows(timeline, { themeOverride: effectiveThemeId });
  const annotations = timeline.annotationTrack ?? [];
  const hasMatteSandwich = Boolean(timeline.aRoll.matteSrc);
  const hasBrandBug = Boolean(
    timeline.stageChrome?.enabled !== false &&
      (timeline.stageChrome?.brandLogoSrc || timeline.stageChrome?.brandLogoDarkSrc),
  );

  // Collect exact integer frame boundaries for all state transitions
  const boundaryFrames = new Set<number>([0, totalFrames]);
  const addSec = (sec: number) => {
    const f = Math.max(0, Math.min(totalFrames, Math.round(sec * fps)));
    boundaryFrames.add(f);
  };

  for (let i = 0; i < timeline.aRoll.segments.length; i += 1) {
    const seg = timeline.aRoll.segments[i]!;
    addSec(seg.startSec);
    addSec(seg.endSec);
    if (i > 0 && seg.transitionIn === 'reframe-slide') {
      addSec(Math.min(seg.endSec, seg.startSec + REFRAME_SLIDE_DUR_SEC));
    }
    if (i > 0 && seg.transitionIn === 'cross-dissolve') {
      addSec(Math.min(seg.endSec, seg.startSec + 0.32));
    }
    if (seg.cameraMove === 'crash-zoom-punch') {
      addSec(Math.min(seg.endSec, seg.startSec + 0.4));
    }
    if (Array.isArray(seg.cameraBeats)) {
      for (const beat of seg.cameraBeats) {
        addSec(seg.startSec + beat.atSec);
        if (beat.move === 'crash-zoom-punch') {
          addSec(Math.min(seg.endSec, seg.startSec + beat.atSec + 0.4));
        }
      }
    }
  }

  for (const cw of clipWindows) {
    if (cw.hasVideo || cw.hasBlurStageDim) {
      addSec(cw.effectiveStartSec);
      addSec(cw.effectiveEndSec);
    }
  }

  const sortedFrames = Array.from(boundaryFrames).sort((a, b) => a - b);

  interface RawSlice {
    startFrame: number;
    endFrame: number;
    mode: RenderSliceMode;
    reason: string;
    segmentIds: string[];
    hasSubtitles: boolean;
    hasOverlays: boolean;
    subtitleOnlyOverlay: boolean;
    aRollVisible: boolean;
    aRollBackdrop?: { blurPx: number; dimOpacity: number; kenBurns: boolean };
    stageDimBlurPx?: number;
    canMergeKey: string;
  }

  const rawSlices: RawSlice[] = [];
  const EPS = 0.002;

  for (let i = 0; i < sortedFrames.length - 1; i += 1) {
    const sf = sortedFrames[i]!;
    const ef = sortedFrames[i + 1]!;
    if (ef <= sf) continue;

    const s0 = sf / fps;
    const s1 = ef / fps;
    const mid = (s0 + s1) * 0.5;

    // Active A-roll camera segment(s)
    const activeSegs = timeline.aRoll.segments.filter((seg) => seg.endSec > s0 + EPS && seg.startSec < s1 - EPS);
    const primarySeg =
      activeSegs.find((seg) => mid >= seg.startSec && mid < seg.endSec) ??
      activeSegs[0] ??
      timeline.aRoll.segments[0];
    const primarySegIdx = primarySeg
      ? timeline.aRoll.segments.findIndex((s) => s.segmentId === primarySeg.segmentId)
      : 0;
    const prevSeg = primarySegIdx > 0 ? timeline.aRoll.segments[primarySegIdx - 1] : null;
    const primarySched = primarySeg
      ? schedule.find((s) => s.segmentId === primarySeg.segmentId)
      : schedule[0];

    const activeClips = clipWindows.filter(
      (cw) => cw.effectiveEndSec > s0 + EPS && cw.effectiveStartSec < s1 - EPS,
    );
    const activeAnns = annotations.filter((a) => a.endSec > s0 + EPS && a.startSec < s1 - EPS);
    const activeSubs = timeline.subtitleTrack.filter((sub) => sub.endSec > s0 + EPS && sub.startSec < s1 - EPS);

    const aRollVisible = Boolean(primarySched?.rect.visible);
    const crossDissolveEndFrame =
      primarySeg && primarySegIdx > 0 && primarySeg.transitionIn === 'cross-dissolve'
        ? Math.min(totalFrames, Math.round(Math.min(primarySeg.endSec, primarySeg.startSec + 0.32) * fps))
        : -1;
    const isCrossDissolveWindow = crossDissolveEndFrame > 0 && sf < crossDissolveEndFrame;
    const hasCrossDissolveARoll = Boolean(
      isCrossDissolveWindow &&
        primarySeg &&
        prevSeg &&
        (schedule[primarySegIdx - 1]?.rect.visible ?? true) !== aRollVisible,
    );
    const hasCrashZoomBlur = Boolean(
      primarySeg &&
        ((primarySeg.cameraMove === 'crash-zoom-punch' && s0 < primarySeg.startSec + 0.42) ||
          (Array.isArray(primarySeg.cameraBeats) &&
            primarySeg.cameraBeats.some(
              (b) =>
                b.move === 'crash-zoom-punch' &&
                s1 > primarySeg.startSec + b.atSec - EPS &&
                s0 < primarySeg.startSec + b.atSec + 0.42,
            ))),
    );
    const aRollNormKey = normalizeAssetRelKey(timeline.aRoll.src);
    const aRollBaseName = path.basename(aRollNormKey).toLowerCase();
    const isSelfARollSrc = (rawSrc: string) => {
      const k = normalizeAssetRelKey(rawSrc);
      return k === aRollNormKey || path.basename(k).toLowerCase() === aRollBaseName;
    };

    const hasVideoClip = activeClips.some((cw) => cw.hasVideo);
    const activeSelfBackdropSeg = activeSegs.find(
      (seg) =>
        Boolean(seg.backdropMedia?.src) &&
        (seg.backdropMedia!.mediaType === 'video' || isLikelyVideoPath(seg.backdropMedia!.src)) &&
        isSelfARollSrc(seg.backdropMedia!.src),
    );
    const hasExternalBackdropVideo = activeSegs.some(
      (seg) =>
        Boolean(seg.backdropMedia?.src) &&
        (seg.backdropMedia!.mediaType === 'video' || isLikelyVideoPath(seg.backdropMedia!.src)) &&
        !isSelfARollSrc(seg.backdropMedia!.src),
    );
    const blurStageDimClip = activeClips.find((cw) => cw.hasBlurStageDim);
    const isFullscreenLayout = isFullScreenSpeakerLayout(primarySeg?.layout);
    const stageDimBlurVal = blurStageDimClip?.stageDimBlurPx ?? 0;
    // Fullscreen stageDim blur over A-roll is handled natively in FFmpeg!
    // Only non-fullscreen stageDim blur (e.g. dimming #layer-broll-back behind bright PiP avatar) needs fallback.
    const needsFallbackStageDimBlur = Boolean(aRollVisible && blurStageDimClip && !isFullscreenLayout);
    const ffStageDimBlurPx =
      aRollVisible && blurStageDimClip && isFullscreenLayout && stageDimBlurVal >= 0.15
        ? stageDimBlurVal
        : undefined;

    const aRollBackdrop = activeSelfBackdropSeg?.backdropMedia
      ? {
          blurPx: activeSelfBackdropSeg.backdropMedia.blurPx ?? 14,
          dimOpacity: activeSelfBackdropSeg.backdropMedia.dimOpacity ?? 0.68,
          kenBurns: activeSelfBackdropSeg.backdropMedia.kenBurns !== false,
        }
      : undefined;

    const hasAnyBackdropMedia = activeSegs.some((seg) => Boolean(seg.backdropMedia?.src));
    const hasCustomScrim =
      Boolean(primarySeg?.scrim && primarySeg.scrim !== 'none' && primarySeg.scrim !== 'auto');
    const hasTopChrome = Boolean(
      timeline.stageChrome?.enabled !== false &&
        (timeline.stageChrome ||
          primarySeg?.sectionHeader ||
          primarySeg?.subTabs ||
          (primarySeg?.chromeCues && primarySeg.chromeCues.length > 0)) &&
        primarySeg &&
        !isFullscreenLayout,
    );

    const reframeEndFrame =
      primarySeg && primarySegIdx > 0 && primarySeg.transitionIn === 'reframe-slide'
        ? Math.min(
            totalFrames,
            Math.round(Math.min(primarySeg.endSec, primarySeg.startSec + REFRAME_SLIDE_DUR_SEC) * fps),
          )
        : -1;
    const isReframeWindow = reframeEndFrame > 0 && sf < reframeEndFrame;

    let mode: RenderSliceMode;
    let reason: string;
    let subtitleOnlyOverlay = false;

    if (hasMatteSandwich && aRollVisible) {
      mode = 'hyperframes-fallback';
      reason = '2.5D matteSrc 景深三明治';
    } else if (hasVideoClip) {
      mode = 'hyperframes-fallback';
      reason = '含真实 B-roll 视频组件';
    } else if (hasExternalBackdropVideo) {
      mode = 'hyperframes-fallback';
      reason = '含外置视频背景层 backdropMedia';
    } else if (hasCrashZoomBlur && aRollVisible) {
      mode = 'hyperframes-fallback';
      reason = 'crash-zoom-punch 动感模糊窗';
    } else if (needsFallbackStageDimBlur) {
      mode = 'hyperframes-fallback';
      reason = '非全屏 stageDim 背景虚化窗';
    } else if (aRollBackdrop && aRollVisible && isReframeWindow) {
      mode = 'hyperframes-fallback';
      reason = '原片模糊底床 + reframe-slide 动态变形窗';
    } else if (!aRollVisible && !aRollBackdrop && !hasCrossDissolveARoll) {
      mode = 'chrome-opaque';
      reason = '全屏 B-roll 切页（无 A-roll，JPEG 快捕 + 脏帧去重）';
    } else if (
      aRollVisible &&
      isFullscreenLayout &&
      !isReframeWindow &&
      !hasCrossDissolveARoll &&
      !ffStageDimBlurPx &&
      activeClips.length === 0 &&
      activeAnns.length === 0 &&
      !hasAnyBackdropMedia &&
      !hasCustomScrim &&
      !hasTopChrome &&
      !hasBrandBug
    ) {
      mode = 'ffmpeg-direct';
      subtitleOnlyOverlay = activeSubs.length > 0;
      reason = subtitleOnlyOverlay
        ? '纯口播 + 字幕（FFmpeg 硬编 + 字幕静态 ROI）'
        : '纯口播零特效（FFmpeg 硬件直出）';
    } else {
      mode = 'hybrid-composite';
      reason = isReframeWindow
        ? 'reframe-slide 丝滑运镜（SVG 动态挖洞 + FFmpeg 动态缩放合成）'
        : hasCrossDissolveARoll
          ? 'cross-dissolve 叠化（SVG 渐变挖洞 + FFmpeg 硬编）'
          : ffStageDimBlurPx
            ? `聚焦压暗虚化（FFmpeg 快速模糊 ${ffStageDimBlurPx}px + 脏帧去重）`
            : aRollBackdrop
              ? `原片模糊底床（FFmpeg 快速模糊 ${aRollBackdrop.blurPx}px + 脏帧去重）`
              : `分层混合合成（${primarySeg?.layout ?? 'full-center'} + 脏帧去重 + FFmpeg 硬编）`;
    }

    const segKey = activeSegs.map((s) => s.segmentId).join(',');
    const canMergeKey = `${mode}|${segKey}|${isReframeWindow ? 'reframe' : isCrossDissolveWindow ? 'dissolve' : 'steady'}|${subtitleOnlyOverlay ? 'sub' : 'nosub'}|${ffStageDimBlurPx ?? 0}|${aRollBackdrop ? `${aRollBackdrop.blurPx}:${aRollBackdrop.dimOpacity}` : 'nobg'}|${aRollVisible ? 'av' : 'noav'}`;

    rawSlices.push({
      startFrame: sf,
      endFrame: ef,
      mode,
      reason,
      segmentIds: activeSegs.map((s) => s.segmentId),
      hasSubtitles: activeSubs.length > 0,
      hasOverlays:
        activeClips.length > 0 || activeAnns.length > 0 || hasTopChrome || hasCustomScrim || hasBrandBug,
      subtitleOnlyOverlay,
      aRollVisible,
      ...(aRollBackdrop ? { aRollBackdrop } : {}),
      ...(ffStageDimBlurPx ? { stageDimBlurPx: ffStageDimBlurPx } : {}),
      canMergeKey,
    });
  }

  // Coalesce adjacent compatible slices (preserves segment-level cache locality!)
  const merged: RawSlice[] = [];
  for (const rs of rawSlices) {
    const prev = merged[merged.length - 1];
    if (prev && prev.canMergeKey === rs.canMergeKey && prev.endFrame === rs.startFrame) {
      prev.endFrame = rs.endFrame;
      prev.hasSubtitles = prev.hasSubtitles || rs.hasSubtitles;
      prev.hasOverlays = prev.hasOverlays || rs.hasOverlays;
    } else {
      merged.push({ ...rs });
    }
  }

  const aRollMathFp = fileFingerprint(
    path.join(studioRoot, 'packages', 'runtime', 'aroll-camera-math.js'),
  );
  const aRollFp = fileFingerprint(aRollSourceAbs ?? null);
  const summary: RenderPlan['summary'] = {
    'ffmpeg-direct': { sliceCount: 0, frameCount: 0, durationSec: 0 },
    'chrome-opaque': { sliceCount: 0, frameCount: 0, durationSec: 0 },
    'hybrid-composite': { sliceCount: 0, frameCount: 0, durationSec: 0 },
    'hyperframes-fallback': { sliceCount: 0, frameCount: 0, durationSec: 0 },
  };

  const slices: RenderPlanSlice[] = merged.map((m, idx) => {
    const startSec = Number((m.startFrame / fps).toFixed(6));
    const endSec = Number((m.endFrame / fps).toFixed(6));
    const frameCount = m.endFrame - m.startFrame;
    const durationSec = Number((frameCount / fps).toFixed(6));

    const segsInSlice = timeline.aRoll.segments.filter(
      (s) => s.endSec > startSec + EPS && s.startSec < endSec - EPS,
    );
    // Include predecessor segment for reframe-slide / transition interpolation determinism
    const firstSegIdx = segsInSlice[0]
      ? timeline.aRoll.segments.findIndex((s) => s.segmentId === segsInSlice[0]!.segmentId)
      : -1;
    const prevSegForHash = firstSegIdx > 0 ? timeline.aRoll.segments[firstSegIdx - 1] : null;
    const clipsInSlice = clipWindows
      .filter((cw) => cw.effectiveEndSec > startSec + EPS && cw.effectiveStartSec < endSec - EPS)
      .map((cw) => cw.clip);
    const annsInSlice = annotations.filter(
      (a) => a.endSec > startSec + EPS && a.startSec < endSec - EPS,
    );
    const subsInSlice = timeline.subtitleTrack.filter(
      (sub) => sub.endSec > startSec + EPS && sub.startSec < endSec - EPS,
    );
    const assetPaths = collectReferencedAssetPaths(
      projectDir,
      clipsInSlice,
      segsInSlice,
      timeline.stageChrome,
      timeline.mascotSrc,
    );
    const sliceComponentsFp =
      m.mode === 'ffmpeg-direct' && !m.subtitleOnlyOverlay
        ? []
        : collectSliceComponentFingerprints(studioRoot, clipsInSlice, annsInSlice.length > 0);

    const hashPayload = JSON.stringify({
      v: HYBRID_RENDER_ENGINE_VERSION,
      mode: m.mode,
      sf: m.startFrame,
      ef: m.endFrame,
      fps,
      w: timeline.width,
      h: timeline.height,
      themeId: effectiveThemeId,
      subtitleStyle: timeline.subtitleStyle,
      filmTexture: timeline.filmTexture !== false,
      opticalLens: timeline.opticalLens ?? null,
      bitrate,
      typography: m.mode === 'ffmpeg-direct' && !m.subtitleOnlyOverlay ? null : typographyForHash,
      speakerFocus: timeline.aRoll.speakerFocus,
      stageChrome: timeline.stageChrome ?? null,
      aRollFp: m.mode === 'chrome-opaque' ? 'unused' : aRollFp,
      prevSeg: prevSegForHash ?? null,
      segs: segsInSlice,
      clips: clipsInSlice,
      anns: annsInSlice,
      subs: subsInSlice,
      assets: assetPaths.map((p) => fileFingerprint(p)),
      runtimeFp:
        m.mode === 'ffmpeg-direct' && !m.subtitleOnlyOverlay ? [aRollMathFp] : globalRuntimeFp,
      compFp: sliceComponentsFp,
    });
    const sliceHash = crypto.createHash('sha1').update(hashPayload).digest('hex').slice(0, 16);

    summary[m.mode].sliceCount += 1;
    summary[m.mode].frameCount += frameCount;
    summary[m.mode].durationSec = Number((summary[m.mode].durationSec + durationSec).toFixed(3));

    return {
      index: idx,
      mode: m.mode,
      reason: m.reason,
      startFrame: m.startFrame,
      endFrame: m.endFrame,
      startSec,
      endSec,
      durationSec,
      frameCount,
      segmentIds: m.segmentIds,
      hasSubtitles: m.hasSubtitles,
      hasOverlays: m.hasOverlays,
      subtitleOnlyOverlay: m.subtitleOnlyOverlay,
      aRollVisible: m.aRollVisible,
      ...(m.aRollBackdrop ? { aRollBackdrop: m.aRollBackdrop } : {}),
      ...(m.stageDimBlurPx ? { stageDimBlurPx: m.stageDimBlurPx } : {}),
      sliceHash,
    };
  });

  return {
    engineVersion: HYBRID_RENDER_ENGINE_VERSION,
    fps,
    width: timeline.width,
    height: timeline.height,
    durationSec: timeline.durationSec,
    totalFrames,
    slices,
    summary,
  };
}
