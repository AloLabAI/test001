import { z } from 'zod';
import { SubtitleStyleSchema, ThemeIdSchema } from './project.ts';

export const ChannelAssetEntrySchema = z.object({
  path: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(['logo', 'avatar', 'badge', 'texture', 'video']).default('logo'),
});
export type ChannelAssetEntry = z.infer<typeof ChannelAssetEntrySchema>;

export const EpisodeHistoryEntrySchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(1),
  recordedAt: z.string().min(1),
  durationSec: z.number().positive(),
  themeId: ThemeIdSchema.optional(),
  openingComponent: z.string().optional(),
  closingComponent: z.string().optional(),
  topComponents: z.array(z.string()).default([]),
  modeRatios: z.object({
    library: z.number().min(0).max(1),
    mediaFrame: z.number().min(0).max(1),
    custom: z.number().min(0).max(1),
    none: z.number().min(0).max(1),
  }),
});
export type EpisodeHistoryEntry = z.infer<typeof EpisodeHistoryEntrySchema>;

export const ChannelVisualBudgetSchema = z.object({
  maxMediaFrameRatio: z.number().min(0.1).max(1).default(0.35),
  maxCustomRatio: z.number().min(0.05).max(1).default(0.25),
});
export type ChannelVisualBudget = z.infer<typeof ChannelVisualBudgetSchema>;

export const ChannelProfileSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  channelName: z.string().min(1).default('AI Talking-Head Channel'),
  defaultThemeId: ThemeIdSchema.default('espresso-amber'),
  defaultSubtitleStyle: SubtitleStyleSchema.default('dark-pill'),
  cooldownEpisodes: z.number().int().min(0).max(6).default(2),
  visualWeightBudget: ChannelVisualBudgetSchema.default({
    maxMediaFrameRatio: 0.35,
    maxCustomRatio: 0.25,
  }),
  brandAssets: z.record(ChannelAssetEntrySchema).default({}),
  recentEpisodes: z.array(EpisodeHistoryEntrySchema).default([]),
});
export type ChannelProfile = z.infer<typeof ChannelProfileSchema>;
