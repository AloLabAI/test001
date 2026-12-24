/**
 * Clean-room MIT Audio-Beat & Vocal Prosody Analyzer.
 * Extracts vocal emphasis peaks, dramatic pause breaks, and per-cue speaking pace
 * from mono PCM audio (via ffmpeg or direct Float32Array for offline deterministic tests).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  AudioProsodySchema,
  type AudioProsody,
  type ProsodyCuePace,
  type ProsodyEmphasisPeak,
  type ProsodyPauseBreak,
  type TranscriptCue,
  type TranscriptFile,
} from '@studio/schema';

function median(values: number[]): number {
  if (values.length === 0) return -60;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function countSpokenChars(text: string): number {
  return text.replace(/[\s，。！？、；：“”‘’（）()《》【】\[\],.!?;:'"\-—…]/g, '').length;
}

/**
 * Pure deterministic prosody analysis on mono float32 PCM samples.
 */
export function analyzeAudioProsodyFromPcm(
  samples: Float32Array,
  options?: {
    sampleRate?: number;
    windowSec?: number;
    cues?: TranscriptCue[];
    minPeakSpacingSec?: number;
    minPauseSec?: number;
  },
): AudioProsody {
  const sampleRate = options?.sampleRate ?? 8000;
  const windowSec = options?.windowSec ?? 0.05;
  const minPeakSpacingSec = options?.minPeakSpacingSec ?? 1.8;
  const minPauseSec = options?.minPauseSec ?? 0.35;
  const cues = options?.cues ?? [];

  const winSamples = Math.max(1, Math.round(sampleRate * windowSec));
  const winCount = Math.floor(samples.length / winSamples);
  const dbSeries: number[] = [];

  for (let w = 0; w < winCount; w += 1) {
    const start = w * winSamples;
    let sumSq = 0;
    for (let i = 0; i < winSamples; i += 1) {
      const s = samples[start + i] ?? 0;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / winSamples);
    const db = 20 * Math.log10(Math.max(1e-6, rms));
    dbSeries.push(db);
  }

  // Smooth slightly with 3-window moving average so transient clicks aren't mistaken for vocal stress
  const smoothed = dbSeries.map((v, i) => {
    const prev = dbSeries[Math.max(0, i - 1)] ?? v;
    const next = dbSeries[Math.min(dbSeries.length - 1, i + 1)] ?? v;
    return prev * 0.25 + v * 0.5 + next * 0.25;
  });

  const activeDb = smoothed.filter((db) => db > -46);
  const medianDb = activeDb.length > 0 ? median(activeDb) : -40;

  // 1. Detect vocal emphasis peaks (non-max suppressed across minPeakSpacingSec)
  const rawPeaks: Array<{ atSec: number; dbAboveMedian: number }> = [];
  for (let i = 1; i < smoothed.length - 1; i += 1) {
    const val = smoothed[i]!;
    if (val >= smoothed[i - 1]! && val >= smoothed[i + 1]!) {
      const above = val - medianDb;
      if (above >= 4.2 && val > -32) {
        rawPeaks.push({
          atSec: Number(((i + 0.5) * windowSec).toFixed(3)),
          dbAboveMedian: Number(above.toFixed(2)),
        });
      }
    }
  }

  rawPeaks.sort((a, b) => b.dbAboveMedian - a.dbAboveMedian);
  const chosenPeaks: Array<{ atSec: number; dbAboveMedian: number }> = [];
  for (const cand of rawPeaks) {
    if (chosenPeaks.some((p) => Math.abs(p.atSec - cand.atSec) < minPeakSpacingSec)) {
      continue;
    }
    chosenPeaks.push(cand);
  }
  chosenPeaks.sort((a, b) => a.atSec - b.atSec);

  // Dual-track emphasis peak grading:
  // 1) Absolute strong peak (>= 7.2 dB above median) always qualifies as 'high'
  // 2) Adaptive percentile promotion for loudness-compressed/normalized talking-head voiceovers
  //    where peaks rarely exceed +7.2 dB: promote the top ~20% peaks (>= 4.8 dB and >= peakMedian + 0.35 dB)
  //    so acoustic punch-in / snapToBeat / punch-out cadence stays alive.
  const ABSOLUTE_HIGH_DB = 7.2;
  const absHighCount = chosenPeaks.filter((p) => p.dbAboveMedian >= ABSOLUTE_HIGH_DB).length;
  const adaptiveHighTimes = new Set<number>();
  if (chosenPeaks.length >= 4 && absHighCount < Math.min(2, Math.floor(chosenPeaks.length / 4))) {
    const peakMedianDb = median(chosenPeaks.map((p) => p.dbAboveMedian));
    const targetCount = Math.min(6, Math.max(2, Math.round(chosenPeaks.length * 0.2)));
    const ranked = [...chosenPeaks].sort((a, b) => b.dbAboveMedian - a.dbAboveMedian);
    for (const p of ranked) {
      if (adaptiveHighTimes.size >= targetCount) break;
      if (p.dbAboveMedian >= 4.8 && p.dbAboveMedian >= peakMedianDb + 0.35) {
        adaptiveHighTimes.add(p.atSec);
      }
    }
  }

  const emphasisPeaks: ProsodyEmphasisPeak[] = chosenPeaks.map((p) => {
    const matchCue = cues.find((c) => p.atSec >= c.startSec - 0.1 && p.atSec <= c.endSec + 0.1);
    const isHigh = p.dbAboveMedian >= ABSOLUTE_HIGH_DB || adaptiveHighTimes.has(p.atSec);
    return {
      atSec: p.atSec,
      dbAboveMedian: p.dbAboveMedian,
      strength: isHigh ? 'high' : 'mid',
      suggestedMove: isHigh ? 'punch-in' : 'accent-cue',
      ...(matchCue ? { cueIndex: matchCue.index } : {}),
    };
  });

  // 2. Detect internal speech pause breaks (>= minPauseSec)
  const silenceThresholdDb = Math.min(-34, medianDb - 16);
  const pauseBreaks: ProsodyPauseBreak[] = [];
  const totalSec = winCount * windowSec;
  let silenceStart = -1;

  for (let i = 0; i <= smoothed.length; i += 1) {
    const isSilent = i < smoothed.length ? smoothed[i]! < silenceThresholdDb : false;
    if (isSilent && silenceStart < 0) {
      silenceStart = i;
    } else if (!isSilent && silenceStart >= 0) {
      const startSec = Number((silenceStart * windowSec).toFixed(3));
      const endSec = Number((i * windowSec).toFixed(3));
      const durationSec = Number((endSec - startSec).toFixed(3));
      // Ignore leading/trailing video pad silence
      if (durationSec >= minPauseSec && startSec > 0.2 && endSec < totalSec - 0.2) {
        pauseBreaks.push({
          startSec,
          endSec,
          durationSec,
          suggestedAction: durationSec >= 0.65 ? 'reframe-slide' : 'beat-pause',
        });
      }
      silenceStart = -1;
    }
  }

  // 3. Per-cue speaking pace profile
  const paceProfile: ProsodyCuePace[] = [];
  if (cues.length > 0) {
    const rates = cues.map((c) => {
      const dur = Math.max(0.25, c.endSec - c.startSec);
      return countSpokenChars(c.text) / dur;
    });
    const medRate = Math.max(1.5, median(rates));
    for (let i = 0; i < cues.length; i += 1) {
      const rate = rates[i]!;
      const ratio = rate / medRate;
      paceProfile.push({
        cueIndex: cues[i]!.index,
        charsPerSec: Number(rate.toFixed(2)),
        pace: ratio < 0.78 ? 'slow' : ratio > 1.28 ? 'fast' : 'normal',
      });
    }
  }

  return AudioProsodySchema.parse({
    sampleRate,
    windowSec,
    medianDb: Number(medianDb.toFixed(2)),
    emphasisPeaks,
    pauseBreaks,
    paceProfile,
  });
}

/**
 * Probes an A-roll video file via ffmpeg mono 8kHz PCM decoding and returns its AudioProsody timeline.
 * Gracefully returns null if ffmpeg is absent or the video lacks an audio stream.
 */
export function probeAudioProsody(
  videoPath: string,
  cues?: TranscriptCue[],
  options?: { sampleRate?: number },
): AudioProsody | null {
  const sampleRate = options?.sampleRate ?? 8000;
  const res = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      videoPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      String(sampleRate),
      '-f',
      'f32le',
      'pipe:1',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );

  if (res.status !== 0 || !res.stdout || res.stdout.byteLength < sampleRate * 4 * 0.25) {
    return null;
  }

  const buf = res.stdout as Buffer;
  const alignedLen = Math.floor(buf.byteLength / 4);
  const samples = new Float32Array(alignedLen);
  for (let i = 0; i < alignedLen; i += 1) {
    samples[i] = buf.readFloatLE(i * 4);
  }
  return analyzeAudioProsodyFromPcm(samples, { sampleRate, cues });
}

/**
 * Resolves AudioProsody from either inline `transcript.prosody` (legacy / in-memory tests)
 * or externalized `transcript.prosodyPath` (e.g. `assets/prosody.json`) to keep transcript.json
 * compact for LLM context efficiency.
 */
export function resolveTranscriptProsody(
  projectDir: string | undefined,
  transcript: TranscriptFile | null | undefined,
): AudioProsody | undefined {
  if (!transcript) return undefined;
  if (transcript.prosody) return transcript.prosody;
  if (!transcript.prosodyPath || !projectDir) return undefined;
  const resolved = path.isAbsolute(transcript.prosodyPath)
    ? transcript.prosodyPath
    : path.resolve(projectDir, transcript.prosodyPath);
  if (!fs.existsSync(resolved)) return undefined;
  try {
    return AudioProsodySchema.parse(JSON.parse(fs.readFileSync(resolved, 'utf8')));
  } catch {
    return undefined;
  }
}

/**
 * Serializes `transcript.json` with one compact JSON object per cue / jump-cut line
 * to save ~60% whitespace tokens while preserving human readability and 100% JSON validity.
 */
export function formatCompactTranscriptJson(transcript: TranscriptFile): string {
  const formatInlineArray = (items: readonly unknown[]): string => {
    if (items.length === 0) return '[]';
    return '[\n' + items.map((it) => `    ${JSON.stringify(it)}`).join(',\n') + '\n  ]';
  };
  const entries: string[] = [
    `  "projectId": ${JSON.stringify(transcript.projectId)}`,
    `  "sourceSrt": ${JSON.stringify(transcript.sourceSrt)}`,
    `  "durationSec": ${JSON.stringify(transcript.durationSec)}`,
    `  "cues": ${formatInlineArray(transcript.cues)}`,
  ];
  if (transcript.wordsPath) {
    entries.push(`  "wordsPath": ${JSON.stringify(transcript.wordsPath)}`);
  }
  if (transcript.words && transcript.words.length > 0) {
    entries.push(`  "words": ${formatInlineArray(transcript.words)}`);
  }
  if (transcript.termConfirmations && transcript.termConfirmations.length > 0) {
    entries.push(`  "termConfirmations": ${formatInlineArray(transcript.termConfirmations)}`);
  }
  if (transcript.prosodyPath) {
    entries.push(`  "prosodyPath": ${JSON.stringify(transcript.prosodyPath)}`);
  }
  if (transcript.prosody) {
    const p = transcript.prosody;
    const pLines = [
      `    "sampleRate": ${JSON.stringify(p.sampleRate)}`,
      `    "windowSec": ${JSON.stringify(p.windowSec)}`,
      `    "medianDb": ${JSON.stringify(p.medianDb)}`,
      `    "emphasisPeaks": ${p.emphasisPeaks.length === 0 ? '[]' : '[\n' + p.emphasisPeaks.map((it) => `      ${JSON.stringify(it)}`).join(',\n') + '\n    ]'}`,
      `    "pauseBreaks": ${p.pauseBreaks.length === 0 ? '[]' : '[\n' + p.pauseBreaks.map((it) => `      ${JSON.stringify(it)}`).join(',\n') + '\n    ]'}`,
      `    "paceProfile": ${p.paceProfile.length === 0 ? '[]' : '[\n' + p.paceProfile.map((it) => `      ${JSON.stringify(it)}`).join(',\n') + '\n    ]'}`,
    ];
    entries.push(`  "prosody": {\n${pLines.join(',\n')}\n  }`);
  }
  if (transcript.roughCutJumpCuts && transcript.roughCutJumpCuts.length > 0) {
    entries.push(`  "roughCutJumpCuts": ${formatInlineArray(transcript.roughCutJumpCuts)}`);
  }
  return `{\n${entries.join(',\n')}\n}\n`;
}
