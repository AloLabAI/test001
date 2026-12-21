#!/usr/bin/env node
/**
 * Stage 1 helper: Probes user's rough-cut A-roll video via ffprobe, parses user's
 * .srt file, copies assets into projects/<projectId>/assets/, and writes
 * project.json + transcript.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ProjectConfigSchema, TranscriptFileSchema } from '../../../../packages/schema/src/index.ts';
import { parseSrt } from '../../../../packages/compiler/src/srt-parser.ts';
import {
  applyTermDictionaryToCues,
  loadTermDictionary,
} from '../../../../packages/compiler/src/terms.ts';
import {
  copyFileFast,
  formatDisplayPath,
  resolveProjectDir,
} from '../../../../packages/compiler/src/fs-utils.ts';
import {
  probeSpeakerFaceZone,
  probeVideoHealth,
} from '../../../../packages/compiler/src/media-probe.ts';
import { probeAudioProsody } from '../../../../packages/compiler/src/audio-prosody.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '../../../..');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      out[k] = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

function probeVideo(videoPath) {
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', videoPath],
    { encoding: 'utf8' },
  );
  const info = JSON.parse(raw);
  const vStream = (info.streams || []).find((s) => s.codec_type === 'video');
  if (!vStream) {
    throw new Error(`未在视频中检测到视频轨：${videoPath}`);
  }
  const width = Number(vStream.width);
  const height = Number(vStream.height);
  const durationSec = Number(info.format?.duration ?? vStream.duration ?? 0);
  let fps = 30;
  if (typeof vStream.avg_frame_rate === 'string' && vStream.avg_frame_rate.includes('/')) {
    const [num, den] = vStream.avg_frame_rate.split('/').map(Number);
    if (num > 0 && den > 0) {
      fps = Math.min(60, Math.max(24, Math.round(num / den)));
    }
  }
  return {
    width,
    height,
    durationSec: Number(durationSec.toFixed(3)),
    fps,
    rFrameRate: typeof vStream.r_frame_rate === 'string' ? vStream.r_frame_rate : null,
    avgFrameRate: typeof vStream.avg_frame_rate === 'string' ? vStream.avg_frame_rate : null,
  };
}

const args = parseArgs(process.argv.slice(2));
const projectId = args.project;
const videoPath = args.video;
const srtPath = args.srt;

if (!projectId || !videoPath || !srtPath) {
  console.error('用法: probe_project.mjs --project <slug> --video <a-roll.mp4> --srt <subs.srt> [--ratio 16:9|9:16] [--theme light]');
  process.exit(1);
}

if (!fs.existsSync(videoPath)) {
  console.error(`找不到 A-roll 视频：${videoPath}`);
  process.exit(1);
}
if (!fs.existsSync(srtPath)) {
  console.error(`找不到 SRT 字幕文件：${srtPath}`);
  process.exit(1);
}

const meta = probeVideo(videoPath);
const detectedRatio = meta.height > meta.width ? '9:16' : '16:9';
const aspectRatio = args.ratio || detectedRatio;
const themeId = args.theme || 'light';
const title = args.title || projectId;

const projectDir = resolveProjectDir(STUDIO_ROOT, projectId);
const assetsDir = path.join(projectDir, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const dstVideo = path.join(assetsDir, 'a-roll.mp4');
const dstSrt = path.join(assetsDir, 'subtitles.srt');
if (path.resolve(videoPath) !== path.resolve(dstVideo)) {
  copyFileFast(videoPath, dstVideo);
}
if (path.resolve(srtPath) !== path.resolve(dstSrt)) {
  copyFileFast(srtPath, dstSrt);
}

const srtRaw = fs.readFileSync(dstSrt, 'utf8');
const rawCues = parseSrt(srtRaw);
if (rawCues.length === 0) {
  console.error(`SRT 解析结果为空，请检查格式：${srtPath}`);
  process.exit(1);
}

// Apply built-in + optional project-local terminology dictionary (changes text only, never timestamps)
const termDict = loadTermDictionary(projectDir);
const termRes = applyTermDictionaryToCues(rawCues, termDict);
const cues = termRes.cues;

const maxCueEnd = cues[cues.length - 1].endSec;
const durationSec = Math.max(meta.durationSec, maxCueEnd);
const durationDiff = meta.durationSec - maxCueEnd;
const probeWarnings = [];

const videoHealth = probeVideoHealth({
  videoPath: dstVideo,
  rFrameRate: meta.rFrameRate,
  avgFrameRate: meta.avgFrameRate,
  durationSec: meta.durationSec,
});
if (videoHealth.frameRate.warning) {
  probeWarnings.push(videoHealth.frameRate.warning);
}
if (videoHealth.duplicateFrames.warning) {
  probeWarnings.push(videoHealth.duplicateFrames.warning);
}

const faceProbe =
  args['no-face-probe'] === 'true'
    ? null
    : probeSpeakerFaceZone({ videoPath: dstVideo, durationSec: meta.durationSec });

const audioProsody =
  args['no-prosody'] === 'true' ? null : probeAudioProsody(dstVideo, cues);

if (durationDiff > 2.0) {
  probeWarnings.push(
    `⚠️ SRT 与原片时长偏差：原片 ${meta.durationSec.toFixed(1)}s，但字幕末句仅到 ${maxCueEnd.toFixed(1)}s（尾部约 ${durationDiff.toFixed(1)}s 无字幕）。进入门禁 1 前请先向用户确认：是否补全 .srt，或仅针对前段范围剪辑验证。`,
  );
} else if (durationDiff < -2.0) {
  probeWarnings.push(
    `⚠️ SRT 与原片时长偏差：字幕末句 (${maxCueEnd.toFixed(1)}s) 超出原片时长 (${meta.durationSec.toFixed(1)}s) 约 ${Math.abs(durationDiff).toFixed(1)}s，请核对是否用错了字幕文件。`,
  );
}

// Extract a lightweight calibration frame for visual speakerFocus verification (auto-cleaned by `npm run clean`)
let probeFrameDisplay = null;
try {
  const probeSec =
    meta.durationSec <= 1
      ? 0
      : Math.max(0.5, Math.min(meta.durationSec - 0.5, Number((meta.durationSec * 0.2).toFixed(2))));
  const snapshotsDir = path.join(projectDir, 'snapshots');
  fs.mkdirSync(snapshotsDir, { recursive: true });
  const probeFramePath = path.join(snapshotsDir, 'probe-focus.png');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-ss',
      String(probeSec),
      '-i',
      dstVideo,
      '-frames:v',
      '1',
      '-vf',
      'scale=960:-1',
      probeFramePath,
    ],
    { stdio: 'pipe' },
  );
  if (fs.existsSync(probeFramePath)) {
    probeFrameDisplay = formatDisplayPath(STUDIO_ROOT, probeFramePath);
  }
} catch {
  // Ignore when ffmpeg is unavailable or synthetic video input cannot be decoded
}

const projectConfig = ProjectConfigSchema.parse({
  projectId,
  title,
  aspectRatio,
  fps: meta.fps,
  themeId,
  motionEngine: 'mit',
  aRollPath: 'assets/a-roll.mp4',
  srtPath: 'assets/subtitles.srt',
  durationSec,
  sourceWidth: meta.width,
  sourceHeight: meta.height,
  speakerFocus: faceProbe ? faceProbe.speakerFocus : { x: 0.5, y: 0.35 },
  ...(faceProbe ? { faceSafeZone: faceProbe.faceSafeZone } : {}),
  createdAt: new Date().toISOString(),
});

const transcriptFile = TranscriptFileSchema.parse({
  projectId,
  sourceSrt: 'assets/subtitles.srt',
  durationSec,
  cues,
  ...(termRes.confirmations.length > 0 ? { termConfirmations: termRes.confirmations } : {}),
  ...(audioProsody ? { prosody: audioProsody } : {}),
});

fs.writeFileSync(path.join(projectDir, 'project.json'), JSON.stringify(projectConfig, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(projectDir, 'transcript.json'), JSON.stringify(transcriptFile, null, 2) + '\n', 'utf8');

const summaryLines = [
  `✓ 项目初始化成功：${formatDisplayPath(STUDIO_ROOT, projectDir)}/`,
  `  画幅: ${aspectRatio} (原片 ${meta.width}x${meta.height}, ${meta.fps}fps, ${durationSec}s)`,
  `  主题: ${themeId} | 解析 SRT 条数: ${cues.length} (末句至 ${maxCueEnd.toFixed(1)}s)`,
];
if (faceProbe) {
  const fz = faceProbe.faceSafeZone;
  summaryLines.push(
    `  人脸自动探针 (${faceProbe.detector}): speakerFocus={x:${faceProbe.speakerFocus.x}, y:${faceProbe.speakerFocus.y}} | faceSafeZone={x:${fz.x}, y:${fz.y}, w:${fz.w}, h:${fz.h}} (检出率 ${Math.round((fz.detectRate ?? 0) * 100)}%)`,
  );
}
if (audioProsody) {
  summaryLines.push(
    `  声学韵律探针: 检出重音峰值 ${audioProsody.emphasisPeaks.length} 处、停顿呼吸点 ${audioProsody.pauseBreaks.length} 处（已写入 transcript.json.prosody）`,
  );
}
if (probeFrameDisplay) {
  summaryLines.push(
    `  校准帧: ${probeFrameDisplay}（${faceProbe ? '已自动实测写入 speakerFocus，可抽查校准帧复核' : '未自动检出人脸，请读取该帧核实人物头部中心并在 project.json 中校准 speakerFocus'}）`,
  );
}
for (const w of probeWarnings) {
  summaryLines.push(`  ${w}`);
}
if (termRes.autoChanges.length > 0) {
  const uniqueChanges = Array.from(
    new Set(termRes.autoChanges.map((c) => `${c.from}→${c.to}`)),
  );
  summaryLines.push(`  专有名词自动纠正（只改字不改时间）：${uniqueChanges.join('、')}`);
}
if (termRes.confirmations.length > 0) {
  summaryLines.push(
    `  ⚠️ 待确认专有名词（${termRes.confirmations.length} 处，未自动改写，已写入 transcript.json 并将在门禁 1 展示）：`,
  );
  for (const item of termRes.confirmations) {
    summaryLines.push(
      `     - #${item.cueIndex} (${item.startSec.toFixed(1)}s) 「${item.context}」中的 ${item.matched} 可能是 ${item.suggested}${item.reason ? `（${item.reason}）` : ''}`,
    );
  }
}
summaryLines.push(
  `  下一步：校准 speakerFocus 后，读取 transcript.json 与 ui-lib/INDEX.md，生成 storyboard.json 并运行 storyboard-md 供用户审核。`,
);
console.log(summaryLines.join('\n'));
