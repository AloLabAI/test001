---
name: rough-cut-director
description: >-
  Standalone AI rough-cut pre-workflow for raw talking-head footage (retake/stumble/filler removal, 5-tier Mandarin pause
  control, enhanced-voice cross-correlation alignment, Chinese Acoustic Trio seam guard, audio-first Gate 0 review,
  hash-cached fast video render, and word-level subtitle remapping). Produces standalone edited MP4 + SRT or hands off
  directly into talking-head-editor Stage 1 via `npm run init -- <id> --from-rough-cut`.
---

# AI 口播粗剪导演 Skill（独立入口 · 阶段 0 & 门禁 0）

本 Skill 为 `ai-talking-head-studio` 的前置粗剪独立入口，适合：
1. 只需要对原始口播视频做高质量粗剪并交付 `edited-video.mp4` + `edited-subtitles.srt` + `edited-words.json`；
2. 将粗剪步骤单独委派给具备原生音频理解能力的模型完成，随后交回主流程精剪包装。

**执行前必须完整阅读单一真相源规范**：
- [阶段 0 粗剪前置工作流规范](../talking-head-editor/references/rough-cut.md)

## 快速执行链路
1. `npm run rough-cut -- prepare <projectId> --video <raw.mp4> [--enhanced-audio <v.mp3>] [--script <script.md>] [--words-json <w.json>]`
2. 阅读 `projects/<projectId>/rough-cut/takes-packed.md`（及逐字稿），编写 `rough-cut/cut-plan.json`（严禁脚本代做删留决策）；无稿模式可编辑 `review-script.md` 后运行 `npm run rough-cut -- sync-review <projectId>`。
3. 运行 `npm run rough-cut -- check <projectId> [--seam-asr]` 与只读 `npm run rough-cut -- snap <projectId>`，排查中文声学三件套、尾字截断、异常拉长词与接缝扫雷风险。
4. 运行 `npm run rough-cut -- preview-audio <projectId>` 生成纯音频预览（`review.html` + `ed_*.mp3`），**在门禁 0 暂停等待用户听审确认**；用户报任意时间点时用 `npm run rough-cut -- map <projectId> <MM:SS>` 反查原片微调。
5. 获批置 `approvedByUser: true` 后运行 `npm run rough-cut -- render <projectId> [--hw] [--fix-vfr]`；若继续进入动效精剪，直接运行 `npm run init -- <projectId> --from-rough-cut --theme espresso-amber`。
