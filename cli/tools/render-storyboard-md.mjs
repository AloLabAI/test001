#!/usr/bin/env node
/**
 * Stage 2 helper: Converts projects/<id>/storyboard.json into a clean,
 * human-reviewable storyboard.md with editorial pacing diagnostics and a
 * consolidated "User Input Checklist" (Gate 1).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StoryboardSchema } from '../../packages/schema/src/index.ts';
import { auditMediaFrameMaxPush } from '../../packages/compiler/src/image-probe.ts';
import { loadChannelProfile } from '../../packages/compiler/src/channel-brain.ts';

const RECIPE_NAMES = {
  'pure-speaker': 'R0 纯人像呼吸',
  'hero-type': 'R1 巨字宣言',
  'speaker-sidebar': 'R2 真人侧栏',
  'text-window': 'R3 左文右窗',
  'tutorial-console': 'R4 教程控制台',
  triptych: 'R5 三联',
  'chapter-page': 'R6 章节页',
};

const STUDIO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const projectDir = process.argv[2];
if (!projectDir) {
  console.error('用法: render-storyboard-md.mjs <projectDir>');
  process.exit(1);
}

const sbPath = path.join(projectDir, 'storyboard.json');
if (!fs.existsSync(sbPath)) {
  console.error(`找不到分镜文件：${sbPath}`);
  process.exit(1);
}

const sb = StoryboardSchema.parse(JSON.parse(fs.readFileSync(sbPath, 'utf8')));
const projectJsonPath = path.join(projectDir, 'project.json');
let projectThemeId = 'light';
if (fs.existsSync(projectJsonPath)) {
  try {
    const pj = JSON.parse(fs.readFileSync(projectJsonPath, 'utf8'));
    if (typeof pj?.themeId === 'string' && pj.themeId.trim()) {
      projectThemeId = pj.themeId.trim();
    }
  } catch {
    // ignore malformed project.json when rendering markdown preview
  }
}
const resolvedThemeId = sb.themeId ?? projectThemeId;

let termConfirmations = [];
let transcriptCues = [];
const transcriptJsonPath = path.join(projectDir, 'transcript.json');
if (fs.existsSync(transcriptJsonPath)) {
  try {
    const tr = JSON.parse(fs.readFileSync(transcriptJsonPath, 'utf8'));
    if (Array.isArray(tr?.termConfirmations)) {
      termConfirmations = tr.termConfirmations;
    }
    if (Array.isArray(tr?.cues)) {
      transcriptCues = tr.cues;
    }
  } catch {
    // ignore malformed transcript.json
  }
}

function resolveSegmentExcerpt(seg) {
  if (typeof seg.transcriptExcerpt === 'string' && seg.transcriptExcerpt.trim()) {
    return seg.transcriptExcerpt.trim();
  }
  const matched = transcriptCues
    .filter((c) => Number(c.endSec) > seg.startSec + 0.05 && Number(c.startSec) < seg.endSec - 0.05)
    .map((c) => String(c.text || '').trim())
    .filter(Boolean);
  if (matched.length === 0) return seg.visualSubject || '—';
  const joined = matched.join(' ');
  return joined.length > 52 ? `${joined.slice(0, 50)}…` : joined;
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${s}`;
}

function escapeCell(text) {
  return String(text ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, '<br>');
}

// Collect all active B-roll spans
const activeSpans = [];
for (const seg of sb.segments) {
  if (seg.bRoll.mode !== 'none') {
    activeSpans.push({
      ownerId: seg.id,
      componentId: seg.bRoll.componentId || seg.bRoll.mode,
      startSec: seg.startSec,
      endSec: Math.min(sb.durationSec, seg.endSec),
    });
  }
}

function findOwnerSpan(seg) {
  return activeSpans.find(
    (sp) => sp.ownerId !== seg.id && sp.startSec < seg.startSec && sp.endSec >= seg.endSec - 0.05,
  );
}

function uncoveredDuration(seg) {
  const segStart = seg.startSec;
  const segEnd = seg.endSec;
  const overlaps = activeSpans
    .filter((sp) => sp.ownerId !== seg.id && sp.endSec > segStart && sp.startSec < segEnd)
    .map((sp) => [Math.max(segStart, sp.startSec), Math.min(segEnd, sp.endSec)])
    .sort((a, b) => a[0] - b[0]);

  let covered = 0;
  let curStart = -1;
  let curEnd = -1;
  for (const [s, e] of overlaps) {
    if (s > curEnd) {
      if (curEnd > curStart) covered += curEnd - curStart;
      curStart = s;
      curEnd = e;
    } else if (e > curEnd) {
      curEnd = e;
    }
  }
  if (curEnd > curStart) covered += curEnd - curStart;
  return Math.max(0, segEnd - segStart - covered);
}

// Compute pro-director pacing & craft diagnostics
const totalSegs = sb.segments.length;
const avgDur = sb.durationSec / Math.max(1, totalSegs);
let pureARollSec = 0;
const warnings = [];

const channelProfile = loadChannelProfile(STUDIO_ROOT);
const disabledLayouts = channelProfile.disabledLayouts ?? [];
const disabledLayoutSet = new Set(disabledLayouts);

for (let i = 0; i < sb.segments.length; i += 1) {
  const seg = sb.segments[i];
  const prevSeg = i > 0 ? sb.segments[i - 1] : null;
  const dur = seg.endSec - seg.startSec;

  if (disabledLayoutSet.has(seg.speakerLayout)) {
    warnings.push(
      `⛔ ${seg.id} 使用了当前已禁用的站位 \`${seg.speakerLayout}\`（校验与编译将直接拦截；请改用启用站位，或执行 \`npm run studio -- layouts enable ${seg.speakerLayout}\` 恢复）`,
    );
  }

  if (seg.bRoll.mode === 'none' && !(Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0)) {
    const bareDur = uncoveredDuration(seg);
    pureARollSec += bareDur;
    if (bareDur > 6.0) {
      warnings.push(
        `⚠️ ${seg.id} 纯人像无动效时长 ${bareDur.toFixed(1)}s (>6s)，容易显得单调，建议加侧边负空间叠层、分屏或切 full-punch-in / cameraBeats[]`,
      );
    }
  } else {
    const minFlashSec = sb.pacingProfile === 'fast-tech' ? 0.9 : 1.2;
    if (dur < minFlashSec) {
      warnings.push(`⚠️ ${seg.id} 动效停留仅 ${dur.toFixed(1)}s (<${minFlashSec}s)，容易闪现看不清`);
    }
    const spanDur = dur;
    if (!Array.isArray(seg.bRoll.sequence) && typeof seg.bRoll.durSec === 'number' && spanDur - seg.bRoll.durSec > 1.2) {
      warnings.push(
        `⚠️ ${seg.id} 动效时长 (${seg.bRoll.durSec.toFixed(1)}s) 短于片段跨度 (${spanDur.toFixed(1)}s)，播完后将静止 ${(spanDur - seg.bRoll.durSec).toFixed(1)}s，建议拉齐 durSec 或改用 sequence[] 多幕推进`,
      );
    }
    if (seg.bRoll.enterEffect === 'fade' || seg.bRoll.exitEffect === 'fade') {
      warnings.push(
        `⚠️ ${seg.id} 使用了通用淡入/淡出 (fade)，易显廉价 AI 感；建议改为物理方向出入场 (push-from-left/right, drop-from-top, slide-left/right-in/out, wipe-up, curtain-up)`,
      );
    }
    if (seg.bRoll.mode === 'library' && seg.bRoll.componentId === 'lower-third' && dur > 4.0) {
      warnings.push(
        `⚠️ ${seg.id} 仅用角落 lower-third 撑满 ${dur.toFixed(1)}s，视觉体量偏弱；若为主角/核心产品揭晓，请升级为主舞台分屏或拆成多节拍推进`,
      );
    }
  }

  if (prevSeg) {
    if (
      prevSeg.speakerLayout === 'cutaway-full-broll' &&
      seg.speakerLayout !== 'cutaway-full-broll' &&
      seg.transitionIn === 'cross-dissolve'
    ) {
      warnings.push(
        `⚠️ ${prevSeg.id} -> ${seg.id} 全屏片头切回真人时使用了 cross-dissolve，易出现网格未淡完与人物先淡入穿帮；推荐改为 chapter-wipe + 前镜 exitEffect: "curtain-up"`,
      );
    }
    if (
      prevSeg.speakerLayout !== seg.speakerLayout &&
      prevSeg.speakerLayout !== 'cutaway-full-broll' &&
      seg.speakerLayout !== 'cutaway-full-broll' &&
      seg.transitionIn === 'hard-cut'
    ) {
      warnings.push(
        `⚠️ ${prevSeg.id} (${prevSeg.speakerLayout}) -> ${seg.id} (${seg.speakerLayout}) 站位变化使用了 hard-cut（易显 PPT 硬切），推荐改为 reframe-slide`,
      );
    }
  }
}

const pureRatioPct = Math.round((pureARollSec / Math.max(0.001, sb.durationSec)) * 100);
const visualCoveragePct = Math.max(0, 100 - pureRatioPct);
if (pureRatioPct > 45) {
  warnings.push(
    `⚠️ 纯人像无动效占比偏高（${pureRatioPct}%，科技/干货口播建议动效覆盖率 75%–95%），可为全屏段补充负空间叠层或增强节拍推进`,
  );
}

for (const pushWarn of auditMediaFrameMaxPush(projectDir, sb)) {
  warnings.push(pushWarn.message);
}

// Aggregate all missing user inputs
const missingRows = [];
for (const seg of sb.segments) {
  for (const item of seg.requiredUserInputs) {
    missingRows.push({
      segId: seg.id,
      time: `${fmtTime(seg.startSec)}–${fmtTime(seg.endSec)}`,
      ...item,
    });
  }
}

const lines = [];
lines.push(`# 分镜审核表 · ${sb.title}`);
lines.push('');
lines.push('> **🛑 审核门禁 1**：请审阅以下分镜方案与待补充信息清单；确认通过（或给出修改意见）后，AI 才会开始制作动效并启动浏览器预览。');
lines.push('');
const tasteRules = channelProfile.tasteRules ?? [];
if (tasteRules.length > 0 || disabledLayouts.length > 0) {
  lines.push('## 0. 生效频道审美规则与站位开关');
  lines.push('');
  if (disabledLayouts.length > 0) {
    lines.push(
      `- [\`layout\`] **当前禁用站位（严禁使用，可随时在 \`channel-profile.json\` 恢复）**：${disabledLayouts.map((id) => `\`${id}\``).join('、')}`,
    );
  }
  for (const r of tasteRules) {
    lines.push(`- [\`${r.category}\`] ${escapeCell(r.rule)} (${r.date})`);
  }
  lines.push('');
}
lines.push('## 1. 全局参数与节奏体检');
lines.push('');
lines.push(`| 项目 ID | 画幅 | 总时长 | 全局皮肤 | 镜头数 | 平均镜头时长 | 视觉动效覆盖率 | 审核状态 |`);
lines.push(`| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |`);
lines.push(
  `| \`${sb.projectId}\` | \`${sb.aspectRatio}\` | ${sb.durationSec.toFixed(1)}s | \`${resolvedThemeId}\`${sb.subtitleStyle ? ` (${sb.subtitleStyle})` : ''} | ${totalSegs} | ${avgDur.toFixed(1)}s | ${visualCoveragePct}% (纯人像 ${pureRatioPct}%) | ${sb.approvedByUser ? '✅ 已批准' : '⏳ 待审核'} |`,
);
lines.push('');
if (sb.motif || sb.pacingProfile) {
  const metaParts = [];
  if (sb.pacingProfile) metaParts.push(`节奏档位：\`${sb.pacingProfile}\``);
  if (sb.motif) {
    metaParts.push(`全片贯穿母题：**${escapeCell(sb.motif.label)}**（${sb.motif.items.map((x) => `\`${escapeCell(x)}\``).join(' · ')}）`);
  }
  lines.push(`> ${metaParts.join(' ｜ ')}`);
  lines.push('');
}

if (sb.directorPlan) {
  lines.push('### 导演顶层编排蓝图（`directorPlan`）');
  lines.push('');
  if (Array.isArray(sb.directorPlan.visualPalette) && sb.directorPlan.visualPalette.length > 0) {
    lines.push(
      `- **锁定视觉语汇包（${sb.directorPlan.visualPalette.length} 个）**：${sb.directorPlan.visualPalette.map((id) => `\`${escapeCell(id)}\``).join(' · ')}`,
    );
  }
  if (sb.directorPlan.breatherStrategy) {
    lines.push(`- **留白与呼吸策略**：${escapeCell(sb.directorPlan.breatherStrategy)}`);
  }
  if (Array.isArray(sb.directorPlan.highlightSpans) && sb.directorPlan.highlightSpans.length > 0) {
    lines.push(
      `- **全片高光段**：${sb.directorPlan.highlightSpans.map((s) => escapeCell(s)).join(' ｜ ')}`,
    );
  }
  if (sb.directorPlan.evidenceNotes) {
    lines.push(`- **真素材/实证规划**：${escapeCell(sb.directorPlan.evidenceNotes)}`);
  }
  lines.push('');
}

if (warnings.length > 0) {
  lines.push('**自动节奏体检提示：**');
  for (const w of warnings) {
    lines.push(`- ${w}`);
  }
  lines.push('');
}

// Continuous spatial stage summary (Gate 1 explicit check against monotonous library-only plans)
const bentoSegs = sb.segments.filter((s) => s.bRoll.componentId === 'media-live-bento');
const sharedSegs = sb.segments.filter((s) => Boolean(s.bRoll.sharedTransition));
lines.push('### 连续空间与多视窗规划');
lines.push('');
if (bentoSegs.length === 0 && sharedSegs.length === 0) {
  if (sb.durationSec > 20) {
    lines.push('> ℹ️ 当前分镜未启用多视窗（`media-live-bento`）或跨镜共享转场（`sharedTransition`）。');
  } else {
    lines.push('> 当前为轻量短片，未启用多视窗或跨镜变形转场。');
  }
} else {
  if (bentoSegs.length > 0) {
    lines.push(`- **活体多视窗 (\`media-live-bento\`)**：${bentoSegs.map((s) => `\`${s.id}\``).join('、')}`);
  }
  if (sharedSegs.length > 0) {
    lines.push(`- **跨镜变形衔接 (\`sharedTransition\`)**：${sharedSegs.map((s) => `\`${s.id}\` (${s.bRoll.sharedTransition.mode || 'dock'})`).join('、')}`);
  }
}
lines.push('');

lines.push('## 2. 待你补充的信息与素材清单（请优先确认）');
lines.push('');
if (missingRows.length === 0 && termConfirmations.length === 0) {
  lines.push('✅ 当前分镜无需额外外部素材或补充信息，确认分镜后即可直接制作动效。');
} else {
  if (missingRows.length > 0) {
    lines.push('| 镜头 | 时间段 | 缺失项 | 类型 | 需要补充什么 | 建议格式 | 跳过时的默认降级方案 | 当前状态 |');
    lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
    for (const row of missingRows) {
      lines.push(
        `| \`${row.segId}\` | ${row.time} | \`${escapeCell(row.field)}\` | \`${row.kind}\` | ${escapeCell(row.prompt)} | ${escapeCell(row.suggestedFormat || '-')} | ${escapeCell(row.fallbackIfSkipped)} | ${row.resolvedValue ? '✅ 已提供' : '⬜ 待补充'} |`,
      );
    }
  }
  if (termConfirmations.length > 0) {
    if (missingRows.length > 0) lines.push('');
    lines.push('### 待确认字幕专有名词（只改字不改时间轴，未自动改写）');
    lines.push('');
    lines.push('| 字幕序号 | 时间点 | 原文上下文 | 疑似误识别 | 建议改写 | 说明 |');
    lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
    for (const item of termConfirmations) {
      lines.push(
        `| #${item.cueIndex} | ${fmtTime(item.startSec)} | ${escapeCell(item.context)} | \`${escapeCell(item.matched)}\` | \`${escapeCell(item.suggested)}\` | ${escapeCell(item.reason || '-')} |`,
      );
    }
  }
}
lines.push('');

lines.push('## 3. 逐镜头分镜表');
lines.push('');
lines.push('| 镜头 | 时间段 | 口播摘录 | 画面主体 | 配方 | 人物站位 & 选取理由 | 运镜 / 转场 | 组件与动效方案 & 合理性说明 |');
lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |');

for (const seg of sb.segments) {
  let brollLabel;
  if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
    const seqParts = seg.bRoll.sequence.map((act, idx) => {
      const cid = act.componentId;
      const st = act.sharedTransition ? `→[${act.sharedTransition.mode}]` : '';
      return `#${idx + 1} \`${cid}\`(+${act.startOffsetSec.toFixed(1)}s)${st}`;
    });
    brollLabel = `**镜内主队列** ${seqParts.join(' ')}`;
  } else if (seg.bRoll.mode === 'none') {
    brollLabel = '**无 B-roll（纯人像留白）**';
  } else if (seg.bRoll.mode === 'custom') {
    brollLabel = `**AI 自绘** \`${seg.bRoll.componentId || 'custom'}\``;
  } else {
    brollLabel = `**组件库复用** \`${seg.bRoll.componentId}\`${seg.bRoll.variant ? ` (${seg.bRoll.variant})` : ''}`;
  }

  const metaBadges = [];
  if (seg.chapter) metaBadges.push(`章节: \`${escapeCell(seg.chapter)}\``);
  if (seg.themeOverride) metaBadges.push(`极性/皮肤: \`${seg.themeOverride}\``);
  if (seg.accentOverride) metaBadges.push(`色标: \`${seg.accentOverride}\``);
  if (seg.backdropMedia) metaBadges.push(`底床: \`${escapeCell(path.basename(seg.backdropMedia.src))}\``);
  if (seg.sectionHeader) {
    metaBadges.push(`路标: \`${escapeCell((seg.sectionHeader.index ? seg.sectionHeader.index + ' ' : '') + seg.sectionHeader.title)}\``);
  }
  if (seg.subTabs) {
    const activeTab = seg.subTabs.items[seg.subTabs.activeIndex] ?? '';
    metaBadges.push(`子Tab: \`${escapeCell(activeTab)}\``);
  }
  if (Array.isArray(seg.cameraBeats) && seg.cameraBeats.length > 0) {
    metaBadges.push(`镜内推拉: ${seg.cameraBeats.map((b) => `+${b.atSec.toFixed(1)}s ${b.move}`).join(' → ')}`);
  }
  if (seg.bRoll.mode !== 'none' || (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0)) {
    if (seg.bRoll.slotPlacement) metaBadges.push(`槽位: \`${seg.bRoll.slotPlacement}\``);
    if (seg.bRoll.sharedTransition) {
      metaBadges.push(`卡槽编排: \`${seg.bRoll.sharedTransition.mode || 'dock'}\``);
    }
    if (seg.bRoll.enterEffect || seg.bRoll.exitEffect) {
      metaBadges.push(`出入场: \`${seg.bRoll.enterEffect ?? 'auto'}\` → \`${seg.bRoll.exitEffect ?? 'auto'}\``);
    }
    if (Array.isArray(seg.bRoll.beats) && seg.bRoll.beats.length > 0) {
      const beatSummary = seg.bRoll.beats
        .map((b) => `+${b.atSec.toFixed(1)}s ${escapeCell(b.label)}`)
        .join(' → ');
      metaBadges.push(`演进节拍: ${beatSummary}`);
    }
    if (seg.bRoll.annotations) {
      const annParts = [];
      if (seg.bRoll.annotations.cursor) annParts.push('光标');
      if (seg.bRoll.annotations.callouts?.length) annParts.push(`便签/弯箭×${seg.bRoll.annotations.callouts.length}`);
      if (annParts.length > 0) metaBadges.push(`镜级标注: ${annParts.join('+')}`);
    }
  }
  const metaLine = metaBadges.length > 0 ? `<br>${metaBadges.join(' · ')}` : '';

  const overlayLabels = [];
  if (Array.isArray(seg.bRoll.overlays)) {
    for (const ov of seg.bRoll.overlays) {
      const slotHint = ov.slotPlacement ? ` @${ov.slotPlacement}` : '';
      const shHint = ov.sharedTransition ? ` →[${ov.sharedTransition.mode}]` : '';
      overlayLabels.push(`<br>+ 叠层 \`${ov.componentId}\`${slotHint}${shHint}`);
    }
  }
  const secLabel = overlayLabels.join('');

  lines.push(
    `| \`${seg.id}\` | ${fmtTime(seg.startSec)}–${fmtTime(seg.endSec)} | ${escapeCell(resolveSegmentExcerpt(seg))} | ${escapeCell(seg.visualSubject)} | ${seg.recipe ? `${RECIPE_NAMES[seg.recipe] ?? seg.recipe}` : '—'} | \`${seg.speakerLayout}\`<br>${escapeCell(seg.layoutRationale)} | \`${seg.cameraMove}\` / \`${seg.transitionIn}\` | ${brollLabel}${metaLine}${secLabel}<br>${escapeCell(seg.bRoll.motionRationale)} |`,
  );
}
lines.push('');

lines.push('## 4. AI 导演整体优化建议');
lines.push('');
for (const note of sb.directorNotes) {
  lines.push(`- ${note}`);
}
lines.push('');

const outPath = path.join(projectDir, 'storyboard.md');
fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
console.log(`✓ 已生成分镜审阅表：${outPath}（共 ${totalSegs} 个镜头，待补充信息 ${missingRows.length} 项）`);
