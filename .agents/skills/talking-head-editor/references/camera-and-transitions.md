# 全局运镜节奏、转场白名单与物理出入场规范

口播剪辑的第一原则：**节奏服务于理解，物理顺滑与视觉推进高于静态干讲，彻底拒绝廉价“PPT 硬切”与“AI 淡入淡出”**。

## 1. 运镜节奏与视觉密度量化标准

| 指标 | 全局约束 | 说明 |
| :--- | :--- | :--- |
| **开场黄金 3 秒** | `0–3s` 必须强视觉切入 | **三范式按题材选用**：① **多态连贯白板开场（深度评测强推）**：`pip-canvas` 全出血白板（配 `tech-light` + `stageChrome`）+ Tier 3 Macro-Scene 状态机，前 8–15s 内同一组核心对象从封面平滑演进为对比/矩阵，随后 `reframe-slide` 展开回真人；② **实证直切开场**：前 `1.5–2s` 真人全屏缓推 → `reframe-slide` 缩至左下圆头像 + `media-frame (stops)` 一镜到底多点划线聚焦；③ **幕布钩子开场**：无真实证据截图时用 `title-card (hook)` 不透明幕布 + `curtain-up` / `chapter-wipe` 揭幕 |
| **平均镜头时长** | **3.0s – 6.0s** | 超过 `5s` 的镜头必须在内部拆出多节拍推进或跨镜演进 |
| **视觉/动效覆盖率** | **推荐 75% – 95%**（科技/干货口播） | 废弃旧的「强制保留 25%–40% 纯静态口播」策略；全屏人像段也应优先搭配侧边负空间轻动效 |
| **纯人像最长静止** | **≤ 5.0s** | 超过 5 秒无 B-roll 时，必须切 `full-punch-in` / `slow-push` 或引入侧边负空间叠层 |
| **长片双轨呼吸律（新）** | **单段白板连续 ≤ 40s** | 中长深度口播严禁连续 60–90 秒纯白板无喘息；每讲完 1 个完整小节（约 25–40s）必须切回 **6–15s 真人全屏锚点**（配左栏模块化编辑排印 `createEditorialOverlay`），切入下一章白板时用 `page-peel` 翻开新一页 |
| **动画播完最长静止留白** | **≤ 0.5s** | 组件 `durSec` 必须紧贴片段（或 `spanEndSec`）总时长，**严禁动画 2 秒播完后静止死等 3–5 秒** |
| **动效最短停留** | 轻浮层 ≥ `1.5s`；重信息卡 ≥ `3.2s` | 严禁 < `1.2s` 的闪现动效，确保观众来得及阅读 |
| **口播视觉提前量** | 推荐 `cueLeadSec: 0.15`（可选） | 含 `props.cues` 的口播跟词组件可设置 `bRoll.cueLeadSec: 0.15`，让视觉揭示比出声早约 0.15s，体感更同步 |
| **全局质感层** | 默认开启 `filmTexture: true` | 位于 `#layer-broll-front` 之上、`#layer-subtitles` 之下，提供按皮肤自适应的零均值电影微颗粒与轻暗角（防暗底压出色带）；可在 `project.json` 设 `filmTexture: false` 关闭 |

## 2. 运镜原语（`cameraMove`）

- `static`：定焦稳定（适合已有高密度动态的分屏/画中画镜头，避免画面双倍晃动）。
- `punch-in`：瞬间推进至 `1.12x`，**严格卡在语义句首/重音处**，绝不半句跳切。
- `punch-out`：从近景平滑回拉至 `1.0x`（`0.28s`），用于讲完高潮观点后的节奏舒缓。
- `slow-push`：整段缓慢匀速推近 `1.0x → 1.06x`，适合全屏口播配侧边叠层时的持续呼吸推进。
- `slow-pull`：整段缓慢匀速回拉 `1.06x → 1.0x`，适合收束总结或情绪舒缓段落。
- `slow-pan`：在 `1.08x` 缩放余量内整段轻水平横摇（±2.4%，严格零黑边），给长段单人讲述增加呼吸感。
- `push-pan-left` / `push-pan-right`：**全屏带偏置推镜**（推近至 `1.18x→1.21x` 同时平滑把人物平移至左/右三分线，零黑边），自动在另一侧腾出大块虚化背景并联动 `overlay-right` / `overlay-left` 与单侧 `Scrim`。
- 注：站位重构图一律通过 `transitionIn: "reframe-slide"` 声明；`cameraMove: "reframe-slide"` 已废弃（仅保留旧项目兼容，等效 `static`）。

## 3. 转场白名单与反模式（`transitionIn`）

只允许使用以下 4 种转场，**严禁旋转、故障风、星形、缩放炸裂等廉价转场**，且**严禁在不同站位切换时默认使用 `hard-cut`（会显得像廉价 PPT）**：

1. **`reframe-slide`（所有站位变换首选，0.46s）**：
   - 全屏 ↔ 分屏 ↔ 画中画切换一律优先使用 `reframe-slide`，与 B-roll 槽位的物理推入/落入完全同步。
   - 从 `pip-corner` 回全屏时，左下角圆形头像直接平滑展开解圆铺满画布（底层卡片由 `holdBehindExpand` 保持不透明直至被完全覆盖，无黑底跳切）。
2. **`chapter-wipe`（全屏片头 / 章节卡 → 真人镜头必选）**：
   - 配合前镜头的 `exitEffect: "curtain-up"`：引擎将不透明背景与点阵网格直接烘焙到全屏幕布层（`z-index: 40`）中整体向上拉开，底层真人瞬间 `100%` 实色显现并以 `1.07 → 1.0`（`0.48s easeOutQuart`）微微沉稳定格。
   - **严禁在 `cutaway-full-broll` → 真人切换时使用 `cross-dissolve`**：双层淡入淡出会造成网格底纹未淡完、人物先半透明浮现的严重穿帮感！
3. **`hard-cut`（仅限同站位连续推进或刻意强重音硬切）**：
   - 适用于同一站位下跨镜延续同一组件，或同构图内的干脆节奏硬切；**禁止用于 `full ↔ split / pip` 的站位切换**。
4. **`cross-dissolve`（0.30s，极少使用）**：
   - 仅限柔和情绪段落间的轻柔过渡，**禁用**于全屏网格片头切真人。

## 4. 物理方向出入场矩阵（`enterEffect` / `exitEffect` — 彻底消灭“AI 淡入淡出”）

**红线**：严禁对 B-roll 槽位显式指定或依赖通用 `fade` 淡入淡出！所有槽位必须采用与运镜方向一致的物理出入场（由编译器 `storyboard-to-timeline.ts` 自动按以下规则推断，也可在 `storyboard.json` 中显式指定）：

| 场景 / 槽位（`speakerLayout` / `slotPlacement`） | 推荐 `enterEffect` | 推荐 `exitEffect` | 视觉协同效果 |
| :--- | :--- | :--- | :--- |
| `cutaway-full-broll`（全屏片头/章节幕布） | `none` | `curtain-up` | 整幅不透明网格幕布向上揭开，露出下方 100% 实色微落的真人 |
| `split-secondary`（左图右人，配合 `reframe-slide`） | `push-from-left` | `wipe-up` / `wipe-left` | 人物右移的同时左侧主舞台从左边缘 `0.46s` 物理推入 |
| `split-primary`（左人右图，配合 `reframe-slide`） | `push-from-right` | `wipe-up` / `wipe-right` | 人物左移的同时右侧主舞台从右边缘 `0.46s` 物理推入 |
| `pip-corner`（居中主卡 + 左下圆头像） | `drop-from-top` | 下镜为全屏（`full-center` / `full-punch-in`）+ `reframe-slide` 时用 `none`（引擎自动延时 0.46s 垫底并推迟下镜侧边叠层 0.36s 入场）；下镜切分屏（`split-*`）时**必须用 `wipe-up`** 提前退场，杜绝与分屏 B-roll 重叠 | 主卡从上方落位；回全屏时垫在圆头像后方无缝展开，切分屏时先清场再滑入新卡 |
| `pip-canvas` / `pip-canvas-right`（全出血白板 + 紧致圆头像） | 首镜用 `none`；**前镜为真人全屏（`full-*`）时自动用 `page-peel`**；连续白板默认 `carousel-left`（纵向演进/信息流可用 `carousel-up` / `carousel-down`，从点击原点展开可用 `iris-reveal` + `props.irisOrigin`） | 连续白板默认 `carousel-left`（或配对 `carousel-up` / `carousel-down` 纵向零黑缝推页 + 速度模糊）；需把当前整卡缩小停靠成为下镜缩略锚点时可直接声明 `bRoll.sharedTransition: { targetRect, durSec, keepVisibleUntilSec }`；回全屏 + `reframe-slide` 用 `none` | 真人回白板有“翻开新一页”轻盈仪式感；连续白板横纵无缝推镜；`sharedTransition` 一键实现跨镜缩略串联 |
| **目录回拉桥与景深收尾（新）** | 章节回归可用 `page-peel`；片尾评论 CTA 可用 `rack-focus` | 总结/回顾帧切向片尾评论 CTA 时用 `rack-focus`（文字放大失焦穿镜，新卡从虚焦变实焦落位） | 跨章重访同一张目录/双维度卡（旧维打绿勾 `✓ 已讲完` 退暗，新维亮蓝 `NEXT`），片尾穿镜引入互动评论框 |
| **空间中枢回拉（章节过场推荐）** | `zoom-through` / `carousel-left` | `zoom-through` / `carousel-left` | 在 `warm-cream` 等编辑风长教程中，可用 `KFPrimitives.createSpatialHub` 替代黑幕硬遮章节卡：上一节缩略停靠左下、极简纯白章节卡落位左上、右侧探出品牌吉祥物 `mascotAsset`，保持全片空间锚点连贯；也可采用「录屏聚光标出关键词 → 网页撤出而标签原地展开为图解」的抽离匹配衔接 |
| `overlay-left`（左侧负空间叠层） | `slide-left-in` | `slide-left-out` | 从左画外顺滑滑入留白区（自动联动左侧柔暗 `Scrim`），退场干脆滑回左画外 |
| `overlay-right`（右侧负空间叠层） | `slide-right-in` | `slide-right-out` | 从右画外顺滑滑入留白区（自动联动右侧柔暗 `Scrim`），退场干脆滑回右画外 |
| 通用遮罩切入 / 切出与空间缩放 | `wipe-up` / `wipe-left` / `wipe-right` / `zoom-through` | `wipe-up` / `wipe-left` / `wipe-right` / `zoom-through` | 利落 `clip-path` 方向裁切或克制空间缩放入镜，绝无半透明发灰 |

> 编译器默认在 MIT 引擎下按角色自动应用实测曲线：主角落位用 `snapSettle`、常规遮罩用 `softLand`、站位联动推屏用 `cameraInOut`，所有物理离场均使用更快的加速离场 `accelExit`（比进场更干脆）。

## 5. 浅底光学与时域渲染避坑铁律（实测沉淀）

1. **镜尾保护带（≥ 0.5s）**：任意 `bRoll.beats` 或 `props.cues` 触发点距离镜头（或 `spanEndSec`）出点不得 `< 0.5s`，否则落位瞬间会被转场吞掉（由 `validate` 自动预警）。
2. **浅底禁白闪与退场模糊**：在 `light` / `tech-light` / `warm-cream` 浅底上，白色过曝闪无亮度余量会彻底失效（需要重音过渡时改用 3–4 帧极轻暗压闪）；浅底退场严禁叠 `blur` 失焦（会与下镜叠加出灰白脏纱），应直接采用干净位移/裁切退场。
3. **细密纹理禁入连续缩放层**：特征 `≤ 2px`、间距 `≤ 24px` 的细点阵或细网格严禁放入随相机连续缩放的容器（会产生严重亚像素爬行抖动），必须留在静态背景层或放大点距至 `≥ 28px`。
4. **浅底灰字禁叠 `opacity`**：`--kf-color-text-soft` 在浅底上对比度余量有限，弱态文案或未激活项应保持实色或略深底色，**严禁再叠低 `opacity`** 导致手机端彻底不可读。
5. **运动减法与同起同收**：持续推镜与底床运动严格与镜头起止对齐（同起同收），避免文字退场后底床空转 >0.4s；除内容本身驱动的微动态（播放头/打字/曲线）外，严禁为所有静止卡片叠加无意义的全局晃动或假呼吸闪烁。
6. **声学韵律与 2.5D 景深约束**：
   - `transcript.json.prosody` 提供重音峰值（`emphasisPeaks`）、呼吸停顿（`pauseBreaks`）与语速分布；高重音峰值优先配合 `punch-in` 或给 `bRoll` 开 `snapToBeat: true` 精准踩重拍，长停顿（`≥ 0.65s`）适合 `reframe-slide` 换构图。
   - 使用 `slotPlacement: "behind-speaker"`（2.5D 人物背后巨字）前需确认 `project.json` 已配置 `aRollMattePath` 人物前景抠像视频，否则该层将位于整张 A-roll 背后。
