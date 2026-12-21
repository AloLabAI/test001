/* barrier-metaphor.js — Physical metaphor comparison scene using KFPrimitives */
(function () {
  'use strict';

  KF.define('barrier-metaphor', {
    variants: ['default'],
    defaults: {
      variant: 'default',
      dur: 3.7,
    },
    doc: '物理隐喻门槛对比白板：价格跨栏 + 电量掉格 + 网络砖墙坍塌 + 盖章结论',
    demo: { at: 0, dur: 3.7, variant: 'default', props: {} },

    build: function (ctx) {
      var p = ctx.props || {};
      var P = window.KFPrimitives;

      ctx.root.appendChild(ctx.el('div', 'pill', p.indexLabel || '02 · Grok Bot'));

      var card = ctx.el('div', 'pcard');
      card.appendChild(ctx.el('div', 'glyph', String(p.name || 'G').slice(0, 1)));
      card.appendChild(ctx.el('div', 'pname', p.name || 'Grok Bot'));
      card.appendChild(ctx.el('div', 'pvendor', p.vendor || 'xAI'));
      ctx.root.appendChild(card);

      var priceWrap = ctx.el('div', 'pricewrap');
      var priceNum = ctx.el('span', 'price', '$0');
      priceWrap.appendChild(priceNum);
      priceWrap.appendChild(ctx.el('span', 'unit', p.priceUnit || '/月起'));
      ctx.root.appendChild(priceWrap);

      var batteryBox = ctx.el('div', 'batterybox');
      var battery = P.createBatterySvg({ level: 0.92, width: 168, height: 68 });
      batteryBox.appendChild(battery.el);
      var batNote = ctx.el('div', 'subnote', '用量偏少 · 容易用完');
      batteryBox.appendChild(batNote);
      ctx.root.appendChild(batteryBox);

      ctx.root.appendChild(ctx.el('div', 'ground'));

      var hurdleWrap = ctx.el('div', 'hurdle');
      var hurdle = P.createHurdleSvg({ heightPct: 0.65, label: '使用门槛', width: 200, height: 145 });
      hurdleWrap.appendChild(hurdle.el);
      ctx.root.appendChild(hurdleWrap);

      var wallWrap = ctx.el('div', 'wall');
      var wall = P.createBrickWallSvg({ build: 1, collapse: 0, label: '网络问题', width: 160, height: 145 });
      wallWrap.appendChild(wall.el);
      ctx.root.appendChild(wallWrap);

      var okPill = ctx.el('div', 'okpill', '✓ 不需要解决网络问题');
      ctx.root.appendChild(okPill);

      var stampWrap = ctx.el('div', 'stampwrap');
      var stamp = P.createStamp({ text: p.stampText || '门槛最低', tone: 'accent', tiltDeg: -7 });
      stampWrap.appendChild(stamp.el);
      ctx.root.appendChild(stampWrap);

      return {
        priceNum: priceNum,
        batteryBox: batteryBox,
        battery: battery,
        batNote: batNote,
        hurdle: hurdle,
        wall: wall,
        okPill: okPill,
        stamp: stamp,
        priceTo: Number(p.priceTo || 20),
      };
    },

    animate: function (ctx, tl, at, dur) {
      var M = window.KFTimeline && window.KFTimeline.motion;
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var s = clock.u * dur;
        var bt = M.beats(s, [0.1, 1.0, 1.9, 2.55]);

        // 1. Price roll
        var priceP = bt.progress(0, 0.75, 'snapSettle');
        n.priceNum.textContent = M.countValue(0, n.priceTo, priceP, { prefix: '$' });

        // 2. Battery drains from 92% -> 14%
        var batIn = bt.progress(1, 0.35, 'softLand');
        var drainP = bt.window(1.15, 0.85, 'cameraInOut');
        n.batteryBox.style.opacity = batIn.toFixed(3);
        n.battery.update(0.92 - 0.78 * drainP);
        n.batNote.style.opacity = bt.window(1.55, 0.30, 'softLand').toFixed(3);

        // 3. Brick wall collapses -> green "no network needed" badge -> hurdle drops low
        var collapseP = bt.progress(2, 0.55, 'accelExit');
        n.wall.update({ build: 1, collapse: collapseP });
        var okP = bt.window(2.25, 0.36, 'popOver');
        n.okPill.style.opacity = Math.min(1, okP).toFixed(3);
        n.okPill.style.transform = 'scale(' + (0.85 + 0.15 * okP).toFixed(4) + ')';

        var lowerP = bt.progress(3, 0.45, 'cameraInOut');
        n.hurdle.update({
          heightPct: 0.65 - 0.45 * lowerP,
          label: lowerP > 0.55 ? '最低' : '使用门槛',
        });

        // 4. Stamp slams down
        n.stamp.update(bt.window(2.7, 0.42, 'softLand'));
      }

      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
      render();
    },
  });
})();
