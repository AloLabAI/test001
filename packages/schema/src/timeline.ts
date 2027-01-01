import { z } from 'zod';
import {
  AspectRatioSchema,
  CameraMoveSchema,
  SpeakerLayoutPresetSchema,
  TransitionInSchema,
} from './staging.ts';
import {
  AccentOverrideSchema,
  MotionEngineSchema,
  OpticalLensConfigSchema,
  SpeakerFocusSchema,
  SubtitleStyleSchema,
  ThemeIdSchema,
  TranscriptWordSchema,
} from './project.ts';
import { BgmConfigSchema, SfxCategorySchema, SfxTierSchema } from './audio.ts';

export const SubTabsSchema = z
  .object({
    items: z.array(z.string().min(1)).min(2).max(6),
    activeIndex: z.number().int().min(0),
  })
  .strict();
export type SubTabs = z.infer<typeof SubTabsSchema>;

export const ScrimModeSchema = z.enum(['auto', 'left', 'right', 'none']);
/** soft = default gentle gradient; strong = near-opaque side panel for dense sidebars over busy backgrounds. */
export const ScrimStrengthSchema = z.enum(['soft', 'strong']);
export type ScrimStrength = z.infer<typeof ScrimStrengthSchema>;
export type ScrimMode = z.infer<typeof ScrimModeSchema>;

export const BackdropMediaSchema = z
  .object({
    src: z.string().min(1),
    mediaType: z.enum(['image', 'video']).optional(),
    blurPx: z.number().min(0).max(40).default(14),
    dimOpacity: z.number().min(0).max(0.95).default(0.68),
    kenBurns: z.boolean().default(true),
  })
  .strict();
export type BackdropMedia = z.infer<typeof BackdropMediaSchema>;

export const SectionHeaderSchema = z
  .object({
    index: z.string().min(1).optional(),
    title: z.string().min(1),
  })
  .strict();
export type SectionHeader = z.infer<typeof SectionHeaderSchema>;

export const StageChromeConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    style: z.enum(['editorial', 'macos-bar', 'stepper']).optional(),
    brandLabel: z.string().optional(),
    topicLabel: z.string().optional(),
    brandLogoSrc: z.string().min(1).optional(),
    brandLogoDarkSrc: z.string().min(1).optional(),
    showChapters: z.boolean().default(true),
  })
  .strict();
export type StageChromeConfig = z.infer<typeof StageChromeConfigSchema>;

export const CameraBeatSchema = z
  .object({
    atSec: z.number().min(0),
    move: CameraMoveSchema,
    durSec: z.number().min(0.15).max(15).optional(),
  })
  .strict();
export type CameraBeat = z.infer<typeof CameraBeatSchema>;

export const ChromeCueSchema = z
  .object({
    atSec: z.number().min(0),
    sectionHeader: SectionHeaderSchema.optional(),
    subTabs: SubTabsSchema.optional(),
  })
  .strict();
export type ChromeCue = z.infer<typeof ChromeCueSchema>;

export const StageAnnotationCursorSchema = z
  .object({
    path: z
      .array(
        z
          .object({
            at: z.number().min(0),
            x: z.number().min(0).max(100),
            y: z.number().min(0).max(100),
            shape: z.enum(['arrow', 'pointer', 'grab']).optional(),
          })
          .strict(),
      )
      .min(1),
    clicks: z.array(z.number().min(0)).optional(),
    autoPointer: z.boolean().optional(),
    exitAt: z.number().min(0).optional(),
    size: z.number().min(16).max(96).optional(),
    arc: z.number().min(-0.5).max(0.5).optional(),
    motion: z.enum(['arc', 'spline']).optional(),
    curve: z.enum(['approach', 'strike', 'exit', 'softLand']).optional(),
    maxTiltDeg: z.number().min(0).max(48).optional(),
    tag: z
      .union([
        z.string().min(1),
        z
          .object({
            text: z.string().min(1),
            tone: z.enum(['accent', 'info', 'success', 'warning', 'danger']).optional(),
          })
          .strict(),
      ])
      .optional(),
  })
  .strict();
export type StageAnnotationCursor = z.infer<typeof StageAnnotationCursorSchema>;

export const StageAnnotationCalloutSchema = z
  .object({
    at: z.number().min(0),
    endAt: z.number().positive().optional(),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    text: z.string().min(1),
    subText: z.string().optional(),
    tone: z.enum(['accent', 'danger', 'success', 'info', 'neutral']).optional(),
    tiltDeg: z.number().min(-25).max(25).optional(),
    strikeAt: z.number().min(0).optional(),
    arrowTo: z
      .object({
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
      })
      .strict()
      .optional(),
    bend: z.number().min(-0.6).max(0.6).optional(),
  })
  .strict();
export type StageAnnotationCallout = z.infer<typeof StageAnnotationCalloutSchema>;

export const StageAnnotationsSchema = z
  .object({
    cursor: StageAnnotationCursorSchema.optional(),
    callouts: z.array(StageAnnotationCalloutSchema).max(6).optional(),
  })
  .strict();
export type StageAnnotations = z.infer<typeof StageAnnotationsSchema>;

export const StageAnnotationClipSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  segmentId: z.string(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  cursor: StageAnnotationCursorSchema.optional(),
  callouts: z.array(StageAnnotationCalloutSchema).max(6).optional(),
});
export type StageAnnotationClip = z.infer<typeof StageAnnotationClipSchema>;

export const ARollCameraSegmentSchema = z.object({
  segmentId: z.string(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  layout: SpeakerLayoutPresetSchema,
  cameraMove: CameraMoveSchema,
  cameraBeats: z.array(CameraBeatSchema).optional(),
  transitionIn: TransitionInSchema,
  chapter: z.string().optional(),
  subTabs: SubTabsSchema.optional(),
  scrim: ScrimModeSchema.optional(),
  scrimStrength: ScrimStrengthSchema.optional(),
  accentOverride: AccentOverrideSchema.optional(),
  themeOverride: ThemeIdSchema.optional(),
  opticalLens: OpticalLensConfigSchema.optional(),
  backdropMedia: BackdropMediaSchema.optional(),
  sectionHeader: SectionHeaderSchema.optional(),
  chromeCues: z.array(ChromeCueSchema).optional(),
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
  'caret-wipe',
  'line-carry',
  'pullback-cool',
  'crash-zoom-punch',
]);
export type SlotMotionEffect = z.infer<typeof SlotMotionEffectSchema>;

export const StageRectSchema = z
  .object({
    x: z.number().min(-50).max(150),
    y: z.number().min(-50).max(150),
    w: z.number().positive().max(150),
    h: z.number().positive().max(150),
  })
  .strict();
export type StageRect = z.infer<typeof StageRectSchema>;

export const SharedTransitionModeSchema = z.enum([
  'dock',
  'absorb',
  'expand-from',
  'zoom-into-target',
  'flip-to-next',
  'extract-box',
  'swap',
  'demote-backdrop',
]);
export type SharedTransitionMode = z.infer<typeof SharedTransitionModeSchema>;

export const SharedTransitionSchema = z
  .object({
    mode: SharedTransitionModeSchema.default('dock'),
    // Phase role: 'exit' runs across clip.endSec (default for dock/absorb/zoom-into-target/flip-to-next/extract-box/swap/demote-backdrop);
    // 'enter' runs across clipStart (default for expand-from, or auto-stamped onto incoming paired clip by compiler)
    role: z.enum(['exit', 'enter']).optional(),
    targetRect: StageRectSchema.optional(),
    originRect: StageRectSchema.optional(),
    // Compiler-injected partner slot rect so flip-to-next / swap can morph seamlessly across different slot geometries
    partnerRect: StageRectSchema.optional(),
    durSec: z.number().min(0.2).max(1.4).default(0.48),
    borderRadiusPx: z.number().min(0).max(200).default(16),
    // dock/absorb option: set false to suppress outer-slot drop-shadow on transparent/frameless slots (also auto-suppressed when borderRadiusPx === 0)
    shadow: z.boolean().optional(),
    tiltDeg: z.number().min(-35).max(35).optional(),
    keepVisibleUntilSec: z.number().positive().optional(),
    // absorb option: keep original slot in place while a visual clone flies into the target slot
    keepSource: z.boolean().optional(),
    // demote-backdrop options: scale/dim/blur (light themes automatically suppress blur to prevent gray haze)
    scale: z.number().min(0.4).max(1.2).optional(),
    dimOpacity: z.number().min(0).max(0.95).optional(),
    blurPx: z.number().min(0).max(32).optional(),
    // flip-to-next options: 3D flip axis ('y' horizontal flip | 'x' vertical deck flip) & direction (1 | -1)
    axis: z.enum(['y', 'x']).optional(),
    direction: z.union([z.literal(1), z.literal(-1)]).optional(),
    // zoom-into-target option: explicit punch-through scale multiplier (auto-derived from targetRect when omitted)
    zoomScale: z.number().min(1.4).max(6).optional(),
    // extract-box option: crisp --kf-color-accent detachment rim while lifting off outgoing page (default true)
    accentRim: z.boolean().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.mode === 'dock' && !val.targetRect) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetRect'],
        message: 'sharedTransition.mode = "dock" 必须提供目标矩形 targetRect（支持停靠角落、底条让位或横向扩宽）',
      });
    }
  });
export type SharedTransition = z.infer<typeof SharedTransitionSchema>;

export const StageDimConfigSchema = z
  .object({
    opacity: z.number().min(0.1).max(0.95).default(0.68),
    blurPx: z.number().min(0).max(28).optional(),
    fadeInSec: z.number().min(0).max(1.2).default(0.32),
    fadeOutSec: z.number().min(0).max(1.2).default(0.28),
    keepAvatarBright: z.boolean().default(true),
  })
  .strict();
export type StageDimConfig = z.infer<typeof StageDimConfigSchema>;

export const StageDimSchema = z.union([z.boolean(), StageDimConfigSchema]);
export type StageDim = z.infer<typeof StageDimSchema>;

export const SlotPlacementSchema = z.enum([
  'world-backdrop',
  'primary',
  'sidecar',
  'overlay-bottom',
  'overlay-bottom-center',
  'overlay-top',
  'overlay-left',
  'overlay-right',
  'overlay-center',
  'behind-speaker',
  'fullscreen',
  // Composition-recipe slots (R3 text-window etc.): narrow typographic column + main media window
  'column-left',
  'column-right',
  'window-left',
  'window-right',
]);
export type SlotPlacement = z.infer<typeof SlotPlacementSchema>;

export const BRollClipSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  segmentId: z.string(),
  role: z.enum(['primary', 'overlay']).optional(),
  mode: z.enum(['library', 'custom']),
  componentId: z.string().min(1),
  variant: z.string().optional(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  animateDurSec: z.number().positive(),
  slotPlacement: SlotPlacementSchema.default('primary'),
  props: z.record(z.unknown()).default({}),
  enterEffect: SlotMotionEffectSchema.optional(),
  exitEffect: SlotMotionEffectSchema.optional(),
  sharedTransition: SharedTransitionSchema.optional(),
  sharedTransitionIn: SharedTransitionSchema.optional(),
  /** Full-stage intra-shot dim veil underneath this clip (lifts clip above dim while keeping PiP avatar, chrome & subtitles crisp). */
  stageDim: StageDimSchema.optional(),
  absorbToPrimary: z.boolean().optional(),
  exitFadeSec: z.number().min(0).max(1).default(0.28),
  /** Manual slot type-scale override (bypasses the automatic slot-aware factor). */
  typeScale: z.number().min(0.8).max(2.2).optional(),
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
  themeId: ThemeIdSchema.default('matte-charcoal'),
  subtitleStyle: SubtitleStyleSchema.default('dark-pill'),
  mascotSrc: z.string().min(1).optional(),
  motionEngine: MotionEngineSchema.default('mit'),
  filmTexture: z.boolean().default(true),
  opticalLens: OpticalLensConfigSchema.optional(),
  stageChrome: StageChromeConfigSchema.optional(),
  aRoll: z.object({
    src: z.string().min(1),
    matteSrc: z.string().min(1).optional(),
    speakerFocus: SpeakerFocusSchema.default({ x: 0.5, y: 0.35 }),
    segments: z.array(ARollCameraSegmentSchema).min(1),
  }),
  bRollTrack: z.array(BRollClipSchema),
  annotationTrack: z.array(StageAnnotationClipSchema).optional(),
  subtitleTrack: z.array(SubtitleRenderCueSchema),
  wordsPath: z.string().min(1).optional(),
  words: z.array(TranscriptWordSchema).optional(),
  audioTrack: z.array(AudioClipSchema).default([]),
  audioMix: AudioMixConfigSchema.optional(),
});
export type Timeline = z.infer<typeof TimelineSchema>;
