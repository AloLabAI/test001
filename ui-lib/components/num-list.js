/*
  kf-num-list：编号要点卡（移植并重构自 ai-video-edit-skill/NumList，MIT License）。
  面板浮现 → 标题升起 → 01..0N 大号序号依次滚出并带动右侧要点与说明揭示（>4 项横屏自动双列）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF num-list] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF num-list] ' + message);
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

  function validateItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) {
      fail('props.items 必填，且必须是包含 2–6 条要点的数组');
    }
    return raw.map(function (it, i) {
      if (typeof it === 'string') {
        return { title: requiredText(it, 'items[' + i + ']'), sub: '' };
      }
      if (!it || typeof it !== 'object') {
        fail('props.items[' + i + '] 必须是字符串或对象');
      }
      return {
        title: requiredText(it.title, 'items[' + i + '].title'),
        sub: optionalText(it.sub, 'items[' + i + '].sub')
      };
    });
  }

  KF.define('num-list', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：口播列举“3 条铁律 / 5 个核心要点 / 4 大原则”等大编号结构化清单（2–6 条，>4 条横屏自动双列），约 3.4s。',
      '不适用：验收打勾清单（改用 checklist-pop）或因果推导（改用 cause-chain）。',
      'props：title 必填字符串；items 必填 2–6 项（字符串或 { title: string, sub?: string }）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 标题升起 → 大号序号依次上滚显现并展开右侧要点；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '口播动效三条铁律',
        items: [
          { title: '动效跟着口播节拍走', sub: '比关键词早 0.15s 出场最跟嘴' },
          { title: '同屏只有一个视觉主角', sub: '避免多张重卡片互相抢戏' },
          { title: '所有组件保持零硬编码', sub: '浅深皮肤与双画幅一键切换' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '高完播脚本五要素',
        items: [
          { title: '前 3 秒抛出反常识钩子' },
          { title: '每 15 秒一次信息密度起伏' },
          { title: '用具体数字替代模糊形容词' },
          { title: '用对比结构强化观点记忆' },
          { title: '结尾留一句可转发金句' }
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

      var grid = el('div', 'grid');
      if (items.length > 4) {
        grid.classList.add('kf-num-list-grid-two');
      }

      var itemNodes = items.map(function (it, i) {
        var row = el('div', 'item');
        var numWrap = el('div', 'num-wrap');
        var numEl = el('span', 'num', String(i + 1).padStart(2, '0'));
        numWrap.appendChild(numEl);
        row.appendChild(numWrap);

        var copy = el('div', 'copy');
        copy.appendChild(el('p', 'item-title', it.title));
        if (it.sub) {
          copy.appendChild(el('p', 'item-sub', it.sub));
        }
        row.appendChild(copy);

        grid.appendChild(row);
        return {
          numEl: numEl,
          copy: copy
        };
      });

      panel.appendChild(grid);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        itemNodes: itemNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.itemNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.14), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.18), ease: 'expo.out' },
        t(0.05)
      );

      var base = 0.18;
      var span = 0.52;
      var step = count > 1 ? span / (count - 1) : 0;

      n.itemNodes.forEach(function (it, i) {
        var s = base + i * step;
        tl.fromTo(
          it.numEl,
          { yPercent: 110, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: d(0.2), ease: 'back.out(1.4)' },
          t(s)
        );
        tl.fromTo(
          it.copy,
          { opacity: 0, x: -14 },
          { opacity: 1, x: 0, duration: d(0.18), ease: 'power3.out' },
          t(Math.min(0.84, s + 0.05))
        );
      });
    }
  });
})();
