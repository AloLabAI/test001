/*
  kf-donut-breakdown：多段环形占比图（2–5 项构成拆解 + 图例联动 + 支持可选 cues）。
  使用 pathLength="100" 与分段弧长代理实现确定性逐段描边，自动高亮最大占比项。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF donut-breakdown] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF donut-breakdown] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null) {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function normalizeItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      fail('props.items 必填，且必须包含 2–5 项对象 { label, value, detail? }');
    }
    var sum = 0;
    var parsed = raw.map(function (it, i) {
      if (!it || typeof it !== 'object' || Array.isArray(it)) {
        fail('props.items[' + i + '] 必须是对象');
      }
      var label = requiredText(it.label, 'items[' + i + '].label');
      if (typeof it.value !== 'number' || !Number.isFinite(it.value) || it.value <= 0) {
        fail('props.items[' + i + '].value 必须是大于 0 的有限数字');
      }
      var detail = optionalText(it.detail, 'items[' + i + '].detail');
      sum += it.value;
      return { label: label, value: it.value, detail: detail };
    });

    var maxIdx = 0;
    for (var i = 1; i < parsed.length; i += 1) {
      if (parsed[i].value > parsed[maxIdx].value) {
        maxIdx = i;
      }
    }

    // 分配色阶：最大项固定取 tone-0（主强调色），其余按顺序分配 tone-1..4
    var nonMaxTone = 1;
    var accPct = 0;
    return parsed.map(function (it, idx) {
      var share = (it.value / sum) * 100;
      var roundedPct = idx === parsed.length - 1
        ? Math.max(1, Math.round(100 - accPct))
        : Math.max(1, Math.round(share));
      accPct += roundedPct;
      var isTop = idx === maxIdx;
      var tone = isTop ? 0 : Math.min(4, nonMaxTone++);
      return {
        label: it.label,
        value: it.value,
        detail: it.detail,
        share: share,
        pct: roundedPct,
        isTop: isTop,
        tone: tone
      };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 若提供，必须与 props.items 等长（' + count + ' 项）');
    }
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= dur) {
        fail('props.cues[' + i + '] 必须是落在 [0, dur) 内的有限数字');
      }
      if (i > 0 && v <= out[i - 1]) {
        fail('props.cues 必须严格递增');
      }
      out.push(v);
    }
    return out;
  }

  KF.define('donut-breakdown', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },

    doc: [
      '适用：将整体拆解为 2–5 个占比构成（预算分配、时间结构、收入构成、市场份额瓜分），约 3.2s。',
      '不适用：单一百分比达成率（改用 ring-gauge）或连续趋势曲线（改用 line-chart）。',
      'props：title 必填；items 必填 2–5 项 [{ label, value(>0), detail? }]（自动归一化占比并高亮最大项）；subtitle / centerValue / centerLabel 可选；cues 可选与 items 等长的递增秒数数组。',
      '默认 dur：3.2。variants：card（默认）/ transparent。',
      '节奏：面板浮入 → 圆环底座弹出 → 各段弧线与右侧图例/进度条逐项同步展开 → 中心核心数值锁定。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.2,
      variant: 'card',
      props: {
        title: '一条爆款口播的时间投入构成',
        subtitle: '用 AI 接管粗剪后，把 80% 精力聚焦在前期选题与钩子',
        centerValue: '100%',
        centerLabel: '总制作时间',
        items: [
          { label: '选题与前 3 秒钩子', value: 48, detail: '决定点击率与首屏留存' },
          { label: '文案结构与金句打磨', value: 30, detail: '每 15 秒设一个信息锚点' },
          { label: '拍摄与收音', value: 14 },
          { label: 'AI 自动字幕与动效', value: 8 }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: '季度预算配比',
        centerValue: '3 项',
        centerLabel: '核心投入',
        items: [
          { label: '内容研发', value: 55 },
          { label: '投流测试', value: 30 },
          { label: '工具与设备', value: 15 }
        ],
        cues: [0.35, 1.05, 1.75]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var subtitle = optionalText(props.subtitle, 'subtitle');
      var items = normalizeItems(props.items);
      var topItem = items.filter(function (it) { return it.isTop; })[0] || items[0];
      var centerValue = optionalText(props.centerValue, 'centerValue') || (topItem.pct + '%');
      var centerLabel = optionalText(props.centerLabel, 'centerLabel') || topItem.label;

      if (props.cues !== undefined && props.cues !== null) {
        if (!Array.isArray(props.cues) || props.cues.length !== items.length) {
          fail('props.cues 若提供，必须与 props.items 等长（' + items.length + ' 项）');
        }
      }

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var head = el('div', 'head');
      var titleClip = el('div', 'title-clip');
      var titleEl = el('h2', 'title', title);
      titleClip.appendChild(titleEl);
      head.appendChild(titleClip);
      var subEl = null;
      if (subtitle) {
        subEl = el('p', 'subtitle', subtitle);
        head.appendChild(subEl);
      }
      panel.appendChild(head);

      var body = el('div', 'body');

      // 左侧多段圆环 SVG
      var dial = el('div', 'dial');
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 220 220');
      svg.setAttribute('class', 'kf-donut-breakdown-svg');

      var track = document.createElementNS(SVG_NS, 'circle');
      track.setAttribute('cx', '110');
      track.setAttribute('cy', '110');
      track.setAttribute('r', '82');
      track.setAttribute('class', 'kf-donut-breakdown-track');
      svg.appendChild(track);

      var gap = items.length > 1 ? 0.9 : 0;
      var cursor = 0;
      var segNodes = items.map(function (it) {
        var arcLen = Math.max(0.5, it.share - gap);
        var startOffset = cursor;
        cursor += it.share;

        var circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('cx', '110');
        circle.setAttribute('cy', '110');
        circle.setAttribute('r', '82');
        circle.setAttribute('pathLength', '100');
        circle.setAttribute('stroke-dasharray', '0 100');
        circle.setAttribute('stroke-dashoffset', (-startOffset).toFixed(3));
        circle.setAttribute('class', 'kf-donut-breakdown-seg kf-donut-breakdown-seg-tone-' + it.tone);
        svg.appendChild(circle);

        return { circle: circle, arcLen: arcLen, startOffset: startOffset };
      });
      dial.appendChild(svg);

      var center = el('div', 'center');
      center.appendChild(el('div', 'center-val', centerValue));
      center.appendChild(el('div', 'center-lbl', centerLabel));
      dial.appendChild(center);
      body.appendChild(dial);

      // 右侧图例与微进度条
      var legend = el('div', 'legend');
      var rowNodes = items.map(function (it) {
        var row = el('div', it.isTop ? 'row row-top' : 'row');
        var rowHead = el('div', 'row-head');
        var rowLeft = el('div', 'row-left');
        var sw = el('span', 'swatch swatch-tone-' + it.tone);
        sw.setAttribute('aria-hidden', 'true');
        rowLeft.appendChild(sw);
        rowLeft.appendChild(el('span', 'label', it.label));
        rowHead.appendChild(rowLeft);
        var pctEl = el('span', 'pct', '0%');
        rowHead.appendChild(pctEl);
        row.appendChild(rowHead);

        if (it.detail) {
          row.appendChild(el('div', 'detail', it.detail));
        }

        var barTrack = el('div', 'bar-track');
        var barFill = el('span', 'bar-fill bar-tone-' + it.tone);
        barTrack.appendChild(barFill);
        row.appendChild(barTrack);

        legend.appendChild(row);
        return { row: row, pctEl: pctEl, barFill: barFill, pct: it.pct, share: it.share };
      });
      body.appendChild(legend);

      panel.appendChild(body);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleEl: titleEl,
        subEl: subEl,
        dial: dial,
        center: center,
        segNodes: segNodes,
        rowNodes: rowNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.segNodes.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, yPercent: 4, scale: 0.97 },
        { opacity: 1, yPercent: 0, scale: 1, duration: d(0.14), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.titleEl,
        { yPercent: 108 },
        { yPercent: 0, duration: d(0.18), ease: 'expo.out' },
        t(0.05)
      );

      if (n.subEl) {
        tl.fromTo(
          n.subEl,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.12)
        );
      }

      tl.fromTo(
        n.dial,
        { opacity: 0, scale: 0.88 },
        { opacity: 1, scale: 1, duration: d(0.2), ease: 'back.out(1.35)' },
        t(0.08)
      );

      var starts = [];
      if (cues) {
        starts = cues;
      } else {
        var first = dur * 0.18;
        var last = dur * 0.64;
        var step = count > 1 ? (last - first) / (count - 1) : 0;
        for (var i = 0; i < count; i += 1) {
          starts.push(first + i * step);
        }
      }

      n.segNodes.forEach(function (seg, idx) {
        var row = n.rowNodes[idx];
        var s = starts[idx];
        var nextS = idx < count - 1 ? starts[idx + 1] : dur;
        var rem = Math.max(0.08, dur - s);
        var segDur = Math.min(Math.max(0.22, (nextS - s) * 0.9), dur * 0.34, rem);

        var proxy = { p: 0 };
        function syncSlice() {
          var p = Math.max(0, Math.min(1, proxy.p));
          var drawn = seg.arcLen * p;
          seg.circle.setAttribute('stroke-dasharray', drawn.toFixed(3) + ' ' + (100 - drawn).toFixed(3));
          row.pctEl.textContent = Math.round(row.pct * p) + '%';
        }
        syncSlice();

        tl.fromTo(
          proxy,
          { p: 0 },
          { p: 1, duration: segDur, ease: 'power2.out', onUpdate: syncSlice },
          at + s
        );

        tl.fromTo(
          row.row,
          { opacity: 0, xPercent: 8 },
          { opacity: 1, xPercent: 0, duration: Math.min(segDur * 0.85, rem), ease: 'power3.out' },
          at + s
        );

        tl.fromTo(
          row.barFill,
          { scaleX: 0 },
          { scaleX: Math.max(0.04, row.share / 100), duration: segDur, ease: 'power2.out' },
          at + s
        );
      });

      var centerStart = Math.min(dur * 0.72, starts[0] + dur * 0.2);
      tl.fromTo(
        n.center,
        { opacity: 0, scale: 0.88 },
        { opacity: 1, scale: 1, duration: Math.min(dur * 0.22, Math.max(0.08, dur - centerStart)), ease: 'back.out(1.4)' },
        at + centerStart
      );
    }
  });
})();
