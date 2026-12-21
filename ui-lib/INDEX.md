# koubo-ui-lib · INDEX

给口播编排 Skill 的入口：**先按 6 大语义分类选组件，选中后再看该组件自己的详情与示例**。
零构建、无模块、无网络；全局只有 `window.KF`。物理文件平铺：`kf.js` · `skin/` · `components/<name>.{css,js}` · `assets/`（GSAP + 本地字体）。

## 1. 按分类选组件

全部组件物理文件平铺在 `components/` 下，逻辑上分为 6 大语义层；每个组件只列一行“什么时候用”。

### `framing` · 节奏定调与结构层（开场 / 章节 / 角标 / 侧边速弹 / 片尾）
- `title-card` — 开场前 3 秒主题钩子或大章节切换定调（hook / chapter），约 2.2s
- `clean-heading` — 无背景无边框的纯粹大小标题排印（双色封面巨标 hero / 顶置单行小标 header / 居中宣言 centered），约 2.2s
- `keyword-callout` — 透明底核心关键词或短金句轻浮层强化（不挡脸，banner / stamp），约 1.8s
- `lower-third` — 主讲人身份、嘉宾头衔或专业术语角标（card / transparent），约 2.2s
- `beat-stack` — 侧边负空间多拍速弹条，随口播语速逐拍聚焦 2–5 个短要点（支持可选 `cues` 节拍对齐），约 2.6s
- `cta-endcard` — 片尾三连引导（点赞/关注/收藏）、评论领资料与下期预告转化卡（支持可选 `cues`），约 2.8s
- `chapter-toc` — 2–6 节章节目录与进度定位导航（已完成打勾、高亮当前章节、未到退暗，支持可选 `cues`），约 3.0s
- `word-slot-cycle` — 句干钉死、句尾关键词胶囊随口播节拍纵向滚动轮换并锁定终词（支持可选 `cues`），约 3.0s
- `title-demote` — 大标题居中立起后平滑缩至左上角当路标，下方顺势展开 2–4 条拆解要点（支持可选 `demoteAt` / `cues`），约 3.4s

### `num` · 数字与图表层（单一指标 / 趋势 / 占比 / 排名 / 漏斗）
- `number-roll` — 单一数值的起止变化（规模、增长、达成率、占比、进度），约 2.4s
- `split-flap` — 逐位亮出关键数字并强调锁定（预约数、名额、编号、金额、达成数），约 3s
- `stack-count` — 把数量换算成看得见的一摞实物（分量、规模、积累），约 4s
- `kpi-row` — 2–4 个并列核心指标数字滚动递增与手绘弧形下划线强调，约 3.0s
- `ring-gauge` — 单一百分比、市场占比或达成率圆环进度图，约 3.0s
- `gauge-meter` — 半圆仪表盘指针从初始值带回弹甩向目标刻度（表达门槛、风险、难度变化），约 3.2s
- `big-left` — 左侧巨型结论数字 + 右侧 2–4 条归因理由拆解，约 3.4s
- `bar-chart-grow` — 2–7 组分类数值柱状图错峰生长与最大值高亮对比（季度业绩、渠道/方案对比），约 3.0s
- `rank-bars` — 2–6 项横向排名条形榜，从末名往上揭晓并由第一名压轴高亮，约 3.4s
- `cell-grid` — 将“部分占整体”具象化为点阵逐格点亮与百分比同步递增，约 3.2s
- `funnel-stages` — 3–5 层逐层收窄的转化漏斗 / 流量筛选结构，约 3.4s
- `line-chart` — 1–2 条连续走势折线/面积趋势图，曲线描边生长并聚焦峰值或拐点标注，约 3.2s
- `donut-breakdown` — 2–5 项整体构成多段环形占比图，各段弧线与图例/进度条逐项联动并高亮最大项（支持可选 `cues`），约 3.2s

### `info` · 信息版式与对比层（要点列表 / 维度拆解 / 方案对比 / 概念定义 / 误区反转）
- `checklist-pop` — 2–6 条检查清单、必备条件或验收要点逐行擦入并弹出勾选，约 3.0s
- `num-list` — 01..06 大编号要点列表（>4 条横屏自动双列，适合“3 条铁律/5 个原则”），约 3.4s
- `spec-fill` — 维度拆解卡（先立起 2–6 个维度键，再逐行弹入右侧标签、字阶、标尺或规则值），约 3.4s
- `line-swap` — 3 个话题 / 步骤 / 要点的双行标题逐行替换，联动配图（换观点、讲流程、列要点），约 8.4s
- `skeleton-fill` — 先立起结构骨架、再按阅读顺序逐块填满版面（目录、流程、看板、模块拆解），约 4.8s
- `bento-grid` — 发布会风 Bento 亮点网格（1 主格 + 2–4 辅格总览产品/系统核心卖点），约 3.4s
- `comparison-split` — A vs B 方案优劣 / 前后反差双栏对比卡（16:9 左右、9:16 上下），约 3.4s
- `vs-table` — 2–4 个方案/产品按 2–5 个维度逐项打勾打叉与数值对比表，约 3.4s
- `tier-compare` — 2–4 档会员/定价/模型档位对比卡，支持推荐档高亮突出，约 3.4s
- `concept-spotlight` — 专业术语、核心概念或方法论名词的聚焦定义卡片，约 2.8s
- `myth-vs-fact` — 误区纠偏 / 划掉反转卡（「你以为是 X → 手绘划掉退暗 → 其实是 Y」，支持可选 `flipAt` 反转点），约 3.0s
- `error-retype` — 打字机纠偏反转卡（逐字打出错误认知 → 退格清空 → 重打正确结论，支持可选 `flipAt`），约 3.2s
- `rack-focus-pair` — 前后双卡光学拉焦对比（前卡退焦退后、后卡清晰前推切换主角，支持可选 `switchAt`），约 3.2s

### `logic` · 逻辑模型与因果道具层（流程 / 时间线 / 因果 / 闭环 / 公式 / 拓扑结构）
- `three-step-flow` — 2–4 步方法论或操作流程横向/纵向轨道依次揭示（经典三步法），约 3.4s
- `timeline-scan` — 2–5 个时间节点与里程碑沿主轴扫描推进并逐个点亮，约 3.4s
- `cause-chain` — 2–4 环“原因 → 机制 → 结果”因果逻辑链路推进与结果箭头锁定，约 3.4s
- `iteration-loop` — 3–4 步执行流 + 底部回流闭环轨与闭环结论（飞轮、持续优化），约 3.4s
- `pyramid-layers` — 3–5 层明暗双面金字塔层级，从底层地基往上依次落位、塔尖压轴，约 3.4s
- `quadrant-matrix` — 二维四象限坐标定位分析图（2–6 个定位点与象限水印），约 3.4s
- `venn-overlap` — 2–3 圆交集韦恩图，集合滑入交叠后中心交集结论弹出高亮，约 3.4s
- `spectrum-scale` — 一维连续光谱标尺，2–5 个节点上下错落钉入标出相对位置，约 3.4s
- `nested-rings` — 2–4 层同心包含关系环，从外向内依次描边展开并锁定最内核心，约 3.4s
- `world-canvas` — 多站点的空间导览路线（逛展、工序巡游、项目分布），2–6 站，6 站约 14s
- `equation-card` — 公式 / 拆解等式卡（如 `爆款 = 选题 × 情绪 + 节奏`，支持可选 `cues` 逐项弹入），约 3.2s
- `branch-tree` — 1→N 树形拆分 / 决策分叉图（1 个核心命题分出 2–4 条路径与贝塞尔连线，支持可选 `cues`），约 3.4s
- `layer-stack` — 2–5 层等宽水平架构分层堆叠卡（技术栈/系统底座/能力层级，支持自底向上或自顶向下及 `cues`），约 3.2s
- `io-pipeline` — 多源输入 → 核心引擎 → 结构化产出流水线（工作流/AI Agent/加工管道，支持 3 段 `cues`），约 3.4s

### `evidence` · 举证与拟物 UI 层（引用 / 原文 / 终端 / 对话 / 弹窗）
- `quote-card` — 衬线大引号金句引用卡，适合书摘、人物观点或核心总结，约 3.0s
- `terminal-window` — 终端与 CLI 命令演示窗口（逐字键入命令、Agent/回显输出与底部状态栏进度条），约 3.4s
- `chat-thread` — 2–5 条对话气泡 / AI Prompt 问答流，模拟人机互动、微信或职场话术（支持可选 `cues`），约 3.4s
- `text-highlight` — 研报/条款/书籍原文摘录荧光笔逐句划重点卡（1–3 处高亮 + 底部批注，支持可选 `cues`），约 3.0s
- `social-card` — 社交评论区高赞留言、新闻头条快讯或手机推送通知弹窗卡（comment / news / notify），约 2.8s
- `code-diff` — 代码 / Prompt 改前改后逐行 Diff 对比窗口（`-` 划掉旧写法、`+` 高亮新写法，支持可选 `cues`），约 3.4s
- `danmu-praise` — 3–5 条评论区/弹幕高赞气泡左右错峰飘入并高亮 1 条核心共鸣（支持可选 `cues`），约 3.0s

### `accent` · 情绪点缀与视线引导层（透明轻提醒 / 手绘标注 / 意象图标 / 倒计时）
- `alert-banner` — 轻量语义提醒浮条（避坑提醒 / 实操技巧 / 关键前提 / 数据来源 / 已验证，banner / pill / card），约 2.2s
- `annotation-cue` — 纯矢量手绘动态视线引导（手绘圈选 circle / 指向箭头 arrow / 双下划线 underline + 浮动短注），约 2.0s
- `icon-pop` — 10 种内置极简矢量图标弹性弹出 + 脉冲光环与短词点缀（badge / minimal / card），约 2.0s
- `countdown-cue` — 悬念倒计时（3→2→1→揭晓）或秒表耗时计时节拍卡（ring / flip / bar），约 3.0s

验证桩 `sample`（`components/sample.js`）只用于验通契约，不用于口播。

## 2. 看详情（选中后）

打开 `components/<name>.js`，读文件末尾 `KF.define` 里的两项：

- `doc`：适用 / 不适用、`props` 必填与约束、留空隐藏规则、默认 `dur`、节奏注意。
- `demo`：可直接复制的示例参数（`at`、`dur`、`variant`、`props`）。

浏览器控制台可用 `KF.info(name)` 取同一份信息（另含 `variants`、`defaultDur`、`defaultVariant`、`demoAlt`）。

## 3. 通用调用（所有组件相同）

```html
<link rel="stylesheet" href="skin/tokens.css">
<link rel="stylesheet" href="skin/base.css">
<link rel="stylesheet" href="components/<name>.css">
<script src="assets/gsap.min.js"></script>
<script src="kf.js"></script>
<script src="components/<name>.js"></script>
```

```js
var tl = gsap.timeline({ paused: true }); // 外部创建、保持暂停
var root = KF['<name>']({                  // 带连字符的组件名用方括号调用
  id: 'alpha',                             // 必填，小写 slug，同一组件名内全页唯一
  mount: document.getElementById('slot-a'), // 必填，Element 或只匹配 1 个节点的选择器
  tl: tl,                                  // 必填，暂停态 GSAP Timeline
  at: 0,                                   // 可选，秒，默认 0
  dur: 1.2,                                // 可选，秒，缺省用组件默认
  ratio: '16:9',                           // 可选，'16:9' | '9:16'，默认 '16:9'；只选排版
  variant: 'default',                      // 可选，见 KF.info(name).variants
  props: { /* 按组件 doc 填写 */ }          // 只放内容
});
```

- 插槽（`mount`）必须有明确宽高并作为定位上下文，否则组件不可见。
- `ratio` 只决定横版或竖版重排，不设尺寸；页面舞台比例应与之一致，比例变化时重建实例。
- 换肤：祖先节点写 `data-kf-theme="light"`（默认）或 `"dark"`，只改属性不重建 DOM。
- 组件只向 `tl` 写入 `[at, at + dur]` 的补间，`dur` 之后保持终态；播放、暂停、拖动、停留、循环、退场由页面负责。
- 未知参数、非暂停 `tl`、重复 `id`、非法 `ratio` / `variant`、非法 `props` 会直接抛错。

## 4. 维护

新增或修改组件、皮肤与验收规则见 `PORTING_GUIDE.md`；本页只在对应分类下加一行 `- \`<name>\` — 何时用`，详情与示例写进组件的 `doc` / `demo`。
