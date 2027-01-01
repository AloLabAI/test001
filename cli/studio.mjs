#!/usr/bin/env node
/**
 * ai-talking-head-studio unified CLI dispatcher.
 * Command implementations live under cli/commands/:
 *   - rough-cut.mjs       (rough-cut prepare|check|snap|preview-audio|map|sync-review|render)
 *   - ingest.mjs          (init, probe-face, probe-prosody, channel-sync, taste-rule, tier, layouts)
 *   - storyboard.mjs      (brief, capture-page, storyboard-md, patch-seg, validate)
 *   - inspect.mjs         (catalog, inspect)
 *   - compile-preview.mjs (compile, preview, check, snapshot, render, clean, slot-gallery)
 *   - qa-audio.mjs        (review-pack, motion-check, sfx-init-starter, sfx-build, audio-audit, audio-mix)
 */
import { parseArgs } from './commands/context.mjs';
import { handleRoughCutCommand } from './commands/rough-cut.mjs';
import { handleIngestCommand } from './commands/ingest.mjs';
import { handleStoryboardCommand } from './commands/storyboard.mjs';
import { handleInspectCommand } from './commands/inspect.mjs';
import { handleCompilePreviewCommand } from './commands/compile-preview.mjs';
import { handleQaAudioCommand } from './commands/qa-audio.mjs';

const { positional, flags } = parseArgs(process.argv.slice(2));
const cmd = positional[0];
const projectId = positional[1];

const handled =
  handleRoughCutCommand(cmd, projectId, positional, flags) ||
  handleIngestCommand(cmd, projectId, positional, flags) ||
  (await handleStoryboardCommand(cmd, projectId, flags, positional)) ||
  handleInspectCommand(cmd, positional, flags) ||
  (await handleCompilePreviewCommand(cmd, projectId, flags)) ||
  handleQaAudioCommand(cmd, projectId, flags);

if (!handled) {
  console.log(
    [
      'ai-talking-head-studio CLI',
      '',
      '  rough-cut <prepare|check|snap|preview-audio|map|sync-review|render> <id> [...]  阶段 0 前置粗剪工作流',
      '  init <id> --video <a-roll.mp4> --srt <subs.srt> [--ratio 16:9|9:16] [--theme matte-charcoal] [--downscale-1080p]',
      '  init <id> --from-rough-cut [--theme matte-charcoal]  从阶段 0 粗剪产物一键直通阶段 1',
      '  probe-face <id> [--samples 6]          运行本机人脸安全区探针并回写 speakerFocus / faceSafeZone',
      '  probe-prosody <id>                     提取口播声学重音峰值、停顿呼吸点与语速分布到 transcript.json',
      '  channel-sync <id> | --all [--include-demos]  将已编排真实剧集同步至 channel-profile.json（跨期防重复）',
      '  taste-rule add "<规则>" [--cat ...]    向 channel-taste-rules.md 沉淀审片审美决定（或 list 查看）',
      '  tier [list|set <signature|preferred|caution|banned> <id...>|clear <id...>]  频道组件分级（招牌/常用/慎用/禁用，接入推荐打分与校验）',
      '  slot-gallery [--layouts split-primary,pip-canvas] [--only id1,id2] [--no-type-scale] [--no-snapshot]  组件 × 槽位字阶目检接触表（--no-type-scale 生成关闭字阶的对照组）',
      '  layouts [list|disable <id>|enable <id>]  查看或一键禁用/恢复人物站位（持久化于 channel-profile.json）',
      '  brief <id> [--pacing standard|fast-tech|deep-dive] [--tier core|all]  生成客观传感导演通告单（零锚定物理锚点+单源主力组件池）',
      '  catalog [--tier core|all|signature|preferred|unset|caution] [--category <cat>] [--slot narrow|wide] [--media none|optional|required] [--search <词>]  查看单源派生组件能力目录',
      '  inspect <id1> [id2 ...] | --search <词> | --list [kind]         秒查 94 个组件（含 media-*）与卡槽编排精确 props 与可复制 JSON',
      '  capture-page <id> --url <url> --slug <name> [--selectors "..."]  抓 2× 网页长图 + DOM 实测坐标',
      '  patch-seg <id> [segId] [--json \'...\'] [--approve] [--top \'...\']  增量修改单镜或审批状态（免重写整份 storyboard.json）',
      '  storyboard-md <id>                     生成人类可读分镜审阅表 + 待用户补充信息清单',
      '  validate [id] [--strict]               运行 Zod + token-lint + 镜尾/轮换/人脸闸 + license-guard',
      '  compile <id> [--theme ...] [--engine]  编译已审核分镜为 HyperFrames 工程（不渲染）',
      '  preview <id>                           启动 HyperFrames 交互式浏览器预览',
      '  check <id>                             运行 HyperFrames lint + check 质量门禁',
      '  snapshot <id> --at 1,4,8               截取关键帧 PNG 做视觉自检',
      '  review-pack <id> [--from-snapshots] [--segs seg-03,seg-07]       生成 A/B 双向对比条带 + 遮字 PPT 总图 + 手机小屏图（支持 --segs 局部复审）',
      '  motion-check <id> [--video <mp4>]      像素差分自动检测人物画面是否定格卡死',
      '  sfx-init-starter [--out <dir>]         一键生成零版权 MIT 程序化入门音效库（18 类×4 变体）',
      '  sfx-build --src <raw> [--out <dir>]    将下载的 Kenney CC0 / Mixkit 音效统一响度、测峰并入库',
      '  audio-audit <id> [--post-mix [mp4]]    运行数字替耳体检（支持 --post-mix 母带后残差可听度复检）',
      '  audio-mix <id> [--bgm <path>] [--dry]  离线混音（2-pass 线性 loudnorm + BGM 闪避 + -14 LUFS）',
      '  render <id> [--workers 1] [--output ...] [--legacy] [--no-render-cache] [--bitrate 10M]  分段分层混合渲染最终 MP4（--workers 1 适配 8GB 内存，--legacy 切回原版全浏览器渲染）',
      '  clean <id> | --all                     仅清理 dist-hf/、snapshots/、.proxy-cache/、.rough-cut-cache/ 与 .render-cache/ 缓存，释放磁盘空间',
      '',
      '环境变量：STUDIO_PROJECTS_DIR=<path>     可选，将 projects/ 指向外置目录（如外接硬盘）',
      '          STUDIO_SFX_LIB=<path>          可选，指向本地商用安全音效库目录（默认 assets/sfx-lib）',
    ].join('\n'),
  );
}
