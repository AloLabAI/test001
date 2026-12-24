# 全维度 AI 导演策划简报与 4 轨语义召回表 · `taste-lab`

> 机器负责 **特征提取 + 4 轨平行召回（轻叠层 / 结构组件 / 声明式积木 / 真实相机）+ 上下文信号（节奏档 / 时长 / 实有素材 / 声学韵律 / 人物偏置）**（跨期冷却组件：`kinetic-phrase`、`bar-chart-grow`、`app-dock-hub`）；**最终修辞隐喻与组合编排由 AI 导演结合整稿语境裁决**，切勿盲从单一 Top-1。

## 感知与镜头基线

- **机位与画幅基线**：`16:9` · 皮肤 `tech-light` · 节奏档 `standard` · `speakerFocus={x:0.41, y:0.39}`（人物偏左 → 优先用 `overlay-right` / `side-feather-left` / `pip-canvas` / `split-primary`）
- **当前禁用站位（严禁选用；引擎已保留定义，可用 `npm run studio -- layouts enable <id>` 随时恢复）**：`pip-canvas-right`、`pip-rect-right`、`pip-rect-left`
- **声学韵律探针**：重音峰 **26** 处（高重音峰 2 处 → 建议配 `punch-in` + `snapToBeat: true`：1.3s / 47.6s）；长停顿气口 **0** 处（≥0.65s → 适合 `reframe-slide` 换构图）
- **粗剪物理跳切图谱**：共 **1** 处粗剪跳切点（高风险跳切 1 处：@55.6s(-0.3s)）→ 策划分镜时优先在跳切点对齐切镜，用换站位（`full`↔`split`/`pip`）或 `punch-in` / B-roll 自然遮蔽画面跳切，避免平滑运镜跨越跳切点。

## 频道审美决定表（生效规则）

- [`visual`] 单镜单强调色克制：仅用于关键数字、当前激活标签、核心高亮卡与单句至多 1 处字幕重点词，严禁堆砌多强调色 (2026-12-22)
- [`pacing`] 暗棚实拍优先匹配 studio-obsidian 或 espresso-amber 暗色舞台，避免暗棚真人与纯白画布高频高反差闪跳 (2026-12-22)
- [`component`] 有真实网页/软件实证素材优先用 media-frame 相机，具备单一导演积木匹配时优先用零代码 mode:primitive 而非手写 custom (2026-12-22)
- [`pacing`] 开篇首镜人物必须在场，优先用左侧无框大标配合全屏人物缩放推进，避免黑/白幕布遮挡讲者 (2026-12-22)
- [`visual`] 多工具/多章节顺序讲解时，统一在每章开篇复用「章节露出→缩至左上角常驻导航」连续镜头撑起骨架，严禁跨章位置前后不一 (2026-12-22)
- [`component`] 截图推拉聚光组件必须全程满幅填充并做边界钳位（杜绝拉镜露空白边）；信息偏少的观点卡避免僵硬分屏，优先用全高 A-roll 左侧羽化融底 (2026-12-22)
- [`visual`] 每期固定 1 种底床（模糊视频/压暗截图墙/点阵纹理/纯白），全出血镜头不允许空底 (2026-12-23)
- [`component`] 双栏允许一主一辅：主窗承载素材，辅栏为无卡底纯排印 (2026-12-23)
- [`visual`] 排印栏统一 4 级字阶：英文眉标→中文巨标→副句→强调色数字 (2026-12-23)
- [`component`] 数据优先用排印（巨字+大数字）表达，仅趋势/排名才用图表 (2026-12-23)
- [`visual`] 教程类默认 R4 控制台：常驻面包屑+步骤条+进度 (2026-12-23)
- [`visual`] 列表当前项高亮、其余退暗；有后续内容时可留空位暗示还有 (2026-12-23)

## 频道组件分级（已接入打分）

> 招牌 +1.2 且豁免跨期冷却；常用 +0.6；慎用 −1.5（分镜里必须写理由）；禁用直接不进候选。用 `npm run tier -- list` 查看 / 调整。

- **招牌**（12）：`clean-heading`、`kinetic-typo`、`kpi-row`、`rank-bars`、`checklist-pop`、`beat-stack`、`editorial-overlay`、`evidence-pop`、`media-frame:stops`、`media-frame:magnifier`、`media-frame:devicemockup`、`media-frame:contactsheet`
- **常用**（14）：`title-card`、`title-demote`、`number-roll`、`bar-chart-grow`、`slider-pill`、`metric-sparkline`、`comparison-split`、`three-step-flow`、`bento-grid`、`chapter-toc`、`app-dock-hub`、`code-diff`、`terminal-window`、`text-highlight`
- **慎用**（9）：`card-flip-reveal`、`terminal-3d`、`brace-expand`、`avatar-slot-cycle`、`danmu-praise`、`map-route`、`annotation-cue`、`icon-pop`、`countdown-cue`
- **禁用**（0）：—

## 逐窗 4 轨并行导演简报

| 片段 | 时间段 | 识别语义 | 综合 Top-3 与 4 轨平行召回（轻叠层 / 结构 / 积木 / 相机） | 站位 · 运镜 · 转场 · 叠层组合 | 口播摘要 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `seg-01` | 0.0–6.7s | `hook` `list` | 1. **`title-demote`** (匹配语义(开场钩子/章节定调/并列要点/清单原则)·频道常用)<br>2. **`word-slot-cycle`** (匹配语义(并列要点/清单原则/开场钩子/章节定调))<br>3. **`true-focus`** (匹配语义(开场钩子/章节定调/并列要点/清单原则))<br>🧭 平行轨: 叠层:`word-slot-cycle`/`avatar-slot-cycle` ｜ 结构:`title-demote`/`true-focus` ｜ 积木:`filmstrip-verb-relay`/`editorial-overlay` | 配方: **R1 巨字宣言** (`hero-type`)<br>站位: `split-primary`<br>运镜: `static`<br>转场: `hard-cut / in:zoom-through / out:wipe-right`<br>🎙️ 重音@1.3s | 你让AI干活，把所有的资料全都放到一个文件夹里，你说你帮我把这些资料整理好，然后… |
| `seg-02` | 6.7–13.3s | `accent-cue` | 1. **`beat-stack`** (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>2. **`editorial-overlay`** `[积木]` (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>3. **`kinetic-typo`** `[积木]` (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>🧭 平行轨: 叠层:`beat-stack`/`editorial-overlay`/`none` ｜ 结构:`true-focus`/`countdown-cue` ｜ 积木:`editorial-overlay`/`kinetic-typo` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `full-center` (overlay-right)<br>运镜: `slow-pan`<br>转场: `reframe-slide` | 这么让AI干活的话，大概率它是干不好的。为什么干不好呢？这个任务太笼统了，文件太… |
| `seg-03` | 13.3–20.7s | `definition` | 1. **`clean-heading`** (匹配语义(术语定义/概念拆解)·频道招牌)<br>2. **`concept-spotlight`** (匹配语义(术语定义/概念拆解))<br>3. **`code-walk`** (匹配语义(术语定义/概念拆解))<br>🧭 平行轨: 叠层:`clean-heading`/`brace-expand` ｜ 结构:`concept-spotlight`/`code-walk` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `split-primary`<br>运镜: `static`<br>转场: `reframe-slide / in:push-from-right / out:wipe-right` | 大家一定要知道一个概念，就叫上下文。什么叫上下文呢？就是AI读的内容，它是有一个… |
| `seg-04` | 20.7–27.1s | `data-metric` `causality` | 1. **`big-left`** (匹配语义(单一关键数值/指标/因果机制/树形分叉)·含具体量化数值)<br>2. **`card-flip-reveal`** (匹配语义(单一关键数值/指标/因果机制/树形分叉)·含具体量化数值)<br>3. **`kpi-row`** (匹配语义(单一关键数值/指标)·含具体量化数值)<br>🧭 平行轨: 叠层:`slider-pill`/`flip-calendar` ｜ 结构:`big-left`/`card-flip-reveal` ｜ 积木:`data-axis-collapse`/`flip-calendar` | 配方: **R5 三联** (`triptych`)<br>站位: `split-secondary`<br>运镜: `static`<br>转场: `reframe-slide / in:push-from-left / out:wipe-left` | AI它的上下文是根据它大模型来决定的，比如说DeepSeek，它的上下文是1兆，… |
| `seg-05` | 27.1–32.4s | `accent-cue` | 1. **`beat-stack`** (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>2. **`kinetic-typo`** `[积木]` (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>3. **`editorial-overlay`** `[积木]` (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>🧭 平行轨: 叠层:`beat-stack`/`kinetic-typo`/`none` ｜ 结构:`true-focus`/`countdown-cue` ｜ 积木:`kinetic-typo`/`editorial-overlay` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `full-center` (overlay-right)<br>运镜: `slow-pan`<br>转场: `reframe-slide` | 你给它发的东西太多，一个是它会压缩，一个是它抓不住重点 |
| `seg-06` | 32.4–39.3s | `causality` | 1. **`cause-chain`** (匹配语义(因果机制/树形分叉))<br>2. **`branch-tree`** (匹配语义(因果机制/树形分叉))<br>3. **`schematic-stage`** `[积木]` (匹配语义(因果机制/树形分叉))<br>🧭 平行轨: 结构:`cause-chain`/`branch-tree` ｜ 积木:`schematic-stage` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `split-primary`<br>运镜: `static`<br>转场: `reframe-slide / in:push-from-right / out:wipe-right` | 所以说你给它发了那么多资料的话，它大概率看的东西多了，它就没有办法直接做成你想要… |
| `seg-07` | 39.3–43.6s | `accent-cue` | 1. **`editorial-overlay`** `[积木]` (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>2. **`kinetic-typo`** `[积木]` (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>3. **`beat-stack`** (匹配语义(轻量提醒/视线引导/倒计时)·叙事留白轻叠层优先)<br>🧭 平行轨: 叠层:`editorial-overlay`/`kinetic-typo`/`none` ｜ 结构:`true-focus`/`countdown-cue` ｜ 积木:`editorial-overlay`/`kinetic-typo` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `full-center` (overlay-right)<br>运镜: `slow-pan`<br>转场: `reframe-slide` | 那怎么做呢？怎么做？你一定要做业务拆分。业务拆分是什么？ |
| `seg-08` | 43.6–55.6s | `process` `list` 🖼️ | 1. **`line-swap`** (匹配语义(并列要点/清单原则/步骤流程/时间线)·窗口时长充裕)<br>2. **`scan-verify`** (匹配语义(并列要点/清单原则/步骤流程/时间线))<br>3. **`live-chat-sync`** `[积木]` (匹配语义(并列要点/清单原则/步骤流程/时间线))<br>🧭 平行轨: 叠层:`beat-stack`/`word-slot-cycle` ｜ 结构:`line-swap`/`scan-verify` ｜ 积木:`live-chat-sync`/`infinite-canvas`<br>🎥 相机: **`stops (cutout)`** (frameless) | 配方: **R3 左文右窗** (`text-window`)<br>站位: `pip-canvas`<br>运镜: `static`<br>转场: `reframe-slide / in:page-peel`<br>🎙️ 重音@47.6s<br>✂️ 粗剪跳切: @55.6s(-0.3s) → 建议切镜/换站位遮蔽 | 你这个任务一定是有一定的流程的，对吧？先通过哪个表生成哪个表，再生成一个什么文件… |
| `seg-09` | 55.6–60.6s | `causality` | 1. **`cause-chain`** (匹配语义(因果机制/树形分叉))<br>2. **`branch-tree`** (匹配语义(因果机制/树形分叉))<br>3. **`schematic-stage`** `[积木]` (匹配语义(因果机制/树形分叉))<br>🧭 平行轨: 结构:`cause-chain`/`branch-tree` ｜ 积木:`schematic-stage` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `split-primary`<br>运镜: `static`<br>转场: `reframe-slide / in:push-from-right / out:wipe-right`<br>✂️ 粗剪跳切: @55.6s(-0.3s) → 建议切镜/换站位遮蔽 | 所以说大家如果说我直接说那个结果，我说你给我做成一个什么什么一个标书，那肯定是不… |
| `seg-10` | 60.6–68.8s | `turn-myth` `process` `list` | 1. **`editorial-overlay`** `[积木]` (匹配语义(并列要点/清单原则/转折纠偏/误区反转)·频道招牌)<br>2. **`word-slot-cycle`** (匹配语义(并列要点/清单原则/转折纠偏/误区反转))<br>3. **`live-chat-sync`** `[积木]` (匹配语义(并列要点/清单原则/步骤流程/时间线))<br>🧭 平行轨: 叠层:`editorial-overlay`/`word-slot-cycle` ｜ 结构:`scroll-brake`/`scan-verify` ｜ 积木:`editorial-overlay`/`live-chat-sync` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `full-center` (overlay-right)<br>运镜: `slow-pan`<br>转场: `reframe-slide` | 但是你说你把这个流程都摆好了，第一步、第二步、第三步、第四步，按照这个流程让AI… |
| `seg-11` | 68.8–74.9s | `process` | 1. **`three-step-flow`** (匹配语义(步骤流程/时间线)·含步骤/结构推进)<br>2. **`chapter-toc`** (匹配语义(步骤流程/时间线)·含步骤/结构推进)<br>3. **`clock-timeline-case`** (匹配语义(步骤流程/时间线)·含步骤/结构推进)<br>🧭 平行轨: 结构:`three-step-flow`/`chapter-toc` ｜ 积木:`infinite-canvas`/`form-record-sim` | 配方: **R4 教程控制台** (`tutorial-console`)<br>站位: `split-primary`<br>运镜: `static`<br>转场: `reframe-slide / in:push-from-right / out:wipe-right` | 当然您也可以用AI做一个初审，然后你再做一个二审。这样的话一直排完这个工作流程之… |
| `seg-12` | 74.9–78.4s | `cta` | 1. **`platform-cta`** (匹配语义(互动号召/三连片尾)·收尾专用加分)<br>2. **`cta-endcard`** (匹配语义(互动号召/三连片尾)·收尾专用加分)<br>3. **`comment-cta`** `[积木]` (匹配语义(互动号召/三连片尾)·收尾专用加分)<br>🧭 平行轨: 结构:`platform-cta`/`cta-endcard` ｜ 积木:`comment-cta` | 配方: **R2 真人侧栏** (`speaker-sidebar`)<br>站位: `full-center` (overlay-right)<br>运镜: `slow-pull`<br>转场: `reframe-slide / in:rack-focus` | AI它大概率就能把您的工作给它做好 |

## 真实世界相机素材采集提示

- 检出 1 处真实页面/实证窗口（`seg-08`），可在阶段 2/3 直接执行：
  `npm run capture-page -- taste-lab --url <目标网址> --slug <短英文名> --selectors "<CSS选择器>" [--record-video]`

## 一键秒查候选精确契约与可复制 JSON

- 选定具体候选后，直接运行下述命令一次拉取 `variants / durSec / props` 与可直接复制进 `storyboard.json` 的 JSON（免读整份 `.js` 源码）：
  `npm run inspect -- title-demote beat-stack clean-heading big-left cause-chain editorial-overlay line-swap stops three-step-flow platform-cta`
