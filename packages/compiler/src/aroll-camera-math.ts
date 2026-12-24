/**
 * Deterministic A-roll camera geometry & FFmpeg transform math.
 * Shared single source of truth matching browser-side `aroll-camera.ts` so FFmpeg
 * hardware compositing places A-roll pixel-for-pixel identically inside every layout
 * (full-center, full-punch-in, split-*, pip-*, side-feather-*, center-wings, reframe-slide).
 */
import type { Timeline } from '@studio/schema';
import type { CompiledCameraKeyframe } from './aroll-camera.ts';

export type SpeakerFocus = Timeline['aRoll']['speakerFocus'];

export interface EvaluatedCameraFrame {
  visible: boolean;
  opacity: number;
  box: {
    xPct: number;
    yPct: number;
    wPct: number;
    hPct: number;
    radiusPx: number;
    featherLeftPct: number;
    featherRightPct: number;
    featherTopPct: number;
    featherBottomPct: number;
  };
  media: {
    objPosX: number;
    objPosY: number;
    effFocusX: number;
    effFocusY: number;
    txPct: number;
    tyPct: number;
    finalScale: number;
    blurPx: number;
  };
}

export interface FFmpegARollPlacement {
  visible: boolean;
  opacity: number;
  blurPx: number;
  /** Target box in stage pixels (where #aroll-camera sits) */
  boxPx: { x: number; y: number; w: number; h: number; radiusPx: number };
  /** Exact rendered content dimensions after object-fit:cover + scale (for overlay-on-canvas mode) */
  scaledContent: { w: number; h: number; offsetX: number; offsetY: number };
  /** Exact source-video pixel crop rectangle corresponding to the visible box */
  srcCrop: { x: number; y: number; w: number; h: number };
  /** Integer even-aligned destination rect for static crop+scale fast path */
  dstRect: { x: number; y: number; w: number; h: number };
}

export const REFRAME_SLIDE_DUR_SEC = 0.46;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

function easeOutQuart(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u * u;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function crashZoomMoveScale(localT: number, baseScale: number): number {
  const restMul = baseScale <= 1.01 ? 1.18 : 1.08;
  const peakMul = baseScale <= 1.01 ? 1.24 : 1.13;
  const pushDur = 0.2;
  if (localT < pushDur) {
    const u = clamp01(localT / pushDur);
    const p = u * u * u;
    return Math.exp(lerp(Math.log(1.0), Math.log(peakMul), p));
  }
  const dtFrames = (localT - pushDur) * 30;
  const rebound =
    (peakMul - restMul) * Math.exp(-dtFrames / 2.2) * Math.cos((Math.PI * dtFrames) / 5.2);
  return Math.max(1.0, restMul + (Math.abs(rebound) < 0.0008 ? 0 : rebound));
}

function evalSingleMove(
  move: string,
  localT: number,
  spanDur: number,
  baseScale: number,
  fromScale: number,
  fromPanX: number,
  focus: SpeakerFocus,
): { scale: number; panX: number; blur: number } {
  const spanP = clamp01(localT / Math.max(0.001, spanDur));
  let sc = 1;
  let panX = 0;
  let blur = 0;

  if (move === 'static') {
    const settleU = easeOutCubic(clamp01(localT / 0.3));
    sc = lerp(fromScale, 1.0, settleU);
    panX = lerp(fromPanX, 0, settleU);
  } else if (move === 'slow-push') {
    const pushTarget = Math.min(1.18, Math.max(1.06, fromScale + 0.06));
    sc = lerp(fromScale, pushTarget, spanP);
    panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.4)));
  } else if (move === 'slow-pull') {
    const pullStart = Math.max(fromScale, 1.06);
    sc = lerp(pullStart, 1.0, spanP);
    panX = lerp(fromPanX, 0, spanP);
  } else if (move === 'slow-pan') {
    sc = Math.max(fromScale, 1.08);
    panX = lerp(-2.4, 2.4, spanP);
  } else if (move === 'push-pan-left' || move === 'push-pan-right') {
    const pushEase = easeOutCubic(clamp01(localT / 0.48));
    sc = lerp(fromScale, 1.18, pushEase) + lerp(0, 0.03, spanP);
    const targetPan = ((move === 'push-pan-left' ? 0.28 : 0.72) - focus.x) * 100;
    panX = lerp(fromPanX, targetPan, pushEase);
  } else if (move === 'crash-zoom-punch') {
    sc = crashZoomMoveScale(localT, baseScale);
    panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.2)));
    if (localT > 0.05 && localT < 0.198) {
      const cu = clamp01((localT - 0.05) / 0.148);
      blur = Math.sin(Math.PI * cu) * 2.2 * cu;
    }
  } else if (move === 'punch-in') {
    const targetIn = baseScale <= 1.01 ? 1.12 : 1.0;
    sc =
      fromScale === 1.0
        ? targetIn
        : lerp(fromScale, targetIn, easeOutCubic(clamp01(localT / 0.22)));
    panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.22)));
  } else if (move === 'punch-out') {
    const startOut = Math.max(fromScale, 1.08);
    sc = lerp(startOut, 1.0, easeOutCubic(clamp01(localT / 0.28)));
    panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.28)));
  }

  return { scale: sc, panX, blur };
}

function evalSegmentMove(
  seg: CompiledCameraKeyframe,
  localT: number,
  segDur: number,
  focus: SpeakerFocus,
): { scale: number; panX: number; blur: number } {
  const beats = seg.cameraBeats;
  if (!Array.isArray(beats) || beats.length === 0) {
    return evalSingleMove(seg.cameraMove, localT, segDur, seg.rect.scale, 1.0, 0, focus);
  }

  const stages: Array<{
    start: number;
    end: number;
    dur?: number;
    move: string;
    isFirst: boolean;
  }> = [];
  if (beats[0]!.atSec > 0.001) {
    stages.push({
      start: 0,
      end: beats[0]!.atSec,
      move: seg.cameraMove || 'static',
      isFirst: true,
    });
  }
  for (let bi = 0; bi < beats.length; bi += 1) {
    const b = beats[bi]!;
    const nextStart = bi < beats.length - 1 ? beats[bi + 1]!.atSec : segDur;
    const span =
      typeof b.durSec === 'number' && b.durSec > 0
        ? Math.min(nextStart - b.atSec, b.durSec)
        : Math.max(0.05, nextStart - b.atSec);
    stages.push({
      start: b.atSec,
      end: Math.max(b.atSec + 0.05, nextStart),
      dur: Math.max(0.05, span),
      move: b.move,
      isFirst: bi === 0 && stages.length === 0,
    });
  }

  let curSc = 1.0;
  let curPan = 0;
  for (let si = 0; si < stages.length; si += 1) {
    const st = stages[si]!;
    const stDur = st.dur || Math.max(0.05, st.end - st.start);
    if (localT >= st.end && si < stages.length - 1) {
      const endState = evalSingleMove(
        st.move,
        stDur,
        stDur,
        seg.rect.scale,
        st.isFirst ? 1.0 : curSc,
        st.isFirst ? 0 : curPan,
        focus,
      );
      curSc = endState.scale;
      curPan = endState.panX;
      continue;
    }
    const lt = Math.max(0, localT - st.start);
    return evalSingleMove(
      st.move,
      lt,
      stDur,
      seg.rect.scale,
      st.isFirst ? 1.0 : curSc,
      st.isFirst ? 0 : curPan,
      focus,
    );
  }
  return { scale: curSc, panX: curPan, blur: 0 };
}

function endMoveStateOf(
  seg: CompiledCameraKeyframe,
  focus: SpeakerFocus,
): { scale: number; panX: number; blur: number } {
  const segDur = Math.max(0.05, seg.endSec - seg.startSec);
  return evalSegmentMove(seg, segDur, segDur, focus);
}

/**
 * Evaluates the exact A-roll camera box & lens state at timeline timestamp `t` (seconds),
 * bit-for-bit aligned with `packages/compiler/src/aroll-camera.ts`.
 */
export function evaluateCameraFrameAt(
  schedule: readonly CompiledCameraKeyframe[],
  focus: SpeakerFocus,
  srcAspect: number,
  t: number,
): EvaluatedCameraFrame {
  if (!schedule.length) {
    return {
      visible: true,
      opacity: 1,
      box: {
        xPct: 0,
        yPct: 0,
        wPct: 100,
        hPct: 100,
        radiusPx: 0,
        featherLeftPct: 0,
        featherRightPct: 0,
        featherTopPct: 0,
        featherBottomPct: 0,
      },
      media: {
        objPosX: focus.x,
        objPosY: focus.y,
        effFocusX: focus.x,
        effFocusY: focus.y,
        txPct: 0,
        tyPct: 0,
        finalScale: 1,
        blurPx: 0,
      },
    };
  }

  let idx = 0;
  for (let i = 0; i < schedule.length; i += 1) {
    if (t >= schedule[i]!.startSec) idx = i;
  }
  const cur = schedule[idx]!;
  const prev = idx > 0 ? schedule[idx - 1]! : cur;
  const localT = Math.max(0, t - cur.startSec);
  const segDur = Math.max(0.001, cur.endSec - cur.startSec);

  let blend = 1;
  if (idx > 0 && cur.transitionIn === 'reframe-slide') {
    blend = easeInOutCubic(clamp01(localT / REFRAME_SLIDE_DUR_SEC));
  }

  const xPct = lerp(prev.rect.x, cur.rect.x, blend);
  const yPct = lerp(prev.rect.y, cur.rect.y, blend);
  const wPct = lerp(prev.rect.w, cur.rect.w, blend);
  const hPct = lerp(prev.rect.h, cur.rect.h, blend);
  const radiusPx = lerp(prev.rect.radiusPx, cur.rect.radiusPx, blend);
  const featherLeftPct = lerp(prev.rect.featherLeftPct || 0, cur.rect.featherLeftPct || 0, blend);
  const featherRightPct = lerp(prev.rect.featherRightPct || 0, cur.rect.featherRightPct || 0, blend);
  const featherTopPct = lerp(prev.rect.featherTopPct || 0, cur.rect.featherTopPct || 0, blend);
  const featherBottomPct = lerp(
    prev.rect.featherBottomPct || 0,
    cur.rect.featherBottomPct || 0,
    blend,
  );

  const curMoveState = evalSegmentMove(cur, localT, segDur, focus);
  let wipeSettleScale = 1;
  if (idx > 0 && !prev.rect.visible && cur.rect.visible && cur.transitionIn === 'chapter-wipe') {
    wipeSettleScale = lerp(1.07, 1.0, easeOutQuart(clamp01(localT / 0.48)));
  }

  const prevEndState = idx > 0 ? endMoveStateOf(prev, focus) : { scale: 1, panX: 0, blur: 0 };
  const prevFinalScale = prev.rect.scale * prevEndState.scale;
  const curFinalScale = cur.rect.scale * curMoveState.scale * wipeSettleScale;
  const finalScale = lerp(prevFinalScale, curFinalScale, blend);

  const prevPip = prev.rect.w < 45 && prev.rect.h < 45 ? 1 : 0;
  const curPip = cur.rect.w < 45 && cur.rect.h < 45 ? 1 : 0;
  const pipBlend = lerp(prevPip, curPip, blend);
  const prevCircle = prevPip && prev.rect.radiusPx > 55 ? 1 : 0;
  const curCircle = curPip && cur.rect.radiusPx > 55 ? 1 : 0;
  const circleBlend = lerp(prevCircle, curCircle, blend);

  const safeSrcAspect = Number.isFinite(srcAspect) && srcAspect > 0.05 ? srcAspect : 16 / 9;
  let circleObjPosX = focus.x;
  let circleObjPosY = focus.y;
  let bxFocusAtCircle = focus.x;
  let byFocusAtCircle = focus.y;
  const targetCircleY = 0.35;

  if (safeSrcAspect > 1.05) {
    circleObjPosX = clamp((safeSrcAspect * focus.x - 0.5) / (safeSrcAspect - 1), 0, 1);
    bxFocusAtCircle = safeSrcAspect * focus.x - (safeSrcAspect - 1) * circleObjPosX;
  } else if (safeSrcAspect < 0.95) {
    const vRatio = 1 / Math.max(0.1, safeSrcAspect);
    circleObjPosY = clamp((vRatio * focus.y - targetCircleY) / (vRatio - 1), 0, 1);
    byFocusAtCircle = vRatio * focus.y - (vRatio - 1) * circleObjPosY;
  }

  const objPosX = lerp(focus.x, circleObjPosX, circleBlend);
  const objPosY = lerp(focus.y, circleObjPosY, circleBlend);
  const effFocusX = lerp(focus.x, bxFocusAtCircle, circleBlend);
  const effFocusY = lerp(focus.y, byFocusAtCircle, circleBlend);

  const prevPanX = idx > 0 ? prevEndState.panX : 0;
  const curPanX = curMoveState.panX;
  const desiredPanX = lerp(prevPanX, curPanX, blend) * (1 - pipBlend);
  const maxScaleDelta = Math.max(0, finalScale - 1);
  const txPct = clamp(
    (0.5 - effFocusX) * 100 * pipBlend + desiredPanX,
    -(1 - effFocusX) * maxScaleDelta * 100,
    effFocusX * maxScaleDelta * 100,
  );
  const tyPct = clamp(
    (targetCircleY - effFocusY) * 100 * pipBlend,
    -(1 - effFocusY) * maxScaleDelta * 100,
    effFocusY * maxScaleDelta * 100,
  );

  let opacity = cur.rect.visible ? 1 : 0;
  if (idx > 0 && prev.rect.visible !== cur.rect.visible && cur.transitionIn === 'cross-dissolve') {
    opacity = lerp(prev.rect.visible ? 1 : 0, cur.rect.visible ? 1 : 0, clamp01(localT / 0.3));
  }

  return {
    visible: opacity > 0.005,
    opacity,
    box: {
      xPct,
      yPct,
      wPct,
      hPct,
      radiusPx,
      featherLeftPct,
      featherRightPct,
      featherTopPct,
      featherBottomPct,
    },
    media: {
      objPosX,
      objPosY,
      effFocusX,
      effFocusY,
      txPct,
      tyPct,
      finalScale,
      blurPx: curMoveState.blur,
    },
  };
}

/**
 * Converts an evaluated CSS camera frame into exact FFmpeg pixel coordinates:
 * - `scaledContent`: scaled A-roll image dimensions and top-left placement on the stage canvas
 *   (matches CSS `object-fit: cover` + `object-position` + `transform-origin` + `translate scale`).
 * - `srcCrop` + `dstRect`: exact source pixel crop & destination rect for static crop+scale fast path.
 */
export function computeFFmpegARollPlacement(
  frame: EvaluatedCameraFrame,
  stageW: number,
  stageH: number,
  srcW: number,
  srcH: number,
): FFmpegARollPlacement {
  const bx = (frame.box.xPct / 100) * stageW;
  const by = (frame.box.yPct / 100) * stageH;
  const bw = Math.max(2, (frame.box.wPct / 100) * stageW);
  const bh = Math.max(2, (frame.box.hPct / 100) * stageH);

  const safeSrcW = Math.max(2, srcW);
  const safeSrcH = Math.max(2, srcH);

  // Step 1: CSS object-fit: cover inside box (bw x bh)
  const coverScale = Math.max(bw / safeSrcW, bh / safeSrcH);
  const dispW = safeSrcW * coverScale;
  const dispH = safeSrcH * coverScale;
  const contentLeft = (bw - dispW) * frame.media.objPosX;
  const contentTop = (bh - dispH) * frame.media.objPosY;

  // Step 2: CSS transform: translate(tx, ty) scale(S) around transform-origin (fx*bw, fy*bh)
  const S = Math.max(0.1, frame.media.finalScale);
  const fxPx = frame.media.effFocusX * bw;
  const fyPx = frame.media.effFocusY * bh;
  const txPx = (frame.media.txPct / 100) * bw;
  const tyPx = (frame.media.tyPct / 100) * bh;

  // Rendered full source image rect in stage pixel coordinates
  const scaledW = dispW * S;
  const scaledH = dispH * S;
  const offsetX = bx + (contentLeft - fxPx) * S + fxPx + txPx;
  const offsetY = by + (contentTop - fyPx) * S + fyPx + tyPx;

  // Step 3: Exact inverse from visible box [0, bw] x [0, bh] to source video pixels
  const preX0 = (0 - txPx - fxPx) / S + fxPx;
  const preX1 = (bw - txPx - fxPx) / S + fxPx;
  const preY0 = (0 - tyPx - fyPx) / S + fyPx;
  const preY1 = (bh - tyPx - fyPx) / S + fyPx;

  const rawSrcX0 = (preX0 - contentLeft) / coverScale;
  const rawSrcX1 = (preX1 - contentLeft) / coverScale;
  const rawSrcY0 = (preY0 - contentTop) / coverScale;
  const rawSrcY1 = (preY1 - contentTop) / coverScale;

  const cropX0 = clamp(rawSrcX0, 0, safeSrcW - 2);
  const cropY0 = clamp(rawSrcY0, 0, safeSrcH - 2);
  const cropX1 = clamp(rawSrcX1, cropX0 + 2, safeSrcW);
  const cropY1 = clamp(rawSrcY1, cropY0 + 2, safeSrcH);

  const dstW = Math.min(stageW, Math.max(2, Math.round(bw / 2) * 2));
  const dstH = Math.min(stageH, Math.max(2, Math.round(bh / 2) * 2));
  const dstX = Math.round(bx);
  const dstY = Math.round(by);

  return {
    visible: frame.visible,
    opacity: frame.opacity,
    blurPx: frame.media.blurPx,
    boxPx: { x: bx, y: by, w: bw, h: bh, radiusPx: frame.box.radiusPx },
    scaledContent: { w: scaledW, h: scaledH, offsetX, offsetY },
    srcCrop: {
      x: cropX0,
      y: cropY0,
      w: cropX1 - cropX0,
      h: cropY1 - cropY0,
    },
    dstRect: { x: dstX, y: dstY, w: dstW, h: dstH },
  };
}

export interface CameraSliceSamples {
  isStatic: boolean;
  hasBlur: boolean;
  startPlacement: FFmpegARollPlacement;
  endPlacement: FFmpegARollPlacement;
  /** True if transitionIn is reframe-slide or easeInOutCubic morph across this slice */
  curveKind: 'static' | 'linear' | 'ease-in-out-cubic' | 'ease-out-cubic' | 'piecewise';
  samples: FFmpegARollPlacement[];
}

/**
 * Samples the camera placement across `[startSec, endSec]` to determine whether FFmpeg
 * can use a fast static crop+scale filter or needs dynamic `scale=eval=frame` + `overlay=eval=frame`.
 */
export function analyzeCameraSlice(options: {
  schedule: readonly CompiledCameraKeyframe[];
  focus: SpeakerFocus;
  stageW: number;
  stageH: number;
  srcW: number;
  srcH: number;
  startSec: number;
  endSec: number;
  fps: number;
}): CameraSliceSamples {
  const { schedule, focus, stageW, stageH, srcW, srcH, startSec, endSec, fps } = options;
  const srcAspect = srcW > 0 && srcH > 0 ? srcW / srcH : 16 / 9;
  const frameCount = Math.max(1, Math.round((endSec - startSec) * fps));
  const samples: FFmpegARollPlacement[] = [];
  let hasBlur = false;

  for (let k = 0; k < frameCount; k += 1) {
    const t = startSec + k / fps;
    const ev = evaluateCameraFrameAt(schedule, focus, srcAspect, t);
    const pl = computeFFmpegARollPlacement(ev, stageW, stageH, srcW, srcH);
    if (pl.blurPx >= 0.12) hasBlur = true;
    samples.push(pl);
  }

  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  let maxDelta = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const s = samples[i]!;
    maxDelta = Math.max(
      maxDelta,
      Math.abs(s.scaledContent.w - first.scaledContent.w),
      Math.abs(s.scaledContent.h - first.scaledContent.h),
      Math.abs(s.scaledContent.offsetX - first.scaledContent.offsetX),
      Math.abs(s.scaledContent.offsetY - first.scaledContent.offsetY),
      Math.abs(s.boxPx.x - first.boxPx.x),
      Math.abs(s.boxPx.y - first.boxPx.y),
      Math.abs(s.boxPx.w - first.boxPx.w),
      Math.abs(s.boxPx.h - first.boxPx.h),
    );
  }

  const isStatic = maxDelta < 0.5 && !hasBlur;
  if (isStatic) {
    return {
      isStatic: true,
      hasBlur,
      startPlacement: first,
      endPlacement: last,
      curveKind: 'static',
      samples,
    };
  }

  // Test if samples fit a pure linear interpolation or easeInOutCubic interpolation within 1.5px
  const measureMaxError = (curve: (u: number) => number): number => {
    let err = 0;
    const denom = Math.max(1, samples.length - 1);
    for (let i = 0; i < samples.length; i += 1) {
      const e = curve(i / denom);
      const s = samples[i]!;
      const pw = lerp(first.scaledContent.w, last.scaledContent.w, e);
      const ph = lerp(first.scaledContent.h, last.scaledContent.h, e);
      const px = lerp(first.scaledContent.offsetX, last.scaledContent.offsetX, e);
      const py = lerp(first.scaledContent.offsetY, last.scaledContent.offsetY, e);
      err = Math.max(
        err,
        Math.abs(s.scaledContent.w - pw),
        Math.abs(s.scaledContent.h - ph),
        Math.abs(s.scaledContent.offsetX - px),
        Math.abs(s.scaledContent.offsetY - py),
      );
    }
    return err;
  };

  let curveKind: CameraSliceSamples['curveKind'] = 'piecewise';
  if (measureMaxError((u) => u) <= 1.25) {
    curveKind = 'linear';
  } else if (measureMaxError(easeInOutCubic) <= 1.5) {
    curveKind = 'ease-in-out-cubic';
  } else if (measureMaxError(easeOutCubic) <= 1.5) {
    curveKind = 'ease-out-cubic';
  }

  return {
    isStatic: false,
    hasBlur,
    startPlacement: first,
    endPlacement: last,
    curveKind,
    samples,
  };
}

/**
 * Builds a concise FFmpeg filter_complex segment transforming `[inLabel]` into a
 * `stageW x stageH` video stream `[outLabel]` matching the exact CSS camera geometry.
 *
 * - For static slices: single-pass `crop + scale` (400+ fps).
 * - For linear / easeInOutCubic / easeOutCubic moves (including `slow-push`, `slow-pan`,
 *   `punch-in`, and 0.46s `reframe-slide`): analytical `scale=eval=frame` + `overlay=eval=frame`.
 * - For multi-keyframe piecewise moves: exact piecewise linear FFmpeg expression across sampled keyframes.
 */
export function buildFFmpegARollCameraFilter(options: {
  inLabel: string;
  outLabel: string;
  analysis: CameraSliceSamples;
  stageW: number;
  stageH: number;
  fps: number;
  durSec: number;
}): string {
  const { inLabel, outLabel, analysis, stageW, stageH, fps, durSec } = options;
  const safeDur = Math.max(1 / fps, durSec);

  if (analysis.isStatic) {
    const p = analysis.startPlacement;
    const cw = Math.max(2, Math.round(p.srcCrop.w));
    const ch = Math.max(2, Math.round(p.srcCrop.h));
    const cx = Math.max(0, Math.round(p.srcCrop.x));
    const cy = Math.max(0, Math.round(p.srcCrop.y));
    const dw = p.dstRect.w;
    const dh = p.dstRect.h;
    const dx = p.dstRect.x;
    const dy = p.dstRect.y;

    if (dw === stageW && dh === stageH && dx === 0 && dy === 0) {
      return `[${inLabel}]crop=${cw}:${ch}:${cx}:${cy}:exact=1,scale=${stageW}:${stageH}:flags=lanczos,setsar=1[${outLabel}]`;
    }
    return (
      `color=c=black:s=${stageW}x${stageH}:r=${fps}:d=${safeDur.toFixed(6)}[__cam_bg];` +
      `[${inLabel}]crop=${cw}:${ch}:${cx}:${cy}:exact=1,scale=${dw}:${dh}:flags=lanczos,setsar=1[__cam_fg];` +
      `[__cam_bg][__cam_fg]overlay=x=${dx}:y=${dy}:shortest=1[${outLabel}]`
    );
  }

  const f0 = analysis.startPlacement.scaledContent;
  const f1 = analysis.endPlacement.scaledContent;
  const lastT = Math.max(1 / fps, (analysis.samples.length - 1) / fps);
  const uExpr = `clip(t/${lastT.toFixed(6)},0,1)`;

  const buildLerpExpr = (a: number, b: number, easeExpr: string): string => {
    if (Math.abs(b - a) < 0.25) return a.toFixed(2);
    return `(${a.toFixed(2)}+(${(b - a).toFixed(2)})*(${easeExpr}))`;
  };

  let wExpr: string;
  let hExpr: string;
  let xExpr: string;
  let yExpr: string;

  if (analysis.curveKind === 'linear') {
    wExpr = buildLerpExpr(f0.w, f1.w, uExpr);
    hExpr = buildLerpExpr(f0.h, f1.h, uExpr);
    xExpr = buildLerpExpr(f0.offsetX, f1.offsetX, uExpr);
    yExpr = buildLerpExpr(f0.offsetY, f1.offsetY, uExpr);
  } else if (analysis.curveKind === 'ease-in-out-cubic') {
    const eExpr = `if(lt(${uExpr},0.5),4*pow(${uExpr},3),1-pow(-2*${uExpr}+2,3)/2)`;
    wExpr = buildLerpExpr(f0.w, f1.w, eExpr);
    hExpr = buildLerpExpr(f0.h, f1.h, eExpr);
    xExpr = buildLerpExpr(f0.offsetX, f1.offsetX, eExpr);
    yExpr = buildLerpExpr(f0.offsetY, f1.offsetY, eExpr);
  } else if (analysis.curveKind === 'ease-out-cubic') {
    const eExpr = `(1-pow(1-${uExpr},3))`;
    wExpr = buildLerpExpr(f0.w, f1.w, eExpr);
    hExpr = buildLerpExpr(f0.h, f1.h, eExpr);
    xExpr = buildLerpExpr(f0.offsetX, f1.offsetX, eExpr);
    yExpr = buildLerpExpr(f0.offsetY, f1.offsetY, eExpr);
  } else {
    // Subsample up to 16 control knots and interpolate piecewise linearly (compact & accurate)
    const maxKnots = 16;
    const n = analysis.samples.length;
    const step = Math.max(1, Math.ceil((n - 1) / (maxKnots - 1)));
    const knotIdx: number[] = [];
    for (let i = 0; i < n; i += step) knotIdx.push(i);
    if (knotIdx[knotIdx.length - 1] !== n - 1) knotIdx.push(n - 1);

    const buildPiecewise = (getter: (pl: FFmpegARollPlacement) => number): string => {
      let expr = getter(analysis.samples[knotIdx[knotIdx.length - 1]!]!).toFixed(2);
      for (let j = knotIdx.length - 2; j >= 0; j -= 1) {
        const i0 = knotIdx[j]!;
        const i1 = knotIdx[j + 1]!;
        const t0 = i0 / fps;
        const t1 = i1 / fps;
        const v0 = getter(analysis.samples[i0]!);
        const v1 = getter(analysis.samples[i1]!);
        const span = Math.max(1 / fps, t1 - t0);
        const segExpr =
          Math.abs(v1 - v0) < 0.25
            ? v0.toFixed(2)
            : `(${v0.toFixed(2)}+(${(v1 - v0).toFixed(2)})*clip((t-${t0.toFixed(6)})/${span.toFixed(6)},0,1))`;
        expr = `if(lt(t,${t1.toFixed(6)}),${segExpr},${expr})`;
      }
      return expr;
    };

    wExpr = buildPiecewise((s) => s.scaledContent.w);
    hExpr = buildPiecewise((s) => s.scaledContent.h);
    xExpr = buildPiecewise((s) => s.scaledContent.offsetX);
    yExpr = buildPiecewise((s) => s.scaledContent.offsetY);
  }

  return (
    `color=c=black:s=${stageW}x${stageH}:r=${fps}:d=${safeDur.toFixed(6)}[__cam_bg];` +
    `[${inLabel}]scale=w='max(2,trunc((${wExpr})/2)*2)':h='max(2,trunc((${hExpr})/2)*2)':eval=frame:flags=bilinear,setsar=1[__cam_fg];` +
    `[__cam_bg][__cam_fg]overlay=x='${xExpr}':y='${yExpr}':eval=frame:shortest=1[${outLabel}]`
  );
}
