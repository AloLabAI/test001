/**
 * Channel-Level Director Memory & Asset Registry (clean-room MIT).
 * Tracks recent episode openers/closers, component usage cooldowns,
 * visual-weight budgets, and shared brand assets in `channel-profile.json`.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ChannelProfileSchema,
  type ChannelProfile,
  type EpisodeHistoryEntry,
  type Storyboard,
  type ThemeId,
} from '@studio/schema';

export const CHANNEL_PROFILE_FILENAME = 'channel-profile.json';

const UTILITY_COMPONENTS = new Set([
  'lower-third',
  'keyword-callout',
  'alert-banner',
  'annotation-cue',
  'icon-pop',
  'clean-heading',
]);

export function resolveChannelProfilePath(studioRoot: string): string {
  return path.join(studioRoot, CHANNEL_PROFILE_FILENAME);
}

export function loadChannelProfile(studioRoot: string): ChannelProfile {
  const filePath = resolveChannelProfilePath(studioRoot);
  if (!fs.existsSync(filePath)) {
    return ChannelProfileSchema.parse({});
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return ChannelProfileSchema.parse(raw);
}

export function saveChannelProfile(studioRoot: string, profile: ChannelProfile): string {
  const validated = ChannelProfileSchema.parse(profile);
  const filePath = resolveChannelProfilePath(studioRoot);
  fs.writeFileSync(filePath, JSON.stringify(validated, null, 2) + '\n', 'utf8');
  return filePath;
}

export function summarizeEpisodeForChannel(
  storyboard: Storyboard,
  options?: { themeId?: ThemeId; recordedAt?: string },
): EpisodeHistoryEntry {
  const counts = new Map<string, number>();
  let openingComponent: string | undefined;
  let closingComponent: string | undefined;

  let librarySec = 0;
  let mediaFrameSec = 0;
  let customSec = 0;
  let noneSec = 0;

  for (const seg of storyboard.segments) {
    const dur = Math.max(0.2, seg.endSec - seg.startSec);
    const mode = seg.bRoll.mode;

    if (mode === 'library') {
      librarySec += dur;
    } else if (mode === 'media-frame') {
      mediaFrameSec += dur;
    } else if (mode === 'custom') {
      customSec += dur;
    } else if (mode === 'none') {
      noneSec += dur;
    } else if (mode === 'continue') {
      // Continuation segments inherit visual presence without inflating 'none'
      librarySec += dur;
    }

    const compId =
      mode === 'media-frame'
        ? 'media-frame'
        : mode === 'library' || mode === 'custom'
          ? seg.bRoll.componentId
          : undefined;
    if (compId) {
      if (!openingComponent) openingComponent = compId;
      closingComponent = compId;
      if (!UTILITY_COMPONENTS.has(compId)) {
        counts.set(compId, (counts.get(compId) ?? 0) + 1);
      }
    }
  }

  const totalSec = Math.max(0.1, librarySec + mediaFrameSec + customSec + noneSec);
  const topComponents = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([id]) => id);

  return {
    projectId: storyboard.projectId,
    title: storyboard.title,
    recordedAt: options?.recordedAt ?? new Date().toISOString(),
    durationSec: storyboard.durationSec,
    themeId: options?.themeId ?? storyboard.themeId,
    ...(openingComponent ? { openingComponent } : {}),
    ...(closingComponent ? { closingComponent } : {}),
    topComponents,
    modeRatios: {
      library: Number((librarySec / totalSec).toFixed(3)),
      mediaFrame: Number((mediaFrameSec / totalSec).toFixed(3)),
      custom: Number((customSec / totalSec).toFixed(3)),
      none: Number((noneSec / totalSec).toFixed(3)),
    },
  };
}

export function evaluateVisualWeightBudget(
  entry: EpisodeHistoryEntry,
  profile: ChannelProfile,
): string[] {
  const warnings: string[] = [];
  if (entry.modeRatios.mediaFrame > profile.visualWeightBudget.maxMediaFrameRatio + 1e-6) {
    warnings.push(
      `视觉重量超预算：真实素材摄影机 (media-frame) 占比 ${Math.round(entry.modeRatios.mediaFrame * 100)}% 超过频道上限 ${Math.round(profile.visualWeightBudget.maxMediaFrameRatio * 100)}%，建议穿插轻矢量信息卡平衡呼吸感`,
    );
  }
  if (entry.modeRatios.custom > profile.visualWeightBudget.maxCustomRatio + 1e-6) {
    warnings.push(
      `定制成本提醒：单期自绘组件占比 ${Math.round(entry.modeRatios.custom * 100)}% 超过频道上限 ${Math.round(profile.visualWeightBudget.maxCustomRatio * 100)}%，建议检查能否用跨段 sceneId 或标准组件替代`,
    );
  }
  return warnings;
}

export function recordEpisodeToChannel(
  studioRoot: string,
  storyboard: Storyboard,
  options?: { themeId?: ThemeId; persist?: boolean; maxHistory?: number },
): {
  profile: ChannelProfile;
  entry: EpisodeHistoryEntry;
  budgetWarnings: string[];
} {
  const current = loadChannelProfile(studioRoot);
  const entry = summarizeEpisodeForChannel(storyboard, { themeId: options?.themeId });
  const maxHistory = options?.maxHistory ?? 10;

  const filtered = current.recentEpisodes.filter((ep) => ep.projectId !== entry.projectId);
  const updated = ChannelProfileSchema.parse({
    ...current,
    recentEpisodes: [entry, ...filtered].slice(0, maxHistory),
  });

  const budgetWarnings = evaluateVisualWeightBudget(entry, updated);
  if (options?.persist !== false) {
    saveChannelProfile(studioRoot, updated);
  }
  return { profile: updated, entry, budgetWarnings };
}

/**
 * Returns component IDs used as openers or top staples in the last `cooldownEpisodes` episodes
 * (excluding `currentProjectId`), so `component-semantics.ts` gently diversifies consecutive episodes.
 */
export function getCrossEpisodeCooldownComponents(
  profile: ChannelProfile,
  currentProjectId?: string,
): string[] {
  const limit = profile.cooldownEpisodes;
  if (limit <= 0) return [];
  const relevant = profile.recentEpisodes
    .filter((ep) => !currentProjectId || ep.projectId !== currentProjectId)
    .slice(0, limit);

  const set = new Set<string>();
  for (const ep of relevant) {
    if (ep.openingComponent && ep.openingComponent !== 'title-card') {
      set.add(ep.openingComponent);
    }
    for (const comp of ep.topComponents.slice(0, 2)) {
      if (comp !== 'media-frame') {
        set.add(comp);
      }
    }
  }
  return Array.from(set);
}
