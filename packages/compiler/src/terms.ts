import fs from 'node:fs';
import path from 'node:path';
import type { TermConfirmation, TranscriptCue } from '@studio/schema';

export interface TermAutoRule {
  to: string;
  from: string[];
}

export interface TermConfirmRule {
  to: string;
  from: string[];
  unless?: string[];
  why?: string;
}

export interface TermDictionary {
  /** High-frequency terminology hints injected into Whisper initial_prompt */
  hint?: string[];
  auto: TermAutoRule[];
  confirm: TermConfirmRule[];
}

export interface TermChange {
  cueIndex?: number;
  from: string;
  to: string;
}

export interface TermCorrectionResult {
  text: string;
  autoChanges: TermChange[];
  confirmations: TermConfirmation[];
}

/**
 * Built-in AI & tech terminology dictionary.
 * Rules strictly change text only — timestamps are NEVER altered.
 * - `auto`: high-confidence fixes applied automatically (case-insensitive whole-word for Latin)
 * - `confirm`: ambiguous candidates surfaced in Gate 1 without silent mutation
 */
export const DEFAULT_TERM_DICTIONARY: TermDictionary = {
  hint: [
    'Claude',
    'Gemini',
    'Codex',
    'ChatGPT',
    'OpenAI',
    'Anthropic',
    'GitHub',
    'Opus',
    'Sonnet',
    'Haiku',
    'Cursor',
    'Copilot',
    'DeepSeek',
    'Kimi',
    'Qwen',
    'Sora',
    'Midjourney',
    'Grok',
    'HyperFrames',
    'Antigravity',
    '反重力',
    'MCP',
    'Agent',
    'Skill',
    'Prompt',
    'Token',
    'API',
    'CLI',
    'LLM',
    'RAG',
  ],
  auto: [
    { to: 'Claude', from: ['claude', 'Clode', 'Claud', '克劳德·', '克劳德'] },
    { to: 'Codex', from: ['codex', 'Codec', 'CodeX', 'Code X'] },
    { to: 'ChatGPT', from: ['chatgpt', 'Chat GPT', 'chat gpt', 'ChatGBT', '恰特GPT'] },
    { to: 'OpenAI', from: ['openai', 'Open AI', 'open ai', 'OpenAl'] },
    { to: 'Anthropic', from: ['anthropic', 'Anthropics', '安索匹克'] },
    { to: 'GitHub', from: ['github', 'get Hub', 'Git Hub', 'git hub', 'Github'] },
    { to: 'Opus', from: ['Obis', 'Opis', '欧帕斯'] },
    { to: 'Gemini', from: ['gemini', 'Gemeni', 'Jemini', '杰米尼'] },
    { to: 'DeepSeek', from: ['deepseek', 'Deep Seek', 'deep seek'] },
    { to: 'Midjourney', from: ['midjourney', 'Mid Journey', 'Mid journey'] },
    { to: 'Copilot', from: ['copilot', 'Co-pilot', 'Co pilot'] },
    { to: 'Hugging Face', from: ['hugging face', 'HuggingFace', 'huggingface'] },
    { to: 'HyperFrames', from: ['hyperframes', 'Hyper Frames', 'hyper frames'] },
    { to: 'Antigravity', from: ['antigravity', 'Anti Gravity', 'anti gravity'] },
    { to: '反重力', from: ['反周力', '反众力', '反重立'] },
    { to: 'Grok', from: ['grok'] },
    { to: 'Kimi', from: ['kimi'] },
    { to: 'MCP', from: ['mcp'] },
    { to: 'API', from: ['api'] },
    { to: 'CLI', from: ['cli'] },
    { to: 'LLM', from: ['llm'] },
    { to: 'RAG', from: ['rag'] },
    { to: 'BGM', from: ['bgm'] },
    { to: 'SRT', from: ['srt'] },
    { to: 'MP4', from: ['mp4'] },
  ],
  confirm: [
    {
      to: 'Claude',
      from: ['Cloud', 'Clouds'],
      unless: ['Google Cloud', 'iCloud', 'Cloudflare', 'Cloud Run', '云'],
      why: '也可能说的是云服务',
    },
    {
      to: 'Gemini',
      from: ['Germany', '双子星', '双子座'],
      why: '也可能说的是德国或星座',
    },
    {
      to: 'Grok',
      from: ['Groq', 'Grock'],
      why: 'Groq 是另一家芯片/推理公司',
    },
    {
      to: 'Kimi',
      from: ['Kimmy'],
      why: '也可能是人名 Kimmy',
    },
    {
      to: 'Cursor',
      from: ['cursor'],
      unless: ['光标'],
      why: '也可能指界面光标',
    },
    {
      to: 'Sora',
      from: ['Sorah'],
      why: '也可能是人名',
    },
    {
      to: 'Agent',
      from: ['agent'],
      why: '英文普通词，按语境决定是否大写',
    },
  ],
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildTermPattern(term: string): RegExp {
  if (/[A-Za-z0-9]/.test(term)) {
    return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(term)}(?![A-Za-z0-9])`, 'gi');
  }
  return new RegExp(escapeRegExp(term), 'g');
}

export function mergeTermDictionaries(
  base: TermDictionary,
  extra?: Partial<TermDictionary>,
): TermDictionary {
  if (!extra) return base;
  const mergedHint = Array.from(
    new Set([...(base.hint ?? []), ...(Array.isArray(extra.hint) ? extra.hint : [])]),
  ).filter((s) => typeof s === 'string' && s.trim().length > 0);
  return {
    hint: mergedHint,
    auto: [...base.auto, ...(Array.isArray(extra.auto) ? extra.auto : [])],
    confirm: [...base.confirm, ...(Array.isArray(extra.confirm) ? extra.confirm : [])],
  };
}

/**
 * Builds a concise Mandarin Whisper `initial_prompt` seeded with AI/tech terminology
 * so ASR favors canonical spelling during rough-cut transcription & seam audits.
 */
export function buildWhisperPromptHint(
  dict: TermDictionary = DEFAULT_TERM_DICTIONARY,
  extraTerms: string[] = [],
  maxChars = 280,
): string {
  const terms = Array.from(
    new Set([
      ...(dict.hint ?? []),
      ...extraTerms.map((s) => s.trim()).filter(Boolean),
    ]),
  );
  if (terms.length === 0) {
    return '以下是简体中文普通话口播内容，请准确保留标点与中英文专有名词。';
  }
  const base = `以下是简体中文普通话口播，会提到 ${terms.join('、')}。`;
  return base.length <= maxChars ? base : base.slice(0, maxChars - 1) + '。';
}

/**
 * Loads built-in terms and optionally merges project-local `<projectDir>/terms.json`.
 */
export function loadTermDictionary(projectDir?: string): TermDictionary {
  if (!projectDir) {
    return DEFAULT_TERM_DICTIONARY;
  }
  const customPath = path.join(projectDir, 'terms.json');
  if (!fs.existsSync(customPath)) {
    return DEFAULT_TERM_DICTIONARY;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(customPath, 'utf8')) as Partial<TermDictionary>;
    return mergeTermDictionaries(DEFAULT_TERM_DICTIONARY, raw);
  } catch {
    return DEFAULT_TERM_DICTIONARY;
  }
}

export function applyTermDictionary(
  rawText: string,
  options?: {
    dict?: TermDictionary;
    cueIndex?: number;
    startSec?: number;
  },
): TermCorrectionResult {
  const dict = options?.dict ?? DEFAULT_TERM_DICTIONARY;
  const cueIndex = options?.cueIndex ?? 1;
  const startSec = options?.startSec ?? 0;

  const autoChanges: TermChange[] = [];
  const confirmations: TermConfirmation[] = [];
  let text = rawText;

  // Apply longest source patterns first to avoid partial matches
  const flatAuto: Array<{ pattern: RegExp; to: string; len: number }> = [];
  for (const rule of dict.auto) {
    const sortedFrom = [...rule.from].sort((a, b) => b.length - a.length);
    for (const f of sortedFrom) {
      if (!f) continue;
      flatAuto.push({ pattern: buildTermPattern(f), to: rule.to, len: f.length });
    }
  }
  flatAuto.sort((a, b) => b.len - a.len);

  for (const entry of flatAuto) {
    text = text.replace(entry.pattern, (matched) => {
      if (matched !== entry.to) {
        autoChanges.push({ cueIndex, from: matched, to: entry.to });
      }
      return entry.to;
    });
  }

  // Scan ambiguous confirmation candidates without mutating text
  const seenConfirm = new Set<string>();
  for (const rule of dict.confirm) {
    const unlessList = (rule.unless ?? []).map((u) => u.toLowerCase());
    for (const f of rule.from) {
      if (!f) continue;
      const pattern = buildTermPattern(f);
      for (const match of text.matchAll(pattern)) {
        const matched = match[0];
        if (matched === rule.to) continue;
        const idx = match.index ?? 0;
        const ctxStart = Math.max(0, idx - 8);
        const ctxEnd = Math.min(text.length, idx + matched.length + 8);
        const context = text.slice(ctxStart, ctxEnd).trim();
        const lowerCtx = context.toLowerCase();
        if (unlessList.some((u) => lowerCtx.includes(u))) {
          continue;
        }
        const dedupeKey = `${cueIndex}:${idx}:${matched}:${rule.to}`;
        if (seenConfirm.has(dedupeKey)) continue;
        seenConfirm.add(dedupeKey);
        confirmations.push({
          cueIndex,
          startSec,
          matched,
          suggested: rule.to,
          context,
          reason: rule.why ?? '',
        });
      }
    }
  }

  return { text, autoChanges, confirmations };
}

/**
 * Applies terminology corrections across transcript cues while strictly keeping
 * all `startSec` / `endSec` timestamps untouched.
 */
export function applyTermDictionaryToCues(
  cues: TranscriptCue[],
  dict: TermDictionary = DEFAULT_TERM_DICTIONARY,
): {
  cues: TranscriptCue[];
  autoChanges: TermChange[];
  confirmations: TermConfirmation[];
} {
  const autoChanges: TermChange[] = [];
  const confirmations: TermConfirmation[] = [];
  const nextCues = cues.map((cue) => {
    const res = applyTermDictionary(cue.text, {
      dict,
      cueIndex: cue.index,
      startSec: cue.startSec,
    });
    autoChanges.push(...res.autoChanges);
    confirmations.push(...res.confirmations);
    return {
      index: cue.index,
      startSec: cue.startSec,
      endSec: cue.endSec,
      text: res.text,
    };
  });

  return { cues: nextCues, autoChanges, confirmations };
}
