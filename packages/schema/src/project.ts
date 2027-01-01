import { z } from 'zod';
import { AspectRatioSchema } from './staging.ts';

export const ThemeIdSchema = z.enum([
  'light',
  'dark',
  'tech-dark',
  'creator-warm',
  'tech-light',
  'warm-cream',
  'espresso-amber',
  'studio-obsidian',
  'matte-charcoal',
  'smoked-ember',
]);
export type ThemeId = z.infer<typeof ThemeIdSchema>;

export const AccentOverrideSchema = z.enum([
  'purple',
  'coral',
  'amber',
  'emerald',
  'sky',
  'rose',
]);
export type AccentOverride = z.infer<typeof AccentOverrideSchema>;

export const SubtitleStyleSchema = z.enum([
  'dark-pill',
  'soft-paper',
  'float-clean',
  'cinema-clean',
]);
export type SubtitleStyle = z.infer<typeof SubtitleStyleSchema>;

export const MotionEngineSchema = z.enum(['mit', 'gsap']);
export type MotionEngine = z.infer<typeof MotionEngineSchema>;

export const OpticalLensPresetSchema = z.enum([
  'off',
  'subtle-glass',
  'macro-screen',
  'crt-soft',
]);
export type OpticalLensPreset = z.infer<typeof OpticalLensPresetSchema>;

export const OpticalLensObjectSchema = z
  .object({
    preset: OpticalLensPresetSchema.default('subtle-glass'),
    strength: z.number().min(0).max(1.5).optional(),
    vignette: z.number().min(0).max(1).optional(),
    chroma: z.number().min(0).max(1).optional(),
    scanlines: z.number().min(0).max(1).optional(),
    reflection: z.number().min(0).max(1).optional(),
  })
  .strict();

export const OpticalLensConfigSchema = z.union([
  OpticalLensPresetSchema,
  OpticalLensObjectSchema,
]);
export type OpticalLensConfig = z.infer<typeof OpticalLensConfigSchema>;

export const SpeakerFocusSchema = z.object({
  x: z.number().min(0).max(1).default(0.5),
  y: z.number().min(0).max(1).default(0.35),
});

export const FaceSafeZoneSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  detectRate: z.number().min(0).max(1).optional(),
  sampleCount: z.number().int().positive().optional(),
});
export type FaceSafeZone = z.infer<typeof FaceSafeZoneSchema>;

export const ProjectRoughCutMetaSchema = z.object({
  enabled: z.boolean().default(true),
  sourceVideo: z.string().min(1).optional(),
  enhancedAudioPath: z.string().min(1).optional(),
  audioOffsetMs: z.number().optional(),
  cutPlanPath: z.string().min(1).optional(),
  cutMapPath: z.string().min(1).optional(),
  jumpCutCount: z.number().int().min(0).optional(),
  removedDurationSec: z.number().min(0).optional(),
});
export type ProjectRoughCutMeta = z.infer<typeof ProjectRoughCutMetaSchema>;

export const ProjectConfigSchema = z.object({
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'projectId 必须是小写字母或数字开头的 slug'),
  title: z.string().min(1),
  aspectRatio: AspectRatioSchema,
  fps: z.number().int().min(24).max(60).default(30),
  themeId: ThemeIdSchema.default('matte-charcoal'),
  motionEngine: MotionEngineSchema.default('mit'),
  aRollPath: z.string().min(1),
  srtPath: z.string().min(1),
  durationSec: z.number().positive(),
  sourceWidth: z.number().int().positive(),
  sourceHeight: z.number().int().positive(),
  speakerFocus: SpeakerFocusSchema.default({ x: 0.5, y: 0.35 }),
  faceSafeZone: FaceSafeZoneSchema.optional(),
  aRollMattePath: z.string().min(1).optional(),
  filmTexture: z.boolean().default(true),
  opticalLens: OpticalLensConfigSchema.optional(),
  subtitleStyle: SubtitleStyleSchema.optional(),
  mascotAsset: z.string().min(1).optional(),
  roughCut: ProjectRoughCutMetaSchema.optional(),
  createdAt: z.string().optional(),
});
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

export const TranscriptCueSchema = z.object({
  index: z.number().int().positive(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  text: z.string().min(1),
});
export type TranscriptCue = z.infer<typeof TranscriptCueSchema>;

export const TermConfirmationSchema = z.object({
  cueIndex: z.number().int().positive(),
  startSec: z.number().min(0),
  matched: z.string().min(1),
  suggested: z.string().min(1),
  context: z.string().min(1),
  reason: z.string().default(''),
});
export type TermConfirmation = z.infer<typeof TermConfirmationSchema>;

export const ProsodyEmphasisPeakSchema = z.object({
  atSec: z.number().min(0),
  dbAboveMedian: z.number(),
  strength: z.enum(['mid', 'high']),
  suggestedMove: z.enum(['punch-in', 'accent-cue']),
  cueIndex: z.number().int().positive().optional(),
});
export type ProsodyEmphasisPeak = z.infer<typeof ProsodyEmphasisPeakSchema>;

export const ProsodyPauseBreakSchema = z.object({
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  durationSec: z.number().positive(),
  suggestedAction: z.enum(['reframe-slide', 'beat-pause']),
});
export type ProsodyPauseBreak = z.infer<typeof ProsodyPauseBreakSchema>;

export const ProsodyCuePaceSchema = z.object({
  cueIndex: z.number().int().positive(),
  charsPerSec: z.number().min(0),
  pace: z.enum(['slow', 'normal', 'fast']),
});
export type ProsodyCuePace = z.infer<typeof ProsodyCuePaceSchema>;

export const AudioProsodySchema = z.object({
  sampleRate: z.number().int().positive(),
  windowSec: z.number().positive(),
  medianDb: z.number(),
  emphasisPeaks: z.array(ProsodyEmphasisPeakSchema).default([]),
  pauseBreaks: z.array(ProsodyPauseBreakSchema).default([]),
  paceProfile: z.array(ProsodyCuePaceSchema).default([]),
});
export type AudioProsody = z.infer<typeof AudioProsodySchema>;

export const TranscriptWordSchema = z.object({
  word: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  cueIndex: z.number().int().positive().optional(),
});
export type TranscriptWord = z.infer<typeof TranscriptWordSchema>;

export const TranscriptJumpCutSchema = z.object({
  atSec: z.number().min(0),
  removedSec: z.number().min(0),
  cutType: z.string().optional(),
  visualJumpRisk: z.enum(['low', 'mid', 'high']).optional(),
});
export type TranscriptJumpCut = z.infer<typeof TranscriptJumpCutSchema>;

export const TranscriptFileSchema = z.object({
  projectId: z.string(),
  sourceSrt: z.string(),
  durationSec: z.number().positive(),
  cues: z.array(TranscriptCueSchema).min(1),
  wordsPath: z.string().min(1).optional(),
  words: z.array(TranscriptWordSchema).optional(),
  termConfirmations: z.array(TermConfirmationSchema).optional(),
  prosodyPath: z.string().min(1).optional(),
  prosody: AudioProsodySchema.optional(),
  roughCutJumpCuts: z.array(TranscriptJumpCutSchema).optional(),
});
export type TranscriptFile = z.infer<typeof TranscriptFileSchema>;
