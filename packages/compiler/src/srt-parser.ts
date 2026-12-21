import type { TranscriptCue } from '@studio/schema';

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
