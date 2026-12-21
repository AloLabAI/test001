---
name: talking-head-editor
description: >-
  AI director and production SOP for editing talking-head (A-roll + B-roll) videos featuring a real speaker on camera.
  Use when the user provides a rough-cut talking-head A-roll video and an .srt subtitle file to plan storyboards,
  collect missing visual info/assets, author tokenized motion graphics using ui-lib or custom KF components,
  preview interactively in HyperFrames before rendering, and export the final MP4 on demand.
---

# AI 口播剪辑导演 Skill（A-roll + B-roll · 商业合规版）

本 Skill 严格执行 **4 阶段人机协同 SOP** 与 **2 道强制人工审核门禁**。
**核心铁律**：
- **当前边界**：默认直接接收用户已粗剪的 A-roll 与 `.srt`（绝不擅自重剪原片）；仅当用户未提供 `.srt` 或明确要求截取前 N 分钟时，才按阶段 1.2 执行可选自然气口截片与本地词级 Whisper ASR + 人工听校；**支持可选 Phase 2 声音闭环**（事件音效编排、数字替耳体检、离线混音与 BGM 自动闪避，详见 [声音编排与离线混音规范](./references/audio-design.md)）。
- **风格全局约束**：所有组件与自绘动效必须零硬编码风格，仅消费 `ui-lib/skin/tokens.css` 的 `--kf-*` 语义变量。
- **严禁越过门禁**：未经用户审核分镜表绝不制作动效；未经用户预览确认绝不执行最终 MP4 渲染。
- **组件库红线**：按需自绘组件只允许写入 `projects/<projectId>/custom-components/`；未经用户明确允许，严禁修改 `ui-lib/` 或执行 `promote-component`。

---

## 阶段 1：素材接入与探针（Ingest & Probe）

1. 向用户确认以下输入（缺省时询问）：
   - 粗剪口播原片路径（A-roll `.mp4` / `.mov`）
   - 对应 `.srt` 字幕文件路径
   - 目标画幅（默认按原片宽高比自动识别 `16:9` 或 `9:16`）与全局皮肤（`light` | `dark` | `tech-dark` | `creator-warm` | `tech-light` | `warm-cream` | `espresso-amber`，未另行指定时默认优先 `espresso-amber`）；可选确认字幕风格（`dark-pill` | `soft-paper` | `float-clean`，`warm-cream` 默认 `soft-paper`，`espresso-amber` 默认 `dark-pill`）与可选频道吉祥物/头像贴纸（`mascotAsset`）
   - 项目短英文/数字 ID（`projectId`，小写字母或数字开头 slug，例如 `ep01-ai-workflow` 或 `20261219001`）
2. **可选前置（仅当用户未提供 `.srt` 或要求仅截取前 N 分钟时）**：
   - **自然气口截片**：用 `ffmpeg` / 音频 RMS 能量定位目标时长附近完整句尾或章节静音气口精确裁切（末尾加 `0.35s` 音频淡出），严禁硬截在半句中。
   - **本地词级 ASR + 人工听校**：在 Intel macOS 上使用 `uvx --python 3.11 --with "numpy<2" --with "numba==0.60.0" --with "llvmlite==0.43.0" --from openai-whisper whisper <audio.wav> --model base --language zh --word_timestamps True --output_format json` 提取词级时间戳，并**必须配合音频直接听校**修补 Whisper 漏句与中文同音词，按横屏单行 ≤ 19 字切分生成 `.srt`。
3. 运行初始化脚本探测视频、体检帧率/人脸安全区并解析 `.srt`：
   ```bash
   npm run init -- <projectId> --video <a-roll路径> --srt <srt路径> --theme <主题>
   ```
   产出：`projects/<projectId>/project.json`、`projects/<projectId>/transcript.json` 与首帧校准图 `projects/<projectId>/snapshots/probe-focus.png`（若设置了环境变量 `STUDIO_PROJECTS_DIR`，则所有工程文件与缓存均读写于 `$STUDIO_PROJECTS_DIR/<projectId>/`；视频素材接入与编译默认优先使用 APFS CoW 零拷贝克隆以节省硬盘）。初始化自动执行 **VFR 变帧率检测 + 周期性重复帧签名检测 + macOS Vision 多帧人脸探针 + 声学韵律探针**（自动写入 `speakerFocus`、`faceSafeZone` 与 `transcript.json.prosody` 的重音峰值/停顿呼吸点/语速分布）。
4. **G0 领域定调与构图/字幕核查（必做）**：
   - 若用户未指定皮肤，先按全稿主题与口吻从下表推导 **G0 风格档**，写入 `project.json` / `storyboard.json` 顶部 `directorNotes`：
     | 题材领域 | 推荐皮肤 (`themeId`) | 推荐字幕 (`subtitleStyle`) | 视觉与装饰气质 |
     | :--- | :--- | :--- | :--- |
     | AI 工具 / 深度评测 / 效率教程 | `tech-light` 或 `warm-cream` | `soft-paper` / `float-clean` | 冷白/奶油纸感、白卡微阴影、`stageChrome` 章节栏、禁用多余赛博网格 |
     | 编程 / 系统架构 / 硬核科技 | `tech-dark` 或 `dark` | `dark-pill` | 深底高对比、等宽终端/Diff、克制细坐标线 |
     | 商业 / 财经 / 知识干货 | `light` 或 `creator-warm` | `soft-paper` / `dark-pill` | 杂志感、数据图表与实证截图优先、单强调色 |
     | 生活 / 个人成长 / 观点叙事 | `espresso-amber`（频道默认）或 `warm-cream` | `dark-pill` / `soft-paper` | 胶片夜灯暖咖、柔和暗调氛围、关闭点阵网格、严格单强调色克制（仅关键数字/激活标签/单处字幕重点词） |
   - 若 macOS Vision 未自动检出人脸或需要二次确认，读取 `projects/<projectId>/snapshots/probe-focus.png` 实测并校准 `project.json` 的 `speakerFocus: { x, y }`（严禁盲目保留默认 `{ x: 0.5, y: 0.35 }`）。人物明显偏右（`x >= 0.56`）或偏左（`x <= 0.44`）时，精准的 `speakerFocus` 与 `faceSafeZone` 直接决定圆形画中画居中、分屏防裁切以及侧边负空间叠层（`overlay-left` / `overlay-right`）防撞脸。
   - 检查 `probe_project.mjs` 输出的 VFR/重复帧告警及原片与 `.srt` 时长偏差提示；发现 VFR 或 25→30fps 重复帧时，先提示用户按告警命令转 CFR 再剪辑。

---

## 阶段 2：AI 导演分镜策划（Directorial Storyboard）

按**渐进式披露**原则依次读取：
1. 读取 `projects/<projectId>/transcript.json` 与 `projects/<projectId>/project.json`。
2. 读取组件库薄索引：[ui-lib/INDEX.md](../../../../ui-lib/INDEX.md)（**仅先读薄索引**，选中具体组件后再打开对应 `ui-lib/components/<name>.js` 末尾读 `doc` 与 `demo`）。可先运行需求侧语义推荐器，自动结合 `.srt` 语义、邻镜轮换与 `channel-profile.json` 跨期冷却生成组件候选清单（避免漏选 `lower-third` / `cta-endcard` / 数据卡，也避免连续多期重复同一开场组件）：
   ```bash
   npm run suggest -- <projectId>
   ```
   产出：`projects/<projectId>/component-candidates.md`。成片定稿后可运行 `npm run channel-sync -- <projectId>` 同步入频道导演记忆。
3. 严格遵守以下 4 份全局规范：
   - [人物站位与安全区规范](./references/speaker-staging.md)
   - [运镜节奏与转场白名单](./references/camera-and-transitions.md)
   - [字幕排版与防遮挡规则](./references/subtitle-rules.md)
   - [组件 3 级选取与动效合理性守则](./references/component-selection-policy.md)
4. 编写 `projects/<projectId>/storyboard.json`（严格满足 `packages/schema/src/storyboard.ts`，`approvedByUser: false`），确保每个片段都明确填写：
   - `visualSubject`（画面主体）
   - `speakerLayout` + `layoutRationale`（人物站位及选取理由）
   - `cameraMove` + `transitionIn`（符合全局白名单；站位变化优先 `reframe-slide`，全屏片头切真人必用 `chapter-wipe`）
   - `bRoll.mode` / `componentId` / `props` + `motionRationale`（动效选取及合理性说明），并按需精确填写：
     - `bRoll.slotPlacement`（`primary` / `overlay-left` / `overlay-right` / `overlay-bottom` / `overlay-top` / `behind-speaker` / `fullscreen`；全屏口播叠层优先利用人物另一侧负空间并自动触发单侧柔暗 `Scrim`，绝不压在人物头顶；配置了 `project.aRollMattePath` 人物前景抠像通道时可用 `behind-speaker` 放人物背后 2.5D 巨字）
     - `bRoll.overlays[]`（可组合多叠层：支持在主槽 `media-frame` 或标准组件上同时声明式挂载 1–2 个轻叠层，如延迟浮出的结论角标或底部人名条，无需手写定制件）
     - `bRoll.enterEffect` / `bRoll.exitEffect`（使用物理方向出入场，禁止通用廉价 `fade`；真人全屏切入新白板章节自动优先 `page-peel` 斜向翻页，连续 `pip-canvas` 白板间优先 `carousel-left` / `carousel-right` / `carousel-up` / `carousel-down` 无缝整页推页，片尾总结穿镜至评论 CTA 可用 `rack-focus`）
     - `bRoll.durSec`（紧贴片段总跨度，动画播完后静止留白 ≤ `0.5s`）；可配 `snapToBeat: true` 自动吸附 `transcript.prosody.emphasisPeaks` 重音峰值
     - **跨段持久化世界舞台**：对需要横跨多镜连续演进的大场景（如无限画布巡游），在首镜设 `bRoll.sceneId`（及可选 `spanToSegmentId` / `sceneState` / `sceneCamera`），后续镜设 `bRoll.mode: "continue"` + `sceneRef` + 新的 `sceneState` / `sceneCamera`，DOM 绝不销毁重启，由编译器自动汇总为 `sceneCues[]` 并在切换点派生轻量音效（旧版 `spanEndSec` + `mode: "none"` 仍兼容）
     - `bRoll.beats`（当使用多阶段状态机 Macro-Scene 时，显式列出各状态跃迁的 `{ atSec, label }` 供门禁 1 审阅与音效联动）
   - `chapter` / `subTabs` / 顶层 `stageChrome`（中长深度评测片推荐开启 `stageChrome` 显示顶部章节导航，并在横评多对象段配置 `subTabs` 胶囊切换）
   - `requiredUserInputs`（凡涉及需要用户提供的截图/品牌 Logo/频道吉祥物/具体数字/头衔/出处，必须在此声明并给出跳过时的默认降级方案）
   - `subtitleEmphasisWords`（0–2 个需高亮的关键词）
5. 运行校验（含 Zod Schema + 镜尾 ≥0.5s 保护带 + 站位/呈现组件轮换闸 + 人脸安全区碰撞 + 语义覆盖检查）与分镜审阅表生成脚本：
   ```bash
   npm run studio -- validate <projectId>
   npm run storyboard-md -- <projectId>
   ```
   产出：`projects/<projectId>/storyboard.md`。

---

## 🛑 门禁 1：用户审核分镜与补充信息（Mandatory Pause）

- 将 `projects/<projectId>/storyboard.md` 呈现给用户，重点高亮：
  1. **待用户补充的信息与素材清单**（请用户直接提供图片路径、确认数据或选择跳过用默认方案）；
  2. **逐镜头分镜表与 AI 导演建议**。
- **在此必须停止等待用户回复**。若用户提出调整，修改 `storyboard.json` 并重新运行 `storyboard-md` 复核；只有收到用户明确批准后，才可将 `approvedByUser` 置为 `true` 并进入阶段 3。

---

## 阶段 3：动效制作、AI 自绘与编译质检

1. 将用户提供的补充图片/素材复制到 `projects/<projectId>/assets/`（若原文件名含中文/空格，直接重命名或仅存一份短 ASCII 文件名如 `viral-tweet.png` 供模板引用，以规避 URL 编码隐患并避免在 `assets/` 中保留重复副本），并将确认后的文案/路径回填进 `storyboard.json`。
   - **网页证据优先自动抓 2× 长图 + DOM 实测坐标**（避免肉眼目测坐标偏差，并自动清场懒加载与 `fixed/sticky` 粘性头）：
     ```bash
     npm run capture-page -- <projectId> --url <目标网址> --slug <短英文名> --selectors "<CSS选择器1>,<CSS选择器2>"
     ```
     产出 `assets/pages/<slug>/page.png`（2× DPR 全页长图）与 `targets.json`（含直接可填进 `media-frame.stops` / `scrollTour` 的百分比坐标 `{ x, y, w, h }`），并自动记账至 `sources.md`。
   - 仅当素材为用户静态本地图片且无原网页时，再使用 `ffmpeg -y -i <图片> -vf "drawgrid=w=iw/10:h=ih/10:t=2:c=yellow@0.6" projects/<projectId>/snapshots/grid-cal.png` 网格校准图读数。
   - **长片（≥8 镜）首镜样板先确认（推荐快车道）**：对于中长片或首次试水的频道风格，建议先编写首镜/样板段并编译预览/抽帧给用户确认皮肤、字幕、字号与密度基线，获批后再按同一基线展开制作其余镜头，避免整片返工。
2. 若分镜中存在 `bRoll.mode: "custom"` 的自绘动效需求：
   - 先阅读 [AI 自绘组件契约](./references/custom-component-contract.md)；
   - **仅在当期项目** `projects/<projectId>/custom-components/<name>.{css,js}` 中按需编写符合 `KF.define` 与 `--kf-*` Token 约束的纯确定性组件（严禁裸色值、严禁 GSAP 私有插件、严禁定时器/CSS 动画；**严禁写入或修改 `ui-lib/`**）。
3. 编译为自包含的 HyperFrames 工程（**默认使用 100% MIT `MiniTimeline` 引擎，不直接渲染 MP4**）：
   ```bash
   npm run validate:all
   npm run compile -- <projectId>
   ```
4. 执行 HyperFrames 自动质检、关键帧视觉自检与**双盲终检**（**必须同时覆盖「镜头中段节拍帧」与「转场中段帧」**）：
   ```bash
   npm run studio -- check <projectId>
   npm run studio -- snapshot <projectId> --at 1.5,3.1,7.8,12.5,17.65,21.5
   npm run review-pack -- <projectId> --from-snapshots
   ```
   除常规镜头中段外，务必抽查：`curtain-up` 揭幕后 `+0.15s~+0.25s`、`reframe-slide` / `push-from-*` 推入中段、`side-feather-*` 羽化边缘、`pip-corner` 展开回全屏中段、以及 `spanEndSec` 跨镜衔接点。逐帧核对以下 **6 项视觉质检清单**：
   1. **字幕高度零跳动**：16:9 横屏全片所有分镜的字幕底边距绝对一致（`6.5%`）且无组件遮挡；
   2. **转场无穿帮**：幕布揭开与分屏推入过程无 `z-index` 抢层、无网格未淡完撞上人物淡入的双重叠化；
   3. **负空间落位干净**：全屏叠层位于人物另一侧留白区，不遮挡头顶与脸部；
   4. **画中画特写居中**：`pip-corner` 圆形头像聚焦人物头肩特写，杂乱背景已裁切干净；
   5. **容器通透融入**：子槽位组件外框透明，无多余黑框或径向渐变底盒与点阵网格冲突；
   6. **元素完整且无死等**：无 `ctx.el` 重复前缀导致的样式丢失，无动画提前播完后长段静止死等。
   中长片或重要成品在进入门禁 2 前，按 [独立双盲终检规范](./references/blind-review.md) 将 `snapshots/review/` 交给全新干净上下文子代理做 A/B 双向对比与遮字 PPT 测试；发现任何问题修正后重新编译复查。

---

## 🛑 门禁 2：合成前交互预览（绝不直接渲染）

1. 启动 HyperFrames 实时交互预览（内含仅预览态可见的一键换肤与平台安全区参考线开关）：
   ```bash
   npm run preview -- <projectId>
   ```
2. 告知用户预览地址，等待用户在浏览器拖动时间轴审阅：
   - 用户可在预览页实时切换 7 套全局皮肤（`light` / `dark` / `tech-dark` / `creator-warm` / `tech-light` / `warm-cream` / `espresso-amber`）并检查平台安全区。
   - 如用户要求局部微调（改文案、换组件、改站位、换皮肤），修改 `storyboard.json` 或 `timeline.json` 后重新 `compile`，浏览器即时生效。
   - **未获用户明确指示“渲染 / 导出视频”前，严禁运行 `render`！**

---

## 阶段 4：按需最终渲染与组件沉淀

1. 仅当用户明确同意导出最终视频时执行：
   ```bash
   # 若分镜配置了 audio 音效/BGM，导出前先跑一次数字替耳体检确保零红灯：
   npm run audio-audit -- <projectId>
   npm run render -- <projectId> --workers 1
   # 若含音效/BGM，导出后追加一次母带后残差可听度复检：
   npm run audio-audit -- <projectId> --post-mix
   npm run motion-check -- <projectId>
   ```
   输出路径：`projects/<projectId>/output/<projectId>.mp4`（8GB 内存设备推荐 `--workers 1` 保证稳定不爆内存）；若分镜含音效/BGM 配置，`render` 会在导出画面后自动执行离线混音（**2-pass 线性 `-14 LUFS` 母带**，保护短促 SFX 瞬态不被动态压缩 + BGM 说话闪避，可用 `--no-audio-mix` 跳过），完成后运行 `audio-audit --post-mix` 与 `motion-check` 自动复核音效可听度及人像无定格卡帧。
2. **组件沉淀（仅在用户主动明确许可时执行，默认绝不自动修改 `ui-lib/`）**：如用户明确指示将某个自绘组件沉淀进官方组件库，才可运行：
   ```bash
   npm run promote-component -- <projectId> <componentName> "<何时用的一句话索引>"
   ```
3. 出片归档后可按需清理可再生缓存（仅删除 `dist-hf/` 与 `snapshots/`，严格保留 `assets/`、`output/`、`custom-components/` 及全部 `.json`/`.md`/`.srt` 工程稿）：
   ```bash
   npm run clean -- <projectId>
   # 或清理全部项目缓存
   npm run clean -- --all
   ```
