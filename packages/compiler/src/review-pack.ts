import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  type AspectRatio,
  type Storyboard,
} from '@studio/schema';

export interface ReviewGroupSpec {
  id: string;
  label: string;
  startSec: number;
  endSec: number;
  goal: string;
  sampleTimes: number[];
}

export interface ReviewPackGroupOutput {
  id: string;
  label: string;
  startSec: number;
  endSec: number;
  goal: string;
  stripPath: string;
  pairAPath?: string;
  pairBPath?: string;
}

export interface ReviewPackManifest {
  projectId: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  sourceMode: 'mp4' | 'snapshots';
  sourcePath: string;
  baselineGroupId: string;
  overviewPath: string;
  mobilePreviewPath: string;
  groups: ReviewPackGroupOutput[];
}

export interface FrozenInterval {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface MotionCheckResult {
  videoPath: string;
  crop: string;
  fps: number;
  totalFrames: number;
  ignoredCutawayCount: number;
  frozenIntervals: FrozenInterval[];
}

function roundTime(sec: number): number {
  return Number(Math.max(0, sec).toFixed(2));
}

function sampleRange(startSec: number, endSec: number, count: number, maxDur: number): number[] {
  const safeStart = Math.max(0, startSec);
  const safeEnd = Math.min(Math.max(0.1, maxDur - 0.05), Math.max(safeStart + 0.1, endSec));
  const span = Math.max(0.08, safeEnd - safeStart);
  const pad = Math.min(0.18, span * 0.08);
  const innerStart = safeStart + pad;
  const innerSpan = Math.max(0.05, span - pad * 2);

  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const frac = count <= 1 ? 0.5 : i / (count - 1);
    out.push(roundTime(innerStart + innerSpan * frac));
  }
  return out;
}

/**
 * Splits a storyboard into reviewable groups for A/B blind comparison against the opening.
 * - <= 8 segments: 1 segment per group (keeps every beat inspectable on short videos)
 * - > 8 segments: merges consecutive segments by chapter or ~20s buckets so strips stay crisp
 * Only exports each segment's neutral `visualSubject` as `goal` (never production rationales).
 */
export function buildReviewGroups(
  storyboard: Storyboard,
  framesPerStrip = 6,
): ReviewGroupSpec[] {
  const segs = storyboard.segments;
  if (segs.length === 0) return [];

  if (segs.length <= 8) {
    return segs.map((seg, i) => ({
      id: seg.id,
      label: i === 0 ? `${seg.id}-opening` : seg.id,
      startSec: seg.startSec,
      endSec: seg.endSec,
      goal: seg.visualSubject,
      sampleTimes: sampleRange(seg.startSec, seg.endSec, framesPerStrip, storyboard.durationSec),
    }));
  }

  const groups: ReviewGroupSpec[] = [];
  const targetBucketSec = Math.max(12, Math.min(28, storyboard.durationSec / 6));
  let bucket: typeof segs = [];

  const flushBucket = () => {
    if (bucket.length === 0) return;
    const idx = groups.length + 1;
    const first = bucket[0]!;
    const last = bucket[bucket.length - 1]!;
    const id = `grp-${String(idx).padStart(2, '0')}`;
    const label = idx === 1 ? `${id}-opening` : id;
    const goal = bucket.map((s) => s.visualSubject).join('；');
    groups.push({
      id,
      label,
      startSec: first.startSec,
      endSec: last.endSec,
      goal,
      sampleTimes: sampleRange(first.startSec, last.endSec, framesPerStrip, storyboard.durationSec),
    });
    bucket = [];
  };

  for (const seg of segs) {
    if (bucket.length === 0) {
      bucket.push(seg);
      continue;
    }
    const first = bucket[0]!;
    const currentDur = seg.endSec - first.startSec;
    const chapterChanged = Boolean(seg.chapter && first.chapter && seg.chapter !== first.chapter);
    const openingLimitReached = groups.length === 0 && currentDur > 14;
    if (chapterChanged || openingLimitReached || currentDur > targetBucketSec) {
      flushBucket();
    }
    bucket.push(seg);
  }
  flushBucket();

  return groups;
}

/**
 * Builds timestamps for the cover-text PPT overview contact sheet (default: every 4s, max 64 tiles).
 */
export function buildOverviewTimestamps(
  durationSec: number,
  intervalSec = 4,
  maxTiles = 64,
): number[] {
  const safeDur = Math.max(0.5, durationSec);
  const effectiveInterval = Math.max(intervalSec, safeDur / maxTiles);
  const out: number[] = [];
  for (let t = Math.min(0.4, safeDur * 0.1); t < safeDur - 0.05 && out.length < maxTiles; t += effectiveInterval) {
    out.push(roundTime(t));
  }
  if (out.length === 0) {
    out.push(roundTime(safeDur * 0.5));
  }
  return out;
}

/**
 * Computes a centered speaker crop box (`w:h:x:y`) from canvas dimensions and normalized `speakerFocus`.
 */
export function computeSpeakerCropBox(params: {
  width: number;
  height: number;
  speakerFocus: { x: number; y: number };
}): string {
  const { width, height, speakerFocus } = params;
  const side = Math.max(120, Math.round(Math.min(width, height) * 0.28));
  const w = Math.min(width, side);
  const h = Math.min(height, side);
  const cx = Math.round(speakerFocus.x * width);
  const cy = Math.round(speakerFocus.y * height);
  const x = Math.max(0, Math.min(width - w, Math.round(cx - w / 2)));
  const y = Math.max(0, Math.min(height - h, Math.round(cy - h / 2)));
  return `${w}:${h}:${x}:${y}`;
}

/**
 * Detects intervals where consecutive grayscale frames stay nearly unchanged (frozen speaker bug).
 * Automatically ignores intervals completely inside `cutaway-full-broll` windows.
 */
export function detectFrozenIntervals(
  frames: Uint8Array[],
  opts: {
    fps: number;
    threshold?: number;
    minFreezeSec?: number;
    ignoreWindows?: Array<{ startSec: number; endSec: number }>;
  },
): FrozenInterval[] {
  const fps = Math.max(0.5, opts.fps);
  const threshold = opts.threshold ?? 1.0;
  const minFreezeSec = opts.minFreezeSec ?? 2.0;
  const minRunFrames = Math.max(2, Math.round(minFreezeSec * fps));
  const ignoreWindows = opts.ignoreWindows ?? [];

  const raw: FrozenInterval[] = [];
  let run = 0;

  const commitRun = (endIdx: number) => {
    if (run >= minRunFrames) {
      const startSec = Number(((endIdx - run) / fps).toFixed(2));
      const endSec = Number((endIdx / fps).toFixed(2));
      raw.push({
        startSec,
        endSec,
        durationSec: Number((endSec - startSec).toFixed(2)),
      });
    }
    run = 0;
  };

  for (let i = 1; i < frames.length; i += 1) {
    const prev = frames[i - 1]!;
    const curr = frames[i]!;
    const len = Math.min(prev.length, curr.length);
    if (len === 0) continue;
    let sum = 0;
    for (let p = 0; p < len; p += 1) {
      sum += Math.abs(curr[p]! - prev[p]!);
    }
    const meanDiff = sum / len;
    if (meanDiff < threshold) {
      run += 1;
    } else {
      commitRun(i);
    }
  }
  commitRun(frames.length);

  // Filter out windows wholly covered by cutaway-full-broll segments
  return raw.filter((interval) => {
    return !ignoreWindows.some(
      (win) => interval.startSec >= win.startSec - 0.4 && interval.endSec <= win.endSec + 0.4,
    );
  });
}

function runFfmpeg(args: string[]): void {
  const res = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`ffmpeg 执行失败：${res.stderr || res.stdout || `exit ${res.status}`}`);
  }
}

function tileImagesWithFfmpeg(
  imagePaths: string[],
  outPath: string,
  tileWidth: number,
  tileHeight: number,
  cols: number,
  rows: number,
): void {
  if (imagePaths.length === 0) {
    throw new Error(`无法拼图：输入帧为空 (${outPath})`);
  }
  const inputArgs: string[] = [];
  const scaleFilters: string[] = [];
  const concatInputs: string[] = [];

  for (let i = 0; i < imagePaths.length; i += 1) {
    inputArgs.push('-i', imagePaths[i]!);
    scaleFilters.push(
      `[${i}:v]scale=${tileWidth}:${tileHeight}:force_original_aspect_ratio=decrease,` +
        `pad=${tileWidth}:${tileHeight}:(ow-iw)/2:(oh-ih)/2:color=0x0a0b0e[v${i}]`,
    );
    concatInputs.push(`[v${i}]`);
  }

  const filterComplex =
    `${scaleFilters.join(';')};` +
    `${concatInputs.join('')}concat=n=${imagePaths.length}:v=1:a=0,tile=${cols}x${rows}:padding=4:color=0x16181c[out]`;

  runFfmpeg([...inputArgs, '-filter_complex', filterComplex, '-map', '[out]', '-frames:v', '1', '-q:v', '3', outPath]);
}

function extractFrameFromMp4(mp4Path: string, atSec: number, outPath: string): void {
  runFfmpeg(['-ss', String(atSec), '-i', mp4Path, '-frames:v', '1', '-q:v', '2', outPath]);
}

/**
 * Generates the dual-blind review pack under `projects/<id>/snapshots/review/`:
 * - `strip_<group>.jpg`: 6-frame horizontal strip per segment/group
 * - `pair_<group>_A.jpg` / `pair_<group>_B.jpg`: bidirectional top/bottom A/B comparison against opening
 * - `overview.jpg`: cover-text PPT grid across the whole episode
 * - `mobile-preview.jpg`: 1/3 mobile-scale readability check sheet
 * - `manifest.json`: clean metadata for spawning an uncontaminated blind-review subagent
 */
export function filterReviewGroupsBySegments(
  groups: readonly ReviewGroupSpec[],
  segmentIds: readonly string[],
): ReviewGroupSpec[] {
  if (groups.length === 0 || segmentIds.length === 0) return [...groups];
  const want = new Set(segmentIds.map((s) => s.trim()).filter(Boolean));
  if (want.size === 0) return [...groups];
  const includeIndices = new Set<number>([0]); // Always keep baseline opening group for A/B pairs
  groups.forEach((g, idx) => {
    const matched =
      want.has(g.id) || Array.from(want).some((sid) => g.label.includes(sid));
    if (matched) {
      includeIndices.add(idx);
      if (idx > 0) includeIndices.add(idx - 1);
      if (idx + 1 < groups.length) includeIndices.add(idx + 1);
    }
  });
  return groups.filter((_, idx) => includeIndices.has(idx));
}

/**
 * Sorts HyperFrames snapshot PNGs numerically by frame index (`frame-00-at-...` .. `frame-100-at-...`).
 * Plain lexicographic `.sort()` misorders index >= 100 (`frame-100` before `frame-11`).
 */
export function sortSnapshotFrameFiles(files: readonly string[]): string[] {
  const parseIdx = (name: string): number => {
    const m = /^frame-(\d+)-at-/i.exec(name);
    return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
  };
  return files
    .filter((f) => /^frame-\d+-at-.*\.png$/i.test(f))
    .slice()
    .sort((a, b) => {
      const diff = parseIdx(a) - parseIdx(b);
      return diff !== 0 ? diff : a.localeCompare(b);
    });
}

export function generateReviewPack(options: {
  studioRoot: string;
  projectDir: string;
  videoPath?: string;
  fromSnapshots?: boolean;
  intervalSec?: number;
  framesPerStrip?: number;
  /** Optional segment IDs (e.g. ['seg-03','seg-07']) for targeted post-fix re-review (includes baseline + ±1 neighbors). */
  segmentIds?: string[];
}): ReviewPackManifest {
  const { studioRoot, projectDir } = options;
  const framesPerStrip = options.framesPerStrip ?? 6;
  const intervalSec = options.intervalSec ?? 4;

  const project = ProjectConfigSchema.parse(
    JSON.parse(fs.readFileSync(path.join(projectDir, 'project.json'), 'utf8')),
  );
  const sbPath = path.join(projectDir, 'storyboard.json');
  if (!fs.existsSync(sbPath)) {
    throw new Error(`找不到 storyboard.json：${sbPath}`);
  }
  const storyboard = StoryboardSchema.parse(JSON.parse(fs.readFileSync(sbPath, 'utf8')));

  const defaultMp4 = path.join(projectDir, 'output', `${project.projectId}.mp4`);
  const explicitVideo = options.videoPath ? path.resolve(options.videoPath) : null;
  const useMp4 = Boolean(!options.fromSnapshots && (explicitVideo || fs.existsSync(defaultMp4)));
  const sourcePath = useMp4 ? explicitVideo ?? defaultMp4 : path.join(projectDir, 'dist-hf');

  if (useMp4 && !fs.existsSync(sourcePath)) {
    throw new Error(`找不到视频文件：${sourcePath}`);
  }
  if (!useMp4 && !fs.existsSync(path.join(sourcePath, 'index.html'))) {
    throw new Error(`找不到已编译的 dist-hf 工程，请先运行 npm run compile -- ${project.projectId}`);
  }

  const reviewDir = path.join(projectDir, 'snapshots', 'review');
  const tmpFramesDir = path.join(reviewDir, '_frames');
  fs.rmSync(reviewDir, { recursive: true, force: true });
  fs.mkdirSync(tmpFramesDir, { recursive: true });

  const allGroups = buildReviewGroups(storyboard, framesPerStrip);
  const groups =
    options.segmentIds && options.segmentIds.length > 0
      ? filterReviewGroupsBySegments(allGroups, options.segmentIds)
      : allGroups;
  const overviewTimes = buildOverviewTimestamps(storyboard.durationSec, intervalSec);
  const mobileTimes = groups.map((g) => roundTime((g.startSec + g.endSec) / 2));

  // Deduplicate every timestamp needed so we only capture each timestamp once
  const uniqueTimeMap = new Map<string, number>();
  const registerTime = (t: number) => {
    const key = roundTime(t).toFixed(2);
    if (!uniqueTimeMap.has(key)) uniqueTimeMap.set(key, Number(key));
    return key;
  };
  for (const g of groups) g.sampleTimes.forEach(registerTime);
  overviewTimes.forEach(registerTime);
  mobileTimes.forEach(registerTime);

  const sortedKeys = Array.from(uniqueTimeMap.keys()).sort((a, b) => Number(a) - Number(b));
  const frameByKey = new Map<string, string>();

  if (useMp4) {
    for (let i = 0; i < sortedKeys.length; i += 1) {
      const key = sortedKeys[i]!;
      const outPng = path.join(tmpFramesDir, `frame-${String(i).padStart(3, '0')}.png`);
      extractFrameFromMp4(sourcePath, Number(key), outPng);
      frameByKey.set(key, outPng);
    }
  } else {
    const hfBin = path.join(studioRoot, 'node_modules', '.bin', 'hyperframes');
    const atCsv = sortedKeys.map((k) => String(Number(k))).join(',');
    const snapRes = spawnSync(hfBin, ['snapshot', sourcePath, '--at', atCsv, '--out', tmpFramesDir], {
      cwd: studioRoot,
      encoding: 'utf8',
    });
    if (snapRes.status !== 0) {
      throw new Error(
        `hyperframes snapshot 执行失败：${snapRes.stderr || snapRes.stdout || `exit ${snapRes.status}`}`,
      );
    }
    const produced = sortSnapshotFrameFiles(fs.readdirSync(tmpFramesDir));
    if (produced.length !== sortedKeys.length) {
      throw new Error(
        `snapshot 产出帧数 (${produced.length}) 与请求时间戳数 (${sortedKeys.length}) 不匹配`,
      );
    }
    for (let i = 0; i < sortedKeys.length; i += 1) {
      frameByKey.set(sortedKeys[i]!, path.join(tmpFramesDir, produced[i]!));
    }
  }

  const isPortrait = storyboard.aspectRatio === '9:16';
  const stripTileW = isPortrait ? 270 : 480;
  const stripTileH = isPortrait ? 480 : 270;
  const overviewTileW = isPortrait ? 180 : 320;
  const overviewTileH = isPortrait ? 320 : 180;

  const groupOutputs: ReviewPackGroupOutput[] = [];
  let baselineStripPath = '';
  let baselineGroupId = '';

  for (let i = 0; i < groups.length; i += 1) {
    const g = groups[i]!;
    const stripPaths = g.sampleTimes.map((t) => frameByKey.get(roundTime(t).toFixed(2))!);
    const stripOut = path.join(reviewDir, `strip_${g.id}.jpg`);
    tileImagesWithFfmpeg(stripPaths, stripOut, stripTileW, stripTileH, framesPerStrip, 1);

    if (i === 0) {
      baselineStripPath = stripOut;
      baselineGroupId = g.id;
      groupOutputs.push({
        id: g.id,
        label: g.label,
        startSec: g.startSec,
        endSec: g.endSec,
        goal: g.goal,
        stripPath: stripOut,
      });
    } else {
      const pairA = path.join(reviewDir, `pair_${g.id}_A.jpg`);
      const pairB = path.join(reviewDir, `pair_${g.id}_B.jpg`);
      // A: opening on top, candidate on bottom; B: candidate on top, opening on bottom
      runFfmpeg(['-i', baselineStripPath, '-i', stripOut, '-filter_complex', 'vstack=inputs=2', '-q:v', '3', pairA]);
      runFfmpeg(['-i', stripOut, '-i', baselineStripPath, '-filter_complex', 'vstack=inputs=2', '-q:v', '3', pairB]);
      groupOutputs.push({
        id: g.id,
        label: g.label,
        startSec: g.startSec,
        endSec: g.endSec,
        goal: g.goal,
        stripPath: stripOut,
        pairAPath: pairA,
        pairBPath: pairB,
      });
    }
  }

  // Cover-text PPT test overview grid
  const overviewFramePaths = overviewTimes.map((t) => frameByKey.get(roundTime(t).toFixed(2))!);
  const overviewCols = Math.min(8, Math.max(2, Math.ceil(Math.sqrt(overviewFramePaths.length))));
  const overviewRows = Math.max(1, Math.ceil(overviewFramePaths.length / overviewCols));
  const overviewPath = path.join(reviewDir, 'overview.jpg');
  tileImagesWithFfmpeg(
    overviewFramePaths,
    overviewPath,
    overviewTileW,
    overviewTileH,
    overviewCols,
    overviewRows,
  );

  // Mobile 1/3 readability check sheet (~360px wide tiles)
  const mobileFramePaths = mobileTimes.map((t) => frameByKey.get(roundTime(t).toFixed(2))!);
  const mobileW = isPortrait ? 240 : 360;
  const mobileH = isPortrait ? 426 : 202;
  const mobileCols = Math.min(4, Math.max(1, mobileFramePaths.length));
  const mobileRows = Math.max(1, Math.ceil(mobileFramePaths.length / mobileCols));
  const mobilePreviewPath = path.join(reviewDir, 'mobile-preview.jpg');
  tileImagesWithFfmpeg(mobileFramePaths, mobilePreviewPath, mobileW, mobileH, mobileCols, mobileRows);

  // Clean up intermediate raw frames to save disk space
  fs.rmSync(tmpFramesDir, { recursive: true, force: true });

  const manifest: ReviewPackManifest = {
    projectId: project.projectId,
    aspectRatio: storyboard.aspectRatio,
    durationSec: storyboard.durationSec,
    sourceMode: useMp4 ? 'mp4' : 'snapshots',
    sourcePath,
    baselineGroupId,
    overviewPath,
    mobilePreviewPath,
    groups: groupOutputs,
  };

  fs.writeFileSync(path.join(reviewDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}

/**
 * Checks whether the speaker region stays unexpectedly frozen for >= 2s (rendering freeze detector).
 */
export function runMotionCheck(options: {
  projectDir: string;
  videoPath?: string;
  crop?: string;
  threshold?: number;
  minFreezeSec?: number;
}): MotionCheckResult {
  const { projectDir } = options;
  const project = ProjectConfigSchema.parse(
    JSON.parse(fs.readFileSync(path.join(projectDir, 'project.json'), 'utf8')),
  );

  const defaultMp4 = path.join(projectDir, 'output', `${project.projectId}.mp4`);
  const fallbackARoll = path.resolve(projectDir, project.aRollPath);
  const videoPath = options.videoPath
    ? path.resolve(options.videoPath)
    : fs.existsSync(defaultMp4)
      ? defaultMp4
      : fallbackARoll;

  if (!fs.existsSync(videoPath)) {
    throw new Error(`找不到可检测的视频文件：${videoPath}`);
  }

  // Probe actual video dimensions so crop never exceeds rendered resolution
  let vidW = project.sourceWidth;
  let vidH = project.sourceHeight;
  try {
    const raw = execFileSync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_streams', videoPath],
      { encoding: 'utf8' },
    );
    const info = JSON.parse(raw) as { streams?: Array<{ codec_type?: string; width?: number; height?: number }> };
    const vs = (info.streams ?? []).find((s) => s.codec_type === 'video');
    if (vs?.width && vs?.height) {
      vidW = vs.width;
      vidH = vs.height;
    }
  } catch {
    // Keep project dimensions as fallback
  }

  const crop =
    options.crop ??
    computeSpeakerCropBox({
      width: vidW,
      height: vidH,
      speakerFocus: project.speakerFocus,
    });

  // Collect cutaway-full-broll ignore windows so intentional cutaways don't produce false alarms
  const ignoreWindows: Array<{ startSec: number; endSec: number }> = [];
  const tlPath = path.join(projectDir, 'timeline.json');
  const sbPath = path.join(projectDir, 'storyboard.json');
  if (fs.existsSync(tlPath)) {
    try {
      const tl = TimelineSchema.parse(JSON.parse(fs.readFileSync(tlPath, 'utf8')));
      for (const seg of tl.aRoll.segments) {
        if (seg.layout === 'cutaway-full-broll') {
          ignoreWindows.push({ startSec: seg.startSec, endSec: seg.endSec });
        }
      }
    } catch {
      // Ignore parse error
    }
  } else if (fs.existsSync(sbPath)) {
    try {
      const sb = StoryboardSchema.parse(JSON.parse(fs.readFileSync(sbPath, 'utf8')));
      for (const seg of sb.segments) {
        if (seg.speakerLayout === 'cutaway-full-broll') {
          ignoreWindows.push({ startSec: seg.startSec, endSec: seg.endSec });
        }
      }
    } catch {
      // Ignore parse error
    }
  }

  const fps = 2;
  const rawBuf = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      videoPath,
      '-vf',
      `crop=${crop},scale=48:48,format=gray,fps=${fps}`,
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );

  const frameBytes = 48 * 48;
  const totalFrames = Math.floor(rawBuf.length / frameBytes);
  const frames: Uint8Array[] = [];
  for (let i = 0; i < totalFrames; i += 1) {
    frames.push(new Uint8Array(rawBuf.buffer, rawBuf.byteOffset + i * frameBytes, frameBytes));
  }

  const frozenIntervals = detectFrozenIntervals(frames, {
    fps,
    threshold: options.threshold ?? 1.0,
    minFreezeSec: options.minFreezeSec ?? 2.0,
    ignoreWindows,
  });

  return {
    videoPath,
    crop,
    fps,
    totalFrames,
    ignoredCutawayCount: ignoreWindows.length,
    frozenIntervals,
  };
}
