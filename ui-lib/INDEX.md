# koubo-ui-lib · INDEX

给口播编排 Skill 的入口：**先按 7 大语义分类选组件（含实拍与截图素材层），选中后再看该组件自己的详情与示例**。
零构建、无模块、无网络；全局只有 `window.KF`。物理文件平铺：`kf.js` · `skin/` · `components/<name>.{css,js}` · `assets/`（GSAP + 本地字体）。

## 1. 按分类选组件

全部组件物理文件平铺在 `components/` 下，逻辑上分为 7 大语义层；每个组件只列一行“什么时候用”。

### `framing` · 节奏定调与结构层（开场 / 章节 / 角标 / 侧边速弹 / 片尾）
- `title-card` — 大章节切换或科技感乱码解码定调（hook / chapter / scramble-decode），约 2.2s
- `clean-heading` — 无背景无边框的纯粹大小标题排印（hero / header / centered；支持 `reveal`: `mask` 常规 / `baseline-grow` 杂志裂升 / `cinematic-focus` 电影收拢 / `wave-rise` 轻升，及 `serif-contrast` 衬线重音），约 2.2s
- `keyword-callout` — 透明底核心关键词或短金句轻浮层强化（不挡脸，banner / stamp），约 1.8s
- `lower-third` — 主讲人身份、嘉宾头衔或专业术语角标（card / transparent），约 2.2s
- `beat-stack` — 侧边负空间多拍速弹条，随口播语速逐拍聚焦 2–5 个短要点（支持可选 `cues` 节拍对齐），约 2.6s
- `cta-endcard` — 片尾三连引导（点赞/关注/收藏）、评论领资料与下期预告转化卡（支持可选 `cues`），约 2.8s
- `chapter-toc` — 2–6 节章节目录与进度定位导航（已完成打勾、高亮当前章节、未到退暗，支持可选 `cues`），约 3.0s
- `word-slot-cycle` — 句干钉死、句尾关键词胶囊随口播节拍纵向滚动轮换并锁定终词（支持可选 `cues`），约 3.0s
- `title-demote` — 大标题居中立起后平滑缩至左上角当路标，下方顺势展开 2–4 条拆解要点（支持可选 `demoteAt` / `cues`），约 3.4s
- `app-dock-hub` — 多工具/多方案全片贯穿母题中枢（15→5 网格筛选 `grid-filter` / 5 卡总览 `cards-overview` / 回访打勾并光标点选 `dock-picker` / 五边形星盘闭环 `constellation-outro`），约 2.6s
- `kinetic-phrase` — 真人负空间 1.0–2.6s 极简无框动力学短语（clean / emphasis / split-line / badge / `serif-contrast` 无衬线+衬线反差重音），约 1.8s
- `platform-cta` — 多平台原生光标互动转化（`bilibili` 长按三连蓄力环 / `youtube` 订阅摇铃 / `generic` 关注打勾），约 2.8s
- `archive-stamp` — 纪录片风等宽打字机时间/地点档案戳（`editorial` / `terminal` / `transparent`），约 2.4s
- `number-arc-hook` — 圆弧数字滚落急停并锁入标题首字的高记忆点数字钩子（如“5 分钟搭好创作系统”），约 3.0s
- `logo-reveal` — 品牌/产品圆标回弹 + 外环描线闭合 + 字标侧推登场卡（支持可选 `logoSrc`），约 2.4s
- `brace-expand` — 花括号/方括号弹簧过冲向两侧弹开并如幕布拉开主标题的技术感极简定调卡（`braces` / `brackets` / `transparent`），约 3.2s
- `avatar-slot-cycle` — 句干钉死、句中四角对焦框内角色图标垂直弹簧轮换并同步滚换身份胶囊（“一个位置 × 多种角色”），约 4.4s
- `true-focus` — 2–6 个核心词居中铺开、四角取景框阻尼弹簧逐词飞掠咬合并让其余词光学失焦（`brackets` / `card` / `pill`，支持 `cues`），约 3.2s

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
- `line-chart` — 1–2 条连续走势折线/面积趋势图，支持 `historySplitIndex` 历史拐点分段生长、`branchSeries` 假设分叉虚线与 `bands` 竖向区间色带，约 3.2s
- `donut-breakdown` — 2–5 项整体构成多段环形占比图，各段弧线与图例/进度条逐项联动并高亮最大项（支持可选 `cues`），约 3.2s
- `slider-pill` — 紧凑玻璃滑块指示器，直觉表达门槛、难度、成本或要求从高到低/从低到高的变化（适配真人侧边与 `sidecar`），约 2.0s
- `metric-sparkline` — 单一核心指标巨数滚动 + 嵌入式迷你趋势折线 + 落定瞬间解锁涨跌徽章（适配主舞台与侧边负空间），约 2.8s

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
- `chip-select` — N 选 1 反色聚焦决策卡（3–6 候选铺开 → 选中项反色锁定、余项退暗 → 下方展开结论/公式），约 3.2s
- `entity-card` — 书/AI 工具/模型/人物结构化实体档案自建卡（封面/标签/价格/荧光划重点逐字段涌现，支持可选 `coverSrc`），约 3.2s
- `card-flip-reveal` — 2–4 张功能卡逐张错峰沿 Y 轴 3D 翻面（预备后仰 + 侧棱掠光 + 弹簧落定），正面功能 UI 翻出背面量化成果大数（`row` / `single` / `transparent`），约 4.6s
- `card-stack` — 3–9 张模板/方案卡从底部越落越快弹簧叠成有分量的一摞（落座整摞下压），再绕手腕支点一次性展成对称扇面并抽出主角卡升起主副标题（`fan` / `compact` / `transparent`，支持可选 `imageSrc`），约 5.0s
- `drift-wall` — 3D 倾斜多列交替漂移卡片墙（纯文字/工具卡片墙，支持混入 1–3 张可选图片并精准相位锁定居中抬升高亮指定卡片，`spotlight` / `focus-front` / `ambient`），约 4.4s
- `circular-gallery` — 弧形/3D 环轨旋转卡片画廊（默认无图纯文字/工具卡片墙，支持混入可选图片并相位锁定居中抬升指定卡片与自适应比例，`arc` / `orbit` / `ambient`），约 4.4s
- `reflective-card` — 金属拉丝/烟熏玻璃反光 3D 倾角卡片（默认 `hero` 单卡 320:500 铭牌特写，另支持 `showcase` 三联竖卡与 `wall` 2–6 卡反光工具墙，默认纯文字并支持传入图片与指定高亮），约 3.8s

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
- `io-pipeline` — 多源输入 → 核心引擎 → 结构化产出流水线（card / transparent / `converge` 多源沿曲线物理汇聚合一），约 3.4s
- `clock-timeline-case` — 跳动电子钟 + 图文实战时间轴（`digital-timeline`）或 24h 环形排队出片模型（`radial-24h`），约 6.0s
- `timeline-travel` — 水平时间轴三段变速旅行 + 卡片弹簧过冲弹立 + 末刻度急停推近（产品版本史/里程碑演进），约 4.5s
- `map-route` — 矢量抽象地图经纬网航线生长 + 途经点图钉砸落与脉冲环（出海/物流/地域转移），约 3.4s

### `evidence` · 举证与拟物 UI 层（引用 / 原文 / 终端 / 对话 / 弹窗）
- `quote-card` — 衬线大引号金句引用卡，适合书摘、人物观点或核心总结，约 3.0s
- `terminal-window` — 终端与 CLI 命令演示窗口（card / transparent / `macro-follow` 长命令锁光标微距跟拍再拉回全景），约 3.4s
- `chat-thread` — 2–5 条对话气泡 / AI Prompt 问答流（card / transparent / `live-flow` 底部打字框+正在输入三点+表情贴纸），约 3.4s
- `text-highlight` — 研报/条款/书籍原文摘录荧光笔逐句划重点卡（1–3 处高亮 + 底部批注，支持可选 `cues`），约 3.0s
- `social-card` — 社交评论区高赞留言、新闻头条快讯或手机推送通知弹窗卡（comment / news / notify），约 2.8s
- `code-diff` — 代码 / Prompt 改前改后逐行 Diff 对比窗口（`-` 划掉旧写法、`+` 高亮新写法，支持可选 `cues`），约 3.4s
- `danmu-praise` — 3–5 条评论区/弹幕高赞气泡左右错峰飘入并高亮 1 条核心共鸣（支持可选 `cues`），约 3.0s
- `comment-storm` — 6–24 条拟物评论卡微距 240Hz 弹簧逐卡甩焦跟拍 → 拉远全景加速爆发 + 120Hz 2D 刚体碰撞推挤铺满全屏 → 可选重力集体坠落清场（`drop-clear` / `hold-wall` / `transparent`），约 4.0s
- `daw-waveform-editor` — macOS 音频波形编辑器 + 同步字幕对齐轨 + 错词修正脉冲（配音/声音复刻/自动对齐），约 4.8s
- `feedback-to-doc` — 审片吐槽气泡动态写入 `SKILL.md` 决定表 + 规则计数增长（越改越懂我闭环），约 5.5s
- `multi-phone-showcase` — 2–4 台竖屏真机并排或扇形展示多赛道/多案例预览，约 4.8s
- `scroll-brake` — 更新日志/长列表高速上掠指数急刹精准停位（`changelog` 目标抬升 / `reticle-lock` 同帧四角准星咬合 / `transparent` 通透版），约 4.5s
- `terminal-3d` — 2–4 个终端窗散布 3D 空间，相机窗间正弦拉远飞行 + 透视地面网格 + 确定性打字/菊花/进度格与 READY 泛光收官，约 7.2s
- `creator-follow-card` — 创作者主页资料关注卡（`douyin` / `x` / `bilibili`，光标点击关注翻转并支持粉丝数 +1 / 发私信），约 3.2s
- `code-walk` — 玻璃代码/Prompt 逐行跟焦走读窗（相机放大沿行平滑滑焦 + 非活跃行压暗 + 拉回全景），约 3.6s
- `scan-verify` — 文档/代码卡弹出 + 四角 L 取景括号过冲咬合 + 单强调色速度耦合扫光往复巡检并逐项点亮 `✓` 与印章（`document` / `code` / `transparent`），约 4.2s

### `accent` · 情绪点缀与视线引导层（透明轻提醒 / 手绘标注 / 意象图标 / 倒计时）
- `alert-banner` — 轻量语义提醒浮条（避坑提醒 / 实操技巧 / 关键前提 / 数据来源 / 已验证，banner / pill / card），约 2.2s
- `annotation-cue` — 纯矢量动态视线引导（手绘圈选 `circle` / 弯箭头 `arrow` / 双下划线 `underline` / 工程折线引出标 `callout` / 可变笔锋墨迹缎带 `ink-underline`），约 2.0s
- `icon-pop` — 10 种内置极简矢量图标弹性弹出 + 脉冲光环与短词点缀（badge / minimal / card），约 2.0s
- `countdown-cue` — 悬念倒计时（3→2→1→揭晓）或秒表耗时计时节拍卡（ring / flip / bar），约 3.0s
- `audio-wave-overlay` — 确定性人声节拍频谱均衡器与关键词胶囊叠层（可消费归一化能量包络与 `cues`，适配真人负空间与 `sidecar`），约 2.4s

### `media` · 实拍与截图素材层（`mediaPolicy: "required"`，统一组件外框 `card` / `bleed` + 3 层防脱离裁切）
- `media-stage` — 单图/单录屏全能舞台（`clean` 展板 / `tilt-reveal` 3D 倾角立起 / `phone` 竖屏手机容器），正交支持平缓放大聚焦 `focus`（边界钳位+镂空聚光）与随图圈重点/划线 `marks`（highlight / circle / underline / box），约 3.6s
- `media-crash-zoom` — 全景一拍 6 帧指数级急推点名摄影机（`rebound` 过冲回弹 / `slam` 撞停震屏，支持 `hiresSrc`、`scanHops`、`sideReadout`，全片建议 ≤ 2 次），约 3.8s
- `media-grid-hero` — 2×2 多作品/案例网格总览平滑变形为 1 主 3 辅特写（`morph` 回总览 / `hold-hero` 落定特写，支持图+录屏混排），约 4.4s
- `media-live-bento` — 2–4 路真实录屏/截图同屏 Bento 网格实时同播 + 按拍轮换焦点高亮（`hero-left` / `hero-right` / `quad`），约 4.6s

验证桩 `sample`（`components/sample.js`）只用于验通契约，不用于口播。

## 2. 看详情（选中后）

**推荐零噪音秒查（省去整份读取 10–33 KB `.js` 源码）**：
```bash
npm run inspect -- <name1> <name2> ...   # 支持同时查全量 94 个 ui-lib 组件与卡槽编排/转场/运镜语法
npm run catalog -- --tier all            # 按分类/定级/槽位/素材依赖检索单源组件能力目录
```

也可直接打开 `components/<name>.js`，读文件内 `KF.define` 里的两项（浏览器控制台用 `KF.info(name)` 取同一份信息）：
- `doc`：适用 / 不适用、`props` 必填与约束、留空隐藏规则、默认 `dur`、节奏注意。
- `demo`：可直接复制的示例参数（`at`、`dur`、`variant`、`props`）。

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
- studio 编译时按槽位宽度自动放大字号（分屏 / 侧栏不再缩成小字，详见 `PORTING_GUIDE.md`「槽位感知字阶」）；口播编排时先按仓库根目录 `channel-style-guide.md` 选构图配方，再按本页分类挑组件，并参考 `npm run tier -- list` 的频道分级。
- `ratio` 只决定横版或竖版重排，不设尺寸；页面舞台比例应与之一致，比例变化时重建实例。
- 换肤：祖先节点写 `data-kf-theme="light"`（默认）或 `"dark"`，只改属性不重建 DOM。
- 组件只向 `tl` 写入 `[at, at + dur]` 的补间，`dur` 之后保持终态；播放、暂停、拖动、停留、循环、退场由页面负责。
- 未知参数、非暂停 `tl`、重复 `id`、非法 `ratio` / `variant`、非法 `props` 会直接抛错。

## 4. 维护

新增或修改组件、皮肤与验收规则见 `PORTING_GUIDE.md`；本页只在对应分类下加一行 `- \`<name>\` — 何时用`，详情与示例写进组件的 `doc` / `demo`。
