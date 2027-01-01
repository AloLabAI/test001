# 频道视觉宪法 · Channel Style Guide

> 剪辑出片前必读（由 `assets/taste-board/` 9 张参考图沉淀）。R0–R6 构图配方、修辞视听语法与最小 JSON 见 [director-playbook.md](.agents/skills/talking-head-editor/references/director-playbook.md)；单源组件主力池查 `npm run catalog`，分级管理查 `npm run tier -- list`。

## 一句话审美：满而不乱

- **饱满**：16:9 横向占 85–90%（留边 5–8%）、重心靠中轴拒贴边；正文 3.5–5%、大标 7–15%；字号由引擎按槽位自动放大，**禁手写补偿**。
- **克制**：单镜 1 个 `--kf-color-accent`（关键数字/激活标/高亮卡/单句≤1词）；禁霓虹/渐变/多层卡底/假底框/半透明标注字/穿中退场；同素材跨镜统一比例与卡片质感，具名工具配 Logo。

## 五条视觉 DNA

1. **单强调色**：默认皮肤 `matte-charcoal`（阳极炭黑 `#161617` 零点阵纯底 + 陶土暖橙 `#e0824c` + `cinema-clean` 字幕），可选 `smoked-ember` / `espresso-amber` / `studio-obsidian`；仅多工具横评可按章节切换 `accentOverride`。
2. **4 级字阶**：英文小眉标（字距拉开）→ 中文巨标 → 副句 → 强调色大数字；数据优先巨字排印，仅趋势/排名才用图表。
3. **底床统一**：全期固定 1 种底床风格（默认 `matte-charcoal` 阳极炭黑纯底，或按需启用统一 `backdropMedia` 模糊视频 / 压暗截图墙 / 浅色纯白），全出血镜头不留呆板孤卡。
4. **一主一辅**：双栏最多 1 个主窗（素材/图表）+ 1 个无卡底纯排印辅栏（`transparent` 变体），禁止两张重卡底同屏。
5. **常驻导航**：教程与多章盘点用角标 Logo、顶部 `stageChrome` / `subTabs` / `sectionHeader` 固定骨架，位置前后统一。

## 构图配方与密度底线

- 每镜必填 `segment.recipe`（`R0 pure-speaker` 与 `R1–R6` 完整结构与 JSON 模板见 [director-playbook.md](.agents/skills/talking-head-editor/references/director-playbook.md)）。
- 密度底线：全出血镜头至少「底床 + 主模块 + 1 个辅助层/常驻导航」；真人全屏有内容时至少「真人 + 1 个侧栏/叠层」（纯过渡/呼吸句标 `pure-speaker`）。

## 组件分级（`channel-profile.json` → `componentTiers`）

| 档位 | 规则 |
| :--- | :--- |
| 招牌 `signature` | 频道核心视觉语言，进入 `npm run brief` / `npm run catalog` 主力池且豁免跨期高频标记 |
| 常用 `preferred` | 频道兼容主力，进入主力池，按修辞语法与本期语汇包选用 |
| 慎用 `caution` | 偏炫技/装饰；不进默认主力池，启用须在 `motionRationale` 写「慎用理由：…」 |
| 禁用 `banned` | 不进目录，`validate` 硬拦截 |

```bash
npm run tier -- list
npm run tier -- set signature <id...>   # 例：media-stage clean-heading
npm run tier -- set caution <id...>
npm run tier -- clear <id...>
```

## 字阶与参考板维护

- 自动字阶由 `channel-profile.json` → `typography` 控制（`boost` 微调、`autoScale: false` 关闭；单镜用 `typeScale: 0.8–2.2`）；改组件后跑 `npm run studio -- slot-gallery` 目检。
- 新参考截图放入 `assets/taste-board/`（文件名写喜欢理由，不喜欢以「不要」开头），积累后更新本文件。
