/**
 * Clean-room MIT Video Sprite Filmstrip Proxy pipeline:
 * Generates chunked 4x4 (1080p) JPEG sprite sheets + lightweight AAC audio proxy via ffmpeg
 * for instant, zero-video-decoder preview scrubbing across A-roll, B-roll, live Bento windows,
 * and 15-tile 3D walls.
 * Caches outputs under <projectDir>/.proxy-cache/<cacheKey>/ and fast-clones into dist-hf/proxies/.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import type { AspectRatio, Timeline } from '@studio/schema';
import { copyFileFast } from './fs-utils.ts';
import { extractClipMediaRefs } from './media-slots.ts';

export type VideoProxyRole = 'aroll' | 'wall-tile' | 'broll';

export interface VideoSpriteProxyManifest {
  sourceRel: string;
  cacheKey: string;
  fps: number;
  durationSec: number;
  totalFrames: number;
  tileW: number;
  tileH: number;
  cols: number;
  rows: number;
  framesPerSheet: number;
  sheets: string[];
  role: VideoProxyRole;
}

export interface BuildVideoProxyOptions {
  projectDir: string;
  distDir?: string;
  sourceAbsPath: string;
  sourceRel: string;
  role: VideoProxyRole;
  aspectRatio?: AspectRatio;
  fpsOverride?: number;
  cols?: number;
  rows?: number;
  maxDurationSec?: number;
  quality?: number;
}

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i;
const MIN_REAL_VIDEO_BYTES = 2048;

export function normalizeAssetRelKey(rawSrc: string): string {
  const cleaned = rawSrc.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  return cleaned;
}

export function isLikelyVideoPath(rawSrc?: unknown): rawSrc is string {
  if (typeof rawSrc !== 'string' || !rawSrc.trim()) return false;
  return VIDEO_EXT_RE.test(rawSrc.trim());
}

function probeVideoDurationSec(filePath: string): number | null {
  try {
    const raw = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=duration:format=duration',
        '-of',
        'json',
        filePath,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const parsed = JSON.parse(raw) as {
      streams?: Array<{ duration?: string | number }>;
      format?: { duration?: string | number };
    };
    const streamDur = Number(parsed.streams?.[0]?.duration);
    const formatDur = Number(parsed.format?.duration);
    const dur =
      Number.isFinite(streamDur) && streamDur > 0
        ? streamDur
        : Number.isFinite(formatDur) && formatDur > 0
          ? formatDur
          : 0;
    return dur > 0 ? dur : null;
  } catch {
    return null;
  }
}

export interface AudioPreviewProxyManifest {
  sourceRel: string;
  cacheKey: string;
  audioRel: string;
  codec: string;
  copiedStream: boolean;
}

function probeFirstAudioCodec(filePath: string): string | null {
  try {
    const raw = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'stream=codec_name',
        '-of',
        'json',
        filePath,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const parsed = JSON.parse(raw) as { streams?: Array<{ codec_name?: string }> };
    const codec = parsed.streams?.[0]?.codec_name?.trim().toLowerCase();
    return codec || null;
  } catch {
    return null;
  }
}

/**
 * Extracts (or reuses cached) lightweight AAC audio-only proxy (.m4a) for interactive
 * sprite-preview playback so the browser NEVER decodes the full-res A-roll <video> in background.
 * Safely returns `null` for tiny mock stubs (< 2KB), videos with no audio track, or ffmpeg failure.
 */
export function buildAudioPreviewProxy(options: {
  projectDir: string;
  distDir?: string;
  sourceAbsPath: string;
  sourceRel?: string;
}): AudioPreviewProxyManifest | null {
  const { projectDir, distDir, sourceAbsPath } = options;
  const sourceRel = normalizeAssetRelKey(options.sourceRel ?? 'assets/a-roll.mp4');
  if (!sourceAbsPath || !fs.existsSync(sourceAbsPath)) {
    return null;
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(sourceAbsPath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size < MIN_REAL_VIDEO_BYTES) {
    return null;
  }

  const codec = probeFirstAudioCodec(sourceAbsPath);
  if (!codec) {
    return null;
  }

  const hashInput = [
    'audio-preview-v1',
    path.resolve(sourceAbsPath),
    stat.size,
    Math.floor(stat.mtimeMs),
    codec,
  ].join('|');
  const cacheKey = crypto.createHash('sha1').update(hashInput).digest('hex').slice(0, 12);
  const cacheDir = path.join(projectDir, '.proxy-cache');
  const cachedFile = path.join(cacheDir, `audio-${cacheKey}.m4a`);
  const audioRel = 'assets/a-roll-audio.m4a';
  const canCopy = codec === 'aac';

  if (!fs.existsSync(cachedFile) || fs.statSync(cachedFile).size < 256) {
    fs.mkdirSync(cacheDir, { recursive: true });
    const tmpOut = `${cachedFile}.tmp.m4a`;
    const args = [
      '-y',
      '-v',
      'error',
      '-i',
      sourceAbsPath,
      '-vn',
      '-map',
      '0:a:0',
      ...(canCopy ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k', '-ac', '2']),
      '-movflags',
      '+faststart',
      tmpOut,
    ];
    const run = spawnSync('ffmpeg', args, { stdio: 'pipe' });
    if (run.status !== 0 || !fs.existsSync(tmpOut) || fs.statSync(tmpOut).size < 256) {
      fs.rmSync(tmpOut, { force: true });
      return null;
    }
    fs.renameSync(tmpOut, cachedFile);
  }

  if (distDir) {
    const dest = path.join(distDir, audioRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    copyFileFast(cachedFile, dest);
  }

  return {
    sourceRel,
    cacheKey,
    audioRel,
    codec,
    copiedStream: canCopy,
  };
}

function resolveProxyProfile(
  role: VideoProxyRole,
  aspectRatio: AspectRatio,
  durationSec: number,
  fpsOverride?: number,
  maxDurationOverride?: number,
): { tileW: number; tileH: number; fps: number; cappedDur: number } {
  const isPortrait = aspectRatio === '9:16';
  let tileW = isPortrait ? 270 : 480;
  let tileH = isPortrait ? 480 : 270;
  let fps = 12;
  let cappedDur = durationSec;

  if (role === 'wall-tile') {
    tileW = isPortrait ? 180 : 320;
    tileH = isPortrait ? 320 : 180;
    fps = 12;
    cappedDur = Math.min(durationSec, 12);
  } else if (role === 'aroll') {
    tileW = isPortrait ? 270 : 480;
    tileH = isPortrait ? 480 : 270;
    fps = durationSec <= 60 ? 12 : durationSec <= 180 ? 10 : 8;
  } else {
    tileW = isPortrait ? 270 : 480;
    tileH = isPortrait ? 480 : 270;
    fps = durationSec <= 60 ? 12 : 10;
  }

  if (typeof fpsOverride === 'number' && Number.isFinite(fpsOverride) && fpsOverride >= 2 && fpsOverride <= 30) {
    fps = Math.round(fpsOverride);
  }
  if (typeof maxDurationOverride === 'number' && Number.isFinite(maxDurationOverride) && maxDurationOverride > 0.2) {
    cappedDur = Math.min(durationSec, maxDurationOverride);
  }

  return { tileW, tileH, fps, cappedDur };
}

function copyProxyToDist(cacheDir: string, distDir: string, cacheKey: string, sheets: string[]): void {
  const destDir = path.join(distDir, 'proxies', cacheKey);
  fs.mkdirSync(destDir, { recursive: true });
  for (const sheetRel of sheets) {
    const fileName = path.basename(sheetRel);
    const src = path.join(cacheDir, fileName);
    const dst = path.join(destDir, fileName);
    if (fs.existsSync(src)) {
      copyFileFast(src, dst);
    }
  }
}

/**
 * Generates (or reuses cached) chunked sprite sheets for a single real video file.
 * Safely returns `null` for missing files, tiny mock stubs (< 2KB), or when ffprobe/ffmpeg fails.
 */
export function buildVideoSpriteProxy(options: BuildVideoProxyOptions): VideoSpriteProxyManifest | null {
  const { projectDir, distDir, sourceAbsPath, role } = options;
  const sourceRel = normalizeAssetRelKey(options.sourceRel);
  if (!sourceAbsPath || !fs.existsSync(sourceAbsPath)) {
    return null;
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(sourceAbsPath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size < MIN_REAL_VIDEO_BYTES) {
    return null;
  }

  const rawDuration = probeVideoDurationSec(sourceAbsPath);
  if (!rawDuration) {
    return null;
  }

  const aspectRatio: AspectRatio = options.aspectRatio ?? '16:9';
  const cols = options.cols ?? 4;
  const rows = options.rows ?? 4;
  const framesPerSheet = cols * rows;
  const quality = Math.min(12, Math.max(2, Math.round(options.quality ?? 5)));
  const profile = resolveProxyProfile(
    role,
    aspectRatio,
    rawDuration,
    options.fpsOverride,
    options.maxDurationSec,
  );

  const hashInput = [
    path.resolve(sourceAbsPath),
    stat.size,
    Math.floor(stat.mtimeMs),
    role,
    profile.fps,
    profile.tileW,
    profile.tileH,
    cols,
    rows,
    Number(profile.cappedDur.toFixed(2)),
    quality,
  ].join('|');
  const cacheKey = crypto.createHash('sha1').update(hashInput).digest('hex').slice(0, 12);

  const cacheDir = path.join(projectDir, '.proxy-cache', cacheKey);
  const manifestPath = path.join(cacheDir, 'manifest.json');

  // 1. Check warm cache
  if (fs.existsSync(manifestPath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as VideoSpriteProxyManifest;
      if (
        cached &&
        cached.cacheKey === cacheKey &&
        Array.isArray(cached.sheets) &&
        cached.sheets.length > 0 &&
        cached.sheets.every((s) => fs.existsSync(path.join(cacheDir, path.basename(s))))
      ) {
        const result: VideoSpriteProxyManifest = { ...cached, sourceRel, role };
        if (distDir) {
          copyProxyToDist(cacheDir, distDir, cacheKey, result.sheets);
        }
        return result;
      }
    } catch {
      // Regenerate corrupted cache entry
    }
  }

  // 2. Render chunked sprite sheets via single-pass ffmpeg tile filter
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.mkdirSync(cacheDir, { recursive: true });

  const vf = [
    `fps=${profile.fps}`,
    `scale=${profile.tileW}:${profile.tileH}:force_original_aspect_ratio=increase`,
    `crop=${profile.tileW}:${profile.tileH}`,
    `tile=${cols}x${rows}`,
  ].join(',');

  const outPattern = path.join(cacheDir, 'sheet-%03d.jpg');
  const args = [
    '-y',
    '-v',
    'error',
    '-i',
    sourceAbsPath,
    ...(profile.cappedDur < rawDuration - 0.05 ? ['-t', profile.cappedDur.toFixed(3)] : []),
    '-vf',
    vf,
    '-q:v',
    String(quality),
    outPattern,
  ];

  const run = spawnSync('ffmpeg', args, { stdio: 'pipe' });
  if (run.status !== 0) {
    fs.rmSync(cacheDir, { recursive: true, force: true });
    return null;
  }

  const sheetFiles = fs
    .readdirSync(cacheDir)
    .filter((f) => /^sheet-\d+\.jpg$/.test(f))
    .sort();

  if (sheetFiles.length === 0) {
    fs.rmSync(cacheDir, { recursive: true, force: true });
    return null;
  }

  const sheets = sheetFiles.map((f) => `proxies/${cacheKey}/${f}`);
  const estimatedFrames = Math.round(profile.cappedDur * profile.fps);
  const totalFrames = Math.max(1, Math.min(sheets.length * framesPerSheet, estimatedFrames));

  const manifest: VideoSpriteProxyManifest = {
    sourceRel,
    cacheKey,
    fps: profile.fps,
    durationSec: Number(profile.cappedDur.toFixed(3)),
    totalFrames,
    tileW: profile.tileW,
    tileH: profile.tileH,
    cols,
    rows,
    framesPerSheet,
    sheets,
    role,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  if (distDir) {
    copyProxyToDist(cacheDir, distDir, cacheKey, sheets);
  }

  return manifest;
}

const ROLE_PRIORITY: Record<VideoProxyRole, number> = {
  'wall-tile': 1,
  broll: 2,
  aroll: 3,
};

function resolveAssetAbsPath(projectDir: string, rawSrc: string): string | null {
  const trimmed = rawSrc.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) return null;
  if (path.isAbsolute(trimmed)) {
    return fs.existsSync(trimmed) ? trimmed : null;
  }
  const clean = normalizeAssetRelKey(trimmed);
  const candidates = [
    path.resolve(projectDir, clean),
    path.join(projectDir, 'assets', path.basename(clean)),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

/**
 * Discovers every video referenced by a timeline (A-roll, backdropMedia, media-frame,
 * dualCompare, liveBento, spatialWall) and generates/caches sprite sheet proxies.
 */
export function collectTimelineVideoSources(options: {
  timeline: Timeline;
  projectDir: string;
  distDir?: string;
  aRollSourceAbs: string;
  fpsOverride?: number;
}): Record<string, VideoSpriteProxyManifest> {
  const { timeline, projectDir, distDir, aRollSourceAbs, fpsOverride } = options;
  const targets = new Map<string, { absPath: string; role: VideoProxyRole }>();

  const register = (rawSrc: string, absPath: string | null, role: VideoProxyRole) => {
    if (!absPath) return;
    const key = normalizeAssetRelKey(rawSrc);
    const existing = targets.get(key);
    if (!existing || ROLE_PRIORITY[role] > ROLE_PRIORITY[existing.role]) {
      targets.set(key, { absPath, role });
    }
  };

  // 1. Primary A-roll
  register(timeline.aRoll.src, aRollSourceAbs, 'aroll');

  // 2. Backdrop media videos
  for (const seg of timeline.aRoll.segments) {
    const bm = seg.backdropMedia;
    if (bm?.src && (bm.mediaType === 'video' || isLikelyVideoPath(bm.src))) {
      register(bm.src, resolveAssetAbsPath(projectDir, bm.src), 'wall-tile');
    }
  }

  // 3. B-roll track videos (unified across all media-* and optional hybrid ui-lib/custom components)
  for (const clip of timeline.bRollTrack) {
    const refs = extractClipMediaRefs(clip.componentId, clip.props as Record<string, unknown> | undefined);
    for (const ref of refs) {
      if (ref.kind === 'video') {
        register(ref.src, resolveAssetAbsPath(projectDir, ref.src), ref.role);
      }
    }
  }

  const manifests: Record<string, VideoSpriteProxyManifest> = {};
  for (const [relKey, entry] of targets.entries()) {
    const manifest = buildVideoSpriteProxy({
      projectDir,
      distDir,
      sourceAbsPath: entry.absPath,
      sourceRel: relKey,
      role: entry.role,
      aspectRatio: timeline.aspectRatio,
      fpsOverride,
    });
    if (manifest) {
      manifests[relKey] = manifest;
    }
  }

  return manifests;
}
