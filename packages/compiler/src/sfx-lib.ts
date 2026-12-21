import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SfxCategorySchema, type SfxCategory } from '@studio/schema';

export interface SfxIndexItem {
  f: string;        // relative path under lib dir, e.g. "whoosh/whoosh_01.wav"
  d: number;        // duration in seconds
  p: number;        // peakAt: loudest 100ms window center in seconds
  hiRatio?: number; // high-frequency (>5kHz) energy ratio 0..1 (flags harsh sounds)
  origin?: string;  // original source filename / "procedural-starter"
}

export interface SfxCategoryMeta {
  zh: string;
  maxSec: number;
  usage: string;
}

export interface SfxIndex {
  version: '1.0';
  sampleRate: number;
  targetRmsDb: number;
  cats: Record<string, { zh: string; items: SfxIndexItem[] }>;
}

const SAMPLE_RATE = 48000;
const TARGET_RMS_DB = -16.0;
const PEAK_CEIL = Math.pow(10, -1.0 / 20); // -1.0 dBFS ceiling

export const SFX_CATEGORIES: Record<SfxCategory, SfxCategoryMeta> = {
  whoosh: { zh: '转场呼啸', maxSec: 2.0, usage: '站位切换、推屏滑入、镜头飞过' },
  impact: { zh: '重击', maxSec: 3.0, usage: '开场断言、大结论砸下' },
  riser: { zh: '上扬', maxSec: 5.0, usage: '大揭晓前 1–2 秒铺垫' },
  up: { zh: '短上扬', maxSec: 0.6, usage: '小元素升起、数字跳涨' },
  rewind: { zh: '倒带', maxSec: 2.2, usage: '时间轴倒带、回顾前情' },
  scratch: { zh: '刹车反转', maxSec: 1.5, usage: '误区反转、突然打断' },
  glitch: { zh: '故障', maxSec: 1.5, usage: '出错对比、科技切镜' },
  ding: { zh: '重点提示', maxSec: 2.0, usage: '核心关键词与金句亮起' },
  sparkle: { zh: '高光闪耀', maxSec: 2.0, usage: '核心亮点、扫光高光' },
  correct: { zh: '正确勾选', maxSec: 1.6, usage: '打勾验收、事实揭晓' },
  wrong: { zh: '错误否定', maxSec: 1.6, usage: '误区划掉、反面案例' },
  notify: { zh: '消息通知', maxSec: 1.4, usage: '弹窗卡片、对话气泡' },
  tick: { zh: '倒计时滴答', maxSec: 1.2, usage: '倒计时节拍、步骤计时' },
  pop: { zh: '轻弹出', maxSec: 0.7, usage: '要点拍卡、标签、小图标弹出' },
  appear: { zh: '面板出现', maxSec: 0.8, usage: '信息卡片、窗口展开' },
  dismiss: { zh: '面板收起', maxSec: 0.8, usage: '面板退场、清场' },
  click: { zh: '点击', maxSec: 0.5, usage: 'UiCursor 光标点击按钮' },
  toggle: { zh: '开关拨动', maxSec: 0.6, usage: '开关切换、状态反转' },
  typing: { zh: '打字敲击', maxSec: 4.0, usage: '终端命令、代码逐字输入' },
  camera: { zh: '快门', maxSec: 1.0, usage: '截图证据出现' },
  paper: { zh: '纸张翻页', maxSec: 1.4, usage: '文档摘录、切换条款' },
  flip: { zh: '翻牌', maxSec: 1.0, usage: '卡片翻面、档位切换' },
  stamp: { zh: '盖章定论', maxSec: 1.0, usage: '盖章锁定、核心结论' },
  question: { zh: '疑问', maxSec: 1.4, usage: '反问悬念抛题' },
  suspense: { zh: '悬念铺底', maxSec: 4.0, usage: '揭晓前短悬念' },
  win: { zh: '达成成就', maxSec: 2.5, usage: '目标达成、里程碑完成' },
  coin: { zh: '金额到账', maxSec: 2.0, usage: '成本节省、营收数据' },
  lock: { zh: '锁定上锁', maxSec: 1.4, usage: '权限边界、规则锁定' },
  scan: { zh: '扫描', maxSec: 1.4, usage: '进度扫描、AI 分析' },
  scroll: { zh: '滚动', maxSec: 1.0, usage: '列表/代码滚动' },
};

// Auto-categorization rules for Kenney CC0 Audio packs (zero code copied, filename prefix matching)
const KENNEY_PREFIX_RULES: Array<[RegExp, SfxCategory]> = [
  [/^(?:click|mouseclick|mouserelease|select)/i, 'click'],
  [/^(?:switch|toggle)/i, 'toggle'],
  [/^maximize_/i, 'appear'],
  [/^(?:minimize|close|back)_/i, 'dismiss'],
  [/^(?:drop|pluck|open|rollover)/i, 'pop'],
  [/^error_/i, 'wrong'],
  [/^confirmation_/i, 'correct'],
  [/^question_/i, 'question'],
  [/^(?:glass|bong|impactBell)_/i, 'ding'],
  [/^(?:glitch|zap|phaseJump)/i, 'glitch'],
  [/^scroll_/i, 'scroll'],
  [/^(?:scratch|book)/i, 'paper'],
  [/^impact(?:Wood|Plank|Plate)_/i, 'stamp'],
  [/^(?:impact(?:Soft|Punch)|lowFrequency)/i, 'impact'],
  [/^(?:phaserUp|highUp|powerUp)/i, 'up'],
  [/^(?:threeTone|twoTone|tone|pepSound)/i, 'notify'],
  [/^card[-_]/i, 'flip'],
  [/^(?:chips|handleCoins)/i, 'coin'],
  [/^metal(?:Latch|Click)/i, 'lock'],
  [/^tick_/i, 'tick'],
  [/^whoosh/i, 'whoosh'],
  [/^riser/i, 'riser'],
  [/^shutter|camera/i, 'camera'],
  [/^typ(?:e|ing)|key/i, 'typing'],
];

const AUDIO_EXT_RE = /\.(?:wav|mp3|ogg|flac|m4a|aac)$/i;

/**
 * Resolves the local SFX library directory:
 * 1. Explicit override path
 * 2. `STUDIO_SFX_LIB` environment variable
 * 3. Default `<studioRoot>/assets/sfx-lib`
 */
export function resolveSfxLibDir(studioRoot: string, override?: string): string {
  if (override && override.trim()) {
    return path.resolve(override.trim());
  }
  const envDir = process.env.STUDIO_SFX_LIB?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }
  return path.join(studioRoot, 'assets', 'sfx-lib');
}

export function loadSfxIndex(libDir: string): SfxIndex | null {
  const indexPath = path.join(libDir, 'index.json');
  if (!fs.existsSync(indexPath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(indexPath, 'utf8')) as SfxIndex;
}

/**
 * Writes a standard 16-bit PCM stereo WAV file directly in Node (zero external deps).
 */
export function writeWav16Stereo(
  outPath: string,
  left: Float32Array,
  right: Float32Array,
  sampleRate = SAMPLE_RATE,
): void {
  const numFrames = Math.min(left.length, right.length);
  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataBytes = numFrames * blockAlign;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]!));
    const r = Math.max(-1, Math.min(1, right[i]!));
    buf.writeInt16LE(Math.round(l * 32767), offset);
    buf.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
}

/**
 * Trims silence, caps length with fade-out, normalizes loudest 100ms RMS to -16 dBFS
 * (clamping peaks at -1 dBFS), and computes `peakAt` + high-frequency ratio.
 */
export function processStereoBuffer(
  rawL: Float32Array,
  rawR: Float32Array,
  maxSec: number,
  sampleRate = SAMPLE_RATE,
): {
  left: Float32Array;
  right: Float32Array;
  durationSec: number;
  peakAtSec: number;
  hiRatio: number;
} {
  const n = Math.min(rawL.length, rawR.length);
  if (n === 0) {
    return {
      left: new Float32Array(0),
      right: new Float32Array(0),
      durationSec: 0,
      peakAtSec: 0,
      hiRatio: 0,
    };
  }

  // 1. Trim leading & trailing silence below -48 dBFS (approx 0.004)
  const silThresh = 0.004;
  let start = 0;
  while (start < n - 1 && Math.max(Math.abs(rawL[start]!), Math.abs(rawR[start]!)) < silThresh) {
    start += 1;
  }
  let end = n;
  while (end > start + 1 && Math.max(Math.abs(rawL[end - 1]!), Math.abs(rawR[end - 1]!)) < silThresh) {
    end -= 1;
  }

  // Preserve tiny 4ms head pad and 12ms tail pad so transients never clip
  start = Math.max(0, start - Math.round(sampleRate * 0.004));
  end = Math.min(n, end + Math.round(sampleRate * 0.012));
  const maxSamples = Math.max(1, Math.round(maxSec * sampleRate));
  const truncated = end - start > maxSamples;
  if (truncated) {
    end = start + maxSamples;
  }

  const len = Math.max(1, end - start);
  const outL = new Float32Array(len);
  const outR = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    outL[i] = rawL[start + i]!;
    outR[i] = rawR[start + i]!;
  }

  // Smooth fade-out if truncated (or tiny 4ms anti-click tail)
  const fadeSamples = Math.min(len, Math.round(sampleRate * (truncated ? 0.1 : 0.004)));
  for (let i = 0; i < fadeSamples; i += 1) {
    const g = 1 - i / fadeSamples;
    const idx = len - fadeSamples + i;
    outL[idx] = outL[idx]! * g;
    outR[idx] = outR[idx]! * g;
  }

  // 2. Measure loudest 100ms RMS window via O(N) prefix sums + absolute peak
  const win = Math.min(len, Math.max(1, Math.round(sampleRate * 0.1)));
  const sqPrefix = new Float64Array(len + 1);
  let absPeak = 1e-8;
  for (let i = 0; i < len; i += 1) {
    const m = 0.5 * (outL[i]! + outR[i]!);
    sqPrefix[i + 1] = sqPrefix[i]! + m * m;
    const ap = Math.max(Math.abs(outL[i]!), Math.abs(outR[i]!));
    if (ap > absPeak) absPeak = ap;
  }

  let bestWinSum = 0;
  let bestWinStart = 0;
  for (let i = 0; i <= len - win; i += 1) {
    const sum = sqPrefix[i + win]! - sqPrefix[i]!;
    if (sum > bestWinSum) {
      bestWinSum = sum;
      bestWinStart = i;
    }
  }
  const maxRms = Math.sqrt(bestWinSum / win + 1e-12);
  const targetRms = Math.pow(10, TARGET_RMS_DB / 20);
  const gain = Math.min(targetRms / maxRms, PEAK_CEIL / absPeak);

  for (let i = 0; i < len; i += 1) {
    outL[i] = Math.max(-1, Math.min(1, outL[i]! * gain));
    outR[i] = Math.max(-1, Math.min(1, outR[i]! * gain));
  }

  // 3. First-order high-pass (~5 kHz @ 48 kHz) energy ratio to flag piercing harshness
  const rc = 1 / (2 * Math.PI * 5000);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  let hpY = 0;
  let prevX = 0;
  let totalE = 1e-12;
  let hiE = 0;
  for (let i = 0; i < len; i += 1) {
    const x = 0.5 * (outL[i]! + outR[i]!);
    hpY = alpha * (hpY + x - prevX);
    prevX = x;
    totalE += x * x;
    hiE += hpY * hpY;
  }

  return {
    left: outL,
    right: outR,
    durationSec: Number((len / sampleRate).toFixed(3)),
    peakAtSec: Number(((bestWinStart + win * 0.5) / sampleRate).toFixed(3)),
    hiRatio: Number(Math.min(1, hiE / totalE).toFixed(3)),
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function synthProceduralVariant(
  cat: SfxCategory,
  variantIdx: number,
): { left: Float32Array; right: Float32Array } {
  const rand = mulberry32(cat.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 17) + variantIdx * 997);
  const vNorm = variantIdx / 3; // 0..1 spreads durations from s -> m -> l

  const makeBuf = (durSec: number) => {
    const n = Math.max(1, Math.round(durSec * SAMPLE_RATE));
    return { n, L: new Float32Array(n), R: new Float32Array(n) };
  };

  if (cat === 'whoosh') {
    const dur = 0.28 + vNorm * 0.34;
    const { n, L, R } = makeBuf(dur);
    let lpL = 0;
    let lpR = 0;
    let bpL = 0;
    let bpR = 0;
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      // Smooth bell peaking at ~48% so align:'peak' feels super tight
      const env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 1.6);
      const cut = 260 + 2400 * Math.sin(Math.PI * u) * (0.85 + 0.3 * vNorm);
      const a = Math.min(0.65, (2 * Math.PI * cut) / SAMPLE_RATE);
      const nL = rand() * 2 - 1;
      const nR = rand() * 2 - 1;
      lpL += a * (nL - lpL);
      lpR += a * (nR - lpR);
      bpL += (a * 0.35) * (lpL - bpL);
      bpR += (a * 0.35) * (lpR - bpR);
      L[i] = (lpL - bpL * 0.65) * env;
      R[i] = (lpR - bpR * 0.65) * env;
    }
    return { left: L, right: R };
  }

  if (cat === 'riser') {
    const dur = 0.8 + vNorm * 0.9;
    const { n, L, R } = makeBuf(dur);
    let ph = 0;
    let lp = 0;
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      const env = Math.pow(u, 1.8) * (u > 0.9 ? (1 - u) / 0.1 : 1);
      const freq = 140 + 520 * u * u * (0.92 + 0.16 * vNorm);
      ph += (2 * Math.PI * freq) / SAMPLE_RATE;
      lp += 0.08 * ((rand() * 2 - 1) - lp);
      const s = (Math.sin(ph) * 0.55 + Math.sin(ph * 2) * 0.18 + lp * 0.7) * env;
      L[i] = s;
      R[i] = s * 0.96;
    }
    return { left: L, right: R };
  }

  if (cat === 'up' || cat === 'appear' || cat === 'dismiss') {
    const dur = 0.14 + vNorm * 0.12;
    const { n, L, R } = makeBuf(dur);
    const down = cat === 'dismiss';
    const f0 = down ? 660 - vNorm * 80 : 340 + vNorm * 90;
    const f1 = down ? 260 : 780 + vNorm * 140;
    let ph = 0;
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      const env = Math.sin(Math.PI * Math.pow(u, 0.7)) * Math.exp(-u * 2.2);
      const freq = f0 + (f1 - f0) * Math.pow(u, 0.75);
      ph += (2 * Math.PI * freq) / SAMPLE_RATE;
      const s = (Math.sin(ph) * 0.8 + Math.sin(ph * 2) * 0.2) * env;
      L[i] = s;
      R[i] = s;
    }
    return { left: L, right: R };
  }

  if (cat === 'pop' || cat === 'click' || cat === 'toggle' || cat === 'typing' || cat === 'tick') {
    const dur = cat === 'click' || cat === 'typing' ? 0.045 + vNorm * 0.025 : 0.085 + vNorm * 0.06;
    const { n, L, R } = makeBuf(dur);
    let ph = 0;
    const baseFreq =
      cat === 'click' ? 1100 + vNorm * 300 :
      cat === 'typing' ? 750 + vNorm * 220 :
      cat === 'tick' ? 920 + vNorm * 180 :
      cat === 'toggle' ? 520 + vNorm * 140 :
      440 + vNorm * 180;
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      const env = Math.exp(-u * (cat === 'pop' ? 6.5 : 10)) * Math.min(1, i / 48);
      const freq = cat === 'pop' ? baseFreq * (1.7 - 0.85 * u) : baseFreq * (1 - 0.25 * u);
      ph += (2 * Math.PI * freq) / SAMPLE_RATE;
      const clickNoise = (rand() * 2 - 1) * Math.exp(-u * 24) * (cat === 'click' || cat === 'typing' ? 0.45 : 0.15);
      const secondTap = cat === 'toggle' && u > 0.42 ? Math.sin(ph * 1.45) * Math.exp(-(u - 0.42) * 18) * 0.55 : 0;
      const s = (Math.sin(ph) * 0.85 + clickNoise) * env + secondTap;
      L[i] = s;
      R[i] = s;
    }
    return { left: L, right: R };
  }

  if (cat === 'stamp' || cat === 'impact') {
    const dur = cat === 'stamp' ? 0.16 + vNorm * 0.09 : 0.42 + vNorm * 0.35;
    const { n, L, R } = makeBuf(dur);
    let ph = 0;
    let lp = 0;
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      const freq = (cat === 'stamp' ? 155 : 115) * Math.exp(-u * 2.8) + 42;
      ph += (2 * Math.PI * freq) / SAMPLE_RATE;
      const thump = Math.sin(ph) * Math.exp(-u * (cat === 'stamp' ? 7 : 4.2));
      lp += 0.22 * ((rand() * 2 - 1) - lp);
      const transient = lp * Math.exp(-u * 18) * 0.7;
      const s = (thump * 0.85 + transient) * Math.min(1, i / 36);
      L[i] = s;
      R[i] = s;
    }
    return { left: L, right: R };
  }

  if (cat === 'camera') {
    const dur = 0.13 + vNorm * 0.05;
    const { n, L, R } = makeBuf(dur);
    let lp = 0;
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      lp += 0.35 * ((rand() * 2 - 1) - lp);
      const e1 = Math.exp(-Math.pow((u - 0.12) / 0.07, 2));
      const e2 = Math.exp(-Math.pow((u - 0.52) / 0.09, 2)) * 0.8;
      const s = lp * (e1 + e2);
      L[i] = s;
      R[i] = s;
    }
    return { left: L, right: R };
  }

  if (cat === 'wrong') {
    const dur = 0.24 + vNorm * 0.12;
    const { n, L, R } = makeBuf(dur);
    let ph = 0;
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      const f = u < 0.48 ? 235 + vNorm * 20 : 185 + vNorm * 15;
      ph += (2 * Math.PI * f) / SAMPLE_RATE;
      const g1 = u < 0.45 ? Math.exp(-u * 8) : 0;
      const g2 = u >= 0.48 ? Math.exp(-(u - 0.48) * 7) : 0;
      const s = (Math.sin(ph) * 0.75 + Math.sin(ph * 2) * 0.25) * (g1 + g2);
      L[i] = s;
      R[i] = s;
    }
    return { left: L, right: R };
  }

  // Default warm melodic chime (ding, sparkle, correct, notify, etc.)
  const dur = 0.32 + vNorm * 0.28;
  const { n, L, R } = makeBuf(dur);
  const notes =
    cat === 'correct' ? [523.25, 659.25] :
    cat === 'sparkle' ? [587.33, 739.99, 880] :
    cat === 'notify' ? [493.88, 659.25] :
    [523.25 + vNorm * 140];
  let ph = 0;
  for (let i = 0; i < n; i += 1) {
    const u = i / n;
    const idx = Math.min(notes.length - 1, Math.floor(u * notes.length));
    const localU = u * notes.length - idx;
    const freq = notes[idx]!;
    ph += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.min(1, localU * 24) * Math.exp(-localU * 4.2) * Math.exp(-u * 1.4);
    const s = (Math.sin(ph) * 0.78 + Math.sin(ph * 2) * 0.16 + Math.sin(ph * 3) * 0.06) * env;
    L[i] = s;
    R[i] = s;
  }
  return { left: L, right: R };
}

const STARTER_CATEGORIES: SfxCategory[] = [
  'whoosh',
  'pop',
  'ding',
  'stamp',
  'impact',
  'click',
  'toggle',
  'typing',
  'riser',
  'up',
  'appear',
  'dismiss',
  'camera',
  'tick',
  'sparkle',
  'correct',
  'wrong',
  'notify',
];

/**
 * Generates a 100% MIT procedural starter SFX pack (18 categories x 4 variants)
 * with normalized loudness and exact `peakAt` index — zero external downloads needed.
 */
export function initStarterSfxLibrary(outDir: string): {
  outDir: string;
  categoryCount: number;
  fileCount: number;
  indexPath: string;
} {
  fs.mkdirSync(outDir, { recursive: true });
  const cats: SfxIndex['cats'] = {};
  let fileCount = 0;

  for (const cat of STARTER_CATEGORIES) {
    const meta = SFX_CATEGORIES[cat];
    const items: SfxIndexItem[] = [];
    for (let v = 0; v < 4; v += 1) {
      const synth = synthProceduralVariant(cat, v);
      const proc = processStereoBuffer(synth.left, synth.right, meta.maxSec, SAMPLE_RATE);
      const rel = `${cat}/${cat}_${String(v + 1).padStart(2, '0')}.wav`;
      writeWav16Stereo(path.join(outDir, rel), proc.left, proc.right, SAMPLE_RATE);
      items.push({
        f: rel,
        d: proc.durationSec,
        p: proc.peakAtSec,
        hiRatio: proc.hiRatio,
        origin: 'procedural-starter-mit',
      });
      fileCount += 1;
    }
    cats[cat] = { zh: meta.zh, items };
  }

  const index: SfxIndex = {
    version: '1.0',
    sampleRate: SAMPLE_RATE,
    targetRmsDb: TARGET_RMS_DB,
    cats,
  };
  const indexPath = path.join(outDir, 'index.json');
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n', 'utf8');

  return {
    outDir,
    categoryCount: STARTER_CATEGORIES.length,
    fileCount,
    indexPath,
  };
}

function inferCategoryForFile(sourceRoot: string, absFile: string): SfxCategory | null {
  const rel = path.relative(sourceRoot, absFile);
  const parts = rel.split(path.sep);
  // 1. Check parent folder names against known SfxCategory names
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    const candidate = parts[i]!.toLowerCase();
    const parsed = SfxCategorySchema.safeParse(candidate);
    if (parsed.success) {
      return parsed.data;
    }
  }
  // 2. Match Kenney CC0 / standard filename prefixes
  const stem = path.basename(absFile, path.extname(absFile));
  for (const [re, cat] of KENNEY_PREFIX_RULES) {
    if (re.test(stem)) {
      return cat;
    }
  }
  return null;
}

function decodeAudioToStereoFloat(absPath: string): { left: Float32Array; right: Float32Array } {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', absPath, '-ac', '2', '-ar', String(SAMPLE_RATE), '-f', 'f32le', '-'],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const floats = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
  const frames = Math.floor(floats.length / 2);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    left[i] = floats[i * 2]!;
    right[i] = floats[i * 2 + 1]!;
  }
  return { left, right };
}

function walkAudioFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkAudioFiles(full));
    } else if (AUDIO_EXT_RE.test(entry.name)) {
      results.push(full);
    }
  }
  return results.sort();
}

/**
 * Normalizes and indexes a downloaded commercial-safe SFX folder (Kenney CC0 / Mixkit / folder-per-category)
 * into `<outDir>/<cat>/<cat>_NN.wav` + `<outDir>/index.json`.
 * Honors optional `<outDir>/rejects.txt` (one stem per line, e.g. `whoosh_03`).
 */
export function buildSfxLibrary(options: {
  sourceDir: string;
  outDir: string;
}): {
  outDir: string;
  importedCount: number;
  skippedCount: number;
  harshWarnings: string[];
  indexPath: string;
} {
  const sourceDir = path.resolve(options.sourceDir);
  const outDir = path.resolve(options.outDir);
  if (!fs.existsSync(sourceDir)) {
    throw new Error(`找不到原始音效目录：${sourceDir}`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const rejectsPath = path.join(outDir, 'rejects.txt');
  const rejects = new Set<string>();
  if (fs.existsSync(rejectsPath)) {
    for (const line of fs.readFileSync(rejectsPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.replace(/#.*$/, '').trim();
      if (trimmed) rejects.add(trimmed);
    }
  }

  const files = walkAudioFiles(sourceDir);
  const byCat = new Map<SfxCategory, string[]>();
  let skippedCount = 0;

  for (const f of files) {
    const cat = inferCategoryForFile(sourceDir, f);
    if (!cat) {
      skippedCount += 1;
      continue;
    }
    const list = byCat.get(cat) ?? [];
    list.push(f);
    byCat.set(cat, list);
  }

  const cats: SfxIndex['cats'] = {};
  const harshWarnings: string[] = [];
  let importedCount = 0;

  for (const [cat, srcList] of byCat.entries()) {
    const meta = SFX_CATEGORIES[cat];
    const items: SfxIndexItem[] = [];
    let num = 0;

    for (const srcFile of srcList) {
      num += 1;
      const stem = `${cat}_${String(num).padStart(2, '0')}`;
      if (rejects.has(stem)) {
        skippedCount += 1;
        continue;
      }
      const decoded = decodeAudioToStereoFloat(srcFile);
      const proc = processStereoBuffer(decoded.left, decoded.right, meta.maxSec, SAMPLE_RATE);
      if (proc.durationSec < 0.02) {
        skippedCount += 1;
        continue;
      }
      const rel = `${cat}/${stem}.wav`;
      writeWav16Stereo(path.join(outDir, rel), proc.left, proc.right, SAMPLE_RATE);
      if (proc.hiRatio > 0.6 && proc.durationSec > 0.25) {
        harshWarnings.push(`${stem} 高频占比 ${(proc.hiRatio * 100).toFixed(0)}% (>60%)，可能偏刺耳，建议试听或写入 rejects.txt`);
      }
      items.push({
        f: rel,
        d: proc.durationSec,
        p: proc.peakAtSec,
        hiRatio: proc.hiRatio,
        origin: path.relative(sourceDir, srcFile),
      });
      importedCount += 1;
    }

    if (items.length > 0) {
      cats[cat] = { zh: meta.zh, items };
    }
  }

  const index: SfxIndex = {
    version: '1.0',
    sampleRate: SAMPLE_RATE,
    targetRmsDb: TARGET_RMS_DB,
    cats,
  };
  const indexPath = path.join(outDir, 'index.json');
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n', 'utf8');

  return {
    outDir,
    importedCount,
    skippedCount,
    harshWarnings,
    indexPath,
  };
}
