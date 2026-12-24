/**
 * Machine-enforceable Storyboard Preflight Gates (clean-room MIT):
 * 1. Tail-guard check: beats / cues within < 0.5s of segment end risk being swallowed by transitions
 * 2. Layout & presentation component rotation check: catches monotonous consecutive layouts or overuse > 1/3
 * 3. Face safe-zone overlap check: catches full-screen overlays colliding with detected speaker faceSafeZone
 * 4. Unresolved required media check: warns when approved storyboard references missing media-frame assets
 * 5. Light-theme craft check: catches mismatched dark-pill subtitles on warm-cream theme
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  type ProjectConfig,
  type ChannelComponentTiers,
  type SpeakerLayoutPreset,
  type Storyboard,
  type TranscriptFile,
} from '@studio/schema';
import { resolveOverlaySlotRect } from './slot-layout.ts';
import { buildComponentTierMap, getComponentTier } from './channel-brain.ts';
import { resolveTranscriptProsody } from './audio-prosody.ts';
import { extractClipMediaRefs, getComponentMediaPolicy, isMediaRequiredComponent } from './media-slots.ts';

export type StoryboardLintKind =
  | 'disabled-layout'
  | 'tail-guard'
  | 'layout-rotation'
  | 'layout-diversity'
  | 'component-rotation'
  | 'face-collision'
  | 'unresolved-input'
  | 'light-theme-craft'
  | 'semantic-coverage'
  | 'deprecated-field'
  | 'scene-continuity'
  | 'overlay-density'
  | 'depth-sandwich'
  | 'sequence-pacing'
  | 'camera-monotony'
  | 'crash-zoom-overuse'
  | 'primitive-reinvention'
  | 'jump-cut-continuity'
  | 'component-tier'
  | 'recipe-mismatch'
  | 'visual-density';

export interface StoryboardLintIssue {
  level: 'warning' | 'error';
  kind: StoryboardLintKind;
  segmentId?: string;
  message: string;
}

export interface StoryboardLintReport {
  errors: StoryboardLintIssue[];
  warnings: StoryboardLintIssue[];
  pass: boolean;
}

const NON_PRESENTATION_COMPONENTS = new Set([
  'lower-third',
  'keyword-callout',
  'alert-banner',
  'annotation-cue',
  'icon-pop',
  'clean-heading',
  'title-card',
  'kinetic-phrase',
  'slider-pill',
  'audio-wave-overlay',
]);

const FACE_COLLISION_SLOTS = new Set([
  'overlay-top',
  'overlay-left',
  'overlay-right',
  'column-left',
  'column-right',
  'window-left',
  'window-right',
]);

function rectOverlapArea(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  return (x1 - x0) * (y1 - y0);
}

const HERO_TYPE_IDS = new Set(['clean-heading', 'number-arc-hook', 'title-card', 'kinetic-phrase']);
const TRIPTYCH_IDS = new Set(['kpi-row', 'bento-grid', 'three-step-flow', 'card-flip-reveal', 'tier-compare']);
const CHAPTER_IDS = new Set(['clean-heading', 'title-card', 'chapter-toc', 'title-demote']);

/** Returns a human-readable mismatch reason when a segment's declared recipe structure is not met. */
export function checkRecipeStructure(
  seg: Storyboard['segments'][number],
  hasGlobalChrome = false,
): string | null {
  if (!seg.recipe) return null;
  const seqFirst = seg.bRoll.sequence?.[0];
  const primary = seqFirst?.componentId ?? seg.bRoll.componentId ?? '';
  const placements = [
    seg.bRoll.slotPlacement,
    ...(seg.bRoll.sequence ?? []).map((a) => a.slotPlacement),
    ...(seg.bRoll.overlays ?? []).map((o) => o.slotPlacement),
  ].filter(Boolean) as string[];
  const isFull = seg.speakerLayout === 'full-center' || seg.speakerLayout === 'full-punch-in';
  const isFeather = seg.speakerLayout === 'side-feather-left' || seg.speakerLayout === 'side-feather-right';
  switch (seg.recipe) {
    case 'hero-type':
      return HERO_TYPE_IDS.has(primary)
        ? null
        : `recipe="hero-type"（R1 巨字宣言）主组件应为 ${[...HERO_TYPE_IDS].join(' / ')}，当前为 "${primary || seg.bRoll.mode}"`;
    case 'speaker-sidebar': {
      const sideSlot = placements.some((p) => /^(overlay|column)-(left|right)$/.test(p)) || isFeather;
      if (!(isFull || isFeather)) return 'recipe="speaker-sidebar"（R2 真人侧栏）应使用全屏真人站位（full-center / full-punch-in）或羽化站位';
      return sideSlot ? null : 'recipe="speaker-sidebar"（R2 真人侧栏）需要把文字栏放在 overlay-left/right 或 column-left/right';
    }
    case 'text-window': {
      const hasWindow = placements.some((p) => p.startsWith('window-'));
      const hasColumn = placements.some((p) => p.startsWith('column-'));
      return hasWindow && hasColumn
        ? null
        : 'recipe="text-window"（R3 左文右窗）需要 1 个 window-* 主窗 + 1 个 column-* 文字栏（主窗放素材，文字栏为无卡底纯排印）';
    }
    case 'tutorial-console': {
      const stepper = hasGlobalChrome || Boolean(seg.subTabs);
      const pip = seg.speakerLayout === 'pip-canvas' || seg.speakerLayout === 'pip-corner';
      return stepper && pip
        ? null
        : 'recipe="tutorial-console"（R4 教程控制台）需要 pip-canvas / pip-corner 站位 + stageChrome(stepper) 或 subTabs 常驻步骤导航';
    }
    case 'triptych':
      return TRIPTYCH_IDS.has(primary)
        ? null
        : `recipe="triptych"（R5 三联）主组件应为 ${[...TRIPTYCH_IDS].join(' / ')}，当前为 "${primary || seg.bRoll.mode}"`;
    case 'chapter-page':
      return CHAPTER_IDS.has(primary)
        ? null
        : `recipe="chapter-page"（R6 章节页）主组件应为 ${[...CHAPTER_IDS].join(' / ')}，当前为 "${primary || seg.bRoll.mode}"`;
    default:
      return null;
  }
}

/**
 * Runs deterministic preflight gates on a storyboard before compile/render.
 */
export function lintStoryboard(
  storyboard: Storyboard,
  options?: {
    project?: ProjectConfig | null;
    projectDir?: string;
    transcript?: TranscriptFile | null;
    tailGuardSec?: number;
    disabledLayouts?: SpeakerLayoutPreset[];
    disabledLayoutLevel?: 'error' | 'warning';
    /** Channel component tiers: banned → error, caution without rationale → warning. */
    componentTiers?: ChannelComponentTiers | null;
    /** Severity for banned components (default 'error'; validate --all uses 'warning' for archived episodes). */
    bannedComponentLevel?: 'error' | 'warning';
  },
): StoryboardLintReport {
  const errors: StoryboardLintIssue[] = [];
  const warnings: StoryboardLintIssue[] = [];
  const tailGuardSec =
    options?.tailGuardSec ?? (storyboard.pacingProfile === 'fast-tech' ? 0.35 : 0.5);
  const project = options?.project ?? null;
  const projectDir = options?.projectDir;
  const disabledSet = new Set<SpeakerLayoutPreset>(options?.disabledLayouts ?? []);
  const disabledLayoutLevel = options?.disabledLayoutLevel ?? 'error';
  const segments = storyboard.segments;

  let consecutiveLayout = '';
  let consecutiveLayoutCount = 0;
  let consecutiveComp = '';
  let consecutiveCompCount = 0;
  const presentationCompCounts = new Map<string, number>();
  let crashZoomCount = 0;
  const hasPrimaryActs = (s: Storyboard['segments'][number] | undefined): boolean =>
    Boolean(s && (s.bRoll.mode !== 'none' || (Array.isArray(s.bRoll.sequence) && s.bRoll.sequence.length > 0)));

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const effEnd = seg.endSec;

    // 0. Disabled speaker layout guard (configured in channel-profile.json)
    if (disabledSet.has(seg.speakerLayout)) {
      const issue: StoryboardLintIssue = {
        level: disabledLayoutLevel,
        kind: 'disabled-layout',
        segmentId: seg.id,
        message: `${seg.id}: 站位 "${seg.speakerLayout}" 已在 channel-profile.json 中禁用；请改用当前启用站位（或执行 npm run studio -- layouts enable ${seg.speakerLayout} 恢复）`,
      };
      if (disabledLayoutLevel === 'error') {
        errors.push(issue);
      } else {
        warnings.push(issue);
      }
    }

    // 0a. Paired cross-segment sharedTransition target check (supports single primary & last act of sequence[])
    const lastSeqAct = seg.bRoll.sequence?.[seg.bRoll.sequence.length - 1];
    const outgoingShared = lastSeqAct?.sharedTransition ?? seg.bRoll.sharedTransition;
    if (
      outgoingShared &&
      outgoingShared.role !== 'enter' &&
      (outgoingShared.mode === 'zoom-into-target' ||
        outgoingShared.mode === 'flip-to-next' ||
        outgoingShared.mode === 'extract-box' ||
        outgoingShared.mode === 'swap')
    ) {
      const nextSeg = segments[i + 1];
      const stMode = outgoingShared.mode;
      if (!nextSeg) {
        warnings.push({
          level: 'warning',
          kind: 'scene-continuity',
          segmentId: seg.id,
          message: `${seg.id}: 末尾镜头声明了跨镜匹配切 sharedTransition.mode="${stMode}"，但后续已无下一镜可衔接`,
        });
      } else if ((stMode === 'flip-to-next' || stMode === 'extract-box' || stMode === 'swap') && !hasPrimaryActs(nextSeg)) {
        warnings.push({
          level: 'warning',
          kind: 'scene-continuity',
          segmentId: seg.id,
          message: `${seg.id}: sharedTransition.mode="${stMode}" 需要下一镜 ${nextSeg.id} 挂载新 B-roll 卡槽承接（当前下一镜为 mode="${nextSeg.bRoll.mode}"）`,
        });
      }
    }

    // 0a-2. Intra-segment sequence[] act pacing check
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      const seq = seg.bRoll.sequence;
      for (let k = 0; k < seq.length; k += 1) {
        const act = seq[k]!;
        const actStart = seg.startSec + act.startOffsetSec;
        const actEnd =
          typeof act.endOffsetSec === 'number'
            ? seg.startSec + act.endOffsetSec
            : k < seq.length - 1
              ? seg.startSec + seq[k + 1]!.startOffsetSec
              : seg.endSec;
        if (actEnd - actStart < 0.8) {
          warnings.push({
            level: 'warning',
            kind: 'sequence-pacing',
            segmentId: seg.id,
            message: `${seg.id}.sequence[${k}] 停留仅 ${(actEnd - actStart).toFixed(2)}s（建议 ≥ 0.8s），避免闪屏看不清`,
          });
        }
      }
    }

    const usesCrashZoom =
      seg.cameraMove === 'crash-zoom-punch' ||
      (seg.cameraBeats?.some((b) => b.move === 'crash-zoom-punch') ?? false) ||
      seg.bRoll.enterEffect === 'crash-zoom-punch' ||
      seg.bRoll.componentId === 'media-crash-zoom' ||
      (seg.bRoll.sequence?.some((a) => a.componentId === 'media-crash-zoom' || a.enterEffect === 'crash-zoom-punch') ?? false);
    if (usesCrashZoom) {
      crashZoomCount += 1;
    }

    // 0c. Multi-layer overlay density guard
    const overlayCount = seg.bRoll.overlays?.length ?? 0;
    if (overlayCount > 2) {
      warnings.push({
        level: 'warning',
        kind: 'overlay-density',
        segmentId: seg.id,
        message: `${seg.id}: 单镜同时挂载了 ${overlayCount} 个叠层（建议 ≤ 2 个），避免画面过密分散口播注意力`,
      });
    }

    // 0d. Depth sandwich matte availability guard
    const usesBehindSpeaker =
      seg.bRoll.slotPlacement === 'behind-speaker' ||
      (seg.bRoll.sequence?.some((a) => a.slotPlacement === 'behind-speaker') ?? false) ||
      (seg.bRoll.overlays?.some((ov) => ov.slotPlacement === 'behind-speaker') ?? false);
    if (usesBehindSpeaker && project && !project.aRollMattePath) {
      warnings.push({
        level: 'warning',
        kind: 'depth-sandwich',
        segmentId: seg.id,
        message: `${seg.id}: 使用了 slotPlacement="behind-speaker"（2.5D 景深三明治），但 project.json 未配置 aRollMattePath 人物前景抠像通道；无抠像通道时该层将位于整张 A-roll 背后`,
      });
    }

    // 1. Tail-guard check on bRoll.beats & props.cues
    if (seg.bRoll.mode !== 'none') {
      const beats = seg.bRoll.beats ?? [];
      for (const beat of beats) {
        const remaining = effEnd - beat.atSec;
        if (remaining >= 0 && remaining < tailGuardSec) {
          warnings.push({
            level: 'warning',
            kind: 'tail-guard',
            segmentId: seg.id,
            message: `${seg.id}: 节拍「${beat.label}」(${beat.atSec.toFixed(2)}s) 距镜尾 (${effEnd.toFixed(2)}s) 仅 ${remaining.toFixed(2)}s < ${tailGuardSec}s，易被转场吞掉，建议提前或挪入下镜`,
          });
        }
      }

      const rawCues = (seg.bRoll.props as Record<string, unknown>)?.cues;
      if (Array.isArray(rawCues)) {
        const spanDur = Math.max(0.1, effEnd - seg.startSec);
        for (let ci = 0; ci < rawCues.length; ci += 1) {
          const cueVal = Number(rawCues[ci]);
          if (!Number.isFinite(cueVal)) continue;
          const remaining = spanDur - cueVal;
          if (remaining >= 0 && remaining < tailGuardSec) {
            warnings.push({
              level: 'warning',
              kind: 'tail-guard',
              segmentId: seg.id,
              message: `${seg.id}: props.cues[${ci}] (+${cueVal.toFixed(2)}s) 距镜尾仅 ${remaining.toFixed(2)}s < ${tailGuardSec}s，建议提前落位`,
            });
          }
        }
      }
    }

    // 2. Layout rotation check (allow continuous pip-canvas* / pip-rect-* workbenches)
    if (
      seg.speakerLayout === 'pip-canvas' ||
      seg.speakerLayout === 'pip-canvas-right' ||
      seg.speakerLayout === 'pip-rect-right' ||
      seg.speakerLayout === 'pip-rect-left'
    ) {
      consecutiveLayout = '';
      consecutiveLayoutCount = 0;
    } else if (seg.speakerLayout === consecutiveLayout) {
      consecutiveLayoutCount += 1;
      if (consecutiveLayoutCount === 3) {
        const rotationHints = [
          !disabledSet.has('side-feather-left') || !disabledSet.has('side-feather-right')
            ? 'side-feather-*'
            : null,
          !disabledSet.has('split-primary') || !disabledSet.has('split-secondary') ? 'split-*' : null,
          !disabledSet.has('pip-corner') ? 'pip-corner' : null,
          !disabledSet.has('pip-canvas') ? 'pip-canvas' : null,
        ].filter(Boolean);
        warnings.push({
          level: 'warning',
          kind: 'layout-rotation',
          segmentId: seg.id,
          message: `${seg.id}: 站位 "${seg.speakerLayout}" 已连续使用 ≥3 镜，建议穿插其他站位（如 ${rotationHints.join(' / ')}）保持版式轮换`,
        });
      }
    } else {
      consecutiveLayout = seg.speakerLayout;
      consecutiveLayoutCount = 1;
    }

    // 3. Presentation component rotation & overuse check (exclude persistent world-backdrop)
    const compKey =
      seg.bRoll.slotPlacement === 'world-backdrop'
        ? null
        : seg.bRoll.mode === 'library' && seg.bRoll.componentId
          ? seg.bRoll.componentId
          : null;

    if (compKey && !NON_PRESENTATION_COMPONENTS.has(compKey)) {
      presentationCompCounts.set(compKey, (presentationCompCounts.get(compKey) ?? 0) + 1);
      if (compKey === consecutiveComp) {
        consecutiveCompCount += 1;
        if (consecutiveCompCount === 3) {
          warnings.push({
            level: 'warning',
            kind: 'component-rotation',
            segmentId: seg.id,
            message: `${seg.id}: 呈现组件 "${compKey}" 已连续使用 ≥3 镜，建议换用不同语义呈现形式防视觉疲劳`,
          });
        }
      } else {
        consecutiveComp = compKey;
        consecutiveCompCount = 1;
      }
    } else {
      consecutiveComp = '';
      consecutiveCompCount = 0;
    }

    // 4. Face safe-zone collision check for full-screen overlays (skip when push-pan-* deliberately clears that side)
    const faceZone = project?.faceSafeZone;
    const clearedByPushPan =
      (seg.cameraMove === 'push-pan-left' && (!seg.bRoll.slotPlacement || seg.bRoll.slotPlacement === 'overlay-right')) ||
      (seg.cameraMove === 'push-pan-right' && (!seg.bRoll.slotPlacement || seg.bRoll.slotPlacement === 'overlay-left'));
    if (
      faceZone &&
      !clearedByPushPan &&
      (seg.speakerLayout === 'full-center' || seg.speakerLayout === 'full-punch-in') &&
      seg.bRoll.mode !== 'none'
    ) {
      const slot = seg.bRoll.slotPlacement;
      const overlayRectPct =
        slot && FACE_COLLISION_SLOTS.has(slot)
          ? resolveOverlaySlotRect(storyboard.aspectRatio, seg.speakerLayout, slot)
          : null;

      if (overlayRectPct) {
        const slotNorm = {
          x: overlayRectPct.x / 100,
          y: overlayRectPct.y / 100,
          w: overlayRectPct.w / 100,
          h: overlayRectPct.h / 100,
        };
        const faceArea = Math.max(1e-4, faceZone.w * faceZone.h);
        const overlapRatio = rectOverlapArea(slotNorm, faceZone) / faceArea;
        if (overlapRatio > 0.12) {
          const suggestSide =
            (project?.speakerFocus?.x ?? 0.5) >= 0.5 ? 'overlay-left' : 'overlay-right';
          warnings.push({
            level: 'warning',
            kind: 'face-collision',
            segmentId: seg.id,
            message: `${seg.id}: 叠层槽位 "${slot}" 与实测人脸安全区重叠 ${Math.round(overlapRatio * 100)}%，建议改落负空间 "${suggestSide}"`,
          });
        }
      }
    }

    // 5. Unresolved media asset check once approved (driven by component mediaPolicy: required vs optional)
    if (storyboard.approvedByUser && projectDir) {
      const checkMediaEntries: Array<{
        componentId?: string;
        props?: Record<string, unknown>;
        label: string;
      }> = [];
      if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
        seg.bRoll.sequence.forEach((act, idx) => {
          checkMediaEntries.push({
            componentId: act.componentId,
            props: act.props as Record<string, unknown> | undefined,
            label: `${seg.id}.sequence[${idx}]`,
          });
        });
      } else if (seg.bRoll.mode !== 'none') {
        checkMediaEntries.push({
          componentId: seg.bRoll.componentId,
          props: seg.bRoll.props as Record<string, unknown> | undefined,
          label: seg.id,
        });
      }
      for (const ov of seg.bRoll.overlays ?? []) {
        checkMediaEntries.push({
          componentId: ov.componentId,
          props: ov.props as Record<string, unknown> | undefined,
          label: `${seg.id}(overlay:${ov.componentId})`,
        });
      }

      for (const entry of checkMediaEntries) {
        const policy = getComponentMediaPolicy(entry.componentId);
        const refs = extractClipMediaRefs(entry.componentId, entry.props);
        if (policy === 'required' && refs.length === 0) {
          warnings.push({
            level: 'warning',
            kind: 'unresolved-input',
            segmentId: seg.id,
            message: `${entry.label}: 实拍素材组件 "${entry.componentId}" 缺少必填素材路径（props.media / props.items[].media），请补充素材或改用矢量组件`,
          });
          continue;
        }
        for (const ref of refs) {
          const resolved = path.isAbsolute(ref.src) ? ref.src : path.resolve(projectDir, ref.src);
          if (!fs.existsSync(resolved)) {
            const hint =
              policy === 'optional'
                ? '请补充文件或留空走组件自带卡片兜底'
                : '请先补充素材或改用降级方案';
            warnings.push({
              level: 'warning',
              kind: 'unresolved-input',
              segmentId: seg.id,
              message: `${entry.label}: "${entry.componentId}" (${ref.fieldPath}) 引用的素材文件不存在 (${ref.src})，${hint}`,
            });
          }
        }
      }
    }
    if (storyboard.approvedByUser && projectDir && seg.backdropMedia?.src) {
      const bgSrc = seg.backdropMedia.src;
      const resolvedBg = path.isAbsolute(bgSrc) ? bgSrc : path.resolve(projectDir, bgSrc);
      if (!fs.existsSync(resolvedBg)) {
        warnings.push({
          level: 'warning',
          kind: 'unresolved-input',
          segmentId: seg.id,
          message: `${seg.id}: backdropMedia 引用的氛围底床素材不存在 (${bgSrc})，请补充图片/视频或移除 backdropMedia`,
        });
      }
    }
  }

  // Overall presentation component share > 1/3 when >= 6 segments
  if (crashZoomCount > 2) {
    warnings.push({
      level: 'warning',
      kind: 'crash-zoom-overuse',
      message: `急推节制提醒：全片共使用了 ${crashZoomCount} 次 crash-zoom-punch / media-crash-zoom（建议单期 ≤ 2 次，留给真正需要“点名”的高能爆点，其余推近改用 media-stage focus 或 punch-in）`,
    });
  }
  if (segments.length >= 6) {
    for (const [comp, count] of presentationCompCounts.entries()) {
      if (count / segments.length > 1 / 3 + 1e-6) {
        warnings.push({
          level: 'warning',
          kind: 'component-rotation',
          message: `全片轮换提醒：呈现组件 "${comp}" 出现 ${count}/${segments.length} 镜（超过 1/3 上限），建议分散使用多类呈现形式`,
        });
      }
    }
  }

  // 6. Light-theme subtitle craft reminder
  const resolvedTheme = storyboard.themeId ?? project?.themeId;
  const resolvedSubStyle = storyboard.subtitleStyle ?? project?.subtitleStyle;
  if (resolvedTheme === 'warm-cream' && resolvedSubStyle === 'dark-pill') {
    warnings.push({
      level: 'warning',
      kind: 'light-theme-craft',
      message: `warm-cream 浅奶油皮肤不建议配深黑底 dark-pill 字幕，推荐改用 "soft-paper" 或 "float-clean"`,
    });
  }

  // 6b. Layout diversity advisory on medium/long episodes (exempt fast-tech 3-camera minimalism)
  if (segments.length >= 8 && storyboard.pacingProfile !== 'fast-tech') {
    const distinctLayouts = new Set(segments.map((s) => s.speakerLayout));
    if (distinctLayouts.size <= 2) {
      const divHints = [
        !disabledSet.has('side-feather-left') || !disabledSet.has('side-feather-right')
          ? 'side-feather-*'
          : null,
        !disabledSet.has('split-primary') || !disabledSet.has('split-secondary') ? 'split-*' : null,
        !disabledSet.has('pip-corner') ? 'pip-corner' : null,
        !disabledSet.has('pip-canvas') ? 'pip-canvas' : null,
        !disabledSet.has('center-wings') ? 'center-wings' : null,
        !disabledSet.has('pip-rect-right') || !disabledSet.has('pip-rect-left') ? 'pip-rect-*' : null,
      ].filter(Boolean);
      warnings.push({
        level: 'warning',
        kind: 'layout-diversity',
        message: `站位多样性提醒：全片 ${segments.length} 镜仅使用了 ${distinctLayouts.size} 种站位（${Array.from(distinctLayouts).join(' / ')}），建议按修辞意图穿插 ${divHints.join(' / ')} 丰富视觉节奏`,
      });
    }
  }

  // 7. Semantic capability coverage advisories when transcript is provided (all suppressible via directorNotes)
  if (options?.transcript && options.transcript.cues.length > 0) {
    const allText = options.transcript.cues.map((c) => c.text).join('\n');
    const usedComps = new Set<string>();
    let hasMediaFrameOrEvidence = false;
    for (const seg of segments) {
      if (seg.bRoll.componentId) {
        usedComps.add(seg.bRoll.componentId);
        if (isMediaRequiredComponent(seg.bRoll.componentId)) hasMediaFrameOrEvidence = true;
      }
      if (Array.isArray(seg.bRoll.sequence)) {
        for (const act of seg.bRoll.sequence) {
          if (act.componentId) {
            usedComps.add(act.componentId);
            if (isMediaRequiredComponent(act.componentId)) hasMediaFrameOrEvidence = true;
          }
        }
      }
      if (Array.isArray(seg.bRoll.overlays)) {
        for (const ov of seg.bRoll.overlays) {
          usedComps.add(ov.componentId);
          if (isMediaRequiredComponent(ov.componentId)) {
            hasMediaFrameOrEvidence = true;
          }
        }
      }
    }
    const notesJoined = storyboard.directorNotes.join(' ');
    const hasSelfIntro = /(?:大家好[，,\s]*)?(?:我是|我叫)[\u4e00-\u9fa5A-Za-z0-9]{1,8}/.test(allText);
    if (
      hasSelfIntro &&
      !usedComps.has('lower-third') &&
      !/人名条|lower-third|不展示身份|省略自我介绍/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播含自我介绍句，但分镜未安排 lower-third 人名条（如刻意省略请在 directorNotes 说明）`,
      });
    }
    const hasCta = /(?:点赞|一键三连|关注我|订阅频道|评论区(?:留言|扣|领取))/.test(allText);
    if (
      hasCta &&
      !usedComps.has('cta-endcard') &&
      !usedComps.has('platform-cta') &&
      !/不放片尾卡|cta-endcard|platform-cta|省略三连/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播含互动/三连号召句，但分镜未安排 cta-endcard 或 platform-cta 片尾转化卡（如刻意省略请在 directorNotes 说明）`,
      });
    }

    // Multi-step workflow coverage (第一步 + 第二步 + 第三步)
    const hasMultiStep = /第一步/.test(allText) && /第二步/.test(allText) && /第三步/.test(allText);
    const hasProcessStructure =
      storyboard.stageChrome?.style === 'stepper' ||
      segments.some((s) => Boolean(s.subTabs)) ||
      [
        'three-step-flow',
        'timeline-scan',
        'clock-timeline-case',
        'app-dock-hub',
        'io-pipeline',
        'chapter-toc',
        'world-canvas',
      ].some((id) => usedComps.has(id));
    if (
      hasMultiStep &&
      !hasProcessStructure &&
      !/步进|stepper|流程|省略流程/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播含明显多步序数流程（第一步…第三步），建议启用 stageChrome.style="stepper" / subTabs 或流程类组件串联`,
      });
    }

    // Strong quantitative contrast coverage (e.g. 暴涨/翻倍/量级/20小时→30分钟)
    const hasQuantContrast =
      /(?:量级|差距悬殊|暴涨.*\d+倍|翻了?\s*\d+倍|以前.*?\d+.*?(?:小时|天|个月).*?现在.*?\d+.*?(?:分钟|秒|小时))/.test(
        allText,
      );
    const hasQuantVisual = [
      'number-roll',
      'kpi-row',
      'bar-chart-grow',
      'line-chart',
      'rank-bars',
      'comparison-split',
      'slider-pill',
      'big-left',
      'split-flap',
      'stack-count',
      'donut-breakdown',
      'ring-gauge',
      'cell-grid',
      'gauge-meter',
    ].some((id) => usedComps.has(id));
    if (
      hasQuantContrast &&
      !hasQuantVisual &&
      segments.length >= 4 &&
      !/不放数据图|省略图表/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播存在显著量级/效率反差，但全片未使用数据对比组件（如刻意省略请在 directorNotes 说明）`,
      });
    }

    // Real-world UI/webpage evidence coverage
    const hasExplicitRealEvidence = /(?:官网首页|网页截图|后台数据|录屏演示|打开官网|看这个页面)/.test(allText);
    if (
      hasExplicitRealEvidence &&
      !hasMediaFrameOrEvidence &&
      segments.length >= 4 &&
      !/无真实素材|跳过截图|降级矢量|media-stage|media-crash-zoom/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播明确提及官网/后台/录屏实证，但分镜未使用 media-stage / media-crash-zoom 实拍素材组件（如已确认跳过补图请在 directorNotes 说明）`,
      });
    }
  }

  // 8. Camera monotony advisory when prosody high peaks or multiple full-screen segments exist
  if (segments.length >= 6) {
    const staticCount = segments.filter(
      (s) => (s.cameraMove ?? 'static') === 'static' && !(s.cameraBeats && s.cameraBeats.length > 0),
    ).length;
    const fullScreenSegs = segments.filter(
      (s) => s.speakerLayout === 'full-center' || s.speakerLayout === 'full-punch-in',
    );
    const fullScreenCount = fullScreenSegs.length;
    const distinctFullMoves = new Set<string>();
    for (const s of fullScreenSegs) {
      distinctFullMoves.add(s.cameraMove ?? 'static');
      for (const b of s.cameraBeats ?? []) distinctFullMoves.add(b.move);
    }
    const resolvedProsody = resolveTranscriptProsody(projectDir, options?.transcript);
    const highPeakCount =
      resolvedProsody?.emphasisPeaks?.filter((p) => p.strength === 'high').length ?? 0;
    if (staticCount / segments.length > 0.8 && (highPeakCount >= 2 || fullScreenCount >= 3)) {
      warnings.push({
        level: 'warning',
        kind: 'camera-monotony',
        message: `运镜单调提醒：全片 ${staticCount}/${segments.length} 镜均为 static${highPeakCount >= 2 ? `（且声学探针检出 ${highPeakCount} 处高重音峰）` : ''}，建议在全屏/收束段适当运用 punch-in / punch-out / slow-pull / slow-pan / push-pan-* 或长镜头 cameraBeats[] 增强呼吸感`,
      });
    } else if (fullScreenCount >= 4 && distinctFullMoves.size === 1) {
      warnings.push({
        level: 'warning',
        kind: 'camera-monotony',
        message: `运镜单调提醒：全片 ${fullScreenCount} 个全屏真人镜头全部锁定单一运镜 "${Array.from(distinctFullMoves)[0]}"，建议按语速与情绪交替使用 punch-in / punch-out / slow-pull / slow-pan / push-pan-* 或 cameraBeats[]`,
      });
    }
  }

  // 9. Anti-reinvention advisory: detect custom-components hand-coding internal helpers or zero-code annotations
  if (projectDir) {
    const customDir = path.join(projectDir, 'custom-components');
    if (fs.existsSync(customDir)) {
      const usedCustomIds = new Set(
        segments.filter((s) => s.bRoll.mode === 'custom' && s.bRoll.componentId).map((s) => s.bRoll.componentId!),
      );
      const reinventionRules: Array<{ re: RegExp; hint: string }> = [
        { re: /function\s+create(?:Arrow)?Cursor/i, hint: 'bRoll.annotations.cursor 或 KFPrimitives.createCursor' },
        { re: /M0\s+0\s+L0\s+29\s+L7\.5\s+22\.5/, hint: 'bRoll.annotations.cursor / KFPrimitives.sharedProps.cursorArrowPath' },
        { re: /function\s+create(?:Custom)?SpotlightCutout/i, hint: 'media-stage (props.focus) 或 KFPrimitives.createSpotlightCutout' },
        { re: /function\s+create(?:Custom)?CurvedArrow/i, hint: 'bRoll.annotations.callouts[].arrowTo 或 KFPrimitives.createCurvedArrow' },
        { re: /function\s+create(?:Custom)?StickyTag/i, hint: 'bRoll.annotations.callouts[] 或 KFPrimitives.createStickyTag' },
      ];
      for (const compId of usedCustomIds) {
        const jsPath = path.join(customDir, `${compId}.js`);
        if (!fs.existsSync(jsPath)) continue;
        const src = fs.readFileSync(jsPath, 'utf8');
        if (src.includes('KFPrimitives')) continue;
        for (const rule of reinventionRules) {
          if (rule.re.test(src)) {
            warnings.push({
              level: 'warning',
              kind: 'primitive-reinvention',
              message: `自绘组件 "${compId}" 疑似手写了已有标注或底层零件能力，建议优先改用 ${rule.hint}`,
            });
            break;
          }
        }
      }
    }
  }

  // 10. Rough-cut jump-cut continuity check: warn when a continuous full-screen smooth move crosses a major jump cut
  const rcJumpCuts = options?.transcript?.roughCutJumpCuts ?? [];
  if (rcJumpCuts.length > 0) {
    for (const seg of segments) {
      const isFull = seg.speakerLayout === 'full-center' || seg.speakerLayout === 'full-punch-in';
      const isSmoothMove =
        seg.cameraMove === 'slow-push' || seg.cameraMove === 'slow-pull' || seg.cameraMove === 'slow-pan';
      if (!isFull || !isSmoothMove) continue;
      for (const jc of rcJumpCuts) {
        const insideMiddle = jc.atSec > seg.startSec + 0.45 && jc.atSec < seg.endSec - 0.45;
        const significantCut = jc.removedSec >= 1.5 || jc.visualJumpRisk === 'high';
        if (insideMiddle && significantCut) {
          warnings.push({
            level: 'warning',
            kind: 'jump-cut-continuity',
            segmentId: seg.id,
            message: `${seg.id}: 全屏平滑运镜 (${seg.cameraMove}) 中段跨越粗剪大跳切 @${jc.atSec.toFixed(2)}s（删去 ${jc.removedSec.toFixed(1)}s），人像易出现瞬移；建议在此跳切处切分分镜并配合换站位 / punch-in / B-roll 遮蔽`,
          });
        }
      }
    }
  }

  // Composition recipes (R1–R6) structure check + full-bleed single-layer density reminder
  const hasGlobalChrome = Boolean(storyboard.stageChrome?.enabled);
  for (const seg of segments) {
    const issue = checkRecipeStructure(seg, hasGlobalChrome);
    if (issue) {
      warnings.push({ level: 'warning', kind: 'recipe-mismatch', segmentId: seg.id, message: `${seg.id}: ${issue}` });
    }
    const fullBleed = seg.speakerLayout === 'pip-canvas' || seg.speakerLayout === 'cutaway-full-broll';
    const hasSeq = Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length >= 2;
    const layerCount =
      (seg.bRoll.mode !== 'none' || hasSeq ? 1 : 0) +
      (hasSeq ? 1 : 0) +
      (seg.bRoll.overlays?.length ?? 0) +
      (seg.bRoll.annotations ? 1 : 0);
    if (
      fullBleed &&
      (seg.bRoll.mode !== 'none' || hasSeq) &&
      layerCount <= 1 &&
      !seg.recipe &&
      !seg.backdropMedia &&
      !seg.sectionHeader &&
      !hasGlobalChrome
    ) {
      warnings.push({
        level: 'warning',
        kind: 'visual-density',
        segmentId: seg.id,
        message: `${seg.id}: 全出血镜头（${seg.speakerLayout}）只有 1 层主组件，画面易显空；建议按 channel-style-guide.md 选配方（recipe）并补 1 个辅助层（overlays / sequence[] / annotations / column-* 文字栏）、底床（backdropMedia）或常驻导航（stageChrome / sectionHeader）`,
      });
    }
  }

  // Channel component tiers (banned → error, caution without written rationale → warning)
  const tierMap = buildComponentTierMap(options?.componentTiers);
  if (tierMap.size > 0) {
    const RATIONALE_RE = /慎用|理由|因为|为了|必须|只有|唯一|例外/;
    for (const seg of segments) {
      const layers: Array<{ componentId: string; mode?: string; label: string }> = [];
      if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
        for (const act of seg.bRoll.sequence) {
          if (act.componentId) {
            layers.push({ componentId: act.componentId, mode: act.mode, label: '主队列组件' });
          }
        }
      } else if (seg.bRoll.componentId) {
        layers.push({ componentId: seg.bRoll.componentId, mode: seg.bRoll.mode, label: '主组件' });
      }
      for (const ov of seg.bRoll.overlays ?? []) {
        layers.push({ componentId: ov.componentId, mode: ov.mode, label: '叠层' });
      }
      for (const layer of layers) {
        const tier = getComponentTier(tierMap, layer.componentId);
        if (tier === 'banned') {
          const bannedLevel = options?.bannedComponentLevel ?? 'error';
          (bannedLevel === 'error' ? errors : warnings).push({
            level: bannedLevel,
            kind: 'component-tier',
            segmentId: seg.id,
            message: `${seg.id}: ${layer.label} "${layer.componentId}" 已被频道列为禁用（channel-profile.json componentTiers.banned），请换用招牌/常用组件，或用 npm run tier -- clear ${layer.componentId} 解除`,
          });
        } else if (tier === 'caution' && !RATIONALE_RE.test(seg.bRoll.motionRationale ?? '')) {
          warnings.push({
            level: 'warning',
            kind: 'component-tier',
            segmentId: seg.id,
            message: `${seg.id}: ${layer.label} "${layer.componentId}" 属频道慎用组件，请在 bRoll.motionRationale 写明必须使用它的理由（如“慎用理由：……”），否则优先换用招牌/常用组件`,
          });
        }
      }
    }
  }

  return {
    errors,
    warnings,
    pass: errors.length === 0,
  };
}
