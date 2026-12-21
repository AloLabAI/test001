(function () {
  'use strict';
  var KF = window.KF;
  var P = window.KFPrimitives;
  if (!KF || !P) return;

  KF.define('outro-comment-cta', {
    variants: ['default'],
    defaults: { dur: 3.0, variant: 'default' },
    doc: '演示片尾吉祥物互动评论框 CTA（自动加载 mascotAsset + 呼吸眨眼微动 + 打字提问）。',
    demo: { at: 0, dur: 3.0, variant: 'default', props: {} },
    build: function (ctx) {
      var wrap = ctx.el('div', 'wrap');
      var cta = P.createCommentCta({
        kicker: 'COMMENTS · 评论区聊聊',
        question: '你最期待让 AI 接管生活中的哪件麻烦事？',
        placeholder: '写下你最想交给 AI 的工作流…',
        buttonText: '发送',
        signOff: 'Studio Demo',
        nextBadge: '下期再见 · SEE YOU',
      });
      wrap.appendChild(cta.el);
      ctx.root.appendChild(wrap);
      return { cta: cta };
    },
    animate: function (ctx, tl, at, dur) {
      var clock = { t: 0 };
      tl.fromTo(
        clock,
        { t: 0 },
        {
          t: dur,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            ctx.nodes.cta.update(clock.t, dur);
          },
        },
        at
      );
    },
  });
})();
