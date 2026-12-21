import { STAGING_GEOMETRY, type BRollClip, type Timeline } from '@studio/schema';

export interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
  ratio: '16:9' | '9:16';
  layer: 'back' | 'behind-speaker' | 'front';
}

export function resolveSlotRect(timeline: Timeline, clip: BRollClip): SlotRect {
  const seg = timeline.aRoll.segments.find((s) => s.segmentId === clip.segmentId);
  const layout = seg?.layout ?? 'full-center';
  const geom = STAGING_GEOMETRY[timeline.aspectRatio][layout];

  if (clip.slotPlacement === 'fullscreen') {
    const slot = geom.brollSlot ?? { x: 0, y: 0, w: 100, h: 100 };
    return {
      x: slot.x,
      y: slot.y,
      w: slot.w,
      h: slot.h,
      ratio: timeline.aspectRatio,
      layer: 'front',
    };
  }

  if (clip.slotPlacement === 'behind-speaker') {
    return timeline.aspectRatio === '9:16'
      ? { x: 4, y: 12, w: 92, h: 52, ratio: '9:16', layer: 'behind-speaker' }
      : { x: 4, y: 8, w: 92, h: 72, ratio: '16:9', layer: 'behind-speaker' };
  }

  if (clip.slotPlacement === 'overlay-bottom') {
    return timeline.aspectRatio === '9:16'
      ? { x: 4, y: 10, w: 86, h: 28, ratio: '9:16', layer: 'front' }
      : { x: 3, y: 52, w: 58, h: 30, ratio: '16:9', layer: 'front' };
  }

  if (clip.slotPlacement === 'overlay-top') {
    return timeline.aspectRatio === '9:16'
      ? { x: 5, y: 5, w: 82, h: 22, ratio: '9:16', layer: 'front' }
      : { x: 18, y: 1.5, w: 64, h: 22, ratio: '16:9', layer: 'front' };
  }

  if (clip.slotPlacement === 'overlay-left') {
    if (layout === 'center-wings') {
      return timeline.aspectRatio === '9:16'
        ? { x: 5, y: 9.5, w: 84, h: 20, ratio: '16:9', layer: 'front' }
        : { x: 2.5, y: 8, w: 26.5, h: 68, ratio: '9:16', layer: 'front' };
    }
    return timeline.aspectRatio === '9:16'
      ? { x: 5, y: 10, w: 82, h: 34, ratio: '9:16', layer: 'front' }
      : { x: 3.5, y: 12, w: 42, h: 68, ratio: '16:9', layer: 'front' };
  }

  if (clip.slotPlacement === 'overlay-right') {
    if (layout === 'center-wings') {
      return timeline.aspectRatio === '9:16'
        ? { x: 5, y: 66.5, w: 84, h: 16, ratio: '16:9', layer: 'front' }
        : { x: 71, y: 8, w: 26.5, h: 68, ratio: '9:16', layer: 'front' };
    }
    return timeline.aspectRatio === '9:16'
      ? { x: 5, y: 10, w: 82, h: 34, ratio: '9:16', layer: 'front' }
      : { x: 54.5, y: 12, w: 42, h: 68, ratio: '16:9', layer: 'front' };
  }

  // Primary B-roll slot determined by global speaker staging
  const slot = geom.brollSlot ?? { x: 5, y: 8, w: 90, h: 78 };
  return {
    x: slot.x,
    y: slot.y,
    w: slot.w,
    h: slot.h,
    ratio: geom.brollSlotRatio,
    layer: layout === 'pip-corner' || layout === 'pip-canvas' || layout === 'pip-canvas-right' ? 'back' : 'front',
  };
}
