/*
  kf-spectrum-scale：光谱标尺（移植并重构自 ai-video-edit-skill/Spectrum，MIT License）。
  面板浮现 → 渐变标尺条从左向右展开 → 两端极值淡入 → 2–5 个位置节点上下错开落位弹出。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF spectrum-scale] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF spectrum-scale] ' + message);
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

  function validateEnds(raw) {
    if (!Array.isArray(raw) || raw.length !== 2) {
      fail('props.ends 必填，且必须是包含 2 个非空字符串的数组 [左极值, 右极值]');
    }
    return [requiredText(raw[0], 'ends[0]'), requiredText(raw[1], 'ends[1]')];
  }

  function validatePoints(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      fail('props.points 必填，且必须是包含 2–5 个节点的数组');
    }
    return raw.map(function (pt, i) {
      if (!pt || typeof pt !== 'object') {
        fail('props.points[' + i + '] 必须是对象');
      }
      if (typeof pt.pos !== 'number' || !isFinite(pt.pos) || pt.pos < 0 || pt.pos > 1) {
        fail('props.points[' + i + '].pos 必须是 0–1 的有限数字');
      }
      return {
        label: requiredText(pt.label, 'points[' + i + '].label'),
        pos: pt.pos,
        sub: optionalText(pt.sub, 'points[' + i + '].sub'),
        highlight: Boolean(pt.highlight)
      };
    });
  }

  KF.define('spectrum-scale', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：在一维连续光谱上标出 2–5 个对象的位置（从便宜到贵、从弱到强、从保守到激进），约 3.4s。',
      '不适用：二维双指标定位（改用 quadrant-matrix）或严格先后步骤（改用 timeline-scan）。',
      'props：title 可选；ends 必填 [左极值, 右极值]；',
      '  points 必填 2–5 项：{ label: string, pos: 0..1, sub?: string, highlight?: boolean }。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 标尺从左至右展开 → 极值标显现 → 各节点上下错落依次钉入；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'AI 视频制作方式自动化光谱',
        ends: ['全手动剪辑', '全自动出片'],
        points: [
          { label: '传统 PR', pos: 0.14, sub: '逐帧手调' },
          { label: '剪映模板', pos: 0.42, sub: '半自动套壳' },
          { label: '组件化编排', pos: 0.78, sub: '可控且高效', highlight: true }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        ends: ['入门门槛低', '专业上限高'],
        points: [
          { label: '一键生图', pos: 0.2 },
          { label: '工作流编排', pos: 0.56 },
          { label: '代码化引擎', pos: 0.86, highlight: true }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var ends = validateEnds(props.ends);
      var points = validatePoints(props.points);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        panel.appendChild(titleEl);
      }

      var board = el('div', 'board');
      var trackWrap = el('div', 'track-wrap');
      var bar = el('div', 'bar');
      trackWrap.appendChild(bar);
      board.appendChild(trackWrap);

      var pointNodes = points.map(function (pt, i) {
        var node = el('div', 'node');
        var isUp = i % 2 === 0;
        node.classList.add(isUp ? 'kf-spectrum-scale-node-up' : 'kf-spectrum-scale-node-down');
        if (pt.highlight) {
          node.classList.add('kf-spectrum-scale-node-hot');
        }
        var pct = 10 + pt.pos * 80;
        node.style.left = pct.toFixed(1) + '%';

        var stem = el('span', 'stem');
        var pin = el('span', 'pin');
        var card = el('div', 'card');
        card.appendChild(el('p', 'label', pt.label));
        if (pt.sub) {
          card.appendChild(el('p', 'sub', pt.sub));
        }

        node.appendChild(stem);
        node.appendChild(pin);
        node.appendChild(card);
        board.appendChild(node);

        return {
          stem: stem,
          pin: pin,
          card: card,
          isUp: isUp
        };
      });

      panel.appendChild(board);

      var endsRow = el('div', 'ends');
      var endL = el('span', 'end-l', ends[0]);
      var endR = el('span', 'end-r', ends[1]);
      endsRow.appendChild(endL);
      endsRow.appendChild(endR);
      panel.appendChild(endsRow);

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        bar: bar,
        endsRow: endsRow,
        pointNodes: pointNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.pointNodes.length;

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

      tl.fromTo(
        n.bar,
        { scaleX: 0 },
        { scaleX: 1, duration: d(0.24), ease: 'expo.out' },
        t(0.1)
      );

      tl.fromTo(
        n.endsRow,
        { opacity: 0 },
        { opacity: 1, duration: d(0.16), ease: 'power2.out' },
        t(0.2)
      );

      var base = 0.3;
      var span = 0.44;
      var step = count > 1 ? span / (count - 1) : 0;

      n.pointNodes.forEach(function (pn, i) {
        var s = base + i * step;
        tl.fromTo(
          pn.pin,
          { opacity: 0, scale: 0.4 },
          { opacity: 1, scale: 1, duration: d(0.14), ease: 'back.out(1.8)' },
          t(s)
        );
        tl.fromTo(
          pn.stem,
          { scaleY: 0 },
          { scaleY: 1, duration: d(0.14), ease: 'power2.out' },
          t(s + 0.03)
        );
        tl.fromTo(
          pn.card,
          { opacity: 0, y: pn.isUp ? 10 : -10 },
          { opacity: 1, y: 0, duration: d(0.18), ease: 'power3.out' },
          t(Math.min(0.84, s + 0.07))
        );
      });
    }
  });
})();
