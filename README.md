# AI Talking-Head Studio (`ai-talking-head-studio`)

商业化合规（全 Apache 2.0 / MIT / SIL OFL 1.1）的 **AI 口播剪辑 Skill + 动效编译与预览工作台**，专为 **真人出镜 A-roll + B-roll 口播视频** 打造。

## 核心目录

- `ui-lib/`：零入侵迁入并扩展至 61 个离线组件（含 `sample` 验证桩）的 `koubo-ui-lib`，保持零构建、可双击 `ui-lib/preview.html` 离线单测
- `.agents/skills/talking-head-editor/`：Antigravity 口播剪辑导演 Skill（4 阶段 SOP + 2 道强制人工门禁 + 全局站位/运镜/字幕/组件规范 + 4 个执行脚本）
- `packages/schema/`：Timeline IR、Storyboard 与 16:9 / 9:16 站位几何 Zod 契约
- `packages/runtime/kf-timeline.js`：纯 MIT 确定性时间轴运行时（零修改驱动所有 `ui-lib` 组件，默认零 GSAP 依赖）
- `packages/themes/extra-themes.css`：基于 `--kf-*` 扩展的 6 套全局皮肤包（`light` / `dark` / `tech-dark` / `creator-warm` / `tech-light` / `warm-cream`）与全局字幕变量
- `packages/compiler/`：Timeline IR → HyperFrames 编译器（单源 A-roll 连续挂载、字幕清洗断行与防遮挡、`media-frame`、仅预览态换肤与安全区辅助线）
- `cli/studio.mjs`：统一命令行入口

## 快速上手（用你的真实口播原片 + `.srt`）

```bash
# 1. 初始化项目（自动探测 16:9 / 9:16 并解析 .srt）
npm run init -- ep01 --video /path/to/a-roll.mp4 --srt /path/to/subtitles.srt --theme light

# 2. 让 AI 使用 talking-head-editor Skill 生成 storyboard.json 并输出审阅表
npm run storyboard-md -- ep01
# -> 审阅 projects/ep01/storyboard.md（含画面主体、站位理由与待补充信息清单），确认后将 approvedByUser 设为 true

# 3. 编译为 HyperFrames 工程（不直接渲染 MP4）
npm run validate:all
npm run compile -- ep01

# 4. 启动浏览器交互预览（可实时切换 6 套皮肤 & 开关平台安全区线）
npm run preview -- ep01

# 5. 预览确认满意后，按需导出最终 MP4
npm run render -- ep01 --workers 1
```

## 常用校验、清理与沉淀命令

```bash
npm run typecheck      # TypeScript 严格类型检查
npm test               # 单元测试 + MIT 时间轴驱动全部组件正跳/倒拖确定性测试
npm run validate:all   # Zod Schema + token-lint + component-lint + 镜尾/轮换/人脸闸 + maxPush + 商用 license-guard
npm run probe-face -- ep01                     # 运行本机人脸安全区探针并自动回写 speakerFocus / faceSafeZone
npm run suggest -- ep01                        # 按口播语义 + 前2镜轮换扣分生成组件候选表
npm run capture-page -- ep01 --url <url> --slug <name> --selectors "<sel>" # 2×网页长图 + DOM实测百分比坐标
npm run review-pack -- ep01 --from-snapshots  # 生成 A/B 双向盲审对比条带 + 遮字 PPT 总图 + 手机小屏图
npm run motion-check -- ep01                  # 像素差分自动检测人物画面是否定格卡帧
npm run sfx-init-starter                      # 生成零版权 MIT 程序化入门音效库（18 类×4 变体）
npm run sfx-build -- --src /path/to/sfx       # 将 Kenney CC0 / Mixkit 音效统一响度、测峰并入库
npm run audio-audit -- ep01 [--post-mix]      # 数字替耳审计并生成 sfx-timeline.svg（可选 --post-mix 母带后残差复检）
npm run audio-mix -- ep01 --bgm /path/bgm.mp3 # 离线混音（人声+音效+BGM 闪避+2-pass 线性 -14 LUFS 母带）
npm run clean -- ep01  # 仅清理指定项目的 dist-hf/ 与 snapshots/ 缓存并显示释放空间
npm run clean -- --all # 一键清理全部项目的可再生缓存（严禁删除 assets/、output/、custom-components/ 及工程稿）
npm run promote-component -- <projectId> <compName> "<何时用的一句话索引>"
```

## 磁盘优化与外置视频库（`STUDIO_PROJECTS_DIR`）

- **零拷贝克隆（APFS CoW）**：初始化素材接入与编译打包优先调用 `COPYFILE_FICLONE`（macOS APFS 零拷贝写时复制），避免大体积口播视频重复占用双倍硬盘；跨盘或非 CoW 文件系统自动回退普通复制。
- **一键清缓存**：`npm run clean -- <projectId>` 或 `npm run clean -- --all` 仅删除可重新编译生成的 `dist-hf/` 与 `snapshots/` 目录，完整保留原片素材 `assets/`、成品 `output/`、自绘组件 `custom-components/` 及所有 `.json` / `.md` / `.srt` 工程文件。
- **外置项目目录（可选）**：如希望将大体积视频工程存放在仓库外部（例如外接 SSD），可设置环境变量 `STUDIO_PROJECTS_DIR`（默认指向 `<repo>/projects`）：

```bash
# 示例：将全部项目读写与校验重定向至外置 SSD
export STUDIO_PROJECTS_DIR="/Volumes/MySSD/talking-head-projects"
npm run init -- ep02 --video /Volumes/MySSD/raw/ep02.mp4 --srt /Volumes/MySSD/raw/ep02.srt
npm run compile -- ep02
npm run clean -- ep02
```
