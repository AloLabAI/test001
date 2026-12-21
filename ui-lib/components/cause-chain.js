/*
  kf-cause-chain：因果链路（移植并重构自 hyperframes-motion-library，MIT License）。
  面板擦入 → 标题显现 → 传导轨推进 → 节点依次点亮 → 末端箭头锁定最终结果。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF cause-chain] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF cause-chain] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function validateItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.items 必填，且必须是包含 2–4 项的数组');
    }
    var hasExplicitAccent = raw.some(function (it) { return it && it.accent === true; });
    return raw.map(function (it, i) {
      if (!it || typeof it !== 'object') {
        fail('props.items[' + i + '] 必须是对象');
      }
      var tag = requiredText(it.tag, 'items[' + i + '].tag');
      var text = requiredText(it.text, 'items[' + i + '].text');
      if (it.accent !== undefined && typeof it.accent !== 'boolean') {
        fail('props.items[' + i + '].accent 必须是布尔值');
      }
      return {
        tag: tag,
        text: text,
        accent: hasExplicitAccent ? it.accent === true : i === raw.length - 1
      };
    });
  }

  KF.define('cause-chain', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：口播解释“因为 A → 经过 B → 导致 C”的因果推导或底层逻辑链条（2–4 环，默认高亮最终结果），约 3.4s。',
      '不适用：并列观点（改用 checklist-pop）或纯操作步骤（改用 three-step-flow）。',
      'props：title 必填字符串；items 必填 2–4 项数组 [{ tag, text, accent? }]（未显式传 accent 时默认高亮最后一项）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：面板擦入 → 标题显现 → 传导轨道推进并依次点亮节点与文案 → 末端箭头指向结果；单轮止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '为什么效率会提升？',
        items: [
          { tag: '原因', text: '重复动效被组件化沉淀' },
          { tag: '机制', text: '每期只需替换文案与数据' },
          { tag: '结果', text: '新视频 10 分钟稳定出片' }
        ]
      }
    },

    demoAlt: {
      at: 0.5,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '高完播率怎么来的？',
        items: [
          { tag: '触发', text: '前 3 秒抛出反常识结论' },
          { tag: '承接', text: '每 5 秒切换景别与图表' },
          { tag: '结果', text: '观众视线被持续锁住' }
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

      var titleEl = el('h2', 'title', title);
      panel.appendChild(titleEl);

      var cardsWrap = el('div', 'cards');
      cardsWrap.style.gridTemplateColumns = 'repeat(' + items.length + ', minmax(0, 1fr))';

      var track = el('div', 'track');
      track.setAttribute('aria-hidden', 'true');
      var trackFill = el('div', 'track-fill');
      trackFill.setAttribute('aria-hidden', 'true');
      var arrow = el('div', 'arrow');
      arrow.setAttribute('aria-hidden', 'true');

      cardsWrap.appendChild(track);
      cardsWrap.appendChild(trackFill);
      cardsWrap.appendChild(arrow);

      var cardNodes = items.map(function (it) {
        var card = el('article', 'card');
        var dot = el('div', 'dot');
        var dotHot = el('span', 'dot-hot');
        dotHot.setAttribute('aria-hidden', 'true');
        dot.appendChild(dotHot);

        var tagEl = el('div', 'tag', it.tag);
        var textEl = el('p', it.accent ? 'text text-hot' : 'text', it.text);

        card.appendChild(dot);
        card.appendChild(tagEl);
        card.appendChild(textEl);
        cardsWrap.appendChild(card);

        return { dotHot: dotHot, tagEl: tagEl, textEl: textEl };
      });

      panel.appendChild(cardsWrap);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleEl: titleEl,
        track: track,
        trackFill: trackFill,
        arrow: arrow,
        cardNodes: cardNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var isPortrait = ctx.ratio === '9:16';
      var count = n.cardNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.16), ease: 'expo.out' },
        t(0)
      );

      tl.fromTo(
        n.titleEl,
        { opacity: 0, yPercent: 20 },
        { opacity: 1, yPercent: 0, duration: d(0.15), ease: 'power2.out' },
        t(0.08)
      );

      if (isPortrait) {
        tl.fromTo(n.track, { scaleY: 0 }, { scaleY: 1, duration: d(0.18), ease: 'power2.inOut' }, t(0.14));
        tl.fromTo(n.trackFill, { scaleY: 0 }, { scaleY: 1, duration: d(0.68), ease: 'power2.inOut' }, t(0.24));
      } else {
        tl.fromTo(n.track, { scaleX: 0 }, { scaleX: 1, duration: d(0.18), ease: 'power2.inOut' }, t(0.14));
        tl.fromTo(n.trackFill, { scaleX: 0 }, { scaleX: 1, duration: d(0.68), ease: 'power2.inOut' }, t(0.24));
      }

      var base = 0.24;
      var span = 0.5;
      var step = count > 1 ? span / (count - 1) : 0;

      n.cardNodes.forEach(function (cn, i) {
        var s = base + i * step;
        tl.fromTo(cn.dotHot, { opacity: 0 }, { opacity: 1, duration: d(0.1), ease: 'none' }, t(s));
        tl.fromTo(
          cn.tagEl,
          { opacity: 0, yPercent: 26 },
          { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power3.out' },
          t(s)
        );
        tl.fromTo(
          cn.textEl,
          { opacity: 0, yPercent: 22 },
          { opacity: 1, yPercent: 0, duration: d(0.16), ease: 'power3.out' },
          t(s + 0.04)
        );
      });

      if (isPortrait) {
        tl.fromTo(
          n.arrow,
          { opacity: 0, yPercent: -50 },
          { opacity: 1, yPercent: 0, duration: d(0.12), ease: 'power2.out' },
          t(0.88)
        );
      } else {
        tl.fromTo(
          n.arrow,
          { opacity: 0, xPercent: -50 },
          { opacity: 1, xPercent: 0, duration: d(0.12), ease: 'power2.out' },
          t(0.88)
        );
      }
    }
  });
})();
