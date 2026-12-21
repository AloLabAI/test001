import { z } from 'zod';
import {
  AspectRatioSchema,
  CameraMoveSchema,
  SpeakerLayoutPresetSchema,
  TransitionInSchema,
} from './staging.ts';
import { SubtitleStyleSchema, ThemeIdSchema } from './project.ts';
import { AudioPlanSchema } from './audio.ts';
import {
  SceneCameraTargetSchema,
  ScrimModeSchema,
  SharedTransitionSchema,
  SlotMotionEffectSchema,
  SlotPlacementSchema,
  StageChromeConfigSchema,
  SubTabsSchema,
} from './timeline.ts';

export const SceneBeatSchema = z.object({
  atSec: z.number().min(0),
  label: z.string().min(1),
});
export type SceneBeat = z.infer<typeof SceneBeatSchema>;

export const RequiredUserInputSchema = z.object({
  field: z.string().min(1),
  kind: z.enum(['image', 'video', 'number', 'text', 'brand-asset']),
  prompt: z.string().min(1),
  suggestedFormat: z.string().optional(),
  fallbackIfSkipped: z.string().min(1),
  resolvedValue: z.string().optional(),
});
export type RequiredUserInput = z.infer<typeof RequiredUserInputSchema>;

export const BRollOverlaySchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(),
  mode: z.enum(['library', 'custom']).default('library'),
  componentId: z.string().min(1),
  variant: z.string().optional(),
  slotPlacement: z
    .enum(['overlay-bottom', 'overlay-top', 'overlay-left', 'overlay-right', 'behind-speaker'])
    .optional(),
  startOffsetSec: z.number().min(0).max(30).default(0),
  durSec: z.number().positive().optional(),
  enterEffect: SlotMotionEffectSchema.optional(),
  exitEffect: SlotMotionEffectSchema.optional(),
  props: z.record(z.unknown()).default({}),
});
export type BRollOverlay = z.infer<typeof BRollOverlaySchema>;

export const BRollPlanSchema = z.object({
  mode: z.enum(['none', 'library', 'media-frame', 'custom', 'continue']),
  componentId: z.string().optional(),
  variant: z.string().optional(),
  customSpec: z.string().optional(),
  durSec: z.number().positive().optional(),
  cueLeadSec: z.number().min(0).max(0.3).optional(),
  snapToBeat: z.boolean().optional(),
  spanEndSec: z.number().positive().optional(),
  spanToSegmentId: z.string().regex(/^seg-\d{2,3}$/).optional(),
  sceneId: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(),
  sceneRef: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(),
  sceneState: z.string().min(1).optional(),
  sceneCamera: SceneCameraTargetSchema.optional(),
  sceneData: z.record(z.unknown()).optional(),
  slotPlacement: SlotPlacementSchema.optional(),
  enterEffect: SlotMotionEffectSchema.optional(),
  exitEffect: SlotMotionEffectSchema.optional(),
  sharedTransition: SharedTransitionSchema.optional(),
  beats: z.array(SceneBeatSchema).optional(),
  props: z.record(z.unknown()).default({}),
  motionRationale: z.string().min(1),
  // Composable multi-layer lightweight overlays mounted on top of (or behind speaker alongside) primary B-roll
  overlays: z.array(BRollOverlaySchema).max(4).optional(),
  // Optional secondary overlay (legacy shorthand, still supported alongside `overlays[]`)
  secondaryOverlay: z
    .object({
      componentId: z.string().min(1),
      variant: z.string().optional(),
      durSec: z.number().positive().optional(),
      props: z.record(z.unknown()).default({}),
    })
    .optional(),
});
export type BRollPlan = z.infer<typeof BRollPlanSchema>;

export const StoryboardSegmentSchema = z.object({
  id: z.string().regex(/^seg-\d{2,3}$/, '分镜 ID 必须形如 seg-01'),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  chapter: z.string().optional(),
  subTabs: SubTabsSchema.optional(),
  scrim: ScrimModeSchema.optional(),
  transcriptExcerpt: z.string().min(1),
  visualSubject: z.string().min(1),
  speakerLayout: SpeakerLayoutPresetSchema,
  layoutRationale: z.string().min(1),
  cameraMove: CameraMoveSchema.default('static'),
  transitionIn: TransitionInSchema.default('hard-cut'),
  bRoll: BRollPlanSchema,
  subtitleEmphasisWords: z.array(z.string()).default([]),
  requiredUserInputs: z.array(RequiredUserInputSchema).default([]),
});
export type StoryboardSegment = z.infer<typeof StoryboardSegmentSchema>;

export const StoryboardSchema = z.object({
  version: z.literal('1.0'),
  projectId: z.string().min(1),
  title: z.string().min(1),
  aspectRatio: AspectRatioSchema,
  themeId: ThemeIdSchema.optional(),
  subtitleStyle: SubtitleStyleSchema.optional(),
  durationSec: z.number().positive(),
  approvedByUser: z.boolean().default(false),
  directorNotes: z.array(z.string()).min(1),
  stageChrome: StageChromeConfigSchema.optional(),
  audio: AudioPlanSchema.optional(),
  segments: z.array(StoryboardSegmentSchema).min(1),
});
export type Storyboard = z.infer<typeof StoryboardSchema>;
