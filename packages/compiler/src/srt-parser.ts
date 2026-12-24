import fs from 'node:fs';
import path from 'node:path';
import type { TranscriptCue, TranscriptWord } from '@studio/schema';

const TIMESTAMP_RE =
  /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

function parseTimecode(h: string, m: string, s: string, ms: string): number {
  const paddedMs = ms.padEnd(3, '0').slice(0, 3);
  return (
    Number(h) * 3600 +
    Number(m) * 60 +
    Number(s) +
    Number(paddedMs) / 1000
  );
}

function stripMarkup(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSrt(rawContent: string): TranscriptCue[] {
  const cleaned = rawContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = cleaned.split(/\n{2,}/);
  const cues: TranscriptCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length < 2) {
      continue;
    }

    let timeLineIdx = 0;
    let match = TIMESTAMP_RE.exec(lines[0] ?? '');
    if (!match && lines.length >= 3) {
      timeLineIdx = 1;
      match = TIMESTAMP_RE.exec(lines[1] ?? '');
    }
    if (!match) {
      continue;
    }

    const startSec = parseTimecode(match[1]!, match[2]!, match[3]!, match[4]!);
    const endSec = parseTimecode(match[5]!, match[6]!, match[7]!, match[8]!);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
      continue;
    }

    const text = stripMarkup(lines.slice(timeLineIdx + 1).join(' '));
    if (!text) {
      continue;
    }

    cues.push({
      index: cues.length + 1,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      text,
    });
  }

  return cues;
}

function findContainingCueIndex(
  midSec: number,
  cues?: TranscriptCue[],
): number | undefined {
  if (!cues || cues.length === 0) return undefined;
  for (const c of cues) {
    if (midSec >= c.startSec - 0.08 && midSec <= c.endSec + 0.08) {
      return c.index;
    }
  }
  return undefined;
}

/**
 * Parses Whisper `--word_timestamps True --output_format json` output (or flat word-timing JSON)
 * into clean, monotonic, schema-valid `TranscriptWord[]`.
 */
export function parseWhisperWordsJson(
  rawInput: string | unknown,
  cues?: TranscriptCue[],
): TranscriptWord[] {
  const data = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
  if (!data || typeof data !== 'object') {
    return [];
  }

  const rawEntries: Array<Record<string, unknown>> = [];
  if (Array.isArray(data)) {
    for (const item of data) {
      if (item && typeof item === 'object') rawEntries.push(item as Record<string, unknown>);
    }
  } else {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.words)) {
      for (const item of obj.words) {
        if (item && typeof item === 'object') rawEntries.push(item as Record<string, unknown>);
      }
    } else if (Array.isArray(obj.segments)) {
      for (const seg of obj.segments) {
        if (seg && typeof seg === 'object' && Array.isArray((seg as Record<string, unknown>).words)) {
          for (const w of (seg as Record<string, unknown>).words as unknown[]) {
            if (w && typeof w === 'object') rawEntries.push(w as Record<string, unknown>);
          }
        }
      }
    }
  }

  const out: TranscriptWord[] = [];
  for (const item of rawEntries) {
    const rawText = typeof item.word === 'string'
      ? item.word
      : typeof item.text === 'string'
        ? item.text
        : '';
    const word = rawText.replace(/\s+/g, ' ').trim();
    if (!word) continue;

    const rawStart = Number(item.startSec ?? item.start);
    const rawEnd = Number(item.endSec ?? item.end);
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;

    const startSec = Math.max(0, Number(rawStart.toFixed(3)));
    const endSec = Math.max(startSec + 0.02, Number(rawEnd.toFixed(3)));
    const explicitCue =
      typeof item.cueIndex === 'number' && Number.isInteger(item.cueIndex) && item.cueIndex > 0
        ? item.cueIndex
        : undefined;
    const cueIndex = explicitCue ?? findContainingCueIndex((startSec + endSec) * 0.5, cues);

    out.push({
      word,
      startSec,
      endSec,
      ...(cueIndex !== undefined ? { cueIndex } : {}),
    });
  }

  out.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  return out;
}

/**
 * Loads externalized word-level timestamps (`wordsPath`, e.g. `assets/words.json`)
 * on demand so `transcript.json` and `timeline.json` stay compact for AI context efficiency.
 * Accepts both raw Whisper JSON (`{ segments: [...] }`) and flat `TranscriptWord[]` arrays.
 */
export function loadTranscriptWords(
  projectDir: string,
  wordsPath?: string,
  cues?: TranscriptCue[],
): TranscriptWord[] {
  if (!wordsPath || !wordsPath.trim()) {
    return [];
  }
  const absPath = path.isAbsolute(wordsPath)
    ? wordsPath
    : path.resolve(projectDir, wordsPath);
  if (!fs.existsSync(absPath)) {
    return [];
  }
  try {
    return parseWhisperWordsJson(fs.readFileSync(absPath, 'utf8'), cues);
  } catch {
    return [];
  }
}

/**
 * Deterministic fallback: splits sentence-level SRT cues into proportional word timings
 * using `Intl.Segmenter('zh-CN', { granularity: 'word' })` when Whisper word JSON is absent.
 */
export function estimateWordTimingsFromCues(cues: TranscriptCue[]): TranscriptWord[] {
  const segmenter =
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
      : null;

  const out: TranscriptWord[] = [];
  for (const cue of cues) {
    const span = Math.max(0.05, cue.endSec - cue.startSec);
    const tokens: string[] = [];
    if (segmenter) {
      for (const seg of segmenter.segment(cue.text)) {
        const clean = seg.segment.trim();
        if (clean && !/^[，。！？、；：,.!?;:"'“”‘’()（）\[\]【】—\-…]+$/.test(clean)) {
          tokens.push(clean);
        }
      }
    } else {
      tokens.push(...cue.text.split(/\s+/).filter(Boolean));
    }
    if (tokens.length === 0) continue;

    const weights = tokens.map((tok) => {
      let w = 0;
      for (const ch of tok) {
        w += /[\u4e00-\u9fa5]/.test(ch) ? 1.0 : 0.45;
      }
      return Math.max(0.5, w);
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    for (let i = 0; i < tokens.length; i += 1) {
      const startSec = Number((cue.startSec + (acc / totalWeight) * span).toFixed(3));
      acc += weights[i]!;
      const rawEnd = Number((cue.startSec + (acc / totalWeight) * span).toFixed(3));
      const endSec = Math.max(startSec + 0.02, rawEnd);
      out.push({
        word: tokens[i]!,
        startSec,
        endSec,
        cueIndex: cue.index,
      });
    }
  }
  return out;
}
