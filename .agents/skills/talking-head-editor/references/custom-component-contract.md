# AI 自绘临时组件契约与底层原语 API（Tier 3 Custom Components）

> **按需加载**：仅当分镜实际存在 `bRoll.mode: "custom"`（穿透卡槽操作内部子元素等 `ui-lib` / `media-*` / 通用卡槽编排 `sequence[]` / `bRoll.annotations` 无法直接表达的极少数场景）时阅读本文件。
> **隔离红线**：只允许写入当期 `projects/<projectId>/custom-components/<name>.{css,js}`，**未经用户明确许可严禁写入、修改或沉淀进 `ui-lib/`**；写前先查下表复用 `window.KFPrimitives.*`，严禁重复手写已有光标、跨栏、聚光遮罩或输入框等积木。

## 1. 硬性红线（`cli/tools/validate-project.mjs` 自动拦截）

1. **注册契约**：用 `KF.define('<name>', { variants, defaults, doc, demo, build, animate })`，`animate(ctx, tl, at, dur)` 只往外部 `tl` 写补间，绝不自建时间轴或调用 `play()`。
2. **零硬编码风格**：
   - 禁裸色值（`#hex`/`rgb()`/`rgba()`/`hsl()`），全部使用 `var(--kf-color-*)` 或 `color-mix(in srgb, var(--kf-color-*) N%, transparent)`：
     - 基础：`--kf-color-backdrop` / `-surface` / `-text` / `-text-soft` / `-line` / `-shadow` / `-accent` / `-on-accent` / `-accent-soft`；
     - 状态：`--kf-color-success` / `-warning` / `-danger` / `-info`（及对应 `-on-*`）。
   - 禁硬编码字体名，使用 `--kf-font-sans`（400/700/900）、`--kf-font-serif`（700）、`--kf-font-brush`（400）、`--kf-font-num`（700/900）、`--kf-font-mono`（700）。
3. **零外部依赖与确定性**：禁 GSAP 私有插件、外链资源、Base64 大图、`fetch`、`setTimeout`/`setInterval`、`rAF`、`Date.now()`、`Math.random()`、CSS `@keyframes`/`animation`/`transition`。推荐单时钟 `clock = { u: 0 }` + `onUpdate` 确定性渲染，保证任意 `tl.seek(t)` 正拖/倒拖一致。
4. **命名、双画幅与字阶**：
   - 全部节点用 `ctx.el(tag, 'suffix', text)` 创建（**严禁第二参数手写 `kf-` 前缀**），类名以 `kf-<name>-*` 为前缀，SVG ID 用 `ctx.uid('part')`。
   - 用 `cqw`/`cqh` 布局并在 `[data-kf-ratio="9:16"]` 下单独重排；字阶由编译器自动按槽位放大，**禁手写放大补偿**（固定 SVG 几何如放大会撞位，在 CSS 注释写 `kf-type-scale: off` 整文件跳过）。

## 2. 引擎内置动效与原语库（开箱即用，禁手写副本）

### 2.1 `window.KFTimeline.motion` 缓动与状态机工具
- **曲线**：`snapSettle`（主角落位）、`softLand`（克制落地）、`glide`（轻落位）、`accelExit`（加速离场）、`cameraInOut`（镜头推拉）、`popOver`（因果微过冲）及 `'cubic-bezier(...)'`。
- **状态机与工具**：`beats(localSec, timestamps)`（返回 `index/local/reached/active/progress/between/window`）、`morphRect(keyframes, localSec)` & `applyMorphRect(el, rect, opts)`（支持 2D+3D 属性）、`velocityBlur(vx, vy, opts)` & `ensureDirectionalBlurSvg(id)`、`typeText`、`strokeProgress`、`pathPointAt`、`countValue`、`staggerAt` / `accelStaggerAt` / `aliveOffset` / `hitScale` / `glowAt`。

### 2.2 `window.KFPrimitives` 组合辅助原语速查表
| API | 核心入参 | 返回与驱动 |
| :--- | :--- | :--- |
| `createCursor(container, cfg)` | `{ path: [{ at, x, y, shape?: 'arrow'\|'pointer' }], clicks?, autoPointer?: true, exitAt?, size?: 40, arc?: 0.12 }` | `{ el, update(localSec, invScale), clicks }` |
| `createPhoneShell(opts)` / `createWindowShell(opts)` | `{ title?, statusText? \| badge?, className? }` | `{ el, headerEl/barEl, titleEl, bodyEl }` |
| `createStamp(opts)` / `createStrikeLine(opts)` | `{ text, tone?, tiltDeg?: -7 }` / `{ tone?: 'danger', diagonal? }` | `{ el, update(progress01) }` |
| `createCurvedArrow(opts)` | `{ from:{x,y}, to:{x,y}, bend?:-0.24, tone?, strokeWidth?:4.2, viewBox?:[1000,562.5] }` | `{ el, curvePath, headPath, update(progress01) }` |
| `createStickyTag(opts)` | `{ text, subText?, tone?, tiltDeg?:-2.4, dot?:true, strike?, strikeTone? }` | `{ el, textEl, strikeCtrl, update(enterP, strikeP) }` |
| `createSpotlightCutout(opts)` | `{ maxHoles?: 2, tone?: 'accent', idPrefix? }` | `{ el, holes, rings, update(dimAlpha, holes[]) }` |
| `createIsometricSlab(opts)` | `{ perspective?:1350, targetRotX?:46, targetRotZ?:-14 }` | `{ el, bodyEl, update({...}), createAlignmentGuides(segs) }` |
| `createCleanHeading(opts)` | `{ kicker?, title, accentTitle?, accentWord?, subtitle?, align?, inlineHeader? }` | `{ el, setContent(next), update(localSec, { compactP, ... }) }` |
| `createGhostWatermark(opts)` / `createSharedBaseline(opts)` | `{ text, style?:'solid'\|'outline', sizeCqw?:20 }` / `{ yPct?:74, actorLabel?, ticks? }` | `{ el, update(...) }` |
| `createRobotSvg(opts)` | `{ tone?, size?: 96, arms?: true, mood?: 'happy'\|'working'\|'sleep' }` | `{ el, setArms, setMood, update(localSec) }` |
| `createSpatialStage3D(opts)` | `{ layout:'flat-grid'\|'masonry'\|'cylindrical-arc', columns?, arcAngleDeg?, items[], keyframes[], velocityBlur? }` | `{ el, worldEl, tileCtrls, getTileScreenRect, update(localSec, extCam?) }` |
| `createFlyerBridge(opts)` | `{ flyers:[{ src?, tag?, title?, from, to, at, dur, arcHeight?, absorb?, keepAfterLand? }], clipStartAt?, clipDur? }` | `{ el, entries, update(localSec) }` |
| `bindSceneCues(opts)` | `{ sceneCues: props.sceneCues, tl, at, dur, transitionDur?: 0.62, onCue?, onCamera? }` | `{ cues, evaluateAt(absSec) }`（自动 6DoF 插值） |
| `sharedProps` | 只读常量：`{ cursorViewBox, cursorArrowPath, cursorHandPath, defaultCursorSizePx }` | 复用统一矢量路径 |
| 整块构造器（也可在自绘内嵌复用） | `createEditorialOverlay` / `createKineticTypo` / `createPaperCutout` / `createDataAxisCollapse` / `createEvidencePop` / `createSpatialHub` / `createCommentCta` / `createFlipCalendar` / `createFormRecordSim` / `createLiveChatSync` / `createSchematicStage` / `createInfiniteCanvas` / `createPromptComposer` / `createWorkspaceShell` / `createDocParkExtract` / `createFilmstripVerbRelay` / `createHostParallelCards` | 同 17 个声明式积木；历史隐喻 `createHurdleSvg` / `createBrickWallSvg` / `createBatterySvg` 亦可用 |

- **双模视频表面**：`window.KFSpritePlayer.createMediaSurface(...)` 浏览器预览走精灵图 `<canvas>`，无头渲染自动反切原片。

## 3. 审美反模式与高频坑位

1. **去 AI 味**：禁千篇一律 `opacity` 淡入、禁“方框+折线+假进度条”、禁黑底画中框；浅/暖底去赛博网格与霓虹描边，优先真镂空聚光 + 微倾便签 + 有机弯箭 + 物理遮罩升起/笔触生长/轴向展开。
2. **`ctx.el()` 重复前缀陷阱**：必须传纯后缀 `ctx.el('span', 'pill pill-a')`，严禁手写 `kf-` 前缀。
3. **多幕连贯编排优先零代码**：人物站位不变的多幕推进优先用 `bRoll.sequence[]` + `sharedTransition` + `bRoll.annotations`，仅在必须穿透卡槽外壳联动内部子元素时才启用 `custom`。
4. **HyperFrames `check` 零误报**：禁在文字上叠全屏暗角 DOM（改用容器 `box-shadow: inset`）；有意超视口缩放层加 `data-layout-allow-overflow="true"`，双层热字辅助层加 `aria-hidden="true" data-layout-ignore="true"`。
5. **`transparent` 变体 CSS 优先级陷阱**：`[data-kf-variant="transparent"] .kf-<name>-item` 若存在 `.is-accent`/`.is-active` 强调态，须加 `:not(.is-accent)` 防覆盖强调背景导致暗底暗字。
