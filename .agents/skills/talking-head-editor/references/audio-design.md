# 声音编排、数字替耳体检与离线混音规范（Phase 2 Audio Loop）

本规范完全遵循商用合规原则（MIT 算法 + 本地 `ffmpeg` 离线混音，仓库绝不打包第三方版权音频文件）。

## 1. 准备本地音效库（两种方式，按需升级）

音效库目录优先级：`--sfx-lib <dir>` > 环境变量 `STUDIO_SFX_LIB` > 默认 `<repo>/assets/sfx-lib`（已被 `.gitignore` 忽略）。

### 方式 A：零门槛立即体验（100% MIT 程序化入门音效库）
```bash
npm run sfx-init-starter
```
1 秒生成 18 大核心口播类别 × 4 变体（共 72 个已统一响度至 `-16 dBFS` 并索引 `peakAt` 的 `.wav`），可直接跑通编排、审计与混音全链路。

### 方式 B：导入免费可商用真实音效包（推荐升级）
下载 **Kenney Audio（CC0，完全免费商用无限制）** 或 **Mixkit（免费商用）** 音效，按大类放进目录（或直接保留 Kenney 原始文件名），运行入库脚本：
```bash
npm run sfx-build -- --src /path/to/downloaded-sfx
```
脚本会自动完成：48kHz 立体声解码 → 裁头尾静音 → 按类别限长与柔尾 → 统一最响 100ms RMS 到 `-16 dBFS`（峰值封顶 `-1 dBFS`）→ 测算 `peakAt` 峰值毫秒数 → 标记高频 >60% 的刺耳文件 → 生成 `index.json`。不喜欢的音效把文件名主干（如 `whoosh_03`）写入 `rejects.txt` 重跑即可剔除。

#### 推荐优先补齐的 8 个核心高频类别（25–40 个文件即可打全场）
| 类别 (`cat`) | 用途 | 推荐来源 |
| :--- | :--- | :--- |
| `whoosh` | `curtain-up` 揭幕、`reframe-slide` 站位切换、大槽位推入 | Mixkit（选低中频顺滑呼啸，避开尖锐嘶声） |
| `pop` | `beat-stack` / 要点卡片 / 标签 / 图标弹出 | Kenney `interface-sounds` (`drop_*` / `pluck_*`) |
| `ding` | 核心关键词、金句高亮 | Mixkit / Kenney (`glass_*` / `impactBell_*`) |
| `stamp` / `impact` | 开场大字砸下、结论盖章定论 | Kenney `impact-sounds` (`impactWood_*` / `impactSoft_*`) |
| `click` / `toggle` | `UiCursor` 光标点击按钮、开关切换 | Kenney `interface-sounds` (`click_*` / `switch_*`) |
| `typing` | `terminal-window` / `code-diff` 键入演示 | Mixkit / Kenney |
| `camera` | `media-stage` / `media-grid-hero` / `media-live-bento` 实拍证据素材出现 | Mixkit 快门声 |
| `riser` | 悬念揭晓前 1–2 秒上扬铺垫 | Mixkit |

---

## 2. 在 `storyboard.json` 中编写事件音效与 BGM

只需在 `storyboard.json` 顶层添加可选 `audio` 字段（不写时完全保持无声兼容）：
```json
"audio": {
  "enabled": true,
  "autoFromStoryboard": false,
  "seed": 7,
  "sfxGain": 0.55,
  "cues": [
    { "at": 0.12, "cat": "impact", "tier": "main", "size": "m", "note": "开场大字" },
    { "at": 3.10, "cat": "whoosh", "tier": "main", "align": "peak", "size": "m", "note": "幕布揭开切真人" },
    { "at": 4.20, "cat": "pop", "tier": "support", "size": "s", "note": "要点 1 弹出" }
  ],
  "bgm": {
    "src": "/path/to/channel-bgm.mp3",
    "diffDb": 5.4,
    "duckRatio": 2.0,
    "targetLufs": -14,
    "truePeakDb": -1.5
  }
}
```
- **`at`**：写画面动作发生的精确秒数（不是音效起播时间）；`whoosh / riser / rewind / up / sparkle / suspense` 默认 `align: "peak"`，编译器自动按 `peakAt` 提前起播，让最响瞬间严丝合缝砸在动作帧上。
- **`tier` 分级**：`main`（0 dB 主动作，全片约 6–8 秒一个）、`support`（-10 dB 配角要点）、`ambient`（-18 dB 环境点缀）。
- **`autoFromStoryboard: true`**：可一键按分镜转场、`media-*` 组件和 `props.cues` 自动派生克制的基础音效事件，再按需增删。
- **防腻机制**：同一 `seed` 下编译结果 100% 确定，自动避开同类最近 6 个变体并加入 ±3–5% 音高、±1–2 dB 音量微抖动。

---

## 3. 数字替耳体检与离线混音（绝不阻塞浏览器渲染）

1. **交付前必跑数字替耳审计**（红灯清零再混音）：
   ```bash
   npm run audio-audit -- <projectId>
   ```
   产出矢量波形体检图 `projects/<projectId>/snapshots/audio/sfx-timeline.svg`，自动拦截 4 类翻车：
   - **盖人声**：去掉 120Hz 以下低频后对比说话段人声 RMS（主动作 > +9 dB、配角 > +3 dB、环境 > -3 dB 即报警）；
   - **太密**：任意 4 秒窗口超过 3 个 `main` 主动作；
   - **撞车**：两个 `main` 主动作间隔 < 0.25 秒；
   - **重复**：8 秒内连续使用同一音效文件。
2. **离线混音（2-pass 线性 `loudnorm`）+ BGM 相对响度自动闪避**：
   - 为避免长片在 Chromium 中挂载大量 `<audio>` 抢占连接卡死字体加载，HyperFrames 渲染画面时不混入 SFX/BGM；
   - 执行 `npm run render -- <projectId> --workers 1` 会在视频导出后**自动调用离线混音**（也可单独运行 `npm run audio-mix -- <projectId> [--bgm <path>] [--dry]`）；
   - BGM 自动按「人声响度 - 5.4 dB」精准配平，说话时 `sidechaincompress (ratio 2)` 自动微微让步；随后采用 **2-pass 线性 `loudnorm`（先量测 `measured_*` 再 `linear=true` 归一，`-ar 48000`）** 统一母带至 **`-14 LUFS / -1.5 dBTP`**，彻底避免单遍动态模式压扁短促 SFX 瞬态，视频流 `-c:v copy` 零重编码无损封装。
3. **母带后残差可听度复检（交付前强烈推荐）**：
   ```bash
   npm run audio-audit -- <projectId> --post-mix
   ```
   将最终导出的 MP4 音轨与原始人声做延迟对齐和窗口最小二乘人声相减，逐条评估每个 SFX 在母带后是 `UNMASKED`（气口清晰出声）、`AUDIBLE`（压在语音上仍可闻）还是 `MASKED`（被人声淹没），并结合 `transcript.json` 的真实句间气口数校核门槛是否可达。
