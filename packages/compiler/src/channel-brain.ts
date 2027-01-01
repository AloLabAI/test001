/**
 * Channel-Level Director Memory & Asset Registry (clean-room MIT).
 * Tracks recent episode openers/closers, component usage cooldowns,
 * visual-weight budgets, and shared brand assets in `channel-profile.json`.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_SPEAKER_LAYOUT_PRESETS,
  ChannelProfileSchema,
  ChannelTasteRuleSchema,
  SpeakerLayoutPresetSchema,
  type ChannelProfile,
  type ChannelComponentTiers,
  type ChannelTasteRule,
  type ChannelTasteRuleCategory,
  type ComponentTier,
  type EpisodeHistoryEntry,
  type SpeakerLayoutPreset,
  type Storyboard,
  type ThemeId,
} from '@studio/schema';
import { isMediaRequiredComponent } from './media-slots.ts';

export const CHANNEL_PROFILE_FILENAME = 'channel-profile.json';
export const CHANNEL_TASTE_RULES_FILENAME = 'channel-taste-rules.md';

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
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      const seq = seg.bRoll.sequence;
      for (let k = 0; k < seq.length; k += 1) {
        const act = seq[k]!;
        const actStart = seg.startSec + act.startOffsetSec;
        const actEnd =
          typeof act.endOffsetSec === 'number'
            ? seg.startSec + act.endOffsetSec
            : k < seq.length - 1
              ? seg.startSec + seq[k + 1]!.startOffsetSec
              : seg.endSec;
        const actDur = Math.max(0.2, actEnd - actStart);
        const actComp = act.componentId;
        if (act.mode === 'custom') customSec += actDur;
        else if (isMediaRequiredComponent(actComp)) mediaFrameSec += actDur;
        else if (act.mode === 'library') librarySec += actDur;
        if (actComp) {
          if (!openingComponent) openingComponent = actComp;
          closingComponent = actComp;
          if (!UTILITY_COMPONENTS.has(actComp)) {
            counts.set(actComp, (counts.get(actComp) ?? 0) + 1);
          }
        }
      }
      continue;
    }

    const mode = seg.bRoll.mode;
    const compId = mode === 'library' || mode === 'custom' ? seg.bRoll.componentId : undefined;

    if (mode === 'custom') {
      customSec += dur;
    } else if (isMediaRequiredComponent(compId)) {
      mediaFrameSec += dur;
    } else if (mode === 'library') {
      librarySec += dur;
    } else if (mode === 'none') {
      noneSec += dur;
    }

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
      `视觉重量超预算：实拍素材组件（media-*）占比 ${Math.round(entry.modeRatios.mediaFrame * 100)}% 超过频道上限 ${Math.round(profile.visualWeightBudget.maxMediaFrameRatio * 100)}%，建议穿插轻矢量信息卡平衡呼吸感`,
    );
  }
  if (entry.modeRatios.custom > profile.visualWeightBudget.maxCustomRatio + 1e-6) {
    warnings.push(
      `定制成本提醒：单期自绘组件占比 ${Math.round(entry.modeRatios.custom * 100)}% 超过频道上限 ${Math.round(profile.visualWeightBudget.maxCustomRatio * 100)}%，建议检查能否用长镜头 sequence[] / sharedTransition 或标准组件替代`,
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
 * (excluding `currentProjectId`), so `episode-brief.ts` and `component-catalog.ts` flag recent high-frequency staples.
 */
export function getCrossEpisodeCooldownComponents(
  profile: ChannelProfile,
  currentProjectId?: string,
): string[] {
  const limit = profile.cooldownEpisodes;
  if (limit <= 0) return [];
  const signature = new Set(profile.componentTiers?.signature ?? []);
  const relevant = profile.recentEpisodes
    .filter((ep) => !currentProjectId || ep.projectId !== currentProjectId)
    .slice(0, limit);

  const set = new Set<string>();
  for (const ep of relevant) {
    if (ep.openingComponent && ep.openingComponent !== 'title-card') {
      set.add(ep.openingComponent);
    }
    for (const comp of ep.topComponents.slice(0, 2)) {
      if (!isMediaRequiredComponent(comp)) {
        set.add(comp);
      }
    }
  }
  // Signature components are the channel's visual language: never put them on cooldown.
  return Array.from(set).filter((id) => !signature.has(id));
}

export function resolveChannelTasteRulesPath(studioRoot: string): string {
  return path.join(studioRoot, CHANNEL_TASTE_RULES_FILENAME);
}

export function loadChannelTasteRules(studioRoot: string): ChannelTasteRule[] {
  const profile = loadChannelProfile(studioRoot);
  return profile.tasteRules ?? [];
}

export function formatChannelTasteRulesMarkdown(
  rules: ChannelTasteRule[],
  channelName = 'AI Talking-Head Channel',
): string {
  const lines: string[] = [
    `# 频道审美决定表 · ${channelName}`,
    '',
    '> 每次在门禁 1 / 门禁 2 收到的审美与节奏修正意见沉淀于此，策划分镜时自动加载遵循。',
    '',
  ];
  if (rules.length === 0) {
    lines.push('_（暂无已记录规则，可用 `npm run taste-rule -- add "<规则>" --cat visual` 添加）_');
    lines.push('');
    return lines.join('\n');
  }
  lines.push('| 日期 | 类别 | 生效规则 | 来源期数 |');
  lines.push('| :--- | :--- | :--- | :--- |');
  for (const r of rules) {
    const safeRule = r.rule.replace(/\|/g, '｜');
    lines.push(`| ${r.date} | \`${r.category}\` | ${safeRule} | ${r.sourceEpisode ? `\`${r.sourceEpisode}\`` : '-'} |`);
  }
  lines.push('');
  return lines.join('\n');
}

export function addChannelTasteRule(
  studioRoot: string,
  input: {
    rule: string;
    category?: ChannelTasteRuleCategory;
    sourceEpisode?: string;
    date?: string;
  },
): {
  profile: ChannelProfile;
  rule: ChannelTasteRule;
  added: boolean;
  mdPath: string;
} {
  const cleaned = input.rule.trim();
  if (!cleaned) {
    throw new Error('审美规则不能为空');
  }
  const current = loadChannelProfile(studioRoot);
  const existing = current.tasteRules.find((r) => r.rule.trim() === cleaned);
  const mdPath = resolveChannelTasteRulesPath(studioRoot);
  if (existing) {
    fs.writeFileSync(mdPath, formatChannelTasteRulesMarkdown(current.tasteRules, current.channelName), 'utf8');
    return { profile: current, rule: existing, added: false, mdPath };
  }

  const nowDate = input.date ?? new Date().toISOString().slice(0, 10);
  const nextRule = ChannelTasteRuleSchema.parse({
    id: `rule-${String(current.tasteRules.length + 1).padStart(3, '0')}`,
    date: nowDate,
    category: input.category ?? 'general',
    rule: cleaned,
    ...(input.sourceEpisode ? { sourceEpisode: input.sourceEpisode } : {}),
  });

  const updated = ChannelProfileSchema.parse({
    ...current,
    tasteRules: [...current.tasteRules, nextRule],
  });
  saveChannelProfile(studioRoot, updated);
  fs.writeFileSync(mdPath, formatChannelTasteRulesMarkdown(updated.tasteRules, updated.channelName), 'utf8');
  return { profile: updated, rule: nextRule, added: true, mdPath };
}

export function getDisabledSpeakerLayouts(profile: ChannelProfile): SpeakerLayoutPreset[] {
  return [...(profile.disabledLayouts ?? [])];
}

export const COMPONENT_TIER_ORDER: readonly ComponentTier[] = ['signature', 'preferred', 'caution', 'banned'];

export const COMPONENT_TIER_LABELS: Record<ComponentTier, string> = {
  signature: '招牌',
  preferred: '常用',
  caution: '慎用',
  banned: '禁用',
};

/** Normalized lookup id: unified ui-lib component id. */
export function normalizeTierComponentId(id: string): string {
  return id.trim().toLowerCase();
}

export function buildComponentTierMap(tiers?: ChannelComponentTiers | null): Map<string, ComponentTier> {
  const map = new Map<string, ComponentTier>();
  if (!tiers) return map;
  // Later (stricter) tiers win if an id is listed twice.
  for (const tier of COMPONENT_TIER_ORDER) {
    for (const id of tiers[tier] ?? []) {
      map.set(normalizeTierComponentId(id), tier);
    }
  }
  return map;
}

export function getComponentTier(
  tiers: ChannelComponentTiers | Map<string, ComponentTier> | null | undefined,
  componentId: string,
  mediaMode?: string,
): ComponentTier | undefined {
  const map = tiers instanceof Map ? tiers : buildComponentTierMap(tiers);
  const id = normalizeTierComponentId(componentId);
  if (mediaMode) {
    const specific = map.get(`${id}:${normalizeTierComponentId(mediaMode)}`);
    if (specific) return specific;
  }
  return map.get(id);
}

/** Moves ids into `tier` (removing them from every other tier); `tier = null` clears them. */
export function setComponentTier(
  studioRoot: string,
  ids: string[],
  tier: ComponentTier | null,
): { profile: ChannelProfile; changed: string[] } {
  const current = loadChannelProfile(studioRoot);
  const normalized = ids.map(normalizeTierComponentId).filter(Boolean);
  const next: ChannelComponentTiers = { signature: [], preferred: [], caution: [], banned: [] };
  const changed: string[] = [];
  for (const t of COMPONENT_TIER_ORDER) {
    for (const id of current.componentTiers[t] ?? []) {
      if (!normalized.includes(normalizeTierComponentId(id))) next[t].push(id);
    }
  }
  for (const id of normalized) {
    const before = getComponentTier(current.componentTiers, id);
    if (tier) next[tier].push(id);
    if (before !== (tier ?? undefined)) changed.push(id);
  }
  const updated = ChannelProfileSchema.parse({ ...current, componentTiers: next });
  if (changed.length > 0) saveChannelProfile(studioRoot, updated);
  return { profile: updated, changed };
}

/** Human-readable tier summary used by suggest briefs and the `tier list` CLI. */
export function formatComponentTiersMarkdown(tiers: ChannelComponentTiers): string {
  const lines: string[] = [];
  for (const t of COMPONENT_TIER_ORDER) {
    const ids = tiers[t] ?? [];
    lines.push(`- **${COMPONENT_TIER_LABELS[t]}**（${ids.length}）：${ids.length ? ids.map((i) => `\`${i}\``).join('、') : '—'}`);
  }
  return lines.join('\n');
}

export function setSpeakerLayoutDisabled(
  studioRoot: string,
  layoutInput: string,
  disabled: boolean,
): {
  profile: ChannelProfile;
  layout: SpeakerLayoutPreset;
  changed: boolean;
} {
  const layout = SpeakerLayoutPresetSchema.parse(layoutInput);
  const current = loadChannelProfile(studioRoot);
  const set = new Set<SpeakerLayoutPreset>(current.disabledLayouts ?? []);
  const had = set.has(layout);
  if (disabled) {
    set.add(layout);
  } else {
    set.delete(layout);
  }
  const changed = had !== disabled;
  const ordered = ALL_SPEAKER_LAYOUT_PRESETS.filter((preset) => set.has(preset));
  const updated = ChannelProfileSchema.parse({
    ...current,
    disabledLayouts: ordered,
  });
  if (changed) {
    saveChannelProfile(studioRoot, updated);
  }
  return { profile: updated, layout, changed };
}
