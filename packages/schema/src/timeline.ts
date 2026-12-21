import { z } from 'zod';
import {
  AspectRatioSchema,
  CameraMoveSchema,
  SpeakerLayoutPresetSchema,
  TransitionInSchema,
} from './staging.ts';
import { MotionEngineSchema, SpeakerFocusSchema, SubtitleStyleSchema, ThemeIdSchema } from './project.ts';
import { BgmConfigSchema, SfxCategorySchema, SfxTierSchema } from './audio.ts';

export const SubTabsSchema = z.object({
  items: z.array(z.string().min(1)).min(2).max(6),
  activeIndex: z.number().int().min(0),
});
export type SubTabs = z.infer<typeof SubTabsSchema>;

export const ScrimModeSchema = z.enum(['auto', 'left', 'right', 'none']);
export type ScrimMode = z.infer<typeof ScrimModeSchema>;

export const StageChromeConfigSchema = z.object({
  enabled: z.boolean().default(true),
  brandLabel: z.string().optional(),
  topicLabel: z.string().optional(),
  showChapters: z.boolean().default(true),
});
export type StageChromeConfig = z.infer<typeof StageChromeConfigSchema>;

export const ARollCameraSegmentSchema = z.object({
  segmentId: z.string(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  layout: SpeakerLayoutPresetSchema,
  cameraMove: CameraMoveSchema,
  transitionIn: TransitionInSchema,
  chapter: z.string().optional(),
  subTabs: SubTabsSchema.optional(),
  scrim: ScrimModeSchema.optional(),
});
export type ARollCameraSegment = z.infer<typeof ARollCameraSegmentSchema>;

export const SlotMotionEffectSchema = z.enum([
  'none',
  'fade',
  'curtain-up',
  'push-from-left',
  'push-from-right',
  'drop-from-top',
  'slide-left-in',
  'slide-left-out',
  'slide-right-in',
  'slide-right-out',
  'wipe-up',
  'wipe-left',
  'wipe-right',
  'carousel-left',
  'carousel-right',
  'carousel-up',
  'carousel-down',
  'iris-reveal',
  'zoom-through',
  'page-peel',
  'rack-focus',
]);
export type SlotMotionEffect = z.infer<typeof SlotMotionEffectSchema>;

export const SharedTransitionSchema = z.object({
  targetRect: z.object({
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    w: z.number().positive().max(100),
    h: z.number().positive().max(100),
  }),
  durSec: z.number().min(0.2).max(1.2).default(0.48),
  borderRadiusPx: z.number().min(0).max(120).default(16),
  keepVisibleUntilSec: z.number().positive().optional(),
});
export type SharedTransition = z.infer<typeof SharedTransitionSchema>;

export const SceneCameraTargetSchema = z.object({
  x: z.number().min(0).max(100).optional(),
  y: z.number().min(0).max(100).optional(),
  scale: z.number().min(0.25).max(4).optional(),
});
export type SceneCameraTarget = z.infer<typeof SceneCameraTargetSchema>;

export const SceneCueSchema = z.object({
  atSec: z.number().min(0),
  segmentId: z.string().min(1),
  state: z.string().min(1).optional(),
  label: z.string().min(1).optional(),
  camera: SceneCameraTargetSchema.optional(),
  data: z.record(z.unknown()).optional(),
});
export type SceneCue = z.infer<typeof SceneCueSchema>;

export const SlotPlacementSchema = z.enum([
  'primary',
  'overlay-bottom',
  'overlay-top',
  'overlay-left',
  'overlay-right',
  'behind-speaker',
  'fullscreen',
]);
export type SlotPlacement = z.infer<typeof SlotPlacementSchema>;

export const BRollClipSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  segmentId: z.string(),
  sceneId: z.string().min(1).optional(),
  mode: z.enum(['library', 'media-frame', 'custom']),
  componentId: z.string().min(1),
  variant: z.string().optional(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  animateDurSec: z.number().positive(),
  slotPlacement: SlotPlacementSchema.default('primary'),
  props: z.record(z.unknown()).default({}),
  sceneCues: z.array(SceneCueSchema).optional(),
  enterEffect: SlotMotionEffectSchema.optional(),
  exitEffect: SlotMotionEffectSchema.optional(),
  sharedTransition: SharedTransitionSchema.optional(),
  exitFadeSec: z.number().min(0).max(1).default(0.28),
});
export type BRollClip = z.infer<typeof BRollClipSchema>;

export const SubtitleRenderCueSchema = z.object({
  index: z.number().int().positive(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  rawText: z.string(),
  lines: z.array(z.string()).min(1).max(2),
  emphasisWords: z.array(z.string()).default([]),
  avoidCollision: z.boolean().default(false),
});
export type SubtitleRenderCue = z.infer<typeof SubtitleRenderCueSchema>;

// Phase 2 SFX / beat-sync / BGM track (backward compatible with legacy minimal entries)
export const AudioClipSchema = z.object({
  id: z.string(),
  kind: z.enum(['bgm', 'sfx']),
  src: z.string(),
  startSec: z.number().min(0),
  durationSec: z.number().positive(),
  volume: z.number().min(0).max(2).default(0.5),
  atSec: z.number().min(0).optional(),
  peakAtSec: z.number().min(0).optional(),
  cat: SfxCategorySchema.optional(),
  tier: SfxTierSchema.optional(),
  pitch: z.number().min(0.5).max(2).optional(),
  db: z.number().optional(),
  cut: z.boolean().optional(),
  note: z.string().optional(),
  segmentId: z.string().optional(),
});
export type AudioClip = z.infer<typeof AudioClipSchema>;

export const AudioMixConfigSchema = z.object({
  seed: z.number().int().min(1).default(7),
  sfxGain: z.number().min(0).max(1.5).default(0.55),
  bgm: BgmConfigSchema.optional(),
});
export type AudioMixConfig = z.infer<typeof AudioMixConfigSchema>;

export const TimelineSchema = z.object({
  version: z.literal('1.0'),
  projectId: z.string().min(1),
  title: z.string().min(1),
  aspectRatio: AspectRatioSchema,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().int().min(24).max(60).default(30),
  durationSec: z.number().positive(),
  themeId: ThemeIdSchema.default('light'),
  subtitleStyle: SubtitleStyleSchema.default('dark-pill'),
  mascotSrc: z.string().min(1).optional(),
  motionEngine: MotionEngineSchema.default('mit'),
  filmTexture: z.boolean().default(true),
  stageChrome: StageChromeConfigSchema.optional(),
  aRoll: z.object({
    src: z.string().min(1),
    matteSrc: z.string().min(1).optional(),
    speakerFocus: SpeakerFocusSchema.default({ x: 0.5, y: 0.35 }),
    segments: z.array(ARollCameraSegmentSchema).min(1),
  }),
  bRollTrack: z.array(BRollClipSchema),
  subtitleTrack: z.array(SubtitleRenderCueSchema),
  audioTrack: z.array(AudioClipSchema).default([]),
  audioMix: AudioMixConfigSchema.optional(),
});
export type Timeline = z.infer<typeof TimelineSchema>;
