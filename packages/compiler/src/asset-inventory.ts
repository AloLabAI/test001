/**
 * Project Visual Asset Inventory Scanner (clean-room MIT).
 * Probes real media files under `<projectDir>/assets/` (excluding A-roll & subtitles)
 * so the semantic director recommender can activate matching `media-frame` sub-modes
 * (`echoBlur` for vertical images on 16:9, `dualCompare` / `liveBento` / `spatialWall` for B-roll videos,
 * `scrollTour` / `stops (cutout)` for captured web pages, `gallery` / `contactSheet` for multi-image sets).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectConfig } from '@studio/schema';
import { probeImageDimensions } from './image-probe.ts';

export interface ProjectAssetFile {
  relPath: string;
  kind: 'image' | 'video' | 'svg' | 'web-capture';
  width?: number;
  height?: number;
  orientation?: 'landscape' | 'portrait' | 'square';
  slug?: string;
  stopCount?: number;
}

export interface ProjectAssetInventory {
  images: ProjectAssetFile[];
  portraitImages: ProjectAssetFile[];
  landscapeImages: ProjectAssetFile[];
  videos: ProjectAssetFile[];
  webCaptures: ProjectAssetFile[];
  hasLogosOrIcons: boolean;
  hasMascot: boolean;
  totalVisualAssets: number;
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v', '.mkv']);
const IGNORED_DIRS = new Set(['audio', 'bgm', 'sfx', '.proxy-cache']);

function classifyOrientation(w: number, h: number): 'landscape' | 'portrait' | 'square' {
  if (h > w * 1.08) return 'portrait';
  if (w > h * 1.08) return 'landscape';
  return 'square';
}

/**
 * Scans `<projectDir>/assets/` using pure-Node binary header probes (no ffmpeg spawn for PNG/JPG/WebP/GIF).
 * Safe on missing or empty directories.
 */
export function scanProjectAssets(
  projectDir?: string | null,
  project?: ProjectConfig | null,
): ProjectAssetInventory {
  const images: ProjectAssetFile[] = [];
  const portraitImages: ProjectAssetFile[] = [];
  const landscapeImages: ProjectAssetFile[] = [];
  const videos: ProjectAssetFile[] = [];
  const webCaptures: ProjectAssetFile[] = [];
  let hasLogosOrIcons = false;
  const hasMascot = Boolean(project?.mascotAsset);

  if (!projectDir) {
    return {
      images,
      portraitImages,
      landscapeImages,
      videos,
      webCaptures,
      hasLogosOrIcons,
      hasMascot,
      totalVisualAssets: 0,
    };
  }

  const assetsRoot = path.join(projectDir, 'assets');
  if (!fs.existsSync(assetsRoot)) {
    return {
      images,
      portraitImages,
      landscapeImages,
      videos,
      webCaptures,
      hasLogosOrIcons,
      hasMascot,
      totalVisualAssets: 0,
    };
  }

  const capturedPageDirs = new Set<string>();
  const pagesRoot = path.join(assetsRoot, 'pages');
  if (fs.existsSync(pagesRoot)) {
    for (const entry of fs.readdirSync(pagesRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const slug = entry.name;
      const slugDir = path.join(pagesRoot, slug);
      const targetsPath = path.join(slugDir, 'targets.json');
      const pagePng = path.join(slugDir, 'page.png');
      const scrollMp4 = path.join(slugDir, 'scroll.mp4');
      if (!fs.existsSync(pagePng) && !fs.existsSync(targetsPath) && !fs.existsSync(scrollMp4)) {
        continue;
      }
      capturedPageDirs.add(path.resolve(slugDir));
      let stopCount = 0;
      if (fs.existsSync(targetsPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(targetsPath, 'utf8')) as {
            mediaFrameStops?: unknown[];
            targets?: unknown[];
          };
          if (Array.isArray(parsed.mediaFrameStops)) stopCount = parsed.mediaFrameStops.length;
          else if (Array.isArray(parsed.targets)) stopCount = parsed.targets.length;
        } catch {
          // ignore malformed targets.json
        }
      }
      const dims = fs.existsSync(pagePng) ? probeImageDimensions(pagePng) : null;
      webCaptures.push({
        relPath: fs.existsSync(pagePng)
          ? `assets/pages/${slug}/page.png`
          : `assets/pages/${slug}/scroll.mp4`,
        kind: 'web-capture',
        slug,
        stopCount,
        ...(dims ? { width: dims.width, height: dims.height, orientation: classifyOrientation(dims.width, dims.height) } : {}),
      });
      if (fs.existsSync(scrollMp4)) {
        videos.push({
          relPath: `assets/pages/${slug}/scroll.mp4`,
          kind: 'video',
          slug,
        });
      }
    }
  }

  const walk = (dir: string, relPrefix: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const abs = path.join(dir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name.toLowerCase())) continue;
        if (capturedPageDirs.has(path.resolve(abs))) continue;
        if (entry.name === 'logos' || entry.name === 'icons') {
          hasLogosOrIcons = true;
          continue;
        }
        walk(abs, rel);
        continue;
      }

      // Skip A-roll master, matte, subtitles, words JSON, and mascot
      if (relPrefix === '' && /^a-roll(?:-matte)?\./i.test(entry.name)) continue;
      if (project?.mascotAsset && (rel === project.mascotAsset || `assets/${rel}` === project.mascotAsset)) {
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (ext === '.svg' || ext === '.ico') {
        hasLogosOrIcons = true;
        continue;
      }
      if (IMAGE_EXTS.has(ext)) {
        const dims = probeImageDimensions(abs);
        const orientation = dims ? classifyOrientation(dims.width, dims.height) : undefined;
        const item: ProjectAssetFile = {
          relPath: `assets/${rel}`,
          kind: 'image',
          ...(dims ? { width: dims.width, height: dims.height } : {}),
          ...(orientation ? { orientation } : {}),
        };
        images.push(item);
        if (orientation === 'portrait') portraitImages.push(item);
        else if (orientation === 'landscape') landscapeImages.push(item);
      } else if (VIDEO_EXTS.has(ext)) {
        videos.push({
          relPath: `assets/${rel}`,
          kind: 'video',
        });
      }
    }
  };

  walk(assetsRoot, '');

  const totalVisualAssets = images.length + videos.length + webCaptures.length;
  return {
    images,
    portraitImages,
    landscapeImages,
    videos,
    webCaptures,
    hasLogosOrIcons,
    hasMascot,
    totalVisualAssets,
  };
}
