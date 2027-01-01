import { loadRuntimeFile } from './runtime-bundles.ts';

export interface SlotEaseTokens {
  cameraInOut: string;
  snapSettle: string;
  softLand: string;
  accelExit: string;
}

/**
 * Emits deterministic browser JS that mounts every B-roll slot onto its timeline
 * with physical directional enter/exit choreography, carousel motion blur,
 * iris reveal, page-peel curl, shared-element match cuts, and persistent sceneCues.
 *
 * Runtime sources live as standalone syntax-checked JS files under `packages/runtime/slot-effects/`.
 */
export function emitSlotMountChoreographyScript(
  easeTokens: SlotEaseTokens,
  options?: { usedEffects?: ReadonlySet<string> },
): string {
  const used = options?.usedEffects;
  const includeCaretWipe = !used || used.has('caret-wipe');
  const includeLineCarry = !used || used.has('line-carry');
  const includeCrashZoom = !used || used.has('crash-zoom-punch');
  const includeSharedTransition = !used || used.has('shared:any');

  const chunks: string[] = [loadRuntimeFile('slot-effects/core.js')];
  if (includeSharedTransition) {
    chunks.push(loadRuntimeFile('slot-effects/shared-transition.js'));
  }
  if (includeCaretWipe) {
    chunks.push(loadRuntimeFile('slot-effects/caret-wipe.js'));
  }
  if (includeLineCarry) {
    chunks.push(loadRuntimeFile('slot-effects/line-carry.js'));
  }
  if (includeCrashZoom) {
    chunks.push(loadRuntimeFile('slot-effects/crash-zoom-punch.js'));
  }
  chunks.push(`mountAllBrollSlots(tl, STAGE_DATA, ${JSON.stringify(easeTokens)});`);

  return '\n' + chunks.join('\n') + '\n';
}
