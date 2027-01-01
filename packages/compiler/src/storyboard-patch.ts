/**
 * Incremental Storyboard Segment & Top-Level Patcher (MIT).
 *
 * Lets the AI or CLI modify a single segment (or flip `approvedByUser`) without
 * rewriting an entire 60-200 KB `storyboard.json`, while enforcing strict Zod
 * validation before persisting changes.
 */
import { StoryboardSchema, type Storyboard } from '@studio/schema';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function deepMergeObjects(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) {
      delete out[k];
    } else if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMergeObjects(out[k] as Record<string, unknown>, v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export interface PatchStoryboardOptions {
  segmentId?: string;
  segmentPatch?: Record<string, unknown>;
  topPatch?: Record<string, unknown>;
  approve?: boolean;
  unapprove?: boolean;
}

export function applyStoryboardPatch(
  rawStoryboard: unknown,
  options: PatchStoryboardOptions,
): Storyboard {
  if (!isPlainObject(rawStoryboard)) {
    throw new Error('storyboard.json 顶层必须是 JSON 对象');
  }
  let next: Record<string, unknown> = structuredClone(rawStoryboard);

  if (options.topPatch) {
    next = deepMergeObjects(next, options.topPatch);
  }
  if (options.approve) {
    next.approvedByUser = true;
  } else if (options.unapprove) {
    next.approvedByUser = false;
  }

  if (options.segmentId) {
    if (!Array.isArray(next.segments)) {
      throw new Error('storyboard.json 缺少 segments 数组');
    }
    const idx = next.segments.findIndex(
      (s) => isPlainObject(s) && s.id === options.segmentId,
    );
    if (idx < 0) {
      throw new Error(`storyboard.json 中未找到分镜 "${options.segmentId}"`);
    }
    if (!options.segmentPatch || !isPlainObject(options.segmentPatch)) {
      throw new Error(`指定了分镜 "${options.segmentId}"，但未提供 --json 或 --file 补丁对象`);
    }
    const mergedSeg = deepMergeObjects(
      next.segments[idx] as Record<string, unknown>,
      options.segmentPatch,
    );
    next.segments[idx] = mergedSeg;
  }

  return StoryboardSchema.parse(next);
}
