/*
  kf-bar-chart-grow：柱状图增长（移植并重构自 hyperframes-motion-library，MIT License）。
  标题遮罩升起 → 基线横向铺开 → 网格与刻度淡入 → 柱体错峰纵向生长 → 顶部数值浮现。
  仅写入外部暂停态 tl 的 [at, at + dur]，兼容 MIT KFTimeline 与 GSAP 双引擎，不含退场动画。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF bar-chart-grow] 请先加载 kf.js');
  }

  var GRID_STEPS = 4;

  function fail(message) {
    throw new Error('[KF bar-chart-grow] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function formatValue(value, decimals) {
    var fixed = Math.abs(value).toFixed(decimals);
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var sign = value < 0 ? '-' : '';
    return sign + parts.join('.');
  }

  function niceCeiling(rawMax) {
    if (rawMax <= 0) {
      return 100;
    }
    var padded = rawMax * 1.18;
    var mag = Math.pow(10, Math.floor(Math.log10(padded)));
    var norm = padded / mag;
    var step = norm <= 1.2 ? 1.2 : norm <= 1.6 ? 1.6 : norm <= 2 ? 2 : norm <= 2.4 ? 2.4 : norm <= 3.2 ? 3.2 : norm <= 4 ? 4 : norm <= 5 ? 5 : norm <= 6 ? 6 : norm <= 8 ? 8 : 10;
    return step * mag;
  }

  function validateItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 7) {
      fail('props.items 必填，且必须是包含 2–7 项的数组');
    }
    return raw.map(function (item, idx) {
      if (!item || typeof item !== 'object') {
        fail('props.items[' + idx + '] 必须是对象');
      }
      var label = requiredText(item.label, 'items[' + idx + '].label');
      if (typeof item.value !== 'number' || !Number.isFinite(item.value) || item.value < 0) {
        fail('props.items[' + idx + '].value 必须是大于或等于 0 的有限数字');
      }
      if (item.highlight !== undefined && typeof item.highlight !== 'boolean') {
        fail('props.items[' + idx + '].highlight 必须是布尔值');
      }
      return {
        label: label,
        value: item.value,
        highlight: item.highlight === true
      };
    });
  }

  KF.define('bar-chart-grow', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：口播展示 2–7 组分类数值的横向对比与高低落差（季度业绩、渠道占比、各版本耗时/得分对比等），约 3.0s。',
      '不适用：单一数字滚动（改用 number-roll）、连续趋势变化（改用折线图）或超过 7 项的明细长表。',
      'props：title 必填字符串；items 必填 2–7 项数组 [{ label, value, highlight? }]（value 为非负有限数字）；subtitle / unit 可选字符串（留空隐藏）；decimals 可选 0–2 整数（默认 0）；highlightMax 可选布尔（默认 true，当 items 未显式标记 highlight 时自动高亮最大值柱体）。',
      '默认 dur：3.0。variants：card（默认带表面卡片）/ transparent（无底盒，适合直接浮在网格背景上）。',
      '节奏：标题遮罩升起 → 基线铺开 → 网格淡入 → 柱体错峰生长 → 顶部数值浮现；单轮止于终态，不含退场。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        title: '2025 年度业绩对比',
        subtitle: '各季度核心业务营收（万元）',
        unit: '',
        decimals: 0,
        items: [
          { label: 'Q1', value: 45 },
          { label: 'Q2', value: 72 },
          { label: 'Q3', value: 58 },
          { label: 'Q4', value: 91, highlight: true },
          { label: '全年均值', value: 66 }
        ]
      }
    },

    demoAlt: {
      at: 0.5,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: 'AI 工作流提效对比',
        subtitle: '单期视频平均制作耗时（小时）',
        unit: 'h',
        decimals: 1,
        highlightMax: false,
        items: [
          { label: '传统手剪', value: 8.5 },
          { label: '半自动模板', value: 4.2 },
          { label: '脚本编排', value: 2.4 },
          { label: 'AI 导演流', value: 1.1, highlight: true }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var title = requiredText(props.title, 'title');
      var subtitle = optionalText(props.subtitle, 'subtitle', '');
      var unit = optionalText(props.unit, 'unit', '');
      var decimals = props.decimals === undefined ? 0 : props.decimals;
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 2) {
        fail('props.decimals 必须是 0–2 的整数');
      }
      var highlightMax = props.highlightMax === undefined ? true : props.highlightMax;
      if (typeof highlightMax !== 'boolean') {
        fail('props.highlightMax 必须是布尔值');
      }

      var items = validateItems(props.items);
      var hasExplicitHot = items.some(function (it) { return it.highlight; });
      var rawMax = items.reduce(function (m, it) { return it.value > m ? it.value : m; }, 0);
      var ceiling = niceCeiling(rawMax);

      if (!hasExplicitHot && highlightMax && rawMax > 0) {
        for (var h = 0; h < items.length; h += 1) {
          if (items[h].value === rawMax) {
            items[h].highlight = true;
            break;
          }
        }
      }

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var head = el('div', 'head');
      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      head.appendChild(titleEl);

      var subEl = el('p', 'subtitle', subtitle);
      if (!subtitle) {
        subEl.hidden = true;
      }
      head.appendChild(subEl);
      panel.appendChild(head);

      var chart = el('div', 'chart');
      var plotRow = el('div', 'plot-row');

      var yAxis = el('div', 'y-axis');
      var plot = el('div', 'plot');
      var grid = el('div', 'grid');
      var gridLines = [];
      var yTicks = [];

      for (var g = 0; g <= GRID_STEPS; g += 1) {
        var frac = g / GRID_STEPS; // 0 = top, 1 = bottom
        var tickVal = ceiling * (1 - frac);
        var topPct = (frac * 100).toFixed(2) + '%';

        var tick = el('span', 'y-tick', formatValue(tickVal, decimals));
        tick.style.top = topPct;
        yAxis.appendChild(tick);
        yTicks.push(tick);

        if (g < GRID_STEPS) {
          var line = el('div', 'grid-line');
          line.style.top = topPct;
          grid.appendChild(line);
          gridLines.push(line);
        }
      }

      var baseline = el('div', 'baseline');
      var barsWrap = el('div', 'bars');
      barsWrap.style.gridTemplateColumns = 'repeat(' + items.length + ', minmax(0, 1fr))';

      var xRow = el('div', 'x-row');
      xRow.appendChild(el('span', 'x-spacer'));
      var xLabelsWrap = el('div', 'x-labels');
      xLabelsWrap.style.gridTemplateColumns = 'repeat(' + items.length + ', minmax(0, 1fr))';

      var barFills = [];
      var barVals = [];
      var xLabels = [];

      items.forEach(function (item) {
        var pct = ceiling > 0 ? Math.max(0, Math.min(92, (item.value / ceiling) * 100)) : 0;

        var col = el('div', 'col');
        var valEl = el(
          'span',
          item.highlight ? 'bar-val bar-val-hot' : 'bar-val',
          formatValue(item.value, decimals) + unit
        );
        var barBox = el('div', 'bar-box');
        barBox.style.height = pct.toFixed(2) + '%';

        var barFill = el('div', item.highlight ? 'bar-fill bar-fill-hot' : 'bar-fill');
        barBox.appendChild(barFill);

        col.appendChild(valEl);
        col.appendChild(barBox);
        barsWrap.appendChild(col);

        var xLabel = el('span', item.highlight ? 'x-label x-label-hot' : 'x-label', item.label);
        xLabelsWrap.appendChild(xLabel);

        barFills.push(barFill);
        barVals.push(valEl);
        xLabels.push(xLabel);
      });

      plot.appendChild(grid);
      plot.appendChild(barsWrap);
      plot.appendChild(baseline);
      plotRow.appendChild(yAxis);
      plotRow.appendChild(plot);

      xRow.appendChild(xLabelsWrap);
      chart.appendChild(plotRow);
      chart.appendChild(xRow);

      panel.appendChild(chart);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        subEl: subEl,
        hasSubtitle: Boolean(subtitle),
        baseline: baseline,
        gridLines: gridLines,
        yTicks: yTicks,
        barFills: barFills,
        barVals: barVals,
        xLabels: xLabels
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.barFills.length;

      function t(ratio) {
        return at + dur * ratio;
      }
      function d(ratio) {
        return dur * ratio;
      }

      // 1. 面板柔和落位
      tl.fromTo(
        n.panel,
        { opacity: 0, yPercent: 2.5 },
        { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power2.out' },
        t(0)
      );

      // 2. 标题遮罩升起 + 副标题淡入
      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.24), ease: 'expo.out' },
        t(0.04)
      );

      if (n.hasSubtitle) {
        tl.fromTo(
          n.subEl,
          { opacity: 0, yPercent: 28 },
          { opacity: 1, yPercent: 0, duration: d(0.16), ease: 'power2.out' },
          t(0.12)
        );
      }

      // 3. 基线横向生长 + 网格线与 Y 轴刻度错峰淡入
      tl.fromTo(
        n.baseline,
        { scaleX: 0 },
        { scaleX: 1, duration: d(0.22), ease: 'power3.inOut' },
        t(0.14)
      );

      tl.fromTo(
        n.gridLines,
        { opacity: 0 },
        { opacity: 1, duration: d(0.14), stagger: d(0.025), ease: 'none' },
        t(0.18)
      );

      tl.fromTo(
        n.yTicks,
        { opacity: 0 },
        { opacity: 1, duration: d(0.12), stagger: d(0.02), ease: 'none' },
        t(0.2)
      );

      // 4. 柱体错峰生长 + 顶部数值浮现 + X 轴标签淡入
      var barStartBase = 0.26;
      var barStaggerSpan = 0.24;
      var barStep = count > 1 ? barStaggerSpan / (count - 1) : 0;
      var barGrowDur = 0.34;
      var valDur = 0.16;

      for (var i = 0; i < count; i += 1) {
        var bStart = barStartBase + i * barStep;
        tl.fromTo(
          n.barFills[i],
          { scaleY: 0 },
          { scaleY: 1, duration: d(barGrowDur), ease: 'expo.out' },
          t(bStart)
        );

        var vStart = Math.min(0.84, bStart + barGrowDur * 0.62);
        tl.fromTo(
          n.barVals[i],
          { opacity: 0, yPercent: 32 },
          { opacity: 1, yPercent: 0, duration: d(valDur), ease: 'power2.out' },
          t(vStart)
        );

        tl.fromTo(
          n.xLabels[i],
          { opacity: 0, yPercent: 18 },
          { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.32 + i * (0.14 / Math.max(1, count - 1)))
        );
      }
    }
  });
})();
