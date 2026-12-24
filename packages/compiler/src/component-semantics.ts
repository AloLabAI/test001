/**
 * Demand-side Full-Dimension Semantic Orchestration Engine & Director Brief Generator (clean-room MIT).
 *
 * Eliminates structural recommendation biases:
 * - Zero alphabetical tie-breaker monopoly (uses semantic specificity + sub-intent boosts + deterministic hash rotation)
 * - Clean separation between Chinese step ordinals ("第一步") and quantitative metrics ("90条 / 3万粉")
 * - Gentle P0 nudge (+0.15) instead of P1 lockout (-0.6)
 * - First-class coverage of all 91 ui-lib components (including 4 media-* components & 9 optional hybrids),
 *   and all 17 zero-code declarative KFPrimitives (`mode: "primitive"`)
 * - Multi-dimension Director Brief per window: Staging (speakerFocus-aware) + Camera (prosody-aware)
 *   + Transitions/Slot Effects + Media-Camera sub-modes + Macro Structures
 */
import type {
  AspectRatio,
  CameraMove,
  ChannelComponentTiers,
  ChannelTasteRule,
  PacingProfile,
  ProjectConfig,
  SharedTransitionMode,
  SlotMotionEffect,
  SlotPlacement,
  SpeakerLayoutPreset,
  Storyboard,
  TranscriptCue,
  TranscriptFile,
  TranscriptJumpCut,
  TransitionIn,
} from '@studio/schema';
import { DEFAULT_COMPONENT_DURS } from './storyboard-to-timeline.ts';
import { scanProjectAssets, type ProjectAssetInventory } from './asset-inventory.ts';
import { buildComponentTierMap, formatComponentTiersMarkdown } from './channel-brain.ts';
import { resolveTranscriptProsody } from './audio-prosody.ts';
import { isMediaRequiredComponent } from './media-slots.ts';

export type SemanticTag =
  | 'hook'
  | 'intro-self'
  | 'intro-other'
  | 'cta'
  | 'data-metric'
  | 'data-trend'
  | 'data-share'
  | 'data-rank'
  | 'comparison'
  | 'list'
  | 'definition'
  | 'process'
  | 'causality'
  | 'cycle'
  | 'turn-myth'
  | 'quote'
  | 'evidence-ui'
  | 'formula'
  | 'architecture'
  | 'accent-cue';

export type ComponentEnergy = 'low' | 'mid' | 'high';
export type ComponentInputNeed = 'text' | 'numbers' | 'media' | 'steps';
export type CatalogRenderMode = 'library';

export interface ComponentSemanticEntry {
  id: string;
  mode: CatalogRenderMode;
  category: 'framing' | 'num' | 'info' | 'logic' | 'evidence' | 'accent' | 'media';
  semantics: SemanticTag[];
  energy: ComponentEnergy;
  priority: 'P0' | 'P1';
  inputs: ComponentInputNeed[];
  position: 'opening' | 'closing' | 'any';
  summary: string;
}

export const SEMANTIC_TAG_LABELS: Record<SemanticTag, string> = {
  hook: '开场钩子/章节定调',
  'intro-self': '自我介绍/主讲身份',
  'intro-other': '介绍他人/品牌账号',
  cta: '互动号召/三连片尾',
  'data-metric': '单一关键数值/指标',
  'data-trend': '趋势走势/多期增长',
  'data-share': '比例构成/占比具象',
  'data-rank': '排行榜/横向对比',
  comparison: '方案对比/前后反差',
  list: '并列要点/清单原则',
  definition: '术语定义/概念拆解',
  process: '步骤流程/时间线',
  causality: '因果机制/树形分叉',
  cycle: '闭环飞轮/持续迭代',
  'turn-myth': '转折纠偏/误区反转',
  quote: '金句引用/原文高亮',
  'evidence-ui': '实证界面/对话/终端/评论',
  formula: '公式拆解/结构等式',
  architecture: '系统分层/流水线/四象限',
  'accent-cue': '轻量提醒/视线引导/倒计时',
};

export const COMPONENT_SEMANTIC_CATALOG: ComponentSemanticEntry[] = [
  // framing (11)
  { id: 'title-card', mode: 'library', category: 'framing', semantics: ['hook'], energy: 'high', priority: 'P0', inputs: ['text'], position: 'opening', summary: '开场钩子或章节定调幕布' },
  { id: 'clean-heading', mode: 'library', category: 'framing', semantics: ['hook', 'definition'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '无框编辑级双色大小标题' },
  { id: 'keyword-callout', mode: 'library', category: 'framing', semantics: ['accent-cue', 'hook'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '透明底核心关键词轻浮层' },
  { id: 'lower-third', mode: 'library', category: 'framing', semantics: ['intro-self', 'intro-other'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '主讲人/嘉宾身份或术语角标' },
  { id: 'beat-stack', mode: 'library', category: 'framing', semantics: ['list', 'accent-cue'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '侧边负空间随语速逐拍速弹条' },
  { id: 'cta-endcard', mode: 'library', category: 'framing', semantics: ['cta'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'closing', summary: '片尾三连/评论/下期预告转化卡' },
  { id: 'chapter-toc', mode: 'library', category: 'framing', semantics: ['hook', 'process'], energy: 'low', priority: 'P1', inputs: ['steps'], position: 'any', summary: '2-6 节章节目录与进度导航' },
  { id: 'word-slot-cycle', mode: 'library', category: 'framing', semantics: ['list', 'hook', 'turn-myth'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '句干钉死、句尾胶囊连换关键词' },
  { id: 'title-demote', mode: 'library', category: 'framing', semantics: ['hook', 'definition', 'list'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '大标题居中立起后缩到左上角当路标并展开要点' },
  { id: 'app-dock-hub', mode: 'library', category: 'framing', semantics: ['hook', 'list', 'process'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '多工具贯穿母题中枢（网格筛选/卡片总览/Dock 回访点选/星盘闭环）' },
  { id: 'kinetic-phrase', mode: 'library', category: 'framing', semantics: ['hook', 'accent-cue', 'turn-myth'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '真人负空间 1–2.6s 极简无框动力学短语与短胶囊（含 serif-contrast 衬线重音）' },
  { id: 'platform-cta', mode: 'library', category: 'framing', semantics: ['cta'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'closing', summary: '多平台原生光标互动 CTA（bilibili 长按三连 / youtube 订阅摇铃 / generic 关注勾）' },
  { id: 'archive-stamp', mode: 'library', category: 'framing', semantics: ['hook', 'process'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '纪录片风等宽打字机时间/地点档案戳（editorial / terminal / transparent）' },
  { id: 'number-arc-hook', mode: 'library', category: 'framing', semantics: ['hook', 'data-metric'], energy: 'high', priority: 'P1', inputs: ['numbers', 'text'], position: 'opening', summary: '圆弧数字滚落锁入标题钩子（如“5 分钟搭好创作系统”）' },
  { id: 'logo-reveal', mode: 'library', category: 'framing', semantics: ['intro-self', 'intro-other', 'hook'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '品牌/产品圆标回弹 + 描线闭合 + 字标侧推登场卡' },
  { id: 'brace-expand', mode: 'library', category: 'framing', semantics: ['hook', 'definition'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '花括号/方括号弹簧过冲弹开并如幕布拉开主标题的技术感极简定调卡' },
  { id: 'avatar-slot-cycle', mode: 'library', category: 'framing', semantics: ['list', 'hook'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '句中四角对焦框内角色图标垂直弹簧轮换并同步滚换身份胶囊（一个位置多种角色）' },
  { id: 'true-focus', mode: 'library', category: 'framing', semantics: ['hook', 'accent-cue', 'list'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-6 个核心词四角取景框弹簧逐词切焦 + 非焦点词光学失焦（brackets / card / pill）' },

  // num (15)
  { id: 'number-roll', mode: 'library', category: 'num', semantics: ['data-metric'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '单一数值起止滚动计数' },
  { id: 'split-flap', mode: 'library', category: 'num', semantics: ['data-metric', 'hook'], energy: 'high', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '逐位机械翻牌锁定关键数字' },
  { id: 'stack-count', mode: 'library', category: 'num', semantics: ['data-metric', 'data-share'], energy: 'mid', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '将数量具象化为一摞实体' },
  { id: 'kpi-row', mode: 'library', category: 'num', semantics: ['data-metric'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-4 个并列核心 KPI 滚动与手绘强调' },
  { id: 'ring-gauge', mode: 'library', category: 'num', semantics: ['data-share', 'data-metric'], energy: 'low', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '单一百分比/达成率圆环进度' },
  { id: 'gauge-meter', mode: 'library', category: 'num', semantics: ['data-metric', 'turn-myth'], energy: 'mid', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '半圆仪表盘指针回弹甩向目标刻度' },
  { id: 'big-left', mode: 'library', category: 'num', semantics: ['data-metric', 'causality'], energy: 'mid', priority: 'P0', inputs: ['numbers', 'text'], position: 'any', summary: '左侧巨型结论数字 + 右侧归因拆解' },
  { id: 'bar-chart-grow', mode: 'library', category: 'num', semantics: ['data-trend', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-7 组分类柱状图错峰生长对比' },
  { id: 'rank-bars', mode: 'library', category: 'num', semantics: ['data-rank', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-6 项横向排名榜由末到冠揭晓' },
  { id: 'cell-grid', mode: 'library', category: 'num', semantics: ['data-share'], energy: 'low', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '点阵逐格点亮具象化部分占整体' },
  { id: 'funnel-stages', mode: 'library', category: 'num', semantics: ['data-share', 'process'], energy: 'mid', priority: 'P1', inputs: ['numbers', 'steps'], position: 'any', summary: '3-5 层转化漏斗逐层收窄' },
  { id: 'line-chart', mode: 'library', category: 'num', semantics: ['data-trend'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '1-2 条连续走势折线图与峰值拐点标注' },
  { id: 'donut-breakdown', mode: 'library', category: 'num', semantics: ['data-share'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-5 项多段环形占比构成拆解' },
  { id: 'slider-pill', mode: 'library', category: 'num', semantics: ['comparison', 'data-metric', 'accent-cue'], energy: 'low', priority: 'P0', inputs: ['numbers', 'text'], position: 'any', summary: '紧凑玻璃滑块指示器（门槛/难度/要求高低变化）' },
  { id: 'metric-sparkline', mode: 'library', category: 'num', semantics: ['data-metric', 'data-trend'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '单一核心指标巨数 + 嵌入式迷你趋势折线与涨跌锁标' },

  // info (15)
  { id: 'checklist-pop', mode: 'library', category: 'info', semantics: ['list'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-6 条检查清单逐行擦入勾选' },
  { id: 'num-list', mode: 'library', category: 'info', semantics: ['list'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '01..06 大编号原则/铁律列表' },
  { id: 'spec-fill', mode: 'library', category: 'info', semantics: ['definition', 'list'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '2-6 个维度键逐行弹入规格值' },
  { id: 'line-swap', mode: 'library', category: 'info', semantics: ['list', 'process'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '3 组话题/步骤双行标题逐行切换' },
  { id: 'skeleton-fill', mode: 'library', category: 'info', semantics: ['architecture', 'list'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '先立结构骨架再逐块填满看板' },
  { id: 'bento-grid', mode: 'library', category: 'info', semantics: ['list', 'architecture'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '1 主格 + 2-4 辅格 Bento 亮点总览' },
  { id: 'comparison-split', mode: 'library', category: 'info', semantics: ['comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: 'A vs B 双栏优劣/新旧对比卡' },
  { id: 'vs-table', mode: 'library', category: 'info', semantics: ['comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-4 方案多维度打勾打叉横评表' },
  { id: 'tier-compare', mode: 'library', category: 'info', semantics: ['comparison'], energy: 'mid', priority: 'P1', inputs: ['text', 'numbers'], position: 'any', summary: '2-4 档定价/模型档位对比与推荐高亮' },
  { id: 'concept-spotlight', mode: 'library', category: 'info', semantics: ['definition'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '专业术语或方法论概念聚焦定义卡' },
  { id: 'myth-vs-fact', mode: 'library', category: 'info', semantics: ['turn-myth', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '误区手绘划掉退暗再揭晓真相反转卡' },
  { id: 'error-retype', mode: 'library', category: 'info', semantics: ['turn-myth', 'evidence-ui'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '打字机打出错误认知→退格删掉→重打正解' },
  { id: 'rack-focus-pair', mode: 'library', category: 'info', semantics: ['comparison', 'turn-myth'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '前后两张论点卡随口播平滑切换光学焦点' },
  { id: 'chip-select', mode: 'library', category: 'info', semantics: ['comparison', 'list'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: 'N 选 1 反色锁定聚焦卡（多候选铺开→反色锁定→引出结论与公式）' },
  { id: 'entity-card', mode: 'library', category: 'info', semantics: ['definition', 'evidence-ui'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '书/工具/硬件/人物结构化实体档案自建卡（封面+标签+荧光划重点）' },
  { id: 'card-flip-reveal', mode: 'library', category: 'info', semantics: ['comparison', 'data-metric', 'causality'], energy: 'high', priority: 'P0', inputs: ['text', 'numbers'], position: 'any', summary: '2-4 张功能卡逐张错峰沿 Y 轴 3D 翻面，正面功能 UI 翻出背面大号量化成果与对照条' },
  { id: 'card-stack', mode: 'library', category: 'info', semantics: ['list', 'hook', 'evidence-ui'], energy: 'high', priority: 'P0', inputs: ['text'], position: 'any', summary: '3-9 张模板/方案卡从底部越落越快叠成有分量的一摞，再展成扇面并抽出主角卡升起标题' },

  // logic (16)
  { id: 'three-step-flow', mode: 'library', category: 'logic', semantics: ['process'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-4 步方法论轨道依次揭示' },
  { id: 'timeline-scan', mode: 'library', category: 'logic', semantics: ['process'], energy: 'low', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-5 个时间里程碑沿主轴扫描点亮' },
  { id: 'cause-chain', mode: 'library', category: 'logic', semantics: ['causality'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-4 环原因→机制→结果因果链' },
  { id: 'iteration-loop', mode: 'library', category: 'logic', semantics: ['cycle'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '3-4 步执行流 + 底部回流闭环飞轮' },
  { id: 'pyramid-layers', mode: 'library', category: 'logic', semantics: ['architecture'], energy: 'mid', priority: 'P1', inputs: ['steps'], position: 'any', summary: '3-5 层能力/需求金字塔自底向上落位' },
  { id: 'quadrant-matrix', mode: 'library', category: 'logic', semantics: ['architecture', 'comparison'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '二维四象限坐标定位分析图' },
  { id: 'venn-overlap', mode: 'library', category: 'logic', semantics: ['comparison', 'formula'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '2-3 圆交集韦恩图与中心结论弹出' },
  { id: 'spectrum-scale', mode: 'library', category: 'logic', semantics: ['comparison'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '一维连续光谱标尺相对定位' },
  { id: 'nested-rings', mode: 'library', category: 'logic', semantics: ['architecture', 'definition'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '2-4 层同心包含关系环展开' },
  { id: 'world-canvas', mode: 'library', category: 'logic', semantics: ['process'], energy: 'mid', priority: 'P1', inputs: ['steps'], position: 'any', summary: '2-6 站长画布空间导览巡游' },
  { id: 'equation-card', mode: 'library', category: 'logic', semantics: ['formula'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: 'A = B × C + D 方法论拆解等式卡' },
  { id: 'branch-tree', mode: 'library', category: 'logic', semantics: ['causality', 'architecture'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '1→N 树形分类拆分与决策分叉图' },
  { id: 'layer-stack', mode: 'library', category: 'logic', semantics: ['architecture'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-5 层等宽系统架构/技术栈堆叠' },
  { id: 'io-pipeline', mode: 'library', category: 'logic', semantics: ['architecture', 'process'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '多输入→核心引擎→多输出 AI 加工管线（含 converge 多源汇聚变体）' },
  { id: 'clock-timeline-case', mode: 'library', category: 'logic', semantics: ['process', 'data-metric'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '跳动电子钟+图文时间轴或 24h 环形排队出片模型' },
  { id: 'map-route', mode: 'library', category: 'logic', semantics: ['process', 'architecture'], energy: 'mid', priority: 'P1', inputs: ['steps'], position: 'any', summary: '矢量抽象地图航线生长 + 途经点图钉砸落（出海/物流/地域转移）' },
  { id: 'timeline-travel', mode: 'library', category: 'logic', semantics: ['process', 'data-trend'], energy: 'high', priority: 'P0', inputs: ['steps'], position: 'any', summary: '水平时间轴三段变速旅行 + 卡片弹簧过冲弹立 + 末刻度急停推近（版本史/里程碑演进）' },

  // evidence (12)
  { id: 'quote-card', mode: 'library', category: 'evidence', semantics: ['quote'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '衬线大引号金句/书摘引用卡' },
  { id: 'terminal-window', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'process'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '终端 CLI 键入与 Agent 回显窗口' },
  { id: 'chat-thread', mode: 'library', category: 'evidence', semantics: ['evidence-ui'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-5 条对话气泡 / AI Prompt 问答流' },
  { id: 'text-highlight', mode: 'library', category: 'evidence', semantics: ['quote', 'evidence-ui'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '原文摘录荧光笔逐句划重点 + 批注' },
  { id: 'social-card', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'intro-other'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '社媒高赞评论/头条快讯/推送通知卡' },
  { id: 'code-diff', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '代码或 Prompt 改前改后逐行 -/+ Diff 窗口' },
  { id: 'danmu-praise', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'quote'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '3-5 条评论区/弹幕气泡错峰飘入与核心高亮' },
  { id: 'daw-waveform-editor', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'process'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: 'macOS 声波编辑器+同步字幕轨+错词修正' },
  { id: 'feedback-to-doc', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'cycle', 'list'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '审片吐槽气泡写入规则手册+计数器增长' },
  { id: 'multi-phone-showcase', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'list', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-4 台竖屏真机并排或扇形展示多赛道案例' },
  { id: 'creator-follow-card', mode: 'library', category: 'evidence', semantics: ['intro-other', 'evidence-ui'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '创作者主页关注卡（douyin / x / bilibili + 光标点击关注与粉丝数变化）' },
  { id: 'code-walk', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'definition'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '玻璃代码/Prompt 逐行跟焦走读窗（放大滑行聚焦 + 非活跃行压暗 + 拉回全景）' },
  { id: 'scroll-brake', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'list', 'process'], energy: 'high', priority: 'P0', inputs: ['text'], position: 'any', summary: '更新日志/长列表高速上掠指数急刹精准停位（changelog 目标抬升 / reticle-lock 同帧准星咬合）' },
  { id: 'terminal-3d', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'process'], energy: 'high', priority: 'P0', inputs: ['steps', 'text'], position: 'any', summary: '2-4 个终端窗散布 3D 空间，相机正弦拉远飞行巡航 + 透视网格 + 确定性打字与 READY 收官' },
  { id: 'scan-verify', mode: 'library', category: 'evidence', semantics: ['evidence-ui', 'list', 'process'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '文档/代码卡弹出 + 四角 L 取景括号咬合 + 单强调色速度耦合扫光往复校验并点亮 ✓' },

  // accent (5)
  { id: 'alert-banner', mode: 'library', category: 'accent', semantics: ['accent-cue', 'turn-myth'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '避坑提醒/实操技巧/前提透明浮条' },
  { id: 'annotation-cue', mode: 'library', category: 'accent', semantics: ['accent-cue'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '纯矢量手绘圈选/箭头/双下划线引导' },
  { id: 'icon-pop', mode: 'library', category: 'accent', semantics: ['accent-cue'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '极简矢量图标弹性弹出 + 短词点缀' },
  { id: 'countdown-cue', mode: 'library', category: 'accent', semantics: ['accent-cue', 'hook'], energy: 'high', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '悬念 3-2-1 倒计时或秒表耗时节拍卡' },
  { id: 'audio-wave-overlay', mode: 'library', category: 'accent', semantics: ['accent-cue', 'evidence-ui'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '人声节拍频谱均衡器与关键词胶囊叠层' },

  // first-class real-world media components (4)
  { id: 'media-stage', mode: 'library', category: 'media', semantics: ['evidence-ui', 'quote'], energy: 'mid', priority: 'P0', inputs: ['media'], position: 'any', summary: '单图/单录屏全能素材舞台（clean 展板 / tilt-reveal 3D 倾角立起 / phone 手机容器；正交支持 focus 放大聚焦与 marks 圈重点/划线）' },
  { id: 'media-crash-zoom', mode: 'library', category: 'media', semantics: ['evidence-ui', 'hook'], energy: 'high', priority: 'P0', inputs: ['media'], position: 'any', summary: '6 帧指数级急推点名摄影机（rebound 过冲回弹 / slam 撞停震屏 + hiresSrc + scanHops + sideReadout，全片 ≤ 2 次）' },
  { id: 'media-grid-hero', mode: 'library', category: 'media', semantics: ['evidence-ui', 'list'], energy: 'mid', priority: 'P0', inputs: ['media'], position: 'any', summary: '2×2 多作品/案例网格平滑变形 1 主 3 辅特写（morph / hold-hero，支持图+录屏混排）' },
  { id: 'media-live-bento', mode: 'library', category: 'media', semantics: ['evidence-ui', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['media'], position: 'any', summary: '2–4 路真实录屏/截图同屏 Bento 网格实时同播 + 按拍焦点轮换（hero-left / hero-right / quad）' },
];

export interface LexicalSemanticHint {
  tags: SemanticTag[];
  weight: 'main' | 'sub';
  hasNumbers: boolean;
  hasSteps: boolean;
  suggestsMedia: boolean;
  isFallback?: boolean;
}

const LEXICAL_RULES: Array<{ tag: SemanticTag; re: RegExp }> = [
  { tag: 'intro-self', re: /(?:大家好[，,\s]*)?(?:我是|我叫|欢迎回到)/i },
  { tag: 'intro-other', re: /(?:(?:这位|一位|某位|海外|著名)?(?:创始人|大佬|博主)(?:叫|是)|(?:账号|团队|公司)叫|发帖说|作者叫)/i },
  { tag: 'cta', re: /(?:点赞|一键三连|关注我|订阅|评论区|下期见|收藏起来|转发给)/i },
  { tag: 'hook', re: /(?:如果你是|如果你想要|直接选|那就看|那就用|可以试试|用得最多|最后一类)/i },
  { tag: 'turn-myth', re: /(?:但是|然而|其实|误区|很多人以为|你以为|恰恰相反|错在|别再|并不是.*只是|并不是.*而是|并没有|不用.*推翻|廉价特效|不许再用|没人看|不会剪|又费劲)/i },
  { tag: 'comparison', re: /(?:对比|相比|区别|优缺点|横评|还是选|\bvs\b|以前.*现在|之前.*现在|原来.*现在|旧.*新|前者.*后者|今天.*明天|左边.*右边|一边.*一边|以前|手动.*自动|传统做法|两个级别|反例.*好例子|外包.*自己|省一半|替代|升级了一遍|上升了一个档次|对不上|门槛|难度|要求.*很低|超简单|硬核|优劣|好坏|光谱|标尺|从低到高|从左到右|定价|套餐|档位|免费版|专业版)/i },
  { tag: 'data-share', re: /(?:占比|比例|份额|百分之|\d+(?:\.\d+)?%|一半|三分之|构成|漏斗|转化率|留存)/i },
  { tag: 'data-trend', re: /(?:增长|暴涨|飙升|下降|翻倍|曲线|趋势|今年.*去年|从\s*\d+.*到\s*\d+|越装越多|越剪越好|量级|压扁)/i },
  { tag: 'data-rank', re: /(?:排名|榜首|第一名|前几名|top\s*\d|跑分|星最多|最火)/i },
  { tag: 'data-metric', re: /(?:\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:多|余|几|来)?\s*(?:倍|万|亿|块|元|美元|秒|分钟|小时|天|个|项|次|张|套|种|颗|星|款|条|类|位|份|期|篇|集|场|轮|单|笔|页|行|帧|%|k\b|m\b)|\b(?:star|stars)\b|几个亿|翻了/i },
  { tag: 'process', re: /(?:第[一二三四五六七八九十\d]+[步阶段环]|一步一步|步骤|流程|首先.*然后|接下来|时间线|演进|阶段|一条龙|从剪到配|挑好.*丢给|自动.*生成|查资料|找素材|找原片|写稿|配音|出片|凌晨|早上起来|不到.*小时|操作一次|演示一遍|导览|巡游)/i },
  { tag: 'causality', re: /(?:因为|所以|导致|原因|本质上|机制|底层逻辑|分叉|决定|回头看|事半功倍|原理)/i },
  { tag: 'cycle', re: /(?:闭环|飞轮|循环|复利|迭代|正反馈|一直更新|越改越|越用越好|自我强化)/i },
  { tag: 'formula', re: /(?:公式|等于|核心要素|乘以|加上|决定因素|交集|相辅相成|缺一不可)/i },
  { tag: 'architecture', re: /(?:架构|分层|底层|技术栈|管线|流水线|象限|金字塔|模块|系统|同心|地图|拓扑|结构|基础到高阶|逐层递进)/i },
  { tag: 'definition', re: /(?:什么是|所谓|意思就是|定义|概念|换句话说|做成了一个个|专门做|专门拆解|规格|参数)/i },
  { tag: 'quote', re: /(?:说过|原话|名言|报告指出|文档里写|书中提到|金句|剪报|研报|摘录|条款)/i },
  { tag: 'evidence-ui', re: /(?:官网|网页|页面|截图|推文|评论区都在|弹幕|终端|命令行|代码|prompt|提示词|界面|录屏|github|demo|编辑器|工作台|模板库|时间轴|逐字对齐|做个.*动画|发布页|发(?:一条|了条)视频|成片对比|人声节奏|波形|声波|复刻.*声音|音频|黑屏|闪帧|文字重叠|接触表|手册|规则|决定表|组件库|封面|后台数据|播放量|涨粉|表单|聊天|微信|对话)/i },
  { tag: 'list', re: /(?:第[一二三四五六七八九十\d]+[类条点项]|三个|四个|五个|三类人|两[个大]关键|几点|要点|清单|原则|铁律|第一|第二|还有|以及|分别擅长|都能干|全都|多种风格|几十种|上百个|一套|几类|各管一类|动态字卡.*音效|换一个赛道|财经|职场|Vlog|吃播|新闻画面|发布会|官方文件)/i },
  { tag: 'accent-cue', re: /(?:注意|避坑|千万别|小心|技巧|倒计时|几秒|不顺手|不再枯燥|随手改|节奏和审美|门槛|难度|要求.*很低|超简单|硬核|圈出来|重点看)/i },
];

/**
 * Fine-grained rhetorical & conceptual sub-intent boosts so specialized components & declarative primitives
 * surface cleanly on BOTH explicit visual terms and underlying rhetorical structure (never needing literal shape names).
 */
const SUB_INTENT_BOOSTS: Array<{ re: RegExp; ids: string[]; boost: number; label: string; variantHint?: string }> = [
  { re: /(?:漏斗|转化率|逐层筛选|留存率|淘汰|层层过滤)/i, ids: ['funnel-stages'], boost: 2.4, label: '转化漏斗专精' },
  { re: /(?:四象限|二维|坐标系|矩阵定位|横轴.*纵轴|两个维度|高价值.*低成本|象限分布)/i, ids: ['quadrant-matrix'], boost: 2.5, label: '四象限坐标专精' },
  { re: /(?:韦恩|交集|(?<!文字|画面|元素|字幕)重叠|共同点|三者结合|相辅相成|缺一不可|共同决定|三者交汇)/i, ids: ['venn-overlap'], boost: 2.5, label: '交集重叠专精' },
  { re: /(?:光谱|标尺|两端|连续区间|从左到右|偏左.*偏右|介于.*之间|从轻到重|从入门到硬核)/i, ids: ['spectrum-scale'], boost: 2.4, label: '连续光谱专精' },
  { re: /(?:同心圆|核心层|外层.*内层|层层包含|由外向内|由内而外|层层嵌套|核心圈)/i, ids: ['nested-rings'], boost: 2.4, label: '同心包含专精' },
  { re: /(?:金字塔|地基|塔尖|底层能力|层级递进|从基础到高阶|底层到顶层|越往上越)/i, ids: ['pyramid-layers'], boost: 2.4, label: '金字塔层级专精' },
  { re: /(?:横评表|多维度对比|打勾.*打叉|表格对比|优缺点表)/i, ids: ['vs-table'], boost: 2.2, label: '多维横评表专精' },
  { re: /(?:定价|套餐|档位|会员版|免费版|专业版|旗舰版|付费)/i, ids: ['tier-compare'], boost: 2.4, label: '档位定价专精' },
  { re: /(?:规格|参数表|维度拆解|指标项|逐项配置)/i, ids: ['spec-fill'], boost: 2.1, label: '规格拆解专精' },
  { re: /(?:骨架|模块拆解|填满版面|看板结构)/i, ids: ['skeleton-fill'], boost: 2.1, label: '骨架填装专精' },
  { re: /(?:巡游|导览|全局地图|鸟瞰|俯冲|多站点|路线图)/i, ids: ['world-canvas'], boost: 3.4, label: '空间地图巡游专精' },
  { re: /(?:翻牌|名额|预约数|编号|倒数锁定)/i, ids: ['split-flap'], boost: 2.0, label: '机械翻牌专精' },
  { re: /(?:一摞|堆起来|摞起来|分量|积累成山|叠起来)/i, ids: ['stack-count'], boost: 2.4, label: '实物堆叠具象' },
  { re: /(?:点阵|一百个人里|十个人里|格子里|每.*个就有)/i, ids: ['cell-grid'], boost: 2.2, label: '点阵占比专精' },
  { re: /(?:环形占比|构成|份额|分布占比|各占)/i, ids: ['donut-breakdown', 'ring-gauge'], boost: 1.9, label: '环形占比专精' },
  { re: /(?:柱状|季度|各渠道|同比|环比|月均|产能对比|多组数据|销量对比)/i, ids: ['bar-chart-grow'], boost: 2.1, label: '分类柱图对比' },
  { re: /(?:仪表盘|指针|风险值|警戒线|负载)/i, ids: ['gauge-meter'], boost: 2.2, label: '仪表指针专精' },
  { re: /(?:门槛|难度|要求.*很低|要求.*低|成本低|超简单|轻松上手)/i, ids: ['slider-pill', 'gauge-meter'], boost: 1.9, label: '门槛滑块专精' },
  { re: /(?:排行榜|榜首|第一名|前几名|top\s*\d|星最多|跑分)/i, ids: ['rank-bars'], boost: 2.2, label: '排行榜专精' },
  { re: /(?:量级|差.*十倍|差距悬殊|压扁|降维打击|暴涨.*\d+倍|翻了.*倍|以前.*\d+.*小时.*现在.*\d+.*分钟)/i, ids: ['bar-chart-grow', 'big-left'], boost: 2.2, label: '量级反差对比' },
  { re: /(?:折线|走势|曲线|拐点|趋势图)/i, ids: ['line-chart'], boost: 2.0, label: '连续趋势折线' },
  { re: /(?:倒计时|3\s*2\s*1|秒表|计时|倒数|还剩.*\d+.*天)/i, ids: ['countdown-cue'], boost: 2.2, label: '倒计时专精' },
  { re: /(?:误区|很多人以为|你以为|恰恰相反|并不是.*而是|其实错了|听起来.*实际|表面上.*其实)/i, ids: ['myth-vs-fact', 'error-retype'], boost: 2.0, label: '误区纠偏专精' },
  { re: /(?:拉焦|切换焦点|换个视角|前景.*背景|表面.*本质)/i, ids: ['rack-focus-pair'], boost: 2.2, label: '光学拉焦对比' },
  { re: /(?:三步|四步|方法论|一步一步|操作步骤|步骤拆解)/i, ids: ['three-step-flow', 'timeline-scan'], boost: 1.9, label: '步骤流程专精' },
  { re: /(?:时间线|里程碑|发展史|演进|从.*年到.*年)/i, ids: ['timeline-scan', 'clock-timeline-case'], boost: 2.0, label: '时间轴里程碑' },
  { re: /(?:凌晨|早上起来|不到.*小时|24\s*小时|排队出片|一夜之间)/i, ids: ['clock-timeline-case'], boost: 2.3, label: '电子钟时间轴实战' },
  { re: /(?:底层原理|工作机制|架构示意|线稿|数据流向|内部怎么跑)/i, ids: ['cause-chain', 'io-pipeline'], boost: 2.1, label: '机制原理链路图' },
  { re: /(?:原因.*结果|因果|导致|归因|因为.*所以)/i, ids: ['cause-chain', 'big-left'], boost: 1.8, label: '因果链路专精' },
  { re: /(?:公式|等于|乘以|核心要素|核心在于.*加上|本质等于|三大因子)/i, ids: ['equation-card'], boost: 2.4, label: '公式拆解专精' },
  { re: /(?:树形|分叉|拆成.*条路径|分支决策|分类拆分)/i, ids: ['branch-tree'], boost: 2.1, label: '树形分叉专精' },
  { re: /(?:技术栈|架构分层|底座|自底向上|分层设计)/i, ids: ['layer-stack'], boost: 2.1, label: '系统分层堆叠' },
  { re: /(?:输入.*输出|流水线|加工管道|多源输入)/i, ids: ['io-pipeline'], boost: 2.1, label: 'I/O 加工管线' },
  { re: /(?:闭环|飞轮|正反馈|循环优化|复利迭代|越用越好|正向循环|自我强化)/i, ids: ['iteration-loop'], boost: 2.1, label: '闭环飞轮专精' },
  { re: /(?:越改越懂|吐槽.*规则|写入.*手册|决定表)/i, ids: ['feedback-to-doc'], boost: 2.4, label: '吐槽写手册闭环' },
  { re: /(?:剪报|档案|报告指出|研报|条款|原文摘录|书中写)/i, ids: ['text-highlight', 'media-stage'], boost: 2.3, label: '原文划重点/实证原图' },
  { re: /(?:名言|金句|原话|说过|书摘)/i, ids: ['quote-card'], boost: 1.9, label: '金句排印专精' },
  { re: /(?:排比|一句话总结|暴击金句|核心宣言|强重音|最重要的一句话|彻底打破|一句话定调)/i, ids: ['kinetic-phrase', 'clean-heading'], boost: 2.1, label: '动力学节奏排印' },
  { re: /(?:终端|命令行|\bCLI\b|\bnpm\b|\bpip\b|敲一行命令)/i, ids: ['terminal-window'], boost: 2.4, label: '终端命令专精' },
  { re: /(?:代码|改前.*改后|\bdiff\b|重构对比|旧写法.*新写法)/i, ids: ['code-diff'], boost: 2.4, label: '代码 Diff 专精' },
  { re: /(?:聊天|微信|发消息|砍价|退订|自动帮我办|同步打勾|提示词|\bprompt\b)/i, ids: ['chat-thread'], boost: 2.3, label: '对话与提示词流' },
  { re: /(?:弹幕|评论区都在|刷屏|高赞留言)/i, ids: ['danmu-praise', 'social-card'], boost: 2.1, label: '弹幕/社媒评论' },
  { re: /(?:声波|波形|配音|复刻.*声音|字幕自动对齐|错词修正)/i, ids: ['daw-waveform-editor', 'audio-wave-overlay'], boost: 2.4, label: '声波编辑专精' },
  { re: /(?:多赛道|换一个赛道|抖音.*B站|视频号.*小红书|多案例展示)/i, ids: ['multi-phone-showcase'], boost: 2.3, label: '多真机案例展示' },
  { re: /(?:四个里挑|网格.*放大|2×2.*主角|并列.*展开一个|多案例总览)/i, ids: ['media-grid-hero'], boost: 2.3, label: '网格变形主图专精' },
  { re: /(?:多视窗|同屏(?:看|对比|展示)|多角度|同步预览|局部改字|局部换图)/i, ids: ['media-live-bento'], boost: 2.3, label: '多视窗活体同播' },
  { re: /(?:盯紧(?:这个|这里)|一拍急推|点名(?:这个|它)|急推特写)/i, ids: ['media-crash-zoom'], boost: 2.4, label: '6帧急推点名专精' },
  { re: /(?:目录|章节|接下来进入|下一部分|先讲.*再讲|进入下一章|回顾上一节|章节过渡)/i, ids: ['chapter-toc', 'title-demote'], boost: 2.2, label: '章节目录/降级路标' },
  { re: /(?:这几款|多款工具|逐个盘点|接下来看第|工具合集|全家桶|盘点.*工具|下一款|工具箱)/i, ids: ['app-dock-hub'], boost: 2.2, label: '多工具母题中枢' },
  { re: /(?:核心卖点|亮点总览|四大优势|五大亮点|功能总览|全景一览)/i, ids: ['bento-grid'], boost: 2.1, label: 'Bento 亮点总览' },
  { re: /(?:依次聊聊|换三个角度|三大话题|三组对比|逐个切换)/i, ids: ['line-swap'], boost: 2.1, label: '三组话题逐行切换' },
  { re: /(?:检查清单|必备条件|验收清单|逐项勾选|自查)/i, ids: ['checklist-pop'], boost: 2.1, label: '勾选清单专精' },
  { re: /(?:铁律|原则|条建议|个要点|大关键)/i, ids: ['num-list', 'beat-stack'], boost: 2.0, label: '编号原则/侧边要点' },
  { re: /(?:节奏快|逐条弹出|连抛|一连串|三个关键点|快节奏要点)/i, ids: ['beat-stack'], boost: 2.0, label: '侧边多拍速弹' },
  { re: /(?:避坑|千万别|一定要注意|前提条件|踩坑|风险提示|实操技巧)/i, ids: ['alert-banner'], boost: 2.0, label: '避坑/前提轻提醒' },
  { re: /(?:什么是|本质定义|核心概念|专业术语|所谓.*就是|概念拆解)/i, ids: ['concept-spotlight'], boost: 2.0, label: '术语聚焦定义卡' },
  { re: /(?:核心观点|一句话点题|主题宣言|章节开篇|直接上结论)/i, ids: ['clean-heading'], boost: 1.9, label: '无框编辑级主标' },
  { re: /(?:核心关键词|记住这个词|最关键的一点|重点词)/i, ids: ['keyword-callout', 'true-focus'], boost: 1.9, label: '核心关键词浮层/逐词对焦' },
  { re: /(?:聚焦|对焦|三个关键词|核心三要素|缺一不可的词|逐词强调)/i, ids: ['true-focus'], boost: 2.2, label: '逐词光学对焦专精' },
  { re: /(?:圈出来|指向|注意看这里|画重点|手绘标注)/i, ids: ['annotation-cue', 'icon-pop'], boost: 2.2, label: '手绘视线引导' },
  { re: /(?:不仅是.*更是|从.*到.*再到|轮换|换词)/i, ids: ['word-slot-cycle'], boost: 2.1, label: '词槽轮换专精' },
  { re: /(?:评论区(?:聊聊|扣|说说|告诉我|打在)|留言说说|最想让.*AI)/i, ids: ['cta-endcard', 'platform-cta'], boost: 1.8, label: '互动评论 CTA' },
  { re: /(?:网页原图|账单原图|后台截图|实证数据)/i, ids: ['media-stage', 'media-crash-zoom'], boost: 2.1, label: '实证原图举证' },
  { re: /(?:战绩|双指标|核心指标|涨了.*粉.*做了|做了.*涨了)/i, ids: ['kpi-row', 'number-roll'], boost: 1.9, label: 'KPI 指标滚动' },
  { re: /(?:前.*后|旧版.*新版|左边.*右边|传统.*AI)/i, ids: ['comparison-split', 'media-live-bento'], boost: 1.6, label: '双栏对比专精' },
  // P0 / P1 new components & semantic variant hints (Design Detail #3)
  { re: /(?:一键三连|长按点赞|投币收藏|B站.*三连)/i, ids: ['platform-cta'], boost: 2.6, label: 'B站三连互动', variantHint: 'variant: bilibili' },
  { re: /(?:订阅频道|小铃铛|youtube.*订阅|点订阅)/i, ids: ['platform-cta'], boost: 2.6, label: 'YouTube 订阅摇铃', variantHint: 'variant: youtube' },
  { re: /(?:点个关注|关注不迷路|右上角关注)/i, ids: ['platform-cta'], boost: 2.0, label: '通用关注按钮', variantHint: 'variant: generic' },
  { re: /(?:抖音(?:博主|主页|号)|这位抖音)/i, ids: ['creator-follow-card'], boost: 2.6, label: '抖音主页关注卡', variantHint: 'variant: douyin' },
  { re: /(?:推特|X\s*(?:主页|博主|账号|作者)|twitter)/i, ids: ['creator-follow-card'], boost: 2.6, label: 'X 主页关注卡', variantHint: 'variant: x' },
  { re: /(?:UP\s*主|B站(?:博主|主页)|关注(?:这位|这个)博主)/i, ids: ['creator-follow-card'], boost: 2.4, label: '创作者主页关注卡', variantHint: 'variant: bilibili' },
  { re: /(?:逐行走读|看这几行代码|源码拆解|读一下.*代码|解析.*prompt|配置文件怎么写|函数逻辑)/i, ids: ['code-walk'], boost: 2.6, label: '代码/Prompt 逐行走读' },
  { re: /(?:单指标走势|近.*期走势|核心指标.*趋势|增长曲线.*数字|数据带走势)/i, ids: ['metric-sparkline'], boost: 2.5, label: '单巨数+迷你趋势折线' },
  { re: /(?:(?:19|20)\d{2}\s*年.*(?:旧金山|硅谷|北京|上海|深圳|杭州|纽约|东京|办公室|实验室)|回到\s*(?:19|20)\d{2}\s*年|时间地点|档案记录)/i, ids: ['archive-stamp'], boost: 2.6, label: '纪录片时间地点档案戳', variantHint: 'variant: editorial' },
  { re: /(?:只要|只需|仅仅|花)\s*\d+\s*(?:分钟|秒|步|个动作|天).*(?:搭好|搞定|学会|跑通|拉开差距)/i, ids: ['number-arc-hook'], boost: 2.5, label: '小数字弧落开场钩子' },
  { re: /(?:五选一|四选一|三选一|多选一|挑出.*一个|最终只选|从这几个里选)/i, ids: ['chip-select'], boost: 2.6, label: 'N选1反色决策聚焦' },
  { re: /(?:这本书|书评|单品评测|核心参数卡|工具档案|模型档案|价格.*亮点)/i, ids: ['entity-card'], boost: 2.4, label: '实体档案自建卡' },
  { re: /(?:品牌亮相|赞助|本频道|Logo\s*登场|官方发布)/i, ids: ['logo-reveal'], boost: 2.2, label: '品牌圆标登场' },
  { re: /(?:出海|航线|供应链转移|从.*(?:深圳|上海|北京|厦门).*到.*(?:新加坡|香港|旧金山|欧洲|北美)|跨城|地图路线)/i, ids: ['map-route'], boost: 2.6, label: '矢量地图路线图钉' },
  // Semantic variant / preset hints on existing upgraded components
  { re: /(?:字形反差|衬线重音|极克制.*强调|其实真正重要的是|核心只有一个词)/i, ids: ['kinetic-phrase'], boost: 1.9, label: '无衬线+衬线对比重音', variantHint: 'variant: serif-contrast' },
  { re: /(?:电影感主标|悬念开场|慢慢聚焦|情绪沉淀)/i, ids: ['clean-heading'], boost: 1.8, label: '字距收拢解糊预设', variantHint: 'props.reveal: cinematic-focus' },
  { re: /(?:杂志风主标|方法论定调|核心结论标题)/i, ids: ['clean-heading'], boost: 1.8, label: '基线生长裂升预设', variantHint: 'props.reveal: baseline-grow' },
  { re: /(?:如果从.*拐点|另一种假设|分叉走势|未来情景对比|区间阶段)/i, ids: ['line-chart'], boost: 2.3, label: '折线拐点分叉推演', variantHint: 'props: historySplitIndex + branchSeries / bands' },
  { re: /(?:工程标注|折线引出|部件拆解|指向参数)/i, ids: ['annotation-cue'], boost: 2.3, label: '精密工程折线引出标', variantHint: 'variant: callout' },
  { re: /(?:手账下划线|墨迹笔触|毛笔划重点)/i, ids: ['annotation-cue'], boost: 2.2, label: '可变笔锋墨迹下划线', variantHint: 'variant: ink-underline' },
  { re: /(?:长命令|特写敲命令|跟着光标打字)/i, ids: ['terminal-window'], boost: 2.3, label: '光标锁焦微距跟拍', variantHint: 'variant: macro-follow' },
  { re: /(?:正在输入|微信实况|贴表情|聊天自演)/i, ids: ['chat-thread'], boost: 2.2, label: '聊天输入中+表情自演', variantHint: 'variant: live-flow' },
  { re: /(?:多源汇聚|汇成一张表|全部归口|合二为一|汇总到一个)/i, ids: ['io-pipeline'], boost: 2.4, label: '多源曲线物理汇聚', variantHint: 'variant: converge' },
  // video-shotcraft ported cinematic motion cards
  { re: /(?:更新日志|\bchangelog\b|发布记录|迭代了.*版本|一直在更新|长列表.*锁定|今天这条最重磅)/i, ids: ['scroll-brake'], boost: 3.2, label: '长卷急刹精准停位', variantHint: 'variant: changelog | reticle-lock' },
  { re: /(?:版本史|发展历程|时间旅行|一路演进|从\s*v?1\.0\s*到|里程碑.*推近|每一版都在)/i, ids: ['timeline-travel'], boost: 3.2, label: '水平时间轴变速旅行' },
  { re: /(?:三步命令|多步\s*CLI|三个终端|终端.*流水线|init.*render.*export|空间终端|3D\s*终端)/i, ids: ['terminal-3d'], boost: 3.4, label: '3D 空间多终端巡航' },
  { re: /(?:花括号|方括号|括号拉开|符号定调|极简技术标题|用一对符号|技术概念定调)/i, ids: ['brace-expand'], boost: 3.3, label: '括号拉幕极简定调', variantHint: 'variant: braces | brackets' },
  { re: /(?:翻面|翻牌|翻转揭晓|功能.*成果|投入.*产出|三项改造.*三个结果|表面.*翻开|逐张翻出)/i, ids: ['card-flip-reveal'], boost: 3.3, label: '功能→成果 3D 翻面', variantHint: 'variant: row | single' },
  { re: /(?:模板库|卡片墙|卡片堆|叠成一摞|展开成扇面|展成扇面|扇形展开|发牌叠压|抽出主角|一整套模板|一组模板卡|一组方案卡|一整套配方|card.?stack)/i, ids: ['card-stack'], boost: 3.4, label: '发牌叠压扇面抽卡', variantHint: 'variant: fan | compact | transparent' },
  { re: /(?:扫光|正在扫描|逐项体检|自动校验|解析这份文档|自动审核|静态体检|逐条检查通过)/i, ids: ['scan-verify'], boost: 3.3, label: '四角取景扫光校验', variantHint: 'variant: document | code' },
  { re: /(?:多种角色|一人顶.*岗|同时扮演|既是.*又是.*还是|一个位置.*角色|角色轮换|摄制组.*角色|切换不同身份)/i, ids: ['avatar-slot-cycle'], boost: 3.3, label: '对焦框角色轮换', variantHint: 'variant: card | inline' },
];

const METAPHOR_HELPER_RULES: Array<{ re: RegExp; api: string; reason: string }> = [
  { re: /(?:门槛|跨栏|成本高|价格壁垒|拉齐|同一水平线)/i, api: 'KFPrimitives.createHurdleSvg + createSharedBaseline', reason: '用共享虚线地平线 + 跨栏高度直观呈现门槛高低' },
  { re: /(?:红砖墙|砌墙|壁垒|封锁|阻隔|打通|推倒.*墙|突破障碍)/i, api: 'KFPrimitives.createBrickWallSvg', reason: '用砖墙砌起/坍塌隐喻网络或能力阻隔' },
  { re: /(?:电量|配额|额度|耗尽|掉电|续航|告急|算力焦虑)/i, api: 'KFPrimitives.createBatterySvg', reason: '用电池掉电/满格隐喻配额与算力消耗' },
  { re: /(?:分身|机器人|小助手|替你干活|7\s*[×xX]\s*24|自动跑)/i, api: 'KFPrimitives.createRobotSvg', reason: '用极简拟人机器人角色演绎自动化执行' },
  { re: /(?:斜切|2\.5D|画册|展示板|立起来|倾斜卡片)/i, api: 'KFPrimitives.createIsometricSlab', reason: '用 2.5D 等距斜切展示板叠加辅助对齐线' },
  { re: /(?:时代演进|发展史|长卷|年份|从.*年一路走到)/i, api: 'KFPrimitives.createGhostWatermark', reason: '用巨幅低对比幽灵水印做横向时间长卷底景' },
  { re: /(?:盖章|驳回|实锤|定论|通过验收|踩雷)/i, api: 'KFPrimitives.createStamp / createStickyTag', reason: '用倾斜实体印章或手作便签纸强化定论质感' },
];

export function detectMetaphorHelpers(text: string): Array<{ api: string; reason: string }> {
  const out: Array<{ api: string; reason: string }> = [];
  for (const rule of METAPHOR_HELPER_RULES) {
    if (rule.re.test(text)) {
      out.push({ api: rule.api, reason: rule.reason });
    }
  }
  return out.slice(0, 2);
}

const ORDINAL_MARKER_RE = /第[一二三四五六七八九十百\d]+[步类条点项节章部分回讲]/g;
const STEP_SIGNAL_RE =
  /(?:第[一二三四五六七八九十\d]+[步阶段环]|首先.*然后|一步一步|步骤|流程|方法论|流水线|管线|时间线|演进|操作一次|演示一遍)/;

/**
 * Deterministic lightweight FNV-1a 32-bit hash in [0, 1) to replace alphabetical tie-breakers.
 */
function deterministicHash01(seedStr: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Extracts semantic intent tags and media/number/step signals from Chinese/English spoken copy.
 * Strips Chinese ordinal step markers ("第一步/第三步") before testing `hasNumbers` to avoid
 * false quantitative boosts on procedural copy.
 */
export function detectSemanticHints(text: string, position: 'opening' | 'closing' | 'any' = 'any'): LexicalSemanticHint {
  const clean = text.trim();
  const tags: SemanticTag[] = [];
  for (const rule of LEXICAL_RULES) {
    if (rule.re.test(clean)) {
      tags.push(rule.tag);
    }
  }
  let isFallback = false;
  if (position === 'opening' && !tags.includes('hook') && !tags.includes('intro-self')) {
    tags.unshift('hook');
  }
  if (tags.length === 0) {
    isFallback = true;
    tags.push(position === 'closing' ? 'cta' : 'accent-cue');
  }
  const withoutOrdinals = clean.replace(ORDINAL_MARKER_RE, ' ');
  const hasNumbers =
    /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|(?:[二三四五六七八九十百千万亿两]+|一[百千万亿])(?:个|倍|成|项|天|秒|分钟|小时|年|张|套|种|颗|款|万|亿|条|期|篇|集)|一(?:倍|成|半|天|秒|分钟|小时|年)/.test(
      withoutOrdinals,
    );
  const hasSteps = STEP_SIGNAL_RE.test(clean);
  const suggestsMedia =
    /(?:官网|网页|页面|截图|推文|github|界面|录屏|报告|原帖|界面上|实测|你看这个|编辑器|模板库|发布页|成片对比|旧版.*视频|新版.*视频|两条视频|后台数据|文章|文档|竖图|海报|封面)/i.test(
      clean,
    );
  const weight: 'main' | 'sub' = clean.length >= 12 || tags.length >= 1 ? 'main' : 'sub';
  return { tags, weight, hasNumbers, hasSteps, suggestsMedia, isFallback };
}

export interface ScoredComponentCandidate {
  id: string;
  mode: CatalogRenderMode;
  category: ComponentSemanticEntry['category'];
  score: number;
  matchedSemantics: SemanticTag[];
  reasons: string[];
  summary: string;
  variantHint?: string;
}

export interface MediaCameraRecommendation {
  mode:
    | 'media-stage'
    | 'media-stage (phone)'
    | 'media-stage (tilt-reveal)'
    | 'media-crash-zoom'
    | 'media-grid-hero'
    | 'media-live-bento';
  frameStyle?: 'card' | 'bleed';
  reason: string;
  captureHint?: string;
  assetHint?: string;
}

export interface WindowProsodySummary {
  peakCount: number;
  highPeakSec?: number;
  maxDbAboveMedian?: number;
  pauseAfterSec?: number;
  pace?: 'slow' | 'normal' | 'fast';
}

export interface OverlayPairingAdvice {
  slotPlacement: 'sidecar' | 'overlay-right' | 'overlay-left' | 'primary';
  componentId: string;
  mode: CatalogRenderMode;
  reason: string;
}

export interface ParallelTrackSuggestions {
  overlay: ScoredComponentCandidate[];
  structured: ScoredComponentCandidate[];
  camera?: MediaCameraRecommendation;
  metaphorHelpers?: Array<{ api: string; reason: string }>;
  allowPureSpeaker?: boolean;
}

export interface DirectorWindowAdvice {
  staging: {
    layout: SpeakerLayoutPreset;
    slotPlacement?: SlotPlacement;
    reason: string;
  };
  camera: {
    move: CameraMove;
    snapToBeat: boolean;
    reason: string;
  };
  transition: {
    transitionIn: TransitionIn;
    enterEffect?: SlotMotionEffect;
    exitEffect?: SlotMotionEffect;
    sharedTransition?: SharedTransitionMode;
    reason: string;
  };
  overlayPairing?: OverlayPairingAdvice;
  mediaCamera?: MediaCameraRecommendation;
  prosody?: WindowProsodySummary;
}

export type RecipeId =
  | 'hero-type'
  | 'speaker-sidebar'
  | 'text-window'
  | 'tutorial-console'
  | 'triptych'
  | 'chapter-page';

export const RECIPE_LABELS: Record<RecipeId, string> = {
  'hero-type': 'R1 巨字宣言',
  'speaker-sidebar': 'R2 真人侧栏',
  'text-window': 'R3 左文右窗',
  'tutorial-console': 'R4 教程控制台',
  triptych: 'R5 三联',
  'chapter-page': 'R6 章节页',
};

/**
 * Maps detected semantics to the channel composition recipe (channel-style-guide.md) the
 * director should start from. Pure heuristic; the AI director makes the final call.
 */
export function recommendRecipeForWindow(params: {
  tags: readonly SemanticTag[];
  suggestsMedia: boolean;
  position: 'opening' | 'closing' | 'any';
}): RecipeId {
  const t = new Set(params.tags);
  if (params.position === 'opening' || t.has('hook')) return 'hero-type';
  if (params.suggestsMedia || t.has('evidence-ui')) return 'text-window';
  if (t.has('process') && !t.has('list')) return 'tutorial-console';
  const numericTags = ['data-metric', 'data-share', 'data-rank', 'data-trend'].filter((k) => t.has(k as SemanticTag));
  if (numericTags.length > 0) return 'triptych';
  return 'speaker-sidebar';
}

export interface WindowComponentSuggestion {
  windowId: string;
  startSec: number;
  endSec: number;
  text: string;
  detectedSemantics: SemanticTag[];
  suggestsMedia: boolean;
  candidates: ScoredComponentCandidate[];
  tracks?: ParallelTrackSuggestions;
  directorAdvice?: DirectorWindowAdvice;
  roughCutJumpCuts?: TranscriptJumpCut[];
  /** Suggested channel composition recipe (R1–R6) for this window. */
  recipe?: RecipeId;
}

const NARRATIVE_OVERLAY_IDS = new Set([
  'kinetic-phrase',
  'beat-stack',
  'keyword-callout',
  'clean-heading',
  'word-slot-cycle',
  'brace-expand',
  'avatar-slot-cycle',
]);

const POINTER_OR_TIMER_IDS = new Set([
  'annotation-cue',
  'icon-pop',
  'countdown-cue',
]);

const FAST_TECH_FAVORED_IDS = new Set([
  'kinetic-phrase',
  'slider-pill',
  'app-dock-hub',
  'keyword-callout',
  'beat-stack',
  'media-stage',
  'media-crash-zoom',
  'media-grid-hero',
  'media-live-bento',
  'card-flip-reveal',
  'card-stack',
  'scan-verify',
  'avatar-slot-cycle',
  'scroll-brake',
  'timeline-travel',
  'terminal-3d',
]);

const DEEP_DIVE_FAVORED_IDS = new Set([
  'layer-stack',
  'io-pipeline',
  'branch-tree',
  'pyramid-layers',
  'quadrant-matrix',
  'timeline-scan',
  'world-canvas',
  'text-highlight',
  'terminal-3d',
]);

const OVERLAY_TRACK_IDS = new Set([
  'kinetic-phrase',
  'beat-stack',
  'keyword-callout',
  'clean-heading',
  'lower-third',
  'alert-banner',
  'annotation-cue',
  'icon-pop',
  'slider-pill',
  'audio-wave-overlay',
  'word-slot-cycle',
  'danmu-praise',
  'brace-expand',
  'avatar-slot-cycle',
]);

function buildParallelTracks(
  allScored: ScoredComponentCandidate[],
  hint: LexicalSemanticHint,
  text: string,
  mediaCamera?: MediaCameraRecommendation,
): ParallelTrackSuggestions {
  const overlay = allScored
    .filter((c) => OVERLAY_TRACK_IDS.has(c.id))
    .slice(0, 2);
  const structured = allScored
    .filter((c) => c.mode === 'library' && !OVERLAY_TRACK_IDS.has(c.id))
    .slice(0, 2);
  const metaphorHelpers = detectMetaphorHelpers(text);

  return {
    overlay,
    structured,
    ...(mediaCamera ? { camera: mediaCamera } : {}),
    ...(metaphorHelpers.length > 0 ? { metaphorHelpers } : {}),
    ...(hint.isFallback ? { allowPureSpeaker: true } : {}),
  };
}

/**
 * Ranks top-K components + declarative director primitives for a single beat/segment using
 * semantic match, balanced specificity, fine-grained rhetorical & conceptual sub-intent boosts,
 * duration fit, pacingProfile fit, real project asset inventory, rotation penalties,
 * and a deterministic hash tie-breaker (zero A-Z bias, zero 1-tag P1 hijack).
 */
export function recommendComponentsForWindow(params: {
  text: string;
  position: 'opening' | 'closing' | 'any';
  recentUsedIds: string[];
  crossEpisodeCooldown?: string[];
  hasMedia?: boolean;
  topK?: number;
  rotationSeed?: number;
  durSec?: number;
  pacingProfile?: PacingProfile;
  assets?: ProjectAssetInventory | null;
  hasMascot?: boolean;
  /** Channel component preference tiers (signature / preferred / caution / banned). */
  componentTiers?: ChannelComponentTiers | null;
}): {
  hint: LexicalSemanticHint;
  candidates: ScoredComponentCandidate[];
  allScored: ScoredComponentCandidate[];
} {
  const hint = detectSemanticHints(params.text, params.position);
  const topK = params.topK ?? 3;
  const recentSet = new Set(params.recentUsedIds);
  const crossEpSet = new Set(params.crossEpisodeCooldown ?? []);
  const tagSet = new Set(hint.tags);
  const seed = params.rotationSeed ?? 0;
  const assets = params.assets ?? null;
  const hasRealAssets = Boolean(assets && assets.totalVisualAssets > 0);
  const hasMascot = Boolean(params.hasMascot || assets?.hasMascot);
  const tierMap = buildComponentTierMap(params.componentTiers);

  // Precompute sub-intent boosts triggered by spoken copy (including variant/preset hints)
  const boostById = new Map<string, { boost: number; labels: string[]; variantHint?: string }>();
  for (const rule of SUB_INTENT_BOOSTS) {
    if (rule.re.test(params.text)) {
      for (const id of rule.ids) {
        const cur = boostById.get(id) ?? { boost: 0, labels: [] };
        if (rule.boost >= cur.boost) {
          cur.boost = rule.boost;
          if (rule.variantHint) cur.variantHint = rule.variantHint;
        } else if (!cur.variantHint && rule.variantHint) {
          cur.variantHint = rule.variantHint;
        }
        if (!cur.labels.includes(rule.label)) cur.labels.push(rule.label);
        boostById.set(id, cur);
      }
    }
  }

  const scored: Array<ScoredComponentCandidate & { _tieHash: number }> = [];
  for (const entry of COMPONENT_SEMANTIC_CATALOG) {
    const matched = entry.semantics.filter((t) => tagSet.has(t));
    const subBoost = boostById.get(entry.id);
    if (matched.length === 0 && !subBoost) continue;

    // Balanced specificity (+0.14 max on single tag); zeroed on synthetic fallback narration
    // so 2-tag, 3-tag, and 4-tag P0 narrative overlays (kinetic-phrase / beat-stack /
    // keyword-callout / word-slot-cycle) rotate evenly via hash.
    const specificity =
      matched.length > 0 && !hint.isFallback
        ? (matched.length / entry.semantics.length) * 0.14
        : 0;
    const intentBase = matched.length > 0 ? matched.length * 3.0 + specificity : subBoost && subBoost.boost >= 1.8 ? 3.0 : 0;
    let score = intentBase;
    const reasons: string[] = [];

    if (matched.length > 0) {
      reasons.push(`匹配语义(${matched.map((t) => SEMANTIC_TAG_LABELS[t]).join('/')})`);
    }
    if (subBoost) {
      score += subBoost.boost;
      reasons.push(subBoost.labels[0]!);
    }

    // Gentle P0 nudge (+0.15) keeps P1 specialized entries reachable on sub-intents & rotation
    if (entry.priority === 'P0') {
      score += 0.15;
    }

    // Neutral narration fallback restraint: prefer clean editorial overlays over pointer/timer gadgets
    if (hint.isFallback && params.position === 'any' && !subBoost) {
      if (NARRATIVE_OVERLAY_IDS.has(entry.id)) {
        score += 0.35;
        reasons.push('叙事留白轻叠层优先');
      } else if (POINTER_OR_TIMER_IDS.has(entry.id)) {
        score -= 0.45;
      }
    }

    if (entry.inputs.includes('media')) {
      if (params.hasMedia || hint.suggestsMedia) {
        score += 2.0 + (hasRealAssets ? 0.45 : 0);
        reasons.push(hasRealAssets ? '项目已有实证素材' : '真实页面/截图证据优先');
      } else if (hasRealAssets && (tagSet.has('evidence-ui') || tagSet.has('comparison'))) {
        score += 0.65;
        reasons.push('可复用项目现成素材');
      } else {
        score -= 1.8;
        reasons.push('需补充外部素材');
      }
    }

    if (entry.inputs.includes('numbers') && hint.hasNumbers) {
      score += 0.75;
      reasons.push('含具体量化数值');
    } else if (entry.inputs.includes('numbers') && !hint.hasNumbers && entry.category === 'num' && !subBoost) {
      score -= 0.45;
    }

    if (entry.inputs.includes('steps') && hint.hasSteps) {
      score += 0.45;
      reasons.push('含步骤/结构推进');
    }

    if (params.position !== 'any' && entry.position === params.position) {
      score += 1.25;
      reasons.push(params.position === 'opening' ? '开场专用加分' : '收尾专用加分');
    } else if (params.position === 'any' && entry.position !== 'any') {
      score -= 1.25;
      reasons.push('非首尾段慎用首尾专用卡');
    }

    // Duration fit against DEFAULT_COMPONENT_DURS
    if (typeof params.durSec === 'number' && Number.isFinite(params.durSec)) {
      const defDur = DEFAULT_COMPONENT_DURS[entry.id] ?? 3.0;
      if (defDur >= 4.8 && params.durSec < defDur * 0.62) {
        score -= 0.85;
        reasons.push(`偏长载体(建议≥${defDur.toFixed(1)}s可合并邻窗)`);
      } else if (defDur >= 4.8 && params.durSec >= defDur * 0.85) {
        score += 0.35;
        reasons.push('窗口时长充裕');
      } else if (params.durSec <= 2.4 && defDur <= 2.2) {
        score += 0.25;
        reasons.push('适配短拍');
      }
    }

    // Pacing profile fit
    if (params.pacingProfile === 'fast-tech' && FAST_TECH_FAVORED_IDS.has(entry.id)) {
      score += 0.3;
    } else if (params.pacingProfile === 'deep-dive' && DEEP_DIVE_FAVORED_IDS.has(entry.id)) {
      score += 0.3;
    }

    const tier = tierMap.size > 0 ? tierMap.get(entry.id.toLowerCase()) : undefined;
    if (tier === 'banned') continue;

    if (recentSet.has(entry.id)) {
      const penalty = tier === 'signature' ? 1.2 : 2.6;
      score -= penalty;
      reasons.push(tier === 'signature' ? '前2镜已用(招牌轻扣)' : '前2镜已用(轮换扣分)');
    }
    if (crossEpSet.has(entry.id) && tier !== 'signature') {
      score -= 1.6;
      reasons.push('近几期高频(跨期冷却)');
    }
    if (tier === 'signature') {
      score += 1.2;
      reasons.push('频道招牌');
    } else if (tier === 'preferred') {
      score += 0.6;
      reasons.push('频道常用');
    } else if (tier === 'caution') {
      score -= 1.5;
      reasons.push('频道慎用(需写理由)');
    }

    scored.push({
      id: entry.id,
      mode: entry.mode,
      category: entry.category,
      score: Number(score.toFixed(3)),
      matchedSemantics: matched,
      reasons,
      summary: entry.summary,
      ...(subBoost?.variantHint ? { variantHint: subBoost.variantHint } : {}),
      _tieHash: deterministicHash01(`${seed}:${params.text.length}:${entry.id}`),
    });
  }

  scored.sort((a, b) => {
    const diff = b.score - a.score;
    if (Math.abs(diff) > 0.001) return diff;
    return b._tieHash - a._tieHash;
  });

  const cleanAll = scored.map(({ _tieHash: _omit, ...rest }) => rest);
  return {
    hint,
    candidates: cleanAll.slice(0, topK),
    allScored: cleanAll,
  };
}

/**
 * Recommends one of the 4 unified `media-*` components (`media-stage`, `media-crash-zoom`,
 * `media-grid-hero`, `media-live-bento`) using spoken copy semantics and scanned project assets.
 */
export function recommendMediaCameraMode(
  text: string,
  tags: SemanticTag[],
  suggestsMedia: boolean,
  options?: {
    aspectRatio?: AspectRatio;
    assets?: ProjectAssetInventory | null;
  },
): MediaCameraRecommendation | undefined {
  const assets = options?.assets ?? null;

  if (
    /(?:盯紧(?:这个|这里)|一拍急推|点名(?:这个|它)|重点看(?:这个|这里)|直接(?:砸到|按到|推到)|就是这个(?:模块|按钮|卡片|位置)|急推特写)/i.test(
      text,
    ) &&
    (suggestsMedia || tags.includes('evidence-ui'))
  ) {
    return {
      mode: 'media-crash-zoom',
      frameStyle: 'card',
      reason:
        '功能段强“点名”镜头用 media-crash-zoom（variant:"rebound" 弹性回弹 / "slam" 撞停震屏，全片 ≤2 次，大倍率配 hiresSrc 防糊字）',
    };
  }
  if (/(?:四个里挑|网格.*放大|2×2.*主角|并列.*展开一个|几张截图|多个案例|一组图|案例截图)/i.test(text) && (suggestsMedia || (assets?.images.length ?? 0) >= 3)) {
    return {
      mode: 'media-grid-hero',
      frameStyle: 'card',
      reason: '2–4 张案例图/录屏总览平滑变形 1 主 3 辅特写，用 media-grid-hero（variant: "morph" | "hold-hero"）',
      ...(assets && assets.images.length >= 2
        ? { assetHint: `已有 ${assets.images.length} 张素材可排入 media-grid-hero` }
        : {}),
    };
  }
  if (
    /(?:多视窗|同屏(?:看|对比|展示)|多角度|同步预览|局部改字|局部换图|两条视频|成片对比|前后视频)/i.test(text) ||
    (assets && assets.videos.length >= 2 && (suggestsMedia || tags.includes('comparison')))
  ) {
    return {
      mode: 'media-live-bento',
      frameStyle: 'card',
      reason: '2–4 路画面同屏实时播放 + 按拍焦点轮换，用 media-live-bento（variant: "hero-left" | "hero-right" | "quad"）',
      ...(assets && assets.videos.length >= 2
        ? { assetHint: `可用已有视频：${assets.videos.slice(0, 3).map((v) => v.relPath).join(' / ')}` }
        : {}),
    };
  }
  if (
    (/(?:手机|App|移动端|小程序|小红书.*页|抖音.*页|竖图|竖屏截图)/i.test(text) && (suggestsMedia || (assets?.portraitImages.length ?? 0) > 0)) ||
    (suggestsMedia &&
      (options?.aspectRatio ?? '16:9') === '16:9' &&
      (assets?.portraitImages.length ?? 0) > 0 &&
      (assets?.landscapeImages.length ?? 0) === 0 &&
      (assets?.webCaptures.length ?? 0) === 0)
  ) {
    return {
      mode: 'media-stage (phone)',
      frameStyle: 'card',
      reason: '竖屏 App 截图/录屏进横屏用 media-stage variant="phone"（或 multi-phone-showcase 多台并排）',
      ...(assets?.portraitImages[0] ? { assetHint: `竖图可用：${assets.portraitImages[0].relPath}` } : {}),
    };
  }
  if (/(?:高颜值|主视觉|产品首页|成品海报|立体亮相|3D.*立起)/i.test(text) && suggestsMedia) {
    return {
      mode: 'media-stage (tilt-reveal)',
      frameStyle: 'card',
      reason: '单图/单视频产品整体亮相先正视读清再 3D 倾角立起，用 media-stage variant="tilt-reveal"',
    };
  }
  if (suggestsMedia || /(?:官网|网页|页面|截图|后台数据|界面|推文|github|研报|条款|原文)/i.test(text)) {
    const cap = assets?.webCaptures[0];
    return {
      mode: 'media-stage',
      frameStyle: 'card',
      reason: '真实网页/UI/文档截图首选 media-stage（支持正交 focus 放大聚焦 + marks 荧光划线/圈重点，全屏槽位自动 bleed 脱框）',
      captureHint: 'npm run capture-page -- <projectId> --url <URL> --slug <slug> --selectors "<sel1>,<sel2>"',
      ...(cap ? { assetHint: `已有抓取坐标：${cap.relPath}（${cap.stopCount ?? 0} 个测点）` } : {}),
    };
  }
  return undefined;
}

function summarizeWindowProsody(
  transcript: TranscriptFile | null | undefined,
  startSec: number,
  endSec: number,
  resolvedProsody?: ReturnType<typeof resolveTranscriptProsody>,
): WindowProsodySummary | undefined {
  const prosody = resolvedProsody ?? transcript?.prosody;
  if (!prosody) return undefined;

  const peaks = prosody.emphasisPeaks.filter((p) => p.atSec >= startSec - 0.1 && p.atSec <= endSec + 0.1);
  const highPeaks = peaks.filter((p) => p.strength === 'high');
  const topPeak = peaks.reduce<(typeof peaks)[number] | null>(
    (best, p) => (!best || p.dbAboveMedian > best.dbAboveMedian ? p : best),
    null,
  );
  const pauseAfter = prosody.pauseBreaks.find(
    (pb) => pb.startSec >= endSec - 0.25 && pb.startSec <= endSec + 0.45,
  );

  // Match overlapping cue paces
  const overlappingCueIndices = new Set(
    (transcript?.cues ?? [])
      .filter((c) => c.endSec > startSec && c.startSec < endSec)
      .map((c) => c.index),
  );
  const paces = prosody.paceProfile.filter((pp) => overlappingCueIndices.has(pp.cueIndex));
  let pace: 'slow' | 'normal' | 'fast' | undefined;
  if (paces.length > 0) {
    const fastN = paces.filter((p) => p.pace === 'fast').length;
    const slowN = paces.filter((p) => p.pace === 'slow').length;
    pace = fastN > slowN ? 'fast' : slowN > fastN ? 'slow' : 'normal';
  }

  if (peaks.length === 0 && !pauseAfter && !pace) return undefined;
  return {
    peakCount: peaks.length,
    ...(highPeaks[0] ? { highPeakSec: highPeaks[0].atSec } : {}),
    ...(topPeak ? { maxDbAboveMedian: topPeak.dbAboveMedian } : {}),
    ...(pauseAfter ? { pauseAfterSec: pauseAfter.durationSec } : {}),
    ...(pace ? { pace } : {}),
  };
}

function pickEnabledLayout(
  candidates: readonly SpeakerLayoutPreset[],
  disabledSet: ReadonlySet<SpeakerLayoutPreset>,
  fallback: SpeakerLayoutPreset = 'full-center',
): SpeakerLayoutPreset {
  for (const c of candidates) {
    if (!disabledSet.has(c)) return c;
  }
  return disabledSet.has(fallback) ? 'full-center' : fallback;
}

function deriveDirectorWindowAdvice(params: {
  windowIndex: number;
  totalWindows: number;
  startSec: number;
  endSec: number;
  text: string;
  hint: LexicalSemanticHint;
  topCandidate?: ScoredComponentCandidate;
  mediaCamera?: MediaCameraRecommendation;
  prosody?: WindowProsodySummary;
  project?: ProjectConfig | null;
  pacingProfile?: PacingProfile;
  prevLayout?: SpeakerLayoutPreset;
  prevCameraMove?: CameraMove;
  recentLayouts: SpeakerLayoutPreset[];
  disabledLayouts?: SpeakerLayoutPreset[];
}): DirectorWindowAdvice {
  const {
    windowIndex,
    totalWindows,
    startSec,
    endSec,
    text,
    hint,
    topCandidate,
    mediaCamera,
    prosody,
    project,
    pacingProfile,
    prevLayout,
    prevCameraMove,
    recentLayouts,
    disabledLayouts,
  } = params;
  const disabledSet = new Set<SpeakerLayoutPreset>(disabledLayouts ?? []);

  const dur = Math.max(0.5, endSec - startSec);
  const focusX = project?.speakerFocus?.x ?? 0.5;
  const speakerRight = focusX >= 0.56;
  const speakerLeft = focusX <= 0.44;
  const hasMatte = Boolean(project?.aRollMattePath);
  const isOpening = windowIndex === 0;
  const isClosing = windowIndex === totalWindows - 1 && totalWindows >= 3;
  const tags = new Set(hint.tags);
  const topId = topCandidate?.id ?? '';

  const PIP_CORNER_SHOWCASE_IDS = new Set([
    'line-swap',
    'skeleton-fill',
    'world-canvas',
    'bento-grid',
    'clock-timeline-case',
    'multi-phone-showcase',
    'app-dock-hub',
  ]);

  // 1. Staging (speakerFocus-aware + pacingProfile-aware + mirror-balanced + semantic-driven)
  let layout: SpeakerLayoutPreset = 'full-center';
  let slotPlacement: SlotPlacement | undefined;
  let stagingReason = '常规真人主镜保持眼神连接';

  const lastTwoSame =
    recentLayouts.length >= 2 &&
    recentLayouts[recentLayouts.length - 1] === recentLayouts[recentLayouts.length - 2];
  const avoidLayout = lastTwoSame ? recentLayouts[recentLayouts.length - 1] : undefined;

  if (mediaCamera?.mode === 'media-live-bento') {
    layout = 'cutaway-full-broll';
    slotPlacement = 'primary';
    stagingReason = '多视窗实证对比需要 100% 满屏清晰度，采用全屏切出挂载 media-live-bento';
  } else if (hasMatte && (isOpening || tags.has('quote')) && (topId === 'clean-heading' || topId === 'kinetic-phrase')) {
    layout = 'full-center';
    slotPlacement = 'behind-speaker';
    stagingReason = '已配置人物抠像通道 aRollMattePath，开启 2.5D 景深三明治将大字置于人物背后';
  } else if (tags.has('intro-self')) {
    layout = 'full-center';
    slotPlacement = 'overlay-bottom';
    stagingReason = '自我介绍段保持全屏真人近景 + 底部轻量 lower-third';
  } else if (
    isOpening &&
    prosody?.highPeakSec === undefined &&
    !tags.has('turn-myth') &&
    !mediaCamera &&
    (topId === 'title-card' || topId === 'split-flap' || topId === 'clean-heading' || tags.has('hook'))
  ) {
    if (pacingProfile === 'deep-dive') {
      layout = pickEnabledLayout(
        speakerRight
          ? ['pip-canvas-right', 'pip-canvas', 'cutaway-full-broll']
          : ['pip-canvas', 'pip-canvas-right', 'cutaway-full-broll'],
        disabledSet,
      );
      stagingReason = '深度评测开场：启用全出血白板 Macro-Scene 建立全片视觉母题';
    } else {
      layout = pickEnabledLayout(['cutaway-full-broll', 'pip-canvas', 'full-center'], disabledSet);
      slotPlacement = layout === 'cutaway-full-broll' ? 'fullscreen' : undefined;
      stagingReason = '开场黄金 3 秒强视觉切入，建议配 curtain-up + 下镜 chapter-wipe 实色揭幕';
    }
  } else if (
    (tags.has('comparison') && /(?:左边.*右边|A.*B|旧.*新|一边.*一边|两者|优劣|反差|对比)/.test(text)) &&
    avoidLayout !== 'center-wings' &&
    !disabledSet.has('center-wings')
  ) {
    layout = 'center-wings';
    stagingReason = '双边对照语义：真人居中做裁判，左右双翼（primary + secondaryOverlay）对称呈现对比双方';
  } else if (
    mediaCamera &&
    (mediaCamera.mode === 'media-stage' ||
      mediaCamera.mode === 'media-stage (tilt-reveal)' ||
      mediaCamera.mode === 'media-stage (phone)' ||
      mediaCamera.mode === 'media-crash-zoom')
  ) {
    const preferLeftRect = speakerLeft || (!speakerRight && prevLayout === 'split-secondary');
    const fallbackForMedia: SpeakerLayoutPreset[] =
      mediaCamera.mode === 'media-stage (phone)'
        ? ['pip-corner', 'pip-canvas', 'split-primary', 'split-secondary']
        : ['pip-canvas', 'pip-corner', 'split-primary', 'split-secondary'];
    layout = pickEnabledLayout(
      preferLeftRect
        ? ['pip-rect-left', 'pip-rect-right', ...fallbackForMedia]
        : ['pip-rect-right', 'pip-rect-left', ...fallbackForMedia],
      disabledSet,
    );
    if (layout === 'pip-rect-left') {
      stagingReason = speakerLeft
        ? '人物偏左：启用左镜像主从工作台 pip-rect-left（右 67% 演示窗 + 左上 sidecar + 左下 16:9 矩形画中画）'
        : '人物居中且承接左图右人构图：切镜像主从工作台 pip-rect-left 保持节奏与左右均衡';
    } else if (layout === 'pip-rect-right') {
      stagingReason =
        '真实软件/网页实操：启用 pip-rect-right 主从工作台（左 67% 演示窗 + 右上 sidecar + 右下 16:9 矩形画中画保留手势）';
    } else if (layout === 'pip-canvas') {
      stagingReason = `真实软件/网页实证（${mediaCamera.mode}）：切 pip-canvas 全出血画布 + 左下大圆头肩画中画最大化演示视野`;
    } else if (layout === 'pip-corner') {
      stagingReason = `真实软件/设备演示（${mediaCamera.mode}）：切 pip-corner 居中大卡 + 左下大圆头肩画中画`;
    } else {
      stagingReason = `真实软件/网页实证（${mediaCamera.mode}）：切 ${layout} 保持人物眼神连接并聚焦演示画面`;
    }
  } else if (
    mediaCamera &&
    mediaCamera.mode === 'media-grid-hero' &&
    avoidLayout !== 'pip-corner' &&
    !disabledSet.has('pip-corner')
  ) {
    layout = 'pip-corner';
    stagingReason = `多图/多案例变形展示（${mediaCamera.mode}）切 pip-corner 居中大舞台 + 左下头肩大圆头像`;
  } else if (
    topId === 'layer-stack' ||
    topId === 'branch-tree' ||
    topId === 'code-walk' ||
    topId === 'terminal-3d' ||
    /(?:工作台|底层.*原理|子模块.*原理|全画布|无限画布)/.test(text)
  ) {
    const preferRightCanvas = speakerRight;
    layout = pickEnabledLayout(
      preferRightCanvas
        ? ['pip-canvas-right', 'pip-canvas', 'pip-corner']
        : ['pip-canvas', 'pip-canvas-right', 'pip-corner'],
      disabledSet,
    );
    stagingReason =
      layout === 'pip-canvas-right'
        ? '人物偏右：全出血白板 pip-canvas-right 承接深度架构/工作台演进'
        : layout === 'pip-canvas'
          ? '架构机制/工作台深挖：启用 pip-canvas 100% 全出血白板最大化画布视野'
          : `架构机制/工作台深挖：启用 ${layout} 承载大空间演进`;
  } else if (isClosing && tags.has('cta')) {
    layout = pickEnabledLayout(['full-center', 'full-punch-in'], disabledSet);
    slotPlacement = speakerRight ? 'overlay-left' : 'overlay-right';
    stagingReason =
      layout === 'pip-canvas' || layout === 'pip-corner'
        ? '片尾互动评论框 CTA 切入全出血互动舞台收束'
        : '片尾收束回全屏真人拉近情感连接';
  } else if (
    tags.has('accent-cue') ||
    tags.has('turn-myth') ||
    tags.has('quote') ||
    topId === 'kinetic-phrase' ||
    topId === 'slider-pill' ||
    topId === 'keyword-callout'
  ) {
    if (avoidLayout === 'full-center' || (tags.has('quote') && dur >= 3.0)) {
      const featherOrder: SpeakerLayoutPreset[] = speakerRight
        ? ['side-feather-right', 'split-secondary', 'side-feather-left', 'full-center']
        : speakerLeft
          ? ['side-feather-left', 'split-primary', 'side-feather-right', 'full-center']
          : windowIndex % 2 === 1
            ? ['side-feather-right', 'side-feather-left', 'split-secondary', 'full-center']
            : ['side-feather-left', 'side-feather-right', 'split-primary', 'full-center'];
      layout = pickEnabledLayout(featherOrder, disabledSet);
      if (layout === 'full-center') {
        slotPlacement = speakerRight ? 'overlay-left' : 'overlay-right';
        stagingReason = `观点击打/金句：全屏真人 + 负空间无框排印（${slotPlacement}）`;
      } else if (layout === 'side-feather-right') {
        stagingReason = '右人左融底 side-feather-right 消除硬框拼贴感，让无框排印自然浮在左侧';
      } else if (layout === 'side-feather-left') {
        stagingReason = '观点击打/金句：用 side-feather-left 左人右融底让无框排印自然浮在舞台右侧';
      } else {
        stagingReason = `观点击打/金句：切 ${layout} 承接观点排印并避免连镜单调`;
      }
    } else {
      layout = pickEnabledLayout(
        prosody?.highPeakSec !== undefined ? ['full-punch-in', 'full-center'] : ['full-center', 'full-punch-in'],
        disabledSet,
      );
      slotPlacement = speakerRight
        ? 'overlay-left'
        : speakerLeft
          ? 'overlay-right'
          : windowIndex % 2 === 0
            ? 'overlay-right'
            : 'overlay-left';
      stagingReason = hint.isFallback
        ? `中性叙事段：全屏真人 + 极简负空间轻排印（${slotPlacement}）或保留纯人像呼吸感`
        : `全屏真人 + 负空间轻叠层（落于 ${slotPlacement} 避开人脸安全区）`;
    }
  } else if (PIP_CORNER_SHOWCASE_IDS.has(topId) && avoidLayout !== 'pip-corner') {
    layout = pickEnabledLayout(
      pacingProfile === 'fast-tech' && topId === 'app-dock-hub'
        ? ['cutaway-full-broll', 'pip-corner', 'pip-canvas']
        : ['pip-corner', 'pip-canvas', 'split-primary'],
      disabledSet,
    );
    stagingReason =
      layout === 'cutaway-full-broll'
        ? 'fast-tech 母题过场：全屏 app-dock-hub 清晰打勾切换章节'
        : layout === 'pip-corner'
          ? `多模块/长结构组件（${topId}）切 pip-corner 居中 88% 大舞台 + 左下大圆头肩头像`
          : `多模块/长结构组件（${topId}）切 ${layout} 呈现完整结构`;
  } else if (
    tags.has('data-metric') ||
    tags.has('data-trend') ||
    tags.has('data-share') ||
    tags.has('data-rank') ||
    tags.has('list') ||
    tags.has('definition') ||
    tags.has('process') ||
    tags.has('causality') ||
    tags.has('cycle') ||
    tags.has('formula') ||
    tags.has('architecture')
  ) {
    if (pacingProfile === 'deep-dive' && (tags.has('architecture') || tags.has('process') || tags.has('causality'))) {
      layout = pickEnabledLayout(
        speakerRight ? ['pip-canvas-right', 'pip-canvas', 'pip-corner'] : ['pip-canvas', 'pip-canvas-right', 'pip-corner'],
        disabledSet,
      );
      stagingReason = 'deep-dive 深度解析：用全出血白板保持结构心流连贯';
    } else if (pacingProfile === 'fast-tech' && tags.has('process')) {
      layout = pickEnabledLayout(
        speakerLeft
          ? ['pip-rect-left', 'pip-rect-right', 'pip-canvas', 'split-primary']
          : ['pip-rect-right', 'pip-rect-left', 'pip-canvas', 'split-secondary'],
        disabledSet,
      );
      stagingReason =
        layout === 'pip-rect-left' || layout === 'pip-rect-right'
          ? 'fast-tech 快节奏流程：主从工作台 + sidecar 侧栏保持极简 3 机位'
          : 'fast-tech 快节奏流程：启用全出血白板/分屏承接步骤演进，保持利落节奏';
    } else {
      // Rotate cleanly across split-primary / split-secondary / side-feather-* / pip-corner
      const preferredSplit = pickEnabledLayout(
        speakerRight
          ? ['split-secondary', 'side-feather-right', 'split-primary', 'pip-corner']
          : ['split-primary', 'side-feather-left', 'split-secondary', 'pip-corner'],
        disabledSet,
      );
      const altSplit = pickEnabledLayout(
        speakerRight
          ? ['side-feather-right', 'pip-corner', 'split-primary']
          : ['split-secondary', 'side-feather-left', 'pip-corner'],
        disabledSet,
      );
      if (avoidLayout === preferredSplit || prevLayout === preferredSplit) {
        layout =
          prevLayout === altSplit
            ? pickEnabledLayout(['pip-corner', 'pip-canvas', altSplit], disabledSet)
            : altSplit;
      } else {
        layout = preferredSplit;
      }
      stagingReason =
        layout === 'pip-corner'
          ? '高信息密度结构切 pip-corner 居中大舞台 + 左下头肩大圆头像'
          : layout === 'side-feather-right'
            ? '人物天然偏右，采用 side-feather-right 柔雾融底构图承接左侧主视觉'
            : layout === 'side-feather-left'
              ? '采用 side-feather-left 左人右融底构图承接右侧主视觉'
              : `信息/数据主力分屏（${layout}）保持眼神连接并防连续同构图疲劳`;
    }
  }

  // Final safety net: guarantee disabledLayouts are never emitted regardless of branch
  if (disabledSet.has(layout)) {
    layout = pickEnabledLayout(
      [
        'full-center',
        'pip-canvas',
        'pip-corner',
        'split-primary',
        'split-secondary',
        'side-feather-left',
        'side-feather-right',
        'full-punch-in',
        'center-wings',
        'cutaway-full-broll',
      ],
      disabledSet,
    );
    stagingReason += `（已按频道配置自动避开禁用站位，降级为 ${layout}）`;
  }

  // 2. CameraMove (prosody-driven + semantic breathing — unlocks punch-in / punch-out / slow-pull / slow-pan / push-pan-*)
  const isFull = layout === 'full-center' || layout === 'full-punch-in';
  let move: CameraMove = 'static';
  let snapToBeat = false;
  let cameraReason = '高信息密度分屏/工作台保持定焦避免双倍晃动';
  const isTensionRelease = /(?:说白了|核心就是|换句话说|总结一下|归根结底|其实就是|很简单)/.test(text);

  if (isFull) {
    if (prosody?.highPeakSec !== undefined) {
      move = 'punch-in';
      snapToBeat = true;
      cameraReason = `检测到高声学重音峰（@${prosody.highPeakSec.toFixed(2)}s），卡句首 punch-in 强化断言并启用 snapToBeat`;
    } else if (
      prevCameraMove === 'punch-in' ||
      prevCameraMove === 'crash-zoom-punch' ||
      prevLayout === 'full-punch-in'
    ) {
      move = 'punch-out';
      cameraReason = '承接上镜推近高潮，用 punch-out（0.28s）平滑回拉形成呼吸律';
    } else if (isClosing || prosody?.pace === 'slow') {
      move = 'slow-pull';
      cameraReason = '语速舒缓/收束总结段，用 slow-pull 缓慢回拉营造余韵';
    } else if (
      isTensionRelease &&
      prevLayout &&
      (prevLayout !== 'full-center' ||
        prevCameraMove === 'push-pan-left' ||
        prevCameraMove === 'push-pan-right')
    ) {
      move = 'punch-out';
      cameraReason = '切回/释缓总结段，用 punch-out 平滑回拉释放前镜推近张力';
    } else if (
      dur >= 4.0 &&
      prosody?.pace !== 'fast' &&
      (speakerLeft ||
        speakerRight ||
        prevCameraMove === 'push-pan-left' ||
        prevCameraMove === 'push-pan-right' ||
        !slotPlacement ||
        slotPlacement === 'overlay-bottom')
    ) {
      move = 'slow-pan';
      cameraReason = `长段单人讲述（${dur.toFixed(1)}s），用 slow-pan 轻水平横摇增加呼吸感（零黑边）`;
    } else if (!speakerLeft && !speakerRight && (slotPlacement === 'overlay-left' || slotPlacement === 'overlay-right')) {
      move = slotPlacement === 'overlay-right' ? 'push-pan-left' : 'push-pan-right';
      cameraReason = `人物居中需腾出侧边负空间，用 ${move} 零黑边推偏并自动联动单侧 Scrim`;
    } else if (tags.has('turn-myth') || tags.has('hook')) {
      move = 'punch-in';
      snapToBeat = Boolean(prosody && prosody.peakCount > 0);
      cameraReason = '反转/强钩子句首卡点 punch-in 强化语气';
    } else if (dur >= 4.2 && windowIndex % 2 === 0) {
      move = 'slow-pan';
      cameraReason = `全屏持续表达（${dur.toFixed(1)}s），用 slow-pan 轻水平横摇增加电影呼吸感`;
    } else {
      move = 'slow-push';
      cameraReason = '全屏真人缓推保持微动态呼吸感';
    }
  } else if (layout === 'side-feather-left' || layout === 'side-feather-right') {
    move = isClosing ? 'slow-pull' : 'slow-push';
    cameraReason = '柔雾羽化构图可搭配极轻缓推/缓拉提升电影纵深感';
  }

  // 3. Transition & Physical Enter/Exit Effects (aligned with storyboard-to-timeline.ts, unlocks carousel-down & wipe-left/right)
  let transitionIn: TransitionIn = 'hard-cut';
  let enterEffect: SlotMotionEffect | undefined;
  let exitEffect: SlotMotionEffect | undefined;
  let sharedTransition: SharedTransitionMode | undefined;
  let transitionReason = '同构图连续推进';

  const prevFull = prevLayout === 'full-center' || prevLayout === 'full-punch-in';
  const isCanvas = layout === 'pip-canvas' || layout === 'pip-canvas-right';
  const isWorkbenchOrCanvas =
    isCanvas || layout === 'pip-rect-right' || layout === 'pip-rect-left';
  const prevWorkbenchOrCanvas =
    prevLayout === 'pip-canvas' ||
    prevLayout === 'pip-canvas-right' ||
    prevLayout === 'pip-rect-right' ||
    prevLayout === 'pip-rect-left';

  if (windowIndex === 0) {
    transitionIn = 'hard-cut';
    enterEffect = layout === 'cutaway-full-broll' ? 'none' : 'zoom-through';
    if (layout === 'cutaway-full-broll' && (topId === 'title-card' || slotPlacement === 'fullscreen')) {
      exitEffect = 'curtain-up';
    }
    transitionReason = '首镜利落切入';
  } else if (prevLayout === 'cutaway-full-broll' && layout !== 'cutaway-full-broll') {
    transitionIn = 'chapter-wipe';
    transitionReason = '承接全屏幕布 curtain-up，用 chapter-wipe 实色揭幕回真人（严禁 cross-dissolve）';
  } else if (prevLayout && prevLayout !== layout) {
    transitionIn = 'reframe-slide';
    transitionReason =
      prosody?.pauseAfterSec && prosody.pauseAfterSec >= 0.65
        ? '站位切换 + 气口停顿，用 reframe-slide（0.46s）物理滑移构图'
        : `站位变化（${prevLayout} → ${layout}）必选 reframe-slide 杜绝 PPT 硬切`;
  } else if (isFull && prevFull && prosody?.pace === 'slow' && !tags.has('turn-myth')) {
    transitionIn = 'cross-dissolve';
    transitionReason = '柔和情绪/观点过渡段，可用克制 0.30s cross-dissolve';
  }

  // Slot physical effect semantic pairing
  const explicitDrillDown = /(?:向下穿透|深挖底层|自顶向下|拆到底层|往下钻|展开子项)/.test(text);
  const explicitVerticalFeed = /(?:往下|下一条|聊天|弹幕|信息流|瀑布)/.test(text);
  const explicitBacktrack = /(?:回头看|回到|回顾|上一节|倒回去)/.test(text);
  if (prevFull && isCanvas) {
    enterEffect = 'page-peel';
    transitionReason += '；全屏切入白板配 page-peel 翻页仪式感';
  } else if (isClosing && tags.has('cta')) {
    enterEffect = 'rack-focus';
    transitionReason += '；总结切片尾互动配 rack-focus 穿镜拉焦落位';
  } else if (prevWorkbenchOrCanvas && isWorkbenchOrCanvas && (explicitDrillDown || explicitVerticalFeed || explicitBacktrack)) {
    if (explicitDrillDown) {
      enterEffect = 'carousel-down';
      exitEffect = 'carousel-down';
      transitionReason += '；自顶向下钻取配 carousel-down 零黑缝推页';
    } else if (explicitVerticalFeed) {
      enterEffect = 'carousel-up';
      exitEffect = 'carousel-up';
      transitionReason += '；纵向推进配 carousel-up 零黑缝推页';
    } else {
      enterEffect = 'carousel-right';
      exitEffect = 'carousel-right';
      transitionReason += '；回溯复盘配 carousel-right 反向推页';
    }
  } else if (
    mediaCamera &&
    (mediaCamera.mode === 'media-stage' || mediaCamera.mode === 'media-crash-zoom') &&
    /(?:拆出来|单独拿出来|放大看这一块|提炼出|抽出|剥离|拿出来讲)/.test(text)
  ) {
    sharedTransition = 'extract-box';
    transitionReason += '；建议在本镜声明 sharedTransition: "extract-box"（可省略 targetRect 自动对齐末焦点框），退走原图同时把高亮焦点框原地抽离放大成下镜主视觉';
  } else if (
    (mediaCamera?.mode === 'media-stage' || mediaCamera?.mode === 'media-crash-zoom' || topId === 'bento-grid' || topId === 'scroll-brake') &&
    /(?:点进去|钻进去|推穿|深入内部|切进去看|放大进入)/.test(text)
  ) {
    sharedTransition = 'zoom-into-target';
    transitionReason += '；建议声明 sharedTransition: "zoom-into-target" 朝局部目标框推穿并同动量吐出下镜界面';
  } else if (
    tags.has('turn-myth') &&
    /(?:翻过来|反面|另一面|真相其实是|打脸|换个角度看|彻底反转)/.test(text) &&
    layout !== 'full-center' &&
    layout !== 'full-punch-in'
  ) {
    sharedTransition = 'flip-to-next';
    transitionReason += '；强观点反转卡槽对卡槽，建议声明 sharedTransition: "flip-to-next" 整卡 3D 翻面直接切出下镜真相（支持跨不同槽位尺寸自动插值）';
  } else if (/(?:点击|点开|放大|展开详情)/.test(text)) {
    enterEffect = 'iris-reveal';
    transitionReason += '；聚焦点击展开建议配 iris-reveal + props.irisOrigin';
  } else if (prevWorkbenchOrCanvas && isWorkbenchOrCanvas) {
    enterEffect = 'carousel-left';
    exitEffect = 'carousel-left';
  } else if (layout === 'split-primary') {
    enterEffect = enterEffect ?? 'push-from-right';
    exitEffect = exitEffect ?? 'wipe-right';
  } else if (layout === 'split-secondary') {
    enterEffect = enterEffect ?? 'push-from-left';
    exitEffect = exitEffect ?? 'wipe-left';
  }

  // 4. First-class Composable Overlay / Sidecar / Center-Wings Pairing
  let overlayPairing: OverlayPairingAdvice | undefined;
  if (layout === 'pip-rect-right' || layout === 'pip-rect-left') {
    const sidecarComp = hint.hasNumbers
      ? 'number-roll'
      : hint.hasSteps
        ? 'checklist-pop'
        : tags.has('comparison')
          ? 'slider-pill'
          : 'beat-stack';
    overlayPairing = {
      slotPlacement: 'sidecar',
      componentId: sidecarComp,
      mode: 'library',
      reason: `主从工作台右上/左上 24% sidecar 槽同步挂载 ${sidecarComp}（自动启用竖排 9:16 紧凑版式）`,
    };
  } else if (layout === 'center-wings') {
    const wingComp = topId === 'comparison-split' ? 'beat-stack' : 'checklist-pop';
    overlayPairing = {
      slotPlacement: 'overlay-right',
      componentId: wingComp,
      mode: 'library',
      reason: `双翼对称裁判：左侧 primary + 右侧 overlays[0] (${wingComp})`,
    };
  } else if (slotPlacement === 'world-backdrop') {
    overlayPairing = {
      slotPlacement: 'primary',
      componentId: 'clean-heading',
      mode: 'library',
      reason: '背景世界已起镜：长镜头内可用 bRoll.sequence[] + sharedTransition: demote-backdrop 降级退焦并叠加前景主槽',
    };
  }

  return {
    staging: {
      layout,
      ...(slotPlacement ? { slotPlacement } : {}),
      reason: stagingReason,
    },
    camera: {
      move,
      snapToBeat,
      reason: cameraReason,
    },
    transition: {
      transitionIn,
      ...(enterEffect ? { enterEffect } : {}),
      ...(exitEffect ? { exitEffect } : {}),
      ...(sharedTransition ? { sharedTransition } : {}),
      reason: transitionReason,
    },
    ...(overlayPairing ? { overlayPairing } : {}),
    ...(mediaCamera ? { mediaCamera } : {}),
    ...(prosody ? { prosody } : {}),
  };
}

const TOPIC_BOUNDARY_RE =
  /^(?:OK\b|如果你|最后一类|所以回头看|接下来|第一[个步类条]|第二[个步类条]|第三[个步类条]|第四[个步类条]|第五[个步类条]|总结一下|另外|但是最重要的是)/i;

function groupTranscriptToWindows(cues: TranscriptCue[], targetSec = 4.6): Array<{
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}> {
  const out: Array<{ id: string; startSec: number; endSec: number; text: string }> = [];
  let bucket: TranscriptCue[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const idx = out.length + 1;
    out.push({
      id: `win-${String(idx).padStart(2, '0')}`,
      startSec: bucket[0]!.startSec,
      endSec: bucket[bucket.length - 1]!.endSec,
      text: bucket.map((c) => c.text).join(' '),
    });
    bucket = [];
  };

  for (const cue of cues) {
    if (bucket.length === 0) {
      bucket.push(cue);
      continue;
    }
    const prevCue = bucket[bucket.length - 1]!;
    const currentDur = prevCue.endSec - bucket[0]!.startSec;
    const span = cue.endSec - bucket[0]!.startSec;
    const pauseGap = cue.startSec - prevCue.endSec;
    const isTopicBreak = TOPIC_BOUNDARY_RE.test(cue.text.trim());
    if (span > targetSec || (isTopicBreak && currentDur >= 1.2) || (pauseGap >= 0.45 && currentDur >= 2.0)) {
      flush();
    }
    bucket.push(cue);
  }
  flush();
  return out;
}

/**
 * Generates full-dimension per-segment (from storyboard) or per-window (from transcript)
 * recommendations: unbiased Top-K + 4-track parallel recall (overlay / structured / primitive / camera),
 * duration & pacingProfile fit, real project asset scanning, plus staging/camera/transition/pairing advice.
 */
export function buildProjectComponentCandidates(options: {
  transcript?: TranscriptFile | null;
  storyboard?: Storyboard | null;
  project?: ProjectConfig | null;
  projectDir?: string;
  pacingProfile?: PacingProfile;
  assets?: ProjectAssetInventory | null;
  crossEpisodeCooldown?: string[];
  disabledLayouts?: SpeakerLayoutPreset[];
  topK?: number;
  componentTiers?: ChannelComponentTiers | null;
}): WindowComponentSuggestion[] {
  const resolvedPacing = options.pacingProfile ?? options.storyboard?.pacingProfile;
  const targetSec =
    resolvedPacing === 'fast-tech' ? 3.2 : resolvedPacing === 'deep-dive' ? 5.8 : 4.6;
  const resolvedAssets =
    options.assets !== undefined
      ? options.assets
      : options.projectDir
        ? scanProjectAssets(options.projectDir, options.project)
        : null;
  const resolvedProsody = resolveTranscriptProsody(options.projectDir, options.transcript);
  const aspectRatio: AspectRatio =
    options.storyboard?.aspectRatio ?? options.project?.aspectRatio ?? '16:9';

  const windows = options.storyboard
    ? options.storyboard.segments.map((seg) => ({
        id: seg.id,
        startSec: seg.startSec,
        endSec: seg.endSec,
        text: seg.transcriptExcerpt,
        hasMedia: isMediaRequiredComponent(seg.bRoll.componentId),
      }))
    : options.transcript
      ? groupTranscriptToWindows(options.transcript.cues, targetSec).map((w) => ({
          ...w,
          hasMedia: false,
        }))
      : [];

  const recentQueue: string[] = [];
  const recentLayouts: SpeakerLayoutPreset[] = [];
  let prevLayout: SpeakerLayoutPreset | undefined;
  let prevCameraMove: CameraMove | undefined;
  const results: WindowComponentSuggestion[] = [];

  for (let i = 0; i < windows.length; i += 1) {
    const win = windows[i]!;
    const pos: 'opening' | 'closing' | 'any' =
      i === 0 ? 'opening' : i === windows.length - 1 && windows.length >= 3 ? 'closing' : 'any';
    const durSec = Math.max(0.5, win.endSec - win.startSec);

    const { hint, candidates, allScored } = recommendComponentsForWindow({
      text: win.text,
      position: pos,
      recentUsedIds: recentQueue.slice(-2),
      crossEpisodeCooldown: options.crossEpisodeCooldown,
      hasMedia: win.hasMedia,
      topK: options.topK ?? 3,
      rotationSeed: i + 1,
      durSec,
      pacingProfile: resolvedPacing,
      assets: resolvedAssets,
      hasMascot: Boolean(options.project?.mascotAsset),
      componentTiers: options.componentTiers,
    });

    if (candidates[0]) {
      recentQueue.push(candidates[0].id);
    }

    const mediaCamera = recommendMediaCameraMode(
      win.text,
      hint.tags,
      hint.suggestsMedia || win.hasMedia,
      { aspectRatio, assets: resolvedAssets },
    );
    const prosody = summarizeWindowProsody(options.transcript, win.startSec, win.endSec, resolvedProsody);
    const tracks = buildParallelTracks(allScored, hint, win.text, mediaCamera);
    const directorAdvice = deriveDirectorWindowAdvice({
      windowIndex: i,
      totalWindows: windows.length,
      startSec: win.startSec,
      endSec: win.endSec,
      text: win.text,
      hint,
      topCandidate: candidates[0],
      mediaCamera,
      prosody,
      project: options.project,
      pacingProfile: resolvedPacing,
      prevLayout,
      prevCameraMove,
      recentLayouts,
      disabledLayouts: options.disabledLayouts,
    });

    prevLayout = directorAdvice.staging.layout;
    prevCameraMove = directorAdvice.camera.move;
    recentLayouts.push(prevLayout);

    const windowJumpCuts = (options.transcript?.roughCutJumpCuts ?? []).filter(
      (jc) => jc.atSec >= win.startSec - 0.15 && jc.atSec <= win.endSec + 0.15,
    );

    results.push({
      windowId: win.id,
      startSec: win.startSec,
      endSec: win.endSec,
      text: win.text,
      detectedSemantics: hint.tags,
      suggestsMedia: hint.suggestsMedia,
      candidates,
      tracks,
      directorAdvice,
      ...(windowJumpCuts.length > 0 ? { roughCutJumpCuts: windowJumpCuts } : {}),
      recipe: recommendRecipeForWindow({
        tags: hint.tags,
        suggestsMedia: hint.suggestsMedia || win.hasMedia,
        position: pos,
      }),
    });
  }

  return results;
}

export interface MacroStructureHint {
  kind:
    | 'workflow-stepper'
    | 'before-after-pair'
    | 'chronological-case'
    | 'multi-case-wall'
    | 'continuous-world-hook'
    | 'multi-view-bento'
    | 'prompt-to-result'
    | 'deep-dive-map'
    | 'real-evidence-tour'
    | 'two-sided-verdict'
    | 'sequence-merge-candidate';
  startWindowId: string;
  endWindowId: string;
  startSec: number;
  endSec: number;
  recommendation: string;
  reason: string;
}

const STEP_ORDINAL_RE = /第([一二三四五六七八九十\d]+)步/;
const BEFORE_MARKER_RE = /(?:以前|之前|旧版|几个月前|左边|手动|传统|一帧一帧)/;
const AFTER_MARKER_RE = /(?:现在|新版|右边|全自动|交给\s*AI|只花)/;
const CHRONO_MARKER_RE = /(?:凌晨|早上起来|不到.*小时|\d{1,2}:\d{2}|查资料|找原片|发了一段话就去睡)/;
const MULTI_CASE_WALL_RE =
  /(?:包括这种|都能(?:用\s*AI\s*)?搞定|几十种(?:风格|模板)|各种赛道|多品类|多风格|案例合集|作品墙|批量出|科普拆解.*时间线|产品演示.*口播包装)/;
const HOOK_OPENING_RE =
  /(?:这条.*视频|这个效果|从零上手|几分钟学会|只需要一句话|只输入了|全自动做了|涨了.*粉|越装越多)/;
const LIVE_BENTO_RE = /(?:直接改字|局部换图|局部修改|同屏(?:看|对比|展示)|多角度验证|多视窗|同步预览|多端)/;
const PROMPT_RESULT_RE =
  /(?:输入(?:了)?.*提示词|一句话生成|丢给\s*AI|扔给\s*AI|上传参考(?:图|视频)|传参考图|发一句话给\s*AI)/i;
const DEEP_MAP_RE = /(?:架构|系统|模块|底层|全局|链路|拓扑|生态|全貌|环节)/;
const TWO_SIDED_RE = /(?:优缺点|一边.*一边|A.*还是.*B|前者.*后者|两种方案|左边.*右边|选哪个)/;

/**
 * Detects multi-window macro structures (stepped workflows, before/after pairs,
 * chronological cases, 3D walls, spatial maps, real-evidence tours, and balanced verdicts)
 * so AI directors build cohesive multi-beat continuity instead of isolated card swaps.
 */
export function detectMacroStructures(
  suggestions: WindowComponentSuggestion[],
  options?: {
    disabledLayouts?: SpeakerLayoutPreset[];
    jumpCuts?: Array<{ atSec: number; removedSec: number; visualJumpRisk?: string }>;
    pacingProfile?: PacingProfile;
  },
): MacroStructureHint[] {
  const hints: MacroStructureHint[] = [];
  if (suggestions.length === 0) return hints;
  const disabledSet = new Set<SpeakerLayoutPreset>(options?.disabledLayouts ?? []);

  // 1. Workflow stepper: >= 3 ordinal steps in a contiguous cluster
  const stepIndices: number[] = [];
  for (let i = 0; i < suggestions.length; i += 1) {
    if (STEP_ORDINAL_RE.test(suggestions[i]!.text)) {
      stepIndices.push(i);
    }
  }
  if (stepIndices.length >= 3) {
    const first = stepIndices[0]!;
    const last = stepIndices[stepIndices.length - 1]!;
    let endIdx = last;
    if (last + 1 < suggestions.length && /最后|发布|搞定|完成/.test(suggestions[last + 1]!.text)) {
      endIdx = last + 1;
    }
    const startW = suggestions[first]!;
    const endW = suggestions[endIdx]!;
    const rectEnabled = (['pip-rect-right', 'pip-rect-left'] as const).filter((id) => !disabledSet.has(id));
    const stepperRec =
      rectEnabled.length > 0
        ? `stageChrome.style: "stepper" + 连续 ${rectEnabled.join('/')} 主从工作台（共享 subTabs）`
        : 'stageChrome.style: "stepper" + 连续 pip-canvas 全出血白板（共享 subTabs）';
    hints.push({
      kind: 'workflow-stepper',
      startWindowId: startW.windowId,
      endWindowId: endW.windowId,
      startSec: startW.startSec,
      endSec: endW.endSec,
      recommendation: stepperRec,
      reason: `检出连续 ${stepIndices.length} 个序数步骤（${startW.windowId}..${endW.windowId}），建议合并为居中步进条流程，避免拆成互不相关的零散卡片`,
    });
  }

  // 2. Adjacent before/after pairs split across two windows
  for (let i = 0; i < suggestions.length - 1; i += 1) {
    const a = suggestions[i]!;
    const b = suggestions[i + 1]!;
    if (BEFORE_MARKER_RE.test(a.text) && AFTER_MARKER_RE.test(b.text) && !AFTER_MARKER_RE.test(a.text)) {
      hints.push({
        kind: 'before-after-pair',
        startWindowId: a.windowId,
        endWindowId: b.windowId,
        startSec: a.startSec,
        endSec: b.endSec,
        recommendation: 'center-wings 双翼对照 / comparison-split / media-live-bento / bar-chart-grow',
        reason: `相邻两窗（${a.windowId} + ${b.windowId}）构成前后/左右对照，建议合并为单一对比镜头`,
      });
    }
  }

  // 3. Chronological case study run (>= 2 consecutive windows with time/action markers)
  let runStart = -1;
  let runCount = 0;
  const flushChrono = (endIdx: number) => {
    if (runStart >= 0 && runCount >= 2) {
      const sW = suggestions[runStart]!;
      const eW = suggestions[endIdx]!;
      hints.push({
        kind: 'chronological-case',
        startWindowId: sW.windowId,
        endWindowId: eW.windowId,
        startSec: sW.startSec,
        endSec: eW.endSec,
        recommendation: 'clock-timeline-case (digital-timeline) 或 timeline-scan',
        reason: `检出连续时间推进案例（${sW.windowId}..${eW.windowId}），建议用电子时钟+图文时间轴一镜串联`,
      });
    }
    runStart = -1;
    runCount = 0;
  };
  for (let i = 0; i < suggestions.length; i += 1) {
    if (CHRONO_MARKER_RE.test(suggestions[i]!.text)) {
      if (runStart < 0) runStart = i;
      runCount += 1;
    } else if (runStart >= 0) {
      flushChrono(i - 1);
    }
  }
  flushChrono(suggestions.length - 1);

  // 4. Continuous world opening hook (within first 25s)
  const openingWins = suggestions.filter((w) => w.startSec < 25);
  const openingText = openingWins.map((w) => w.text).join(' ');
  if (openingWins.length > 0 && HOOK_OPENING_RE.test(openingText)) {
    const first = openingWins[0]!;
    const last = openingWins[Math.min(openingWins.length - 1, 3)]!;
    hints.push({
      kind: 'continuous-world-hook',
      startWindowId: first.windowId,
      endWindowId: last.windowId,
      startSec: first.startSec,
      endSec: last.endSec,
      recommendation: '长镜头 bRoll.sequence[] + sharedTransition (demote-backdrop / absorb / expand-from / flip-to-next) 串联开场',
      reason: `前 25s 检测到强成片/极简反转钩子，建议启用持久 3D 背景世界串联开场，替代孤立 title-card 硬切`,
    });
  }

  // 5. Spatial deep-dive map (>= 2 architecture/system windows)
  const archWins = suggestions.filter(
    (w) => w.detectedSemantics.includes('architecture') || DEEP_MAP_RE.test(w.text),
  );
  if (archWins.length >= 2) {
    const first = archWins[0]!;
    const last = archWins[archWins.length - 1]!;
    hints.push({
      kind: 'deep-dive-map',
      startWindowId: first.windowId,
      endWindowId: last.windowId,
      startSec: first.startSec,
      endSec: last.endSec,
      recommendation: '长镜头 bRoll.sequence[]（layer-stack / branch-tree / io-pipeline / world-canvas）+ sharedTransition: swap / dock 保持空间锚点',
      reason: `检出 ${archWins.length} 处系统架构/机制链路描述，适合用 2.5D 无限画布或轻线稿舞台保持全局空间锚点`,
    });
  }

  // 6. Real-evidence tour (>= 2 media-suggesting windows)
  const mediaWins = suggestions.filter((w) => w.suggestsMedia);
  if (mediaWins.length >= 2) {
    const first = mediaWins[0]!;
    const last = mediaWins[mediaWins.length - 1]!;
    hints.push({
      kind: 'real-evidence-tour',
      startWindowId: first.windowId,
      endWindowId: last.windowId,
      startSec: first.startSec,
      endSec: last.endSec,
      recommendation: '提前用 npm run capture-page 采集网页 2×长图与坐标，搭配 media-stage（focus + marks）或 media-crash-zoom',
      reason: `全稿共有 ${mediaWins.length} 处提及真实页面/截图/数据实证，优先补齐真实素材激活真实世界相机而非全降级为纯文字卡`,
    });
  }

  // 7. Per-window macro triggers
  for (const w of suggestions) {
    if (MULTI_CASE_WALL_RE.test(w.text)) {
      hints.push({
        kind: 'multi-case-wall',
        startWindowId: w.windowId,
        endWindowId: w.windowId,
        startSec: w.startSec,
        endSec: w.endSec,
        recommendation: 'media-grid-hero（morph）或 media-live-bento（quad）多案例同屏展示',
        reason: `检测到多品类/多风格案例列举（${w.windowId}），单张 num-list 或拆镜会割裂，建议用 3D 弧面活体视频墙一镜穿透`,
      });
    }
    if (LIVE_BENTO_RE.test(w.text)) {
      hints.push({
        kind: 'multi-view-bento',
        startWindowId: w.windowId,
        endWindowId: w.windowId,
        startSec: w.startSec,
        endSec: w.endSec,
        recommendation: 'media-live-bento（variant: "hero-left"）活体多视窗焦点轮换',
        reason: `检测到“局部可改/同屏多视图”语义（${w.windowId}），普通纯文字 bento-grid 无法同屏播放多个活体画面`,
      });
    }
    if (PROMPT_RESULT_RE.test(w.text)) {
      hints.push({
        kind: 'prompt-to-result',
        startWindowId: w.windowId,
        endWindowId: w.windowId,
        startSec: w.startSec,
        endSec: w.endSec,
        recommendation: '长镜头 bRoll.sequence[]（chat-thread / terminal-window + overlays[].sharedTransition: absorb 飞卡入槽 → expand-from 展开结果）',
        reason: `检测到“提示词/参考素材注入 AI”语义（${w.windowId}），可用通用卡槽编排 absorb + expand-from 建立因果爽感`,
      });
    }
    if (TWO_SIDED_RE.test(w.text)) {
      hints.push({
        kind: 'two-sided-verdict',
        startWindowId: w.windowId,
        endWindowId: w.windowId,
        startSec: w.startSec,
        endSec: w.endSec,
        recommendation: 'speakerLayout: "center-wings"（左 primary + 右 overlays[0]）真人居中裁判对比',
        reason: `检测到双边权衡/对照句式（${w.windowId}），适合用 center-wings 让主讲人居中串联左右双方`,
      });
    }
  }

  // 8. Consecutive same-staging long-shot merge detector (auto-respects jump cuts, long pauses, turns, and 15.5s cap)
  const majorJumpCuts = (options?.jumpCuts ?? []).filter(
    (jc) => jc.removedSec >= 1.5 || jc.visualJumpRisk === 'high',
  );
  const CHAPTER_BREAK_RE = /(?:接下来看|进入下一章|最后总结|下面看第|总结一下|讲完了.*看)/;
  const isFullFamily = (lay?: SpeakerLayoutPreset) => lay === 'full-center' || lay === 'full-punch-in';
  const sameStagingGroup = (a?: SpeakerLayoutPreset, b?: SpeakerLayoutPreset): boolean => {
    if (!a || !b) return false;
    if (isFullFamily(a) && isFullFamily(b)) return true;
    return a === b;
  };
  const hasJumpCutBetween = (prev: WindowComponentSuggestion, next: WindowComponentSuggestion): boolean => {
    const combined = [
      ...majorJumpCuts,
      ...(prev.roughCutJumpCuts ?? []).filter((jc) => jc.removedSec >= 1.5 || jc.visualJumpRisk === 'high'),
      ...(next.roughCutJumpCuts ?? []).filter((jc) => jc.removedSec >= 1.5 || jc.visualJumpRisk === 'high'),
    ];
    return combined.some((jc) => jc.atSec >= prev.endSec - 0.5 && jc.atSec <= next.startSec + 0.5);
  };

  const mergeCandidates: MacroStructureHint[] = [];
  let mStart = 0;
  while (mStart < suggestions.length - 1) {
    const first = suggestions[mStart]!;
    const firstLayout = first.directorAdvice?.staging.layout;
    // Skip opening curtain cutaway hook meant to wipe back to speaker
    if (!firstLayout || (mStart === 0 && first.directorAdvice?.transition.exitEffect === 'curtain-up')) {
      mStart += 1;
      continue;
    }
    let mEnd = mStart;
    while (mEnd + 1 < suggestions.length && mEnd - mStart + 1 < 3) {
      const cur = suggestions[mEnd]!;
      const nxt = suggestions[mEnd + 1]!;
      const nxtLayout = nxt.directorAdvice?.staging.layout;
      const combinedDur = nxt.endSec - first.startSec;
      const longPause =
        cur.directorAdvice?.prosody?.pauseAfterSec !== undefined &&
        cur.directorAdvice.prosody.pauseAfterSec >= 0.65;
      const semanticBreak =
        nxt.detectedSemantics.includes('turn-myth') ||
        nxt.detectedSemantics.includes('cta') ||
        nxt.detectedSemantics.includes('intro-self') ||
        CHAPTER_BREAK_RE.test(nxt.text);
      const explicitCrossCut =
        cur.directorAdvice?.transition.sharedTransition === 'flip-to-next' ||
        cur.directorAdvice?.transition.sharedTransition === 'extract-box' ||
        cur.directorAdvice?.transition.sharedTransition === 'zoom-into-target';
      if (
        !sameStagingGroup(firstLayout, nxtLayout) ||
        combinedDur > 15.5 ||
        longPause ||
        semanticBreak ||
        explicitCrossCut ||
        hasJumpCutBetween(cur, nxt)
      ) {
        break;
      }
      mEnd += 1;
    }
    const count = mEnd - mStart + 1;
    if (count >= 2) {
      const last = suggestions[mEnd]!;
      const spanSec = last.endSec - first.startSec;
      if (isFullFamily(firstLayout)) {
        mergeCandidates.push({
          kind: 'sequence-merge-candidate',
          startWindowId: first.windowId,
          endWindowId: last.windowId,
          startSec: first.startSec,
          endSec: last.endSec,
          recommendation: `💡 可合并为 1 个全屏长镜头（锁定 full-center + cameraBeats[] 镜内推拉 + overlays[] 分拍叠层）`,
          reason: `连续 ${count} 拍（${spanSec.toFixed(1)}s）均为全屏讲述且无大跳切/长气口，无需频繁切镜`,
        });
      } else {
        mergeCandidates.push({
          kind: 'sequence-merge-candidate',
          startWindowId: first.windowId,
          endWindowId: last.windowId,
          startSec: first.startSec,
          endSec: last.endSec,
          recommendation: `💡 可合并为 1 个 sequence[] 长镜头（锁定 ${firstLayout} + sharedTransition: swap / demote-backdrop / dock + 顶栏原地刷新）`,
          reason: `连续 ${count} 拍（${spanSec.toFixed(1)}s）推荐同站位 ${firstLayout} 且无大跳切/长气口，适合单镜多幕演进`,
        });
      }
      mStart = mEnd + 1;
    } else {
      mStart += 1;
    }
  }
  // Cap to top 4 longest/highest-value merge runs so long-episode briefs stay compact
  if (mergeCandidates.length > 0) {
    const picked = [...mergeCandidates]
      .sort((a, b) => b.endSec - b.startSec - (a.endSec - a.startSec))
      .slice(0, 4)
      .sort((a, b) => a.startSec - b.startSec);
    hints.push(...picked);
  }

  return hints;
}

export function formatComponentCandidatesMarkdown(
  projectId: string,
  suggestions: WindowComponentSuggestion[],
  options?: {
    crossEpisodeCooldown?: string[];
    macroHints?: MacroStructureHint[];
    tasteRules?: ChannelTasteRule[];
    componentTiers?: ChannelComponentTiers | null;
    disabledLayouts?: SpeakerLayoutPreset[];
    project?: ProjectConfig | null;
    transcript?: TranscriptFile | null;
    projectDir?: string;
    pacingProfile?: PacingProfile;
    assets?: ProjectAssetInventory | null;
  },
): string {
  const disabledLayouts = options?.disabledLayouts ?? [];
  const disabledSet = new Set<SpeakerLayoutPreset>(disabledLayouts);
  const cooldownNote =
    options?.crossEpisodeCooldown && options.crossEpisodeCooldown.length > 0
      ? `（跨期冷却：${options.crossEpisodeCooldown.map((id) => `\`${id}\``).join('、')}）`
      : '';
  const lines: string[] = [
    `# AI 导演 4 轨策划简报 · \`${projectId}\``,
    '',
    `> 4 轨平行召回（叠层 / 结构 / 积木 / 相机）+ 上下文信号${cooldownNote}；由 AI 结合整稿语境裁决，勿盲从 Top-1。`,
    '',
  ];

  // Sensory, Pacing & Real Asset Inventory Baseline
  const baselineNotes: string[] = [];
  if (options?.project) {
    const fx = options.project.speakerFocus?.x ?? 0.5;
    const fy = options.project.speakerFocus?.y ?? 0.35;
    const rightBiasLayouts = (['side-feather-right', 'pip-rect-left', 'pip-canvas-right', 'split-secondary'] as const)
      .filter((id) => !disabledSet.has(id))
      .map((id) => `\`${id}\``);
    const leftBiasLayouts = (['side-feather-left', 'pip-rect-right', 'pip-canvas', 'split-primary'] as const)
      .filter((id) => !disabledSet.has(id))
      .map((id) => `\`${id}\``);
    const biasDesc =
      fx >= 0.56
        ? `偏右 → \`overlay-left\`${rightBiasLayouts.length > 0 ? ` / ${rightBiasLayouts.join(' / ')}` : ''}`
        : fx <= 0.44
          ? `偏左 → \`overlay-right\`${leftBiasLayouts.length > 0 ? ` / ${leftBiasLayouts.join(' / ')}` : ''}`
          : '居中 → 侧边叠层配 `push-pan-left`/`right`，交替 `slow-pan`';
    const pacingTag = options.pacingProfile ? ` · \`${options.pacingProfile}\`` : '';
    baselineNotes.push(
      `- **机位与画幅基线**：\`${options.project.aspectRatio}\` · \`${options.project.themeId}\`${pacingTag} · \`focus={x:${fx.toFixed(2)},y:${fy.toFixed(2)}}\`（${biasDesc}）`,
    );
    if (options.project.aRollMattePath) {
      baselineNotes.push(`- **2.5D 抠像**：\`${options.project.aRollMattePath}\`（支持 \`behind-speaker\`）`);
    }
    if (options.project.mascotAsset) {
      baselineNotes.push(`- **吉祥物**：\`${options.project.mascotAsset}\`（可供 Tier 3 自绘或品牌角标消费）`);
    }
  } else if (options?.pacingProfile) {
    baselineNotes.push(`- **节奏模式**：\`${options.pacingProfile}\``);
  }
  if (disabledLayouts.length > 0) {
    baselineNotes.push(
      `- **当前禁用站位**（严禁选用）：${disabledLayouts.map((id) => `\`${id}\``).join('、')}`,
    );
  }
  const assets = options?.assets;
  if (assets && assets.totalVisualAssets > 0) {
    const parts: string[] = [];
    if (assets.images.length > 0) {
      parts.push(`图${assets.images.length}(横${assets.landscapeImages.length}/竖${assets.portraitImages.length})`);
    }
    if (assets.videos.length > 0) {
      parts.push(`视频${assets.videos.length}`);
    }
    if (assets.webCaptures.length > 0) {
      parts.push(`网页${assets.webCaptures.length}(${assets.webCaptures.map((c) => c.slug).join('、')})`);
    }
    if (assets.hasLogosOrIcons) {
      parts.push('含Logo');
    }
    const hints: string[] = [];
    if (assets.portraitImages.length > 0 && (options?.project?.aspectRatio ?? '16:9') === '16:9') {
      hints.push('竖图用 `media-stage (phone)`');
    }
    if (assets.videos.length >= 2) {
      hints.push('多视频用 `media-live-bento`');
    }
    if (assets.images.length >= 3) {
      hints.push('多图用 `media-grid-hero`');
    }
    baselineNotes.push(
      `- **实有素材探针**：${parts.join(' · ')}${hints.length > 0 ? ` → ${hints.join('；')}` : ''}`,
    );
  }
  const prosody = resolveTranscriptProsody(options?.projectDir, options?.transcript);
  if (prosody) {
    const highPeaks = prosody.emphasisPeaks.filter((p) => p.strength === 'high');
    const longPauses = prosody.pauseBreaks.filter((p) => p.suggestedAction === 'reframe-slide');
    baselineNotes.push(
      `- **声学韵律探针**：重音峰 ${prosody.emphasisPeaks.length}（高 ${highPeaks.length} → \`punch-in\`+\`snapToBeat\`：${highPeaks.slice(0, 6).map((p) => `${p.atSec.toFixed(1)}s`).join('/') || '无'}）；长停顿 ${longPauses.length}（≥0.65s → \`reframe-slide\`）`,
    );
  }
  const rcJumpCuts = options?.transcript?.roughCutJumpCuts ?? [];
  if (rcJumpCuts.length > 0) {
    const highRisk = rcJumpCuts.filter((jc) => jc.visualJumpRisk === 'high' || jc.removedSec >= 2.0);
    baselineNotes.push(
      `- **粗剪物理跳切图谱**：共 ${rcJumpCuts.length} 处（高风险 ${highRisk.length}：${highRisk.slice(0, 6).map((j) => `@${j.atSec.toFixed(1)}s(-${j.removedSec.toFixed(1)}s)`).join('/') || '无'}）→ 优先切镜/换站位遮蔽`,
    );
  }
  if (baselineNotes.length > 0) {
    lines.push('## 感知与镜头基线', '', ...baselineNotes, '');
  }

  if (options?.tasteRules && options.tasteRules.length > 0) {
    lines.push('## 频道审美决定表（生效规则）', '');
    for (const r of options.tasteRules) {
      lines.push(`- [\`${r.category}\`] ${r.rule}`);
    }
    lines.push('');
  }

  const tiers = options?.componentTiers;
  if (tiers && Object.values(tiers).some((ids) => ids.length > 0)) {
    lines.push(
      '## 频道组件分级（招牌+1.2豁免冷却 · 常用+0.6 · 慎用-1.5须写理由 · 禁用拦截）',
      '',
      formatComponentTiersMarkdown(tiers),
      '',
    );
  }

  if (options?.macroHints && options.macroHints.length > 0) {
    lines.push('## 宏结构编排建议', '');
    for (const h of options.macroHints) {
      lines.push(
        `- **\`${h.kind}\`** (${h.startWindowId}..${h.endWindowId}, ${h.startSec.toFixed(1)}–${h.endSec.toFixed(1)}s)：${h.reason} → **${h.recommendation}**`,
      );
    }
    lines.push('');
  }

  lines.push(
    '## 逐窗 3 轨并行导演简报',
    '',
    '> 配方码：R1=`hero-type` · R2=`speaker-sidebar` · R3=`text-window` · R4=`tutorial-console` · R5=`triptych` · R6=`chapter-page`；`[素]`=实拍素材组件（media-*）；复杂多幕优先用 `sequence[]` + `sharedTransition` + `annotations`。',
    '',
    '| 窗 | 秒 | 语义 | Top-3 与 3 轨补选 | 配方·站位·运镜·转场 | 口播 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
  );

  const shortenReason = (raw: string): string =>
    raw
      .replace(/^叙事留白轻叠层优先$/, '轻叠层')
      .replace(/^真实页面\/截图证据优先$/, '实证原图')
      .replace(/^含具体量化数值$/, '含数值')
      .replace(/^开场专用加分$/, '开场')
      .replace(/^收尾专用加分$/, '收尾');

  const REDUNDANT_REASONS = new Set(['频道招牌', '频道常用']);
  const extractDistinctReasons = (reasons: readonly string[]): string[] =>
    reasons
      .filter((r) => !r.startsWith('匹配语义(') && !REDUNDANT_REASONS.has(r))
      .slice(0, 1)
      .map(shortenReason);

  for (const s of suggestions) {
    const semStr = s.detectedSemantics.join(' ');
    const topIds = new Set(s.candidates.map((c) => c.id));
    const perCandReasons = s.candidates.map((c) => extractDistinctReasons(c.reasons));
    // If all candidates share the exact same single non-empty reason, hoist it once instead of repeating 3×
    const sharedSingleReason =
      s.candidates.length >= 2 &&
      perCandReasons.every((rs) => rs.length === 1 && rs[0] === perCandReasons[0]?.[0])
        ? perCandReasons[0]![0]!
        : null;

    const topItems = s.candidates.map((c, i) => {
      const modeTag = isMediaRequiredComponent(c.id) ? '[素]' : '';
      const hintTag = c.variantHint ? ` 建议 \`${c.variantHint}\`` : '';
      const rs = sharedSingleReason ? [] : perCandReasons[i] ?? [];
      const reasonTag = rs.length > 0 ? `(${rs[0]})` : '';
      return `${c.id}${modeTag}${hintTag}${reasonTag}`;
    });
    const candParts: string[] = [];
    if (topItems.length > 0) {
      candParts.push(`${topItems.join(', ')}${sharedSingleReason ? ` [${sharedSingleReason}]` : ''}`);
    }

    const tr = s.tracks;
    if (tr) {
      const seenInRow = new Set(topIds);
      const takeUnique = (items: readonly { id: string }[]): string[] => {
        const picked: string[] = [];
        for (const it of items) {
          if (!seenInRow.has(it.id)) {
            seenInRow.add(it.id);
            picked.push(it.id);
          }
        }
        return picked;
      };
      const trackBits: string[] = [];
      const extraOverlay = takeUnique(tr.overlay);
      if (tr.allowPureSpeaker) extraOverlay.push('none');
      if (extraOverlay.length > 0) {
        trackBits.push(`叠:${extraOverlay.join('/')}`);
      }
      const extraStructured = takeUnique(tr.structured);
      if (extraStructured.length > 0) {
        trackBits.push(`结:${extraStructured.join('/')}`);
      }
      if (trackBits.length === 0) {
        if (tr.structured.length > 0) trackBits.push(`结:${tr.structured.map((c) => c.id).join('/')}`);
        else if (tr.overlay.length > 0) trackBits.push(`叠:${tr.overlay.map((c) => c.id).join('/')}`);
      }
      if (trackBits.length > 0) {
        candParts.push(`🧭 平行轨: ${trackBits.join('｜')}`);
      }
      if (tr.metaphorHelpers && tr.metaphorHelpers.length > 0) {
        candParts.push(`🧩 隐喻积木: ${tr.metaphorHelpers.map((m) => `\`${m.api}\``).join('、')}`);
      }
    }
    if (s.directorAdvice?.mediaCamera) {
      const mc = s.directorAdvice.mediaCamera;
      const fsTag = mc.frameStyle ? `(${mc.frameStyle})` : '';
      const assetTag = mc.assetHint ? `·${mc.assetHint}` : '';
      candParts.push(`🎥${mc.mode}${fsTag}${assetTag}`);
    }
    const candStr = candParts.length > 0 ? candParts.join('<br>') : '自绘/none';

    let dirStr = '-';
    if (s.directorAdvice) {
      const a = s.directorAdvice;
      const slotTag = a.staging.slotPlacement ? `(${a.staging.slotPlacement})` : '';
      const beatTag = a.camera.snapToBeat ? '+beat' : '';
      const fxBits: string[] = [a.transition.transitionIn];
      if (a.transition.enterEffect) fxBits.push(`in:${a.transition.enterEffect}`);
      if (a.transition.exitEffect) fxBits.push(`out:${a.transition.exitEffect}`);
      if (a.transition.sharedTransition) fxBits.push(`sh:${a.transition.sharedTransition}`);
      const pairTag = a.overlayPairing
        ? `<br>➕ 组合: \`${a.overlayPairing.slotPlacement}\`→\`${a.overlayPairing.componentId}\``
        : '';
      const prosodyTag =
        a.prosody?.highPeakSec !== undefined
          ? ` 🎙️@${a.prosody.highPeakSec.toFixed(1)}s`
          : a.prosody?.pace && a.prosody.pace !== 'normal'
            ? ` 🎙️${a.prosody.pace}`
            : '';
      const jumpTag =
        s.roughCutJumpCuts && s.roughCutJumpCuts.length > 0
          ? `<br>✂️ 粗剪跳切: ${s.roughCutJumpCuts.map((j) => `@${j.atSec.toFixed(1)}s(-${j.removedSec.toFixed(1)}s)`).join('、')}`
          : '';
      const recipeCode = s.recipe ? `${RECIPE_LABELS[s.recipe].split(' ')[0]}·` : '';
      dirStr = `${recipeCode}${a.staging.layout}${slotTag}<br>${a.camera.move}${beatTag} · ${fxBits.join('/')}${prosodyTag}${pairTag}${jumpTag}`;
    }

    const snippet = s.text.replace(/\|/g, '｜').slice(0, 40) + (s.text.length > 40 ? '…' : '');
    lines.push(
      `| ${s.windowId} | ${s.startSec.toFixed(1)}-${s.endSec.toFixed(1)} | ${semStr}${s.suggestsMedia ? ' 🖼️' : ''} | ${candStr} | ${dirStr} | ${snippet} |`,
    );
  }
  lines.push('');

  // Collect ready-to-run capture-page hints if any windows recommend web capture
  const captureHints = suggestions.filter((s) => Boolean(s.directorAdvice?.mediaCamera?.captureHint));
  if (captureHints.length > 0) {
    lines.push('## 真实世界相机素材采集提示', '');
    lines.push(
      `- 实证窗（${captureHints.map((w) => `\`${w.windowId}\``).join('、')}）：\`npm run capture-page -- ${projectId} --url <URL> --slug <名> --selectors "<CSS>" [--record-video]\``,
    );
    lines.push('');
  }

  // Emit one-shot batch inspect command for the highest-frequency recommended components/primitives/cameras
  const inspectIds: string[] = [];
  const inspectSeen = new Set<string>();
  const addInspectId = (raw: string | undefined) => {
    if (!raw) return;
    const clean = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!clean || clean === 'none' || inspectSeen.has(clean)) return;
    inspectSeen.add(clean);
    inspectIds.push(clean);
  };
  for (const s of suggestions) {
    addInspectId(s.candidates[0]?.id);
    addInspectId(s.directorAdvice?.mediaCamera?.mode);
  }
  if (inspectIds.length < 10) {
    for (const s of suggestions) {
      addInspectId(s.candidates[1]?.id);
      if (inspectIds.length >= 12) break;
    }
  }
  if (inspectIds.length > 0) {
    const batch = inspectIds.slice(0, 12);
    lines.push('## 一键秒查候选精确契约与可复制 JSON', '');
    lines.push(`- 查完整参数：\`npm run inspect -- ${batch.join(' ')}\`（极简模式加 \`--compact\`）`);
    lines.push('');
  }

  return lines.join('\n');
}
