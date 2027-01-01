# 阶段 0：AI 口播粗剪前置工作流规范（Stage 0 & Gate 0）

本规范由 `ai-talking-head-studio` 以 100% 商用合规（MIT TypeScript + FFmpeg）工程化沉淀，面向**未经粗剪的真人出镜口播原片**（含 4K / 外部增强人声 / 可选逐字稿），负责在进入阶段 1（`init`）前完成去口误、去重说卡顿、分层气口控制、音频先行听审与字级无损字幕重建，并将粗剪跳切图谱与重映射词级时间戳无缝交接给下游精剪流程。

> **何时启用 / 何时跳过**：
> - **启用阶段 0**：用户提供的是**原始未粗剪口播素材**（含口误、重说、卡顿、长静音，或缺少 `.srt` 字幕）；
> - **直接跳过阶段 0**：用户已提供粗剪好的 `a-roll.mp4` 与 `.srt` → 直接进入阶段 1 `npm run init`。

---

## 一、核心铁律：大模型亲自把关决策，工具只做纯机械提取与执行

> **硬性禁令：严禁用脚本自动识别口误/重说、自动决定删留区间、静默挪动切点或自动校对字幕。**

- **命令行工具（`npm run rough-cut`）只做两类纯机械工作**：
  1. 提取音频、互相关对齐增强人声、缓存词级转写（注入 `terms.ts` 专名提示词）、折叠 12KB 短语视图 `takes-packed.md`、运行中文声学三件套体检并打印只读建议；
  2. 严格按大模型与用户共同确认后的 `rough-cut/cut-plan.json` 调用样本级音频拼接与分段哈希缓存视频秒拼。
- **大模型与用户负责**：对照逐字稿与音频做所有删留决策、边界审核、听审纯音频预览并核对字幕错字。
- **黄金准则：先出纯音频预览（秒级），从 00:00 听到结尾确认通过，再渲染视频成片**。
  - 若当前模型无法直接听音频：依靠 `takes-packed.md` + 声学体检报告 + 接缝 1.5s 二次转写扫雷做判断，**纯音频预览（`review.html` / `ed_*.mp3`）必须交由用户亲自听审后才可批准门禁 0**。

---

## 二、中文口误判断规则与 5 档分层气口

### 1. 中文口误识别（核心：**删前保后**，保留最后一遍完整重录）

- **整句删**：
  - 相邻两句开头 ≥5 字相同（重说）→ 删前留后，绝不拼“第一遍前半句 + 第二遍后半句”；
  - 连续三句以上表达同一意思 → 仅留最完整一遍；
  - 「完整句 + 残句 + 完整句」且语义相近 → 删前两句；
  - 话说一半烂尾、明显卡壳 → 整段删；
  - 同一词连说两三遍（「那个那个」「就是就是」）→ 算卡顿删；**列举、英文词组与固定搭配（「一个一个地」）不删**；
  - 整句只有纯语气词（嗯、啊、呃、哦）或无意义应答 → 删。
- **局部删（句子保留，仅剪杂词）**：
  - 句首过渡词（然后、那么、好、对、那、呢）→ 后接完整意思时可删；
  - 句中填充词（其实、就是、那个、这个、大概）→ **仅当与前后字存在静音空隙时可删；粘连在一起的宁留勿硬切**；
  - 冗余口播引导（大家可以看到、你看、我可以告诉你）→ 可按节奏删；
  - 前半句说错后半句纠正 → 删前半句；句尾拖音（对、呢、啊、哦）→ 可删。
- **「然后」语境区分**：纯起头/并列口癖连用 → 删；表达真实「先 A 后 B」先后顺序或因果 → 留。
- **绝对不要做**：
  - 绝不因 ASR 识别错字就删句（错字写入 `textOverrides` 或字幕环节修）；
  - 绝不删**强调式重复**（「真的、真的很好用」「绝对、绝对不行」）；拿不准的列进差异清单让用户拍板；
  - 绝不为追求“紧凑”乱压正常呼吸停顿。

### 2. 5 档分层气口策略（区分 NG 卡壳 vs 纯停顿）

- **伴随口误 / 重说 / 改口 / 半句卡住的停顿（无论多短，哪怕 0.2s）**：属 NG 废稿，**全部剪干净**，确保衔接自然。
- **纯停顿（没说错、语义连贯）按位置与时长处理**：

| 停顿位置 | 时长 | 处理策略 |
| :--- | :--- | :--- |
| 句中 / 句间（正常换气） | `< 0.8s` | **全部保留原样，一刀不切** |
| 句中 / 句间（灰色地带） | `0.8–2.0s` | **大模型结合语境/音频逐处判断**：情绪递进、反问悬念、金句蓄力 → 保留；平淡陈述空拍/看提词器 → 压至 `0.35–0.45s` |
| 句中 / 句间（明显死寂） | `≥ 2.0s` | 确认非刻意蓄力后压至 `0.40s` |
| 换段 / 换章节 | `< 0.70s` | 保留原样 |
| 换段 / 换章节 | `≥ 0.70s` | 压至 `0.35–0.50s`（推荐 `0.42s`，两侧各留 `0.21s`） |

- **片尾留白**：最后一句收完多留 **`0.50s`** 防戛然而止。
- **防爆音淡变**：仅在真正不连续的切点接缝施加 `20ms`（可配 `15–30ms`）音频淡入淡出，连续播放处不动。

---

## 三、两种审稿模式

1. **有定稿逐字稿（主力模式，`--script <script.md>`）**：
   - 不生成全文删除线审稿单；大模型直接对照逐字稿与 `rough-cut/takes-packed.md` 判废稿与重录，编写 `rough-cut/cut-plan.json`；
   - 若实拍存在少数**脱稿改说 / 漏念半句**，主动写入 `scriptDiffs`（精简 3–5 条）在门禁 0 请用户确认。
2. **无原稿即兴拍（备用模式，不传 `--script`）**：
   - `rough-cut prepare` 自动生成带时间戳的 Markdown 删除线审稿单 `rough-cut/review-script.md`（并标出 `[?待确认专名]`）；
   - 大模型或用户在审稿单上用 `~~删除线~~` 标废句、直接改字修字幕（不动原声），再运行 `npm run rough-cut -- sync-review <id>` 回写 `cut-plan.json`。

---

## 四、7 大翻车点防线（已全部固化进 `npm run rough-cut` 引擎）

1. **防切尾字（中文声学三件套）**：`rough-cut check` / `snap` 自动执行：① 95 分位能量归一化至 `0.17`（仅算切点不改成片音量）；② `250–3500Hz` 带通 + 纯 TS FFT 频谱平坦度 `< 0.22` 浊音判定（过滤吸气/咂嘴/蹭麦）；③ 中文轻声与清辅音尾字（「的、了、来、子」及 `x/sh/q/s/t/c/k` 尾字）保护 + 入点单向回溯（绝不往后越过字头）；④ 硬检 `ke < prev_word.end + 0.03` 与边界能量 `> -24 dB`。
2. **防剪碎重说**：硬检 `< 1.0s` 极短保留段碎片。
3. **防句中重说漏检**：自动扫描 `whisper-words.json` 中 `duration ≥ 0.65s` 异常拉长词，并支持 `rough-cut check <id> --seam-asr` 将每个接缝前后 `1.5s` 拼 3 秒单独二次转写扫雷（先经 `terms.ts` 归一化再比对多字/缺字）。
4. **防字幕漏整句与残废词**：`rough-cut render` 严格按**字级**数学重映射 `editedStart = word.start - seg.srcStart + seg.editedStart` 重建 `edited-words.json`、`edited-subtitles.srt` 与 `original-subtitles.srt`（复用 `Intl.Segmenter` 词边界断行与 `terms.ts` 词典，**绝不对粗剪成片二次转写**）。
5. **防按序号改切点错位**：每段带稳定 ID（`rc-01`）与起止文本锚点（`anchorStartText` / `anchorEndText`）；`snap --apply` 按时间戳容差（`<1.5s`）与锚点校验更新，绝不盲覆。
6. **防 Token 浪费与重复转写**：按原片指纹缓存 `whisper-words.json`，并以 12KB `takes-packed.md` 供大模型阅读。
7. **防 4K 返修慢与拼接音画漂移**：前置 VFR/重复帧体检（支持 `--fix-vfr`）；视频按段哈希缓存至 `.rough-cut-cache/segs/`（统一 `libx264 -crf 18 -preset veryfast -pix_fmt yuv420p -video_track_timescale 90000`，可选 `--hw` 硬件加速）无损 `-c:v copy` 秒拼；音频禁用 `aselect` 与分段 copy，改用 **48kHz 立体声逐采样单遍拼接 + `aac 256k` 封装**，最后自动跑 `ebur128` 实测响度。

---

## 五、标准执行命令与门禁 0 交接清单

```bash
# 0.1 素材体检 + 可选增强人声三点互相关对齐 + 词级转写缓存 + 12KB takes-packed.md
npm run rough-cut -- prepare <projectId> --video <raw.mp4> [--enhanced-audio <voice-enhanced.mp3>] [--script <script.md>] [--words-json <words.json>] [--model large-v3-turbo]

# 0.2 大模型阅读 takes-packed.md（及逐字稿）编写 rough-cut/cut-plan.json（approvedByUser: false）
#     若为无稿即兴拍，编辑 rough-cut/review-script.md 后执行：
npm run rough-cut -- sync-review <projectId>

# 0.3 中文声学三件套边界体检 + 可选接缝 1.5s 单独转写扫雷 + 查看只读建议切点
npm run rough-cut -- check <projectId> [--seam-asr]
npm run rough-cut -- snap <projectId>          # 只打印对比，确认后可加 --apply

# 0.4 秒级生成纯音频预览（48kHz 样本级拼接 + 2 分钟分块 ed_*.mp3 + 交互听审页 review.html）
npm run rough-cut -- preview-audio <projectId>
```

### 🛑 门禁 0（Mandatory Pause）
- 向用户呈现：
  1. 交互听审页 `projects/<projectId>/rough-cut/preview/review.html`（可一键试听每处跳接点前后 ±2.5s）与 2 分钟分块 `ed_00.mp3...`；
  2. 声学体检告警、`scriptDiffs` 脱稿差异清单或 `droppedItems` 摘要。
- **用户反馈任何时刻（如“04:12 接太急”）**：运行 `npm run rough-cut -- map <projectId> 04:12` 反查原片秒与附近逐字原话，微调后重跑 `check` 与 `preview-audio`。
- **用户提出可跨期复用的剪辑习惯**（如“换段气口偏好 0.38s”）：确认后执行 `npm run taste-rule -- add "<规则>" --cat rough-cut --ep <projectId>` 沉淀进频道记忆。
- **必须收到用户明确批准**，将 `rough-cut/cut-plan.json` 的 `approvedByUser` 置为 `true` 后，才可执行物理视频渲染与下游交接：

```bash
# 0.5 锁存 cut-plan.final.json + 分段秒拼 edited-video.mp4 + 字级重建字幕/JSON + cut-map.json
npm run rough-cut -- render <projectId> [--hw] [--fix-vfr]

# 0.6 无缝交接至阶段 1（APFS CoW 零拷贝 + 自动透传 edited-words.json 与 roughCutJumpCuts 跳切图谱）
npm run init -- <projectId> --from-rough-cut --theme matte-charcoal
```

> **下游衔接保障**：`init --from-rough-cut` 会将 `rough-cut/cut-map.json` 中的全部物理跳切点写入 `transcript.json.roughCutJumpCuts` 与 `project.json.roughCut`，阶段 2 `suggest` 将自动在导演简报中标出每处跳切点建议换站位/切镜遮蔽，`storyboard-lint` 自动拦截平滑全屏运镜跨越大跳切，且 `edited-words.json` 直接赋能词级动画与 `0.16s` 视听提前量，全程零二次转写。
