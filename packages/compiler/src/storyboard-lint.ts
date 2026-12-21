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
  type AspectRatio,
  type ProjectConfig,
  type Storyboard,
  type TranscriptFile,
} from '@studio/schema';

export type StoryboardLintKind =
  | 'tail-guard'
  | 'layout-rotation'
  | 'component-rotation'
  | 'face-collision'
  | 'unresolved-input'
  | 'light-theme-craft'
  | 'semantic-coverage'
  | 'deprecated-field'
  | 'scene-continuity'
  | 'overlay-density'
  | 'depth-sandwich';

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
]);

function getOverlaySlotRectPct(
  aspectRatio: AspectRatio,
  slot?: string,
): { x: number; y: number; w: number; h: number } | null {
  if (slot === 'overlay-top') {
    return aspectRatio === '9:16'
      ? { x: 5, y: 5, w: 82, h: 22 }
      : { x: 18, y: 1.5, w: 64, h: 22 };
  }
  if (slot === 'overlay-left') {
    return aspectRatio === '9:16'
      ? { x: 5, y: 10, w: 82, h: 34 }
      : { x: 3.5, y: 12, w: 42, h: 68 };
  }
  if (slot === 'overlay-right') {
    return aspectRatio === '9:16'
      ? { x: 5, y: 10, w: 82, h: 34 }
      : { x: 54.5, y: 12, w: 42, h: 68 };
  }
  return null;
}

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
  },
): StoryboardLintReport {
  const errors: StoryboardLintIssue[] = [];
  const warnings: StoryboardLintIssue[] = [];
  const tailGuardSec = options?.tailGuardSec ?? 0.5;
  const project = options?.project ?? null;
  const projectDir = options?.projectDir;
  const segments = storyboard.segments;

  // Track active spanEndSec & declared persistent sceneIds so continuations aren't falsely penalized
  let activeSpanEnd = -1;
  const declaredSceneIds = new Set<string>();
  const segmentEndById = new Map(segments.map((s) => [s.id, s.endSec]));
  let consecutiveLayout = '';
  let consecutiveLayoutCount = 0;
  let consecutiveComp = '';
  let consecutiveCompCount = 0;
  const presentationCompCounts = new Map<string, number>();

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const isExplicitContinue = seg.bRoll.mode === 'continue';
    const isContinuation =
      isExplicitContinue || (seg.bRoll.mode === 'none' && seg.startSec < activeSpanEnd - 0.05);
    const spanTargetEnd = seg.bRoll.spanToSegmentId ? segmentEndById.get(seg.bRoll.spanToSegmentId) : undefined;
    const effEnd = Math.max(seg.endSec, seg.bRoll.spanEndSec ?? seg.endSec, spanTargetEnd ?? seg.endSec);
    if (effEnd > seg.endSec && effEnd > activeSpanEnd) {
      activeSpanEnd = effEnd;
    }

    if (seg.bRoll.sceneId) {
      declaredSceneIds.add(seg.bRoll.sceneId);
    }

    // 0a. Persistent scene continuity check
    if (isExplicitContinue) {
      if (!seg.bRoll.sceneRef) {
        errors.push({
          level: 'error',
          kind: 'scene-continuity',
          segmentId: seg.id,
          message: `${seg.id}: bRoll.mode="continue" 必须声明 sceneRef 指向前置镜头的 sceneId`,
        });
      } else if (!declaredSceneIds.has(seg.bRoll.sceneRef)) {
        errors.push({
          level: 'error',
          kind: 'scene-continuity',
          segmentId: seg.id,
          message: `${seg.id}: sceneRef="${seg.bRoll.sceneRef}" 在此前分镜中未声明对应的 sceneId`,
        });
      }
    }

    // 0b. Deprecated cameraMove advisory
    if (seg.cameraMove === 'reframe-slide') {
      warnings.push({
        level: 'warning',
        kind: 'deprecated-field',
        segmentId: seg.id,
        message: `${seg.id}: cameraMove="reframe-slide" 已废弃并会被自动规范为 "static"；站位滑移请通过 transitionIn="reframe-slide" 声明`,
      });
    }

    // 0c. Multi-layer overlay density guard
    const overlayCount = (seg.bRoll.overlays?.length ?? 0) + (seg.bRoll.secondaryOverlay ? 1 : 0);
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

    // 2. Layout rotation check (allow continuous pip-canvas* deep-dive whiteboards & spanEndSec continuations)
    if (!isContinuation) {
      if (seg.speakerLayout === 'pip-canvas' || seg.speakerLayout === 'pip-canvas-right') {
        consecutiveLayout = '';
        consecutiveLayoutCount = 0;
      } else if (seg.speakerLayout === consecutiveLayout) {
        consecutiveLayoutCount += 1;
        if (consecutiveLayoutCount === 3) {
          warnings.push({
            level: 'warning',
            kind: 'layout-rotation',
            segmentId: seg.id,
            message: `${seg.id}: 站位 "${seg.speakerLayout}" 已连续使用 ≥3 镜，建议穿插其他站位（如 side-feather-* / split-* / pip-corner）保持版式轮换`,
          });
        }
      } else {
        consecutiveLayout = seg.speakerLayout;
        consecutiveLayoutCount = 1;
      }
    }

    // 3. Presentation component rotation & overuse check
    const compKey =
      seg.bRoll.mode === 'library' && seg.bRoll.componentId
        ? seg.bRoll.componentId
        : seg.bRoll.mode === 'media-frame'
          ? 'media-frame'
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
    } else if (!isContinuation) {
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
      const overlayRectPct = getOverlaySlotRectPct(storyboard.aspectRatio, slot);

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

    // 5. Unresolved media asset check once approved
    if (storyboard.approvedByUser && projectDir && seg.bRoll.mode === 'media-frame') {
      const mediaSrc = (seg.bRoll.props as Record<string, unknown>)?.mediaSrc;
      if (typeof mediaSrc === 'string' && mediaSrc.trim()) {
        const resolved = path.isAbsolute(mediaSrc) ? mediaSrc : path.resolve(projectDir, mediaSrc);
        if (!fs.existsSync(resolved)) {
          warnings.push({
            level: 'warning',
            kind: 'unresolved-input',
            segmentId: seg.id,
            message: `${seg.id}: media-frame 引用的素材文件不存在 (${mediaSrc})，请先补充素材或改用降级方案`,
          });
        }
      }
    }
  }

  // Overall presentation component share > 1/3 when >= 6 segments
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

  // 7. Lightweight semantic coverage advisory when transcript is provided
  if (options?.transcript && options.transcript.cues.length > 0) {
    const allText = options.transcript.cues.map((c) => c.text).join('\n');
    const usedComps = new Set<string>();
    for (const seg of segments) {
      if (seg.bRoll.componentId) usedComps.add(seg.bRoll.componentId);
      if (seg.bRoll.secondaryOverlay?.componentId) {
        usedComps.add(seg.bRoll.secondaryOverlay.componentId);
      }
      if (Array.isArray(seg.bRoll.overlays)) {
        for (const ov of seg.bRoll.overlays) {
          usedComps.add(ov.componentId);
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
      !/不放片尾卡|cta-endcard|省略三连/.test(notesJoined)
    ) {
      warnings.push({
        level: 'warning',
        kind: 'semantic-coverage',
        message: `语义覆盖提醒：口播含互动/三连号召句，但分镜未安排 cta-endcard 片尾转化卡（如刻意省略请在 directorNotes 说明）`,
      });
    }
  }

  return {
    errors,
    warnings,
    pass: errors.length === 0,
  };
}
