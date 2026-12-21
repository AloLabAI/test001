/*
  kf-quote-card：金句引用卡（移植并重构自 hyperframes-motion-library，MIT License）。
  卡片擦入 → 衬线引号与眉标显现 → 金句遮罩升起 → 强调分割线伸展 → 作者与注解淡入。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF quote-card] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF quote-card] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  KF.define('quote-card', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：口播引用书籍原话、人物观点、报告原句或高密度总结金句，约 3.0s。',
      '不适用：不挡脸的轻浮层短词强调（改用 keyword-callout）或专业术语定义（改用 concept-spotlight）。',
      'props：quote 必填金句字符串；kicker / author / note 均为可选字符串（留空隐藏）。',
      '默认 dur：3.0。variants：card（默认）/ transparent。',
      '节奏：卡片擦入 → 引号与来源眉标显现 → 衬线金句遮罩升起 → 分割线展开 → 出处与注解浮现；单轮止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        kicker: '书里的一句话',
        quote: '我们不是因为知道得少而焦虑，是因为知道得乱。',
        author: '《卡片笔记写作法》',
        note: '信息只有进入结构，才会变成知识。'
      }
    },

    demoAlt: {
      at: 0.45,
      dur: 3.0,
      variant: 'transparent',
      props: {
        kicker: '剪辑心法',
        quote: '好的动效不是炫技，而是替观众把结构一眼看懂。',
        author: '口播导演手记'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kicker = optionalText(props.kicker, 'kicker', '');
      var quote = requiredText(props.quote, 'quote');
      var author = optionalText(props.author, 'author', '');
      var note = optionalText(props.note, 'note', '');

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var top = el('div', 'top');
      var mark = el('span', 'mark', '“');
      mark.setAttribute('aria-hidden', 'true');
      var kickerEl = el('span', 'kicker', kicker);
      if (!kicker) {
        kickerEl.hidden = true;
      }
      top.appendChild(mark);
      top.appendChild(kickerEl);

      var quoteEl = el('blockquote', 'quote');
      var quoteText = el('span', 'quote-text', quote);
      quoteEl.appendChild(quoteText);

      var meta = el('div', 'meta');
      var divider = el('span', 'divider');
      divider.setAttribute('aria-hidden', 'true');
      var authorEl = el('span', 'author', author);
      if (!author) {
        authorEl.hidden = true;
      }
      var noteEl = el('span', 'note', note);
      if (!note) {
        noteEl.hidden = true;
      }
      meta.appendChild(divider);
      meta.appendChild(authorEl);
      meta.appendChild(noteEl);

      card.appendChild(top);
      card.appendChild(quoteEl);
      card.appendChild(meta);
      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        mark: mark,
        kickerEl: kickerEl,
        hasKicker: Boolean(kicker),
        quoteText: quoteText,
        divider: divider,
        authorEl: authorEl,
        hasAuthor: Boolean(author),
        noteEl: noteEl,
        hasNote: Boolean(note)
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.card,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.2), ease: 'expo.out' },
        t(0)
      );

      tl.fromTo(n.mark, { opacity: 0 }, { opacity: 1, duration: d(0.12), ease: 'none' }, t(0.14));

      if (n.hasKicker) {
        tl.fromTo(n.kickerEl, { opacity: 0 }, { opacity: 1, duration: d(0.12), ease: 'none' }, t(0.18));
      }

      tl.fromTo(
        n.quoteText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.3), ease: 'expo.out' },
        t(0.22)
      );

      tl.fromTo(
        n.divider,
        { scaleX: 0 },
        { scaleX: 1, duration: d(0.2), ease: 'power3.inOut' },
        t(0.5)
      );

      if (n.hasAuthor) {
        tl.fromTo(
          n.authorEl,
          { opacity: 0, yPercent: 24 },
          { opacity: 1, yPercent: 0, duration: d(0.18), ease: 'power2.out' },
          t(0.62)
        );
      }

      if (n.hasNote) {
        tl.fromTo(
          n.noteEl,
          { opacity: 0, yPercent: 24 },
          { opacity: 1, yPercent: 0, duration: d(0.18), ease: 'power2.out' },
          t(0.72)
        );
      }
    }
  });
})();
