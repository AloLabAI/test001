# Third-Party Licenses

`ui-lib/components/` 中的部分动效组件移植并重构自以下开源项目，特此保留原作者版权与许可声明：

## hyperframes-motion-library

- **Source**: https://github.com/nutllwhy/hyperframes-motion-library
- **Ported Components**:
  - `bar-chart-grow`（柱状图增长）
  - `three-step-flow`（三步流程）
  - `timeline-scan`（时间线推进）
  - `cause-chain`（因果链路）
  - `iteration-loop`（迭代闭环）
  - `checklist-pop`（清单核对）
  - `concept-spotlight`（概念解释卡）
  - `quote-card`（金句引用卡）
- **License**: MIT License

```text
MIT License

Copyright (c) 2026 栗噔噔 (nutllwhy)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## cyxj-hyperframes

- **Source**: https://github.com/chenyuxiaojin/cyxj-hyperframes
- **Ported Components**:
  - `terminal-window`（终端演示窗口，重构自 `cc-window`）
  - `spec-fill`（维度拆解卡，重构自 `spec-fill`）
- **License**: MIT License

```text
MIT License

Copyright (c) 2026 chenyuxiaojin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ai-video-edit-skill

- **Source**: https://github.com/Joker-chichi/ai-video-edit-skill
- **Ported Components**（剥离 Remotion，以纯 HTML + CSS + MIT KFTimeline 重构）:
  - `kpi-row`（多指标 KPI，重构自 `KpiRow`）
  - `ring-gauge`（环形占比图，重构自 `Ring`）
  - `rank-bars`（横向排名榜，重构自 `Ranked`）
  - `vs-table`（多方案对照表，重构自 `VsTable`）
  - `cell-grid`（占比点阵，重构自 `CellGrid`）
  - `tier-compare`（档位对比卡，重构自 `TierCompare`）
  - `funnel-stages`（转化漏斗，重构自 `Funnel`）
  - `pyramid-layers`（金字塔层级，重构自 `Pyramid`）
  - `quadrant-matrix`（四象限矩阵，重构自 `Matrix`）
  - `venn-overlap`（韦恩交集图，重构自 `Venn`）
  - `spectrum-scale`（光谱标尺，重构自 `Spectrum`）
  - `big-left`（巨数归因卡，重构自 `BigLeft`）
  - `bento-grid`（Bento 亮点网格，重构自 `Bento`）
  - `num-list`（编号要点卡，重构自 `NumList`）
  - `nested-rings`（同心包含环，重构自 `Nested`）
  - `gauge-meter`（半圆仪表盘，重构自 `Gauge`）
- **License**: MIT License

```text
MIT License

Copyright (c) 2026 Joker-chichi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## video-shotcraft

- **Source**: https://github.com/Vincentwei1021/video-shotcraft
- **Ported Components**（剥离 Remotion / React，以纯 HTML + CSS `--kf-*` 令牌 + MIT KFTimeline 重构，不含原仓库外部音频/图片/品牌素材）:
  - `scroll-brake`（长卷急刹两式，重构自 `scroll-brake-moves`：`ChangelogScrollBrake` / `BrakeReticleLock`）
  - `timeline-travel`（时间轴横移旅行，重构自 `timeline-travel`）
  - `terminal-3d`（3D 空间终端巡航，重构自 `terminal-3d`）
  - `brace-expand`（括号拉幕极简定调，重构自 `typography/brace-expand`）
  - `card-flip-reveal`（功能→成果 3D 翻面揭示，重构自 `transition/card-flip-reveal`）
  - `card-stack`（发牌叠压→扇面展开→主角卡抽出，重构自 `ui-entrance/card-stack`）
  - `scan-verify`（四角取景括号扫光校验，重构自 `effects/scan-bracket-sweep`）
  - `avatar-slot-cycle`（句中四角对焦框角色轮换，重构自 `ui-entrance/avatar-bracket-carousel`）
  - `crash-zoom-punch`（跨层急推镜头：全景 6 帧急推 + `rebound` 过冲回弹 / `slam` 撞停震屏，重构自 `camera/crash-zoom-punch`：`CrashZoomReal` / `CrashImpactReal`，落位 `ui-lib/components/media-crash-zoom.{css,js}`、`packages/compiler/src/aroll-camera.ts` 与 `packages/compiler/src/slot-effects.ts`）
- **License**: Apache License 2.0

```text
Copyright 2026 Vincentwei1021 (video-shotcraft contributors)

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

## Shouzhuo-Video-Projects (Cursor Engine)

- **Source**: https://github.com/Shouzhuo03/Shouzhuo-Video-Projects (`05-cursor-video/video/shared/cursor/`)
- **Adapted Modules**:
  - `packages/runtime/kf-timeline.js`（`KFTimeline.motion.dragSwing` 240Hz 阻尼单摆、`cursorRoute` 自然三次样条弧长参数化路径、`adaptiveTiltDeg`、`clickScale`）
  - `packages/runtime/primitives/01-core.js`（`createCursor` 光标动力学升级与弹簧滞后标签）
- **License**: MIT License

```text
MIT License

Copyright (c) 2026 守拙Shouzhuo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
