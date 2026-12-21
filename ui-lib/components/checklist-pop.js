/*
  kf-checklist-pop：清单核对（移植并重构自 hyperframes-motion-library，MIT License）。
  面板擦入 → 标题升起 → 2–6 条核对项依次擦入并双层点亮勾选框。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF checklist-pop] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF checklist-pop] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function validateItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) {
      fail('props.items 必填，且必须是包含 2–6 项的非空字符串数组');
    }
    return raw.map(function (item, i) {
      return requiredText(item, 'items[' + i + ']');
    });
  }

  KF.define('checklist-pop', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：口播逐项列举检查清单、必备条件、验收标准或行动要点（2–6 条），约 3.0s。',
      '不适用：有严格先后因果推导的逻辑链（改用 cause-chain）或时间演进（改用 timeline-scan）。',
      'props：title 必填字符串；items 必填 2–6 项非空字符串数组。',
      '默认 dur：3.0。variants：card（默认）/ transparent。',
      '节奏：面板擦入 → 标题升起 → 条目依次擦入并弹出 accent 勾选；单轮止于终态，不含退场。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        title: '上线前必查清单',
        items: [
          '默认文案与数据可直接生成视频',
          '横屏 16:9 与竖屏 9:16 均无溢出',
          '离线打开预览零网络请求与报错'
        ]
      }
    },

    demoAlt: {
      at: 0.45,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: '口播录制三件套',
        items: [
          '领夹麦收音远离空调风噪',
          '人物眼睛落在画面上三分之一',
          '留出右侧负空间方便叠动效卡'
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var items = validateItems(props.items);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      panel.appendChild(titleEl);

      var list = el('div', 'list');
      var rows = items.map(function (text) {
        var row = el('div', 'item');
        var check = el('div', 'check');
        var checkHot = el('span', 'check-hot', '✓');
        check.appendChild(checkHot);
        var textEl = el('p', 'text', text);
        row.appendChild(check);
        row.appendChild(textEl);
        list.appendChild(row);
        return { row: row, checkHot: checkHot };
      });

      panel.appendChild(list);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        rows: rows
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.rows.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.18), ease: 'expo.out' },
        t(0)
      );

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.22), ease: 'expo.out' },
        t(0.08)
      );

      var base = 0.24;
      var span = 0.44;
      var step = count > 1 ? span / (count - 1) : 0;

      n.rows.forEach(function (r, i) {
        var s = base + i * step;
        tl.fromTo(
          r.row,
          { clipPath: 'inset(0% 100% 0% 0%)' },
          { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.2), ease: 'expo.out' },
          t(s)
        );
        tl.fromTo(
          r.checkHot,
          { opacity: 0, scale: 0.7 },
          { opacity: 1, scale: 1, duration: d(0.14), ease: 'back.out(1.6)' },
          t(Math.min(0.86, s + 0.14))
        );
      });
    }
  });
})();
