/**
 * Single-Source Component Capability Catalog (clean-room MIT).
 *
 * Derives one consistent, drift-free view of all `ui-lib` components directly from:
 *  - `ui-lib/components/*.js` (`KF.define` metadata: `defaultDur`, `variants`, `mediaPolicy`, `doc`)
 *  - `ui-lib/INDEX.md` (canonical 7-category grouping and one-line usage descriptions)
 *  - `channel-profile.json` (`componentTiers` + `recentEpisodes` cross-episode cooldown)
 *  - Shared slot-compatibility & protective minimum-duration metadata consumed by BOTH
 *    the catalog/brief formatters and `storyboard-lint.ts`.
 */
import type { ChannelComponentTiers, ComponentTier } from '@studio/schema';
import { buildComponentTierMap } from './channel-brain.ts';
import {
  CATEGORY_ORDER,
  DEFAULT_STUDIO_ROOT,
  getUnifiedSemanticCatalog,
  loadUiLibComponentMetaMap,
  parseUiLibIndexEntries,
  type ComponentCategory,
} from './component-registry.ts';

export { CATEGORY_ORDER, parseUiLibIndexEntries };
export type CatalogCategory = ComponentCategory;
export type SlotCompatibility = 'narrow-ok' | 'standard' | 'wide-only';
export type CatalogTierFilter = 'core' | 'all' | 'signature' | 'preferred' | 'unset' | 'caution' | 'banned';

export interface SingleSourceCatalogEntry {
  id: string;
  category: CatalogCategory;
  tier: ComponentTier | 'unset';
  mediaPolicy: 'none' | 'optional' | 'required';
  slotCompat: SlotCompatibility;
  defaultDurSec: number;
  minDurSec?: number;
  variants: string[];
  defaultVariant?: string;
  indexDesc: string;
  distinction?: string;
  inCrossEpisodeCooldown?: boolean;
}

export const CATEGORY_TITLES: Record<CatalogCategory, string> = {
  framing: 'framing · 节奏定调与结构层',
  num: 'num · 数字与图表层',
  info: 'info · 信息版式与对比层',
  logic: 'logic · 逻辑模型与因果层',
  evidence: 'evidence · 举证与拟物 UI 层',
  accent: 'accent · 情绪点缀与视线引导层',
  media: 'media · 实拍与截图素材层',
};

/**
 * Wide / dense visual structures that MUST NOT be squeezed into narrow auxiliary slots
 * (`column-left` / `column-right` / `sidecar`). Shared single source with `storyboard-lint.ts`.
 */
export const HEAVY_NARROW_SLOT_COMPONENTS: ReadonlySet<string> = new Set([
  'bento-grid',
  'vs-table',
  'tier-compare',
  'world-canvas',
  'terminal-3d',
  'drift-wall',
  'circular-gallery',
  'multi-phone-showcase',
  'media-grid-hero',
  'media-live-bento',
  'quadrant-matrix',
  'timeline-travel',
  'clock-timeline-case',
  'daw-waveform-editor',
  'feedback-to-doc',
  'comment-storm',
]);

/**
 * Light typographic / compact components safe for narrow side columns (`column-*`, `sidecar`, `overlay-left/right`).
 */
export const NARROW_FRIENDLY_COMPONENTS: ReadonlySet<string> = new Set([
  'clean-heading',
  'beat-stack',
  'kinetic-phrase',
  'true-focus',
  'keyword-callout',
  'lower-third',
  'archive-stamp',
  'word-slot-cycle',
  'brace-expand',
  'logo-reveal',
  'number-roll',
  'ring-gauge',
  'slider-pill',
  'metric-sparkline',
  'num-list',
  'checklist-pop',
  'concept-spotlight',
  'quote-card',
  'text-highlight',
  'alert-banner',
  'annotation-cue',
  'icon-pop',
  'countdown-cue',
  'audio-wave-overlay',
]);

/**
 * Protective minimum playback durations (seconds) for medium/long-form multi-beat components.
 * Shared single source with `storyboard-lint.ts` (`component-min-duration` check).
 */
export const COMPONENT_MIN_PROTECTIVE_DURS: Readonly<Record<string, number>> = {
  'world-canvas': 7.0,
  'line-swap': 6.0,
  'terminal-3d': 6.0,
  'clock-timeline-case': 4.8,
  'feedback-to-doc': 4.6,
  'card-stack': 4.4,
  'skeleton-fill': 4.4,
  'daw-waveform-editor': 4.2,
  'multi-phone-showcase': 4.2,
  'card-flip-reveal': 4.0,
  'timeline-travel': 3.8,
  'scroll-brake': 3.8,
  'drift-wall': 3.8,
  'circular-gallery': 3.8,
  'avatar-slot-cycle': 3.6,
  'scan-verify': 3.6,
  'media-live-bento': 3.2,
  'media-grid-hero': 3.2,
  'comment-storm': 3.2,
};

/**
 * Concise sibling disambiguations folded directly into the catalog so directors
 * don't have to cross-reference a separate "8 confusable families" cheat sheet.
 */
export const COMPONENT_DISTINCTIONS: Readonly<Record<string, string>> = {
  'timeline-travel': '变速弹簧+末刻度推近版本史；简洁线性节点用 timeline-scan',
  'timeline-scan': '轻量线性节点扫描；重磅跨年版本演进用 timeline-travel',
  'clock-timeline-case': '电子钟/24h 实战排程（可插图）；抽象里程碑用 timeline-travel',
  'comparison-split': 'A vs B 双栏文字优劣；多维打勾表用 vs-table，定价档位用 tier-compare',
  'vs-table': '2–4 方案多维打勾横评；双栏结论反差用 comparison-split',
  'tier-compare': '2–4 档会员/模型定价高亮；普通优劣对比用 comparison-split',
  'card-flip-reveal': '正面投入/动作→Y 轴翻出背面量化成果；静默误区反转用 myth-vs-fact',
  'error-retype': '打字机打出误区→退格重写正解；手绘划掉对比用 myth-vs-fact',
  'myth-vs-fact': '手绘划掉旧认知再亮真相；输入态重打纠偏用 error-retype',
  'media-stage': '单图/录屏+平缓 focus 放大与 marks 划线；1 拍 6 帧急推点名用 media-crash-zoom',
  'media-crash-zoom': '6 帧急推点名爆点（全片≤2 次）；常规聚焦讲解用 media-stage',
  'media-grid-hero': '2×2 多图网格变形 1 主 3 辅；多路视频同播用 media-live-bento',
  'media-live-bento': '2–4 路真实录屏/图同屏 Bento 同播；纯文字亮点网格用 bento-grid',
  'scan-verify': '无外图文档/代码扫光逐项体检；有真截图划重点用 media-stage(marks)',
  'scroll-brake': '纵向长列表/更新日志高速急刹钉死单条；横向时间轴演进用 timeline-travel',
  'beat-stack': '真人侧边负空间随语速逐拍速弹；居中编号原则卡用 num-list',
  'num-list': '01..06 编号原则卡；逐行打勾验收用 checklist-pop，侧栏速弹用 beat-stack',
  'checklist-pop': '必备条件逐行打勾验收；编号原则用 num-list',
  'card-stack': '3–9 张叠摞展扇抽主卡建立感；3D 多列墙用 drift-wall，弧形环轨用 circular-gallery',
  'drift-wall': '3D 倾斜多列漂移卡墙锁焦点；弧形旋转画廊用 circular-gallery',
  'circular-gallery': '弧形/3D 环轨旋转卡廊；金属反光铭牌/三联用 reflective-card',
  'reflective-card': '金属拉丝/烟熏玻璃 3D 反光单卡或三联；常规信息网格用 bento-grid',
  'big-left': '左侧巨数结论+右侧归因条；多指标并列用 kpi-row',
  'kpi-row': '2–4 个并列核心指标滚动；单一巨数+归因用 big-left',
  'number-roll': '单一数值起止滚动；强记忆翻牌用 split-flap，带趋势线用 metric-sparkline',
  'split-flap': '机场翻牌锁定强记忆数字；常规数值滚动用 number-roll',
  'code-walk': '单窗代码/Prompt 逐行滑焦走读；改前改后对比用 code-diff',
  'code-diff': '代码/Prompt 新旧逐行 Diff；逐行讲解单份代码用 code-walk',
  'terminal-window': '单窗 CLI 命令演示；多窗 3D 空间巡航（≥6s）用 terminal-3d',
  'terminal-3d': '2–4 窗 3D 空间飞行巡航多步 CLI（≥6s）；单条命令用 terminal-window',
  'clean-heading': '无框双色编辑级大小标题；大章节实底幕布/解码用 title-card',
  'title-card': '大章节切换或乱码解码幕布；首镜真人在场无框大标用 clean-heading',
  'kinetic-phrase': '真人负空间 1–2.6s 无框动力学短语；多词光学咬合对焦用 true-focus',
  'true-focus': '2–6 个核心词取景框逐词咬合+余词失焦；单句短语用 kinetic-phrase',
  'text-highlight': '纯文原文摘录荧光笔划重点；有原图截图划重点用 media-stage(marks)',
  'comment-storm': '6–24 条拟物评论微距弹簧追焦+2D刚体碰撞满屏铺墙+重力清场；3–5 条轻飘气泡用 danmu-praise，单条高赞用 social-card',
};

export function getComponentSlotCompatibility(componentId: string): SlotCompatibility {
  if (HEAVY_NARROW_SLOT_COMPONENTS.has(componentId)) return 'wide-only';
  if (NARROW_FRIENDLY_COMPONENTS.has(componentId)) return 'narrow-ok';
  return 'standard';
}

export function getComponentMinProtectiveDur(
  componentId: string,
  defaultDurSec?: number,
): number | undefined {
  if (componentId in COMPONENT_MIN_PROTECTIVE_DURS) {
    return COMPONENT_MIN_PROTECTIVE_DURS[componentId];
  }
  if (typeof defaultDurSec === 'number' && Number.isFinite(defaultDurSec) && defaultDurSec >= 4.5) {
    return Number((defaultDurSec * 0.78).toFixed(1));
  }
  return undefined;
}

const TIER_SORT_WEIGHT: Record<ComponentTier | 'unset', number> = {
  signature: 0,
  preferred: 1,
  unset: 2,
  caution: 3,
  banned: 4,
};

export interface BuildCatalogOptions {
  studioRoot?: string;
  componentTiers?: ChannelComponentTiers | null;
  crossEpisodeCooldown?: readonly string[];
  refresh?: boolean;
}

/**
 * Builds the live, single-source capability catalog for every non-sample component in `ui-lib`.
 */
export function buildComponentCatalogEntries(
  options?: BuildCatalogOptions,
): SingleSourceCatalogEntry[] {
  const studioRoot = options?.studioRoot ?? DEFAULT_STUDIO_ROOT;
  const liveMeta = loadUiLibComponentMetaMap(studioRoot, { refresh: options?.refresh });
  const indexMeta = parseUiLibIndexEntries(studioRoot);
  const semanticFallback = new Map(
    getUnifiedSemanticCatalog(studioRoot, { refresh: options?.refresh }).map((e) => [e.id, e]),
  );
  const tierMap = buildComponentTierMap(options?.componentTiers);
  const cooldownSet = new Set(options?.crossEpisodeCooldown ?? []);

  const allIds = new Set<string>([
    ...liveMeta.keys(),
    ...indexMeta.keys(),
  ]);

  const entries: Array<SingleSourceCatalogEntry & { _indexOrder: number }> = [];
  for (const id of allIds) {
    if (id === 'sample') continue;
    const raw = liveMeta.get(id);
    const idx = indexMeta.get(id);
    const sem = semanticFallback.get(id);

    const category: CatalogCategory =
      idx?.category ??
      sem?.category ??
      (raw?.mediaPolicy === 'required' ? 'media' : 'info');
    const tier: ComponentTier | 'unset' = tierMap.get(id.toLowerCase()) ?? 'unset';
    const mediaPolicy: 'none' | 'optional' | 'required' = raw?.mediaPolicy ?? 'none';
    const defaultDurSec =
      typeof raw?.defaultDur === 'number' && Number.isFinite(raw.defaultDur)
        ? Number(raw.defaultDur.toFixed(1))
        : 3.0;
    const minDurSec = getComponentMinProtectiveDur(id, defaultDurSec);
    const slotCompat = getComponentSlotCompatibility(id);
    const indexDesc = idx?.desc ?? sem?.summary ?? id;
    const distinction = COMPONENT_DISTINCTIONS[id];

    entries.push({
      id,
      category,
      tier,
      mediaPolicy,
      slotCompat,
      defaultDurSec,
      ...(minDurSec !== undefined ? { minDurSec } : {}),
      variants: raw?.variants ?? [],
      ...(raw?.defaultVariant ? { defaultVariant: raw.defaultVariant } : {}),
      indexDesc,
      ...(distinction ? { distinction } : {}),
      ...(cooldownSet.has(id) && tier !== 'signature' ? { inCrossEpisodeCooldown: true } : {}),
      _indexOrder: idx?.order ?? 9999,
    });
  }

  const catRank = new Map(CATEGORY_ORDER.map((c, i) => [c, i]));
  entries.sort((a, b) => {
    const catDiff = (catRank.get(a.category) ?? 99) - (catRank.get(b.category) ?? 99);
    if (catDiff !== 0) return catDiff;
    const tierDiff = TIER_SORT_WEIGHT[a.tier] - TIER_SORT_WEIGHT[b.tier];
    if (tierDiff !== 0) return tierDiff;
    if (a._indexOrder !== b._indexOrder) return a._indexOrder - b._indexOrder;
    return a.id.localeCompare(b.id);
  });

  return entries.map(({ _indexOrder: _omit, ...entry }) => entry);
}

export interface CatalogFilterOptions {
  tier?: CatalogTierFilter;
  category?: string;
  slot?: 'narrow' | 'standard' | 'wide';
  media?: 'none' | 'optional' | 'required';
  query?: string;
}

export function filterComponentCatalog(
  entries: readonly SingleSourceCatalogEntry[],
  filter?: CatalogFilterOptions,
): SingleSourceCatalogEntry[] {
  const tierFilter = filter?.tier ?? 'core';
  const catFilter = filter?.category?.trim().toLowerCase();
  const slotFilter = filter?.slot;
  const mediaFilter = filter?.media;
  const q = filter?.query?.trim().toLowerCase();

  return entries.filter((e) => {
    if (tierFilter === 'core') {
      if (e.tier !== 'signature' && e.tier !== 'preferred') return false;
    } else if (tierFilter === 'all') {
      if (e.tier === 'banned') return false;
    } else if (e.tier !== tierFilter) {
      return false;
    }

    if (catFilter && e.category.toLowerCase() !== catFilter) return false;
    if (slotFilter === 'narrow' && e.slotCompat !== 'narrow-ok') return false;
    if (slotFilter === 'standard' && e.slotCompat === 'wide-only') return false;
    if (slotFilter === 'wide' && e.slotCompat !== 'wide-only') return false;
    if (mediaFilter && e.mediaPolicy !== mediaFilter) return false;

    if (q) {
      const hay = `${e.id} ${e.category} ${e.indexDesc} ${e.distinction ?? ''} ${e.variants.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

const TIER_BADGE: Record<ComponentTier | 'unset', string> = {
  signature: '招牌',
  preferred: '常用',
  unset: '未定级',
  caution: '慎用',
  banned: '禁用',
};

const SLOT_BADGE: Record<SlotCompatibility, string> = {
  'narrow-ok': '窄栏可',
  standard: '常规槽',
  'wide-only': '仅宽幅',
};

const MEDIA_BADGE: Record<'none' | 'optional' | 'required', string | null> = {
  none: null,
  optional: '可选图',
  required: '需真素材',
};

export function formatComponentCatalogLine(entry: SingleSourceCatalogEntry): string {
  const tags: string[] = [TIER_BADGE[entry.tier], SLOT_BADGE[entry.slotCompat]];
  const mediaBadge = MEDIA_BADGE[entry.mediaPolicy];
  if (mediaBadge) tags.push(mediaBadge);
  if (entry.minDurSec !== undefined) {
    tags.push(`≥${entry.minDurSec}s`);
  } else {
    tags.push(`~${entry.defaultDurSec}s`);
  }
  if (entry.inCrossEpisodeCooldown) {
    tags.push('近期高频');
  }
  const dist = entry.distinction ? `（区分：${entry.distinction}）` : '';
  return `- \`${entry.id}\` [${tags.join(' · ')}] — ${entry.indexDesc}${dist}`;
}

export function formatComponentCatalogMarkdown(
  entries: readonly SingleSourceCatalogEntry[],
  options?: {
    title?: string;
    totalCount?: number;
    tierFilter?: CatalogTierFilter;
    includeHeader?: boolean;
  },
): string {
  const lines: string[] = [];
  if (options?.includeHeader !== false) {
    const title = options?.title ?? '单源组件能力目录（Single-Source Catalog）';
    const scopeNote =
      options?.tierFilter === 'core'
        ? `当前视图：频道主力池（招牌 + 常用，共 ${entries.length}/${options.totalCount ?? entries.length} 个）；按需展开全部运行 \`npm run catalog -- --tier all\` 或 \`--category <分类>\`。`
        : `当前视图：共 ${entries.length}${options?.totalCount ? `/${options.totalCount}` : ''} 个组件（按 7 类与频道定级实时派生自 ui-lib 与 channel-profile.json）。`;
    lines.push(`# ${title}`, '', `> ${scopeNote}`, '');
  }

  for (const cat of CATEGORY_ORDER) {
    const group = entries.filter((e) => e.category === cat);
    if (group.length === 0) continue;
    lines.push(`### ${CATEGORY_TITLES[cat]}（${group.length}）`);
    for (const entry of group) {
      lines.push(formatComponentCatalogLine(entry));
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}
