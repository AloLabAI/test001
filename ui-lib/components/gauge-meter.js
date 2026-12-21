/*
  kf-gauge-meter：半圆仪表盘（移植并重构自 ai-video-edit-skill/Gauge，MIT License）。
  面板浮现 → 仪表盘与三段色带描出 → 指针先定在初始值再带回弹甩向目标刻度，数值同步变化。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF gauge-meter] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF gauge-meter] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function validateRange(value, field) {
    if (typeof value !== 'number' || !isFinite(value) || value < 0 || value > 100) {
      fail('props.' + field + ' 必填，且必须是 0–100 的有限数字');
    }
    return value;
  }

  function arcPath(cx, cy, r, a0Deg, a1Deg) {
    var rad0 = (a0Deg * Math.PI) / 180;
    var rad1 = (a1Deg * Math.PI) / 180;
    var x0 = cx + r * Math.cos(rad0);
    var y0 = cy + r * Math.sin(rad0);
    var x1 = cx + r * Math.cos(rad1);
    var y1 = cy + r * Math.sin(rad1);
    return 'M ' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A ' + r + ' ' + r + ' 0 0 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2);
  }

  KF.define('gauge-meter', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },

    doc: [
      '适用：表达门槛、难度、风险、负载或热度从起始值大幅甩向目标值的变化（0–100），约 3.2s。',
      '不适用：静态占比百分比（改用 ring-gauge）或多组数据对比（改用 kpi-row）。',
      'props：from 必填 0–100；to 必填 0–100；label 必填指标说明；',
      '  title / unit / lowLabel（默认 低）/ highLabel（默认 高）可选。',
      '默认 dur：3.2。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 三段刻度弧描出 → 指针先停在 from 再带回弹甩到 to，读数同步滚动；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.2,
      variant: 'card',
      props: {
        title: 'AI 赋能后的制作门槛变化',
        from: 86,
        to: 18,
        unit: '分',
        label: '动效制作综合难度指数',
        lowLabel: '低门槛',
        highLabel: '高门槛'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.2,
      variant: 'transparent',
      props: {
        from: 24,
        to: 91,
        unit: '%',
        label: '团队复用效率指数',
        lowLabel: '偏低',
        highLabel: '拉满'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var fromVal = validateRange(props.from, 'from');
      var toVal = validateRange(props.to, 'to');
      var label = requiredText(props.label, 'label');
      var title = optionalText(props.title, 'title', '');
      var unit = optionalText(props.unit, 'unit', '');
      var lowLabel = optionalText(props.lowLabel, 'lowLabel', '低');
      var highLabel = optionalText(props.highLabel, 'highLabel', '高');

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        panel.appendChild(titleEl);
      }

      var dial = el('div', 'dial');
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 360 220');
      svg.setAttribute('class', 'kf-gauge-meter-svg');

      var cx = 180;
      var cy = 188;
      var R = 148;

      var track = document.createElementNS(SVG_NS, 'path');
      track.setAttribute('d', arcPath(cx, cy, R, -180, 0));
      track.setAttribute('class', 'kf-gauge-meter-track');
      svg.appendChild(track);

      var zones = [];
      var spans = [[-180, -124], [-118, -62], [-56, 0]];
      spans.forEach(function (sp, idx) {
        var p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', arcPath(cx, cy, R, sp[0], sp[1]));
        p.setAttribute('pathLength', '100');
        p.setAttribute('stroke-dasharray', '100');
        p.setAttribute('stroke-dashoffset', '100');
        p.setAttribute('class', 'kf-gauge-meter-zone-' + idx);
        svg.appendChild(p);
        zones.push(p);
      });

      for (var i = 0; i <= 10; i++) {
        var deg = -180 + i * 18;
        var rad = (deg * Math.PI) / 180;
        var tick = document.createElementNS(SVG_NS, 'line');
        tick.setAttribute('x1', (cx + (R - 22) * Math.cos(rad)).toFixed(1));
        tick.setAttribute('y1', (cy + (R - 22) * Math.sin(rad)).toFixed(1));
        tick.setAttribute('x2', (cx + (R - 32) * Math.cos(rad)).toFixed(1));
        tick.setAttribute('y2', (cy + (R - 32) * Math.sin(rad)).toFixed(1));
        tick.setAttribute('class', 'kf-gauge-meter-tick');
        svg.appendChild(tick);
      }

      var endL = document.createElementNS(SVG_NS, 'text');
      endL.setAttribute('x', '22');
      endL.setAttribute('y', '214');
      endL.setAttribute('text-anchor', 'start');
      endL.setAttribute('class', 'kf-gauge-meter-end');
      endL.textContent = lowLabel;
      svg.appendChild(endL);

      var endR = document.createElementNS(SVG_NS, 'text');
      endR.setAttribute('x', '338');
      endR.setAttribute('y', '214');
      endR.setAttribute('text-anchor', 'end');
      endR.setAttribute('class', 'kf-gauge-meter-end');
      endR.textContent = highLabel;
      svg.appendChild(endR);

      var needleGroup = document.createElementNS(SVG_NS, 'g');
      var needleLine = document.createElementNS(SVG_NS, 'line');
      needleLine.setAttribute('x1', String(cx));
      needleLine.setAttribute('y1', String(cy));
      needleLine.setAttribute('x2', String(cx + R - 34));
      needleLine.setAttribute('y2', String(cy));
      needleLine.setAttribute('class', 'kf-gauge-meter-needle');
      needleGroup.appendChild(needleLine);
      svg.appendChild(needleGroup);

      var hub = document.createElementNS(SVG_NS, 'circle');
      hub.setAttribute('cx', String(cx));
      hub.setAttribute('cy', String(cy));
      hub.setAttribute('r', '12');
      hub.setAttribute('class', 'kf-gauge-meter-hub');
      svg.appendChild(hub);

      dial.appendChild(svg);
      panel.appendChild(dial);

      var readout = el('div', 'readout');
      var valRow = el('div', 'val-row');
      var valEl = el('span', 'val', String(Math.round(fromVal)));
      valRow.appendChild(valEl);
      if (unit) {
        valRow.appendChild(el('span', 'unit', unit));
      }
      readout.appendChild(valRow);
      readout.appendChild(el('p', 'label', label));
      panel.appendChild(readout);

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        zones: zones,
        needleGroup: needleGroup,
        valEl: valEl,
        readout: readout,
        fromVal: fromVal,
        toVal: toVal
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.15), ease: 'power3.out' },
        t(0)
      );

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.16), ease: 'expo.out' },
          t(0.04)
        );
      }

      n.zones.forEach(function (zPath, idx) {
        var zClock = { offset: 100 };
        function syncZone() {
          zPath.setAttribute('stroke-dashoffset', zClock.offset.toFixed(2));
        }
        syncZone();
        tl.fromTo(
          zClock,
          { offset: 100 },
          { offset: 0, duration: d(0.18), ease: 'expo.out', onUpdate: syncZone },
          t(0.08 + idx * 0.06)
        );
      });

      var needleClock = { val: n.fromVal };
      function syncNeedle() {
        var v = Math.max(-3, Math.min(103, needleClock.val));
        var deg = -180 + (v / 100) * 180;
        n.needleGroup.setAttribute('transform', 'rotate(' + deg.toFixed(2) + ' 180 188)');
        n.valEl.textContent = String(Math.round(Math.max(0, Math.min(100, v))));
      }
      syncNeedle();

      // 指针先稳定停在 fromVal，在 0.34 处带回弹甩向 toVal
      tl.fromTo(
        needleClock,
        { val: n.fromVal },
        { val: n.toVal, duration: d(0.46), ease: 'back.out(1.3)', onUpdate: syncNeedle },
        t(0.34)
      );

      tl.fromTo(
        n.readout,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: d(0.16), ease: 'power2.out' },
        t(0.16)
      );
    }
  });
})();
