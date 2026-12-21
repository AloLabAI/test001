/*
  kf-quadrant-matrix：四象限矩阵（移植并重构自 ai-video-edit-skill/Matrix，MIT License）。
  面板浮现 → 横纵坐标轴从中心展开 → 轴标与象限名淡入 → 2–6 个定位点依次落位弹出。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF quadrant-matrix] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF quadrant-matrix] ' + message);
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

  function validatePair(raw, field) {
    if (!Array.isArray(raw) || raw.length !== 2) {
      fail('props.' + field + ' 必填，且必须是包含 2 个非空字符串的数组');
    }
    return [requiredText(raw[0], field + '[0]'), requiredText(raw[1], field + '[1]')];
  }

  function validateQuads(raw) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== 4) {
      fail('props.quads 必须是包含 4 个非空字符串的数组 [左上, 右上, 左下, 右下]');
    }
    return raw.map(function (q, i) {
      return requiredText(q, 'quads[' + i + ']');
    });
  }

  function validatePoints(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) {
      fail('props.points 必填，且必须是包含 2–6 个坐标点的数组');
    }
    return raw.map(function (pt, i) {
      if (!pt || typeof pt !== 'object') {
        fail('props.points[' + i + '] 必须是对象');
      }
      if (typeof pt.x !== 'number' || !isFinite(pt.x) || pt.x < 0 || pt.x > 1) {
        fail('props.points[' + i + '].x 必须是 0–1 的有限数字');
      }
      if (typeof pt.y !== 'number' || !isFinite(pt.y) || pt.y < 0 || pt.y > 1) {
        fail('props.points[' + i + '].y 必须是 0–1 的有限数字');
      }
      return {
        label: requiredText(pt.label, 'points[' + i + '].label'),
        x: pt.x,
        y: pt.y,
        highlight: Boolean(pt.highlight)
      };
    });
  }

  KF.define('quadrant-matrix', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：二维四象限坐标定位分析（重要×紧急、价格×能力、门槛×回报等，2–6 个点），约 3.4s。',
      '不适用：单维高低排序（改用 spectrum-scale 或 rank-bars）。',
      'props：title 可选；xAxis 必填 [左端, 右端]；yAxis 必填 [下端, 上端]；',
      '  quads 可选 [左上, 右上, 左下, 右下]；points 必填 2–6 项：{ label, x: 0..1, y: 0..1, highlight?: boolean }。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 坐标轴自中心展开 → 轴标与象限水印显现 → 定位点依次弹出落位；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'AI 工具投入产出定位',
        xAxis: ['低复用', '高复用'],
        yAxis: ['低门槛', '高门槛'],
        quads: ['专业重型工具', '核心护城河', '临时小玩具', '速赢甜点区'],
        points: [
          { label: '纯手动剪辑', x: 0.22, y: 0.78 },
          { label: '单次提示词', x: 0.26, y: 0.24 },
          { label: '组件化工作流', x: 0.82, y: 0.74, highlight: true },
          { label: '现成模板库', x: 0.72, y: 0.28 }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        xAxis: ['低成本', '高成本'],
        yAxis: ['慢迭代', '快迭代'],
        points: [
          { label: '传统外包', x: 0.78, y: 0.24 },
          { label: '本地自动化', x: 0.24, y: 0.82, highlight: true }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var xAxis = validatePair(props.xAxis, 'xAxis');
      var yAxis = validatePair(props.yAxis, 'yAxis');
      var quads = validateQuads(props.quads);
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
      var quadNodes = [];
      if (quads) {
        var qRoles = ['quad-tl', 'quad-tr', 'quad-bl', 'quad-br'];
        quads.forEach(function (qText, idx) {
          var qEl = el('span', 'quad');
          qEl.classList.add('kf-quadrant-matrix-' + qRoles[idx]);
          qEl.textContent = qText;
          board.appendChild(qEl);
          quadNodes.push(qEl);
        });
      }

      var axisX = el('div', 'axis-x');
      var axisY = el('div', 'axis-y');
      board.appendChild(axisX);
      board.appendChild(axisY);

      var xl = el('span', 'axis-label', xAxis[0]);
      xl.classList.add('kf-quadrant-matrix-xlabel-l');
      var xr = el('span', 'axis-label', xAxis[1]);
      xr.classList.add('kf-quadrant-matrix-xlabel-r');
      var yt = el('span', 'axis-label', yAxis[1]);
      yt.classList.add('kf-quadrant-matrix-ylabel-t');
      var yb = el('span', 'axis-label', yAxis[0]);
      yb.classList.add('kf-quadrant-matrix-ylabel-b');
      board.appendChild(xl);
      board.appendChild(xr);
      board.appendChild(yt);
      board.appendChild(yb);
      var axisLabels = [xl, xr, yt, yb];

      var pointNodes = points.map(function (pt) {
        var pEl = el('div', 'point');
        if (pt.highlight) {
          pEl.classList.add('kf-quadrant-matrix-point-hot');
        }
        var flip = pt.x > 0.62;
        if (flip) {
          pEl.classList.add('kf-quadrant-matrix-point-flip');
        }
        var leftPct = 10 + pt.x * 80;
        var topPct = 90 - pt.y * 80;
        if (flip) {
          pEl.style.right = (100 - leftPct).toFixed(1) + '%';
          pEl.style.marginLeft = '0';
          pEl.style.marginRight = '-7px';
        } else {
          pEl.style.left = leftPct.toFixed(1) + '%';
        }
        pEl.style.top = topPct.toFixed(1) + '%';

        pEl.appendChild(el('span', 'dot'));
        pEl.appendChild(el('span', 'tag', pt.label));
        board.appendChild(pEl);
        return pEl;
      });

      panel.appendChild(board);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        axisX: axisX,
        axisY: axisY,
        axisLabels: axisLabels,
        quadNodes: quadNodes,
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
        n.axisX,
        { scaleX: 0 },
        { scaleX: 1, duration: d(0.2), ease: 'expo.out' },
        t(0.1)
      );
      tl.fromTo(
        n.axisY,
        { scaleY: 0 },
        { scaleY: 1, duration: d(0.2), ease: 'expo.out' },
        t(0.12)
      );

      n.axisLabels.forEach(function (lbl, i) {
        tl.fromTo(
          lbl,
          { opacity: 0 },
          { opacity: 1, duration: d(0.14), ease: 'power2.out' },
          t(0.2 + i * 0.025)
        );
      });

      n.quadNodes.forEach(function (qEl, i) {
        tl.fromTo(
          qEl,
          { opacity: 0 },
          { opacity: 1, duration: d(0.16), ease: 'power2.out' },
          t(0.22 + i * 0.025)
        );
      });

      var base = 0.32;
      var span = 0.44;
      var step = count > 1 ? span / (count - 1) : 0;

      n.pointNodes.forEach(function (pEl, i) {
        var s = base + i * step;
        tl.fromTo(
          pEl,
          { opacity: 0, scale: 0.65, y: -12 },
          { opacity: 1, scale: 1, y: 0, duration: d(0.2), ease: 'back.out(1.6)' },
          t(s)
        );
      });
    }
  });
})();
