/*
  kf-nested-rings：同心包含环（移植并重构自 ai-video-edit-skill/Nested，MIT License）。
  面板浮现 → 2–4 个同心圆环从外向内依次描边显现并标出概念名 → 最内核心环实心高亮。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF nested-rings] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF nested-rings] ' + message);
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

  function validateRings(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.rings 必填，且必须是包含 2–4 层的数组（从最外圈往最内圈排）');
    }
    return raw.map(function (rg, i) {
      if (typeof rg === 'string') {
        return { label: requiredText(rg, 'rings[' + i + ']'), sub: '' };
      }
      if (!rg || typeof rg !== 'object') {
        fail('props.rings[' + i + '] 必须是字符串或对象');
      }
      return {
        label: requiredText(rg.label, 'rings[' + i + '].label'),
        sub: optionalText(rg.sub, 'rings[' + i + '].sub')
      };
    });
  }

  KF.define('nested-rings', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：表达概念逐层包含关系（如 AI ⊃ 机器学习 ⊃ 深度学习 ⊃ 大模型，2–4 层），约 3.4s。',
      '不适用：并列交集（改用 venn-overlap）或自下而上的支撑层级（改用 pyramid-layers）。',
      'props：title 可选；rings 必填 2–4 项（从最外圈到最内圈，字符串或 { label, sub? }）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 同心圆从外向内逐圈描边并落位标题 → 最内核心环实心高亮；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '人工智能技术包含关系',
        rings: [
          { label: '人工智能 AI' },
          { label: '机器学习 ML' },
          { label: '深度学习 DL' },
          { label: '大语言模型', sub: '核心焦点' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        rings: [
          { label: '全平台流量' },
          { label: '垂类精准粉丝' },
          { label: '高复购核心客户' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var rings = validateRings(props.rings);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        panel.appendChild(titleEl);
      }

      var stage = el('div', 'stage');
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 460 440');
      svg.setAttribute('class', 'kf-nested-rings-svg');

      var cx = 230;
      var maxR = 204;
      var baseY = 424; // 底部微贴近，给顶部文字留足环带空间
      var n = rings.length;

      var ringNodes = rings.map(function (rg, i) {
        var isInner = i === n - 1;
        var ratio = 1 - (i / (n + 0.35));
        var r = Math.round(maxR * ratio);
        var cy = baseY - r;

        var fillCircle = document.createElementNS(SVG_NS, 'circle');
        fillCircle.setAttribute('cx', String(cx));
        fillCircle.setAttribute('cy', String(cy));
        fillCircle.setAttribute('r', String(r));
        var fillClass = isInner ? 'kf-nested-rings-fill-inner' : (i >= 1 ? 'kf-nested-rings-fill-mid' : 'kf-nested-rings-fill');
        fillCircle.setAttribute('class', fillClass);
        svg.appendChild(fillCircle);

        var strokeCircle = document.createElementNS(SVG_NS, 'circle');
        strokeCircle.setAttribute('cx', String(cx));
        strokeCircle.setAttribute('cy', String(cy));
        strokeCircle.setAttribute('r', String(r));
        strokeCircle.setAttribute('pathLength', '100');
        strokeCircle.setAttribute('stroke-dasharray', '100');
        strokeCircle.setAttribute('stroke-dashoffset', '100');
        strokeCircle.setAttribute('transform', 'rotate(-90 ' + cx + ' ' + cy + ')');
        strokeCircle.setAttribute('class', isInner ? 'kf-nested-rings-stroke kf-nested-rings-stroke-inner' : 'kf-nested-rings-stroke');
        svg.appendChild(strokeCircle);

        var textGroup = document.createElementNS(SVG_NS, 'g');
        var labelY = isInner ? (rg.sub ? cy - 2 : cy + 8) : (cy - r + 32);
        var lbl = document.createElementNS(SVG_NS, 'text');
        lbl.setAttribute('x', String(cx));
        lbl.setAttribute('y', String(labelY));
        lbl.setAttribute('class', isInner ? 'kf-nested-rings-label kf-nested-rings-label-inner' : 'kf-nested-rings-label');
        lbl.textContent = rg.label;
        textGroup.appendChild(lbl);

        if (rg.sub) {
          var sub = document.createElementNS(SVG_NS, 'text');
          sub.setAttribute('x', String(cx));
          sub.setAttribute('y', String(labelY + 22));
          sub.setAttribute('class', isInner ? 'kf-nested-rings-sub kf-nested-rings-sub-inner' : 'kf-nested-rings-sub');
          sub.textContent = rg.sub;
          textGroup.appendChild(sub);
        }

        svg.appendChild(textGroup);
        return {
          fillCircle: fillCircle,
          strokeCircle: strokeCircle,
          textGroup: textGroup
        };
      });

      stage.appendChild(svg);
      panel.appendChild(stage);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        ringNodes: ringNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.ringNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.14), ease: 'power3.out' },
        t(0)
      );

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.16), ease: 'expo.out' },
          t(0.04)
        );
      }

      var base = 0.14;
      var span = 0.52;
      var step = count > 1 ? span / (count - 1) : 0;

      n.ringNodes.forEach(function (rn, i) {
        var s = base + i * step;

        tl.fromTo(
          rn.fillCircle,
          { opacity: 0 },
          { opacity: 1, duration: d(0.22), ease: 'power2.out' },
          t(s)
        );

        var arcClock = { offset: 100 };
        function syncArc() {
          rn.strokeCircle.setAttribute('stroke-dashoffset', arcClock.offset.toFixed(2));
        }
        syncArc();
        tl.fromTo(
          arcClock,
          { offset: 100 },
          { offset: 0, duration: d(0.26), ease: 'expo.out', onUpdate: syncArc },
          t(s)
        );

        tl.fromTo(
          rn.textGroup,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.16), ease: 'power2.out' },
          t(Math.min(0.84, s + 0.1))
        );
      });
    }
  });
})();
