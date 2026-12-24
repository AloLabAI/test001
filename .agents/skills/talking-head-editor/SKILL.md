---
name: talking-head-editor
description: >-
  AI director and production SOP for editing talking-head (A-roll + B-roll) videos featuring a real speaker on camera.
  Supports an optional Stage 0 rough-cut pre-workflow (raw footage retake/filler removal, acoustic seam guard, audio-first
  Gate 0 review, cached render, and word-level subtitle remapping) seamlessly handing off into Stage 1-4 storyboarding,
  tokenized motion graphics, interactive HyperFrames preview, offline audio mastering, and final MP4 export.
---

# AI 口播剪辑导演 Skill（A-roll + B-roll · 商业合规版）

执行 **可选前置粗剪（阶段 0 + 门禁 0）+ 4 阶段精剪人机协同 SOP（2 道强制人工门禁）**。

**核心铁律**：
- **阶段 0 分流**：未粗剪原片先读 [rough-cut.md](./references/rough-cut.md) 走完阶段 0 + 门禁 0，再 `npm run init -- <id> --from-rough-cut` 直通阶段 1；已粗剪原片 + `.srt` 直接跳至阶段 1（绝不重剪已粗剪原片）。
- **零硬编码风格**：所有组件与自绘动效仅消费 `--kf-*` 语义变量。
- **严禁越过门禁**：门禁 0 未批不渲染粗剪视频；门禁 1 未批不制作动效；门禁 2 未批不导出最终 MP4。
- **组件库红线**：自绘组件只写当期 `projects/<projectId>/custom-components/`，未经用户明确许可严禁修改 `ui-lib/` 或 `promote-component`。

---

## 阶段 0（可选前置）：AI 口播粗剪与 🛑 门禁 0

仅未粗剪原片执行（先读 [rough-cut.md](./references/rough-cut.md)）：
1. `npm run rough-cut -- prepare <projectId> --video <raw.mp4> [--enhanced-audio <v.mp3>] [--script <script.md>]`（产出指纹缓存 `whisper-words.json`、12KB `takes-packed.md` 与初始 `cut-plan.json`）。
2. 大模型审稿编写 `rough-cut/cut-plan.json`（禁脚本代判删留），跑 `npm run rough-cut -- check <projectId> [--seam-asr]` 与只读 `snap`。
3. `npm run rough-cut -- preview-audio <projectId>` 出纯音频与 `review.html` → **🛑 门禁 0 停止等待用户听审**（反查原片用 `npm run rough-cut -- map <id> <MM:SS>`）。
4. 获批置 `approvedByUser: true` 后渲染并直通阶段 1：
   ```bash
   npm run rough-cut -- render <projectId> [--hw] [--fix-vfr]
   npm run init -- <projectId> --from-rough-cut --theme <主题>
   ```

---

## 阶段 1：素材接入与探针（Ingest & Probe）

1. 若用户按 [`channel-brief-template.md`](../../../channel-brief-template.md) 提供了开片信息直接读取；已由阶段 0 `--from-rough-cut` 初始化的直接跳至第 3 步；否则确认：A-roll 路径、`.srt` 路径、目标画幅（默认自动识别）、皮肤（默认遵 `AGENTS.md` 优先 `matte-charcoal` / `smoked-ember`，另支持 `espresso-amber` / `studio-obsidian` / `warm-cream` / `tech-light` / `tech-dark` / `light` / `dark` / `creator-warm`）与短英文/数字 `projectId`。
2. 仅当用户要求先截前 N 分钟试水时，按句尾静音气口裁切并加 `0.35s` 淡出。
3. 运行初始化（自动完成 VFR/重复帧体检、macOS 人脸探针、声学韵律探针并外置 `assets/prosody.json` / `assets/words.json`）：
   ```bash
   npm run init -- <projectId> --video <a-roll路径> --srt <srt路径> --theme <主题> [--words-json <词级json>]
   ```
4. **G0 棚光定调与人脸核查**：读取 `snapshots/probe-focus.png` 核实棚光明暗（暗棚配暗底舞台、亮棚配浅底舞台）与 `speakerFocus`（仅当自动探针未检出或明显偏移时校准写入 `project.json`）；发现 VFR/重复帧告警先提示转 CFR。

---

## 阶段 2：AI 导演分镜策划（按需渐进加载，严控上下文 Token）

1. **先跑全维度 3 轨推荐器（单一策划入口）**：
   ```bash
   npm run suggest -- <projectId> [--pacing standard|fast-tech|deep-dive]
   ```
   产出 `projects/<projectId>/component-candidates.md`（已整合 `project.json` 机位/偏置/禁用站位、生效频道审美规则、频道组件分级、声学重音、粗剪跳切、宏结构建议、逐窗口播与一键 `npm run inspect` 命令）。
2. **最小必读集 vs 条件按需加载（禁止把全部文档一次塞进上下文）**：
   - **必读（核心骨架）**：
     1. 频道视觉宪法：[`channel-style-guide.md`](../../../channel-style-guide.md)（构图底线、底床与单强调色铁律）
     2. 当期策划简报：`projects/<projectId>/component-candidates.md`（**无需重复读取 `project.json` 与 `channel-taste-rules.md`**）
     3. 修辞路由与配方：[rhetoric-routing.md](./references/rhetoric-routing.md) + [composition-recipes.md](./references/composition-recipes.md)
     4. 需精确单句时间戳（写 `cues[]` / `beats`）时读取紧凑 `projects/<projectId>/transcript.json`；简报候选不够选时再查薄索引 [ui-lib/INDEX.md](../../../../ui-lib/INDEX.md)
   - **条件按需加载（本片确实涉及对应场景才读）**：
     - 易混组件拍板 / 停留基线 / 补图规则 → [component-selection-policy.md](./references/component-selection-policy.md)
     - 需查站位坐标、卡槽编排（`sequence[]` / `sharedTransition` / `annotations` / `cameraBeats`）或字幕细则 → [speaker-staging.md](./references/speaker-staging.md) / [camera-and-transitions.md](./references/camera-and-transitions.md) / [subtitle-rules.md](./references/subtitle-rules.md)
     - 锁定候选后**统一跑 `npm run inspect -- <id1> <id2> [--compact]`** 一次拉取精确 `variants / durSec / props` 与 JSON 模板（涵盖全量 91 个 `ui-lib` 组件，含 4 个 `media-*` 实拍素材组件与 9 个可插图混血组件）。
3. **先定全片宏观世界观**（写入 `storyboard.json` 顶层）：`pacingProfile`、多工具/多步贯穿 `motif`（配 `app-dock-hub`）、全期固定 1 种底床、`stageChrome` / `sectionHeader` 与 1–2 处高光连续段（长镜头 `bRoll.sequence[]` + `sharedTransition` / `cameraBeats[]`）。
4. **编写 `projects/<projectId>/storyboard.json`**（`approvedByUser: false`）：每镜必填 `recipe`、`visualSubject`、`speakerLayout`+`layoutRationale`、`cameraMove`+`transitionIn`、`bRoll`（`mode` / `componentId` / `props` / `motionRationale`）、`subtitleEmphasisWords`（0–1 词）与缺素材时的 `requiredUserInputs`（含默认降级方案）。
5. **单项目校验与生成门禁 1 审阅表**：
   ```bash
   npm run validate -- <projectId>
   npm run storyboard-md -- <projectId>
   ```

---

## 🛑 门禁 1：用户审核分镜与补充信息（Mandatory Pause）

- 呈现 `projects/<projectId>/storyboard.md`，重点高亮**待补充素材清单**与**逐镜头分镜表**。
- **在此停止等待用户确认**；仅获明确批准后置 `approvedByUser: true` 进入阶段 3。
- *长片上下文止血提示*：若阶段 2 讨论轮次较多，进入阶段 3 前可提醒用户按需使用 `/compact` 释放策划期上下文。

---

## 阶段 3：素材处理、自绘与编译质检

1. **素材入库与网页证据抓取**：用户素材放入 `projects/<projectId>/assets/`（用短 ASCII 文件名避编码隐患）；网页证据优先自动抓 2× 长图 + DOM 实测坐标：
   ```bash
   npm run capture-page -- <projectId> --url <URL> --slug <短英文名> --selectors "<CSS1>,<CSS2>" [--record-video]
   ```
   本地静图无原网页时再用 `ffmpeg drawgrid` 10×10 网格校准；长片（≥8 镜）推荐先编首镜/样板段抽帧确认基线再全片铺开。
2. **按需自绘（仅存在 `bRoll.mode: "custom"` 时）**：先读 [custom-component-contract.md](./references/custom-component-contract.md)，**仅写入当期 `projects/<projectId>/custom-components/<name>.{css,js}`**，严禁修改 `ui-lib/`。
3. **单项目校验与编译**（日常出片一律用单项目 `validate`，避免拉入其他历史项目噪音）：
   ```bash
   npm run validate -- <projectId>
   npm run compile -- <projectId>
   ```
4. **自动质检与「先拼图、后点查」视觉自检**：
   ```bash
   npm run studio -- check <projectId>
   npm run studio -- snapshot <projectId> --at <关键中段与转场时间点>
   npm run review-pack -- <projectId> --from-snapshots
   ```
   - **视觉读图节流**：先只读 `snapshots/review/overview.jpg` + `mobile-preview.jpg` 核对 6 项清单（① 16:9 字幕高度一致无遮挡；② 幕布/分屏转场无穿帮；③ 负空间不撞脸；④ PiP 头肩完整居中零黑边；⑤ 子槽容器通透；⑥ 样式完整无死等），仅对异常时间点单读 1–2 张 `snapshots/*.png` 原帧。
   - 中长片或重要成品进入门禁 2 前，按 [blind-review.md](./references/blind-review.md) 派干净上下文子代理做双盲终检（主代理只按 `REVIEW.md` 标出的 `P0/P1` 抽查复核，不重读全部 `pair_*` 对比图）。

---

## 🛑 门禁 2：合成前交互预览（绝不直接渲染）

1. 启动实时预览：`npm run preview -- <projectId>`。
2. 告知预览地址，等待用户在浏览器拖动时间轴审阅（支持实时换肤、安全区线与切帧/原片模式切换）；有修改改稿后重跑 `validate -- <projectId>` + `compile`。
3. **未获用户明确指示“渲染 / 导出视频”前，严禁运行 `render`！**

---

## 阶段 4：按需最终渲染、音频闭环与归档

1. 仅获用户明确指示导出时执行（8GB 内存一律 `--workers 1`；若启用音效/BGM，先读 [audio-design.md](./references/audio-design.md)）：
   ```bash
   # 如配音效/BGM 先做数字替耳体检：
   npm run audio-audit -- <projectId>
   npm run render -- <projectId> --workers 1
   # 导出后复核人像无定格卡帧（含混音时追加 audio-audit --post-mix）：
   npm run motion-check -- <projectId>
   ```
   成片输出：`projects/<projectId>/output/<projectId>.mp4`。定稿后运行 `npm run channel-sync -- <projectId>` 同步频道记忆。
2. **组件沉淀红线**：仅在用户明确要求沉淀某个自绘组件进 `ui-lib/` 时才执行 `npm run promote-component`。
3. **清理可再生缓存**（保留 `assets/`、`output/`、`custom-components/` 及全部工程稿）：`npm run clean -- <projectId>`。
