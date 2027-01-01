import { loadRuntimeFile } from './runtime-bundles.ts';

/**
 * Emits deterministic browser JS that renders stage-level zero-code annotations
 * (`bRoll.annotations`: cursor, curved arrows & tilted sticky-note callouts)
 * over ANY component or media-frame on `#layer-annotations`.
 * Reuses internal `window.KFPrimitives` helpers (`createCursor`, `createCurvedArrow`, `createStickyTag`).
 */
export function emitStageAnnotationsScript(): string {
  return '\n' + loadRuntimeFile('stage-annotations-runtime.js') + '\n';
}
