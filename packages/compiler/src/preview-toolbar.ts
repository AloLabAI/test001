import { SAFE_ZONES, type AspectRatio } from '@studio/schema';

export function emitPreviewToolbarCss(aspectRatio: AspectRatio): string {
  const z = SAFE_ZONES[aspectRatio];
  return `
/* 仅预览态可见的安全区辅助线与一键换肤栏（无头渲染 / check / snapshot 时自动不挂载） */
.studio-safe-guides {
  position: absolute;
  inset: 0;
  z-index: 900;
  pointer-events: none;
  display: none;
}

.studio-safe-guides.is-on {
  display: block;
}

.studio-safe-box {
  position: absolute;
  top: ${z.topPct}%;
  bottom: ${z.bottomPct}%;
  left: ${z.leftPct}%;
  right: ${z.rightPct}%;
  border: 2px dashed rgba(56, 189, 248, 0.85);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.35);
}

.studio-safe-label {
  position: absolute;
  top: 8px;
  left: 12px;
  padding: 4px 10px;
  border-radius: 6px;
  background: rgba(10, 17, 28, 0.82);
  color: #e2f3ff;
  font-family: var(--kf-font-mono);
  font-size: 16px;
  font-weight: 700;
}

.studio-preview-bar {
  position: fixed;
  top: 14px;
  right: 14px;
  z-index: 999;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 12px;
  background: rgba(18, 18, 22, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #f5f2eb;
  font-family: var(--kf-font-sans);
  font-size: 13px;
  backdrop-filter: blur(8px);
}

.studio-preview-bar select,
.studio-preview-bar button {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.08);
  color: #f5f2eb;
  font: inherit;
  cursor: pointer;
}

.studio-preview-bar button.is-active {
  background: #38bdf8;
  border-color: #38bdf8;
  color: #07131e;
  font-weight: 700;
}
`;
}

export function emitPreviewToolbarScript(aspectRatio: AspectRatio, initialTheme: string): string {
  const hint = SAFE_ZONES[aspectRatio].platformHint;
  return `
  function mountPreviewToolbar(stageRoot) {
    // 无头浏览器渲染 / check / snapshot 时彻底不挂载任何预览辅助 UI
    if (navigator.webdriver || window.__HF_VIRTUAL_TIME__ || window.__hfRenderMode) {
      return;
    }
    var guides = document.createElement('div');
    guides.className = 'studio-safe-guides';
    guides.innerHTML = '<div class="studio-safe-box"><span class="studio-safe-label">' + ${JSON.stringify(hint)} + '</span></div>';
    stageRoot.appendChild(guides);

    var bar = document.createElement('div');
    bar.className = 'studio-preview-bar';

    var label = document.createElement('span');
    label.textContent = '皮肤';
    bar.appendChild(label);

    var select = document.createElement('select');
    [
      ['light', '浅色杂志 (light)'],
      ['dark', '深色经典 (dark)'],
      ['tech-dark', '科技暗青 (tech-dark)'],
      ['creator-warm', '知识暖调 (creator-warm)'],
      ['tech-light', '极简冷白科技 (tech-light)'],
      ['warm-cream', '暖奶油书桌风 (warm-cream)'],
      ['espresso-amber', '胶片夜灯暖咖 (espresso-amber)']
    ].forEach(function (pair) {
      var opt = document.createElement('option');
      opt.value = pair[0];
      opt.textContent = pair[1];
      if (pair[0] === ${JSON.stringify(initialTheme)}) opt.selected = true;
      select.appendChild(opt);
    });
    select.addEventListener('change', function () {
      stageRoot.setAttribute('data-kf-theme', select.value);
    });
    bar.appendChild(select);

    var guideBtn = document.createElement('button');
    guideBtn.type = 'button';
    guideBtn.textContent = '安全区线';
    guideBtn.addEventListener('click', function () {
      var on = guides.classList.toggle('is-on');
      guideBtn.classList.toggle('is-active', on);
    });
    bar.appendChild(guideBtn);

    document.body.appendChild(bar);
  }
`;
}
