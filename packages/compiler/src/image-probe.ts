import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  CANVAS_DIMENSIONS,
  STAGING_GEOMETRY,
  type Storyboard,
} from '@studio/schema';

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface MediaPushWarning {
  segmentId: string;
  mediaSrc: string;
  srcWidth: number;
  srcHeight: number;
  displayWidth: number;
  requestedScale: number;
  maxPush: number;
  message: string;
}

/**
 * Pure-Node zero-dependency binary header reader for PNG, JPEG, GIF, and WebP.
 * Falls back to `ffprobe` only for uncommon formats.
 */
export function probeImageDimensions(filePath: string): ImageDimensions | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(65536);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    if (bytesRead < 16) return null;

    // PNG: 8-byte signature + IHDR width/height at offsets 16..24
    if (
      bytesRead >= 24 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }

    // GIF: "GIF87a" / "GIF89a"
    if (
      bytesRead >= 10 &&
      buf[0] === 0x47 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46
    ) {
      const width = buf.readUInt16LE(6);
      const height = buf.readUInt16LE(8);
      if (width > 0 && height > 0) return { width, height };
    }

    // WebP: RIFF....WEBP (VP8, VP8L, VP8X)
    if (
      bytesRead >= 30 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    ) {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8X' && bytesRead >= 30) {
        const width = 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16));
        const height = 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16));
        if (width > 0 && height > 0) return { width, height };
      } else if (chunk === 'VP8 ' && bytesRead >= 30) {
        const width = buf.readUInt16LE(26) & 0x3fff;
        const height = buf.readUInt16LE(28) & 0x3fff;
        if (width > 0 && height > 0) return { width, height };
      } else if (chunk === 'VP8L' && bytesRead >= 25) {
        const bits = buf.readUInt32LE(21);
        const width = (bits & 0x3fff) + 1;
        const height = ((bits >> 14) & 0x3fff) + 1;
        if (width > 0 && height > 0) return { width, height };
      }
    }

    // JPEG: scan SOF0..SOF3 markers
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < bytesRead) {
        if (buf[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        while (offset < bytesRead && buf[offset] === 0xff) offset += 1;
        if (offset >= bytesRead) break;
        const marker = buf[offset]!;
        offset += 1;
        if (marker === 0xd9 || marker === 0xda) break;
        if (offset + 2 > bytesRead) break;
        const segLen = buf.readUInt16BE(offset);
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          if (offset + 7 <= bytesRead) {
            const height = buf.readUInt16BE(offset + 3);
            const width = buf.readUInt16BE(offset + 5);
            if (width > 0 && height > 0) return { width, height };
          }
          break;
        }
        if (segLen < 2) break;
        offset += segLen;
      }
    }
  } catch {
    // Fall through to ffprobe fallback
  }

  try {
    const raw = execFileSync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_streams', filePath],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const parsed = JSON.parse(raw) as { streams?: Array<{ width?: number; height?: number }> };
    const st = parsed.streams?.[0];
    if (st && Number(st.width) > 0 && Number(st.height) > 0) {
      return { width: Number(st.width), height: Number(st.height) };
    }
  } catch {
    // Ignore when ffprobe unavailable or synthetic stub file
  }
  return null;
}

/**
 * Computes maximum safe zoom ratio (`srcWidth / displayWidth`) without upscaling blur.
 */
export function computeMaxPush(srcWidth: number, displayWidth: number): number {
  if (srcWidth <= 0 || displayWidth <= 0) return 0;
  return Number((srcWidth / displayWidth).toFixed(2));
}

function resolveMediaSlotDisplayWidth(
  aspectRatio: Storyboard['aspectRatio'],
  layout: Storyboard['segments'][number]['speakerLayout'],
  slotPlacement?: Storyboard['segments'][number]['bRoll']['slotPlacement'],
): number {
  const canvasW = CANVAS_DIMENSIONS[aspectRatio].width;
  if (slotPlacement === 'fullscreen') return canvasW;
  if (slotPlacement === 'overlay-left' || slotPlacement === 'overlay-right') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.82 : 0.42));
  }
  if (slotPlacement === 'overlay-bottom') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.86 : 0.58));
  }
  if (slotPlacement === 'overlay-top') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.82 : 0.64));
  }
  const geom = STAGING_GEOMETRY[aspectRatio][layout];
  const slotW = geom.brollSlot?.w ?? 88;
  return Math.round(canvasW * (slotW / 100));
}

/**
 * Audits every `media-frame` segment in a storyboard to warn early when a screenshot's
 * native pixel width is smaller than `displayWidth * requestedScale` (blur risk).
 */
export function auditMediaFrameMaxPush(
  projectDir: string,
  storyboard: Storyboard,
): MediaPushWarning[] {
  const warnings: MediaPushWarning[] = [];

  for (const seg of storyboard.segments) {
    if (seg.bRoll.mode !== 'media-frame') continue;
    const props = seg.bRoll.props ?? {};
    const mediaSrc =
      typeof props.mediaSrc === 'string'
        ? props.mediaSrc
        : typeof props.imageSrc === 'string'
          ? props.imageSrc
          : '';

    const rawDisplayW = resolveMediaSlotDisplayWidth(
      storyboard.aspectRatio,
      seg.speakerLayout,
      seg.bRoll.slotPlacement,
    );

    const galleryObj = props.gallery as { items?: Array<{ src?: unknown }> } | undefined;
    if (galleryObj && Array.isArray(galleryObj.items) && galleryObj.items.length > 0) {
      const galleryDisplayW = Math.round(rawDisplayW * 0.54);
      const galleryScale = 1.24;
      for (const item of galleryObj.items) {
        if (!item || typeof item.src !== 'string' || !item.src.trim()) continue;
        const gAbs = path.isAbsolute(item.src) ? item.src : path.resolve(projectDir, item.src);
        const gDims = probeImageDimensions(gAbs);
        if (!gDims) continue;
        const gMaxPush = computeMaxPush(gDims.width, galleryDisplayW);
        if (galleryScale > gMaxPush * 1.12) {
          warnings.push({
            segmentId: seg.id,
            mediaSrc: item.src,
            srcWidth: gDims.width,
            srcHeight: gDims.height,
            displayWidth: galleryDisplayW,
            requestedScale: galleryScale,
            maxPush: gMaxPush,
            message:
              `⚠️ ${seg.id} 画廊截图 \`${item.src}\` 源宽仅 ${gDims.width}px（聚焦显示宽 ~${galleryDisplayW}px，` +
              `maxPush=${gMaxPush}x），放大至 ${galleryScale}x 易发糊；建议替换更高清原图`,
          });
        }
      }
      if (!mediaSrc) continue;
    }

    if (!mediaSrc) continue;

    const absPath = path.isAbsolute(mediaSrc)
      ? mediaSrc
      : path.resolve(projectDir, mediaSrc);
    const dims = probeImageDimensions(absPath);
    if (!dims) continue;

    const stops = Array.isArray(props.stops) ? props.stops : [];
    // Spotlight viewport uses 96% * 92% ≈ 88% of slot width; classic frame uses ~95%
    const effectiveDisplayW = Math.round(rawDisplayW * (stops.length > 0 ? 0.88 : 0.95));

    let requestedScale = props.kenBurns === false ? 1.0 : 1.05;
    if (stops.length > 0) {
      requestedScale = 1.0;
      for (const st of stops) {
        if (st && typeof st === 'object') {
          const sVal = Number((st as Record<string, unknown>).scale ?? 1.85);
          if (Number.isFinite(sVal) && sVal > requestedScale) {
            requestedScale = sVal;
          }
        }
      }
      requestedScale = Number((requestedScale + 0.06).toFixed(2)); // account for gentle hold drift
    }

    const maxPush = computeMaxPush(dims.width, effectiveDisplayW);
    // Allow small 12% browser subpixel tolerance before warning
    if (requestedScale > maxPush * 1.12) {
      warnings.push({
        segmentId: seg.id,
        mediaSrc,
        srcWidth: dims.width,
        srcHeight: dims.height,
        displayWidth: effectiveDisplayW,
        requestedScale,
        maxPush,
        message:
          `⚠️ ${seg.id} 截图 \`${mediaSrc}\` 源宽仅 ${dims.width}px（当前槽位显示宽 ~${effectiveDisplayW}px，` +
          `清晰推近上限 maxPush=${maxPush}x），但配置推近到 ${requestedScale}x 易发糊；建议替换更宽原图或降低推近倍数`,
      });
    }
  }

  return warnings;
}
