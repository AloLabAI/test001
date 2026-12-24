/*
  kf-line-chart：折线 / 面积趋势图（1–2 条曲线描边生长 + 拐点/峰值标注）。
  采用 pathLength="100" 与 clipPath 宽度代理实现纯确定性绘制，兼容 GSAP 与 MIT KFTimeline，零 DOM 测量。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF line-chart] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF line-chart] ' + message);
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

  function formatVal(v, unit) {
    var abs = Math.abs(v);
    var numStr = Number.isInteger(v) ? String(v) : (abs >= 100 ? v.toFixed(0) : v.toFixed(1));
    return numStr + (unit || '');
  }

  function buildSmoothPath(pts) {
    if (pts.length < 2) {
      return '';
    }
    var d = 'M ' + pts[0].x.toFixed(2) + ' ' + pts[0].y.toFixed(2);
    for (var i = 0; i < pts.length - 1; i += 1) {
      var p0 = pts[i === 0 ? 0 : i - 1];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[i + 2 < pts.length ? i + 2 : pts.length - 1];
      var cp1x = p1.x + (p2.x - p0.x) / 6;
      var cp1y = p1.y + (p2.y - p0.y) / 6;
      var cp2x = p2.x - (p3.x - p1.x) / 6;
      var cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ' C ' + cp1x.toFixed(2) + ' ' + cp1y.toFixed(2) + ', ' +
        cp2x.toFixed(2) + ' ' + cp2y.toFixed(2) + ', ' +
        p2.x.toFixed(2) + ' ' + p2.y.toFixed(2);
    }
    return d;
  }

  function validateInputs(props) {
    var title = requiredText(props.title, 'title');
    var subtitle = optionalText(props.subtitle, 'subtitle');
    var unit = optionalText(props.unit, 'unit');

    if (!Array.isArray(props.xLabels) || props.xLabels.length < 3 || props.xLabels.length > 8) {
      fail('props.xLabels 必填，且必须包含 3–8 个非空标签');
    }
    var xLabels = props.xLabels.map(function (lbl, i) {
      return requiredText(lbl, 'xLabels[' + i + ']');
    });

    if (!Array.isArray(props.series) || props.series.length < 1 || props.series.length > 2) {
      fail('props.series 必填，且必须包含 1–2 组曲线对象 { name, values }');
    }

    var series = props.series.map(function (s, si) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) {
        fail('props.series[' + si + '] 必须是对象');
      }
      var name = requiredText(s.name, 'series[' + si + '].name');
      if (!Array.isArray(s.values) || s.values.length !== xLabels.length) {
        fail('props.series[' + si + '].values 长度必须与 xLabels 一致（' + xLabels.length + '）');
      }
      var values = s.values.map(function (v, vi) {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          fail('props.series[' + si + '].values[' + vi + '] 必须是有限数字');
        }
        return v;
      });
      return { name: name, values: values };
    });

    var callout = null;
    if (props.callout !== undefined && props.callout !== null) {
      if (typeof props.callout !== 'object' || Array.isArray(props.callout)) {
        fail('props.callout 必须是对象 { index, label }');
      }
      var idx = props.callout.index;
      if (!Number.isInteger(idx) || idx < 0 || idx >= xLabels.length) {
        fail('props.callout.index 必须是 0–' + (xLabels.length - 1) + ' 的整数');
      }
      callout = {
        index: idx,
        label: requiredText(props.callout.label, 'callout.label')
      };
    }

    var historySplitIndex = null;
    if (props.historySplitIndex !== undefined && props.historySplitIndex !== null) {
      if (!Number.isInteger(props.historySplitIndex) || props.historySplitIndex < 1 || props.historySplitIndex >= xLabels.length - 1) {
        fail('props.historySplitIndex 必须是 1–' + (xLabels.length - 2) + ' 的整数');
      }
      historySplitIndex = props.historySplitIndex;
    }

    var branchSeries = null;
    if (props.branchSeries !== undefined && props.branchSeries !== null) {
      var bs = props.branchSeries;
      if (typeof bs !== 'object' || Array.isArray(bs)) {
        fail('props.branchSeries 必须是对象 { name, values, startIndex?, label? }');
      }
      var bStart = bs.startIndex !== undefined && bs.startIndex !== null ? bs.startIndex : (historySplitIndex !== null ? historySplitIndex : Math.floor(xLabels.length / 2));
      if (!Number.isInteger(bStart) || bStart < 0 || bStart >= xLabels.length - 1) {
        fail('props.branchSeries.startIndex 越界');
      }
      var expectedLen = xLabels.length - bStart;
      if (!Array.isArray(bs.values) || (bs.values.length !== expectedLen && bs.values.length !== xLabels.length)) {
        fail('props.branchSeries.values 长度须为 ' + expectedLen + '（从 startIndex 起）或 ' + xLabels.length);
      }
      var bVals = bs.values.length === xLabels.length ? bs.values.slice(bStart) : bs.values.slice();
      bVals.forEach(function (v, vi) {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          fail('props.branchSeries.values[' + vi + '] 必须是有限数字');
        }
      });
      branchSeries = {
        name: optionalText(bs.name, 'branchSeries.name') || '对照假设',
        startIndex: bStart,
        values: bVals,
        label: optionalText(bs.label, 'branchSeries.label')
      };
    }

    var bands = [];
    if (props.bands !== undefined && props.bands !== null) {
      if (!Array.isArray(props.bands) || props.bands.length > 3) {
        fail('props.bands 若提供，最多包含 3 个区间 [{ fromIndex, toIndex, label? }]');
      }
      bands = props.bands.map(function (bd, bi) {
        if (!bd || typeof bd !== 'object') fail('props.bands[' + bi + '] 必须是对象');
        if (!Number.isInteger(bd.fromIndex) || !Number.isInteger(bd.toIndex) || bd.fromIndex < 0 || bd.toIndex >= xLabels.length || bd.toIndex <= bd.fromIndex) {
          fail('props.bands[' + bi + '] 区间索引越界或未递增');
        }
        return {
          fromIndex: bd.fromIndex,
          toIndex: bd.toIndex,
          label: optionalText(bd.label, 'bands[' + bi + '].label')
        };
      });
    }

    return {
      title: title,
      subtitle: subtitle,
      unit: unit,
      xLabels: xLabels,
      series: series,
      callout: callout,
      historySplitIndex: historySplitIndex,
      branchSeries: branchSeries,
      bands: bands
    };
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  KF.define('line-chart', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },

    doc: [
      '适用：展示连续走势、营收/流量增长曲线、指数爆发、拐点分段推演、假设分叉对比或双线走势对比，约 3.2s。',
      '不适用：离散分类排名对比（改用 bar-chart-grow / rank-bars）或单一指标配迷你趋势（改用 metric-sparkline）。',
      '何时启用分段推演模式（story-draw）：',
      '  - 口播先交代历史走势再讲“如果从拐点往后…”时，传入 historySplitIndex（历史段开场即显，仅从拐点起生长新段）；',
      '  - 口播对比“另一种假设未来”时，传入 branchSeries（从拐点岔出虚线对照未来）；',
      '  - 口播强调特定阶段区间时，传入 bands（竖向半透区间色带逐个罩住）。',
      'props：title 必填；xLabels 必填 3–8 个非空横轴标签；series 必填 1–2 组 [{ name, values }]；subtitle / unit / callout({ index, label }) / historySplitIndex / branchSeries({ name, values, startIndex?, label? }) / bands([{ fromIndex, toIndex, label? }]) 可选。',
      '默认 dur：3.2。variants：card（默认）/ transparent。',
      '节奏：卡片与坐标轴入场 → 曲线（或拐点后预测段）描边生长 → 可选虚线假设分叉与区间色带依次展开 → 拐点标签锁定。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.2,
      variant: 'card',
      props: {
        title: 'AI 辅助剪辑后单条完播走势',
        subtitle: '近 6 期实测平均完播率 vs 传统手工剪辑',
        unit: '%',
        xLabels: ['EP01', 'EP02', 'EP03', 'EP04', 'EP05', 'EP06'],
        series: [
          { name: 'AI 节拍分镜', values: [28, 34, 41, 53, 64, 72] },
          { name: '纯口播粗剪', values: [27, 29, 28, 31, 30, 32] }
        ],
        callout: { index: 5, label: '72% 新高' }
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: '复利曲线的拐点效应',
        unit: 'x',
        xLabels: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5'],
        series: [
          { name: '复利积累', values: [1.0, 1.4, 2.2, 4.1, 8.6] }
        ],
        callout: { index: 3, label: '拐点爆发 4.1x' }
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var data = validateInputs(ctx.props);

      var allVals = [];
      data.series.forEach(function (s) {
        s.values.forEach(function (v) { allVals.push(v); });
      });
      if (data.branchSeries) {
        data.branchSeries.values.forEach(function (v) { allVals.push(v); });
      }
      var minRaw = Math.min.apply(null, allVals);
      var maxRaw = Math.max.apply(null, allVals);
      var spanRaw = Math.max(1e-6, maxRaw - minRaw);
      var roughStep = spanRaw / 3;
      var mag = Math.pow(10, Math.floor(Math.log(roughStep) / Math.LN10));
      var norm = roughStep / mag;
      var niceUnit = norm <= 1 ? 1 : (norm <= 2 ? 2 : (norm <= 5 ? 5 : 10));
      var tickStep = niceUnit * mag;
      var yMin = minRaw >= 0 && minRaw <= maxRaw * 0.35 ? 0 : Math.floor(minRaw / tickStep) * tickStep;
      var yMax = Math.ceil((maxRaw + tickStep * 0.25) / tickStep) * tickStep;
      if (yMax <= yMin) yMax = yMin + tickStep * 3;

      var W = 760;
      var H = 280;
      var padL = 62;
      var padR = 30;
      var padT = 40;
      var padB = 34;
      var plotW = W - padL - padR;
      var plotH = H - padT - padB;

      function xAt(idx) {
        return padL + (data.xLabels.length > 1 ? (plotW * idx) / (data.xLabels.length - 1) : plotW / 2);
      }
      function yAt(val) {
        var frac = (val - yMin) / (yMax - yMin);
        return padT + plotH * (1 - frac);
      }

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var head = el('div', 'head');
      var titles = el('div', 'titles');
      var titleClip = el('div', 'title-clip');
      var titleEl = el('h2', 'title', data.title);
      titleClip.appendChild(titleEl);
      titles.appendChild(titleClip);
      var subEl = null;
      if (data.subtitle) {
        subEl = el('p', 'subtitle', data.subtitle);
        titles.appendChild(subEl);
      }
      head.appendChild(titles);

      var legend = el('div', 'legend');
      data.series.forEach(function (s, idx) {
        var item = el('span', 'legend-item');
        var sw = el('span', idx === 0 ? 'legend-swatch legend-swatch-primary' : 'legend-swatch legend-swatch-secondary');
        item.appendChild(sw);
        item.appendChild(el('span', 'legend-text', s.name));
        legend.appendChild(item);
      });
      head.appendChild(legend);
      panel.appendChild(head);

      var plot = el('div', 'plot');
      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'kf-line-chart-svg' });

      var defs = svgEl('defs');
      var gradId = ctx.uid('area-grad');
      var clipId = ctx.uid('area-clip');

      var grad = svgEl('linearGradient', { id: gradId, x1: '0', y1: '0', x2: '0', y2: '1' });
      grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'var(--kf-color-accent)', 'stop-opacity': '0.26' }));
      grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'var(--kf-color-accent)', 'stop-opacity': '0' }));
      defs.appendChild(grad);

      var clip = svgEl('clipPath', { id: clipId });
      var clipRect = svgEl('rect', { x: padL, y: 0, width: 0, height: H });
      clip.appendChild(clipRect);
      defs.appendChild(clip);
      svg.appendChild(defs);

      // 水平网格与 Y 轴刻度（4 档）
      for (var gi = 0; gi <= 3; gi += 1) {
        var gy = padT + (plotH * gi) / 3;
        var gVal = yMax - ((yMax - yMin) * gi) / 3;
        svg.appendChild(svgEl('line', {
          x1: padL, y1: gy.toFixed(1), x2: W - padR, y2: gy.toFixed(1),
          class: gi === 3 ? 'kf-line-chart-axis' : 'kf-line-chart-grid'
        }));
        var tickY = svgEl('text', {
          x: padL - 10, y: (gy + 4.5).toFixed(1),
          'text-anchor': 'end',
          class: 'kf-line-chart-tick-y'
        });
        tickY.textContent = formatVal(gVal, data.unit);
        svg.appendChild(tickY);
      }

      // X 轴标签
      data.xLabels.forEach(function (lbl, xi) {
        var tx = svgEl('text', {
          x: xAt(xi).toFixed(1),
          y: H - 8,
          'text-anchor': 'middle',
          class: 'kf-line-chart-tick-x'
        });
        tx.textContent = lbl;
        svg.appendChild(tx);
      });

      // 可选竖向区间色带（先挂在曲线底层）
      var bandNodes = data.bands.map(function (bd) {
        var bx1 = xAt(bd.fromIndex);
        var bx2 = xAt(bd.toIndex);
        var rect = svgEl('rect', {
          x: bx1.toFixed(1),
          y: padT.toFixed(1),
          width: Math.max(4, bx2 - bx1).toFixed(1),
          height: plotH.toFixed(1),
          rx: '4',
          class: 'kf-line-chart-band'
        });
        svg.appendChild(rect);
        var lblEl = null;
        if (bd.label) {
          lblEl = svgEl('text', {
            x: ((bx1 + bx2) / 2).toFixed(1),
            y: (padT + 14).toFixed(1),
            'text-anchor': 'middle',
            class: 'kf-line-chart-band-lbl'
          });
          lblEl.textContent = bd.label;
          svg.appendChild(lblEl);
        }
        return { rect: rect, lbl: lblEl };
      });

      var primaryPts = data.series[0].values.map(function (v, i) { return { x: xAt(i), y: yAt(v), v: v }; });
      var primaryD = buildSmoothPath(primaryPts);
      var areaD = primaryD +
        ' L ' + primaryPts[primaryPts.length - 1].x.toFixed(2) + ' ' + (padT + plotH).toFixed(2) +
        ' L ' + primaryPts[0].x.toFixed(2) + ' ' + (padT + plotH).toFixed(2) + ' Z';

      var areaPath = svgEl('path', {
        d: areaD,
        fill: 'url(#' + gradId + ')',
        'clip-path': 'url(#' + clipId + ')'
      });
      svg.appendChild(areaPath);

      var secondaryPath = null;
      var secondaryDots = [];
      if (data.series.length === 2) {
        var secPts = data.series[1].values.map(function (v, i) { return { x: xAt(i), y: yAt(v), v: v }; });
        secondaryPath = svgEl('path', {
          d: buildSmoothPath(secPts),
          pathLength: '100',
          'stroke-dasharray': '100',
          'stroke-dashoffset': '100',
          class: 'kf-line-chart-line-secondary'
        });
        svg.appendChild(secondaryPath);
        secPts.forEach(function (pt) {
          var dot = svgEl('circle', {
            cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: '3.8',
            class: 'kf-line-chart-dot-secondary'
          });
          svg.appendChild(dot);
          secondaryDots.push(dot);
        });
      }

      var branchPath = null;
      var branchLabelEl = null;
      if (data.branchSeries) {
        var bs = data.branchSeries;
        var bPts = bs.values.map(function (v, vi) {
          return { x: xAt(bs.startIndex + vi), y: yAt(v), v: v };
        });
        branchPath = svgEl('path', {
          d: buildSmoothPath(bPts),
          pathLength: '100',
          'stroke-dasharray': '100',
          'stroke-dashoffset': '100',
          class: 'kf-line-chart-branch'
        });
        svg.appendChild(branchPath);
        var bEnd = bPts[bPts.length - 1];
        branchLabelEl = svgEl('text', {
          x: Math.min(W - padR - 4, bEnd.x - 4).toFixed(1),
          y: Math.max(padT + 14, bEnd.y - 10).toFixed(1),
          'text-anchor': 'end',
          class: 'kf-line-chart-branch-lbl'
        });
        branchLabelEl.textContent = bs.label || bs.name;
        svg.appendChild(branchLabelEl);
      }

      var primaryPath = svgEl('path', {
        d: primaryD,
        pathLength: '100',
        'stroke-dasharray': '100',
        'stroke-dashoffset': '100',
        class: 'kf-line-chart-line-primary'
      });
      svg.appendChild(primaryPath);

      var primaryDots = primaryPts.map(function (pt) {
        var dot = svgEl('circle', {
          cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: '5',
          class: 'kf-line-chart-dot-primary'
        });
        svg.appendChild(dot);
        return dot;
      });

      // 确定聚焦拐点/峰值
      var calloutIdx = 0;
      if (data.callout) {
        calloutIdx = data.callout.index;
      } else {
        var best = -Infinity;
        primaryPts.forEach(function (pt, idx) {
          if (pt.v >= best) {
            best = pt.v;
            calloutIdx = idx;
          }
        });
      }
      var cPt = primaryPts[calloutIdx];
      var calloutTextStr = data.callout ? data.callout.label : formatVal(cPt.v, data.unit);
      var boxW = Math.max(76, Math.min(180, calloutTextStr.length * 13 + 24));
      var boxH = 28;
      var boxX = Math.max(padL, Math.min(W - padR - boxW, cPt.x - boxW / 2));
      var boxY = Math.max(2, cPt.y - boxH - 14);

      var calloutLine = svgEl('line', {
        x1: cPt.x.toFixed(1), y1: cPt.y.toFixed(1),
        x2: cPt.x.toFixed(1), y2: (padT + plotH).toFixed(1),
        class: 'kf-line-chart-callout-line'
      });
      var calloutRing = svgEl('circle', {
        cx: cPt.x.toFixed(1), cy: cPt.y.toFixed(1), r: '10',
        class: 'kf-line-chart-callout-ring'
      });
      var calloutBox = svgEl('rect', {
        x: boxX.toFixed(1), y: boxY.toFixed(1), width: boxW.toFixed(1), height: boxH, rx: '14',
        class: 'kf-line-chart-callout-box'
      });
      var calloutLabel = svgEl('text', {
        x: (boxX + boxW / 2).toFixed(1), y: (boxY + 19).toFixed(1),
        'text-anchor': 'middle',
        class: 'kf-line-chart-callout-text'
      });
      calloutLabel.textContent = calloutTextStr;

      svg.appendChild(calloutLine);
      svg.appendChild(calloutRing);
      svg.appendChild(calloutBox);
      svg.appendChild(calloutLabel);

      plot.appendChild(svg);
      panel.appendChild(plot);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleEl: titleEl,
        subEl: subEl,
        legend: legend,
        clipRect: clipRect,
        plotW: plotW,
        primaryPath: primaryPath,
        secondaryPath: secondaryPath,
        branchPath: branchPath,
        branchLabelEl: branchLabelEl,
        bandNodes: bandNodes,
        historyStartFrac: data.historySplitIndex !== null ? data.historySplitIndex / Math.max(1, data.xLabels.length - 1) : 0,
        primaryDots: primaryDots,
        secondaryDots: secondaryDots,
        calloutNodes: [calloutLine, calloutRing, calloutBox, calloutLabel]
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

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
        t(0.06)
      );

      if (n.subEl) {
        tl.fromTo(
          n.subEl,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: d(0.15), ease: 'power2.out' },
          t(0.14)
        );
      }

      tl.fromTo(
        n.legend,
        { opacity: 0 },
        { opacity: 1, duration: d(0.14), ease: 'power2.out' },
        t(0.14)
      );

      // 曲线描边与面积渐变裁剪同步推进（支持 historySplitIndex 历史段开场即显）
      var startFrac = n.historyStartFrac || 0;
      var clock = { p: startFrac };
      function syncCurve() {
        var p = Math.max(0, Math.min(1, clock.p));
        var offset = (100 * (1 - p)).toFixed(2);
        n.primaryPath.setAttribute('stroke-dashoffset', offset);
        if (n.secondaryPath) {
          n.secondaryPath.setAttribute('stroke-dashoffset', offset);
        }
        n.clipRect.setAttribute('width', (n.plotW * p).toFixed(2));
      }
      syncCurve();

      tl.fromTo(
        clock,
        { p: startFrac },
        { p: 1, duration: d(0.50), ease: 'power2.inOut', onUpdate: syncCurve },
        t(0.18)
      );

      // 数据圆点随描边顺序点亮
      var dotCount = n.primaryDots.length;
      n.primaryDots.forEach(function (dot, i) {
        var frac = dotCount > 1 ? i / (dotCount - 1) : 0;
        var s = frac <= startFrac ? 0.14 : 0.2 + ((frac - startFrac) / Math.max(0.05, 1 - startFrac)) * 0.46;
        tl.fromTo(
          dot,
          { opacity: 0 },
          { opacity: 1, duration: d(0.08), ease: 'power2.out' },
          t(s)
        );
        if (n.secondaryDots[i]) {
          tl.fromTo(
            n.secondaryDots[i],
            { opacity: 0 },
            { opacity: 1, duration: d(0.08), ease: 'power2.out' },
            t(s)
          );
        }
      });

      // 假设分叉虚线（branchSeries）在主曲线到位后岔出
      if (n.branchPath) {
        var bClock = { p: 0 };
        var syncBranch = function () {
          var p = Math.max(0, Math.min(1, bClock.p));
          n.branchPath.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
        };
        syncBranch();
        tl.fromTo(bClock, { p: 0 }, { p: 1, duration: d(0.24), ease: 'power2.out', onUpdate: syncBranch }, t(0.58));
        if (n.branchLabelEl) {
          tl.fromTo(n.branchLabelEl, { opacity: 0 }, { opacity: 1, duration: d(0.14), ease: 'power2.out' }, t(0.76));
        }
      }

      // 竖向区间色带依次罩住
      if (n.bandNodes && n.bandNodes.length > 0) {
        n.bandNodes.forEach(function (bn, bi) {
          var bsAt = Math.min(0.84, 0.66 + bi * 0.08);
          tl.fromTo(bn.rect, { opacity: 0 }, { opacity: 1, duration: d(0.14), ease: 'power2.out' }, t(bsAt));
          if (bn.lbl) {
            tl.fromTo(bn.lbl, { opacity: 0 }, { opacity: 1, duration: d(0.14), ease: 'power2.out' }, t(bsAt + 0.04));
          }
        });
      }

      // 拐点/峰值聚焦标注弹出锁定
      tl.fromTo(
        n.calloutNodes,
        { opacity: 0 },
        { opacity: 1, duration: d(0.16), ease: 'power2.out', stagger: d(0.025) },
        t(0.74)
      );
    }
  });
})();
