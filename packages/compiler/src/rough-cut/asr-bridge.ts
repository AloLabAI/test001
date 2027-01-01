/**
 * Clean-room MIT Whisper ASR Bridge, Fingerprint Cache, Packed Phrase View (`takes-packed.md`),
 * and Impromptu Strikethrough Review Markdown Generator/Parser.
 *
 * Strictly obeys the human/LLM-in-the-loop rule:
 * - Machine tools ONLY transcribe, cache, fold compact views, and annotate observable signals.
 * - Deletion decisions are ALWAYS authored/approved by the LLM + user, never silently by scripts.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  RoughCutPlanSchema,
  type RoughCutDroppedItem,
  type RoughCutPlan,
  type RoughCutSegment,
  type RoughCutTextOverride,
  type TranscriptWord,
} from '@studio/schema';
import { parseWhisperWordsJson } from '../srt-parser.ts';
import {
  applyTermDictionary,
  buildWhisperPromptHint,
  DEFAULT_TERM_DICTIONARY,
  type TermDictionary,
} from '../terms.ts';
import { ACOUSTIC_GUARD_DEFAULTS, compareSeamTranscript, type RoughCutAuditIssue } from './acoustic-guard.ts';
import { formatSecToClock } from './time-mapper.ts';

export interface WhisperRuntimeSpec {
  kind: 'python' | 'uvx';
  command: string;
  prefixArgs: string[];
  label: string;
}

export interface CachedWordsFile {
  version: '1.0';
  fingerprint: string;
  model: string;
  backend: string;
  language: string;
  createdAt: string;
  words: TranscriptWord[];
}

export interface PackedPhraseLine {
  startSec: number;
  endSec: number;
  text: string;
  gapBeforeSec: number;
  flags: string[];
}

function normalizeStartSnippet(text: string): string {
  return text.replace(/[\s，。！？、；：,.!?;:'"“”‘’]/g, '').slice(0, 6);
}

/**
 * Folds raw word-level timings into a compact (~12KB per 10-min talk) phrase view
 * split by pauses >= `pauseThresholdSec` (default 0.5s) or long sentence boundaries.
 * Annotates observable signals (long pauses, elongated words >= 0.65s, repeated starts)
 * WITHOUT making automatic cut decisions.
 */
export function buildTakesPackedMarkdown(
  words: TranscriptWord[],
  options?: {
    projectId?: string;
    pauseThresholdSec?: number;
    elongatedWordThresholdSec?: number;
    scriptSummary?: string;
  },
): { markdown: string; phrases: PackedPhraseLine[] } {
  const pauseThr = options?.pauseThresholdSec ?? 0.5;
  const elongatedThr = options?.elongatedWordThresholdSec ?? ACOUSTIC_GUARD_DEFAULTS.elongatedWordSec;

  const phrases: PackedPhraseLine[] = [];
  let bucket: TranscriptWord[] = [];
  let gapBefore = 0;

  const flushBucket = () => {
    if (bucket.length === 0) return;
    const text = bucket.map((w) => w.word).join('').replace(/\s+/g, ' ').trim();
    const startSec = Number(bucket[0]!.startSec.toFixed(2));
    const endSec = Number(bucket[bucket.length - 1]!.endSec.toFixed(2));
    const flags: string[] = [];

    if (gapBefore >= 2.0) {
      flags.push(`前停顿 ${gapBefore.toFixed(2)}s [长静音]`);
    } else if (gapBefore >= 0.8) {
      flags.push(`前停顿 ${gapBefore.toFixed(2)}s [灰区]`);
    }
    for (const w of bucket) {
      const wd = w.endSec - w.startSec;
      if (wd >= elongatedThr) {
        flags.push(`拉长词「${w.word}」${wd.toFixed(2)}s`);
      }
    }
    if (phrases.length > 0) {
      const prevHead = normalizeStartSnippet(phrases[phrases.length - 1]!.text);
      const currHead = normalizeStartSnippet(text);
      if (prevHead.length >= 4 && currHead.length >= 4 && prevHead.slice(0, 4) === currHead.slice(0, 4)) {
        flags.push('疑似开头重复(请人工判重录/强调)');
      }
    }

    phrases.push({ startSec, endSec, text, gapBeforeSec: Number(gapBefore.toFixed(2)), flags });
    bucket = [];
  };

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i]!;
    if (bucket.length === 0) {
      gapBefore = i === 0 ? w.startSec : Math.max(0, w.startSec - words[i - 1]!.endSec);
      bucket.push(w);
      continue;
    }
    const prev = bucket[bucket.length - 1]!;
    const gap = Math.max(0, w.startSec - prev.endSec);
    const curLen = bucket.reduce((acc, item) => acc + item.word.length, 0);
    const hardPunct = /[。！？!?]$/.test(prev.word);
    if (gap >= pauseThr || (hardPunct && curLen >= 16) || curLen >= 34) {
      flushBucket();
      gapBefore = gap;
      bucket = [w];
    } else {
      bucket.push(w);
    }
  }
  flushBucket();

  const lines: string[] = [
    `# 粗剪转写压缩视图 · \`${options?.projectId ?? 'episode'}\``,
    '',
    `> 共 ${words.length} 词，按 ≥${pauseThr}s 停顿折叠为 ${phrases.length} 条短语。方括号内为**客观声学/文本观测信号**，所有删留决策必须由大模型对照逐字稿与音频亲自拍板。`,
    '',
  ];
  if (options?.scriptSummary) {
    lines.push(`- 逐字稿参考：${options.scriptSummary}`, '');
  }
  for (const p of phrases) {
    const flagStr = p.flags.length > 0 ? `  <!-- ${p.flags.join(' | ')} -->` : '';
    lines.push(`- [${formatSecToClock(p.startSec)}-${formatSecToClock(p.endSec)}] (${p.startSec.toFixed(2)}-${p.endSec.toFixed(2)}s) ${p.text}${flagStr}`);
  }
  lines.push('');

  return { markdown: lines.join('\n'), phrases };
}

/**
 * Generates a timestamped Markdown strikethrough review sheet for impromptu (no-script) shoots.
 * Rules for the user:
 * - Keep `~~strikethrough~~` = delete this span
 * - Remove `~~` = restore this span
 * - Edit text directly without `~~` = fix subtitle text ONLY (audio stays untouched)
 */
export function generateImpromptuReviewMarkdown(
  words: TranscriptWord[],
  options?: {
    projectId?: string;
    pauseThresholdSec?: number;
    termDictionary?: TermDictionary;
  },
): string {
  const dict = options?.termDictionary ?? DEFAULT_TERM_DICTIONARY;
  const { phrases } = buildTakesPackedMarkdown(words, {
    projectId: options?.projectId,
    pauseThresholdSec: options?.pauseThresholdSec ?? 0.5,
  });

  const lines: string[] = [
    `# 无原稿即兴口播审稿单 · \`${options?.projectId ?? 'episode'}\``,
    '',
    '> 审稿操作说明：',
    '> 1. **保留 `~~删除线~~`** = 剪掉该句声音与画面；',
    '> 2. **去掉 `~~`** = 恢复保留该句；',
    '> 3. **直接修改文字（不加删除线）** = 仅修正字幕错字，**绝不动原声**；',
    '> 4. 改完后运行 `npm run rough-cut -- sync-review <projectId>` 自动回写 `rough-cut/cut-plan.json`。',
    '',
  ];

  for (const p of phrases) {
    const termRes = applyTermDictionary(p.text, { dict, startSec: p.startSec });
    const confirmHints = termRes.confirmations
      .map((c) => `[?${c.matched}→${c.suggested}${c.reason ? `:${c.reason}` : ''}]`)
      .join(' ');
    const hintSuffix = confirmHints ? ` ${confirmHints}` : '';
    const gapTag = p.gapBeforeSec >= 0.8 ? ` _(前停顿 ${p.gapBeforeSec.toFixed(2)}s)_` : '';
    lines.push(
      `- [${p.startSec.toFixed(2)}-${p.endSec.toFixed(2)}] ${termRes.text}${hintSuffix}${gapTag}`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

const REVIEW_LINE_RE = /^-\s*\[(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\]\s*(.+)$/;

/**
 * Parses a user-edited impromptu Markdown strikethrough review sheet back into a `RoughCutPlan`,
 * separating deleted spans (`~~...~~`), kept spans (auto-merging continuous utterances within
 * `inlinePauseKeepMaxSec`), and subtitle-only `textOverrides`.
 */
export function parseImpromptuReviewMarkdown(
  mdContent: string,
  basePlan: RoughCutPlan,
  originalPhrases?: PackedPhraseLine[],
  termDictionary: TermDictionary = DEFAULT_TERM_DICTIONARY,
): { plan: RoughCutPlan; keptLineCount: number; droppedLineCount: number; overrideCount: number } {
  const origByKey = new Map<string, string>();
  for (const p of originalPhrases ?? []) {
    const normalizedOrig = applyTermDictionary(p.text, { dict: termDictionary, startSec: p.startSec }).text;
    origByKey.set(`${p.startSec.toFixed(2)}-${p.endSec.toFixed(2)}`, normalizedOrig);
  }

  interface ParsedEntry {
    startSec: number;
    endSec: number;
    dropped: boolean;
    text: string;
  }

  const entries: ParsedEntry[] = [];
  for (const rawLine of mdContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    const m = REVIEW_LINE_RE.exec(line);
    if (!m) continue;
    const startSec = Number(m[1]);
    const endSec = Number(m[2]);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) continue;

    // Strip trailing helper tags like `_(前停顿 1.20s)_` and `[?Cloud→Claude:...]`
    const body = m[3]!
      .replace(/\s*_\(前停顿[^)]*\)_\s*$/g, '')
      .replace(/\s*\[\?[^\]]+\]/g, '')
      .trim();

    const isStrikethrough = /^~~[\s\S]+~~$/.test(body);
    const cleanText = isStrikethrough ? body.slice(2, -2).trim() : body;
    entries.push({ startSec, endSec, dropped: isStrikethrough, text: cleanText });
  }

  if (entries.length === 0) {
    throw new Error('审稿单中未解析到有效的 `- [start-end] 文本` 行');
  }

  const keepMaxGap = basePlan.pacingPolicy.inlinePauseKeepMaxSec;
  const segments: RoughCutSegment[] = [];
  const droppedItems: RoughCutDroppedItem[] = [];
  const textOverrides: RoughCutTextOverride[] = [];

  let keptLineCount = 0;
  let droppedLineCount = 0;

  let curStart = -1;
  let curEnd = -1;
  let curFirstText = '';
  let curLastText = '';

  const flushSeg = (cutType: RoughCutSegment['cutType'] = 'clean-boundary') => {
    if (curStart < 0 || curEnd <= curStart) return;
    const id = `rc-${String(segments.length + 1).padStart(2, '0')}`;
    segments.push({
      id,
      kind: 'keep',
      srcStartSec: Number(curStart.toFixed(3)),
      srcEndSec: Number(curEnd.toFixed(3)),
      anchorStartText: curFirstText.slice(0, 8),
      anchorEndText: curLastText.slice(-8),
      cutType,
    });
    curStart = -1;
    curEnd = -1;
    curFirstText = '';
    curLastText = '';
  };

  let hadDropSinceLastKeep = false;
  for (const e of entries) {
    if (e.dropped) {
      droppedLineCount += 1;
      flushSeg(hadDropSinceLastKeep ? 'ng-retake' : 'clean-boundary');
      droppedItems.push({
        srcStartSec: Number(e.startSec.toFixed(3)),
        srcEndSec: Number(e.endSec.toFixed(3)),
        text: e.text,
        category: 'retake',
        rationale: '审稿单标为删除线',
      });
      hadDropSinceLastKeep = true;
      continue;
    }

    keptLineCount += 1;
    const origKey = `${e.startSec.toFixed(2)}-${e.endSec.toFixed(2)}`;
    const origText = origByKey.get(origKey);
    if (origText && origText.trim() !== e.text.trim() && e.text.trim().length > 0) {
      textOverrides.push({
        srcStartSec: Number(e.startSec.toFixed(3)),
        srcEndSec: Number(e.endSec.toFixed(3)),
        from: origText.trim(),
        to: e.text.trim(),
        reason: '审稿单手工纠字（仅改字幕不动原声）',
      });
    }

    if (curStart < 0) {
      curStart = e.startSec;
      curEnd = e.endSec;
      curFirstText = e.text;
      curLastText = e.text;
    } else if (e.startSec - curEnd <= keepMaxGap) {
      curEnd = e.endSec;
      curLastText = e.text;
    } else {
      flushSeg(hadDropSinceLastKeep ? 'ng-retake' : 'pause-compress');
      hadDropSinceLastKeep = false;
      curStart = e.startSec;
      curEnd = e.endSec;
      curFirstText = e.text;
      curLastText = e.text;
    }
  }
  flushSeg(hadDropSinceLastKeep ? 'ng-retake' : 'clean-boundary');

  // Add tail hold to final segment if sourceDuration known
  if (segments.length > 0 && basePlan.sourceFingerprint) {
    const last = segments[segments.length - 1]!;
    last.srcEndSec = Number(
      Math.min(
        basePlan.sourceFingerprint.durationSec,
        last.srcEndSec + basePlan.pacingPolicy.tailHoldSec,
      ).toFixed(3),
    );
  }

  const nextPlan = RoughCutPlanSchema.parse({
    ...basePlan,
    scriptMode: 'impromptu',
    approvedByUser: false,
    segments,
    droppedItems,
    textOverrides,
  });

  return {
    plan: nextPlan,
    keptLineCount,
    droppedLineCount,
    overrideCount: textOverrides.length,
  };
}

/**
 * Resolves an available local Whisper Python runtime following the auto-fallback chain:
 * 1. `STUDIO_WHISPER_PYTHON` env var
 * 2. Local existing venv (`~/.venvs/ai-video-edit/bin/python`)
 * 3. `uvx` with `openai-whisper` (matches Intel macOS compatibility in SKILL.md)
 */
export function resolveWhisperRuntime(env: NodeJS.ProcessEnv = process.env): WhisperRuntimeSpec | null {
  const candidates: Array<{ path: string; label: string }> = [];
  if (env.STUDIO_WHISPER_PYTHON?.trim()) {
    candidates.push({ path: env.STUDIO_WHISPER_PYTHON.trim(), label: 'STUDIO_WHISPER_PYTHON' });
  }
  const homeVenv = path.join(os.homedir(), '.venvs', 'ai-video-edit', 'bin', 'python');
  if (fs.existsSync(homeVenv)) {
    candidates.push({ path: homeVenv, label: '~/.venvs/ai-video-edit' });
  }

  for (const cand of candidates) {
    if (!fs.existsSync(cand.path)) continue;
    const probe = spawnSync(
      cand.path,
      ['-c', 'import importlib.util, sys; ok = bool(importlib.util.find_spec("faster_whisper") or importlib.util.find_spec("whisper")); sys.exit(0 if ok else 1)'],
      { stdio: 'pipe', timeout: 10000 },
    );
    if (probe.status === 0) {
      return { kind: 'python', command: cand.path, prefixArgs: [], label: cand.label };
    }
  }

  const uvxCheck = spawnSync('uvx', ['--version'], { stdio: 'pipe', timeout: 5000 });
  if (uvxCheck.status === 0) {
    return {
      kind: 'uvx',
      command: 'uvx',
      prefixArgs: [
        '--python',
        '3.11',
        '--with',
        'numpy<2',
        '--with',
        'numba==0.60.0',
        '--with',
        'llvmlite==0.43.0',
        '--from',
        'openai-whisper',
        'python',
      ],
      label: 'uvx(openai-whisper)',
    };
  }

  return null;
}

export function computeMediaCacheFingerprint(mediaPath: string, model: string): string {
  const stat = fs.statSync(mediaPath);
  return `${stat.size}-${Math.floor(stat.mtimeMs)}-${model}`;
}

/**
 * Transcribes media into word-level JSON using the local Whisper bridge (with fingerprint cache),
 * or imports user-provided external `--words-json` without requiring Python.
 */
export function transcribeOrLoadCachedWords(options: {
  studioRoot: string;
  mediaPath: string;
  cacheJsonPath: string;
  model?: string;
  language?: string;
  externalWordsJsonPath?: string;
  termDictionary?: TermDictionary;
  extraPromptTerms?: string[];
  timeoutMs?: number;
}): { words: TranscriptWord[]; fromCache: boolean; backend: string; model: string } {
  const model = options.model ?? process.env.STUDIO_WHISPER_MODEL ?? 'large-v3-turbo';
  const language = options.language ?? 'zh';

  // 1. User-supplied external word JSON bypasses local Python ASR completely
  if (options.externalWordsJsonPath) {
    if (!fs.existsSync(options.externalWordsJsonPath)) {
      throw new Error(`找不到外部词级时间戳 JSON：${options.externalWordsJsonPath}`);
    }
    const words = parseWhisperWordsJson(fs.readFileSync(options.externalWordsJsonPath, 'utf8'));
    if (words.length === 0) {
      throw new Error(`外部词级 JSON 中未解析到有效词时间戳：${options.externalWordsJsonPath}`);
    }
    fs.mkdirSync(path.dirname(options.cacheJsonPath), { recursive: true });
    const payload: CachedWordsFile = {
      version: '1.0',
      fingerprint: computeMediaCacheFingerprint(options.mediaPath, 'external-json'),
      model: 'external-json',
      backend: 'external-json',
      language,
      createdAt: new Date().toISOString(),
      words,
    };
    fs.writeFileSync(options.cacheJsonPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    return { words, fromCache: false, backend: 'external-json', model: 'external-json' };
  }

  const fp = computeMediaCacheFingerprint(options.mediaPath, model);
  if (fs.existsSync(options.cacheJsonPath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(options.cacheJsonPath, 'utf8')) as Partial<CachedWordsFile>;
      if (cached.fingerprint === fp && Array.isArray(cached.words) && cached.words.length > 0) {
        return {
          words: cached.words,
          fromCache: true,
          backend: cached.backend ?? 'cache',
          model: cached.model ?? model,
        };
      }
    } catch {
      // Cache corrupted -> regenerate cleanly
    }
  }

  const runtime = resolveWhisperRuntime();
  if (!runtime) {
    throw new Error(
      '未检测到本机 Whisper 运行时（已依次检查 STUDIO_WHISPER_PYTHON、~/.venvs/ai-video-edit、uvx）。' +
        '请安装 openai-whisper / faster-whisper，或通过 --words-json <whisper.json> 直接导入外部词级时间戳。',
    );
  }

  const scriptPath = path.join(
    options.studioRoot,
    'packages',
    'compiler',
    'scripts',
    'whisper_transcribe.py',
  );
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`找不到转写桥接脚本：${scriptPath}`);
  }

  const promptHint = buildWhisperPromptHint(
    options.termDictionary ?? DEFAULT_TERM_DICTIONARY,
    options.extraPromptTerms ?? [],
  );
  const tmpOut = path.join(os.tmpdir(), `studio-whisper-${Date.now()}-${process.pid}.json`);

  try {
    const args = [
      ...runtime.prefixArgs,
      scriptPath,
      'words',
      '--audio',
      options.mediaPath,
      '--out',
      tmpOut,
      '--model',
      model,
      '--language',
      language,
      '--prompt',
      promptHint,
    ];
    const run = spawnSync(runtime.command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
      timeout: options.timeoutMs ?? 20 * 60 * 1000,
    });
    if (run.error || run.status !== 0 || !fs.existsSync(tmpOut)) {
      const detail = run.error?.message || run.stderr || run.stdout || `exit ${run.status}`;
      throw new Error(`Whisper 转写失败 (${runtime.label})：${detail}`);
    }
    const rawResult = JSON.parse(fs.readFileSync(tmpOut, 'utf8')) as {
      backend?: string;
      model?: string;
      words?: unknown;
    };
    const words = parseWhisperWordsJson(rawResult.words ?? rawResult);
    if (words.length === 0) {
      throw new Error('Whisper 转写结果为空，请检查音频轨是否静音');
    }

    fs.mkdirSync(path.dirname(options.cacheJsonPath), { recursive: true });
    const payload: CachedWordsFile = {
      version: '1.0',
      fingerprint: fp,
      model: rawResult.model ?? model,
      backend: rawResult.backend ?? runtime.label,
      language,
      createdAt: new Date().toISOString(),
      words,
    };
    fs.writeFileSync(options.cacheJsonPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    return { words, fromCache: false, backend: payload.backend, model: payload.model };
  } finally {
    if (fs.existsSync(tmpOut)) {
      fs.rmSync(tmpOut, { force: true });
    }
  }
}

/**
 * Pitfall 3 Seam Audit: concatenates 1.5s before + 1.5s after each jump-cut seam into a 3s WAV,
 * runs isolated ASR (seeded with `terms.ts` prompt hints), and flags extra (hidden retake)
 * or missing (clipped tail/onset) words.
 */
export function auditJumpCutSeamsWithAsr(options: {
  studioRoot: string;
  mediaPath: string;
  plan: RoughCutPlan;
  words: TranscriptWord[];
  termDictionary?: TermDictionary;
  model?: string;
  timeoutMs?: number;
}): { issues: RoughCutAuditIssue[]; seamsChecked: number; skippedReason?: string } {
  const runtime = resolveWhisperRuntime();
  if (!runtime) {
    return {
      issues: [],
      seamsChecked: 0,
      skippedReason: '未检测到本地 Whisper 运行时，跳过接缝 1.5s 单独二次转写扫雷',
    };
  }

  const scriptPath = path.join(
    options.studioRoot,
    'packages',
    'compiler',
    'scripts',
    'whisper_transcribe.py',
  );
  if (!fs.existsSync(scriptPath)) {
    return { issues: [], seamsChecked: 0, skippedReason: '缺少 whisper_transcribe.py' };
  }

  const dict = options.termDictionary ?? DEFAULT_TERM_DICTIONARY;
  const promptHint = buildWhisperPromptHint(dict);
  const winSec = ACOUSTIC_GUARD_DEFAULTS.seamWindowSec;
  const model = options.model ?? process.env.STUDIO_WHISPER_MODEL ?? 'large-v3-turbo';

  const keepSegs = options.plan.segments.filter((s) => s.kind === 'keep');
  const seamPairs: Array<{
    prev: RoughCutSegment;
    next: RoughCutSegment;
    editedAtSec: number;
    expectedText: string;
  }> = [];

  let editedAcc = 0;
  for (let i = 0; i < options.plan.segments.length; i += 1) {
    const seg = options.plan.segments[i]!;
    const prev = i > 0 ? options.plan.segments[i - 1]! : null;
    if (seg.kind === 'keep' && prev && prev.kind === 'keep' && seg.srcStartSec - prev.srcEndSec > 0.02) {
      const beforeWords = options.words
        .filter((w) => w.startSec >= prev.srcEndSec - winSec - 0.02 && w.endSec <= prev.srcEndSec + 0.02)
        .map((w) => w.word)
        .join('');
      const afterWords = options.words
        .filter((w) => w.startSec >= seg.srcStartSec - 0.02 && w.endSec <= seg.srcStartSec + winSec + 0.02)
        .map((w) => w.word)
        .join('');
      seamPairs.push({
        prev,
        next: seg,
        editedAtSec: Number(editedAcc.toFixed(3)),
        expectedText: beforeWords + afterWords,
      });
    }
    editedAcc += seg.kind === 'gap' ? (seg.gapDurationSec ?? 0) : Math.max(0, seg.srcEndSec - seg.srcStartSec);
  }

  if (seamPairs.length === 0 || keepSegs.length < 2) {
    return { issues: [], seamsChecked: 0 };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-seam-audit-'));
  const issues: RoughCutAuditIssue[] = [];

  try {
    const manifest: Array<{ id: string; wavPath: string }> = [];
    for (let idx = 0; idx < seamPairs.length; idx += 1) {
      const pair = seamPairs[idx]!;
      const wavPath = path.join(tmpDir, `seam_${idx}.wav`);
      const preStart = Math.max(0, pair.prev.srcEndSec - winSec);
      const preDur = Math.max(0.1, pair.prev.srcEndSec - preStart);
      const postStart = pair.next.srcStartSec;
      const postDur = Math.max(0.1, Math.min(winSec, pair.next.srcEndSec - pair.next.srcStartSec));
      execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-i',
          options.mediaPath,
          '-filter_complex',
          `[0:a]atrim=start=${preStart.toFixed(3)}:duration=${preDur.toFixed(3)},asetpts=PTS-STARTPTS[a0];` +
            `[0:a]atrim=start=${postStart.toFixed(3)}:duration=${postDur.toFixed(3)},asetpts=PTS-STARTPTS[a1];` +
            `[a0][a1]concat=n=2:v=0:a=1,aresample=16000[out]`,
          '-map',
          '[out]',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-c:a',
          'pcm_s16le',
          wavPath,
        ],
        { stdio: 'pipe' },
      );
      manifest.push({ id: `${pair.prev.id}->${pair.next.id}`, wavPath });
    }

    const manifestPath = path.join(tmpDir, 'seams.json');
    const outPath = path.join(tmpDir, 'seams-out.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest), 'utf8');

    const run = spawnSync(
      runtime.command,
      [
        ...runtime.prefixArgs,
        scriptPath,
        'batch-text',
        '--manifest',
        manifestPath,
        '--out',
        outPath,
        '--model',
        model,
        '--language',
        'zh',
        '--prompt',
        promptHint,
      ],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 32 * 1024 * 1024,
        timeout: options.timeoutMs ?? 10 * 60 * 1000,
      },
    );

    if (run.error || run.status !== 0 || !fs.existsSync(outPath)) {
      const detail = run.error?.message || run.stderr || run.stdout || `exit ${run.status}`;
      return {
        issues: [],
        seamsChecked: 0,
        skippedReason: `接缝二次转写失败：${detail}`,
      };
    }

    const heardById = JSON.parse(fs.readFileSync(outPath, 'utf8')) as Record<string, string>;
    for (let idx = 0; idx < seamPairs.length; idx += 1) {
      const pair = seamPairs[idx]!;
      const key = `${pair.prev.id}->${pair.next.id}`;
      const heard = heardById[key] ?? '';
      const diff = compareSeamTranscript(pair.expectedText, heard, dict);
      if (diff.extra.length > 0 || diff.missing.length > 0) {
        issues.push({
          level: 'warning',
          kind: 'seam-transcript-diff',
          segmentId: pair.next.id,
          atSrcSec: pair.next.srcStartSec,
          atEditedSec: pair.editedAtSec,
          message:
            `${key} 接缝单独听扫雷告警：期望「${pair.expectedText}」，实听「${heard}」` +
            (diff.extra.length > 0 ? ` | 多出[${diff.extra.join('、')}]` : '') +
            (diff.missing.length > 0 ? ` | 缺失[${diff.missing.join('、')}]` : ''),
        });
      }
    }

    return { issues, seamsChecked: seamPairs.length };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
