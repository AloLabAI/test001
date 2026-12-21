/*
  kf-pyramid-layers：金字塔层级（移植并重构自 ai-video-edit-skill/Pyramid，MIT License）。
  面板浮现 → 标题升起 → 从底层地基往上逐层落位并拉出右侧说明 → 塔尖压轴高亮。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF pyramid-layers] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF pyramid-layers] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null || value === '') {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function validateLayers(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 5) {
      fail('props.layers 必填，且必须是包含 3–5 层的数组（从塔尖往下排）');
    }
    return raw.map(function (item, i) {
      if (!item || typeof item !== 'object') {
        fail('props.layers[' + i + '] 必须是对象');
      }
      return {
        label: requiredText(item.label, 'layers[' + i + '].label'),
        sub: optionalText(item.sub, 'layers[' + i + '].sub')
      };
    });
  }

  KF.define('pyramid-layers', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：金字塔层级、能力模型、需求层次、商业底座到顶层战略（3–5 层，从塔尖往下写），约 3.4s。',
      '不适用：自上而下的筛选转化（改用 funnel-stages）或包含关系（改用 nested-rings）。',
      'props：title 必填字符串；layers 必填 3–5 项（索引 0 为塔尖）：{ label: string, sub?: string }。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 从最底层地基往上依次落位、拉出引线与说明 → 塔尖压轴高亮；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'AI 时代创作者能力金字塔',
        layers: [
          { label: '审美与选题判断', sub: '决定内容天花板' },
          { label: '结构化叙事编排', sub: '把复杂观点讲透' },
          { label: '自动化制作管线', sub: '组件库与批量渲染' },
          { label: '基础拍摄与收音', sub: '稳定清晰的原始素材' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '产品护城河三层结构',
        layers: [
          { label: '品牌心智', sub: '用户第一联想' },
          { label: '工作流生态', sub: '高迁移成本' },
          { label: '基础功能', sub: '可快速复制' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var layers = validateLayers(props.layers);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      panel.appendChild(titleEl);

      var stack = el('div', 'stack');
      var n = layers.length;
      var W = 320;
      var H = 76;

      var rowNodes = layers.map(function (layer, i) {
        var row = el('div', 'row');
        if (i === 0) {
          row.classList.add('kf-pyramid-layers-row-top');
        }

        var tier = el('div', 'tier');
        var w0 = W * (i / n);
        var w1 = W * ((i + 1) / n);
        var x0L = (W - w0) / 2;
        var x0R = (W + w0) / 2;
        var x1L = (W - w1) / 2;
        var x1R = (W + w1) / 2;
        var mid = W / 2;

        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('class', 'kf-pyramid-layers-svg');

        var leftFace = document.createElementNS(SVG_NS, 'polygon');
        leftFace.setAttribute('points', x0L.toFixed(1) + ',2 ' + mid + ',2 ' + mid + ',' + (H - 2) + ' ' + x1L.toFixed(1) + ',' + (H - 2));
        leftFace.setAttribute('class', 'kf-pyramid-layers-face-l');
        svg.appendChild(leftFace);

        var rightFace = document.createElementNS(SVG_NS, 'polygon');
        rightFace.setAttribute('points', mid + ',2 ' + x0R.toFixed(1) + ',2 ' + x1R.toFixed(1) + ',' + (H - 2) + ' ' + mid + ',' + (H - 2));
        rightFace.setAttribute('class', 'kf-pyramid-layers-face-r');
        svg.appendChild(rightFace);

        var outline = document.createElementNS(SVG_NS, 'polygon');
        outline.setAttribute('points', x0L.toFixed(1) + ',2 ' + x0R.toFixed(1) + ',2 ' + x1R.toFixed(1) + ',' + (H - 2) + ' ' + x1L.toFixed(1) + ',' + (H - 2));
        outline.setAttribute('class', 'kf-pyramid-layers-outline');
        svg.appendChild(outline);

        tier.appendChild(svg);
        row.appendChild(tier);

        var connector = el('div', 'connector');
        row.appendChild(connector);

        var copy = el('div', 'copy');
        copy.appendChild(el('p', 'label', layer.label));
        if (layer.sub) {
          copy.appendChild(el('p', 'sub', layer.sub));
        }
        row.appendChild(copy);

        stack.appendChild(row);
        return {
          tier: tier,
          connector: connector,
          copy: copy
        };
      });

      panel.appendChild(stack);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        rowNodes: rowNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.rowNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.15), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.18), ease: 'expo.out' },
        t(0.05)
      );

      // 从最底层往上依次落位，塔尖压轴
      var base = 0.18;
      var span = 0.48;
      var step = count > 1 ? span / (count - 1) : 0;

      n.rowNodes.forEach(function (rn, i) {
        var order = count - 1 - i;
        var s = base + order * step;

        tl.fromTo(
          rn.tier,
          { opacity: 0, y: -24 },
          { opacity: 1, y: 0, duration: d(0.2), ease: 'power3.out' },
          t(s)
        );

        tl.fromTo(
          rn.connector,
          { scaleX: 0 },
          { scaleX: 1, duration: d(0.14), ease: 'expo.out' },
          t(Math.min(0.8, s + 0.08))
        );

        tl.fromTo(
          rn.copy,
          { opacity: 0, x: -12 },
          { opacity: 1, x: 0, duration: d(0.16), ease: 'power2.out' },
          t(Math.min(0.84, s + 0.12))
        );
      });
    }
  });
})();
