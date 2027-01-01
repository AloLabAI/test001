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
  'pip-rect-right',
  'pip-rect-left',
  'center-wings',
  'cutaway-full-broll',
]);
export type SpeakerLayoutPreset = z.infer<typeof SpeakerLayoutPresetSchema>;

export const ALL_SPEAKER_LAYOUT_PRESETS: readonly SpeakerLayoutPreset[] =
  SpeakerLayoutPresetSchema.options;

export function getEnabledSpeakerLayouts(
  disabledLayouts: readonly SpeakerLayoutPreset[] = [],
): SpeakerLayoutPreset[] {
  if (disabledLayouts.length === 0) {
    return [...ALL_SPEAKER_LAYOUT_PRESETS];
  }
  const disabled = new Set(disabledLayouts);
  return ALL_SPEAKER_LAYOUT_PRESETS.filter((preset) => !disabled.has(preset));
}

export const CameraMoveSchema = z.enum([
  'static',
  'punch-in',
  'punch-out',
  'crash-zoom-punch',
  'slow-push',
  'slow-pull',
  'slow-pan',
  'push-pan-left',
  'push-pan-right',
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
    maxCharsPerLine: 17,
    maxLines: 1,
    platformHint: 'B站 / YouTube 横屏安全区（四周 5–8% 留白，单行字幕 ≤17 字）',
  },
  '9:16': {
    topPct: 10,
    bottomPct: 19,
    leftPct: 6,
    rightPct: 15, // Avoid Douyin / Xiaohongshu right interaction rail
    subtitleBottomPct: 21.5,
    subtitleAvoidBottomPct: 31.5,
    maxCharsPerLine: 13,
    maxLines: 1,
    platformHint: '抖音 / 视频号 / 小红书竖屏安全区（右侧互动栏 15%，底部文案栏 19%，单行字幕 ≤13 字）',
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
      // Generous 360x360px head-and-shoulders circular speaker avatar bottom-left overlapping centered B-roll card
      aroll: { x: 2.2, y: 63.8, w: 18.75, h: 33.33, radiusPx: 180, scale: 1.08, visible: true },
      brollSlot: { x: 6, y: 8, w: 88, h: 72, radiusPx: 20, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-canvas': {
      // Full-bleed 100%x100% editorial whiteboard canvas + generous 360x360px head-and-shoulders bottom-left circular avatar
      aroll: { x: 2.2, y: 63.8, w: 18.75, h: 33.33, radiusPx: 180, scale: 1.08, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-canvas-right': {
      // Full-bleed 100%x100% editorial whiteboard canvas + symmetric 360x360px bottom-right circular avatar
      aroll: { x: 79.05, y: 63.8, w: 18.75, h: 33.33, radiusPx: 180, scale: 1.08, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-rect-right': {
      // Master-detail workbench: Left 67% demo window + Right-top 24% sidecar slot + Right-bottom 16:9 rounded-rect speaker PiP (preserves hands & studio lighting)
      aroll: { x: 72.8, y: 67.5, w: 24.0, h: 24.0, radiusPx: 18, scale: 1, visible: true },
      brollSlot: { x: 3.2, y: 12, w: 67.0, h: 74, radiusPx: 18, scale: 1, visible: true },
      brollSlotRatio: '16:9',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-rect-left': {
      // Symmetric master-detail workbench: Right 67% demo window + Left-top 24% sidecar slot + Left-bottom 16:9 rounded-rect speaker PiP
      aroll: { x: 3.2, y: 67.5, w: 24.0, h: 24.0, radiusPx: 18, scale: 1, visible: true },
      brollSlot: { x: 29.8, y: 12, w: 67.0, h: 74, radiusPx: 18, scale: 1, visible: true },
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
      // Full-bleed 9:16 canvas + head-and-shoulders 302x302px top-left circular speaker avatar avoiding Douyin right rail
      aroll: { x: 4.5, y: 8.5, w: 28.0, h: 15.75, radiusPx: 151, scale: 1.08, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-canvas-right': {
      // Full-bleed 9:16 canvas + symmetric 302x302px top-right circular avatar tucked inside right safe margin (15% rail clear)
      aroll: { x: 56.0, y: 8.5, w: 28.0, h: 15.75, radiusPx: 151, scale: 1.08, visible: true },
      brollSlot: { x: 0, y: 0, w: 100, h: 100, radiusPx: 0, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-rect-right': {
      // 9:16 master-detail: top-right 16:9 rounded-rect speaker PiP (clear of 15% right rail) + center demo window
      aroll: { x: 56, y: 10, w: 27, h: 15.19, radiusPx: 18, scale: 1, visible: true },
      brollSlot: { x: 4, y: 27, w: 84, h: 48, radiusPx: 18, scale: 1, visible: true },
      brollSlotRatio: '9:16',
      brollZIndex: 15,
      subtitleNeedsAvoidance: false,
    },
    'pip-rect-left': {
      // 9:16 master-detail: top-left 16:9 rounded-rect speaker PiP + center demo window
      aroll: { x: 4.5, y: 10, w: 27, h: 15.19, radiusPx: 18, scale: 1, visible: true },
      brollSlot: { x: 4, y: 27, w: 84, h: 48, radiusPx: 18, scale: 1, visible: true },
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
