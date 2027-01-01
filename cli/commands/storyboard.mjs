import fs from 'node:fs';
import path from 'node:path';
import { ProjectConfigSchema, StoryboardSchema, TranscriptFileSchema } from '../../packages/schema/src/index.ts';
import {
  applyStoryboardPatch,
  buildEpisodeBrief,
  captureWebPageEvidence,
  formatDisplayPath,
  formatEpisodeBriefMarkdown,
  getCrossEpisodeCooldownComponents,
  loadChannelProfile,
  scanProjectAssets,
  validateStoryboardComponents,
} from '../../packages/compiler/src/index.ts';
import { CLI_TOOLS, projectPath, runSubcommand, STUDIO_ROOT } from './context.mjs';

export async function handleStoryboardCommand(cmd, projectId, flags, positional = []) {
  switch (cmd) {
    case 'suggest': {
      console.warn('ℹ️ `suggest` 启发式规则打分已退役，已自动转发至新版客观传感导演通告单 `brief`。');
      // fallthrough to brief
    }
    case 'brief': {
      const pDir = projectPath(projectId);
      const pjPath = path.join(pDir, 'project.json');
      const trPath = path.join(pDir, 'transcript.json');
      const sbPath = path.join(pDir, 'storyboard.json');
      const project = fs.existsSync(pjPath)
        ? ProjectConfigSchema.parse(JSON.parse(fs.readFileSync(pjPath, 'utf8')))
        : null;
      const transcript = fs.existsSync(trPath)
        ? TranscriptFileSchema.parse(JSON.parse(fs.readFileSync(trPath, 'utf8')))
        : null;
      const storyboard = fs.existsSync(sbPath)
        ? StoryboardSchema.parse(JSON.parse(fs.readFileSync(sbPath, 'utf8')))
        : null;
      if (!transcript) {
        console.error(`未找到 transcript.json：${formatDisplayPath(STUDIO_ROOT, pDir)}`);
        process.exit(1);
      }
      const rawPacing = flags.pacing ? String(flags.pacing) : storyboard?.pacingProfile;
      const pacingProfile =
        rawPacing === 'fast-tech' || rawPacing === 'deep-dive' || rawPacing === 'standard'
          ? rawPacing
          : undefined;
      const rawTier = typeof flags.tier === 'string' ? flags.tier.trim().toLowerCase() : 'core';
      const validTiers = new Set(['core', 'all', 'signature', 'preferred', 'unset', 'caution', 'banned']);
      const catalogTier = validTiers.has(rawTier) ? rawTier : 'core';
      const channelProfile = loadChannelProfile(STUDIO_ROOT);
      const disabledLayouts = channelProfile.disabledLayouts ?? [];
      const crossEpisodeCooldown = getCrossEpisodeCooldownComponents(channelProfile, projectId);
      const assets = scanProjectAssets(pDir, project);
      const brief = buildEpisodeBrief({
        projectId,
        studioRoot: STUDIO_ROOT,
        projectDir: pDir,
        project,
        transcript,
        pacingProfile,
        assets,
        tasteRules: channelProfile.tasteRules,
        componentTiers: channelProfile.componentTiers,
        disabledLayouts,
        crossEpisodeCooldown,
        catalogTier,
      });
      const md = formatEpisodeBriefMarkdown(brief);
      const outPath = path.join(pDir, 'director-brief.md');
      fs.writeFileSync(outPath, md, 'utf8');
      console.log(
        `✓ 客观传感导演通告单已生成 -> ${formatDisplayPath(STUDIO_ROOT, outPath)}\n` +
          `  自然意群: ${brief.blocks.length} 段（${brief.durationSec.toFixed(1)}s | 主力池 ${brief.catalog.activeEntries.length}/${brief.catalog.totalCount} 组件` +
          `${brief.assets.totalVisualAssets > 0 ? ` | 实有素材:${brief.assets.images.length}图/${brief.assets.videos.length}视频/${brief.assets.webCaptures.length}网页` : ''}` +
          `${brief.prosodySummary ? ` | 高重音:${brief.prosodySummary.highPeaks.length} · 长气口:${brief.prosodySummary.longPauseCount}` : ''}` +
          `${brief.jumpCuts.total > 0 ? ` | 粗剪跳切:${brief.jumpCuts.total}(高风险${brief.jumpCuts.highRisk.length})` : ''}` +
          `${disabledLayouts.length > 0 ? ` | 禁用站位:${disabledLayouts.length}项` : ''}）`,
      );
      return true;
    }

    case 'capture-page': {
      const pDir = projectPath(projectId);
      const url = flags.url ? String(flags.url) : '';
      const slug = flags.slug ? String(flags.slug) : '';
      if (!url || !slug) {
        console.error('用法: npm run capture-page -- <projectId> --url <https://...> --slug <短英文名> [--selectors ".a,.b"] [--viewport 1280x800]');
        process.exit(1);
      }
      let viewportWidth = 1280;
      let viewportHeight = 800;
      if (flags.viewport && typeof flags.viewport === 'string' && flags.viewport.includes('x')) {
        const [vw, vh] = flags.viewport.split('x').map(Number);
        if (vw > 200 && vh > 200) {
          viewportWidth = vw;
          viewportHeight = vh;
        }
      }
      const selectors = flags.selectors
        ? String(flags.selectors)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const capRes = await captureWebPageEvidence({
        projectDir: pDir,
        url,
        slug,
        selectors,
        viewportWidth,
        viewportHeight,
        dpr: flags.dpr ? Number(flags.dpr) : 2,
        browserPath: flags.browser ? String(flags.browser) : undefined,
        recordVideo: Boolean(flags['record-video']),
        videoDurationSec: flags.duration ? Number(flags.duration) : undefined,
        videoFps: flags.fps ? Number(flags.fps) : undefined,
        scrollStartPct: flags['scroll-start'] ? Number(flags['scroll-start']) : undefined,
        scrollEndPct: flags['scroll-end'] ? Number(flags['scroll-end']) : undefined,
      });
      console.log(
        `✓ 网页 2× 实证长图与 DOM 坐标采集完成：\n` +
          `  长图: ${formatDisplayPath(STUDIO_ROOT, capRes.imagePath)} (${capRes.meta.imageWidthPx}×${capRes.meta.imageHeightPx})\n` +
          (capRes.videoPath
            ? `  录屏: ${formatDisplayPath(STUDIO_ROOT, capRes.videoPath)} (${capRes.meta.videoDurationSec}s @ ${capRes.meta.videoFps}fps)\n`
            : '') +
          `  坐标: ${formatDisplayPath(STUDIO_ROOT, capRes.targetsPath)} (已换算 ${capRes.meta.mediaFrameStops.length} 组百分比坐标，可用于 media-stage focus/marks 与 media-crash-zoom target)\n` +
          `  来源台账: ${formatDisplayPath(STUDIO_ROOT, capRes.sourcesPath)}`,
      );
      return true;
    }

    case 'storyboard-md': {
      const pDir = projectPath(projectId);
      runSubcommand(
        process.execPath,
        ['--import', 'tsx', path.join(CLI_TOOLS, 'render-storyboard-md.mjs'), pDir],
        STUDIO_ROOT,
      );
      return true;
    }

    case 'patch-seg': {
      const pDir = projectPath(projectId);
      const sbPath = path.join(pDir, 'storyboard.json');
      if (!fs.existsSync(sbPath)) {
        console.error(`未找到 storyboard.json：${formatDisplayPath(STUDIO_ROOT, sbPath)}`);
        process.exit(1);
      }
      const segId = positional[2] && !positional[2].startsWith('--') ? String(positional[2]) : undefined;
      let segmentPatch;
      if (flags.file) {
        segmentPatch = JSON.parse(fs.readFileSync(path.resolve(String(flags.file)), 'utf8'));
      } else if (flags.json) {
        segmentPatch = JSON.parse(String(flags.json));
      }
      const topPatch = flags.top ? JSON.parse(String(flags.top)) : undefined;
      if (!segId && !topPatch && !flags.approve && !flags.unapprove) {
        console.error(
          '用法: npm run studio -- patch-seg <projectId> [segId] [--json \'{"cameraMove":"punch-in"}\'] [--file patch.json] [--top \'{"themeId":"smoked-ember"}\'] [--approve]',
        );
        process.exit(1);
      }
      const raw = JSON.parse(fs.readFileSync(sbPath, 'utf8'));
      const updated = applyStoryboardPatch(raw, {
        segmentId: segId,
        segmentPatch,
        topPatch,
        approve: Boolean(flags.approve),
        unapprove: Boolean(flags.unapprove),
      });
      const contract = validateStoryboardComponents(STUDIO_ROOT, updated);
      if (!contract.pass) {
        console.error('✗ 补丁未通过组件契约校验，已拒绝落盘：');
        for (const err of contract.errors) console.error(`  - ${err.message}`);
        process.exit(1);
      }
      fs.writeFileSync(sbPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
      const actions = [];
      if (segId) actions.push(`更新分镜 ${segId}`);
      if (topPatch) actions.push('更新顶层字段');
      if (flags.approve) actions.push('approvedByUser=true');
      if (flags.unapprove) actions.push('approvedByUser=false');
      console.log(`✓ 增量改稿完成 -> ${formatDisplayPath(STUDIO_ROOT, sbPath)} (${actions.join(' + ')})`);
      for (const warn of contract.warnings) {
        console.warn(`  ⚠️ ${warn.message}`);
      }
      return true;
    }

    case 'validate': {
      const args = [path.join(CLI_TOOLS, 'validate-project.mjs')];
      if (projectId) args.push('--project', projectId);
      else args.push('--all');
      if (flags.strict) args.push('--strict');
      runSubcommand(process.execPath, ['--import', 'tsx', ...args], STUDIO_ROOT);
      return true;
    }

    default:
      return false;
  }
}
