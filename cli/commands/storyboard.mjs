import fs from 'node:fs';
import path from 'node:path';
import { ProjectConfigSchema, StoryboardSchema, TranscriptFileSchema } from '../../packages/schema/src/index.ts';
import {
  buildProjectComponentCandidates,
  captureWebPageEvidence,
  detectMacroStructures,
  formatComponentCandidatesMarkdown,
  formatDisplayPath,
  getCrossEpisodeCooldownComponents,
  loadChannelProfile,
  resolveTranscriptProsody,
  scanProjectAssets,
} from '../../packages/compiler/src/index.ts';
import { projectPath, runSubcommand, SKILL_SCRIPTS, STUDIO_ROOT } from './context.mjs';

export async function handleStoryboardCommand(cmd, projectId, flags) {
  switch (cmd) {
    case 'suggest': {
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
      if (!transcript && !storyboard) {
        console.error(`未找到 transcript.json 或 storyboard.json：${formatDisplayPath(STUDIO_ROOT, pDir)}`);
        process.exit(1);
      }
      const topK = flags.top ? Number(flags.top) : 3;
      const rawPacing = flags.pacing ? String(flags.pacing) : storyboard?.pacingProfile;
      const pacingProfile =
        rawPacing === 'fast-tech' || rawPacing === 'deep-dive' || rawPacing === 'standard'
          ? rawPacing
          : undefined;
      const channelProfile = loadChannelProfile(STUDIO_ROOT);
      const disabledLayouts = channelProfile.disabledLayouts ?? [];
      const crossEpisodeCooldown = getCrossEpisodeCooldownComponents(channelProfile, projectId);
      const assets = scanProjectAssets(pDir, project);
      const suggestions = buildProjectComponentCandidates({
        transcript,
        storyboard,
        project,
        projectDir: pDir,
        pacingProfile,
        assets,
        crossEpisodeCooldown,
        disabledLayouts,
        topK,
        componentTiers: channelProfile.componentTiers,
      });
      const macroHints = detectMacroStructures(suggestions, {
        disabledLayouts,
        jumpCuts: transcript.roughCutJumpCuts,
        pacingProfile,
      });
      const resolvedProsody = resolveTranscriptProsody(pDir, transcript);
      const md = formatComponentCandidatesMarkdown(projectId, suggestions, {
        crossEpisodeCooldown,
        macroHints,
        tasteRules: channelProfile.tasteRules,
        componentTiers: channelProfile.componentTiers,
        disabledLayouts,
        project,
        transcript,
        projectDir: pDir,
        pacingProfile,
        assets,
      });
      const outPath = path.join(pDir, 'component-candidates.md');
      fs.writeFileSync(outPath, md, 'utf8');
      console.log(
        `✓ 全维度 AI 导演 3 轨策划简报已生成 -> ${formatDisplayPath(STUDIO_ROOT, outPath)}\n` +
          `  分析窗口: ${suggestions.length} 段（宏结构建议: ${macroHints.length} 条 | 来源：${storyboard ? 'storyboard.json' : 'transcript.json'}${pacingProfile ? ` | pacing:${pacingProfile}` : ''}${assets.totalVisualAssets > 0 ? ` | 实有素材:${assets.images.length}图/${assets.videos.length}视频/${assets.webCaptures.length}网页` : ''}${project ? ` | focus:{x:${project.speakerFocus.x.toFixed(2)},y:${project.speakerFocus.y.toFixed(2)}}` : ''}${resolvedProsody ? ` | 韵律峰:${resolvedProsody.emphasisPeaks.length}` : ''}${disabledLayouts.length > 0 ? ` | 禁用站位:${disabledLayouts.length}项` : ''}${crossEpisodeCooldown.length > 0 ? ` + 跨期冷却[${crossEpisodeCooldown.join(',')}]` : ''}）`,
      );
      for (const s of suggestions.slice(0, 6)) {
        const top = s.candidates[0]
          ? `${s.candidates[0].id} (${s.candidates[0].reasons[0]})`
          : '自绘/none';
        const adv = s.directorAdvice
          ? ` | ${s.directorAdvice.staging.layout} · ${s.directorAdvice.camera.move} · ${s.directorAdvice.transition.transitionIn}`
          : '';
        console.log(`  - ${s.windowId} [${s.startSec.toFixed(1)}-${s.endSec.toFixed(1)}s] ${s.detectedSemantics.join(',')} -> ${top}${adv}`);
      }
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
        ['--import', 'tsx', path.join(SKILL_SCRIPTS, 'render_storyboard_md.mjs'), pDir],
        STUDIO_ROOT,
      );
      return true;
    }

    case 'validate': {
      const args = [path.join(SKILL_SCRIPTS, 'validate_project.mjs')];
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
