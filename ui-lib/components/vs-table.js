/*
  kf-vs-table：多方案对照表（移植并重构自 ai-video-edit-skill/VsTable，MIT License）。
  面板浮现 → 表头列亮起 → 各维度行分割线展开与名称滑入 → 单元格打勾/打叉/数值逐格弹出。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF vs-table] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF vs-table] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function validateCols(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.cols 必填，且必须是包含 2–4 列的数组');
    }
    return raw.map(function (c, i) {
      if (typeof c === 'string') {
        return { label: requiredText(c, 'cols[' + i + ']'), highlight: false };
      }
      if (!c || typeof c !== 'object') {
        fail('props.cols[' + i + '] 必须是字符串或对象');
      }
      return {
        label: requiredText(c.label, 'cols[' + i + '].label'),
        highlight: Boolean(c.highlight)
      };
    });
  }

  function validateRows(raw, colCount) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      fail('props.rows 必填，且必须是包含 2–5 行的数组');
    }
    return raw.map(function (r, i) {
      if (!r || typeof r !== 'object') {
        fail('props.rows[' + i + '] 必须是对象');
      }
      var label = requiredText(r.label, 'rows[' + i + '].label');
      if (!Array.isArray(r.cells) || r.cells.length !== colCount) {
        fail('props.rows[' + i + '].cells 长度必须等于 cols 长度 (' + colCount + ')');
      }
      var cells = r.cells.map(function (cell, j) {
        if (typeof cell === 'boolean') {
          return cell;
        }
        if (typeof cell === 'string' && cell.trim() !== '') {
          return cell.trim();
        }
        fail('props.rows[' + i + '].cells[' + j + '] 必须是 boolean 或非空字符串');
      });
      return { label: label, cells: cells };
    });
  }

  KF.define('vs-table', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：2–4 个产品、方案或套餐按 2–5 个维度逐项对比（支持打勾/打叉与短文案），约 3.4s。',
      '不适用：简单 A vs B 观点对照（改用 comparison-split）或单列清单（改用 checklist-pop）。',
      'props：title 可选；corner 可选左上角维度列标题（默认 对比维度）；',
      '  cols 必填 2–4 项（字符串或 { label, highlight?: boolean }）；',
      '  rows 必填 2–5 项（{ label, cells: (boolean|string)[] }，cells 长度等于 cols）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 表头出现 → 每行分割线展开与名称滑入 → 单元格逐格弹出；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '三套视频制作方案横评',
        corner: '核心能力',
        cols: [
          { label: '传统剪辑' },
          { label: '在线模板' },
          { label: '本地组件库', highlight: true }
        ],
        rows: [
          { label: '100% 商用合规', cells: [true, false, true] },
          { label: '离线稳定出片', cells: [true, false, true] },
          { label: 'AI 一键改版', cells: [false, true, true] },
          { label: '单期耗时', cells: ['6 小时', '1 小时', '20 分钟'] }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        corner: '版本对比',
        cols: [
          { label: '基础版' },
          { label: '专业版', highlight: true }
        ],
        rows: [
          { label: '16:9 / 9:16 双画幅', cells: [true, true] },
          { label: '自定义皮肤令牌', cells: [false, true] },
          { label: '批量命令行渲染', cells: [false, true] }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title', '');
      var corner = optionalText(props.corner, 'corner', '对比维度');
      var cols = validateCols(props.cols);
      var rows = validateRows(props.rows, cols.length);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        panel.appendChild(titleEl);
      }

      var table = el('div', 'table');
      table.style.setProperty('--kf-vs-cols', String(cols.length));

      var head = el('div', 'head');
      var blankTh = el('div', 'th');
      blankTh.classList.add('kf-vs-table-th-blank');
      blankTh.textContent = corner;
      head.appendChild(blankTh);

      var thNodes = cols.map(function (c) {
        var th = el('div', 'th', c.label);
        if (c.highlight) {
          th.classList.add('kf-vs-table-col-hot');
        }
        head.appendChild(th);
        return th;
      });
      table.appendChild(head);

      var rowNodes = rows.map(function (r) {
        var rowEl = el('div', 'row');
        var rule = el('span', 'rule');
        rowEl.appendChild(rule);

        var labelEl = el('div', 'label', r.label);
        rowEl.appendChild(labelEl);

        var cellInners = r.cells.map(function (val, j) {
          var cellEl = el('div', 'cell');
          if (cols[j].highlight) {
            cellEl.classList.add('kf-vs-table-col-hot');
          }
          var inner;
          if (typeof val === 'boolean') {
            inner = el('span', 'mark', val ? '✓' : '×');
            inner.classList.add(val ? 'kf-vs-table-mark-yes' : 'kf-vs-table-mark-no');
          } else {
            inner = el('span', 'text', val);
          }
          cellEl.appendChild(inner);
          rowEl.appendChild(cellEl);
          return inner;
        });

        table.appendChild(rowEl);
        return {
          rule: rule,
          labelEl: labelEl,
          cellInners: cellInners
        };
      });

      panel.appendChild(table);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        thNodes: thNodes,
        rowNodes: rowNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var rowCount = n.rowNodes.length;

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

      n.thNodes.forEach(function (th, j) {
        tl.fromTo(
          th,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.1 + j * 0.03)
        );
      });

      var base = 0.22;
      var span = 0.48;
      var step = rowCount > 1 ? span / (rowCount - 1) : 0;

      n.rowNodes.forEach(function (rn, i) {
        var s = base + i * step;

        tl.fromTo(
          rn.rule,
          { scaleX: 0 },
          { scaleX: 1, duration: d(0.16), ease: 'expo.out' },
          t(s)
        );

        tl.fromTo(
          rn.labelEl,
          { opacity: 0, x: -12 },
          { opacity: 1, x: 0, duration: d(0.14), ease: 'power3.out' },
          t(s + 0.02)
        );

        rn.cellInners.forEach(function (inner, j) {
          tl.fromTo(
            inner,
            { opacity: 0, scale: 0.65 },
            { opacity: 1, scale: 1, duration: d(0.13), ease: 'back.out(1.6)' },
            t(Math.min(0.88, s + 0.05 + j * 0.035))
          );
        });
      });
    }
  });
})();
