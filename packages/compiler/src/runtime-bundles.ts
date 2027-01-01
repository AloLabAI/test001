import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'runtime');

/**
 * Reads and deterministically concatenates modular `.js` or `.css` files from a runtime
 * subdirectory (or falls back to a legacy single file if the directory is absent).
 * Zero build step required — compiled outputs stay identical self-contained browser assets.
 */
export function loadRuntimeBundle(
  subdir: string,
  ext: '.js' | '.css',
  legacyFile?: string,
): string {
  const dirPath = path.join(RUNTIME_DIR, subdir);
  if (fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory()) {
    const files = fs
      .readdirSync(dirPath)
      .filter((f) => f.endsWith(ext) && !f.startsWith('.'))
      .sort();
    return files.map((f) => fs.readFileSync(path.join(dirPath, f), 'utf8')).join('\n');
  }
  if (legacyFile) {
    return fs.readFileSync(path.join(RUNTIME_DIR, legacyFile), 'utf8');
  }
  throw new Error(`找不到运行时目录或文件：${dirPath}`);
}

export function listRuntimeModuleFiles(subdir: string, ext: '.js' | '.css'): string[] {
  const dirPath = path.join(RUNTIME_DIR, subdir);
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
    return [];
  }
  return fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith(ext) && !f.startsWith('.'))
    .sort()
    .map((f) => path.join(dirPath, f));
}

export function loadRuntimeFile(relPath: string): string {
  return fs.readFileSync(path.join(RUNTIME_DIR, relPath), 'utf8');
}

export function emitARollCameraMathScript(): string {
  return '\n' + loadRuntimeFile('aroll-camera-math.js');
}

export function emitStageRuntimeScript(): string {
  return '\n' + loadRuntimeFile('stage-runtime.js');
}

export function emitPrimitivesJs(): string {
  return loadRuntimeBundle('primitives', '.js', 'kf-primitives.js');
}

export function emitPrimitivesCss(): string {
  return loadRuntimeBundle('primitives', '.css', 'kf-primitives.css');
}

/**
 * Slim primitives bundle (~27 KB vs 224 KB full) containing ONLY 01-core + 01a-annotations
 * (`createCursor`, `createStrikeLine`, `createCurvedArrow`, `createStickyTag`) for episodes
 * using `bRoll.annotations` without `mode: "custom"`.
 */
export function emitAnnotationPrimitivesJs(): string {
  const primDir = path.join(RUNTIME_DIR, 'primitives');
  return ['01-core.js', '01a-annotations.js']
    .map((f) => fs.readFileSync(path.join(primDir, f), 'utf8'))
    .join('\n');
}

export function emitAnnotationPrimitivesCss(): string {
  const primDir = path.join(RUNTIME_DIR, 'primitives');
  return ['01-core.css', '01a-annotations.css']
    .map((f) => fs.readFileSync(path.join(primDir, f), 'utf8'))
    .join('\n');
}
