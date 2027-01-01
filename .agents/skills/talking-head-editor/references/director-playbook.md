# AI 导演构图、修辞语法与编排手册（Director Playbook）

> 阶段 2 **唯一视听语法真相源**（不硬编码组件清单与定级；组件能力、定级、槽位、保护最小时长与易混区分实时取自 `director-brief.md` 与 `npm run catalog`）。

## 1. 4 步自顶向下编排心法

1. **读 `director-brief.md`，先写顶层 `directorPlan`**（`npm run brief -- <id>`）：
   - **留白呼吸（`breatherStrategy`）**：全片留出 **25%–40%** 给 `R0` 或轻负空间短语，禁连续 ≥6 镜高密满铺；
   - **证据优先（`evidenceNotes`）**：先盘点实有素材与实证句，真网页/软件优先 `media-*` + `capture-page`；
   - **高光长镜（`highlightSpans`）**：挑 1–2 处核心段做 **7–15s 长镜**（`sequence[]` + `sharedTransition` + `annotations` + `cameraBeats[]`）；
   - **锁定语汇包（`visualPalette`）**：优先从频道主力池锁 **6–10 个组件**打穿全片；缺口查 `npm run catalog -- --tier all` / `--category <cat>` / `--slot narrow`，仅极端穿透子元素隐喻走 Tier 2 `mode: "custom"` 溢出口（进门禁 1，写当期 `custom-components/`）。
2. **先定配方与语法，再选槽位兼容组件**：按第 2–3 节定 `recipe` / `speakerLayout` / `cameraMove` / `transitionIn`。
3. **查契约 + 列补料**：`npm run inspect -- <id1> <id2> --compact` 查精确 `props`/`variant`；按第 5 节写 `requiredUserInputs`。
4. **确定性红线闭环**：`npm run validate -- <id>` 自动拦截时长不足、连续高密无呼吸、语汇发散、窄栏塞重卡、挡脸、跳切未遮蔽、违规定级与字段错误；`patch-seg` 修复后生成 `storyboard.md` 进 🛑 门禁 1。

## 2. 槽位几何与 R0–R6 构图配方骨架

> 每镜必填 `segment.recipe`；一主一辅（至多 1 主槽 + 轻副槽，禁两重卡底同屏）；字阶由引擎自动放大，禁手写字号补偿。

| 槽位（`bRoll`/`overlays` 通用） | 16:9 坐标（%） | 有左下圆头像（`pip-canvas`/`pip-corner`） | 9:16 |
| :--- | :--- | :--- | :--- |
| `column-left` / `column-right` | `x5/x61 y14 w34 h66` | `column-left` 缩为 `h48` 避头像 | 顶带 `x6 y8 w88 h22` |
| `window-left` / `window-right` | `x5/x42 y9 w53 h70` | `window-left` 缩为 `y7 h54` 避头像 | 中部 `x6 y32 w88 h40` |
| `overlay-center` / `overlay-bottom-center` | `x10 y12 w80 h68` / `x20 y58 w60 h24` | `overlay-center` 缩为 `y10 h64`（配 `stageDim:true`） | `x6 y22 w82 h48` / `x6 y54 w82 h18` |

*窄栏铁律*：`column-*` / `sidecar` 仅放 `npm run catalog -- --slot narrow` 标「窄栏可」的无卡底轻排印，禁塞「仅宽幅」重卡；全屏侧栏配 `scrim` + `scrimStrength: "strong"`。

| `recipe` | 场景 | 结构与槽位角色 | 最小 JSON 骨架 |
| :--- | :--- | :--- | :--- |
| **`pure-speaker`** R0 | 情绪停顿、眼神直给、留白 | 真人全屏/羽化 + `cameraMove`/`cameraBeats[]`，`mode:"none"` | `{"recipe":"pure-speaker","speakerLayout":"full-center","cameraMove":"punch-in","bRoll":{"mode":"none","motionRationale":"留白呼吸"}}` |
| **`hero-type`** R1 | 开场钩子、核心结论、巨数 | 首镜真人在场（`full-center`+侧边无框巨标）；非首镜可配统一底床 | `{"recipe":"hero-type","speakerLayout":"full-center","cameraMove":"slow-push","scrim":"left","bRoll":{"mode":"library","componentId":"clean-heading","slotPlacement":"overlay-left","durSec":3.6,"props":{...}}}` |
| **`speaker-sidebar`** R2 | 观点陈述、2–4 要点、真人不退 | 真人全屏 + 强 `scrim` + 1 个「窄栏可」轻排印/速弹 | `{"recipe":"speaker-sidebar","speakerLayout":"full-center","scrim":"left","scrimStrength":"strong","bRoll":{"mode":"library","componentId":"beat-stack","slotPlacement":"overlay-left","durSec":4.2,"props":{...}}}` |
| **`text-window`** R3 | 评测、实拍截图/录屏或核心图表 | `pip-canvas` → `window-right` 主窗 + `column-left` 无卡底轻排印 | `{"recipe":"text-window","speakerLayout":"pip-canvas","bRoll":{"mode":"library","componentId":"media-stage","slotPlacement":"window-right","durSec":4.2,"props":{...},"overlays":[{"componentId":"beat-stack","slotPlacement":"column-left","props":{...}}]}}` |
| **`tutorial-console`** R4 | 手把手教程、多步操作 | 顶 `stageChrome(stepper)`+`subTabs` → `pip-canvas`/`pip-corner` 主窗 + `sequence[]` | `{"recipe":"tutorial-console","speakerLayout":"pip-canvas","subTabs":{"items":["步骤1","步骤2"],"activeIndex":0},"bRoll":{"mode":"library","componentId":"media-stage","durSec":4.0,"props":{...}}}` |
| **`triptych`** R5 | 并列卖点、对比、多案例墙 | 统一底床/`backdropMedia` + 宽幅数据/对比/画廊/多图主卡 | `{"recipe":"triptych","speakerLayout":"cutaway-full-broll","backdropMedia":{"src":"assets/bg.mp4","blurPx":18,"dimOpacity":0.6},"bRoll":{"mode":"library","componentId":"kpi-row","variant":"transparent","durSec":3.0,"props":{...}}}` |
| **`chapter-page`** R6 | 大章节切换（全期统一样式） | 统一底床 + 居中大标/编号/目录路标（`cutaway-full-broll`/`pip-canvas`） | `{"recipe":"chapter-page","speakerLayout":"cutaway-full-broll","bRoll":{"mode":"library","componentId":"clean-heading","variant":"centered","durSec":2.2,"props":{...}}}` |

## 3. 12 类口播修辞 → 视听语法路由

> 具体组件一律从 `director-brief.md` 主力池或 `npm run catalog -- --category <类>` 选取，禁把机制/反差全塞进纯文字列表。

| # | 修辞意图 | 配方（首/备） | 站位 | 运镜 | 转场 / 卡槽编排 | 组件家族与槽位形态 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **开场钩子/暴击** | R1 / R5 | 首镜真人在场（`full-center`+侧标）；有抠像用 `behind-speaker` | `punch-in`/`slow-push` | 切回真人用 `flip-to-next`；非首镜幕布用 `curtain-up`+`chapter-wipe` | `framing` 无框巨标 / `media` 亮相 / 强视觉钩子 |
| 2 | **观点反转/打脸** | R2 / R1 | `full-punch-in`+负空间，或 `side-feather-*` | 重音峰 `punch-in`+`snapToBeat`（核心爆点 ≤2 次 `crash-zoom-punch`）；下镜 `punch-out` | `reframe-slide`；槽位 `slide-*-in`/`zoom-through`；反转切槽 `flip-to-next` | `info` 纠偏反转类或 `framing` 短语/对焦词 |
| 3 | **双边权衡 A/B** | R3 / R5 | `center-wings` 或 `split-primary/secondary` | `static` | `reframe-slide` + `push-from-left/right` | `info` 双栏/档位/翻面对比，或 `media` 多路同屏 |
| 4 | **量级反差/数据** | R5 / R3 | `split-*` / `pip-canvas` | 图表 `static`；揭晓回真人 `punch-out` | `reframe-slide` / `zoom-through` | `num` 巨数归因/KPI 排印优先；趋势/排名用图表 |
| 5 | **软件/网页实证** | R3 / R4 | `pip-canvas` / `pip-corner` | `static`（推拉交内部焦点相机） | `reframe-slide`/`iris-reveal`/`caret-wipe`；点进局部 `zoom-into-target`/`extract-box` | 先 `capture-page`：`media` 实拍舞台（`media-crash-zoom` ≤2 次）或 `evidence` 代码/终端/扫光（+`annotations`） |
| 6 | **多品类案例爆发** | R5 / R3 | `cutaway-full-broll`/`pip-canvas`/`pip-corner` | `static` | `sequence[]` + `demote-backdrop` 沉底叠新主槽 | `media` 多图变形/Bento，或 `info` 宽幅多卡墙/环轨/扇面 |
| 7 | **操作流程/演进** | R4 / R3 | `pip-canvas`+`stepper`+`sequence[]` | `static` | 进白板 `page-peel`；幕间 `swap`/`absorb(keepSource)`/`expand-from`/`dock` | `logic` 时间轴/流程、`evidence` 终端/走读/急刹/对话 + `annotations` |
| 8 | **底层机制/架构** | R3 / R5 | `pip-canvas` | `static` | `page-peel`；`sequence[]`+`swap`/`dock` 保持空间锚点 | `logic` 分层/因果/金字塔/象限/嵌套环或 `info` 网格（慎用写理由） |
| 9 | **文献/原文引证** | R3 / R2 | `split-secondary`/`side-feather-right`/`pip-corner` | `slow-push` | `reframe-slide`+`wipe-up`/`line-carry`；抽结论用 `extract-box`/`dock` | 有原图用 `media` 划线；无原图用 `evidence` 荧光/扫光/引用 |
| 10 | **章节切换/回访** | R6 / R1 | `pip-canvas` / `cutaway-full-broll` | `static` | 上镜 `dock` 停角 + 本镜 `zoom-through`；回访 `page-peel` | `framing` 无框居中标/缩角标/章节幕布/目录或 `logic` 时间轴 |
| 11 | **单人叙事/呼吸** | R2 / R0 | `full-center`+负空间或 `side-feather-*` | 长镜 `cameraBeats[]`；居中配 `push-pan-*` | 多 `overlays[]` 分拍进退场 | `framing` 窄栏轻叠层，或纯呼吸 `mode:"none"` |
| 12 | **总结收束/CTA** | R2 / R5 | `full-center` / `pip-canvas` | `punch-out` / `slow-pull` | 切 CTA `rack-focus`/`pullback-cool`；PiP 回全屏必用 `reframe-slide` | `framing`/`evidence` 互动转化卡、关注卡或母题收官 |

## 4. 拆合镜判据与五大导演法则

- **合长镜（7–15s）**：同逻辑块不换站位 → `pip-canvas`/`split-*` 用 `sequence[]`（2–4 幕）+ `sharedTransition` + 顶栏原地刷新；单人连续观点 → `full-center` + `cameraBeats[]` + 分拍 `overlays[]`。
- **强制拆镜**：① `director-brief.md` 标 `✂️高风险跳切`（删 ≥1.5s）严禁平滑运镜跨过，须切镜换站位/`punch-in`/B-roll 遮蔽；② `⏸️气口 ≥0.65s` 作天然 `reframe-slide` 切点；③ 信息密度突变时拆镜配 `sharedTransition`。
- **五大法则**：① **体量匹配**（主角首次揭晓禁角落 `lower-third`，其仅限头衔/出处 ≤3.5s）；② **节拍与零死等**（多要点用 `cues`/`beats` 对齐词时间戳，`durSec` 覆至镜尾前 `0.3–0.5s`，末拍留 ≥0.5s 保护带）；③ **单焦点与具象文案**（对比当前亮余项暗，禁写“方案 A/指标 1”，写口播真词如 `报表.xlsx`）；④ **偏置与韵律**（`focus.x ≥ 0.56`→左叠/右人；`≤ 0.44`→右叠/左人；居中→`push-pan-*`；重音峰 `punch-in`+`snapToBeat`，后接 `punch-out`，慢语速 `slow-pull`/`slow-pan`）；⑤ **爆点克制**（`media-crash-zoom` 与 `crash-zoom-punch` 全片合计 **≤ 2 次**，禁 `rebound` 混震屏）。

## 5. `requiredUserInputs` 强制触发（门禁 1 拍板）

1. 选用 4 个 `media-*` 且本地无对应文件 → 索要图片/录屏路径与关注区（或标 `capture-page`）；
2. 口播数字模糊却拟用数值组件 → 确认精确数字或降级无框文字短语；
3. `lower-third` 头衔或引用来源未在 `.srt` 提及 → 确认文案或留空隐藏；
4. 提及多个真实品牌/工具或吉祥物 → 以 `kind: "brand-asset"` 汇总透明 PNG Logo 清单。
