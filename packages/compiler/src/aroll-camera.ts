import { STAGING_GEOMETRY, type AspectRatio, type Timeline } from '@studio/schema';
import { emitARollCameraMathScript, loadRuntimeFile } from './runtime-bundles.ts';

export interface CompiledCameraKeyframe {
  segmentId: string;
  startSec: number;
  endSec: number;
  transitionIn: string;
  cameraMove: string;
  cameraBeats?: Array<{ atSec: number; move: string; durSec?: number }>;
  rect: {
    x: number;
    y: number;
    w: number;
    h: number;
    radiusPx: number;
    scale: number;
    visible: boolean;
    featherLeftPct: number;
    featherRightPct: number;
    featherTopPct: number;
    featherBottomPct: number;
  };
}

export function buildCameraSchedule(timeline: Timeline): CompiledCameraKeyframe[] {
  const ratio: AspectRatio = timeline.aspectRatio;
  return timeline.aRoll.segments.map((seg) => {
    const geom = STAGING_GEOMETRY[ratio][seg.layout];
    return {
      segmentId: seg.segmentId,
      startSec: seg.startSec,
      endSec: seg.endSec,
      transitionIn: seg.transitionIn,
      cameraMove: seg.cameraMove,
      ...(seg.cameraBeats && seg.cameraBeats.length > 0 ? { cameraBeats: seg.cameraBeats } : {}),
      rect: {
        ...geom.aroll,
        featherLeftPct: geom.aroll.featherLeftPct ?? 0,
        featherRightPct: geom.aroll.featherRightPct ?? 0,
        featherTopPct: geom.aroll.featherTopPct ?? 0,
        featherBottomPct: geom.aroll.featherBottomPct ?? 0,
      },
    };
  });
}

/**
 * Generates deterministic JS runtime code that drives the single continuous A-roll
 * video viewport (`#aroll-camera`) purely from timeline clock `t` (backward-seek exact).
 */
export function emitARollCameraScript(): string {
  return `${emitARollCameraMathScript()}\n${loadRuntimeFile('aroll-camera-runtime.js')}\n`;
}
