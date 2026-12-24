/*
  kf-rank-bars：横向排名条形榜（移植并重构自 ai-video-edit-skill/Ranked，MIT License）。
  面板浮现 → 标题升起 → 从末名往上逐行滑入并增长条形与数值 → 第一名压轴高亮。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF rank-bars] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF rank-bars] ' + message);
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

  function validateRows(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) {
      fail('props.rows 必填，且必须是包含 2–6 项的数组');
    }
    var hasExplicitHot = false;
    var list = raw.map(function (r, i) {
      if (!r || typeof r !== 'object') {
        fail('props.rows[' + i + '] 必须是对象');
      }
      if (typeof r.value !== 'number' || !isFinite(r.value) || r.value < 0) {
        fail('props.rows[' + i + '].value 必须是非负有限数字');
      }
      if (r.highlight) {
        hasExplicitHot = true;
      }
      return {
        label: requiredText(r.label, 'rows[' + i + '].label'),
        value: r.value,
        unit: optionalText(r.unit, 'rows[' + i + '].unit'),
        sub: optionalText(r.sub, 'rows[' + i + '].sub'),
        logoSrc: optionalText(r.logoSrc, 'rows[' + i + '].logoSrc'),
        media: r.media !== undefined ? r.media : optionalText(r.logoSrc, 'rows[' + i + '].logoSrc'),
        highlight: Boolean(r.highlight)
      };
    });
    if (!hasExplicitHot) {
      list[0].highlight = true;
    }
    return list;
  }

  KF.define('rank-bars', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },
    mediaPolicy: 'optional',
    mediaSlots: ['rows[].media', 'rows[].logoSrc'],

    doc: [
      '适用：Top N 榜单、工具/模型跑分、渠道占比排行（2–6 项，适合中文长名称），约 3.4s。',
      '不适用：时间趋势柱状对比（改用 bar-chart-grow）或 2–4 个独立指标（改用 kpi-row）。',
      'props：title 必填字符串；rows 必填 2–6 项（从第 1 名往下排）：',
      '  { label: string, value: number, unit?: string, sub?: string, logoSrc?: string, highlight?: boolean }；decimals 可选 0–2（默认 0）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 从最后一名往上依次滑入并同步拉伸条形与滚动数值 → 第一名压轴锁定；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '口播留存贡献排行',
        rows: [
          { label: '前 3 秒开场钩子', value: 94, unit: '分', sub: '决定是否划走' },
          { label: '信息卡片节奏锚点', value: 82, unit: '分', sub: '降低纯听觉疲劳' },
          { label: '核心金句视觉强调', value: 71, unit: '分', sub: '提升转发收藏率' },
          { label: '背景音乐情绪推进', value: 58, unit: '分', sub: '辅助转场衔接' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '单期制作耗时分布',
        decimals: 1,
        rows: [
          { label: '脚本与分镜打磨', value: 3.5, unit: 'h' },
          { label: '口播录制与粗剪', value: 1.8, unit: 'h' },
          { label: '动效编排与渲染', value: 0.6, unit: 'h', highlight: true }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var rows = validateRows(props.rows);
      var decimals = props.decimals === undefined ? 0 : props.decimals;
      if (typeof decimals !== 'number' || !isFinite(decimals) || decimals < 0 || decimals > 2 || Math.floor(decimals) !== decimals) {
        fail('props.decimals 必须是 0–2 的整数');
      }

      var maxVal = 0;
      rows.forEach(function (r) {
        if (r.value > maxVal) maxVal = r.value;
      });
      if (maxVal <= 0) maxVal = 1;

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      panel.appendChild(titleEl);

      var listEl = el('div', 'list');
      var rowNodes = rows.map(function (r, idx) {
        var rowEl = el('div', 'row');
        if (r.highlight) {
          rowEl.classList.add('kf-rank-bars-row-hot');
        }
        rowEl.appendChild(el('span', 'rank', String(idx + 1)));

        var meta = el('div', 'meta');
        var rowMedia = r.media !== undefined ? r.media : r.logoSrc;
        var hasRowMedia = Boolean(KF.normalizeMediaInput && KF.normalizeMediaInput(rowMedia));
        if (hasRowMedia) {
          var nameRow = el('div', 'name-row');
          KF.mountMedia(nameRow, rowMedia, {
            className: 'kf-rank-bars-logo',
            fit: 'contain',
            alt: ''
          });
          nameRow.appendChild(el('p', 'name', r.label));
          meta.appendChild(nameRow);
        } else {
          meta.appendChild(el('p', 'name', r.label));
        }
        if (r.sub) {
          meta.appendChild(el('p', 'sub', r.sub));
        }
        rowEl.appendChild(meta);

        var track = el('div', 'track');
        var fill = el('span', 'fill');
        track.appendChild(fill);
        rowEl.appendChild(track);

        var valEl = el('span', 'val', (0).toFixed(decimals) + r.unit);
        rowEl.appendChild(valEl);

        listEl.appendChild(rowEl);
        return {
          rowEl: rowEl,
          fill: fill,
          valEl: valEl,
          value: r.value,
          unit: r.unit,
          ratio: r.value / maxVal
        };
      });

      panel.appendChild(listEl);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        rowNodes: rowNodes,
        decimals: decimals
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

      // 从末名往上依次出场，第一名压轴
      var base = 0.18;
      var span = 0.44;
      var step = count > 1 ? span / (count - 1) : 0;

      n.rowNodes.forEach(function (rn, i) {
        var order = count - 1 - i;
        var s = base + order * step;

        tl.fromTo(
          rn.rowEl,
          { opacity: 0, x: -24 },
          { opacity: 1, x: 0, duration: d(0.16), ease: 'power3.out' },
          t(s)
        );

        tl.fromTo(
          rn.fill,
          { scaleX: 0 },
          { scaleX: rn.ratio, duration: d(0.28), ease: 'expo.out' },
          t(Math.min(0.7, s + 0.05))
        );

        var numClock = { v: 0 };
        function syncVal() {
          rn.valEl.textContent = numClock.v.toFixed(n.decimals) + rn.unit;
        }
        syncVal();
        tl.fromTo(
          numClock,
          { v: 0 },
          { v: rn.value, duration: d(0.28), ease: 'power2.out', onUpdate: syncVal },
          t(Math.min(0.7, s + 0.05))
        );
      });
    }
  });
})();
