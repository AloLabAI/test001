import fs from 'node:fs';
import path from 'node:path';
import {
  RoughCutMapSchema,
  RoughCutPlanSchema,
} from '../../packages/schema/src/index.ts';
import {
  alignEnhancedAudioToVideo,
  applyAnchorSafeSnap,
  auditJumpCutSeamsWithAsr,
  auditRoughCutPlan,
  buildAudioPreviewPackage,
  buildRoughCutMap,
  buildSubtitlesFromWords,
  buildTakesPackedMarkdown,
  formatDisplayPath,
  formatSecToClock,
  generateImpromptuReviewMarkdown,
  loadAcousticTrackFromMedia,
  loadChannelTasteRules,
  loadTermDictionary,
  lookupEditedTimestamp,
  mapTextOverridesToEditedTimeline,
  measureJumpCutPauseSec,
  parseImpromptuReviewMarkdown,
  parseSrt,
  parseTimecodeToSec,
  parseWhisperWordsJson,
  probeRoughCutSourceMeta,
  probeVideoHealth,
  remapWordsToEditedTimeline,
  renderRoughCutProject,
  resolveProjectDir,
  transcribeOrLoadCachedWords,
} from '../../packages/compiler/src/index.ts';
import { STUDIO_ROOT } from './context.mjs';

function resolveRoughCutProjectDir(projectId) {
  if (!projectId) {
    console.error(
      [
        '用法: npm run rough-cut -- <subcommand> <projectId> [options]',
        '',
        '  prepare <id> --video <raw.mp4> [--enhanced-audio <v.mp3>] [--script <script.md>] [--words-json <w.json>] [--model large-v3-turbo]',
        '  check <id> [--seam-asr] [--model large-v3-turbo]',
        '  snap <id> [--apply]',
        '  preview-audio <id> [--chunk-sec 120]',
        '  map <id> <time1> [time2...]',
        '  sync-review <id>',
        '  render <id> [--force] [--hw] [--fix-vfr]',
      ].join('\n'),
    );
    process.exit(1);
  }
  return resolveProjectDir(STUDIO_ROOT, projectId);
}

function loadRoughCutPlan(pDir) {
  const planPath = path.join(pDir, 'rough-cut', 'cut-plan.json');
  if (!fs.existsSync(planPath)) {
    console.error(`未找到粗剪清单：${formatDisplayPath(STUDIO_ROOT, planPath)}（请先运行 rough-cut prepare）`);
    process.exit(1);
  }
  return {
    planPath,
    plan: RoughCutPlanSchema.parse(JSON.parse(fs.readFileSync(planPath, 'utf8'))),
  };
}

function loadCachedSourceWords(pDir) {
  const cachePath = path.join(pDir, 'rough-cut', 'whisper-words.json');
  if (!fs.existsSync(cachePath)) return [];
  try {
    return parseWhisperWordsJson(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    return [];
  }
}

function resolveAnalysisAudioPath(pDir, plan) {
  if (plan.enhancedAudio?.alignedWavPath) {
    const abs = path.isAbsolute(plan.enhancedAudio.alignedWavPath)
      ? plan.enhancedAudio.alignedWavPath
      : path.resolve(pDir, plan.enhancedAudio.alignedWavPath);
    if (fs.existsSync(abs)) return abs;
  }
  return path.isAbsolute(plan.sourceVideo) ? plan.sourceVideo : path.resolve(pDir, plan.sourceVideo);
}

function extractExtraScriptTerms(scriptText) {
  if (!scriptText) return [];
  const latinMatches = scriptText.match(/[A-Za-z][A-Za-z0-9.+-]{1,24}/g) ?? [];
  return Array.from(new Set(latinMatches)).slice(0, 20);
}

export function handleRoughCutCommand(cmd, subAction, positional, flags) {
  if (cmd !== 'rough-cut') return false;

  const projectId = positional[2];

  switch (subAction) {
    case 'prepare': {
      const pDir = resolveRoughCutProjectDir(projectId);
      const rawVideo = flags.video ? path.resolve(String(flags.video)) : '';
      if (!rawVideo || !fs.existsSync(rawVideo)) {
        console.error('用法: npm run rough-cut -- prepare <projectId> --video <raw.mp4> [--enhanced-audio <v.mp3>] [--script <script.md>] [--words-json <w.json>] [--model large-v3-turbo]');
        process.exit(1);
      }

      const rcDir = path.join(pDir, 'rough-cut');
      fs.mkdirSync(rcDir, { recursive: true });

      const meta = probeRoughCutSourceMeta(rawVideo);
      const health = probeVideoHealth({
        videoPath: rawVideo,
        rFrameRate: meta.rFrameRate,
        avgFrameRate: meta.avgFrameRate,
        durationSec: meta.durationSec,
      });

      let enhancedAudioMeta;
      let asrMediaPath = rawVideo;
      if (flags['enhanced-audio']) {
        const enhAbs = path.resolve(String(flags['enhanced-audio']));
        const alignedWavAbs = path.join(rcDir, 'voice-aligned.wav');
        const alignRes = alignEnhancedAudioToVideo({
          sourceVideoPath: rawVideo,
          enhancedAudioPath: enhAbs,
          outWavPath: alignedWavAbs,
        });
        enhancedAudioMeta = {
          path: enhAbs,
          offsetMs: alignRes.offsetMs,
          alignedWavPath: 'rough-cut/voice-aligned.wav',
          threePointSpreadMs: alignRes.threePointSpreadMs,
          ...(alignRes.driftWarning ? { driftWarning: alignRes.driftWarning } : {}),
        };
        asrMediaPath = alignedWavAbs;
        console.log(
          `✓ 增强人声互相关对齐完成：offset=${alignRes.offsetMs >= 0 ? '+' : ''}${alignRes.offsetMs}ms（三点极差 ${alignRes.threePointSpreadMs}ms）-> ${formatDisplayPath(STUDIO_ROOT, alignedWavAbs)}`,
        );
        if (alignRes.driftWarning) {
          console.warn(`  ${alignRes.driftWarning}`);
        }
      }

      let scriptAbs;
      let scriptText = '';
      if (flags.script) {
        scriptAbs = path.resolve(String(flags.script));
        if (!fs.existsSync(scriptAbs)) {
          console.error(`找不到逐字稿文件：${scriptAbs}`);
          process.exit(1);
        }
        scriptText = fs.readFileSync(scriptAbs, 'utf8');
      }

      const termDict = loadTermDictionary(pDir);
      const cacheWordsPath = path.join(rcDir, 'whisper-words.json');
      const asrRes = transcribeOrLoadCachedWords({
        studioRoot: STUDIO_ROOT,
        mediaPath: asrMediaPath,
        cacheJsonPath: cacheWordsPath,
        model: flags.model ? String(flags.model) : undefined,
        language: flags.language ? String(flags.language) : 'zh',
        externalWordsJsonPath: flags['words-json'] ? path.resolve(String(flags['words-json'])) : undefined,
        termDictionary: termDict,
        extraPromptTerms: extractExtraScriptTerms(scriptText),
      });

      const packed = buildTakesPackedMarkdown(asrRes.words, {
        projectId,
        scriptSummary: scriptAbs ? formatDisplayPath(STUDIO_ROOT, scriptAbs) : undefined,
      });
      const packedPath = path.join(rcDir, 'takes-packed.md');
      fs.writeFileSync(packedPath, packed.markdown, 'utf8');

      let reviewScriptPath = null;
      if (!scriptAbs) {
        const reviewMd = generateImpromptuReviewMarkdown(asrRes.words, {
          projectId,
          termDictionary: termDict,
        });
        reviewScriptPath = path.join(rcDir, 'review-script.md');
        fs.writeFileSync(reviewScriptPath, reviewMd, 'utf8');
      }

      const planPath = path.join(rcDir, 'cut-plan.json');
      if (!fs.existsSync(planPath) || flags.reset) {
        const firstText = packed.phrases[0]?.text.slice(0, 8) ?? '';
        const lastText = packed.phrases[packed.phrases.length - 1]?.text.slice(-8) ?? '';
        const initialPlan = RoughCutPlanSchema.parse({
          version: '1.0',
          projectId,
          sourceVideo: rawVideo,
          sourceFingerprint: {
            sizeBytes: meta.sizeBytes,
            mtimeMs: meta.mtimeMs,
            durationSec: meta.durationSec,
            width: meta.width,
            height: meta.height,
            fps: meta.fps,
          },
          ...(enhancedAudioMeta ? { enhancedAudio: enhancedAudioMeta } : {}),
          ...(scriptAbs ? { scriptPath: scriptAbs } : {}),
          scriptMode: scriptAbs ? 'with-script' : 'impromptu',
          approvedByUser: false,
          segments: [
            {
              id: 'rc-01',
              kind: 'keep',
              srcStartSec: 0,
              srcEndSec: meta.durationSec,
              ...(firstText ? { anchorStartText: firstText } : {}),
              ...(lastText ? { anchorEndText: lastText } : {}),
              cutType: 'clean-boundary',
              reason: '初始全片占位段（待大模型对照逐字稿/takes-packed.md 编排粗剪切点）',
            },
          ],
          notes: [
            '严禁脚本代做口误删留判断；请由大模型对照逐字稿与 takes-packed.md 细化 segments/droppedItems 后运行 check 与 preview-audio。',
          ],
        });
        fs.writeFileSync(planPath, JSON.stringify(initialPlan, null, 2) + '\n', 'utf8');
      }

      console.log(
        `✓ 阶段 0 粗剪前置准备完成：${formatDisplayPath(STUDIO_ROOT, rcDir)}/\n` +
          `  原片: ${meta.width}×${meta.height} @ ${meta.fps}fps (${formatSecToClock(meta.durationSec)})\n` +
          `  词级转写: ${asrRes.words.length} 词 (${asrRes.backend}/${asrRes.model}${asrRes.fromCache ? '，命中缓存' : ''}) -> ${formatDisplayPath(STUDIO_ROOT, cacheWordsPath)}\n` +
          `  压缩视图: ${formatDisplayPath(STUDIO_ROOT, packedPath)} (${packed.phrases.length} 条短语)\n` +
          (reviewScriptPath ? `  即兴审稿单: ${formatDisplayPath(STUDIO_ROOT, reviewScriptPath)}\n` : '') +
          `  粗剪清单: ${formatDisplayPath(STUDIO_ROOT, planPath)}`,
      );
      if (health.frameRate.warning) console.warn(`  ${health.frameRate.warning}`);
      if (health.duplicateFrames.warning) console.warn(`  ${health.duplicateFrames.warning}`);

      const roughCutRules = loadChannelTasteRules(STUDIO_ROOT).filter(
        (r) => r.category === 'rough-cut' || r.category === 'pacing',
      );
      if (roughCutRules.length > 0) {
        console.log(`  生效粗剪/节奏偏好 (${roughCutRules.length} 条)：`);
        for (const r of roughCutRules) {
          console.log(`    - [${r.category}] ${r.rule}`);
        }
      }
      console.log(
        `  下一步：由大模型阅读 takes-packed.md${scriptAbs ? ' 与逐字稿' : ''} 编写 rough-cut/cut-plan.json，随后运行 npm run rough-cut -- check ${projectId}`,
      );
      return true;
    }

    case 'check':
    case 'snap': {
      const pDir = resolveRoughCutProjectDir(projectId);
      const { planPath, plan } = loadRoughCutPlan(pDir);
      const words = loadCachedSourceWords(pDir);
      const audioPath = resolveAnalysisAudioPath(pDir, plan);
      const track = loadAcousticTrackFromMedia(audioPath);

      const report = auditRoughCutPlan({ plan, track, words });
      let seamsChecked = 0;
      if (subAction === 'check' && flags['seam-asr']) {
        const termDict = loadTermDictionary(pDir);
        const seamRes = auditJumpCutSeamsWithAsr({
          studioRoot: STUDIO_ROOT,
          mediaPath: audioPath,
          plan,
          words,
          termDictionary: termDict,
          model: flags.model ? String(flags.model) : undefined,
        });
        seamsChecked = seamRes.seamsChecked;
        report.issues.push(...seamRes.issues);
        if (seamRes.skippedReason) {
          console.warn(`  ⚠️ ${seamRes.skippedReason}`);
        }
      }

      const auditPath = path.join(pDir, 'rough-cut', 'audit-report.json');
      fs.writeFileSync(auditPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

      if (subAction === 'snap') {
        console.log(
          `✓ 中文声学三件套切点建议（共 ${report.keepSegmentCount} 保留段，${report.jumpCutCount} 处跳接，产生 ${report.suggestions.length} 条微调建议）：`,
        );
        if (report.suggestions.length === 0) {
          console.log('  所有下刀点已处于安全静音区间，无需挪动。');
        } else {
          for (const s of report.suggestions) {
            const pauseInfo =
              s.beforePauseSec !== undefined && s.afterPauseSec !== undefined
                ? `（跳接停顿 ${s.beforePauseSec.toFixed(2)}s → ${s.afterPauseSec.toFixed(2)}s）`
                : '';
            console.log(`  - ${s.segmentId}: ${s.reasons.join('；')}${pauseInfo}`);
          }
        }
        if (flags.apply && report.suggestions.length > 0) {
          const applied = applyAnchorSafeSnap(plan, report.suggestions);
          applied.plan.approvedByUser = false;
          fs.writeFileSync(planPath, JSON.stringify(applied.plan, null, 2) + '\n', 'utf8');
          console.log(
            `  ✓ 已按时间戳锚点安全回写 ${applied.appliedCount} 段 -> ${formatDisplayPath(STUDIO_ROOT, planPath)}（approvedByUser 已重置为 false，请重新听审）`,
          );
          for (const sk of applied.skipped) {
            console.warn(`    ⚠️ 跳过：${sk}`);
          }
        } else if (report.suggestions.length > 0) {
          console.log(
            `  ℹ️ 默认只打印建议、不修改文件；人工/大模型复核无误后可加 --apply 回写，或手动微调 cut-plan.json。`,
          );
        }
        return true;
      }

      console.log(
        `✓ 粗剪声学与接缝体检完成（${report.keepSegmentCount} 保留段 / ${report.jumpCutCount} 跳接点` +
          (seamsChecked > 0 ? ` / 已单独转写扫雷 ${seamsChecked} 处接缝` : '') +
          `）：${report.issues.length === 0 ? '✅ 零告警' : `⚠️ 发现 ${report.issues.length} 条风险`}`,
      );
      for (const issue of report.issues) {
        const prefix = issue.level === 'error' ? '❌' : '⚠️';
        const loc =
          issue.atEditedSec !== undefined
            ? `成片 ${formatSecToClock(issue.atEditedSec)} / 原片 ${issue.atSrcSec.toFixed(2)}s`
            : `原片 ${issue.atSrcSec.toFixed(2)}s`;
        console.log(`  ${prefix} [${issue.kind}] (${loc}) ${issue.message}`);
      }
      if (report.suggestions.length > 0) {
        console.log(
          `  💡 有 ${report.suggestions.length} 处边界建议位置，可运行 npm run rough-cut -- snap ${projectId} 查看对比。`,
        );
      }
      console.log(`  下一步：运行纯音频先行预览 npm run rough-cut -- preview-audio ${projectId}`);
      return true;
    }

    case 'preview-audio': {
      const pDir = resolveRoughCutProjectDir(projectId);
      const { plan } = loadRoughCutPlan(pDir);
      const words = loadCachedSourceWords(pDir);
      const audioPath = resolveAnalysisAudioPath(pDir, plan);
      const srcDur =
        plan.sourceFingerprint?.durationSec ??
        Math.max(...plan.segments.map((s) => s.srcEndSec), 1);

      let auditReport = null;
      const auditPath = path.join(pDir, 'rough-cut', 'audit-report.json');
      const pauseByNext = new Map();
      if (fs.existsSync(auditPath)) {
        try {
          auditReport = JSON.parse(fs.readFileSync(auditPath, 'utf8'));
        } catch {
          auditReport = null;
        }
      }
      try {
        const track = loadAcousticTrackFromMedia(audioPath);
        if (!auditReport) {
          auditReport = auditRoughCutPlan({ plan, track, words });
        }
        for (let i = 1; i < plan.segments.length; i += 1) {
          const prev = plan.segments[i - 1];
          const cur = plan.segments[i];
          if (prev.kind === 'keep' && cur.kind === 'keep' && cur.srcStartSec - prev.srcEndSec > 0.02) {
            pauseByNext.set(cur.id, measureJumpCutPauseSec(track, prev.srcEndSec, cur.srcStartSec));
          }
        }
      } catch {
        // Proceed gracefully if acoustic inspection cannot run
      }

      const cutMap = buildRoughCutMap(plan, {
        sourceDurationSec: srcDur,
        measuredPauseByNextSegmentId: pauseByNext,
      });
      const editedWords = remapWordsToEditedTimeline(words, cutMap, plan.textOverrides);
      const aspectRatio =
        plan.sourceFingerprint && plan.sourceFingerprint.height > plan.sourceFingerprint.width
          ? '9:16'
          : '16:9';
      const editedSubs = buildSubtitlesFromWords(editedWords, {
        aspectRatio,
        seamTimestampsSec: cutMap.jumpCuts.map((jc) => jc.atSec),
        textOverrides: mapTextOverridesToEditedTimeline(plan.textOverrides, cutMap),
        termDictionary: loadTermDictionary(pDir),
      });

      const res = buildAudioPreviewPackage({
        sourceAudioOrVideoPath: audioPath,
        plan,
        cutMap,
        editedCues: editedSubs.cues,
        projectDir: pDir,
        auditReport,
        chunkSec: flags['chunk-sec'] ? Number(flags['chunk-sec']) : 120,
      });

      console.log(
        `✓ 门禁 0 纯音频先行预览已生成（时长 ${formatSecToClock(res.durationSec)}，接缝淡变 ${res.seamFadeCount} 处）：\n` +
          `  交互听审页: ${formatDisplayPath(STUDIO_ROOT, res.reviewHtmlPath)}\n` +
          `  完整音频: ${formatDisplayPath(STUDIO_ROOT, res.fullMp3Path)}\n` +
          `  2 分钟分块: ${res.chunkPaths.map((p) => path.basename(p)).join(', ')}\n` +
          `  🛑 请从 00:00 完整听审（或点击 review.html 逐一试听跳接点）；发现问题可用 npm run rough-cut -- map ${projectId} <MM:SS> 反查原片微调；\n` +
          `     全部通过后将 rough-cut/cut-plan.json 的 approvedByUser 设为 true，再运行 npm run rough-cut -- render ${projectId}`,
      );
      return true;
    }

    case 'map': {
      const pDir = resolveRoughCutProjectDir(projectId);
      const times = positional.slice(3);
      if (times.length === 0) {
        console.error('用法: npm run rough-cut -- map <projectId> <time1> [time2...]  (例如 04:12 8:05.5)');
        process.exit(1);
      }

      const cutMapPath = path.join(pDir, 'rough-cut', 'cut-map.json');
      let cutMap;
      if (fs.existsSync(cutMapPath)) {
        cutMap = RoughCutMapSchema.parse(JSON.parse(fs.readFileSync(cutMapPath, 'utf8')));
      } else {
        const { plan } = loadRoughCutPlan(pDir);
        const srcDur =
          plan.sourceFingerprint?.durationSec ??
          Math.max(...plan.segments.map((s) => s.srcEndSec), 1);
        cutMap = buildRoughCutMap(plan, { sourceDurationSec: srcDur });
      }

      const sourceWords = loadCachedSourceWords(pDir);
      const editedSrtPath = path.join(pDir, 'rough-cut', 'edited-subtitles.srt');
      const editedCues = fs.existsSync(editedSrtPath)
        ? parseSrt(fs.readFileSync(editedSrtPath, 'utf8'))
        : buildSubtitlesFromWords(remapWordsToEditedTimeline(sourceWords, cutMap), {
            termDictionary: loadTermDictionary(pDir),
          }).cues;

      for (const rawTime of times) {
        const querySec = parseTimecodeToSec(rawTime);
        const res = lookupEditedTimestamp(cutMap, querySec, { sourceWords, editedCues });
        if (res.outOfRange || !res.segment) {
          console.log(`${rawTime} → 超出粗剪成片总长 ${formatSecToClock(cutMap.editedDurationSec)}`);
          continue;
        }
        const seg = res.segment;
        if (seg.kind === 'gap') {
          console.log(
            `${rawTime} → 段 ${seg.id} [gap] 第 ${res.localSec.toFixed(2)}s（共 ${seg.durationSec.toFixed(2)}s，无口播）`,
          );
          continue;
        }
        console.log(
          `${rawTime} → 段 ${seg.id} [${seg.kind}] 原片 ${res.srcSec?.toFixed(2)}s（源区间 ${seg.srcStartSec.toFixed(2)}–${seg.srcEndSec.toFixed(2)}s，成片 ${formatSecToClock(seg.editedStartSec)} 起）`,
        );
        for (const item of res.nearbyCues) {
          console.log(
            `    ${item.active ? '▶' : ' '} ${formatSecToClock(item.cue.startSec)}–${formatSecToClock(item.cue.endSec)}  ${item.cue.text}`,
          );
        }
        if (res.nearbyWords.length > 0) {
          console.log(
            `    原片字级: ${res.nearbyWords.map((w) => `${w.word}@${w.startSec.toFixed(2)}`).join(' ')}`,
          );
        }
      }
      return true;
    }

    case 'sync-review': {
      const pDir = resolveRoughCutProjectDir(projectId);
      const { planPath, plan } = loadRoughCutPlan(pDir);
      const reviewPath = path.join(pDir, 'rough-cut', 'review-script.md');
      if (!fs.existsSync(reviewPath)) {
        console.error(`找不到即兴审稿单：${formatDisplayPath(STUDIO_ROOT, reviewPath)}`);
        process.exit(1);
      }
      const words = loadCachedSourceWords(pDir);
      const origPacked = buildTakesPackedMarkdown(words, { projectId });
      const parsed = parseImpromptuReviewMarkdown(
        fs.readFileSync(reviewPath, 'utf8'),
        plan,
        origPacked.phrases,
        loadTermDictionary(pDir),
      );
      fs.writeFileSync(planPath, JSON.stringify(parsed.plan, null, 2) + '\n', 'utf8');
      console.log(
        `✓ 已从审稿单同步粗剪清单 -> ${formatDisplayPath(STUDIO_ROOT, planPath)}\n` +
          `  保留短语: ${parsed.keptLineCount} 条 -> 合并为 ${parsed.plan.segments.length} 个保留段 | 删除: ${parsed.droppedLineCount} 条 | 仅改字幕错字: ${parsed.overrideCount} 处\n` +
          `  下一步：运行 npm run rough-cut -- check ${projectId} 与 preview-audio ${projectId}`,
      );
      return true;
    }

    case 'render': {
      const pDir = resolveRoughCutProjectDir(projectId);
      const { plan } = loadRoughCutPlan(pDir);
      const words = loadCachedSourceWords(pDir);
      const audioPath = resolveAnalysisAudioPath(pDir, plan);
      const pauseByNext = new Map();
      try {
        const track = loadAcousticTrackFromMedia(audioPath);
        for (let i = 1; i < plan.segments.length; i += 1) {
          const prev = plan.segments[i - 1];
          const cur = plan.segments[i];
          if (prev.kind === 'keep' && cur.kind === 'keep' && cur.srcStartSec - prev.srcEndSec > 0.02) {
            pauseByNext.set(cur.id, measureJumpCutPauseSec(track, prev.srcEndSec, cur.srcStartSec));
          }
        }
      } catch {
        // Optional acoustic pause telemetry
      }

      const res = renderRoughCutProject({
        projectDir: pDir,
        plan,
        sourceWords: words,
        force: Boolean(flags.force),
        useHardwareEncoder: Boolean(flags.hw),
        fixVfr: Boolean(flags['fix-vfr']),
        measuredPauseByNextSegmentId: pauseByNext,
      });

      console.log(
        `✓ 粗剪成片与下游交接产物已生成：\n` +
          `  成片视频: ${formatDisplayPath(STUDIO_ROOT, res.editedVideoPath)} (${formatSecToClock(res.cutMap.editedDurationSec)}，原片 ${formatSecToClock(res.cutMap.sourceDurationSec)}，净删 ${res.cutMap.removedDurationSec.toFixed(1)}s)\n` +
          `  分段缓存: 命中 ${res.cacheHits} 段 / 新编码 ${res.cacheMisses} 段\n` +
          `  字级字幕: ${formatDisplayPath(STUDIO_ROOT, res.editedSrtPath)} + ${formatDisplayPath(STUDIO_ROOT, res.editedWordsPath)}\n` +
          `  交接地图: ${formatDisplayPath(STUDIO_ROOT, res.cutMapPath)}（跳接点 ${res.cutMap.jumpCuts.length} 处）| 锁定清单: ${formatDisplayPath(STUDIO_ROOT, res.lockedPlanPath)}` +
          (res.cutMap.loudness
            ? `\n  实测响度: ${res.cutMap.loudness.integratedLufs.toFixed(2)} LUFS` +
              (res.cutMap.loudness.truePeakDb !== null
                ? ` / True Peak ${res.cutMap.loudness.truePeakDb.toFixed(2)} dBFS`
                : '')
            : ''),
      );
      for (const w of res.warnings) {
        console.warn(`  ${w}`);
      }
      console.log(
        `  下一步直通精剪阶段 1：npm run init -- ${projectId} --from-rough-cut --theme matte-charcoal`,
      );
      return true;
    }

    default: {
      resolveRoughCutProjectDir('');
      return true;
    }
  }
}
