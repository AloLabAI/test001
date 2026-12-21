#!/usr/bin/env node
/**
 * Stage 2 helper: Converts projects/<id>/storyboard.json into a clean,
 * human-reviewable storyboard.md with editorial pacing diagnostics and a
 * consolidated "User Input Checklist" (Gate 1).
 */
import fs from 'node:fs';
import path from 'node:path';
import { StoryboardSchema } from '../../../../packages/schema/src/index.ts';
import { auditMediaFrameMaxPush } from '../../../../packages/compiler/src/image-probe.ts';

const projectDir = process.argv[2];
if (!projectDir) {
  console.error('用法: render_storyboard_md.mjs <projectDir>');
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
const transcriptJsonPath = path.join(projectDir, 'transcript.json');
if (fs.existsSync(transcriptJsonPath)) {
  try {
    const tr = JSON.parse(fs.readFileSync(transcriptJsonPath, 'utf8'));
    if (Array.isArray(tr?.termConfirmations)) {
      termConfirmations = tr.termConfirmations;
    }
  } catch {
    // ignore malformed transcript.json
  }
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

// Collect all active B-roll spans (accounting for cross-segment spanEndSec continuity)
const activeSpans = [];
for (const seg of sb.segments) {
  if (seg.bRoll.mode !== 'none') {
    activeSpans.push({
      ownerId: seg.id,
      componentId: seg.bRoll.componentId || seg.bRoll.mode,
      startSec: seg.startSec,
      endSec: Math.min(sb.durationSec, Math.max(seg.endSec, seg.bRoll.spanEndSec ?? seg.endSec)),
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

for (let i = 0; i < sb.segments.length; i += 1) {
  const seg = sb.segments[i];
  const prevSeg = i > 0 ? sb.segments[i - 1] : null;
  const dur = seg.endSec - seg.startSec;

  if (seg.bRoll.mode === 'none') {
    const ownerSpan = findOwnerSpan(seg);
    const bareDur = ownerSpan ? 0 : uncoveredDuration(seg);
    pureARollSec += bareDur;
    if (bareDur > 6.0) {
      warnings.push(
        `⚠️ ${seg.id} 纯人像无动效时长 ${bareDur.toFixed(1)}s (>6s)，容易显得单调，建议加侧边负空间叠层、分屏或切 full-punch-in / slow-push`,
      );
    }
  } else {
    if (dur < 1.2) {
      warnings.push(`⚠️ ${seg.id} 动效停留仅 ${dur.toFixed(1)}s (<1.2s)，容易闪现看不清`);
    }
    const spanEnd = Math.min(sb.durationSec, Math.max(seg.endSec, seg.bRoll.spanEndSec ?? seg.endSec));
    const spanDur = spanEnd - seg.startSec;
    if (typeof seg.bRoll.durSec === 'number' && spanDur - seg.bRoll.durSec > 1.2) {
      warnings.push(
        `⚠️ ${seg.id} 动效时长 (${seg.bRoll.durSec.toFixed(1)}s) 短于片段跨度 (${spanDur.toFixed(1)}s)，播完后将静止 ${(spanDur - seg.bRoll.durSec).toFixed(1)}s，建议拉齐 durSec 或增加多节拍推进`,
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
lines.push('## 1. 全局参数与节奏体检');
lines.push('');
lines.push(`| 项目 ID | 画幅 | 总时长 | 全局皮肤 | 镜头数 | 平均镜头时长 | 视觉动效覆盖率 | 审核状态 |`);
lines.push(`| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |`);
lines.push(
  `| \`${sb.projectId}\` | \`${sb.aspectRatio}\` | ${sb.durationSec.toFixed(1)}s | \`${resolvedThemeId}\` | ${totalSegs} | ${avgDur.toFixed(1)}s | ${visualCoveragePct}% (纯人像 ${pureRatioPct}%) | ${sb.approvedByUser ? '✅ 已批准' : '⏳ 待审核'} |`,
);
lines.push('');

if (warnings.length > 0) {
  lines.push('**自动节奏体检提示：**');
  for (const w of warnings) {
    lines.push(`- ${w}`);
  }
  lines.push('');
}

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
lines.push('| 镜头 | 时间段 | 口播摘录 | 画面主体 | 人物站位 & 选取理由 | 运镜 / 转场 | 组件与动效方案 & 合理性说明 |');
lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- |');

for (const seg of sb.segments) {
  let brollLabel;
  if (seg.bRoll.mode === 'none') {
    const ownerSpan = findOwnerSpan(seg);
    brollLabel = ownerSpan
      ? `**承接上镜连续动效** \`${ownerSpan.componentId}\`（来自 \`${ownerSpan.ownerId}\`）`
      : '**无 B-roll（纯人像留白）**';
  } else if (seg.bRoll.mode === 'media-frame') {
    brollLabel = `**上层媒体框** \`media-frame\``;
  } else if (seg.bRoll.mode === 'custom') {
    brollLabel = `**AI 自绘** \`${seg.bRoll.componentId || 'custom'}\``;
  } else {
    brollLabel = `**组件库复用** \`${seg.bRoll.componentId}\`${seg.bRoll.variant ? ` (${seg.bRoll.variant})` : ''}`;
  }

  const metaBadges = [];
  if (seg.chapter) metaBadges.push(`章节: \`${escapeCell(seg.chapter)}\``);
  if (seg.subTabs) {
    const activeTab = seg.subTabs.items[seg.subTabs.activeIndex] ?? '';
    metaBadges.push(`子Tab: \`${escapeCell(activeTab)}\``);
  }
  if (seg.bRoll.mode !== 'none') {
    if (seg.bRoll.spanEndSec) metaBadges.push(`延续至 ${fmtTime(seg.bRoll.spanEndSec)}`);
    if (seg.bRoll.slotPlacement) metaBadges.push(`槽位: \`${seg.bRoll.slotPlacement}\``);
    if (seg.bRoll.enterEffect || seg.bRoll.exitEffect) {
      metaBadges.push(`出入场: \`${seg.bRoll.enterEffect ?? 'auto'}\` → \`${seg.bRoll.exitEffect ?? 'auto'}\``);
    }
    if (Array.isArray(seg.bRoll.beats) && seg.bRoll.beats.length > 0) {
      const beatSummary = seg.bRoll.beats
        .map((b) => `+${b.atSec.toFixed(1)}s ${escapeCell(b.label)}`)
        .join(' → ');
      metaBadges.push(`演进节拍: ${beatSummary}`);
    }
  }
  const metaLine = metaBadges.length > 0 ? `<br>${metaBadges.join(' · ')}` : '';

  const secLabel = seg.bRoll.secondaryOverlay
    ? `<br>+ 叠层 \`${seg.bRoll.secondaryOverlay.componentId}\``
    : '';

  lines.push(
    `| \`${seg.id}\` | ${fmtTime(seg.startSec)}–${fmtTime(seg.endSec)} | ${escapeCell(seg.transcriptExcerpt)} | ${escapeCell(seg.visualSubject)} | \`${seg.speakerLayout}\`<br>${escapeCell(seg.layoutRationale)} | \`${seg.cameraMove}\` / \`${seg.transitionIn}\` | ${brollLabel}${metaLine}${secLabel}<br>${escapeCell(seg.bRoll.motionRationale)} |`,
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
