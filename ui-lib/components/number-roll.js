/*
  kf-number-roll：数字滚动 + 落地强调 + 减速进度尺（单轮）。
  时间轴节拍按原 30fps / 70 帧的“入场 → 滚动 → 落地回弹”比例映射到外部传入的 dur。
  只向外部 tl 写补间；不创建自有时间轴，不使用计时器、逐帧循环、随机数或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF number-roll] 请先加载 kf.js');
  }

  var FRAMES = 70;
  var ROLL_START = 16;
  var ROLL_FRAMES = 44;
  var LAND_FRAME = 60;
  var BRAKE_RT = 0.78;
  var FADE_FRAMES = 7.5;
  var POP_HALF_FRAMES = 5;

  function fail(message) {
    throw new Error('[KF number-roll] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function finiteNumber(value, field) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('props.' + field + ' 必填，且必须是有限数字');
    }
    return value;
  }

  // 固定规则格式化，不依赖运行环境的区域设置。
  function formatNumber(value, decimals) {
    var fixed = Math.abs(value).toFixed(decimals);
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var sign = value < 0 ? '-' : '';
    return sign + parts.join('.');
  }

  function easeOutCubic(t) {
    var left = 1 - t;
    return 1 - left * left * left;
  }

  KF.define('number-roll', {
    variants: ['card'],
    defaults: { dur: 2.4, variant: 'card' },

    doc: [
      '适用：口播强调单一数值的起止变化（规模、增长、达成率、占比、进度）；约 2.4s 完整展示窗口，有一句明确主语可作 title。',
      '不适用：多值对比、明细列表。',
      'props：title 必填字符串；from / to 必填有限数字；decimals 可选 0–4 整数（默认 0）；prefix / unit / desc / phaseRising（默认 SURGING）/ phaseSlowing（默认 BRAKING）可选，prefix / unit / desc 留空即隐藏；READY / LOCKED 固定。',
      '默认 dur：2.4。',
      '节奏：数字滚动 + 落地强调 + 减速进度尺；单轮止于落地回弹，不含停留、淡出与循环。'
    ].join('\n'),
    demo: {
      at: 0.25,
      dur: 2.4,
      variant: 'card',
      props: {
        title: '累计总增长',
        from: 0,
        to: 20244,
        decimals: 0,
        phaseRising: 'SURGING',
        phaseSlowing: 'BRAKING'
      }
    },
    demoAlt: {
      at: 0.55,
      dur: 2.4,
      variant: 'card',
      props: {
        title: '交付准时率',
        desc: '按季度统计的口播说明',
        from: 92.4,
        to: 99.6,
        decimals: 1,
        prefix: '约',
        unit: '%',
        phaseRising: 'RISING',
        phaseSlowing: 'BRAKING'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var title = requiredText(props.title, 'title');
      var from = finiteNumber(props.from, 'from');
      var to = finiteNumber(props.to, 'to');
      var decimals = props.decimals === undefined ? 0 : props.decimals;
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4) {
        fail('props.decimals 必须是 0–4 的整数');
      }
      var prefix = optionalText(props.prefix, 'prefix', '');
      var unit = optionalText(props.unit, 'unit', '');
      var desc = optionalText(props.desc, 'desc', '');
      var phaseRising = optionalText(props.phaseRising, 'phaseRising', 'SURGING');
      var phaseSlowing = optionalText(props.phaseSlowing, 'phaseSlowing', 'BRAKING');

      var fromText = formatNumber(from, decimals);
      var toText = formatNumber(to, decimals);

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var ring = el('span', 'landed');
      ring.setAttribute('aria-hidden', 'true');
      card.appendChild(ring);

      var head = el('div', 'head');
      head.appendChild(el('div', 'title', title));

      var pill = el('div', 'pill');
      var pillHot = el('span', 'pill-hot');
      pillHot.setAttribute('aria-hidden', 'true');
      var pillTexts = el('span', 'pill-texts');
      var pillTextIdle = el('span', 'pill-text pill-text-idle', 'READY');
      var pillTextHot = el('span', 'pill-text pill-text-hot', 'READY');
      pillTextHot.setAttribute('aria-hidden', 'true');
      pillTextHot.setAttribute('data-layout-ignore', 'true');
      pillTexts.appendChild(pillTextIdle);
      pillTexts.appendChild(pillTextHot);
      pill.appendChild(pillHot);
      pill.appendChild(pillTexts);
      head.appendChild(pill);
      card.appendChild(head);

      var numRow = el('div', 'num-row');
      if (prefix) {
        numRow.appendChild(el('span', 'prefix', prefix));
      }
      var value = el('span', 'value');
      var valueBase = el('span', 'value-base', fromText);
      var valueHot = el('span', 'value-hot', fromText);
      valueHot.setAttribute('aria-hidden', 'true');
      valueHot.setAttribute('data-layout-ignore', 'true');
      value.appendChild(valueBase);
      value.appendChild(valueHot);
      numRow.appendChild(value);
      if (unit) {
        numRow.appendChild(el('span', 'unit', unit));
      }
      card.appendChild(numRow);

      if (desc) {
        card.appendChild(el('p', 'desc', desc));
      }

      var meter = el('div', 'meter');
      var track = el('div', 'track');
      var brake = el('span', 'brake');
      brake.setAttribute('aria-hidden', 'true');
      var fill = el('span', 'fill');
      fill.setAttribute('aria-hidden', 'true');
      track.appendChild(brake);
      track.appendChild(fill);
      meter.appendChild(track);

      var meta = el('div', 'meta');
      meta.appendChild(el('span', 'from', fromText));
      var pct = el('span', 'pct', '0%');
      meta.appendChild(pct);
      meta.appendChild(el('span', 'to', toText));
      meter.appendChild(meta);
      card.appendChild(meter);

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        ring: ring,
        pill: pill,
        pillHot: pillHot,
        pillTextIdle: pillTextIdle,
        pillTextHot: pillTextHot,
        numRow: numRow,
        valueBase: valueBase,
        valueHot: valueHot,
        pct: pct,
        fill: fill
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function start(frame) {
        return at + dur * (frame / FRAMES);
      }
      function span(frames) {
        return dur * (frames / FRAMES);
      }

      var lastLabel = 'READY';

      function setLabel(label) {
        if (label === lastLabel) {
          return;
        }
        lastLabel = label;
        n.pillTextIdle.textContent = label;
        n.pillTextHot.textContent = label;
        n.pill.hidden = label === '';
      }

      // 一个贯穿整轮的数值代理：由 tl 的当前时间唯一决定数字、百分比与阶段标签。
      var clock = { t: 0 };
      function update() {
        var frame = clock.t * FRAMES;
        var progress = 0;
        var rt = 0;
        if (frame >= LAND_FRAME) {
          progress = 1;
        } else if (frame >= ROLL_START) {
          rt = (frame - ROLL_START) / ROLL_FRAMES;
          progress = easeOutCubic(rt);
        }

        var text = formatNumber(fromValue + (toValue - fromValue) * progress, decimals);
        if (n.valueBase.textContent !== text) {
          n.valueBase.textContent = text;
          n.valueHot.textContent = text;
        }
        n.pct.textContent = Math.round(progress * 100) + '%';

        if (frame < ROLL_START) {
          setLabel('READY');
        } else if (frame < LAND_FRAME) {
          setLabel(rt < BRAKE_RT ? phaseRisingValue : phaseSlowingValue);
        } else {
          setLabel('LOCKED');
        }
      }

      var props = ctx.props;
      var fromValue = props.from;
      var toValue = props.to;
      var decimals = props.decimals === undefined ? 0 : props.decimals;
      var phaseRisingValue = typeof props.phaseRising === 'string' ? props.phaseRising.trim() : 'SURGING';
      var phaseSlowingValue = typeof props.phaseSlowing === 'string' ? props.phaseSlowing.trim() : 'BRAKING';

      // 入场：0–14 帧，easeOutCubic；yPercent 是原 18px/卡片高度 的容器相对近似。
      tl.fromTo(
        n.card,
        { opacity: 0, yPercent: 4.5, scale: 0.95 },
        { opacity: 1, yPercent: 0, scale: 1, duration: span(14), ease: 'power2.out' },
        start(0)
      );

      // 滚动：16–60 帧，进度条 scaleX 与 blur 同窗口；blur 在滚动开始前保持 none。
      tl.fromTo(
        n.fill,
        { scaleX: 0 },
        { scaleX: 1, duration: span(ROLL_FRAMES), ease: 'power2.out' },
        start(ROLL_START)
      );
      tl.fromTo(
        n.numRow,
        { filter: 'blur(1.6px)' },
        { filter: 'blur(0px)', duration: span(ROLL_FRAMES), ease: 'none', immediateRender: false },
        start(ROLL_START)
      );

      tl.fromTo(
        clock,
        { t: 0 },
        {
          t: 1,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            update();
          }
        },
        at
      );

      // 落地：60 帧切描边；颜色用静态双层 opacity 交叉淡入，持续约 0.25s（按 70 帧比例）。
      tl.set(n.ring, { opacity: 1 }, start(LAND_FRAME));
      tl.fromTo(
        [n.valueHot, n.pillHot, n.pillTextHot],
        { opacity: 0 },
        { opacity: 1, duration: span(FADE_FRAMES), ease: 'sine.inOut' },
        start(LAND_FRAME)
      );

      // 落地回弹：60–70 帧，1 → 1.045 → 1 的正弦半波。
      tl.to(n.numRow, { scale: 1.045, duration: span(POP_HALF_FRAMES), ease: 'sine.out' }, start(LAND_FRAME));
      tl.to(
        n.numRow,
        { scale: 1, duration: span(POP_HALF_FRAMES), ease: 'sine.in' },
        start(LAND_FRAME + POP_HALF_FRAMES)
      );
    }
  });
})();
