/**
 * Option C: Segment-Level Hybrid Layered Renderer + Content-Addressed Segment Cache.
 *
 * Keeps 100% of studio production capabilities intact while accelerating rendering by:
 *  - Skipping Chrome A-roll decoding & HyperFrames frame extraction on pure/hybrid slices
 *  - Running a SINGLE warm headless Chromium instance with 3-layer dirty-frame deduplication
 *    (DOM MutationObserver + Canvas draw counter + KFTimeline.lastRenderDirty())
 *  - Capturing tight ROI bounding boxes for subtitle-only pure A-roll slices (1 PNG per cue)
 *  - Compositing exact camera geometry via FFmpeg hardware encoding (VideoToolbox / libx264)
 *  - Caching every rendered slice under `<projectDir>/.render-cache/<sliceHash>.ts`
 *    so iterative edits re-render only modified segments and `-c:v copy` stitch in <1s
 *  - Automatically delegating complex video/matte/blur windows to `hyperframes render --start --end`
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { LIGHT_THEME_IDS, type Timeline } from '@studio/schema';
import { buildCameraSchedule } from './aroll-camera.ts';
import { analyzeCameraSlice, buildFFmpegARollCameraFilter } from './aroll-camera-math.ts';
import { loadChannelProfile } from './channel-brain.ts';
import { buildRenderPlan, type RenderPlan, type RenderPlanSlice } from './render-planner.ts';

export interface HybridRenderOptions {
  studioRoot: string;
  projectDir: string;
  distDir: string;
  timeline: Timeline;
  outputFile: string;
  /** Path to hyperframes binary (used only for `hyperframes-fallback` slices) */
  hyperframesBin: string;
  themeOverride?: string;
  fullConform?: boolean;
  noCache?: boolean;
  bitrate?: string;
  fpsOverride?: number;
  /** Max concurrent Chrome tabs & FFmpeg workers (use 1 on 8GB RAM machines) */
  workers?: number;
  onProgress?: (msg: string) => void;
}

export interface HybridRenderResult {
  outputFile: string;
  plan: RenderPlan;
  encoder: 'h264_videotoolbox' | 'libx264';
  cacheHits: number;
  cacheMisses: number;
  totalFrames: number;
  capturedChromeFrames: number;
  skippedHoldFrames: number;
  fallbackSlices: number;
  elapsedMs: number;
  chromeCaptureMs: number;
  ffmpegCompositeMs: number;
  stitchMs: number;
}

interface SparseFrameRun {
  filePath: string;
  frameCount: number;
}

interface CapturedSliceOverlay {
  sliceIndex: number;
  ffconcatPath: string;
  roiX: number;
  roiY: number;
  roiW: number;
  roiH: number;
  capturedFrames: number;
  skippedFrames: number;
}

interface ProbedARoll {
  width: number;
  height: number;
  hasAudio: boolean;
}

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
};

export function buildFastBlurFilterChain(params: {
  inLabel: string;
  outLabel: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  blurPx: number;
  dimAlpha?: number;
  kenBurns?: boolean;
}): string {
  const { inLabel, outLabel, width, height, fps, durationSec, blurPx } = params;
  const dimAlpha = params.dimAlpha ?? 0;
  const kenBurns = Boolean(params.kenBurns);
  const downW = Math.max(64, Math.round(width / 8) * 2);
  const downH = Math.max(64, Math.round(height / 8) * 2);
  const radius = Math.max(1, Math.min(20, Math.round(blurPx / 3.5)));
  const chromaRadius = Math.max(1, Math.floor(radius / 2));
  const safeDur = Math.max(1 / Math.max(1, fps), durationSec).toFixed(6);
  // FFmpeg `crop` only evaluates w/h once at init time (no per-frame `t`).
  // Use `scale=...:eval=frame` followed by a fixed-size centered `crop` for Ken Burns zoom.
  const scaleAndCrop = kenBurns
    ? `scale=w='max(${width},trunc(${width}*(1.06+0.06*clip(t/${safeDur},0,1))/2)*2)':h='max(${height},trunc(${height}*(1.06+0.06*clip(t/${safeDur},0,1))/2)*2)':eval=frame:flags=bilinear,crop=${width}:${height}:(iw-${width})/2:(ih-${height})/2,setsar=1`
    : `scale=${width}:${height}:flags=bilinear,setsar=1`;
  const blurPart = `[${inLabel}]scale=${downW}:${downH}:flags=bilinear,boxblur=luma_radius=${radius}:luma_power=2:chroma_radius=${chromaRadius}:chroma_power=2,${scaleAndCrop}`;
  if (dimAlpha <= 0.01) {
    return `${blurPart}[${outLabel}]`;
  }
  return (
    `${blurPart}[__bg_blur];` +
    `color=c=black@${dimAlpha.toFixed(3)}:s=${width}x${height}:r=${fps}:d=${safeDur},format=rgba[__bg_dim];` +
    `[__bg_blur][__bg_dim]overlay=0:0:shortest=1[${outLabel}]`
  );
}

let cachedEncoder: 'h264_videotoolbox' | 'libx264' | null = null;

export function detectFastH264Encoder(): 'h264_videotoolbox' | 'libx264' {
  if (cachedEncoder) return cachedEncoder;
  if (process.platform === 'darwin') {
    const probe = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=1280x720:r=30:d=0.1',
        '-frames:v',
        '1',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'h264_videotoolbox',
        '-b:v',
        '8M',
        '-allow_sw',
        '1',
        '-f',
        'null',
        '-',
      ],
      { stdio: 'pipe' },
    );
    if (probe.status === 0) {
      cachedEncoder = 'h264_videotoolbox';
      return cachedEncoder;
    }
  }
  cachedEncoder = 'libx264';
  return cachedEncoder;
}

function buildEncoderArgs(
  encoder: 'h264_videotoolbox' | 'libx264',
  bitrate: string,
): string[] {
  const common = [
    '-pix_fmt',
    'yuv420p',
    '-color_range',
    'tv',
    '-profile:v',
    'high',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-g',
    '60',
  ];
  if (encoder === 'h264_videotoolbox') {
    return ['-c:v', 'h264_videotoolbox', '-b:v', bitrate, '-allow_sw', '1', ...common];
  }
  return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-level', '4.1', ...common];
}

function probeARollVideo(filePath: string): ProbedARoll {
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_streams', '-of', 'json', filePath],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const parsed = JSON.parse(raw) as {
    streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
  };
  const vStream = (parsed.streams ?? []).find((s) => s.codec_type === 'video');
  const aStream = (parsed.streams ?? []).find((s) => s.codec_type === 'audio');
  return {
    width: Math.max(2, Number(vStream?.width ?? 1920)),
    height: Math.max(2, Number(vStream?.height ?? 1080)),
    hasAudio: Boolean(aStream),
  };
}

function findExecutableRecursive(rootDir: string, targetNames: readonly string[], maxDepth = 5): string | null {
  if (!fs.existsSync(rootDir) || maxDepth < 0) return null;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    const full = path.join(rootDir, e.name);
    if (e.isFile() && targetNames.includes(e.name)) {
      try {
        fs.accessSync(full, fs.constants.X_OK);
        return full;
      } catch {
        // continue
      }
    }
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const hit = findExecutableRecursive(path.join(rootDir, e.name), targetNames, maxDepth - 1);
    if (hit) return hit;
  }
  return null;
}

export function resolveHeadlessChromePath(): string {
  const envPath = process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || process.env.CHROME_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) return envPath;

  const home = os.homedir();
  const cacheShell = findExecutableRecursive(
    path.join(home, '.cache', 'puppeteer', 'chrome-headless-shell'),
    ['chrome-headless-shell', 'chrome-headless-shell.exe'],
  );
  if (cacheShell) return cacheShell;

  const cacheChrome = findExecutableRecursive(
    path.join(home, '.cache', 'puppeteer', 'chrome'),
    ['Google Chrome for Testing', 'chrome', 'chrome.exe'],
  );
  if (cacheChrome) return cacheChrome;

  const systemCandidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const cand of systemCandidates) {
    if (fs.existsSync(cand)) return cand;
  }

  throw new Error(
    '未找到可用的 Chrome / chrome-headless-shell 可执行文件（可设置环境变量 PUPPETEER_EXECUTABLE_PATH 或使用 --legacy 渲染）',
  );
}

async function startStaticDistServer(distDir: string): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const rootAbs = path.resolve(distDir);
  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0]!;
    let relPath = decodeURIComponent(rawUrl).replace(/^\/+/, '');
    if (!relPath) relPath = 'index.html';
    const fileAbs = path.resolve(rootAbs, relPath);
    if (!fileAbs.startsWith(rootAbs) || !fs.existsSync(fileAbs) || fs.statSync(fileAbs).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fileAbs).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_BY_EXT[ext] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(fileAbs).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    server.close();
    throw new Error('无法启动本地静态预览服务');
  }
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function writeFfconcat(outPath: string, runs: readonly SparseFrameRun[], fps: number): void {
  if (runs.length === 0) {
    throw new Error(`writeFfconcat 收到空帧序列：${outPath}`);
  }
  const lines: string[] = ['ffconcat version 1.0'];
  const esc = (p: string) => p.replace(/'/g, "'\\''");
  for (const run of runs) {
    const dur = Math.max(1 / fps, run.frameCount / fps);
    lines.push(`file '${esc(run.filePath)}'`);
    lines.push(`duration ${dur.toFixed(6)}`);
  }
  // FFmpeg concat demuxer requires repeating the final file line so its duration is honored
  const last = runs[runs.length - 1]!;
  lines.push(`file '${esc(last.filePath)}'`);
  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
}

function runFfmpegOrThrow(args: string[], label: string): void {
  const res = spawnSync('ffmpeg', ['-y', '-hide_banner', '-v', 'error', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.status !== 0) {
    throw new Error(`FFmpeg [${label}] 失败：${res.stderr || res.stdout || `exit ${res.status}`}`);
  }
}

async function runFfmpegAsync(args: string[], label: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn('ffmpeg', ['-y', '-hide_banner', '-v', 'error', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.once('error', (err) => reject(new Error(`FFmpeg [${label}] 启动失败：${err.message}`)));
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg [${label}] 失败：${stderr.trim() || `exit ${code}`}`));
    });
  });
}

function runSubprocessOrThrow(bin: string, args: string[], cwd: string, label: string): void {
  const res = spawnSync(bin, args, {
    cwd,
    encoding: 'utf8',
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    throw new Error(`[${label}] 执行失败（exit ${res.status}）`);
  }
}

const ROI_EPS = 0.002;

/**
 * Returns true when a slice contains dynamic stage-spanning motion (`sharedTransition`,
 * `sharedTransitionIn`, or `annotationTrack` cursor/arrows/callouts) whose peak bounding box
 * cannot be safely bounded by a tight static ROI clip.
 */
export function shouldSkipTightOverlayRoi(
  timeline: Timeline,
  slice: Pick<RenderPlanSlice, 'startSec' | 'endSec'>,
): boolean {
  const annotations = timeline.annotationTrack ?? [];
  if (annotations.some((a) => a.endSec > slice.startSec + ROI_EPS && a.startSec < slice.endSec - ROI_EPS)) {
    return true;
  }
  for (const clip of timeline.bRollTrack) {
    if (clip.endSec <= slice.startSec + ROI_EPS || clip.startSec >= slice.endSec - ROI_EPS) {
      continue;
    }
    if (clip.sharedTransition || clip.sharedTransitionIn) {
      return true;
    }
  }
  return false;
}

/**
 * Builds a dense, deterministic set of timestamps across `[slice.startSec, slice.endSec]`
 * covering every overlapping subtitle cue, every overlapping B-roll clip lifecycle point,
 * and a uniform <=0.5s grid so transient wide subtitles or short overlays are never clipped.
 */
export function buildOverlayRoiSampleTimes(
  timeline: Timeline,
  slice: Pick<RenderPlanSlice, 'startSec' | 'endSec' | 'durationSec'>,
  fps: number,
  maxSamples = 48,
): number[] {
  const safeFps = Math.max(1, fps);
  const minT = slice.startSec;
  const maxT = Math.max(minT, slice.endSec - 1 / safeFps);
  const raw: number[] = [minT, Math.min(maxT, minT + 0.02), maxT];

  const pushClamped = (t: number) => {
    if (!Number.isFinite(t)) return;
    raw.push(Math.max(minT, Math.min(maxT, t)));
  };

  // Every overlapping subtitle cue (start + mid + end) so wide cues between grid ticks are never missed
  for (const cue of timeline.subtitleTrack) {
    if (cue.endSec <= minT + ROI_EPS || cue.startSec >= slice.endSec - ROI_EPS) continue;
    const c0 = Math.max(minT, cue.startSec);
    const c1 = Math.min(maxT, cue.endSec - 1 / safeFps);
    pushClamped(c0 + 0.02);
    pushClamped((c0 + c1) * 0.5);
    pushClamped(c1);
  }

  // Every overlapping B-roll clip lifecycle (enter, mid-animate, settled, exit)
  for (const clip of timeline.bRollTrack) {
    if (clip.endSec <= minT + ROI_EPS || clip.startSec >= slice.endSec - ROI_EPS) continue;
    const c0 = Math.max(minT, clip.startSec);
    const c1 = Math.min(maxT, clip.endSec - 1 / safeFps);
    pushClamped(c0 + 0.05);
    pushClamped(clip.startSec + Math.min(clip.animateDurSec, clip.endSec - clip.startSec) * 0.5);
    pushClamped(clip.startSec + clip.animateDurSec);
    pushClamped((c0 + c1) * 0.5);
    pushClamped(c1);
  }

  // Uniform <=0.5s grid across the slice
  const stepSec = Math.max(0.25, Math.min(0.5, slice.durationSec / 6));
  for (let t = minT + stepSec; t < maxT; t += stepSec) {
    pushClamped(t);
  }

  // Deduplicate at 10ms resolution while preserving chronological order
  const seen = new Set<number>();
  const deduped: number[] = [];
  for (const t of raw.sort((a, b) => a - b)) {
    const bucket = Math.round(t * 100);
    if (seen.has(bucket)) continue;
    seen.add(bucket);
    deduped.push(Number(t.toFixed(4)));
  }

  if (deduped.length <= maxSamples) {
    return deduped;
  }

  // Uniformly downsample while guaranteeing first and last sample are kept
  const sampled: number[] = [];
  for (let i = 0; i < maxSamples; i += 1) {
    const idx = Math.round((i / (maxSamples - 1)) * (deduped.length - 1));
    sampled.push(deduped[idx]!);
  }
  return sampled;
}

async function captureChromeSlices(options: {
  studioRoot: string;
  distDir: string;
  timeline: Timeline;
  fps: number;
  slices: readonly RenderPlanSlice[];
  workDir: string;
  themeOverride?: string;
  workers?: number;
  onProgress?: (msg: string) => void;
}): Promise<Map<number, CapturedSliceOverlay>> {
  const { studioRoot, distDir, timeline, fps, slices, workDir, themeOverride, workers, onProgress } = options;
  const results = new Map<number, CapturedSliceOverlay>();
  if (slices.length === 0) return results;

  const chromePath = resolveHeadlessChromePath();
  const req = createRequire(path.join(studioRoot, 'package.json'));
  const pupEntry = req.resolve('puppeteer-core');
  const puppeteer = (await import(pathToFileURL(pupEntry).href)) as {
    default?: { launch: (opts: Record<string, unknown>) => Promise<any> };
    launch?: (opts: Record<string, unknown>) => Promise<any>;
  };
  const launch = puppeteer.default?.launch ?? puppeteer.launch;
  if (typeof launch !== 'function') {
    throw new Error('无法加载 puppeteer-core launch 方法');
  }

  const server = await startStaticDistServer(distDir);
  let browser: any = null;

  try {
    browser = await launch({
      executablePath: chromePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--hide-scrollbars',
        '--mute-audio',
        '--disable-frame-rate-limit',
        '--autoplay-policy=no-user-gesture-required',
        `--window-size=${timeline.width},${timeline.height}`,
      ],
      defaultViewport: {
        width: timeline.width,
        height: timeline.height,
        deviceScaleFactor: 1,
      },
    });

    // Spin up 1–3 lightweight tabs INSIDE the single Chrome process (respecting explicit --workers cap)
    const cpuCount = Math.max(1, os.cpus().length);
    const maxTabs = typeof workers === 'number' && Number.isFinite(workers) && workers >= 1
      ? Math.floor(workers)
      : Math.floor(cpuCount / 2) || 1;
    const tabCount = Math.max(1, Math.min(3, maxTabs, slices.length));
    const queue = [...slices];

    const runTabWorker = async (workerId: number) => {
      const page = await browser.newPage();
      const client = await page.createCDPSession();

      await page.goto(`${server.url}/index.html?renderLayer=overlay`, {
        waitUntil: 'networkidle0',
        timeout: 60_000,
      });

      await page.evaluate(
        async (params: { themeOvr: string | undefined; lightThemes: readonly string[] }) => {
          const { themeOvr, lightThemes } = params;
          if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
          }
          if (themeOvr) {
            const root = document.getElementById('root');
            if (root) {
              root.setAttribute('data-kf-theme', themeOvr);
              const lightSet = new Set(lightThemes);
              root.setAttribute('data-kf-polarity', lightSet.has(themeOvr) ? 'light' : 'dark');
            }
          }
        (window as any).__STUDIO_DIRTY_COUNT__ = 0;
        const rootEl = document.getElementById('root');
        if (rootEl && typeof MutationObserver === 'function') {
          const mo = new MutationObserver(() => {
            (window as any).__STUDIO_DIRTY_COUNT__ += 1;
          });
          mo.observe(rootEl, {
            subtree: true,
            childList: true,
            attributes: true,
            characterData: true,
          });
        }
        if (typeof CanvasRenderingContext2D !== 'undefined') {
          const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, unknown>;
          for (const fn of [
            'clearRect',
            'fillRect',
            'strokeRect',
            'fillText',
            'strokeText',
            'drawImage',
            'putImageData',
            'fill',
            'stroke',
          ]) {
            const orig = proto[fn];
            if (typeof orig !== 'function') continue;
            proto[fn] = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
              if (!this.canvas || this.canvas.id !== 'a-roll-proxy-canvas') {
                (window as any).__STUDIO_DIRTY_COUNT__ += 1;
              }
              return (orig as (...a: unknown[]) => unknown).apply(this, args);
            };
          }
        }
        },
        { themeOvr: themeOverride, lightThemes: LIGHT_THEME_IDS },
      );

      let transparentBgActive: boolean | null = null;
      const setTransparentBg = async (enable: boolean) => {
        if (transparentBgActive === enable) return;
        transparentBgActive = enable;
        if (enable) {
          await client.send('Emulation.setDefaultBackgroundColorOverride', {
            color: { r: 0, g: 0, b: 0, a: 0 },
          });
        } else {
          await client.send('Emulation.setDefaultBackgroundColorOverride', {});
        }
      };

      const seekAndCheckDirty = async (sec: number): Promise<boolean> => {
        return (await page.evaluate((tSec: number) => {
          (window as any).__STUDIO_DIRTY_COUNT__ = 0;
          const tl = (window as any).__timelines?.root;
          if (tl && typeof tl.seek === 'function') {
            tl.seek(tSec, false);
          }
          return Promise.resolve().then(() => {
            const domDirty =
              tl && typeof tl.lastRenderStats === 'function'
                ? Boolean(tl.lastRenderStats().domChanged)
                : true;
            return domDirty || Number((window as any).__STUDIO_DIRTY_COUNT__ || 0) > 0;
          });
        }, sec)) as boolean;
      };

      // Computes tight ROI clip rect for full-screen A-roll overlay slices (where #layer-under-aroll is 100% punched out!)
      const measureOverlayRoi = async (
        slice: RenderPlanSlice,
      ): Promise<{ x: number; y: number; w: number; h: number }> => {
        const full = { x: 0, y: 0, w: timeline.width, h: timeline.height };
        if (
          slice.mode !== 'hybrid-composite' ||
          !slice.aRollVisible ||
          slice.aRollBackdrop ||
          slice.stageDimBlurPx ||
          shouldSkipTightOverlayRoi(timeline, slice)
        ) {
          return full;
        }
        const sampleTimes = buildOverlayRoiSampleTimes(timeline, slice, fps);
        const roi = (await page.evaluate(
          (params: { times: number[]; stageW: number; stageH: number }) => {
            const { times, stageW, stageH } = params;
            const tl = (window as any).__timelines?.root;
            const holeRect = document.getElementById('studio-aroll-hole-rect');
            const underLayer = document.getElementById('layer-under-aroll');
            let minX = stageW;
            let minY = stageH;
            let maxX = 0;
            let maxY = 0;
            let anyBox = false;

            for (const t of times) {
              if (tl && typeof tl.seek === 'function') tl.seek(t, false);
              if (!holeRect || !underLayer) return null;
              const hx = parseFloat(holeRect.getAttribute('x') || '0');
              const hy = parseFloat(holeRect.getAttribute('y') || '0');
              const hw = parseFloat(holeRect.getAttribute('width') || '0');
              const hh = parseFloat(holeRect.getAttribute('height') || '0');
              const hr = parseFloat(holeRect.getAttribute('rx') || '0');
              const hop = parseFloat(holeRect.getAttribute('fill-opacity') || '0');
              if (hx > 1 || hy > 1 || hw < stageW - 2 || hh < stageH - 2 || hr > 1 || hop < 0.995) {
                return null;
              }
              const scrim = document.getElementById('aroll-scrim');
              if (scrim && parseFloat(getComputedStyle(scrim).opacity) > 0.005) {
                return null;
              }
              const dimEl = document.getElementById('layer-stage-dim');
              if (dimEl && parseFloat(getComputedStyle(dimEl).opacity) > 0.005) {
                return null;
              }
              for (const sel of [
                '#layer-broll-front > .studio-broll-slot',
                '#layer-broll-focus > .studio-broll-slot',
                '#layer-annotations > *',
                '#layer-transitions > *',
                '#layer-stage-chrome > *',
                '#studio-sub-pill',
              ]) {
                const nodes = document.querySelectorAll(sel);
                for (let ni = 0; ni < nodes.length; ni += 1) {
                  const node = nodes[ni];
                  if (!node) continue;
                  const cs = getComputedStyle(node);
                  if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.005) {
                    continue;
                  }
                  const r = node.getBoundingClientRect();
                  if (r.width <= 1 || r.height <= 1) continue;
                  minX = Math.min(minX, r.left);
                  minY = Math.min(minY, r.top);
                  maxX = Math.max(maxX, r.right);
                  maxY = Math.max(maxY, r.bottom);
                  anyBox = true;
                }
              }
            }

            if (!anyBox) return null;
            const pad = 48;
            const rx = Math.max(0, Math.floor((minX - pad) / 2) * 2);
            const ry = Math.max(0, Math.floor((minY - pad) / 2) * 2);
            const rx2 = Math.min(stageW, Math.ceil((maxX + pad) / 2) * 2);
            const ry2 = Math.min(stageH, Math.ceil((maxY + pad) / 2) * 2);
            const rw = rx2 - rx;
            const rh = ry2 - ry;
            if (rw < 16 || rh < 16 || rw * rh > stageW * stageH * 0.65) {
              return null;
            }
            return { x: rx, y: ry, w: rw, h: rh };
          },
          { times: sampleTimes, stageW: timeline.width, stageH: timeline.height },
        )) as { x: number; y: number; w: number; h: number } | null;
        return roi ?? full;
      };

      const blankImgByKey = new Map<string, string>();
      const ensureBlankSubImg = async (roiX: number, roiY: number, roiW: number, roiH: number): Promise<string> => {
        const key = `${workerId}-${roiX}x${roiY}x${roiW}x${roiH}`;
        const existing = blankImgByKey.get(key);
        if (existing) return existing;
        const out = path.join(workDir, `blank-${key}.png`);
        await setTransparentBg(true);
        await page.evaluate(() => {
          const pill = document.getElementById('studio-sub-pill');
          if (pill) {
            pill.classList.remove('is-visible');
            pill.innerHTML = '';
          }
        });
        const res = (await client.send('Page.captureScreenshot', {
          format: 'png',
          fromSurface: true,
          clip: { x: roiX, y: roiY, width: roiW, height: roiH, scale: 1 },
        })) as { data: string };
        await fs.promises.writeFile(out, Buffer.from(res.data, 'base64'));
        blankImgByKey.set(key, out);
        return out;
      };

      const pendingWrites: Promise<void>[] = [];
      const enqueueWrite = (filePath: string, dataB64: string) => {
        const p = fs.promises.writeFile(filePath, Buffer.from(dataB64, 'base64'));
        pendingWrites.push(p);
        if (pendingWrites.length >= 6) {
          const batch = pendingWrites.splice(0, pendingWrites.length);
          return Promise.all(batch).then(() => undefined);
        }
        return Promise.resolve();
      };

      while (queue.length > 0) {
        const slice = queue.shift()!;
        const tSliceStart = Date.now();
        const sliceDir = path.join(workDir, `slice-${String(slice.index).padStart(4, '0')}`);
        fs.mkdirSync(sliceDir, { recursive: true });
        const runs: SparseFrameRun[] = [];
        let capturedFrames = 0;
        let skippedFrames = 0;

        if (slice.mode === 'ffmpeg-direct' && slice.subtitleOnlyOverlay) {
          await setTransparentBg(true);
          const isPortrait = timeline.aspectRatio === '9:16';
          const roiY = Math.floor(((isPortrait ? 0.54 : 0.64) * timeline.height) / 2) * 2;
          const roiH = timeline.height - roiY;
          const roiX = 0;
          const roiW = timeline.width;

          const cueBoundaries = new Set<number>([slice.startFrame, slice.endFrame]);
          for (const cue of timeline.subtitleTrack) {
            if (cue.endSec <= slice.startSec || cue.startSec >= slice.endSec) continue;
            const f0 = Math.max(slice.startFrame, Math.min(slice.endFrame, Math.round(cue.startSec * fps)));
            const f1 = Math.max(slice.startFrame, Math.min(slice.endFrame, Math.round(cue.endSec * fps)));
            cueBoundaries.add(f0);
            cueBoundaries.add(f1);
          }
          const sortedPts = Array.from(cueBoundaries).sort((a, b) => a - b);

          for (let i = 0; i < sortedPts.length - 1; i += 1) {
            const f0 = sortedPts[i]!;
            const f1 = sortedPts[i + 1]!;
            const spanFrames = f1 - f0;
            if (spanFrames <= 0) continue;

            const sampleSec = (f0 + 0.5) / fps;
            await seekAndCheckDirty(sampleSec);
            const hasVisibleSub = (await page.evaluate(() => {
              const pill = document.getElementById('studio-sub-pill');
              return Boolean(pill && pill.classList.contains('is-visible') && pill.textContent?.trim());
            })) as boolean;

            if (!hasVisibleSub) {
              const blankPath = await ensureBlankSubImg(roiX, roiY, roiW, roiH);
              runs.push({ filePath: blankPath, frameCount: spanFrames });
              skippedFrames += spanFrames;
            } else {
              const shot = (await client.send('Page.captureScreenshot', {
                format: 'png',
                fromSurface: true,
                clip: { x: roiX, y: roiY, width: roiW, height: roiH, scale: 1 },
              })) as { data: string };
              const imgPath = path.join(sliceDir, `sub-${String(i).padStart(4, '0')}.png`);
              await enqueueWrite(imgPath, shot.data);
              runs.push({ filePath: imgPath, frameCount: spanFrames });
              capturedFrames += 1;
              skippedFrames += Math.max(0, spanFrames - 1);
            }
          }

          if (pendingWrites.length > 0) {
            await Promise.all(pendingWrites.splice(0, pendingWrites.length));
          }
          const ffconcatPath = path.join(sliceDir, 'overlay.ffconcat');
          writeFfconcat(ffconcatPath, runs, fps);
          results.set(slice.index, {
            sliceIndex: slice.index,
            ffconcatPath,
            roiX,
            roiY,
            roiW,
            roiH,
            capturedFrames,
            skippedFrames,
          });
          onProgress?.(
            `  [chrome-tab${workerId}] 段 #${slice.index + 1} (字幕ROI ${roiW}x${roiH}): ${capturedFrames}/${slice.frameCount} 帧 (${((Date.now() - tSliceStart) / 1000).toFixed(2)}s)`,
          );
          continue;
        }

        const isOpaque = slice.mode === 'chrome-opaque';
        await setTransparentBg(!isOpaque);
        const ext = isOpaque ? 'jpg' : 'png';
        const roi = isOpaque
          ? { x: 0, y: 0, w: timeline.width, h: timeline.height }
          : await measureOverlayRoi(slice);

        // Prime timeline one tick before slice start so transitions entering on startFrame register cleanly
        if (slice.startFrame > 0) {
          await seekAndCheckDirty(Math.max(0, (slice.startFrame - 1) / fps));
        }

        for (let f = slice.startFrame; f < slice.endFrame; f += 1) {
          const tSec = f / fps;
          const isFirst = f === slice.startFrame;
          const dirty = await seekAndCheckDirty(tSec);

          if (!isFirst && !dirty && runs.length > 0) {
            runs[runs.length - 1]!.frameCount += 1;
            skippedFrames += 1;
            continue;
          }

          const shot = (await client.send(
            'Page.captureScreenshot',
            isOpaque
              ? {
                  format: 'jpeg',
                  quality: 92,
                  fromSurface: true,
                  optimizeForSpeed: true,
                  clip: { x: roi.x, y: roi.y, width: roi.w, height: roi.h, scale: 1 },
                }
              : {
                  format: 'png',
                  fromSurface: true,
                  clip: { x: roi.x, y: roi.y, width: roi.w, height: roi.h, scale: 1 },
                },
          )) as { data: string };

          const framePath = path.join(
            sliceDir,
            `f-${String(f - slice.startFrame).padStart(5, '0')}.${ext}`,
          );
          await enqueueWrite(framePath, shot.data);
          runs.push({ filePath: framePath, frameCount: 1 });
          capturedFrames += 1;
        }

        if (pendingWrites.length > 0) {
          await Promise.all(pendingWrites.splice(0, pendingWrites.length));
        }
        const ffconcatPath = path.join(sliceDir, 'overlay.ffconcat');
        writeFfconcat(ffconcatPath, runs, fps);
        results.set(slice.index, {
          sliceIndex: slice.index,
          ffconcatPath,
          roiX: roi.x,
          roiY: roi.y,
          roiW: roi.w,
          roiH: roi.h,
          capturedFrames,
          skippedFrames,
        });
        const roiTag =
          roi.w < timeline.width || roi.h < timeline.height ? ` ROI ${roi.w}x${roi.h}` : '';
        onProgress?.(
          `  [chrome-tab${workerId}] 段 #${slice.index + 1} (${slice.mode}${roiTag}): 实截 ${capturedFrames}/${slice.frameCount} 帧, 跳过 ${skippedFrames} 静止帧 (${((Date.now() - tSliceStart) / 1000).toFixed(2)}s)`,
        );
      }

      await page.close();
    };

    await Promise.all(Array.from({ length: tabCount }, (_, idx) => runTabWorker(idx + 1)));
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {
        // ignore close errors
      }
    }
    await server.close();
  }

  return results;
}

function buildFilmTextureSuffix(timeline: Timeline): string {
  if (timeline.filmTexture === false) return '';
  // Fast SIMD uniform luma grain (~2ms/frame) without slow scalar-float FFmpeg vignette
  return ',noise=c0s=3:allf=u';
}

export async function renderProjectHybrid(
  options: HybridRenderOptions,
): Promise<HybridRenderResult> {
  const tStart = Date.now();
  const {
    studioRoot,
    projectDir,
    distDir,
    timeline,
    outputFile,
    hyperframesBin,
    themeOverride,
    fullConform,
    noCache,
    workers,
    onProgress,
  } = options;

  const fps = options.fpsOverride ?? timeline.fps ?? 30;
  const bitrate = options.bitrate ?? (Math.max(timeline.width, timeline.height) > 1920 ? '18M' : '10M');
  const encoder = detectFastH264Encoder();
  const encoderArgs = buildEncoderArgs(encoder, bitrate);

  const aRollCandidates = [
    path.join(distDir, 'assets', 'a-roll.mp4'),
    path.resolve(projectDir, timeline.aRoll.src),
    path.join(projectDir, 'assets', 'a-roll.mp4'),
  ];
  const aRollAbs = aRollCandidates.find((p) => fs.existsSync(p));
  if (!aRollAbs) {
    throw new Error(`混合渲染找不到 A-roll 视频文件：${aRollCandidates.join(' 或 ')}`);
  }

  const aRollMeta = probeARollVideo(aRollAbs);
  const typography = loadChannelProfile(studioRoot).typography;
  const plan = buildRenderPlan({
    timeline,
    projectDir,
    studioRoot,
    themeOverride,
    typography,
    aRollSourceAbs: aRollAbs,
    fpsOverride: fps,
    bitrate,
  });

  const cacheDir = path.join(projectDir, '.render-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });

  const sliceCachePath = (s: RenderPlanSlice) => path.join(cacheDir, `${s.sliceHash}.ts`);
  const missedSlices: RenderPlanSlice[] = [];
  let cacheHits = 0;

  for (const slice of plan.slices) {
    const cached = sliceCachePath(slice);
    if (!noCache && fs.existsSync(cached) && fs.statSync(cached).size > 1024) {
      cacheHits += 1;
    } else {
      missedSlices.push(slice);
    }
  }

  onProgress?.(
    `[hybrid-render] 共 ${plan.slices.length} 段 (${plan.totalFrames} 帧 @ ${fps}fps) | 编码器: ${encoder} (${bitrate}) | 段缓存命中: ${cacheHits}/${plan.slices.length}`,
  );

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-hybrid-render-'));
  let chromeCaptureMs = 0;
  let ffmpegCompositeMs = 0;
  let stitchMs = 0;
  let capturedChromeFrames = 0;
  let skippedHoldFrames = 0;
  let fallbackSlices = 0;

  try {
    // Stage 1: Single warm Chrome session for all missed graphic slices
    const chromeSlices = missedSlices.filter(
      (s) =>
        s.mode === 'chrome-opaque' ||
        s.mode === 'hybrid-composite' ||
        (s.mode === 'ffmpeg-direct' && s.subtitleOnlyOverlay),
    );

    const tChrome = Date.now();
    const capturedMap = await captureChromeSlices({
      studioRoot,
      distDir,
      timeline,
      fps,
      slices: chromeSlices,
      workDir,
      themeOverride,
      workers,
      onProgress,
    });
    chromeCaptureMs = Date.now() - tChrome;

    for (const cap of capturedMap.values()) {
      capturedChromeFrames += cap.capturedFrames;
      skippedHoldFrames += cap.skippedFrames;
    }

    // Stage 2: Hardware FFmpeg compositing (2-way parallel for FFmpeg slices; sequential for any HyperFrames fallback)
    const tFfmpeg = Date.now();
    const schedule = buildCameraSchedule(timeline);
    const filmSuffix = buildFilmTextureSuffix(timeline);

    const compositeSlice = async (slice: RenderPlanSlice): Promise<void> => {
      const targetTs = sliceCachePath(slice);
      const tmpTs = path.join(workDir, `out-${slice.sliceHash}-${slice.index}.ts`);
      const tvNorm = 'scale=in_range=auto:out_range=tv,format=yuv420p';

      if (slice.mode === 'hyperframes-fallback') {
        fallbackSlices += 1;
        const rawFallback = path.join(workDir, `hf-raw-${slice.index}.mp4`);
        const hfArgs = [
          'render',
          distDir,
          '--start',
          slice.startSec.toFixed(4),
          '--end',
          slice.endSec.toFixed(4),
          '--fps',
          String(fps),
          '--workers',
          '1',
          '--output',
          rawFallback,
        ];
        const vars: Record<string, string> = {};
        if (themeOverride) vars.theme = themeOverride;
        if (fullConform) vars.conform = 'full';
        if (Object.keys(vars).length > 0) {
          hfArgs.push('--variables', JSON.stringify(vars));
        }
        onProgress?.(
          `  ↳ 段 #${slice.index + 1} (${slice.startSec.toFixed(2)}s–${slice.endSec.toFixed(2)}s) 走 HyperFrames 精准兜底（${slice.reason}）`,
        );
        runSubprocessOrThrow(hyperframesBin, hfArgs, studioRoot, `fallback-slice-${slice.index}`);
        await runFfmpegAsync(
          [
            '-i',
            rawFallback,
            '-vf',
            `scale=${timeline.width}:${timeline.height}:flags=lanczos:in_range=auto:out_range=tv,fps=${fps},setsar=1,format=yuv420p`,
            '-an',
            '-r',
            String(fps),
            '-frames:v',
            String(slice.frameCount),
            ...encoderArgs,
            '-f',
            'mpegts',
            tmpTs,
          ],
          `normalize-fallback-${slice.index}`,
        );
      } else if (slice.mode === 'chrome-opaque') {
        const cap = capturedMap.get(slice.index);
        if (!cap) throw new Error(`缺少 chrome-opaque 抓帧数据：slice #${slice.index}`);
        await runFfmpegAsync(
          [
            '-f',
            'concat',
            '-safe',
            '0',
            '-i',
            cap.ffconcatPath,
            '-vf',
            `fps=${fps},setpts=PTS-STARTPTS${filmSuffix},${tvNorm}`,
            '-an',
            '-r',
            String(fps),
            '-frames:v',
            String(slice.frameCount),
            ...encoderArgs,
            '-f',
            'mpegts',
            tmpTs,
          ],
          `chrome-opaque-${slice.index}`,
        );
      } else {
        const cap = capturedMap.get(slice.index);
        const readDur = (slice.durationSec + 0.5).toFixed(4);
        const aRollSeekArgs = ['-ss', slice.startSec.toFixed(6), '-t', readDur, '-i', aRollAbs];

        const buildFastBlurChain = (
          inLbl: string,
          outLbl: string,
          blurPx: number,
          dimAlpha = 0,
          kenBurns = false,
        ): string =>
          buildFastBlurFilterChain({
            inLabel: inLbl,
            outLabel: outLbl,
            width: timeline.width,
            height: timeline.height,
            fps,
            durationSec: slice.durationSec,
            blurPx,
            dimAlpha,
            kenBurns,
          });

        let baseFilter = '';
        if (slice.aRollBackdrop && !slice.aRollVisible) {
          baseFilter =
            `[0:v]setpts=PTS-STARTPTS,fps=${fps},scale=${timeline.width}:${timeline.height}:force_original_aspect_ratio=increase,crop=${timeline.width}:${timeline.height}[ar_src];` +
            buildFastBlurChain(
              'ar_src',
              'cam',
              slice.aRollBackdrop.blurPx,
              slice.aRollBackdrop.dimOpacity,
              slice.aRollBackdrop.kenBurns,
            );
        } else {
          const analysis = analyzeCameraSlice({
            schedule,
            focus: timeline.aRoll.speakerFocus,
            stageW: timeline.width,
            stageH: timeline.height,
            srcW: aRollMeta.width,
            srcH: aRollMeta.height,
            startSec: slice.startSec,
            endSec: slice.endSec,
            fps,
          });

          if (slice.aRollBackdrop && slice.aRollVisible) {
            const p = analysis.startPlacement;
            const dw = p.dstRect.w;
            const dh = p.dstRect.h;
            const dx = p.dstRect.x;
            const dy = p.dstRect.y;
            const rad = Math.max(0, Math.min(p.boxPx.radiusPx, dw * 0.5, dh * 0.5));
            const blurPart = buildFastBlurChain(
              'ar_bg_src',
              '__pip_bg',
              slice.aRollBackdrop.blurPx,
              slice.aRollBackdrop.dimOpacity,
              slice.aRollBackdrop.kenBurns,
            );
            const fgStageFilter = analysis.isStatic
              ? `[ar_fg_src]crop=${Math.max(2, Math.round(p.srcCrop.w))}:${Math.max(2, Math.round(p.srcCrop.h))}:${Math.max(0, Math.round(p.srcCrop.x))}:${Math.max(0, Math.round(p.srcCrop.y))}:exact=1,scale=${dw}:${dh}:flags=lanczos,setsar=1[__fg_raw]`
              : `${buildFFmpegARollCameraFilter({
                  inLabel: 'ar_fg_src',
                  outLabel: '__fg_stage',
                  analysis,
                  stageW: timeline.width,
                  stageH: timeline.height,
                  fps,
                  durSec: slice.durationSec,
                })};[__fg_stage]crop=${dw}:${dh}:${dx}:${dy}:exact=1,setsar=1[__fg_raw]`;
            if (rad > 2) {
              const halfW = (dw / 2).toFixed(2);
              const halfH = (dh / 2).toFixed(2);
              const innerW = Math.max(0, dw / 2 - rad).toFixed(2);
              const innerH = Math.max(0, dh / 2 - rad).toFixed(2);
              const rStr = rad.toFixed(2);
              const maskExpr = `clip((${rStr}-hypot(max(0,abs(X-${halfW})-${innerW}),max(0,abs(Y-${halfH})-${innerH})))*255,0,255)`;
              baseFilter =
                `[0:v]setpts=PTS-STARTPTS,fps=${fps},split=2[ar_bg_raw][ar_fg_src];` +
                `[ar_bg_raw]scale=${timeline.width}:${timeline.height}:force_original_aspect_ratio=increase,crop=${timeline.width}:${timeline.height}[ar_bg_src];` +
                `${blurPart};` +
                `${fgStageFilter};` +
                `[__fg_raw]format=rgba[__fg_rgb];` +
                `color=c=black:s=${dw}x${dh}:r=${fps}:d=${(1 / fps).toFixed(6)},format=gray,geq=lum='${maskExpr}',loop=-1:size=1:start=0[__fg_mask];` +
                `[__fg_rgb][__fg_mask]alphamerge[__fg_cut];` +
                `[__pip_bg][__fg_cut]overlay=x=${dx}:y=${dy}:shortest=1[cam]`;
            } else {
              baseFilter =
                `[0:v]setpts=PTS-STARTPTS,fps=${fps},split=2[ar_bg_raw][ar_fg_src];` +
                `[ar_bg_raw]scale=${timeline.width}:${timeline.height}:force_original_aspect_ratio=increase,crop=${timeline.width}:${timeline.height}[ar_bg_src];` +
                `${blurPart};` +
                `${fgStageFilter};` +
                `[__pip_bg][__fg_raw]overlay=x=${dx}:y=${dy}:shortest=1[cam]`;
            }
          } else {
            const camFilter = buildFFmpegARollCameraFilter({
              inLabel: 'ar_src',
              outLabel: slice.stageDimBlurPx ? '__cam_sharp' : 'cam',
              analysis,
              stageW: timeline.width,
              stageH: timeline.height,
              fps,
              durSec: slice.durationSec,
            });
            const blurPart = slice.stageDimBlurPx
              ? `;${buildFastBlurChain('__cam_sharp', 'cam', slice.stageDimBlurPx, 0)}`
              : '';
            baseFilter = `[0:v]setpts=PTS-STARTPTS,fps=${fps}[ar_src];${camFilter}${blurPart}`;
          }
        }

        if (!cap) {
          const filterComplex = `${baseFilter};[cam]null${filmSuffix},${tvNorm}[vout]`;
          await runFfmpegAsync(
            [
              ...aRollSeekArgs,
              '-filter_complex',
              filterComplex,
              '-map',
              '[vout]',
              '-an',
              '-r',
              String(fps),
              '-frames:v',
              String(slice.frameCount),
              ...encoderArgs,
              '-f',
              'mpegts',
              tmpTs,
            ],
            `ffmpeg-direct-${slice.index}`,
          );
        } else {
          const filterComplex =
            `${baseFilter};` +
            `[1:v]fps=${fps},setpts=PTS-STARTPTS[ov];` +
            `[cam][ov]overlay=x=${cap.roiX}:y=${cap.roiY}:eof_action=repeat:shortest=0${filmSuffix},${tvNorm}[vout]`;
          await runFfmpegAsync(
            [
              ...aRollSeekArgs,
              '-f',
              'concat',
              '-safe',
              '0',
              '-i',
              cap.ffconcatPath,
              '-filter_complex',
              filterComplex,
              '-map',
              '[vout]',
              '-an',
              '-r',
              String(fps),
              '-frames:v',
              String(slice.frameCount),
              ...encoderArgs,
              '-f',
              'mpegts',
              tmpTs,
            ],
            `hybrid-composite-${slice.index}`,
          );
        }
      }

      if (!fs.existsSync(tmpTs) || fs.statSync(tmpTs).size < 512) {
        throw new Error(`切片 #${slice.index} 输出异常：${tmpTs}`);
      }
      fs.copyFileSync(tmpTs, `${targetTs}.tmp`);
      fs.renameSync(`${targetTs}.tmp`, targetTs);
      fs.rmSync(tmpTs, { force: true });
    };

    const ffSlices = missedSlices.filter((s) => s.mode !== 'hyperframes-fallback');
    const fbSlices = missedSlices.filter((s) => s.mode === 'hyperframes-fallback');
    const ffQueue = [...ffSlices];
    const ffConcurrency =
      ffQueue.length === 0
        ? 0
        : Math.max(
            1,
            Math.min(
              typeof workers === 'number' && Number.isFinite(workers) && workers >= 1
                ? Math.floor(workers)
                : 2,
              2,
              ffQueue.length,
            ),
          );
    await Promise.all(
      Array.from({ length: ffConcurrency }, async () => {
        while (ffQueue.length > 0) {
          const next = ffQueue.shift()!;
          await compositeSlice(next);
        }
      }),
    );
    for (const fb of fbSlices) {
      await compositeSlice(fb);
    }
    ffmpegCompositeMs = Date.now() - tFfmpeg;

    // Stage 3: Lossless `-c:v copy` concat + single continuous A-roll audio mux (zero audio splices!)
    const tStitch = Date.now();
    const stitchListPath = path.join(workDir, 'stitch.ffconcat');
    const esc = (p: string) => p.replace(/'/g, "'\\''");
    const stitchLines = plan.slices.map((s) => `file '${esc(sliceCachePath(s))}'`);
    fs.writeFileSync(stitchListPath, stitchLines.join('\n') + '\n', 'utf8');

    const tmpFinal = `${outputFile}.stitch.tmp.mp4`;
    if (aRollMeta.hasAudio) {
      runFfmpegOrThrow(
        [
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          stitchListPath,
          '-i',
          aRollAbs,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-shortest',
          '-movflags',
          '+faststart',
          tmpFinal,
        ],
        'final-stitch-mux',
      );
    } else {
      runFfmpegOrThrow(
        [
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          stitchListPath,
          '-map',
          '0:v:0',
          '-c:v',
          'copy',
          '-an',
          '-movflags',
          '+faststart',
          tmpFinal,
        ],
        'final-stitch-video-only',
      );
    }
    fs.renameSync(tmpFinal, outputFile);
    stitchMs = Date.now() - tStitch;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }

  return {
    outputFile,
    plan,
    encoder,
    cacheHits,
    cacheMisses: missedSlices.length,
    totalFrames: plan.totalFrames,
    capturedChromeFrames,
    skippedHoldFrames,
    fallbackSlices,
    elapsedMs: Date.now() - tStart,
    chromeCaptureMs,
    ffmpegCompositeMs,
    stitchMs,
  };
}
