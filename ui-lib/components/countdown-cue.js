/*
  kf-countdown-cue：倒计时 / 耗时计时器节拍卡（3→2→1→揭晓 或 00:00→00:08）。
  通过纯对象时钟代理驱动读数与圆环/进度条，完全确定性且支持任意时间点精确 seek。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF countdown-cue] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF countdown-cue] ' + message);
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    var trimmed = value.trim();
    return trimmed === '' ? fallback : trimmed;
  }

  function requiredFinite(value, field) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      fail('props.' + field + ' 必填，且必须是 >= 0 的有限数字');
    }
    return value;
  }

  function formatStopwatch(sec) {
    var total = Math.max(0, Math.round(sec));
    var mm = Math.floor(total / 60);
    var ss = total % 60;
    return (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
  }

  KF.define('countdown-cue', {
    variants: ['ring', 'flip', 'bar'],
    defaults: { dur: 3.0, variant: 'ring' },

    doc: [
      '适用：悬念揭晓前的 3-2-1 倒计时、思考留白倒数，或演示「只需 8 秒完成」的实时秒表计时，约 3.0s。',
      '不适用：展示营收/增长率等业务指标跳动（改用 kpi-counter / counter-hero）。',
      'props：from 必填起始数字（如 3 或 0）；to 必填结束数字（如 0 或 8）；mode 可选 countdown（默认倒数）| stopwatch（秒表 mm:ss）；label 可选顶部标题；unit 可选单位后缀（如 "s"）；endText 可选到达终点时的揭晓短词（如 "揭晓答案"）。',
      '默认 dur：3.0。variants：ring（默认圆环倒数）/ flip（翻页数字块）/ bar（横向进度条）。',
      '节奏：卡片弹性浮入 → 读数与圆环/进度条同步推进 → 到达终点切换 endText 并轻微脉冲定格。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'ring',
      props: {
        mode: 'countdown',
        from: 3,
        to: 0,
        label: '3 秒思考时间',
        endText: '揭晓答案'
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 2.6,
      variant: 'bar',
      props: {
        mode: 'stopwatch',
        from: 0,
        to: 12,
        label: '自动出片耗时'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var variant = ctx.variant || 'ring';
      var mode = optionalText(props.mode, 'mode', 'countdown');
      if (mode !== 'countdown' && mode !== 'stopwatch') {
        fail('props.mode 仅支持 countdown 或 stopwatch，收到 ' + mode);
      }
      var from = requiredFinite(props.from, 'from');
      var to = requiredFinite(props.to, 'to');
      var label = optionalText(props.label, 'label', '');
      var unit = optionalText(props.unit, 'unit', '');
      var endText = optionalText(props.endText, 'endText', '');

      var frame = el('div', 'frame');
      var box = el('div', 'box');

      if (label) {
        box.appendChild(el('div', 'label', label));
      }

      var valueEl = el('div', 'value');
      var ringProg = null;
      var barFill = null;

      if (variant === 'ring') {
        var ringWrap = el('div', 'ring-wrap');
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 120 120');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('class', 'kf-countdown-cue-ring-svg');

        var track = document.createElementNS(SVG_NS, 'circle');
        track.setAttribute('cx', '60');
        track.setAttribute('cy', '60');
        track.setAttribute('r', '50');
        track.setAttribute('class', 'kf-countdown-cue-ring-track');

        ringProg = document.createElementNS(SVG_NS, 'circle');
        ringProg.setAttribute('cx', '60');
        ringProg.setAttribute('cy', '60');
        ringProg.setAttribute('r', '50');
        ringProg.setAttribute('pathLength', '100');
        ringProg.setAttribute('stroke-dasharray', '100');
        ringProg.setAttribute('stroke-dashoffset', '0');
        ringProg.setAttribute('class', 'kf-countdown-cue-ring-prog');

        svg.appendChild(track);
        svg.appendChild(ringProg);
        ringWrap.appendChild(svg);
        ringWrap.appendChild(valueEl);
        box.appendChild(ringWrap);
      } else if (variant === 'flip') {
        var flipCard = el('div', 'flip-card');
        var divider = el('span', 'flip-divider');
        divider.setAttribute('aria-hidden', 'true');
        flipCard.appendChild(divider);
        flipCard.appendChild(valueEl);
        box.appendChild(flipCard);
      } else {
        box.appendChild(valueEl);
        var barTrack = el('div', 'bar-track');
        barFill = el('span', 'bar-fill');
        barTrack.appendChild(barFill);
        box.appendChild(barTrack);
      }

      valueEl.textContent = mode === 'stopwatch'
        ? formatStopwatch(from)
        : String(Math.round(from)) + unit;

      frame.appendChild(box);
      ctx.root.appendChild(frame);

      return {
        box: box,
        valueEl: valueEl,
        ringProg: ringProg,
        barFill: barFill,
        mode: mode,
        from: from,
        to: to,
        unit: unit,
        endText: endText
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };

      tl.fromTo(
        refs.box,
        { opacity: 0, scale: 0.88, y: 16 },
        { opacity: 1, scale: 1, y: 0, duration: d(0.18), ease: 'back.out(1.6)' },
        at
      );

      var clock = { p: 0 };
      var countEndRatio = refs.endText ? 0.84 : 0.94;

      function renderClock(p) {
        var clamped = Math.max(0, Math.min(1, p));
        var isDone = Boolean(refs.endText) && clamped >= 0.995;
        if (isDone) {
          refs.valueEl.textContent = refs.endText;
          refs.valueEl.classList.add('is-end');
        } else {
          refs.valueEl.classList.remove('is-end');
          var raw = refs.from + (refs.to - refs.from) * clamped;
          if (refs.mode === 'stopwatch') {
            refs.valueEl.textContent = formatStopwatch(raw);
          } else {
            var val = refs.from >= refs.to ? Math.ceil(raw) : Math.floor(raw);
            if (clamped >= 0.995) {
              val = Math.round(refs.to);
            }
            refs.valueEl.textContent = String(val) + refs.unit;
          }
        }

        if (refs.ringProg) {
          var offset = refs.mode === 'countdown' ? clamped * 100 : (1 - clamped) * 100;
          refs.ringProg.setAttribute('stroke-dashoffset', String(offset));
        }
      }

      renderClock(0);

      tl.fromTo(
        clock,
        { p: 0 },
        {
          p: 1,
          duration: d(countEndRatio - 0.1),
          ease: 'none',
          onUpdate: function () {
            renderClock(clock.p);
          }
        },
        t(0.1)
      );

      if (refs.barFill) {
        var fromScale = refs.mode === 'countdown' ? 1 : 0;
        var toScale = refs.mode === 'countdown' ? 0 : 1;
        tl.fromTo(
          refs.barFill,
          { scaleX: fromScale },
          { scaleX: toScale, duration: d(countEndRatio - 0.1), ease: 'none' },
          t(0.1)
        );
      }

      if (refs.endText) {
        tl.fromTo(
          refs.valueEl,
          { scale: 0.82 },
          { scale: 1, duration: d(0.15), ease: 'back.out(2)' },
          t(countEndRatio)
        );
      }
    }
  });
})();
