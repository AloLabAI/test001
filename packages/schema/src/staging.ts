import { z } from 'zod';

export const AspectRatioSchema = z.enum(['16:9', '9:16']);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const SpeakerLayoutPresetSchema = z.enum([
  'full-center',
  'full-punch-in',
  'split-primary',
  'split-secondary',
  'side-feather-left',
  'side-feather-right',
  'pip-corner',
  'pip-canvas',
  'pip-canvas-right',
  'center-wings',
  'cutaway-full-broll',
]);
export type SpeakerLayoutPreset = z.infer<typeof SpeakerLayoutPresetSchema>;

export const CameraMoveSchema = z.enum([
  'static',
  'punch-in',
  'punch-out',
  'slow-push',
  'slow-pull',
  'slow-pan',
  'push-pan-left',
  'push-pan-right',
  /** @deprecated 保留向后兼容；站位重构图请通过 transitionIn: 'reframe-slide' 声明 */
  'reframe-slide',
]);
export type CameraMove = z.infer<typeof CameraMoveSchema>;

export const TransitionInSchema = z.enum([
  'hard-cut',
  'reframe-slide',
  'chapter-wipe',
  'cross-dissolve',
]);
export type TransitionIn = z.infer<typeof TransitionInSchema>;

export interface RectPct {
  x: number; // 0..100 (% of canvas width)
  y: number; // 0..100 (% of canvas height)
  w: number; // 0..100
  h: number; // 0..100
  radiusPx: number;
  scale: number;
  visible: boolean;
  featherLeftPct?: number;   // 0..100 soft mask gradient from left edge
  featherRightPct?: number;  // 0..100 soft mask gradient from right edge
  featherTopPct?: number;    // 0..100 soft mask gradient from top edge
  featherBottomPct?: number; // 0..100 soft mask gradient from bottom edge
}

export interface SafeZoneSpec {
  topPct: number;
  bottomPct: number;
  leftPct: number;
  rightPct: number;
  subtitleBottomPct: number;
  subtitleAvoidBottomPct: number;
  maxCharsPerLine: number;
  maxLines: number;
  platformHint: string;
}

export interface StagingGeometry {
  aroll: RectPct;
  brollSlot: RectPct | null;
  brollSlotRatio: AspectRatio;
  brollZIndex: number;
  subtitleNeedsAvoidance: boolean;
}

export const CANVAS_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
};

export const SAFE_ZONES: Record<AspectRatio, SafeZoneSpec> = {
  '16:9': {
    topPct: 6,
    bottomPct: 8,
    leftPct: 5,
    rightPct: 5,
    subtitleBottomPct: 6.5,
    subtitleAvoidBottomPct: 6.5,
    maxCharsPerLine: 20,
    maxLines: 2,
    platformHint: 'B站 / YouTube 横屏安全区（四周 5–8% 留白）',
  },
  '9:16': {
    topPct: 10,
    bottomPct: 19,
    leftPct: 6,
    rightPct: 15, // Avoid Douyin / Xiaohongshu right interaction rail
    subtitleBottomPct: 21.5,
    subtitleAvoidBottomPct: 31.5,
    maxCharsPerLine: 13,
    maxLines: 2,
    platformHint: '抖音 / 视频号 / 小红书竖屏安全区（右侧互动栏 15%，底部文案栏 19%）',
  },
};

export const STAGING_GEOMETRY: Record<AspectRatio, Record<SpeakerLayoutPreset, StagingGeometry>> = {
  '16:9': {
    'full-center': {
      aroll: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlot: { x: 6, y: 8, w: 88, h: 78, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 30,
      subtitleNeedsAvoidance: false,
    },
    'full-punch-in': {
      aroll: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1.12, visible: true },
      brollSlot: { x: 6, y: 8, w: 88, h: 78, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 30,
      subtitleNeedsAvoidance: false,
    },
    'split-primary': {
      // Left 40% speaker card, Right 56% B-roll slot (ends at y=79% cleanly above subtitle)
      aroll: { x: 2.5, y: 5, w: 39, h: 74, radiusPx: 22, scale: 1, visible: true },
      brollSlot: { x: 43.5, y: 5, w: 54, h: 74, radiusPx: 22, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 20,
      subtitleNeedsAvoidance: false,
    },
    'split-secondary': {
      // Left 56% B-roll slot, Right 40% speaker card
      aroll: { x: 58.5, y: 5, w: 39, h: 74, radiusPx: 22, scale: 1, visible: true },
      brollSlot: { x: 2.5, y: 5, w: 54, h: 74, radiusPx: 22, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 20,
      subtitleNeedsAvoidance: false,
    },
    'side-feather-left': {
      // Speaker on left softly feathered on right edge into stage backdrop; right 50% open for frameless B-roll
      aroll: {
        x: 0,
        y: 0,
        w: 62,
        h: 100,
        radiusPx: 0,
        scale: 1,
        visible: true,
        featherLeftPct: 0,
        featherRightPct: 28,
      },
      brollSlot: { x: 46.5, y: 8, w: 50, h: 72, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 30,
      subtitleNeedsAvoidance: false,
    },
    'side-feather-right': {
      // Speaker on right softly feathered on left edge into stage backdrop; left 50% open for frameless B-roll
      aroll: {
        x: 38,
        y: 0,
        w: 62,
        h: 100,
        radiusPx: 0,
        scale: 1,
        visible: true,
        featherLeftPct: 28,
        featherRightPct: 0,
      },
      brollSlot: { x: 3.5, y: 8, w: 50, h: 72, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 30,
      subtitleNeedsAvoidance: false,
    },
    'pip-corner': {
      // Compact 230x230px circular speaker avatar bottom-left overlapping centered B-roll card
      aroll: { x: 3.5, y: 69, w: 12.0, h: 21.33, radiusPx: 115, scale: 1.95, visible: true },
      brollSlot: { x: 6, y: 8, w: 88, h: 72, radiusPx: 20, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-canvas': {
      // Full-bleed 100%x100% editorial whiteboard canvas + compact 192x192px bottom-left circular speaker avatar
      aroll: { x: 2.2, y: 74.5, w: 10.0, h: 17.78, radiusPx: 96, scale: 1.95, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-canvas-right': {
      // Full-bleed 100%x100% editorial whiteboard canvas + compact 192x192px bottom-right circular speaker avatar
      aroll: { x: 87.8, y: 74.5, w: 10.0, h: 17.78, radiusPx: 96, scale: 1.95, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'center-wings': {
      // Center speaker framed cleanly between symmetrical left & right wing B-roll slots
      aroll: { x: 31, y: 5, w: 38, h: 74, radiusPx: 22, scale: 1.06, visible: true },
      brollSlot: { x: 2.5, y: 8, w: 26.5, h: 68, radiusPx: 18, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 25,
      subtitleNeedsAvoidance: false,
    },
    'cutaway-full-broll': {
      aroll: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: false },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 25,
      subtitleNeedsAvoidance: false,
    },
  },
  '9:16': {
    'full-center': {
      aroll: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlot: { x: 5, y: 11, w: 84, h: 58, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 30,
      subtitleNeedsAvoidance: false,
    },
    'full-punch-in': {
      aroll: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1.12, visible: true },
      brollSlot: { x: 5, y: 11, w: 84, h: 58, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 30,
      subtitleNeedsAvoidance: false,
    },
    'split-primary': {
      // Top B-roll card (safe below status bar), Bottom speaker
      aroll: { x: 0, y: 46, w: 100, h: 54, radiusPx: 0, scale: 1, visible: true },
      brollSlot: { x: 5, y: 9.5, w: 90, h: 35, radiusPx: 24, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 25,
      subtitleNeedsAvoidance: false,
    },
    'split-secondary': {
      // Top speaker, Bottom B-roll card above Douyin safe margin
      aroll: { x: 0, y: 0, w: 100, h: 48, radiusPx: 0, scale: 1, visible: true },
      brollSlot: { x: 5, y: 49.5, w: 84, h: 27, radiusPx: 24, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 25,
      subtitleNeedsAvoidance: true,
    },
    'side-feather-left': {
      // 9:16 top speaker feathered downward into stage backdrop; lower safe band for B-roll
      aroll: {
        x: 0,
        y: 0,
        w: 100,
        h: 58,
        radiusPx: 0,
        scale: 1,
        visible: true,
        featherTopPct: 0,
        featherBottomPct: 24,
      },
      brollSlot: { x: 5, y: 48, w: 84, h: 28, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 30,
      subtitleNeedsAvoidance: true,
    },
    'side-feather-right': {
      // 9:16 bottom speaker feathered upward into stage backdrop; top safe band for B-roll
      aroll: {
        x: 0,
        y: 38,
        w: 100,
        h: 62,
        radiusPx: 0,
        scale: 1,
        visible: true,
        featherTopPct: 24,
        featherBottomPct: 0,
      },
      brollSlot: { x: 5, y: 10, w: 84, h: 36, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 30,
      subtitleNeedsAvoidance: false,
    },
    'pip-corner': {
      // Top-left speaker bubble (8..24%), center B-roll (25..71%), subtitle sits cleanly below at bottom 19%
      aroll: { x: 5, y: 8, w: 27, h: 16, radiusPx: 22, scale: 1, visible: true },
      brollSlot: { x: 4, y: 25, w: 84, h: 46, radiusPx: 24, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-canvas': {
      // Full-bleed 9:16 canvas + compact top-left circular speaker avatar avoiding Douyin right rail
      aroll: { x: 4.5, y: 8.5, w: 23, h: 12.94, radiusPx: 124, scale: 1.9, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-canvas-right': {
      // Full-bleed 9:16 canvas + top-right circular avatar tucked inside right safe margin (15% rail clear)
      aroll: { x: 61, y: 8.5, w: 23, h: 12.94, radiusPx: 124, scale: 1.9, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'center-wings': {
      // 9:16 middle speaker band flanked by top & bottom safe comparison cards
      aroll: { x: 8, y: 31, w: 76, h: 34, radiusPx: 22, scale: 1.05, visible: true },
      brollSlot: { x: 5, y: 9.5, w: 84, h: 20, radiusPx: 18, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 25,
      subtitleNeedsAvoidance: true,
    },
    'cutaway-full-broll': {
      aroll: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: false },
      brollSlot: { x: 0, y: 8, w: 100, h: 72, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 25,
      subtitleNeedsAvoidance: false,
    },
  },
};
