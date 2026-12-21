/*
  kf-world-canvas：三维世界画布巡游（单轮）。
  时间轴节拍按原 30fps / 416 帧的“落卡回弹 → 路径连线 → 俯冲逐站聚焦 → 拉升全览 → 淡出”比例映射到外部传入的 dur。
  只向外部 tl 写补间；不创建自有时间轴，不使用计时器、逐帧循环、随机数或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF world-canvas] 请先加载 kf.js');
  }

  var NAME = 'world-canvas';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  // 30fps 帧节拍（与参考动效一致；站点数变化时只伸缩“逐站巡游”段）。
  var FPS = 30;
  var DROP0 = 10;
  var DROP_GAP = 7;
  var DROP_LAND = 8;
  var LINK0 = 44;
  var LINK1 = 76;
  var DIVE0 = 80;
  var DIVE1 = 108;
  var SEG = 42;
  var MOVE = 18;
  var HOLD = SEG - MOVE;
  var RISE_SPAN = 40;
  var TAIL = 34;
  var FADE_OUT = 18;
  var ZOOM_FROM = 0.86;
  var ZOOM_TO = 0.98;
  var TOTAL_6 = (DIVE1 + SEG * 5 + HOLD) + RISE_SPAN + TAIL; // 416

  // 全部几何尺寸以 cqw 表示；16:9 时 1cqw = 12.8px，与原 1280×720 基准一致。
  var LAYOUTS = {
    '16:9': {
      boardW: 85,
      boardH: 46.125,
      cardW: 20.825,
      cardH: 13.535,
      slotPad: 0.547,
      grid: 85 / 24,
      zoomFocus: 2.02,
      zoomDwell: 0.05,
      zoomDip: 0.14,
      pitchBase: 21,
      pitchDive: 6,
      pitchMove: 4,
      pitchBob: 1.6,
      yawSwing: 4.5,
      yawDive: 4.5,
      yawStation: 4,
      yawMove: 5.5,
      yawBob: 1.0,
      liftHot: 1.875,
      liftIdle: 0.3125,
      dropZ: 11.72,
      stroke: 0.13,
      dash: [0.39, 0.625],
      haloR: 0.78,
      sparkR: 0.35,
      bulge: 0.085,
      wpX: [0.19, 0.50, 0.81, 0.81, 0.50, 0.19],
      wpY: [0.28, 0.24, 0.30, 0.72, 0.76, 0.70]
    },
    '9:16': {
      boardW: 86,
      boardH: 128,
      cardW: 32,
      cardH: 24.5,
      slotPad: 1.4,
      grid: 86 / 24,
      zoomFocus: 2.3,
      zoomDwell: 0.05,
      zoomDip: 0.14,
      pitchBase: 12,
      pitchDive: 4,
      pitchMove: 3,
      pitchBob: 1.0,
      yawSwing: 4.5,
      yawDive: 4.5,
      yawStation: 4.5,
      yawMove: 5,
      yawBob: 1.0,
      liftHot: 3.5,
      liftIdle: 0.6,
      dropZ: 14,
      stroke: 0.26,
      dash: [0.7, 1.05],
      haloR: 1.25,
      sparkR: 0.62,
      bulge: 0.085,
      wpX: [0.27, 0.73, 0.73, 0.27, 0.27, 0.73],
      wpY: [0.155, 0.155, 0.50, 0.50, 0.845, 0.845]
    }
  };

  // 卡片媒体区的抽象线条占位图（内联 SVG，120×80 视口）。
  var THUMBS = [
    [
      { tag: 'path', d: 'M22 66 V46 A26 26 0 0 1 74 46 V66' },
      { tag: 'path', d: 'M34 66 V48 A14 14 0 0 1 62 48 V66' },
      { tag: 'circle', cx: 94, cy: 26, r: 7, accent: true }
    ],
    [
      { tag: 'path', d: 'M16 62 H38 V50 H58 V38 H78 V26 H100' },
      { tag: 'circle', cx: 98, cy: 56, r: 8, accent: true }
    ],
    [
      { tag: 'circle', cx: 48, cy: 42, r: 24 },
      { tag: 'circle', cx: 48, cy: 42, r: 12 },
      { tag: 'circle', cx: 92, cy: 24, r: 5, accent: true }
    ],
    [
      { tag: 'path', d: 'M12 48 C28 26 44 26 58 42 S88 60 108 32' },
      { tag: 'path', d: 'M12 62 C28 40 44 40 58 56 S88 74 108 46' },
      { tag: 'circle', cx: 92, cy: 22, r: 6, accent: true }
    ],
    [
      { tag: 'path', d: 'M20 24 H42 M20 24 V46 M100 24 H78 M100 24 V46 M20 60 H42 M20 60 V38 M100 60 H78 M100 60 V38' },
      { tag: 'circle', cx: 60, cy: 42, r: 11 },
      { tag: 'circle', cx: 60, cy: 42, r: 3.5, accent: true }
    ],
    [
      { tag: 'path', d: 'M12 64 L38 34 L54 52 L72 24 L106 64' },
      { tag: 'circle', cx: 88, cy: 22, r: 6, accent: true }
    ]
  ];

  function fail(message) {
    throw new Error('[KF ' + NAME + '] ' + message);
  }

  function isPlainObject(value) {
    return Object.prototype.toString.call(value) === '[object Object]';
  }

  function clamp01(v) {
    return Math.min(1, Math.max(0, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function cubicBezier(x1, y1, x2, y2) {
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 6; i++) {
        var cx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
        var dx = 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
        if (Math.abs(dx) < 1e-6) break;
        t = clamp01(t - (cx - x) / dx);
      }
      return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
    };
  }

  var EMPH_DECEL = cubicBezier(0.05, 0.7, 0.1, 1.0);

  function ramp(f, a, b, ease) {
    return (ease || easeInOut)(clamp01((f - a) / Math.max(1e-6, b - a)));
  }

  // 卡片落地回弹（欠阻尼弹簧，与原片同参数）。
  function spring(f, at, d, k) {
    if (f < at) return 0;
    var t = (f - at) / FPS;
    var m = 0.85;
    var w0 = Math.sqrt(k / m);
    var z = d / (2 * Math.sqrt(k * m));
    if (z < 1) {
      var wd = w0 * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z / Math.sqrt(1 - z * z)) * Math.sin(wd * t));
    }
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  }

  function cubicAt(seg, t) {
    var mt = 1 - t;
    var a = mt * mt * mt;
    var b = 3 * mt * mt * t;
    var c = 3 * mt * t * t;
    var d = t * t * t;
    return {
      x: a * seg.p0.x + b * seg.c1.x + c * seg.c2.x + d * seg.p1.x,
      y: a * seg.p0.y + b * seg.c1.y + c * seg.c2.y + d * seg.p1.y
    };
  }

  // 由折线段拼接成三次贝塞尔路径，并预计算弧长表（不读 DOM 的 getTotalLength）。
  function buildRoute(pts, bulge) {
    var segs = [];
    var i;
    for (i = 0; i < pts.length - 1; i++) {
      var a = pts[i];
      var b = pts[i + 1];
      if (Math.abs(b.x - a.x) < 1e-6) {
        var cx = Math.max(a.x, b.x) + bulge;
        segs.push({ p0: a, c1: { x: cx, y: a.y }, c2: { x: cx, y: b.y }, p1: b });
      } else {
        var mx = (a.x + b.x) / 2;
        segs.push({ p0: a, c1: { x: mx, y: a.y }, c2: { x: mx, y: b.y }, p1: b });
      }
    }

    var d = 'M ' + pts[0].x.toFixed(2) + ' ' + pts[0].y.toFixed(2);
    for (i = 0; i < segs.length; i++) {
      var s = segs[i];
      d += ' C ' + s.c1.x.toFixed(2) + ' ' + s.c1.y.toFixed(2) +
        ', ' + s.c2.x.toFixed(2) + ' ' + s.c2.y.toFixed(2) +
        ', ' + s.p1.x.toFixed(2) + ' ' + s.p1.y.toFixed(2);
    }

    var SAMPLES = 96;
    var table = [{ x: pts[0].x, y: pts[0].y, len: 0 }];
    var acc = 0;
    for (i = 0; i < segs.length; i++) {
      var seg = segs[i];
      var prev = { x: seg.p0.x, y: seg.p0.y };
      for (var k = 1; k <= SAMPLES; k++) {
        var q = cubicAt(seg, k / SAMPLES);
        var dx = q.x - prev.x;
        var dy = q.y - prev.y;
        acc += Math.sqrt(dx * dx + dy * dy);
        table.push({ x: q.x, y: q.y, len: acc });
        prev = q;
      }
    }
    return { d: d, table: table, total: acc };
  }

  function pointAtLength(route, len) {
    var table = route.table;
    var target = Math.max(0, Math.min(route.total, len));
    var lo = 0;
    var hi = table.length - 1;
    while (lo < hi - 1) {
      var mid = (lo + hi) >> 1;
      if (table[mid].len <= target) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    var a = table[lo];
    var b = table[hi];
    var span = b.len - a.len;
    var t = span > 1e-9 ? (target - a.len) / span : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function svgEl(tag, cls, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (cls) {
      node.setAttribute('class', 'kf-world-canvas-' + cls);
    }
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function buildThumb(index) {
    var svg = svgEl('svg', 'thumb', {
      viewBox: '0 0 120 80',
      preserveAspectRatio: 'xMidYMid slice',
      'aria-hidden': 'true'
    });
    var spec = THUMBS[index % THUMBS.length];
    for (var i = 0; i < spec.length; i++) {
      var item = spec[i];
      var attrs = {};
      Object.keys(item).forEach(function (key) {
        if (key !== 'tag' && key !== 'accent') {
          attrs[key] = item[key];
        }
      });
      svg.appendChild(svgEl(item.tag, item.accent ? 'thumb-accent' : 'thumb-line', attrs));
    }
    return svg;
  }

  function readItems(props) {
    var items = props.items;
    if (!Array.isArray(items) || items.length < 2 || items.length > 6) {
      fail('props.items 必填，且必须是 2–6 项的数组');
    }
    return items.map(function (item, i) {
      if (!isPlainObject(item)) {
        fail('props.items[' + i + '] 必须是对象');
      }
      if (typeof item.title !== 'string' || item.title.trim() === '') {
        fail('props.items[' + i + '].title 必填，且必须是非空字符串');
      }
      var desc = item.desc === undefined || item.desc === null ? '' : item.desc;
      if (typeof desc !== 'string') {
        fail('props.items[' + i + '].desc 必须是字符串');
      }
      return { title: item.title.trim(), desc: desc.trim() };
    });
  }

  function readLabels(props) {
    var raw = props.labels === undefined || props.labels === null ? {} : props.labels;
    if (!isPlainObject(raw)) {
      fail('props.labels 必须是对象');
    }
    function pick(key, fallback) {
      var value = raw[key];
      if (value === undefined || value === null) {
        return fallback;
      }
      if (typeof value !== 'string') {
        fail('props.labels.' + key + ' 必须是字符串');
      }
      return value.trim();
    }
    return {
      boardTag: pick('boardTag', 'WORLD CANVAS · 01'),
      boardFooter: pick('boardFooter', 'SPATIAL JOURNEY'),
      hudLabel: pick('hudLabel', 'WORLD CANVAS'),
      stationPrefix: pick('stationPrefix', 'STATION'),
      overviewLabel: pick('overviewLabel', 'FULL OVERVIEW')
    };
  }

  KF.define(NAME, {
    variants: ['default'],
    defaults: { dur: 13.87, variant: 'default' },

    doc: [
      '适用：多站点空间导览（逛展路线、工序巡游、项目/门店分布、章节脉络），6 站以内，每站只需标题与一句说明。',
      '不适用：单点强调、纯数值变化、超过 6 站的清单；需要真实照片墙时也不适用（媒体区为内联 SVG 抽象占位图）。',
      'props：items 必填，2–6 项数组，每项 { title 必填非空字符串, desc 可选字符串（留空隐藏）}；labels 可选对象 { boardTag / boardFooter / hudLabel / stationPrefix / overviewLabel }，默认 WORLD CANVAS · 01 / SPATIAL JOURNEY / WORLD CANVAS / STATION / FULL OVERVIEW，画面标签留空即隐藏，stationPrefix 留空只显示序号，overviewLabel 留空则全览时不显示底部文字；其余字段非字符串会抛错。',
      '默认 dur：13.87（6 站，约 416 帧 / 30fps）；站数减少时总帧数变短，dur 仍覆盖整轮。',
      '节奏：落卡回弹 → 路径连线 → 俯冲逐站聚焦（每站停 0.8s + 过渡 0.6s）→ 拉升全览 → 淡出；单轮止于淡出，不含停留与循环。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 13.87,
      variant: 'default',
      props: {
        items: [
          { title: '选豆', desc: '挑当季浅烘豆' },
          { title: '研磨', desc: '中细颗粒度' },
          { title: '闷蒸', desc: '注水静置三十秒' },
          { title: '注水', desc: '绕圈匀速萃取' },
          { title: '滴滤', desc: '等粉层自然落下' },
          { title: '品饮', desc: '趁热感受层次' }
        ],
        labels: {
          boardTag: '手冲咖啡 · 六步',
          boardFooter: 'BREWING JOURNEY',
          hudLabel: '手冲路线',
          stationPrefix: 'STEP',
          overviewLabel: '全览'
        }
      }
    },

    demoAlt: {
      at: 0.3,
      dur: 11.2,
      variant: 'default',
      props: {
        items: [
          { title: '调研', desc: '走访二十家门店' },
          { title: '打样', desc: '三轮外观评审' },
          { title: '试产', desc: '小批量验证良率' },
          { title: '交付', desc: '首批按约出货' }
        ],
        labels: {
          boardTag: '新品落地 · 四阶段',
          boardFooter: 'LAUNCH MAP',
          hudLabel: '项目路线',
          stationPrefix: 'STAGE',
          overviewLabel: '总览'
        }
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var L = LAYOUTS[ctx.ratio];
      var items = readItems(props);
      var labels = readLabels(props);
      var n = items.length;

      var bw = L.boardW;
      var bh = L.boardH;
      var cw = L.cardW;
      var ch = L.cardH;
      var pad = L.slotPad;

      var frame = el('div', 'frame');
      var persp = el('div', 'persp');
      var world = el('div', 'world');

      var board = el('div', 'board');
      board.style.width = bw + 'cqw';
      board.style.height = bh + 'cqw';
      board.style.setProperty('--kf-world-canvas-grid', L.grid.toFixed(3) + 'cqw');

      var boardTag = el('div', 'board-tag', labels.boardTag);
      boardTag.hidden = labels.boardTag === '';
      var boardFoot = el('div', 'board-foot', labels.boardFooter);
      boardFoot.hidden = labels.boardFooter === '';
      board.appendChild(boardTag);
      board.appendChild(boardFoot);
      world.appendChild(board);

      var slotsLayer = el('div', 'slots');
      var routeSvg = svgEl('svg', 'route', {
        viewBox: '0 0 ' + bw + ' ' + bh,
        'aria-hidden': 'true'
      });
      routeSvg.style.width = bw + 'cqw';
      routeSvg.style.height = bh + 'cqw';
      var cardsLayer = el('div', 'cards');

      var pts = [];
      for (var i = 0; i < n; i++) {
        pts.push({ x: L.wpX[i] * bw, y: L.wpY[i] * bh });
      }

      var slots = [];
      var cards = [];
      for (i = 0; i < n; i++) {
        var p = pts[i];
        var slot = el('div', 'slot');
        slot.style.left = (p.x - cw / 2 - pad).toFixed(3) + 'cqw';
        slot.style.top = (p.y - ch / 2 - pad).toFixed(3) + 'cqw';
        slot.style.width = (cw + pad * 2).toFixed(3) + 'cqw';
        slot.style.height = (ch + pad * 2).toFixed(3) + 'cqw';
        slotsLayer.appendChild(slot);
        slots.push(slot);

        var card = el('div', 'card');
        card.style.left = (p.x - cw / 2).toFixed(3) + 'cqw';
        card.style.top = (p.y - ch / 2).toFixed(3) + 'cqw';
        card.style.width = cw + 'cqw';
        card.style.height = ch + 'cqw';

        var media = el('div', 'media');
        media.appendChild(buildThumb(i));
        media.appendChild(el('span', 'no', String(i + 1).padStart(2, '0')));
        card.appendChild(media);

        var foot = el('div', 'foot');
        foot.appendChild(el('div', 'title', items[i].title));
        if (items[i].desc) {
          foot.appendChild(el('div', 'desc', items[i].desc));
        }
        card.appendChild(foot);

        cardsLayer.appendChild(card);
        cards.push(card);
      }

      var route = buildRoute(pts, bw * L.bulge);
      var routeBase = svgEl('path', 'route-base', {
        d: route.d,
        'stroke-width': L.stroke,
        'stroke-dasharray': L.dash[0] + ' ' + L.dash[1]
      });
      var routeActive = svgEl('path', 'route-active', {
        d: route.d,
        'stroke-width': L.stroke,
        'stroke-dasharray': route.total.toFixed(2),
        'stroke-dashoffset': route.total.toFixed(2)
      });
      var routeHalo = svgEl('circle', 'route-halo', {
        cx: pts[0].x.toFixed(2),
        cy: pts[0].y.toFixed(2),
        r: L.haloR,
        opacity: 0
      });
      var routeSpark = svgEl('circle', 'route-spark', {
        cx: pts[0].x.toFixed(2),
        cy: pts[0].y.toFixed(2),
        r: L.sparkR,
        'stroke-width': L.stroke,
        opacity: 0
      });
      routeSvg.appendChild(routeBase);
      routeSvg.appendChild(routeActive);
      routeSvg.appendChild(routeHalo);
      routeSvg.appendChild(routeSpark);

      world.appendChild(slotsLayer);
      world.appendChild(routeSvg);
      world.appendChild(cardsLayer);
      persp.appendChild(world);
      frame.appendChild(persp);

      var hud = el('div', 'hud');
      var pill = el('div', 'hud-pill');
      pill.appendChild(el('span', 'hud-dot'));
      var hudLabelEl = el('span', 'hud-label', labels.hudLabel);
      hudLabelEl.hidden = labels.hudLabel === '';
      pill.appendChild(hudLabelEl);
      hud.appendChild(pill);

      var pipsEl = el('div', 'hud-pips');
      var pips = [];
      for (i = 0; i < n; i++) {
        var pip = el('span', 'hud-pip');
        pipsEl.appendChild(pip);
        pips.push(pip);
      }
      hud.appendChild(pipsEl);
      frame.appendChild(hud);

      ctx.root.appendChild(frame);

      var rise0 = DIVE1 + SEG * (n - 1) + HOLD;
      var rise1 = rise0 + RISE_SPAN;
      var total = rise1 + TAIL;

      return {
        geom: L,
        items: items,
        labels: labels,
        n: n,
        pts: pts,
        slots: slots,
        cards: cards,
        pips: pips,
        hudLabelEl: hudLabelEl,
        world: world,
        routeBase: routeBase,
        routeActive: routeActive,
        routeHalo: routeHalo,
        routeSpark: routeSpark,
        route: route,
        rise0: rise0,
        rise1: rise1,
        total: total
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var L = n.geom;
      var props = ctx.props;
      var labels = n.labels;
      var count = n.n;
      var pts = n.pts;
      var bw = L.boardW;
      var bh = L.boardH;
      var total = n.total;
      var rise0 = n.rise0;
      var rise1 = n.rise1;

      var lastHudKey = '';

      // 当前帧唯一决定画面状态：可任意拖动、倒拖、跳帧。
      function render(rawFrame) {
        var f = Math.max(0, Math.min(total, rawFrame));

        var fadeIn = ramp(f, 0, 12, EMPH_DECEL);
        var fadeOut = ramp(f, total - FADE_OUT, total, easeInOut);
        var masterOp = fadeIn * (1 - fadeOut);

        var fx = bw / 2;
        var fy = bh / 2;
        var zoom = lerp(ZOOM_FROM, 1, ramp(f, 0, 26, EMPH_DECEL));
        var pitchOverview = L.pitchBase + Math.sin(f / 55) * L.pitchBob;
        var pitch = pitchOverview;
        var yaw = Math.sin(f / 72) * L.yawSwing;
        var activeIdx = -1;
        var routeProg = ramp(f, LINK0, LINK1, easeInOut);

        if (f >= DIVE0 && f < rise0) {
          var dive = ramp(f, DIVE0, DIVE1, easeInOut);
          if (f < DIVE1) {
            fx = lerp(bw / 2, pts[0].x, dive);
            fy = lerp(bh / 2, pts[0].y, dive);
            zoom = lerp(1, L.zoomFocus, dive);
            pitch = lerp(pitchOverview, L.pitchDive, dive);
            yaw = lerp(Math.sin(f / 72) * L.yawSwing, -L.yawDive, dive);
            activeIdx = dive > 0.55 ? 0 : -1;
          } else {
            var t = f - DIVE1;
            var step = Math.min(count - 1, Math.floor(t / SEG));
            var local = t - step * SEG;
            var yawA = step % 2 ? L.yawStation : -L.yawStation;
            if (step < count - 1 && local > SEG - MOVE) {
              var u = ramp(local, SEG - MOVE, SEG, easeInOut);
              var a = pts[step];
              var b = pts[step + 1];
              fx = lerp(a.x, b.x, u);
              fy = lerp(a.y, b.y, u);
              zoom = L.zoomFocus * (1 - L.zoomDip * Math.sin(Math.PI * u));
              pitch = L.pitchDive + L.pitchMove * Math.sin(Math.PI * u);
              var dir = b.x >= a.x ? 1 : -1;
              var yawB = (step + 1) % 2 ? L.yawStation : -L.yawStation;
              yaw = lerp(yawA, yawB, u) + dir * L.yawMove * Math.sin(Math.PI * u);
              activeIdx = u > 0.5 ? step + 1 : step;
            } else {
              var here = pts[step];
              fx = here.x;
              fy = here.y;
              zoom = L.zoomFocus + L.zoomDwell * clamp01(local / HOLD);
              pitch = L.pitchDive;
              yaw = yawA + Math.sin(local / 18) * L.yawBob;
              activeIdx = step;
            }
          }
          routeProg = 1;
        } else if (f >= rise0) {
          var rise = ramp(f, rise0, rise1, easeInOut);
          var lastP = pts[count - 1];
          fx = lerp(lastP.x, bw / 2, rise);
          fy = lerp(lastP.y, bh / 2, rise);
          zoom = lerp(L.zoomFocus + L.zoomDwell, ZOOM_TO, rise);
          var pitchEnd = L.pitchBase + Math.sin(f / 55) * L.pitchBob;
          pitch = lerp(L.pitchDive, pitchEnd, rise);
          var lastYaw = (count - 1) % 2 ? L.yawStation : -L.yawStation;
          yaw = lerp(lastYaw, Math.sin(f / 72) * L.yawSwing, rise);
          activeIdx = rise < 0.35 ? count - 1 : -1;
          routeProg = 1;
        }

        n.world.style.opacity = masterOp.toFixed(3);
        n.world.style.transform =
          'scale(' + zoom.toFixed(4) + ') ' +
          'rotateX(' + pitch.toFixed(2) + 'deg) ' +
          'rotateY(' + yaw.toFixed(2) + 'deg) ' +
          'translate3d(' + (-fx).toFixed(2) + 'cqw, ' + (-fy).toFixed(2) + 'cqw, 0px)';

        n.routeActive.setAttribute('stroke-dashoffset', (n.route.total * (1 - routeProg)).toFixed(2));
        if (routeProg > 0.01) {
          var sparkFrac = f < DIVE1 ? routeProg : ((f - DIVE1) / (rise0 - DIVE1)) % 1;
          var sp = pointAtLength(n.route, clamp01(sparkFrac) * n.route.total);
          var sx = sp.x.toFixed(2);
          var sy = sp.y.toFixed(2);
          n.routeSpark.setAttribute('cx', sx);
          n.routeSpark.setAttribute('cy', sy);
          n.routeHalo.setAttribute('cx', sx);
          n.routeHalo.setAttribute('cy', sy);
          var sop = f >= rise1 ? '0.5' : '1';
          n.routeSpark.setAttribute('opacity', sop);
          n.routeHalo.setAttribute('opacity', sop);
        } else {
          n.routeSpark.setAttribute('opacity', '0');
          n.routeHalo.setAttribute('opacity', '0');
        }

        var slotOp = ramp(f, 0, 14, EMPH_DECEL).toFixed(3);
        for (var i = 0; i < count; i++) {
          var dropAt = DROP0 + i * DROP_GAP;
          var landed = f >= dropAt + DROP_LAND;
          var slot = n.slots[i];
          slot.style.opacity = slotOp;
          slot.classList.toggle('kf-world-canvas-slot-active', i === activeIdx);
          slot.classList.toggle('kf-world-canvas-slot-landed', landed && i !== activeIdx);

          var card = n.cards[i];
          if (f < dropAt) {
            card.style.opacity = '0';
            card.style.visibility = 'hidden';
            card.classList.remove('kf-world-canvas-hot');
          } else {
            card.style.visibility = 'visible';
            var p = spring(f, dropAt, 15, 190);
            var isHot = i === activeIdx;
            var lift = isHot ? L.liftHot : L.liftIdle;
            var tz = (1 - p) * L.dropZ + lift;
            card.style.transform = 'translateZ(' + tz.toFixed(2) + 'cqw)';
            card.style.opacity = (clamp01(p * 2) * (activeIdx >= 0 && !isHot ? 0.58 : 1)).toFixed(3);
            card.classList.toggle('kf-world-canvas-hot', isHot);
          }

          var pip = n.pips[i];
          pip.classList.toggle('kf-world-canvas-pip-now', i === activeIdx);
          pip.classList.toggle('kf-world-canvas-pip-done', activeIdx > i || f >= rise0);
        }

        var hudText;
        var hudKey;
        if (activeIdx >= 0) {
          hudText = (labels.stationPrefix ? labels.stationPrefix + ' ' : '') +
            '0' + (activeIdx + 1) + ' / 0' + count;
          hudKey = 'station:' + hudText;
        } else if (f >= rise0) {
          hudText = labels.overviewLabel;
          hudKey = 'overview:' + hudText;
        } else {
          hudText = labels.hudLabel;
          hudKey = 'hud:' + hudText;
        }
        if (lastHudKey !== hudKey) {
          lastHudKey = hudKey;
          n.hudLabelEl.textContent = hudText;
          n.hudLabelEl.hidden = hudText === '';
        }
      }

      render(0);

      var clock = { f: 0 };
      tl.fromTo(
        clock,
        { f: 0 },
        {
          f: total,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            render(clock.f);
          }
        },
        at
      );
    }
  });
})();
