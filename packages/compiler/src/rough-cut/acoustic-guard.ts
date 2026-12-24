/**
 * Clean-room MIT Chinese Acoustic Guard & Seam Auditor.
 * Implements the "Chinese Acoustic Trio" (中文声学三件套) and boundary safety checks:
 * 1. Pre-analysis 95th-percentile RMS normalization to 0.17 (never mutates output volume)
 * 2. 250–3500Hz voice-band RMS + pure-TS Radix-2 FFT spectral flatness (< 0.22 = voiced speech,
 *    filtering out breaths, lip smacks, and mic rustle)
 * 3. Mandarin soft/voiceless tail-character protection + unidirectional in-point lookback
 * 4. Comprehensive non-destructive boundary audit & read-only snap suggestions
 * 5. Anchor-verified timestamp patching (never overwrites cuts by array index)
 */
import { execFileSync } from 'node:child_process';
import type {
  RoughCutPlan,
  RoughCutSegment,
  TranscriptWord,
} from '@studio/schema';
import { applyTermDictionary, DEFAULT_TERM_DICTIONARY, type TermDictionary } from '../terms.ts';

export const ACOUSTIC_SR = 16000;
export const ACOUSTIC_HOP_SEC = 0.01;
const FFT_SIZE = 512; // 32ms @ 16kHz -> 31.25Hz bin resolution

// Mandarin light-tone particles and common voiceless sibilant/plosive endings (x/sh/q/s/t/c/k)
const MANDARIN_SOFT_TAIL_RE =
  /[的了来子么着过呢吧嘛啊呀啦哦喔西息系戏细喜世事市式四思斯司死气起器期七其其实时十石食识师失诗湿特体提替题克可课刻客策测次词此]$/u;

export const ACOUSTIC_GUARD_DEFAULTS = {
  normTargetP95: 0.17,
  voicedEnergyMin: 0.05,
  voicedFlatnessMax: 0.22,
  tailKeepSec: 0.08,
  softTailHoldSec: 0.30,
  settleMaxSec: 0.60,
  settleHoldSec: 0.10,
  nextGuardSec: 0.06,
  inLeadSec: 0.12,
  onsetWarnSec: 0.15,
  tailWarnSec: 0.35,
  pauseMinSec: 0.30,
  pauseMaxSec: 0.90,
  microFragmentSec: 1.0,
  elongatedWordSec: 0.65,
  shortBlipSec: 0.18,
  shortBlipGapSec: 0.12,
  longBlipSec: 0.35,
  longBlipGapSec: 0.30,
  seamWindowSec: 1.5,
  boundaryEnergyWarnDb: -24,
} as const;

export interface AcousticTrack {
  sampleRate: number;
  hopSec: number;
  durationSec: number;
  p10NormRms: number;
  p95NormRms: number;
  quietThr: number;
  voiceThr: number;
  /** 95th-percentile-normalized full-band RMS per hop */
  normRms: Float32Array;
  /** Raw unnormalized dBFS per hop (used for -24 dB hard check) */
  rawDb: Float32Array;
  /** 250–3500Hz spectral flatness per hop (0..1; lower = more tonal/voiced) */
  flatness: Float32Array;
  /** Voiced speech mask per hop (energy > 0.05 && flatness < 0.22) */
  voiced: Uint8Array;
}

export type RoughCutAuditKind =
  | 'cut-in-speech'
  | 'tail-clipped'
  | 'onset-clipped'
  | 'edge-blip'
  | 'pause-too-short'
  | 'pause-too-long'
  | 'end-abrupt'
  | 'micro-fragment'
  | 'elongated-word'
  | 'anchor-mismatch'
  | 'seam-transcript-diff';

export interface RoughCutAuditIssue {
  level: 'warning' | 'error';
  kind: RoughCutAuditKind;
  segmentId?: string;
  atSrcSec: number;
  atEditedSec?: number;
  message: string;
}

export interface RoughCutSnapSuggestion {
  segmentId: string;
  origSrcStartSec: number;
  origSrcEndSec: number;
  suggestedSrcStartSec: number;
  suggestedSrcEndSec: number;
  reasons: string[];
  beforePauseSec?: number;
  afterPauseSec?: number;
}

export interface RoughCutAuditReport {
  segmentCount: number;
  keepSegmentCount: number;
  jumpCutCount: number;
  issues: RoughCutAuditIssue[];
  suggestions: RoughCutSnapSuggestion[];
  elongatedWords: Array<{ word: string; startSec: number; endSec: number; durationSec: number; segmentId: string }>;
  pass: boolean;
}

export interface SeamDiffResult {
  extra: string[];
  missing: string[];
  expectedClean: string;
  heardClean: string;
}

function percentile(values: Float32Array, p: number): number {
  if (values.length === 0) return 0;
  const sorted = Float32Array.from(values).sort();
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx]!;
}

/**
 * In-place iterative Cooley-Tukey Radix-2 FFT (zero dependencies, deterministic).
 */
function radix2FftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; (j & bit) !== 0; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j += 1) {
        const uRe = re[i + j]!;
        const uIm = im[i + j]!;
        const vRe = re[i + j + half]! * wRe - im[i + j + half]! * wIm;
        const vIm = re[i + j + half]! * wIm + im[i + j + half]! * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }
}

const HANN_WIN = (() => {
  const w = new Float64Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i += 1) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  }
  return w;
})();

/**
 * Computes spectral flatness (geometric mean / arithmetic mean of power spectrum)
 * inside [minHz, maxHz] (default 250–3500Hz Mandarin speech band).
 * Pure tone / voiced vowel approaches 0 (<0.22); white noise / breath approaches 1 (>0.45).
 */
export function computeBandSpectralFlatness(
  samples: Float32Array,
  startOffset: number,
  sampleRate = ACOUSTIC_SR,
  minHz = 250,
  maxHz = 3500,
): number {
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const avail = Math.min(FFT_SIZE, Math.max(0, samples.length - startOffset));
  for (let i = 0; i < avail; i += 1) {
    re[i] = samples[startOffset + i]! * HANN_WIN[i]!;
  }
  radix2FftInPlace(re, im);

  const binHz = sampleRate / FFT_SIZE;
  const kMin = Math.max(1, Math.floor(minHz / binHz));
  const kMax = Math.min(FFT_SIZE / 2 - 1, Math.ceil(maxHz / binHz));
  if (kMax <= kMin) return 1;

  let logSum = 0;
  let linSum = 0;
  let count = 0;
  const eps = 1e-12;
  for (let k = kMin; k <= kMax; k += 1) {
    const p = re[k]! * re[k]! + im[k]! * im[k]! + eps;
    logSum += Math.log(p);
    linSum += p;
    count += 1;
  }
  const arith = linSum / count;
  if (arith <= eps * 2) return 1;
  const geom = Math.exp(logSum / count);
  return Math.max(0, Math.min(1, geom / arith));
}

/**
 * Pure deterministic acoustic analyzer implementing the Chinese Acoustic Trio.
 * `bandSamples` may be a 250–3500Hz bandpassed version of `fullSamples` (falls back to `fullSamples`
 * because `computeBandSpectralFlatness` already isolates 250–3500Hz FFT bins).
 */
export function buildAcousticTrackFromPcm(
  fullSamples: Float32Array,
  options?: {
    bandSamples?: Float32Array;
    sampleRate?: number;
    hopSec?: number;
    winSec?: number;
  },
): AcousticTrack {
  const sampleRate = options?.sampleRate ?? ACOUSTIC_SR;
  const hopSec = options?.hopSec ?? ACOUSTIC_HOP_SEC;
  const winSec = options?.winSec ?? 0.03;
  const bandSamples = options?.bandSamples ?? fullSamples;

  const hopSamples = Math.max(1, Math.round(sampleRate * hopSec));
  const winSamples = Math.max(hopSamples, Math.round(sampleRate * winSec));
  const numHops = Math.max(1, Math.floor(Math.max(0, fullSamples.length - winSamples) / hopSamples) + 1);
  const durationSec = fullSamples.length / sampleRate;

  const rawRms = new Float32Array(numHops);
  const rawDb = new Float32Array(numHops);
  const flatness = new Float32Array(numHops);

  for (let h = 0; h < numHops; h += 1) {
    const base = h * hopSamples;
    const end = Math.min(fullSamples.length, base + winSamples);
    const len = Math.max(1, end - base);
    let sumSq = 0;
    for (let i = base; i < end; i += 1) {
      const v = fullSamples[i]!;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / len);
    rawRms[h] = rms;
    rawDb[h] = 20 * Math.log10(Math.max(1e-6, rms));
    flatness[h] = computeBandSpectralFlatness(bandSamples, base, sampleRate, 250, 3500);
  }

  // Step 1 of Chinese Acoustic Trio: normalize 95th-percentile RMS to 0.17 (analysis-only)
  const p95Raw = percentile(rawRms, 95);
  const normScale = p95Raw > 1e-5 ? ACOUSTIC_GUARD_DEFAULTS.normTargetP95 / p95Raw : 1;
  const normRms = new Float32Array(numHops);
  for (let h = 0; h < numHops; h += 1) {
    normRms[h] = rawRms[h]! * normScale;
  }

  const p10NormRms = percentile(normRms, 10);
  const p95NormRms = percentile(normRms, 95);
  const quietThr = p10NormRms + 0.06 * (p95NormRms - p10NormRms);
  const voiceThr = Math.max(
    ACOUSTIC_GUARD_DEFAULTS.voicedEnergyMin,
    p10NormRms + 0.15 * (p95NormRms - p10NormRms),
  );

  // Step 2 of Chinese Acoustic Trio: voiced mask requires both sufficient energy and tonal flatness < 0.22
  const voiced = new Uint8Array(numHops);
  for (let h = 0; h < numHops; h += 1) {
    if (
      normRms[h]! > ACOUSTIC_GUARD_DEFAULTS.voicedEnergyMin &&
      flatness[h]! < ACOUSTIC_GUARD_DEFAULTS.voicedFlatnessMax
    ) {
      voiced[h] = 1;
    }
  }

  return {
    sampleRate,
    hopSec,
    durationSec,
    p10NormRms,
    p95NormRms,
    quietThr,
    voiceThr,
    normRms,
    rawDb,
    flatness,
    voiced,
  };
}

export function loadAcousticTrackFromMedia(mediaPath: string): AcousticTrack {
  const rawFull = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', mediaPath, '-vn', '-ac', '1', '-ar', String(ACOUSTIC_SR), '-f', 'f32le', '-'],
    { maxBuffer: 128 * 1024 * 1024 },
  );
  const fullSamples = new Float32Array(rawFull.buffer, rawFull.byteOffset, Math.floor(rawFull.byteLength / 4));

  const rawBand = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      mediaPath,
      '-vn',
      '-af',
      'highpass=f=250,lowpass=f=3500',
      '-ac',
      '1',
      '-ar',
      String(ACOUSTIC_SR),
      '-f',
      'f32le',
      '-',
    ],
    { maxBuffer: 128 * 1024 * 1024 },
  );
  const bandSamples = new Float32Array(rawBand.buffer, rawBand.byteOffset, Math.floor(rawBand.byteLength / 4));

  return buildAcousticTrackFromPcm(fullSamples, { bandSamples, sampleRate: ACOUSTIC_SR });
}

export function trackIdx(track: AcousticTrack, t: number): number {
  return Math.max(0, Math.min(track.normRms.length - 1, Math.round(t / track.hopSec)));
}

export function isTrackQuietAt(track: AcousticTrack, t: number): boolean {
  return track.normRms[trackIdx(track, t)]! < track.quietThr;
}

export function isTrackVoicedAt(track: AcousticTrack, t: number): boolean {
  return track.voiced[trackIdx(track, t)] === 1;
}

export function trackRawDbAt(track: AcousticTrack, t: number): number {
  return track.rawDb[trackIdx(track, t)]!;
}

/**
 * Extracts active voiced (or energy-active) runs inside [lo, hi], merging dips shorter than 0.10s.
 */
export function getActiveRuns(
  track: AcousticTrack,
  lo: number,
  hi: number,
  mode: 'voiced' | 'energy' = 'voiced',
): Array<[number, number]> {
  const a = trackIdx(track, Math.max(0, lo));
  const b = trackIdx(track, Math.min(track.durationSec, hi));
  if (b < a) return [];
  const runs: Array<[number, number]> = [];
  let k = a;
  while (k <= b) {
    const active = mode === 'voiced' ? track.voiced[k] === 1 : track.normRms[k]! > track.voiceThr;
    if (active) {
      let j = k;
      while (j <= b && (mode === 'voiced' ? track.voiced[j] === 1 : track.normRms[j]! > track.voiceThr)) {
        j += 1;
      }
      const s = k * track.hopSec;
      const e = j * track.hopSec;
      if (runs.length > 0 && s - runs[runs.length - 1]![1] < 0.1) {
        runs[runs.length - 1] = [runs[runs.length - 1]![0], e];
      } else {
        runs.push([s, e]);
      }
      k = j;
    } else {
      k += 1;
    }
  }
  return runs;
}

export function findQuietSettleTime(track: AcousticTrack, startSec: number, maxSec: number): number {
  const need = Math.max(1, Math.round(ACOUSTIC_GUARD_DEFAULTS.settleHoldSec / track.hopSec));
  const a = trackIdx(track, startSec);
  const b = trackIdx(track, maxSec);
  let run = 0;
  for (let k = a; k <= b; k += 1) {
    run = track.normRms[k]! < track.quietThr ? run + 1 : 0;
    if (run >= need) {
      return Number(((k - need + 1) * track.hopSec).toFixed(3));
    }
  }
  return Number(maxSec.toFixed(3));
}

export function findQuietestTime(track: AcousticTrack, lo: number, hi: number): number {
  if (hi <= lo) return Number(lo.toFixed(3));
  const a = trackIdx(track, lo);
  const b = trackIdx(track, hi);
  let bestK = a;
  let bestVal = Infinity;
  for (let k = a; k <= b; k += 1) {
    if (track.normRms[k]! < bestVal) {
      bestVal = track.normRms[k]!;
      bestK = k;
    }
  }
  return Number((bestK * track.hopSec).toFixed(3));
}

function runContaining(track: AcousticTrack, t: number): [number, number] | null {
  const runs = getActiveRuns(track, Math.max(0, t - 1.5), Math.min(track.durationSec, t + 1.5), 'voiced');
  for (const r of runs) {
    if (r[0] - 0.01 <= t && t <= r[1] + 0.01) return r;
  }
  return null;
}

function prevRunEnd(track: AcousticTrack, t: number): number {
  const runs = getActiveRuns(track, Math.max(0, t - 2.0), t, 'voiced').filter((r) => r[1] <= t + 0.01);
  return runs.length > 0 ? runs[runs.length - 1]![1] : Math.max(0, t - 2.0);
}

function nextRunStart(track: AcousticTrack, t: number): number {
  const runs = getActiveRuns(track, t, Math.min(track.durationSec, t + 2.0), 'voiced').filter(
    (r) => r[0] >= t - 0.01,
  );
  return runs.length > 0 ? runs[0]![0] : Math.min(track.durationSec, t + 2.0);
}

function wordsNear(words: TranscriptWord[], t: number, span = 0.28): string {
  const hit = words
    .filter((w) => w.endSec > t - span && w.startSec < t + span)
    .map((w) => w.word)
    .join('');
  return hit || '?';
}

function lastWordBefore(words: TranscriptWord[], outSec: number): TranscriptWord | null {
  let best: TranscriptWord | null = null;
  for (const w of words) {
    if (w.startSec < outSec + 0.02 && w.endSec <= outSec + 0.18) {
      if (!best || w.endSec > best.endSec) {
        best = w;
      }
    }
  }
  return best;
}

export function isMandarinSoftTailWord(word: string): boolean {
  const cleaned = word.replace(/[\s，。！？、；：,.!?;:'"“”‘’()（）]/g, '');
  return cleaned.length > 0 && MANDARIN_SOFT_TAIL_RE.test(cleaned);
}

function scanEdgeBlip(
  track: AcousticTrack,
  a: number,
  b: number,
  head: boolean,
): string | null {
  const runs = getActiveRuns(track, a, b, 'voiced');
  if (runs.length < 2) return null;
  const target = head ? runs[0]! : runs[runs.length - 1]!;
  const neighbor = head ? runs[1]! : runs[runs.length - 2]!;
  const dur = target[1] - target[0];
  const gap = head ? neighbor[0] - target[1] : target[0] - neighbor[1];
  if (
    (dur < ACOUSTIC_GUARD_DEFAULTS.shortBlipSec && gap >= ACOUSTIC_GUARD_DEFAULTS.shortBlipGapSec) ||
    (dur < ACOUSTIC_GUARD_DEFAULTS.longBlipSec && gap >= ACOUSTIC_GUARD_DEFAULTS.longBlipGapSec)
  ) {
    return head
      ? `段首 ${target[0].toFixed(2)}–${target[1].toFixed(2)}s 存在短声（隔 ${gap.toFixed(2)}s 接正文，疑似带出的残字或杂音）`
      : `段尾 ${target[0].toFixed(2)}–${target[1].toFixed(2)}s 存在短声（前隔 ${gap.toFixed(2)}s，疑似带出的残字或杂音）`;
  }
  return null;
}

function normalizeAnchorText(s: string): string {
  return s.replace(/[\s，。！？、；：,.!?;:'"“”‘’()（）\-—…]/g, '').toLowerCase();
}

/**
 * Evaluates a single out-point (`srcEndSec`) using the Chinese Acoustic Trio.
 */
export function evaluateOutBoundary(
  track: AcousticTrack,
  words: TranscriptWord[],
  outSec: number,
  options?: { isFinal?: boolean; tailHoldSec?: number },
): { issues: Array<{ kind: RoughCutAuditKind; level: 'warning' | 'error'; message: string }>; suggestedSec: number } {
  const issues: Array<{ kind: RoughCutAuditKind; level: 'warning' | 'error'; message: string }> = [];
  let suggested = outSec;
  const tailHoldSec = options?.tailHoldSec ?? 0.5;

  const r = !isTrackQuietAt(track, outSec) ? runContaining(track, outSec) : null;
  const rawDb = trackRawDbAt(track, outSec);
  const prevWord = lastWordBefore(words, outSec);
  const hasSoftTail = prevWord ? isMandarinSoftTailWord(prevWord.word) : false;

  if (r && outSec - r[0] < ACOUSTIC_GUARD_DEFAULTS.onsetWarnSec) {
    issues.push({
      kind: 'onset-clipped',
      level: 'error',
      message: `出点 ${outSec.toFixed(2)}s 切进了下一字开头（约「${wordsNear(words, r[0])}」），应回退至开口前静音谷底`,
    });
    const lo = prevRunEnd(track, r[0] - 0.01);
    suggested = findQuietestTime(
      track,
      Math.max(lo, r[0] - 0.4),
      Math.max(lo + 0.01, r[0] - ACOUSTIC_GUARD_DEFAULTS.nextGuardSec),
    );
  } else if (r && r[1] - outSec < ACOUSTIC_GUARD_DEFAULTS.tailWarnSec) {
    issues.push({
      kind: 'tail-clipped',
      level: 'error',
      message: `出点 ${outSec.toFixed(2)}s 落在句尾余音内（约「${wordsNear(words, outSec)}」），尾音将被截断`,
    });
    const hi = Math.min(
      r[1] + ACOUSTIC_GUARD_DEFAULTS.settleMaxSec,
      nextRunStart(track, r[1] + 0.01) - ACOUSTIC_GUARD_DEFAULTS.nextGuardSec,
      track.durationSec,
    );
    suggested = Math.max(
      findQuietSettleTime(track, r[1], hi),
      Math.min(r[1] + ACOUSTIC_GUARD_DEFAULTS.tailKeepSec, hi),
    );
  } else if (r) {
    issues.push({
      kind: 'cut-in-speech',
      level: 'error',
      message: `出点 ${outSec.toFixed(2)}s 切在浊音说话中段（约「${wordsNear(words, outSec)}」，${rawDb.toFixed(1)} dBFS），必须人工复核定位`,
    });
  } else {
    const end = prevRunEnd(track, outSec);
    if (outSec - end < 0.05) {
      const hi = Math.min(
        end + ACOUSTIC_GUARD_DEFAULTS.settleMaxSec,
        nextRunStart(track, outSec) - ACOUSTIC_GUARD_DEFAULTS.nextGuardSec,
        track.durationSec,
      );
      const settled = Math.max(
        findQuietSettleTime(track, end, hi),
        Math.min(end + ACOUSTIC_GUARD_DEFAULTS.tailKeepSec, hi),
      );
      if (settled > outSec + 0.02) {
        issues.push({
          kind: 'tail-clipped',
          level: 'warning',
          message: `出点距句尾浊音仅 ${(outSec - end).toFixed(2)}s，轻声尾字与余音易被吞掉`,
        });
        suggested = Math.max(suggested, settled);
      }
    }
  }

  // Pitfall 1 hard check: soft/voiceless Mandarin tail protection & ke < prev_word.end + 0.03
  if (prevWord) {
    const minSafeEnd = prevWord.endSec + 0.03;
    const nextVoice = nextRunStart(track, Math.max(outSec, prevWord.endSec) + 0.01);
    const maxSafeEnd = Math.min(track.durationSec, nextVoice - ACOUSTIC_GUARD_DEFAULTS.nextGuardSec);
    if (hasSoftTail) {
      const softTarget = Math.min(
        maxSafeEnd,
        Math.max(minSafeEnd, prevWord.startSec + ACOUSTIC_GUARD_DEFAULTS.softTailHoldSec),
      );
      if (outSec < prevWord.endSec || (softTarget > outSec + 0.03 && outSec < minSafeEnd + 0.04)) {
        issues.push({
          kind: 'tail-clipped',
          level: 'error',
          message: `中文轻声/清辅音尾字保护告警：尾字「${prevWord.word}」(${prevWord.startSec.toFixed(2)}–${prevWord.endSec.toFixed(2)}s) 在出点 ${outSec.toFixed(2)}s 处有被切尾风险，建议至少保到 ${softTarget.toFixed(2)}s`,
        });
        suggested = Math.max(suggested, softTarget);
      }
    } else if (outSec < minSafeEnd && prevWord.endSec <= outSec + 0.12) {
      issues.push({
        kind: 'tail-clipped',
        level: 'warning',
        message: `硬检触发：出点 ${outSec.toFixed(2)}s < prev_word.end + 0.03s（「${prevWord.word}」结束于 ${prevWord.endSec.toFixed(2)}s），需复听确认尾字完整`,
      });
      if (maxSafeEnd > minSafeEnd) {
        suggested = Math.max(suggested, Math.min(maxSafeEnd, minSafeEnd + 0.02));
      }
    }
  }

  if (rawDb > ACOUSTIC_GUARD_DEFAULTS.boundaryEnergyWarnDb && !issues.some((i) => i.kind === 'cut-in-speech')) {
    issues.push({
      kind: 'cut-in-speech',
      level: 'warning',
      message: `边界能量偏高 (${rawDb.toFixed(1)} dBFS > ${ACOUSTIC_GUARD_DEFAULTS.boundaryEnergyWarnDb} dB)，请听审确认无截断`,
    });
  }

  if (options?.isFinal && !r) {
    const lastEnd = prevRunEnd(track, outSec);
    const held = Math.min(Math.max(suggested, lastEnd + tailHoldSec), track.durationSec);
    if (held > outSec + 0.03) {
      issues.push({
        kind: 'end-abrupt',
        level: 'warning',
        message: `片尾最后一句说完仅留 ${(outSec - lastEnd).toFixed(2)}s（建议 ≥${tailHoldSec.toFixed(2)}s 防戛然而止）`,
      });
      suggested = held;
    }
  }

  const blip = scanEdgeBlip(track, Math.max(0, outSec - ACOUSTIC_GUARD_DEFAULTS.seamWindowSec), outSec, false);
  if (blip) {
    issues.push({ kind: 'edge-blip', level: 'warning', message: blip });
  }

  return { issues, suggestedSec: Number(suggested.toFixed(3)) };
}

/**
 * Evaluates a single in-point (`srcStartSec`) strictly following the unidirectional lookback rule
 * (if inside voiced speech, search ONLY backward for quiet valley — never jump forward across onset).
 */
export function evaluateInBoundary(
  track: AcousticTrack,
  words: TranscriptWord[],
  inSec: number,
): { issues: Array<{ kind: RoughCutAuditKind; level: 'warning' | 'error'; message: string }>; suggestedSec: number } {
  const issues: Array<{ kind: RoughCutAuditKind; level: 'warning' | 'error'; message: string }> = [];
  let suggested = inSec;

  const r = !isTrackQuietAt(track, inSec) ? runContaining(track, inSec) : null;
  const rawDb = trackRawDbAt(track, inSec);

  if (r && inSec - r[0] < ACOUSTIC_GUARD_DEFAULTS.onsetWarnSec) {
    issues.push({
      kind: 'onset-clipped',
      level: 'error',
      message: `入点 ${inSec.toFixed(2)}s 切掉了「${wordsNear(words, r[0])}」的字头，应单向往前退回静音谷底`,
    });
    const lo = prevRunEnd(track, r[0] - 0.01);
    const targetHi = Math.max(lo + 0.01, r[0] - ACOUSTIC_GUARD_DEFAULTS.inLeadSec);
    suggested =
      targetHi > lo
        ? findQuietestTime(track, Math.max(lo, r[0] - 0.4), targetHi)
        : Math.max(0, r[0] - 0.03);
  } else if (r && r[1] - inSec < ACOUSTIC_GUARD_DEFAULTS.tailWarnSec) {
    // Even if near a previous tail, warn clearly; unidirectional rule prefers clean gap after previous run only if it's truly prior speech
    issues.push({
      kind: 'cut-in-speech',
      level: 'warning',
      message: `入点 ${inSec.toFixed(2)}s 带进了前一句尾音（约「${wordsNear(words, inSec)}」），建议人工复听或向后移至下句开口前静音处`,
    });
    const nxt = nextRunStart(track, r[1] + 0.01);
    if (nxt > r[1] + 0.05) {
      suggested = findQuietestTime(
        track,
        r[1] + 0.02,
        Math.max(r[1] + 0.03, nxt - ACOUSTIC_GUARD_DEFAULTS.inLeadSec),
      );
    }
  } else if (r) {
    // Strictly unidirectional lookback: never jump forward over active speech
    issues.push({
      kind: 'cut-in-speech',
      level: 'error',
      message: `入点 ${inSec.toFixed(2)}s 落在浊音说话中段（约「${wordsNear(words, inSec)}」），已按单向原则建议往前退至起音前静音，请人工确认`,
    });
    const lo = prevRunEnd(track, r[0] - 0.01);
    suggested = findQuietestTime(
      track,
      Math.max(lo, r[0] - 0.35),
      Math.max(lo + 0.01, r[0] - ACOUSTIC_GUARD_DEFAULTS.inLeadSec),
    );
  } else if (rawDb > ACOUSTIC_GUARD_DEFAULTS.boundaryEnergyWarnDb) {
    issues.push({
      kind: 'cut-in-speech',
      level: 'warning',
      message: `入点边界能量偏高 (${rawDb.toFixed(1)} dBFS > ${ACOUSTIC_GUARD_DEFAULTS.boundaryEnergyWarnDb} dB)，请听审确认无吞字头`,
    });
  }

  const blip = scanEdgeBlip(track, inSec, Math.min(track.durationSec, inSec + ACOUSTIC_GUARD_DEFAULTS.seamWindowSec), true);
  if (blip) {
    issues.push({ kind: 'edge-blip', level: 'warning', message: blip });
  }

  return { issues, suggestedSec: Number(Math.max(0, suggested).toFixed(3)) };
}

/**
 * Measures combined audible pause duration across a jump cut (tail silence + next lead silence).
 */
export function measureJumpCutPauseSec(track: AcousticTrack, prevOutSec: number, nextInSec: number): number {
  const tailSilence = Math.max(0, prevOutSec - prevRunEnd(track, prevOutSec));
  const headSilence = Math.max(0, nextRunStart(track, nextInSec) - nextInSec);
  return Number((tailSilence + headSilence).toFixed(3));
}

/**
 * Audits an entire RoughCutPlan non-destructively against an AcousticTrack and word timings.
 * Never mutates the plan; returns structured issues + read-only snap suggestions.
 */
export function auditRoughCutPlan(params: {
  plan: RoughCutPlan;
  track: AcousticTrack;
  words?: TranscriptWord[];
}): RoughCutAuditReport {
  const { plan, track } = params;
  const words = params.words ?? [];
  const issues: RoughCutAuditIssue[] = [];
  const suggestions: RoughCutSnapSuggestion[] = [];
  const elongatedWords: RoughCutAuditReport['elongatedWords'] = [];

  const keepIndices = plan.segments
    .map((s, idx) => (s.kind === 'keep' ? idx : -1))
    .filter((idx) => idx >= 0);

  let editedCursor = 0;
  let jumpCutCount = 0;
  const editedStartByIdx = new Map<number, number>();
  for (let i = 0; i < plan.segments.length; i += 1) {
    const s = plan.segments[i]!;
    editedStartByIdx.set(i, editedCursor);
    editedCursor += s.kind === 'gap' ? (s.gapDurationSec ?? 0) : Math.max(0, s.srcEndSec - s.srcStartSec);
  }

  for (let ki = 0; ki < keepIndices.length; ki += 1) {
    const segIdx = keepIndices[ki]!;
    const seg = plan.segments[segIdx]!;
    const prevKeepIdx = ki > 0 ? keepIndices[ki - 1]! : -1;
    const prevKeep = prevKeepIdx >= 0 ? plan.segments[prevKeepIdx]! : null;
    const isFinalKeep = ki === keepIndices.length - 1;
    const dur = seg.srcEndSec - seg.srcStartSec;
    const segEditedStart = editedStartByIdx.get(segIdx) ?? 0;

    // 1. Micro-fragment check (< 1.0s)
    if (dur < ACOUSTIC_GUARD_DEFAULTS.microFragmentSec) {
      issues.push({
        level: 'warning',
        kind: 'micro-fragment',
        segmentId: seg.id,
        atSrcSec: seg.srcStartSec,
        atEditedSec: Number(segEditedStart.toFixed(3)),
        message: `${seg.id}: 保留段仅 ${dur.toFixed(2)}s (< ${ACOUSTIC_GUARD_DEFAULTS.microFragmentSec}s)，疑似撞刀或被剪碎的片段`,
      });
    }

    // 2. Anchor text drift verification (Pitfall 5)
    if (words.length > 0 && seg.anchorStartText) {
      const actualHead = normalizeAnchorText(wordsNear(words, seg.srcStartSec + 0.25, 0.8));
      const wantHead = normalizeAnchorText(seg.anchorStartText);
      if (wantHead.length >= 2 && actualHead && !actualHead.includes(wantHead.slice(0, Math.min(4, wantHead.length)))) {
        issues.push({
          level: 'error',
          kind: 'anchor-mismatch',
          segmentId: seg.id,
          atSrcSec: seg.srcStartSec,
          atEditedSec: Number(segEditedStart.toFixed(3)),
          message: `${seg.id}: 起始文本锚点不匹配（期望含「${seg.anchorStartText}」，实际 ${seg.srcStartSec.toFixed(2)}s 附近为「${wordsNear(words, seg.srcStartSec + 0.25, 0.8)}」），谨防切点错位`,
        });
      }
    }
    if (words.length > 0 && seg.anchorEndText) {
      const actualTail = normalizeAnchorText(wordsNear(words, Math.max(seg.srcStartSec, seg.srcEndSec - 0.25), 0.8));
      const wantTail = normalizeAnchorText(seg.anchorEndText);
      if (wantTail.length >= 2 && actualTail && !actualTail.includes(wantTail.slice(-Math.min(4, wantTail.length)))) {
        issues.push({
          level: 'error',
          kind: 'anchor-mismatch',
          segmentId: seg.id,
          atSrcSec: seg.srcEndSec,
          atEditedSec: Number((segEditedStart + dur).toFixed(3)),
          message: `${seg.id}: 结束文本锚点不匹配（期望含「${seg.anchorEndText}」，实际 ${seg.srcEndSec.toFixed(2)}s 附近为「${wordsNear(words, Math.max(seg.srcStartSec, seg.srcEndSec - 0.25), 0.8)}」），谨防切点错位`,
        });
      }
    }

    // 3. Scan elongated words (>= 0.65s) inside this kept segment (Pitfall 3)
    for (const w of words) {
      const mid = (w.startSec + w.endSec) * 0.5;
      if (mid >= seg.srcStartSec && mid <= seg.srcEndSec) {
        const wDur = Number((w.endSec - w.startSec).toFixed(3));
        if (wDur >= ACOUSTIC_GUARD_DEFAULTS.elongatedWordSec) {
          elongatedWords.push({
            word: w.word,
            startSec: w.startSec,
            endSec: w.endSec,
            durationSec: wDur,
            segmentId: seg.id,
          });
          issues.push({
            level: 'warning',
            kind: 'elongated-word',
            segmentId: seg.id,
            atSrcSec: w.startSec,
            atEditedSec: Number((segEditedStart + (w.startSec - seg.srcStartSec)).toFixed(3)),
            message: `${seg.id}: 异常拉长词「${w.word}」(${wDur.toFixed(2)}s ≥ ${ACOUSTIC_GUARD_DEFAULTS.elongatedWordSec}s)，请听审是否被 Whisper 吞掉句中重说/口吃`,
          });
        }
      }
    }

    // 4. Evaluate in-point (skip if seamlessly contiguous with previous keep segment)
    const isContiguousFromPrev =
      prevKeep !== null && prevKeepIdx === segIdx - 1 && Math.abs(seg.srcStartSec - prevKeep.srcEndSec) < 1e-3;
    let sugStart = seg.srcStartSec;
    const segReasons: string[] = [];

    if (!isContiguousFromPrev && (ki > 0 || seg.srcStartSec > 0.05)) {
      const inEval = evaluateInBoundary(track, words, seg.srcStartSec);
      for (const it of inEval.issues) {
        issues.push({
          ...it,
          segmentId: seg.id,
          atSrcSec: seg.srcStartSec,
          atEditedSec: Number(segEditedStart.toFixed(3)),
        });
      }
      if (Math.abs(inEval.suggestedSec - seg.srcStartSec) > 0.02) {
        sugStart = inEval.suggestedSec;
        segReasons.push(`入点 ${seg.srcStartSec.toFixed(2)} → ${sugStart.toFixed(2)}`);
      }
    }

    // 5. Evaluate out-point
    const nextKeepIdx = ki + 1 < keepIndices.length ? keepIndices[ki + 1]! : -1;
    const nextKeep = nextKeepIdx >= 0 ? plan.segments[nextKeepIdx]! : null;
    const isContiguousToNext =
      nextKeep !== null && nextKeepIdx === segIdx + 1 && Math.abs(nextKeep.srcStartSec - seg.srcEndSec) < 1e-3;

    let sugEnd = seg.srcEndSec;
    if (!isContiguousToNext) {
      const outEval = evaluateOutBoundary(track, words, seg.srcEndSec, {
        isFinal: isFinalKeep,
        tailHoldSec: plan.pacingPolicy.tailHoldSec,
      });
      for (const it of outEval.issues) {
        issues.push({
          ...it,
          segmentId: seg.id,
          atSrcSec: seg.srcEndSec,
          atEditedSec: Number((segEditedStart + dur).toFixed(3)),
        });
      }
      if (Math.abs(outEval.suggestedSec - seg.srcEndSec) > 0.02) {
        sugEnd = outEval.suggestedSec;
        segReasons.push(`出点 ${seg.srcEndSec.toFixed(2)} → ${sugEnd.toFixed(2)}`);
      }
    }

    // 6. Jump-cut pause check against previous keep segment (when adjacent & discontinuous)
    let beforePauseSec: number | undefined;
    let afterPauseSec: number | undefined;
    if (prevKeep && prevKeepIdx === segIdx - 1 && !isContiguousFromPrev) {
      jumpCutCount += 1;
      const pause = measureJumpCutPauseSec(track, prevKeep.srcEndSec, seg.srcStartSec);
      beforePauseSec = pause;
      const prevSug = suggestions.find((s) => s.segmentId === prevKeep.id);
      const effPrevEnd = prevSug ? prevSug.suggestedSrcEndSec : prevKeep.srcEndSec;
      afterPauseSec = measureJumpCutPauseSec(track, effPrevEnd, sugStart);

      if (pause < ACOUSTIC_GUARD_DEFAULTS.pauseMinSec) {
        issues.push({
          level: 'warning',
          kind: 'pause-too-short',
          segmentId: seg.id,
          atSrcSec: seg.srcStartSec,
          atEditedSec: Number(segEditedStart.toFixed(3)),
          message: `${prevKeep.id}→${seg.id} 跳接停顿仅 ${pause.toFixed(2)}s (< ${ACOUSTIC_GUARD_DEFAULTS.pauseMinSec}s，目标 0.35–0.50s，听感会偏急)`,
        });
      } else if (pause > ACOUSTIC_GUARD_DEFAULTS.pauseMaxSec) {
        issues.push({
          level: 'warning',
          kind: 'pause-too-long',
          segmentId: seg.id,
          atSrcSec: seg.srcStartSec,
          atEditedSec: Number(segEditedStart.toFixed(3)),
          message: `${prevKeep.id}→${seg.id} 跳接停顿 ${pause.toFixed(2)}s (> ${ACOUSTIC_GUARD_DEFAULTS.pauseMaxSec}s，偏长)`,
        });
      }
    }

    if (segReasons.length > 0 && sugEnd > sugStart + 0.05) {
      suggestions.push({
        segmentId: seg.id,
        origSrcStartSec: seg.srcStartSec,
        origSrcEndSec: seg.srcEndSec,
        suggestedSrcStartSec: sugStart,
        suggestedSrcEndSec: sugEnd,
        reasons: segReasons,
        ...(beforePauseSec !== undefined ? { beforePauseSec } : {}),
        ...(afterPauseSec !== undefined ? { afterPauseSec } : {}),
      });
    }
  }

  const hasErrors = issues.some((i) => i.level === 'error');
  return {
    segmentCount: plan.segments.length,
    keepSegmentCount: keepIndices.length,
    jumpCutCount,
    issues,
    suggestions,
    elongatedWords,
    pass: !hasErrors,
  };
}

/**
 * Applies snap suggestions safely by matching segment ID + timestamp tolerance (< 1.5s),
 * never blindly overwriting cuts by array index (Pitfall 5).
 */
export function applyAnchorSafeSnap(
  plan: RoughCutPlan,
  suggestions: RoughCutSnapSuggestion[],
  toleranceSec = 1.5,
): { plan: RoughCutPlan; appliedCount: number; skipped: string[] } {
  const sugById = new Map(suggestions.map((s) => [s.segmentId, s]));
  let appliedCount = 0;
  const skipped: string[] = [];

  const nextSegments: RoughCutSegment[] = plan.segments.map((seg) => {
    const sug = sugById.get(seg.id);
    if (!sug || seg.kind !== 'keep') return seg;
    if (
      Math.abs(seg.srcStartSec - sug.origSrcStartSec) > toleranceSec ||
      Math.abs(seg.srcEndSec - sug.origSrcEndSec) > toleranceSec
    ) {
      skipped.push(`${seg.id}: 时间戳偏移超过容差 ${toleranceSec}s，拒绝覆写以防错位`);
      return seg;
    }
    if (sug.suggestedSrcEndSec <= sug.suggestedSrcStartSec + 0.05) {
      skipped.push(`${seg.id}: 建议区间无效 (${sug.suggestedSrcStartSec}–${sug.suggestedSrcEndSec})`);
      return seg;
    }
    appliedCount += 1;
    return {
      ...seg,
      srcStartSec: Number(sug.suggestedSrcStartSec.toFixed(3)),
      srcEndSec: Number(sug.suggestedSrcEndSec.toFixed(3)),
    };
  });

  return {
    plan: {
      ...plan,
      segments: nextSegments,
    },
    appliedCount,
    skipped,
  };
}

function stripForSeamDiff(raw: string): string {
  return raw.replace(/[\s,.。，?？!！、：:；;“”"'（）()\-—…啊呃嗯哦呢]/gu, '').toLowerCase();
}

/**
 * Compares expected text around a jump-cut seam vs re-transcribed 3s seam audio
 * (normalizing AI/tech terminology first via `terms.ts` so Cloud/Claude don't false-alarm).
 */
export function compareSeamTranscript(
  expectedText: string,
  heardText: string,
  dict: TermDictionary = DEFAULT_TERM_DICTIONARY,
): SeamDiffResult {
  const wNorm = stripForSeamDiff(applyTermDictionary(expectedText, { dict }).text);
  const gNorm = stripForSeamDiff(applyTermDictionary(heardText, { dict }).text);
  if (!wNorm || !gNorm) {
    return { extra: [], missing: [], expectedClean: wNorm, heardClean: gNorm };
  }

  // Compute LCS-based matching anchor blocks (size >= 2)
  const wChars = Array.from(wNorm);
  const gChars = Array.from(gNorm);
  const m = wChars.length;
  const n = gChars.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (wChars[i] === gChars[j]) {
        dp[i]![j] = dp[i + 1]![j + 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
      }
    }
  }

  const matchedPairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (wChars[i] === gChars[j]) {
      matchedPairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      i += 1;
    } else {
      j += 1;
    }
  }

  // Group contiguous matches into blocks of length >= 2
  const blocks: Array<{ a: number; b: number; size: number }> = [];
  for (const [ai, bi] of matchedPairs) {
    const last = blocks[blocks.length - 1];
    if (last && ai === last.a + last.size && bi === last.b + last.size) {
      last.size += 1;
    } else {
      blocks.push({ a: ai, b: bi, size: 1 });
    }
  }
  const anchors = blocks.filter((blk) => blk.size >= 2);
  const extra: string[] = [];
  const missing: string[] = [];

  for (let k = 0; k < anchors.length - 1; k += 1) {
    const x = anchors[k]!;
    const y = anchors[k + 1]!;
    const wi = wChars.slice(x.a + x.size, y.a).join('');
    const gi = gChars.slice(x.b + x.size, y.b).join('');
    if (gi.length > wi.length) {
      extra.push(gi);
    } else {
      const wiCjk = wi.replace(/[a-z0-9]/g, '');
      const giCjk = gi.replace(/[a-z0-9]/g, '');
      if (wiCjk.length >= giCjk.length + 2) {
        missing.push(wi);
      }
    }
  }

  return { extra, missing, expectedClean: wNorm, heardClean: gNorm };
}
