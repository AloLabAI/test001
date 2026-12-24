/**
 * Unified On-Demand Catalog Inspector (MIT).
 *
 * Single-source-of-truth contract & example lookup across ALL visual asset & director grammar layers:
 * - 91 `ui-lib` components (including 4 first-class `media-*` components & 9 `optional` hybrid components):
 *   live-extracted via `node:vm` from `ui-lib/kf.js` + `ui-lib/components/<name>.js`
 * - 9 universal slot-choreography modes (`bRoll.sharedTransition`, intra-segment `sequence[]` & cross-segment) + zero-code `bRoll.annotations` & `cameraBeats[]`
 * - 4 `transitionIn` whitelisted cut types, 23 physical `enterEffect`/`exitEffect` slot effects,
 *   9 active `cameraMove` primitives, and 13 `speakerLayout` staging presets
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { COMPONENT_SEMANTIC_CATALOG, type ComponentSemanticEntry } from './component-semantics.ts';

export type CatalogEntryKind =
  | 'library'
  | 'shared-transition'
  | 'transition'
  | 'slot-effect'
  | 'camera-move'
  | 'speaker-layout';

export interface InspectedCatalogEntry {
  id: string;
  kind: CatalogEntryKind;
  bRollMode: 'library' | 'storyboard-field';
  storyboardField?: string;
  category: string;
  summary: string;
  defaultDur: number;
  variants?: string[];
  defaultVariant?: string;
  mediaPolicy?: 'none' | 'optional' | 'required';
  mediaSlots?: string[];
  recommendedLayouts?: string[];
  requiredAssets?: string;
  semantics?: string[];
  doc: string;
  notFor?: string;
  pitfalls?: string;
  propsSchema?: string;
  example: Record<string, unknown>;
  altExample?: Record<string, unknown>;
}

export interface InspectLookupResult {
  query: string;
  found: boolean;
  entry?: InspectedCatalogEntry;
  suggestions?: string[];
}

const LIBRARY_ALIASES: Record<string, string> = {
  tiltreveal: 'media-stage',
  mediastage: 'media-stage',
  tightframe: 'media-stage',
  focus: 'media-stage',
  marks: 'media-stage',
  phonemockup: 'media-stage',
  devicemockup: 'media-stage',
  crashzoom: 'media-crash-zoom',
  crashzoompunch: 'media-crash-zoom',
  mediacrashzoom: 'media-crash-zoom',
  gridtohero: 'media-grid-hero',
  mediagridhero: 'media-grid-hero',
  livebento: 'media-live-bento',
  medialivebento: 'media-live-bento',
};

interface DirectorGrammarSpec {
  id: string;
  kind: 'shared-transition' | 'transition' | 'slot-effect' | 'camera-move' | 'speaker-layout';
  storyboardField: string;
  group: string;
  summary: string;
  defaultDur: number;
  aliases?: string[];
  recommendedLayouts?: string[];
  whenToUse: string;
  notFor: string;
  pitfalls: string;
  propsSchema?: string;
  example: Record<string, unknown>;
}

export const SHARED_TRANSITION_SPECS: readonly DirectorGrammarSpec[] = [
  {
    id: 'zoom-into-target',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '自动配对跨镜匹配切',
    summary: '局部靶点推穿匹配切（前镜加速推入局部目标框，同动量顺势吐出下镜详情界面）',
    defaultDur: 0.48,
    aliases: ['zoomIntoTarget', '靶点推穿', '局部推穿'],
    recommendedLayouts: ['pip-canvas', 'pip-corner', 'split-primary', 'cutaway-full-broll'],
    whenToUse: '前镜展示总览截图/网格/目录，后镜要“点进去看局部详情/后台界面”时；写在前一镜，编译器自动配对下镜入场。',
    notFor: '全片最后一个镜头或后镜无新画面接手；也不用于纯观点的正反面反转（反转改用 flip-to-next）。',
    pitfalls: '前镜为 media-stage（含 focus）或 media-crash-zoom（含 target）时可省略 targetRect 自动读取末焦点框；仅加速段加微模糊，静止帧严格 0 模糊。',
    propsSchema: '{ mode: "zoom-into-target", targetRect?: { x, y, w, h }, zoomScale?: 1.4..6, durSec?: 0.48 }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'media-stage',
        sharedTransition: {
          mode: 'zoom-into-target',
          targetRect: { x: 54, y: 42, w: 32, h: 28 },
          durSec: 0.48,
        },
      },
    },
  },
  {
    id: 'flip-to-next',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '通用卡槽编排（镜内 + 镜间）',
    summary: '整卡 3D 翻面切槽（支持跨不同尺寸/位置卡槽自动 Rect_A→Rect_B 几何插值，90° 侧身无痕切换组件）',
    defaultDur: 0.54,
    aliases: ['flipToNext', '整卡翻面', '3D翻面切镜', '跨槽反转'],
    recommendedLayouts: ['cutaway-full-broll', 'full-center', 'split-primary', 'split-secondary', 'pip-canvas', 'pip-corner'],
    whenToUse: '强观点反转、全屏 B-roll 切镜反转落位成下镜侧栏卡槽并显现全屏真人、或镜内 sequence[] 两幕翻面切换。',
    notFor: '单镜内部翻转 1–4 张小卡片（改用 ui-lib: card-flip-reveal）；下一镜无承接 B-roll 时勿用。',
    pitfalls: 'axis 支持 "y"（水平翻卡，默认）或 "x"（竖向翻牌），direction 为 1 或 -1；编译器自动双向注入 partnerRect 无需手算坐标。',
    propsSchema: '{ mode: "flip-to-next", axis?: "y"|"x", direction?: 1|-1, durSec?: 0.54 }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'myth-vs-fact',
        sharedTransition: {
          mode: 'flip-to-next',
          axis: 'y',
          direction: 1,
          durSec: 0.54,
        },
      },
    },
  },
  {
    id: 'extract-box',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '通用卡槽编排（镜内 + 镜间）',
    summary: '焦点框原地抽离匹配切（原网页/报表优雅退走，高亮焦点框带强调色边线原地抬起放大成下一主槽）',
    defaultDur: 0.5,
    aliases: ['extractBox', '焦点抽离', '原图抽离'],
    recommendedLayouts: ['pip-canvas', 'pip-corner', 'split-primary', 'split-secondary'],
    whenToUse: '前镜或前幕是网页/论文/报表原图，后幕/后镜把其中高亮的某条数字、指标或模块抽离出来做成组件图解（如 rank-bars / kpi-row / vs-table）。',
    notFor: '无后续承接主槽的末尾镜。',
    pitfalls: '前镜为 media-stage（含 focus）或 media-crash-zoom 时可省略 targetRect 自动继承末焦点框；accentRim 默认 true 使用当前 --kf-color-accent。',
    propsSchema: '{ mode: "extract-box", targetRect?: { x, y, w, h }, accentRim?: boolean, durSec?: 0.50 }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'media-stage',
        sharedTransition: {
          mode: 'extract-box',
          durSec: 0.5,
          accentRim: true,
        },
      },
    },
  },
  {
    id: 'dock',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '通用卡槽编排（镜内 + 镜间）',
    summary: '任意目标框重排/停靠（卡槽平滑缩移至角落停靠、压成底条让位，或半屏横向扩宽成全宽卡）',
    defaultDur: 0.48,
    aliases: ['停靠', '缩略停靠', 'reflow', '卡槽重排'],
    recommendedLayouts: ['pip-canvas', 'cutaway-full-broll', 'split-primary'],
    whenToUse: '镜内 sequence[] 让旧主槽缩到角落/底条给新主角让位，或将左半屏卡片横向扩宽为全宽展示，或跨镜停靠角落留空间锚点。',
    notFor: '需要两卡槽原地互换（改用 swap 或 flip-to-next）。',
    pitfalls: '必须提供 targetRect（舞台百分比 x/y/w/h）；在 sequence[] 内默认保持可见至本镜结束，也可传 keepVisibleUntilSec。',
    propsSchema: '{ mode: "dock", targetRect: { x, y, w, h }, durSec?: 0.48, borderRadiusPx?: 16, keepVisibleUntilSec?: number }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'bento-grid',
        sharedTransition: {
          mode: 'dock',
          targetRect: { x: 4, y: 64, w: 24, h: 24 },
          keepVisibleUntilSec: 12,
        },
      },
    },
  },
  {
    id: 'absorb',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '通用卡槽编排（镜内 + 镜间）',
    summary: '卡槽吸入 / 分身飞入（源卡槽整体飞入或 keepSource:true 克隆分身飞入目标卡槽，支持副槽→主槽及镜内/镜间）',
    defaultDur: 0.48,
    aliases: ['吸入', '融进', '分身飞入', 'clone-fly'],
    recommendedLayouts: ['cutaway-full-broll', 'pip-canvas', 'split-primary'],
    whenToUse: '副卡槽/前幕/前镜素材飞入主卡槽喂料；设 keepSource: true 可让源槽留守原地仅分身飞入目标框。',
    notFor: '普通相邻卡片替换（改用 swap / carousel-left / flip-to-next）。',
    pitfalls: '配对场景及 overlays[] 吸入本镜主槽时可省略 targetRect 自动绑定目标槽坐标；默认 tiltDeg 为 6°。',
    propsSchema: '{ mode: "absorb", targetRect?: { x, y, w, h }, keepSource?: boolean, tiltDeg?: 6, durSec?: 0.48 }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'media-stage',
        sharedTransition: {
          mode: 'absorb',
          keepSource: true,
          tiltDeg: 6,
        },
      },
    },
  },
  {
    id: 'expand-from',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '通用卡槽编排（镜内 + 镜间）',
    summary: '原地炸开展开（写在入场槽位，从前槽 originRect 小框位置平滑展开铺满，省略 originRect 自动继承前槽坐标）',
    defaultDur: 0.46,
    aliases: ['expandFrom', '原地炸开', '反向展开'],
    recommendedLayouts: ['pip-canvas', 'cutaway-full-broll'],
    whenToUse: '后幕/后镜新卡槽要从上一幕的输入框、缩略卡片或副槽位置直接展开铺满。',
    notFor: '需要同时把前镜焦点框从整页里剥离出来的场景（改在前镜写 extract-box 自动配对）。',
    pitfalls: '写在入场槽位；省略 originRect 时编译器自动继承前驱槽位几何框，并自动压制默认 enterEffect。',
    propsSchema: '{ mode: "expand-from", originRect?: { x, y, w, h }, durSec?: 0.46, borderRadiusPx?: 16 }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'bento-grid',
        sharedTransition: {
          mode: 'expand-from',
          originRect: { x: 24, y: 32, w: 52, h: 26 },
          durSec: 0.46,
        },
      },
    },
  },
  {
    id: 'swap',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '通用卡槽编排（镜内 + 镜间）',
    summary: '干净卡槽交替（同镜 sequence[] 或镜间主槽 A 退场、主槽 B 伴随轻位移动量无缝接棒）',
    defaultDur: 0.42,
    aliases: ['slot-swap', '卡槽交替', '幕间切换'],
    recommendedLayouts: ['pip-canvas', 'cutaway-full-broll', 'split-primary', 'full-center'],
    whenToUse: '长镜头 sequence[] 内两幕组件干净替换（A 消失、B 出现），无需写 Tier 3 自绘或硬切分镜。',
    notFor: '需要强烈 3D 翻面反转冲击（改用 flip-to-next）。',
    pitfalls: '编译器自动双向配对并注入 partnerRect，若两幕槽位不同自动补位移动画。',
    propsSchema: '{ mode: "swap", durSec?: 0.42 }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'checklist-pop',
        sharedTransition: { mode: 'swap', durSec: 0.42 },
      },
    },
  },
  {
    id: 'demote-backdrop',
    kind: 'shared-transition',
    storyboardField: 'bRoll.sharedTransition',
    group: '通用卡槽编排（镜内 + 镜间）',
    summary: '主卡槽降级背景（B-roll 槽沉底让位）；若要整幅原画面（含全屏真人 A-roll）镜内压暗，直接在新组件上设 stageDim: true',
    defaultDur: 0.48,
    aliases: ['demote', '降级背景', '退居背景', 'stageDim', 'stage-dim', '背景压暗'],
    recommendedLayouts: ['cutaway-full-broll', 'pip-canvas', 'full-center'],
    whenToUse: 'B-roll 原图沉底退暗用 sharedTransition.mode="demote-backdrop"；长单镜内要把整个原画面（全屏真人/原白板/旧卡槽）均匀压暗并只保留上层新组件、PiP 头像层（若有）、导航栏层与字幕层，直接在新组件上写 stageDim: true 或 { opacity?, blurPx?, fadeInSec?, fadeOutSec?, keepAvatarBright? } + slotPlacement: "overlay-center"。',
    notFor: '需要把旧画面缩小停靠到某个角落（改用 dock）。',
    pitfalls: 'stageDim 自动把新组件抬至 #layer-broll-focus（z:32），整幅压暗幕 #layer-stage-dim（z:31）压暗下方全部内容；PiP 站位自动抬升头像层（z:33）保持清晰；浅底默认 blurPx=0 防灰纱。',
    propsSchema: 'sharedTransition: { mode: "demote-backdrop", scale?, dimOpacity?, blurPx?, keepVisibleUntilSec?, durSec? } | clip.stageDim: true | { opacity?: 0.68, blurPx?: 8, fadeInSec?: 0.32, fadeOutSec?: 0.28, keepAvatarBright?: true }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'media-stage',
        sharedTransition: { mode: 'demote-backdrop', scale: 0.94, dimOpacity: 0.45, blurPx: 8 },
      },
    },
  },
  {
    id: 'annotations',
    kind: 'shared-transition',
    storyboardField: 'bRoll.annotations',
    group: '镜级零代码标注层',
    summary: '全组件通用镜级标注层（在任意组件/多卡槽之上零代码叠拟真光标点击 + 跨槽弯箭头 + 斜便签划红杠）',
    defaultDur: 0,
    aliases: ['stage-annotations', '光标标注', '弯箭头', '斜便签'],
    recommendedLayouts: ['pip-canvas', 'cutaway-full-broll', 'split-primary', 'full-center'],
    whenToUse: '给普通 ui-lib 表格/卡片/多幕 sequence[] 补光标点击、跨槽弯箭头或斜倾便签划掉批注，无需写 Tier 3 自绘。',
    notFor: '单张真实截图内部随镜头推拉同步移动的标注（直接在 media-stage props.marks 里写即可）。',
    pitfalls: '所有 x/y 为画布 0..100 百分比坐标，自动挂载在 #layer-annotations（高于 B-roll、低于字幕层，零布局碰撞误报）。',
    propsSchema: '{ cursor?: { path: [{ at, x, y, shape? }], clicks?, exitAt?, size? }, callouts?: [{ at, endAt?, x, y, text, tone?, tiltDeg?, strikeAt?, arrowTo?: { x, y }, bend? }] }',
    example: {
      bRoll: {
        mode: 'library',
        componentId: 'vs-table',
        annotations: {
          cursor: { path: [{ at: 0.4, x: 24, y: 38 }, { at: 1.1, x: 62, y: 52, shape: 'pointer' }], clicks: [1.2] },
          callouts: [{ at: 1.3, x: 78, y: 28, text: '旧流程已淘汰', tone: 'danger', strikeAt: 2.0, arrowTo: { x: 56, y: 48 } }],
        },
      },
    },
  },
  {
    id: 'camera-beats',
    kind: 'camera-move',
    storyboardField: 'cameraBeats',
    group: '长镜头镜内推拉关键帧',
    summary: '长镜头单站位镜内多拍推拉（全屏或画中画长镜头不切站位，按重音时刻叠加 punch-in / slow-push / slow-pull）',
    defaultDur: 0,
    aliases: ['cameraBeats', '镜内推拉', '长镜头运镜'],
    recommendedLayouts: ['full-center', 'full-punch-in'],
    whenToUse: '8–15s 长镜头 A-roll 全屏保持站位不变，在口播重音节点做推拉节奏呼吸而不切镜。',
    notFor: '需要改变人物站位布局（直接拆下一镜 + transitionIn: "reframe-slide"）。',
    pitfalls: 'atSec 为相对本镜起点的秒数且须严格递增、小于本镜时长；全程确定性倒拖且自动钳位防黑边。',
    propsSchema: '[{ atSec: number, move: CameraMove, durSec?: number }]',
    example: {
      cameraMove: 'static',
      cameraBeats: [
        { atSec: 3.2, move: 'punch-in' },
        { atSec: 6.8, move: 'slow-pull', durSec: 2.2 },
      ],
    },
  },
];

export const TRANSITION_IN_SPECS: readonly DirectorGrammarSpec[] = [
  {
    id: 'reframe-slide',
    kind: 'transition',
    storyboardField: 'transitionIn',
    group: '真人镜间转场白名单',
    summary: '站位平滑重构图（0.46s 平滑改变真人框位置/尺寸/圆角/羽化，所有站位变化首选）',
    defaultDur: 0.46,
    aliases: ['重构图', '站位滑切'],
    whenToUse: '全屏 ↔ 分屏 ↔ 画中画 ↔ 羽化站位切换一律优先使用，与 B-roll 物理推入/落位完全同步。',
    notFor: '同一站位内连续推进（改用 hard-cut）；全屏不透明幕布切回真人（改用 chapter-wipe）。',
    pitfalls: '已废弃 cameraMove: "reframe-slide"，站位变化一律只写在 transitionIn；从 pip 回全屏会自动触发 holdBehindExpand 垫底无黑帧。',
    example: { speakerLayout: 'split-primary', transitionIn: 'reframe-slide' },
  },
  {
    id: 'chapter-wipe',
    kind: 'transition',
    storyboardField: 'transitionIn',
    group: '真人镜间转场白名单',
    summary: '幕布揭幕转场（配合前镜 exitEffect: "curtain-up" 整幅上拉，底层真人 100% 实色微落定格）',
    defaultDur: 0.48,
    aliases: ['揭幕', '章节揭幕'],
    whenToUse: 'cutaway-full-broll 全屏片头卡或章节幕布切回真人镜头的必选转场。',
    notFor: '严禁用 cross-dissolve 替代（会造成网格半透明叠人脸穿帮）。',
    pitfalls: '前一镜 cutaway-full-broll 需配合 exitEffect: "curtain-up"（编译器默认自动推断）。',
    example: { speakerLayout: 'full-center', transitionIn: 'chapter-wipe' },
  },
  {
    id: 'hard-cut',
    kind: 'transition',
    storyboardField: 'transitionIn',
    group: '真人镜间转场白名单',
    summary: '0 帧硬切（仅限同站位连续推进或刻意强重音跳切）',
    defaultDur: 0,
    aliases: ['硬切'],
    whenToUse: '同构图连续推进（如连续 pip-canvas 配合 carousel-left，或 full-center 切 full-punch-in 重音跳推）。',
    notFor: '严禁用于 full ↔ split / pip 跨站位切换（会显得像廉价 PPT 跳切）。',
    pitfalls: '若粗剪在该处有高风险跳切，优先搭配 B-roll 遮切或 reframe-slide 消化画面跳动。',
    example: { speakerLayout: 'full-punch-in', cameraMove: 'punch-in', transitionIn: 'hard-cut' },
  },
  {
    id: 'cross-dissolve',
    kind: 'transition',
    storyboardField: 'transitionIn',
    group: '真人镜间转场白名单',
    summary: '0.30s 柔和叠化（极少使用，仅限柔和情绪或时间跨度过渡）',
    defaultDur: 0.3,
    aliases: ['叠化', '淡入淡出'],
    whenToUse: '极少数舒缓情绪段落或回忆/总结间的轻柔过渡。',
    notFor: '严禁用于全屏网格片头切真人，也不要当常规切镜默认选项。',
    pitfalls: '浅底上过度叠化易显灰脏，常规切镜请坚持 reframe-slide 或硬切+物理卡槽出入场。',
    example: { speakerLayout: 'full-center', transitionIn: 'cross-dissolve' },
  },
];

export const SLOT_EFFECT_SPECS: readonly DirectorGrammarSpec[] = [
  { id: 'curtain-up', kind: 'slot-effect', storyboardField: 'bRoll.exitEffect', group: '幕布与翻页', summary: '全屏不透明幕布整体向上拉开揭幕', defaultDur: 0.48, whenToUse: 'cutaway-full-broll 片头/章节卡退场露出底层 100% 实色真人。', notFor: '小尺寸侧边叠层。', pitfalls: '需配合下镜 transitionIn: "chapter-wipe"。', example: { bRoll: { exitEffect: 'curtain-up' } } },
  { id: 'page-peel', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '幕布与翻页', summary: '斜向揭开新一页的轻盈翻页入场', defaultDur: 0.46, whenToUse: '真人全屏切入 pip-canvas 白板或章节回归时建立“翻开新一页”仪式感。', notFor: '需要快速横向连续推进的白板间切换（改用 carousel-left）。', pitfalls: '编译器在 full-* → pip-canvas 时默认自动启用。', example: { bRoll: { enterEffect: 'page-peel' } } },
  { id: 'carousel-left', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '整页无缝推页', summary: '整页向左零黑缝横推 + 确定性横向速度模糊', defaultDur: 0.44, whenToUse: '连续 pip-canvas 白板/工作台按正向时间顺序推进下一页。', notFor: '单次侧边小浮层（改用 slide-right-in）。', pitfalls: '上下镜须成对（前 exitEffect + 后 enterEffect 均为 carousel-left）方能零黑缝贴合。', example: { bRoll: { enterEffect: 'carousel-left', exitEffect: 'carousel-left' } } },
  { id: 'carousel-right', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '整页无缝推页', summary: '整页向右零黑缝回推（适合回溯复盘）', defaultDur: 0.44, whenToUse: '连续白板向前回溯、复盘对比前一步时反向推页。', notFor: '常规正向步骤推进（改用 carousel-left）。', pitfalls: '建议相邻两镜成对声明。', example: { bRoll: { enterEffect: 'carousel-right', exitEffect: 'carousel-right' } } },
  { id: 'carousel-up', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '整页无缝推页', summary: '整页向上零黑缝纵推 + 纵向速度模糊（信息流/滑屏感）', defaultDur: 0.44, whenToUse: '信息流、日志、多张竖向对比卡顺次上滑换页。', notFor: '横向时间线步骤推进。', pitfalls: '相邻两镜成对声明避免单边黑缝。', example: { bRoll: { enterEffect: 'carousel-up', exitEffect: 'carousel-up' } } },
  { id: 'carousel-down', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '整页无缝推页', summary: '整页向下零黑缝纵推 + 纵向速度模糊', defaultDur: 0.44, whenToUse: '下拉展开新幕或回顶复盘时的纵向零缝换页。', notFor: '常规横向演示。', pitfalls: '相邻两镜成对声明。', example: { bRoll: { enterEffect: 'carousel-down', exitEffect: 'carousel-down' } } },
  { id: 'push-from-left', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '物理推入与落位', summary: '从左画外物理推入主舞台', defaultDur: 0.46, whenToUse: 'split-secondary（左图右人）配 reframe-slide 同步推入左侧主卡。', notFor: '右侧主卡（改用 push-from-right）。', pitfalls: '编译器按站位自动推断。', example: { bRoll: { enterEffect: 'push-from-left' } } },
  { id: 'push-from-right', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '物理推入与落位', summary: '从右画外物理推入主舞台', defaultDur: 0.46, whenToUse: 'split-primary（左人右图）配 reframe-slide 同步推入右侧主卡。', notFor: '左侧主卡（改用 push-from-left）。', pitfalls: '编译器按站位自动推断。', example: { bRoll: { enterEffect: 'push-from-right' } } },
  { id: 'drop-from-top', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '物理推入与落位', summary: '从上方干脆落位进入居中主卡槽', defaultDur: 0.44, whenToUse: 'pip-corner 居中大卡落位入场。', notFor: '侧边窄浮层（改用 slide-left-in / slide-right-in）。', pitfalls: '下镜切分屏时记得配 exitEffect: "wipe-up" 清场。', example: { bRoll: { enterEffect: 'drop-from-top' } } },
  { id: 'slide-left-in', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '侧边叠层滑入滑出', summary: '从左侧画外滑入负空间留白区', defaultDur: 0.38, whenToUse: 'overlay-left 轻叠层或左侧 sidecar 入场。', notFor: '右侧叠层（改用 slide-right-in）。', pitfalls: '与 push-pan-right 联动左侧 Scrim 效果最佳。', example: { bRoll: { slotPlacement: 'overlay-left', enterEffect: 'slide-left-in' } } },
  { id: 'slide-left-out', kind: 'slot-effect', storyboardField: 'bRoll.exitEffect', group: '侧边叠层滑入滑出', summary: '干脆滑回左侧画外退场', defaultDur: 0.34, whenToUse: 'overlay-left 叠层退场。', notFor: '右侧叠层。', pitfalls: '退场曲线默认比进场更干脆（accelExit）。', example: { bRoll: { slotPlacement: 'overlay-left', exitEffect: 'slide-left-out' } } },
  { id: 'slide-right-in', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '侧边叠层滑入滑出', summary: '从右侧画外滑入负空间留白区', defaultDur: 0.38, whenToUse: 'overlay-right 轻叠层或右侧 sidecar 入场。', notFor: '左侧叠层（改用 slide-left-in）。', pitfalls: '与 push-pan-left 联动右侧 Scrim 效果最佳。', example: { bRoll: { slotPlacement: 'overlay-right', enterEffect: 'slide-right-in' } } },
  { id: 'slide-right-out', kind: 'slot-effect', storyboardField: 'bRoll.exitEffect', group: '侧边叠层滑入滑出', summary: '干脆滑回右侧画外退场', defaultDur: 0.34, whenToUse: 'overlay-right 叠层退场。', notFor: '左侧叠层。', pitfalls: '避免与全屏 reframe-slide 抢注意力。', example: { bRoll: { slotPlacement: 'overlay-right', exitEffect: 'slide-right-out' } } },
  { id: 'wipe-up', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '方向裁切与虹膜', summary: '向上干净裁切擦除/揭示（浅底安全零脏纱）', defaultDur: 0.4, whenToUse: 'split/pip-corner 卡片干净清场退场或新卡上擦揭示。', notFor: '需要展示空间深度的切镜（改用 zoom-through）。', pitfalls: 'pip-corner 切 split-* 时必须用 wipe-up 避免叠卡。', example: { bRoll: { exitEffect: 'wipe-up' } } },
  { id: 'wipe-left', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '方向裁切与虹膜', summary: '向左方向裁切擦除/揭示', defaultDur: 0.4, whenToUse: '横向顺序卡片利落裁切退场或入场。', notFor: '双页同步横推（改用 carousel-left）。', pitfalls: '保持与手势/视线方向一致。', example: { bRoll: { exitEffect: 'wipe-left' } } },
  { id: 'wipe-right', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '方向裁切与虹膜', summary: '向右方向裁切擦除/揭示', defaultDur: 0.4, whenToUse: '左→右阅读顺序卡片揭示或右侧退场。', notFor: '双页同步横推。', pitfalls: '避免连续 3 镜重复同一方向擦除。', example: { bRoll: { enterEffect: 'wipe-right' } } },
  { id: 'iris-reveal', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '方向裁切与虹膜', summary: '圆形虹膜从点击原点扩散展开新画布', defaultDur: 0.46, whenToUse: '上镜光标点击按钮后，新界面从点击坐标圆扩展开。', notFor: '无明确视觉原点的普通换页。', pitfalls: '可配合 bRoll.props.irisOrigin: { x, y } 精确对准点击点。', example: { bRoll: { enterEffect: 'iris-reveal', props: { irisOrigin: { x: 62, y: 48 } } } } },
  { id: 'zoom-through', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '空间景深与编辑质感', summary: '空间穿入缩放换场（进/出纵深切换）', defaultDur: 0.44, whenToUse: '章节目录切入或从总览快速切入深层专题。', notFor: '需要精准瞄准画面内某个局部坐标框推穿时（改用 sharedTransition: zoom-into-target）。', pitfalls: '高频连续使用易头晕，控制节奏间隔。', example: { bRoll: { enterEffect: 'zoom-through' } } },
  { id: 'rack-focus', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '空间景深与编辑质感', summary: '光学拉焦换场（旧卡放大失焦穿镜，新卡由虚变实落位）', defaultDur: 0.48, whenToUse: '总结收束切向片尾互动 CTA（platform-cta / cta-endcard）或情绪视角切换。', notFor: '浅底高密度数据表退场（浅底退场慎用失焦）。', pitfalls: '静止落定帧保证 0 模糊，仅拉焦过渡段存在光学散景。', example: { bRoll: { enterEffect: 'rack-focus' } } },
  { id: 'caret-wipe', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '空间景深与编辑质感', summary: '3px 文本输入光标扫屏揭示/擦除换场', defaultDur: 0.42, aliases: ['光标扫屏'], whenToUse: '代码、CLI、Prompt、文档编辑或极简排版卡片的干脆扫屏换场。', notFor: '大幅实拍照片或 3D 视频墙。', pitfalls: '强调色光标自动消费当前 --kf-color-accent。', example: { bRoll: { enterEffect: 'caret-wipe' } } },
  { id: 'line-carry', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '空间景深与编辑质感', summary: '单条结构线顺势滑出并画框揭示新卡', defaultDur: 0.44, aliases: ['单线画框'], whenToUse: '编辑风数据卡、对比卡、概念定义卡的克制优雅入场。', notFor: '高冲击爆点钩子（改用 crash-zoom-punch）。', pitfalls: '在 warm-cream / espresso-amber / tech-light 上质感极佳。', example: { bRoll: { enterEffect: 'line-carry' } } },
  { id: 'pullback-cool', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect / exitEffect', group: '空间景深与编辑质感', summary: '0.90→1.0 冷静后拉降温入场/退场', defaultDur: 0.46, aliases: ['后拉降温'], whenToUse: '高潮论点或密集拆解后的冷静复盘、总结或切入片尾 CTA。', notFor: '需要强冲击抓眼球的开场前 3 秒。', pitfalls: '适合与 slow-pull / punch-out 搭配制造情绪呼气。', example: { bRoll: { enterEffect: 'pullback-cool' } } },
  { id: 'crash-zoom-punch', kind: 'slot-effect', storyboardField: 'bRoll.enterEffect', group: '空间景深与编辑质感', summary: '6 帧指数级急推砸入槽位（支持 props.crashLanding: "rebound" | "slam"）', defaultDur: 0.36, whenToUse: '全片 ≤ 2 次的高能重音点名：让关键数字卡或核心截图 6 帧急推冲入并阻尼回弹或撞停震屏。', notFor: '常规知识解释段（高频滥用会廉价）；查单图急推组件请用 media-crash-zoom，查 A-roll 版请用 camera-move:crash-zoom-punch。', pitfalls: '全片含 cameraMove/enterEffect/media-crash-zoom 合计 ≤ 2 次；rebound 与 slam 二选一严禁混用，落定帧严格 0 模糊。', example: { bRoll: { enterEffect: 'crash-zoom-punch', props: { crashLanding: 'rebound' } } } },
];

export const CAMERA_MOVE_SPECS: readonly DirectorGrammarSpec[] = [
  { id: 'static', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '1.0× 定焦稳定（高密度分屏/白板镜头首选，避免双倍晃动）', defaultDur: 4, whenToUse: '已有高动态 B-roll 的分屏、白板、工作台镜头。', notFor: '连续 > 5s 纯真人单镜头干讲（需改用 slow-push / slow-pan）。', pitfalls: '不要在连续多镜纯人像全屏中全程 static。', example: { speakerLayout: 'split-primary', cameraMove: 'static' } },
  { id: 'punch-in', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '瞬间跳推 1.12×（严格卡句首/重音峰制造干脆判断感）', defaultDur: 3, whenToUse: '全屏口播遇强判断、反问、转折句首瞬间拉近距离。', notFor: '半句中间突兀跳切。', pitfalls: '建议配合 full-punch-in 或 prosody 重音峰值使用。', example: { speakerLayout: 'full-punch-in', cameraMove: 'punch-in' } },
  { id: 'punch-out', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '0.28s 从近景平滑回拉至 1.0×（高潮后舒缓呼气）', defaultDur: 3, whenToUse: '紧接 punch-in / crash-zoom-punch 高潮后的节奏释放与收束。', notFor: '需要持续拉紧情绪的递增段。', pitfalls: '适合自然过渡到总结或下章引入。', example: { speakerLayout: 'full-center', cameraMove: 'punch-out' } },
  { id: 'crash-zoom-punch', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '6 帧（0.20s）指数级急推 1.0→1.24× 过冲回弹落定 1.18×（全片 ≤ 2 次强爆点）', defaultDur: 2.6, whenToUse: '真人出镜说核心反转断言、惊人结论或开场强爆点，需要比 punch-in 更真实的物理加速与回弹手感。', notFor: '高频常规强调（全片含 A-roll/槽位/media-crash-zoom 合计 ≤ 2 次）。', pitfalls: '仅急推 6 帧叠加极轻方向模糊，落位帧瞬间清零且零黑边；请用 camera-move:crash-zoom-punch 精确检索。', example: { speakerLayout: 'full-center', cameraMove: 'crash-zoom-punch', transitionIn: 'hard-cut' } },
  { id: 'slow-push', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '整段匀速呼吸缓推 1.0×→1.06×（单人口播+轻叠层黄金默认）', defaultDur: 4.5, whenToUse: '全屏口播讲核心逻辑、配侧边负空间轻字卡时增加递进呼吸感。', notFor: '已有剧烈运镜的 B-roll 分屏。', pitfalls: '与镜头起止同起同收，零黑边钳位。', example: { speakerLayout: 'full-center', cameraMove: 'slow-push' } },
  { id: 'slow-pull', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '整段匀速缓拉 1.06×→1.0×（章节总结/片尾余韵）', defaultDur: 4.5, whenToUse: '章节收尾、复盘金句或片尾互动呼吁时的舒展回拉。', notFor: '开场抓注意力抢节奏阶段。', pitfalls: '与 pullback-cool 或 slow-push 形成呼吸对仗。', example: { speakerLayout: 'full-center', cameraMove: 'slow-pull' } },
  { id: 'slow-pan', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '1.08× 余量内轻柔水平横摇 ±2.4%（模拟滑轨电影感，严格零黑边）', defaultDur: 5, whenToUse: '较长的全屏故事讲述或观点铺陈，打破死板固定机位。', notFor: '小于 2s 的极短快切镜。', pitfalls: '引擎自动按 speakerFocus 钳位防止裁出黑边。', example: { speakerLayout: 'full-center', cameraMove: 'slow-pan' } },
  { id: 'push-pan-left', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '1.18→1.21× 推进并把人物平滑移至左三分线，右侧腾出空间联动 overlay-right + Scrim', defaultDur: 4, whenToUse: '全屏口播不切分屏、直接把人偏左并在右侧负空间弹出要点/数据卡。', notFor: '人物原片构图已极度靠左贴边时（反方向改用 push-pan-right）。', pitfalls: '右侧自动铺单侧柔暗 Scrim 保证叠层清晰可读。', example: { speakerLayout: 'full-center', cameraMove: 'push-pan-left', bRoll: { slotPlacement: 'overlay-right' } } },
  { id: 'push-pan-right', kind: 'camera-move', storyboardField: 'cameraMove', group: 'A-roll 真人推拉运镜', summary: '1.18→1.21× 推进并把人物平滑移至右三分线，左侧腾出空间联动 overlay-left + Scrim', defaultDur: 4, whenToUse: '全屏口播把人偏右，在左侧负空间弹出要点卡或与前镜 push-pan-left 交替呼吸。', notFor: '人物原片已极度靠右贴边时。', pitfalls: '配合 slotPlacement: "overlay-left" 自动联动左侧柔暗 Scrim。', example: { speakerLayout: 'full-center', cameraMove: 'push-pan-right', bRoll: { slotPlacement: 'overlay-left' } } },
];

export const SPEAKER_LAYOUT_SPECS: readonly DirectorGrammarSpec[] = [
  { id: 'full-center', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '全屏口播站位', summary: '全屏居中真人 + 可选侧边负空间轻叠层（overlay-left/right）或 2.5D behind-speaker', defaultDur: 4, whenToUse: '建立眼神连接、情绪表达、转折过渡、配极简轻字卡或侧边要点列（beat-stack / kinetic-phrase）。', notFor: '展示细节密集的大报表或高信息密度工作台。', pitfalls: '纯人像连续静止勿超 5s（fast-tech ≤ 2.5s）。', example: { speakerLayout: 'full-center', cameraMove: 'slow-push' } },
  { id: 'full-punch-in', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '全屏口播站位', summary: '全屏 1.12× 近景特写（强判断、反转金句与情绪贴近）', defaultDur: 3, whenToUse: '核心断言、揭晓真相、重音金句的近景强化。', notFor: '连续超过 2 镜持续特写造成压迫感。', pitfalls: '常与 cameraMove: "punch-in" 及 transitionIn: "hard-cut" 配合。', example: { speakerLayout: 'full-punch-in', cameraMove: 'punch-in', transitionIn: 'hard-cut' } },
  { id: 'split-primary', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '分屏与羽化站位', summary: '主分屏（16:9 左 39% 人 + 右 54% 主卡；9:16 上卡下人）', defaultDur: 4.5, whenToUse: '人像与信息卡/图表/截图等权讲解的经典黄金站位。', notFor: '超宽多列软件工作台或满屏 3D 地图（改用 pip-canvas）。', pitfalls: '切入时必须用 transitionIn: "reframe-slide"，禁止硬切。', example: { speakerLayout: 'split-primary', transitionIn: 'reframe-slide' } },
  { id: 'split-secondary', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '分屏与羽化站位', summary: '反分屏（16:9 左 54% 主卡 + 右 39% 人；9:16 上人下卡）', defaultDur: 4.5, whenToUse: '与 split-primary 交替打破视觉疲劳，或需要左图右人视线引导时。', notFor: '人像原本视线朝右且画面极度偏右时。', pitfalls: '切换站位一律配 transitionIn: "reframe-slide"。', example: { speakerLayout: 'split-secondary', transitionIn: 'reframe-slide' } },
  { id: 'side-feather-left', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '分屏与羽化站位', summary: '左侧人物 + 28% 柔雾羽化融底，右侧呈现无框高级排版 B-roll', defaultDur: 4.5, whenToUse: '暗棚/暖咖高质感无框数据卡、金句卡或编辑排印，消除硬切框线。', notFor: '背景极度杂乱高反差实拍人像。', pitfalls: '在 espresso-amber / studio-obsidian 等暗棚皮肤下融合最自然。', example: { speakerLayout: 'side-feather-left', transitionIn: 'reframe-slide' } },
  { id: 'side-feather-right', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '分屏与羽化站位', summary: '右侧人物 + 28% 柔雾羽化融底，左侧呈现无框 B-roll', defaultDur: 4.5, whenToUse: '与 side-feather-left 镜像交替的无框高级融底构图。', notFor: '高对比杂乱背景。', pitfalls: '避免与左侧字幕/角落装饰冲突。', example: { speakerLayout: 'side-feather-right', transitionIn: 'reframe-slide' } },
  { id: 'pip-corner', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '画中画与大画布站位', summary: '88%×72% 居中大卡 + 左下头肩圆形画中画', defaultDur: 5, whenToUse: '需要大画面展示截图/表格/架构图，同时保留主讲人陪伴感。', notFor: '下镜切分屏时若忘设 exitEffect: "wipe-up" 会造成卡片重叠。', pitfalls: '回全屏配 reframe-slide 时圆头像会无缝解圆展开铺满画布。', example: { speakerLayout: 'pip-corner', transitionIn: 'reframe-slide' } },
  { id: 'pip-canvas', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '画中画与大画布站位', summary: '100% 全出血白板/实证大画布 + 左下头肩圆形画中画', defaultDur: 5.5, whenToUse: '连续多步白板演进（配 stageChrome / carousel-left）、全屏网页滚拍、工作台模拟。', notFor: '纯情绪独白段。', pitfalls: '单段连续白板演进勿超 40s，每章完结切回真人全屏呼吸。', example: { speakerLayout: 'pip-canvas', transitionIn: 'reframe-slide' } },
  { id: 'pip-canvas-right', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '画中画与大画布站位（当前默认暂禁）', summary: '100% 全出血画布 + 右下圆形画中画（channel-profile.json 当前默认暂禁，可按需解禁）', defaultDur: 5.5, whenToUse: '当画面左下角有重要正文/操作区必须避让时（需先在 channel-profile.json 解禁）。', notFor: '当前频道配置默认禁用期间请优先使用 pip-canvas。', pitfalls: '受 channel-profile.json disabledLayouts 守门约束。', example: { speakerLayout: 'pip-canvas-right', transitionIn: 'reframe-slide' } },
  { id: 'pip-rect-right', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '主从工作台站位（当前默认暂禁）', summary: '左 67% 演示窗 + 右上 24% sidecar 侧栏 + 右下 16:9 矩形人像（当前默认暂禁）', defaultDur: 5, whenToUse: '暗棚软件/AI 工具录屏演示且想保留人物手势与侧栏清单时（需先在 channel-profile.json 解禁）。', notFor: '当前频道配置默认禁用期间请优先使用 pip-canvas / pip-corner。', pitfalls: '受 channel-profile.json disabledLayouts 守门约束。', example: { speakerLayout: 'pip-rect-right', transitionIn: 'reframe-slide' } },
  { id: 'pip-rect-left', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '主从工作台站位（当前默认暂禁）', summary: '右 67% 演示窗 + 左上 24% sidecar 侧栏 + 左下 16:9 矩形人像（当前默认暂禁）', defaultDur: 5, whenToUse: 'pip-rect-right 的镜像版本（需先在 channel-profile.json 解禁）。', notFor: '当前频道配置默认禁用期间请优先使用 pip-canvas / pip-corner。', pitfalls: '受 channel-profile.json disabledLayouts 守门约束。', example: { speakerLayout: 'pip-rect-left', transitionIn: 'reframe-slide' } },
  { id: 'center-wings', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '对称与全屏遮切站位', summary: '居中人物 + 左右双翼对称卡槽（16:9 左右 / 9:16 上下）', defaultDur: 4.5, whenToUse: '真人居中做 A vs B 左右并列对比、双向权衡或双指标挂翼。', notFor: '需要单一超宽图表的场景。', pitfalls: '主卡落左翼、secondaryOverlay 或 overlays[0] 落右翼。', example: { speakerLayout: 'center-wings', transitionIn: 'reframe-slide' } },
  { id: 'cutaway-full-broll', kind: 'speaker-layout', storyboardField: 'speakerLayout', group: '对称与全屏遮切站位', summary: '100% 全屏纯 B-roll 遮切（隐藏真人，适合片头钩子/母题中枢/满屏实拍素材）', defaultDur: 3.2, whenToUse: '0–3s 开场钩子、章节幕布、media-live-bento / media-stage(bleed) 满屏实证、app-dock-hub 过场或掩盖粗剪高风险跳切。', notFor: '连续超过 3 镜完全不见真人导致口播失联。', pitfalls: '切回真人镜头必配前镜 curtain-up + 后镜 transitionIn: "chapter-wipe"。', example: { speakerLayout: 'cutaway-full-broll', transitionIn: 'hard-cut' } },
];

const ALL_DIRECTOR_GRAMMAR_SPECS: readonly DirectorGrammarSpec[] = [
  ...SHARED_TRANSITION_SPECS,
  ...TRANSITION_IN_SPECS,
  ...SPEAKER_LAYOUT_SPECS,
  ...CAMERA_MOVE_SPECS,
  ...SLOT_EFFECT_SPECS,
];

interface RawUiLibInfo {
  name: string;
  variants: string[];
  defaultDur: number;
  defaultVariant: string;
  doc: string;
  mediaPolicy?: 'none' | 'optional' | 'required';
  capabilities?: string[];
  mediaSlots?: string[];
  demo?: { at?: number; dur?: number; variant?: string; props: Record<string, unknown> };
  demoAlt?: { at?: number; dur?: number; variant?: string; props: Record<string, unknown> };
}

const uiLibCache = new Map<string, Map<string, RawUiLibInfo>>();
const semanticById = new Map<string, ComponentSemanticEntry>(
  COMPONENT_SEMANTIC_CATALOG.map((e) => [e.id, e]),
);

const PREFIX_KIND_MAP: Record<string, CatalogEntryKind> = {
  library: 'library',
  'ui-lib': 'library',
  media: 'library',
  'shared-transition': 'shared-transition',
  shared: 'shared-transition',
  'match-cut': 'shared-transition',
  sharedtransition: 'shared-transition',
  transition: 'transition',
  'transition-in': 'transition',
  transitionin: 'transition',
  'slot-effect': 'slot-effect',
  slot: 'slot-effect',
  effect: 'slot-effect',
  sloteffect: 'slot-effect',
  'camera-move': 'camera-move',
  move: 'camera-move',
  cameramove: 'camera-move',
  'speaker-layout': 'speaker-layout',
  layout: 'speaker-layout',
  speakerlayout: 'speaker-layout',
};

function parseExplicitPrefix(raw: string): { kind?: CatalogEntryKind; rest: string } {
  const m = raw.trim().match(/^([a-z-]+)\s*[:/]\s*(.+)$/i);
  if (m && m[1] && m[2]) {
    const mapped = PREFIX_KIND_MAP[m[1].toLowerCase()];
    if (mapped) {
      return { kind: mapped, rest: m[2].trim() };
    }
  }
  return { rest: raw.trim() };
}

function normalizeKey(raw: string): string {
  const { rest } = parseExplicitPrefix(raw);
  return rest
    .replace(/\s*\([^)]*\)\s*$/, '')
    .toLowerCase()
    .replace(/[-_\s]+/g, '');
}

function loadUiLibInfoMap(studioRoot: string): Map<string, RawUiLibInfo> {
  const rootKey = path.resolve(studioRoot);
  const cached = uiLibCache.get(rootKey);
  if (cached) return cached;

  const kfPath = path.join(rootKey, 'ui-lib', 'kf.js');
  const compsDir = path.join(rootKey, 'ui-lib', 'components');
  const map = new Map<string, RawUiLibInfo>();
  if (!fs.existsSync(kfPath) || !fs.existsSync(compsDir)) {
    uiLibCache.set(rootKey, map);
    return map;
  }

  const sandbox: Record<string, unknown> = {
    document: {},
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Date,
    RegExp,
    JSON,
    isFinite,
    isNaN,
    parseFloat,
    parseInt,
    Error,
    TypeError,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(kfPath, 'utf8'), ctx, { filename: 'kf.js' });

  const files = fs
    .readdirSync(compsDir)
    .filter((f) => f.endsWith('.js') && f !== 'sample.js')
    .sort();

  for (const file of files) {
    const id = file.slice(0, -3);
    try {
      vm.runInContext(fs.readFileSync(path.join(compsDir, file), 'utf8'), ctx, { filename: file });
      const kf = sandbox.KF as { info?: (name: string) => RawUiLibInfo } | undefined;
      if (kf && typeof kf.info === 'function') {
        const info = kf.info(id);
        map.set(id, info);
      }
    } catch {
      // Skip broken or non-standard component files gracefully
    }
  }

  uiLibCache.set(rootKey, map);
  return map;
}

function buildUiLibEntry(info: RawUiLibInfo): InspectedCatalogEntry {
  const sem = semanticById.get(info.name);
  const demo = info.demo ?? { props: {} };
  const example: Record<string, unknown> = {
    mode: 'library',
    componentId: info.name,
    ...(demo.variant ? { variant: demo.variant } : info.defaultVariant ? { variant: info.defaultVariant } : {}),
    durSec: typeof demo.dur === 'number' ? demo.dur : info.defaultDur,
    props: demo.props ?? {},
  };
  const altExample = info.demoAlt
    ? {
        mode: 'library',
        componentId: info.name,
        ...(info.demoAlt.variant ? { variant: info.demoAlt.variant } : {}),
        durSec: typeof info.demoAlt.dur === 'number' ? info.demoAlt.dur : info.defaultDur,
        props: info.demoAlt.props ?? {},
      }
    : undefined;

  return {
    id: info.name,
    kind: 'library',
    bRollMode: 'library',
    category: sem?.category ?? 'library',
    summary: sem?.summary ?? info.doc.split('\n')[0]?.slice(0, 80) ?? info.name,
    defaultDur: info.defaultDur,
    variants: info.variants,
    defaultVariant: info.defaultVariant,
    ...(info.mediaPolicy ? { mediaPolicy: info.mediaPolicy } : {}),
    ...(info.mediaSlots && info.mediaSlots.length > 0 ? { mediaSlots: info.mediaSlots } : {}),
    semantics: sem?.semantics,
    doc: info.doc,
    example,
    ...(altExample ? { altExample } : {}),
  };
}

function buildDirectorGrammarEntry(spec: DirectorGrammarSpec): InspectedCatalogEntry {
  return {
    id: spec.id,
    kind: spec.kind,
    bRollMode: 'storyboard-field',
    storyboardField: spec.storyboardField,
    category: spec.group,
    summary: spec.summary,
    defaultDur: spec.defaultDur,
    ...(spec.recommendedLayouts ? { recommendedLayouts: spec.recommendedLayouts } : {}),
    doc: spec.whenToUse,
    notFor: spec.notFor,
    pitfalls: spec.pitfalls,
    ...(spec.propsSchema ? { propsSchema: spec.propsSchema } : {}),
    example: spec.example,
  };
}

export function listAllCatalogEntries(studioRoot: string): InspectedCatalogEntry[] {
  const uiMap = loadUiLibInfoMap(studioRoot);
  const out: InspectedCatalogEntry[] = [];
  for (const info of uiMap.values()) {
    out.push(buildUiLibEntry(info));
  }
  for (const spec of ALL_DIRECTOR_GRAMMAR_SPECS) {
    out.push(buildDirectorGrammarEntry(spec));
  }
  return out;
}

export function inspectCatalogItem(studioRoot: string, rawQuery: string): InspectLookupResult {
  const query = rawQuery.trim();
  const { kind: explicitKind, rest } = parseExplicitPrefix(query);
  const norm = normalizeKey(query);
  const all = listAllCatalogEntries(studioRoot);
  const pool = explicitKind ? all.filter((e) => e.kind === explicitKind) : all;

  // Library components have first priority on bare queries (including friendly aliases like crashZoom -> media-crash-zoom)
  const contentPool = pool.filter((e) => e.kind === 'library');
  const grammarPool = pool.filter((e) => e.kind !== 'library');

  // 1. Exact ID match in library components
  for (const entry of contentPool) {
    if (entry.id === rest || entry.id.toLowerCase() === rest.toLowerCase()) {
      return { query, found: true, entry };
    }
  }

  // 2. Normalized ID match in library components
  for (const entry of contentPool) {
    if (normalizeKey(entry.id) === norm) {
      return { query, found: true, entry };
    }
  }

  // 3. Friendly alias match for unified media-* components (e.g. crashZoom -> media-crash-zoom)
  if (!explicitKind || explicitKind === 'library') {
    const aliasTarget = LIBRARY_ALIASES[norm];
    if (aliasTarget) {
      const hit = contentPool.find((e) => e.id === aliasTarget);
      if (hit) return { query, found: true, entry: hit };
    }
  }

  // 4. Exact / normalized / alias match in director grammar layers (sharedTransition, transitionIn, speakerLayout, cameraMove, slotEffect)
  for (const entry of grammarPool) {
    if (entry.id === rest || entry.id.toLowerCase() === rest.toLowerCase() || normalizeKey(entry.id) === norm) {
      return { query, found: true, entry };
    }
  }
  for (const spec of ALL_DIRECTOR_GRAMMAR_SPECS) {
    if (explicitKind && spec.kind !== explicitKind) continue;
    if (spec.aliases && spec.aliases.some((a) => normalizeKey(a) === norm)) {
      return { query, found: true, entry: buildDirectorGrammarEntry(spec) };
    }
  }

  // 5. Closest suggestions for typo recovery
  const scored = pool
    .map((entry) => {
      const eNorm = normalizeKey(entry.id);
      let score = 0;
      if (eNorm.includes(norm) || norm.includes(eNorm)) score += 3;
      const hay = `${entry.id} ${entry.summary} ${entry.doc}`.toLowerCase();
      if (hay.includes(rest.toLowerCase())) score += 2;
      // Character trigram overlap
      for (let i = 0; i + 2 < norm.length; i += 1) {
        if (eNorm.includes(norm.slice(i, i + 3))) score += 0.35;
      }
      return { id: entry.id, score };
    })
    .filter((s) => s.score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((s) => s.id);

  return { query, found: false, suggestions: scored };
}

export function inspectCatalogItems(studioRoot: string, queries: readonly string[]): InspectLookupResult[] {
  return queries.map((q) => inspectCatalogItem(studioRoot, q));
}

const SEARCH_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['时间线', '时间轴', '里程碑', 'timeline'],
  ['对比', '对照', '横评', 'compare', 'vs'],
  ['视频', '录屏', 'video', 'b-roll'],
  ['截图', '原图', '网页', '页面', 'media'],
  ['急推', '点名', 'crashzoom', 'crash'],
  ['代码', '终端', 'cli', 'code', 'terminal'],
  ['扫描', '体检', '校验', 'scan', 'audit'],
  ['列表', '清单', '长卷', 'list', 'scroll'],
  ['翻面', '翻转', '翻牌', 'flip'],
  ['扇面', '叠牌', '发牌', '模板库', '卡片墙', '卡片堆', 'cardstack', 'stack'],
  ['图集', '多图', '画廊', 'gallery'],
  ['放大', '放大镜', '细节', 'magnifier'],
  ['地图', '空间', '巡游', '3d', 'canvas', 'spatial'],
  ['匹配切', '共享元素', '跨镜', 'shared', 'matchcut', 'sharedtransition'],
  ['抽离', '剥离', '浮起', 'extract', 'extractbox'],
  ['推穿', '钻入', 'zoomintotarget'],
  ['停靠', '缩略', 'dock'],
  ['吸入', '融进', 'absorb'],
  ['炸开', '展开', 'expandfrom'],
  ['转场', '切镜', '换场', 'transition', 'wipe', 'peel', 'carousel'],
  ['站位', '机位', '构图', '画中画', '分屏', 'layout', 'pip', 'split'],
  ['运镜', '推拉', '摇镜', 'pan', 'push', 'pull'],
];

function expandSearchTerm(term: string): string[] {
  const out = new Set<string>([term]);
  for (const group of SEARCH_SYNONYM_GROUPS) {
    if (group.some((g) => g === term || term.includes(g) || g.includes(term))) {
      for (const g of group) out.add(g);
    }
  }
  return Array.from(out);
}

function stripNotForClause(doc: string): string {
  return doc
    .split('\n')
    .filter((line) => !/^\s*不适用[：:]/.test(line))
    .join('\n')
    .replace(/不适用[：:][^。\n]*(?:。|$)/g, '');
}

export function searchCatalog(
  studioRoot: string,
  options: {
    query?: string;
    kind?: string;
    category?: string;
    limit?: number;
  } = {},
): InspectedCatalogEntry[] {
  const all = listAllCatalogEntries(studioRoot);
  const rawKind = options.kind?.trim().toLowerCase();
  const kindFilter: CatalogEntryKind | undefined =
    !rawKind || rawKind === 'all' ? undefined : PREFIX_KIND_MAP[rawKind] ?? (rawKind as CatalogEntryKind);
  const catFilter = options.category?.trim().toLowerCase();
  const terms = (options.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const scored: Array<{ entry: InspectedCatalogEntry; score: number }> = [];
  for (const entry of all) {
    if (kindFilter && entry.kind !== kindFilter) continue;
    if (catFilter && !entry.category.toLowerCase().includes(catFilter)) continue;
    if (terms.length === 0) {
      scored.push({ entry, score: 1 });
      continue;
    }

    const idAndSummary = `${entry.id} ${entry.category} ${entry.summary}`.toLowerCase();
    const positiveDoc = `${stripNotForClause(entry.doc)} ${(entry.semantics ?? []).join(' ')} ${entry.propsSchema ?? ''}`.toLowerCase();

    let totalScore = 0;
    let allMatched = true;
    for (const rawTerm of terms) {
      const variants = expandSearchTerm(rawTerm);
      let termScore = 0;
      if (idAndSummary.includes(rawTerm)) termScore = Math.max(termScore, 5);
      else if (positiveDoc.includes(rawTerm)) termScore = Math.max(termScore, 3);

      for (const v of variants) {
        if (v === rawTerm) continue;
        if (idAndSummary.includes(v)) termScore = Math.max(termScore, 3.5);
        else if (positiveDoc.includes(v)) termScore = Math.max(termScore, 1.5);
      }

      if (termScore <= 0) {
        allMatched = false;
        break;
      }
      totalScore += termScore;
    }

    if (allMatched) {
      scored.push({ entry, score: totalScore });
    }
  }

  if (terms.length > 0) {
    scored.sort((a, b) => b.score - a.score);
  }

  const matched = scored.map((s) => s.entry);
  if (typeof options.limit === 'number' && options.limit > 0) {
    return matched.slice(0, options.limit);
  }
  return matched;
}

function formatCompactExampleJson(value: unknown): string {
  const pretty = JSON.stringify(value, null, 2);
  if (pretty.length <= 220) {
    return JSON.stringify(value);
  }
  // Collapse small leaf arrays/objects onto single lines to cut vertical whitespace ~35%
  return pretty.replace(
    /\{\n( +)("[^"]+": [^\n{}\[\]]+(?:,\n\1"[^"]+": [^\n{}\[\]]+){0,5})\n *\}/g,
    (match, _indent: string, body: string) => {
      const collapsed = `{ ${body.replace(/\n +/g, ' ')} }`;
      return collapsed.length <= 120 ? collapsed : match;
    },
  );
}

export function formatInspectMarkdown(
  results: readonly InspectLookupResult[],
  options: { includeAlt?: boolean; compact?: boolean } = {},
): string {
  const lines: string[] = [];
  const compact = Boolean(options.compact);
  for (const res of results) {
    if (!res.found || !res.entry) {
      const sug =
        res.suggestions && res.suggestions.length > 0
          ? `（相近：${res.suggestions.map((s) => `\`${s}\``).join(' / ')}）`
          : '（可用 `--search` 或 `--list` 浏览）';
      lines.push(`### ❌ 未找到 \`${res.query}\` ${sug}`, '');
      continue;
    }

    const e = res.entry;
    const KIND_LABELS: Record<CatalogEntryKind, string> = {
      library: 'ui-lib 组件',
      'shared-transition': '卡槽编排与标注',
      transition: '镜间转场',
      'slot-effect': '卡槽物理出入场',
      'camera-move': '推拉运镜',
      'speaker-layout': '真人机位站位',
    };
    const kindLabel = KIND_LABELS[e.kind];
    const metaParts = [
      e.storyboardField ? `字段:\`${e.storyboardField}\`` : `mode:\`${e.bRollMode}\``,
      e.category,
      ...(e.mediaPolicy && e.mediaPolicy !== 'none' ? [`media:\`${e.mediaPolicy}\``] : []),
      ...(e.defaultDur > 0 ? [`dur:${e.defaultDur}s`] : []),
    ];
    if (e.variants && e.variants.length > 0) {
      metaParts.push(
        `variants:${e.variants.map((v) => (v === e.defaultVariant ? `\`${v}\`*` : `\`${v}\``)).join('/')}`,
      );
    }
    if (e.recommendedLayouts && e.recommendedLayouts.length > 0) {
      metaParts.push(`站位:${e.recommendedLayouts.map((l) => `\`${l}\``).join('/')}`);
    }

    lines.push(`### \`${e.id}\` · [${kindLabel}]`);
    lines.push(`- ${metaParts.join(' · ')}`);
    if (e.requiredAssets) {
      lines.push(`- **素材**：${e.requiredAssets}`);
    }
    if (e.kind === 'library') {
      const docLines = e.doc
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !/^默认\s*dur[:：]/i.test(s));
      if (compact) {
        const propsLine = docLines.find((l) => /^props[:：]/i.test(l));
        if (propsLine) lines.push(`- ${propsLine}`);
      } else {
        for (const dl of docLines) {
          lines.push(`- ${dl}`);
        }
      }
    } else if (compact) {
      if (e.propsSchema) lines.push(`- **props**：\`${e.propsSchema}\``);
      if (e.pitfalls) lines.push(`- **避坑**：${e.pitfalls}`);
    } else {
      lines.push(`- **何时用**：${e.doc}`);
      if (e.notFor) lines.push(`- **不适用**：${e.notFor}`);
      if (e.pitfalls) lines.push(`- **避坑**：${e.pitfalls}`);
      if (e.propsSchema) lines.push(`- **props**：\`${e.propsSchema}\``);
    }

    const tplJson = compact ? JSON.stringify(e.example) : formatCompactExampleJson(e.example);
    lines.push('```json');
    lines.push(tplJson);
    lines.push('```');

    if (options.includeAlt && e.altExample) {
      lines.push('```json');
      lines.push(compact ? JSON.stringify(e.altExample) : formatCompactExampleJson(e.altExample));
      lines.push('```');
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

export function formatCatalogListMarkdown(entries: readonly InspectedCatalogEntry[]): string {
  const GROUP_PREFIX: Record<CatalogEntryKind, string> = {
    library: 'ui-lib',
    'shared-transition': '卡槽编排与标注 (sharedTransition / annotations)',
    transition: '镜间转场 (transitionIn)',
    'slot-effect': '卡槽物理出入场 (enterEffect/exitEffect)',
    'camera-move': '推拉运镜 (cameraMove / cameraBeats)',
    'speaker-layout': '真人机位 (speakerLayout)',
  };
  const MODE_TAG: Record<CatalogEntryKind, string> = {
    library: '[组件]',
    'shared-transition': '[编排]',
    transition: '[转场]',
    'slot-effect': '[出入场]',
    'camera-move': '[运镜]',
    'speaker-layout': '[机位]',
  };
  const groups = new Map<string, InspectedCatalogEntry[]>();
  for (const e of entries) {
    const key = `${GROUP_PREFIX[e.kind]} / ${e.category}`;
    const arr = groups.get(key) ?? [];
    arr.push(e);
    groups.set(key, arr);
  }
  const lines: string[] = [`# 资产与导演语法目录检索结果（共 ${entries.length} 项）`, ''];
  for (const [group, items] of groups.entries()) {
    lines.push(`## ${group} (${items.length})`);
    for (const it of items) {
      const durPart = it.defaultDur > 0 ? ` (${it.defaultDur}s)` : '';
      lines.push(`- \`${it.id}\` ${MODE_TAG[it.kind]}${durPart} — ${it.summary}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}
