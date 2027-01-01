import fs from 'node:fs';
import path from 'node:path';
import { decodeFfmpegMonoFloat32 } from './ffmpeg-pcm.ts';
import type { AudioClip, SfxTier, TranscriptCue } from '@studio/schema';

export type PostMixCueGrade = 'unmasked' | 'audible' | 'masked';

export interface PostMixCueAssessment {
  id: string;
  cat?: string;
  atSec: number;
  voiceRmsDb: number;
  residualPeakDb: number;
  grade: PostMixCueGrade;
}

export interface PostMixAudibilityReport {
  durationSec: number;
  lagSamples: number;
  lagMs: number;
  totalCues: number;
  unmaskedCount: number;
  audibleCount: number;
  maskedCount: number;
  maskedRatio: number;
  speechGapCount: number | null;
  minUnmaskedRequired: number;
  cues: PostMixCueAssessment[];
  warnings: string[];
  pass: boolean;
}

export type SfxAuditWarningKind = 'masking' | 'dense' | 'collision' | 'repeat';

export interface SfxAuditWarning {
  atSec: number;
  kind: SfxAuditWarningKind;
  message: string;
}

export interface SfxAuditReport {
  durationSec: number;
  totalClips: number;
  mainCount: number;
  sfxPerMin: number;
  avgMainGapSec: number | null;
  warnings: SfxAuditWarning[];
  pass: boolean;
  svgPath?: string;
}

const AUDIT_SR = 16000;
const HOP_SEC = 0.05;

const MASKING_LIMIT_DB: Record<SfxTier, number> = {
  main: 9,
  support: 3,
  ambient: -3,
};

function decodeMono16k(absPath: string, highpass120: boolean): Float32Array {
  const af = highpass120 ? ['-af', 'highpass=f=120'] : [];
  return decodeFfmpegMonoFloat32([
    '-v',
    'error',
    '-i',
    absPath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    String(AUDIT_SR),
    ...af,
    '-f',
    'f32le',
  ]);
}

export function computeHopRmsDb(samples: Float32Array, sr = AUDIT_SR, hopSec = HOP_SEC): Float32Array {
  const step = Math.max(1, Math.round(sr * hopSec));
  const numHops = Math.floor(samples.length / step);
  const out = new Float32Array(numHops);
  for (let h = 0; h < numHops; h += 1) {
    let sumSq = 0;
    const base = h * step;
    for (let i = 0; i < step; i += 1) {
      const s = samples[base + i]!;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / step + 1e-10);
    out[h] = 20 * Math.log10(rms);
  }
  return out;
}

/**
 * Pure digital-ear audit checking 4 concrete SFX mix hazards:
 * 1. `masking`  — SFX peak window exceeds active speech RMS above tier budget
 * 2. `dense`    — >3 main SFX inside any 4-second window
 * 3. `collision`— two main SFX separated by <0.25s
 * 4. `repeat`   — identical SFX file repeated within 8.0s
 */
export function evaluateSfxAudit(params: {
  clips: AudioClip[];
  voiceDb: Float32Array;
  sfxClipDbCurves: Float32Array[];
  durationSec: number;
  hopSec?: number;
}): SfxAuditReport {
  const { clips, voiceDb, sfxClipDbCurves, durationSec } = params;
  const hopSec = params.hopSec ?? HOP_SEC;
  const sfxClips = clips.filter((c) => c.kind === 'sfx');
  const rawWarnings: SfxAuditWarning[] = [];

  // 1. Voice masking check (only where voice is actively speaking > -38 dBFS)
  for (let i = 0; i < sfxClips.length; i += 1) {
    const clip = sfxClips[i]!;
    const curve = sfxClipDbCurves[i];
    if (!curve || curve.length === 0) continue;

    const peakOffset = clip.peakAtSec ?? 0;
    const winStartSec = Math.max(0, clip.startSec + Math.max(0, peakOffset - 0.1));
    const a = Math.floor(winStartSec / hopSec);
    const b = Math.min(voiceDb.length, curve.length, a + Math.max(2, Math.round(0.3 / hopSec)));
    const tier: SfxTier = clip.tier ?? 'main';
    const limit = MASKING_LIMIT_DB[tier];

    let maxDiff = -Infinity;
    for (let k = a; k < b; k += 1) {
      const v = voiceDb[k]!;
      if (v > -38) {
        const diff = curve[k]! - v;
        if (diff > maxDiff) maxDiff = diff;
      }
    }
    if (maxDiff > limit) {
      const at = clip.atSec ?? clip.startSec;
      rawWarnings.push({
        atSec: at,
        kind: 'masking',
        message: `盖人声：${clip.cat ?? clip.id} (${tier}) 高于人声 ${maxDiff >= 0 ? '+' : ''}${maxDiff.toFixed(1)} dB（上限 +${limit} dB）`,
      });
    }
  }

  // 2. Too dense (>3 main actions inside 4s) & 3. Main collision (<0.25s)
  const mains = sfxClips
    .filter((c) => (c.tier ?? 'main') === 'main')
    .sort((a, b) => (a.atSec ?? a.startSec) - (b.atSec ?? b.startSec));

  for (const m of mains) {
    const at = m.atSec ?? m.startSec;
    const count4s = mains.filter((q) => {
      const qAt = q.atSec ?? q.startSec;
      return qAt >= at && qAt < at + 4.0;
    }).length;
    if (count4s > 3) {
      rawWarnings.push({
        atSec: at,
        kind: 'dense',
        message: `太密：${at.toFixed(1)}s 起 4 秒内出现 ${count4s} 个主动作音效（上限 3 个）`,
      });
    }
  }

  for (let i = 1; i < mains.length; i += 1) {
    const prevAt = mains[i - 1]!.atSec ?? mains[i - 1]!.startSec;
    const currAt = mains[i]!.atSec ?? mains[i]!.startSec;
    if (currAt - prevAt < 0.25) {
      rawWarnings.push({
        atSec: currAt,
        kind: 'collision',
        message: `撞车：两个主动作间隔仅 ${(currAt - prevAt).toFixed(2)}s (<0.25s)`,
      });
    }
  }

  // 4. Same file repeated within 8s
  const sortedAll = [...sfxClips].sort((a, b) => (a.atSec ?? a.startSec) - (b.atSec ?? b.startSec));
  for (let i = 0; i < sortedAll.length; i += 1) {
    const a = sortedAll[i]!;
    const aAt = a.atSec ?? a.startSec;
    for (let j = i + 1; j < sortedAll.length; j += 1) {
      const b = sortedAll[j]!;
      const bAt = b.atSec ?? b.startSec;
      if (bAt - aAt > 8.0) break;
      if (b.src === a.src) {
        rawWarnings.push({
          atSec: bAt,
          kind: 'repeat',
          message: `重复：${b.src} 在 ${(bAt - aAt).toFixed(1)}s 内连续使用两次`,
        });
      }
    }
  }

  // Deduplicate warnings by (rounded time, kind)
  const seen = new Set<string>();
  const warnings: SfxAuditWarning[] = [];
  for (const w of rawWarnings.sort((x, y) => x.atSec - y.atSec)) {
    const key = `${w.atSec.toFixed(1)}:${w.kind}`;
    if (!seen.has(key)) {
      seen.add(key);
      warnings.push(w);
    }
  }

  const minutes = Math.max(1 / 60, durationSec / 60);
  const sfxPerMin = Number((sfxClips.length / minutes).toFixed(1));
  let avgMainGapSec: number | null = null;
  if (mains.length >= 2) {
    const span = (mains[mains.length - 1]!.atSec ?? mains[mains.length - 1]!.startSec) -
      (mains[0]!.atSec ?? mains[0]!.startSec);
    avgMainGapSec = Number((span / (mains.length - 1)).toFixed(2));
  }

  return {
    durationSec,
    totalClips: sfxClips.length,
    mainCount: mains.length,
    sfxPerMin,
    avgMainGapSec,
    warnings,
    pass: warnings.length === 0,
  };
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Generates a dependency-free dark-mode vector SVG timeline chart showing:
 * - Gray voice RMS envelope
 * - Amber (main), Ice-blue (support), Slate (ambient) SFX cue pins & pre-roll bars
 * - Bright red warning callouts at exact offending timestamps
 */
export function renderSfxTimelineSvg(params: {
  title: string;
  clips: AudioClip[];
  voiceDb: Float32Array;
  warnings: SfxAuditWarning[];
  durationSec: number;
  hopSec?: number;
}): string {
  const { title, clips, voiceDb, warnings, durationSec } = params;
  const hopSec = params.hopSec ?? HOP_SEC;
  const rowSec = 15;
  const pxPerSec = 96;
  const padL = 70;
  const padR = 40;
  const rowH = 190;
  const headerH = 68;
  const rows = Math.max(1, Math.ceil(Math.max(1, durationSec) / rowSec));
  const width = padL + rowSec * pxPerSec + padR;
  const height = headerH + rows * rowH + 24;

  const tierColors: Record<string, string> = {
    main: '#E8B34A',
    support: '#8FA9CC',
    ambient: '#787C84',
  };

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  parts.push(`<rect width="${width}" height="${height}" fill="#0A0B0E" />`);
  parts.push(
    `<text x="24" y="34" fill="#E6E9EE" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700">${escapeXml(title)}</text>`,
  );
  parts.push(
    `<text x="24" y="54" fill="#81858D" font-family="ui-monospace, monospace" font-size="12">SFX: ${clips.length} | Warnings: ${warnings.length} | Gray=Voice  Amber=Main  Blue=Support  Slate=Ambient  Red=Warning</text>`,
  );

  for (let r = 0; r < rows; r += 1) {
    const t0 = r * rowSec;
    const yTop = headerH + r * rowH;
    const midY = yTop + 110;
    const barMaxH = 52;

    parts.push(`<rect x="${padL}" y="${yTop + 34}" width="${rowSec * pxPerSec}" height="132" rx="8" fill="#13161B" />`);
    parts.push(
      `<text x="16" y="${midY + 4}" fill="#81858D" font-family="ui-monospace, monospace" font-size="12">${t0}s</text>`,
    );

    // Second grid lines
    for (let s = 0; s <= rowSec; s += 1) {
      const x = padL + s * pxPerSec;
      const stroke = s % 5 === 0 ? '#2D323B' : '#1D2128';
      parts.push(`<line x1="${x}" y1="${yTop + 34}" x2="${x}" y2="${yTop + 166}" stroke="${stroke}" stroke-width="1" />`);
    }

    // Voice RMS envelope bars
    const hopsInRow = Math.round(rowSec / hopSec);
    for (let h = 0; h < hopsInRow; h += 1) {
      const idx = Math.round(t0 / hopSec) + h;
      if (idx >= voiceDb.length) break;
      const norm = Math.max(0, Math.min(1, (voiceDb[idx]! + 60) / 60));
      const bh = norm * barMaxH;
      if (bh < 0.8) continue;
      const x = padL + h * hopSec * pxPerSec;
      parts.push(
        `<rect x="${x.toFixed(1)}" y="${(midY - bh).toFixed(1)}" width="${Math.max(1.5, hopSec * pxPerSec - 0.6).toFixed(1)}" height="${(bh * 2).toFixed(1)}" fill="#4A515E" opacity="0.65" />`,
      );
    }

    // SFX clips inside this row
    for (const clip of clips) {
      const at = clip.atSec ?? clip.startSec;
      if (at < t0 || at >= t0 + rowSec) continue;
      const xAt = padL + (at - t0) * pxPerSec;
      const xStart = padL + Math.max(0, clip.startSec - t0) * pxPerSec;
      const color = tierColors[clip.tier ?? 'main'] ?? '#E8B34A';

      if (xAt - xStart > 2) {
        parts.push(
          `<line x1="${xStart.toFixed(1)}" y1="${midY}" x2="${xAt.toFixed(1)}" y2="${midY}" stroke="${color}" stroke-width="2" stroke-dasharray="4 3" opacity="0.8" />`,
        );
      }
      parts.push(`<line x1="${xAt.toFixed(1)}" y1="${yTop + 44}" x2="${xAt.toFixed(1)}" y2="${yTop + 158}" stroke="${color}" stroke-width="2" />`);
      parts.push(`<circle cx="${xAt.toFixed(1)}" cy="${midY}" r="4.5" fill="${color}" />`);
      parts.push(
        `<text x="${(xAt + 5).toFixed(1)}" y="${yTop + 56}" fill="${color}" font-family="ui-monospace, monospace" font-size="11" font-weight="700">${escapeXml(clip.cat ?? clip.id)}</text>`,
      );
    }

    // Warnings in this row
    for (const w of warnings) {
      if (w.atSec < t0 || w.atSec >= t0 + rowSec) continue;
      const xW = padL + (w.atSec - t0) * pxPerSec;
      parts.push(`<circle cx="${xW.toFixed(1)}" cy="${yTop + 20}" r="5" fill="#E5484D" />`);
      parts.push(
        `<text x="${(xW + 8).toFixed(1)}" y="${yTop + 24}" fill="#FF6B70" font-family="system-ui, sans-serif" font-size="11" font-weight="700">${escapeXml(w.message)}</text>`,
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}

/**
 * Full end-to-end digital-ear audit on real project voice + SFX files, writing `sfx-timeline.svg`.
 */
export function auditProjectSfx(options: {
  voiceVideoOrAudioPath: string;
  sfxLibDir: string;
  clips: AudioClip[];
  durationSec: number;
  outSvgPath?: string;
  title?: string;
}): SfxAuditReport {
  const { voiceVideoOrAudioPath, sfxLibDir, clips, durationSec, outSvgPath, title } = options;
  const sfxClips = clips.filter((c) => c.kind === 'sfx');

  const voiceRaw = decodeMono16k(voiceVideoOrAudioPath, true);
  const targetLen = Math.max(voiceRaw.length, Math.ceil(durationSec * AUDIT_SR));
  const voicePadded = new Float32Array(targetLen);
  voicePadded.set(voiceRaw.subarray(0, targetLen));
  const voiceDb = computeHopRmsDb(voicePadded, AUDIT_SR, HOP_SEC);

  const hopStep = Math.max(1, Math.round(AUDIT_SR * HOP_SEC));
  const sfxClipDbCurves: Float32Array[] = [];
  for (const clip of sfxClips) {
    const absSfx = path.isAbsolute(clip.src) ? clip.src : path.join(sfxLibDir, clip.src);
    const curve = new Float32Array(voiceDb.length).fill(-100);
    if (!fs.existsSync(absSfx)) {
      sfxClipDbCurves.push(curve);
      continue;
    }
    const rawSfx = decodeMono16k(absSfx, true);
    const maxSfxSamples = clip.cut ? Math.min(rawSfx.length, Math.round(clip.durationSec * AUDIT_SR)) : rawSfx.length;
    const startSample = Math.max(0, Math.round(clip.startSec * AUDIT_SR));
    const endSample = Math.min(targetLen, startSample + maxSfxSamples);
    if (endSample > startSample) {
      const firstHop = Math.max(0, Math.floor(startSample / hopStep));
      const lastHop = Math.min(voiceDb.length - 1, Math.floor((endSample - 1) / hopStep));
      for (let h = firstHop; h <= lastHop; h += 1) {
        const hopBase = h * hopStep;
        const ovStart = Math.max(hopBase, startSample);
        const ovEnd = Math.min(hopBase + hopStep, endSample);
        let sumSq = 0;
        for (let i = ovStart; i < ovEnd; i += 1) {
          const s = rawSfx[i - startSample]! * clip.volume;
          sumSq += s * s;
        }
        curve[h] = 20 * Math.log10(Math.sqrt(sumSq / hopStep + 1e-10));
      }
    }
    sfxClipDbCurves.push(curve);
  }

  const report = evaluateSfxAudit({
    clips: sfxClips,
    voiceDb,
    sfxClipDbCurves,
    durationSec,
    hopSec: HOP_SEC,
  });

  if (outSvgPath) {
    fs.mkdirSync(path.dirname(outSvgPath), { recursive: true });
    const svg = renderSfxTimelineSvg({
      title: title ?? 'Audio SFX Digital-Ear Audit',
      clips: sfxClips,
      voiceDb,
      warnings: report.warnings,
      durationSec,
      hopSec: HOP_SEC,
    });
    fs.writeFileSync(outSvgPath, svg, 'utf8');
    report.svgPath = outSvgPath;
  }

  return report;
}

function toDb(linear: number): number {
  return 20 * Math.log10(Math.max(linear, 1e-7));
}

function computeWindowPeakRms(samples: Float32Array, winSamples: number): number {
  if (samples.length === 0) return 1e-7;
  if (samples.length <= winSamples) {
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) sum += samples[i]! * samples[i]!;
    return Math.sqrt(sum / samples.length + 1e-14);
  }
  const hop = Math.max(1, Math.floor(winSamples / 2));
  let maxRms = 1e-7;
  for (let start = 0; start <= samples.length - winSamples; start += hop) {
    let sum = 0;
    for (let i = 0; i < winSamples; i += 1) {
      const s = samples[start + i]!;
      sum += s * s;
    }
    const rms = Math.sqrt(sum / winSamples + 1e-14);
    if (rms > maxRms) maxRms = rms;
  }
  return maxRms;
}

/**
 * Estimates sample lag (mix relative to voice) within +/- maxLagSec using
 * coarse-to-fine cross-correlation to absorb AAC encoder priming offsets.
 */
export function estimateAudioLagSamples(
  mix: Float32Array,
  voice: Float32Array,
  sr = AUDIT_SR,
  maxLagSec = 0.08,
): number {
  const maxLag = Math.min(Math.round(maxLagSec * sr), Math.floor(Math.min(mix.length, voice.length) / 4));
  if (maxLag <= 0) return 0;

  // Use first up to 12 seconds for fast, deterministic lag estimation
  const probeLen = Math.min(mix.length, voice.length, sr * 12);
  const startIdx = maxLag;
  const endIdx = Math.max(startIdx + 1, probeLen - maxLag);
  if (endIdx <= startIdx + 32) return 0;

  const scoreLag = (lag: number, stride: number): number => {
    let dot = 0;
    for (let i = startIdx; i < endIdx; i += stride) {
      dot += mix[i + lag]! * voice[i]!;
    }
    return dot;
  };

  // Coarse sweep (step 16 samples = 1ms @ 16kHz)
  let bestLag = 0;
  let bestScore = -Infinity;
  for (let lag = -maxLag; lag <= maxLag; lag += 16) {
    const s = scoreLag(lag, 8);
    if (s > bestScore) {
      bestScore = s;
      bestLag = lag;
    }
  }

  // Fine sweep around bestLag
  const fineLo = Math.max(-maxLag, bestLag - 16);
  const fineHi = Math.min(maxLag, bestLag + 16);
  bestScore = -Infinity;
  for (let lag = fineLo; lag <= fineHi; lag += 1) {
    const s = scoreLag(lag, 2);
    if (s > bestScore) {
      bestScore = s;
      bestLag = lag;
    }
  }

  return bestLag;
}

/**
 * Counts inter-cue pauses >= minGapSec from transcript cues so post-mix
 * UNMASKED audibility thresholds stay mathematically realistic.
 */
export function countTranscriptSpeechGaps(
  cues: TranscriptCue[],
  minGapSec = 0.3,
): Array<{ startSec: number; endSec: number }> {
  const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
  const gaps: Array<{ startSec: number; endSec: number }> = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prevEnd = sorted[i - 1]!.endSec;
    const nextStart = sorted[i]!.startSec;
    if (nextStart - prevEnd >= minGapSec) {
      gaps.push({ startSec: prevEnd, endSec: nextStart });
    }
  }
  return gaps;
}

/**
 * Pure post-mix audibility verifier: aligns rendered mix against source voice,
 * performs windowed least-squares voice cancellation around each SFX cue,
 * and classifies whether cues remain UNMASKED / AUDIBLE or got MASKED after mastering.
 */
export function evaluatePostMixAudibility(params: {
  mixSamples: Float32Array;
  voiceSamples: Float32Array;
  clips: AudioClip[];
  durationSec: number;
  sr?: number;
  speechGapCount?: number | null;
}): PostMixAudibilityReport {
  const sr = params.sr ?? AUDIT_SR;
  const sfxClips = params.clips.filter((c) => c.kind === 'sfx');
  const lagSamples = estimateAudioLagSamples(params.mixSamples, params.voiceSamples, sr);
  const winPeakSamples = Math.max(1, Math.round(0.05 * sr));

  const assessments: PostMixCueAssessment[] = [];
  let unmaskedCount = 0;
  let audibleCount = 0;
  let maskedCount = 0;

  for (const clip of sfxClips) {
    const atSec = clip.atSec ?? clip.startSec;
    const t0 = Math.max(0, atSec - 0.05);
    const t1 = Math.min(params.durationSec, atSec + 0.45);
    const s0 = Math.max(0, Math.round(t0 * sr));
    const s1 = Math.min(params.voiceSamples.length, Math.round(t1 * sr));
    const len = Math.max(0, s1 - s0);

    if (len < 16) {
      maskedCount += 1;
      assessments.push({
        id: clip.id,
        cat: clip.cat,
        atSec,
        voiceRmsDb: -120,
        residualPeakDb: -120,
        grade: 'masked',
      });
      continue;
    }

    const vSeg = new Float32Array(len);
    const mSeg = new Float32Array(len);
    let vv = 0;
    let mv = 0;
    for (let i = 0; i < len; i += 1) {
      const v = params.voiceSamples[s0 + i] ?? 0;
      const mIdx = s0 + i + lagSamples;
      const m = mIdx >= 0 && mIdx < params.mixSamples.length ? params.mixSamples[mIdx]! : 0;
      vSeg[i] = v;
      mSeg[i] = m;
      vv += v * v;
      mv += m * v;
    }

    const voiceRms = Math.sqrt(vv / len + 1e-14);
    const voiceRmsDb = toDb(voiceRms);
    const alpha = vv > 1e-9 ? Math.max(0, Math.min(4, mv / vv)) : 0;
    const residual = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      residual[i] = mSeg[i]! - alpha * vSeg[i]!;
    }
    const residualPeakDb = toDb(computeWindowPeakRms(residual, winPeakSamples));

    let grade: PostMixCueGrade = 'masked';
    if (voiceRmsDb < -40 && residualPeakDb >= -38) {
      grade = 'unmasked';
      unmaskedCount += 1;
    } else if (residualPeakDb >= -38 && residualPeakDb >= voiceRmsDb - 6) {
      grade = 'audible';
      audibleCount += 1;
    } else {
      maskedCount += 1;
    }

    assessments.push({
      id: clip.id,
      cat: clip.cat,
      atSec: Number(atSec.toFixed(3)),
      voiceRmsDb: Number(voiceRmsDb.toFixed(1)),
      residualPeakDb: Number(residualPeakDb.toFixed(1)),
      grade,
    });
  }

  const totalCues = sfxClips.length;
  const maskedRatio = totalCues > 0 ? Number((maskedCount / totalCues).toFixed(3)) : 0;
  const baseMinUnmasked = totalCues > 0 ? Math.min(totalCues, Math.max(2, Math.floor(params.durationSec / 30))) : 0;
  const speechGapCount = params.speechGapCount ?? null;
  const minUnmaskedRequired =
    speechGapCount !== null ? Math.min(baseMinUnmasked, speechGapCount) : baseMinUnmasked;

  const warnings: string[] = [];
  if (totalCues > 0 && maskedRatio > 0.5) {
    warnings.push(
      `母带后可听度偏低：${maskedCount}/${totalCues} (${Math.round(maskedRatio * 100)}%) 音效被语音掩蔽（建议将关键转场/强调 cue 落在句间气口或略微提高 sfxGain）`,
    );
  }
  if (totalCues > 0 && unmaskedCount < minUnmaskedRequired) {
    warnings.push(
      `句间独立出声不足：仅 ${unmaskedCount} 条 UNMASKED（建议至少 ${minUnmaskedRequired} 条` +
        (speechGapCount !== null ? `，字幕检测到 ${speechGapCount} 处 ≥0.3s 气口` : '') +
        `）`,
    );
  }

  return {
    durationSec: params.durationSec,
    lagSamples,
    lagMs: Number(((lagSamples / sr) * 1000).toFixed(1)),
    totalCues,
    unmaskedCount,
    audibleCount,
    maskedCount,
    maskedRatio,
    speechGapCount,
    minUnmaskedRequired,
    cues: assessments,
    warnings,
    pass: warnings.length === 0,
  };
}

/**
 * Runs post-mix residual audibility verification on a mastered MP4/WAV against the source voice track.
 */
export function auditPostMixAudio(options: {
  mixedVideoOrAudioPath: string;
  voiceVideoOrAudioPath: string;
  clips: AudioClip[];
  durationSec: number;
  transcriptCues?: TranscriptCue[];
}): PostMixAudibilityReport {
  const mixSamples = decodeMono16k(options.mixedVideoOrAudioPath, false);
  const voiceSamples = decodeMono16k(options.voiceVideoOrAudioPath, false);
  const speechGapCount = options.transcriptCues
    ? countTranscriptSpeechGaps(options.transcriptCues, 0.3).length
    : null;
  return evaluatePostMixAudibility({
    mixSamples,
    voiceSamples,
    clips: options.clips,
    durationSec: options.durationSec,
    sr: AUDIT_SR,
    speechGapCount,
  });
}
