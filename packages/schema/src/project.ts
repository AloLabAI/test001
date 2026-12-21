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
]);
export type ThemeId = z.infer<typeof ThemeIdSchema>;

export const SubtitleStyleSchema = z.enum([
  'dark-pill',
  'soft-paper',
  'float-clean',
]);
export type SubtitleStyle = z.infer<typeof SubtitleStyleSchema>;

export const MotionEngineSchema = z.enum(['mit', 'gsap']);
export type MotionEngine = z.infer<typeof MotionEngineSchema>;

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

export const ProjectConfigSchema = z.object({
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'projectId 必须是小写字母或数字开头的 slug'),
  title: z.string().min(1),
  aspectRatio: AspectRatioSchema,
  fps: z.number().int().min(24).max(60).default(30),
  themeId: ThemeIdSchema.default('light'),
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
  subtitleStyle: SubtitleStyleSchema.optional(),
  mascotAsset: z.string().min(1).optional(),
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

export const TranscriptFileSchema = z.object({
  projectId: z.string(),
  sourceSrt: z.string(),
  durationSec: z.number().positive(),
  cues: z.array(TranscriptCueSchema).min(1),
  termConfirmations: z.array(TermConfirmationSchema).optional(),
  prosody: AudioProsodySchema.optional(),
});
export type TranscriptFile = z.infer<typeof TranscriptFileSchema>;
