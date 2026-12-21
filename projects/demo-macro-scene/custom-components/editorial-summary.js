/* editorial-summary.js — Thin KF.define wrapper over KFPrimitives.createEditorialOverlay */
(function () {
  'use strict';

  KF.define('editorial-summary', {
    variants: ['default'],
    defaults: {
      variant: 'default',
      dur: 2.8,
    },
    doc: '真人全屏无框杂志风总结叠层（配合自动单侧柔暗 Scrim）',
    demo: { at: 0, dur: 2.8, variant: 'default', props: {} },

    build: function (ctx) {
      var ctrl = window.KFPrimitives.createEditorialOverlay(ctx.props || {});
      ctx.root.appendChild(ctrl.el);
      return { ctrl: ctrl };
    },

    animate: function (ctx, tl, at, dur) {
      var ctrl = ctx.nodes.ctrl;
      var clock = { u: 0 };

      function render() {
        var s = clock.u * dur;
        ctrl.update(s, {
          strikeAppearAt: 0.28,
          strikeDrawAt: 0.72,
          itemCues: [0.95, 1.45],
          bottomPillAt: 1.95,
        });
      }

      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
      render();
    },
  });
})();
