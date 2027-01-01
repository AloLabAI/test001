/**
 * Deterministic A-roll camera geometry & FFmpeg transform math.
 * Shared single source of truth matching browser-side `aroll-camera.ts` so FFmpeg
 * hardware compositing places A-roll pixel-for-pixel identically inside every layout
 * (full-center, full-punch-in, split-*, pip-*, side-feather-*, center-wings, reframe-slide).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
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

interface SharedCameraMathApi {
  REFRAME_SLIDE_DUR_SEC: number;
  clamp: (v: number, lo: number, hi: number) => number;
  lerp: (a: number, b: number, t: number) => number;
  easeOutCubic: (t: number) => number;
  easeInOutCubic: (t: number) => number;
  evaluateCameraFrameAt: (
    schedule: readonly CompiledCameraKeyframe[],
    focus: SpeakerFocus,
    srcAspect: number,
    t: number,
  ) => EvaluatedCameraFrame;
}

const SHARED_MATH_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'runtime',
  'aroll-camera-math.js',
);

const sharedMath: SharedCameraMathApi = (() => {
  const sandbox: Record<string, unknown> = { Math, Number, Array, Object, Boolean };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(SHARED_MATH_PATH, 'utf8'), sandbox, {
    filename: 'packages/runtime/aroll-camera-math.js',
  });
  return sandbox.KFARollCameraMath as SharedCameraMathApi;
})();

export const REFRAME_SLIDE_DUR_SEC = sharedMath.REFRAME_SLIDE_DUR_SEC;

const { clamp, lerp, easeOutCubic, easeInOutCubic } = sharedMath;

/**
 * Evaluates the exact A-roll camera box & lens state at timeline timestamp `t` (seconds),
 * powered by the single shared runtime (`packages/runtime/aroll-camera-math.js`).
 */
export function evaluateCameraFrameAt(
  schedule: readonly CompiledCameraKeyframe[],
  focus: SpeakerFocus,
  srcAspect: number,
  t: number,
): EvaluatedCameraFrame {
  return sharedMath.evaluateCameraFrameAt(schedule, focus, srcAspect, t);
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
