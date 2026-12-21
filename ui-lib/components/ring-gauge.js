/*
  kf-ring-gauge：百分比环形占比（移植并重构自 ai-video-edit-skill/Ring，MIT License）。
  面板浮现 → 圆环缩放落位 → 进度弧与中心百分比同步确定性增长 → 右侧/下方解读浮入。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF ring-gauge] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF ring-gauge] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null || value === '') {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  KF.define('ring-gauge', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：强调单一百分比、市场占比、达成率、成功率或额度使用率，约 3.0s。',
      '不适用：2–4 组并列指标（改用 kpi-row）或分类数值柱状对比（改用 bar-chart-grow）。',
      'props：percent 必填 0–100 有限数字；label 必填圆环中心指标名；title / note 可选（留空隐藏）。',
      '默认 dur：3.0。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 圆环弹出 → 弧线与数字同步增长至目标百分比 → 标题与说明落位；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        percent: 78,
        label: '完播达成率',
        title: '前 3 秒留存决定全片',
        note: '加入结构化视觉锚点后，观众前 30 秒跳出率显著下降。'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.0,
      variant: 'transparent',
      props: {
        percent: 92,
        label: '复用覆盖率'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      if (typeof props.percent !== 'number' || !isFinite(props.percent) || props.percent < 0 || props.percent > 100) {
        fail('props.percent 必填，且必须是 0–100 的有限数字');
      }
      var percent = props.percent;
      var label = requiredText(props.label, 'label');
      var title = optionalText(props.title, 'title');
      var note = optionalText(props.note, 'note');

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');
      if (!title && !note) {
        panel.classList.add('kf-ring-gauge-panel-solo');
      }

      var dial = el('div', 'dial');
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 200 200');
      svg.setAttribute('class', 'kf-ring-gauge-svg');

      var track = document.createElementNS(SVG_NS, 'circle');
      track.setAttribute('cx', '100');
      track.setAttribute('cy', '100');
      track.setAttribute('r', '82');
      track.setAttribute('class', 'kf-ring-gauge-track');
      svg.appendChild(track);

      var arc = document.createElementNS(SVG_NS, 'circle');
      arc.setAttribute('cx', '100');
      arc.setAttribute('cy', '100');
      arc.setAttribute('r', '82');
      arc.setAttribute('pathLength', '100');
      arc.setAttribute('stroke-dasharray', '100');
      arc.setAttribute('stroke-dashoffset', '100');
      arc.setAttribute('class', 'kf-ring-gauge-arc');
      svg.appendChild(arc);

      dial.appendChild(svg);

      var center = el('div', 'center');
      var numWrap = el('div', 'num-wrap');
      var numEl = el('span', 'num', '0');
      numWrap.appendChild(numEl);
      numWrap.appendChild(el('span', 'pct', '%'));
      center.appendChild(numWrap);
      center.appendChild(el('p', 'label', label));
      dial.appendChild(center);

      panel.appendChild(dial);

      var titleText = null;
      var noteEl = null;
      if (title || note) {
        var copy = el('div', 'copy');
        if (title) {
          var titleEl = el('h2', 'title');
          titleText = el('span', 'title-text', title);
          titleEl.appendChild(titleText);
          copy.appendChild(titleEl);
        }
        if (note) {
          noteEl = el('p', 'note', note);
          copy.appendChild(noteEl);
        }
        panel.appendChild(copy);
      }

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        dial: dial,
        arc: arc,
        numEl: numEl,
        titleText: titleText,
        noteEl: noteEl,
        percent: percent
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.16), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.dial,
        { opacity: 0, scale: 0.86 },
        { opacity: 1, scale: 1, duration: d(0.22), ease: 'back.out(1.4)' },
        t(0.06)
      );

      var clock = { p: 0 };
      function syncRing() {
        var cur = Math.max(0, Math.min(100, clock.p));
        n.arc.setAttribute('stroke-dashoffset', (100 - cur).toFixed(2));
        n.numEl.textContent = String(Math.round(cur));
      }
      syncRing();

      tl.fromTo(
        clock,
        { p: 0 },
        { p: n.percent, duration: d(0.54), ease: 'power2.out', onUpdate: syncRing },
        t(0.16)
      );

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.2), ease: 'expo.out' },
          t(0.18)
        );
      }

      if (n.noteEl) {
        tl.fromTo(
          n.noteEl,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: d(0.2), ease: 'power2.out' },
          t(0.32)
        );
      }
    }
  });
})();
