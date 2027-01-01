import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import type { AudioClip, BgmConfig } from '@studio/schema';
import { writeWav16Stereo } from './sfx-lib.ts';

export interface LoudnessMeasurement {
  integratedLufs: number;
  truePeakDb: number | null;
}

export interface LoudnormPass1Stats {
  inputI: number;
  inputTp: number;
  inputLra: number;
  inputThresh: number;
  targetOffset: number;
}

export interface AudioMixResult {
  outVideoPath: string;
  sfxCount: number;
  hasBgm: boolean;
  voiceLufs: number;
  bgmLufs?: number;
  bgmGainDb?: number;
  finalLufs?: number;
  finalTruePeakDb?: number | null;
  loudnormMode?: 'linear-2pass' | 'dynamic-fallback';
  dryRun: boolean;
}

const MIX_SR = 48000;

function runFfmpegChecked(args: string[]): string {
  const res = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (res.error || res.status !== 0) {
    throw new Error(`ffmpeg 混音失败：${res.error?.message || res.stderr || res.stdout || `exit ${res.status}`}`);
  }
  return res.stderr || '';
}

/**
 * Measures integrated loudness (LUFS) and True Peak (dBFS) via ffmpeg `ebur128`.
 */
export function measureLoudnessEbuR128(mediaPath: string): LoudnessMeasurement {
  const res = spawnSync(
    'ffmpeg',
    ['-nostats', '-i', mediaPath, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  const log = `${res.stderr || ''}\n${res.stdout || ''}`;
  const iMatches = Array.from(log.matchAll(/^\s+I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/gm));
  if (iMatches.length === 0) {
    throw new Error(`无法通过 ebur128 读取响度（请确认文件包含音轨）：${mediaPath}`);
  }
  const integratedLufs = Number(iMatches[iMatches.length - 1]![1]);
  const peakMatches = Array.from(log.matchAll(/^\s+Peak:\s+(-?\d+(?:\.\d+)?)\s+dBFS/gm));
  const truePeakDb = peakMatches.length > 0 ? Number(peakMatches[peakMatches.length - 1]![1]) : null;
  return { integratedLufs, truePeakDb };
}

/**
 * Parses the JSON summary printed by ffmpeg `loudnorm=...:print_format=json`.
 * Returns null if the stream is silent / too short to produce finite measurements.
 */
export function parseLoudnormPass1Json(stderrLog: string): LoudnormPass1Stats | null {
  const match = stderrLog.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const inputI = Number(parsed.input_i);
    const inputTp = Number(parsed.input_tp);
    const inputLra = Number(parsed.input_lra);
    const inputThresh = Number(parsed.input_thresh);
    const targetOffset = Number(parsed.target_offset);
    if (
      !Number.isFinite(inputI) ||
      !Number.isFinite(inputTp) ||
      !Number.isFinite(inputLra) ||
      !Number.isFinite(inputThresh) ||
      !Number.isFinite(targetOffset)
    ) {
      return null;
    }
    return { inputI, inputTp, inputLra, inputThresh, targetOffset };
  } catch {
    return null;
  }
}

/**
 * Pass 1 measurement for true 2-pass linear loudness normalization (`linear=true`),
 * avoiding single-pass dynamic mode pumping/crushing short SFX transients.
 */
export function measureLoudnormPass1(
  mediaPath: string,
  opts: { targetLufs: number; truePeakDb: number; lra?: number },
): LoudnormPass1Stats | null {
  const lra = opts.lra ?? 11;
  const res = spawnSync(
    'ffmpeg',
    [
      '-nostats',
      '-i',
      mediaPath,
      '-af',
      `loudnorm=I=${opts.targetLufs}:TP=${opts.truePeakDb}:LRA=${lra}:print_format=json`,
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (res.error || res.status !== 0) return null;
  return parseLoudnormPass1Json(`${res.stderr || ''}\n${res.stdout || ''}`);
}

export function buildLoudnormFilterExpr(opts: {
  targetLufs: number;
  truePeakDb: number;
  lra?: number;
  pass1?: LoudnormPass1Stats | null;
}): { expr: string; mode: 'linear-2pass' | 'dynamic-fallback' } {
  const lra = opts.lra ?? 11;
  const p = opts.pass1;
  if (p) {
    return {
      mode: 'linear-2pass',
      expr:
        `loudnorm=I=${opts.targetLufs}:TP=${opts.truePeakDb}:LRA=${lra}` +
        `:measured_I=${p.inputI}:measured_TP=${p.inputTp}:measured_LRA=${p.inputLra}` +
        `:measured_thresh=${p.inputThresh}:offset=${p.targetOffset}:linear=true`,
    };
  }
  return {
    mode: 'dynamic-fallback',
    expr: `loudnorm=I=${opts.targetLufs}:TP=${opts.truePeakDb}:LRA=${lra}`,
  };
}

function decodeClipStereo48k(absPath: string, pitch = 1): { left: Float32Array; right: Float32Array } {
  const afParts: string[] = [];
  if (Math.abs(pitch - 1) > 0.002) {
    const safePitch = Math.max(0.7, Math.min(1.4, pitch));
    const tempo = 1 / safePitch;
    afParts.push(`asetrate=${Math.round(MIX_SR * safePitch)}`, `aresample=${MIX_SR}`, `atempo=${tempo.toFixed(5)}`);
  }
  const args = ['-v', 'error', '-i', absPath];
  if (afParts.length > 0) {
    args.push('-af', afParts.join(','));
  }
  args.push('-ac', '2', '-ar', String(MIX_SR), '-f', 'f32le', '-');

  let raw: Buffer;
  try {
    raw = execFileSync('ffmpeg', args, { maxBuffer: 128 * 1024 * 1024 });
  } catch (err) {
    throw new Error(
      `解码音效文件失败（文件过大或格式损坏）：${absPath} — ${err instanceof Error ? err.message : String(err)}`,
    );
  }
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

/**
 * Renders all planned SFX clips into a single sample-accurate 48kHz stereo WAV stem.
 * Pure Node summing scales effortlessly to 500+ cues without hitting ffmpeg filter limits.
 */
export function renderSfxStemWav(options: {
  clips: AudioClip[];
  sfxLibDir: string;
  durationSec: number;
  outWavPath: string;
}): { clipCount: number; durationSec: number } {
  const { clips, sfxLibDir, durationSec, outWavPath } = options;
  const sfxClips = clips.filter((c) => c.kind === 'sfx');
  const totalSamples = Math.max(1, Math.ceil(durationSec * MIX_SR));
  const outL = new Float32Array(totalSamples);
  const outR = new Float32Array(totalSamples);

  const cache = new Map<string, { left: Float32Array; right: Float32Array }>();
  let mixedCount = 0;

  for (const clip of sfxClips) {
    const absPath = path.isAbsolute(clip.src) ? clip.src : path.join(sfxLibDir, clip.src);
    if (!fs.existsSync(absPath)) {
      throw new Error(`找不到音效文件：${absPath}（来自 ${clip.id}）`);
    }
    const pitch = clip.pitch ?? 1;
    const cacheKey = `${absPath}@${pitch.toFixed(3)}`;
    let decoded = cache.get(cacheKey);
    if (!decoded) {
      decoded = decodeClipStereo48k(absPath, pitch);
      cache.set(cacheKey, decoded);
    }

    const startSample = Math.max(0, Math.round(clip.startSec * MIX_SR));
    const maxLen = clip.cut
      ? Math.min(decoded.left.length, Math.round(clip.durationSec * MIX_SR))
      : decoded.left.length;
    const fadeLen = clip.cut ? Math.min(maxLen, Math.round(0.12 * MIX_SR)) : 0;
    const endSample = Math.min(totalSamples, startSample + maxLen);

    for (let i = startSample; i < endSample; i += 1) {
      const local = i - startSample;
      let env = clip.volume;
      if (fadeLen > 0 && local >= maxLen - fadeLen) {
        env *= (maxLen - local) / fadeLen;
      }
      outL[i] = outL[i]! + decoded.left[local]! * env;
      outR[i] = outR[i]! + decoded.right[local]! * env;
    }
    mixedCount += 1;
  }

  // Soft-clamp stem ceiling at -0.5 dBFS to guarantee zero hard clipping before final mix
  const ceil = 0.94;
  for (let i = 0; i < totalSamples; i += 1) {
    if (outL[i]! > ceil) outL[i] = ceil;
    else if (outL[i]! < -ceil) outL[i] = -ceil;
    if (outR[i]! > ceil) outR[i] = ceil;
    else if (outR[i]! < -ceil) outR[i] = -ceil;
  }

  writeWav16Stereo(outWavPath, outL, outR, MIX_SR);
  return { clipCount: mixedCount, durationSec };
}

function resolveBgmFile(projectDir: string, filePath?: string): string | null {
  if (!filePath) return null;
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(projectDir, filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`找不到 BGM 文件：${resolved}`);
  }
  return resolved;
}

/**
 * Prepares a continuous 48kHz stereo BGM track of exact `durationSec`, supporting:
 * - Single looping BGM (`src` / `loopSrc`)
 * - Opening intro + looping main BGM (`introSrc` + `loopSrc`)
 * - Smooth mute windows (`muteWindows`) for embedded original-audio segments
 */
export function buildBgmTrackWav(options: {
  bgm: BgmConfig;
  projectDir: string;
  durationSec: number;
  outWavPath: string;
}): boolean {
  const { bgm, projectDir, durationSec, outWavPath } = options;
  const introPath = resolveBgmFile(projectDir, bgm.introSrc);
  const loopPath = resolveBgmFile(projectDir, bgm.loopSrc ?? bgm.src);

  if (!introPath && !loopPath) {
    return false;
  }

  const fadeOutDur = Math.min(1.8, Math.max(0.25, durationSec * 0.15));
  const fadeOutStart = Math.max(0, durationSec - fadeOutDur);

  // Build smooth volume mute expressions for any muteWindows
  const muteFilters: string[] = [];
  for (const win of bgm.muteWindows ?? []) {
    const s = Math.max(0, win.startSec);
    const e = Math.min(durationSec, win.endSec);
    if (e - s < 0.1) continue;
    muteFilters.push(
      `volume=enable='between(t,${s.toFixed(3)},${e.toFixed(3)})':volume=0`,
    );
  }
  const tailFilters = [
    ...muteFilters,
    `afade=t=in:st=0:d=0.15`,
    `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}`,
  ].join(',');

  if (introPath && loopPath) {
    runFfmpegChecked([
      '-i',
      introPath,
      '-stream_loop',
      '-1',
      '-i',
      loopPath,
      '-filter_complex',
      `[0:a]aresample=${MIX_SR},aformat=channel_layouts=stereo[a0];` +
        `[1:a]aresample=${MIX_SR},aformat=channel_layouts=stereo,atrim=0:${durationSec.toFixed(3)},asetpts=PTS-STARTPTS[a1];` +
        `[a0][a1]acrossfade=d=1.2:c1=tri:c2=tri,atrim=0:${durationSec.toFixed(3)},asetpts=PTS-STARTPTS,${tailFilters}[out]`,
      '-map',
      '[out]',
      '-c:a',
      'pcm_s16le',
      outWavPath,
    ]);
  } else {
    const single = loopPath ?? introPath!;
    runFfmpegChecked([
      '-stream_loop',
      '-1',
      '-i',
      single,
      '-t',
      durationSec.toFixed(3),
      '-af',
      `aresample=${MIX_SR},aformat=channel_layouts=stereo,${tailFilters}`,
      '-c:a',
      'pcm_s16le',
      outWavPath,
    ]);
  }

  return true;
}

/**
 * Full offline audio mastering pipeline (decoupled from browser render to prevent Chromium stalls):
 * 1. Renders deterministic SFX stem and mixes onto voice without halving voice volume (`normalize=0`)
 * 2. Measures voice+SFX integrated loudness (ebur128)
 * 3. If BGM is provided, auto-levels BGM to `voiceLufs - diffDb` + sidechain ducking when speaking
 * 4. Masters to platform loudness (`-14 LUFS / -1.5 dBTP`) and lossless-copies video (`-c:v copy`)
 */
export function mixProjectAudio(options: {
  videoPath: string;
  outVideoPath: string;
  projectDir: string;
  durationSec: number;
  clips?: AudioClip[];
  sfxLibDir?: string;
  bgm?: BgmConfig;
  dryRun?: boolean;
}): AudioMixResult {
  const { videoPath, outVideoPath, projectDir, durationSec, bgm, dryRun = false } = options;
  if (!fs.existsSync(videoPath)) {
    throw new Error(`找不到待混音视频文件：${videoPath}`);
  }

  const sfxClips = (options.clips ?? []).filter((c) => c.kind === 'sfx');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-audio-mix-'));

  try {
    const voiceSfxWav = path.join(tmpDir, 'voice-sfx.wav');

    if (sfxClips.length > 0) {
      if (!options.sfxLibDir) {
        throw new Error('存在 SFX 音轨但未提供 sfxLibDir');
      }
      const sfxStemWav = path.join(tmpDir, 'sfx-stem.wav');
      renderSfxStemWav({
        clips: sfxClips,
        sfxLibDir: options.sfxLibDir,
        durationSec,
        outWavPath: sfxStemWav,
      });

      runFfmpegChecked([
        '-i',
        videoPath,
        '-i',
        sfxStemWav,
        '-filter_complex',
        `[0:a]aresample=${MIX_SR},aformat=channel_layouts=stereo[v];` +
          `[1:a]aresample=${MIX_SR},aformat=channel_layouts=stereo[s];` +
          `[v][s]amix=inputs=2:normalize=0:duration=first[out]`,
        '-map',
        '[out]',
        '-c:a',
        'pcm_s16le',
        voiceSfxWav,
      ]);
    } else {
      runFfmpegChecked([
        '-i',
        videoPath,
        '-vn',
        '-af',
        `aresample=${MIX_SR},aformat=channel_layouts=stereo`,
        '-c:a',
        'pcm_s16le',
        voiceSfxWav,
      ]);
    }

    const voiceLoud = measureLoudnessEbuR128(voiceSfxWav);
    const bgmWav = path.join(tmpDir, 'bgm.wav');
    const hasBgm = bgm
      ? buildBgmTrackWav({ bgm, projectDir, durationSec, outWavPath: bgmWav })
      : false;

    let bgmLufs: number | undefined;
    let bgmGainDb: number | undefined;

    if (hasBgm && bgm) {
      const bgmLoud = measureLoudnessEbuR128(bgmWav);
      bgmLufs = bgmLoud.integratedLufs;
      bgmGainDb = Number((voiceLoud.integratedLufs - bgm.diffDb - bgmLufs).toFixed(2));
    }

    if (dryRun) {
      return {
        outVideoPath,
        sfxCount: sfxClips.length,
        hasBgm,
        voiceLufs: voiceLoud.integratedLufs,
        bgmLufs,
        bgmGainDb,
        dryRun: true,
      };
    }

    // Write to a temporary output first so in-place overwrite (`outVideoPath === videoPath`) is atomic & safe
    const stagedOut = path.join(tmpDir, 'mastered.mp4');
    const targetLufs = bgm?.targetLufs ?? -14;
    const truePeakDb = bgm?.truePeakDb ?? -1.5;
    const gainDb = bgm?.gainDb ?? 0;

    // Combine voice+SFX with sidechain-ducked BGM (if present) into a clean 48kHz stereo pre-master stem
    // so Pass 1 loudnorm measures the exact pre-master signal and Pass 2 runs in true `linear=true` mode.
    let preMasterWav = voiceSfxWav;
    if (hasBgm && bgm && bgmGainDb !== undefined) {
      preMasterWav = path.join(tmpDir, 'pre-master.wav');
      const mixFilter =
        `[0:a]aresample=${MIX_SR},asplit[m][key];` +
        `[1:a]aresample=${MIX_SR},volume=${bgmGainDb}dB[bg];` +
        `[bg][key]sidechaincompress=threshold=${bgm.duckThreshold}:ratio=${bgm.duckRatio}:attack=30:release=450[bgd];` +
        `[m][bgd]amix=inputs=2:normalize=0:duration=first[out]`;

      runFfmpegChecked([
        '-i',
        voiceSfxWav,
        '-i',
        bgmWav,
        '-filter_complex',
        mixFilter,
        '-map',
        '[out]',
        '-c:a',
        'pcm_s16le',
        '-ar',
        String(MIX_SR),
        preMasterWav,
      ]);
    }

    const pass1Stats = measureLoudnormPass1(preMasterWav, {
      targetLufs,
      truePeakDb,
      lra: 11,
    });
    const loudnormBuilt = buildLoudnormFilterExpr({
      targetLufs,
      truePeakDb,
      lra: 11,
      pass1: pass1Stats,
    });

    const masterAf =
      `aresample=${MIX_SR},${loudnormBuilt.expr},` +
      `volume=${gainDb}dB,alimiter=limit=0.84:level=false`;

    runFfmpegChecked([
      '-i',
      videoPath,
      '-i',
      preMasterWav,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-af',
      masterAf,
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-ar',
      String(MIX_SR),
      '-shortest',
      stagedOut,
    ]);

    const finalLoud = measureLoudnessEbuR128(stagedOut);
    fs.mkdirSync(path.dirname(outVideoPath), { recursive: true });
    fs.copyFileSync(stagedOut, outVideoPath);

    return {
      outVideoPath,
      sfxCount: sfxClips.length,
      hasBgm,
      voiceLufs: voiceLoud.integratedLufs,
      bgmLufs,
      bgmGainDb,
      finalLufs: finalLoud.integratedLufs,
      finalTruePeakDb: finalLoud.truePeakDb,
      loudnormMode: loudnormBuilt.mode,
      dryRun: false,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
