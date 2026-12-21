# AI Talking-Head Studio Workspace Rules

本工作区包含两类任务，请按用户意图自动分流以保持上下文精简：

## 1. 日常剪辑出片模式（默认）
当用户提供口播视频、`.srt` 字幕或讨论单期分镜/动效/预览/渲染时：
- **直接激活 `.agents/skills/talking-head-editor/SKILL.md`** 并严格遵守 4 阶段 SOP 与 2 道强制门禁（门禁 1 审分镜、门禁 2 审预览）。
- **上下文节流**：不要读取 `packages/`、`tests/` 或 `cli/` 源码，只需读取当期 `projects/<episodeId>/` 文件与 `ui-lib/INDEX.md` 薄索引。
- **自绘组件隔离**：按需自绘的动效组件一律只写入当期 `projects/<episodeId>/custom-components/`，未经用户明确许可，严禁写入、修改或沉淀进 `ui-lib/`。
- **频道视觉与强调色克制铁律**：
  - 若用户未另行指定，默认优先使用专属皮肤 `espresso-amber`（胶片夜灯暖咖风 V1：暖琥珀台灯柔光晕 + 细腻手账星点）。
  - **单一签名强调色克制原则**：全片仅消费当前皮肤的 `--kf-color-accent`（在 `espresso-amber` 下为暖灯琥珀橘 `#eb8c4a`），**只允许用在关键数字、当前激活标签、核心高亮卡与字幕重点词**；严禁在自绘组件中新增第二强调色、霓虹描边或彩虹渐变；每句字幕最多高亮 1 处核心词，禁止大段标色。
- 8GB 内存设备本地渲染一律使用 `--workers 1`。

## 2. 引擎与组件开发模式
仅当用户明确要求修改编译器、Schema、运行时、组件库或搭建可视化工作台时，才读写 `packages/`、`cli/`、`tests/` 与 `ui-lib/`：
- **商用合规铁律**：禁止引入 Remotion、AGPL 依赖、商业字体，以及在 `package.json` 或默认编译产物中引入 GSAP（保留 `ui-lib/assets/gsap.min.js` 原样不动）。
- **组件库边界**：`ui-lib/skin/` 与 `ui-lib/assets/` 只读；`ui-lib/` 保持零构建、可离线预览，组件严禁硬编码色值或字体。
- 修改代码后执行 `npm run typecheck && npm test && npm run validate:all`。
