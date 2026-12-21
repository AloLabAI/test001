/*
  kf-keyword-callout：核心关键词 / 短金句轻浮层高亮（单轮）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF keyword-callout] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF keyword-callout] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null) {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  KF.define('keyword-callout', {
    variants: ['banner', 'stamp'],
    defaults: { dur: 1.8, variant: 'banner' },

    doc: [
      '适用：口播讲出核心关键词、反常识判断或一句短金句时的轻浮层强化（约 1.5–2.5s）；透明底，不遮挡人物主体。',
      '不适用：超过 16 字的长段落、多指标对比。',
      'props：keyword 必填非空字符串；tag 可选顶标签（如 核心原则）；note 可选一句话说明；留空即隐藏。variant 支持 banner（顶部通透高亮卡）与 stamp（强调色印章卡）。',
      '默认 dur：1.8。',
      '节奏：卡片回弹落位 → 强调下划线扫满 → 标签与副说明轻显，止于稳定终态。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 1.8,
      variant: 'banner',
      props: {
        tag: '核心法则',
        keyword: '克制，比堆特效更高级',
        note: '至少保留 30% 纯净人像画面作为视觉呼吸空间'
      }
    },

    demoAlt: {
      at: 0.25,
      dur: 1.8,
      variant: 'stamp',
      props: {
        tag: 'KEY TAKEAWAY',
        keyword: '全局皮肤 · 零硬编码',
        note: '一键换肤不改一行组件代码'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var keyword = requiredText(props.keyword, 'keyword');
      var tag = optionalText(props.tag, 'tag');
      var note = optionalText(props.note, 'note');

      var frame = el('div', 'frame');
      var box = el('div', 'box');

      var tagEl = el('span', 'tag', tag);
      tagEl.hidden = tag === '';
      box.appendChild(tagEl);

      var wordEl = el('div', 'word', keyword);
      box.appendChild(wordEl);

      var underline = el('span', 'underline');
      underline.setAttribute('aria-hidden', 'true');
      box.appendChild(underline);

      var noteEl = el('p', 'note', note);
      noteEl.hidden = note === '';
      box.appendChild(noteEl);

      frame.appendChild(box);
      ctx.root.appendChild(frame);

      return {
        box: box,
        tag: tagEl,
        underline: underline,
        note: noteEl,
        hasTag: tag !== '',
        hasNote: note !== ''
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var t = function (ratio) { return at + dur * ratio; };
      var s = function (ratio) { return dur * ratio; };

      tl.fromTo(
        n.box,
        { opacity: 0, yPercent: -18, scale: 0.92 },
        { opacity: 1, yPercent: 0, scale: 1, duration: s(0.32), ease: 'back.out(1.4)' },
        t(0)
      );

      if (n.hasTag) {
        tl.fromTo(
          n.tag,
          { opacity: 0, yPercent: 25 },
          { opacity: 1, yPercent: 0, duration: s(0.24), ease: 'power2.out' },
          t(0.14)
        );
      }

      tl.fromTo(
        n.underline,
        { scaleX: 0 },
        { scaleX: 1, duration: s(0.38), ease: 'expo.out' },
        t(0.22)
      );

      if (n.hasNote) {
        tl.fromTo(
          n.note,
          { opacity: 0, yPercent: 18 },
          { opacity: 1, yPercent: 0, duration: s(0.28), ease: 'power2.out' },
          t(0.38)
        );
      }
    }
  });
})();
