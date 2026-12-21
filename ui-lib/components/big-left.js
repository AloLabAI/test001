/*
  kf-big-left：巨数归因卡（移植并重构自 ai-video-edit-skill/BigLeft，MIT License）。
  面板浮现 → 左侧巨型结论数字滚动落位 → 强调分割线展开 → 右侧 2–4 条归因理由依次滑入。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF big-left] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF big-left] ' + message);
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

  function validateHero(raw) {
    if (!raw || typeof raw !== 'object') {
      fail('props.hero 必填，且必须是对象');
    }
    var isNum = typeof raw.value === 'number' && isFinite(raw.value);
    var isStr = typeof raw.value === 'string' && raw.value.trim() !== '';
    if (!isNum && !isStr) {
      fail('props.hero.value 必须是有限数字或非空字符串');
    }
    var decimals = raw.decimals === undefined ? 0 : raw.decimals;
    if (typeof decimals !== 'number' || !isFinite(decimals) || decimals < 0 || decimals > 2 || Math.floor(decimals) !== decimals) {
      fail('props.hero.decimals 必须是 0–2 的整数');
    }
    return {
      isNum: isNum,
      value: isNum ? raw.value : raw.value.trim(),
      prefix: optionalText(raw.prefix, 'hero.prefix'),
      suffix: optionalText(raw.suffix, 'hero.suffix'),
      label: requiredText(raw.label, 'hero.label'),
      decimals: decimals
    };
  }

  function validateItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.items 必填，且必须是包含 2–4 条归因要点的数组');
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

  KF.define('big-left', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：左侧先砸出一个核心结论数字/关键词，右侧用 2–4 条理由归因拆解（经典口播版式），约 3.4s。',
      '不适用：并列多指标（改用 kpi-row）或无结论数字的纯清单（改用 num-list / checklist-pop）。',
      'props：hero 必填 { value: number|string, prefix?, suffix?, label, decimals?: 0..2 }；',
      '  items 必填 2–4 项（字符串或 { title, sub? }）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 左侧巨数滚动/弹出落位 → 中央分割线展开 → 右侧归因要点依次滑入；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        hero: { value: 3, suffix: '倍', label: '周更产能提升' },
        items: [
          { title: '组件库一次搭建', sub: '25+ 高频口播版式直接复用' },
          { title: '字幕驱动自动卡点', sub: '省去逐帧手动对齐关键帧' },
          { title: '本地离线确定性渲染', sub: '零网络抖动与字体回退风险' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        hero: { value: 85, suffix: '%', label: '观众靠画面锚点记住观点' },
        items: [
          { title: '先给结论再给证据' },
          { title: '每 5 秒切换一次视觉焦点' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var hero = validateHero(props.hero);
      var items = validateItems(props.items);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var heroEl = el('div', 'hero');
      var numRow = el('div', 'num-row');
      if (hero.prefix) {
        numRow.appendChild(el('span', 'pre', hero.prefix));
      }
      var valEl = el('span', 'val', hero.isNum ? (0).toFixed(hero.decimals) : hero.value);
      numRow.appendChild(valEl);
      if (hero.suffix) {
        numRow.appendChild(el('span', 'suf', hero.suffix));
      }
      heroEl.appendChild(numRow);
      heroEl.appendChild(el('p', 'hero-label', hero.label));
      panel.appendChild(heroEl);

      var divider = el('div', 'divider');
      panel.appendChild(divider);

      var list = el('div', 'list');
      var itemNodes = items.map(function (it) {
        var row = el('div', 'item');
        row.appendChild(el('span', 'bullet'));
        var copy = el('div', 'item-copy');
        copy.appendChild(el('p', 'item-title', it.title));
        if (it.sub) {
          copy.appendChild(el('p', 'item-sub', it.sub));
        }
        row.appendChild(copy);
        list.appendChild(row);
        return row;
      });
      panel.appendChild(list);

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        heroEl: heroEl,
        valEl: valEl,
        hero: hero,
        divider: divider,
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
        n.heroEl,
        { opacity: 0, scale: 0.88 },
        { opacity: 1, scale: 1, duration: d(0.22), ease: 'back.out(1.4)' },
        t(0.05)
      );

      if (n.hero.isNum) {
        var numClock = { v: 0 };
        function syncVal() {
          n.valEl.textContent = numClock.v.toFixed(n.hero.decimals);
        }
        syncVal();
        tl.fromTo(
          numClock,
          { v: 0 },
          { v: n.hero.value, duration: d(0.36), ease: 'power2.out', onUpdate: syncVal },
          t(0.08)
        );
      }

      tl.fromTo(
        n.divider,
        { opacity: 0, scaleY: 0 },
        { opacity: 1, scaleY: 1, duration: d(0.18), ease: 'expo.out' },
        t(0.22)
      );

      var base = 0.34;
      var span = 0.44;
      var step = count > 1 ? span / (count - 1) : 0;

      n.itemNodes.forEach(function (row, i) {
        var s = base + i * step;
        tl.fromTo(
          row,
          { opacity: 0, x: -16 },
          { opacity: 1, x: 0, duration: d(0.18), ease: 'power3.out' },
          t(s)
        );
      });
    }
  });
})();
