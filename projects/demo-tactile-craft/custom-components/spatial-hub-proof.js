(function (root) {
  'use strict';

  root.KF.define('spatial-hub-proof', {
    variants: ['default'],
    defaults: { dur: 4.5, variant: 'default' },
    doc: '前半段演示空间中枢回拉章节桥（缩略停靠上节卡片 + 纯白章节卡 + 吉祥物探头），后半段切换为网页原图实证举证弹窗与耗时芯片提取。',
    demo: { dur: 4.5, variant: 'default', props: {} },
    build: function (ctx) {
      var P = root.KFPrimitives;
      var stage = ctx.el('div', 'stage');

      // 1. Spatial Desk-Return Hub (auto-loads window.__STUDIO_MASCOT_SRC__)
      var hub = P.createSpatialHub({
        accentTag: 'CHAPTER 03',
        chapterTitle: '导出与实测复盘',
        chapterSub: '保留空间锚点，直接核对原图账单',
        prevLabel: '上一节：增量迭代压合',
      });

      var mini = ctx.el('div', 'mini');
      for (var i = 0; i < 3; i += 1) {
        var mc = ctx.el('div', i === 2 ? 'mini-card mini-card-em' : 'mini-card');
        mc.appendChild(ctx.el('span', i === 2 ? 'mini-bar mini-bar-accent' : 'mini-bar'));
        mc.appendChild(ctx.el('span', 'mini-bar'));
        mini.appendChild(mc);
      }
      hub.prevBodyEl.appendChild(mini);
      stage.appendChild(hub.el);

      // 2. Evidence Proof Popup Layer
      var proofLayer = ctx.el('div', 'proof-layer');
      var evPop = P.createEvidencePop({
        badge: '网页原图 · 实测记录',
        metricText: '局部微调仅耗 1 分 04 秒',
        metricTone: 'accent',
        className: 'kf-spatial-hub-proof-ev-slot',
      });

      var evBody = ctx.el('div', 'ev-body');
      var evHead = ctx.el('div', 'ev-head');
      evHead.appendChild(ctx.el('span', 'ev-title', 'HyperFrames 质检与编译账单'));
      evHead.appendChild(ctx.el('span', 'ev-status', '93 / 93 PASS'));
      evBody.appendChild(evHead);

      var rows = ctx.el('div', 'ev-rows');
      [
        { k: '引擎许可证', v: '100% MIT', focus: false },
        { k: '局部换图热改耗时', v: '01:04', focus: true },
        { k: '单机内存占用（--workers 1）', v: '稳定 < 4 GB', focus: false },
      ].forEach(function (item) {
        var r = ctx.el('div', item.focus ? 'ev-row ev-row-focus' : 'ev-row');
        r.appendChild(ctx.el('span', 'ev-k', item.k));
        r.appendChild(ctx.el('span', 'ev-v', item.v));
        rows.appendChild(r);
      });
      evBody.appendChild(rows);
      evPop.viewportEl.appendChild(evBody);
      proofLayer.appendChild(evPop.el);

      var arrow = P.createCurvedArrow({
        from: { x: 73, y: 29 },
        to: { x: 58, y: 46 },
        bend: -0.22,
        tone: 'accent',
        strokeWidth: 4.4,
      });
      proofLayer.appendChild(arrow.el);

      var noteCol = ctx.el('div', 'note-col');
      var tag1 = P.createStickyTag({
        text: '所见即所得 · 局部热改',
        tone: 'accent',
        tiltDeg: -2.2,
      });
      var tag2 = P.createStickyTag({
        text: '重渲染整条 MP4',
        tone: 'danger',
        tiltDeg: 2.0,
        strike: true,
      });
      noteCol.appendChild(tag1.el);
      noteCol.appendChild(tag2.el);
      proofLayer.appendChild(noteCol);

      stage.appendChild(proofLayer);
      ctx.root.appendChild(stage);

      return {
        hub: hub,
        evPop: evPop,
        arrow: arrow,
        tag1: tag1,
        tag2: tag2,
      };
    },
    animate: function (ctx, tl, at, dur) {
      var M = root.KFTimeline && root.KFTimeline.motion;
      var ezSnap = (M && M.curves && M.curves.snapSettle) || function (v) { return 1 - Math.pow(1 - v, 3); };
      var ezCam = (M && M.curves && M.curves.cameraInOut) || function (v) { return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; };
      var s = ctx.nodes;

      function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

      var clock = { u: 0 };
      function render() {
        var t = clamp01(clock.u) * dur;

        // 0.0 - 2.2s: Spatial Hub enters cleanly and holds chapter orientation, then exits cleanly
        var hubIn = clamp01(t / 0.85);
        var hubOut = ezCam(clamp01((t - 2.0) / 0.36));
        s.hub.update(hubIn, hubOut);

        // 2.25s+: Evidence popup springs in, extracts metric chip, curved arrow + tilted sticky notes land
        var popP = clamp01((t - 2.22) / 0.42);
        var chipP = clamp01((t - 2.68) / 0.36);
        s.evPop.update(popP, chipP, { dx: 0, dy: 0 });

        var arrowP = ezSnap(clamp01((t - 2.95) / 0.36));
        s.arrow.update(arrowP);

        var t1P = clamp01((t - 2.85) / 0.34);
        var t2P = clamp01((t - 3.20) / 0.34);
        var t2Strike = ezSnap(clamp01((t - 3.65) / 0.30));
        s.tag1.update(t1P, 0);
        s.tag2.update(t2P, t2Strike);
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
