import { z } from 'zod';

export const SfxCategorySchema = z.enum([
  // Structural & rhythm
  'whoosh',
  'impact',
  'riser',
  'up',
  'rewind',
  'scratch',
  'glitch',
  // Emphasis & UI
  'ding',
  'sparkle',
  'correct',
  'wrong',
  'notify',
  'tick',
  'pop',
  'appear',
  'dismiss',
  'click',
  'toggle',
  'typing',
  'camera',
  'paper',
  'flip',
  'stamp',
  // Mood & accent
  'question',
  'suspense',
  'win',
  'coin',
  'lock',
  'scan',
  'scroll',
]);
export type SfxCategory = z.infer<typeof SfxCategorySchema>;

export const SfxTierSchema = z.enum(['main', 'support', 'ambient']);
export type SfxTier = z.infer<typeof SfxTierSchema>;

export const SfxAlignSchema = z.enum(['start', 'peak']);
export type SfxAlign = z.infer<typeof SfxAlignSchema>;

export const SfxSizeSchema = z.enum(['s', 'm', 'l']);
export type SfxSize = z.infer<typeof SfxSizeSchema>;

export const SfxCueSchema = z.object({
  at: z.number().min(0),
  cat: SfxCategorySchema,
  tier: SfxTierSchema.default('main'),
  align: SfxAlignSchema.optional(),
  size: SfxSizeSchema.optional(),
  pick: z.number().int().positive().optional(),
  db: z.number().min(-24).max(12).optional(),
  len: z.number().positive().optional(),
  note: z.string().optional(),
  segmentId: z.string().optional(),
});
export type SfxCue = z.infer<typeof SfxCueSchema>;

export const BgmMuteWindowSchema = z.object({
  startSec: z.number().min(0),
  endSec: z.number().positive(),
});
export type BgmMuteWindow = z.infer<typeof BgmMuteWindowSchema>;

export const BgmConfigSchema = z.object({
  src: z.string().min(1).optional(),
  introSrc: z.string().min(1).optional(),
  loopSrc: z.string().min(1).optional(),
  diffDb: z.number().min(0).max(24).default(5.4),
  duckRatio: z.number().min(1).max(8).default(2.0),
  duckThreshold: z.number().min(0.005).max(0.5).default(0.05),
  targetLufs: z.number().min(-24).max(-8).default(-14),
  truePeakDb: z.number().min(-6).max(-0.5).default(-1.5),
  gainDb: z.number().min(-12).max(12).default(0),
  muteWindows: z.array(BgmMuteWindowSchema).default([]),
});
export type BgmConfig = z.infer<typeof BgmConfigSchema>;

export const AudioPlanSchema = z.object({
  enabled: z.boolean().default(true),
  autoFromStoryboard: z.boolean().default(false),
  seed: z.number().int().min(1).default(7),
  sfxGain: z.number().min(0).max(1.5).default(0.55),
  cues: z.array(SfxCueSchema).default([]),
  bgm: BgmConfigSchema.optional(),
});
export type AudioPlan = z.infer<typeof AudioPlanSchema>;
