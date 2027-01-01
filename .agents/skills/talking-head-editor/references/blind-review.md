# 分层独立双盲终检规范（Tiered Anti-Confirmation-Bias Blind Review）

通过 **正反双盲 A/B 对比 + 遮字 PPT 测试 + 干净上下文子代理** 锁死成片品控下限，同时用 **Tier A/B 分层与 `--segs` 局部复审** 把多模态图片 Token 消耗压低 ~65%。

## 1. 一键生成终检材料包

```bash
# 门禁 2 渲染前（直接从 dist-hf 快照拼图）：
npm run review-pack -- <projectId> --from-snapshots

# 返修复审（仅重拍修改镜 ±1 + 基准开篇段 + 最新 overview/mobile）：
npm run review-pack -- <projectId> --from-snapshots --segs seg-03,seg-07

# 最终渲染 MP4 后：
npm run review-pack -- <projectId>
npm run motion-check -- <projectId>
```

产出目录 `projects/<projectId>/snapshots/review/`（可再生缓存，支持 `npm run clean`）：
- `overview.jpg`（全片遮字测试总览）、`mobile-preview.jpg`（手机 1/3 可读性图）
- `strip_<seg>.jpg`、`pair_<seg>_A.jpg` / `pair_<seg>_B.jpg`（正反双序消除模型位置偏置）
- `manifest.json`（仅含中性 `goal` 与图片路径，不含制作辩解理由）

---

## 2. 分层双盲评审策略（控制多模态图片 Token）

派**全新干净上下文**只读 `research` 子代理审查（严禁传入制作踩坑过程；返修复审必须重开干净子代理），只给 `manifest.json`、规范链接与选定图片：

- **Tier A · 默认标准终检（日常出片首选，约 10–14 张图，省 ~65% 图片 Token）**：
  1. 必读：`overview.jpg` + `mobile-preview.jpg`；
  2. 抽检 **4–6 组**高复杂度/高风险段（含实拍截图、多幕 `sequence[]`、跨镜 `sharedTransition`、中后段及收尾）的 `pair_*_A.jpg` + `pair_*_B.jpg`；
  3. 其余常规段仅在 `overview.jpg` 发现疑似问题时再点查对应 `strip`/`pair`。
- **Tier B · 旗舰全量双盲（用户显式要求全审或旗舰长片）**：
  - 全段 `pair_A/B` 审阅；>8 镜并行拆成 2–3 个子代理（每人 ≤7 镜），另 1 位专审 `overview.jpg` 跨幕一致性。
- **返修复审（零全量重看）**：
  - 用 `npm run review-pack -- <id> --from-snapshots --segs <改动镜>` 仅生成改动镜 ±1；全新子代理**只读改动镜 ±1 的 `pair_A/B` + 新 `overview.jpg`**。
- **主代理落盘纪律**：子代理末尾附 `## 评审完成 · 已看 N/M 组`；主代理写入 `snapshots/review/REVIEW.md` 后，仅按标出的 `P0/P1` 时间点定向抽查单帧，绝不重读子代理已看过的全部对比图。

---

## 3. 子代理必查 6 项硬规则（按 `P0/P1/P2` 输出带时间点问题表，不写夸奖）

1. **正反双盲 A/B**：同时看 `pair_X_A` 与 `pair_X_B`，仅当**两次均判开头段更好**才实锤该段掉水准（`P1`）。
2. **遮字 PPT 测试**：看 `overview.jpg`，盖住文字后超半数格子若只剩「纯色底 + 孤立单卡」判 `P1`。
3. **排版几何 9 项红线（明显失格 = `P1`）**：① 贴边 `<64px`；② 组内间距大于外边距（间距倒挂）；③ 同组左缘未对齐；④ 无人物时主体明显偏心；⑤ 标注框/圈/箭头未套准目标；⑥ 1080p 正文 `<40px` / 辅助注 `<28px`；⑦ 非刻意叠层相交；⑧ 同组卡片样式混杂或连续章节无区分；⑨ 390px 手机宽发糊。
4. **手机可读性**：看 `mobile-preview.jpg`，检查主字清晰度、字幕是否压嘴/压证据、推近截图是否发糊。
5. **反模式核查**：伪计数/装饰 HUD（合法 `stageChrome`/`subTabs` 除外）；编造假数字；连续 ≥3 镜锁死同站位或同组件（白板持续段除外）；单组件超全片 1/3；浅色画布配黑粗条字幕；长白板 >45s 无真人锚点或空洞占位词（“方案 A/指标 1”）。
6. **渲染后必查**：`motion-check` 无人物 ≥2s 定格；含混音时 `audio-audit --post-mix` 无大面积掩蔽。

## 4. 闭环与封顶

- 机器闸通过后 **1 轮**双盲审修清全部 `P0/P1` 即可交付或进门禁 2（用户要求续审时累计封顶 **3 轮**），遗留 `P2` 交用户定夺。
