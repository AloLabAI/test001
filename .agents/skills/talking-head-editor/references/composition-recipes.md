# 构图配方速查（Composition Recipes R1–R6）

> 写分镜**每镜必填 `segment.recipe`**；`storyboard-lint` 会校验 `recipe-mismatch` 与全出血单层空镜 `visual-density`。具体组件 `props` / `variant` 一律以 `npm run inspect -- <id>` 为准。

## 通用规则与新槽位

- **一主一辅**：同镜最多 1 个主窗 + 1 个无卡底纯排印辅栏，禁止两张重卡片底同屏。
- **字阶自动**：引擎按槽位宽度自动放大字号，文案保持短句（单行 ≤12 字、条目 ≤10 字），**禁手写字号补偿**；局部微调用 `bRoll.typeScale` / `overlays[].typeScale`。
- **浅色舞台注意**：浅底 `pip-canvas` 文字栏优先用 `checklist-pop (transparent)` / `rank-bars (transparent)` / `beat-stack (transparent)` / `clean-heading`；真人全屏侧栏配 `scrim` + `beat-stack` / `kinetic-phrase`。

| 新槽位（`bRoll`/`overlays` 通用） | 16:9 坐标（%） | 有左下圆头像（`pip-canvas`/`pip-corner`）时 | 9:16 |
| :--- | :--- | :--- | :--- |
| `column-left` / `column-right` | `x5/x61 y14 w34 h66` | `column-left` 自动缩为 `h48` 让开头像 | 顶部横带 `x6 y8 w88 h22` |
| `window-left` / `window-right` | `x5/x42 y9 w53 h70` | `window-left` 自动缩为 `y7 h54` 让开头像 | 中部 `x6 y32 w88 h40` |
| `overlay-center` / `overlay-bottom-center` | `x10 y12 w80 h68` / `x20 y58 w60 h24` | `overlay-center` 自动缩为 `y10 h64` 避开左下头像（透明无幕布，配 `stageDim: true` 绝佳） | `x6 y22 w82 h48` / `x6 y54 w82 h18` |

---

## R1–R6 配方骨架

| `recipe` | 何时用 | 结构与推荐主/辅组件 | 最小 JSON 骨架 |
| :--- | :--- | :--- | :--- |
| **`hero-type`**<br>R1 巨字宣言 | 开场钩子、核心结论、震撼数字 | 底床 / 真人在场（首镜优先 `full-center`+左大标）→ `clean-heading` / `number-arc-hook` / `title-card` / `kinetic-phrase` | `{"recipe":"hero-type","speakerLayout":"full-center","cameraMove":"slow-push","scrim":"left","bRoll":{"mode":"library","componentId":"clean-heading","slotPlacement":"overlay-left","durSec":3.6,"props":{...}}}` |
| **`speaker-sidebar`**<br>R2 真人侧栏 | 观点陈述、列 2–4 要点、真人不退场 | 真人全屏 + `scrim` + `scrimStrength:"strong"` → `beat-stack` / `checklist-pop(transparent)` + 可选 `slider-pill`/`metric-sparkline`（按 `speakerFocus.x` 定左右） | `{"recipe":"speaker-sidebar","speakerLayout":"full-center","scrim":"left","scrimStrength":"strong","bRoll":{"mode":"library","componentId":"beat-stack","slotPlacement":"overlay-left","durSec":4.2,"props":{...}}}` |
| **`text-window`**<br>R3 左文右窗 | 工具实测、评测、有截图/录屏或图表 | 底床 + `pip-canvas` → `window-right` 主窗（`media-stage` / `media-crash-zoom` / 图表 / `code-diff` / `terminal-window`）+ `column-left` 排印栏（`checklist-pop`/`rank-bars`/`beat-stack` `transparent` 或 `clean-heading`） | `{"recipe":"text-window","speakerLayout":"pip-canvas","bRoll":{"mode":"library","componentId":"media-stage","slotPlacement":"window-right","durSec":4.2,"props":{...},"overlays":[{"componentId":"checklist-pop","variant":"transparent","slotPlacement":"column-left","props":{...}}]}}` |
| **`tutorial-console`**<br>R4 教程控制台 | 手把手教程、多步操作 | 顶 `stageChrome(stepper)` + `subTabs` → 中 `media-stage`（`focus`+`marks` / `phone`）+ `pip-canvas`/`pip-corner`；每章开篇复用同位置常驻导航 | `{"recipe":"tutorial-console","speakerLayout":"pip-canvas","subTabs":{"items":["步骤1","步骤2"],"activeIndex":0},"bRoll":{"mode":"library","componentId":"media-stage","durSec":4.0,"props":{...}}}` |
| **`triptych`**<br>R5 三联 | 三个并列卖点 / 数据 / 步骤 | `backdropMedia` 底床 / 纯色 → 三等分 `kpi-row(transparent)`（数据优先排印）/ `bento-grid` / `three-step-flow` / `tier-compare` / `card-flip-reveal`（慎用） | `{"recipe":"triptych","speakerLayout":"cutaway-full-broll","backdropMedia":{"src":"assets/bg.mp4","blurPx":18,"dimOpacity":0.6},"bRoll":{"mode":"library","componentId":"kpi-row","variant":"transparent","durSec":3.0,"props":{...}}}` |
| **`chapter-page`**<br>R6 章节页 | 章节切换（全期固定同一样式） | 纯色/底床 → 强调编号 + 巨标 + 角标 Logo：`clean-heading(centered)` / `title-card(chapter)` / `chapter-toc` / `title-demote` | `{"recipe":"chapter-page","speakerLayout":"cutaway-full-broll","bRoll":{"mode":"library","componentId":"title-card","variant":"chapter","durSec":2.2,"props":{...}}}` |
