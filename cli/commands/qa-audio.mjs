import fs from 'node:fs';
import path from 'node:path';
import {
  BgmConfigSchema,
  ProjectConfigSchema,
  StoryboardSchema,
  TimelineSchema,
  TranscriptFileSchema,
} from '../../packages/schema/src/index.ts';
import {
  auditPostMixAudio,
  auditProjectSfx,
  buildSfxLibrary,
  deriveStructuralSfxCues,
  formatDisplayPath,
  generateReviewPack,
  initStarterSfxLibrary,
  loadSfxIndex,
  mixProjectAudio,
  planSfxCues,
  resolveSfxLibDir,
  runMotionCheck,
} from '../../packages/compiler/src/index.ts';
import { projectPath, STUDIO_ROOT } from './context.mjs';

export function handleQaAudioCommand(cmd, projectId, flags) {
  switch (cmd) {
    case 'review-pack': {
      const pDir = projectPath(projectId);
      const segmentIds =
        typeof flags.segs === 'string'
          ? String(flags.segs)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
      const manifest = generateReviewPack({
        studioRoot: STUDIO_ROOT,
        projectDir: pDir,
        videoPath: flags.video ? String(flags.video) : undefined,
        fromSnapshots: Boolean(flags['from-snapshots']),
        intervalSec: flags.interval ? Number(flags.interval) : undefined,
        segmentIds,
      });
      const outRel = formatDisplayPath(STUDIO_ROOT, path.join(pDir, 'snapshots', 'review'));
      console.log(
        `✓ 独立终检材料包已生成 -> ${outRel}/\n` +
          `  来源: ${manifest.sourceMode} | 画幅: ${manifest.aspectRatio} | 基准段: ${manifest.baselineGroupId} | 对比段数: ${Math.max(0, manifest.groups.length - 1)}\n` +
          `  总览遮字图: ${formatDisplayPath(STUDIO_ROOT, manifest.overviewPath)}\n` +
          `  手机小屏图: ${formatDisplayPath(STUDIO_ROOT, manifest.mobilePreviewPath)}\n` +
          `  清单 JSON: ${outRel}/manifest.json（可直接交给干净上下文子代理做 A/B 双盲终检）`,
      );
      return true;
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
      return true;
    }

    case 'sfx-init-starter': {
      const outDir = resolveSfxLibDir(STUDIO_ROOT, flags.out ? String(flags.out) : undefined);
      const res = initStarterSfxLibrary(outDir);
      console.log(
        `✓ MIT 程序化入门音效库已生成 -> ${formatDisplayPath(STUDIO_ROOT, res.outDir)}/\n` +
          `  类别: ${res.categoryCount} 类 | 文件数: ${res.fileCount} 个（已统一响度至 -16 dBFS 并索引峰值 peakAt）\n` +
          `  索引: ${formatDisplayPath(STUDIO_ROOT, res.indexPath)}`,
      );
      return true;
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
      return true;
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
      return true;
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
      return true;
    }

    default:
      return false;
  }
}
