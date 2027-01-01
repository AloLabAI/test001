/**
 * Objective Sensory Episode Brief Generator (clean-room MIT).
 *
 * Unlike the legacy regex/scoring `suggest` heuristic engine, `episode-brief.ts`
 * emits ZERO semantic keyword guesses, ZERO component scores, and ZERO pre-baked
 * per-window layout anchoring. Instead, it provides the AI director with 100%
 * deterministic physical telemetry, real asset inventory, channel identity,
 * single-source core component palette, and a naturally grouped transcript with
 * inline acoustic/jump-cut anchors.
 */
import type {
  AspectRatio,
  ChannelComponentTiers,
  ChannelTasteRule,
  PacingProfile,
  ProjectConfig,
  SpeakerLayoutPreset,
  TranscriptCue,
  TranscriptFile,
  TranscriptJumpCut,
} from '@studio/schema';
import { scanProjectAssets, type ProjectAssetInventory } from './asset-inventory.ts';
import { resolveTranscriptProsody } from './audio-prosody.ts';
import {
  buildComponentCatalogEntries,
  filterComponentCatalog,
  formatComponentCatalogMarkdown,
  type CatalogTierFilter,
  type SingleSourceCatalogEntry,
} from './component-catalog.ts';
import { DEFAULT_STUDIO_ROOT } from './component-registry.ts';

export interface BriefAnnotatedCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
  pace?: 'fast' | 'normal' | 'slow';
  highPeaks: Array<{ atSec: number; dbAboveMedian: number }>;
  pauseAfterSec?: number;
  jumpCuts: TranscriptJumpCut[];
}

export interface BriefNaturalBlock {
  blockId: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  boundaryReason?: 'opening' | 'long-pause' | 'jump-cut' | 'duration-split';
  cues: BriefAnnotatedCue[];
}

export interface EpisodeBrief {
  projectId: string;
  aspectRatio: AspectRatio;
  themeId: string;
  pacingProfile?: PacingProfile;
  durationSec: number;
  speaker: {
    focusX: number;
    focusY: number;
    bias: 'left' | 'center' | 'right';
    safeOverlaySide: 'overlay-right' | 'overlay-left' | 'either';
    faceSafeZone?: ProjectConfig['faceSafeZone'];
    hasMatte: boolean;
    mattePath?: string;
    mascotAsset?: string;
  };
  disabledLayouts: SpeakerLayoutPreset[];
  assets: ProjectAssetInventory;
  prosodySummary?: {
    totalPeaks: number;
    highPeaks: Array<{ atSec: number; dbAboveMedian: number }>;
    longPauseCount: number;
    paceCounts: { fast: number; normal: number; slow: number };
  };
  jumpCuts: {
    total: number;
    highRisk: TranscriptJumpCut[];
    all: TranscriptJumpCut[];
  };
  tasteRules: ChannelTasteRule[];
  crossEpisodeCooldown: string[];
  catalog: {
    totalCount: number;
    tierFilter: CatalogTierFilter;
    activeEntries: SingleSourceCatalogEntry[];
    cautionIds: string[];
    bannedIds: string[];
  };
  blocks: BriefNaturalBlock[];
}

export interface BuildEpisodeBriefOptions {
  projectId: string;
  studioRoot?: string;
  projectDir?: string;
  project?: ProjectConfig | null;
  transcript?: TranscriptFile | null;
  pacingProfile?: PacingProfile;
  assets?: ProjectAssetInventory | null;
  tasteRules?: readonly ChannelTasteRule[];
  componentTiers?: ChannelComponentTiers | null;
  disabledLayouts?: readonly SpeakerLayoutPreset[];
  crossEpisodeCooldown?: readonly string[];
  catalogTier?: CatalogTierFilter;
}

const SPLIT_ACRONYM_RULES: Array<[RegExp, string]> = [
  [/\bA\s+I\b/gi, 'AI'],
  [/\bU\s+I\b/gi, 'UI'],
  [/\bU\s+X\b/gi, 'UX'],
  [/\bC\s+L\s+I\b/gi, 'CLI'],
  [/\bA\s+P\s+I\b/gi, 'API'],
  [/\bS\s+D\s+K\b/gi, 'SDK'],
  [/\bP\s+D\s+F\b/gi, 'PDF'],
  [/\bG\s+P\s+T\b/gi, 'GPT'],
  [/\bM\s+C\s+P\b/gi, 'MCP'],
  [/\bC\s+S\s+S\b/gi, 'CSS'],
  [/\bH\s+T\s+M\s+L\b/gi, 'HTML'],
  [/\bJ\s+S\s+O\s+N\b/gi, 'JSON'],
  [/\bS\s+R\s+T\b/gi, 'SRT'],
  [/\b([AB])\s*-\s*roll\b/gi, '$1-roll'],
  [/\bCan\s+vas\b/gi, 'Canvas'],
  [/\bGit\s+Hub\b/gi, 'GitHub'],
  [/\bChat\s+GPT\b/gi, 'ChatGPT'],
  [/\bOpen\s+AI\b/gi, 'OpenAI'],
  [/\bDeep\s+Seek\b/gi, 'DeepSeek'],
  [/\bType\s+Script\b/gi, 'TypeScript'],
  [/\bJava\s+Script\b/gi, 'JavaScript'],
  [/\bMark\s+down\b/gi, 'Markdown'],
];

/**
 * Rejoins Whisper ASR split-English tokens inside mixed Chinese/English transcripts
 * (e.g. "S kill" -> "Skill", "Can vas" -> "Canvas", "A I" -> "AI", "G itHub" -> "GitHub").
 */
export function normalizeWhisperSplitTokens(text: string): string {
  let out = text;
  for (const [re, replacement] of SPLIT_ACRONYM_RULES) {
    out = out.replace(re, replacement);
  }
  out = out.replace(/(^|[\u4e00-\u9fa5，。！？、：\s])([B-HJ-Z])\s+([a-z]{2,}[A-Za-z]*)\b/g, '$1$2$3');
  return out;
}

function isMajorJumpCut(jc: TranscriptJumpCut): boolean {
  return jc.removedSec >= 1.5 || jc.visualJumpRisk === 'high';
}

function annotateCues(
  cues: readonly TranscriptCue[],
  transcript: TranscriptFile | null | undefined,
  projectDir?: string,
): {
  annotated: BriefAnnotatedCue[];
  prosodySummary?: EpisodeBrief['prosodySummary'];
  allJumpCuts: TranscriptJumpCut[];
} {
  const prosody = resolveTranscriptProsody(projectDir, transcript);
  const allJumpCuts = [...(transcript?.roughCutJumpCuts ?? [])].sort((a, b) => a.atSec - b.atSec);

  const paceByCue = new Map<number, 'fast' | 'normal' | 'slow'>();
  const paceCounts = { fast: 0, normal: 0, slow: 0 };
  if (prosody?.paceProfile) {
    for (const p of prosody.paceProfile) {
      paceByCue.set(p.cueIndex, p.pace);
      paceCounts[p.pace] += 1;
    }
  }

  const highPeaksAll = (prosody?.emphasisPeaks ?? []).filter((p) => p.strength === 'high');
  const pauseBreaks = prosody?.pauseBreaks ?? [];

  const cueCutBoundary = (i: number): number =>
    Math.min(cues[i]!.endSec - 0.05, cues[i + 1]!.startSec - 0.05);

  const annotated: BriefAnnotatedCue[] = cues.map((cue, idx) => {
    const nextStart = idx + 1 < cues.length ? cues[idx + 1]!.startSec : Infinity;

    const cueHighPeaks = highPeaksAll
      .filter((p) => p.atSec >= cue.startSec - 0.08 && p.atSec <= cue.endSec + 0.08)
      .map((p) => ({ atSec: p.atSec, dbAboveMedian: p.dbAboveMedian }));

    const pauseAfter = pauseBreaks.find(
      (pb) => pb.startSec >= cue.endSec - 0.2 && pb.startSec <= Math.min(cue.endSec + 0.45, nextStart + 0.1),
    );
    const pauseAfterSec = pauseAfter && pauseAfter.durationSec >= 0.65 ? pauseAfter.durationSec : undefined;

    // Partition timeline cleanly so boundary jump cuts land on the incoming cue (zero drops, zero duplicates)
    const lower = idx === 0 ? -Infinity : cueCutBoundary(idx - 1);
    const upper = idx + 1 < cues.length ? cueCutBoundary(idx) : Infinity;
    const cueJumpCuts = allJumpCuts.filter((jc) => jc.atSec >= lower && jc.atSec < upper);

    const pace = paceByCue.get(cue.index);

    return {
      index: cue.index,
      startSec: cue.startSec,
      endSec: cue.endSec,
      text: normalizeWhisperSplitTokens(cue.text.trim()),
      ...(pace ? { pace } : {}),
      highPeaks: cueHighPeaks,
      ...(pauseAfterSec !== undefined ? { pauseAfterSec } : {}),
      jumpCuts: cueJumpCuts,
    };
  });

  const prosodySummary = prosody
    ? {
        totalPeaks: prosody.emphasisPeaks.length,
        highPeaks: highPeaksAll.map((p) => ({ atSec: p.atSec, dbAboveMedian: p.dbAboveMedian })),
        longPauseCount: pauseBreaks.filter((pb) => pb.durationSec >= 0.65).length,
        paceCounts,
      }
    : undefined;

  return { annotated, prosodySummary, allJumpCuts };
}

function groupCuesIntoNaturalBlocks(cues: readonly BriefAnnotatedCue[]): BriefNaturalBlock[] {
  if (cues.length === 0) return [];
  const blocks: BriefNaturalBlock[] = [];
  let current: BriefAnnotatedCue[] = [];
  let nextBoundaryReason: BriefNaturalBlock['boundaryReason'] = 'opening';

  const flush = () => {
    if (current.length === 0) return;
    const first = current[0]!;
    const last = current[current.length - 1]!;
    const idx = blocks.length + 1;
    blocks.push({
      blockId: `B${String(idx).padStart(2, '0')}`,
      startSec: Number(first.startSec.toFixed(2)),
      endSec: Number(last.endSec.toFixed(2)),
      durationSec: Number(Math.max(0.1, last.endSec - first.startSec).toFixed(2)),
      boundaryReason: nextBoundaryReason,
      cues: current,
    });
    current = [];
  };

  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!;
    if (current.length > 0) {
      const prev = current[current.length - 1]!;
      const hasEntranceMajorJump = cue.jumpCuts.some(
        (jc) => isMajorJumpCut(jc) && jc.atSec <= cue.startSec + 0.35,
      );
      const blockSpan = prev.endSec - current[0]!.startSec;
      if (prev.pauseAfterSec !== undefined && prev.pauseAfterSec >= 0.65) {
        flush();
        nextBoundaryReason = 'long-pause';
      } else if (hasEntranceMajorJump) {
        flush();
        nextBoundaryReason = 'jump-cut';
      } else if (blockSpan >= 12.0 && current.length >= 2) {
        flush();
        nextBoundaryReason = 'duration-split';
      }
    }
    current.push(cue);
  }
  flush();

  return blocks;
}

/**
 * Builds an objective, anchoring-free episode brief combining physical telemetry,
 * real asset inventory, channel identity, single-source component palette, and
 * naturally segmented transcript cues.
 */
export function buildEpisodeBrief(options: BuildEpisodeBriefOptions): EpisodeBrief {
  const studioRoot = options.studioRoot ?? DEFAULT_STUDIO_ROOT;
  const project = options.project ?? null;
  const transcript = options.transcript ?? null;
  const assets = options.assets ?? scanProjectAssets(options.projectDir, project);
  const disabledLayouts = [...(options.disabledLayouts ?? [])];
  const tasteRules = [...(options.tasteRules ?? [])];
  const crossEpisodeCooldown = [...(options.crossEpisodeCooldown ?? [])];

  const fx = project?.speakerFocus?.x ?? 0.5;
  const fy = project?.speakerFocus?.y ?? 0.35;
  const bias: 'left' | 'center' | 'right' = fx >= 0.56 ? 'right' : fx <= 0.44 ? 'left' : 'center';
  const safeOverlaySide: 'overlay-right' | 'overlay-left' | 'either' =
    bias === 'right' ? 'overlay-left' : bias === 'left' ? 'overlay-right' : 'either';

  const allCatalog = buildComponentCatalogEntries({
    studioRoot,
    componentTiers: options.componentTiers,
    crossEpisodeCooldown,
  });
  const requestedTier: CatalogTierFilter = options.catalogTier ?? 'core';
  let activeEntries = filterComponentCatalog(allCatalog, { tier: requestedTier });
  let effectiveTier: CatalogTierFilter = requestedTier;
  if (requestedTier === 'core' && activeEntries.length === 0) {
    effectiveTier = 'all';
    activeEntries = filterComponentCatalog(allCatalog, { tier: 'all' });
  }

  const cautionIds = allCatalog.filter((e) => e.tier === 'caution').map((e) => e.id);
  const bannedIds = allCatalog.filter((e) => e.tier === 'banned').map((e) => e.id);

  const cues = transcript?.cues ?? [];
  const { annotated, prosodySummary, allJumpCuts } = annotateCues(cues, transcript, options.projectDir);
  const blocks = groupCuesIntoNaturalBlocks(annotated);

  const durationSec =
    project?.durationSec ??
    (cues.length > 0 ? cues[cues.length - 1]!.endSec : 0);

  return {
    projectId: options.projectId,
    aspectRatio: project?.aspectRatio ?? '16:9',
    themeId: project?.themeId ?? 'matte-charcoal',
    ...(options.pacingProfile ? { pacingProfile: options.pacingProfile } : {}),
    durationSec: Number(durationSec.toFixed(2)),
    speaker: {
      focusX: fx,
      focusY: fy,
      bias,
      safeOverlaySide,
      ...(project?.faceSafeZone ? { faceSafeZone: project.faceSafeZone } : {}),
      hasMatte: Boolean(project?.aRollMattePath),
      ...(project?.aRollMattePath ? { mattePath: project.aRollMattePath } : {}),
      ...(project?.mascotAsset ? { mascotAsset: project.mascotAsset } : {}),
    },
    disabledLayouts,
    assets,
    ...(prosodySummary ? { prosodySummary } : {}),
    jumpCuts: {
      total: allJumpCuts.length,
      highRisk: allJumpCuts.filter(isMajorJumpCut),
      all: allJumpCuts,
    },
    tasteRules,
    crossEpisodeCooldown,
    catalog: {
      totalCount: allCatalog.filter((e) => e.tier !== 'banned').length,
      tierFilter: effectiveTier,
      activeEntries,
      cautionIds,
      bannedIds,
    },
    blocks,
  };
}

function fmtSec(sec: number): string {
  return `${sec.toFixed(1)}s`;
}

const BOUNDARY_LABELS: Record<NonNullable<BriefNaturalBlock['boundaryReason']>, string> = {
  opening: '开篇',
  'long-pause': '长气口切分',
  'jump-cut': '物理跳切边界',
  'duration-split': '自然意群续段',
};

/**
 * Renders the objective `EpisodeBrief` into a crisp, anchoring-free Markdown brief
 * (`projects/<id>/director-brief.md`) designed for top-down AI directing.
 */
export function formatEpisodeBriefMarkdown(brief: EpisodeBrief): string {
  const lines: string[] = [
    `# AI 导演客观传感通告单 · \`${brief.projectId}\``,
    '',
    '> **4 步自顶向下导演流**：① 通读下方完整讲稿与物理锚点，先在 `storyboard.json` 顶层填写轻量 `directorPlan`（留白呼吸策略 `breatherStrategy` + 真素材计划 `evidenceNotes` + 1–2 处高光长镜 `highlightSpans` + 锁定本期 6–10 个核心组件 `visualPalette`）；② 结合 `channel-style-guide.md` 与 `director-playbook.md`（R0–R6 构图配方 + 12 类修辞视听语法）直接规划逐镜；③ 运行 `npm run inspect -- <已选组件...> --compact` 查精确 props 并列出 `requiredUserInputs`；④ 运行 `npm run validate -- ' + brief.projectId + '` 过确定性护栏并生成 `storyboard.md` 进入 🛑 门禁 1。',
    '',
    '## 一、物理机位、素材与声学传感基线',
    '',
  ];

  const biasText =
    brief.speaker.bias === 'right'
      ? '人物偏右 → 全屏轻叠层优先 `overlay-left`，分屏/融底优先 `side-feather-right` / `split-secondary`'
      : brief.speaker.bias === 'left'
        ? '人物偏左 → 全屏轻叠层优先 `overlay-right`，分屏/融底优先 `side-feather-left` / `split-primary`'
        : '人物居中 → 侧栏叠层优先配 `push-pan-left`/`right` 零黑边腾出负空间';

  const pacingNote = brief.pacingProfile ? ` · 节奏 \`${brief.pacingProfile}\`` : '';
  lines.push(
    `- **画面与机位**：\`${brief.aspectRatio}\` · 皮肤 \`${brief.themeId}\`${pacingNote} · 时长 **${brief.durationSec.toFixed(1)}s** · \`speakerFocus={x:${brief.speaker.focusX.toFixed(2)}, y:${brief.speaker.focusY.toFixed(2)}}\`（${biasText}）`,
  );
  if (brief.speaker.faceSafeZone) {
    const fz = brief.speaker.faceSafeZone;
    const toPct = (v: number) => `${(v <= 1 ? v * 100 : v).toFixed(0)}%`;
    lines.push(
      `- **人脸安全区**：\`x:${toPct(fz.x)} y:${toPct(fz.y)} w:${toPct(fz.w)} h:${toPct(fz.h)}\`（严禁全屏叠层压入该框）`,
    );
  }
  if (brief.speaker.hasMatte && brief.speaker.mattePath) {
    lines.push(`- **2.5D 抠像通道**：\`${brief.speaker.mattePath}\`（支持 \`behind-speaker\` 景深大字）`);
  }
  if (brief.speaker.mascotAsset) {
    lines.push(`- **频道吉祥物**：\`${brief.speaker.mascotAsset}\``);
  }
  if (brief.disabledLayouts.length > 0) {
    lines.push(
      `- **当前禁用站位（严禁选用）**：${brief.disabledLayouts.map((l) => `\`${l}\``).join('、')}`,
    );
  }

  // Real visual assets (Evidence-First)
  const { assets } = brief;
  if (assets.totalVisualAssets > 0) {
    const assetParts: string[] = [];
    if (assets.images.length > 0) {
      assetParts.push(
        `图片 ${assets.images.length} 张（横 ${assets.landscapeImages.length} / 竖 ${assets.portraitImages.length}：${assets.images.slice(0, 6).map((f) => `\`${f.relPath}\``).join('、')}${assets.images.length > 6 ? '…' : ''}）`,
      );
    }
    if (assets.videos.length > 0) {
      assetParts.push(
        `视频 ${assets.videos.length} 段（${assets.videos.slice(0, 4).map((f) => `\`${f.relPath}\``).join('、')}${assets.videos.length > 4 ? '…' : ''}）`,
      );
    }
    if (assets.webCaptures.length > 0) {
      assetParts.push(
        `已抓网页 ${assets.webCaptures.length} 份（${assets.webCaptures.map((c) => `\`${c.relPath}\`(${c.stopCount ?? 0}测点)`).join('、')}）`,
      );
    }
    if (assets.hasLogosOrIcons) {
      assetParts.push('含品牌 Logo/图标');
    }
    lines.push(`- **实有证据素材（证据优先）**：${assetParts.join('；')}`);
  } else {
    lines.push(
      '- **实有证据素材**：本地 `assets/` 暂无图片/录屏；若口播明确提及真实网页/界面/报表，规划阶段优先用 `media-stage` 并在 `requiredUserInputs` 标注补图或 `npm run capture-page` 采集。',
    );
  }

  // Prosody summary
  if (brief.prosodySummary) {
    const ps = brief.prosodySummary;
    const highList = ps.highPeaks
      .slice(0, 8)
      .map((p) => `@${p.atSec.toFixed(1)}s(+${p.dbAboveMedian.toFixed(1)}dB)`)
      .join('、');
    lines.push(
      `- **声学韵律探针**：重音峰 ${ps.totalPeaks} 处（高强 ${ps.highPeaks.length} 处${highList ? `：${highList}` : ''} → 适合 \`punch-in\`+\`snapToBeat\`）；长气口 ${ps.longPauseCount} 处（≥0.65s → 天然切镜/换站位点）；语速分布 快${ps.paceCounts.fast}/常${ps.paceCounts.normal}/慢${ps.paceCounts.slow}`,
    );
  }

  // Rough-cut jump cuts
  if (brief.jumpCuts.total > 0) {
    const hr = brief.jumpCuts.highRisk;
    const hrList = hr
      .slice(0, 8)
      .map((j) => `@${j.atSec.toFixed(1)}s(-${j.removedSec.toFixed(1)}s)`)
      .join('、');
    lines.push(
      `- **粗剪物理跳切图谱**：共 ${brief.jumpCuts.total} 处（**高风险 ${hr.length} 处**${hrList ? `：${hrList}` : ''} → 严禁全屏平滑运镜跨过，须切镜换站位 / \`punch-in\` / B-roll 遮蔽）`,
    );
  }
  lines.push('');

  // Section 2: Channel taste rules & cross-episode memory
  lines.push('## 二、频道审美决定表与跨期记忆', '');
  if (brief.tasteRules.length > 0) {
    for (const rule of brief.tasteRules) {
      lines.push(`- [\`${rule.category}\`] ${rule.rule}`);
    }
  } else {
    lines.push('- 暂无额外频道自定义规则，遵循 `channel-style-guide.md` 视觉 DNA。');
  }
  if (brief.crossEpisodeCooldown.length > 0) {
    lines.push(
      `- **跨期近期高频（非招牌尽量轮换）**：${brief.crossEpisodeCooldown.map((id) => `\`${id}\``).join('、')}`,
    );
  }
  lines.push('');

  // Section 3: Single-source core component palette
  lines.push(
    `## 三、频道主力组件菜单（单源实时派生 · ${brief.catalog.activeEntries.length}/${brief.catalog.totalCount} 个）`,
    '',
    '> 建议本期优先从中锁定 **6–10 个组件**写入 `directorPlan.visualPalette`，保持全片视觉家族统一；需要小众特化组件时运行 `npm run catalog -- --tier all` 或 `--category <分类>` / `--slot narrow` 按需查全库，切勿无理由堆砌 15+ 种不同组件。',
    '',
    formatComponentCatalogMarkdown(brief.catalog.activeEntries, {
      includeHeader: false,
      totalCount: brief.catalog.totalCount,
      tierFilter: brief.catalog.tierFilter,
    }).trimEnd(),
    '',
  );

  if (brief.catalog.cautionIds.length > 0) {
    lines.push(
      `- **慎用组件（启用须在 \`motionRationale\` 写「慎用理由：…」）**：${brief.catalog.cautionIds.map((id) => `\`${id}\``).join('、')}`,
    );
  }
  if (brief.catalog.bannedIds.length > 0) {
    lines.push(
      `- **禁用组件（\`validate\` 硬拦截）**：${brief.catalog.bannedIds.map((id) => `\`${id}\``).join('、')}`,
    );
  }
  lines.push('');

  // Section 4: Anchor-annotated natural transcript
  lines.push(
    '## 四、带物理锚点的完整讲稿（按自然气口与跳切分段）',
    '',
    '> 以下只标出客观物理锚点（`✂️跳切`、`🎙️高重音峰`、`⏸️长气口`、`⚡快/🐢慢语速`），**不预设组件与站位**，请先通读全稿设计整体节奏波浪与留白呼吸（建议 25%–40% 为纯人像呼吸或极轻负空间短语），再自顶向下切分镜头。',
    '',
  );

  for (const block of brief.blocks) {
    const boundaryTag = block.boundaryReason ? ` · ${BOUNDARY_LABELS[block.boundaryReason]}` : '';
    lines.push(
      `### ${block.blockId} [${fmtSec(block.startSec)}–${fmtSec(block.endSec)}]（${block.durationSec.toFixed(1)}s${boundaryTag}）`,
    );
    for (const cue of block.cues) {
      const tags: string[] = [];
      for (const jc of cue.jumpCuts) {
        const riskLabel = isMajorJumpCut(jc) ? '高风险跳切·必遮蔽' : '轻跳切';
        tags.push(`✂️${riskLabel} @${jc.atSec.toFixed(1)}s(-${jc.removedSec.toFixed(1)}s)`);
      }
      for (const pk of cue.highPeaks) {
        tags.push(`🎙️重音 @${pk.atSec.toFixed(1)}s(+${pk.dbAboveMedian.toFixed(1)}dB)`);
      }
      if (cue.pace === 'fast') tags.push('⚡快语速');
      else if (cue.pace === 'slow') tags.push('🐢慢语速');
      if (cue.pauseAfterSec !== undefined) {
        tags.push(`⏸️气口 ${cue.pauseAfterSec.toFixed(2)}s`);
      }
      const markerSuffix = tags.length > 0 ? `  **〔${tags.join(' | ')}〕**` : '';
      lines.push(`- \`[${fmtSec(cue.startSec)}–${fmtSec(cue.endSec)}]\` ${cue.text}${markerSuffix}`);
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}
