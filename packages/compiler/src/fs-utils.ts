import fs from 'node:fs';
import path from 'node:path';

export const CLEANABLE_CACHE_DIRS = [
  'dist-hf',
  'snapshots',
  '.proxy-cache',
  '.rough-cut-cache',
  '.render-cache',
] as const;

/**
 * Cross-filesystem safe fast file copy.
 * Prefers APFS / Btrfs / XFS copy-on-write zero-copy clone (COPYFILE_FICLONE),
 * automatically falling back to standard copyFileSync when unsupported or across volumes.
 */
export function copyFileFast(src: string, dst: string): void {
  const resolvedSrc = path.resolve(src);
  const resolvedDst = path.resolve(dst);
  if (resolvedSrc === resolvedDst) {
    return;
  }

  // Verify source is readable before touching any existing destination
  fs.accessSync(resolvedSrc, fs.constants.R_OK);

  let dstStat: fs.Stats | null = null;
  try {
    dstStat = fs.lstatSync(resolvedDst);
  } catch {
    dstStat = null;
  }

  if (dstStat) {
    let sameTarget = false;
    try {
      sameTarget = fs.realpathSync(resolvedSrc) === fs.realpathSync(resolvedDst);
    } catch {
      sameTarget = false;
    }
    if (sameTarget) {
      return;
    }
    // Remove existing target file first so macOS APFS clonefile(2) doesn't hit EEXIST
    // and silently downgrade to a full byte-by-byte copy.
    if (!dstStat.isDirectory()) {
      fs.unlinkSync(resolvedDst);
    }
  }

  const ficlone = fs.constants.COPYFILE_FICLONE;
  if (typeof ficlone === 'number' && ficlone > 0) {
    try {
      fs.copyFileSync(resolvedSrc, resolvedDst, ficlone);
      return;
    } catch {
      // Cross-device or non-CoW filesystem: fall back to standard byte copy
    }
  }
  fs.copyFileSync(resolvedSrc, resolvedDst);
}

/**
 * Resolves the root directory holding episode projects.
 * Supports optional external storage via STUDIO_PROJECTS_DIR.
 */
export function resolveProjectsDir(
  studioRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const override = env.STUDIO_PROJECTS_DIR?.trim();
  return override ? path.resolve(override) : path.join(studioRoot, 'projects');
}

/**
 * Resolves a single project's directory using STUDIO_PROJECTS_DIR if set,
 * otherwise <studioRoot>/projects/<projectId>.
 */
export function resolveProjectDir(
  studioRoot: string,
  projectId: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(resolveProjectsDir(studioRoot, env), projectId);
}

/**
 * Formats a path cleanly for CLI logs: relative to studioRoot if inside it,
 * otherwise the full absolute path (e.g. external STUDIO_PROJECTS_DIR).
 */
export function formatDisplayPath(studioRoot: string, targetPath: string): string {
  const rel = path.relative(studioRoot, targetPath);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
    return rel;
  }
  return targetPath;
}

export function getPathSizeBytes(targetPath: string): number {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(targetPath);
  } catch {
    return 0;
  }
  if (!stat.isDirectory()) {
    return stat.size;
  }
  let total = 0;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    total += getPathSizeBytes(path.join(targetPath, entry.name));
  }
  return total;
}

export function formatBytesAsMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface CleanProjectResult {
  projectDir: string;
  removedDirs: string[];
  freedBytes: number;
}

/**
 * Removes ONLY regenerable cache directories (`dist-hf/`, `snapshots/`, and `.proxy-cache/`) inside a project.
 * Strictly preserves `assets/`, `output/`, `custom-components/`, and all project files.
 */
export function cleanProjectCache(projectDir: string): CleanProjectResult {
  if (!fs.existsSync(projectDir)) {
    throw new Error(`找不到项目目录：${projectDir}`);
  }
  const removedDirs: string[] = [];
  let freedBytes = 0;

  for (const dirName of CLEANABLE_CACHE_DIRS) {
    const target = path.join(projectDir, dirName);
    if (!fs.existsSync(target)) continue;
    freedBytes += getPathSizeBytes(target);
    fs.rmSync(target, { recursive: true, force: true });
    removedDirs.push(dirName);
  }

  return { projectDir, removedDirs, freedBytes };
}
