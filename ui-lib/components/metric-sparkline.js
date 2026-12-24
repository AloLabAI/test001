/*
  kf-metric-sparkline：单一核心指标巨数 + 嵌入式迷你趋势折线 + 涨跌锁定徽章。
  大数滚动与迷你折线同步推进，落定瞬间解锁单位与涨跌芯片。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF metric-sparkline] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF metric-sparkline] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.6;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function requiredText(v, field) {
    if (typeof v !== 'string' || !v.trim()) fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
  }

  function formatNumber(n, decimals) {
    var fixed = decimals > 0 ? n.toFixed(decimals) : String(Math.round(n));
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  KF.define('metric-sparkline', {
    variants: ['card', 'transparent'],
    defaults: { dur: 2.8, variant: 'card' },

    doc: [
      '适用：展示单一核心业务/增长指标及其近期走势（巨号数字滚动 + 嵌入式迷你折线同步绘制 + 落定瞬间解锁涨跌徽章），约 2.8s。',
      '不适用：需要多条完整坐标轴曲线对比（改用 line-chart）或 2–4 个并列指标（改用 kpi-row）。',
      '何时选哪个变体：',
      '  - card：带面板底盒的标准数据卡，适合分屏或画中画主舞台；',
      '  - transparent：无底盒轻透模式，适合全屏真人侧边负空间（overlay-left/right）或 sidecar。',
      'props：label 必填指标名；value 必填终值有限数字；points 必填 4–12 个有限数字数组（趋势点）；from（默认 0）/ prefix / unit / decimals（0–2）/ delta（如 "+42%"）/ trend（up|down|flat）/ note 可选。',
      '默认 dur：2.8。节奏：标签显影 → 大数滚动与折线同步从左绘出 → 数据点逐个亮起 → 数字落定瞬间单位与涨跌芯片弹锁。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.8,
      variant: 'card',
      props: {
        label: '30 天平均完播率',
        from: 0,
        value: 67.4,
        decimals: 1,
        unit: '%',
        delta: '+24.8%',
        trend: 'up',
        points: [28, 32, 36, 44, 51, 59, 67.4],
        note: '近 7 期持续攀升，无单期回撤'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 2.6,
      variant: 'transparent',
      props: {
        label: '单期剪辑耗时',
        from: 180,
        value: 24,
        unit: 'min',
        delta: '-86%',
        trend: 'down',
        points: [180, 145, 110, 72, 42, 24]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var label = requiredText(props.label, 'label');
      if (typeof props.value !== 'number' || !Number.isFinite(props.value)) {
        fail('props.value 必填且必须是有限数字');
      }
      var value = props.value;
      var from = typeof props.from === 'number' && Number.isFinite(props.from) ? props.from : 0;
      var decimals = typeof props.decimals === 'number' && Number.isInteger(props.decimals) && props.decimals >= 0 && props.decimals <= 2
        ? props.decimals
        : (Number.isInteger(value) && Number.isInteger(from) ? 0 : 1);
      var prefix = optionalText(props.prefix, 'prefix', '');
      var unit = optionalText(props.unit, 'unit', '');
      var delta = optionalText(props.delta, 'delta', '');
      var trend = optionalText(props.trend, 'trend', 'up');
      var note = optionalText(props.note, 'note', '');

      if (!Array.isArray(props.points) || props.points.length < 4 || props.points.length > 12) {
        fail('props.points 必填，且必须是长度 4–12 的有限数字数组');
      }
      var points = props.points.map(function (v, i) {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          fail('props.points[' + i + '] 必须是有限数字');
        }
        return v;
      });

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var head = el('div', 'head');
      head.appendChild(el('span', 'label', label));
      var arrowChar = trend === 'down' ? '▼ ' : trend === 'flat' ? '• ' : '▲ ';
      var deltaEl = el('span', 'delta', delta ? arrowChar + delta : '');
      deltaEl.hidden = !delta;
      head.appendChild(deltaEl);
      card.appendChild(head);

      var numRow = el('div', 'num-row');
      var prefixEl = el('span', 'prefix', prefix);
      prefixEl.hidden = !prefix;
      var valEl = el('span', 'value', formatNumber(from, decimals));
      var unitEl = el('span', 'unit', unit);
      unitEl.hidden = !unit;
      numRow.appendChild(prefixEl);
      numRow.appendChild(valEl);
      numRow.appendChild(unitEl);
      card.appendChild(numRow);

      // Build sparkline SVG (viewBox 320 x 84)
      var W = 320;
      var H = 84;
      var padX = 8;
      var padY = 12;
      var minV = Math.min.apply(null, points);
      var maxV = Math.max.apply(null, points);
      var span = Math.max(1e-6, maxV - minV);
      var coords = points.map(function (v, idx) {
        var x = padX + (idx / (points.length - 1)) * (W - padX * 2);
        var y = H - padY - ((v - minV) / span) * (H - padY * 2);
        return { x: x, y: y };
      });

      var lineD = 'M ' + coords[0].x.toFixed(2) + ' ' + coords[0].y.toFixed(2);
      for (var i = 1; i < coords.length; i += 1) {
        lineD += ' L ' + coords[i].x.toFixed(2) + ' ' + coords[i].y.toFixed(2);
      }
      var areaD = lineD + ' L ' + coords[coords.length - 1].x.toFixed(2) + ' ' + (H - 4) +
        ' L ' + coords[0].x.toFixed(2) + ' ' + (H - 4) + ' Z';

      var sparkWrap = el('div', 'spark-wrap');
      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, fill: 'none', class: 'kf-metric-sparkline-svg', 'aria-hidden': 'true' });
      svg.appendChild(svgEl('line', { x1: padX, y1: H - 4, x2: W - padX, y2: H - 4, class: 'kf-metric-sparkline-base' }));

      var areaPath = svgEl('path', { d: areaD, class: 'kf-metric-sparkline-area' });
      svg.appendChild(areaPath);

      var linePath = svgEl('path', {
        d: lineD,
        pathLength: '100',
        'stroke-dasharray': '100',
        'stroke-dashoffset': '100',
        class: 'kf-metric-sparkline-path'
      });
      svg.appendChild(linePath);

      var dotEls = coords.map(function (pt, idx) {
        var isLast = idx === coords.length - 1;
        var c = svgEl('circle', {
          cx: pt.x.toFixed(2),
          cy: pt.y.toFixed(2),
          r: isLast ? '5.2' : '3.4',
          class: isLast ? 'kf-metric-sparkline-dot-end' : 'kf-metric-sparkline-dot'
        });
        svg.appendChild(c);
        return c;
      });

      sparkWrap.appendChild(svg);
      card.appendChild(sparkWrap);

      var noteEl = el('p', 'note', note);
      noteEl.hidden = !note;
      card.appendChild(noteEl);

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        valEl: valEl,
        unitEl: unitEl,
        deltaEl: deltaEl,
        linePath: linePath,
        areaPath: areaPath,
        dotEls: dotEls,
        noteEl: noteEl,
        from: from,
        value: value,
        decimals: decimals
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var cardP = easeOutCubic(clamp01(u / 0.16));
        n.card.style.opacity = cardP.toFixed(3);
        n.card.style.transform = 'translateY(' + lerp(16, 0, cardP).toFixed(2) + 'px)';

        var rollP = easeOutCubic(clamp01((u - 0.08) / 0.54));
        var cur = lerp(n.from, n.value, rollP);
        n.valEl.textContent = formatNumber(cur, n.decimals);

        var lineP = easeOutCubic(clamp01((u - 0.12) / 0.48));
        n.linePath.setAttribute('stroke-dashoffset', ((1 - lineP) * 100).toFixed(2));
        n.areaPath.style.opacity = (lineP * 0.92).toFixed(3);

        var count = n.dotEls.length;
        for (var i = 0; i < count; i += 1) {
          var threshold = count > 1 ? i / (count - 1) : 1;
          var dp = clamp01((lineP - threshold * 0.92) / 0.14);
          n.dotEls[i].style.opacity = dp.toFixed(3);
        }

        // Unit + delta unlock right when count settles
        var lockP = easeOutBack(clamp01((u - 0.62) / 0.18));
        if (!n.unitEl.hidden) {
          n.unitEl.style.opacity = clamp01((u - 0.62) / 0.10).toFixed(3);
          n.unitEl.style.transform = 'translateY(' + lerp(8, 0, lockP).toFixed(2) + 'px)';
        }
        if (!n.deltaEl.hidden) {
          n.deltaEl.style.opacity = clamp01((u - 0.64) / 0.10).toFixed(3);
          n.deltaEl.style.transform = 'scale(' + lerp(0.82, 1, lockP).toFixed(4) + ')';
        }
        if (!n.noteEl.hidden) {
          var np = easeOutCubic(clamp01((u - 0.72) / 0.16));
          n.noteEl.style.opacity = np.toFixed(3);
          n.noteEl.style.transform = 'translateY(' + lerp(6, 0, np).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
