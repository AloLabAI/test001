# 全局人物站位与平台安全区规范

同时约束 **16:9 横屏（1920×1080）** 与 **9:16 竖屏（1080×1920）**，真相源见 `packages/schema/src/staging.ts` 与根目录 `channel-profile.json` 的 `disabledLayouts`（可用 `npm run studio -- layouts [list|enable|disable]` 管理，已禁用站位在 `validate` / `compile` 阶段硬拦截）。

## 1. 标准人物站位（`speakerLayout` · 启用 10 种 / 暂禁 3 种）

### 1.1 当前启用站位（10 种）

| Preset ID | 16:9 横屏构图 | 9:16 竖屏构图 | 适用语义 |
| :--- | :--- | :--- | :--- |
| `full-center` | 真人全屏居中（100%） | 真人全屏居中（眼位上 1/3） | 开场拉近、情绪表达、配侧边负空间无框叠层（`overlay-left/right` + 自动单侧 `Scrim`）与收束 |
| `full-punch-in` | 中心推进至 `1.12x` | 中心推进至 `1.12x` | 强调判断、转折反问、承接跨镜动效或重音强化 |
| `split-primary` | **左人右图**（左 39% 人 + 右 54% B-roll，底边 79%） | **上图下人**（上 35% B-roll + 下 54% 人） | 边讲边看数据、对比卡、数值滚动、流程拆解主力 |
| `split-secondary` | **右人左图**（左 54% B-roll + 右 39% 人，底边 79%） | **上人下图**（上 48% 人 + 下 27% B-roll） | 与 `split-primary` 交替防疲劳（人物偏右时首选；9:16 自动触发字幕避让） |
| `side-feather-left` | **左人右融底**（人在左 62% 羽化融底 + 右 50% 无框 B-roll） | **上人下融底**（人在上 58% 羽化 + 下 B-roll） | 比硬分屏更具电影感，适合无框观点大字或趋势图 |
| `side-feather-right` | **右人左融底**（人在右 62% 羽化融底 + 左 50% 无框 B-roll） | **下人上融底**（人在下 62% 羽化 + 上 B-roll） | 人物偏右（`speakerFocus.x >= 0.56`）时的首选高级构图 |
| `pip-corner` | 居中大主卡（88%×72%）+ 左下 `360px` 头肩大圆头像 | 左上 27%×16% 圆角画中画 + 中部主视觉 | 多要点切换、设备框截图、6 格 Bento、3D 路线 |
| `pip-canvas` | 100% 全出血白板画布 + 左下 `360px` 头肩大圆头像（可配 `stageChrome`/`subTabs`） | 全出血白板 + 左上 `302px` 头肩圆头像 | 深度评测、软件/网页实证与多态 Macro-Scene 主力站位 |
| `center-wings` | 真人居中（38%）+ 左 `primary`（26.5%）+ 右 `secondaryOverlay`（26.5%） | 中段真人 + 上主卡 + 下副卡 | 真人居中当裁判、左右双翼强对照（A vs B / 旧法 vs 新法） |
| `cutaway-full-broll` | 纯 B-roll 全屏不透明幕布切出（人声不断） | 纯 B-roll 中心安全框切出 | 开场/章节大标题、全幅 3D/对比演示（退场配 `curtain-up` + 下镜 `chapter-wipe`） |

### 1.2 当前暂禁站位（3 种 · 引擎保留，策划新片严禁选用）
- `pip-canvas-right`（右下圆头像白板）、`pip-rect-right` / `pip-rect-left`（主从矩形工作台）：默认禁用，软件演示改用 `pip-canvas` 或 `pip-corner`。

## 2. 负空间、自动单侧 `Scrim` 与通透规则

1. **先校准 `speakerFocus`，再落负空间**：阶段 1 核对 `snapshots/probe-focus.png` 写入真实 `speakerFocus`（禁盲用默认 `{ 0.5, 0.35 }`）：
   - 偏右（`x >= 0.56`）→ 全屏叠层放 `overlay-left`（16:9 `x:3.5% w:42%`）；
   - 偏左（`x <= 0.44`）→ 放 `overlay-right`（16:9 `x:54.5% w:42%`）；
   - 居中（`0.44 < x < 0.56`）→ 配 `cameraMove: "push-pan-left/right"` 推偏腾出负空间（零黑边），严禁把卡片压在人物头顶正上方。
2. **自动单侧柔暗压底**：全屏挂侧边叠层默认 `scrim: "auto"` 自动压暗对应侧杂乱背景（杂乱背景加 `scrimStrength: "strong"`），无需时显式设 `scrim: "none"`。
3. **容器通透**：子槽位组件外框保持透明或细边，严禁套多余不透明黑底大盒。

## 3. 构图硬约束与三节奏模式

1. **A-roll 为核**：保持真人出镜主体与呼吸锚点，不采用纯无真人模式。
2. **三节奏模式（`pacingProfile`）**：
   - `fast-tech`（1–3 分钟工具盘点）：平均 1.5–3.0s 切镜，`full-center` 负空间 ↔ `cutaway-full-broll` ↔ 连续 `pip-canvas`；
   - `standard`（1–2 分钟常规干货）：平均 3–6s 切镜，**禁连续 ≥3 镜锁死同一站位**（`pip-canvas` 及跨镜 `spanEndSec` 除外）；
   - `deep-dive`（3–10 分钟深度评测）：允许连续 20–45s `pip-canvas` 白板心流，每章切回 6–15s 真人全屏总结。
3. **`pip-corner` / `pip-canvas` 回全屏必用 `transitionIn: "reframe-slide"`**（引擎自动延时垫底 `0.46s` 无缝解圆，杜绝黑底硬切）。
4. **9:16 竖屏平台禁区**：右侧 `15%`、底部 `19%`、顶部 `10%` 严禁放关键文字或角标。
5. 每次站位切换须在 `layoutRationale` 写明简短理由。
