/*
  kf-slider-pill：紧凑玻璃滑块指示器（表达门槛/难度/要求从高到低或从低到高的直觉变化）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF slider-pill] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF slider-pill] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutCubic(t) {
    var u = 1 - clamp01(t);
    return 1 - u * u * u;
  }

  function easeInOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.25;
    var c2 = c1 * 1.525;
    return x < 0.5
      ? (Math.pow(2 * x, 2) * ((c2 + 1) * 2 * x - c2)) / 2
      : (Math.pow(2 * x - 2, 2) * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2;
  }

  function requiredText(v, field) {
    if (typeof v !== 'string' || v.trim() === '') fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null) return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
  }

  function pctNumber(v, field, fallback) {
    if (v === undefined || v === null) return fallback;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) {
      fail('props.' + field + ' 必须是 0–100 的有限数字');
    }
    return v;
  }

  KF.define('slider-pill', {
    variants: ['glass', 'minimal'],
    defaults: { dur: 2.0, variant: 'glass' },

    doc: [
      '适用：口播评价门槛、难度、要求、速度或成本高低时，在真人负空间或 sidecar 侧栏叠加轻巧滑块指示器（如「对 Agent 的要求：很低 ←●→ 高」「上手难度：超简单 ←●→ 硬核」）。',
      '不适用：多维度复杂数据对比。',
      'props：title 必填；leftLabel / rightLabel 必填两端刻度文案；toPct 必填目标位置（0–100）；fromPct 可选起始位置（默认与 toPct 反端 78 或 22）；kicker 可选眉标；activeSide 可选 left / right / auto（默认 auto，落定后高亮对应端文案）。',
      '默认 dur：2.0。',
      '节奏：卡片顺滑入场 → 滑块带微过冲滑至目标位 → 锁定目标刻度高亮。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.0,
      variant: 'glass',
      props: {
        kicker: 'REQUIREMENT',
        title: '对 Agent 的要求',
        leftLabel: '很低',
        rightLabel: '高',
        fromPct: 76,
        toPct: 14
      }
    },

    demoAlt: {
      at: 0.2,
      dur: 2.0,
      variant: 'minimal',
      props: {
        kicker: 'DIFFICULTY',
        title: '上手难度',
        leftLabel: '超简单',
        rightLabel: '硬核',
        fromPct: 68,
        toPct: 10
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var leftLabel = requiredText(props.leftLabel, 'leftLabel');
      var rightLabel = requiredText(props.rightLabel, 'rightLabel');
      var toPct = pctNumber(props.toPct, 'toPct', -1);
      if (toPct < 0) fail('props.toPct 必填（0–100）');
      var defaultFrom = toPct <= 50 ? 76 : 22;
      var fromPct = pctNumber(props.fromPct, 'fromPct', defaultFrom);
      var kicker = optionalText(props.kicker, 'kicker', '');
      var activeSide = optionalText(props.activeSide, 'activeSide', 'auto');
      if (activeSide !== 'auto' && activeSide !== 'left' && activeSide !== 'right') {
        fail('props.activeSide 必须是 auto / left / right');
      }

      var frame = el('div', 'frame');
      var card = el('div', 'card');
      var head = el('div', 'head');
      var kickerEl = el('div', 'kicker', kicker);
      kickerEl.hidden = !kicker;
      head.appendChild(kickerEl);
      head.appendChild(el('div', 'title', title));
      card.appendChild(head);

      var trackWrap = el('div', 'track-wrap');
      var track = el('div', 'track');
      var fill = el('div', 'fill');
      track.appendChild(fill);
      var thumb = el('div', 'thumb');
      trackWrap.appendChild(track);
      trackWrap.appendChild(thumb);
      card.appendChild(trackWrap);

      var ends = el('div', 'ends');
      var leftEl = el('span', 'end', leftLabel);
      var rightEl = el('span', 'end', rightLabel);
      ends.appendChild(leftEl);
      ends.appendChild(rightEl);
      card.appendChild(ends);

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        fill: fill,
        thumb: thumb,
        leftEl: leftEl,
        rightEl: rightEl,
        fromPct: fromPct,
        toPct: toPct,
        winSide: activeSide === 'auto' ? (toPct <= 50 ? 'left' : 'right') : activeSide
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var inP = easeOutCubic(clamp01(u / 0.24));
        var slideP = easeInOutBack(clamp01((u - 0.18) / 0.56));
        var curPct = Math.max(2, Math.min(98, n.fromPct + (n.toPct - n.fromPct) * slideP));
        var settled = u >= 0.68;

        n.card.style.opacity = inP.toFixed(3);
        n.card.style.transform = 'translateY(' + ((1 - inP) * 18).toFixed(2) + 'px) scale(' + (0.94 + 0.06 * inP).toFixed(3) + ')';
        n.fill.style.transform = 'scaleX(' + (curPct / 100).toFixed(4) + ')';
        n.thumb.style.left = curPct.toFixed(2) + '%';
        n.thumb.style.transform = 'scale(' + (settled ? 1.08 : 1).toFixed(3) + ')';
        n.leftEl.classList.toggle('is-hot', settled && n.winSide === 'left');
        n.rightEl.classList.toggle('is-hot', settled && n.winSide === 'right');
      }

      tl.fromTo(
        clock,
        { u: 0 },
        {
          u: 1,
          duration: dur,
          ease: 'none',
          onUpdate: render
        },
        at
      );
      render();
    }
  });
})();
