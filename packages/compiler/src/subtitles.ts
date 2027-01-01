import {
  SAFE_ZONES,
  STAGING_GEOMETRY,
  type AspectRatio,
  type BRollClip,
  type ARollCameraSegment,
  type StoryboardSegment,
  type SubtitleRenderCue,
  type TranscriptCue,
} from '@studio/schema';
import {
  applyTermDictionary,
  DEFAULT_TERM_DICTIONARY,
  type TermDictionary,
} from './terms.ts';

const TRAILING_SOFT_PUNCT_RE = /[，,。、；;·]+$/u;
const BREAK_PUNCT_RE = /[，,。！？!?；;：:、]/u;
const LEADING_FORBIDDEN_PUNCT_RE = /^[，,。、；;：:！？!?）」』】》]/u;
const NO_LINE_START_WORD_RE = /^(?:的|了|吗|呢|啊|嘛|吧|呀|啦|哦|喔)$/u;
const CONJUNCTION_START_RE =
  /^(?:和|或者|还有|但是|但|所以|然后|因为|如果|甚至|也|就|并且|而且|而|不过|可是|同时)$/u;
const CJK_RE = /[\u4e00-\u9fff]/u;
const LATIN_OR_DIGIT_RE = /[A-Za-z0-9.%\-_/]/;

const zhWordSegmenter = new Intl.Segmenter('zh', { granularity: 'word' });

export function cleanSubtitleText(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(TRAILING_SOFT_PUNCT_RE, '')
    .trim();
}

export function charWeight(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code <= 0x20) return 0.3;
  if (code <= 0x7f) return 0.55;
  return 1.0;
}

export function textWeight(text: string): number {
  let total = 0;
  for (const ch of text) {
    total += charWeight(ch);
  }
  return total;
}

function finalizeTwoLines(rawLine1: string, rawLine2: string): string[] {
  const line1 = rawLine1.trim().replace(/[，,、；;]+$/u, '').trim();
  const line2 = rawLine2.trim().replace(/^[，,。、；;]+/u, '').trim();
  if (!line1 && line2) return [line2];
  if (!line2) return [line1];
  return [line1, line2];
}

function findBestWordBreak(
  cleanedText: string,
  maxW: number,
  protectLatinPhrases: boolean,
): number {
  const segments = Array.from(zhWordSegmenter.segment(cleanedText));
  if (segments.length < 2) {
    return -1;
  }

  const totalW = textWeight(cleanedText);
  const idealMidW = Math.min(maxW, totalW / 2);

  let bestBreakIdx = -1;
  let bestScore = Infinity;

  for (let k = 0; k < segments.length - 1; k += 1) {
    const prevSeg = segments[k]!;
    const nextSeg = segments[k + 1]!;
    const breakPos = nextSeg.index;

    const left = cleanedText.slice(0, breakPos).trim();
    const right = cleanedText.slice(breakPos).trim();
    if (!left || !right) {
      continue;
    }

    const leftChars = Array.from(left);
    const rightChars = Array.from(right);
    if (leftChars.length < 2 || rightChars.length < 2) {
      continue;
    }

    const leftW = textWeight(left);
    const rightW = textWeight(right);
    if (leftW < 2 || rightW < 2) {
      continue;
    }
    if (leftW > maxW * 1.15) {
      break;
    }

    const leftLast = leftChars[leftChars.length - 1]!;
    const rightFirst = rightChars[0]!;

    // Hard ban on closing/soft punctuation at the start of line 2
    if (LEADING_FORBIDDEN_PUNCT_RE.test(rightFirst)) {
      continue;
    }

    // Find first non-whitespace segment on the right side
    let firstRightWord = nextSeg.segment.trim();
    if (!firstRightWord) {
      for (let j = k + 2; j < segments.length; j += 1) {
        const candidate = segments[j]!.segment.trim();
        if (candidate) {
          firstRightWord = candidate;
          break;
        }
      }
    }

    // Hard ban on Chinese sentence-final/structural particles leading line 2 (e.g. 的/了/吗/呢/啊/嘛/吧/呀)
    if (NO_LINE_START_WORD_RE.test(firstRightWord)) {
      continue;
    }

    // Keep multi-word Latin/numeric phrases intact in mixed CJK+English subtitles (e.g. "Claude Code", "3.5s")
    const isLatinBridge = LATIN_OR_DIGIT_RE.test(leftLast) && LATIN_OR_DIGIT_RE.test(rightFirst);
    if (protectLatinPhrases && isLatinBridge) {
      continue;
    }
    // Even in relaxed pass, never split inside a contiguous Latin/numeric word without whitespace
    if (!protectLatinPhrases && isLatinBridge && prevSeg.segment.trim() !== '' && nextSeg.segment.trim() !== '') {
      continue;
    }

    const isAfterPunct = BREAK_PUNCT_RE.test(leftLast);
    const isSpaceBoundary = prevSeg.segment.trim() === '' || nextSeg.segment.trim() === '';
    const isBeforeConjunction = CONJUNCTION_START_RE.test(firstRightWord);

    const balancePenalty = Math.abs(leftW - idealMidW);
    const overflowPenalty =
      (leftW > maxW ? (leftW - maxW) * 4.5 : 0) +
      (rightW > maxW ? (rightW - maxW) * 3.5 : 0);

    let bonus = 0;
    if (isAfterPunct) bonus -= 5.0;
    else if (isSpaceBoundary && !isLatinBridge) bonus -= 2.8;
    else if (isSpaceBoundary) bonus -= 1.2;

    if (isBeforeConjunction) bonus -= 2.2;

    const score = balancePenalty + overflowPenalty + bonus;
    if (score < bestScore) {
      bestScore = score;
      bestBreakIdx = breakPos;
    }
  }

  return bestBreakIdx;
}

function splitOnceOnWordBoundary(normalized: string, maxW: number): [string, string] | null {
  const hasCjk = CJK_RE.test(normalized);

  // Pass 1: Strict word-boundary split protecting Latin phrases in mixed CJK subtitles
  let bestBreakIdx = findBestWordBreak(normalized, maxW, hasCjk);

  // Pass 2: Relaxed pass (allows breaking at spaces between Latin words if strict pass found none)
  if (bestBreakIdx <= 0) {
    bestBreakIdx = findBestWordBreak(normalized, maxW, false);
  }

  // Pass 3: Safe fallback avoiding banned line-leading particles
  if (bestBreakIdx <= 0) {
    const chars = Array.from(normalized);
    if (chars.length < 4) return null;
    let mid = Math.ceil(chars.length / 2);
    while (
      mid < chars.length - 2 &&
      (NO_LINE_START_WORD_RE.test(chars[mid]!) || LEADING_FORBIDDEN_PUNCT_RE.test(chars[mid]!))
    ) {
      mid += 1;
    }
    const pair = finalizeTwoLines(chars.slice(0, mid).join(''), chars.slice(mid).join(''));
    return pair.length === 2 ? [pair[0]!, pair[1]!] : null;
  }

  const pair = finalizeTwoLines(normalized.slice(0, bestBreakIdx), normalized.slice(bestBreakIdx));
  return pair.length === 2 ? [pair[0]!, pair[1]!] : null;
}

/**
 * Splits over-limit subtitle text into sequential single-line chunks strictly respecting
 * aspect-ratio single-line budgets (`16:9` <= 17 CJK weight, `9:16` <= 13 CJK weight),
 * honoring explicit `|` markers, `Intl.Segmenter('zh')` word boundaries, Latin phrases,
 * and line-leading particle bans.
 */
export function splitSubtitleIntoSingleLineChunks(
  cleanedText: string,
  aspectRatio: AspectRatio,
): string[] {
  const spec = SAFE_ZONES[aspectRatio];
  const maxW = spec.maxCharsPerLine;

  const initialParts = cleanedText.includes('|')
    ? cleanedText
        .split('|')
        .map((p) => cleanSubtitleText(p).replace(/^[，,。、；;]+/u, '').trim())
        .filter(Boolean)
    : [cleanedText.trim()].filter(Boolean);

  const chunks: string[] = [];
  const queue = [...initialParts];
  let safety = 0;
  while (queue.length > 0 && safety < 24) {
    safety += 1;
    const part = queue.shift()!;
    if (!part) continue;
    if (textWeight(part) <= maxW) {
      chunks.push(part);
      continue;
    }
    const split = splitOnceOnWordBoundary(part, maxW);
    if (!split || split[0] === part || split[1] === part) {
      chunks.push(part);
      continue;
    }
    queue.unshift(split[0], split[1]);
  }
  return chunks.length > 0 ? chunks : [cleanedText.replace(/\|/g, '').trim()];
}

/**
 * Splits subtitle text cleanly into lines respecting aspect ratio `maxCharsPerLine` and `maxLines`.
 * Under global single-line discipline (`maxLines: 1`), `wrapSubtitleLines` always returns 1 line
 * (never stacking 2 simultaneous lines); multi-chunk temporal splitting is performed by
 * `splitSubtitleIntoSingleLineChunks` inside `buildSubtitleTrack`.
 */
export function wrapSubtitleLines(cleanedText: string, aspectRatio: AspectRatio): string[] {
  const spec = SAFE_ZONES[aspectRatio];
  if (spec.maxLines <= 1) {
    const single = cleanSubtitleText(cleanedText.replace(/\|/g, ' '));
    return [single || cleanedText.replace(/\|/g, '').trim()];
  }

  const manualIdx = cleanedText.indexOf('|');
  if (manualIdx > 0 && manualIdx < cleanedText.length - 1) {
    return finalizeTwoLines(
      cleanedText.slice(0, manualIdx),
      cleanedText.slice(manualIdx + 1).replace(/\|/g, ' '),
    );
  }

  const normalized = cleanedText.replace(/\|/g, '').trim();
  const maxW = spec.maxCharsPerLine;

  if (textWeight(normalized) <= maxW) {
    return [normalized];
  }

  const split = splitOnceOnWordBoundary(normalized, maxW);
  return split ?? [normalized];
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return Math.min(aEnd, bEnd) - Math.max(aStart, bStart) > 0.08;
}

export function buildSubtitleTrack(params: {
  cues: TranscriptCue[];
  aspectRatio: AspectRatio;
  aRollSegments: ARollCameraSegment[];
  bRollClips: BRollClip[];
  storyboardSegments?: StoryboardSegment[];
  termDictionary?: TermDictionary;
}): SubtitleRenderCue[] {
  const {
    cues,
    aspectRatio,
    aRollSegments,
    bRollClips,
    storyboardSegments = [],
    termDictionary = DEFAULT_TERM_DICTIONARY,
  } = params;

  const spec = SAFE_ZONES[aspectRatio];
  const out: SubtitleRenderCue[] = [];

  for (const cue of cues) {
    // Apply high-confidence terminology fixes (changes text only; timestamps stay untouched)
    const termCorrected = applyTermDictionary(cue.text, {
      dict: termDictionary,
      cueIndex: cue.index,
      startSec: cue.startSec,
    }).text;
    const cleaned = cleanSubtitleText(termCorrected);
    const sourceText = cleaned || termCorrected;

    const chunks =
      spec.maxLines <= 1
        ? splitSubtitleIntoSingleLineChunks(sourceText, aspectRatio)
        : [sourceText];

    const weights = chunks.map((ch) => Math.max(1, textWeight(ch)));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const totalDur = Math.max(0.08, cue.endSec - cue.startSec);

    let cursor = cue.startSec;
    for (let ci = 0; ci < chunks.length; ci += 1) {
      const chunkText = chunks[ci]!;
      const chunkStart = ci === 0 ? cue.startSec : Number(cursor.toFixed(3));
      const chunkEnd =
        ci === chunks.length - 1
          ? cue.endSec
          : Number(Math.min(cue.endSec - 0.04, cursor + (totalDur * weights[ci]!) / totalWeight).toFixed(3));
      cursor = chunkEnd;

      const lines = spec.maxLines <= 1 ? [chunkText] : wrapSubtitleLines(chunkText, aspectRatio);
      const plainCleaned = chunkText.replace(/\|/g, '');

      // Determine dynamic collision avoidance
      let avoidCollision = false;

      for (const seg of aRollSegments) {
        if (overlaps(chunkStart, chunkEnd, seg.startSec, seg.endSec)) {
          const geom = STAGING_GEOMETRY[aspectRatio][seg.layout];
          if (geom.subtitleNeedsAvoidance) {
            avoidCollision = true;
            break;
          }
        }
      }

      if (!avoidCollision) {
        for (const clip of bRollClips) {
          if (!overlaps(chunkStart, chunkEnd, clip.startSec, clip.endSec)) {
            continue;
          }
          if (clip.slotPlacement === 'overlay-bottom') {
            avoidCollision = true;
            break;
          }
        }
      }

      // Inherit emphasis words from overlapping storyboard segment
      const emphasisSet = new Set<string>();
      for (const seg of storyboardSegments) {
        if (overlaps(chunkStart, chunkEnd, seg.startSec, seg.endSec)) {
          for (const word of seg.subtitleEmphasisWords) {
            const trimmed = word.trim();
            if (trimmed && plainCleaned.includes(trimmed)) {
              emphasisSet.add(trimmed);
            }
          }
        }
      }

      out.push({
        index: out.length + 1,
        startSec: chunkStart,
        endSec: Math.max(chunkStart + 0.04, chunkEnd),
        rawText: chunks.length === 1 ? cue.text : chunkText,
        lines,
        // Enforce AGENTS.md single-emphasis restraint: at most 1 highlighted term per subtitle cue
        emphasisWords: Array.from(emphasisSet).slice(0, 1),
        avoidCollision,
      });
    }
  }

  return out;
}
