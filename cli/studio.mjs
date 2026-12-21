#!/usr/bin/env node
/**
 * ai-talking-head-studio unified CLI.
 * Commands:
 *   init          <projectId> --video <a-roll.mp4> --srt <subs.srt> [--ratio 16:9|9:16] [--theme light|dark|tech-dark|creator-warm|tech-light|warm-cream|espresso-amber] [--title ...]
 *   probe-face    <projectId> [--samples 6]
 *   suggest       <projectId> [--top 3]
 *   capture-page  <projectId> --url <https://...> --slug <name> [--selectors ".a,.b"] [--viewport 1280x800]
 *   storyboard-md <projectId>
 *   validate      <projectId> [--strict]
 *   compile       <projectId> [--theme ...] [--engine mit|gsap] [--force]
 *   preview       <projectId> [--port 4173]
 *   check         <projectId>
 *   snapshot         <projectId> --at 1,4,8
 *   review-pack      <projectId> [--video path.mp4] [--from-snapshots] [--interval 4]
 *   motion-check     <projectId> [--video path.mp4] [--crop w:h:x:y]
 *   sfx-init-starter [--out <dir>]
 *   sfx-build        --src <rawDir> [--out <dir>]
 *   audio-audit      <projectId> [--sfx-lib <dir>] [--post-mix [path.mp4]]
 *   audio-mix        <projectId> [--video in.mp4] [--bgm bgm.mp3] [--out out.mp4] [--dry]
 *   render           <projectId> [--output path.mp4] [--workers 1] [--theme ...] [--no-audio-mix]
 *   clean         <projectId> | --all
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  BgmConfigSchema,
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
  TimelineSchema,
} from '../packages/schema/src/index.ts';
import {
  auditPostMixAudio,
  auditProjectSfx,
  buildProjectComponentCandidates,
  buildSfxLibrary,
  captureWebPageEvidence,
  cleanProjectCache,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  deriveStructuralSfxCues,
  formatBytesAsMb,
  formatComponentCandidatesMarkdown,
  formatDisplayPath,
  generateReviewPack,
  getCrossEpisodeCooldownComponents,
  initStarterSfxLibrary,
  loadChannelProfile,
  loadSfxIndex,
  mixProjectAudio,
  planSfxCues,
  probeAudioProsody,
  probeSpeakerFaceZone,
  recordEpisodeToChannel,
  resolveProjectDir,
  resolveProjectsDir,
  resolveSfxLibDir,
  runMotionCheck,
} from '../packages/compiler/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');
const HF_BIN = path.join(STUDIO_ROOT, 'node_modules', '.bin', 'hyperframes');
const SKILL_SCRIPTS = path.join(STUDIO_ROOT, '.agents', 'skills', 'talking-head-editor', 'scripts');

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function projectPath(projectId) {
  if (!projectId) {
    console.error('请指定 <projectId>，例如：npm run compile -- demo-sample');
    process.exit(1);
  }
  return resolveProjectDir(STUDIO_ROOT, projectId);
}

function runSubcommand(bin, args, cwd) {
  const res = spawnSync(bin, args, { cwd, stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

const { positional, flags } = parseArgs(process.argv.slice(2));
const cmd = positional[0];
const projectId = positional[1];

switch (cmd) {
  case 'init': {
    const video = flags.video;
    const srt = flags.srt;
    if (!projectId || !video || !srt) {
      console.error('用法: studio init <projectId> --video <a-roll.mp4> --srt <subs.srt> [--ratio 16:9|9:16] [--theme light]');
      process.exit(1);
    }
    const args = [
      path.join(SKILL_SCRIPTS, 'probe_project.mjs'),
      '--project', projectId,
      '--video', path.resolve(video),
      '--srt', path.resolve(srt),
    ];
    if (flags.ratio) args.push('--ratio', String(flags.ratio));
    if (flags.theme) args.push('--theme', String(flags.theme));
    if (flags.title) args.push('--title', String(flags.title));
    runSubcommand(process.execPath, ['--import', 'tsx', ...args], STUDIO_ROOT);
    break;
  }

  case 'probe-face': {
    const pDir = projectPath(projectId);
    const projPath = path.join(pDir, 'project.json');
    const project = ProjectConfigSchema.parse(JSON.parse(fs.readFileSync(projPath, 'utf8')));
    const aRollAbs = path.resolve(pDir, project.aRollPath);
    const samples = flags.samples ? Number(flags.samples) : 6;
    const face = probeSpeakerFaceZone({
      videoPath: aRollAbs,
      durationSec: project.durationSec,
      sampleCount: samples,
    });
    if (!face) {
      console.warn('⚠️ 未能自动检出人脸（请检查是否运行在 macOS 或原片是否含清晰正面人像，可人工查看 snapshots/probe-focus.png 校准）。');
      break;
    }
    const updated = ProjectConfigSchema.parse({
      ...project,
      speakerFocus: face.speakerFocus,
      faceSafeZone: face.faceSafeZone,
    });
    fs.writeFileSync(projPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
    console.log(
      `✓ 人脸安全区探针完成 (${face.detector}) -> 已更新 ${formatDisplayPath(STUDIO_ROOT, projPath)}\n` +
        `  speakerFocus: { x: ${face.speakerFocus.x}, y: ${face.speakerFocus.y} }\n` +
        `  faceSafeZone: { x: ${face.faceSafeZone.x}, y: ${face.faceSafeZone.y}, w: ${face.faceSafeZone.w}, h: ${face.faceSafeZone.h} } (检出率 ${Math.round((face.faceSafeZone.detectRate ?? 0) * 100)}%)`,
    );
    break;
  }

  case 'probe-prosody': {
    const pDir = projectPath(projectId);
    const projPath = path.join(pDir, 'project.json');
    const trPath = path.join(pDir, 'transcript.json');
    const project = ProjectConfigSchema.parse(JSON.parse(fs.readFileSync(projPath, 'utf8')));
    const transcript = TranscriptFileSchema.parse(JSON.parse(fs.readFileSync(trPath, 'utf8')));
    const aRollAbs = path.resolve(pDir, project.aRollPath);
    const prosody = probeAudioProsody(aRollAbs, transcript.cues);
    if (!prosody) {
      console.warn('⚠️ 未能提取声学韵律（请检查原片是否包含有效音频轨及 ffmpeg 是否可用）。');
      break;
    }
    const updated = TranscriptFileSchema.parse({ ...transcript, prosody });
    fs.writeFileSync(trPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
    console.log(
      `✓ 声学韵律探针完成 -> 已更新 ${formatDisplayPath(STUDIO_ROOT, trPath)}\n` +
        `  中位响度: ${prosody.medianDb} dBFS | 重音峰值: ${prosody.emphasisPeaks.length} 处 | 停顿呼吸点: ${prosody.pauseBreaks.length} 处`,
    );
    break;
  }

  case 'channel-sync': {
    const projectsRoot = resolveProjectsDir(STUDIO_ROOT);
    const ids = flags.all
      ? fs
          .readdirSync(projectsRoot, { withFileTypes: true })
          .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_'))
          .map((e) => e.name)
      : [projectId];
    if (!flags.all && !projectId) {
      console.error('用法: npm run channel-sync -- <projectId> 或 npm run channel-sync -- --all');
      process.exit(1);
    }
    let synced = 0;
    for (const id of ids) {
      const pDir = resolveProjectDir(STUDIO_ROOT, id);
      const sbPath = path.join(pDir, 'storyboard.json');
      const pjPath = path.join(pDir, 'project.json');
      if (!fs.existsSync(sbPath)) continue;
      const storyboard = StoryboardSchema.parse(JSON.parse(fs.readFileSync(sbPath, 'utf8')));
      const project = fs.existsSync(pjPath)
        ? ProjectConfigSchema.parse(JSON.parse(fs.readFileSync(pjPath, 'utf8')))
        : null;
      const res = recordEpisodeToChannel(STUDIO_ROOT, storyboard, {
        themeId: storyboard.themeId ?? project?.themeId,
        persist: true,
      });
      synced += 1;
      console.log(
        `  - ${id}: 开场=${res.entry.openingComponent ?? 'none'} | 高频=[${res.entry.topComponents.join(', ')}] | 配比(标准 ${Math.round(res.entry.modeRatios.library * 100)}% / 摄影机 ${Math.round(res.entry.modeRatios.mediaFrame * 100)}% / 定制 ${Math.round(res.entry.modeRatios.custom * 100)}%)`,
      );
      for (const w of res.budgetWarnings) {
        console.warn(`    ⚠️ ${w}`);
      }
    }
    console.log(`✓ 频道导演档案已同步 (${synced} 期) -> channel-profile.json`);
    break;
  }

  case 'suggest': {
    const pDir = projectPath(projectId);
    const trPath = path.join(pDir, 'transcript.json');
    const sbPath = path.join(pDir, 'storyboard.json');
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
    const channelProfile = loadChannelProfile(STUDIO_ROOT);
    const crossEpisodeCooldown = getCrossEpisodeCooldownComponents(channelProfile, projectId);
    const suggestions = buildProjectComponentCandidates({
      transcript,
      storyboard,
      crossEpisodeCooldown,
      topK,
    });
    const md = formatComponentCandidatesMarkdown(projectId, suggestions, { crossEpisodeCooldown });
    const outPath = path.join(pDir, 'component-candidates.md');
    fs.writeFileSync(outPath, md, 'utf8');
    console.log(
      `✓ 组件语义候选表已生成 -> ${formatDisplayPath(STUDIO_ROOT, outPath)}\n` +
        `  分析窗口: ${suggestions.length} 段（来源：${storyboard ? 'storyboard.json' : 'transcript.json'}，已内置前2镜轮换扣分${crossEpisodeCooldown.length > 0 ? ` + 跨期冷却[${crossEpisodeCooldown.join(',')}]` : ''}）`,
    );
    for (const s of suggestions.slice(0, 6)) {
      const top = s.candidates[0] ? `${s.candidates[0].id} (${s.candidates[0].reasons[0]})` : '自绘/none';
      console.log(`  - ${s.windowId} [${s.startSec.toFixed(1)}-${s.endSec.toFixed(1)}s] ${s.detectedSemantics.join(',')} -> ${top}`);
    }
    break;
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
    });
    console.log(
      `✓ 网页 2× 实证长图与 DOM 坐标采集完成：\n` +
        `  长图: ${formatDisplayPath(STUDIO_ROOT, capRes.imagePath)} (${capRes.meta.imageWidthPx}×${capRes.meta.imageHeightPx})\n` +
        `  坐标: ${formatDisplayPath(STUDIO_ROOT, capRes.targetsPath)} (已换算 ${capRes.meta.mediaFrameStops.length} 组 media-frame 百分比坐标)\n` +
        `  来源台账: ${formatDisplayPath(STUDIO_ROOT, capRes.sourcesPath)}`,
    );
    break;
  }

  case 'storyboard-md': {
    const pDir = projectPath(projectId);
    runSubcommand(
      process.execPath,
      ['--import', 'tsx', path.join(SKILL_SCRIPTS, 'render_storyboard_md.mjs'), pDir],
      STUDIO_ROOT,
    );
    break;
  }

  case 'validate': {
    const args = [path.join(SKILL_SCRIPTS, 'validate_project.mjs')];
    if (projectId) args.push('--project', projectId);
    else args.push('--all');
    if (flags.strict) args.push('--strict');
    runSubcommand(process.execPath, ['--import', 'tsx', ...args], STUDIO_ROOT);
    break;
  }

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
      omitUnusedPrimitives: Boolean(flags['omit-unused-primitives']),
    });

    console.log(
      `✓ 编译完成 -> ${formatDisplayPath(STUDIO_ROOT, res.outDir)}\n` +
        `  引擎: ${res.motionEngine} | 皮肤: ${res.themeId} | 组件: [${res.componentIds.join(', ')}]` +
        (timeline.audioTrack.length > 0 ? ` | 音效事件: ${timeline.audioTrack.length}` : ''),
    );
    console.log(`  下一步预览（不直接渲染）：npm run preview -- ${projectId}`);
    break;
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
    break;
  }

  case 'check': {
    const pDir = projectPath(projectId);
    const distDir = path.join(pDir, 'dist-hf');
    runSubcommand(HF_BIN, ['lint', distDir], STUDIO_ROOT);
    runSubcommand(HF_BIN, ['check', distDir], STUDIO_ROOT);
    break;
  }

  case 'snapshot': {
    const pDir = projectPath(projectId);
    const distDir = path.join(pDir, 'dist-hf');
    const outDir = path.join(pDir, 'snapshots');
    fs.mkdirSync(outDir, { recursive: true });
    const at = flags.at ? String(flags.at) : '1,4,8,12';
    runSubcommand(HF_BIN, ['snapshot', distDir, '--at', at, '--out', outDir], STUDIO_ROOT);
    break;
  }

  case 'review-pack': {
    const pDir = projectPath(projectId);
    const manifest = generateReviewPack({
      studioRoot: STUDIO_ROOT,
      projectDir: pDir,
      videoPath: flags.video ? String(flags.video) : undefined,
      fromSnapshots: Boolean(flags['from-snapshots']),
      intervalSec: flags.interval ? Number(flags.interval) : undefined,
    });
    const outRel = formatDisplayPath(STUDIO_ROOT, path.join(pDir, 'snapshots', 'review'));
    console.log(
      `✓ 独立终检材料包已生成 -> ${outRel}/\n` +
        `  来源: ${manifest.sourceMode} | 画幅: ${manifest.aspectRatio} | 基准段: ${manifest.baselineGroupId} | 对比段数: ${Math.max(0, manifest.groups.length - 1)}\n` +
        `  总览遮字图: ${formatDisplayPath(STUDIO_ROOT, manifest.overviewPath)}\n` +
        `  手机小屏图: ${formatDisplayPath(STUDIO_ROOT, manifest.mobilePreviewPath)}\n` +
        `  清单 JSON: ${outRel}/manifest.json（可直接交给干净上下文子代理做 A/B 双盲终检）`,
    );
    break;
  }

  case 'motion-check': {
    const pDir = projectPath(projectId);
    const res = runMotionCheck({
      projectDir: pDir,
      videoPath: flags.video ? String(flags.video) : undefined,
      crop: flags.crop ? String(flags.crop) : undefined,
    });
    console.log(
      `✓ 人物画面定格检测完成：${formatDisplayPath(STUDIO_ROOT, res.videoPath)}\n` +
        `  采样帧数: ${res.totalFrames} (${res.fps}fps) | 检测框: ${res.crop} | 已排除全屏切出段: ${res.ignoredCutawayCount}`,
    );
    if (res.frozenIntervals.length === 0) {
      console.log('  结果：未发现人物连续 ≥2 秒定格异常。');
    } else {
      console.warn(
        `  ⚠️ 检测到 ${res.frozenIntervals.length} 处疑似人物定格（连续 ≥2s 像素几乎无变化，若为静态截图/非人像区请人工复核）：`,
      );
      for (const item of res.frozenIntervals) {
        console.warn(`     - ${item.startSec.toFixed(1)}s – ${item.endSec.toFixed(1)}s（持续 ${item.durationSec.toFixed(1)}s）`);
      }
    }
    break;
  }

  case 'sfx-init-starter': {
    const outDir = resolveSfxLibDir(STUDIO_ROOT, flags.out ? String(flags.out) : undefined);
    const res = initStarterSfxLibrary(outDir);
    console.log(
      `✓ MIT 程序化入门音效库已生成 -> ${formatDisplayPath(STUDIO_ROOT, res.outDir)}/\n` +
        `  类别: ${res.categoryCount} 类 | 文件数: ${res.fileCount} 个（已统一响度至 -16 dBFS 并索引峰值 peakAt）\n` +
        `  索引: ${formatDisplayPath(STUDIO_ROOT, res.indexPath)}`,
    );
    break;
  }

  case 'sfx-build': {
    const srcDir = flags.src ? String(flags.src) : '';
    if (!srcDir) {
      console.error('用法: npm run sfx-build -- --src <原始下载目录> [--out <音效库输出目录>]');
      process.exit(1);
    }
    const outDir = resolveSfxLibDir(STUDIO_ROOT, flags.out ? String(flags.out) : undefined);
    const res = buildSfxLibrary({ sourceDir: srcDir, outDir });
    console.log(
      `✓ 音效库入库完成 -> ${formatDisplayPath(STUDIO_ROOT, res.outDir)}/\n` +
        `  入库: ${res.importedCount} 个 | 跳过: ${res.skippedCount} 个 | 索引: ${formatDisplayPath(STUDIO_ROOT, res.indexPath)}`,
    );
    if (res.harshWarnings.length > 0) {
      console.warn(`  ⚠️ 高频偏刺耳提醒（${res.harshWarnings.length} 条，建议试听后按需加入 rejects.txt）：`);
      for (const w of res.harshWarnings) {
        console.warn(`     - ${w}`);
      }
    }
    break;
  }

  case 'audio-audit': {
    const pDir = projectPath(projectId);
    const sfxLibDir = resolveSfxLibDir(STUDIO_ROOT, flags['sfx-lib'] ? String(flags['sfx-lib']) : undefined);
    const project = ProjectConfigSchema.parse(
      JSON.parse(fs.readFileSync(path.join(pDir, 'project.json'), 'utf8')),
    );
    const tlPath = path.join(pDir, 'timeline.json');
    const sbPath = path.join(pDir, 'storyboard.json');

    let clips = [];
    let durationSec = project.durationSec;

    if (fs.existsSync(tlPath)) {
      const tl = TimelineSchema.parse(JSON.parse(fs.readFileSync(tlPath, 'utf8')));
      clips = tl.audioTrack;
      durationSec = tl.durationSec;
    }

    if (clips.length === 0 && fs.existsSync(sbPath)) {
      const sb = StoryboardSchema.parse(JSON.parse(fs.readFileSync(sbPath, 'utf8')));
      durationSec = sb.durationSec;
      const index = loadSfxIndex(sfxLibDir);
      if (index && sb.audio && sb.audio.enabled !== false) {
        const rawCues = [
          ...(sb.audio.autoFromStoryboard ? deriveStructuralSfxCues(sb) : []),
          ...(sb.audio.cues ?? []),
        ];
        if (rawCues.length > 0) {
          clips = planSfxCues(rawCues, index, {
            seed: sb.audio.seed ?? 7,
            gain: sb.audio.sfxGain ?? 0.55,
          });
        }
      }
    }

    const voicePath = path.resolve(pDir, project.aRollPath);
    const outSvg = path.join(pDir, 'snapshots', 'audio', 'sfx-timeline.svg');
    const report = auditProjectSfx({
      voiceVideoOrAudioPath: voicePath,
      sfxLibDir,
      clips,
      durationSec,
      outSvgPath: outSvg,
      title: `${project.title} · 数字替耳音效体检`,
    });

    console.log(
      `✓ 数字替耳音频体检完成 -> ${formatDisplayPath(STUDIO_ROOT, outSvg)}\n` +
        `  音效数: ${report.totalClips} (主动作 ${report.mainCount}) | 密度: ${report.sfxPerMin} 个/分` +
        (report.avgMainGapSec !== null ? ` | 主动作均距: ${report.avgMainGapSec}s` : '') +
        ` | 结论: ${report.pass ? '✅ 零红灯通过' : `⚠️ 发现 ${report.warnings.length} 条提醒`}`,
    );
    for (const w of report.warnings) {
      console.warn(`  - [${w.atSec.toFixed(2)}s] ${w.message}`);
    }

    if (flags['post-mix']) {
      const defaultOut = path.join(pDir, 'output', `${project.projectId}.mp4`);
      const mixTarget =
        typeof flags['post-mix'] === 'string' ? path.resolve(flags['post-mix']) : defaultOut;
      if (!fs.existsSync(mixTarget)) {
        console.warn(`  ⚠️ 未找到混音后成片，跳过 post-mix 残差可听度复检：${formatDisplayPath(STUDIO_ROOT, mixTarget)}`);
      } else {
        const trPath = path.join(pDir, 'transcript.json');
        const trCues = fs.existsSync(trPath)
          ? TranscriptFileSchema.parse(JSON.parse(fs.readFileSync(trPath, 'utf8'))).cues
          : undefined;
        const post = auditPostMixAudio({
          mixedVideoOrAudioPath: mixTarget,
          voiceVideoOrAudioPath: voicePath,
          clips,
          durationSec,
          transcriptCues: trCues,
        });
        console.log(
          `✓ 母带后残差可听度复检完成 (${formatDisplayPath(STUDIO_ROOT, mixTarget)})\n` +
            `  对齐延迟: ${post.lagMs}ms | UNMASKED: ${post.unmaskedCount} | AUDIBLE: ${post.audibleCount} | MASKED: ${post.maskedCount}/${post.totalCues} (${Math.round(post.maskedRatio * 100)}%)` +
            (post.speechGapCount !== null ? ` | 字幕气口: ${post.speechGapCount} 处` : '') +
            ` | 结论: ${post.pass ? '✅ 通过' : `⚠️ ${post.warnings.length} 条提醒`}`,
        );
        for (const pw of post.warnings) {
          console.warn(`  - ${pw}`);
        }
      }
    }
    break;
  }

  case 'audio-mix': {
    const pDir = projectPath(projectId);
    const sfxLibDir = resolveSfxLibDir(STUDIO_ROOT, flags['sfx-lib'] ? String(flags['sfx-lib']) : undefined);
    const project = ProjectConfigSchema.parse(
      JSON.parse(fs.readFileSync(path.join(pDir, 'project.json'), 'utf8')),
    );
    const tlPath = path.join(pDir, 'timeline.json');
    const tl = fs.existsSync(tlPath)
      ? TimelineSchema.parse(JSON.parse(fs.readFileSync(tlPath, 'utf8')))
      : null;

    const defaultRendered = path.join(pDir, 'output', `${project.projectId}.mp4`);
    const fallbackARoll = path.resolve(pDir, project.aRollPath);
    const videoPath = flags.video
      ? path.resolve(String(flags.video))
      : fs.existsSync(defaultRendered)
        ? defaultRendered
        : fallbackARoll;
    const outVideoPath = flags.out
      ? path.resolve(String(flags.out))
      : path.join(pDir, 'output', `${project.projectId}-mastered.mp4`);

    let bgm = tl?.audioMix?.bgm;
    if (flags.bgm) {
      bgm = BgmConfigSchema.parse({
        ...(bgm ?? {}),
        src: path.resolve(String(flags.bgm)),
        ...(flags.diff ? { diffDb: Number(flags.diff) } : {}),
      });
    } else if (bgm && flags.diff) {
      bgm = { ...bgm, diffDb: Number(flags.diff) };
    }

    const res = mixProjectAudio({
      videoPath,
      outVideoPath,
      projectDir: pDir,
      durationSec: tl?.durationSec ?? project.durationSec,
      clips: tl?.audioTrack ?? [],
      sfxLibDir,
      bgm,
      dryRun: Boolean(flags.dry),
    });

    if (res.dryRun) {
      console.log(
        `✓ 响度预检完成（--dry 未写入视频）：\n` +
          `  人声+音效: ${res.voiceLufs.toFixed(2)} LUFS` +
          (res.hasBgm && res.bgmLufs !== undefined
            ? ` | BGM 原响度: ${res.bgmLufs.toFixed(2)} LUFS → 自动增益 ${res.bgmGainDb} dB`
            : ' | 无 BGM'),
      );
    } else {
      console.log(
        `✓ 离线混音与响度母带完成 -> ${formatDisplayPath(STUDIO_ROOT, res.outVideoPath)}\n` +
          `  音效条数: ${res.sfxCount} | BGM: ${res.hasBgm ? `已闪避混入 (增益 ${res.bgmGainDb} dB)` : '无'}\n` +
          `  最终实测: ${res.finalLufs?.toFixed(2)} LUFS` +
          (res.finalTruePeakDb !== null && res.finalTruePeakDb !== undefined
            ? ` / True Peak ${res.finalTruePeakDb.toFixed(2)} dBFS`
            : '') +
          (res.loudnormMode ? ` [${res.loudnormMode}]` : ''),
      );
    }
    break;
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
    const workers = flags.workers ? String(flags.workers) : '1';
    const args = ['render', distDir, '--output', outputFile, '--workers', workers];
    if (flags.theme) {
      args.push('--variables', JSON.stringify({ theme: String(flags.theme) }));
    }
    runSubcommand(HF_BIN, args, STUDIO_ROOT);

    // Phase 2 offline audio post-mix (keeps Chromium render clean & avoids audio-tag font stalls)
    const tlPath = path.join(pDir, 'timeline.json');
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
    break;
  }

  case 'clean': {
    if (flags.all) {
      const projectsRoot = resolveProjectsDir(STUDIO_ROOT);
      if (!fs.existsSync(projectsRoot)) {
        console.log(`项目目录不存在，无需清理：${formatDisplayPath(STUDIO_ROOT, projectsRoot)}`);
        break;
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
      break;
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
        `✓ ${projectId} 无需清理（dist-hf/ 与 snapshots/ 不存在，释放 0.00 MB）`,
      );
    } else {
      console.log(
        `✓ 已清理 ${formatDisplayPath(STUDIO_ROOT, pDir)} 下的 [${res.removedDirs.join(', ')}]，释放 ${formatBytesAsMb(res.freedBytes)}（已保留 assets/、output/、custom-components/ 及全部工程稿）`,
      );
    }
    break;
  }

  default:
    console.log(
      [
        'ai-talking-head-studio CLI',
        '',
        '  init <id> --video <a-roll.mp4> --srt <subs.srt> [--ratio 16:9|9:16] [--theme light]',
        '  probe-face <id> [--samples 6]          运行本机人脸安全区探针并回写 speakerFocus / faceSafeZone',
        '  probe-prosody <id>                     提取口播声学重音峰值、停顿呼吸点与语速分布到 transcript.json',
        '  channel-sync <id> | --all              将已编排分镜同步至频道导演记忆 channel-profile.json（跨期防重复）',
        '  suggest <id> [--top 3]                 按口播语义 + 前2镜轮换 + 跨期冷却生成组件候选表',
        '  capture-page <id> --url <url> --slug <name> [--selectors "..."]  抓 2× 网页长图 + DOM 实测坐标',
        '  storyboard-md <id>                     生成人类可读分镜审阅表 + 待用户补充信息清单',
        '  validate [id] [--strict]               运行 Zod + token-lint + 镜尾/轮换/人脸闸 + license-guard',
        '  compile <id> [--theme ...] [--engine]  编译已审核分镜为 HyperFrames 工程（不渲染）',
        '  preview <id>                           启动 HyperFrames 交互式浏览器预览',
        '  check <id>                             运行 HyperFrames lint + check 质量门禁',
        '  snapshot <id> --at 1,4,8               截取关键帧 PNG 做视觉自检',
        '  review-pack <id> [--from-snapshots]    生成 A/B 双向对比条带 + 遮字 PPT 总图 + 手机小屏图',
        '  motion-check <id> [--video <mp4>]      像素差分自动检测人物画面是否定格卡死',
        '  sfx-init-starter [--out <dir>]         一键生成零版权 MIT 程序化入门音效库（18 类×4 变体）',
        '  sfx-build --src <raw> [--out <dir>]    将下载的 Kenney CC0 / Mixkit 音效统一响度、测峰并入库',
        '  audio-audit <id> [--post-mix [mp4]]    运行数字替耳体检（支持 --post-mix 母带后残差可听度复检）',
        '  audio-mix <id> [--bgm <path>] [--dry]  离线混音（2-pass 线性 loudnorm + BGM 闪避 + -14 LUFS）',
        '  render <id> [--output ...] [--workers] 仅在用户预览确认后按需渲染最终 MP4（有音轨自动混音）',
        '  clean <id> | --all                     仅清理 dist-hf/ 与 snapshots/ 缓存，释放磁盘空间',
        '',
        '环境变量：STUDIO_PROJECTS_DIR=<path>     可选，将 projects/ 指向外置目录（如外接硬盘）',
        '          STUDIO_SFX_LIB=<path>          可选，指向本地商用安全音效库目录（默认 assets/sfx-lib）',
      ].join('\n'),
    );
    break;
}
