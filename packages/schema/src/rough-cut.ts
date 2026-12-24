import { z } from 'zod';
import { BgmMuteWindowSchema } from './audio.ts';

export const RoughCutCutTypeSchema = z.enum([
  'ng-retake',
  'filler-trim',
  'pause-compress',
  'section-break',
  'clean-boundary',
]);
export type RoughCutCutType = z.infer<typeof RoughCutCutTypeSchema>;

export const RoughCutSegmentKindSchema = z.enum(['keep', 'gap', 'insert']);
export type RoughCutSegmentKind = z.infer<typeof RoughCutSegmentKindSchema>;

export const RoughCutPacingPolicySchema = z.object({
  /** Inline pauses shorter than this stay completely untouched (no cutting mid-sentence breathing) */
  inlinePauseKeepMaxSec: z.number().min(0.2).max(2.0).default(0.8),
  /** Inline pauses between KeepMax and GrayMax are judged contextually by LLM/human */
  inlinePauseGrayMaxSec: z.number().min(0.8).max(5.0).default(2.0),
  /** Target duration when compressing dead silence >= GrayMax */
  longPauseTargetSec: z.number().min(0.2).max(1.2).default(0.4),
  /** Section/paragraph breaks >= this threshold are compressed to sectionPauseTargetSec */
  sectionPauseThresholdSec: z.number().min(0.3).max(2.0).default(0.7),
  /** Recommended section break length (split symmetrically around cut boundary) */
  sectionPauseTargetSec: z.number().min(0.25).max(1.0).default(0.42),
  /** Trailing room held after the final word of the video */
  tailHoldSec: z.number().min(0.2).max(2.0).default(0.5),
  /** Audio fade-in/out duration (ms) applied ONLY at real discontinuous cut seams */
  seamFadeMs: z.number().min(5).max(60).default(20),
});
export type RoughCutPacingPolicy = z.infer<typeof RoughCutPacingPolicySchema>;

export const RoughCutSourceFingerprintSchema = z.object({
  sizeBytes: z.number().int().nonnegative(),
  mtimeMs: z.number().nonnegative(),
  durationSec: z.number().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
});
export type RoughCutSourceFingerprint = z.infer<typeof RoughCutSourceFingerprintSchema>;

export const RoughCutEnhancedAudioSchema = z.object({
  path: z.string().min(1),
  offsetMs: z.number().default(0),
  alignedWavPath: z.string().min(1).optional(),
  threePointSpreadMs: z.number().min(0).optional(),
  driftWarning: z.string().optional(),
});
export type RoughCutEnhancedAudio = z.infer<typeof RoughCutEnhancedAudioSchema>;

export const RoughCutSegmentSchema = z
  .object({
    id: z.string().regex(/^rc-\d{2,4}$/, '粗剪段 ID 必须形如 rc-01'),
    kind: RoughCutSegmentKindSchema.default('keep'),
    /** Source timeline start (seconds) for keep/insert segments */
    srcStartSec: z.number().min(0).default(0),
    /** Source timeline end (seconds) for keep/insert segments */
    srcEndSec: z.number().min(0).default(0),
    /** Explicit duration (seconds) for kind="gap" pauses */
    gapDurationSec: z.number().positive().optional(),
    /** Optional external video path for kind="insert" third-party clips */
    insertSrc: z.string().min(1).optional(),
    /** Whether an inserted clip carries original audio (triggers BGM mute window downstream) */
    insertHasAudio: z.boolean().optional(),
    /** Leading text anchor for drift-proof boundary verification (prevents index-based mis-edits) */
    anchorStartText: z.string().optional(),
    /** Trailing text anchor for drift-proof boundary verification */
    anchorEndText: z.string().optional(),
    cutType: RoughCutCutTypeSchema.optional(),
    reason: z.string().optional(),
    fadeInMs: z.number().min(0).max(100).optional(),
    fadeOutMs: z.number().min(0).max(100).optional(),
  })
  .superRefine((seg, ctx) => {
    if (seg.kind === 'gap') {
      if (!seg.gapDurationSec || seg.gapDurationSec <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `段 ${seg.id} (kind="gap") 必须提供正数 gapDurationSec`,
          path: ['gapDurationSec'],
        });
      }
      return;
    }
    if (seg.srcEndSec <= seg.srcStartSec) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `段 ${seg.id} 的 srcEndSec (${seg.srcEndSec}) 必须大于 srcStartSec (${seg.srcStartSec})`,
        path: ['srcEndSec'],
      });
    }
    if (seg.kind === 'insert' && !seg.insertSrc) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `段 ${seg.id} (kind="insert") 必须指定 insertSrc 素材路径`,
        path: ['insertSrc'],
      });
    }
  });
export type RoughCutSegment = z.infer<typeof RoughCutSegmentSchema>;

export const RoughCutDroppedCategorySchema = z.enum([
  'retake',
  'stumble',
  'filler',
  'long-pause',
  'script-diff',
]);
export type RoughCutDroppedCategory = z.infer<typeof RoughCutDroppedCategorySchema>;

export const RoughCutDroppedItemSchema = z.object({
  srcStartSec: z.number().min(0),
  srcEndSec: z.number().positive(),
  text: z.string().default(''),
  category: RoughCutDroppedCategorySchema,
  rationale: z.string().min(1),
});
export type RoughCutDroppedItem = z.infer<typeof RoughCutDroppedItemSchema>;

export const RoughCutScriptDiffSchema = z.object({
  srcStartSec: z.number().min(0),
  srcEndSec: z.number().positive(),
  scriptText: z.string(),
  spokenText: z.string(),
  note: z.string().min(1),
  decision: z.enum(['pending', 'keep-spoken', 'cut']).default('pending'),
});
export type RoughCutScriptDiff = z.infer<typeof RoughCutScriptDiffSchema>;

export const RoughCutTextOverrideSchema = z.object({
  srcStartSec: z.number().min(0),
  srcEndSec: z.number().positive(),
  from: z.string().min(1),
  to: z.string(),
  reason: z.string().optional(),
});
export type RoughCutTextOverride = z.infer<typeof RoughCutTextOverrideSchema>;

export const RoughCutPlanSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'projectId 必须是小写字母或数字开头的 slug'),
  sourceVideo: z.string().min(1),
  sourceFingerprint: RoughCutSourceFingerprintSchema.optional(),
  enhancedAudio: RoughCutEnhancedAudioSchema.optional(),
  scriptPath: z.string().min(1).optional(),
  scriptMode: z.enum(['with-script', 'impromptu']).default('impromptu'),
  approvedByUser: z.boolean().default(false),
  pacingPolicy: RoughCutPacingPolicySchema.default({}),
  segments: z.array(RoughCutSegmentSchema).min(1),
  droppedItems: z.array(RoughCutDroppedItemSchema).default([]),
  scriptDiffs: z.array(RoughCutScriptDiffSchema).default([]),
  textOverrides: z.array(RoughCutTextOverrideSchema).default([]),
  notes: z.array(z.string()).default([]),
});
export type RoughCutPlan = z.infer<typeof RoughCutPlanSchema>;

export const RoughCutMappedSegmentSchema = z.object({
  id: z.string().min(1),
  kind: RoughCutSegmentKindSchema,
  srcStartSec: z.number().min(0),
  srcEndSec: z.number().min(0),
  editedStartSec: z.number().min(0),
  editedEndSec: z.number().positive(),
  durationSec: z.number().positive(),
  cutType: RoughCutCutTypeSchema.optional(),
  anchorStartText: z.string().optional(),
  anchorEndText: z.string().optional(),
  insertSrc: z.string().optional(),
  insertHasAudio: z.boolean().optional(),
});
export type RoughCutMappedSegment = z.infer<typeof RoughCutMappedSegmentSchema>;

export const RoughCutVisualJumpRiskSchema = z.enum(['low', 'mid', 'high']);
export type RoughCutVisualJumpRisk = z.infer<typeof RoughCutVisualJumpRiskSchema>;

export const RoughCutJumpCutSchema = z.object({
  atSec: z.number().min(0),
  prevSegmentId: z.string().min(1),
  nextSegmentId: z.string().min(1),
  prevSrcEndSec: z.number().min(0),
  nextSrcStartSec: z.number().min(0),
  removedSec: z.number().min(0),
  cutType: RoughCutCutTypeSchema.optional(),
  measuredPauseSec: z.number().min(0).optional(),
  visualJumpRisk: RoughCutVisualJumpRiskSchema.default('mid'),
  suggestedVisualMask: z
    .enum(['layout-switch', 'punch-in', 'broll-cutaway', 'keep'])
    .default('layout-switch'),
});
export type RoughCutJumpCut = z.infer<typeof RoughCutJumpCutSchema>;

export const RoughCutLoudnessSchema = z.object({
  integratedLufs: z.number(),
  truePeakDb: z.number().nullable(),
});
export type RoughCutLoudness = z.infer<typeof RoughCutLoudnessSchema>;

export const RoughCutMapSchema = z.object({
  version: z.literal('1.0').default('1.0'),
  projectId: z.string().min(1),
  sourceVideo: z.string().min(1),
  editedVideo: z.string().min(1),
  editedSrt: z.string().min(1),
  originalSrt: z.string().min(1).optional(),
  editedWordsJson: z.string().min(1),
  lockedPlanPath: z.string().min(1),
  lockedPlanHash: z.string().min(1).optional(),
  sourceDurationSec: z.number().positive(),
  editedDurationSec: z.number().positive(),
  removedDurationSec: z.number().min(0),
  compressionRatio: z.number().min(0).max(2),
  segments: z.array(RoughCutMappedSegmentSchema).min(1),
  jumpCuts: z.array(RoughCutJumpCutSchema).default([]),
  bgmMuteWindows: z.array(BgmMuteWindowSchema).default([]),
  loudness: RoughCutLoudnessSchema.optional(),
  generatedAt: z.string().optional(),
});
export type RoughCutMap = z.infer<typeof RoughCutMapSchema>;
