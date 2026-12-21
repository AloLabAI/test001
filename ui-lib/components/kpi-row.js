/*
  kf-kpi-row：多指标 KPI 横排（移植并重构自 ai-video-edit-skill/KpiRow，MIT License）。
  面板浮现 → 2–4 个核心指标依次上浮滚动递增 → 弧形手绘下划线逐项描出。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF kpi-row] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF kpi-row] ' + message);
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

  function validateStats(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.stats 必填，且必须是包含 2–4 项指标的数组');
    }
    return raw.map(function (item, i) {
      if (!item || typeof item !== 'object') {
        fail('props.stats[' + i + '] 必须是对象');
      }
      if (typeof item.value !== 'number' || !isFinite(item.value)) {
        fail('props.stats[' + i + '].value 必须是有限数字');
      }
      var decimals = item.decimals === undefined ? 0 : item.decimals;
      if (typeof decimals !== 'number' || !isFinite(decimals) || decimals < 0 || decimals > 3 || Math.floor(decimals) !== decimals) {
        fail('props.stats[' + i + '].decimals 必须是 0–3 的整数');
      }
      return {
        value: item.value,
        label: requiredText(item.label, 'stats[' + i + '].label'),
        prefix: optionalText(item.prefix, 'stats[' + i + '].prefix'),
        suffix: optionalText(item.suffix, 'stats[' + i + '].suffix'),
        decimals: decimals,
        highlight: Boolean(item.highlight)
      };
    });
  }

  function formatNumber(n, decimals) {
    var fixed = n.toFixed(decimals);
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  KF.define('kpi-row', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：口播并列展示 2–4 个核心指标数字（增长、营收、留存、效率、规模等），约 3.0s。',
      '不适用：单一数字特写（改用 number-roll 或 split-flap）或 5 项以上榜单（改用 rank-bars）。',
      'props：title 可选标题（留空隐藏）；stats 必填 2–4 项对象：',
      '  { value: number, label: string, prefix?: string, suffix?: string, decimals?: 0..3, highlight?: boolean }。',
      '默认 dur：3.0。variants：card（默认）/ transparent。',
      '节奏：面板浮入 → 各指标错峰上浮并滚动计数 → 底部弧形强调线逐项描出；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        title: '自动化改版核心成效',
        stats: [
          { value: 120, suffix: '万', label: '首月自然播放' },
          { value: 68.5, suffix: '%', decimals: 1, label: '平均完播率', highlight: true },
          { value: 40, prefix: '-', suffix: '%', label: '单期制作耗时' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.0,
      variant: 'transparent',
      props: {
        stats: [
          { value: 24, suffix: 'x', label: '渲染吞吐提升', highlight: true },
          { value: 0, suffix: '元', label: '商业授权成本' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var stats = validateStats(props.stats);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        panel.appendChild(titleEl);
      }

      var grid = el('div', 'grid');
      grid.style.setProperty('--kf-kpi-cols', String(stats.length));
      if (stats.length === 4) {
        grid.classList.add('kf-kpi-row-grid-quad');
      }

      var items = stats.map(function (stat, i) {
        var itemEl = el('div', 'item');
        if (stat.highlight) {
          itemEl.classList.add('kf-kpi-row-item-hot');
        }

        var divider = null;
        if (i > 0) {
          divider = el('span', 'divider');
          itemEl.appendChild(divider);
        }

        var numRow = el('div', 'num-row');
        if (stat.prefix) {
          numRow.appendChild(el('span', 'pre', stat.prefix));
        }
        var valEl = el('span', 'val', formatNumber(0, stat.decimals));
        numRow.appendChild(valEl);
        if (stat.suffix) {
          numRow.appendChild(el('span', 'suf', stat.suffix));
        }
        itemEl.appendChild(numRow);

        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 120 16');
        svg.setAttribute('class', 'kf-kpi-row-underline');
        var path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', 'M 6 11 Q 60 2 114 9');
        path.setAttribute('pathLength', '100');
        path.setAttribute('stroke-dasharray', '100');
        path.setAttribute('stroke-dashoffset', '100');
        path.setAttribute('class', 'kf-kpi-row-underline-path');
        svg.appendChild(path);
        itemEl.appendChild(svg);

        var labelEl = el('p', 'label', stat.label);
        itemEl.appendChild(labelEl);

        grid.appendChild(itemEl);
        return {
          stat: stat,
          itemEl: itemEl,
          divider: divider,
          valEl: valEl,
          path: path
        };
      });

      panel.appendChild(grid);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        items: items
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.items.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.16), ease: 'power3.out' },
        t(0)
      );

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.18), ease: 'expo.out' },
          t(0.06)
        );
      }

      var base = 0.14;
      var span = 0.32;
      var step = count > 1 ? span / (count - 1) : 0;

      n.items.forEach(function (it, i) {
        var s = base + i * step;

        if (it.divider) {
          tl.fromTo(
            it.divider,
            { scaleY: 0, opacity: 0 },
            { scaleY: 1, opacity: 1, duration: d(0.16), ease: 'power2.out' },
            t(Math.max(0.08, s - 0.04))
          );
        }

        tl.fromTo(
          it.itemEl,
          { opacity: 0, y: 24 },
          { opacity: 1, y: 0, duration: d(0.18), ease: 'power3.out' },
          t(s)
        );

        var numClock = { val: 0 };
        function syncNum() {
          it.valEl.textContent = formatNumber(numClock.val, it.stat.decimals);
        }
        syncNum();
        tl.fromTo(
          numClock,
          { val: 0 },
          { val: it.stat.value, duration: d(0.36), ease: 'power2.out', onUpdate: syncNum },
          t(s + 0.04)
        );

        var lineClock = { offset: 100 };
        function syncLine() {
          it.path.setAttribute('stroke-dashoffset', lineClock.offset.toFixed(2));
        }
        syncLine();
        tl.fromTo(
          lineClock,
          { offset: 100 },
          { offset: 0, duration: d(0.22), ease: 'expo.out', onUpdate: syncLine },
          t(Math.min(0.76, s + 0.24))
        );
      });
    }
  });
})();
