# 口播修辞意图 → 多维视听语法联合路由表

写分镜时**严禁只孤立选组件而让站位/运镜/转场千篇一律**。**先按下方「首选构图配方」表选定配方（`recipe`，详见 [composition-recipes.md](./composition-recipes.md)）**，再定站位/运镜/载体。先读 `npm run suggest -- <projectId> [--pacing ...]` 输出的 **3 轨并行导演简报**（轻叠层 / 结构组件 / 真实相机 + 实有素材探针 + `sidecar`/`center-wings` 叠层组合 + 卡槽编排提示），再由 AI 导演结合整稿语境，按本表把**口播修辞意图**映射到「站位 + 运镜 + 转场/卡槽编排 + 视觉载体」，切勿盲从单一 Top-1。

## 1. 12 类高频口播修辞联合路由

| # | 口播修辞意图 | 首选站位（含镜像与高阶） | 首选运镜（含韵律联动） | 首选转场 / 出入场 / 卡槽编排 | 视觉载体优先序（组件 / 真实相机） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **开场强钩子 / 成片暴击** | `cutaway-full-broll` 或 `full-center` + 侧边巨标；有抠像通道时用 `full-center` + `behind-speaker` | 切回真人首镜用 `punch-in` 或 `slow-push` | 幕布离场 `curtain-up` + 下镜 `chapter-wipe`；全屏 B-roll 切回真人落侧栏用 **`sharedTransition: "flip-to-next"`** | `media-live-bento` / `media-stage (tilt-reveal)` / `clean-heading` / `card-stack`（模板/方案集先叠一摞再展扇抽主角）/ `brace-expand` / `avatar-slot-cycle` / `number-arc-hook` / `title-card` / `logo-reveal` / `kpi-row` / `split-flap` |
| 2 | **强观点反转 / 打脸误区** | `full-punch-in` + 侧边负空间，或 `side-feather-left/right`（按人物左右偏置） | 句首重音峰卡点 `punch-in` + `snapToBeat: true`（全片 1–2 处核心爆点可升级 **`crash-zoom-punch`**）；下一镜接 `punch-out` 释放张力 | 站位变用 `reframe-slide`；槽位用 `slide-left/right-in` / `zoom-through` / 爆点 **`crash-zoom-punch`**；两卡槽直接反转用 **`sharedTransition: "flip-to-next"`** | `myth-vs-fact` / `error-retype` / `rack-focus-pair` / `kinetic-phrase` / `beat-stack` |
| 3 | **双边权衡 / A vs B 裁判** | **`center-wings`**（真人居中当裁判 + 左 `primary` 右 `overlays[0]`）；或 `split-primary/secondary` | `static`（双翼对称稳焦） | `reframe-slide` + `push-from-left/right` | `card-flip-reveal`（功能→量化成果 3D 翻面）/ `comparison-split` / `vs-table` / `tier-compare` / `spectrum-scale` / `media-live-bento` |
| 4 | **数量级反差 / 硬核数据** | `split-primary`（人物偏左）或 `split-secondary`（人物偏右）/ `pip-canvas` | 静态图表配 `static`；单数揭晓后回真人配 `punch-out` | `reframe-slide`；大反差图表可配 `zoom-through` | `big-left` / `bar-chart-grow` / `kpi-row` / `rank-bars` / `cell-grid` / `donut-breakdown` / `line-chart` / `stack-count` / `gauge-meter` |
| 5 | **真实软件 / 网页 / 后台实证** | **`pip-canvas`**（100% 全出血演示窗 + 左下 `360px` 头肩大圆）或 **`pip-corner`**（居中大卡 + 左下头肩大圆） | `static`（画面焦点交由内部摄影机） | `reframe-slide`；从点击点展开局部用 **`iris-reveal`**；AI/代码段切入用 **`caret-wipe`**；从截图局部框切进下镜用 **`sharedTransition: "zoom-into-target"`**（推穿）或 **`"extract-box"`**（原图撤出焦点框放大） | **先跑 `capture-page` 获取 2× 图与百分比坐标**：单图聚焦+划线/圈重点→`media-stage`（`focus` + `marks` / `tilt-reveal` / `phone`）、功能段强点名 6 帧急推→**`media-crash-zoom`（`rebound`\|`slam`，crashZoom）**、2×2切主→`media-grid-hero`、多视频同播→`media-live-bento`、代码走读→`code-walk`、无外图扫描校验→`scan-verify`、长列表急刹→`scroll-brake`、多步 CLI 空间巡航→`terminal-3d`（配 `bRoll.annotations` 补光标/弯箭） |
| 6 | **多品类案例爆发 / 作品展示** | `cutaway-full-broll` 或 `pip-canvas` | `static` | 长镜头 `sequence[]` 配 **`demote-backdrop`** 降级退居背景并叠加新主槽 | `media-live-bento` / `media-grid-hero` / `card-stack`（3–9 张卡先叠一摞再展扇抽出主角卡，支持 `media` 插图/录屏）/ `avatar-slot-cycle`（一位多角色轮换）/ `multi-phone-showcase` |
| 7 | **操作流程 / AI 自动化演进** | 连续步骤用长镜头 **`bRoll.sequence[]`** + `stageChrome.style: "stepper"` + `pip-canvas`（每幕原地刷新 `subTabs`/`sectionHeader`） | `static` | 真人进白板用 **`page-peel`**；幕间用 **`swap`** / **`absorb`（支持 `keepSource: true` 分身飞入）** / **`expand-from`** / **`dock` 任意重排** | `chat-thread` / `terminal-window` / `terminal-3d` / `timeline-travel` / `scroll-brake` / `three-step-flow` / `timeline-scan` / `clock-timeline-case`（叠加 `bRoll.annotations` 零代码光标点击与便签） |
| 8 | **底层机制 / 系统架构 / 全局地图** | `pip-canvas`（全出血白板 + 左下 `360px` 头肩大圆） | `static` | 进入用 `page-peel`；长镜头内用 **`sequence[]` + `swap` / `dock`** 串联总览与局部拆解 | `world-canvas` / `layer-stack` / `io-pipeline` / `branch-tree` / `pyramid-layers` / `quadrant-matrix` / `nested-rings` / `venn-overlap` / `cause-chain` |
| 9 | **文献 / 研报 / 原文引证** | `split-secondary` / `side-feather-right` / `pip-corner` | `slow-push`（极轻推进） | `reframe-slide` + `wipe-up` / `zoom-through` / `line-carry`；原图高亮后抽离切下镜结论卡用 **`sharedTransition: "extract-box"`** 或 **`dock`** 左驻留 | `media-stage`（`marks: highlight/circle/underline/box` + `focus`）/ `scan-verify`（无外图文档/规则扫光体检）/ `archive-stamp` / `text-highlight` / `quote-card` |
| 10 | **章节切换 / 承上启下回访** | `pip-canvas` / `cutaway-full-broll` | `static` | 上镜配 **`sharedTransition: "dock"`** 缩略停靠角落 + 本镜 `zoom-through`；回访用 `page-peel` | `app-dock-hub`（多工具母题打勾）/ `chapter-toc` / `title-demote` / `clean-heading` |
| 11 | **长段单人叙事 / 深度观点铺陈** | `full-center` + 侧边负空间（人物偏右用 `overlay-left`，偏左用 `overlay-right`）或 `side-feather-left/right` | **打破 `static` 惯性**：长镜头用 **`cameraBeats[]`** 在重音点叠 `punch-in`/`slow-pull`；居中人物用 `push-pan-left/right` | 多副槽 `overlays[]` 用 `startOffsetSec` + `endOffsetSec` 按节奏分拍进退场 | `kinetic-phrase` / `beat-stack` / `checklist-pop (transparent)` / `slider-pill` / `annotation-cue` / `icon-pop` / `audio-wave-overlay` |
| 12 | **总结收束 / 互动转化片尾** | `full-center`（回真人眼神连接）或 `pip-canvas` | 高潮后用 **`punch-out`**，尾声余韵用 **`slow-pull`** | 总结切向互动 CTA 用 **`rack-focus`** 或 **`pullback-cool`**；画中画回全屏必用 `reframe-slide` | **`platform-cta`**（B站长按三连/YouTube摇铃/通用关注）/ **`creator-follow-card`**（主页关注卡）/ `cta-endcard` / `app-dock-hub (constellation-outro)` |

## 1.5 修辞意图 → 首选构图配方

| # | 修辞意图 | 首选配方 | 备选配方 |
| :--- | :--- | :--- | :--- |
| 1 | 开场强钩子 | `hero-type` R1 | `triptych` R5（三个硬数据开场） |
| 2 | 强观点反转 | `speaker-sidebar` R2 | `hero-type` R1 |
| 3 | 双边权衡 / A vs B | `text-window` R3 | `triptych` R5 |
| 4 | 数量级反差 / 硬核数据 | `triptych` R5 | `text-window` R3（图表主窗 + 榜单栏） |
| 5 | 真实软件 / 网页实证 | `text-window` R3 | `tutorial-console` R4 |
| 6 | 多品类案例爆发 | `text-window` R3 | `hero-type` R1（压暗截图墙底床 + 巨字） |
| 7 | 操作流程 / 自动化 | `tutorial-console` R4 | `text-window` R3 |
| 8 | 底层机制 / 架构 | `text-window` R3 | `triptych` R5 |
| 9 | 文献 / 原文引证 | `text-window` R3 | `speaker-sidebar` R2 |
| 10 | 章节切换 | `chapter-page` R6 | `hero-type` R1 |
| 11 | 长段单人叙事 | `speaker-sidebar` R2 | — |
| 12 | 总结收束 / 片尾 | `speaker-sidebar` R2 | `triptych` R5 |

## 1.8 站位锁死（合长镜头） vs 站位切换（拆短镜头）4 条硬判据

`npm run suggest` 按 3–6s 划分的是**语义拍（Beat）**，写 `storyboard.json` 时按以下 4 条硬判据决定“合长镜头”还是“拆短镜头”：

1. **同一逻辑块 + 无需换站位 → 合并为 1 个长镜头（7–15s，锁死单一 `speakerLayout`）**：
   - 连续 2–3 个语义拍讲的是同一因果/步骤/总分拆解（如步骤 1→2→3、表格满幅→降级沉底叠结论、提示词喂料→展开结果）→ 锁定 `pip-canvas` / `split-*` / `cutaway-full-broll`，用 **`bRoll.sequence[]` + `sharedTransition`（`swap`/`demote-backdrop`/`dock`/`absorb`/`expand-from`）+ 顶栏 `subTabs`/`sectionHeader` 原地刷新**推进（控制 2–4 幕、总长 ≤ 15s、单幕 ≥ 0.8s）；
   - 连续 2–3 个语义拍均为平稳单人观点阐述且无大图表/实证截图插入 → 锁定 **`full-center`**，内部用 **`cameraBeats[]`** 在重音拍叠加 `punch-in`/`slow-pull` 呼吸，配 `overlays[]` 分拍进退场。
2. **出现粗剪物理大跳切 → 强制拆短镜头并换站位**：
   - 两拍边界存在 `roughCutJumpCuts`（删去 `≥ 1.5s` 或 `visualJumpRisk: "high"`）时**禁止合长镜**，必须在跳切点拆镜并配合换站位 / `punch-in` / B-roll 遮蔽人像瞬移。
3. **出现声学长气口（`≥ 0.65s`）或大章节 / 强反转 → 拆短镜头换站位**：
   - 声学探针检出 `pauseAfterSec ≥ 0.65s` 时作为天然 `reframe-slide` 换站位切点；强反差断言（`turn-myth`）或切换大章节时主动拆镜建立节奏反差。
4. **信息密度突变 → 拆短镜头 + 镜间编排衔接**：
   - 从纯口播切进高细节网页截图/双边裁判，或从全屏 B-roll 切回真人建立眼神连接（如 `cutaway-full-broll → full-center` 配跨槽 `flip-to-next`），拆镜换站位并由 `reframe-slide` / `sharedTransition` 物理衔接。
   - **优先采纳 `suggest` 简报中的 `sequence-merge-candidate` 提示**（已自动过滤大跳切、长气口与反转断点）。

## 2. 人物偏置与声学韵律快速对齐规则

1. **镜像站位不偏科（由 `project.json.speakerFocus.x` 决定，且严格遵守 `channel-profile.json` 站位禁用清单）**：
   - `x >= 0.56`（人物偏右）→ 优先使用 `overlay-left`、`side-feather-right`、`split-secondary`、`pip-canvas`。
   - `x <= 0.44`（人物偏左）→ 优先使用 `overlay-right`、`side-feather-left`、`split-primary`、`pip-canvas`。
   - `0.44 < x < 0.56`（人物居中）→ 全屏侧边叠层优先配 `push-pan-left` / `push-pan-right`，并自然轮换左右分屏、`side-feather-left/right` 与 `center-wings`。
2. **声学韵律唤醒全套运镜（读 `npm run suggest` 简报中的 `🎙️` 标记）**：
   - 强重音峰（`strength: "high"`）→ 全屏段卡点 `punch-in` + `bRoll.snapToBeat: true`；
   - 紧接 `punch-in` 后的释缓句 → 主动配 `punch-out` 回拉；
   - 慢语速（`pace: "slow"`）或收官总结 → 配 `slow-pull` 或 `slow-pan`，杜绝整片 90% 死锁 `static`；
   - 长气口停顿（`≥ 0.65s`）→ 作为 `reframe-slide` 换站位的天然切点。

## 3. Shotcraft P0 动效选型分工与避坑铁律

1. **纵向长卷急刹 vs 横向时间旅行分工**：
   - 更新日志、长列表筛选、多版本条目快速略过并精准钉死最重磅一条 → 用 **`scroll-brake`**（`changelog` 目标抬升 / `reticle-lock` 同帧四角准星咬合）；
   - 跨年发展史、版本里程碑横向推进 + 末刻度推近 → 用 **`timeline-travel`**；两卡同属高速刹车语义，相邻镜头禁止连用。
2. **词槽轮换 vs 角色对焦框分工**：
   - 纯短词/属性词句尾轮换 → `word-slot-cycle`；
   - 句中「同一位置 × 多种角色/岗位/身份」快速枚举 → **`avatar-slot-cycle`**（对焦框钉死，禁止放超过 6 项）。
3. **因果翻面与扫描体检内容契约**：
   - **`card-flip-reveal`** 正面必须写“功能/动作/投入”，背面必须写“大号量化成果与前后对照”（严禁正反面都写干瘪标题导致翻面无因果惊喜）；
   - **`card-stack`** 专用于交代“我们有一整套模板 / 方案 / 案例库”的建立镜头（3–9 张卡推荐 5/7/9 奇数张，先越落越快叠成有分量的一摞，再展成扇面抽出中心主角卡；有真实页面截图时可用 `items[].imageSrc`）；
   - **`scan-verify`** 专用于无外部截图时的文档/规则/代码 AI 实时扫描解析校验；已有真实截图并需局部标注时改用 `media-stage`（`focus` + `marks`）。
4. **单强调色与中长时卡片保护带**：
   - **`brace-expand`**（符号拉幕定调）与 **`scan-verify`** 严格消费当前 `--kf-color-accent`，浅底或暗棚叠加真人负空间时可切换 `transparent` 变体；
   - **`terminal-3d`**（建议 ≥ `6.0–7.2s`）、**`card-stack`**（≥ `4.6s`）、**`card-flip-reveal`**（≥ `4.2s`）、**`scroll-brake` / `timeline-travel`**（≥ `4.0s`）、**`avatar-slot-cycle`**（≥ `3.8s`）属中长节奏叙事卡，必须保证片段时长充裕，且末段保留 ≥ `0.5s` 镜尾保护带。
5. **实证推镜分工（`media-stage` vs `media-crash-zoom`）**：
   - 常规单图/录屏平缓推近聚焦 + 随图荧光划线/手绘圈重点 → **`media-stage`**（`props.focus` + `props.marks`）；3D 立起用 `variant: "tilt-reveal"`，竖屏 App 用 `variant: "phone"`；
   - 功能段强“点名”一拍 6 帧急推砸向目标卡 → **`media-crash-zoom`**（`crashZoom`，弹性点名用 `variant: "rebound"`，强调级重击用 `variant: "slam"` 撞停震屏，目标特写需配高清源图或 `hiresSrc` 防糊字）；全片（含 A-roll `cameraMove: "crash-zoom-punch"` 与槽位 `enterEffect: "crash-zoom-punch"`）**严守 ≤ 2 次**，禁止 `rebound` 与震屏混用。
