(function (root) {
  'use strict';

  function buildBoardContent(ctx, isAfter) {
    var inner = ctx.el('div', 'inner');
    var bar = ctx.el('div', 'bar');
    bar.appendChild(
      ctx.el('span', isAfter ? 'pill pill-accent' : 'pill', isAfter ? '换图后 · v2' : '换图前 · v1')
    );
    bar.appendChild(ctx.el('span', 'meta', '15.0s · 3 CARDS'));
    inner.appendChild(bar);

    var cards = ctx.el('div', 'cards');
    var checks = [];

    var c1 = ctx.el('div', 'card');
    c1.appendChild(ctx.el('div', 'label', '播放量 · VIEWS'));
    c1.appendChild(ctx.el('div', 'num', '1,070,889'));
    c1.appendChild(ctx.el('div', 'label', '丝带轨迹不变'));
    var ck1 = ctx.el('span', 'check', '✓');
    c1.appendChild(ck1);
    checks.push(ck1);
    cards.appendChild(c1);

    var c2 = ctx.el('div', 'card');
    c2.appendChild(ctx.el('div', 'label', '航线 · ROUTE'));
    c2.appendChild(ctx.el('div', 'num', '2,184'));
    c2.appendChild(ctx.el('div', 'label', '间距阴影不变'));
    var ck2 = ctx.el('span', 'check', '✓');
    c2.appendChild(ck2);
    checks.push(ck2);
    cards.appendChild(c2);

    var c3 = ctx.el('div', isAfter ? 'card card-changed' : 'card');
    c3.appendChild(ctx.el('div', 'label', 'EP.01 封面位'));
    var thumb = ctx.el(
      'div',
      isAfter ? 'thumb thumb-new' : 'thumb',
      isAfter ? '实拍封面图' : '默认占位渐变'
    );
    c3.appendChild(thumb);
    c3.appendChild(ctx.el('div', 'label', isAfter ? '仅此处精准替换' : '待替换区域'));
    cards.appendChild(c3);

    inner.appendChild(cards);
    return { inner: inner, checks: checks };
  }

  root.KF.define('tactile-diff-stack', {
    variants: ['default'],
    defaults: { dur: 5.0, variant: 'default' },
    doc: '修改前后双窗同步真镂空对比，随后抬起进入 2.5D 等轴测厚纸卡并沿垂直虚线压合，表达“在上一版基础上增量迭代，风格不跑偏”。',
    demo: { dur: 5.0, variant: 'default', props: {} },
    build: function (ctx) {
      var P = root.KFPrimitives;
      var stage = ctx.el('div', 'stage');

      var header = ctx.el('div', 'header');
      header.appendChild(ctx.el('span', 'kicker', 'INCREMENTAL DIFF'));
      header.appendChild(ctx.el('h2', 'title', '只改局部，不重做整条片子'));
      stage.appendChild(header);

      var slabBefore = P.createIsometricSlab({
        className: 'kf-tactile-diff-stack-board kf-tactile-diff-stack-board-before',
        perspective: 1350,
        targetRotX: 46,
        targetRotZ: -13,
      });
      var beforeParts = buildBoardContent(ctx, false);
      slabBefore.bodyEl.appendChild(beforeParts.inner);
      stage.appendChild(slabBefore.el);

      var slabAfter = P.createIsometricSlab({
        className: 'kf-tactile-diff-stack-board kf-tactile-diff-stack-board-after',
        perspective: 1350,
        targetRotX: 46,
        targetRotZ: -13,
      });
      var afterParts = buildBoardContent(ctx, true);
      slabAfter.bodyEl.appendChild(afterParts.inner);
      stage.appendChild(slabAfter.el);

      // Vertical dashed alignment guides during 2.5D stack press
      var guides = slabBefore.createAlignmentGuides([
        { x: 35, y1: 28, y2: 53 },
        { x: 50, y1: 24, y2: 49 },
        { x: 64, y1: 29, y2: 54 },
      ]);
      stage.appendChild(guides.el);

      // Dual-window true cutout spotlight over card #3 of both boards
      var cutout = P.createSpotlightCutout({
        maxHoles: 2,
        tone: 'accent',
        idPrefix: ctx.uid('diff-cut'),
      });
      stage.appendChild(cutout.el);

      // Organic curved orange arrow + tilted tactile sticky note for finale
      var arrow = P.createCurvedArrow({
        from: { x: 74, y: 27 },
        to: { x: 61, y: 42 },
        bend: -0.25,
        tone: 'accent',
        strokeWidth: 4.4,
      });
      stage.appendChild(arrow.el);

      var stickyWrap = ctx.el('div', 'sticky-slot');
      var sticky = P.createStickyTag({
        text: '增量叠改 · 风格零跑偏',
        tone: 'accent',
        tiltDeg: -2.4,
      });
      stickyWrap.appendChild(sticky.el);
      stage.appendChild(stickyWrap);

      ctx.root.appendChild(stage);
      return {
        header: header,
        slabBefore: slabBefore,
        slabAfter: slabAfter,
        guides: guides,
        cutout: cutout,
        arrow: arrow,
        sticky: sticky,
        checks: beforeParts.checks.concat(afterParts.checks),
      };
    },
    animate: function (ctx, tl, at, dur) {
      var M = root.KFTimeline && root.KFTimeline.motion;
      var ezSnap = (M && M.curves && M.curves.snapSettle) || function (v) { return 1 - Math.pow(1 - v, 3); };
      var ezCam = (M && M.curves && M.curves.cameraInOut) || function (v) { return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; };
      var ezPop = (M && M.curves && M.curves.popOver) || ezSnap;
      var s = ctx.nodes;

      function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
      function lerp(a, b, t) { return a + (b - a) * t; }

      var clock = { u: 0 };
      function render() {
        var t = clamp01(clock.u) * dur;

        // 0.0 - 0.5s: Header & side-by-side boards arrive cleanly
        var introP = ezSnap(clamp01(t / 0.45));
        s.header.style.opacity = clamp01(t / 0.25).toFixed(3);
        s.header.style.transform = 'translateY(' + lerp(14, 0, introP).toFixed(1) + 'px)';

        // 0.85 - 2.35s: Dual cutout spotlight dims surroundings and frames BOTH changed card #3 windows
        var cutIn = ezSnap(clamp01((t - 0.85) / 0.34));
        var cutOut = ezCam(clamp01((t - 2.25) / 0.30));
        var cutAlpha = cutIn * (1 - cutOut);
        s.cutout.update(cutAlpha, [
          { x: 33.2, y: 29.8, w: 12.6, h: 35.6, r: 12, opacity: 1 },
          { x: 80.2, y: 29.8, w: 12.6, h: 35.6, r: 12, opacity: 1 },
        ]);

        // 2.0 - 2.55s: Green verification checkmarks pop on unchanged cards before stacking
        var checkIn = ezPop(clamp01((t - 2.0) / 0.32));
        var checkOut = clamp01((t - 2.8) / 0.22);
        var checkOp = clamp01(checkIn * 1.5) * (1 - checkOut);
        for (var i = 0; i < s.checks.length; i += 1) {
          s.checks[i].style.opacity = checkOp.toFixed(3);
          s.checks[i].style.transform = 'scale(' + lerp(0.5, 1, checkIn).toFixed(3) + ')';
        }

        // 2.55 - 3.35s: Elevate both boards to 2.5D isometric slabs & center horizontally
        var elevP = ezCam(clamp01((t - 2.55) / 0.72));
        // 3.35 - 4.10s: Upper slab presses down cleanly onto lower slab
        var pressP = ezCam(clamp01((t - 3.38) / 0.62));

        var beforeX = lerp(6, 29.5, elevP);
        var afterX = lerp(53, 29.5, elevP);
        var beforeY = lerp(22, 27, elevP);
        var afterY = lerp(22, 27, elevP);
        var upperLift = lerp(0, 108, elevP) * (1 - pressP) + 8 * pressP;

        s.slabBefore.update({
          x: beforeX,
          y: beforeY,
          tiltP: elevP,
          liftPx: lerp(-18, 0, introP),
          scale: lerp(0.95, 1, introP) * lerp(1, 1.06, pressP),
          opacity: clamp01(introP * 1.4),
        });

        s.slabAfter.update({
          x: afterX,
          y: afterY,
          tiltP: elevP,
          liftPx: lerp(-18, 0, introP) + upperLift,
          scale: lerp(0.95, 1, introP) * lerp(1, 1.06, pressP),
          opacity: clamp01(introP * 1.4),
        });

        // Vertical dashed alignment guides peak right while slabs hover apart, then fade as they snap together
        var guideOp = clamp01((t - 2.95) / 0.24) * (1 - clamp01((t - 3.65) / 0.28));
        s.guides.update(guideOp);

        // 3.95s+: Curved orange arrow + tilted tactile sticky note lock in the takeaway
        var arrowP = ezSnap(clamp01((t - 3.95) / 0.36));
        var tagP = clamp01((t - 3.85) / 0.34);
        s.arrow.update(arrowP);
        s.sticky.update(tagP, 0);
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
