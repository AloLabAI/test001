/**
 * Clean-room MIT Rough-Cut Time Mapper & Word-Level Subtitle Rebuilder.
 * - Builds bidirectional `source <-> edited` mapping (`RoughCutMap`) + jump-cut metadata
 * - Remaps word-level timestamps mathematically (NEVER re-transcribing the edited video)
 * - Rebuilds clean `.srt` respecting `Intl.Segmenter` Chinese word boundaries & `terms.ts`
 * - Provides `lookupEditedTimestamp` for instant reverse mapping during review/revisions
 */
import crypto from 'node:crypto';
import {
  RoughCutMapSchema,
  SAFE_ZONES,
  type AspectRatio,
  type BgmMuteWindow,
  type RoughCutJumpCut,
  type RoughCutLoudness,
  type RoughCutMap,
  type RoughCutMappedSegment,
  type RoughCutPlan,
  type RoughCutTextOverride,
  type TranscriptCue,
  type TranscriptWord,
} from '@studio/schema';
import {
  applyTermDictionary,
  DEFAULT_TERM_DICTIONARY,
  type TermChange,
  type TermDictionary,
} from '../terms.ts';
import { cleanSubtitleText, textWeight } from '../subtitles.ts';
import type { TermConfirmation } from '@studio/schema';

export interface EditedTimeLookupResult {
  querySec: number;
  outOfRange: boolean;
  segment?: RoughCutMappedSegment;
  srcSec: number | null;
  localSec: number;
  nearbyCues: Array<{ cue: TranscriptCue; active: boolean }>;
  nearbyWords: TranscriptWord[];
}

export interface RebuiltSubtitlesResult {
  cues: TranscriptCue[];
  srtText: string;
  autoChanges: TermChange[];
  confirmations: TermConfirmation[];
}

export function parseTimecodeToSec(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('时间戳不能为空');
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new Error(`无法解析时间戳 "${raw}"（支持秒数或 MM:SS / HH:MM:SS.ss）`);
  }
  let acc = 0;
  for (const p of parts) {
    acc = acc * 60 + p;
  }
  return Number(acc.toFixed(3));
}

export function formatSecToClock(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

export function formatSecToSrtTime(sec: number): string {
  const totalMs = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatCuesToSrt(cues: TranscriptCue[]): string {
  return (
    cues
      .map(
        (cue, idx) =>
          `${idx + 1}\n${formatSecToSrtTime(cue.startSec)} --> ${formatSecToSrtTime(cue.endSec)}\n${cue.text}`,
      )
      .join('\n\n') + (cues.length > 0 ? '\n' : '')
  );
}

/**
 * Quantizes a segment duration to an exact integer number of video frames when `fps` is given.
 * Keeps video (`-frames:v`), 48kHz audio sample splicing, and `cut-map.json` / subtitles
 * locked to identical frame boundaries with zero cumulative drift across 100+ rough cuts.
 */
export function quantizeSegmentDurationToFps(
  rawDurSec: number,
  fps?: number,
): { frameCount: number | null; durationSec: number } {
  const safeRaw = Math.max(0.01, rawDurSec);
  if (typeof fps === 'number' && Number.isFinite(fps) && fps > 0) {
    const frameCount = Math.max(1, Math.round(safeRaw * fps));
    return { frameCount, durationSec: frameCount / fps };
  }
  return { frameCount: null, durationSec: safeRaw };
}

/**
 * Builds the canonical `RoughCutMap` handoff artifact linking source video timestamps,
 * edited video timestamps, jump cuts (for downstream visual masking), and BGM mute windows.
 */
export function buildRoughCutMap(
  plan: RoughCutPlan,
  options: {
    sourceDurationSec: number;
    videoFps?: number;
    editedVideo?: string;
    editedSrt?: string;
    originalSrt?: string;
    editedWordsJson?: string;
    lockedPlanPath?: string;
    loudness?: RoughCutLoudness;
    measuredPauseByNextSegmentId?: Map<string, number>;
  },
): RoughCutMap {
  const mappedSegments: RoughCutMappedSegment[] = [];
  const jumpCuts: RoughCutJumpCut[] = [];
  const bgmMuteWindows: BgmMuteWindow[] = [];

  let cursor = 0;
  let prevKeep: RoughCutMappedSegment | null = null;
  let prevWasKeep = false;

  for (const seg of plan.segments) {
    const rawDur =
      seg.kind === 'gap'
        ? seg.gapDurationSec ?? 0
        : Math.max(0.01, seg.srcEndSec - seg.srcStartSec);
    const dur =
      seg.kind === 'gap' && rawDur <= 0
        ? 0
        : quantizeSegmentDurationToFps(rawDur, options.videoFps).durationSec;
    const editedStartSec = Number(cursor.toFixed(3));
    const editedEndSec = Number((cursor + dur).toFixed(3));

    const mapped: RoughCutMappedSegment = {
      id: seg.id,
      kind: seg.kind,
      srcStartSec: seg.kind === 'gap' ? 0 : Number(seg.srcStartSec.toFixed(3)),
      srcEndSec: seg.kind === 'gap' ? 0 : Number(seg.srcEndSec.toFixed(3)),
      editedStartSec,
      editedEndSec,
      durationSec: Number(dur.toFixed(3)),
      ...(seg.cutType ? { cutType: seg.cutType } : {}),
      ...(seg.anchorStartText ? { anchorStartText: seg.anchorStartText } : {}),
      ...(seg.anchorEndText ? { anchorEndText: seg.anchorEndText } : {}),
      ...(seg.insertSrc ? { insertSrc: seg.insertSrc } : {}),
      ...(seg.insertHasAudio !== undefined ? { insertHasAudio: seg.insertHasAudio } : {}),
    };
    mappedSegments.push(mapped);

    if (seg.kind === 'insert' && seg.insertHasAudio) {
      bgmMuteWindows.push({ startSec: editedStartSec, endSec: editedEndSec });
    }

    if (seg.kind === 'keep') {
      if (prevKeep && prevWasKeep && seg.srcStartSec - prevKeep.srcEndSec > 0.02) {
        const removedSec = Number((seg.srcStartSec - prevKeep.srcEndSec).toFixed(3));
        const visualJumpRisk: RoughCutJumpCut['visualJumpRisk'] =
          removedSec >= 2.5 || seg.cutType === 'ng-retake'
            ? 'high'
            : removedSec >= 0.8
              ? 'mid'
              : 'low';
        const suggestedVisualMask: RoughCutJumpCut['suggestedVisualMask'] =
          visualJumpRisk === 'high'
            ? 'layout-switch'
            : visualJumpRisk === 'mid'
              ? 'punch-in'
              : 'keep';
        const measuredPauseSec = options.measuredPauseByNextSegmentId?.get(seg.id);
        jumpCuts.push({
          atSec: editedStartSec,
          prevSegmentId: prevKeep.id,
          nextSegmentId: seg.id,
          prevSrcEndSec: prevKeep.srcEndSec,
          nextSrcStartSec: Number(seg.srcStartSec.toFixed(3)),
          removedSec,
          ...(seg.cutType ? { cutType: seg.cutType } : {}),
          ...(measuredPauseSec !== undefined ? { measuredPauseSec } : {}),
          visualJumpRisk,
          suggestedVisualMask,
        });
      }
      prevKeep = mapped;
      prevWasKeep = true;
    } else {
      prevWasKeep = false;
    }

    cursor += dur;
  }

  const editedDurationSec = Number(Math.max(0.05, cursor).toFixed(3));
  const sourceDurationSec = Number(Math.max(0.05, options.sourceDurationSec).toFixed(3));
  const removedDurationSec = Number(Math.max(0, sourceDurationSec - editedDurationSec).toFixed(3));
  const compressionRatio = Number((editedDurationSec / sourceDurationSec).toFixed(4));
  const lockedPlanHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(plan.segments))
    .digest('hex')
    .slice(0, 12);

  return RoughCutMapSchema.parse({
    version: '1.0',
    projectId: plan.projectId,
    sourceVideo: plan.sourceVideo,
    editedVideo: options.editedVideo ?? 'rough-cut/edited-video.mp4',
    editedSrt: options.editedSrt ?? 'rough-cut/edited-subtitles.srt',
    ...(options.originalSrt ? { originalSrt: options.originalSrt } : {}),
    editedWordsJson: options.editedWordsJson ?? 'rough-cut/edited-words.json',
    lockedPlanPath: options.lockedPlanPath ?? 'rough-cut/cut-plan.final.json',
    lockedPlanHash,
    sourceDurationSec,
    editedDurationSec,
    removedDurationSec,
    compressionRatio,
    segments: mappedSegments,
    jumpCuts,
    bgmMuteWindows,
    ...(options.loudness ? { loudness: options.loudness } : {}),
    generatedAt: new Date().toISOString(),
  });
}

/**
 * Maps a source timeline timestamp -> edited timeline timestamp (equivalent to `o(src)`).
 * Returns null if `srcSec` was cut out.
 */
export function mapSourceToEdited(
  cutMap: RoughCutMap,
  srcSec: number,
): { editedSec: number; segmentId: string } | null {
  for (const seg of cutMap.segments) {
    if (seg.kind !== 'keep') continue;
    if (srcSec >= seg.srcStartSec - 1e-4 && srcSec <= seg.srcEndSec + 1e-4) {
      const clamped = Math.max(seg.srcStartSec, Math.min(seg.srcEndSec, srcSec));
      return {
        editedSec: Number((seg.editedStartSec + (clamped - seg.srcStartSec)).toFixed(3)),
        segmentId: seg.id,
      };
    }
  }
  return null;
}

/**
 * Maps an edited film timestamp -> source timeline segment & timestamp (equivalent to `at(T)`).
 */
export function mapEditedToSource(
  cutMap: RoughCutMap,
  editedSec: number,
): {
  segment: RoughCutMappedSegment;
  srcSec: number | null;
  localSec: number;
} | null {
  if (editedSec < -1e-4 || editedSec > cutMap.editedDurationSec + 0.05) {
    return null;
  }
  const clamped = Math.max(0, Math.min(cutMap.editedDurationSec, editedSec));
  let chosen = cutMap.segments[0]!;
  for (const seg of cutMap.segments) {
    if (clamped >= seg.editedStartSec - 1e-4) {
      chosen = seg;
    }
  }
  const localSec = Number(Math.max(0, clamped - chosen.editedStartSec).toFixed(3));
  const srcSec =
    chosen.kind === 'gap'
      ? null
      : Number(Math.min(chosen.srcEndSec, chosen.srcStartSec + localSec).toFixed(3));
  return { segment: chosen, srcSec, localSec };
}

/**
 * Full reverse lookup for user feedback ("04:12 接太急" -> segment ID, source seconds, nearby text/words).
 */
export function lookupEditedTimestamp(
  cutMap: RoughCutMap,
  editedSec: number,
  options?: {
    sourceWords?: TranscriptWord[];
    editedCues?: TranscriptCue[];
    wordWindowSec?: number;
  },
): EditedTimeLookupResult {
  const mapped = mapEditedToSource(cutMap, editedSec);
  if (!mapped) {
    return {
      querySec: editedSec,
      outOfRange: true,
      srcSec: null,
      localSec: 0,
      nearbyCues: [],
      nearbyWords: [],
    };
  }
  const winSec = options?.wordWindowSec ?? 2.5;
  const nearbyCues = (options?.editedCues ?? [])
    .filter((c) => c.endSec >= editedSec - 2 && c.startSec <= editedSec + 2)
    .map((cue) => ({
      cue,
      active: editedSec >= cue.startSec - 0.05 && editedSec <= cue.endSec + 0.05,
    }));

  const nearbyWords =
    mapped.srcSec !== null
      ? (options?.sourceWords ?? []).filter((w) => Math.abs(w.startSec - mapped.srcSec!) <= winSec)
      : [];

  return {
    querySec: Number(editedSec.toFixed(3)),
    outOfRange: false,
    segment: mapped.segment,
    srcSec: mapped.srcSec,
    localSec: mapped.localSec,
    nearbyCues,
    nearbyWords,
  };
}

/**
 * Word-level mathematical remapping from source timeline -> edited timeline (Pitfall 4 defense).
 * Strictly filters out cut words instead of dropping/keeping whole Whisper segments,
 * guaranteeing zero dropped sentences and zero leftover deleted filler words.
 */
export function remapWordsToEditedTimeline(
  sourceWords: TranscriptWord[],
  cutMap: RoughCutMap,
  textOverrides: RoughCutTextOverride[] = [],
): TranscriptWord[] {
  const out: TranscriptWord[] = [];

  for (const seg of cutMap.segments) {
    if (seg.kind !== 'keep') continue;
    for (const w of sourceWords) {
      const mid = (w.startSec + w.endSec) * 0.5;
      const overlapStart = Math.max(w.startSec, seg.srcStartSec);
      const overlapEnd = Math.min(w.endSec, seg.srcEndSec);
      const wordDur = Math.max(0.01, w.endSec - w.startSec);
      const overlapRatio = Math.max(0, overlapEnd - overlapStart) / wordDur;

      if ((mid >= seg.srcStartSec - 0.01 && mid <= seg.srcEndSec + 0.01) || overlapRatio >= 0.55) {
        const relStart = Math.max(0, w.startSec - seg.srcStartSec);
        const relEnd = Math.min(seg.durationSec, Math.max(relStart + 0.02, w.endSec - seg.srcStartSec));
        let text = w.word;
        for (const ov of textOverrides) {
          if (mid >= ov.srcStartSec - 0.05 && mid <= ov.srcEndSec + 0.05 && text.includes(ov.from)) {
            text = text.replace(ov.from, ov.to);
          }
        }
        const trimmed = text.trim();
        if (!trimmed) continue;
        out.push({
          word: trimmed,
          startSec: Number((seg.editedStartSec + relStart).toFixed(3)),
          endSec: Number((seg.editedStartSec + relEnd).toFixed(3)),
        });
      }
    }
  }

  out.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  return out;
}

const HARD_PUNCT_END_RE = /[。！？!?；;]$/u;
const SOFT_PUNCT_END_RE = /[，,、：:]$/u;
const LATIN_CHAR_RE = /[A-Za-z0-9]/;
const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

function joinWordTokens(tokens: string[]): string {
  let out = '';
  for (const raw of tokens) {
    const tok = raw.trim();
    if (!tok) continue;
    if (!out) {
      out = tok;
      continue;
    }
    const prevLast = out[out.length - 1]!;
    const nextFirst = tok[0]!;
    const needsSpace =
      (LATIN_CHAR_RE.test(prevLast) && LATIN_CHAR_RE.test(nextFirst)) ||
      (CJK_CHAR_RE.test(prevLast) && LATIN_CHAR_RE.test(nextFirst)) ||
      (LATIN_CHAR_RE.test(prevLast) && CJK_CHAR_RE.test(nextFirst));
    out += needsSpace ? ` ${tok}` : tok;
  }
  return out;
}

/**
 * Projects source-timeline `textOverrides` onto the edited timeline so multi-word phrase
 * corrections (e.g. from impromptu review) apply seamlessly when rebuilding subtitles.
 */
export function mapTextOverridesToEditedTimeline(
  textOverrides: RoughCutTextOverride[],
  cutMap: RoughCutMap,
): Array<{ editedStartSec: number; editedEndSec: number; from: string; to: string }> {
  const mapped: Array<{ editedStartSec: number; editedEndSec: number; from: string; to: string }> = [];
  for (const ov of textOverrides) {
    const startHit = mapSourceToEdited(cutMap, ov.srcStartSec);
    const endHit = mapSourceToEdited(cutMap, ov.srcEndSec);
    if (!startHit && !endHit) continue;
    const editedStartSec = startHit ? startHit.editedSec : Math.max(0, (endHit?.editedSec ?? 0) - (ov.srcEndSec - ov.srcStartSec));
    const editedEndSec = endHit ? endHit.editedSec : editedStartSec + (ov.srcEndSec - ov.srcStartSec);
    mapped.push({
      editedStartSec: Number(editedStartSec.toFixed(3)),
      editedEndSec: Number(Math.max(editedStartSec + 0.05, editedEndSec).toFixed(3)),
      from: ov.from,
      to: ov.to,
    });
  }
  return mapped;
}

/**
 * Rebuilds clean sentence/clause-level SRT cues from word-level timings,
 * strictly respecting aspect-ratio single-line CJK width caps (`16:9` <= 17 chars, `9:16` <= 13 chars)
 * and applying `terms.ts` canonical terminology without altering timestamps.
 */
export function buildSubtitlesFromWords(
  words: TranscriptWord[],
  options?: {
    aspectRatio?: AspectRatio;
    maxLineWeight?: number;
    maxPauseBreakSec?: number;
    maxCueDurationSec?: number;
    seamTimestampsSec?: number[];
    textOverrides?: Array<{ editedStartSec?: number; editedEndSec?: number; from: string; to: string }>;
    termDictionary?: TermDictionary;
  },
): RebuiltSubtitlesResult {
  const aspectRatio = options?.aspectRatio ?? '16:9';
  const maxWeight = options?.maxLineWeight ?? SAFE_ZONES[aspectRatio].maxCharsPerLine;
  const maxPauseBreakSec = options?.maxPauseBreakSec ?? 0.42;
  const maxCueDurationSec = options?.maxCueDurationSec ?? 5.5;
  const seamSet = options?.seamTimestampsSec ?? [];
  const dict = options?.termDictionary ?? DEFAULT_TERM_DICTIONARY;

  if (words.length === 0) {
    return { cues: [], srtText: '', autoChanges: [], confirmations: [] };
  }

  const rawGroups: TranscriptWord[][] = [];
  let bucket: TranscriptWord[] = [];

  const crossesSeam = (tPrev: number, tNext: number): boolean =>
    seamSet.some((s) => s > tPrev - 0.04 && s < tNext + 0.04);

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i]!;
    if (bucket.length === 0) {
      bucket.push(w);
      continue;
    }

    const prev = bucket[bucket.length - 1]!;
    const gap = w.startSec - prev.endSec;
    const candidateText = joinWordTokens([...bucket.map((x) => x.word), w.word]);
    const candidateW = textWeight(candidateText);
    const candidateDur = w.endSec - bucket[0]!.startSec;

    const prevEndedHard = HARD_PUNCT_END_RE.test(prev.word);
    const prevEndedSoft = SOFT_PUNCT_END_RE.test(prev.word);

    const shouldBreakBefore =
      prevEndedHard ||
      gap >= maxPauseBreakSec ||
      crossesSeam(prev.endSec, w.startSec) ||
      candidateW > maxWeight ||
      candidateDur > maxCueDurationSec ||
      (prevEndedSoft && candidateW > maxWeight * 0.72);

    if (shouldBreakBefore) {
      rawGroups.push(bucket);
      bucket = [w];
    } else {
      bucket.push(w);
    }
  }
  if (bucket.length > 0) {
    rawGroups.push(bucket);
  }

  // Merge tiny 1-char orphan trailing cues into previous cue when gap is small and width allows
  const mergedGroups: TranscriptWord[][] = [];
  for (const grp of rawGroups) {
    const grpText = cleanSubtitleText(joinWordTokens(grp.map((x) => x.word)));
    const prev = mergedGroups[mergedGroups.length - 1];
    if (
      prev &&
      textWeight(grpText) <= 2.2 &&
      grp[0]!.startSec - prev[prev.length - 1]!.endSec < 0.35 &&
      !crossesSeam(prev[prev.length - 1]!.endSec, grp[0]!.startSec)
    ) {
      const combined = cleanSubtitleText(joinWordTokens([...prev, ...grp].map((x) => x.word)));
      if (textWeight(combined) <= maxWeight) {
        prev.push(...grp);
        continue;
      }
    }
    mergedGroups.push(grp);
  }

  const cues: TranscriptCue[] = [];
  const autoChanges: TermChange[] = [];
  const confirmations: TermConfirmation[] = [];

  for (const grp of mergedGroups) {
    const startSec = Number(grp[0]!.startSec.toFixed(3));
    const endSec = Number(Math.max(startSec + 0.08, grp[grp.length - 1]!.endSec).toFixed(3));
    let rawText = joinWordTokens(grp.map((w) => w.word));

    for (const ov of options?.textOverrides ?? []) {
      const inRange =
        (ov.editedStartSec === undefined || endSec >= ov.editedStartSec - 0.15) &&
        (ov.editedEndSec === undefined || startSec <= ov.editedEndSec + 0.15);
      if (inRange && rawText.includes(ov.from)) {
        rawText = rawText.replace(ov.from, ov.to);
      }
    }

    const cueIndex = cues.length + 1;
    const termRes = applyTermDictionary(rawText, { dict, cueIndex, startSec });
    autoChanges.push(...termRes.autoChanges);
    confirmations.push(...termRes.confirmations);

    const cleaned = cleanSubtitleText(termRes.text) || termRes.text.trim();
    if (!cleaned) continue;

    cues.push({
      index: cueIndex,
      startSec,
      endSec,
      text: cleaned,
    });
  }

  return {
    cues,
    srtText: formatCuesToSrt(cues),
    autoChanges,
    confirmations,
  };
}
