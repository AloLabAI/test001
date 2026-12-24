# koubo-ui-lib · 组件入库规约（Porting Guide）

> **适用边界**：本规约仅在用户明确要求向 `ui-lib/` 新增、修改或沉淀组件时生效。日常口播剪辑出片严格受仓库根目录 `AGENTS.md` 约束，禁止写入或修改 `ui-lib/`（按需自绘组件一律只写入当期 `projects/<projectId>/custom-components/`）。

本文件给后续新会话直接执行：用户给出参考动效 `.html` 路径后，拆解并落成组件；不复述原 HTML、不做长篇分析、不重读整个项目。

## 1. 硬约束与目录红线

- 零构建：纯原生 HTML/CSS/JS；禁止 npm、打包器、ES Modules、React/Remotion、`package.json`。
- 全局只有 `window.KF`：组件用 `KF.define(name, def)` 注册；动画只写入外部传入的暂停态 `tl`，不创建自有时间轴、不调用 `play()`。
- 固定 8 参数：`id`、`mount`、`tl`、`at`、`dur`、`ratio`、`variant`、`props`；缺必填、未知参数、非暂停 `tl`、重复 `id`、非法 `ratio` / `variant` 直接抛错；带连字符名用 `KF['name'](...)` 调用。
- 类名全前缀：根 `.kf-<name>`，所有内部节点 `kf-<name>-*`；用 `ctx.el(tag, 'suffix', text?)` 建节点，禁止 `.kf-name .child` 无前缀子选择器、全局标签规则、查 `document`。
- 目录 1 层平铺：`components/<name>.{css,js}`，所有组件直接放在 `components/` 下，不建分类子目录。不建 `scripts/`、`presets/`、`transitions/`、`sandbox/`、测试框架。
- `skin/` 与 `assets/` 只读不改；**严禁向 `ui-lib/` 目录拷入任何图片、视频、音频、字体或 GSAP 插件文件**（`validate_project.mjs` 自动拦截）。组件默认用文字 + 内联 SVG 实现，允许通过可选 `*Src` props（如 `avatarSrc` / `logoSrc` / `thumbSrc`）引用项目外置图片，且**缺省或 `preview.html` 离线预览时必须自动降级为纯文字/SVG 徽章**。
- `props` 只放内容与可选外置资源路径：字符串、有限数字、字符串数组、可选 `*Src` 相对路径或结构明确的对象；不放 HTML、颜色、字体、像素坐标或回调。
- 离线确定性：`file://` 可直接打开；禁止 `fetch`、定时器、`requestAnimationFrame`、`Date.now()`、`Math.random()`、`repeat:-1`、CSS `@keyframes`/`animation`/`transition`。
- 根节点只做定位与尺寸容器，组件动画不碰根节点；页面负责停留、循环、退场。

## 2. 可用 CSS 变量速查（不必重读 skin/）

字族与字重（只准用已声明字重；根节点已设 `font-synthesis: none`，禁止合成粗体/斜体）：
- `--kf-font-sans`：`"KF Noto Sans SC"`，仅 400 / 700 / 900
- `--kf-font-serif`：`"KF Noto Serif SC"`，仅 700
- `--kf-font-brush`：`"KF Ma Shan Zheng"`，仅 400，不加粗
- `--kf-font-num`：`"KF Barlow Condensed"`，仅 700 / 900（仅拉丁/数字，中文回退 Noto Sans SC）
- `--kf-font-mono`：`"KF JetBrains Mono"`，仅 700（中文回退 Noto Sans SC）
- 字重变量：`--kf-weight-regular: 400`、`--kf-weight-bold: 700`、`--kf-weight-black: 900`、`--kf-weight-brush: 400`

选型速记：
- 大标题 / 主数字：`--kf-font-sans` 900 或 `--kf-font-num` 900；正文 / 说明：`--kf-font-sans` 400。
- 引用 / 文化类标题：`--kf-font-serif` 700；毛笔点缀：`--kf-font-brush` 400。
- 英文微标签 / 数据注释：`--kf-font-mono` 700；数字滚动不要用 mono，优先 sans 或 num。
- **字阶由宿主编译器自动放大（槽位感知字阶）**：studio 编译时会把组件里的 `font-size`（及只用于字号的 `--kf-<name>-*-size` 变量）改写为乘以 `var(--kf-type-scale, 1)`、像素上下限乘以 `var(--kf-px-scale, 1)`，并以 `--kf-type-cap` 封顶超大标题。组件作者照常用 `cqw` 写字号、不要预先放大；字号变量不要与宽高等几何共用；若文字固定在 SVG / 绝对定位几何里、放大会撞位，在 CSS 注释里写 `kf-type-scale: off` 整文件跳过。新增或修改组件后用 `npm run studio -- slot-gallery --only <name>` 目检。

语义色（8 个，禁止写裸色值；透明派生用 `color-mix(in srgb, var(--kf-color-*) N%, transparent)`）：
- `--kf-color-backdrop`（舞台底）、`--kf-color-text`（主文字）、`--kf-color-text-soft`（弱文字）、`--kf-color-surface`（面板表面）
- `--kf-color-line`（描边）、`--kf-color-accent`（强调）、`--kf-color-on-accent`（强调色上的字）、`--kf-color-shadow`（阴影）

留白与布局：
- `[data-kf-ratio="16:9"]`：`--kf-inset-x: 6cqw`、`--kf-inset-y: 7cqh`
- `[data-kf-ratio="9:16"]`：`--kf-inset-x: 8cqw`、`--kf-inset-y: 7cqh`
- 根节点 `container-type: size`；页面插槽必须提供明确宽高与定位上下文；组件内部用 `cqw` / `cqh`，私有尺寸变量用 `--kf-<name>-*`。
- 换肤：祖先节点 `data-kf-theme="light"`（默认，`:root`）或 `"dark"`；换肤只改变量，不重建 DOM。

## 3. 参考 .html 跳壳精读规则

- 每次只读用户指定的单个 `.html`；不扫描其他目录、不重读旧项目。
- 先关键词/行号定位：`gsap`、`timeline`、`fromTo`、`to(`、`from(`、`set(`、`ease`、`stagger`、`fps`、帧数、`duration`、`delay`、`repeat`；只展开关键动画区块。
- 跳过壳层：导出录屏、自有播放/循环、调参面板、快捷键、`resize` / `scroll` 监听、`<template>` + `iframe` 壳、解说条、Base64 内嵌资源、外链脚本/字体/图片。
- 保留并直接转译：精确帧数/秒数比例、`ease` 曲线名称、stagger 错峰、位移与缩放比例、阶段切换阈值；只把驱动逻辑改写成 `tl` 补间。
- 不在聊天里复述原 HTML、不贴原文件大段代码、不输出长篇拆解分析。

## 4. 可复用转译与卡点细则

- 尺寸：以 16:9 基准（1280×720）换算 `px ÷ 12.8 = cqw`、`px ÷ 7.2 = cqh`；`9:16` 用 `[data-kf-ratio="9:16"]` 重设组件变量并纵向重排，禁止整体 `scale` 压扁。
- 时间：`f` 帧映射为 `at + dur * (f / N)`，时长 `dur * (span / N)`；默认 `dur` 覆盖单轮，不塞多轮循环；`dur` 之外保持终态。
- 确定性：`build` 不调用 `gsap.set`；两端状态用 `fromTo` 写清；同一元素多段 `fromTo` 时后续段必须 `immediateRender: false`（或首段 `fromTo`、后续 `to`）；CSS 只写首帧前隐藏起点；可任意拖动与倒拖。
- 换色：不补间颜色；用静态双层同文本 + `opacity` 交叉淡入（参考母版 `.kf-number-roll-value-base` / `-hot`）。
- 数字：补间普通对象 `{ t: 0 }`，在 `onUpdate` 中写 `textContent`、百分比、阶段文字；固定格式化规则，不用 `toLocaleString` 依赖系统 locale；`onUpdate` 不读布局或 `tl.time()`。
- 可选字段：`props` 中可选字符串/标签为空时隐藏或 `hidden = true`；必填项在写 DOM / 时间轴前校验并抛含组件名与字段名的错误；数字需有限值校验。
- 多点揭示组件：允许在 `props` 内定义 `stops` / `cues`（相对 `at` 的秒数），组件内校验为有限数、`0 ≤ cue ≤ dur`、按序递增，越界或不递增直接抛错；不要写死外部帧率。
- SVG 与多实例：SVG 渐变/蒙版/滤镜 ID 必须用 `ctx.uid('part')`，禁止手拼；全部节点用 `ctx.el`；SVG 用 `document.createElementNS`；补间只引用本实例 `ctx.nodes`。
- 工厂最小骨架（只示意契约，不是业务组件）：

```js
KF.define('name', {
  variants: ['default'],
  defaults: { dur: 2.4, variant: 'default' },
  doc: [
    '适用：…', '不适用：…', 'props：…', '默认 dur：2.4。', '节奏：…'
  ].join('\n'),
  demo: { at: 0.2, dur: 2.4, variant: 'default', props: { /* 示例内容 */ } },
  // demoAlt: { … } // 可选，双实例预览里的第二个实例
  build: function (ctx) {
    var box = ctx.el('div', 'box');
    ctx.root.appendChild(box);
    return { box: box };
  },
  animate: function (ctx, tl, at, dur) {
    tl.fromTo(ctx.nodes.box, { opacity: 0 }, { opacity: 1, duration: dur, ease: 'power2.out' }, at);
  }
});
```

- 禁搬清单：整页/轮播/导航/iframe、演示 HUD、导出录屏、参数面板、快捷键、视口启动、交互式状态翻转、自有时间轴/`play()`、定时器/`rAF`/随机数/CSS 动画、外部图片/字体/插件、全局 `#id` 与十六进制/`rgba` 裸色。
- 版权去痕：去掉原片品牌 Logo、水印、专有图片/插画、Base64 资源、外链与调试注释；固定文案全部转成 `props` 占位示例，只迁通用动效结构。

## 5. 标准母版指针

- 唯一标准母版：`components/number-roll.css` 与 `components/number-roll.js`（已验收，含双层换色、阶段文案、进度尺、`ctx.uid` / `ctx.el` 用法与 16:9 / 9:16 变量重排）。
- 需要参照写法时只读这两个文件；不要扫描整个 `components/`；`components/sample.css` / `.js` 仅为验证桩，不是母版。

## 6. 交付与短回复规范

- 只新建 `components/<name>.css` 与 `components/<name>.js`；先在 `build` 校验 `props`，再在 `animate(ctx, tl, at, dur)` 写入外部 `tl`。
- `preview.html` 仅在 `<head>` / 脚本末尾追加一对 `<link>` / `<script>` 引入，不改页面结构、控件、脚本或其他组件；组件名与示例由预览页从 `components/<name>.js` 脚本路径和 `KF.info(name)` 读取。
- 组件定义必须写 `doc`（适用 / 不适用 / `props` 限制与隐藏规则 / 默认 `dur` / 节奏注意）与 `demo`（可复制示例，字段 `at` / `dur` / `variant` / `props`）；需要不同内容的双实例示例再写 `demoAlt`。
- `INDEX.md` 只做薄索引：在组件列表里加一行 `- \`<name>\` — 何时用`；不写 `props`、`variant`、默认值、注意、示例或开发规范。
- 最终回复 ≤ 8 行：只报改动文件路径与人工验收重点（两种比例、两套主题、双实例、倒拖确定性、离线无请求）；不复述方案、不贴源码。

交付前自检：
- `file://` 打开 `preview.html` 无网络请求、无控制台报错；新组件与本地字体均生效，初始暂停在起点。
- 16:9 与 9:16 无溢出、不是整体压扁；同组件两个不同 `id` 同屏互不串；换肤不重建 DOM。
- 源码无禁用接口、无裸色值、无未加前缀类名；`skin/` 与 `assets/` 未改动；组件已写 `doc` / `demo`，`INDEX.md` 已加 1 行索引。
