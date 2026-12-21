import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Upper-layer MediaFrame renderer loader (lives outside ui-lib/ to preserve ui-lib's
 * zero-embedded-media pure code boundary). Runtime CSS & JS live in:
 *   packages/runtime/media-frame.css
 *   packages/runtime/media-frame.js
 */
const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'runtime');

export function emitMediaFrameCss(): string {
  return '\n' + fs.readFileSync(path.join(RUNTIME_DIR, 'media-frame.css'), 'utf8');
}

export function emitMediaFrameScript(): string {
  return '\n' + fs.readFileSync(path.join(RUNTIME_DIR, 'media-frame.js'), 'utf8');
}
