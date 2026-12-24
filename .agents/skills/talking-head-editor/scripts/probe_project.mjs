#!/usr/bin/env node
/**
 * Stage 1 helper: Probes user's rough-cut A-roll video via ffprobe, parses user's
 * .srt file, copies assets into projects/<projectId>/assets/, and writes
 * project.json + transcript.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  ProjectConfigSchema,
  RoughCutMapSchema,
  RoughCutPlanSchema,
  TranscriptFileSchema,
} from '../../../../packages/schema/src/index.ts';
import { parseSrt, parseWhisperWordsJson } from '../../../../packages/compiler/src/srt-parser.ts';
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
import {
  formatCompactTranscriptJson,
  probeAudioProsody,
} from '../../../../packages/compiler/src/audio-prosody.ts';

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
const wordsJsonPath = args['words-json'];
const cutMapPath = args['cut-map'];

if (!projectId || !videoPath || !srtPath) {
  console.error('用法: probe_project.mjs --project <slug> --video <a-roll.mp4> --srt <subs.srt> [--words-json <whisper.json>] [--ratio 16:9|9:16] [--theme matte-charcoal]');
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
const themeId = args.theme || 'matte-charcoal';
const title = args.title || projectId;

const projectDir = resolveProjectDir(STUDIO_ROOT, projectId);
const assetsDir = path.join(projectDir, 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const dstVideo = path.join(assetsDir, 'a-roll.mp4');
const dstSrt = path.join(assetsDir, 'subtitles.srt');
const targetMaxDim = aspectRatio === '9:16' ? 1920 : 1920;
const isOversizedSource = Math.max(meta.width, meta.height) > targetMaxDim;
let downscaledNote = null;

if (args['downscale-1080p'] === 'true' && isOversizedSource) {
  const targetW = aspectRatio === '9:16' ? 1080 : 1920;
  const targetH = aspectRatio === '9:16' ? 1920 : 1080;
  const tmpOut = `${dstVideo}.downscale.tmp.mp4`;
  const vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2`;
  const tryVt = spawnSync(
    'ffmpeg',
    [
      '-y', '-v', 'error', '-i', videoPath,
      '-vf', vf, '-r', '30',
      '-c:v', 'h264_videotoolbox', '-b:v', '12M', '-pix_fmt', 'yuv420p',
      '-c:a', 'copy', '-movflags', '+faststart', tmpOut,
    ],
    { stdio: 'pipe' },
  );
  let ok = tryVt.status === 0 && fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 2048;
  if (!ok) {
    fs.rmSync(tmpOut, { force: true });
    const tryX264 = spawnSync(
      'ffmpeg',
      [
        '-y', '-v', 'error', '-i', videoPath,
        '-vf', vf, '-r', '30',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
        '-c:a', 'copy', '-movflags', '+faststart', tmpOut,
      ],
      { stdio: 'pipe' },
    );
    ok = tryX264.status === 0 && fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 2048;
  }
  if (ok) {
    fs.renameSync(tmpOut, dstVideo);
    const reProbed = probeVideo(dstVideo);
    downscaledNote = `已自动硬编降采至 ${reProbed.width}x${reProbed.height} @ ${reProbed.fps}fps（原片 ${meta.width}x${meta.height}，降低 4 倍像素负载）`;
    meta.width = reProbed.width;
    meta.height = reProbed.height;
    meta.fps = reProbed.fps;
    meta.durationSec = reProbed.durationSec;
  } else {
    fs.rmSync(tmpOut, { force: true });
    if (path.resolve(videoPath) !== path.resolve(dstVideo)) {
      copyFileFast(videoPath, dstVideo);
    }
  }
} else if (path.resolve(videoPath) !== path.resolve(dstVideo)) {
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

let parsedWordsCount = 0;
let wordsRelPath = null;
if (wordsJsonPath) {
  if (!fs.existsSync(wordsJsonPath)) {
    console.error(`找不到词级时间戳 JSON：${wordsJsonPath}`);
    process.exit(1);
  }
  const dstWords = path.join(assetsDir, 'words.json');
  if (path.resolve(wordsJsonPath) !== path.resolve(dstWords)) {
    copyFileFast(wordsJsonPath, dstWords);
  }
  const parsedWords = parseWhisperWordsJson(fs.readFileSync(dstWords, 'utf8'), cues);
  parsedWordsCount = parsedWords.length;
  if (parsedWordsCount > 0) {
    wordsRelPath = 'assets/words.json';
  }
}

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

if (downscaledNote) {
  probeWarnings.push(`✓ ${downscaledNote}`);
} else if (isOversizedSource) {
  probeWarnings.push(
    `💡 原片分辨率 ${meta.width}x${meta.height} 高于 1080p 输出舞台（像素量多 ${(
      (meta.width * meta.height) /
      (1920 * 1080)
    ).toFixed(1)}×）；如在 8GB 内存设备剪辑，可在 init 时加 --downscale-1080p 硬编降采提速。`,
  );
}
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

let roughCutMeta = null;
let roughCutJumpCuts = null;
if (cutMapPath && fs.existsSync(cutMapPath)) {
  const cutMap = RoughCutMapSchema.parse(JSON.parse(fs.readFileSync(cutMapPath, 'utf8')));
  let enhancedAudioPath;
  let audioOffsetMs;
  const planPath = path.resolve(projectDir, cutMap.lockedPlanPath);
  if (fs.existsSync(planPath)) {
    try {
      const plan = RoughCutPlanSchema.parse(JSON.parse(fs.readFileSync(planPath, 'utf8')));
      enhancedAudioPath = plan.enhancedAudio?.path;
      audioOffsetMs = plan.enhancedAudio?.offsetMs;
    } catch {
      // Ignore optional plan metadata read error
    }
  }
  roughCutMeta = {
    enabled: true,
    sourceVideo: cutMap.sourceVideo,
    ...(enhancedAudioPath ? { enhancedAudioPath } : {}),
    ...(audioOffsetMs !== undefined ? { audioOffsetMs } : {}),
    cutPlanPath: cutMap.lockedPlanPath,
    cutMapPath: 'rough-cut/cut-map.json',
    jumpCutCount: cutMap.jumpCuts.length,
    removedDurationSec: cutMap.removedDurationSec,
  };
  if (cutMap.jumpCuts.length > 0) {
    roughCutJumpCuts = cutMap.jumpCuts.map((jc) => ({
      atSec: jc.atSec,
      removedSec: jc.removedSec,
      ...(jc.cutType ? { cutType: jc.cutType } : {}),
      visualJumpRisk: jc.visualJumpRisk,
    }));
  }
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
  ...(roughCutMeta ? { roughCut: roughCutMeta } : {}),
  createdAt: new Date().toISOString(),
});

let prosodyRelPath;
if (audioProsody) {
  prosodyRelPath = 'assets/prosody.json';
  fs.writeFileSync(path.join(assetsDir, 'prosody.json'), JSON.stringify(audioProsody) + '\n', 'utf8');
}

const transcriptFile = TranscriptFileSchema.parse({
  projectId,
  sourceSrt: 'assets/subtitles.srt',
  durationSec,
  cues,
  ...(wordsRelPath ? { wordsPath: wordsRelPath } : {}),
  ...(termRes.confirmations.length > 0 ? { termConfirmations: termRes.confirmations } : {}),
  ...(prosodyRelPath ? { prosodyPath: prosodyRelPath } : {}),
  ...(roughCutJumpCuts ? { roughCutJumpCuts } : {}),
});

fs.writeFileSync(path.join(projectDir, 'project.json'), JSON.stringify(projectConfig, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(projectDir, 'transcript.json'), formatCompactTranscriptJson(transcriptFile), 'utf8');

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
if (parsedWordsCount > 0) {
  summaryLines.push(
    `  词级时间戳: 已入库 ${parsedWordsCount} 词（外置保存于 ${wordsRelPath}，transcript.json 仅记 wordsPath 引用以节省上下文 Token）`,
  );
}
if (audioProsody) {
  summaryLines.push(
    `  声学韵律探针: 检出重音峰值 ${audioProsody.emphasisPeaks.length} 处、停顿呼吸点 ${audioProsody.pauseBreaks.length} 处（外置保存于 ${prosodyRelPath}，transcript.json 仅记 prosodyPath 引用以节省上下文 Token）`,
  );
}
if (roughCutMeta) {
  summaryLines.push(
    `  粗剪交接溯源: 已接入阶段 0 粗剪产物（跳接点 ${roughCutMeta.jumpCutCount ?? 0} 处、净删 ${(roughCutMeta.removedDurationSec ?? 0).toFixed(1)}s，已透传至 suggest 与 storyboard-lint）`,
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
