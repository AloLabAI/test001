/*
  kf-clock-timeline-case：跨夜电子时钟时间轴（digital-timeline）/ 24h 环形排队模型（radial-24h）。
  纯确定性 timeline clock 驱动（MIT MiniTimeline 与 GSAP 双引擎一致）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF clock-timeline-case] 请先加载 kf.js');
  }
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }

  KF.define('clock-timeline-case', {
    variants: ['digital-timeline', 'radial-24h'],
    defaults: { dur: 6.0, variant: 'digital-timeline' },
    mediaPolicy: 'optional',
    capabilities: ['video-sync'],
    mediaSlots: ['steps[].media', 'steps[].imgSrc', 'outputs[].media', 'outputs[].imgSrc'],

    doc: [
      '适用：跨夜热点实战时间轴（digital-timeline）或“人工 30 分钟 + AI 24 小时排队多产”（radial-24h）；约 6.0s 窗口。',
      '不适用：单一静态数值或纯三栏方案对比。',
      'props（digital-timeline）：steps 必填 [{ time, label, sub?, imgSrc?, badge? }]（2–6 项）；clockSub 可选时钟副标；summary 可选底部总结徽章。',
      'props（radial-24h）：dialTitle 可选（默认 "24 小时"）；humanLabel / aiLabel 可选；humanFraction 可选（默认 0.05）；outputs 可选 [{ title, tag?, imgSrc? }]（最多 6 张）；summary 可选。',
      '默认 dur：6.0。'
    ].join('\n'),

    demo: {
      at: 0.1,
      dur: 6.0,
      variant: 'digital-timeline',
      props: {
        clockSub: '发完一段话就去睡觉了',
        summary: '不到 2 小时全部剪完发布',
        steps: [
          { time: '23:29', label: '查资料', sub: '公告与来源' },
          { time: '23:32', label: '找原片', sub: '拆分镜头' },
          { time: '23:51', label: '写稿', sub: '逐字口吻' },
          { time: '00:02', label: '配音', sub: '自动对齐' },
          { time: '01:23', label: '剪辑', sub: '自检出片' },
          { time: '02:17', label: '发布', sub: '抢占首发' }
        ]
      }
    },

    demoAlt: {
      at: 0.1,
      dur: 5.5,
      variant: 'radial-24h',
      props: {
        dialTitle: '24 小时',
        humanLabel: '我只花 30 分钟',
        aiLabel: '其余全交 AI',
        humanFraction: 0.05,
        summary: '一天 5–10 期完全不同视频',
        outputs: [
          { title: '热点深度分析', tag: '#01' },
          { title: '工具实测盘点', tag: '#02' },
          { title: '案例复盘拆解', tag: '#03' },
          { title: '教程全流程', tag: '#04' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props || {};
      var frame = el('div', 'frame');

      if (ctx.variant === 'radial-24h') {
        var layout = el('div', 'radial-layout');
        var dialWrap = el('div', 'dialwrap');
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'kf-clock-timeline-case-dialsvg');
        svg.setAttribute('viewBox', '0 0 240 240');

        var r = 96;
        var circ = 2 * Math.PI * r;
        var bgC = document.createElementNS(SVG_NS, 'circle');
        bgC.setAttribute('class', 'kf-clock-timeline-case-dial-bg');
        bgC.setAttribute('cx', '120');
        bgC.setAttribute('cy', '120');
        bgC.setAttribute('r', String(r));
        svg.appendChild(bgC);

        var aiC = document.createElementNS(SVG_NS, 'circle');
        aiC.setAttribute('class', 'kf-clock-timeline-case-dial-ai');
        aiC.setAttribute('cx', '120');
        aiC.setAttribute('cy', '120');
        aiC.setAttribute('r', String(r));
        aiC.setAttribute('transform', 'rotate(-90 120 120)');
        aiC.setAttribute('stroke-dasharray', circ.toFixed(2));
        aiC.setAttribute('stroke-dashoffset', circ.toFixed(2));
        svg.appendChild(aiC);

        var humanFrac = typeof props.humanFraction === 'number' ? clamp01(props.humanFraction) : 0.05;
        var humanC = document.createElementNS(SVG_NS, 'circle');
        humanC.setAttribute('class', 'kf-clock-timeline-case-dial-human');
        humanC.setAttribute('cx', '120');
        humanC.setAttribute('cy', '120');
        humanC.setAttribute('r', String(r));
        humanC.setAttribute('transform', 'rotate(-90 120 120)');
        humanC.setAttribute('stroke-dasharray', (circ * humanFrac).toFixed(2) + ' ' + circ.toFixed(2));
        svg.appendChild(humanC);

        dialWrap.appendChild(svg);
        var center = el('div', 'dial-center');
        center.appendChild(el('div', 'dial-big', String(props.dialTitle || '24 小时')));
        center.appendChild(el('div', 'dial-sub', String(props.humanLabel || '人工 30 分钟')));
        dialWrap.appendChild(center);
        layout.appendChild(dialWrap);

        var outputs = Array.isArray(props.outputs) ? props.outputs.slice(0, 6) : [];
        var outCards = [];
        var outHandles = [];
        if (outputs.length > 0) {
          var oGrid = el('div', 'outputs');
          for (var oi = 0; oi < outputs.length; oi += 1) {
            var o = outputs[oi] || {};
            var oc = el('div', 'outcard');
            var oMedia = o.media !== undefined ? o.media : o.imgSrc;
            outHandles.push(KF.mountMedia(oc, oMedia, {
              className: 'kf-clock-timeline-case-outimg',
              fit: 'cover',
              alt: String(o.title || ''),
              loop: true
            }));
            if (o.tag) oc.appendChild(el('span', 'outtag', String(o.tag)));
            oc.appendChild(el('div', 'outtitle', String(o.title || '')));
            oGrid.appendChild(oc);
            outCards.push(oc);
          }
          layout.appendChild(oGrid);
        }
        frame.appendChild(layout);

        var rSum = props.summary ? el('div', 'summary', String(props.summary)) : null;
        if (rSum) frame.appendChild(rSum);
        ctx.root.appendChild(frame);

        return {
          mode: 'radial',
          dialWrap: dialWrap,
          aiCircle: aiC,
          humanCircle: humanC,
          circ: circ,
          humanFrac: humanFrac,
          outCards: outCards,
          mediaHandles: outHandles,
          summaryEl: rSum
        };
      }

      // digital-timeline
      var steps = Array.isArray(props.steps) && props.steps.length > 0
        ? props.steps.slice(0, 6)
        : [{ time: '00:00', label: '开始' }];

      var clockWrap = el('div', 'clock');
      var digits = el('div', 'digits', String(steps[0].time || '00:00'));
      clockWrap.appendChild(digits);
      if (props.clockSub) {
        clockWrap.appendChild(el('div', 'clocksub', String(props.clockSub)));
      }
      frame.appendChild(clockWrap);

      var trackWrap = el('div', 'trackwrap');
      var cards = el('div', 'cards');
      if (ctx.ratio !== '9:16') {
        cards.style.gridTemplateColumns = 'repeat(' + steps.length + ', minmax(0, 1fr))';
      }
      var stepEls = [];
      var stepHandles = [];
      for (var si = 0; si < steps.length; si += 1) {
        var st = steps[si] || {};
        var sWrap = el('div', 'step');
        var card = el('div', 'card');
        var stMedia = st.media !== undefined ? st.media : st.imgSrc;
        stepHandles.push(KF.mountMedia(card, stMedia, {
          className: 'kf-clock-timeline-case-img',
          fit: 'cover',
          alt: String(st.label || ''),
          loop: true,
          fallback: function (container) {
            container.appendChild(el('div', 'card-badge', String(st.badge || st.time || '0' + (si + 1))));
            if (st.sub) container.appendChild(el('div', 'card-sub', String(st.sub)));
            return container;
          }
        }));
        sWrap.appendChild(card);
        var meta = el('div', 'meta');
        meta.appendChild(el('div', 'steplabel', String(st.label || '')));
        if (st.time) meta.appendChild(el('div', 'steptime', String(st.time)));
        sWrap.appendChild(meta);
        cards.appendChild(sWrap);
        stepEls.push({ el: sWrap, time: String(st.time || '') });
      }
      trackWrap.appendChild(cards);

      var rail = el('div', 'rail');
      var railFill = el('div', 'railfill');
      rail.appendChild(railFill);
      trackWrap.appendChild(rail);
      frame.appendChild(trackWrap);

      var sumEl = props.summary ? el('div', 'summary', String(props.summary)) : null;
      if (sumEl) frame.appendChild(sumEl);
      ctx.root.appendChild(frame);

      return { mode: 'digital', digits: digits, stepEls: stepEls, mediaHandles: stepHandles, railFill: railFill, summaryEl: sumEl };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { s: 0 };

      function render() {
        var u = clamp01(clock.s / Math.max(0.1, dur));
        if (Array.isArray(n.mediaHandles)) {
          for (var mh = 0; mh < n.mediaHandles.length; mh += 1) {
            if (n.mediaHandles[mh] && n.mediaHandles[mh].isVideo) {
              n.mediaHandles[mh].sync(clock.s);
            }
          }
        }
        if (n.mode === 'radial') {
          var humanP = easeOutCubic(clamp01(u / 0.16));
          n.humanCircle.style.opacity = humanP.toFixed(3);
          var aiP = easeOutCubic(clamp01((u - 0.14) / 0.34));
          n.aiCircle.setAttribute('stroke-dashoffset', (n.circ * (1 - aiP * (1 - n.humanFrac))).toFixed(2));
          n.aiCircle.style.opacity = aiP > 0.01 ? '1' : '0';

          for (var i = 0; i < n.outCards.length; i += 1) {
            var startU = 0.42 + (i / Math.max(1, n.outCards.length)) * 0.34;
            var op = easeOutCubic(clamp01((u - startU) / 0.14));
            n.outCards[i].style.opacity = op.toFixed(3);
            n.outCards[i].style.transform = 'translateY(' + ((1 - op) * 20).toFixed(2) + 'px) scale(' + (0.92 + 0.08 * op).toFixed(4) + ')';
          }
          if (n.summaryEl) {
            var sp = easeOutCubic(clamp01((u - 0.78) / 0.14));
            n.summaryEl.style.opacity = sp.toFixed(3);
            n.summaryEl.style.transform = 'translateY(' + ((1 - sp) * 12).toFixed(2) + 'px)';
          }
          return;
        }

        // digital-timeline
        var trackU = clamp01((u - 0.06) / 0.72);
        var activeIdx = Math.min(n.stepEls.length - 1, Math.floor(trackU * n.stepEls.length));
        n.digits.textContent = n.stepEls[activeIdx].time || n.digits.textContent;
        n.railFill.style.width = (trackU * 100).toFixed(2) + '%';

        for (var k = 0; k < n.stepEls.length; k += 1) {
          var stepStart = (k / Math.max(1, n.stepEls.length)) * 0.72 + 0.04;
          var stP = easeOutCubic(clamp01((u - stepStart) / 0.12));
          n.stepEls[k].el.style.opacity = stP.toFixed(3);
          n.stepEls[k].el.style.transform = 'translateY(' + ((1 - stP) * 16).toFixed(2) + 'px)';
          n.stepEls[k].el.classList.toggle('is-active', k === activeIdx);
        }
        if (n.summaryEl) {
          var dSum = easeOutCubic(clamp01((u - 0.8) / 0.14));
          n.summaryEl.style.opacity = dSum.toFixed(3);
          n.summaryEl.style.transform = 'translateY(' + ((1 - dSum) * 12).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
