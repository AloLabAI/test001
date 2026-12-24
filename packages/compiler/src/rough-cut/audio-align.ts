/**
 * Clean-room MIT Enhanced-Voice Cross-Correlation Aligner.
 * Measures delay between camera A-roll audio and externally enhanced voice tracks
 * (commonly +25..+70ms late after Adobe Podcast / NLE enhancement) across 3 timeline
 * anchors, warns on clock/VFR drift, and writes a sample-aligned 48kHz stereo WAV.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

export interface AnchorOffsetEstimate {
  atSec: number;
  offsetMs: number;
  score: number;
}

export interface AudioAlignEstimate {
  /** Positive offsetMs means target (enhanced) is LATE relative to ref (camera): target(t) ~= ref(t - offset) */
  offsetMs: number;
  anchors: AnchorOffsetEstimate[];
  threePointSpreadMs: number;
  driftWarning?: string;
}

export interface AudioAlignResult extends AudioAlignEstimate {
  outWavPath: string;
}

const ALIGN_SR = 16000;
const OUTPUT_SR = 48000;

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Computes a zero-mean mean-absolute-amplitude envelope with `hopMs` resolution (default 5ms).
 */
export function computeZeroMeanEnvelope(
  samples: Float32Array,
  sampleRate = ALIGN_SR,
  hopMs = 5,
): Float64Array {
  const hopSamples = Math.max(1, Math.round((sampleRate * hopMs) / 1000));
  const count = Math.floor(samples.length / hopSamples);
  const env = new Float64Array(count);
  if (count === 0) return env;

  let sumAll = 0;
  for (let i = 0; i < count; i += 1) {
    const base = i * hopSamples;
    let acc = 0;
    for (let j = 0; j < hopSamples; j += 1) {
      acc += Math.abs(samples[base + j]!);
    }
    const val = acc / hopSamples;
    env[i] = val;
    sumAll += val;
  }

  const mean = sumAll / count;
  for (let i = 0; i < count; i += 1) {
    env[i] = env[i]! - mean;
  }
  return env;
}

/**
 * Pure deterministic 3-point envelope cross-correlation estimator.
 * - `refSamples`: camera / source video audio (mono PCM)
 * - `targetSamples`: enhanced voice audio (mono PCM)
 * Positive `offsetMs` means `target` lags behind `ref` by `offsetMs` (trim head of `target`).
 */
export function estimateThreePointAudioOffsetMs(
  refSamples: Float32Array,
  targetSamples: Float32Array,
  options?: {
    sampleRate?: number;
    hopMs?: number;
    maxOffsetMs?: number;
    windowSec?: number;
    driftThresholdMs?: number;
  },
): AudioAlignEstimate {
  const sampleRate = options?.sampleRate ?? ALIGN_SR;
  const hopMs = options?.hopMs ?? 5;
  const maxOffsetMs = options?.maxOffsetMs ?? 500;
  const windowSec = options?.windowSec ?? 15;
  const driftThresholdMs = options?.driftThresholdMs ?? 15;

  const envA = computeZeroMeanEnvelope(refSamples, sampleRate, hopMs);
  const envB = computeZeroMeanEnvelope(targetSamples, sampleRate, hopMs);
  const minLen = Math.min(envA.length, envB.length);
  const maxLag = Math.min(Math.round(maxOffsetMs / hopMs), Math.floor(minLen / 3));

  if (minLen < 40 || maxLag < 1) {
    return { offsetMs: 0, anchors: [], threePointSpreadMs: 0 };
  }

  const winBins = Math.min(Math.round((windowSec * 1000) / hopMs), Math.max(40, Math.floor(minLen * 0.6)));
  const usableSpan = Math.max(0, minLen - winBins - maxLag);

  const rawStarts =
    minLen * (hopMs / 1000) >= 8
      ? [
          Math.min(Math.round(1000 / hopMs), Math.floor(usableSpan * 0.15)),
          Math.floor(minLen * 0.4),
          Math.floor(minLen * 0.72),
        ]
      : [Math.max(maxLag, Math.floor(usableSpan * 0.2))];

  const startBins = Array.from(
    new Set(
      rawStarts
        .map((s) => Math.max(maxLag, Math.min(minLen - winBins - maxLag, s)))
        .filter((s) => s >= maxLag && s + winBins + maxLag <= minLen),
    ),
  );
  if (startBins.length === 0) {
    startBins.push(maxLag);
  }

  const anchors: AnchorOffsetEstimate[] = [];
  for (const s0 of startBins) {
    const end = Math.min(s0 + winBins, minLen - maxLag);
    if (end <= s0 + 10) continue;
    let bestScore = -Infinity;
    let bestLag = 0;

    for (let k = -maxLag; k <= maxLag; k += 1) {
      let dot = 0;
      for (let i = s0; i < end; i += 1) {
        dot += envA[i]! * envB[i + k]!;
      }
      if (dot > bestScore) {
        bestScore = dot;
        bestLag = k;
      }
    }

    anchors.push({
      atSec: Number(((s0 * hopMs) / 1000).toFixed(2)),
      offsetMs: bestLag * hopMs,
      score: Number(bestScore.toFixed(6)),
    });
  }

  if (anchors.length === 0) {
    return { offsetMs: 0, anchors: [], threePointSpreadMs: 0 };
  }

  const offsets = anchors.map((a) => a.offsetMs);
  const offsetMs = Math.round(medianNumber(offsets));
  const threePointSpreadMs = Math.max(...offsets) - Math.min(...offsets);
  const driftWarning =
    anchors.length >= 2 && threePointSpreadMs > driftThresholdMs
      ? `⚠️ 增强人声与原片在多锚点测得延迟不一致（极差 ${threePointSpreadMs}ms > ${driftThresholdMs}ms：${anchors.map((a) => `${a.atSec}s→${a.offsetMs >= 0 ? '+' : ''}${a.offsetMs}ms`).join(' / ')}），疑似原片 VFR 或采样时钟漂移，建议先将原片转为 CFR 后再对齐。`
      : undefined;

  return {
    offsetMs,
    anchors,
    threePointSpreadMs,
    ...(driftWarning ? { driftWarning } : {}),
  };
}

function decodeMono16kFloat32(mediaPath: string): Float32Array {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', mediaPath, '-vn', '-ac', '1', '-ar', String(ALIGN_SR), '-f', 'f32le', '-'],
    { maxBuffer: 128 * 1024 * 1024 },
  );
  return new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
}

/**
 * Aligns an externally enhanced voice file against source video audio and writes a clean
 * 48kHz stereo WAV synchronized to frame 0 of `sourceVideoPath`.
 */
export function alignEnhancedAudioToVideo(options: {
  sourceVideoPath: string;
  enhancedAudioPath: string;
  outWavPath: string;
  maxOffsetMs?: number;
}): AudioAlignResult {
  const { sourceVideoPath, enhancedAudioPath, outWavPath, maxOffsetMs } = options;
  if (!fs.existsSync(sourceVideoPath)) {
    throw new Error(`找不到原片视频：${sourceVideoPath}`);
  }
  if (!fs.existsSync(enhancedAudioPath)) {
    throw new Error(`找不到增强人声音频：${enhancedAudioPath}`);
  }

  const refPcm = decodeMono16kFloat32(sourceVideoPath);
  const enhPcm = decodeMono16kFloat32(enhancedAudioPath);
  const est = estimateThreePointAudioOffsetMs(refPcm, enhPcm, {
    sampleRate: ALIGN_SR,
    maxOffsetMs,
  });

  fs.mkdirSync(path.dirname(outWavPath), { recursive: true });
  const args: string[] = ['-v', 'error', '-y'];
  if (est.offsetMs > 0) {
    // Enhanced voice lags behind camera -> trim head
    args.push('-ss', (est.offsetMs / 1000).toFixed(4), '-i', enhancedAudioPath);
    args.push('-vn', '-ac', '2', '-ar', String(OUTPUT_SR), '-c:a', 'pcm_s16le', outWavPath);
  } else if (est.offsetMs < 0) {
    // Enhanced voice leads camera -> prepend exact silence
    const delayMs = Math.abs(est.offsetMs);
    args.push('-i', enhancedAudioPath);
    args.push(
      '-vn',
      '-af',
      `adelay=${delayMs}|${delayMs},aresample=${OUTPUT_SR}`,
      '-ac',
      '2',
      '-ar',
      String(OUTPUT_SR),
      '-c:a',
      'pcm_s16le',
      outWavPath,
    );
  } else {
    args.push('-i', enhancedAudioPath);
    args.push('-vn', '-ac', '2', '-ar', String(OUTPUT_SR), '-c:a', 'pcm_s16le', outWavPath);
  }

  const res = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`增强人声对齐导出失败：${res.stderr || `exit ${res.status}`}`);
  }

  return { ...est, outWavPath };
}
