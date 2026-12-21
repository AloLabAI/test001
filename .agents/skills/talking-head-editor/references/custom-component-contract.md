# AI 自绘临时组件契约与动效审美守则（Tier 3 Custom Components）

当现有 `ui-lib` 组件库无法表达特定口播语义，或需要与口播多节拍/跨镜流程深度耦合时，AI 在当期项目 `projects/<projectId>/custom-components/<name>.{css,js}` 中按需编写临时动效组件。
**严格边界**：自绘组件只允许存放在当期项目的 `custom-components/` 中，**未经用户明确许可，严禁写入、修改或通过 `promote-component` 沉淀进 `ui-lib/`**；代码结构与 `ui-lib/PORTING_GUIDE.md` 保持同构，方便将来在用户明确要求时零修改复用。

## 1. 硬性红线（由 `validate_project.mjs` 自动拦截）

1. **注册契约**：必须使用 `KF.define('<name>', { variants, defaults, doc, demo, build, animate })`，`animate(ctx, tl, at, dur)` 只往外部传入的 `tl` 写补间，绝不新建时间轴、绝不调用 `play()`。
2. **零硬编码风格**：
   - 严禁出现 `#hex`、`rgb(...)`、`rgba(...)`、`hsl(...)` 裸色值；所有颜色必须使用 `var(--kf-color-*)` 或 `color-mix(in srgb, var(--kf-color-*) N%, transparent)`。
   - **可用语义色全集**（由 `packages/themes/extra-themes.css` 统一提供，跨 6 套皮肤自适应）：
     - 基础令牌：`--kf-color-backdrop`、`--kf-color-surface`、`--kf-color-text`、`--kf-color-text-soft`、`--kf-color-line`、`--kf-color-shadow`、`--kf-color-accent`、`--kf-color-on-accent`、`--kf-color-accent-soft`；
     - **语义状态色**：`--kf-color-success` / `--kf-color-on-success`（通过/打勾/低门槛）、`--kf-color-warning` / `--kf-color-on-warning`（高亮/中度提醒）、`--kf-color-danger` / `--kf-color-on-danger`（阻隔/红线划掉/高门槛/告急）、`--kf-color-info` / `--kf-color-on-info`（辅蓝对比）。
   - 严禁手写外部字体名；必须使用 `--kf-font-sans`（400/700/900）、`--kf-font-serif`（700）、`--kf-font-brush`（400）、`--kf-font-num`（700/900）、`--kf-font-mono`（700）。
3. **零外部依赖与商用合规**：
   - 严禁引入 GSAP 私有插件、外链脚本、外链字体或 Base64 大图；只用原生 HTML + 内联 SVG。
   - 所有动效只使用 MIT `MiniTimeline` 支持的通用 API：`tl.fromTo / tl.to / tl.set`（推荐采用单时钟 `clock = { u: 0 }` + `onUpdate` 纯数学确定性写法，参考 `ui-lib/components/skeleton-fill.js`）。
   - MIT 运行时内置实测角色缓动、**多阶段状态机**与**可复用视觉原语库**（编译器自动注入 `dist-hf/runtime/`，开箱即用）：
     - **曲线**：`snapSettle`（主角进场）、`softLand`（普通克制落地）、`glide`（轻落位）、`accelExit`（加速离场）、`cameraInOut`（镜头推拉）、`popOver`（克制过冲，仅用于因果落点，避免滥用 `back.out`）及任意 `'cubic-bezier(x1,y1,x2,y2)'`；
     - **节奏、3D 与状态机工具（`window.KFTimeline.motion`）**：
       - `beats(localSec, timestamps)`：输入真实节拍秒数数组，返回 `index / local / reached(i) / active(i) / progress(i, dur, ease) / between(i, j, ease) / window(start, dur, ease)`，彻底告别手工硬算归一化 `u`；
       - `morphRect(keyframes, localSec)` & `applyMorphRect(el, rect, opts)`：声明式共享元素多态变形插值器（同时支持 2D 与 3D 属性：`x/y/w/h/tx/ty/z/perspective/scale/rot/rotX/rotY/rotZ/opacity/radius`），实现卡片从斜排封面一路变形为表头或 2.5D 倾斜抬起；`tl.fromTo / tl.to` 同样原生支持 `perspective / z / rotateX / rotateY / rotateZ`；
       - `velocityBlur(vx, vy, opts)` & `ensureDirectionalBlurSvg(id)`：确定性速度联动方向模糊辅助器（静止帧自动归零并清除 `filter` 保持 100% 锐利，大跨度急移峰值帧自动施加方向性 `<feGaussianBlur stdDeviation="dx dy">` 消除生硬 DOM 滑动感）；
       - `typeText(fullText, progress, opts)`（Unicode 安全逐字打字机）、`strokeProgress(pathEl, progress, len)`（SVG 描边生长）、`pathPointAt(points, progress)`（沿直线/贝塞尔/折线运动并返回 `{ x, y, angleDeg }` 切线角）、`countValue(from, to, progress, opts)`（确定性数值滚动格式化）；
       - `staggerAt` / `accelStaggerAt` / `aliveOffset` / `hitScale` / `glowAt`。
     - **MIT 视觉、隐喻与去 AI 味原语库（`window.KFPrimitives`）**：
       - UI 拟物与交互：`createCursor(container, cfg)`（弧线移动、速度倾角、**箭头 ↔ 点击小手 `pointer` 自动切换与轻涟漪**）、`createPhoneShell(opts)`、`createWindowShell(opts)`、`createStamp(opts)`、`createStrikeLine(opts)`；
       - **去 AI 味手作与空间原语（v1.1 新增）**：
         - `createCurvedArrow(opts)`（自然单弧手绘感贝塞尔弯箭头，替代冰冷直角折线）；
         - `createStickyTag(opts)`（带自然倾角 `±2°–3°`、纸片阴影与可选红笔划掉线的物理便签条）；
         - `createSpotlightCutout(opts)`（通用 1–2 窗 SVG `<mask>` 真镂空聚光灯遮罩，周围压暗、聚焦区 100% 原色锐利）；
         - `createIsometricSlab(opts)`（带物理纸板厚度侧边的 2.5D 倾斜卡板 + `createAlignmentGuides` 双层虚线对齐合体）；
         - `createEvidencePop(opts)`（带 `网页原图` 顶角标 + 局部聚光与弹出指标芯片的实证举证弹窗）；
         - `createSpatialHub(opts)`（空间中枢回拉章节桥接：上一节缩略卡停靠左下、极简纯白章节卡落位左上、右侧探出 `mascotAsset` 形象贴纸）；
       - 角色与物理隐喻：`createRobotSvg(opts)`（支持 `happy / working / sleep` 与 `arms` 切换）、`createCloudSvg(opts)`、`createHurdleSvg(opts)`（可调高度/倒平跨栏）、`createBrickWallSvg(opts)`（逐块砌起与坍塌砖墙）、`createBatterySvg(opts)`（电量掉格语义变色）；
       - **模块化真人左栏与微观情景剧原语（v1.2 新增）**：
         - `createEditorialOverlay(opts)`（搭配编译器单侧 `Scrim`，除兼容旧版标题+列表外，新增 `eyebrowBar` 蓝竖线眉标与 `blocks[]` 自由拼装：`heading`、`strike-pill` 划掉胶囊、`tiles` 单字高亮方块阵如衣食住行、`matrix-rows` 多行红绿标签矩阵+斜盖印章、`dim-badges` 灰化反差品牌条、`punchline` 尾句强调、`cta-trio` 三连行动条）；
         - `createCleanHeading(opts)`（无背景无边框双色大小标题，支持 `compactP: 0→1` 从封面双行大标平滑缩变为左上角单行小标）；
         - `createSharedBaseline(opts)`（跨产品横评共用底部虚线地平线 + 站立小人参照轴）；
         - `createFormRecordSim(opts)`（左表单自动打字+光标点击提交 → 右侧自动录制步骤 `1-2-3` 与 `✓ 已学会`）；
         - `createLiveChatSync(opts)`（右侧手机聊天实况逐条冒出真实结果 → 左侧清单同步打绿勾）；
         - `createFlipCalendar(opts)`（实体红顶翻页倒计时卡 `30→1天`）、`createGhostWatermark(opts)`（巨型极淡 `PAST`/`NOW` 时代背景水印，适合纯 2D 横向长卷）；
         - `createCommentCta(opts)`（片尾互动评论框 CTA：左侧自动读取 `mascotAsset` 并支持可选眨眼双帧/呼吸微动，右侧逐字打字提问+输入框+发送按钮）。
       - **G5 纯文镜轻线稿示意图原语（v1.3 新增）**：
         - `createSchematicStage(opts)`（全确定性 SVG 线稿舞台，100% 消费 `--kf-*` 变量，内置 `addPath` 一笔画描边、`addConnector` 二次贝塞尔连线与 94% 处长出箭头、`addNode` 线到哪节点自动 pop 点亮链、`addIcon` 12 种极简 MIT 几何线稿图标、`addTraveller` 沿路径行进光点，专为纯抽象口播防文字 PPT 而设）。
4. **双画幅与离线确定性**：
   - 全部节点用 `ctx.el(tag, 'suffix', text)` 创建，类名严格以 `kf-<name>-*` 为前缀；SVG ID 用 `ctx.uid('part')`。
   - **严禁在 `ctx.el()` 第二参数中手写 `kf-` 前缀**（见第 3 节避雷）。
   - 尺寸使用 `cqw` / `cqh`，并在 `.kf-<name>[data-kf-ratio="9:16"]` 下单独重排。
   - 严禁 `fetch`、`setTimeout`、`setInterval`、`requestAnimationFrame`、`Date.now()`、`Math.random()`、CSS `@keyframes` / `animation` / `transition`。
5. **可倒拖**：任意时间点 `tl.seek(t)` 正拖、跳跃、倒拖画面状态唯一确定。

---

## 2. 专业口播动效审美与工艺守则（Editorial Motion Craft）

### 坚决杜绝的“AI 廉价感”反模式与去 AI 味 6 条铁律
- **拒绝千篇一律的 `opacity: 0 → 1` 淡入淡出**：内部标题、卡片、列表项严禁只做透明度淡入淡出。
- **拒绝“方框 + 折线箭头 + 通用进度条”廉价流程图**：讲工具、自动化、AI 能力时，不要画几个死板矩形框加细线和假进度条敷衍了事。
- **拒绝黑底画中框**：组件最外层必须透明，直接与舞台底纹融合，禁止给根容器套不透明深色大盒。

**去 AI 味 6 条铁律（Anti-AI Craft Rules — 尤其适用于 `warm-cream` / `tech-light` 专题）**：
1. **反装饰冗余**：暖色/浅色编辑专题禁用赛博点阵网格、多余角标（Corner Ticks）、霓虹发光描边与重玻璃拟态；用极细边线 + 柔和扩散物理阴影的白纸卡立起层次。
2. **单焦真镂空铁律**：展示复杂软件界面、账单或密集页面时，必须使用 `spotlightMode: "cutout"` 或 `KFPrimitives.createSpotlightCutout` 将非关注区压暗 60%+，让聚焦区 100% 保持原色锐度（绝不用半透明色块糊脏原图）。
3. **微倾便签与有机弯箭**：辅助提示优先用带 `±2°–3°` 自然倾角的 `createStickyTag` 和单弧贝塞尔 `createCurvedArrow`，替代僵硬的直角折线与水平死对齐标签。
4. **实证原图优先**：讲耗时、成本、工具实效时，优先用真实截图/录屏 + `createEvidencePop`（`网页原图` 标 + 提取芯片）举证，绝不凭空编造假仪表盘或空洞科技 icon。
5. **克制字幕权重**：浅色/暖奶油底优先配 `subtitleStyle: "soft-paper"` 或 `"float-clean"` 柔光浅色字幕，告别“底部黑粗条压屏”。
6. **速度模糊保光学质感**：大跨度横向切换（`carousel-*`）与镜头急移（`media-frame` stops）开启速度联动方向模糊，静止帧归零保锐利，彻底消除干涩 CSS 平移味。

### 推荐的高阶视觉构成（Apple / Linear / Editorial Tactile 质感）
1. **按主题分流的克制纵深层**：暗黑科技专题（`tech-dark`）可用低对比度细坐标标尺与角标；暖奶油/冷白编辑专题（`warm-cream` / `tech-light`）则彻底去角标、去点阵，靠纯白实体纸卡的物理扩散阴影与 2.5D 厚度侧边建立空间层次。
2. **领域专属微可视化**：用与口播强相关的真实工艺图形替代抽象方框——例如：
   - 剪辑/自动化题材：三轨迷你时间轴（字幕色块条 + 贝塞尔动效曲线与控制点 + 实时跳动频谱柱 + 发光扫描播放头 + 实时时间码）；
   - 语音/AI 导演题材：实时动态声波条 + 导演扫描光束 + 弹性关键词胶囊。
3. **无边框高对比主视觉**：主角品牌/核心词使用超大字号无边框排版 + 反白胶囊徽章 + 斜向高光扫掠（Specular Sheen）+ 瑞士风底部极细规格条 + 弹性盖章（`easeOutBack`）。

### 导演级 `KFPrimitives` v1.4 高阶积木（优先复用，免手写重复 DOM/CSS）
- `createInfiniteCanvas({ width, height, nodes, paths, keyframes })`：2.5D 无限画布全局地图摄影机巡游（鸟瞰 → 俯冲节点 → 沿 SVG 连线横移 → 拉远闭环）。
- `createKineticTypo({ beats: [{ at, text, emphasis?, strikeText?, mode?: 'slam' | 'strike-swap' | 'highlight-sweep' | 'zoom-fill' }] })`：无框动力学节奏排印，专打 3–6s 强金句/排比/穿镜段。
- `createPaperCutout({ header?, segments, tape?, tiltDeg?, quantizeFps? })`：Vox 风实物剪报/档案拼贴卡（胶带 + 逐句荧光笔涂抹 + 可选 `quantizeFps: 12` 抽帧质感）。
- `createDataAxisCollapse({ title?, items, revealIndex, revealAt })`：坐标轴动态塌缩数据叙事（先满刻度展示旧方案，爆冲项拉起时动态压扁旧柱制造震撼反差）。

### 物理级元素出入场原语库（全确定性、可倒拖）
- **基线文字遮罩升起**：外包 `overflow: hidden`，文字 `translateY(112% → 0%)` 配合 `easeOutExpo`。
- **方向遮罩擦除**：`clip-path: inset(0 100% 0 0)` → `inset(0 0 0 0)` 沿阅读方向利落扫出。
- **SVG 笔触生长**：`stroke-dasharray` / `stroke-dashoffset` 驱动连线、曲线与箭头端点同步生长。
- **轴向展开对接**：配合精确 `transform-origin`（如 `top center` / `left center`）以 `scaleY` / `scaleX` 从连线末端自然长出新卡片。
- **弹性盖章锁定**：`scale(1.65 → 1.0)` + 轻微倾角 + `easeOutBack` 盖章定格。
- **持续微动态**：由同一 `clock.u` 数学函数驱动轨道缓转、播放头扫掠、频谱跳动与高光带移动，杜绝画面静止死等。

---

## 3. 常见实现坑位与跨镜编写范式

1. **`ctx.el()` 重复前缀陷阱（高频坑）**：
   - `ui-lib/kf.js` 的 `ctx.el(tag, className, text)` 会把 `className` 中以空格分隔的**每一个 token** 自动加上 `kf-<name>-` 前缀。
   - **正确写法**：传纯后缀 `ctx.el('span', 'pill pill-a')`（自动产出 `kf-<name>-pill kf-<name>-pill-a`），或创建后用 `node.classList.add('kf-' + ctx.name + '-pill-a')`。
   - **错误写法**：`ctx.el('span', 'pill kf-my-comp-pill-a')` 会静默生成 `kf-my-comp-kf-my-comp-pill-a` 导致样式彻底失效（现已由 `validate_project.mjs` 自动拦截）。
2. **跨段持久化世界舞台（`sceneId` + `mode: "continue"` + `KFPrimitives.bindSceneCues`）**：
   - 优先使用结构化持久舞台，而不要把 20 秒多段剧情硬塞进单镜 `props`：首镜声明 `bRoll.sceneId`（如 `"world-map"`）并配 `sceneState` / `sceneCamera`，后续镜声明 `bRoll.mode: "continue"` + `sceneRef: "world-map"` + 新的 `sceneState` / `sceneCamera`。
   - 编译器自动把跨段推进汇总为 `props.sceneCues[]` 注入组件；组件内直接调用 `window.KFPrimitives.bindSceneCues({ tl, at, dur, sceneCues: props.sceneCues, onCue, onCamera })`，即可在任意时间点正/倒拖精准插值镜头坐标与状态，彻底避免手写巨型单镜代码（旧版 `spanEndSec` 依然兼容）。
   - 公共道具（光标路径等）统一消费 `window.KFPrimitives.sharedProps`，避免在自绘组件里重复手写硬编码 SVG 路径。
3. **无遮挡聚光与溢出标注陷阱（HyperFrames `check` 零误报）**：
   - 严禁在文字或标签上方覆盖全屏半透明暗角 DOM 层（会触发 `text_occluded` 报错且压暗主文字）；聚光暗角应使用视口容器的 `box-shadow: inset ...` 实现。
   - 若组件内部包含有意超出 `overflow: hidden` 裁切视口的缩放运镜层（如 Ken Burns 放大），在变换容器上加 `data-layout-allow-overflow="true"`；双层字色交叉淡入的辅助热层（`aria-hidden="true"`）同步加 `data-layout-ignore="true"`。
4. **`transparent` 变体 CSS 优先级覆盖陷阱**：
   - 编写 `.kf-<name>[data-kf-variant="transparent"] .kf-<name>-item` 规则（特异性 `(0,3,0)`）时，若存在 `.is-accent` / `.is-highlight` / `.is-active` 强调态，必须附带 `:not(.is-accent)` 等否定伪类，防止覆盖强调背景造成深色皮肤下「暗底暗字」对比度失效。
