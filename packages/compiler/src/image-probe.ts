import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  CANVAS_DIMENSIONS,
  STAGING_GEOMETRY,
  type Storyboard,
} from '@studio/schema';
import { extractClipMediaRefs } from './media-slots.ts';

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
  if (slotPlacement === 'window-left' || slotPlacement === 'window-right') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.88 : 0.53));
  }
  if (slotPlacement === 'column-left' || slotPlacement === 'column-right') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.88 : 0.34));
  }
  if (slotPlacement === 'overlay-bottom') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.86 : 0.58));
  }
  if (slotPlacement === 'overlay-bottom-center') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.82 : 0.6));
  }
  if (slotPlacement === 'overlay-center') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.82 : 0.8));
  }
  if (slotPlacement === 'overlay-top') {
    return Math.round(canvasW * (aspectRatio === '9:16' ? 0.82 : 0.64));
  }
  const geom = STAGING_GEOMETRY[aspectRatio][layout];
  const slotW = geom.brollSlot?.w ?? 88;
  return Math.round(canvasW * (slotW / 100));
}

/**
 * Audits `media-stage`, `media-crash-zoom`, and `media-grid-hero` segments in a storyboard
 * to warn early when a screenshot's native pixel width is smaller than `displayWidth * requestedScale`.
 */
export function auditMediaMaxPush(
  projectDir: string,
  storyboard: Storyboard,
): MediaPushWarning[] {
  const warnings: MediaPushWarning[] = [];

  for (const seg of storyboard.segments) {
    const compId = seg.bRoll.componentId;
    if (compId !== 'media-stage' && compId !== 'media-crash-zoom' && compId !== 'media-grid-hero') {
      continue;
    }
    const props = (seg.bRoll.props ?? {}) as Record<string, unknown>;
    const rawDisplayW = resolveMediaSlotDisplayWidth(
      storyboard.aspectRatio,
      seg.speakerLayout,
      seg.bRoll.slotPlacement,
    );

    if (compId === 'media-grid-hero') {
      const heroDisplayW = Math.round(rawDisplayW * 0.64);
      const refs = extractClipMediaRefs(compId, props);
      for (const ref of refs) {
        const abs = path.isAbsolute(ref.src) ? ref.src : path.resolve(projectDir, ref.src);
        const dims = probeImageDimensions(abs);
        if (!dims) continue;
        const maxPush = computeMaxPush(dims.width, heroDisplayW);
        if (1.0 > maxPush * 1.12) {
          warnings.push({
            segmentId: seg.id,
            mediaSrc: ref.src,
            srcWidth: dims.width,
            srcHeight: dims.height,
            displayWidth: heroDisplayW,
            requestedScale: 1.0,
            maxPush,
            message:
              `⚠️ ${seg.id} media-grid-hero 素材 \`${ref.src}\` 源宽仅 ${dims.width}px（主卡显示宽 ~${heroDisplayW}px，` +
              `maxPush=${maxPush}x），建议替换更高清原图`,
          });
        }
      }
      continue;
    }

    const refs = extractClipMediaRefs(compId, props);
    const primaryRef = refs.find((r) => r.fieldPath !== 'hiresSrc');
    const mediaSrc = primaryRef?.src ?? '';
    if (!mediaSrc) continue;

    const absPath = path.isAbsolute(mediaSrc)
      ? mediaSrc
      : path.resolve(projectDir, mediaSrc);
    const dims = probeImageDimensions(absPath);
    if (!dims) continue;

    const isCrashZoom = compId === 'media-crash-zoom';
    const rawFocus = props.focus;
    const focusStops = Array.isArray(rawFocus)
      ? rawFocus
      : rawFocus && typeof rawFocus === 'object'
        ? [rawFocus]
        : [];
    let effectiveDisplayW = Math.round(rawDisplayW * (isCrashZoom ? 0.94 : 0.95));
    if (
      compId === 'media-stage' &&
      seg.bRoll.variant !== 'phone' &&
      props.tightFrame &&
      focusStops.length === 0 &&
      dims.height > 0
    ) {
      const canvasH = CANVAS_DIMENSIONS[storyboard.aspectRatio].height;
      const slotHFrac =
        seg.bRoll.slotPlacement === 'column-left' || seg.bRoll.slotPlacement === 'column-right'
          ? 0.66
          : seg.bRoll.slotPlacement === 'window-left' || seg.bRoll.slotPlacement === 'window-right'
            ? 0.7
            : seg.bRoll.slotPlacement === 'overlay-center'
              ? 0.68
              : (STAGING_GEOMETRY[storyboard.aspectRatio][seg.speakerLayout].brollSlot?.h ?? 74) / 100;
      const maxH = Math.max(80, canvasH * slotHFrac - 48);
      effectiveDisplayW = Math.min(effectiveDisplayW, Math.round(maxH * (dims.width / dims.height)));
    }

    let requestedScale = props.kenBurns === false ? 1.0 : 1.05;
    let skipBasePushCheck = false;
    if (isCrashZoom) {
      const czScaleRaw = Number(props.scale ?? 2.35);
      const czScale = Number.isFinite(czScaleRaw) ? Math.max(1.25, Math.min(4.0, czScaleRaw)) : 2.35;
      const hiresSrc = typeof props.hiresSrc === 'string' ? props.hiresSrc.trim() : '';
      if (hiresSrc) {
        const hiAbs = path.isAbsolute(hiresSrc) ? hiresSrc : path.resolve(projectDir, hiresSrc);
        const hiDims = probeImageDimensions(hiAbs);
        if (hiDims) {
          const tObj =
            props.target && typeof props.target === 'object'
              ? (props.target as Record<string, unknown>)
              : {};
          const twPct = Number.isFinite(Number(tObj.w)) ? Math.max(4, Math.min(96, Number(tObj.w))) : 44;
          const targetZoomedW = Math.max(1, Math.round(effectiveDisplayW * (twPct / 100) * czScale));
          const hiMaxPush = computeMaxPush(hiDims.width, targetZoomedW);
          if (1.0 > hiMaxPush * 1.12) {
            warnings.push({
              segmentId: seg.id,
              mediaSrc: hiresSrc,
              srcWidth: hiDims.width,
              srcHeight: hiDims.height,
              displayWidth: targetZoomedW,
              requestedScale: czScale,
              maxPush: hiMaxPush,
              message:
                `⚠️ ${seg.id} media-crash-zoom 高清槽位 \`${hiresSrc}\` 源宽仅 ${hiDims.width}px（${czScale}x 特写显示宽 ~${targetZoomedW}px，` +
                `清晰比 maxPush=${hiMaxPush}x），建议提供更高清目标卡纹理或降低 scale`,
            });
          }
          skipBasePushCheck = true;
        }
      }
      if (!skipBasePushCheck) {
        requestedScale = Number(czScale.toFixed(2));
      }
    } else if (focusStops.length > 0) {
      requestedScale = 1.0;
      for (const st of focusStops) {
        if (st && typeof st === 'object') {
          const sVal = Number((st as Record<string, unknown>).scale ?? 1.45);
          if (Number.isFinite(sVal) && sVal > requestedScale) {
            requestedScale = sVal;
          }
        }
      }
      requestedScale = Number(requestedScale.toFixed(2));
    }
    if (skipBasePushCheck) continue;

    const isVideoSrc = primaryRef?.kind === 'video';
    const assetNoun = isVideoSrc ? '视频素材' : '截图';
    const replaceHint = isCrashZoom
      ? '更宽原图、降低 scale 或补充 hiresSrc 高清目标卡纹理'
      : isVideoSrc
        ? '更高清源视频'
        : '更宽原图';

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
          `⚠️ ${seg.id} ${assetNoun} \`${mediaSrc}\` 源宽仅 ${dims.width}px（当前槽位显示宽 ~${effectiveDisplayW}px，` +
          `清晰推近上限 maxPush=${maxPush}x），但配置推近到 ${requestedScale}x 易发糊；建议替换${replaceHint}或降低推近倍数`,
      });
    }
  }

  return warnings;
}

/** Alias kept for caller convenience. */
export const auditMediaFrameMaxPush = auditMediaMaxPush;
