# 组件 3 级选取与动效合理性守则

## 1. 先定配方与宏观，再按 3 档选载体 + 通用卡槽编排

> **防偷懒路由锁**：写逐镜前先扫 `component-candidates.md` 的《宏结构编排建议》，为全片挑出 1–2 处高光连续段（优先用长镜头 **`bRoll.sequence[]` + 通用卡槽编排 `sharedTransition` + `bRoll.annotations` + `cameraBeats[]`**），再为每镜选定构图配方（`recipe` R1–R6，见 [composition-recipes.md](./composition-recipes.md)）和频道分级（`npm run tier -- list`：招牌优先且豁免冷却 / 常用按语义 / 慎用须在 `motionRationale` 写「慎用理由：……」 / 禁用硬报错）。字阶由引擎自动放大，严禁手写字号补偿。

1. **Tier 1 · `ui-lib` 官方统一组件库（`mode: "library"`）**：全量 91 个可用官方组件（另含 `sample` 验证桩），按 `mediaPolicy` 分为三类：
   - **纯生成组件（78 个，`mediaPolicy: "none"`）**：零外部素材直接驱动排印/图表/流程/拟物 UI；
   - **混血组件（9 个，`mediaPolicy: "optional"`）**：`card-stack` / `multi-phone-showcase` / `entity-card` / `clock-timeline-case` / `social-card` / `creator-follow-card` / `app-dock-hub` / `logo-reveal` / `rank-bars`——有真图或 `.mp4` 录屏就贴图播放，缺省自动降级为组件自带卡片/线框/首字母；
   - **实拍素材组件（4 个，`mediaPolicy: "required"`）**：`media-stage`（单图/录屏 + `clean` / `tilt-reveal` / `phone` + 正交 `focus` 放大聚焦与 `marks` 荧光划线/圈重点）、`media-crash-zoom`（6 帧急推点名 `rebound` / `slam`，全片 ≤ 2 次）、`media-grid-hero`（2×2 网格变形 1 主 3 辅）、`media-live-bento`（2–4 路画面同屏 Bento 同播）。统一使用组件原生外框 `frame: "card"`（贴边+1px光边）或 `"bleed"`（全屏槽位自动脱框），必写 `requiredUserInputs` 提示补图/录屏。
   - **空间唯一 × 时间串行（一主多副）**：同一时刻最多 1 个主卡槽 + 最多 4 个轻副槽（`overlays[]`，支持 `endOffsetSec` 提前离场与 `sharedTransition: absorb` 飞入主槽）；长镜头内允许通过 `bRoll.sequence[]` 按时间串行接力多个主槽，并用 `sharedTransition`（`flip-to-next` / `swap` / `absorb` / `expand-from` / `dock` / `demote-backdrop`）和 `bRoll.annotations`（光标/弯箭头/划红杠便签）完成零代码多幕编排。
   - 薄索引见 [ui-lib/INDEX.md](../../../../ui-lib/INDEX.md)，选中后运行 `npm run inspect -- <id1> <id2> [--compact]` 查精确参数。
2. **Tier 2 · AI 自绘多态场景（`mode: "custom"`）**：仅限 ~5% **穿透卡槽操作内部子元素**的极端共享变形场景启用，先在 `storyboard.json` 写 `customSpec` + `beats` 走门禁 1；获批后按 [custom-component-contract.md](./references/custom-component-contract.md) 只写入当期 `projects/<projectId>/custom-components/`，严禁修改 `ui-lib/`。

## 2. 隐喻与微观情景剧优先检查（阶段 2 必做）

禁止把“机制原理、痛点反差、多产品横评、自动化流程、时代演进”全塞进 `num-list` / `vs-table` 纯文字卡：
1. **高表现力组件 + 卡槽编排优先**：功能→成果反差用 `card-flip-reveal`；模板库建立用 `card-stack`；AI 校验解析用 `scan-verify`；一位多角色用 `avatar-slot-cycle`；长卷急刹用 `scroll-brake`；版本演进用 `timeline-travel`；多步 CLI 巡航用 `terminal-3d`；多幕流程串联用长镜头 `bRoll.sequence[]` + `sharedTransition` + `bRoll.annotations` 光标/弯箭头。
2. **单焦点退暗 & 具象颗粒度**：多列对比必须当前列高亮、余列退暗；禁止写“任务 A / 方案 B / 指标 1”，必须写贴合口播的真实颗粒度文案（如 `报表.xlsx`、`¥499 → ¥459`）。

## 3. 动效编排五大导演法则

1. **体量匹配**：主角产品/核心概念首次揭晓禁用角落小号 `lower-third`，必须升格为主舞台分屏或 `pip-canvas`/`pip-corner`；`lower-third` 仅限人物头衔/出处注脚（≤3.5s）。
2. **口播节拍同步**：单镜连举 2–4 个要点时必须拆内部多节拍（`cues` / `beats`），严格对齐 `.srt` 词语时间戳。
3. **零死等**：`bRoll.durSec` 覆盖至镜尾前 `0.3–0.5s`（`fast-tech` 镜尾保护带 ≥0.35s），杜绝播完死等。
4. **视觉连续性优先靠「长镜头 `sequence[]` + 通用卡槽编排」**：人物站位不变的多幕推进优先合并为长单镜（全屏时配 `cameraBeats[]` 推拉），人物站位变化时拆镜并在交界处配 `sharedTransition`（如 `flip-to-next` 跨槽反转、`absorb` / `expand-from`、`demote-backdrop`）。
5. **负空间优先与容器通透**：全屏叠层优先落人物另一侧负空间（`overlay-left`/`right`），禁压头顶；子槽位组件外框通透，不套多余黑底大盒。

## 4. 类别停留基线与最小时长

| 载体类别 | 典型代表 | 推荐站位 | 最小停留 |
| :--- | :--- | :--- | :--- |
| 标题 / 章节 / 母题 | `title-card`、`clean-heading`、`brace-expand`、`avatar-slot-cycle`、`title-demote`、`app-dock-hub` | `cutaway-full-broll` / `pip-canvas` / `pip-corner` | 1.6–4.4s |
| 轻叠层 / 负空间短语 | `kinetic-phrase`、`beat-stack`、`slider-pill`、`audio-wave-overlay`、`keyword-callout`、`word-slot-cycle`、`alert-banner` | `full-center` / `full-punch-in` 侧边或 `sidecar` | 1.0–3.0s |
| 身份/出处角标 | `lower-third` | `full-center` (`overlay-bottom`) | 2.0–3.5s |
| 数据 / 对比 / 流程 / 终端 | `kpi-row`、`bar-chart-grow`、`comparison-split`、`card-flip-reveal`、`card-stack`、`three-step-flow`、`scan-verify`、`scroll-brake`、`timeline-travel`、`terminal-3d` | `split-*` / `pip-corner` / `pip-canvas` / `cutaway-full-broll` | 常规 2.4–3.6s；`card-flip-reveal`≥4.2s、`card-stack`≥4.6s、`scroll-brake`/`timeline-travel`≥4.0s、`scan-verify`≥3.8s、`terminal-3d`≥6.0s |
| 长时多段结构 | `skeleton-fill`、`line-swap`、`world-canvas` | `pip-corner` / `cutaway-full-broll` | `skeleton-fill`≥4.8s、`line-swap`≥7.5s、`world-canvas` 8–14s |
| 实拍素材组件 | `media-stage`、`media-crash-zoom`、`media-grid-hero`、`media-live-bento` | `pip-canvas` / `pip-corner` / `cutaway-full-broll` | ≥2.4s |

## 5. 高频易混群一句话拍板矩阵（8 大撞车家族）

| 易混家族 | 一句话分流决策 |
| :--- | :--- |
| **1. 时间线与演进** | 简洁节点 → `timeline-scan`；变速弹簧+末刻度推近（≥4s） → `timeline-travel`；电子钟/24h 实战（支持插图/视频） → `clock-timeline-case` |
| **2. 对比、定价与反转** | 双栏文字 → `comparison-split`；多维打勾表 → `vs-table`；档位定价 → `tier-compare`；功能→成果 3D 翻面 → `card-flip-reveal`；误区反转 → `myth-vs-fact` / `error-retype`；拉焦切主 → `rack-focus-pair`；多路实拍视频同屏对比 → `media-live-bento` |
| **3. 实证聚焦与体检** | 截图平缓放大聚焦+荧光划线/圈重点 → `media-stage`（`focus` + `marks`）；单目标一拍 6 帧急推（全片≤2次，crashZoom） → `media-crash-zoom`（`rebound`\|`slam`）；无外图扫光解析 → `scan-verify` |
| **4. 列表、长卷与接力** | 编号原则 → `num-list`；打勾验收 → `checklist-pop`；侧边速弹 → `beat-stack`；长日志急刹钉一条 → `scroll-brake`；短词句尾轮换 → `word-slot-cycle`；同位多角色轮换 → `avatar-slot-cycle` |
| **5. 多图与多作品空间** | 3–9 张叠摞展扇抽主卡（支持可选 `media`） → `card-stack`；2×2 网格切 1 主 3 辅 → `media-grid-hero`；2–4 路视频/图同播 → `media-live-bento`；多台竖屏手机（支持图/录屏） → `multi-phone-showcase` |
| **6. 原文、文档与代码** | 书摘大引号 → `quote-card`；纯文荧光划重点 → `text-highlight`；真原图荧光划线/圈重点 → `media-stage`（`marks`）；代码 Diff → `code-diff`；代码滑焦走读 → `code-walk`；单窗 CLI → `terminal-window`；多窗 3D CLI（≥6s） → `terminal-3d` |
| **7. 数据与量级冲击** | 单数滚动 → `number-roll`；翻牌强记忆 → `split-flap`；并列 KPI → `kpi-row`；单指标+迷你折线 → `metric-sparkline`；柱状对比 → `bar-chart-grow`；大数结论+归因 → `big-left`；占比 → `donut-breakdown`/`cell-grid`；走势拐点 → `line-chart` |
| **8. 开场定调与轻叠层** | 不透明幕布 → `title-card`；无框双色标题 → `clean-heading`；花/方括号拉幕 → `brace-expand`；圆弧数字钩子 → `number-arc-hook`；极简无框短语 → `kinetic-phrase`；侧边速弹 → `beat-stack` |

## 6. 「待用户补充信息」强制触发规则（`requiredUserInputs`）

遇到以下任一情况必须在分镜 `requiredUserInputs` 显式列出并写清默认降级方案：
1. 选用 4 个实拍素材组件（`media-stage` / `media-crash-zoom` / `media-grid-hero` / `media-live-bento`）→ 索要图片/录屏路径与关注区；
2. 口播数字模糊（“涨了好几倍”）却拟用数值组件 → 确认精确数字或降级 `keyword-callout`；
3. `lower-third` 头衔/公司或引用来源未在 `.srt` 完整提及 → 确认文案或留空隐藏；
4. 提及多个真实品牌/工具或吉祥物 → 以 `kind: "brand-asset"` 汇总透明 PNG Logo 清单，跳过降级几何徽章。
