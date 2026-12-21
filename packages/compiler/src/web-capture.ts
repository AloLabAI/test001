/**
 * Clean-room MIT Web Evidence Capture (2x DPR full-page screenshot + DOM-measured targets.json):
 * - Auto-scrolls lazy-loaded images, waits for webfonts, converts fixed/sticky elements to static
 * - Measures visible DOM bounding boxes (filtering 0x0 hidden nav clones) in the same session
 * - Emits ready-to-paste percentage coordinates for `media-frame` `stops` and `scrollTour`
 * - Uses existing `puppeteer-core` (Apache 2.0) with auto-detected local Chromium/Chrome (zero new deps)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface MeasuredDomTarget {
  selector: string;
  missing?: boolean;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  textSnippet?: string;
}

export interface MediaFrameStopSuggestion {
  selector: string;
  x: number;
  y: number;
  w: number;
  h: number;
  centerYPct: number;
  label: string;
}

export interface WebCaptureTargetsFile {
  url: string;
  slug: string;
  capturedAt: string;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  pageWidthCss: number;
  pageHeightCss: number;
  imageWidthPx: number;
  imageHeightPx: number;
  imageRelPath: string;
  targets: MeasuredDomTarget[];
  mediaFrameStops: MediaFrameStopSuggestion[];
}

export interface WebCaptureOptions {
  projectDir: string;
  url: string;
  slug: string;
  selectors?: string[];
  viewportWidth?: number;
  viewportHeight?: number;
  dpr?: number;
  browserPath?: string;
  timeoutMs?: number;
}

export interface WebCaptureResult {
  imagePath: string;
  targetsPath: string;
  sourcesPath: string;
  meta: WebCaptureTargetsFile;
}

function clampPct(v: number): number {
  return Number(Math.max(0, Math.min(100, v)).toFixed(2));
}

/**
 * Pure converter: translates DOM CSS pixel bounding boxes into normalized percentage
 * boxes (0..100) directly consumable by `media-frame` `props.stops` & `props.scrollTour`.
 */
export function computeMediaFrameStopsFromTargets(
  targets: MeasuredDomTarget[],
  pageWidthCss: number,
  pageHeightCss: number,
): MediaFrameStopSuggestion[] {
  const safeW = Math.max(1, pageWidthCss);
  const safeH = Math.max(1, pageHeightCss);
  const stops: MediaFrameStopSuggestion[] = [];

  for (const t of targets) {
    if (t.missing || t.x === undefined || t.y === undefined || !t.w || !t.h) continue;
    const x = clampPct((t.x / safeW) * 100);
    const y = clampPct((t.y / safeH) * 100);
    const w = clampPct((t.w / safeW) * 100);
    const h = clampPct((t.h / safeH) * 100);
    const centerYPct = clampPct(((t.y + t.h * 0.5) / safeH) * 100);
    const cleanLabel = (t.textSnippet ?? t.selector).replace(/\s+/g, ' ').trim().slice(0, 36);
    stops.push({
      selector: t.selector,
      x,
      y,
      w,
      h,
      centerYPct,
      label: cleanLabel || t.selector,
    });
  }
  return stops;
}

/**
 * Browser-side cleanup script (passed as string to avoid transpiler helper injection):
 * triggers lazy-loaded images, waits for webfonts, and converts fixed/sticky bars to static.
 */
export function buildPageCleanupScript(): string {
  return `(async () => {
    const step = Math.max(400, window.innerHeight || 800);
    const maxScroll = Math.min(document.documentElement.scrollHeight || 0, 24000);
    for (let y = 0; y < maxScroll; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
    }
    window.scrollTo(0, 0);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    for (const el of document.querySelectorAll('*')) {
      const style = window.getComputedStyle(el);
      if (style.position === 'fixed' || style.position === 'sticky') {
        el.style.position = 'static';
      }
    }
    return {
      pageWidthCss: Math.max(document.documentElement.scrollWidth || 0, window.innerWidth || 1280),
      pageHeightCss: Math.max(document.documentElement.scrollHeight || 0, window.innerHeight || 800),
    };
  })()`;
}

/**
 * Browser-side DOM measurement script: picks the first visible (w > 0 && h > 0) match per selector.
 */
export function buildSelectorMeasureScript(selectors: string[]): string {
  return `((sels) => sels.map((sel) => {
    const nodes = Array.from(document.querySelectorAll(sel));
    const hit = nodes.find((node) => {
      const r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!hit) return { selector: sel, missing: true };
    const r = hit.getBoundingClientRect();
    const txt = (hit.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60);
    return {
      selector: sel,
      x: Number((r.x + window.scrollX).toFixed(2)),
      y: Number((r.y + window.scrollY).toFixed(2)),
      w: Number(r.width.toFixed(2)),
      h: Number(r.height.toFixed(2)),
      textSnippet: txt,
    };
  }))(${JSON.stringify(selectors)})`;
}

function findExecutableRecursive(dir: string, maxDepth = 4): string | null {
  if (maxDepth < 0 || !fs.existsSync(dir)) return null;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (
      e.isFile() &&
      (e.name === 'chrome-headless-shell' ||
        e.name === 'Google Chrome for Testing' ||
        e.name === 'Chromium' ||
        e.name === 'chrome')
    ) {
      return full;
    }
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      const found = findExecutableRecursive(path.join(dir, e.name), maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Resolves a locally installed Chromium/Chrome binary without downloading external files.
 */
export function resolveLocalBrowserExecutable(explicitPath?: string): string | null {
  const candidates = [
    explicitPath,
    process.env.STUDIO_BROWSER_PATH,
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter((p): p is string => Boolean(p && p.trim()));

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  const home = os.homedir();
  const cacheRoots = [
    path.join(home, '.cache', 'puppeteer'),
    path.join(home, '.cache', 'hyperframes'),
    path.join(home, 'Library', 'Caches', 'ms-playwright'),
  ];
  for (const root of cacheRoots) {
    const found = findExecutableRecursive(root, 5);
    if (found) return found;
  }

  return null;
}

/**
 * Appends web evidence provenance into `projects/<id>/sources.md` for auditability.
 */
export function recordWebCaptureSource(projectDir: string, meta: WebCaptureTargetsFile): string {
  const sourcesPath = path.join(projectDir, 'sources.md');
  const header =
    '# 素材与实证来源登记表（Sources Ledger）\n\n' +
    '| Slug | 类型 | 原始 URL | 本地路径 | 分辨率 | 采集时间 |\n' +
    '| :--- | :--- | :--- | :--- | :--- | :--- |\n';
  const row = `| \`${meta.slug}\` | 网页 2×长图 | ${meta.url} | \`${meta.imageRelPath}\` | ${meta.imageWidthPx}×${meta.imageHeightPx} | ${meta.capturedAt} |\n`;

  if (!fs.existsSync(sourcesPath)) {
    fs.writeFileSync(sourcesPath, header + row, 'utf8');
  } else {
    const existing = fs.readFileSync(sourcesPath, 'utf8');
    fs.writeFileSync(sourcesPath, existing.endsWith('\n') ? existing + row : `${existing}\n${row}`, 'utf8');
  }
  return sourcesPath;
}

/**
 * Captures a crisp 2x DPR full-page screenshot + DOM-measured `targets.json`
 * into `projects/<projectId>/assets/pages/<slug>/`.
 */
export async function captureWebPageEvidence(options: WebCaptureOptions): Promise<WebCaptureResult> {
  const slug = options.slug.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  if (!slug) {
    throw new Error('capture-page 需要有效的 --slug（短英文/数字标识）');
  }
  const viewportWidth = options.viewportWidth ?? 1280;
  const viewportHeight = options.viewportHeight ?? 800;
  const dpr = options.dpr ?? 2;
  const selectors = (options.selectors ?? []).map((s) => s.trim()).filter(Boolean);
  const timeoutMs = options.timeoutMs ?? 25000;

  const executablePath = resolveLocalBrowserExecutable(options.browserPath);
  if (!executablePath) {
    throw new Error(
      '未找到本机 Chrome / Chromium 可执行文件。请安装 Chrome，或通过 --browser / STUDIO_BROWSER_PATH 指定浏览器路径。',
    );
  }

  const puppeteer = await import('puppeteer-core');
  const outDir = path.join(options.projectDir, 'assets', 'pages', slug);
  fs.mkdirSync(outDir, { recursive: true });
  const imagePath = path.join(outDir, 'page.png');
  const targetsPath = path.join(outDir, 'targets.json');

  const browser = await puppeteer.default.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const page = await browser.newPage();
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' });
    await page.setViewport({
      width: viewportWidth,
      height: viewportHeight,
      deviceScaleFactor: dpr,
    });

    await page.goto(options.url, { waitUntil: 'load', timeout: timeoutMs });
    await page
      .waitForNetworkIdle({ idleTime: 500, timeout: Math.min(10000, timeoutMs) })
      .catch(() => {});

    const dims = (await page.evaluate(buildPageCleanupScript())) as {
      pageWidthCss: number;
      pageHeightCss: number;
    };

    const targets: MeasuredDomTarget[] =
      selectors.length > 0
        ? ((await page.evaluate(buildSelectorMeasureScript(selectors))) as MeasuredDomTarget[])
        : [];

    await page.screenshot({ path: imagePath, fullPage: true });

    const pageWidthCss = Math.max(viewportWidth, Math.round(dims?.pageWidthCss || viewportWidth));
    const pageHeightCss = Math.max(viewportHeight, Math.round(dims?.pageHeightCss || viewportHeight));
    const mediaFrameStops = computeMediaFrameStopsFromTargets(targets, pageWidthCss, pageHeightCss);

    const meta: WebCaptureTargetsFile = {
      url: options.url,
      slug,
      capturedAt: new Date().toISOString(),
      viewportWidth,
      viewportHeight,
      dpr,
      pageWidthCss,
      pageHeightCss,
      imageWidthPx: Math.round(pageWidthCss * dpr),
      imageHeightPx: Math.round(pageHeightCss * dpr),
      imageRelPath: `assets/pages/${slug}/page.png`,
      targets,
      mediaFrameStops,
    };

    fs.writeFileSync(targetsPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
    const sourcesPath = recordWebCaptureSource(options.projectDir, meta);

    return { imagePath, targetsPath, sourcesPath, meta };
  } finally {
    await browser.close();
  }
}
