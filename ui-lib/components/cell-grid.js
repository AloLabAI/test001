/*
  kf-cell-grid：占比点阵（移植并重构自 ai-video-edit-skill/CellGrid，MIT License）。
  面板浮现 → 点阵底格显现 → 目标占比格子逐格点亮，同时右侧大百分比与分数同步递增。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF cell-grid] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF cell-grid] ' + message);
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

  KF.define('cell-grid', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },

    doc: [
      '适用：将“部分占整体”具象化为点阵逐格点亮（如 40 小时里占 17 小时、100 人里仅 12 人），约 3.2s。',
      '不适用：单一百分比圆环（改用 ring-gauge）或离散实物堆叠（改用 stack-count）。',
      'props：total 必填 4–100 整数；lit 必填 0–total 整数；caption 必填说明文案；',
      '  cols 可选 4–10 整数（缺省自动按总量排布）；title 可选眉标标题（留空隐藏）。',
      '默认 dur：3.2。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 点阵浮现 → 前 lit 格逐格点亮，同时百分比与分数同步递增；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.2,
      variant: 'card',
      props: {
        title: '时间投入占比',
        total: 40,
        lit: 17,
        cols: 8,
        caption: '每周 40 小时里真正高产出的核心时段'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.2,
      variant: 'transparent',
      props: {
        total: 50,
        lit: 12,
        cols: 10,
        caption: '能稳定周更超过半年的创作者比例'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var total = props.total;
      if (typeof total !== 'number' || !isFinite(total) || Math.floor(total) !== total || total < 4 || total > 100) {
        fail('props.total 必填，且必须是 4–100 的整数');
      }
      var lit = props.lit;
      if (typeof lit !== 'number' || !isFinite(lit) || Math.floor(lit) !== lit || lit < 0 || lit > total) {
        fail('props.lit 必填，且必须是 0–' + total + ' 的整数');
      }
      var cols = props.cols;
      if (cols === undefined || cols === null) {
        cols = total <= 25 ? 5 : total <= 48 ? 8 : 10;
      } else if (typeof cols !== 'number' || !isFinite(cols) || Math.floor(cols) !== cols || cols < 4 || cols > 10) {
        fail('props.cols 必须是 4–10 的整数');
      }
      var title = optionalText(props.title, 'title');
      var caption = requiredText(props.caption, 'caption');

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var matrix = el('div', 'matrix');
      matrix.style.setProperty('--kf-cg-cols', String(cols));

      var hotCells = [];
      for (var i = 0; i < total; i++) {
        var cell = el('div', 'cell');
        var hot = el('span', 'cell-hot');
        cell.appendChild(hot);
        matrix.appendChild(cell);
        hotCells.push(hot);
      }
      panel.appendChild(matrix);

      var copy = el('div', 'copy');
      var titleText = null;
      if (title) {
        var titleEl = el('p', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        copy.appendChild(titleEl);
      }

      var pctRow = el('div', 'pct-row');
      var pctEl = el('span', 'pct', '0');
      pctRow.appendChild(pctEl);
      pctRow.appendChild(el('span', 'pct-sign', '%'));
      copy.appendChild(pctRow);

      var ratioEl = el('p', 'ratio', '0 / ' + total);
      copy.appendChild(ratioEl);

      var captionEl = el('p', 'caption', caption);
      copy.appendChild(captionEl);

      panel.appendChild(copy);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        matrix: matrix,
        hotCells: hotCells,
        titleText: titleText,
        pctEl: pctEl,
        ratioEl: ratioEl,
        captionEl: captionEl,
        total: total,
        lit: lit
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.16), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.matrix,
        { opacity: 0, scale: 0.94 },
        { opacity: 1, scale: 1, duration: d(0.18), ease: 'power3.out' },
        t(0.06)
      );

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.18), ease: 'expo.out' },
          t(0.12)
        );
      }

      var clock = { count: 0 };
      function syncGrid() {
        var cur = Math.max(0, Math.min(n.lit, clock.count));
        var shownInt = Math.round(cur);
        for (var i = 0; i < n.hotCells.length; i++) {
          var cellHot = n.hotCells[i];
          if (i < cur) {
            var alpha = Math.min(1, cur - i);
            cellHot.style.opacity = alpha.toFixed(3);
          } else {
            cellHot.style.opacity = '0';
          }
        }
        var pct = Math.round((cur / n.total) * 100);
        n.pctEl.textContent = String(pct);
        n.ratioEl.textContent = shownInt + ' / ' + n.total;
      }
      syncGrid();

      tl.fromTo(
        clock,
        { count: 0 },
        { count: n.lit, duration: d(0.58), ease: 'power2.out', onUpdate: syncGrid },
        t(0.2)
      );

      tl.fromTo(
        n.captionEl,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: d(0.18), ease: 'power2.out' },
        t(0.32)
      );
    }
  });
})();
