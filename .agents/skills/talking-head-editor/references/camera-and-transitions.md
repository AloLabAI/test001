# 全局运镜节奏、转场白名单与通用卡槽编排规范

> 第一原则：**物理顺滑与视觉推进高于静态干讲，禁用廉价“PPT 硬切”与通用 `fade` 淡入淡出**。查具体参数与可复制 JSON 可跑 `npm run inspect -- --list shared` / `transition` / `slot-effect` / `camera-move`。

## 1. 运镜节奏与视觉密度量化标准

| 指标 | 全局约束 | 要点 |
| :--- | :--- | :--- |
| **开场黄金 3 秒** | `0–3s` 强视觉切入 | 四范式按题材选用：① 真人全屏缓推 + 侧边巨标；② 真人全屏 → `reframe-slide` + `media-stage`；③ `title-card` 幕布 + `curtain-up`/`chapter-wipe`；④ 全屏 B-roll 切镜反转落位（`flip-to-next` 跨槽几何插值）+ 全屏真人显现。遵循频道规则时首镜优先真人在场。 |
| **平均镜头时长** | 常规 `3.0–6.0s`；`fast-tech` `1.5–3.2s`；长镜头 `sequence[]` `8–15s` | >5s 镜头须有内部 `sequence[]` 多幕推进、多节拍 `cues` 或 `cameraBeats[]` 推拉 |
| **视觉覆盖率 / 纯人像上限** | 推荐 `75–95%`；纯人像静止 ≤`5.0s`（`fast-tech` ≤`2.5s`） | 超阈值须切 `punch-in`/`slow-push`、`cameraBeats[]` 或挂负空间极简叠层 |
| **长片呼吸律** | 单段白板连续 ≤`40s` | 每完一小节切回真人全屏锚点，或多工具间回访 `app-dock-hub` |
| **镜尾保护带 / 最短停留** | 动画播完留白 ≤`0.5s`；节拍距出点 ≥`0.5s`（`fast-tech` ≥`0.35s`）；禁 `<0.8s` 闪屏 | 轻浮层 ≥`1.5s`（`fast-tech` ≥`1.0s`），重卡 ≥`3.2s`；含 `cues` 组件可设 `cueLeadSec: 0.15` 提前踩拍 |
| **全局质感 / 极性 / 导航** | 默认 `filmTexture: true`；支持章节 `themeOverride` / `backdropMedia` / `stageChrome` (`stepper`) / `sectionHeader` | 暗底数据页挂 `backdropMedia` 去 PPT 感；多步流程配 `stepper` + `sectionHeader`（`sequence[]` 支持原地刷新） |

## 2. 运镜原语（`cameraMove` · 9 种 + 长镜头 `cameraBeats[]`）

- `static`：定焦稳定（分屏/画中画防双倍晃动）。
- `punch-in`（1.12x，严格卡句首/重音）/ `punch-out`（0.28s 回拉至 1.0x，高潮后舒缓）。
- `crash-zoom-punch`：**6 帧（0.20s）指数急推** `1.0x→1.24x` 过冲回弹落定 `1.18x`（仅急推 6 帧微模糊，落位 0 模糊，零黑边），全片含槽位与 `media-crash-zoom` 合计 **≤ 2 次**。
- `slow-push`（1.0→1.06x）/ `slow-pull`（1.06→1.0x）/ `slow-pan`（1.08x 余量内 ±2.4% 轻横摇，适合 ≥4.2s 单人长段）。
- `push-pan-left` / `push-pan-right`：推近至 1.18→1.21x 并平滑偏置人物，自动在对侧落 `overlay-right`/`left` + 单侧 `Scrim`。
- **`cameraBeats[]`（长镜头镜内多拍推拉）**：单镜锁定 1 个 `speakerLayout` 不换站位，在 8–15s 长镜头内按相对秒 `[{ atSec, move, durSec? }]` 叠加 `punch-in` / `slow-push` / `slow-pull` 等呼吸推拉（100% 确定性倒拖且自动钳位防黑边）。

## 3. 转场白名单（`transitionIn` · 仅 4 种）

1. **`reframe-slide`（站位变换首选，0.46s）**：`full ↔ split ↔ pip` 一律用此项，与 B-roll 推入/落入同步；`pip` 回全屏自动由 `holdBehindExpand` 垫底无缝解圆。
2. **`chapter-wipe`（全屏幕布 → 真人必选）**：配前镜 `exitEffect: "curtain-up"`，不透明网格幕布整体上拉露出 100% 实色微落真人；**严禁 `cutaway-full-broll` → 真人用 `cross-dissolve`**。
3. **`hard-cut`**：仅限同站位连续推进或刻意强重音硬切，**禁用于 `full ↔ split/pip` 切换**。
4. **`cross-dissolve`（0.30s）**：极少使用，仅限柔和情绪段，禁用于网格幕布切真人。

## 4. 物理方向出入场矩阵（`enterEffect` / `exitEffect` · 禁用通用 `fade`）

编译器默认按槽位自动推断以下物理方向，亦可显式覆盖：

| 槽位 / 站位 | 推荐 `enterEffect` | 推荐 `exitEffect` |
| :--- | :--- | :--- |
| `cutaway-full-broll` | `none` | `curtain-up`（下镜 `chapter-wipe`）或 `wipe-up` |
| `split-secondary` / `side-feather-right` | `push-from-left` | `wipe-left` / `slide-left-out` |
| `split-primary` / `side-feather-left` | `push-from-right` | `wipe-right` / `slide-right-out` |
| `pip-corner` | `drop-from-top` | 回全屏+`reframe-slide` 用 `none`；切 `split-*` **必须 `wipe-up`** 防重叠 |
| `pip-canvas` | 首镜 `none`；真人切入 `page-peel`；连续白板 `carousel-left`（纵向用 `carousel-up/down`，点击展开用 `iris-reveal`） | 连续白板 `carousel-left/up/down`；回全屏+`reframe-slide` 用 `none`；卡槽接力用 `sharedTransition` |
| `overlay-left` / `overlay-right` | `slide-left-in` / `slide-right-in` | `slide-left-out` / `slide-right-out` |
| 特色语义特效 | `zoom-through`、`rack-focus`（穿镜虚实收尾）、`pullback-cool`（冷静后拉）、`caret-wipe`（光标扫屏）、`line-carry`（单线画框）、`crash-zoom-punch`（全片 ≤2 次，配 `crashLanding: "rebound"\|"slam"`） | 同左对称物理离场（MIT 引擎离场自动用更干脆的 `accelExit` 曲线） |

## 5. 通用卡槽编排与镜级标注（镜内 `sequence[]` + 镜间切镜通用，查 JSON 跑 `npm run inspect -- <mode>`）

> **空间唯一 × 时间串行**：同一时刻画面最多 1 个主卡槽 + 至多 4 个副槽（`overlays[]` 支持 `endOffsetSec` 提前离场与 `sharedTransition: absorb` 飞入主槽）。长镜头多幕在 `bRoll.sequence[]` 内按时间串行接力，支持每幕可选 `sectionHeader` / `subTabs` 原地刷新顶栏。

| `mode` | 挂载位置 | 自动配对下槽/下镜 | 核心用途 |
| :--- | :--- | :---: | :--- |
| **`flip-to-next`** | 前槽 / 前镜 | ✅ | 整卡沿 `y`/`x` 轴翻 90° 无缝切下槽组件；**自动双向注入 `partnerRect` 跨不同尺寸/位置卡槽几何插值**（如全屏 B-roll 反转落地为后镜侧栏 + 全屏真人显现） |
| **`swap`** | 前槽 / 前镜 | ✅ | 同镜 `sequence[]` 或镜间主槽干净位移动量交替（A 退场、B 接棒，零硬切） |
| **`zoom-into-target`** | 前槽 / 前镜 | ✅ | 局部靶点指数推穿吐出下槽（`media-stage` / `media-crash-zoom` 可省 `targetRect` 自动读末焦点框） |
| **`extract-box`** | 前槽 / 前镜 | ✅ | 原图退暗，高亮焦点框带单强调边原地抽离放大成下槽（`media-stage` / `media-crash-zoom` 可省 `targetRect`） |
| **`absorb`** | 副槽 / 前槽 / 前镜 | 自动绑定目标槽 | 整卡微倾缩小吸入目标槽并淡出（可省 `targetRect`）；设 **`keepSource: true`** 可实现**分身飞入**（源槽留守原地，仅副本飞入） |
| **`expand-from`** | 后槽 / 后镜 | 自动绑定前槽 | 新卡槽从 `originRect`（可省略自动继承前槽）原地炸开铺满 |
| **`dock`** | 前槽 / 前镜 | 仅离场 | 任意 `targetRect` 几何重排（缩角停靠、压成底条让位、或半屏横向扩宽）；透明无框文字缩移时设 `shadow: false` 或 `borderRadiusPx: 0` 抑制外槽阴影底框 |
| **`demote-backdrop`** | 前槽 / 前镜 | 仅离场 | 原 B-roll 主槽微缩 `0.94×` + 压暗 `0.45` + 暗肤轻模糊 `8px`（浅底 0 模糊防灰纱）沉底让位 |
| **`stageDim`** | 任意新槽（`bRoll` / `sequence[]` / `overlays[]`） | 自动整幅压暗 | 镜内**整个原画面**（含全屏真人 A-roll、底床与旧槽）均匀压暗并可选虚化（`#layer-stage-dim` z:31），仅保留上层新组件（`#layer-broll-focus` z:32）、PiP 头像层（若有，z:33）、导航栏（z:35）与字幕层（z:50）；推荐配透明居中槽 `slotPlacement: "overlay-center"` |

- **通用镜级零代码标注层（`bRoll.annotations`）**：任意组件/多卡槽之上直接写 `cursor`（路径/点击）与 `callouts`（画布 `%` 坐标斜便签 + 跨槽弯箭头 `arrowTo` + `strikeAt` 划红杠），自动渲染在 `#layer-annotations`（零布局误报、无需写 Tier 3 自绘）。

## 6. 光学、时域与声学避坑铁律

1. **镜尾保护带 ≥ 0.5s**：任意 `beats` / `cues` 距镜尾 ≥ 0.5s，防止落位被转场吞掉。
2. **浅底禁白闪与退场模糊**：`light` / `tech-light` / `warm-cream` 浅底禁白闪（改 3–4 帧轻暗压闪）、禁退场 `blur`（易出灰白脏纱），且 `--kf-color-text-soft` 禁叠低 `opacity`。
3. **细纹理禁入缩放层**：特征 ≤2px / 间距 ≤24px 的细点阵不得放进缩放容器，防亚像素闪烁。
4. **运动减法与同起同收**：底床/推镜与镜头严格同起同收，禁无意义全局晃动或假呼吸闪烁。
5. **声学韵律与 2.5D 景深**：强重音峰优先 `punch-in` + `snapToBeat: true`，长停顿 ≥0.65s 用 `reframe-slide`；用 `behind-speaker` 前须确认 `project.json` 已配 `aRollMattePath`。
6. **`crash-zoom-punch` 节制**：全片（A-roll + 槽位 + `media-crash-zoom`）合计 **≤ 2 次**；`rebound` 与 `slam` 严格二选一，落定/震屏严格 0 模糊。
