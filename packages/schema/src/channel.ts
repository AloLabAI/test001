import { z } from 'zod';
import { SubtitleStyleSchema, ThemeIdSchema } from './project.ts';
import { SpeakerLayoutPresetSchema } from './staging.ts';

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

export const ChannelTasteRuleCategorySchema = z.enum([
  'rough-cut',
  'visual',
  'pacing',
  'subtitle',
  'audio',
  'component',
  'general',
]);
export type ChannelTasteRuleCategory = z.infer<typeof ChannelTasteRuleCategorySchema>;

export const ChannelTasteRuleSchema = z.object({
  id: z.string().min(1),
  date: z.string().min(1),
  category: ChannelTasteRuleCategorySchema.default('general'),
  rule: z.string().min(1),
  sourceEpisode: z.string().optional(),
});
export type ChannelTasteRule = z.infer<typeof ChannelTasteRuleSchema>;

/**
 * Slot-aware automatic type scale (compiler multiplies component font sizes by a per-slot
 * factor so half-width splits / side overlays no longer shrink text to half size).
 */
export const ChannelTypographySchema = z.object({
  autoScale: z.boolean().default(true),
  exponent: z.number().min(0.5).max(1).default(0.85),
  minScale: z.number().min(1).max(2).default(1.35),
  maxScale: z.number().min(1).max(2.2).default(1.7),
  boost: z.number().min(0.8).max(1.5).default(1),
  displayCap: z.number().min(0.03).max(0.15).default(0.08),
});
export type ChannelTypography = z.infer<typeof ChannelTypographySchema>;

/** Channel component preference tiers (unified ui-lib component ids). */
export const ComponentTierSchema = z.enum(['signature', 'preferred', 'caution', 'banned']);
export type ComponentTier = z.infer<typeof ComponentTierSchema>;

export const ChannelComponentTiersSchema = z.object({
  signature: z.array(z.string().min(1)).default([]),
  preferred: z.array(z.string().min(1)).default([]),
  caution: z.array(z.string().min(1)).default([]),
  banned: z.array(z.string().min(1)).default([]),
});
export type ChannelComponentTiers = z.infer<typeof ChannelComponentTiersSchema>;

export const ChannelProfileSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  channelName: z.string().min(1).default('AI Talking-Head Channel'),
  defaultThemeId: ThemeIdSchema.default('matte-charcoal'),
  defaultSubtitleStyle: SubtitleStyleSchema.default('cinema-clean'),
  cooldownEpisodes: z.number().int().min(0).max(6).default(2),
  visualWeightBudget: ChannelVisualBudgetSchema.default({
    maxMediaFrameRatio: 0.35,
    maxCustomRatio: 0.25,
  }),
  brandAssets: z.record(ChannelAssetEntrySchema).default({}),
  disabledLayouts: z.array(SpeakerLayoutPresetSchema).default([]),
  tasteRules: z.array(ChannelTasteRuleSchema).default([]),
  recentEpisodes: z.array(EpisodeHistoryEntrySchema).default([]),
  typography: ChannelTypographySchema.default({}),
  componentTiers: ChannelComponentTiersSchema.default({}),
});
export type ChannelProfile = z.infer<typeof ChannelProfileSchema>;
