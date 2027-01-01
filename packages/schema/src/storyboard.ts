import { z } from 'zod';
import {
  AspectRatioSchema,
  CameraMoveSchema,
  SpeakerLayoutPresetSchema,
  TransitionInSchema,
} from './staging.ts';
import { AccentOverrideSchema, OpticalLensConfigSchema, SubtitleStyleSchema, ThemeIdSchema } from './project.ts';
import { AudioPlanSchema } from './audio.ts';
import {
  BackdropMediaSchema,
  CameraBeatSchema,
  ScrimModeSchema,
  ScrimStrengthSchema,
  SectionHeaderSchema,
  SharedTransitionSchema,
  SlotMotionEffectSchema,
  SlotPlacementSchema,
  StageAnnotationsSchema,
  StageChromeConfigSchema,
  StageDimSchema,
  SubTabsSchema,
} from './timeline.ts';

export const SceneBeatSchema = z
  .object({
    atSec: z.number().min(0),
    label: z.string().min(1),
  })
  .strict();
export type SceneBeat = z.infer<typeof SceneBeatSchema>;

export const RequiredUserInputSchema = z
  .object({
    field: z.string().min(1),
    kind: z.enum(['image', 'video', 'number', 'text', 'brand-asset']),
    prompt: z.string().min(1),
    suggestedFormat: z.string().optional(),
    fallbackIfSkipped: z.string().min(1),
    resolvedValue: z.string().optional(),
  })
  .strict();
export type RequiredUserInput = z.infer<typeof RequiredUserInputSchema>;

export const BRollOverlaySchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(),
    mode: z.enum(['library', 'custom']).default('library'),
    componentId: z.string().min(1),
    variant: z.string().optional(),
    slotPlacement: z
      .enum([
        'sidecar',
        'overlay-bottom',
        'overlay-bottom-center',
        'overlay-top',
        'overlay-left',
        'overlay-right',
        'overlay-center',
        'behind-speaker',
        'column-left',
        'column-right',
        'window-left',
        'window-right',
      ])
      .optional(),
    startOffsetSec: z.number().min(0).max(60).default(0),
    endOffsetSec: z.number().positive().optional(),
    durSec: z.number().positive().optional(),
    enterEffect: SlotMotionEffectSchema.optional(),
    exitEffect: SlotMotionEffectSchema.optional(),
    sharedTransition: SharedTransitionSchema.optional(),
    stageDim: StageDimSchema.optional(),
    props: z.record(z.unknown()).default({}),
    /** Manual type-scale override for this overlay slot (default: automatic slot-aware scale). */
    typeScale: z.number().min(0.8).max(2.2).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (typeof val.endOffsetSec === 'number' && val.endOffsetSec <= val.startOffsetSec) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endOffsetSec'],
        message: 'overlay.endOffsetSec 必须大于 startOffsetSec',
      });
    }
  });
export type BRollOverlay = z.infer<typeof BRollOverlaySchema>;

/**
 * Intra-segment sequential primary slot act (`bRoll.sequence[]`).
 * Strictly serialized in time so at most ONE primary slot is active at any instant `t`.
 */
export const BRollSequenceItemSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(),
    mode: z.enum(['library', 'custom']).default('library'),
    componentId: z.string().min(1),
    variant: z.string().optional(),
    customSpec: z.string().optional(),
    startOffsetSec: z.number().min(0),
    endOffsetSec: z.number().positive().optional(),
    durSec: z.number().positive().optional(),
    cueLeadSec: z.number().min(0).max(0.3).optional(),
    slotPlacement: SlotPlacementSchema.optional(),
    enterEffect: SlotMotionEffectSchema.optional(),
    exitEffect: SlotMotionEffectSchema.optional(),
    sharedTransition: SharedTransitionSchema.optional(),
    stageDim: StageDimSchema.optional(),
    sectionHeader: SectionHeaderSchema.optional(),
    subTabs: SubTabsSchema.optional(),
    props: z.record(z.unknown()).default({}),
    typeScale: z.number().min(0.8).max(2.2).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (typeof val.endOffsetSec === 'number' && val.endOffsetSec <= val.startOffsetSec) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endOffsetSec'],
        message: 'sequence 项的 endOffsetSec 必须大于 startOffsetSec',
      });
    }
  });
export type BRollSequenceItem = z.infer<typeof BRollSequenceItemSchema>;

export const BRollPlanSchema = z
  .object({
    mode: z.enum(['none', 'library', 'custom']),
    componentId: z.string().optional(),
    variant: z.string().optional(),
    customSpec: z.string().optional(),
    durSec: z.number().positive().optional(),
    cueLeadSec: z.number().min(0).max(0.3).optional(),
    snapToBeat: z.boolean().optional(),
    slotPlacement: SlotPlacementSchema.optional(),
    enterEffect: SlotMotionEffectSchema.optional(),
    exitEffect: SlotMotionEffectSchema.optional(),
    sharedTransition: SharedTransitionSchema.optional(),
    stageDim: StageDimSchema.optional(),
    beats: z.array(SceneBeatSchema).optional(),
    props: z.record(z.unknown()).default({}),
    motionRationale: z.string().min(1),
    /** Manual type-scale override for the primary slot (default: automatic slot-aware scale). */
    typeScale: z.number().min(0.8).max(2.2).optional(),
    /** Intra-segment sequential primary slot acts (spatial uniqueness: non-overlapping in time). */
    sequence: z.array(BRollSequenceItemSchema).min(2).max(8).optional(),
    /** Composable multi-layer lightweight overlays mounted on top of (or behind speaker alongside) primary B-roll. */
    overlays: z.array(BRollOverlaySchema).max(4).optional(),
    /** Zero-code stage-level cursor, curved arrows & tilted sticky-note callouts over any component. */
    annotations: StageAnnotationsSchema.optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (Array.isArray(val.sequence) && val.sequence.length > 0) {
      for (let i = 0; i < val.sequence.length - 1; i += 1) {
        const cur = val.sequence[i]!;
        const next = val.sequence[i + 1]!;
        if (next.startOffsetSec <= cur.startOffsetSec) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sequence', i + 1, 'startOffsetSec'],
            message: `bRoll.sequence[${i + 1}].startOffsetSec (${next.startOffsetSec}) 必须严格大于前一项 startOffsetSec (${cur.startOffsetSec})`,
          });
        }
        if (typeof cur.endOffsetSec === 'number' && cur.endOffsetSec > next.startOffsetSec + 0.001) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sequence', i, 'endOffsetSec'],
            message: `bRoll.sequence[${i}].endOffsetSec (${cur.endOffsetSec}) 与下一项 startOffsetSec (${next.startOffsetSec}) 时间重叠，违反“同一时刻主卡槽唯一”约束`,
          });
        }
      }
    } else if (val.mode !== 'none' && !val.componentId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['componentId'],
        message: `bRoll.mode="${val.mode}" 必须提供 componentId`,
      });
    }
  });
export type BRollPlan = z.infer<typeof BRollPlanSchema>;

/**
 * Composition recipes (channel-style-guide.md): pick the shot's layout recipe first, then fill slots.
 *   pure-speaker R0 纯人像呼吸 · hero-type R1 巨字宣言 · speaker-sidebar R2 真人侧栏
 *   text-window R3 左文右窗 · tutorial-console R4 教程控制台 · triptych R5 三联 · chapter-page R6 章节页
 */
export const CompositionRecipeSchema = z.enum([
  'pure-speaker',
  'hero-type',
  'speaker-sidebar',
  'text-window',
  'tutorial-console',
  'triptych',
  'chapter-page',
]);
export type CompositionRecipe = z.infer<typeof CompositionRecipeSchema>;

export const StoryboardSegmentSchema = z
  .object({
    id: z.string().regex(/^seg-\d{2,3}$/, '分镜 ID 必须形如 seg-01'),
    startSec: z.number().min(0),
    endSec: z.number().positive(),
    chapter: z.string().optional(),
    subTabs: SubTabsSchema.optional(),
    scrim: ScrimModeSchema.optional(),
    scrimStrength: ScrimStrengthSchema.optional(),
    recipe: CompositionRecipeSchema.optional(),
    accentOverride: AccentOverrideSchema.optional(),
    themeOverride: ThemeIdSchema.optional(),
    opticalLens: OpticalLensConfigSchema.optional(),
    backdropMedia: BackdropMediaSchema.optional(),
    sectionHeader: SectionHeaderSchema.optional(),
    /** Optional excerpt — when omitted, storyboard-md & suggest auto-derive it from transcript.json cues. */
    transcriptExcerpt: z.string().min(1).optional(),
    visualSubject: z.string().min(1),
    speakerLayout: SpeakerLayoutPresetSchema,
    layoutRationale: z.string().min(1),
    cameraMove: CameraMoveSchema.default('static'),
    /** Optional intra-segment A-roll push/pull rhythm beats for long single-shot segments. */
    cameraBeats: z.array(CameraBeatSchema).max(8).optional(),
    transitionIn: TransitionInSchema.default('hard-cut'),
    bRoll: BRollPlanSchema,
    subtitleEmphasisWords: z.array(z.string()).default([]),
    requiredUserInputs: z.array(RequiredUserInputSchema).default([]),
  })
  .strict()
  .superRefine((seg, ctx) => {
    const segDur = seg.endSec - seg.startSec;
    if (Array.isArray(seg.cameraBeats) && seg.cameraBeats.length > 0) {
      for (let i = 0; i < seg.cameraBeats.length; i += 1) {
        const beat = seg.cameraBeats[i]!;
        if (beat.atSec >= segDur) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['cameraBeats', i, 'atSec'],
            message: `cameraBeats[${i}].atSec (${beat.atSec}s) 超出本镜时长 (${segDur.toFixed(2)}s)`,
          });
        }
        if (i > 0 && beat.atSec <= seg.cameraBeats[i - 1]!.atSec) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['cameraBeats', i, 'atSec'],
            message: `cameraBeats[${i}].atSec 必须严格递增`,
          });
        }
      }
    }
  });
export type StoryboardSegment = z.infer<typeof StoryboardSegmentSchema>;

export const GlobalMotifSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    items: z.array(z.string().min(1)).min(2).max(12),
  })
  .strict();
export type GlobalMotif = z.infer<typeof GlobalMotifSchema>;

export const PacingProfileSchema = z.enum(['standard', 'fast-tech', 'deep-dive']);
export type PacingProfile = z.infer<typeof PacingProfileSchema>;

/** Optional top-down director blueprint declaring episode visual palette, breathing & evidence plan before per-segment authoring. */
export const DirectorPlanSchema = z
  .object({
    visualPalette: z.array(z.string().min(1)).max(16).optional(),
    highlightSpans: z.array(z.string().min(1)).max(6).optional(),
    breatherStrategy: z.string().min(1).optional(),
    evidenceNotes: z.string().min(1).optional(),
  })
  .strict();
export type DirectorPlan = z.infer<typeof DirectorPlanSchema>;

export const StoryboardSchema = z
  .object({
    version: z.literal('1.0'),
    projectId: z.string().min(1),
    title: z.string().min(1),
    aspectRatio: AspectRatioSchema,
    themeId: ThemeIdSchema.optional(),
    opticalLens: OpticalLensConfigSchema.optional(),
    subtitleStyle: SubtitleStyleSchema.optional(),
    pacingProfile: PacingProfileSchema.optional(),
    motif: GlobalMotifSchema.optional(),
    directorPlan: DirectorPlanSchema.optional(),
    durationSec: z.number().positive(),
    approvedByUser: z.boolean().default(false),
    directorNotes: z.array(z.string()).min(1),
    stageChrome: StageChromeConfigSchema.optional(),
    audio: AudioPlanSchema.optional(),
    segments: z.array(StoryboardSegmentSchema).min(1),
  })
  .strict();
export type Storyboard = z.infer<typeof StoryboardSchema>;
