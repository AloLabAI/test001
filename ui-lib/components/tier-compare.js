/*
  kf-tier-compare：档位对比卡（移植并重构自 ai-video-edit-skill/TierCompare，MIT License）。
  标题升起 → 2–4 档方案卡片依次浮起 → 分割线展开与要点逐条滑入 → 推荐档强调突出。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF tier-compare] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF tier-compare] ' + message);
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

  function validateTiers(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.tiers 必填，且必须是包含 2–4 档的数组');
    }
    return raw.map(function (tr, i) {
      if (!tr || typeof tr !== 'object') {
        fail('props.tiers[' + i + '] 必须是对象');
      }
      if (!Array.isArray(tr.items) || tr.items.length < 1 || tr.items.length > 5) {
        fail('props.tiers[' + i + '].items 必填，且必须是 1–5 项非空字符串数组');
      }
      var items = tr.items.map(function (it, j) {
        return requiredText(it, 'tiers[' + i + '].items[' + j + ']');
      });
      return {
        name: requiredText(tr.name, 'tiers[' + i + '].name'),
        price: optionalText(tr.price, 'tiers[' + i + '].price'),
        badge: optionalText(tr.badge, 'tiers[' + i + '].badge'),
        items: items,
        highlight: Boolean(tr.highlight)
      };
    });
  }

  KF.define('tier-compare', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：2–4 档会员方案、定价梯度、模型档位或配置对比，支持高亮主推档，约 3.4s。',
      '不适用：按固定维度逐格打勾对比（改用 vs-table）或单纯正反两方（改用 comparison-split）。',
      'props：title 可选标题；tiers 必填 2–4 项对象：',
      '  { name: string, price?: string, badge?: string, items: string[1..5], highlight?: boolean }。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：标题升起 → 各档卡片错峰浮起 → 强调分割线展开 → 每档要点依次滑入；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'AI 模型三档选型策略',
        tiers: [
          {
            name: '轻量档',
            price: '极速低价',
            items: ['日常摘要与清洗', '毫秒级响应速度', '适合高频批处理']
          },
          {
            name: '主力档',
            price: '性价比首选',
            badge: '主推方案',
            highlight: true,
            items: ['复杂代码与分镜编排', '长上下文稳定输出', '80% 场景一步到位']
          },
          {
            name: '旗舰档',
            price: '深度推理',
            items: ['高难度架构攻坚', '多轮验证与自检', '关键节点定向调用']
          }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        tiers: [
          { name: '个人版', price: '免费', items: ['本地离线运行', '基础 10 组件'] },
          { name: '工作室版', price: '开源自建', badge: '推荐', highlight: true, items: ['全量 25+ 组件库', '一键批量出片'] }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var tiers = validateTiers(props.tiers);

      var frame = el('div', 'frame');
      var wrap = el('div', 'wrap');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        wrap.appendChild(titleEl);
      }

      var grid = el('div', 'grid');
      grid.style.setProperty('--kf-tc-cols', String(tiers.length));

      var cards = tiers.map(function (tr) {
        var card = el('div', 'card');
        if (tr.highlight) {
          card.classList.add('kf-tier-compare-card-hot');
        }
        if (tr.badge) {
          card.appendChild(el('span', 'badge', tr.badge));
        }
        card.appendChild(el('h3', 'name', tr.name));
        if (tr.price) {
          card.appendChild(el('p', 'price', tr.price));
        }
        var rule = el('div', 'rule');
        card.appendChild(rule);

        var itemsWrap = el('div', 'items');
        var itemNodes = tr.items.map(function (text) {
          var row = el('div', 'item');
          row.appendChild(el('span', 'dot'));
          row.appendChild(el('span', 'item-text', text));
          itemsWrap.appendChild(row);
          return row;
        });
        card.appendChild(itemsWrap);
        grid.appendChild(card);

        return {
          card: card,
          rule: rule,
          itemNodes: itemNodes,
          highlight: tr.highlight
        };
      });

      wrap.appendChild(grid);
      frame.appendChild(wrap);
      ctx.root.appendChild(frame);

      return {
        titleText: titleText,
        cards: cards
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.cards.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.16), ease: 'expo.out' },
          t(0)
        );
      }

      var base = 0.08;
      var span = 0.34;
      var step = count > 1 ? span / (count - 1) : 0;

      n.cards.forEach(function (c, i) {
        var s = base + i * step;
        var liftY = c.highlight ? -8 : 0;
        tl.fromTo(
          c.card,
          { opacity: 0, y: 28 },
          { opacity: 1, y: liftY, duration: d(0.2), ease: 'power3.out' },
          t(s)
        );
        tl.fromTo(
          c.rule,
          { scaleX: 0 },
          { scaleX: 1, duration: d(0.16), ease: 'expo.out' },
          t(s + 0.08)
        );
        c.itemNodes.forEach(function (itemEl, k) {
          tl.fromTo(
            itemEl,
            { opacity: 0, x: 14 },
            { opacity: 1, x: 0, duration: d(0.14), ease: 'power2.out' },
            t(Math.min(0.86, s + 0.14 + k * 0.05))
          );
        });
      });
    }
  });
})();
