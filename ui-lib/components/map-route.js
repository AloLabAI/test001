/*
  kf-map-route：矢量抽象地图路线与图钉砸落组件（2–4 个城市/站点空间路径演进）。
  零外链地图瓦片，全矢量经纬网格与平滑贝塞尔航线，100% 离线确定性。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF map-route] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF map-route] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.65;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function requiredText(v, field) {
    if (typeof v !== 'string' || !v.trim()) fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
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

  var DEFAULT_COORDS = {
    2: [{ x: 140, y: 185 }, { x: 500, y: 115 }],
    3: [{ x: 105, y: 195 }, { x: 325, y: 108 }, { x: 535, y: 165 }],
    4: [{ x: 92, y: 205 }, { x: 245, y: 110 }, { x: 405, y: 182 }, { x: 552, y: 98 }]
  };

  function normalizeStops(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.stops 必填，且必须包含 2–4 个站点对象 [{ label, sub?, x?, y? }]');
    }
    var preset = DEFAULT_COORDS[raw.length];
    return raw.map(function (st, idx) {
      if (typeof st === 'string') {
        return { label: requiredText(st, 'stops[' + idx + ']'), sub: '', x: preset[idx].x, y: preset[idx].y };
      }
      if (!st || typeof st !== 'object') fail('props.stops[' + idx + '] 必须是字符串或对象');
      var label = requiredText(st.label, 'stops[' + idx + '].label');
      var sub = optionalText(st.sub, 'stops[' + idx + '].sub', '');
      var x = typeof st.x === 'number' && Number.isFinite(st.x) ? Math.max(60, Math.min(580, st.x)) : preset[idx].x;
      var y = typeof st.y === 'number' && Number.isFinite(st.y) ? Math.max(55, Math.min(235, st.y)) : preset[idx].y;
      return { label: label, sub: sub, x: x, y: y };
    });
  }

  KF.define('map-route', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：出海扩张、物流供应链、多城巡演、地域转移或跨区域对比（抽象经纬地图上航线逐段生长 + 图钉砸落弹跳 + 地名签出），约 3.4s。',
      '不适用：纯时间顺序节点（改用 timeline-scan）或抽象软件架构（改用 schematic-stage）。',
      '何时选哪个变体：',
      '  - card：带面板底盒的完整路线图卡，适合主舞台分屏或画中画；',
      '  - transparent：去外框轻透版，适合直接浮在暗棚或极简底床上。',
      'props：stops 必填 2–4 项（字符串或 { label, sub?, x?, y? }，x/y 缺省自动按 640×300 弧线排布）；title / subtitle 可选。',
      '默认 dur：3.4。节奏：地图网格显影 → 起点图钉落位 → 航线沿弧线平滑延伸至下一点 → 到达瞬间图钉砸落并荡开脉冲环与地名牌。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'AI 工具出海核心迁移路径',
        subtitle: '3-STATION ROUTE',
        stops: [
          { label: '深圳研发', sub: '起点 · 供应链' },
          { label: '新加坡节点', sub: '亚太枢纽' },
          { label: '旧金山发布', sub: '全球增长' }
        ]
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: '直飞航线示意',
        stops: [
          { label: '厦门', sub: 'DEP' },
          { label: '香港', sub: 'ARR · 1h15m' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var title = optionalText(props.title, 'title', '');
      var subtitle = optionalText(props.subtitle, 'subtitle', '');
      var stops = normalizeStops(props.stops);

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      if (title || subtitle) {
        var head = el('div', 'head');
        var titleEl = el('h3', 'title', title);
        titleEl.hidden = !title;
        var subEl = el('p', 'sub', subtitle);
        subEl.hidden = !subtitle;
        head.appendChild(titleEl);
        head.appendChild(subEl);
        card.appendChild(head);
      }

      var canvas = el('div', 'canvas');
      var svg = svgEl('svg', { viewBox: '0 0 640 300', fill: 'none', class: 'kf-map-route-svg', 'aria-hidden': 'true' });

      // Subtle coordinate grid + topographic contours
      for (var gx = 80; gx < 640; gx += 80) {
        svg.appendChild(svgEl('line', { x1: gx, y1: 0, x2: gx, y2: 300, class: 'kf-map-route-grid' }));
      }
      for (var gy = 60; gy < 300; gy += 60) {
        svg.appendChild(svgEl('line', { x1: 0, y1: gy, x2: 640, y2: gy, class: 'kf-map-route-grid' }));
      }
      svg.appendChild(svgEl('path', { d: 'M -20 245 Q 160 190 320 220 T 660 185', class: 'kf-map-route-contour' }));
      svg.appendChild(svgEl('path', { d: 'M -20 92 Q 190 55 360 110 T 660 65', class: 'kf-map-route-contour' }));

      // Build smooth curved route path through stops
      var d = 'M ' + stops[0].x + ' ' + stops[0].y;
      for (var i = 0; i < stops.length - 1; i += 1) {
        var a = stops[i];
        var b = stops[i + 1];
        var mx = (a.x + b.x) * 0.5;
        var my = Math.min(a.y, b.y) - 34;
        d += ' Q ' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + b.x + ' ' + b.y;
      }

      svg.appendChild(svgEl('path', { d: d, class: 'kf-map-route-track' }));
      var routePath = svgEl('path', {
        d: d,
        pathLength: '100',
        'stroke-dasharray': '100',
        'stroke-dashoffset': '100',
        class: 'kf-map-route-path'
      });
      svg.appendChild(routePath);

      var tagsLayer = el('div', 'tags');
      var stopNodes = stops.map(function (st, idx) {
        var pulse = svgEl('circle', { cx: st.x, cy: st.y, r: '10', class: 'kf-map-route-pulse' });
        svg.appendChild(pulse);

        var pinGroup = svgEl('g', { opacity: '0' });
        var pinPath = svgEl('path', {
          d: 'M ' + st.x + ' ' + st.y +
            ' C ' + (st.x - 11) + ' ' + (st.y - 12) + ', ' + (st.x - 13) + ' ' + (st.y - 26) + ', ' + st.x + ' ' + (st.y - 26) +
            ' C ' + (st.x + 13) + ' ' + (st.y - 26) + ', ' + (st.x + 11) + ' ' + (st.y - 12) + ', ' + st.x + ' ' + st.y + ' Z',
          class: 'kf-map-route-pin-body'
        });
        var hole = svgEl('circle', { cx: st.x, cy: st.y - 16, r: '3.6', class: 'kf-map-route-pin-hole' });
        pinGroup.appendChild(pinPath);
        pinGroup.appendChild(hole);
        svg.appendChild(pinGroup);

        var tag = el('div', 'tag');
        tag.style.left = ((st.x / 640) * 100).toFixed(2) + '%';
        tag.style.top = (Math.min(82, ((st.y + 16) / 300) * 100)).toFixed(2) + '%';
        tag.appendChild(el('span', 'tag-name', st.label));
        if (st.sub) {
          tag.appendChild(el('span', 'tag-sub', st.sub));
        }
        tagsLayer.appendChild(tag);

        return {
          pinGroup: pinGroup,
          pulse: pulse,
          tag: tag,
          arriveFrac: stops.length > 1 ? idx / (stops.length - 1) : 0
        };
      });

      canvas.appendChild(svg);
      canvas.appendChild(tagsLayer);
      card.appendChild(canvas);
      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        routePath: routePath,
        stopNodes: stopNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var cardP = easeOutCubic(clamp01(u / 0.14));
        n.card.style.opacity = cardP.toFixed(3);
        n.card.style.transform = 'translateY(' + lerp(14, 0, cardP).toFixed(2) + 'px)';

        // Route draws across u ∈ [0.16 .. 0.74]
        var routeP = easeOutCubic(clamp01((u - 0.16) / 0.58));
        n.routePath.setAttribute('stroke-dashoffset', ((1 - routeP) * 100).toFixed(2));

        for (var i = 0; i < n.stopNodes.length; i += 1) {
          var sn = n.stopNodes[i];
          var triggerU = 0.14 + sn.arriveFrac * 0.58;
          var dropP = clamp01((u - triggerU) / 0.14);
          var dropE = easeOutBack(dropP);
          var dropY = lerp(-26, 0, dropE);
          sn.pinGroup.setAttribute('opacity', clamp01(dropP * 2.2).toFixed(3));
          sn.pinGroup.setAttribute('transform', 'translate(0 ' + dropY.toFixed(2) + ')');

          var pulseP = clamp01((u - (triggerU + 0.05)) / 0.22);
          var pulseR = lerp(5, 22, easeOutCubic(pulseP));
          sn.pulse.setAttribute('r', pulseR.toFixed(2));
          sn.pulse.style.opacity = pulseP > 0 && pulseP < 1 ? ((1 - pulseP) * 0.75).toFixed(3) : '0';

          var tagP = easeOutCubic(clamp01((u - (triggerU + 0.06)) / 0.16));
          sn.tag.style.opacity = tagP.toFixed(3);
          sn.tag.style.transform = 'translate(-50%, ' + lerp(10, 0, tagP).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
