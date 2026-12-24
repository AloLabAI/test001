import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_SPEAKER_LAYOUT_PRESETS,
  ProjectConfigSchema,
  RoughCutMapSchema,
  SpeakerLayoutPresetSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../../packages/schema/src/index.ts';
import {
  addChannelTasteRule,
  formatCompactTranscriptJson,
  formatDisplayPath,
  loadChannelProfile,
  loadChannelTasteRules,
  probeAudioProsody,
  probeSpeakerFaceZone,
  recordEpisodeToChannel,
  resolveProjectDir,
  resolveProjectsDir,
  setSpeakerLayoutDisabled,
  setComponentTier,
  formatComponentTiersMarkdown,
  listAllCatalogEntries,
  COMPONENT_TIER_LABELS,
} from '../../packages/compiler/src/index.ts';
import {
  printPromotableHints,
  projectPath,
  runSubcommand,
  SKILL_SCRIPTS,
  STUDIO_ROOT,
} from './context.mjs';

export function handleIngestCommand(cmd, projectId, positional, flags) {
  switch (cmd) {
    case 'init': {
      let video = flags.video ? path.resolve(String(flags.video)) : '';
      let srt = flags.srt ? path.resolve(String(flags.srt)) : '';
      let wordsJson = flags['words-json'] ? path.resolve(String(flags['words-json'])) : '';
      let cutMapPath = flags['cut-map'] ? path.resolve(String(flags['cut-map'])) : '';

      if (flags['from-rough-cut']) {
        if (!projectId) {
          console.error('用法: npm run init -- <projectId> --from-rough-cut [--theme matte-charcoal] [--ratio 16:9|9:16]');
          process.exit(1);
        }
        const pDir = resolveProjectDir(STUDIO_ROOT, projectId);
        const rcMapAbs = path.join(pDir, 'rough-cut', 'cut-map.json');
        if (!fs.existsSync(rcMapAbs)) {
          console.error(
            `找不到粗剪交接文件：${formatDisplayPath(STUDIO_ROOT, rcMapAbs)}（请先运行 npm run rough-cut -- render ${projectId}）`,
          );
          process.exit(1);
        }
        const cutMap = RoughCutMapSchema.parse(JSON.parse(fs.readFileSync(rcMapAbs, 'utf8')));
        video = video || path.resolve(pDir, cutMap.editedVideo);
        srt = srt || path.resolve(pDir, cutMap.editedSrt);
        const rcWordsAbs = path.resolve(pDir, cutMap.editedWordsJson);
        if (!wordsJson && fs.existsSync(rcWordsAbs)) {
          wordsJson = rcWordsAbs;
        }
        cutMapPath = rcMapAbs;
      }

      if (!projectId || !video || !srt) {
        console.error(
          '用法: studio init <projectId> --video <a-roll.mp4> --srt <subs.srt> [--ratio 16:9|9:16] [--theme matte-charcoal]\n' +
            '  或: studio init <projectId> --from-rough-cut [--theme matte-charcoal]',
        );
        process.exit(1);
      }
      const args = [
        path.join(SKILL_SCRIPTS, 'probe_project.mjs'),
        '--project', projectId,
        '--video', video,
        '--srt', srt,
      ];
      if (wordsJson) args.push('--words-json', wordsJson);
      if (cutMapPath) args.push('--cut-map', cutMapPath);
      if (flags.ratio) args.push('--ratio', String(flags.ratio));
      if (flags.theme) args.push('--theme', String(flags.theme));
      if (flags.title) args.push('--title', String(flags.title));
      if (flags['downscale-1080p']) args.push('--downscale-1080p', 'true');
      runSubcommand(process.execPath, ['--import', 'tsx', ...args], STUDIO_ROOT);
      return true;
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
        return true;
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
      return true;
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
        return true;
      }
      const prosodyRel = 'assets/prosody.json';
      const assetsDir = path.join(pDir, 'assets');
      fs.mkdirSync(assetsDir, { recursive: true });
      fs.writeFileSync(path.join(assetsDir, 'prosody.json'), JSON.stringify(prosody) + '\n', 'utf8');
      const { prosody: _droppedInlineProsody, ...restTranscript } = transcript;
      const updated = TranscriptFileSchema.parse({ ...restTranscript, prosodyPath: prosodyRel });
      fs.writeFileSync(trPath, formatCompactTranscriptJson(updated), 'utf8');
      console.log(
        `✓ 声学韵律探针完成 -> 已外置写入 ${formatDisplayPath(STUDIO_ROOT, path.join(assetsDir, 'prosody.json'))} 并更新 ${formatDisplayPath(STUDIO_ROOT, trPath)}\n` +
          `  中位响度: ${prosody.medianDb} dBFS | 重音峰值: ${prosody.emphasisPeaks.length} 处 | 停顿呼吸点: ${prosody.pauseBreaks.length} 处`,
      );
      return true;
    }

    case 'channel-sync': {
      const projectsRoot = resolveProjectsDir(STUDIO_ROOT);
      const includeDemos = Boolean(flags['include-demos']);
      const rawIds = flags.all
        ? fs
            .readdirSync(projectsRoot, { withFileTypes: true })
            .filter(
              (e) =>
                e.isDirectory() &&
                !e.name.startsWith('.') &&
                !e.name.startsWith('_') &&
                (includeDemos || (!e.name.startsWith('demo-') && e.name !== 'director-showcase')),
            )
            .map((e) => e.name)
        : [projectId];
      // Sort oldest -> newest by project.json createdAt so recentEpisodes[0] is genuinely the latest episode
      const ids = flags.all
        ? rawIds.sort((a, b) => {
            const readTime = (id) => {
              const p = path.join(resolveProjectDir(STUDIO_ROOT, id), 'project.json');
              if (!fs.existsSync(p)) return 0;
              try {
                const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
                const ms = Date.parse(parsed.createdAt ?? '');
                return Number.isFinite(ms) ? ms : 0;
              } catch {
                return 0;
              }
            };
            const diff = readTime(a) - readTime(b);
            return diff !== 0 ? diff : a.localeCompare(b);
          })
        : rawIds;
      if (!flags.all && !projectId) {
        console.error('用法: npm run channel-sync -- <projectId> 或 npm run channel-sync -- --all [--include-demos]');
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
        printPromotableHints(id, pDir, STUDIO_ROOT);
      }
      console.log(`✓ 频道导演档案已同步 (${synced} 期) -> channel-profile.json`);
      return true;
    }

    case 'taste-rule': {
      const subAction = projectId;
      const ruleText = positional[2];
      if (subAction === 'add') {
        if (!ruleText || !ruleText.trim()) {
          console.error('用法: npm run taste-rule -- add "<规则>" [--cat rough-cut|visual|pacing|subtitle|audio|component|general] [--ep <projectId>]');
          process.exit(1);
        }
        const res = addChannelTasteRule(STUDIO_ROOT, {
          rule: ruleText,
          category: flags.cat ? String(flags.cat) : 'general',
          sourceEpisode: flags.ep ? String(flags.ep) : undefined,
        });
        console.log(
          res.added
            ? `✓ 已新增频道审美规则 [${res.rule.category}] ${res.rule.id}：${res.rule.rule}\n  已同步 -> ${formatDisplayPath(STUDIO_ROOT, res.mdPath)}`
            : `ℹ️ 相同规则已存在（${res.rule.id}），已同步 -> ${formatDisplayPath(STUDIO_ROOT, res.mdPath)}`,
        );
      } else if (subAction === 'list' || !subAction) {
        const rules = loadChannelTasteRules(STUDIO_ROOT);
        if (rules.length === 0) {
          console.log('暂无频道审美规则。可用 npm run taste-rule -- add "<规则>" --cat visual 添加。');
        } else {
          console.log(`当前生效频道审美规则（共 ${rules.length} 条）：`);
          for (const r of rules) {
            console.log(`  - [${r.date}] [${r.category}] ${r.rule}${r.sourceEpisode ? ` (${r.sourceEpisode})` : ''}`);
          }
        }
      } else {
        console.error('用法: npm run taste-rule -- add "<规则>" [--cat ...] [--ep ...] | list');
        process.exit(1);
      }
      return true;
    }

    case 'tier': {
      // 频道组件分级：npm run tier -- list | set <signature|preferred|caution|banned> <id...> | clear <id...>
      const subAction = projectId;
      const TIERS = ['signature', 'preferred', 'caution', 'banned'];
      if (!subAction || subAction === 'list') {
        const profile = loadChannelProfile(STUDIO_ROOT);
        console.log('频道组件分级（配置源：channel-profile.json componentTiers）：');
        console.log(formatComponentTiersMarkdown(profile.componentTiers).replace(/\*\*/g, '').replace(/`/g, ''));
        console.log('用法: npm run tier -- set <signature|preferred|caution|banned> <id...> | clear <id...>');
        return true;
      }
      if (subAction !== 'set' && subAction !== 'clear') {
        console.error('用法: npm run tier -- list | set <signature|preferred|caution|banned> <id...> | clear <id...>');
        process.exit(1);
      }
      const tier = subAction === 'set' ? positional[2] : null;
      const ids = positional.slice(subAction === 'set' ? 3 : 2);
      if ((subAction === 'set' && !TIERS.includes(tier)) || ids.length === 0) {
        console.error('用法: npm run tier -- set <signature|preferred|caution|banned> <id...> | clear <id...>');
        process.exit(1);
      }
      const known = new Set(listAllCatalogEntries(STUDIO_ROOT).map((e) => e.id.toLowerCase()));
      const unknown = ids.filter((id) => !known.has(id.toLowerCase()));
      if (unknown.length > 0) {
        console.warn(`⚠️ 未在组件库目录中找到：${unknown.join(', ')}（仍会写入，可用于当期自绘组件名）`);
      }
      const res = setComponentTier(STUDIO_ROOT, ids, tier);
      console.log(
        res.changed.length > 0
          ? `✓ 已${tier ? `设为「${COMPONENT_TIER_LABELS[tier]}」` : '清除分级'}：${res.changed.join(', ')} -> channel-profile.json`
          : 'ℹ️ 分级无变化',
      );
      return true;
    }

    case 'layouts': {
      const subAction = projectId;
      const targetLayout = positional[2];
      if (!subAction || subAction === 'list') {
        const profile = loadChannelProfile(STUDIO_ROOT);
        const disabledSet = new Set(profile.disabledLayouts ?? []);
        const enabled = ALL_SPEAKER_LAYOUT_PRESETS.filter((id) => !disabledSet.has(id));
        const disabled = ALL_SPEAKER_LAYOUT_PRESETS.filter((id) => disabledSet.has(id));
        console.log(`当前站位开关状态（配置源：channel-profile.json）：`);
        console.log(`  ✅ 已启用 (${enabled.length}): ${enabled.join(', ')}`);
        console.log(`  ⛔ 已禁用 (${disabled.length}): ${disabled.length > 0 ? disabled.join(', ') : '无'}`);
        console.log(`  用法: npm run studio -- layouts disable <站位ID> | enable <站位ID>`);
      } else if (subAction === 'disable' || subAction === 'enable') {
        if (!targetLayout || !SpeakerLayoutPresetSchema.safeParse(targetLayout).success) {
          console.error(
            `无效站位 ID "${targetLayout ?? ''}"。\n可选值：${ALL_SPEAKER_LAYOUT_PRESETS.join(', ')}`,
          );
          process.exit(1);
        }
        const wantDisabled = subAction === 'disable';
        const res = setSpeakerLayoutDisabled(STUDIO_ROOT, targetLayout, wantDisabled);
        console.log(
          res.changed
            ? `✓ 已${wantDisabled ? '禁用' : '恢复启用'}站位 "${res.layout}" -> channel-profile.json（当前禁用 ${res.profile.disabledLayouts.length} 项：${res.profile.disabledLayouts.join(', ') || '无'}）`
            : `ℹ️ 站位 "${res.layout}" 原本即处于${wantDisabled ? '禁用' : '启用'}状态，无需变更`,
        );
      } else {
        console.error('用法: npm run studio -- layouts [list | disable <站位ID> | enable <站位ID>]');
        process.exit(1);
      }
      return true;
    }

    default:
      return false;
  }
}
