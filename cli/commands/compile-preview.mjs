import fs from 'node:fs';
import path from 'node:path';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  TranscriptFileSchema,
} from '../../packages/schema/src/index.ts';
import {
  cleanProjectCache,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  formatBytesAsMb,
  formatDisplayPath,
  loadChannelProfile,
  mixProjectAudio,
  renderProjectHybrid,
  resolveProjectsDir,
  resolveSfxLibDir,
  buildSlotGalleryPlan,
  SLOT_GALLERY_PROJECT_ID,
} from '../../packages/compiler/src/index.ts';
import { HF_BIN, printPromotableHints, projectPath, runSubcommand, STUDIO_ROOT } from './context.mjs';

export async function handleCompilePreviewCommand(cmd, projectId, flags) {
  switch (cmd) {
    case 'compile': {
      const pDir = projectPath(projectId);
      const project = ProjectConfigSchema.parse(
        JSON.parse(fs.readFileSync(path.join(pDir, 'project.json'), 'utf8')),
      );
      const transcript = TranscriptFileSchema.parse(
        JSON.parse(fs.readFileSync(path.join(pDir, 'transcript.json'), 'utf8')),
      );

      let timeline;
      const timelinePath = path.join(pDir, 'timeline.json');
      const storyboardPath = path.join(pDir, 'storyboard.json');

      if (fs.existsSync(storyboardPath) && !flags['from-timeline']) {
        const storyboard = StoryboardSchema.parse(JSON.parse(fs.readFileSync(storyboardPath, 'utf8')));
        if (!storyboard.approvedByUser && !flags.force) {
          const sbDisplay = formatDisplayPath(STUDIO_ROOT, path.join(pDir, 'storyboard.md'));
          console.error(
            `[门禁 1 拦截] 分镜尚未审核通过（storyboard.json 中 approvedByUser=false）。\n` +
              `请先向用户展示 ${sbDisplay} 等待确认，获批后置 approvedByUser=true（或使用 --force 仅用于冒烟测试）。`,
          );
          process.exit(1);
        }
        if (!flags['allow-disabled-layouts']) {
          const disabledSet = new Set(loadChannelProfile(STUDIO_ROOT).disabledLayouts ?? []);
          const blocked = storyboard.segments.filter((seg) => disabledSet.has(seg.speakerLayout));
          if (blocked.length > 0) {
            const detail = blocked.map((s) => `${s.id} (${s.speakerLayout})`).join('、');
            console.error(
              `[禁用站位拦截] 分镜包含当前已禁用的站位：${detail}。\n` +
                `请改用当前启用站位，或执行 npm run studio -- layouts enable <站位ID> 恢复（临时跳过可加 --allow-disabled-layouts）。`,
            );
            process.exit(1);
          }
        }
        const sfxLibDir = resolveSfxLibDir(STUDIO_ROOT, flags['sfx-lib'] ? String(flags['sfx-lib']) : undefined);
        timeline = compileStoryboardToTimeline({
          project,
          storyboard,
          transcript,
          projectDir: pDir,
          sfxLibDir,
        });
        fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2) + '\n', 'utf8');
      } else if (fs.existsSync(timelinePath)) {
        timeline = TimelineSchema.parse(JSON.parse(fs.readFileSync(timelinePath, 'utf8')));
      } else {
        console.error(`未找到 storyboard.json 或 timeline.json：${pDir}`);
        process.exit(1);
      }

      const res = compileTimelineToHyperFrames({
        studioRoot: STUDIO_ROOT,
        projectDir: pDir,
        timeline,
        motionEngineOverride: flags.engine ? String(flags.engine) : undefined,
        themeOverride: flags.theme ? String(flags.theme) : undefined,
        omitUnusedPrimitives: flags['include-unused-primitives'] ? false : true,
        buildProxies: !flags['no-proxies'],
        proxyFps: flags['proxy-fps'] ? Number(flags['proxy-fps']) : undefined,
      });

      console.log(
        `✓ 编译完成 -> ${formatDisplayPath(STUDIO_ROOT, res.outDir)}\n` +
          `  引擎: ${res.motionEngine} | 皮肤: ${res.themeId} | 组件: [${res.componentIds.join(', ')}]` +
          (res.proxyCount > 0 ? ` | 4×4 精灵图代理: ${res.proxyCount} 个` : '') +
          (res.audioProxy ? ` | 零视频解码音频代理: 已就绪` : '') +
          (timeline.audioTrack.length > 0 ? ` | 音效事件: ${timeline.audioTrack.length}` : ''),
      );
      console.log(`  下一步预览（不直接渲染）：npm run preview -- ${projectId}`);
      return true;
    }

    case 'preview': {
      const pDir = projectPath(projectId);
      const distDir = path.join(pDir, 'dist-hf');
      if (!fs.existsSync(path.join(distDir, 'index.html'))) {
        console.error(`请先运行编译：npm run compile -- ${projectId}`);
        process.exit(1);
      }
      const args = ['preview', distDir];
      if (flags.port) args.push('--port', String(flags.port));
      runSubcommand(HF_BIN, args, STUDIO_ROOT);
      return true;
    }

    case 'check': {
      const pDir = projectPath(projectId);
      const distDir = path.join(pDir, 'dist-hf');
      runSubcommand(HF_BIN, ['lint', distDir], STUDIO_ROOT);
      runSubcommand(HF_BIN, ['check', distDir], STUDIO_ROOT);
      return true;
    }

    case 'snapshot': {
      const pDir = projectPath(projectId);
      const distDir = path.join(pDir, 'dist-hf');
      const outDir = path.join(pDir, 'snapshots');
      fs.mkdirSync(outDir, { recursive: true });
      const at = flags.at ? String(flags.at) : '1,4,8,12';
      runSubcommand(HF_BIN, ['snapshot', distDir, '--at', at, '--out', outDir], STUDIO_ROOT);
      return true;
    }

    case 'render': {
      const pDir = projectPath(projectId);
      const distDir = path.join(pDir, 'dist-hf');
      if (!fs.existsSync(path.join(distDir, 'index.html'))) {
        console.error(`请先编译并预览确认后再渲染：npm run compile -- ${projectId}`);
        process.exit(1);
      }
      const outputDir = path.join(pDir, 'output');
      fs.mkdirSync(outputDir, { recursive: true });
      const outputFile = flags.output
        ? path.resolve(String(flags.output))
        : path.join(outputDir, `${projectId}.mp4`);

      const tlPath = path.join(pDir, 'timeline.json');
      const useLegacy =
        Boolean(flags.legacy) ||
        String(flags.engine || '').toLowerCase() === 'legacy' ||
        Boolean(flags['full-conform']) ||
        !fs.existsSync(tlPath);

      if (useLegacy) {
        const workers = flags.workers ? String(flags.workers) : '1';
        const args = ['render', distDir, '--output', outputFile, '--workers', workers];
        const renderVars = {};
        if (flags.theme) renderVars.theme = String(flags.theme);
        if (flags['full-conform']) renderVars.conform = 'full';
        if (Object.keys(renderVars).length > 0) {
          args.push('--variables', JSON.stringify(renderVars));
        }
        runSubcommand(HF_BIN, args, STUDIO_ROOT);
      } else {
        const tl = TimelineSchema.parse(JSON.parse(fs.readFileSync(tlPath, 'utf8')));
        const res = await renderProjectHybrid({
          studioRoot: STUDIO_ROOT,
          projectDir: pDir,
          distDir,
          timeline: tl,
          outputFile,
          hyperframesBin: HF_BIN,
          themeOverride: flags.theme ? String(flags.theme) : undefined,
          fullConform: Boolean(flags['full-conform']),
          noCache: Boolean(flags['no-render-cache']),
          bitrate: flags.bitrate ? String(flags.bitrate) : undefined,
          fpsOverride: flags.fps ? Number(flags.fps) : undefined,
          workers: flags.workers ? Math.max(1, Number(flags.workers)) : undefined,
          onProgress: (msg) => console.log(msg),
        });
        const totalSec = (res.elapsedMs / 1000).toFixed(2);
        const chromeSec = (res.chromeCaptureMs / 1000).toFixed(2);
        const ffSec = (res.ffmpegCompositeMs / 1000).toFixed(2);
        const stitchSec = (res.stitchMs / 1000).toFixed(2);
        const skipPct =
          res.totalFrames > 0
            ? Math.round(((res.totalFrames - res.capturedChromeFrames) / res.totalFrames) * 100)
            : 0;
        console.log(
          `✓ 分层混合渲染完成 (${totalSec}s) | 编码器: ${res.encoder}\n` +
            `  段缓存命中: ${res.cacheHits}/${res.plan.slices.length} | Chrome 实截: ${res.capturedChromeFrames}/${res.totalFrames} 帧 (跳过 ${skipPct}%)` +
            (res.fallbackSlices > 0 ? ` | HyperFrames 兜底段: ${res.fallbackSlices}` : '') +
            `\n  分项耗时: Chrome=${chromeSec}s | FFmpeg=${ffSec}s | 拼接=${stitchSec}s`,
        );
      }

      if (!flags['no-audio-mix'] && fs.existsSync(tlPath)) {
        const tl = TimelineSchema.parse(JSON.parse(fs.readFileSync(tlPath, 'utf8')));
        const hasAudioPlan = tl.audioTrack.length > 0 || Boolean(tl.audioMix?.bgm);
        if (hasAudioPlan) {
          const sfxLibDir = resolveSfxLibDir(
            STUDIO_ROOT,
            flags['sfx-lib'] ? String(flags['sfx-lib']) : undefined,
          );
          const mixRes = mixProjectAudio({
            videoPath: outputFile,
            outVideoPath: outputFile,
            projectDir: pDir,
            durationSec: tl.durationSec,
            clips: tl.audioTrack,
            sfxLibDir,
            bgm: tl.audioMix?.bgm,
          });
          console.log(
            `✓ 已自动完成离线混音（音效 ${mixRes.sfxCount} 条${mixRes.hasBgm ? ` + BGM 闪避` : ''}，最终 ${mixRes.finalLufs?.toFixed(2)} LUFS）`,
          );
        }
      }

      console.log(`✓ 最终成片已导出：${outputFile}`);
      printPromotableHints(projectId, pDir, STUDIO_ROOT);
      return true;
    }

    case 'slot-gallery': {
      // 槽位感知字阶目检：逐个 ui-lib 组件 demo 挂入真实槽位，编译并分批抽帧生成接触表
      const layouts = flags.layouts ? String(flags.layouts).split(',').map((s) => s.trim()).filter(Boolean) : undefined;
      const only = flags.only ? String(flags.only).split(',').map((s) => s.trim()).filter(Boolean) : undefined;
      const plan = buildSlotGalleryPlan({
        studioRoot: STUDIO_ROOT,
        layouts,
        only,
        themeId: flags.theme ? String(flags.theme) : undefined,
      });
      const gDir = projectPath(SLOT_GALLERY_PROJECT_ID);
      const assetsDir = path.join(gDir, 'assets');
      fs.mkdirSync(assetsDir, { recursive: true });
      const fixture = path.join(STUDIO_ROOT, 'projects', '_fixtures', 'aroll-16x9.mp4');
      const aRoll = path.join(assetsDir, 'a-roll.mp4');
      runSubcommand('ffmpeg', [
        '-loglevel', 'error', '-y', '-stream_loop', '-1', '-i', fixture,
        '-t', String(plan.durationSec + 1), '-c', 'copy', aRoll,
      ]);
      fs.writeFileSync(
        path.join(assetsDir, 'subtitles.srt'),
        plan.transcript.cues
          .map((c) => {
            const ts = (s) => {
              const ms = Math.round(s * 1000);
              const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
              const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
              const sec = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
              return `${h}:${m}:${sec},${String(ms % 1000).padStart(3, '0')}`;
            };
            return `${c.index}\n${ts(c.startSec)} --> ${ts(c.endSec)}\n${c.text}\n`;
          })
          .join('\n'),
        'utf8',
      );
      for (const [file, data] of [
        ['project.json', plan.project],
        ['transcript.json', plan.transcript],
        ['storyboard.json', plan.storyboard],
        ['shots.json', plan.shots],
      ]) {
        fs.writeFileSync(path.join(gDir, file), JSON.stringify(data, null, 2) + '\n', 'utf8');
      }
      const timeline = compileStoryboardToTimeline({
        project: plan.project,
        storyboard: plan.storyboard,
        transcript: plan.transcript,
        projectDir: gDir,
      });
      compileTimelineToHyperFrames({
        studioRoot: STUDIO_ROOT,
        projectDir: gDir,
        timeline,
        buildProxies: false,
        ...(flags['no-type-scale'] ? { typography: { autoScale: false } } : {}),
      });
      console.log(
        `✓ slot-gallery 已编译：${plan.shots.length} 个镜头 / ${plan.durationSec}s -> ${formatDisplayPath(STUDIO_ROOT, gDir)}`,
      );
      if (flags['no-snapshot']) return true;
      const batch = Number(flags.batch ?? 12);
      const snapRoot = path.join(gDir, 'snapshots');
      fs.rmSync(snapRoot, { recursive: true, force: true });
      for (let i = 0; i < plan.shots.length; i += batch) {
        const chunk = plan.shots.slice(i, i + batch);
        const out = path.join(snapRoot, `batch-${String(i / batch + 1).padStart(2, '0')}`);
        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(
          path.join(out, 'index.txt'),
          chunk.map((s, k) => `${k + 1}. ${s.componentId} @ ${s.layout} (${s.snapshotSec}s)`).join('\n') + '\n',
          'utf8',
        );
        runSubcommand(HF_BIN, ['snapshot', path.join(gDir, 'dist-hf'), '--at', chunk.map((s) => s.snapshotSec).join(','), '--out', out]);
      }
      console.log(`✓ 接触表已输出：${formatDisplayPath(STUDIO_ROOT, snapRoot)}/batch-*/contact-sheet*.jpg（序号对照 index.txt）`);
      return true;
    }

    case 'clean': {
      if (flags.all) {
        const projectsRoot = resolveProjectsDir(STUDIO_ROOT);
        if (!fs.existsSync(projectsRoot)) {
          console.log(`项目目录不存在，无需清理：${formatDisplayPath(STUDIO_ROOT, projectsRoot)}`);
          return true;
        }
        const entries = fs
          .readdirSync(projectsRoot, { withFileTypes: true })
          .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_'));
        let totalFreed = 0;
        let cleanedCount = 0;
        for (const entry of entries) {
          const pDir = path.join(projectsRoot, entry.name);
          const res = cleanProjectCache(pDir);
          if (res.removedDirs.length > 0) {
            cleanedCount += 1;
            totalFreed += res.freedBytes;
            console.log(
              `  - ${entry.name}: 删除 [${res.removedDirs.join(', ')}]，释放 ${formatBytesAsMb(res.freedBytes)}`,
            );
          }
        }
        console.log(
          `✓ 全部缓存清理完成（涉及 ${cleanedCount}/${entries.length} 个项目，共释放 ${formatBytesAsMb(totalFreed)}；已保留 assets/、output/、custom-components/ 及全部工程稿）`,
        );
        return true;
      }

      if (!projectId) {
        console.error('用法: npm run clean -- <projectId> 或 npm run clean -- --all');
        process.exit(1);
      }

      const pDir = projectPath(projectId);
      if (!fs.existsSync(pDir)) {
        console.error(`找不到项目目录：${formatDisplayPath(STUDIO_ROOT, pDir)}`);
        process.exit(1);
      }
      const res = cleanProjectCache(pDir);
      if (res.removedDirs.length === 0) {
        console.log(
          `✓ ${projectId} 无需清理（dist-hf/、snapshots/、.proxy-cache/、.rough-cut-cache/ 与 .render-cache/ 不存在，释放 0.00 MB）`,
        );
      } else {
        console.log(
          `✓ 已清理 ${formatDisplayPath(STUDIO_ROOT, pDir)} 下的 [${res.removedDirs.join(', ')}]，释放 ${formatBytesAsMb(res.freedBytes)}（已保留 assets/、output/、custom-components/ 及全部工程稿）`,
        );
      }
      return true;
    }

    default:
      return false;
  }
}
