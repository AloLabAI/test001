---
name: talking-head-editor
description: >-
  AI director and production SOP for editing talking-head (A-roll + B-roll) videos featuring a real speaker on camera.
  Supports an optional Stage 0 rough-cut pre-workflow (raw footage retake/filler removal, acoustic seam guard, audio-first
  Gate 0 review, cached render, and word-level subtitle remapping) seamlessly handing off into Stage 1-4 storyboarding,
  tokenized motion graphics, interactive HyperFrames preview, offline audio mastering, and final MP4 export.
---

# AI 口播剪辑导演 Skill（A-roll + B-roll · 商业合规版）

执行 **可选阶段 0（粗剪 + 🛑 门禁 0）+ 4 阶段精剪 SOP（🛑 门禁 1 & 门禁 2）**。

**不可逾越的红线**：
- 未粗剪原片先读 [rough-cut.md](./references/rough-cut.md) 走完阶段 0；已粗剪原片 + `.srt` 直接进阶段 1（绝不重剪已粗剪原片）。
- 严禁越门禁：门禁 0 未批不渲染粗剪；门禁 1 未批不做动效；门禁 2 未批不导最终 MP4。
- 自绘组件只写当期 `projects/<projectId>/custom-components/`，仅消费 `--kf-*` 变量，未经明确许可严禁改动 `ui-lib/` 或执行 `promote-component`。

---

## 阶段 0（可选）：AI 粗剪与 🛑 门禁 0

仅未粗剪原片执行（详参 [rough-cut.md](./references/rough-cut.md)）：
1. `npm run rough-cut -- prepare <id> --video <raw.mp4> [--enhanced-audio <v.mp3>] [--script <script.md>]`
2. 编写 `rough-cut/cut-plan.json`（禁脚本代判删留），跑 `check [--seam-asr]` 与 `snap`。
3. `npm run rough-cut -- preview-audio <id>` → **🛑 门禁 0 等待用户听审**（反查用 `map <id> <MM:SS>`）。
4. 获批置 `approvedByUser: true` 后：`npm run rough-cut -- render <id> [--hw] [--fix-vfr]` → `npm run init -- <id> --from-rough-cut --theme matte-charcoal`。

---

## 阶段 1：素材接入与探针

1. 优先读取用户按 [channel-brief-template.md](../../../channel-brief-template.md) 提供的信息（已走 `--from-rough-cut` 跳至第 3 步）；否则确认 A-roll、`.srt`、画幅、皮肤（默认 `matte-charcoal`）与 `projectId`。
2. 试水截前 N 分钟时按句尾气口裁切并加 `0.35s` 淡出。
3. 初始化（自动 VFR 体检、人脸与声学韵律探针，外置 `prosody.json` / `words.json`）：
   ```bash
   npm run init -- <projectId> --video <a-roll> --srt <srt> --theme matte-charcoal [--words-json <words>]
   ```
4. 读取 `snapshots/probe-focus.png` 核实棚光明暗与 `speakerFocus`（仅明显偏移时修正写入 `project.json`）。

---

## 阶段 2：AI 导演分镜策划（4 步自顶向下，严控 Token）

1. **生成客观传感通告单（零锚定物理事实 + 单源 28 主力池）**：
   ```bash
   npm run brief -- <projectId> [--pacing standard|fast-tech|deep-dive]
   ```
   按需查全量 94 组件、按分类/槽位/素材过滤：`npm run catalog -- [--tier all|core] [--category <cat>] [--slot narrow|wide] [--media required|optional]`。
2. **最小必读集（仅 3 份正交文档，零重叠）**：
   - 必读：[channel-style-guide.md](../../../channel-style-guide.md) + `projects/<projectId>/director-brief.md`（已含机位/规则/分级/主力池/素材/韵律/跳切，**勿重读 `project.json` 与 `channel-taste-rules.md`**）+ [director-playbook.md](./references/director-playbook.md)（R0–R6 配方、12 类修辞视听语法、拆合镜判据与补料规则）。
   - 条件加载：精确词级时间戳 → `projects/<projectId>/transcript.json`；站位/运镜转场/字幕细则 → [speaker-staging.md](./references/speaker-staging.md) / [camera-and-transitions.md](./references/camera-and-transitions.md) / [subtitle-rules.md](./references/subtitle-rules.md)。
   - **锁定本期 6–10 个视觉语汇后批量查契约**：`npm run inspect -- <id1> <id2> --compact`（覆盖全量 94 组件含 `media-*` 与卡槽编排）。
3. **自顶向下编写紧凑 `projects/<projectId>/storyboard.json`**（`approvedByUser: false`，严格 Schema 校验禁写未定义字段）：
   - 顶层先写 `directorPlan`（锁定本期 6–10 个 `visualPalette` + `breatherStrategy` 留白节奏 + `highlightSpans` 1–2 处高光长镜 + `evidenceNotes` 真素材计划），再定 `pacingProfile`、`motif`、底床、`stageChrome`。
   - 每镜必填 `recipe`（`R0–R6`）、`visualSubject`、`speakerLayout`+`layoutRationale`、`cameraMove`+`transitionIn`、`bRoll`（`mode`/`componentId`/`props`/`motionRationale`）、`subtitleEmphasisWords`（0–1 词）、`requiredUserInputs`。
   - **Token 省写技巧**：`transcriptExcerpt` 可省略（`storyboard-md` 自动从 `transcript.json` 截取）；`layoutRationale` / `motionRationale` 写 ≤15 字精炼短语；单镜微调或审批优先用 `npm run studio -- patch-seg <id> [segId] [--json '...'] [--approve]`，免重写整份 JSON。
4. **确定性红线护栏校验（Schema + `node:vm` 试渲染 + 最小时长/呼吸感/语汇内聚/挡脸/跳切护栏）与生成门禁 1 审阅表**：
   ```bash
   npm run validate -- <projectId>
   npm run storyboard-md -- <projectId>
   ```

---

## 🛑 门禁 1：审核分镜与素材清单（Mandatory Pause）

展示 `projects/<projectId>/storyboard.md`（高亮待补素材与逐镜表），**停止等待确认**；获批后用 `npm run studio -- patch-seg <projectId> --approve` 放行。若阶段 2 轮次较多，可提示用户按需 `/compact`。

---

## 阶段 3：素材处理、自绘与编译质检

1. 用户素材放入 `projects/<projectId>/assets/`（短 ASCII 文件名）；网页证据用：
   ```bash
   npm run capture-page -- <projectId> --url <URL> --slug <短英文名> --selectors "<CSS1>,<CSS2>" [--record-video]
   ```
2. 仅存在 `bRoll.mode: "custom"` 时读 [custom-component-contract.md](./references/custom-component-contract.md)，只写当期 `custom-components/`。
3. **单项目校验与编译**：
   ```bash
   npm run validate -- <projectId>
   npm run compile -- <projectId>
   ```
4. **自动质检与分层读图自检**：
   ```bash
   npm run studio -- check <projectId>
   npm run studio -- snapshot <projectId> --at <关键中段与转场时间点>
   npm run review-pack -- <projectId> --from-snapshots
   ```
   - 常规自检先只读 `snapshots/review/overview.jpg` + `mobile-preview.jpg` 核对 6 项基线，仅异常点单查 1–2 张 `snapshots/*.png`。
   - 进门禁 2 前按 [blind-review.md](./references/blind-review.md) 做分层双盲终检（默认 Tier A 抽样，返修后仅用 `--segs` 复审改动镜 ±1）。

---

## 🛑 门禁 2：交互预览（绝不直接渲染）

1. `npm run preview -- <projectId>`，告知地址等待用户审阅；改稿用 `patch-seg` + `validate -- <id>` + `compile`。
2. **未获用户明确指示导出前，严禁运行 `render`！**

---

## 阶段 4：按需最终渲染、音频闭环与归档

1. 获批导出时执行（8GB 内存一律 `--workers 1`；配音效/BGM 先读 [audio-design.md](./references/audio-design.md)）：
   ```bash
   npm run audio-audit -- <projectId>            # 启用音效/BGM 时先跑
   npm run render -- <projectId> --workers 1
   npm run motion-check -- <projectId>           # 含混音追加 audio-audit --post-mix
   ```
   输出：`projects/<projectId>/output/<projectId>.mp4`；定稿同步 `npm run channel-sync -- <projectId>`，按需 `npm run clean -- <projectId>` 释放缓存。
2. 仅用户明确要求沉淀自绘组件进 `ui-lib/` 时才执行 `npm run promote-component`。
