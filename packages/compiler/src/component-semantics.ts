/**
 * Demand-side Semantic Component Catalog & Rotation-Aware Recommender (clean-room MIT).
 * Maps every ui-lib component (+ media-frame) onto a closed 20-tag semantic vocabulary
 * so AI directors select purpose-built components instead of relying on memory/habit.
 */
import type { Storyboard, TranscriptCue, TranscriptFile } from '@studio/schema';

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

export interface ComponentSemanticEntry {
  id: string;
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
  // framing (9)
  { id: 'title-card', category: 'framing', semantics: ['hook'], energy: 'high', priority: 'P0', inputs: ['text'], position: 'opening', summary: '开场钩子或章节定调幕布' },
  { id: 'clean-heading', category: 'framing', semantics: ['hook', 'definition'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '无框编辑级双色大小标题' },
  { id: 'keyword-callout', category: 'framing', semantics: ['accent-cue', 'hook'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '透明底核心关键词轻浮层' },
  { id: 'lower-third', category: 'framing', semantics: ['intro-self', 'intro-other'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '主讲人/嘉宾身份或术语角标' },
  { id: 'beat-stack', category: 'framing', semantics: ['list', 'accent-cue'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '侧边负空间随语速逐拍速弹条' },
  { id: 'cta-endcard', category: 'framing', semantics: ['cta'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'closing', summary: '片尾三连/评论/下期预告转化卡' },
  { id: 'chapter-toc', category: 'framing', semantics: ['hook', 'process'], energy: 'low', priority: 'P1', inputs: ['steps'], position: 'any', summary: '2-6 节章节目录与进度导航' },
  { id: 'word-slot-cycle', category: 'framing', semantics: ['list', 'hook', 'turn-myth'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '句干钉死、句尾胶囊连换关键词' },
  { id: 'title-demote', category: 'framing', semantics: ['hook', 'definition', 'list'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '大标题居中立起后缩到左上角当路标并展开要点' },

  // num (13)
  { id: 'number-roll', category: 'num', semantics: ['data-metric'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '单一数值起止滚动计数' },
  { id: 'split-flap', category: 'num', semantics: ['data-metric', 'hook'], energy: 'high', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '逐位机械翻牌锁定关键数字' },
  { id: 'stack-count', category: 'num', semantics: ['data-metric', 'data-share'], energy: 'mid', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '将数量具象化为一摞实体' },
  { id: 'kpi-row', category: 'num', semantics: ['data-metric'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-4 个并列核心 KPI 滚动与手绘强调' },
  { id: 'ring-gauge', category: 'num', semantics: ['data-share', 'data-metric'], energy: 'low', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '单一百分比/达成率圆环进度' },
  { id: 'gauge-meter', category: 'num', semantics: ['data-metric', 'turn-myth'], energy: 'mid', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '半圆仪表盘指针回弹甩向目标刻度' },
  { id: 'big-left', category: 'num', semantics: ['data-metric', 'causality'], energy: 'mid', priority: 'P0', inputs: ['numbers', 'text'], position: 'any', summary: '左侧巨型结论数字 + 右侧归因拆解' },
  { id: 'bar-chart-grow', category: 'num', semantics: ['data-trend', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-7 组分类柱状图错峰生长对比' },
  { id: 'rank-bars', category: 'num', semantics: ['data-rank', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-6 项横向排名榜由末到冠揭晓' },
  { id: 'cell-grid', category: 'num', semantics: ['data-share'], energy: 'low', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '点阵逐格点亮具象化部分占整体' },
  { id: 'funnel-stages', category: 'num', semantics: ['data-share', 'process'], energy: 'mid', priority: 'P1', inputs: ['numbers', 'steps'], position: 'any', summary: '3-5 层转化漏斗逐层收窄' },
  { id: 'line-chart', category: 'num', semantics: ['data-trend'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '1-2 条连续走势折线图与峰值拐点标注' },
  { id: 'donut-breakdown', category: 'num', semantics: ['data-share'], energy: 'mid', priority: 'P0', inputs: ['numbers'], position: 'any', summary: '2-5 项多段环形占比构成拆解' },

  // info (13)
  { id: 'checklist-pop', category: 'info', semantics: ['list'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-6 条检查清单逐行擦入勾选' },
  { id: 'num-list', category: 'info', semantics: ['list'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '01..06 大编号原则/铁律列表' },
  { id: 'spec-fill', category: 'info', semantics: ['definition', 'list'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '2-6 个维度键逐行弹入规格值' },
  { id: 'line-swap', category: 'info', semantics: ['list', 'process'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '3 组话题/步骤双行标题逐行切换' },
  { id: 'skeleton-fill', category: 'info', semantics: ['architecture', 'list'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '先立结构骨架再逐块填满看板' },
  { id: 'bento-grid', category: 'info', semantics: ['list', 'architecture'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '1 主格 + 2-4 辅格 Bento 亮点总览' },
  { id: 'comparison-split', category: 'info', semantics: ['comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: 'A vs B 双栏优劣/新旧对比卡' },
  { id: 'vs-table', category: 'info', semantics: ['comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-4 方案多维度打勾打叉横评表' },
  { id: 'tier-compare', category: 'info', semantics: ['comparison'], energy: 'mid', priority: 'P1', inputs: ['text', 'numbers'], position: 'any', summary: '2-4 档定价/模型档位对比与推荐高亮' },
  { id: 'concept-spotlight', category: 'info', semantics: ['definition'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '专业术语或方法论概念聚焦定义卡' },
  { id: 'myth-vs-fact', category: 'info', semantics: ['turn-myth', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '误区手绘划掉退暗再揭晓真相反转卡' },
  { id: 'error-retype', category: 'info', semantics: ['turn-myth', 'evidence-ui'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '打字机打出错误认知→退格删掉→重打正解' },
  { id: 'rack-focus-pair', category: 'info', semantics: ['comparison', 'turn-myth'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '前后两张论点卡随口播平滑切换光学焦点' },

  // logic (14)
  { id: 'three-step-flow', category: 'logic', semantics: ['process'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-4 步方法论轨道依次揭示' },
  { id: 'timeline-scan', category: 'logic', semantics: ['process'], energy: 'low', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-5 个时间里程碑沿主轴扫描点亮' },
  { id: 'cause-chain', category: 'logic', semantics: ['causality'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-4 环原因→机制→结果因果链' },
  { id: 'iteration-loop', category: 'logic', semantics: ['cycle'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '3-4 步执行流 + 底部回流闭环飞轮' },
  { id: 'pyramid-layers', category: 'logic', semantics: ['architecture'], energy: 'mid', priority: 'P1', inputs: ['steps'], position: 'any', summary: '3-5 层能力/需求金字塔自底向上落位' },
  { id: 'quadrant-matrix', category: 'logic', semantics: ['architecture', 'comparison'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '二维四象限坐标定位分析图' },
  { id: 'venn-overlap', category: 'logic', semantics: ['comparison', 'formula'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '2-3 圆交集韦恩图与中心结论弹出' },
  { id: 'spectrum-scale', category: 'logic', semantics: ['comparison'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '一维连续光谱标尺相对定位' },
  { id: 'nested-rings', category: 'logic', semantics: ['architecture', 'definition'], energy: 'low', priority: 'P1', inputs: ['text'], position: 'any', summary: '2-4 层同心包含关系环展开' },
  { id: 'world-canvas', category: 'logic', semantics: ['process'], energy: 'mid', priority: 'P1', inputs: ['steps'], position: 'any', summary: '2-6 站长画布空间导览巡游' },
  { id: 'equation-card', category: 'logic', semantics: ['formula'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: 'A = B × C + D 方法论拆解等式卡' },
  { id: 'branch-tree', category: 'logic', semantics: ['causality', 'architecture'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '1→N 树形分类拆分与决策分叉图' },
  { id: 'layer-stack', category: 'logic', semantics: ['architecture'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '2-5 层等宽系统架构/技术栈堆叠' },
  { id: 'io-pipeline', category: 'logic', semantics: ['architecture', 'process'], energy: 'mid', priority: 'P0', inputs: ['steps'], position: 'any', summary: '多输入→核心引擎→多输出 AI 加工管线' },

  // evidence (7)
  { id: 'quote-card', category: 'evidence', semantics: ['quote'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '衬线大引号金句/书摘引用卡' },
  { id: 'terminal-window', category: 'evidence', semantics: ['evidence-ui', 'process'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '终端 CLI 键入与 Agent 回显窗口' },
  { id: 'chat-thread', category: 'evidence', semantics: ['evidence-ui'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '2-5 条对话气泡 / AI Prompt 问答流' },
  { id: 'text-highlight', category: 'evidence', semantics: ['quote', 'evidence-ui'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '原文摘录荧光笔逐句划重点 + 批注' },
  { id: 'social-card', category: 'evidence', semantics: ['evidence-ui', 'intro-other'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '社媒高赞评论/头条快讯/推送通知卡' },
  { id: 'code-diff', category: 'evidence', semantics: ['evidence-ui', 'comparison'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '代码或 Prompt 改前改后逐行 -/+ Diff 窗口' },
  { id: 'danmu-praise', category: 'evidence', semantics: ['evidence-ui', 'quote'], energy: 'mid', priority: 'P0', inputs: ['text'], position: 'any', summary: '3-5 条评论区/弹幕气泡错峰飘入与核心高亮' },

  // accent (4)
  { id: 'alert-banner', category: 'accent', semantics: ['accent-cue', 'turn-myth'], energy: 'low', priority: 'P0', inputs: ['text'], position: 'any', summary: '避坑提醒/实操技巧/前提透明浮条' },
  { id: 'annotation-cue', category: 'accent', semantics: ['accent-cue'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '纯矢量手绘圈选/箭头/双下划线引导' },
  { id: 'icon-pop', category: 'accent', semantics: ['accent-cue'], energy: 'mid', priority: 'P1', inputs: ['text'], position: 'any', summary: '极简矢量图标弹性弹出 + 短词点缀' },
  { id: 'countdown-cue', category: 'accent', semantics: ['accent-cue', 'hook'], energy: 'high', priority: 'P1', inputs: ['numbers'], position: 'any', summary: '悬念 3-2-1 倒计时或秒表耗时节拍卡' },

  // upper-layer media engine (1)
  { id: 'media-frame', category: 'media', semantics: ['evidence-ui', 'comparison', 'quote'], energy: 'mid', priority: 'P0', inputs: ['media'], position: 'any', summary: '真实截图/网页/录屏容器（支持 stops 聚光、scrollTour 滚拍、magnifier 放大镜、echoBlur 模糊底床、splitSlider 对比）' },
];

export interface LexicalSemanticHint {
  tags: SemanticTag[];
  weight: 'main' | 'sub';
  hasNumbers: boolean;
  suggestsMedia: boolean;
}

const LEXICAL_RULES: Array<{ tag: SemanticTag; re: RegExp }> = [
  { tag: 'intro-self', re: /(?:大家好[，,\s]*)?(?:我是|我叫|欢迎回到)/i },
  { tag: 'intro-other', re: /(?:创始人|作者|博主|大佬|账号|团队|公司叫)/i },
  { tag: 'cta', re: /(?:点赞|一键三连|关注我|订阅|评论区|下期见|收藏起来|转发给)/i },
  { tag: 'turn-myth', re: /(?:但是|然而|其实|误区|很多人以为|你以为|恰恰相反|错在|别再)/i },
  { tag: 'comparison', re: /(?:对比|相比|区别|优缺点|横评|还是选|\bvs\b|以前.*现在|旧.*新|前者.*后者)/i },
  { tag: 'data-share', re: /(?:占比|比例|份额|百分之|\d+(?:\.\d+)?%|一半|三分之|构成)/i },
  { tag: 'data-trend', re: /(?:增长|暴涨|飙升|下降|翻倍|曲线|趋势|今年.*去年|从\s*\d+.*到\s*\d+)/i },
  { tag: 'data-rank', re: /(?:排名|榜首|第一名|前几名|top\s*\d|跑分)/i },
  { tag: 'data-metric', re: /(?:\d+(?:\.\d+)?\s*(?:倍|万|亿|块|元|美元|秒|分钟|小时|天|个|项|次|%|k|m)\b|几个亿|翻了)/i },
  { tag: 'process', re: /(?:第一步|第二步|第三步|步骤|流程|首先.*然后|接下来|时间线|演进|阶段)/i },
  { tag: 'causality', re: /(?:因为|所以|导致|原因|本质上|机制|底层逻辑|分叉|决定)/i },
  { tag: 'cycle', re: /(?:闭环|飞轮|循环|复利|迭代|正反馈)/i },
  { tag: 'formula', re: /(?:公式|等于|核心要素|乘以|加上|决定因素)/i },
  { tag: 'architecture', re: /(?:架构|分层|底层|技术栈|管线|流水线|象限|金字塔|模块|系统)/i },
  { tag: 'definition', re: /(?:什么是|所谓|意思就是|定义|概念|换句话说)/i },
  { tag: 'quote', re: /(?:说过|原话|名言|报告指出|文档里写|书中提到|金句)/i },
  { tag: 'evidence-ui', re: /(?:官网|网页|页面|截图|推文|评论区都在|弹幕|终端|命令行|代码|prompt|提示词|界面|录屏|github|demo)/i },
  { tag: 'list', re: /(?:三个|四个|五个|几点|要点|清单|原则|铁律|第一|第二|还有|以及)/i },
  { tag: 'accent-cue', re: /(?:注意|避坑|千万别|小心|技巧|倒计时|几秒)/i },
];

/**
 * Extracts semantic intent tags and media/number signals from Chinese/English spoken copy.
 */
export function detectSemanticHints(text: string, position: 'opening' | 'closing' | 'any' = 'any'): LexicalSemanticHint {
  const clean = text.trim();
  const tags: SemanticTag[] = [];
  for (const rule of LEXICAL_RULES) {
    if (rule.re.test(clean)) {
      tags.push(rule.tag);
    }
  }
  if (position === 'opening' && !tags.includes('hook') && !tags.includes('intro-self')) {
    tags.unshift('hook');
  }
  if (tags.length === 0) {
    tags.push(position === 'closing' ? 'cta' : 'accent-cue');
  }
  const hasNumbers = /\d+(?:\.\d+)?|[一二三四五六七八九十百千万亿两]+(?:个|倍|成|项|步|天|秒|分钟|小时|年)/.test(clean);
  const suggestsMedia = /(?:官网|网页|页面|截图|推文|github|界面|录屏|报告|原帖|界面上|实测|你看这个)/i.test(clean);
  const weight: 'main' | 'sub' = clean.length >= 12 || tags.length >= 1 ? 'main' : 'sub';
  return { tags, weight, hasNumbers, suggestsMedia };
}

export interface ScoredComponentCandidate {
  id: string;
  category: ComponentSemanticEntry['category'];
  score: number;
  matchedSemantics: SemanticTag[];
  reasons: string[];
  summary: string;
}

export interface WindowComponentSuggestion {
  windowId: string;
  startSec: number;
  endSec: number;
  text: string;
  detectedSemantics: SemanticTag[];
  suggestsMedia: boolean;
  candidates: ScoredComponentCandidate[];
}

/**
 * Ranks top-K components for a single beat/segment using semantic match,
 * priority, opening/closing fit, media readiness, and recent-use rotation penalty.
 */
export function recommendComponentsForWindow(params: {
  text: string;
  position: 'opening' | 'closing' | 'any';
  recentUsedIds: string[];
  crossEpisodeCooldown?: string[];
  hasMedia?: boolean;
  topK?: number;
}): { hint: LexicalSemanticHint; candidates: ScoredComponentCandidate[] } {
  const hint = detectSemanticHints(params.text, params.position);
  const topK = params.topK ?? 3;
  const recentSet = new Set(params.recentUsedIds);
  const crossEpSet = new Set(params.crossEpisodeCooldown ?? []);
  const tagSet = new Set(hint.tags);

  const scored: ScoredComponentCandidate[] = [];
  for (const entry of COMPONENT_SEMANTIC_CATALOG) {
    const matched = entry.semantics.filter((t) => tagSet.has(t));
    if (matched.length === 0) continue;

    let score = matched.length * 3.0;
    const reasons: string[] = [`匹配语义(${matched.map((t) => SEMANTIC_TAG_LABELS[t]).join('/')})`];

    if (entry.priority === 'P0') {
      score += 0.6;
      reasons.push('P0 高频');
    }

    if (entry.inputs.includes('media')) {
      if (params.hasMedia || hint.suggestsMedia) {
        score += 2.0;
        reasons.push('真实页面/截图证据优先');
      } else {
        score -= 1.5;
        reasons.push('需补充外部素材');
      }
    }

    if (entry.inputs.includes('numbers') && hint.hasNumbers) {
      score += 0.8;
      reasons.push('含具体数字');
    }

    if (params.position !== 'any' && entry.position === params.position) {
      score += 1.2;
      reasons.push(params.position === 'opening' ? '开场专用加分' : '收尾专用加分');
    } else if (params.position === 'any' && entry.position !== 'any') {
      score -= 1.2;
      reasons.push('非首尾段慎用首尾专用卡');
    }

    if (recentSet.has(entry.id)) {
      score -= 2.5;
      reasons.push('前2镜已用(轮换扣分)');
    }
    if (crossEpSet.has(entry.id)) {
      score -= 1.6;
      reasons.push('近几期高频(跨期冷却)');
    }

    scored.push({
      id: entry.id,
      category: entry.category,
      score: Number(score.toFixed(2)),
      matchedSemantics: matched,
      reasons,
      summary: entry.summary,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { hint, candidates: scored.slice(0, topK) };
}

function groupTranscriptToWindows(cues: TranscriptCue[], targetSec = 5.5): Array<{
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
    const span = cue.endSec - bucket[0]!.startSec;
    if (span > targetSec) {
      flush();
    }
    bucket.push(cue);
  }
  flush();
  return out;
}

/**
 * Generates per-segment (from storyboard) or per-window (from transcript) component suggestions
 * with automatic sliding-window rotation penalties.
 */
export function buildProjectComponentCandidates(options: {
  transcript?: TranscriptFile | null;
  storyboard?: Storyboard | null;
  crossEpisodeCooldown?: string[];
  topK?: number;
}): WindowComponentSuggestion[] {
  const windows = options.storyboard
    ? options.storyboard.segments.map((seg) => ({
        id: seg.id,
        startSec: seg.startSec,
        endSec: seg.endSec,
        text: seg.transcriptExcerpt,
        hasMedia: seg.bRoll.mode === 'media-frame',
      }))
    : options.transcript
      ? groupTranscriptToWindows(options.transcript.cues).map((w) => ({ ...w, hasMedia: false }))
      : [];

  const recentQueue: string[] = [];
  const results: WindowComponentSuggestion[] = [];

  for (let i = 0; i < windows.length; i += 1) {
    const win = windows[i]!;
    const pos: 'opening' | 'closing' | 'any' =
      i === 0 ? 'opening' : i === windows.length - 1 && windows.length >= 3 ? 'closing' : 'any';

    const { hint, candidates } = recommendComponentsForWindow({
      text: win.text,
      position: pos,
      recentUsedIds: recentQueue.slice(-2),
      crossEpisodeCooldown: options.crossEpisodeCooldown,
      hasMedia: win.hasMedia,
      topK: options.topK ?? 3,
    });

    if (candidates[0]) {
      recentQueue.push(candidates[0].id);
    }

    results.push({
      windowId: win.id,
      startSec: win.startSec,
      endSec: win.endSec,
      text: win.text,
      detectedSemantics: hint.tags,
      suggestsMedia: hint.suggestsMedia,
      candidates,
    });
  }

  return results;
}

export function formatComponentCandidatesMarkdown(
  projectId: string,
  suggestions: WindowComponentSuggestion[],
  options?: { crossEpisodeCooldown?: string[] },
): string {
  const cooldownNote =
    options?.crossEpisodeCooldown && options.crossEpisodeCooldown.length > 0
      ? `（跨期冷却组件：${options.crossEpisodeCooldown.map((id) => `\`${id}\``).join('、')}）`
      : '';
  const lines: string[] = [
    `# 组件语义候选推荐表 · \`${projectId}\``,
    '',
    `> 机器基于口播语义（20 词表）+ 输入特征 + 前两镜轮换扣分自动生成${cooldownNote}，供阶段 2 编写 \`storyboard.json\` 参考。`,
    '',
    '| 片段 | 时间段 | 识别语义 | 推荐候选 Top-3（含理由） | 口播摘要 |',
    '| :--- | :--- | :--- | :--- | :--- |',
  ];

  for (const s of suggestions) {
    const semStr = s.detectedSemantics.map((t) => `\`${t}\``).join(' ');
    const candStr =
      s.candidates.length > 0
        ? s.candidates
            .map((c, i) => `${i + 1}. **\`${c.id}\`** (${c.reasons.slice(0, 2).join('·')})`)
            .join('<br>')
        : '（无特定匹配，建议自绘或 `none`）';
    const snippet = s.text.replace(/\|/g, '｜').slice(0, 42) + (s.text.length > 42 ? '…' : '');
    lines.push(
      `| \`${s.windowId}\` | ${s.startSec.toFixed(1)}–${s.endSec.toFixed(1)}s | ${semStr}${s.suggestsMedia ? ' 🖼️' : ''} | ${candStr} | ${snippet} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
