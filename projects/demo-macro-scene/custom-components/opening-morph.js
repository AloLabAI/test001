/* opening-morph.js — 11s 5-state shared-element continuous morphing Macro-Scene */
(function () {
  'use strict';

  var BEAT_TIMES = [0.0, 2.2, 4.4, 6.6, 8.6];

  KF.define('opening-morph', {
    variants: ['default'],
    defaults: {
      variant: 'default',
      dur: 10.9,
    },
    doc: '11 秒 5 态共享元素连续演进开场：封面斜排 → 归组 → 左右对比 → 居中聚焦 → 三列对比矩阵',
    demo: { at: 0, dur: 10.9, variant: 'default', props: {} },

    build: function (ctx) {
      var p = ctx.props || {};
      var products = Array.isArray(p.products) && p.products.length === 3
        ? p.products
        : [
            { code: 'M', name: 'Muse', hot: '最近很火', fit: '生活助理', fitSub: '免费', tone: 'info' },
            { code: 'G', name: 'Grok Bot', hot: '最近很火', fit: '多 Agent', fitSub: '免折腾网络', tone: 'accent' },
            { code: 'D', name: 'Dots', hot: '最近很火', fit: '办公 · 写代码', fitSub: '重度用户', tone: 'success' },
          ];

      // 1. Hero block (State 0)
      var hero = ctx.el('div', 'hero');
      hero.appendChild(ctx.el('div', 'eyebrow', p.eyebrow || 'DEEP REVIEW'));
      hero.appendChild(ctx.el('h1', 'herotitle', p.heroTitle || 'Personal Agent'));
      hero.appendChild(ctx.el('div', 'herosub', p.heroSub || '深度盘点'));
      hero.appendChild(ctx.el('p', 'herodesc', p.heroDesc || 'Muse、Grok Bot、Dots 到底选哪个？'));
      ctx.root.appendChild(hero);

      // 2. Dynamic top-left heading (States 1..4)
      var heading = ctx.el('div', 'heading');
      ctx.root.appendChild(heading);

      // 3. Cute robot mascot (State 0)
      var mascot = ctx.el('div', 'mascot');
      var robotCtrl = window.KFPrimitives
        ? window.KFPrimitives.createRobotSvg({ size: 112, tone: 'accent', mood: 'happy', arms: true })
        : null;
      if (robotCtrl) {
        mascot.appendChild(robotCtrl.el);
      }
      mascot.appendChild(ctx.el('span', 'mascot-tag', '7×24 ONLINE'));
      ctx.root.appendChild(mascot);

      // 4. Left comparison box ("平时用的 Agent")
      var leftBox = ctx.el('div', 'leftbox');
      leftBox.setAttribute('data-layout-allow-overflow', 'true');
      var leftHead = ctx.el('div', 'boxhead');
      leftHead.appendChild(ctx.el('span', 'dot-muted'));
      leftHead.appendChild(document.createTextNode('平时用的 Agent'));
      leftBox.appendChild(leftHead);

      var leftGrid = ctx.el('div', 'leftgrid');
      [
        { code: '豆', name: '豆包' },
        { code: 'CX', name: 'Codex' },
        { code: 'WB', name: 'WorkBuddy' },
      ].forEach(function (item) {
        var mc = ctx.el('div', 'minicard');
        mc.appendChild(ctx.el('div', 'miniglyph', item.code));
        mc.appendChild(ctx.el('div', 'mininame', item.name));
        leftGrid.appendChild(mc);
      });
      leftBox.appendChild(leftGrid);
      var leftFoot = ctx.el('div', 'footpill', '你说一句，它做一步');
      leftBox.appendChild(leftFoot);
      ctx.root.appendChild(leftBox);

      // 5. Center "≠" badge
      var neq = ctx.el('div', 'neq', '≠');
      ctx.root.appendChild(neq);

      // 6. Main morphing Personal Agent container
      var mainBox = ctx.el('div', 'mainbox');
      var mainHead = ctx.el('div', 'boxhead');
      mainHead.appendChild(ctx.el('span', 'dot-accent'));
      mainHead.appendChild(document.createTextNode('Personal Agent'));
      var mainBadge = ctx.el('span', 'mainbadge', '海外 3 款 · 最近很火');
      mainHead.appendChild(mainBadge);
      mainBox.appendChild(mainHead);
      var mainFoot = ctx.el('div', 'footpill footpill-accent', '7×24 在线，一直在干活');
      mainBox.appendChild(mainFoot);
      ctx.root.appendChild(mainBox);

      // 7. Matrix rows growing directly under the 3 shared cards in Beat 4
      var matrix = ctx.el('div', 'matrix');
      var rowPrice = ctx.el('div', 'mrow');
      rowPrice.appendChild(ctx.el('div', 'mlabel', '价格与门槛'));
      for (var rp = 0; rp < 3; rp += 1) rowPrice.appendChild(ctx.el('div', 'skel'));
      matrix.appendChild(rowPrice);

      var rowScene = ctx.el('div', 'mrow');
      rowScene.appendChild(ctx.el('div', 'mlabel', '适用场景'));
      for (var rs = 0; rs < 3; rs += 1) rowScene.appendChild(ctx.el('div', 'skel'));
      matrix.appendChild(rowScene);

      var rowFit = ctx.el('div', 'mrow');
      rowFit.appendChild(ctx.el('div', 'mlabel mlabel-em', '★ 适合谁'));
      var fitPills = products.map(function (prod) {
        var fp = ctx.el('div', 'fitpill');
        fp.appendChild(ctx.el('div', 'fitpill-main', prod.fit));
        fp.appendChild(ctx.el('div', 'fitpill-sub', prod.fitSub));
        rowFit.appendChild(fp);
        return fp;
      });
      matrix.appendChild(rowFit);
      ctx.root.appendChild(matrix);

      // 8. The 3 SHARED product cards that continuously morph across all 5 states
      var pCards = products.map(function (prod) {
        var card = ctx.el('div', 'pcard');
        var toneClass = prod.tone === 'success' ? 'pglyph-success' : prod.tone === 'info' ? 'pglyph-info' : 'pglyph-accent';
        card.appendChild(ctx.el('div', 'pglyph ' + toneClass, prod.code));
        card.appendChild(ctx.el('div', 'pname', prod.name));
        card.appendChild(ctx.el('div', 'phot', prod.hot || '最近很火'));
        ctx.root.appendChild(card);
        return card;
      });

      return {
        hero: hero,
        heading: heading,
        mascot: mascot,
        robotCtrl: robotCtrl,
        leftBox: leftBox,
        leftFoot: leftFoot,
        neq: neq,
        mainBox: mainBox,
        mainBadge: mainBadge,
        mainFoot: mainFoot,
        matrix: matrix,
        rowPrice: rowPrice,
        rowScene: rowScene,
        rowFit: rowFit,
        fitPills: fitPills,
        pCards: pCards,
      };
    },

    animate: function (ctx, tl, at, dur) {
      var M = window.KFTimeline && window.KFTimeline.motion;
      var sNodes = ctx.nodes;
      var clock = { u: 0 };
      var lastBeatIdx = -2;

      var HEADINGS = [
        null,
        { pre: 'Personal Agent ', em: '深度盘点', post: '' },
        { pre: '它们到底有什么', em: '区别', post: '？' },
        { pre: '最近很火的 ', em: '3 款', post: '海外产品' },
        { pre: '帮你找到', em: '最适合自己', post: '的一款' },
      ];

      // Shared morph keyframes for the 3 product cards across all 5 states
      var cardKeyframes = [0, 1, 2].map(function (i) {
        return [
          { at: 0.0, x: 55.0 + i * 13.4, y: 42.5 - i * 1.4, w: 12.2, h: 27.5, rot: -3.2 + i * 3.2, opacity: 1, radius: 18 },
          { at: 2.2, dur: 0.56, ease: 'cameraInOut', x: 55.4 + i * 12.2, y: 36.5, w: 11.2, h: 24.5, rot: 0, radius: 16 },
          { at: 6.6, dur: 0.58, ease: 'cameraInOut', x: 33.4 + i * 12.8, y: 35.5, w: 11.6, h: 24.5, rot: 0, radius: 16 },
          { at: 8.6, dur: 0.52, ease: 'cameraInOut', x: 36.2 + i * 13.0, y: 28.2, w: 11.8, h: 21.8, rot: 0, radius: 15 },
        ];
      });

      var mainBoxKfs = [
        { at: 0.0, x: 52.5, y: 28.0, w: 41.5, h: 45.0, opacity: 0, radius: 22 },
        { at: 2.2, dur: 0.52, ease: 'cameraInOut', x: 52.5, y: 27.5, w: 41.5, h: 46.5, opacity: 1, radius: 22 },
        { at: 6.6, dur: 0.58, ease: 'cameraInOut', x: 28.5, y: 26.5, w: 47.0, h: 48.0, opacity: 1, radius: 22 },
        { at: 8.6, dur: 0.54, ease: 'cameraInOut', x: 21.0, y: 21.5, w: 59.5, h: 59.5, opacity: 1, radius: 22 },
      ];

      var leftBoxKfs = [
        { at: 0.0, x: -45.0, y: 27.5, w: 41.5, h: 46.5, opacity: 0, radius: 22 },
        { at: 4.4, dur: 0.54, ease: 'snapSettle', x: 5.5, y: 27.5, w: 41.5, h: 46.5, opacity: 1, radius: 22 },
        { at: 6.6, dur: 0.58, ease: 'cameraInOut', x: -24.5, y: 27.5, w: 41.5, h: 46.5, opacity: 0.24, radius: 22 },
        { at: 8.6, dur: 0.45, ease: 'accelExit', x: -46.0, y: 27.5, w: 41.5, h: 46.5, opacity: 0, radius: 22 },
      ];

      function render() {
        var s = clock.u * dur;
        var bt = M.beats(s, BEAT_TIMES);

        // Hero fades up and out on Beat 1
        var heroIn = bt.progress(0, 0.42, 'snapSettle');
        var heroOut = bt.progress(1, 0.36, 'accelExit');
        sNodes.hero.style.opacity = ((heroIn) * (1 - heroOut)).toFixed(3);
        sNodes.hero.style.transform = 'translateY(' + ((1 - heroIn) * 18 - heroOut * 24).toFixed(2) + 'px)';

        // Mascot enters in Beat 0, leaves cleanly on Beat 1
        var mascotIn = bt.progress(0, 0.48, 'popOver');
        var mascotOut = bt.progress(1, 0.34, 'accelExit');
        sNodes.mascot.style.opacity = (Math.min(1, mascotIn) * (1 - mascotOut)).toFixed(3);
        sNodes.mascot.style.transform = 'scale(' + (0.75 + 0.25 * mascotIn - 0.22 * mascotOut).toFixed(4) + ')';
        if (sNodes.robotCtrl) sNodes.robotCtrl.update(s);

        // Dynamic top-left heading for Beats 1..4
        var hIdx = bt.index >= 1 ? bt.index : -1;
        if (hIdx !== lastBeatIdx) {
          lastBeatIdx = hIdx;
          sNodes.heading.innerHTML = '';
          if (hIdx >= 1 && HEADINGS[hIdx]) {
            var hd = HEADINGS[hIdx];
            if (hd.pre) sNodes.heading.appendChild(document.createTextNode(hd.pre));
            if (hd.em) sNodes.heading.appendChild(ctx.el('span', 'heading-em', hd.em));
            if (hd.post) sNodes.heading.appendChild(document.createTextNode(hd.post));
          }
        }
        if (hIdx >= 1) {
          var hP = bt.progress(hIdx, 0.32, 'snapSettle');
          sNodes.heading.style.opacity = hP.toFixed(3);
          sNodes.heading.style.transform = 'translateY(' + ((1 - hP) * 12).toFixed(2) + 'px)';
        } else {
          sNodes.heading.style.opacity = '0';
        }

        // Morph shared containers & 3 product cards
        M.applyMorphRect(sNodes.mainBox, M.morphRect(mainBoxKfs, s));
        M.applyMorphRect(sNodes.leftBox, M.morphRect(leftBoxKfs, s));

        // Focus sweep across columns in Beat 4
        var focusIdx = -1;
        if (s >= 8.95 && s < 9.6) focusIdx = 0;
        else if (s >= 9.6 && s < 10.2) focusIdx = 1;
        else if (s >= 10.2) focusIdx = 2;

        for (var ci = 0; ci < 3; ci += 1) {
          var cRect = M.morphRect(cardKeyframes[ci], s);
          var cIntro = bt.window(0.08 + ci * 0.1, 0.42, 'snapSettle');
          cRect.y += (1 - cIntro) * 5;
          cRect.opacity = cIntro;
          M.applyMorphRect(sNodes.pCards[ci], cRect);
          sNodes.pCards[ci].classList.toggle('is-focus', ci === focusIdx);
        }

        // Comparison pills & "≠" badge (Beat 2 -> fade out on Beat 3)
        var neqIn = bt.window(4.7, 0.34, 'popOver');
        var neqOut = bt.progress(3, 0.28, 'accelExit');
        sNodes.neq.style.opacity = (Math.min(1, neqIn) * (1 - neqOut)).toFixed(3);
        sNodes.neq.style.transform = 'scale(' + (0.6 + 0.4 * neqIn).toFixed(4) + ')';

        var footIn = bt.window(4.85, 0.36, 'softLand');
        var footMatrixOut = bt.progress(4, 0.24, 'accelExit');
        sNodes.leftFoot.style.opacity = footIn.toFixed(3);
        sNodes.mainFoot.style.opacity = (footIn * (1 - footMatrixOut)).toFixed(3);

        // Main badge appears in Beat 3
        sNodes.mainBadge.style.opacity = bt.progress(3, 0.34, 'softLand').toFixed(3);

        // Matrix rows reveal cleanly in Beat 4
        var mIn = bt.window(8.85, 0.38, 'softLand');
        sNodes.matrix.style.opacity = mIn.toFixed(3);
        sNodes.rowPrice.style.opacity = bt.window(8.88, 0.30, 'softLand').toFixed(3);
        sNodes.rowScene.style.opacity = bt.window(9.12, 0.30, 'softLand').toFixed(3);
        sNodes.rowFit.style.opacity = bt.window(9.35, 0.30, 'softLand').toFixed(3);
        for (var fi = 0; fi < 3; fi += 1) {
          var fp = bt.window(9.45 + fi * 0.32, 0.32, 'popOver');
          sNodes.fitPills[fi].style.opacity = Math.min(1, fp).toFixed(3);
          sNodes.fitPills[fi].style.transform = 'translateY(' + ((1 - Math.min(1, fp)) * 10).toFixed(2) + 'px) scale(' + (0.88 + 0.12 * fp).toFixed(4) + ')';
        }
      }

      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
      render();
    },
  });
})();
