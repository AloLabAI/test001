(function () {
  'use strict';
  var KF = window.KF;
  var P = window.KFPrimitives;
  if (!KF || !P) return;

  KF.define('editorial-rail-demo', {
    variants: ['default'],
    defaults: { dur: 3.5, variant: 'default' },
    doc: '演示升级版模块化真人左栏编辑排印（划掉胶囊 + 衣食住行方块阵 + 微型对比矩阵与红章）。',
    demo: { at: 0, dur: 3.5, variant: 'default', props: {} },
    build: function (ctx) {
      var wrap = ctx.el('div', 'wrap');
      var ed = P.createEditorialOverlay({
        eyebrow: 'AI FOR EVERYDAY LIFE',
        subHeading: '编辑风左栏锚点',
        subHeadingSoft: '零黑框',
        blocks: [
          { type: 'strike-pill', prefix: '告别', text: '等你提问的聊天框', strikeDelay: 0.34 },
          { type: 'tiles', label: 'BLEND INTO LIFE', items: ['衣', '食', '住', '行'], tone: 'warning' },
          {
            type: 'matrix-rows',
            rows: [
              { index: '01', name: 'Muse', badges: [{ text: '免费', tone: 'success' }, { text: '需网络', tone: 'danger' }] },
              { index: '02', name: 'Grok', badges: [{ text: '免网络', tone: 'success' }, { text: '需付费', tone: 'warning' }] },
            ],
            stamp: { text: '看场景选', tone: 'accent', rotateDeg: -7, delay: 0.65 },
          },
        ],
      });
      wrap.appendChild(ed.el);
      ctx.root.appendChild(wrap);
      return { ed: ed };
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
            ctx.nodes.ed.update(clock.t, { blockCues: [0.15, 0.85, 1.65] });
          },
        },
        at
      );
    },
  });
})();
