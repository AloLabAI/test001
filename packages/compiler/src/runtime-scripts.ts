import { loadRuntimeFile } from './runtime-bundles.ts';

export function emitSubtitleRuntimeScript(): string {
  return '\n' + loadRuntimeFile('subtitles-runtime.js') + '\n';
}

export function emitFilmTextureScript(): string {
  return '\n' + loadRuntimeFile('film-texture-runtime.js') + '\n';
}
