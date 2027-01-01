# AI Talking-Head Studio Workspace Rules

本工作区包含两类任务，请按用户意图自动分流以保持上下文精简：

## 1. 日常剪辑出片模式（默认）
当用户提供口播视频（未粗剪原片或已粗剪视频）、`.srt` 字幕或讨论单期粗剪/分镜/动效/预览/渲染时：
- **直接激活 `.agents/skills/talking-head-editor/SKILL.md`**（若仅需独立前置粗剪也可激活 `.agents/skills/rough-cut-director/SKILL.md`），并严格遵守可选阶段 0（粗剪前置 + 门禁 0 听审）+ 4 阶段精剪 SOP 与强制门禁（门禁 0 审粗剪纯音频、门禁 1 审分镜、门禁 2 审交互预览）。
- **频道审美先行**：开新视频时按根目录 `channel-brief-template.md` 收集信息；阶段 2 先跑 `npm run brief -- <id>` 读客观传感通告单，并读 `channel-style-guide.md` 与 `.agents/skills/talking-head-editor/references/director-playbook.md`（R0–R6 构图配方、12 类修辞视听语法、一主一辅），顶层先定 `directorPlan`、每镜填 `recipe`；组件优先频道「招牌 / 常用」主力池（`npm run catalog` / `npm run tier -- list`），慎用组件须写理由。
- **上下文节流**：不要读取 `packages/`、`tests/` 或 `cli/` 源码，只需读取当期 `projects/<episodeId>/` 文件、`npm run catalog` / `npm run inspect` 与 `.agents/skills/talking-head-editor/references/`（按需渐进加载 `rough-cut.md`、`director-playbook.md`、`speaker-staging.md` 与 `camera-and-transitions.md`）。
- **自绘组件隔离**：按需自绘的动效组件一律只写入当期 `projects/<episodeId>/custom-components/`，未经用户明确许可，严禁写入、修改或沉淀进 `ui-lib/`。
- **频道视觉与强调色克制铁律**：
  - 若用户未另行指定，默认优先使用专属全局皮肤 `matte-charcoal`（阳极氧化炭黑工作台：中性磨砂炭黑 `#161617` 零点阵底床 + 顶光 1px 微高光倒角与物理凹凸层差 + 暖象牙高对比主文 `#f3f2ee` + 陶土暖橙单强调色 `#e0824c` + `cinema-clean` 极轻无框字幕）；如需更通透的暗调焦散与玻璃层次，可选搭档皮肤 `smoked-ember`（烟熏玻璃暖光：`#141416` 单源暖琥珀柔光 + 半透明烟熏磨砂层 + 暖铜折射边 + `#e6864e`）；另保留 `espresso-amber` 与 `studio-obsidian`。
  - **单镜单强调色克制原则**：单镜头内仅消费当前 `--kf-color-accent`（`matte-charcoal` 下为 `#e0824c`，`smoked-ember` 下为 `#e6864e`），**只允许用在关键数字、当前激活标签、核心高亮卡与字幕重点词**；严禁在同一画面堆砌多强调色、霓虹描边或彩虹渐变；每句字幕最多高亮 1 处核心词。仅在多工具横评类专题中，允许通过分镜级 `accentOverride`（`purple` / `coral` / `amber` / `emerald` / `sky` / `rose`）按章节主角切换局部色标。
- 8GB 内存设备本地渲染一律使用 `--workers 1`。

## 2. 引擎与组件开发模式
仅当用户明确要求修改编译器、Schema、运行时、组件库或搭建可视化工作台时，才读写 `packages/`、`cli/`、`tests/` 与 `ui-lib/`：
- **商用合规铁律**：禁止引入 Remotion、AGPL 依赖、商业字体，以及在 `package.json` 或默认编译产物中引入 GSAP（保留 `ui-lib/assets/gsap.min.js` 原样不动）。
- **组件库边界**：`ui-lib/skin/` 与 `ui-lib/assets/` 只读；`ui-lib/` 保持零构建、可离线预览，组件严禁硬编码色值或字体。
- 修改代码后执行 `npm run typecheck && npm test && npm run validate:all`。
