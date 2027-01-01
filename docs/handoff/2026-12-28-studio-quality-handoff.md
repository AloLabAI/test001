# 交接文档：口播成片质量诊断与 studio 改进方向

- 日期：2026-12-28
- 来源对话：c8018688-3c8c-42e6-ad3e-85c262a5eb07
- 项目：`/Users/miracle/Desktop/ai-talking-head-studio`

> [!IMPORTANT]
> 本文是**讨论中途的交接**，不是定论。第 4 节的"待验证假设"都需要新对话先读源码或实测确认，再决定改什么。按 `AGENTS.md`，修改 `packages/`、`cli/`、`tests/`、`ui-lib/` 属于"引擎与组件开发模式"，必须由用户明确要求才可以动。

---

## 1. 背景

1. 用户让上一个对话用 `projects/ep-20261225-test/raw-source.mp4` 剪一条抖音横屏成片，要求 1920×1080、30fps、只做前 25 秒。原片是一张静帧叠加口播音频。
2. 上一个对话**没有走 studio 流水线**，而是另写了一套 HTML/CSS/JS 合成代码，用 Chrome 逐帧渲染，再用 ffmpeg 合成。成片已交付。
3. 用户对比后觉得这版"比我项目做的还好"，请求指导项目改进。讨论中用户提出两个关切：
   - 这种手写方案 **token 消耗太大**，3 分钟以上的口播不可行；
   - 项目已经能通过**单镜内组件编排**（`sequence[]` + `sharedTransition`）实现连贯，想知道它和"跨镜持久物件"的区别。
4. 用户决定在项目内新开对话，重新沟通这件事。

## 2. 关键文件位置

| 内容 | 路径 |
|---|---|
| 流水线旧版成片 | `projects/ep-20261225-test/output/ep-20261225-test.mp4`（24.57s） |
| 手写新版成片 | `projects/ep-20261225-test/output/ep-20261225-test-douyin-16x9.mp4`（25.00s） |
| 新版素材来源与授权 | `projects/ep-20261225-test/output/ep-20261225-test-douyin-16x9.CREDITS.md` |
| 旧版分镜 | `projects/ep-20261225-test/storyboard.json`、`storyboard.md`、`timeline.json`、`director-brief.md` |
| 新版合成工程（项目外） | `/Users/miracle/.gemini/antigravity/scratch/ep-20261225-test/`，其中 `comp/main.js` 是全部动画，另有 `render.mjs`、`mix.py`、`review.sh` |
| 对比总图（每秒一帧） | 与本文同目录的 `handoff-assets/old-sheet.jpg`、`new-sheet.jpg` |
| 旧版问题帧 | `handoff-assets/old-08.jpg`（8.5s）、`old-13.jpg`（13.5s）、`old-24.jpg`（24.2s） |
| 上一轮完整诊断（部分结论已被修正，见第 4 节） | 来源对话目录下的 `studio-guidance.md` |

## 3. 新版做法要点（供参考，不是要照搬）

- **画动作，不画字**：每句口播对应一个"发生变化"的画面。例如：
  - 照片 → AI 节点 → 生成口播图；
  - 照片飞进 HeyGen 窗口，波形由真实人声频谱驱动，进度条走完；
  - "6000 粉"做成数字滚动到 +5,937。
- **连续世界**：同一物件跨多个镜头存在。照片卡从第一步一路进入 HeyGen 窗口；步骤标签缩到左上角变成导航，未讲到的步骤置灰。
- **词级卡点**：每个元素的出现都对到 `rough-cut/whisper-words.json` 的具体词。
- **成片闭环自检**：对最终 MP4 每 0.5 秒截一帧拼图，逐张找问题再重渲。共修了 7 类问题：
  1. 文字叠影；
  2. 气泡挡脸；
  3. 人物卡被照片卡遮住；
  4. 交叉淡化太乱；
  5. 手机露出画面；
  6. 镜头窗口过长；
  7. 视频色彩范围标记错误（yuvj）。
- **遵守了频道规范**：`matte-charcoal` 配色、单镜只用一个强调色、四级字号加英文小标题、字幕每行不超过 17 字、原片烧录字幕区禁入（源 y ≤ 922）。
- **素材**：官方 WorkBuddy/HeyGen logo、Lucide 图标、Simple Icons、Mixkit BGM。字体和音效复用了项目库。全程没有用生成式 AI 画图。
- **代价**：全部手写、不可复用；渲染约 1 秒一帧；没走人工门禁；音频只做了数值测量，没有人耳听过。

## 4. 结论分级

### 4.1 已确认（亲眼看到或读到）
1. 旧版成片在 13.5s 画面底部和 8.5s 的圆形小窗里，**漏出原片烧录字幕**"你就能拍出这样的画面"，和新字幕叠在一起。
2. 旧版 `assets/workbuddy-logo.svg` 是仿画的，不是官方 logo。
3. 旧版收尾"专属数字人"文字被左边缘裁切。
4. 旧版 8.5s 的工作台卡片大面积留空，文案"核心实战工具 / 方木手把手带跑"口播里没有。
5. 第一步、第二步讲解时，人物手里的手机一直露在画面里。
6. 这期选用的组件：`circular-gallery`、`reflective-card`、自绘 `curiosity-card-reveal`、`kinetic-phrase`、`num-list`、`clean-heading`，中间还用了 `bento-grid`。讲步骤的段落是在人像上叠文字列表。
7. `sharedTransition` 的 `durSec` 上限是 1.4s（`packages/schema/src/timeline.ts`）。分镜里的 `targetRect` 是手写的百分比坐标。编译器会注入 `partnerRect`。
8. 同一张"一条 AI 爆款视频"卡片的 props（图片、标签、标题、副标题）在 seg-02 和 seg-03 各写了一遍。
9. Schema 的时间字段是段内秒数偏移（`startOffsetSec`、`durSec`、`cueLeadSec`），没有看到按词锚定的字段。

### 4.2 待验证假设（上一个对话没有读源码，需要先查）
| 假设 | 需要查什么 |
|---|---|
| A. 质量差距主要来自"从组件库挑模板填字"，而不是组件库能力不足 | 组件库里有 `io-pipeline`、`daw-waveform-editor`、`feedback-to-doc` 等过程类组件，没看过效果。要用 `ui-lib/preview.html` 或 `npm run catalog` / `inspect` 看真实能力，判断问题在"选择"还是在"组件" |
| B. 自检看的是规则和 snapshot，不是最终 MP4 | 读 `references/blind-review.md`，以及 `studio check`、`review-pack`、`motion-check` 的实现 |
| C. 烧录字幕漏出是流程漏洞，不是偶发 | 查 `probe-face`、站位几何里有没有"原片安全区"概念，以及为什么没拦住 |
| D. 转场只能对准整张卡片，不能进入另一个组件内部的子元素 | 读 `packages/runtime/slot-effects/shared-transition.js`、`core.js`、`storyboard-to-timeline.ts` |
| E. 规范文档太重、挤占设计注意力 | 上一个对话说"每轮带近 100KB"，**说重了**：剪辑技能是按需加载的，只必读 3 份。应按一次真实出片的实际读取量来衡量 |

### 4.3 上一个对话没有读过的文件
- `.agents/skills/talking-head-editor/references/` 全部 7 份细则。
- 本期的 `director-brief.md`、`timeline.json`。
- `packages/compiler`、`packages/runtime` 源码，以及 `ui-lib` 组件实现。
- `docs/slot-choreography-atlas.html`。
- 各 cli 工具的实现。

## 5. 用户的两个关切和当前回答

### 5.1 token 成本
认同"每期手写"不可扩展。候选方向是**一次性把能力做进引擎，每期只写简短配置**：
1. **能力进引擎**：新增可组合的"过程 UI 零件"（产品窗口、上传卡、进度条、音频驱动波形、数字滚动、光标），加上词级锚点。每期只写 JSON。
2. **现画额度封顶**：每期只给 3–5 个高光镜头自绘（`custom-components/`），其余用积木拼。
3. **程序先查，AI 后看**：文字越界（DOM 实测）、烧录字幕区、空画面、挡脸，由渲染时自动检测。AI 只看低分辨率总图，约每 30 秒一张；返修只复查改动的镜头。
4. **上下文节流**：精简必读文档；长视频按章节分给子代理。
5. **飞轮**：效果好的自绘镜头参数化后，经 `promote-component` 沉淀（需用户许可），越做越便宜。

以上 token 节省都是推断，**没有实测**。建议拿一条 3 分钟视频实跑来验证。

### 5.2 单镜内编排 vs 跨镜持久物件
- **现有机制是"接力"**：A 组件的卡片框飞到某个位置，B 组件在那里接住。擅长卡片之间的交接，比如停靠、翻页、放大推进，便宜也稳定，多数场景够用。
- **够不着的两类场景**：
  1. 元素进入另一个组件**内部**的某个位置，比如照片进入 HeyGen 窗口的照片位；
  2. **跨多镜、状态不断变化**的东西，比如贯穿全片的步骤导航、一路上涨的数字。
- **建议增量改造，不推翻现有机制**：
  1. 组件内部声明命名锚点，转场写 `targetAnchor: "heygen-window.photo"`，坐标由运行时实测，替代手写 `targetRect`；
  2. 顶层增加少量 `actors[]`，即不属于任何镜头的持久物件，在锚点之间移动、变化状态。
- 这只是方向，第 4.2 节的假设 D 没验证之前不要动手。

## 6. 候选改进清单（待新对话核实后重排）
| 档位 | 内容 | 是否动引擎 |
|---|---|---|
| P0 | 分镜每镜加"画面里发生什么变化"的字段，写不出动作就退回；高光镜默认自绘 | 否（剪辑技能和 Schema 小改） |
| P0 | 门禁 2 前对**最终渲染画面**抽帧拼图，按固定清单自检，清单全过才能进门禁 2 | 否或少量 |
| P0 | `project.json` 增加原片烧录字幕安全区，站位和小窗都不能越界 | 少量 |
| P1 | 词级锚点 `at: {word, edge}` | 是 |
| P1 | 组件命名锚点加 `actors[]` | 是 |
| P1 | 过程 UI 零件库 | 是（需用户许可写入 `ui-lib/`） |
| P1 | 品牌素材规则：只用官方 logo，每期生成 CREDITS，禁止仿画 | 否 |
| P2 | 能自动判断的规则从提示词迁到 `validate`；组件库瘦身 | 是 |

## 7. 建议新对话的开场步骤
1. 读本文，并查看 `handoff-assets/` 里的 5 张图。
2. 带着第 4.2 节的 5 个假设，按需读对应文件，逐条标注"成立 / 不成立 / 部分成立"。
3. 用 `npm run catalog` 和 `ui-lib/preview.html` 摸清组件库的真实能力，重点看过程类组件。
4. 基于核实结果，和用户确认改进优先级。用户关心的是 **token 成本**和**长视频（3 分钟以上）可行性**。
5. 用户明确要求后，再进入引擎开发模式。改完代码执行 `npm run typecheck && npm test && npm run validate:all`。

## 8. 必须遵守的项目约束（摘自 AGENTS.md）
- 日常出片模式下不读 `packages/`、`tests/`、`cli/` 源码。本次讨论属于诊断，读源码前先和用户确认进入开发模式。
- 自绘组件只写当期 `projects/<id>/custom-components/`；未经许可不写入 `ui-lib/`，也不执行 `promote-component`。
- `ui-lib/skin/` 和 `ui-lib/assets/` 只读；组件不准硬编码色值或字体。
- 禁止引入 Remotion、AGPL 依赖、商业字体；不准把 GSAP 引入 `package.json` 或默认产物。
- 8GB 内存机器，渲染一律 `--workers 1`。
