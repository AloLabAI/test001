import {
  STAGING_GEOMETRY,
  type AspectRatio,
  type BRollClip,
  type SlotPlacement,
  type SpeakerLayoutPreset,
  type Timeline,
} from '@studio/schema';

export interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
  ratio: '16:9' | '9:16';
  layer: 'world-backdrop' | 'back' | 'behind-speaker' | 'front' | 'focus';
}

/**
 * Resolves overlay / non-primary slot geometry from canonical coordinates so both
 * the compiler and `storyboard-lint` share a single source of truth.
 */
export function resolveOverlaySlotRect(
  aspectRatio: AspectRatio,
  layout: SpeakerLayoutPreset,
  slotPlacement: SlotPlacement,
): SlotRect | null {
  if (slotPlacement === 'sidecar') {
    if (aspectRatio === '9:16') {
      return { x: 4, y: 76, w: 80, h: 12, ratio: '16:9', layer: 'front' };
    }
    if (layout === 'pip-rect-left') {
      return { x: 3.2, y: 12, w: 24.0, h: 52.5, ratio: '9:16', layer: 'front' };
    }
    return { x: 72.8, y: 12, w: 24.0, h: 52.5, ratio: '9:16', layer: 'front' };
  }

  if (slotPlacement === 'behind-speaker') {
    return aspectRatio === '9:16'
      ? { x: 4, y: 12, w: 92, h: 52, ratio: '9:16', layer: 'behind-speaker' }
      : { x: 4, y: 8, w: 92, h: 72, ratio: '16:9', layer: 'behind-speaker' };
  }

  if (slotPlacement === 'overlay-bottom') {
    return aspectRatio === '9:16'
      ? { x: 4, y: 10, w: 86, h: 28, ratio: '9:16', layer: 'front' }
      : { x: 3, y: 52, w: 58, h: 30, ratio: '16:9', layer: 'front' };
  }

  if (slotPlacement === 'overlay-bottom-center') {
    return aspectRatio === '9:16'
      ? { x: 6, y: 54, w: 82, h: 18, ratio: '9:16', layer: 'front' }
      : { x: 20, y: 58, w: 60, h: 24, ratio: '16:9', layer: 'front' };
  }

  if (slotPlacement === 'overlay-center') {
    if (aspectRatio === '9:16') {
      return { x: 6, y: 22, w: 82, h: 48, ratio: '9:16', layer: 'front' };
    }
    const hasBottomLeftAvatar = layout === 'pip-canvas' || layout === 'pip-corner';
    return hasBottomLeftAvatar
      ? { x: 10, y: 10, w: 80, h: 64, ratio: '16:9', layer: 'front' }
      : { x: 10, y: 12, w: 80, h: 68, ratio: '16:9', layer: 'front' };
  }

  if (slotPlacement === 'overlay-top') {
    return aspectRatio === '9:16'
      ? { x: 5, y: 5, w: 82, h: 22, ratio: '9:16', layer: 'front' }
      : { x: 18, y: 1.5, w: 64, h: 22, ratio: '16:9', layer: 'front' };
  }

  if (slotPlacement === 'overlay-left') {
    if (layout === 'center-wings') {
      return aspectRatio === '9:16'
        ? { x: 5, y: 9.5, w: 84, h: 20, ratio: '16:9', layer: 'front' }
        : { x: 2.5, y: 8, w: 26.5, h: 68, ratio: '9:16', layer: 'front' };
    }
    return aspectRatio === '9:16'
      ? { x: 5, y: 10, w: 82, h: 34, ratio: '9:16', layer: 'front' }
      : { x: 3.5, y: 12, w: 42, h: 68, ratio: '16:9', layer: 'front' };
  }

  if (slotPlacement === 'overlay-right') {
    if (layout === 'center-wings') {
      return aspectRatio === '9:16'
        ? { x: 5, y: 66.5, w: 84, h: 16, ratio: '16:9', layer: 'front' }
        : { x: 71, y: 8, w: 26.5, h: 68, ratio: '9:16', layer: 'front' };
    }
    return aspectRatio === '9:16'
      ? { x: 5, y: 10, w: 82, h: 34, ratio: '9:16', layer: 'front' }
      : { x: 54.5, y: 12, w: 42, h: 68, ratio: '16:9', layer: 'front' };
  }

  // Composition-recipe slots (R3 左文右窗 / R2 侧栏): a narrow typographic column + a main
  // media window. Left-side slots shrink to clear the bottom-left 360px avatar in pip layouts.
  const hasBottomLeftAvatar = layout === 'pip-canvas' || layout === 'pip-corner';
  if (slotPlacement === 'column-left' || slotPlacement === 'column-right') {
    if (aspectRatio === '9:16') {
      return { x: 6, y: 8, w: 88, h: 22, ratio: '16:9', layer: 'front' };
    }
    if (slotPlacement === 'column-left') {
      return hasBottomLeftAvatar
        ? { x: 5, y: 12, w: 34, h: 48, ratio: '9:16', layer: 'front' }
        : { x: 5, y: 14, w: 34, h: 66, ratio: '9:16', layer: 'front' };
    }
    return { x: 61, y: 14, w: 34, h: 66, ratio: '9:16', layer: 'front' };
  }
  if (slotPlacement === 'window-left' || slotPlacement === 'window-right') {
    if (aspectRatio === '9:16') {
      return { x: 6, y: 32, w: 88, h: 40, ratio: '16:9', layer: 'front' };
    }
    if (slotPlacement === 'window-left') {
      return hasBottomLeftAvatar
        ? { x: 5, y: 7, w: 53, h: 54, ratio: '16:9', layer: 'front' }
        : { x: 5, y: 9, w: 53, h: 70, ratio: '16:9', layer: 'front' };
    }
    return { x: 42, y: 9, w: 53, h: 70, ratio: '16:9', layer: 'front' };
  }

  return null;
}

export function isStageDimEnabled(stageDim: BRollClip['stageDim']): boolean {
  return stageDim === true || (typeof stageDim === 'object' && stageDim !== null);
}

/**
 * Tight-fits a single-media `media-frame` slot strictly inside its `slotPlacement` safe bounding box
 * so borders, drop shadows, and shared-element transitions hug the media's natural aspect ratio
 * with zero empty letterbox bars and zero safe-zone overflow.
 */
export function fitTightMediaRect(params: {
  safeRect: SlotRect;
  stageWidth: number;
  stageHeight: number;
  mediaWidth: number;
  mediaHeight: number;
  frameStyle?: string;
  hasDefaultChrome?: boolean;
  hasCaption?: boolean;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'center' | 'bottom';
}): SlotRect {
  const { safeRect, stageWidth, stageHeight, mediaWidth, mediaHeight } = params;
  if (
    stageWidth <= 0 ||
    stageHeight <= 0 ||
    mediaWidth <= 0 ||
    mediaHeight <= 0 ||
    !Number.isFinite(mediaWidth / mediaHeight)
  ) {
    return safeRect;
  }

  const safeW = (safeRect.w / 100) * stageWidth;
  const safeH = (safeRect.h / 100) * stageHeight;
  const framePad = 16; // matches .studio-media-frame.is-tight-frame { padding: 16px; }
  const style = params.frameStyle || (params.hasDefaultChrome === false ? 'frameless' : 'default');

  let extraW = 0;
  let extraH = 0;
  if (style === 'hairline') {
    extraW = 20;
    extraH = 20;
  } else if (style === 'blueprint') {
    extraW = 28;
    extraH = 28;
  } else if (style === 'magazine') {
    extraW = Math.round(safeW * 0.032);
    extraH = Math.round(safeH * 0.026) + 34;
  } else if (style === 'polaroid') {
    extraW = Math.round(safeW * 0.032);
    extraH = Math.round(safeH * 0.07);
  } else if (style === 'default' && params.hasDefaultChrome !== false) {
    extraH = 44;
  }
  if (params.hasCaption) {
    extraH += 56;
  }

  const maxVpW = Math.max(40, safeW - 2 * framePad - extraW);
  const maxVpH = Math.max(40, safeH - 2 * framePad - extraH);
  const ar = mediaWidth / mediaHeight;

  let vpW: number;
  let vpH: number;
  if (maxVpW / maxVpH > ar) {
    vpH = maxVpH;
    vpW = vpH * ar;
  } else {
    vpW = maxVpW;
    vpH = vpW / ar;
  }

  const tightW = Math.min(safeW, vpW + extraW + 2 * framePad);
  const tightH = Math.min(safeH, vpH + extraH + 2 * framePad);

  const wPct = Number(((tightW / stageWidth) * 100).toFixed(3));
  const hPct = Number(((tightH / stageHeight) * 100).toFixed(3));
  const dxPct = Math.max(0, safeRect.w - wPct);
  const dyPct = Math.max(0, safeRect.h - hPct);
  const xFactor = params.align === 'left' ? 0 : params.align === 'right' ? 1 : 0.5;
  const yFactor = params.valign === 'top' ? 0 : params.valign === 'bottom' ? 1 : 0.5;

  return {
    ...safeRect,
    x: Number((safeRect.x + dxPct * xFactor).toFixed(3)),
    y: Number((safeRect.y + dyPct * yFactor).toFixed(3)),
    w: wPct,
    h: hPct,
  };
}

export function resolveSlotRect(timeline: Timeline, clip: BRollClip): SlotRect {
  const seg = timeline.aRoll.segments.find((s) => s.segmentId === clip.segmentId);
  const layout = seg?.layout ?? 'full-center';
  const geom = STAGING_GEOMETRY[timeline.aspectRatio][layout];
  const elevateFocus = isStageDimEnabled(clip.stageDim);

  if (clip.slotPlacement === 'world-backdrop') {
    return {
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      ratio: timeline.aspectRatio,
      layer: 'world-backdrop',
    };
  }

  if (clip.slotPlacement === 'fullscreen') {
    const slot = geom.brollSlot ?? { x: 0, y: 0, w: 100, h: 100 };
    return {
      x: slot.x,
      y: slot.y,
      w: slot.w,
      h: slot.h,
      ratio: timeline.aspectRatio,
      layer: elevateFocus ? 'focus' : 'front',
    };
  }

  const overlayRect = resolveOverlaySlotRect(timeline.aspectRatio, layout, clip.slotPlacement);
  if (overlayRect) {
    return elevateFocus ? { ...overlayRect, layer: 'focus' } : overlayRect;
  }

  // Primary B-roll slot determined by global speaker staging
  const slot = geom.brollSlot ?? { x: 5, y: 8, w: 90, h: 78 };
  const baseLayer: SlotRect['layer'] =
    layout === 'pip-corner' ||
    layout === 'pip-canvas' ||
    layout === 'pip-canvas-right' ||
    layout === 'pip-rect-right' ||
    layout === 'pip-rect-left'
      ? 'back'
      : 'front';
  return {
    x: slot.x,
    y: slot.y,
    w: slot.w,
    h: slot.h,
    ratio: geom.brollSlotRatio,
    layer: elevateFocus ? 'focus' : baseLayer,
  };
}
