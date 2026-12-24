/*
  kf-timeline-travel：时间轴横移旅行（缓起 → 冲刺 → 卡片弹簧过冲弹立 → 末刻度急停推近）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) timeline-travel。
  纯单时钟确定性驱动：分段变速横移 + 横向速度模糊 + 0.35× 远景视差 + 解析物理弹簧过冲。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF timeline-travel] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF timeline-travel] ' + msg);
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

  function easeInOutQuad(t) {
    var x = clamp01(t);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) * 0.5;
  }

  // 解析阻尼谐振子弹簧（对齐上游 damping: 11, stiffness: 160, mass: 0.9，约 20% 弹性过冲）
  function springProgress(elapsedSec, durationSec, damping, stiffness, mass) {
    if (elapsedSec <= 0) return 0;
    if (elapsedSec >= durationSec) return 1;
    var w0 = Math.sqrt(stiffness / mass);
    var zeta = damping / (2 * Math.sqrt(stiffness * mass));
    var val;
    if (zeta < 0.9999) {
      var sq = Math.sqrt(1 - zeta * zeta);
      var wd = w0 * sq;
      val = 1 - Math.exp(-zeta * w0 * elapsedSec) * (Math.cos(wd * elapsedSec) + (zeta / sq) * Math.sin(wd * elapsedSec));
    } else {
      val = 1 - Math.exp(-w0 * elapsedSec) * (1 + w0 * elapsedSec);
    }
    if (elapsedSec > durationSec * 0.85) {
      var tail = clamp01((elapsedSec - durationSec * 0.85) / (durationSec * 0.15));
      val = lerp(val, 1, tail * tail * (3 - 2 * tail));
    }
    return val;
  }

  // 分段线性+缓动插值：对齐上游 [0, 0.15, 0.88, 1] -> [0, 0.055, 0.9, 1] (inOutQuad)
  function piecewiseEase(t, inPts, outPts) {
    if (t <= inPts[0]) return outPts[0];
    var last = inPts.length - 1;
    if (t >= inPts[last]) return outPts[last];
    for (var i = 0; i < last; i += 1) {
      if (t >= inPts[i] && t <= inPts[i + 1]) {
        var segU = (t - inPts[i]) / Math.max(1e-6, inPts[i + 1] - inPts[i]);
        return lerp(outPts[i], outPts[i + 1], easeInOutQuad(segU));
      }
    }
    return outPts[last];
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function validateStops(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 6) {
      fail('props.stops 必填，且必须是包含 3–6 个里程碑对象的数组');
    }
    return raw.map(function (st, idx) {
      if (!st || typeof st !== 'object') {
        fail('props.stops[' + idx + '] 必须是对象');
      }
      var label = requiredText(st.label, 'stops[' + idx + '].label');
      var title = requiredText(st.title, 'stops[' + idx + '].title');
      var time = optionalText(st.time, 'stops[' + idx + '].time', '');
      var chip = optionalText(st.chip, 'stops[' + idx + '].chip', label);
      var desc = optionalText(st.desc, 'stops[' + idx + '].desc', '');
      var metric = optionalText(st.metric, 'stops[' + idx + '].metric', '');
      var watermark = optionalText(st.watermark, 'stops[' + idx + '].watermark', time || label);
      return {
        label: label,
        chip: chip,
        time: time,
        title: title,
        desc: desc,
        metric: metric,
        watermark: watermark
      };
    });
  }

  function createMarkSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'kf-timeline-travel-mark');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    var circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '8.5');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-width', '2.2');
    var hand = document.createElementNS(SVG_NS, 'path');
    hand.setAttribute('d', 'M12 7.5 V12 L15.5 14');
    hand.setAttribute('fill', 'none');
    hand.setAttribute('stroke', 'currentColor');
    hand.setAttribute('stroke-width', '2.2');
    hand.setAttribute('stroke-linecap', 'round');
    hand.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(circle);
    svg.appendChild(hand);
    return svg;
  }

  KF.define('timeline-travel', {
    variants: ['card', 'transparent'],
    defaults: { dur: 4.5, variant: 'card' },

    doc: [
      '适用：产品版本史、技术演进、项目里程碑或个人成长线，需要以“沿水平时间轴加速旅行 → 卡片逐站弹簧弹立 → 急停推近最新节点”营造强节奏速度感，3–6 个节点，约 4.5s。',
      '不适用：静态一览式 2–3 步流程（改用 timeline-scan / three-step-flow）或纵向超长更新日志急刹（改用 scroll-brake）。',
      '何时选哪个变体：',
      '  - card（默认）：实体表面卡片配柔和阴影与末卡强调描边，适配浅底/暖底/深底主舞台；',
      '  - transparent：轻透玻璃卡片，适合暗棚深底或叠在氛围实拍底床上。',
      'props：stops 必填 3–6 项数组 [{ label, title, time?, chip?, desc?, metric?, watermark? }]；title（默认“演进历程”）、kicker（默认“RELEASE HISTORY”，留空隐藏）、zoom（可选 1.0–1.35，缺省 16:9 用 1.22、9:16 用 1.12）可选。',
      '默认 dur：4.5。节奏：首刻度静置 → 分段加速横移（自动叠加横向速度模糊与 0.35× 远景大字视差）→ 相机到达各站前微提前触发弹簧过冲弹立卡片 → 末刻度急停并推近主角卡稳态读秒。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 4.5,
      variant: 'card',
      props: {
        kicker: 'RELEASE HISTORY',
        title: '每一版都在加速进化',
        stops: [
          { label: 'v1.0', time: '2025 Q4', watermark: 'Q4', title: '组件库起步', desc: '建立零构建令牌体系与基础口播字卡。', metric: '20 个基础组件' },
          { label: 'v2.0', time: '2026 Q1', watermark: 'Q1', title: '韵律与实拍相机', desc: '接入人声重音探针与真镂空多点运镜。', metric: '音画词级对齐' },
          { label: 'v3.0', time: '2026 Q2', watermark: 'Q2', title: '连续 3D 舞台', desc: '引入 6DoF 空间墙与离线双模母带混音。', metric: '1080p 智能反切' },
          { label: 'Today', chip: 'v4.0', time: 'NOW', watermark: 'NOW', title: '一句话导演成片', desc: '把脚本交给 AI 导演，自动分镜、运镜并出片。', metric: 'MIT 确定性引擎' }
        ]
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 4.4,
      variant: 'transparent',
      props: {
        kicker: 'EVOLUTION',
        title: '视频创作的四次跃迁',
        stops: [
          { label: '2023', time: '纯手剪', watermark: '2023', title: '逐帧拉时间轴', desc: '一条 5 分钟口播剪辑耗时一整天。', metric: '8 小时 / 条' },
          { label: '2024', time: '套模板', watermark: '2024', title: '预设包装提速', desc: '省掉重复劳动，但模板味明显。', metric: '3 小时 / 条' },
          { label: '2026', time: 'AI 导演', watermark: '2026', title: '代码级确定性编排', desc: '每句重音匹配专属视觉语法与运镜。', metric: '30 分钟 / 条' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var isPortrait = ctx.ratio === '9:16';

      var title = optionalText(props.title, 'title', '演进历程');
      var kicker = optionalText(props.kicker, 'kicker', 'RELEASE HISTORY');
      var stops = validateStops(props.stops);

      var defaultZoom = isPortrait ? 1.12 : 1.22;
      var zoomTarget = defaultZoom;
      if (props.zoom !== undefined && props.zoom !== null) {
        if (typeof props.zoom !== 'number' || !Number.isFinite(props.zoom) || props.zoom < 1 || props.zoom > 1.35) {
          fail('props.zoom 必须是 1.0–1.35 的有限数字');
        }
        zoomTarget = props.zoom;
      }

      // 世界坐标系（全部用 cqw / cqh，零分辨率漂移）
      var tickGapCqw = isPortrait ? 84 : 68;
      var originXCqw = 50;
      var axisYCqh = isPortrait ? 69 : 66;
      var dotHalfCqh = isPortrait ? 0.62 : 0.82;
      var stemMaxCqh = isPortrait ? 3.0 : 4.2;
      var cardHCqh = isPortrait ? 22 : 25.5;
      var worldWidthCqw = originXCqw + tickGapCqw * (stops.length - 1) + 60;

      // Per-instance SVG 横向运动模糊滤镜
      var blurId = ctx.uid('blur');
      var defsSvg = document.createElementNS(SVG_NS, 'svg');
      defsSvg.setAttribute('class', 'kf-timeline-travel-defs');
      defsSvg.setAttribute('aria-hidden', 'true');
      defsSvg.setAttribute('data-layout-ignore', 'true');
      var defs = document.createElementNS(SVG_NS, 'defs');
      var filter = document.createElementNS(SVG_NS, 'filter');
      filter.setAttribute('id', blurId);
      filter.setAttribute('x', '-15%');
      filter.setAttribute('y', '-8%');
      filter.setAttribute('width', '130%');
      filter.setAttribute('height', '116%');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      var feBlur = document.createElementNS(SVG_NS, 'feGaussianBlur');
      feBlur.setAttribute('in', 'SourceGraphic');
      feBlur.setAttribute('stdDeviation', '0 0');
      filter.appendChild(feBlur);
      defs.appendChild(filter);
      defsSvg.appendChild(defs);
      ctx.root.appendChild(defsSvg);

      var frame = el('div', 'frame');
      var stage = el('div', 'stage');

      // 1. 远景视差大字层
      var farLayer = el('div', 'far-layer');
      var farEls = stops.map(function (st) {
        var fEl = el('div', 'far-item', st.watermark);
        farLayer.appendChild(fEl);
        return fEl;
      });
      stage.appendChild(farLayer);

      // 2. 推近层 + 横向速度模糊层 + 世界层
      var zoomLayer = el('div', 'zoom-layer');
      var blurLayer = el('div', 'blur-layer');
      var world = el('div', 'world');
      world.style.width = worldWidthCqw.toFixed(2) + 'cqw';

      var axis = el('div', 'axis');
      axis.style.left = '8cqw';
      axis.style.width = Math.max(40, worldWidthCqw - 16).toFixed(2) + 'cqw';
      world.appendChild(axis);

      // 次刻度速度参照物（每两站之间 4 根）
      var totalSubTicks = (stops.length - 1) * 5;
      for (var m = -2; m <= totalSubTicks + 2; m += 1) {
        if (m >= 0 && m <= totalSubTicks && m % 5 === 0) continue;
        var minor = el('div', 'minor');
        minor.style.left = (originXCqw + m * (tickGapCqw / 5)).toFixed(3) + 'cqw';
        world.appendChild(minor);
      }

      var stopNodes = stops.map(function (st, i) {
        var isHero = i === stops.length - 1;
        var stopEl = el('div', isHero ? 'stop stop-hero' : 'stop');
        stopEl.style.left = (originXCqw + i * tickGapCqw).toFixed(3) + 'cqw';

        var halo = el('div', 'halo');
        var dot = el('div', 'dot');
        var dotFill = el('span', 'dot-fill');
        dot.appendChild(dotFill);
        stopEl.appendChild(halo);
        stopEl.appendChild(dot);

        var tickMeta = el('div', 'tick-meta');
        tickMeta.appendChild(el('div', 'tick-label', st.label));
        if (st.time) {
          tickMeta.appendChild(el('div', 'tick-time', st.time));
        }
        stopEl.appendChild(tickMeta);

        var stem = el('div', 'stem');
        stopEl.appendChild(stem);

        var cardWrap = el('div', 'card-wrap');
        var cardTopCqh = axisYCqh - dotHalfCqh - stemMaxCqh - cardHCqh;
        cardWrap.style.top = cardTopCqh.toFixed(3) + 'cqh';

        var card = el('div', 'card');
        var cardHead = el('div', 'card-head');
        cardHead.appendChild(el('span', 'chip', st.chip));
        if (st.time) {
          cardHead.appendChild(el('span', 'card-year', st.time));
        }
        card.appendChild(cardHead);
        card.appendChild(el('div', 'card-title', st.title));
        if (st.desc) {
          card.appendChild(el('div', 'card-desc', st.desc));
        }
        if (st.metric) {
          var metricEl = el('div', 'metric');
          metricEl.appendChild(el('span', 'metric-dot'));
          metricEl.appendChild(el('span', 'metric-text', st.metric));
          card.appendChild(metricEl);
        }
        cardWrap.appendChild(card);
        stopEl.appendChild(cardWrap);
        world.appendChild(stopEl);

        return {
          xCqw: originXCqw + i * tickGapCqw,
          halo: halo,
          dotFill: dotFill,
          stem: stem,
          cardWrap: cardWrap
        };
      });

      blurLayer.appendChild(world);
      zoomLayer.appendChild(blurLayer);
      stage.appendChild(zoomLayer);

      // 3. 固定页眉
      var header = el('div', 'header');
      if (kicker) {
        var kickerRow = el('div', 'kicker-row');
        kickerRow.appendChild(createMarkSvg());
        kickerRow.appendChild(el('span', 'kicker', kicker));
        header.appendChild(kickerRow);
      }
      if (title) {
        header.appendChild(el('div', 'title', title));
      }
      stage.appendChild(header);

      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        isPortrait: isPortrait,
        blurId: blurId,
        feBlur: feBlur,
        blurLayer: blurLayer,
        farLayer: farLayer,
        farEls: farEls,
        zoomLayer: zoomLayer,
        world: world,
        header: header,
        stopNodes: stopNodes,
        tickGapCqw: tickGapCqw,
        originXCqw: originXCqw,
        axisYCqh: axisYCqh,
        dotHalfCqh: dotHalfCqh,
        stemMaxCqh: stemMaxCqh,
        zoomTarget: zoomTarget,
        stopCount: stops.length
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var TOTAL_F = 160;
      var TRAVEL_START = 12;
      var TRAVEL_END = 104;
      var ZOOM_END = 114;
      var totalTravelCqw = n.tickGapCqw * (n.stopCount - 1);
      var inPts = [0, 0.15, 0.88, 1];
      var outPts = [0, 0.055, 0.90, 1];

      function camXCqwAt(f) {
        var t = clamp01((f - TRAVEL_START) / (TRAVEL_END - TRAVEL_START));
        return piecewiseEase(t, inPts, outPts) * totalTravelCqw;
      }

      // 反查每个刻度到达屏幕中心的帧，再提前 6f 起弹（与上游 popFrameOf(tick.x) - 6 严格一致）
      var popFrames = [];
      for (var i = 0; i < n.stopCount; i += 1) {
        var targetCam = i * n.tickGapCqw;
        var hitF = TRAVEL_END;
        for (var sf = TRAVEL_START; sf <= TRAVEL_END; sf += 0.5) {
          if (camXCqwAt(sf) >= targetCam - 1e-4) {
            hitF = sf;
            break;
          }
        }
        popFrames.push(i === 0 ? Math.max(4, hitF - 6) : Math.max(TRAVEL_START, hitF - 6));
      }

      var farWidthHalf = n.isPortrait ? 48 : 29;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var f = u * TOTAL_F;
        var camX = camXCqwAt(f);

        // 水平相机速度差分 → 横向方向模糊（静止/慢段清零）
        var vxCqw = Math.abs(camXCqwAt(f + 0.5) - camXCqwAt(Math.max(0, f - 0.5)));
        var blurX = vxCqw < 0.2 ? 0 : Math.min(9.5, (vxCqw - 0.15) * 2.2);

        n.world.style.transform = 'translateX(' + (-camX).toFixed(3) + 'cqw)';
        if (blurX >= 0.16) {
          n.feBlur.setAttribute('stdDeviation', blurX.toFixed(2) + ' 0');
          n.blurLayer.style.filter = 'url(#' + n.blurId + ')';
        } else {
          n.feBlur.setAttribute('stdDeviation', '0 0');
          n.blurLayer.style.filter = '';
        }

        // 末刻度急停推近（TRAVEL_END..ZOOM_END）
        var zoomP = easeOutCubic(clamp01((f - TRAVEL_END) / (ZOOM_END - TRAVEL_END)));
        var zoom = lerp(1, n.zoomTarget, zoomP);
        n.zoomLayer.style.transform = 'scale(' + zoom.toFixed(4) + ')';

        // 远景视差（0.35× 速度 + 0.35× 缩放，按距离交叉淡入淡出）
        var farScale = 1 + (zoom - 1) * 0.35;
        n.farLayer.style.transform = 'scale(' + farScale.toFixed(4) + ')';
        for (var fi = 0; fi < n.farEls.length; fi += 1) {
          var dist = Math.abs(camX - fi * n.tickGapCqw) / Math.max(1, n.tickGapCqw);
          var farOp = Math.max(0, 1 - dist / 0.62) * 0.065;
          var farLeft = 50 + (fi * n.tickGapCqw - camX) * 0.35 - farWidthHalf;
          n.farEls[fi].style.left = farLeft.toFixed(3) + 'cqw';
          n.farEls[fi].style.opacity = farOp.toFixed(4);
        }

        // 顶部固定页眉浮入
        var headIn = easeOutCubic(clamp01(f / 14));
        n.header.style.opacity = headIn.toFixed(3);
        n.header.style.transform = 'translateY(' + ((1 - headIn) * 0.7).toFixed(3) + 'cqh)';

        // 逐站弹簧过冲弹立卡片 + 连杆 + 刻度点亮
        for (var sIdx = 0; sIdx < n.stopNodes.length; sIdx += 1) {
          var st = n.stopNodes[sIdx];
          var popF = popFrames[sIdx];
          var lit = clamp01((f - popF) / 6);
          st.halo.style.transform = 'scale(' + (0.6 + 0.4 * lit).toFixed(3) + ')';
          st.dotFill.style.opacity = lit.toFixed(3);

          var elapsedF = f - popF;
          if (elapsedF <= 0) {
            st.stem.style.opacity = '0';
            st.stem.style.top = (n.axisYCqh - n.dotHalfCqh).toFixed(3) + 'cqh';
            st.stem.style.height = '0cqh';
            st.cardWrap.style.opacity = '0';
            st.cardWrap.style.transform = 'scaleY(0) scaleX(0.85)';
          } else {
            // 将 30fps 等效帧转为物理秒数，确保阻尼弹簧手感跨 dur 一致
            var elapsedSec = elapsedF / 30;
            var s = springProgress(elapsedSec, 26 / 30, 11, 160, 0.9);
            var clampedS = clamp01(s);
            var stemH = n.stemMaxCqh * clampedS;
            st.stem.style.opacity = clamp01(s * 2).toFixed(3);
            st.stem.style.top = (n.axisYCqh - n.dotHalfCqh - stemH).toFixed(3) + 'cqh';
            st.stem.style.height = stemH.toFixed(3) + 'cqh';
            st.cardWrap.style.opacity = clamp01(s * 2).toFixed(3);
            st.cardWrap.style.transform =
              'scaleY(' + Math.max(0, s).toFixed(4) + ') scaleX(' + (0.85 + 0.15 * s).toFixed(4) + ')';
          }
        }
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
    }
  });
})();
