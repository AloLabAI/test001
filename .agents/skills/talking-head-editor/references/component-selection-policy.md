# 组件 3 级选取与动效合理性守则

## 1. 3 级选取优先级（严格按序）

1. **Tier 1 · 优先复用 `ui-lib` 官方组件库**（`bRoll.mode = "library"`）：
   - 先读 `ui-lib/INDEX.md` 薄索引；锁定候选后，再读对应 `ui-lib/components/<name>.js` 中的 `doc` 与 `demo`，严格满足其 `props` 字段限制和建议 `dur`。
2. **Tier 2 · 合法双槽组合 / 上层 `media-frame`（含多点运镜聚焦 `stops`）**（`mode = "media-frame"` 或使用 `secondaryOverlay`）：
   - 当口播提到真实推文、网页、研报、产品界面、案例照片或实拍 B-roll 时，首选上层 `media-frame`，并**必须在 `requiredUserInputs` 中提示用户补充素材**！
   - **多点运镜与真镂空聚光模式（`props.stops` + `spotlightMode: "cutout"`）**：当同一张截图或**真实录屏视频**需要依次聚焦 2–4 个关键区域（或做左右双窗 Diff 对比）时，**直接复用 `mode: "media-frame"` 并传入 `props.stops` 数组，无需从零自绘自定义组件**：
     - `props`：`{ mediaSrc, mediaType?: "image"|"video", videoStartSec?, playbackRate?, spotlightMode?: "cutout"|"tint", dimOpacity?, motionBlur?, reflection?, tiltDeg?, cornerTicks?, aspectRatio?, kicker?, chrome?, clampToViewport?, exitDur?, cursor?: { path: [{ at, x, y, shape?: "arrow"|"pointer" }], clicks?, autoPointer?, exitAt?, size?, arc? }, callouts?: [{ at, endAt?, x, y, text, tone?, tiltDeg?, strikeAt?, arrowTo?: { x, y }, bend? }], stops: [{ x, y, w, h, radius?, secondaryBox?: { x, y, w, h, radius? }, scale?, ox?, oy?, label, tag?, stepText?, badgePos?: "top"|"bottom", arriveAt?, moveDur?, highlightAt?, highlightDur? }] }`
     - **推荐优先使用 `spotlightMode: "cutout"`**：全屏压暗 64% + 对焦区精准圆角真镂空与发光细框，聚焦像素 100% 保持原色清晰（并支持 `secondaryBox` 双窗同屏 Diff 对比）；镜头急移时默认自动施加确定性速度方向模糊（静止帧 0 模糊）。
     - **真实录屏视频支持**：传入 `.mp4`/`.webm`（或设 `mediaType: "video"`）即可按时间轴确定性逐帧同步播放录屏，可配 `reflection: true`（底部镜面反光）与 `callouts[]`（悬浮倾斜便签纸 + 红笔划掉线 + 单弧弯箭标注）。
     - **坐标采集优先用 `npm run capture-page`**（自动 2× 全页长图 + 清场懒加载/粘性头 + 同会话 DOM 实测 `targets.json` 直接输出 `stops` 百分比坐标）；仅本地静态图再退回 `ffmpeg drawgrid` 10×10 网格校准。
     - **进阶网页与多素材拍摄模式（`media-frame` 原生支持，无需自绘）**：
       - `scrollTour`: `{ startY?, endY?, stops?: [{ yPct, arriveAt?, holdSec?, highlightBox?: { x, y, w, h }, label?, tag? }] }` —— 长网页匀速滚动拍摄 + 关键段减速停靠 + 内容坐标系绑定高亮；
       - `magnifier`: `{ x, y, r?, zoom?, popAt?, exitAt?, anchorX?, anchorY?, label? }` —— 圆形局部放大镜 + 指向原位连接线 + 周边轻压暗；
       - `echoBlur: true` —— 同源模糊底床（竖图/单图进横屏救星，清晰前景卡 + 同源放大高斯模糊压暗底床）；
       - `splitSlider`: `{ compareMediaSrc, beforeLabel?, afterLabel?, startPct?, endPct?, sweepAt?, sweepDur? }` —— 同构图前后滑动对比分割线；
       - `gallery`: `{ items: [{ src, label?, tag? }], layout?: 'fan' | 'grid', focusSequence?: number[] }` —— 2–5 张案例截图扇形/卡片墙铺开并依次抽出放大聚焦；
       - `highlights`: `[{ x, y, w, h, at?, dur?, tone?: 'warning' | 'accent' | 'success', skewDeg? }]` —— 真实荧光笔色带顺文字行手绘涂抹高亮；
       - `deviceMockup`: `'phone' | 'laptop'` —— 纯 `--kf-*` Token 极简真机模型容器（可配 `tiltDeg` 与 `reflection`，适合竖屏 App 演示进横屏）；
       - `frameStyle`: `'default' | 'frameless' | 'hairline' | 'magazine' | 'blueprint' | 'polaroid'` —— 纯 `--kf-*` Token 极简边框（一片一式，严禁假播放器进度条）。
     - **无壳悬浮与清晰度红线（`maxPush`）**：界面演示推荐 `chrome: false` 去掉多余浏览器外壳；`validate` 与 `storyboard-md` 会自动校验 `源图宽 / 显示宽`，若推近倍数超 `maxPush` 将在门禁 1 预警，提醒换高清原图或调低 `scale`。
     - **拟真光标（`props.cursor`）**：弧线移动、速度倾角、到点按压，并默认在点击窗自动切换为清晰白底黑边**小手（`pointer`）**配轻涟漪反馈。
   - 可在同一分镜内合法组合主视觉 + 轻量角标（如 `media-frame` + `secondaryOverlay: lower-third`），禁止两个重信息卡同时出现。
3. **Tier 3 · AI 按契约现编多态场景（Macro-Scene / State Machine）**（`bRoll.mode = "custom"`）：
   - **分层双轨原则**：常规快节奏数据/清单/反转仍优先走 Tier 1 `ui-lib` 提速；但遇到 **① 开篇黄金钩子（8–15s 连续演进）、② 核心底层机制拆解、③ 多产品同维横评、④ 宏大趋势总结长卷** 时，应**主动启用 Tier 3 Macro-Scene（搭配 `pip-canvas` 全出血白板 + `spanEndSec` + `bRoll.beats`）**，让同一批核心共享元素在单舞台内平滑经历 3–6 个形态跃迁（例如：斜排封面 → 归组对照 → 居中聚焦 → 变形为对比表头），彻底消除 4 秒一换陌生卡片的 PPT 割裂感。
   - 在 `storyboard.json` 阶段先写明 `customSpec` 与 `beats: [{ atSec, label }]` 供用户门禁 1 审核；获批后再按 [custom-component-contract.md](./custom-component-contract.md) 调用 `KFTimeline.motion` 状态机原语与 `KFPrimitives` 视觉原语编写。
   - **严格隔离红线**：自绘组件只允许写入当期 `projects/<projectId>/custom-components/`，**未经用户明确允许严禁写入或沉淀进 `ui-lib/`**。

## 1.5 隐喻与微观情景剧优先检查（Metaphor & Micro-Sim Gate，阶段 2 必做）

禁止把“机制原理、痛点反差、多产品横评、工具自动化、时代演进”懒惰地全塞进 `num-list` / `vs-table` 纯文字卡片！策划上述段落前，必须在 `storyboard.md` 的 `motionRationale` 或 `customSpec` 中先明确：
1. **微型 UI 情景剧优先（Playable Micro-Simulations）**：优先把抽象卖点/痛点演成 5–8 秒可感知哑剧——例如用 `KFPrimitives.createFormRecordSim` 演示“操作一次 → 自动录制 1-2-3 步骤学会”、用 `createLiveChatSync` 演示“右侧手机实况省钱对话 → 左侧清单同步打勾”、用 `createSharedBaseline` 让多款产品在同一虚线地平线上靠跨栏/砖墙直接比出高低、用 `createFlipCalendar` 演示倒计时主动提醒、用 `createGhostWatermark` 搭配纯 2D 水平轨道做时代演进长卷；
2. **核心物理 / 生活隐喻**：例如用跨栏高度代表价格门槛（`KFPrimitives.createHurdleSvg`）、红砖墙砌起/坍塌代表网络阻隔（`createBrickWallSvg`）、电池掉电代表配额告急（`createBatterySvg`）、昼夜天空盒代表 7×24 云端运行、道路分岔口代表产品定位分化；
3. **跨拍共享元素 & 单焦点退暗**：标明哪些对象（产品卡、拟人角色、目录卡）会保持对象恒常性持续演进；多列总结表（2–3 列）必须采用**单列聚焦、非活跃列退暗（Active-Focus Dimming）**，绝不所有列同时 100% 满亮轰炸；
4. **具象案例颗粒度（Micro-Specificity）**：情景剧与示例卡严禁写空洞占位词（如“任务 A / 方案 B / 数据指标 1”），必须使用与口播语义贴合的真实颗粒度文案（如 `报表.xlsx`、`订单 #2452`、`¥499 → ¥459`、`厦门 → 香港`）。

## 2. 动效编排五大导演法则（必守）

1. **体量匹配法则（Hero-Scale Matching）**：
   - 凡是**核心产品、主角工具、重磅概念**的首次揭晓，**严禁用角落小号 `lower-third` 敷衍**！必须升格为主舞台分屏（`split-primary` / `split-secondary`）或居中大舞台（`pip-corner`）呈现。
   - `lower-third` 仅限人物头衔、嘉宾姓名、数据出处等次要轻注脚，且单次不宜独自撑场超过 `3.5s`。
2. **口播节拍同步与多阶段推进法则（Speech-Driven Multi-Beat）**：
   - 严禁让一张单薄静态卡片撑满一整段包含多个信息点的口播！
   - 当口播在单镜内连续列举 2–4 个要素、步骤或因果推演（如“字幕、动效、BGM”或“转文字 → 当导演 → 抓重点”）时，组件必须拆成对应的多节拍/多阶段内部演进，每个视觉动作严格对齐 `.srt` 对应词语的时间戳。
3. **零死等法则（Zero Frozen Card）**：
   - `bRoll.durSec` 必须覆盖至片段（或 `spanEndSec`）结束前 `0.3–0.5s`，杜绝前 2 秒播完动画后画面死寂不动；若需较长停留，必须辅以持续微动态（如播放头扫描、均衡器跳动、斜向扫光、后续节点展开）。
4. **跨镜头视觉连续性法则（Cross-Segment Continuity via `spanEndSec`）**：
   - 当相邻 2 个（或多个）镜头在讲述同一流程的连续动作（例如镜头 A“准备好口播原片” → 镜头 B“直接丢给工具”）时，**严禁切镜后销毁旧卡片、重建一套割裂的新卡片**！
   - 正确做法：在前镜头设置 `bRoll.spanEndSec = 后镜头.endSec`，后镜头设 `bRoll.mode = "none"`，让已有卡片稳稳锚定在原位，并在后镜头时间段内直接在原图上拉出连线、展开新模块完成对接。
5. **负空间优先与透明融合法则**：
   - 全屏口播配叠层优先利用人物另一侧负空间（`overlay-left` / `overlay-right`），绝不压在人物头顶；所有子槽位组件保持外框通透，不加多余黑色不透明底盒遮盖画布网格。

## 3. 口播语义选型流程与类别停留基线

**禁止靠记忆盲选组件**：全量 61 个官方组件的“何时用”以 [ui-lib/INDEX.md](../../../../ui-lib/INDEX.md) 为唯一薄索引，语义匹配由 `npm run suggest -- <projectId>`（`component-semantics.ts`）结合前 2 镜轮换扣分自动推荐。下表仅规定各类组件的**站位模式与最小停留时间基线**：

| 组件类别 / 特殊件 | 代表组件（完整清单查 `ui-lib/INDEX.md`） | 推荐站位 | 最小停留 |
| :--- | :--- | :--- | :--- |
| 标题与开场/章节 | `title-card`、`clean-heading`、`chapter-toc`、`title-demote` | `cutaway-full-broll` / `pip-canvas` / `split-primary`（`clean-heading` 支持 `overlay-top`） | 2.2–3.4s |
| 轻叠层 / 金句 / 批注 / 节拍词 | `keyword-callout`、`beat-stack`、`alert-banner`、`annotation-cue`、`icon-pop`、`word-slot-cycle`、`danmu-praise` | `full-center` / `full-punch-in`（自动落侧边负空间）或 `secondaryOverlay` | 1.8–3.0s |
| 人物头衔与出处轻注脚（**非主角产品**） | `lower-third`（`card` / `transparent`） | `full-center`（默认 `overlay-bottom`） | 2.0–3.5s |
| 片尾转化卡 | `cta-endcard`（`card` / `transparent`） | `cutaway-full-broll` / `pip-corner` / `split-primary` | 2.6s |
| 数据指标与图表 | `number-roll`、`split-flap`、`kpi-row`、`ring-gauge`、`bar-chart-grow`、`line-chart`、`donut-breakdown`、`rank-bars`、`cell-grid`、`gauge-meter` | `split-primary` / `pip-corner` / `cutaway-full-broll` | 2.4–3.4s（`stack-count` ≥ 4.0s） |
| 对比 / 反转 / 矩阵 / 分层 | `comparison-split`、`myth-vs-fact`、`error-retype`、`vs-table`、`tier-compare`、`quadrant-matrix`、`venn-overlap`、`spectrum-scale`、`pyramid-layers`、`layer-stack`、`nested-rings`、`rack-focus-pair` | `cutaway-full-broll` / `pip-corner` / `split-primary` | 2.8–3.4s |
| 流程 / 清单 / 因果 / 拆解 | `three-step-flow`、`timeline-scan`、`cause-chain`、`iteration-loop`、`io-pipeline`、`branch-tree`、`checklist-pop`、`num-list`、`spec-fill`、`bento-grid`、`big-left`、`equation-card` | `pip-corner` / `cutaway-full-broll` / `split-primary` | 3.0–3.4s |
| 文本 / 终端 / 代码 / 对话 / 社媒 | `concept-spotlight`、`quote-card`、`text-highlight`、`code-diff`、`terminal-window`、`chat-thread`、`social-card`、`countdown-cue` | `split-primary` / `pip-corner` / `cutaway-full-broll` | 2.6–3.4s |
| 长时多段结构特例 | `skeleton-fill`（6 块骨架填装）、`line-swap`（3 组逐行切换）、`world-canvas`（2–6 站空间导览） | `pip-corner` / `cutaway-full-broll` | `skeleton-fill` ≥ 4.8s；`line-swap` ≥ 7.5s；`world-canvas` 8.0–14s |
| 真实截图 / 网页 / 实拍录屏 | `media-frame`（**必提示用户补图**；网页优先 `npm run capture-page`） | `pip-corner` / `split-primary` / `pip-canvas` | 2.5s |
| 跨镜连续流 / 极短停顿 | `none`（承接上镜 `spanEndSec` 或短微推） | `full-center` / `full-punch-in` | 1.5–4.0s |

## 4. 「待用户补充信息」强制触发规则（`requiredUserInputs`）

遇到以下任何情况，必须在分镜 `requiredUserInputs` 中显式列出：
1. 选用 `media-frame` 时 → 必问 `mediaSrc`（截图/图片路径）与可选 `focusBox` 高亮区域，并给出「若跳过则回退为纯矢量卡片或抽象占位」的默认降级方案。
2. 口播出现模糊数量（如“涨了好几倍”、“省了很多时间”）且计划使用 `number-roll` / `split-flap` / `stack-count` → 必向用户确认精确数字，或建议降级为 `keyword-callout`。
3. 出现 `lower-third` 人物介绍但 `.srt` 未说全头衔/公司 → 必向用户确认头衔文案。
4. 引用外部报告/名言但 `.srt` 未提来源 → 必提示用户确认出处或选择留空隐藏。
5. 口播提到多个真实产品/AI 工具/品牌（如豆包、Cursor、OpenAI、Claude 等）或频道专属吉祥物 → 必在 `requiredUserInputs` 中以 `kind: "brand-asset"` 汇总 Logo / 吉祥物透明 PNG 收集清单，并注明跳过时降级为规范几何首字母徽章。
