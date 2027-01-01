# AI Talking-Head Studio (`ai-talking-head-studio`)

商业化合规（全 Apache 2.0 / MIT / SIL OFL 1.1）的 **AI 口播剪辑 Skill + 动效编译与预览工作台**，专为 **真人出镜 A-roll + B-roll 口播视频** 打造。

## 核心目录

- `ui-lib/`：零入侵迁入并扩展至 91 个离线组件（含 4 个一级 `media-*` 实拍素材组件、9 个可插图混血组件 + `sample` 验证桩），保持零构建、可双击 `ui-lib/preview.html` 离线单测
- `.agents/skills/talking-head-editor/`：Antigravity 口播剪辑导演 Skill（可选阶段 0 粗剪前置 + 4 阶段精剪 SOP + 3 道人工门禁 + 全局站位/运镜/字幕/组件规范，纯提示词文档层）
- `.agents/skills/rough-cut-director/`：独立前置粗剪 Skill 入口（可单独粗剪出片，也可一键直通精剪阶段 1）
- `packages/schema/`：Timeline IR、Storyboard 与 16:9 / 9:16 站位几何 Zod 契约
- `packages/runtime/kf-timeline.js`：纯 MIT 确定性时间轴运行时（零修改驱动所有 `ui-lib` 组件，默认零 GSAP 依赖）
- `packages/themes/extra-themes.css`：基于 `--kf-*` 扩展的 10 套全局皮肤包（默认 `matte-charcoal` 阳极炭黑 / `smoked-ember` 烟熏暖光 / `espresso-amber` / `studio-obsidian` / `warm-cream` / `tech-light` / `tech-dark` / `creator-warm` / `light` / `dark`）与全局字幕变量
- `packages/compiler/`：Timeline IR → HyperFrames 编译器 + 4 通道分段分层混合渲染器 + 阶段 0 粗剪引擎（含 `scripts/whisper_transcribe.py`）
- `cli/studio.mjs` & `cli/tools/`：统一命令行入口与初始化/分镜审阅/全局校验/组件沉淀工具

## 快速上手

### 路径 A：从原始未粗剪原片起步（可选前置阶段 0 → 一键直通阶段 1）

```bash
# 0.1 原片体检 + 可选增强人声互相关对齐 + 词级转写缓存 + 12KB takes-packed.md
npm run rough-cut -- prepare ep01 --video /path/to/raw.mp4 [--enhanced-audio /path/to/enhanced.mp3] [--script /path/to/script.md]

# 0.2 AI 导演对照逐字稿与 takes-packed.md 编写 rough-cut/cut-plan.json 后，跑声学三件套与接缝扫雷
npm run rough-cut -- check ep01 --seam-asr
npm run rough-cut -- snap ep01

# 0.3 秒级出纯音频预览 + 2 分钟分块 ed_*.mp3 + 离线交互听审页 review.html（🛑 门禁 0）
npm run rough-cut -- preview-audio ep01
# -> 用户听审反馈任意时刻可反查：npm run rough-cut -- map ep01 04:12

# 0.4 确认批准（approvedByUser: true）后分段缓存秒拼出片，并一键直通阶段 1
npm run rough-cut -- render ep01
npm run init -- ep01 --from-rough-cut --theme matte-charcoal
```

### 路径 B：已有粗剪成片 + `.srt`（直接进入阶段 1）

```bash
# 1. 初始化项目（自动探测 16:9 / 9:16 并解析 .srt）
npm run init -- ep01 --video /path/to/a-roll.mp4 --srt /path/to/subtitles.srt --theme matte-charcoal

# 2. 让 AI 使用 talking-head-editor Skill 生成 storyboard.json 并输出审阅表
npm run storyboard-md -- ep01
# -> 审阅 projects/ep01/storyboard.md（含画面主体、站位理由与待补充信息清单），确认后将 approvedByUser 设为 true

# 3. 编译为 HyperFrames 工程（不直接渲染 MP4）
npm run validate:all
npm run compile -- ep01

# 4. 启动浏览器交互预览（可实时切换 10 套皮肤 & 开关平台安全区线）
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
npm run compile -- ep01          # 自动生成缓存精灵图代理（含主 A-roll），可用 --no-proxies 跳过
npm run preview -- ep01          # 浏览器默认走零解码切帧预览（右上角可一键切原片）
npm run render -- ep01 --workers 1                 # 默认智能反切高清原片（8GB 内存稳过）
npm run render -- ep01 --workers 1 --full-conform  # 可选：全部视频墙格均反切高清原片
npm run clean -- ep01  # 仅清理指定项目的 dist-hf/、snapshots/、.proxy-cache/、.rough-cut-cache/ 缓存并显示释放空间
npm run clean -- --all # 一键清理全部项目的可再生缓存（严禁删除 assets/、output/、custom-components/、rough-cut 工程真相源）
npm run promote-component -- <projectId> <compName> "<何时用的一句话索引>"
```

## 磁盘优化与外置视频库（`STUDIO_PROJECTS_DIR`）

- **零拷贝克隆（APFS CoW）**：初始化素材接入与编译打包优先调用 `COPYFILE_FICLONE`（macOS APFS 零拷贝写时复制），避免大体积口播视频重复占用双倍硬盘；跨盘或非 CoW 文件系统自动回退普通复制。
- **一键清缓存**：`npm run clean -- <projectId>` 或 `npm run clean -- --all` 仅删除可重新编译生成的 `dist-hf/`、`snapshots/` 与 `.proxy-cache/` 目录，完整保留原片素材 `assets/`、成品 `output/`、自绘组件 `custom-components/` 及所有 `.json` / `.md` / `.srt` 工程文件。
- **外置项目目录（可选）**：如希望将大体积视频工程存放在仓库外部（例如外接 SSD），可设置环境变量 `STUDIO_PROJECTS_DIR`（默认指向 `<repo>/projects`）：

```bash
# 示例：将全部项目读写与校验重定向至外置 SSD
export STUDIO_PROJECTS_DIR="/Volumes/MySSD/talking-head-projects"
npm run init -- ep02 --video /Volumes/MySSD/raw/ep02.mp4 --srt /Volumes/MySSD/raw/ep02.srt
npm run compile -- ep02
npm run clean -- ep02
```
