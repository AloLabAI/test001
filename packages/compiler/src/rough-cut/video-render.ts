/**
 * Clean-room MIT Rough-Cut Video Renderer (Pitfall 7 Defense):
 * 1. Enforces Gate 0 (`approvedByUser === true` unless `--force`)
 * 2. Runs VFR & duplicate-frame preflight health probe (optional `--fix-vfr` CFR mezzanine)
 * 3. Encodes each kept/gap/insert video segment independently with uniform parameters
 *    (`yuv420p`, `video_track_timescale 90000`, constant fps) into `.rough-cut-cache/segs/<hash>.mp4`
 *    so subsequent single-cut revisions re-encode ONLY the changed segment and `-c:v copy` concat in seconds
 * 4. Muxes single-pass 48kHz sample-accurate edited audio (`aac 256k`) -> zero cumulative A/V drift
 * 5. Measures integrated loudness (`ebur128`), locks `cut-plan.final.json`, and writes mathematically
 *    remapped `edited-words.json`, `edited-subtitles.srt`, `original-subtitles.srt`, and `cut-map.json`
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  RoughCutPlanSchema,
  type AspectRatio,
  type RoughCutMap,
  type RoughCutPlan,
  type RoughCutSegment,
  type TranscriptWord,
} from '@studio/schema';
import { measureLoudnessEbuR128 } from '../audio-mix.ts';
import { probeVideoHealth } from '../media-probe.ts';
import { loadTermDictionary, type TermDictionary } from '../terms.ts';
import { assembleEditedAudioTrack } from './audio-preview.ts';
import {
  buildRoughCutMap,
  buildSubtitlesFromWords,
  mapTextOverridesToEditedTimeline,
  quantizeSegmentDurationToFps,
  remapWordsToEditedTimeline,
} from './time-mapper.ts';

export interface RoughCutVideoMeta {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  rFrameRate: string | null;
  avgFrameRate: string | null;
  sizeBytes: number;
  mtimeMs: number;
}

export interface RoughCutRenderResult {
  editedVideoPath: string;
  editedSrtPath: string;
  originalSrtPath: string;
  editedWordsPath: string;
  cutMapPath: string;
  lockedPlanPath: string;
  cutMap: RoughCutMap;
  cacheHits: number;
  cacheMisses: number;
  warnings: string[];
}

export function probeRoughCutSourceMeta(videoPath: string): RoughCutVideoMeta {
  const stat = fs.statSync(videoPath);
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', videoPath],
    { encoding: 'utf8' },
  );
  const info = JSON.parse(raw) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      duration?: string;
      r_frame_rate?: string;
      avg_frame_rate?: string;
    }>;
  };
  const vStream = (info.streams ?? []).find((s) => s.codec_type === 'video');
  if (!vStream || !vStream.width || !vStream.height) {
    throw new Error(`未在源片中检测到视频轨：${videoPath}`);
  }
  const durationSec = Number(info.format?.duration ?? vStream.duration ?? 0);
  let fps = 30;
  if (typeof vStream.avg_frame_rate === 'string' && vStream.avg_frame_rate.includes('/')) {
    const [num, den] = vStream.avg_frame_rate.split('/').map(Number);
    if (num && den && num > 0 && den > 0) {
      fps = Math.min(60, Math.max(24, Math.round(num / den)));
    }
  }
  return {
    width: Number(vStream.width),
    height: Number(vStream.height),
    durationSec: Number(durationSec.toFixed(3)),
    fps,
    rFrameRate: typeof vStream.r_frame_rate === 'string' ? vStream.r_frame_rate : null,
    avgFrameRate: typeof vStream.avg_frame_rate === 'string' ? vStream.avg_frame_rate : null,
    sizeBytes: stat.size,
    mtimeMs: Math.floor(stat.mtimeMs),
  };
}

function runFfmpegStrict(args: string[], label: string): void {
  const res = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`${label} 失败：${res.stderr || res.stdout || `exit ${res.status}`}`);
  }
}

export function computeSegmentCacheKey(params: {
  sourceKey: string;
  seg: RoughCutSegment;
  width: number;
  height: number;
  fps: number;
  encoderProfile: string;
  frameCount?: number;
}): string {
  const raw = JSON.stringify({
    v: 'rc-frame-v2',
    sourceKey: params.sourceKey,
    kind: params.seg.kind,
    s: Number(params.seg.srcStartSec.toFixed(3)),
    e: Number(params.seg.srcEndSec.toFixed(3)),
    d: params.seg.gapDurationSec ? Number(params.seg.gapDurationSec.toFixed(3)) : null,
    fc: params.frameCount ?? null,
    ins: params.seg.insertSrc ?? null,
    w: params.width,
    h: params.height,
    fps: params.fps,
    enc: params.encoderProfile,
  });
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function encodeUniformVideoArgs(opts: {
  fps: number;
  useHardware: boolean;
  scaleFilter?: string;
}): string[] {
  const args: string[] = [];
  if (opts.scaleFilter) {
    args.push('-vf', opts.scaleFilter);
  }
  args.push('-r', String(opts.fps), '-pix_fmt', 'yuv420p');
  if (opts.useHardware && process.platform === 'darwin') {
    args.push('-c:v', 'h264_videotoolbox', '-b:v', '16M');
  } else {
    args.push('-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast');
  }
  args.push('-video_track_timescale', '90000', '-an');
  return args;
}

/**
 * Renders the approved rough-cut plan into `edited-video.mp4` + remapped word-level
 * subtitles/JSON + `cut-map.json` + locked read-only `cut-plan.final.json`.
 */
export function renderRoughCutProject(options: {
  projectDir: string;
  plan: RoughCutPlan;
  sourceWords: TranscriptWord[];
  force?: boolean;
  useHardwareEncoder?: boolean;
  fixVfr?: boolean;
  termDictionary?: TermDictionary;
  measuredPauseByNextSegmentId?: Map<string, number>;
}): RoughCutRenderResult {
  const plan = RoughCutPlanSchema.parse(options.plan);
  if (!plan.approvedByUser && !options.force) {
    throw new Error(
      `[门禁 0 拦截] 粗剪方案尚未审核通过（rough-cut/cut-plan.json 中 approvedByUser=false）。\n` +
        `请先运行 npm run rough-cut -- preview-audio ${plan.projectId} 听完纯音频预览（rough-cut/preview/review.html 与 ed_*.mp3），确认无误后将 approvedByUser 设为 true 再执行视频渲染。`,
    );
  }

  const rawVideoAbs = path.isAbsolute(plan.sourceVideo)
    ? plan.sourceVideo
    : path.resolve(options.projectDir, plan.sourceVideo);
  if (!fs.existsSync(rawVideoAbs)) {
    throw new Error(`找不到源视频文件：${rawVideoAbs}`);
  }

  const warnings: string[] = [];
  const meta = probeRoughCutSourceMeta(rawVideoAbs);
  const health = probeVideoHealth({
    videoPath: rawVideoAbs,
    rFrameRate: meta.rFrameRate,
    avgFrameRate: meta.avgFrameRate,
    durationSec: meta.durationSec,
  });

  const cacheRoot = path.join(options.projectDir, '.rough-cut-cache');
  const segCacheDir = path.join(cacheRoot, 'segs');
  fs.mkdirSync(segCacheDir, { recursive: true });

  let effectiveVideoPath = rawVideoAbs;
  if (health.frameRate.warning) {
    if (options.fixVfr) {
      const cfrPath = path.join(cacheRoot, `source-cfr-${meta.sizeBytes}-${meta.mtimeMs}.mp4`);
      if (!fs.existsSync(cfrPath)) {
        runFfmpegStrict(
          [
            '-i',
            rawVideoAbs,
            '-fps_mode',
            'cfr',
            '-r',
            String(health.frameRate.nearestStdFps),
            '-c:v',
            'libx264',
            '-crf',
            '18',
            '-preset',
            'veryfast',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'copy',
            cfrPath,
          ],
          'VFR 自动转 CFR',
        );
      }
      effectiveVideoPath = cfrPath;
      warnings.push(`已启用 --fix-vfr 自动转恒定帧率 CFR (${health.frameRate.nearestStdFps}fps) 再执行裁剪`);
    } else {
      warnings.push(health.frameRate.warning);
    }
  }
  if (health.duplicateFrames.warning) {
    warnings.push(health.duplicateFrames.warning);
  }

  const useHw = Boolean(options.useHardwareEncoder && process.platform === 'darwin');
  const encoderProfile = useHw ? 'h264_videotoolbox-16M' : 'libx264-crf18-veryfast';
  const sourceKey = `${effectiveVideoPath}:${meta.sizeBytes}:${meta.mtimeMs}`;

  let cacheHits = 0;
  let cacheMisses = 0;
  const segmentFiles: string[] = [];

  for (const seg of plan.segments) {
    const rawSegDur =
      seg.kind === 'gap'
        ? Math.max(0.05, seg.gapDurationSec ?? 1.0)
        : Math.max(0.04, seg.srcEndSec - seg.srcStartSec);
    const quantized = quantizeSegmentDurationToFps(rawSegDur, meta.fps);
    const frameCount = quantized.frameCount ?? Math.max(1, Math.round(rawSegDur * meta.fps));
    const exactDur = quantized.durationSec;

    const hash = computeSegmentCacheKey({
      sourceKey,
      seg,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      encoderProfile,
      frameCount,
    });
    const segOutPath = path.join(segCacheDir, `${seg.id}-${hash}.mp4`);

    if (fs.existsSync(segOutPath) && fs.statSync(segOutPath).size > 1024) {
      cacheHits += 1;
      segmentFiles.push(segOutPath);
      continue;
    }

    cacheMisses += 1;
    if (seg.kind === 'keep') {
      // Fast pre-seek 2s before target + accurate post-seek + exact -frames:v to eliminate cumulative drift
      const fastSeek = Math.max(0, seg.srcStartSec - 2.0);
      const accurateSeek = Math.max(0, seg.srcStartSec - fastSeek);
      const args: string[] = [];
      if (fastSeek > 0.01) {
        args.push('-ss', fastSeek.toFixed(3));
      }
      args.push('-i', effectiveVideoPath);
      if (accurateSeek > 0.001) {
        args.push('-ss', accurateSeek.toFixed(3));
      }
      args.push(
        '-t',
        (exactDur + 0.25).toFixed(3),
        ...encodeUniformVideoArgs({ fps: meta.fps, useHardware: useHw }),
        '-frames:v',
        String(frameCount),
        segOutPath,
      );
      runFfmpegStrict(args, `编码视频片段 ${seg.id}`);
    } else if (seg.kind === 'gap') {
      runFfmpegStrict(
        [
          '-f',
          'lavfi',
          '-i',
          `color=c=black:s=${meta.width}x${meta.height}:r=${meta.fps}:d=${(exactDur + 0.25).toFixed(3)}`,
          ...encodeUniformVideoArgs({ fps: meta.fps, useHardware: useHw }),
          '-frames:v',
          String(frameCount),
          segOutPath,
        ],
        `生成停顿黑场片段 ${seg.id}`,
      );
    } else if (seg.kind === 'insert' && seg.insertSrc) {
      const absInsert = path.isAbsolute(seg.insertSrc)
        ? seg.insertSrc
        : path.resolve(options.projectDir, seg.insertSrc);
      if (!fs.existsSync(absInsert)) {
        throw new Error(`找不到插入片段素材：${absInsert}`);
      }
      const scaleFilter =
        `scale=${meta.width}:${meta.height}:force_original_aspect_ratio=decrease,` +
        `pad=${meta.width}:${meta.height}:(ow-iw)/2:(oh-ih)/2:black`;
      runFfmpegStrict(
        [
          '-ss',
          seg.srcStartSec.toFixed(3),
          '-i',
          absInsert,
          '-t',
          (exactDur + 0.25).toFixed(3),
          ...encodeUniformVideoArgs({ fps: meta.fps, useHardware: useHw, scaleFilter }),
          '-frames:v',
          String(frameCount),
          segOutPath,
        ],
        `编码插入片段 ${seg.id}`,
      );
    }

    segmentFiles.push(segOutPath);
  }

  // Concat video-only segments losslessly (`-c:v copy`)
  const roughCutDir = path.join(options.projectDir, 'rough-cut');
  fs.mkdirSync(roughCutDir, { recursive: true });
  const concatListPath = path.join(cacheRoot, 'concat-video.txt');
  const concatBody = segmentFiles
    .map((f) => `file '${f.replace(/'/g, "'\\''")}'`)
    .join('\n');
  fs.writeFileSync(concatListPath, concatBody + '\n', 'utf8');

  const videoOnlyPath = path.join(cacheRoot, 'concat-video-only.mp4');
  runFfmpegStrict(
    ['-f', 'concat', '-safe', '0', '-i', concatListPath, '-c:v', 'copy', videoOnlyPath],
    '无损秒拼分段视频',
  );

  // Single-pass drift-free 48kHz stereo audio assembly from aligned enhanced voice or source video
  let audioSourceAbs = effectiveVideoPath;
  if (plan.enhancedAudio?.alignedWavPath) {
    const cand = path.isAbsolute(plan.enhancedAudio.alignedWavPath)
      ? plan.enhancedAudio.alignedWavPath
      : path.resolve(options.projectDir, plan.enhancedAudio.alignedWavPath);
    if (fs.existsSync(cand)) {
      audioSourceAbs = cand;
    }
  }
  const singlePassWavPath = path.join(cacheRoot, 'voice-single-pass.wav');
  assembleEditedAudioTrack({
    sourceAudioOrVideoPath: audioSourceAbs,
    plan,
    projectDir: options.projectDir,
    outWavPath: singlePassWavPath,
    videoFps: meta.fps,
  });

  // Mux lossless concatenated video + single-pass AAC 256k audio (no denoise, no burn-in subs)
  const editedVideoPath = path.join(roughCutDir, 'edited-video.mp4');
  runFfmpegStrict(
    [
      '-i',
      videoOnlyPath,
      '-i',
      singlePassWavPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-ar',
      '48000',
      '-movflags',
      '+faststart',
      '-shortest',
      editedVideoPath,
    ],
    '封装粗剪成片',
  );

  // Measure real loudness via ebur128
  let loudness: { integratedLufs: number; truePeakDb: number | null } | undefined;
  try {
    loudness = measureLoudnessEbuR128(editedVideoPath);
  } catch {
    // Allow silent synthetic videos in offline tests
  }

  // Lock read-only copy `cut-plan.final.json`
  const lockedPlanPath = path.join(roughCutDir, 'cut-plan.final.json');
  if (fs.existsSync(lockedPlanPath)) {
    try {
      fs.chmodSync(lockedPlanPath, 0o644);
    } catch {
      // Ignore permission change errors on non-POSIX filesystems
    }
  }
  fs.writeFileSync(lockedPlanPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');
  try {
    fs.chmodSync(lockedPlanPath, 0o444);
  } catch {
    // Ignore on filesystems without POSIX chmod
  }

  // Build bidirectional cut-map.json & mathematically remapped word-level subtitles
  const cutMap = buildRoughCutMap(plan, {
    sourceDurationSec: meta.durationSec,
    videoFps: meta.fps,
    editedVideo: 'rough-cut/edited-video.mp4',
    editedSrt: 'rough-cut/edited-subtitles.srt',
    originalSrt: 'rough-cut/original-subtitles.srt',
    editedWordsJson: 'rough-cut/edited-words.json',
    lockedPlanPath: 'rough-cut/cut-plan.final.json',
    loudness,
    measuredPauseByNextSegmentId: options.measuredPauseByNextSegmentId,
  });

  const aspectRatio: AspectRatio = meta.height > meta.width ? '9:16' : '16:9';
  const termDict = options.termDictionary ?? loadTermDictionary(options.projectDir);

  const editedWords = remapWordsToEditedTimeline(options.sourceWords, cutMap, plan.textOverrides);
  const editedWordsPath = path.join(roughCutDir, 'edited-words.json');
  fs.writeFileSync(
    editedWordsPath,
    JSON.stringify({ version: '1.0', projectId: plan.projectId, words: editedWords }, null, 2) + '\n',
    'utf8',
  );

  const editedSubs = buildSubtitlesFromWords(editedWords, {
    aspectRatio,
    seamTimestampsSec: cutMap.jumpCuts.map((jc) => jc.atSec),
    textOverrides: mapTextOverridesToEditedTimeline(plan.textOverrides, cutMap),
    termDictionary: termDict,
  });
  const editedSrtPath = path.join(roughCutDir, 'edited-subtitles.srt');
  fs.writeFileSync(editedSrtPath, editedSubs.srtText, 'utf8');

  const origSubs = buildSubtitlesFromWords(options.sourceWords, {
    aspectRatio,
    termDictionary: termDict,
  });
  const originalSrtPath = path.join(roughCutDir, 'original-subtitles.srt');
  fs.writeFileSync(originalSrtPath, origSubs.srtText, 'utf8');

  const cutMapPath = path.join(roughCutDir, 'cut-map.json');
  fs.writeFileSync(cutMapPath, JSON.stringify(cutMap, null, 2) + '\n', 'utf8');

  return {
    editedVideoPath,
    editedSrtPath,
    originalSrtPath,
    editedWordsPath,
    cutMapPath,
    lockedPlanPath,
    cutMap,
    cacheHits,
    cacheMisses,
    warnings,
  };
}
