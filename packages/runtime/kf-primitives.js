/*
  kf-primitives.js — 100% MIT, zero-dependency reusable visual & metaphor primitives
  for AI-authored multi-beat scenes (Tier 3 custom-components).
  Purely deterministic, backward-seek exact, 100% consuming --kf-* CSS design tokens.
*/
(function (root) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeCurve(name) {
    if (root && root.KFTimeline && typeof root.KFTimeline.resolveEase === 'function') {
      return root.KFTimeline.resolveEase(name);
    }
    return function (t) {
      var u = 1 - clamp01(t);
      return 1 - u * u * u;
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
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

  function toneVar(tone) {
    if (tone === 'success') return 'var(--kf-color-success)';
    if (tone === 'warning') return 'var(--kf-color-warning)';
    if (tone === 'danger') return 'var(--kf-color-danger)';
    if (tone === 'info') return 'var(--kf-color-info)';
    return 'var(--kf-color-accent)';
  }

  function onToneVar(tone) {
    if (tone === 'success') return 'var(--kf-color-on-success)';
    if (tone === 'warning') return 'var(--kf-color-on-warning)';
    if (tone === 'danger') return 'var(--kf-color-on-danger)';
    if (tone === 'info') return 'var(--kf-color-on-info)';
    return 'var(--kf-color-on-accent)';
  }

  /**
   * 1. Universal realistic pointer cursor (arc movement, velocity lean, press squash)
   * cfg: { path: [{ at, x, y }], clicks?: number[], exitAt?: number, size?: number, arc?: number }
   */
  function createCursor(container, cfg) {
    var conf = cfg || {};
    var waypoints = Array.isArray(conf.path)
      ? conf.path.map(function (pt) {
          return {
            at: Number(pt.at || 0),
            x: Number(pt.x || 50),
            y: Number(pt.y || 50),
            shape: pt.shape === 'pointer' ? 'pointer' : 'arrow',
          };
        })
      : [];
    if (waypoints.length === 0) {
      return { el: null, update: function () {} };
    }
    var clicks = Array.isArray(conf.clicks)
      ? conf.clicks.map(Number).filter(function (v) { return Number.isFinite(v); })
      : [];
    var autoPointer = conf.autoPointer !== false;
    var exitAt = typeof conf.exitAt === 'number' && Number.isFinite(conf.exitAt) ? conf.exitAt : null;
    var sizePx = typeof conf.size === 'number' && Number.isFinite(conf.size) ? conf.size : 40;
    var arcFactor = typeof conf.arc === 'number' && Number.isFinite(conf.arc) ? conf.arc : 0.12;
    var scaleUnit = sizePx / 34;
    var ENTER_SEC = 0.42;
    var EXIT_SEC = 0.30;

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');
    var ezGlide = easeCurve('glide');
    var ezExit = easeCurve('accelExit');

    var curEl = el('div', 'kfp-cursor');
    var rippleEl = el('div', 'kfp-cursor-ripple');
    curEl.appendChild(rippleEl);

    var svg = svgEl('svg', {
      class: 'kfp-cursor-svg',
      width: (32 * scaleUnit).toFixed(2),
      height: (40 * scaleUnit).toFixed(2),
      viewBox: '-3 -3 32 40',
      'aria-hidden': 'true',
    });
    var pathEl = svgEl('path', {
      class: 'kfp-cursor-path',
      d: 'M0 0 L0 29 L7.5 22.5 L12.5 33.5 L17.5 31.3 L12.6 20.6 L22.5 20.6 Z',
    });
    svg.appendChild(pathEl);
    var handEl = svgEl('path', {
      class: 'kfp-cursor-hand',
      d: 'M9 2 C9 0.4 11.8 0.4 11.8 2 L11.8 14 L13.4 12.6 C14.6 11.7 16.4 12.2 16.4 13.7 L16.4 15.2 L17.9 14.1 C19.1 13.3 20.8 14 20.8 15.5 L20.8 17 L22.2 16.2 C23.5 15.6 25 16.5 25 18.2 L25 23.6 C25 29.2 21.3 33.2 15.8 33.2 L13.2 33.2 C9.4 33.2 6.8 31 5.1 27.6 L1.5 21.1 C0.7 19.6 1.5 17.8 3.2 17.5 C4.5 17.3 5.7 17.9 6.6 19.1 L9 22.2 Z',
    });
    handEl.style.display = 'none';
    svg.appendChild(handEl);
    curEl.appendChild(svg);
    if (container && typeof container.appendChild === 'function') {
      container.appendChild(curEl);
    }

    function posAt(sec) {
      if (sec <= waypoints[0].at) return { x: waypoints[0].x, y: waypoints[0].y, shape: waypoints[0].shape };
      for (var k = 1; k < waypoints.length; k += 1) {
        var a = waypoints[k - 1];
        var b = waypoints[k];
        if (sec > b.at) continue;
        var dist = Math.hypot(b.x - a.x, b.y - a.y);
        var travelSec = clamp(dist / 80, 0.28, 0.72);
        var depart = Math.max(a.at + 0.05, b.at - travelSec);
        var u = ezSoft(clamp01((sec - depart) / Math.max(0.05, b.at - depart)));
        var nx = -(b.y - a.y) / (dist || 1);
        var ny = (b.x - a.x) / (dist || 1);
        var bow = dist * arcFactor * Math.sin(Math.PI * u);
        return {
          x: lerp(a.x, b.x, u) + nx * bow,
          y: lerp(a.y, b.y, u) + ny * bow,
          shape: u > 0.78 ? b.shape : a.shape,
        };
      }
      var last = waypoints[waypoints.length - 1];
      return { x: last.x, y: last.y, shape: last.shape };
    }

    function update(localSec, invScale) {
      var enterStart = waypoints[0].at - ENTER_SEC;
      if (localSec < enterStart || (exitAt !== null && localSec > exitAt + EXIT_SEC)) {
        curEl.style.opacity = '0';
        return;
      }
      var pNow = posAt(localSec);
      var pNext = posAt(localSec + 1 / 30);
      var xPct = pNow.x;
      var yPct = pNow.y;
      var vx = (pNext.x - pNow.x) * 14;
      var sc = 1;
      var dipPx = 0;
      var opacity = 1;
      var isPointer = pNow.shape === 'pointer';
      var rippleOp = 0;
      var rippleScale = 0.4;

      if (localSec < waypoints[0].at) {
        var ep = ezSnap(clamp01((localSec - enterStart) / ENTER_SEC));
        xPct = lerp(waypoints[0].x + 14, waypoints[0].x, ep);
        yPct = lerp(waypoints[0].y + 16, waypoints[0].y, ep);
        sc = lerp(1.65, 1, ep);
        vx = -7 * (1 - ep);
        opacity = clamp01((localSec - enterStart) / 0.14);
      }

      for (var ci = 0; ci < clicks.length; ci += 1) {
        var dtClick = localSec - clicks[ci];
        if (autoPointer && dtClick >= -0.14 && dtClick <= 0.36) {
          isPointer = true;
        }
        var kf = dtClick * 30;
        if (kf >= 0 && kf <= 5) {
          var press = kf <= 2 ? ezGlide(kf / 2) : 1 - ezSoft((kf - 2) / 3);
          sc *= 1 - 0.2 * press;
          dipPx += 4 * press;
        }
        if (dtClick >= 0 && dtClick <= 0.38) {
          var rp = clamp01(dtClick / 0.38);
          rippleScale = lerp(0.35, 1.85, ezSoft(rp));
          rippleOp = Math.max(rippleOp, (1 - rp) * 0.78);
        }
      }

      if (exitAt !== null && localSec >= exitAt) {
        var uExit = ezExit(clamp01((localSec - exitAt) / EXIT_SEC));
        xPct += 22 * uExit;
        yPct += 20 * uExit;
        vx = 20 * uExit;
        opacity = 1 - clamp01((uExit - 0.55) / 0.45);
      }

      pathEl.style.display = isPointer ? 'none' : 'block';
      handEl.style.display = isPointer ? 'block' : 'none';
      rippleEl.style.opacity = rippleOp.toFixed(3);
      rippleEl.style.transform = 'scale(' + rippleScale.toFixed(3) + ')';

      var tipX = (isPointer ? 10.5 : 3) * scaleUnit;
      var tipY = (isPointer ? 3.5 : 3) * scaleUnit;
      var lean = isPointer ? clamp(vx * 0.25, -8, 8) : clamp(vx * 0.6, -18, 18);
      var finalSc = sc * (invScale || 1);
      curEl.style.opacity = opacity.toFixed(3);
      curEl.style.left = xPct.toFixed(3) + '%';
      curEl.style.top = yPct.toFixed(3) + '%';
      curEl.style.transformOrigin = tipX.toFixed(2) + 'px ' + tipY.toFixed(2) + 'px';
      curEl.style.transform =
        'translate(' + (-tipX).toFixed(2) + 'px, ' + (-tipY + dipPx).toFixed(2) + 'px) ' +
        'rotate(' + lean.toFixed(2) + 'deg) scale(' + finalSc.toFixed(4) + ')';
    }

    return { el: curEl, update: update, clicks: clicks };
  }

  /**
   * 2. Minimalist Phone Mockup Shell
   */
  function createPhoneShell(opts) {
    var o = opts || {};
    var rootEl = el('div', 'kfp-phone' + (o.className ? ' ' + o.className : ''));
    var headerEl = el('div', 'kfp-phone-header');
    var titleEl = el('span', 'kfp-phone-title', o.title || 'AI 助手');
    headerEl.appendChild(titleEl);
    if (o.statusText !== false) {
      var statusEl = el('span', 'kfp-phone-status');
      statusEl.appendChild(el('span', 'kfp-phone-dot'));
      statusEl.appendChild(el('span', '', o.statusText || 'online'));
      headerEl.appendChild(statusEl);
    }
    var bodyEl = el('div', 'kfp-phone-body');
    rootEl.appendChild(headerEl);
    rootEl.appendChild(bodyEl);
    return { el: rootEl, headerEl: headerEl, titleEl: titleEl, bodyEl: bodyEl };
  }

  /**
   * 3. Minimalist Desktop / Cloud App Window Shell
   */
  function createWindowShell(opts) {
    var o = opts || {};
    var rootEl = el('div', 'kfp-window' + (o.className ? ' ' + o.className : ''));
    var barEl = el('div', 'kfp-window-bar');
    var dots = el('span', 'kfp-window-dots');
    dots.appendChild(el('span', 'kfp-window-dot kfp-window-dot-r'));
    dots.appendChild(el('span', 'kfp-window-dot kfp-window-dot-y'));
    dots.appendChild(el('span', 'kfp-window-dot kfp-window-dot-g'));
    barEl.appendChild(dots);
    var titleEl = el('span', 'kfp-window-title', o.title || 'Workspace');
    barEl.appendChild(titleEl);
    var badgeEl = null;
    if (o.badge) {
      badgeEl = el('span', 'kfp-window-badge', o.badge);
      barEl.appendChild(badgeEl);
    }
    var bodyEl = el('div', 'kfp-window-body');
    rootEl.appendChild(barEl);
    rootEl.appendChild(bodyEl);
    return { el: rootEl, barEl: barEl, titleEl: titleEl, badgeEl: badgeEl, bodyEl: bodyEl };
  }

  /**
   * 4. Elastic Tilted Rubber Stamp Badge
   */
  function createStamp(opts) {
    var o = opts || {};
    var node = el('div', 'kfp-stamp' + (o.className ? ' ' + o.className : ''), o.text || 'DONE');
    node.setAttribute('data-tone', o.tone || 'accent');
    var tiltDeg = typeof o.tiltDeg === 'number' ? o.tiltDeg : -7;
    var ezPop = easeCurve('popOver');

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      if (p <= 0.001) {
        node.style.opacity = '0';
        node.style.transform = 'rotate(' + (tiltDeg - 6).toFixed(2) + 'deg) scale(1.65)';
        return;
      }
      var e = ezPop(p);
      var sc = lerp(1.62, 1, e);
      var rot = lerp(tiltDeg - 5, tiltDeg, clamp01(p * 1.4));
      node.style.opacity = clamp01(p * 3.5).toFixed(3);
      node.style.transform = 'rotate(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
    }

    return { el: node, update: update };
  }

  /**
   * 5. Hand-Drawn Strike-Through SVG Overlay
   */
  function createStrikeLine(opts) {
    var o = opts || {};
    var svg = svgEl('svg', {
      class: 'kfp-strike-svg',
      viewBox: '0 0 200 40',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
      'data-tone': o.tone || 'danger',
    });
    var path = svgEl('path', {
      class: 'kfp-strike-path',
      d: o.diagonal ? 'M 6 32 Q 98 18 194 8' : 'M 4 21 Q 100 18 196 20',
      pathLength: '100',
      'stroke-dasharray': '100',
      'stroke-dashoffset': '100',
    });
    svg.appendChild(path);

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      path.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
    }

    return { el: svg, pathEl: path, update: update };
  }

  /**
   * 6. Minimalist Geometric Robot Mascot SVG (supports mood & optional arms)
   */
  function createRobotSvg(opts) {
    var o = opts || {};
    var tone = toneVar(o.tone || 'accent');
    var size = typeof o.size === 'number' ? o.size : 96;
    var svg = svgEl('svg', {
      class: 'kfp-svg-block' + (o.className ? ' ' + o.className : ''),
      width: size,
      height: size,
      viewBox: '0 0 120 120',
      'aria-hidden': 'true',
    });

    // Antenna
    svg.appendChild(svgEl('line', { x1: 60, y1: 12, x2: 60, y2: 24, stroke: tone, 'stroke-width': 4, 'stroke-linecap': 'round' }));
    var antennaTip = svgEl('circle', { cx: 60, cy: 10, r: 5, fill: tone });
    svg.appendChild(antennaTip);

    // Head shell
    svg.appendChild(svgEl('rect', { x: 26, y: 24, width: 68, height: 46, rx: 14, fill: 'var(--kf-color-surface)', stroke: tone, 'stroke-width': 3.5 }));
    // Visor
    svg.appendChild(svgEl('rect', { x: 35, y: 34, width: 50, height: 24, rx: 9, fill: 'var(--kf-color-text)' }));
    // Eyes
    var leftEye = svgEl('circle', { cx: 49, cy: 46, r: 4.5, fill: 'var(--kf-color-on-accent)' });
    var rightEye = svgEl('circle', { cx: 71, cy: 46, r: 4.5, fill: 'var(--kf-color-on-accent)' });
    svg.appendChild(leftEye);
    svg.appendChild(rightEye);

    // Body
    svg.appendChild(svgEl('rect', { x: 34, y: 74, width: 52, height: 32, rx: 11, fill: tone }));
    svg.appendChild(svgEl('rect', { x: 46, y: 84, width: 28, height: 10, rx: 5, fill: onToneVar(o.tone || 'accent'), opacity: '0.88' }));

    // Optional arms
    var leftArm = svgEl('path', { d: 'M 32 82 Q 16 86 18 98', fill: 'none', stroke: tone, 'stroke-width': 5, 'stroke-linecap': 'round' });
    var rightArm = svgEl('path', { d: 'M 88 82 Q 104 86 102 98', fill: 'none', stroke: tone, 'stroke-width': 5, 'stroke-linecap': 'round' });
    svg.appendChild(leftArm);
    svg.appendChild(rightArm);

    // Sleep indicator
    var zzzText = svgEl('text', {
      x: 92,
      y: 24,
      fill: 'var(--kf-color-text-soft)',
      'font-size': '14',
      'font-weight': '700',
      'font-family': 'var(--kf-font-mono)',
    });
    zzzText.textContent = 'Zzz';
    svg.appendChild(zzzText);

    function setArms(show) {
      var op = show ? '1' : '0';
      leftArm.setAttribute('opacity', op);
      rightArm.setAttribute('opacity', op);
    }

    function setMood(mood) {
      var m = mood || 'happy';
      zzzText.setAttribute('opacity', m === 'sleep' ? '1' : '0');
      var r = m === 'sleep' ? '1.8' : m === 'working' ? '5.2' : '4.5';
      leftEye.setAttribute('r', r);
      rightEye.setAttribute('r', r);
    }

    function update(localSec) {
      var t = Math.max(0, Number(localSec) || 0);
      var bob = Math.sin(t * 3.1) * 2.5;
      svg.style.transform = 'translateY(' + bob.toFixed(2) + 'px)';
    }

    setArms(o.arms !== false);
    setMood(o.mood || 'happy');

    return { el: svg, setArms: setArms, setMood: setMood, update: update, antennaTip: antennaTip };
  }

  /**
   * 7. Cloud Container SVG (for Cloud / 7x24 Personal Agent metaphors)
   */
  function createCloudSvg(opts) {
    var o = opts || {};
    var tone = toneVar(o.tone || 'accent');
    var wrap = el('div', 'kfp-cloud-wrap' + (o.className ? ' ' + o.className : ''));
    var svg = svgEl('svg', {
      class: 'kfp-svg-block',
      width: o.width || 220,
      height: o.height || 140,
      viewBox: '0 0 220 140',
      'aria-hidden': 'true',
    });
    var path = svgEl('path', {
      d: 'M 54 114 H 170 C 192 114 206 98 206 80 C 206 63 193 50 175 48 C 169 24 148 12 124 12 C 97 12 76 30 72 54 C 50 54 32 70 32 88 C 32 103 42 114 54 114 Z',
      fill: 'var(--kf-color-surface)',
      stroke: tone,
      'stroke-width': 3.5,
      'stroke-linejoin': 'round',
    });
    svg.appendChild(path);
    var slotEl = el('div', 'kfp-cloud-slot');
    wrap.appendChild(svg);
    wrap.appendChild(slotEl);
    return { el: wrap, svgEl: svg, slotEl: slotEl };
  }

  /**
   * 8. Price / Barrier Hurdle Metaphor SVG (adjustable height + tipped state)
   */
  function createHurdleSvg(opts) {
    var o = opts || {};
    var svg = svgEl('svg', {
      class: 'kfp-svg-block' + (o.className ? ' ' + o.className : ''),
      width: o.width || 180,
      height: o.height || 130,
      viewBox: '0 0 180 130',
      'aria-hidden': 'true',
    });
    var leftPost = svgEl('line', { x1: 30, y1: 118, x2: 30, y2: 40, stroke: 'var(--kf-color-text)', 'stroke-width': 6, 'stroke-linecap': 'round' });
    var rightPost = svgEl('line', { x1: 150, y1: 118, x2: 150, y2: 40, stroke: 'var(--kf-color-text)', 'stroke-width': 6, 'stroke-linecap': 'round' });
    var bar = svgEl('rect', { x: 24, y: 34, width: 132, height: 14, rx: 4, fill: 'var(--kf-color-danger)' });
    var labelEl = svgEl('text', {
      x: 90,
      y: 22,
      'text-anchor': 'middle',
      fill: 'var(--kf-color-danger)',
      'font-size': '14',
      'font-weight': '700',
      'font-family': 'var(--kf-font-sans)',
    });
    labelEl.textContent = o.label || '使用门槛';
    svg.appendChild(leftPost);
    svg.appendChild(rightPost);
    svg.appendChild(bar);
    svg.appendChild(labelEl);

    function update(cfg) {
      var c = cfg || {};
      var hPct = clamp(typeof c.heightPct === 'number' ? c.heightPct : 0.55, 0.08, 1);
      var topY = lerp(108, 28, hPct);
      leftPost.setAttribute('y2', topY.toFixed(1));
      rightPost.setAttribute('y2', topY.toFixed(1));
      bar.setAttribute('y', (topY - 6).toFixed(1));
      labelEl.setAttribute('y', Math.max(14, topY - 16).toFixed(1));
      if (c.label !== undefined) labelEl.textContent = String(c.label);
      if (c.tipped) {
        leftPost.setAttribute('opacity', '0.18');
        rightPost.setAttribute('opacity', '0.18');
        bar.setAttribute('y', '108');
        bar.setAttribute('fill', 'var(--kf-color-success)');
        labelEl.setAttribute('fill', 'var(--kf-color-success)');
      } else {
        leftPost.setAttribute('opacity', '1');
        rightPost.setAttribute('opacity', '1');
        bar.setAttribute('fill', 'var(--kf-color-danger)');
        labelEl.setAttribute('fill', 'var(--kf-color-danger)');
      }
    }

    update(o);
    return { el: svg, update: update };
  }

  /**
   * 9. Network / Access Brick Wall Metaphor SVG (build 0..1, collapse 0..1)
   */
  function createBrickWallSvg(opts) {
    var o = opts || {};
    var rows = 5;
    var cols = 3;
    var svg = svgEl('svg', {
      class: 'kfp-svg-block' + (o.className ? ' ' + o.className : ''),
      width: o.width || 140,
      height: o.height || 130,
      viewBox: '0 0 140 130',
      'aria-hidden': 'true',
    });
    var bricks = [];
    for (var r = 0; r < rows; r += 1) {
      var y = 104 - r * 18;
      var offset = (r % 2) * 10;
      for (var c = 0; c < cols; c += 1) {
        var bx = 14 + c * 36 + offset;
        var rect = svgEl('rect', {
          x: bx,
          y: y,
          width: 32,
          height: 15,
          rx: 2,
          fill: 'var(--kf-color-danger)',
          stroke: 'var(--kf-color-surface)',
          'stroke-width': 2,
        });
        svg.appendChild(rect);
        bricks.push({ el: rect, row: r, col: c, baseX: bx, baseY: y });
      }
    }
    var labelEl = svgEl('text', {
      x: 70,
      y: 20,
      'text-anchor': 'middle',
      fill: 'var(--kf-color-danger)',
      'font-size': '14',
      'font-weight': '700',
      'font-family': 'var(--kf-font-sans)',
    });
    labelEl.textContent = o.label || '网络问题';
    svg.appendChild(labelEl);

    function update(cfg) {
      var c = cfg || {};
      var build = clamp01(typeof c.build === 'number' ? c.build : 1);
      var collapse = clamp01(typeof c.collapse === 'number' ? c.collapse : 0);
      var total = bricks.length;
      for (var i = 0; i < total; i += 1) {
        var b = bricks[i];
        var threshold = i / total;
        var appear = clamp01((build - threshold) * total * 0.7);
        var dropY = collapse * (30 + (rows - b.row) * 14);
        var spreadX = collapse * ((b.col - 1) * 18);
        var op = appear * (1 - collapse);
        b.el.setAttribute('opacity', op.toFixed(3));
        b.el.setAttribute('x', (b.baseX + spreadX).toFixed(1));
        b.el.setAttribute('y', (b.baseY + dropY - (1 - appear) * 18).toFixed(1));
      }
      labelEl.setAttribute('opacity', (clamp01(build * 1.4) * (1 - collapse)).toFixed(3));
      if (c.label !== undefined) labelEl.textContent = String(c.label);
    }

    update(o);
    return { el: svg, update: update };
  }

  /**
   * 10. Quota Battery Gauge SVG (smooth level 0..1 + semantic color switch)
   */
  function createBatterySvg(opts) {
    var o = opts || {};
    var svg = svgEl('svg', {
      class: 'kfp-svg-block' + (o.className ? ' ' + o.className : ''),
      width: o.width || 156,
      height: o.height || 64,
      viewBox: '0 0 156 64',
      'aria-hidden': 'true',
    });
    svg.appendChild(svgEl('rect', { x: 4, y: 10, width: 136, height: 44, rx: 10, fill: 'var(--kf-color-surface)', stroke: 'var(--kf-color-text)', 'stroke-width': 3.5 }));
    svg.appendChild(svgEl('rect', { x: 142, y: 22, width: 10, height: 20, rx: 3, fill: 'var(--kf-color-text)' }));
    var fillBar = svgEl('rect', { x: 10, y: 16, width: 124, height: 32, rx: 6, fill: 'var(--kf-color-success)' });
    svg.appendChild(fillBar);

    function update(level01) {
      var lv = clamp01(Number(level01));
      fillBar.setAttribute('width', Math.max(4, 124 * lv).toFixed(1));
      var col = lv > 0.45 ? 'var(--kf-color-success)' : lv > 0.22 ? 'var(--kf-color-warning)' : 'var(--kf-color-danger)';
      fillBar.setAttribute('fill', col);
    }

    update(typeof o.level === 'number' ? o.level : 1);
    return { el: svg, update: update };
  }

  /**
   * 11. Frameless Editorial Overlay for Full-Screen A-Roll Negative Space (paired with Directional Scrim)
   */
  function appendAccentSpan(parent, text, accentWord, emClass) {
    var str = String(text || '');
    if (accentWord && str.indexOf(accentWord) >= 0) {
      var parts = str.split(accentWord);
      for (var i = 0; i < parts.length; i += 1) {
        if (parts[i]) parent.appendChild(document.createTextNode(parts[i]));
        if (i < parts.length - 1) parent.appendChild(el('span', emClass, accentWord));
      }
    } else {
      parent.textContent = str;
    }
  }

  /**
   * 11. Modular Frameless Editorial Overlay for A-Roll Negative Space (paired with Scrim)
   * Backward-compatible with { eyebrow, title, accentWord, strikeText, items, bottomPill }
   * v1.2 adds: { eyebrowBar?, subHeading?, subHeadingSoft?, blocks?: Array<...> }
   * Supported block types: 'heading' | 'strike-pill' | 'tiles' | 'matrix-rows' | 'dim-badges' | 'punchline' | 'cta-trio'
   */
  function createEditorialOverlay(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-editorial' + (o.className ? ' ' + o.className : ''));
    var headerEl = null;
    var eyebrowEl = null;
    var useHeaderBar = Boolean(o.eyebrowBar || o.subHeading || (Array.isArray(o.blocks) && o.blocks.length > 0 && o.eyebrow));

    if (useHeaderBar && (o.eyebrow || o.subHeading)) {
      headerEl = el('div', 'kfp-editorial-header');
      headerEl.appendChild(el('div', 'kfp-editorial-header-bar'));
      var hText = el('div', 'kfp-editorial-header-text');
      if (o.eyebrow) {
        eyebrowEl = el('div', 'kfp-editorial-eyebrow', o.eyebrow);
        eyebrowEl.style.opacity = '1';
        hText.appendChild(eyebrowEl);
      }
      if (o.subHeading) {
        var subRow = el('div', 'kfp-editorial-subhead');
        subRow.appendChild(document.createTextNode(o.subHeading));
        if (o.subHeadingSoft) {
          subRow.appendChild(el('span', 'kfp-editorial-subhead-soft', o.subHeadingSoft));
        }
        hText.appendChild(subRow);
      }
      headerEl.appendChild(hText);
      wrap.appendChild(headerEl);
    } else if (o.eyebrow) {
      eyebrowEl = el('div', 'kfp-editorial-eyebrow', o.eyebrow);
      wrap.appendChild(eyebrowEl);
    }

    var titleEl = null;
    var titleText = String(o.title || '');
    if (titleText || !Array.isArray(o.blocks) || o.blocks.length === 0) {
      titleEl = el('h2', 'kfp-editorial-title');
      appendAccentSpan(titleEl, titleText, o.accentWord, 'kfp-editorial-title-em');
      wrap.appendChild(titleEl);
    }

    var strikeWrap = null;
    var strikeCtrl = null;
    if (o.strikeText) {
      strikeWrap = el('div', 'kfp-editorial-strike', o.strikeText);
      strikeCtrl = createStrikeLine({ tone: 'danger' });
      strikeWrap.appendChild(strikeCtrl.el);
      wrap.appendChild(strikeWrap);
    }

    var itemEls = [];
    if (Array.isArray(o.items) && o.items.length > 0) {
      var listEl = el('div', 'kfp-editorial-items');
      o.items.forEach(function (item, idx) {
        var row = el('div', 'kfp-editorial-item');
        if (item.tag || item.badge) {
          row.appendChild(el('span', 'kfp-editorial-item-badge', item.tag || item.badge));
        } else {
          row.appendChild(el('span', 'kfp-editorial-item-badge', '0' + (idx + 1)));
        }
        var body = el('div', 'kfp-editorial-item-body');
        body.appendChild(el('div', 'kfp-editorial-item-title', item.title || String(item)));
        if (item.sub) {
          body.appendChild(el('div', 'kfp-editorial-item-sub', item.sub));
        }
        row.appendChild(body);
        listEl.appendChild(row);
        itemEls.push(row);
      });
      wrap.appendChild(listEl);
    }

    var blockCtrls = [];
    if (Array.isArray(o.blocks) && o.blocks.length > 0) {
      var blocksWrap = el('div', 'kfp-editorial-blocks');
      o.blocks.forEach(function (blk) {
        if (!blk || !blk.type) return;
        var bEl = el('div', 'kfp-editorial-block');
        var ctrl = { el: bEl, type: blk.type, spec: blk };

        if (blk.label) {
          bEl.appendChild(el('div', 'kfp-editorial-micro', blk.label));
        }

        if (blk.type === 'heading') {
          var sz = blk.size === 'md' ? 'md' : blk.size === 'xl' ? 'xl' : 'lg';
          var hd = el('div', 'kfp-editorial-heading-' + sz);
          appendAccentSpan(hd, blk.text, blk.accentWord, 'kfp-editorial-title-em');
          bEl.appendChild(hd);
        } else if (blk.type === 'strike-pill') {
          var sr = el('div', 'kfp-editorial-strike-row');
          if (blk.prefix) {
            sr.appendChild(el('span', 'kfp-editorial-strike-prefix', blk.prefix));
          }
          var sp = el('div', 'kfp-editorial-strike', blk.text || '');
          sp.style.opacity = '1';
          var sLine = createStrikeLine({ tone: blk.tone || 'danger' });
          sp.appendChild(sLine.el);
          sr.appendChild(sp);
          bEl.appendChild(sr);
          ctrl.strikeCtrl = sLine;
        } else if (blk.type === 'tiles') {
          var tRow = el('div', 'kfp-editorial-tiles');
          var tNodes = [];
          (blk.items || []).forEach(function (txt) {
            var tile = el('div', 'kfp-editorial-tile', String(txt));
            if (blk.tone) tile.setAttribute('data-tone', blk.tone);
            tRow.appendChild(tile);
            tNodes.push(tile);
          });
          bEl.appendChild(tRow);
          ctrl.tiles = tNodes;
        } else if (blk.type === 'matrix-rows') {
          var mWrap = el('div', 'kfp-editorial-matrix');
          var mRows = [];
          (blk.rows || []).forEach(function (r) {
            var rEl = el('div', 'kfp-editorial-matrix-row');
            var nameBox = el('div', 'kfp-editorial-matrix-name');
            if (r.index) {
              nameBox.appendChild(el('span', 'kfp-editorial-matrix-idx', r.index));
            }
            nameBox.appendChild(document.createTextNode(r.name || ''));
            rEl.appendChild(nameBox);
            (r.badges || []).forEach(function (bg) {
              var chip = el('span', 'kfp-editorial-chip', bg.text || String(bg));
              if (bg.tone) chip.setAttribute('data-tone', bg.tone);
              rEl.appendChild(chip);
            });
            mWrap.appendChild(rEl);
            mRows.push(rEl);
          });
          if (blk.footerLabel) {
            mWrap.appendChild(el('div', 'kfp-editorial-micro', blk.footerLabel));
          }
          if (blk.stamp && blk.stamp.text) {
            var st = createStamp({
              text: blk.stamp.text,
              tone: blk.stamp.tone || 'danger',
              rotateDeg: typeof blk.stamp.rotateDeg === 'number' ? blk.stamp.rotateDeg : -9,
              className: 'kfp-editorial-matrix-stamp',
            });
            mWrap.appendChild(st.el);
            ctrl.stampCtrl = st;
          }
          bEl.appendChild(mWrap);
          ctrl.rows = mRows;
        } else if (blk.type === 'dim-badges') {
          var dRow = el('div', 'kfp-editorial-dim-row');
          (blk.items || []).forEach(function (txt) {
            dRow.appendChild(el('span', 'kfp-editorial-chip', String(txt)));
          });
          bEl.appendChild(dRow);
          ctrl.dimRow = dRow;
          if (blk.verdictText) {
            var vEl = el('div', 'kfp-editorial-verdict', blk.verdictText);
            if (blk.verdictTone) vEl.setAttribute('data-tone', blk.verdictTone);
            bEl.appendChild(vEl);
            ctrl.verdictEl = vEl;
          }
        } else if (blk.type === 'punchline') {
          var pEl = el('div', 'kfp-editorial-punch');
          if (blk.tone) pEl.setAttribute('data-tone', blk.tone);
          appendAccentSpan(pEl, blk.text, blk.accentWord, 'kfp-editorial-punch-em');
          bEl.appendChild(pEl);
        } else if (blk.type === 'cta-trio') {
          var cRow = el('div', 'kfp-editorial-cta-trio');
          var cBtns = [];
          var iconGlyph = { follow: '+', star: '★', like: '▲' };
          (blk.items || []).forEach(function (it) {
            var btn = el('div', 'kfp-editorial-cta-btn');
            btn.appendChild(el('div', 'kfp-editorial-cta-circle', iconGlyph[it.icon] || '✓'));
            btn.appendChild(el('span', 'kfp-editorial-cta-lbl', it.label || String(it)));
            cRow.appendChild(btn);
            cBtns.push(btn);
          });
          bEl.appendChild(cRow);
          ctrl.ctaBtns = cBtns;
          if (blk.nextPill) {
            var np = el('div', 'kfp-editorial-pill', blk.nextPill);
            bEl.appendChild(np);
            ctrl.nextPillEl = np;
          }
        }

        blocksWrap.appendChild(bEl);
        blockCtrls.push(ctrl);
      });
      wrap.appendChild(blocksWrap);
    }

    var bottomPillEl = null;
    if (o.bottomPill) {
      bottomPillEl = el('div', 'kfp-editorial-pill', o.bottomPill);
      wrap.appendChild(bottomPillEl);
    }

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');

    function update(localSec, cfg) {
      var c = cfg || {};
      var t = Math.max(0, Number(localSec) || 0);
      var titleP = ezSnap(clamp01(t / 0.38));

      if (headerEl) {
        headerEl.style.opacity = clamp01(t / 0.24).toFixed(3);
        headerEl.style.transform = 'translateY(' + lerp(10, 0, titleP).toFixed(2) + 'px)';
      } else if (eyebrowEl) {
        eyebrowEl.style.opacity = clamp01(t / 0.22).toFixed(3);
        eyebrowEl.style.transform = 'translateY(' + lerp(10, 0, titleP).toFixed(2) + 'px)';
      }

      if (titleEl) {
        titleEl.style.opacity = clamp01(t / 0.24).toFixed(3);
        titleEl.style.transform = 'translateY(' + lerp(16, 0, titleP).toFixed(2) + 'px)';
      }

      if (strikeWrap && strikeCtrl) {
        var stStart = typeof c.strikeAppearAt === 'number' ? c.strikeAppearAt : 0.35;
        var stDrawAt = typeof c.strikeDrawAt === 'number' ? c.strikeDrawAt : 0.85;
        var stP = ezSoft(clamp01((t - stStart) / 0.32));
        strikeWrap.style.opacity = stP.toFixed(3);
        strikeWrap.style.transform = 'translateX(' + lerp(-14, 0, stP).toFixed(2) + 'px)';
        strikeCtrl.update(ezSoft(clamp01((t - stDrawAt) / 0.36)));
      }

      var itemCues = Array.isArray(c.itemCues) ? c.itemCues : null;
      for (var i = 0; i < itemEls.length; i += 1) {
        var start = itemCues && typeof itemCues[i] === 'number' ? itemCues[i] : 0.45 + i * 0.42;
        var ip = ezSoft(clamp01((t - start) / 0.36));
        itemEls[i].style.opacity = ip.toFixed(3);
        itemEls[i].style.transform = 'translateX(' + lerp(-22, 0, ip).toFixed(2) + 'px)';
      }

      var blockCues = Array.isArray(c.blockCues) ? c.blockCues : null;
      for (var bi = 0; bi < blockCtrls.length; bi += 1) {
        var bCtrl = blockCtrls[bi];
        var bStart = blockCues && typeof blockCues[bi] === 'number' ? blockCues[bi] : 0.32 + bi * 0.62;
        var bLocal = Math.max(0, t - bStart);
        var bp0 = ezSoft(clamp01(bLocal / 0.34));
        bCtrl.el.style.opacity = bp0.toFixed(3);
        bCtrl.el.style.transform = 'translateY(' + lerp(14, 0, bp0).toFixed(2) + 'px)';

        if (bCtrl.type === 'strike-pill' && bCtrl.strikeCtrl) {
          var sDelay = typeof bCtrl.spec.strikeDelay === 'number' ? bCtrl.spec.strikeDelay : 0.36;
          bCtrl.strikeCtrl.update(ezSoft(clamp01((bLocal - sDelay) / 0.34)));
        } else if (bCtrl.type === 'tiles' && bCtrl.tiles) {
          for (var ti = 0; ti < bCtrl.tiles.length; ti += 1) {
            var tp = ezSnap(clamp01((bLocal - ti * 0.14) / 0.32));
            bCtrl.tiles[ti].style.opacity = clamp01(tp * 1.4).toFixed(3);
            bCtrl.tiles[ti].style.transform = 'translateY(' + lerp(14, 0, tp).toFixed(2) + 'px) scale(' + lerp(0.84, 1, tp).toFixed(4) + ')';
          }
        } else if (bCtrl.type === 'matrix-rows' && bCtrl.rows) {
          for (var ri = 0; ri < bCtrl.rows.length; ri += 1) {
            var rp = ezSoft(clamp01((bLocal - ri * 0.28) / 0.32));
            bCtrl.rows[ri].style.opacity = rp.toFixed(3);
            bCtrl.rows[ri].style.transform = 'translateX(' + lerp(-16, 0, rp).toFixed(2) + 'px)';
          }
          if (bCtrl.stampCtrl) {
            var stDelay = typeof bCtrl.spec.stamp.delay === 'number'
              ? bCtrl.spec.stamp.delay
              : bCtrl.rows.length * 0.28 + 0.18;
            bCtrl.stampCtrl.update(clamp01((bLocal - stDelay) / 0.28));
          }
        } else if (bCtrl.type === 'dim-badges' && bCtrl.dimRow) {
          var dDelay = typeof bCtrl.spec.dimDelay === 'number' ? bCtrl.spec.dimDelay : 0.55;
          var dimP = ezSoft(clamp01((bLocal - dDelay) / 0.32));
          bCtrl.dimRow.style.opacity = lerp(1, 0.36, dimP).toFixed(3);
          bCtrl.dimRow.style.filter = dimP > 0.05 ? 'grayscale(' + (dimP * 100).toFixed(0) + '%)' : 'none';
          if (bCtrl.verdictEl) {
            var vp = ezSnap(clamp01((bLocal - dDelay - 0.1) / 0.34));
            bCtrl.verdictEl.style.opacity = vp.toFixed(3);
            bCtrl.verdictEl.style.transform = 'translateY(' + lerp(16, 0, vp).toFixed(2) + 'px) scale(' + lerp(0.92, 1, vp).toFixed(4) + ')';
          }
        } else if (bCtrl.type === 'cta-trio' && bCtrl.ctaBtns) {
          for (var ci = 0; ci < bCtrl.ctaBtns.length; ci += 1) {
            var cp = ezSnap(clamp01((bLocal - ci * 0.18) / 0.30));
            bCtrl.ctaBtns[ci].style.opacity = clamp01(cp * 1.4).toFixed(3);
            bCtrl.ctaBtns[ci].style.transform = 'scale(' + lerp(0.75, 1, cp).toFixed(4) + ')';
          }
          if (bCtrl.nextPillEl) {
            var npP = ezSnap(clamp01((bLocal - bCtrl.ctaBtns.length * 0.18 - 0.12) / 0.30));
            bCtrl.nextPillEl.style.opacity = npP.toFixed(3);
            bCtrl.nextPillEl.style.transform = 'translateY(' + lerp(10, 0, npP).toFixed(2) + 'px)';
          }
        }
      }

      if (bottomPillEl) {
        var bpStart = typeof c.bottomPillAt === 'number'
          ? c.bottomPillAt
          : (blockCues && blockCues.length
              ? blockCues[blockCues.length - 1] + 0.55
              : (itemCues && itemCues.length ? itemCues[itemCues.length - 1] + 0.5 : 0.65 + (itemEls.length + blockCtrls.length) * 0.42));
        var bp = ezSnap(clamp01((t - bpStart) / 0.34));
        bottomPillEl.style.opacity = bp.toFixed(3);
        bottomPillEl.style.transform = 'translateY(' + lerp(14, 0, bp).toFixed(2) + 'px) scale(' + lerp(0.92, 1, bp).toFixed(4) + ')';
      }
    }

    return {
      el: wrap,
      headerEl: headerEl,
      eyebrowEl: eyebrowEl,
      titleEl: titleEl,
      strikeCtrl: strikeCtrl,
      itemEls: itemEls,
      blockCtrls: blockCtrls,
      bottomPillEl: bottomPillEl,
      update: update,
    };
  }

  /**
   * 12. Natural Single-Arc Curved Organic Arrow (replaces rigid 90-deg flowchart lines)
   * opts: { from: {x, y}, to: {x, y}, bend?: number, tone?, strokeWidth?, headSize?, viewBox?: [w, h] }
   * Coordinates default to 0..100 percentage space inside viewBox [1000, 562.5] (16:9) or custom viewBox.
   */
  function createCurvedArrow(opts) {
    var o = opts || {};
    var vbW = Array.isArray(o.viewBox) && o.viewBox[0] > 0 ? Number(o.viewBox[0]) : 1000;
    var vbH = Array.isArray(o.viewBox) && o.viewBox[1] > 0 ? Number(o.viewBox[1]) : 562.5;
    var from = o.from || { x: 20, y: 30 };
    var to = o.to || { x: 60, y: 55 };
    var sx = (Number(from.x) / 100) * vbW;
    var sy = (Number(from.y) / 100) * vbH;
    var tx = (Number(to.x) / 100) * vbW;
    var ty = (Number(to.y) / 100) * vbH;
    var bend = typeof o.bend === 'number' && Number.isFinite(o.bend) ? o.bend : -0.24;
    var mx = (sx + tx) * 0.5 - (ty - sy) * bend;
    var my = (sy + ty) * 0.5 + (tx - sx) * bend;
    var sw = typeof o.strokeWidth === 'number' && o.strokeWidth > 0 ? o.strokeWidth : 4.2;
    var headLen = typeof o.headSize === 'number' && o.headSize > 0 ? o.headSize : 14;

    var svg = svgEl('svg', {
      class: 'kfp-curved-arrow' + (o.className ? ' ' + o.className : ''),
      viewBox: '0 0 ' + vbW + ' ' + vbH,
      preserveAspectRatio: 'none',
      'data-tone': o.tone || 'accent',
      'aria-hidden': 'true',
      'data-layout-ignore': 'true',
    });

    var curvePath = svgEl('path', {
      class: 'kfp-curved-arrow-path',
      d: 'M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) + ' Q ' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + tx.toFixed(1) + ' ' + ty.toFixed(1),
      'stroke-width': sw.toFixed(2),
      pathLength: '100',
      'stroke-dasharray': '100',
      'stroke-dashoffset': '100',
    });
    svg.appendChild(curvePath);

    var ang = Math.atan2(ty - my, tx - mx);
    var h1x = tx - headLen * Math.cos(ang - 0.52);
    var h1y = ty - headLen * Math.sin(ang - 0.52);
    var h2x = tx - headLen * Math.cos(ang + 0.52);
    var h2y = ty - headLen * Math.sin(ang + 0.52);
    var headPath = svgEl('path', {
      class: 'kfp-curved-arrow-path',
      d: 'M ' + h1x.toFixed(1) + ' ' + h1y.toFixed(1) + ' L ' + tx.toFixed(1) + ' ' + ty.toFixed(1) + ' L ' + h2x.toFixed(1) + ' ' + h2y.toFixed(1),
      'stroke-width': sw.toFixed(2),
    });
    headPath.style.opacity = '0';
    svg.appendChild(headPath);

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      curvePath.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
      svg.style.opacity = p <= 0.002 ? '0' : '1';
      headPath.style.opacity = clamp01((p - 0.65) / 0.35).toFixed(3);
    }
    update(0);

    return { el: svg, curvePath: curvePath, headPath: headPath, update: update };
  }

  /**
   * 13. Tactile Tilted Paper Sticky Tag (with optional hand-drawn strike-through)
   * opts: { text, subText?, tone?, tiltDeg?, dot?, strike?, strikeTone?, className? }
   */
  function createStickyTag(opts) {
    var o = opts || {};
    var node = el('div', 'kfp-sticky' + (o.className ? ' ' + o.className : ''));
    if (o.tone) node.setAttribute('data-tone', o.tone);
    if (o.dot !== false) {
      node.appendChild(el('span', 'kfp-sticky-dot'));
    }
    var textEl = el('span', 'kfp-sticky-text', o.text || '');
    node.appendChild(textEl);
    if (o.subText) {
      node.appendChild(el('span', 'kfp-sticky-sub', o.subText));
    }

    var strikeCtrl = null;
    if (o.strike) {
      strikeCtrl = createStrikeLine({ tone: o.strikeTone || 'danger', strokeWidth: 4.5 });
      node.appendChild(strikeCtrl.el);
    }

    var tiltDeg = typeof o.tiltDeg === 'number' && Number.isFinite(o.tiltDeg) ? o.tiltDeg : -2.4;
    var ezPop = easeCurve('popOver');

    function update(enterP, strikeP) {
      var p = clamp01(Number(enterP) || 0);
      if (p <= 0.001) {
        node.style.opacity = '0';
        node.style.transform = 'translateY(14px) rotate(' + (tiltDeg - 3).toFixed(2) + 'deg) scale(0.86)';
      } else {
        var e = ezPop(p);
        node.style.opacity = clamp01(p * 2.2).toFixed(3);
        node.style.transform =
          'translateY(' + lerp(14, 0, clamp01(e)).toFixed(2) + 'px) ' +
          'rotate(' + lerp(tiltDeg - 3, tiltDeg, clamp01(p * 1.4)).toFixed(2) + 'deg) ' +
          'scale(' + lerp(0.86, 1, e).toFixed(4) + ')';
      }
      if (strikeCtrl) {
        strikeCtrl.update(clamp01(Number(strikeP) || 0));
      }
    }
    update(0, 0);

    return { el: node, textEl: textEl, strikeCtrl: strikeCtrl, update: update };
  }

  /**
   * 14. Reusable Multi-Window Inverse Cutout Spotlight Dimmer (for Tier 3 scenes)
   * opts: { maxHoles?: number (default 2), tone?: 'accent'|'info'|'success', idPrefix?: string }
   * update(dimAlpha, rects): rects = [{ x, y, w, h, r?, opacity? }] in 0..100 % coordinates
   */
  var cutoutSeq = 0;
  function createSpotlightCutout(opts) {
    var o = opts || {};
    cutoutSeq += 1;
    var maxHoles = Math.max(1, Math.min(4, Number(o.maxHoles || 2)));
    var maskId = String(o.idPrefix || 'kfp-cutout-mask') + '-' + cutoutSeq;

    var wrap = el('div', 'kfp-cutout-wrap' + (o.className ? ' ' + o.className : ''));
    wrap.setAttribute('data-tone', o.tone || 'accent');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.setAttribute('data-layout-ignore', 'true');

    var svg = svgEl('svg', {
      class: 'kfp-cutout-svg',
      viewBox: '0 0 1000 1000',
      preserveAspectRatio: 'none',
    });
    var defs = svgEl('defs');
    var mask = svgEl('mask', { id: maskId });
    mask.appendChild(svgEl('rect', { x: 0, y: 0, width: 1000, height: 1000, fill: 'white' }));

    var holes = [];
    var rings = [];
    for (var i = 0; i < maxHoles; i += 1) {
      var h = svgEl('rect', { fill: 'black', opacity: '0' });
      mask.appendChild(h);
      holes.push(h);

      var r = el('div', 'kfp-cutout-ring');
      wrap.appendChild(r);
      rings.push(r);
    }

    defs.appendChild(mask);
    svg.appendChild(defs);
    var dimRect = svgEl('rect', {
      class: 'kfp-cutout-dim',
      x: 0,
      y: 0,
      width: 1000,
      height: 1000,
      mask: 'url(#' + maskId + ')',
      opacity: '0',
    });
    svg.appendChild(dimRect);
    wrap.insertBefore(svg, wrap.firstChild);

    function update(dimAlpha, rects) {
      var a = clamp01(Number(dimAlpha) || 0);
      dimRect.setAttribute('opacity', a.toFixed(3));
      var list = Array.isArray(rects) ? rects : [];
      for (var k = 0; k < maxHoles; k += 1) {
        var box = list[k];
        var holeOp = box ? clamp01(box.opacity != null ? Number(box.opacity) : 1) * a : 0;
        if (!box || holeOp <= 0.005) {
          holes[k].setAttribute('opacity', '0');
          rings[k].style.opacity = '0';
          continue;
        }
        var rad = typeof box.r === 'number' ? box.r : 12;
        holes[k].setAttribute('x', (Number(box.x || 0) * 10).toFixed(1));
        holes[k].setAttribute('y', (Number(box.y || 0) * 10).toFixed(1));
        holes[k].setAttribute('width', (Number(box.w || 10) * 10).toFixed(1));
        holes[k].setAttribute('height', (Number(box.h || 10) * 10).toFixed(1));
        holes[k].setAttribute('rx', (rad * 0.8).toFixed(1));
        holes[k].setAttribute('ry', (rad * 0.8).toFixed(1));
        holes[k].setAttribute('opacity', holeOp.toFixed(3));

        rings[k].style.left = Number(box.x || 0).toFixed(3) + '%';
        rings[k].style.top = Number(box.y || 0).toFixed(3) + '%';
        rings[k].style.width = Number(box.w || 10).toFixed(3) + '%';
        rings[k].style.height = Number(box.h || 10).toFixed(3) + '%';
        rings[k].style.borderRadius = rad + 'px';
        rings[k].style.opacity = holeOp.toFixed(3);
      }
    }
    update(0, []);

    return { el: wrap, holes: holes, rings: rings, update: update };
  }

  /**
   * 15. 2.5D Tactile Isometric Slab (physical paperboard thickness + flat-to-isometric elevation)
   * opts: { className?, perspective?: number (1350), targetRotX?: number (46), targetRotZ?: number (-14) }
   */
  function createIsometricSlab(opts) {
    var o = opts || {};
    var slab = el('div', 'kfp-slab' + (o.className ? ' ' + o.className : ''));
    if (o.allowOverlap !== false) {
      slab.setAttribute('data-layout-allow-overlap', 'true');
      slab.setAttribute('data-layout-allow-occlusion', 'true');
    }
    var body = el('div', 'kfp-slab-body');
    slab.appendChild(body);

    var persp = typeof o.perspective === 'number' && o.perspective > 100 ? o.perspective : 1350;
    var defaultRotX = typeof o.targetRotX === 'number' ? o.targetRotX : 46;
    var defaultRotZ = typeof o.targetRotZ === 'number' ? o.targetRotZ : -14;

    function update(cfg) {
      var c = cfg || {};
      var tiltP = clamp01(Number(c.tiltP || 0));
      var rotX = typeof c.rotX === 'number' ? c.rotX : defaultRotX * tiltP;
      var rotY = typeof c.rotY === 'number' ? c.rotY : 0;
      var rotZ = typeof c.rotZ === 'number' ? c.rotZ : defaultRotZ * tiltP;
      var liftPx = typeof c.liftPx === 'number' ? c.liftPx : 0;
      var tx = typeof c.tx === 'number' ? c.tx : 0;
      var ty = typeof c.ty === 'number' ? c.ty : 0;
      var sc = typeof c.scale === 'number' ? c.scale : 1;

      if (c.x != null) slab.style.left = Number(c.x).toFixed(3) + '%';
      if (c.y != null) slab.style.top = Number(c.y).toFixed(3) + '%';
      if (c.w != null) slab.style.width = Number(c.w).toFixed(3) + '%';
      if (c.h != null) slab.style.height = Number(c.h).toFixed(3) + '%';
      if (c.opacity != null) slab.style.opacity = clamp01(Number(c.opacity)).toFixed(4);

      slab.style.transform =
        'perspective(' + persp.toFixed(0) + 'px) ' +
        'translate3d(' + tx.toFixed(2) + 'px, ' + (ty - liftPx).toFixed(2) + 'px, 0px) ' +
        'rotateX(' + rotX.toFixed(2) + 'deg) ' +
        'rotateY(' + rotY.toFixed(2) + 'deg) ' +
        'rotateZ(' + rotZ.toFixed(2) + 'deg) ' +
        'scale(' + sc.toFixed(4) + ')';
    }

    function createAlignmentGuides(segments) {
      var gSvg = svgEl('svg', {
        class: 'kfp-slab-guide-svg',
        viewBox: '0 0 1000 562.5',
        preserveAspectRatio: 'none',
        'aria-hidden': 'true',
        'data-layout-ignore': 'true',
      });
      var lines = (Array.isArray(segments) ? segments : []).map(function (seg) {
        var ln = svgEl('line', {
          class: 'kfp-slab-guide-line',
          x1: (Number(seg.x || 50) * 10).toFixed(1),
          y1: (Number(seg.y1 || 30) * 5.625).toFixed(1),
          x2: (Number(seg.x || 50) * 10).toFixed(1),
          y2: (Number(seg.y2 || 60) * 5.625).toFixed(1),
        });
        gSvg.appendChild(ln);
        return ln;
      });
      gSvg.style.opacity = '0';
      return {
        el: gSvg,
        lines: lines,
        update: function (op) {
          gSvg.style.opacity = clamp01(Number(op) || 0).toFixed(3);
        },
      };
    }

    return { el: slab, bodyEl: body, update: update, createAlignmentGuides: createAlignmentGuides };
  }

  /**
   * 16. Original Evidence Proof Popup (top-left "网页原图" badge + extracted metric chip)
   * opts: { badge?: string, imgSrc?, metricText?, metricTone?, className? }
   */
  function createEvidencePop(opts) {
    var o = opts || {};
    var card = el('div', 'kfp-evidence' + (o.className ? ' ' + o.className : ''));
    var badgeEl = el('div', 'kfp-evidence-badge', o.badge || '网页原图');
    card.appendChild(badgeEl);

    var vpEl = el('div', 'kfp-evidence-viewport');
    var imgEl = null;
    if (o.imgSrc) {
      imgEl = el('img', 'kfp-evidence-img');
      imgEl.src = o.imgSrc;
      imgEl.alt = o.badge || 'evidence';
      vpEl.appendChild(imgEl);
    }
    card.appendChild(vpEl);

    var chipEl = null;
    if (o.metricText) {
      chipEl = el('div', 'kfp-evidence-chip', o.metricText);
      if (o.metricTone) chipEl.setAttribute('data-tone', o.metricTone);
      card.appendChild(chipEl);
    }

    var ezSnap = easeCurve('snapSettle');
    var ezPop = easeCurve('popOver');

    function update(popP, chipP, chipShift) {
      var p = clamp01(Number(popP) || 0);
      if (p <= 0.002) {
        card.style.opacity = '0';
        card.style.transform = 'translateY(18px) scale(0.92)';
      } else {
        var ep = ezSnap(p);
        card.style.opacity = clamp01(p * 2.2).toFixed(3);
        card.style.transform =
          'translateY(' + lerp(18, 0, ep).toFixed(2) + 'px) scale(' + lerp(0.92, 1, ep).toFixed(4) + ')';
      }

      if (chipEl) {
        var cp = clamp01(Number(chipP) || 0);
        var shift = chipShift || { dx: 0, dy: 0 };
        if (cp <= 0.002) {
          chipEl.style.opacity = '0';
          chipEl.style.transform = 'scale(0.8)';
        } else {
          var ce = ezPop(cp);
          chipEl.style.opacity = clamp01(cp * 2.4).toFixed(3);
          chipEl.style.transform =
            'translate(' + Number(shift.dx || 0).toFixed(1) + 'px, ' + Number(shift.dy || 0).toFixed(1) + 'px) ' +
            'scale(' + lerp(0.8, 1, ce).toFixed(4) + ')';
        }
      }
    }
    update(0, 0);

    return { el: card, badgeEl: badgeEl, viewportEl: vpEl, imgEl: imgEl, chipEl: chipEl, update: update };
  }

  /**
   * 17. Spatial Desk-Return Hub (Chapter Bridge Layout: floating chapter card + docked previous mini-card + mascot)
   * opts: { chapterTitle, chapterSub?, accentTag?, prevLabel?, prevImgSrc?, mascotSrc? }
   */
  function createSpatialHub(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-hub' + (o.className ? ' ' + o.className : ''));

    var cardEl = el('div', 'kfp-hub-card');
    if (o.accentTag) {
      cardEl.appendChild(el('span', 'kfp-hub-tag', o.accentTag));
    }
    var titleEl = el('h2', 'kfp-hub-title', o.chapterTitle || '章节主题');
    cardEl.appendChild(titleEl);
    var subEl = null;
    if (o.chapterSub) {
      subEl = el('p', 'kfp-hub-sub', o.chapterSub);
      cardEl.appendChild(subEl);
    }
    wrap.appendChild(cardEl);

    var prevEl = el('div', 'kfp-hub-prev');
    var prevBodyEl = el('div', 'kfp-hub-prev-body');
    if (o.prevImgSrc) {
      var pImg = el('img', 'kfp-hub-prev-img');
      pImg.src = o.prevImgSrc;
      pImg.alt = o.prevLabel || 'previous';
      prevBodyEl.appendChild(pImg);
    }
    prevEl.appendChild(prevBodyEl);
    if (o.prevLabel) {
      prevEl.appendChild(el('div', 'kfp-hub-prev-label', o.prevLabel));
    }
    wrap.appendChild(prevEl);

    var mascotEl = el('div', 'kfp-hub-mascot');
    var resolvedMascot = o.mascotSrc || (root && root.__STUDIO_MASCOT_SRC__) || '';
    if (resolvedMascot) {
      var mImg = el('img', 'kfp-hub-mascot-img');
      mImg.src = resolvedMascot;
      mImg.alt = 'mascot';
      mascotEl.appendChild(mImg);
    }
    wrap.appendChild(mascotEl);

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');

    function update(enterP, exitP) {
      var p = clamp01(Number(enterP) || 0);
      var out = clamp01(Number(exitP) || 0);
      var env = 1 - out;

      var prevIn = ezSoft(clamp01(p / 0.45));
      prevEl.style.opacity = (clamp01(prevIn * 1.4) * env).toFixed(3);
      prevEl.style.transform =
        'translateY(' + lerp(28, 0, prevIn).toFixed(2) + 'px) scale(' + lerp(1.18, 1, prevIn).toFixed(4) + ')';

      var cardIn = ezSnap(clamp01((p - 0.14) / 0.52));
      cardEl.style.opacity = (clamp01(cardIn * 1.6) * env).toFixed(3);
      cardEl.style.transform =
        'translateY(' + lerp(-34, 0, cardIn).toFixed(2) + 'px) scale(' + lerp(0.96, 1, cardIn).toFixed(4) + ')';

      var hasMascotContent = mascotEl.childNodes.length > 0;
      if (hasMascotContent) {
        var masIn = ezSnap(clamp01((p - 0.22) / 0.50));
        mascotEl.style.opacity = (clamp01(masIn * 1.5) * env).toFixed(3);
        mascotEl.style.transform =
          'translateX(' + lerp(42, 0, masIn).toFixed(2) + 'px) rotate(' + lerp(6, 0, masIn).toFixed(2) + 'deg)';
      } else {
        mascotEl.style.opacity = '0';
      }
    }
    update(0, 0);

    return {
      el: wrap,
      cardEl: cardEl,
      titleEl: titleEl,
      subEl: subEl,
      prevEl: prevEl,
      prevBodyEl: prevBodyEl,
      mascotEl: mascotEl,
      update: update,
    };
  }

  /**
   * 18. Frameless Morphing Clean Heading (Hero 2-Line <-> Compact Top-Left Header)
   * opts: { kicker?, title, accentTitle?, accentWord?, subtitle?, align?: 'left'|'center', inlineHeader?: boolean }
   */
  function createCleanHeading(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-clean-head' + (o.inlineHeader ? ' is-inline' : '') + (o.className ? ' ' + o.className : ''));
    if (o.align) wrap.setAttribute('data-align', o.align);

    var kickerEl = null;
    if (o.kicker) {
      kickerEl = el('div', 'kfp-clean-head-kicker', o.kicker);
      wrap.appendChild(kickerEl);
    }

    var rowEl = el('div', 'kfp-clean-head-title-row');
    var titleEl = el('h2', 'kfp-clean-head-title');
    appendAccentSpan(titleEl, o.title || '', o.accentWord, 'kfp-clean-head-em');
    rowEl.appendChild(titleEl);

    var accentEl = null;
    if (o.accentTitle) {
      accentEl = el('div', 'kfp-clean-head-accent', o.accentTitle);
      rowEl.appendChild(accentEl);
    }
    wrap.appendChild(rowEl);

    var subEl = null;
    if (o.subtitle) {
      subEl = el('p', 'kfp-clean-head-sub', o.subtitle);
      wrap.appendChild(subEl);
    }

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');

    function setContent(next) {
      if (!next) return;
      if (next.title !== undefined) {
        titleEl.innerHTML = '';
        appendAccentSpan(titleEl, next.title, next.accentWord, 'kfp-clean-head-em');
      }
      if (accentEl && next.accentTitle !== undefined) {
        accentEl.textContent = next.accentTitle;
        accentEl.style.display = next.accentTitle ? '' : 'none';
      }
      if (subEl && next.subtitle !== undefined) {
        subEl.textContent = next.subtitle;
      }
    }

    function update(localSec, cfg) {
      var c = cfg || {};
      var t = Math.max(0, Number(localSec) || 0);
      var enterP = ezSnap(clamp01(t / 0.44));
      var compactP = clamp01(Number(c.compactP) || 0);
      var compactEased = ezSoft(compactP);
      var scale = lerp(1, typeof c.compactScale === 'number' ? c.compactScale : 0.56, compactEased);
      var shiftY = lerp(22, 0, enterP) + lerp(0, typeof c.compactShiftY === 'number' ? c.compactShiftY : -48, compactEased);

      wrap.style.opacity = clamp01(t / 0.24).toFixed(3);
      wrap.style.transform = 'translateY(' + shiftY.toFixed(2) + 'px) scale(' + scale.toFixed(4) + ')';
      wrap.classList.toggle('is-inline', Boolean(o.inlineHeader) || compactEased > 0.55);

      if (kickerEl) {
        var ko = clamp01(t / 0.22) * clamp01(1 - compactEased * 1.8);
        kickerEl.style.opacity = ko.toFixed(3);
      }
      if (subEl) {
        var subIn = ezSoft(clamp01((t - 0.18) / 0.34));
        var so = subIn * clamp01(1 - compactEased * 1.8);
        subEl.style.opacity = so.toFixed(3);
      }
    }

    return {
      el: wrap,
      kickerEl: kickerEl,
      titleEl: titleEl,
      accentEl: accentEl,
      subEl: subEl,
      setContent: setContent,
      update: update,
    };
  }

  /**
   * 19. Shared Horizontal Comparison Baseline (persistent floor + optional actor silhouette)
   * opts: { yPct?: 84, actorLabel?: '你', actorXPct?: 34, showActor?: true, ticks?: [{ xPct, label }] }
   */
  function createSharedBaseline(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-baseline' + (o.className ? ' ' + o.className : ''));
    wrap.style.top = (typeof o.yPct === 'number' ? o.yPct : 74) + '%';
    wrap.setAttribute('data-layout-allow-overlap', 'true');

    var rail = el('div', 'kfp-baseline-rail');
    wrap.appendChild(rail);

    var actorEl = null;
    if (o.showActor !== false) {
      actorEl = el('div', 'kfp-baseline-actor');
      actorEl.style.left = (typeof o.actorXPct === 'number' ? o.actorXPct : 32) + '%';
      var svg = svgEl('svg', { viewBox: '0 0 36 56', class: 'kfp-baseline-actor-svg' });
      svg.appendChild(svgEl('circle', { cx: 18, cy: 11, r: 7.5, fill: 'var(--kf-color-text)' }));
      svg.appendChild(svgEl('rect', { x: 8, y: 21, width: 20, height: 32, rx: 9, fill: 'var(--kf-color-text)' }));
      actorEl.appendChild(svg);
      if (o.actorLabel) {
        actorEl.appendChild(el('span', 'kfp-baseline-actor-lbl', o.actorLabel));
      }
      wrap.appendChild(actorEl);
    }

    var tickEls = [];
    if (Array.isArray(o.ticks)) {
      o.ticks.forEach(function (tk) {
        var tEl = el('span', 'kfp-baseline-tick', tk.label || '');
        tEl.style.left = (typeof tk.xPct === 'number' ? tk.xPct : 50) + '%';
        wrap.appendChild(tEl);
        tickEls.push(tEl);
      });
    }

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      wrap.style.opacity = clamp01(p * 2.2).toFixed(3);
      if (actorEl) {
        actorEl.style.opacity = clamp01((p - 0.1) * 2.4).toFixed(3);
      }
    }

    return { el: wrap, rail: rail, actorEl: actorEl, tickEls: tickEls, update: update };
  }

  /**
   * 20. Form-to-Workflow Playable UI Micro-Simulation (left form + cursor -> right recorded steps)
   * opts: { title?, fields: [{ label, value }], submitLabel?, steps: string[], doneLabel?, stepCues?: number[] }
   */
  function createFormRecordSim(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-form-sim' + (o.className ? ' ' + o.className : ''));
    var win = createWindowShell({
      title: o.title || 'Cloud Workspace · 演示录制中',
      className: 'kfp-form-sim-win',
    });
    var body = el('div', 'kfp-form-sim-body');
    var fields = Array.isArray(o.fields) && o.fields.length > 0
      ? o.fields
      : [
          { label: '客户名称', value: '星辰科技' },
          { label: '需求说明', value: '每周数据周报' },
        ];

    var inputEls = [];
    fields.forEach(function (f) {
      var fBox = el('div', 'kfp-form-sim-field');
      fBox.appendChild(el('span', 'kfp-form-sim-lbl', f.label || ''));
      var inp = el('div', 'kfp-form-sim-input', '');
      fBox.appendChild(inp);
      body.appendChild(fBox);
      inputEls.push({ el: inp, full: String(f.value || '') });
    });

    var submitBtn = el('div', 'kfp-form-sim-submit', o.submitLabel || '提交');
    body.appendChild(submitBtn);
    win.bodyEl.appendChild(body);
    wrap.appendChild(win.el);

    var cursor = createCursor(win.el, {
      size: 24,
      path: [
        { at: 0, x: 74, y: 78, shape: 'arrow' },
        { at: 0.25, x: 46, y: 38, shape: 'arrow' },
        { at: 0.56, x: 46, y: 61, shape: 'arrow' },
        { at: 0.80, x: 14, y: 83, shape: 'pointer' },
      ],
      clicks: [0.82],
    });

    var stepsWrap = el('div', 'kfp-form-sim-steps');
    var steps = Array.isArray(o.steps) && o.steps.length > 0
      ? o.steps
      : ['打开表单', '填写信息', '点击提交'];
    var stepEls = [];
    steps.forEach(function (st, idx) {
      var row = el('div', 'kfp-form-sim-step');
      row.appendChild(el('span', 'kfp-form-sim-step-num', String(idx + 1)));
      row.appendChild(el('span', 'kfp-form-sim-step-text', String(st)));
      stepsWrap.appendChild(row);
      stepEls.push(row);
    });

    var doneEl = el('div', 'kfp-form-sim-done', o.doneLabel || '✓ 固定工作流 · 已学会');
    stepsWrap.appendChild(doneEl);
    wrap.appendChild(stepsWrap);

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');

    function update(localSec, totalDur) {
      var dur = Math.max(1.2, Number(totalDur) || 4.0);
      var p = clamp01((Number(localSec) || 0) / dur);

      cursor.update(p);

      // Type form fields across [0.16 .. 0.72]
      var fSpan = 0.54 / Math.max(1, inputEls.length);
      for (var fi = 0; fi < inputEls.length; fi += 1) {
        var fStart = 0.16 + fi * fSpan;
        var fP = clamp01((p - fStart) / Math.max(0.08, fSpan * 0.82));
        var chars = Math.round(inputEls[fi].full.length * fP);
        inputEls[fi].el.textContent = inputEls[fi].full.slice(0, chars);
        inputEls[fi].el.classList.toggle('is-active', fP > 0 && fP < 1);
      }

      // Submit button press around p = 0.82
      var clickDist = Math.abs(p - 0.82);
      var btnScale = clickDist < 0.05 ? lerp(0.92, 1, clickDist / 0.05) : 1;
      submitBtn.style.transform = 'scale(' + btnScale.toFixed(4) + ')';

      // Steps reveal sequentially
      var cues = Array.isArray(o.stepCues) && o.stepCues.length === stepEls.length ? o.stepCues : null;
      for (var si = 0; si < stepEls.length; si += 1) {
        var sAt = cues ? clamp01(cues[si] / dur) : 0.12 + si * 0.28;
        var sp = ezSoft(clamp01((p - sAt) / 0.14));
        stepEls[si].style.opacity = sp.toFixed(3);
        stepEls[si].style.transform = 'translateX(' + lerp(22, 0, sp).toFixed(2) + 'px)';
      }

      var dp = ezSnap(clamp01((p - 0.84) / 0.12));
      doneEl.style.opacity = dp.toFixed(3);
      doneEl.style.transform = 'scale(' + lerp(0.86, 1, dp).toFixed(4) + ')';
    }

    return {
      el: wrap,
      windowEl: win.el,
      stepEls: stepEls,
      doneEl: doneEl,
      update: update,
    };
  }

  /**
   * 21. Live Chat + Synchronized Checklist Micro-Simulation
   * opts: { headerTitle?, statusText?, items: [{ title, userText, replyText, resultTag?, resultTone? }], cues?: number[] }
   */
  function createLiveChatSync(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-chat-sync' + (o.className ? ' ' + o.className : ''));
    var items = Array.isArray(o.items) && o.items.length > 0
      ? o.items
      : [
          { title: '自动对比价格', userText: '帮我砍个价', replyText: '已协商降价', resultTag: '¥1200 → ¥1000', resultTone: 'success' },
          { title: '退订闲置会员', userText: '退掉没用的会员', replyText: '已退订 2 项续费', resultTag: '每月省 ¥45', resultTone: 'success' },
        ];

    var listEl = el('div', 'kfp-chat-sync-list');
    var listNodes = [];
    items.forEach(function (it) {
      var row = el('div', 'kfp-chat-sync-item');
      row.appendChild(el('span', 'kfp-chat-sync-item-text', it.title || ''));
      var chk = el('span', 'kfp-chat-sync-check', '✓');
      row.appendChild(chk);
      listEl.appendChild(row);
      listNodes.push({ row: row, check: chk });
    });
    wrap.appendChild(listEl);

    var phone = createPhoneShell({
      title: o.headerTitle || 'Assistant',
      status: o.statusText || 'online',
      className: 'kfp-chat-sync-phone',
    });
    var feed = el('div', 'kfp-chat-sync-feed');
    var msgNodes = [];
    items.forEach(function (it) {
      var uEl = el('div', 'kfp-chat-sync-user', it.userText || '');
      var bEl = el('div', 'kfp-chat-sync-bot');
      bEl.appendChild(document.createTextNode(it.replyText || ''));
      if (it.resultTag) {
        var tag = el('span', 'kfp-chat-sync-tag', it.resultTag);
        if (it.resultTone) tag.setAttribute('data-tone', it.resultTone);
        bEl.appendChild(tag);
      }
      feed.appendChild(uEl);
      feed.appendChild(bEl);
      msgNodes.push({ user: uEl, bot: bEl });
    });
    phone.bodyEl.appendChild(feed);
    wrap.appendChild(phone.el);

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');

    function update(localSec, totalDur) {
      var dur = Math.max(1.0, Number(totalDur) || 4.0);
      var t = Math.max(0, Number(localSec) || 0);
      var cues = Array.isArray(o.cues) && o.cues.length === items.length ? o.cues : null;
      var slotDur = dur / Math.max(1, items.length);

      for (var i = 0; i < items.length; i += 1) {
        var start = cues ? cues[i] : i * slotDur * 0.85;
        var lt = Math.max(0, t - start);
        var rowP = ezSoft(clamp01(lt / 0.28));
        var userP = ezSoft(clamp01((lt - 0.08) / 0.26));
        var botP = ezSnap(clamp01((lt - 0.34) / 0.30));
        var chkP = ezSnap(clamp01((lt - 0.44) / 0.24));

        listNodes[i].row.style.opacity = rowP.toFixed(3);
        listNodes[i].row.style.transform = 'translateX(' + lerp(-18, 0, rowP).toFixed(2) + 'px)';
        listNodes[i].check.style.opacity = chkP.toFixed(3);
        listNodes[i].check.style.transform = 'scale(' + lerp(0.5, 1, chkP).toFixed(4) + ')';

        msgNodes[i].user.style.opacity = userP.toFixed(3);
        msgNodes[i].user.style.transform = 'translateY(' + lerp(12, 0, userP).toFixed(2) + 'px)';
        msgNodes[i].bot.style.opacity = botP.toFixed(3);
        msgNodes[i].bot.style.transform = 'translateY(' + lerp(14, 0, botP).toFixed(2) + 'px)';
      }
    }

    return { el: wrap, listNodes: listNodes, msgNodes: msgNodes, update: update };
  }

  /**
   * 22. Tactile Flip Countdown Calendar (e.g. 出发倒计时 30 天 -> 1 天)
   * opts: { label?, from: 30, to: 1, unit?: '天', tone?: 'danger'|'accent'|'warning' }
   */
  function createFlipCalendar(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-flip-cal' + (o.className ? ' ' + o.className : ''));
    if (o.tone) wrap.setAttribute('data-tone', o.tone);
    wrap.appendChild(el('div', 'kfp-flip-cal-top', o.label || '倒计时'));
    var body = el('div', 'kfp-flip-cal-body');
    var fromVal = typeof o.from === 'number' ? o.from : 30;
    var toVal = typeof o.to === 'number' ? o.to : 1;
    var numEl = el('div', 'kfp-flip-cal-num', String(fromVal));
    body.appendChild(numEl);
    if (o.unit !== '') {
      body.appendChild(el('div', 'kfp-flip-cal-unit', o.unit || '天'));
    }
    wrap.appendChild(body);

    var ezSoft = easeCurve('softLand');

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      var ep = ezSoft(p);
      var val = Math.round(lerp(fromVal, toVal, ep));
      numEl.textContent = String(val);
      var pulse = p > 0.02 && p < 0.98 ? 1 + Math.sin(p * Math.PI * 6) * 0.03 : 1;
      numEl.style.transform = 'scaleY(' + pulse.toFixed(4) + ')';
    }

    return { el: wrap, numEl: numEl, update: update };
  }

  /**
   * 23. Giant Low-Opacity Ghost Era Watermark (PAST / NOW for horizontal panoramas)
   * opts: { text: 'PAST', style?: 'solid'|'outline', sizeCqw?: 20 }
   */
  function createGhostWatermark(opts) {
    var o = opts || {};
    var node = el('div', 'kfp-ghost-mark' + (o.className ? ' ' + o.className : ''), o.text || 'NOW');
    node.setAttribute('aria-hidden', 'true');
    node.setAttribute('data-layout-allow-overlap', 'true');
    node.setAttribute('data-layout-allow-occlusion', 'true');
    if (o.style === 'outline') node.setAttribute('data-style', 'outline');
    if (typeof o.sizeCqw === 'number') node.style.fontSize = o.sizeCqw + 'cqw';

    function update(opacityMul, offsetXPx) {
      var op = clamp01(opacityMul === undefined ? 1 : Number(opacityMul));
      var ox = Number(offsetXPx) || 0;
      node.style.opacity = op.toFixed(3);
      node.style.transform = 'translateX(' + ox.toFixed(1) + 'px)';
    }

    return { el: node, update: update };
  }

  /**
   * 24. Interactive Outro Comment-Box CTA (with Mascot micro-blink / breathing & typing question)
   * opts: { kicker?, question, placeholder?, buttonText?, signOff?, nextBadge?, mascotSrc?, mascotBlinkSrc? }
   */
  function createCommentCta(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-comment-cta' + (o.className ? ' ' + o.className : ''));
    var main = el('div', 'kfp-comment-cta-main');

    var mascotWrap = el('div', 'kfp-comment-cta-mascot');
    var resolvedMascot = o.mascotSrc || (root && root.__STUDIO_MASCOT_SRC__) || '';
    var mascotImg = null;
    if (resolvedMascot) {
      mascotImg = el('img', 'kfp-comment-cta-mascot-img');
      mascotImg.src = resolvedMascot;
      mascotImg.alt = 'mascot';
      mascotWrap.appendChild(mascotImg);
      main.appendChild(mascotWrap);
    }

    var card = el('div', 'kfp-comment-cta-card');
    card.appendChild(el('div', 'kfp-comment-cta-kicker', o.kicker || 'COMMENTS · 评论区聊聊'));
    var qFull = String(o.question || '你最期待让 AI 接管生活中的哪件麻烦事？');
    var qEl = el('h2', 'kfp-comment-cta-q', '');
    card.appendChild(qEl);

    var bar = el('div', 'kfp-comment-cta-bar');
    bar.appendChild(el('div', 'kfp-comment-cta-input', o.placeholder || '写下你最想交给 AI 的那件事…'));
    var btnEl = el('div', 'kfp-comment-cta-btn', o.buttonText || '发送');
    bar.appendChild(btnEl);
    card.appendChild(bar);
    main.appendChild(card);
    wrap.appendChild(main);

    var footEl = null;
    if (o.signOff || o.nextBadge) {
      footEl = el('div', 'kfp-comment-cta-foot');
      if (o.signOff) footEl.appendChild(el('span', 'kfp-comment-cta-sign', o.signOff));
      if (o.nextBadge) footEl.appendChild(el('span', 'kfp-comment-cta-next', o.nextBadge));
      wrap.appendChild(footEl);
    }

    var ezSnap = easeCurve('snapSettle');

    function update(localSec, totalDur) {
      var dur = Math.max(1.2, Number(totalDur) || 3.6);
      var t = Math.max(0, Number(localSec) || 0);
      var enterP = ezSnap(clamp01(t / 0.48));

      card.style.opacity = clamp01(enterP * 1.4).toFixed(3);
      card.style.transform = 'translateY(' + lerp(24, 0, enterP).toFixed(2) + 'px) scale(' + lerp(0.94, 1, enterP).toFixed(4) + ')';

      // Typewriter question across [0.15s .. 1.35s]
      var typeP = clamp01((t - 0.12) / Math.min(1.25, dur * 0.42));
      var chars = Math.max(1, Math.round(qFull.length * typeP));
      qEl.textContent = typeP <= 0 ? '' : qFull.slice(0, chars);

      // Gentle button highlight pulse near end of typing
      var btnDist = Math.abs(t - Math.min(1.55, dur * 0.52));
      var btnScale = btnDist < 0.18 ? 1 + (1 - btnDist / 0.18) * 0.06 : 1;
      btnEl.style.transform = 'scale(' + btnScale.toFixed(4) + ')';

      if (mascotImg) {
        var masIn = ezSnap(clamp01(t / 0.52));
        var breath = Math.sin(t * 2.4) * 3;
        var blinkWindow = (t % 2.6) > 1.45 && (t % 2.6) < 1.62;
        if (o.mascotBlinkSrc) {
          mascotImg.src = blinkWindow ? o.mascotBlinkSrc : resolvedMascot;
        }
        var blinkSquash = !o.mascotBlinkSrc && blinkWindow ? 0.965 : 1;
        mascotWrap.style.opacity = clamp01(masIn * 1.4).toFixed(3);
        mascotWrap.style.transform =
          'translateY(' + (lerp(36, 0, masIn) + breath).toFixed(2) + 'px) scaleY(' + blinkSquash.toFixed(4) + ')';
      }

      if (footEl) {
        var fp = ezSnap(clamp01((t - dur * 0.55) / 0.40));
        footEl.style.opacity = fp.toFixed(3);
        footEl.style.transform = 'translateY(' + lerp(16, 0, fp).toFixed(2) + 'px)';
      }
    }

    return {
      el: wrap,
      cardEl: card,
      questionEl: qEl,
      mascotWrap: mascotWrap,
      footEl: footEl,
      update: update,
    };
  }

  /**
   * 25. G5 Lightweight Schematic Stage (v1.3 — pure-text shot companion diagrams)
   * Declarative SVG draw-on paths, connectors with auto-arrows, "light-on-arrival" nodes,
   * 12 clean-room minimal stroke icons, and path travellers — 100% deterministic & tokenized.
   */
  var SCHEMATIC_ICON_PATHS = {
    doc: ['M6 3 H14 L19 8 V21 H6 Z', 'M14 3 V8 H19', 'M9 13 H16', 'M9 17 H14'],
    stack: ['M4 8 L12 4 L20 8 L12 12 Z', 'M4 13 L12 17 L20 13', 'M4 17 L12 21 L20 17'],
    cpu: ['M7 7 H17 V17 H7 Z', 'M10 10 H14 V14 H10 Z', 'M9 3 V7 M15 3 V7 M9 17 V21 M15 17 V21 M3 9 H7 M3 15 H7 M17 9 H21 M17 15 H21'],
    database: ['M5 6 C5 4.3 8.1 3 12 3 C15.9 3 19 4.3 19 6 C19 7.7 15.9 9 12 9 C8.1 9 5 7.7 5 6 Z', 'M5 6 V18 C5 19.7 8.1 21 12 21 C15.9 21 19 19.7 19 18 V6', 'M5 12 C5 13.7 8.1 15 12 15 C15.9 15 19 13.7 19 12'],
    branch: ['M7 5 V19', 'M7 12 C12 12 13 8 18 8', 'M15 5 L18 8 L15 11', 'M7 12 C12 12 13 17 18 17'],
    check: ['M4 12.5 L9.5 18 L20 6.5'],
    cross: ['M6 6 L18 18', 'M18 6 L6 18'],
    clock: ['M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 Z', 'M12 7 V12 L15.5 14'],
    search: ['M10.5 4 A6.5 6.5 0 1 0 10.5 17 A6.5 6.5 0 1 0 10.5 4 Z', 'M15.5 15.5 L20 20'],
    spark: ['M12 3 L14.2 9.8 L21 12 L14.2 14.2 L12 21 L9.8 14.2 L3 12 L9.8 9.8 Z'],
    globe: ['M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 Z', 'M3 12 H21', 'M12 3 C15 6.5 15 17.5 12 21', 'M12 3 C9 6.5 9 17.5 12 21'],
    layers: ['M4 9 L12 5 L20 9 L12 13 Z', 'M4 15 L12 19 L20 15'],
  };

  function createSchematicStage(opts) {
    var o = opts || {};
    var width = typeof o.width === 'number' && o.width > 0 ? o.width : 960;
    var height = typeof o.height === 'number' && o.height > 0 ? o.height : 540;
    var wrap = el('div', 'kfp-schematic' + (o.frostedPanel ? ' is-frosted' : '') + (o.className ? ' ' + o.className : ''));
    var svg = svgEl('svg', {
      class: 'kfp-schematic-svg',
      viewBox: '0 0 ' + width + ' ' + height,
      preserveAspectRatio: 'xMidYMid meet',
    });
    wrap.appendChild(svg);

    var ezDraw = easeCurve('softLand');
    var ezPop = easeCurve('popOver');
    var updaters = [];

    function toneCls(tone) {
      if (tone === 'accent' || tone === 'muted' || tone === 'danger' || tone === 'success') return ' is-' + tone;
      return '';
    }

    function quadPoint(p0, cp, p1, u) {
      var inv = 1 - u;
      return {
        x: inv * inv * p0.x + 2 * inv * u * cp.x + u * u * p1.x,
        y: inv * inv * p0.y + 2 * inv * u * cp.y + u * u * p1.y,
      };
    }

    function computeControlPoint(from, to, bow) {
      var dx = to.x - from.x;
      var dy = to.y - from.y;
      var len = Math.hypot(dx, dy) || 1;
      var nx = -dy / len;
      var ny = dx / len;
      var midX = (from.x + to.x) * 0.5;
      var midY = (from.y + to.y) * 0.5;
      var b = typeof bow === 'number' ? bow : 0;
      return { x: midX + nx * b, y: midY + ny * b };
    }

    function addPath(cfg) {
      var c = cfg || {};
      var at = Number(c.at || 0);
      var dur = Math.max(0.08, Number(c.dur || 0.45));
      var attrs = {
        class: 'kfp-sch-path' + toneCls(c.tone),
        d: String(c.d || 'M0 0 L10 0'),
        pathLength: '1',
      };
      if (c.strokeWidth) attrs['stroke-width'] = String(c.strokeWidth);
      var pEl = svgEl('path', attrs);
      if (c.dashed) {
        pEl.setAttribute('stroke-dasharray', '0.04 0.025');
      } else {
        pEl.setAttribute('stroke-dasharray', '1');
        pEl.setAttribute('stroke-dashoffset', '1');
      }
      svg.appendChild(pEl);

      updaters.push(function (sec) {
        var u = ezDraw(clamp01((sec - at) / dur));
        if (u <= 0.002) {
          pEl.style.opacity = '0';
          if (!c.dashed) pEl.setAttribute('stroke-dashoffset', '1');
        } else {
          pEl.style.opacity = c.dashed ? u.toFixed(3) : '1';
          if (!c.dashed) pEl.setAttribute('stroke-dashoffset', (1 - u).toFixed(4));
        }
      });
      return pEl;
    }

    function addConnector(cfg) {
      var c = cfg || {};
      var from = c.from || { x: 100, y: 270 };
      var to = c.to || { x: 400, y: 270 };
      var clearance = typeof c.tipClearance === 'number' ? c.tipClearance : 14;
      var dx = to.x - from.x;
      var dy = to.y - from.y;
      var len = Math.hypot(dx, dy) || 1;
      var endPt = {
        x: to.x - (dx / len) * Math.min(clearance, len * 0.35),
        y: to.y - (dy / len) * Math.min(clearance, len * 0.35),
      };
      var cp = computeControlPoint(from, endPt, c.bow || 0);
      var d = 'M' + from.x.toFixed(1) + ' ' + from.y.toFixed(1) +
        ' Q' + cp.x.toFixed(1) + ' ' + cp.y.toFixed(1) +
        ' ' + endPt.x.toFixed(1) + ' ' + endPt.y.toFixed(1);

      var at = Number(c.at || 0);
      var dur = Math.max(0.08, Number(c.dur || 0.36));
      var connEl = svgEl('path', {
        class: 'kfp-sch-conn' + toneCls(c.tone),
        d: d,
        pathLength: '1',
      });
      if (c.dashed) {
        connEl.setAttribute('stroke-dasharray', '0.04 0.025');
      } else {
        connEl.setAttribute('stroke-dasharray', '1');
        connEl.setAttribute('stroke-dashoffset', '1');
      }
      svg.appendChild(connEl);

      var arrowEl = null;
      if (c.arrow !== false) {
        var ang = Math.atan2(endPt.y - cp.y, endPt.x - cp.x);
        var headLen = 11;
        var spread = 0.48;
        var ax1 = endPt.x - headLen * Math.cos(ang - spread);
        var ay1 = endPt.y - headLen * Math.sin(ang - spread);
        var ax2 = endPt.x - headLen * Math.cos(ang + spread);
        var ay2 = endPt.y - headLen * Math.sin(ang + spread);
        arrowEl = svgEl('path', {
          class: 'kfp-sch-arrow' + toneCls(c.tone),
          d: 'M' + ax1.toFixed(1) + ' ' + ay1.toFixed(1) +
            ' L' + endPt.x.toFixed(1) + ' ' + endPt.y.toFixed(1) +
            ' L' + ax2.toFixed(1) + ' ' + ay2.toFixed(1),
        });
        arrowEl.style.opacity = '0';
        svg.appendChild(arrowEl);
      }

      updaters.push(function (sec) {
        var u = ezDraw(clamp01((sec - at) / dur));
        if (u <= 0.002) {
          connEl.style.opacity = '0';
          if (!c.dashed) connEl.setAttribute('stroke-dashoffset', '1');
          if (arrowEl) arrowEl.style.opacity = '0';
        } else {
          connEl.style.opacity = c.dashed ? u.toFixed(3) : '1';
          if (!c.dashed) connEl.setAttribute('stroke-dashoffset', (1 - u).toFixed(4));
          if (arrowEl) {
            arrowEl.style.opacity = clamp01((u - 0.88) / 0.12).toFixed(3);
          }
        }
      });

      return { pathEl: connEl, arrowEl: arrowEl, arriveAt: at + dur };
    }

    function addNode(cfg) {
      var c = cfg || {};
      var x = Number(c.x || 0);
      var y = Number(c.y || 0);
      var shape = c.shape || 'pill';
      var r = Number(c.r || 32);
      var w = Number(c.w || (shape === 'pill' ? 164 : 148));
      var h = Number(c.h || 52);
      var at = Number(c.at || 0);
      var arriveAt = typeof c.arriveAt === 'number' ? c.arriveAt : null;

      var g = svgEl('g', {
        class: 'kfp-sch-node',
        ...(c.tone ? { 'data-tone': String(c.tone) } : {}),
      });
      var bgEl;
      if (shape === 'circle') {
        bgEl = svgEl('circle', { class: 'kfp-sch-node-bg', cx: '0', cy: '0', r: String(r) });
      } else {
        var rx = shape === 'pill' ? String(h * 0.5) : '12';
        bgEl = svgEl('rect', {
          class: 'kfp-sch-node-bg',
          x: String(-w * 0.5),
          y: String(-h * 0.5),
          width: String(w),
          height: String(h),
          rx: rx,
        });
      }
      g.appendChild(bgEl);

      if (c.label) {
        var lbl = svgEl('text', { class: 'kfp-sch-node-label', x: '0', y: '0' });
        lbl.textContent = String(c.label);
        g.appendChild(lbl);
      }
      if (c.sublabel) {
        var subY = shape === 'circle' ? r + 24 : h * 0.5 + 24;
        var sub = svgEl('text', { class: 'kfp-sch-node-sub', x: '0', y: String(subY) });
        sub.textContent = String(c.sublabel);
        g.appendChild(sub);
      }
      svg.appendChild(g);

      updaters.push(function (sec) {
        var popP = ezPop(clamp01((sec - at) / 0.30));
        var isLit = arriveAt !== null && sec >= arriveAt;
        g.classList.toggle('is-lit', isLit);
        var litKick = isLit ? Math.sin(clamp01((sec - arriveAt) / 0.24) * Math.PI) * 0.08 : 0;
        var sc = popP <= 0.002 ? 0.65 : (0.72 + 0.28 * popP + litKick);
        g.style.opacity = clamp01(popP * 1.4).toFixed(3);
        g.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') scale(' + sc.toFixed(4) + ')');
      });

      return g;
    }

    function addIcon(cfg) {
      var c = cfg || {};
      var paths = SCHEMATIC_ICON_PATHS[c.name] || SCHEMATIC_ICON_PATHS.doc;
      var size = Number(c.size || 56);
      var x = Number(c.x || 0);
      var y = Number(c.y || 0);
      var at = Number(c.at || 0);
      var dur = Math.max(0.12, Number(c.dur || 0.42));
      var scale = size / 24;

      var g = svgEl('g', {
        class: 'kfp-sch-icon' + toneCls(c.tone),
        transform: 'translate(' + (x - size * 0.5).toFixed(1) + ',' + (y - size * 0.5).toFixed(1) + ') scale(' + scale.toFixed(3) + ')',
      });

      var els = paths.map(function (d) {
        var p = svgEl('path', {
          class: 'kfp-sch-icon-stroke',
          d: d,
          pathLength: '1',
          'stroke-dasharray': '1',
          'stroke-dashoffset': '1',
        });
        g.appendChild(p);
        return p;
      });
      svg.appendChild(g);

      updaters.push(function (sec) {
        var totalP = clamp01((sec - at) / dur);
        g.style.opacity = totalP <= 0.002 ? '0' : '1';
        var n = els.length;
        for (var i = 0; i < n; i += 1) {
          var segStart = (i / n) * 0.55;
          var segSpan = 1 - segStart;
          var u = ezDraw(clamp01((totalP - segStart) / Math.max(0.1, segSpan)));
          els[i].setAttribute('stroke-dashoffset', (1 - u).toFixed(4));
        }
      });

      return g;
    }

    function addTraveller(cfg) {
      var c = cfg || {};
      var from = c.from || { x: 100, y: 270 };
      var to = c.to || { x: 400, y: 270 };
      var cp = computeControlPoint(from, to, c.bow || 0);
      var at = Number(c.at || 0);
      var dur = Math.max(0.1, Number(c.dur || 0.45));
      var r = Number(c.r || 6);
      var dot = svgEl('circle', { class: 'kfp-sch-traveller', cx: String(from.x), cy: String(from.y), r: String(r) });
      dot.style.opacity = '0';
      svg.appendChild(dot);

      updaters.push(function (sec) {
        var raw = (sec - at) / dur;
        if (raw <= 0 || raw >= 1) {
          dot.style.opacity = '0';
          return;
        }
        var u = ezDraw(raw);
        var pt = quadPoint(from, cp, to, u);
        dot.setAttribute('cx', pt.x.toFixed(2));
        dot.setAttribute('cy', pt.y.toFixed(2));
        var fade = Math.min(clamp01(raw / 0.12), clamp01((1 - raw) / 0.12));
        dot.style.opacity = fade.toFixed(3);
      });

      return dot;
    }

    function update(localSec) {
      var sec = Number(localSec || 0);
      for (var i = 0; i < updaters.length; i += 1) {
        updaters[i](sec);
      }
    }

    return {
      el: wrap,
      svgEl: svg,
      iconNames: Object.keys(SCHEMATIC_ICON_PATHS),
      addPath: addPath,
      addConnector: addConnector,
      addNode: addNode,
      addIcon: addIcon,
      addTraveller: addTraveller,
      update: update,
    };
  }

  /* =====================================================================
     v1.4 Director-Level Primitives
     1) createInfiniteCanvas (2.5D spatial camera pan-zoom map)
     2) createKineticTypo (frameless kinetic typography engine)
     3) createPaperCutout (tactile paper cutout + highlighter + optional low-fps quantize)
     4) createDataAxisCollapse (dynamic Y-axis collapse data morph chart)
     ===================================================================== */

  function createInfiniteCanvas(opts) {
    var cfg = opts || {};
    var worldW = Number(cfg.width || 1920);
    var worldH = Number(cfg.height || 1080);
    var nodes = Array.isArray(cfg.nodes) ? cfg.nodes : [];
    var paths = Array.isArray(cfg.paths) ? cfg.paths : [];
    var keyframes = Array.isArray(cfg.keyframes) && cfg.keyframes.length
      ? cfg.keyframes.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); })
      : [{ at: 0, x: worldW * 0.5, y: worldH * 0.5, scale: 1, rotateDeg: 0 }];

    var stage = el('div', 'kfp-inf-stage');
    var world = el('div', 'kfp-inf-world');
    world.style.width = worldW + 'px';
    world.style.height = worldH + 'px';

    var svg = svgEl('svg', { class: 'kfp-inf-svg', viewBox: '0 0 ' + worldW + ' ' + worldH });
    var pathEntries = paths.map(function (p) {
      var attrs = { class: 'kfp-inf-path', d: p.d || '', pathLength: '100', 'stroke-dasharray': '100', 'stroke-dashoffset': '100' };
      var pe = svgEl('path', attrs);
      svg.appendChild(pe);
      return {
        el: pe,
        startAt: Number(p.startAt || 0),
        dur: Math.max(0.1, Number(p.dur || 0.55)),
      };
    });
    world.appendChild(svg);

    var nodeEls = nodes.map(function (n) {
      var box = el('div', 'kfp-inf-node');
      box.style.left = Number(n.x || 0) + 'px';
      box.style.top = Number(n.y || 0) + 'px';
      if (n.w) box.style.width = Number(n.w) + 'px';
      if (n.tag) box.appendChild(el('div', 'kfp-inf-node-tag', n.tag));
      if (n.title) box.appendChild(el('div', 'kfp-inf-node-title', n.title));
      if (n.subtitle) box.appendChild(el('div', 'kfp-inf-node-sub', n.subtitle));
      if (n.imageSrc) {
        var img = el('img', 'kfp-inf-node-img');
        img.src = n.imageSrc;
        img.alt = '';
        box.appendChild(img);
      }
      world.appendChild(box);
      return { el: box, x: Number(n.x || 0), y: Number(n.y || 0), focusAt: n.focusAt };
    });

    stage.appendChild(world);

    var easeCam = easeCurve('cameraInOut');
    var easePath = easeCurve('softLand');

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      var cur = keyframes[0];
      var next = keyframes[0];
      for (var i = 0; i < keyframes.length; i += 1) {
        if (sec >= (keyframes[i].at || 0)) {
          cur = keyframes[i];
          next = keyframes[Math.min(keyframes.length - 1, i + 1)];
        }
      }
      var p = 0;
      if (next !== cur) {
        var span = Math.max(0.05, (next.at || 0) - (cur.at || 0));
        p = easeCam(clamp01((sec - (cur.at || 0)) / span));
      }
      var cx = lerp(Number(cur.x || worldW * 0.5), Number(next.x || worldW * 0.5), p);
      var cy = lerp(Number(cur.y || worldH * 0.5), Number(next.y || worldH * 0.5), p);
      var sc = lerp(Number(cur.scale || 1), Number(next.scale || 1), p);
      var rot = lerp(Number(cur.rotateDeg || 0), Number(next.rotateDeg || 0), p);

      var tx = worldW * 0.5 - cx * sc;
      var ty = worldH * 0.5 - cy * sc;
      world.style.transform =
        'translate(' + tx.toFixed(2) + 'px, ' + ty.toFixed(2) + 'px) rotate(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';

      for (var j = 0; j < pathEntries.length; j += 1) {
        var pe = pathEntries[j];
        var pp = easePath(clamp01((sec - pe.startAt) / pe.dur));
        pe.el.setAttribute('stroke-dashoffset', (100 * (1 - pp)).toFixed(2));
      }

      var closestIdx = -1;
      var bestDist = Infinity;
      for (var k = 0; k < nodeEls.length; k += 1) {
        var d = Math.hypot(nodeEls[k].x - cx, nodeEls[k].y - cy);
        if (d < bestDist) {
          bestDist = d;
          closestIdx = k;
        }
      }
      for (var m = 0; m < nodeEls.length; m += 1) {
        nodeEls[m].el.classList.toggle('is-focused', m === closestIdx && sc > 1.05);
      }
    }

    update(0);
    return { el: stage, worldEl: world, svgEl: svg, nodeEls: nodeEls, update: update };
  }

  function createKineticTypo(opts) {
    var cfg = opts || {};
    var beats = Array.isArray(cfg.beats) ? cfg.beats : [];
    var stage = el('div', 'kfp-kt-stage');
    var easeSnap = easeCurve('snapSettle');

    var beatEntries = beats.map(function (b, idx) {
      var nextAt = idx + 1 < beats.length ? Number(beats[idx + 1].at || 0) : Infinity;
      var row = el('div', 'kfp-kt-beat');
      var emBg = null;

      if (b.strikeText) {
        row.appendChild(el('span', 'kfp-kt-strike', b.strikeText));
      }
      if (b.text) {
        row.appendChild(el('span', 'kfp-kt-text', b.text));
      }
      if (b.emphasis) {
        var emWrap = el('span', 'kfp-kt-em');
        emBg = el('span', 'kfp-kt-em-bg');
        emWrap.appendChild(emBg);
        emWrap.appendChild(document.createTextNode(b.emphasis));
        row.appendChild(emWrap);
      }
      stage.appendChild(row);
      return {
        el: row,
        emBg: emBg,
        at: Number(b.at || 0),
        endAt: b.endAt !== undefined ? Number(b.endAt) : nextAt,
        mode: b.mode || 'slam',
      };
    });

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      for (var i = 0; i < beatEntries.length; i += 1) {
        var be = beatEntries[i];
        var active = sec >= be.at && sec < be.endAt;
        if (!active) {
          be.el.style.opacity = '0';
          be.el.style.transform = 'scale(0.92)';
          if (be.emBg) be.emBg.style.transform = 'scaleX(0)';
          continue;
        }
        var lt = sec - be.at;
        var p = easeSnap(clamp01(lt / 0.24));
        var sc = be.mode === 'zoom-fill'
          ? lerp(0.86, 1.22, clamp01(lt / 0.65))
          : lerp(1.16, 1.0, p);
        var ty = be.mode === 'slam' ? lerp(18, 0, p) : 0;
        be.el.style.opacity = clamp01(p * 1.4).toFixed(3);
        be.el.style.transform = 'translateY(' + ty.toFixed(2) + 'px) scale(' + sc.toFixed(4) + ')';
        if (be.emBg) {
          var hp = easeSnap(clamp01((lt - 0.08) / 0.28));
          be.emBg.style.transform = 'scaleX(' + hp.toFixed(4) + ')';
        }
      }
    }

    update(0);
    return { el: stage, beatEls: beatEntries.map(function (b) { return b.el; }), update: update };
  }

  function createPaperCutout(opts) {
    var cfg = opts || {};
    var wrap = el('div', 'kfp-cutout-wrap');
    var card = el('div', 'kfp-cutout-card');
    if (cfg.tape !== false) {
      card.appendChild(el('div', 'kfp-cutout-tape'));
    }
    if (cfg.header) {
      card.appendChild(el('div', 'kfp-cutout-header', cfg.header));
    }

    var body = el('p', 'kfp-cutout-body');
    var segments = Array.isArray(cfg.segments) ? cfg.segments : [];
    var markEntries = [];
    for (var i = 0; i < segments.length; i += 1) {
      var seg = segments[i];
      if (!seg) continue;
      if (typeof seg.highlightAt === 'number' && isFinite(seg.highlightAt)) {
        var mark = el('span', seg.tone === 'accent' ? 'kfp-cutout-mark is-accent' : 'kfp-cutout-mark');
        var bg = el('span', 'kfp-cutout-mark-bg');
        mark.appendChild(bg);
        mark.appendChild(document.createTextNode(seg.text || ''));
        body.appendChild(mark);
        markEntries.push({
          bg: bg,
          at: seg.highlightAt,
          dur: Math.max(0.1, Number(seg.highlightDur || 0.45)),
        });
      } else {
        body.appendChild(document.createTextNode(seg.text || ''));
      }
    }
    card.appendChild(body);
    wrap.appendChild(card);

    var tiltDeg = typeof cfg.tiltDeg === 'number' ? cfg.tiltDeg : -1.6;
    var quantizeFps = typeof cfg.quantizeFps === 'number' && cfg.quantizeFps > 0 ? cfg.quantizeFps : 0;
    var easeIn = easeCurve('snapSettle');

    function update(localSec) {
      var rawSec = Math.max(0, Number(localSec || 0));
      var sec = quantizeFps > 0 ? Math.floor(rawSec * quantizeFps) / quantizeFps : rawSec;
      var inP = easeIn(clamp01(sec / 0.38));
      card.style.opacity = clamp01(inP * 1.4).toFixed(3);
      card.style.transform =
        'translateY(' + lerp(22, 0, inP).toFixed(2) + 'px) rotate(' + lerp(tiltDeg - 2.4, tiltDeg, inP).toFixed(2) + 'deg) scale(' + lerp(0.95, 1, inP).toFixed(4) + ')';

      for (var j = 0; j < markEntries.length; j += 1) {
        var me = markEntries[j];
        var mp = easeIn(clamp01((sec - me.at) / me.dur));
        me.bg.style.transform = 'scaleX(' + mp.toFixed(4) + ')';
      }
    }

    update(0);
    return {
      el: wrap,
      cardEl: card,
      markEls: markEntries.map(function (m) { return m.bg; }),
      update: update,
    };
  }

  function createDataAxisCollapse(opts) {
    var cfg = opts || {};
    var items = Array.isArray(cfg.items) ? cfg.items : [];
    var revealIdx = typeof cfg.revealIndex === 'number' ? cfg.revealIndex : Math.max(0, items.length - 1);
    var revealAt = typeof cfg.revealAt === 'number' ? cfg.revealAt : 1.3;
    var revealDur = Math.max(0.15, Number(cfg.revealDur || 0.72));
    var introDur = Math.max(0.15, Number(cfg.introDur || 0.6));

    var wrap = el('div', 'kfp-axis-wrap');
    var head = el('div', 'kfp-axis-head');
    head.appendChild(el('div', 'kfp-axis-title', cfg.title || '数据量级对比'));
    var scaleLbl = el('div', 'kfp-axis-scale', '');
    head.appendChild(scaleLbl);
    wrap.appendChild(head);

    var plot = el('div', 'kfp-axis-plot');
    var labels = el('div', 'kfp-axis-labels');

    var maxBefore = 1;
    var maxAfter = 1;
    for (var i = 0; i < items.length; i += 1) {
      var val = Math.max(0, Number(items[i].value || 0));
      if (val > maxAfter) maxAfter = val;
      if (i !== revealIdx && val > maxBefore) maxBefore = val;
    }

    var cols = items.map(function (item, idx) {
      var isHero = idx === revealIdx || Boolean(item.highlight);
      var col = el('div', isHero ? 'kfp-axis-col is-hero' : 'kfp-axis-col');
      var valEl = el('span', 'kfp-axis-val', '0');
      var barEl = el('div', 'kfp-axis-bar');
      col.appendChild(valEl);
      col.appendChild(barEl);
      plot.appendChild(col);

      var lbl = el('div', isHero ? 'kfp-axis-lbl is-hero' : 'kfp-axis-lbl', item.label || '');
      labels.appendChild(lbl);
      return {
        valEl: valEl,
        barEl: barEl,
        value: Math.max(0, Number(item.value || 0)),
        unit: item.unit || '',
        isReveal: idx === revealIdx,
      };
    });

    wrap.appendChild(plot);
    wrap.appendChild(labels);

    var easeBar = easeCurve('snapSettle');
    var easeCollapse = easeCurve('cameraInOut');

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      var introP = easeBar(clamp01(sec / introDur));
      var revP = easeCollapse(clamp01((sec - revealAt) / revealDur));
      var axisMax = lerp(maxBefore * 1.15, maxAfter * 1.12, revP);
      scaleLbl.textContent = 'Y-MAX: ' + Math.round(axisMax) + (cols[revealIdx] ? cols[revealIdx].unit : '');

      for (var j = 0; j < cols.length; j += 1) {
        var c = cols[j];
        var growth = c.isReveal ? revP : introP;
        var shownVal = c.value * growth;
        var hPct = axisMax > 0 ? clamp((shownVal / axisMax) * 86, growth > 0.02 ? 3 : 0, 88) : 0;
        c.barEl.style.height = hPct.toFixed(2) + '%';
        c.barEl.style.opacity = growth > 0.01 ? '1' : '0';
        c.valEl.style.opacity = growth > 0.05 ? '1' : '0';
        c.valEl.textContent = Math.round(shownVal) + c.unit;
      }
    }

    update(0);
    return {
      el: wrap,
      barEls: cols.map(function (c) { return c.barEl; }),
      valueEls: cols.map(function (c) { return c.valEl; }),
      axisLabelEl: scaleLbl,
      update: update,
    };
  }

  // =========================================================================
  // v1.5 Shared Prop Geometry (single source of truth for both media-frame & KFPrimitives)
  // =========================================================================
  var SHARED_PROPS = {
    cursorViewBox: '-3 -3 32 40',
    cursorArrowPath: 'M0 0 L0 29 L7.5 22.5 L12.5 33.5 L17.5 31.3 L12.6 20.6 L22.5 20.6 Z',
    cursorHandPath:
      'M9 2 C9 0.4 11.8 0.4 11.8 2 L11.8 14 L13.4 12.6 C14.6 11.7 16.4 12.2 16.4 13.7 L16.4 15.2 L17.9 14.1 C19.1 13.3 20.8 14 20.8 15.5 L20.8 17 L22.2 16.2 C23.5 15.6 25 16.5 25 18.2 L25 23.6 C25 29.2 21.3 33.2 15.8 33.2 L13.2 33.2 C9.4 33.2 6.8 31 5.1 27.6 L1.5 21.1 C0.7 19.6 1.5 17.8 3.2 17.5 C4.5 17.3 5.7 17.9 6.6 19.1 L9 22.2 Z',
    defaultCursorSizePx: 46,
  };

  /**
   * Deterministically drives a persistent multi-segment scene across `sceneCues[]`
   * compiled from `sceneId` + `mode: 'continue'` storyboard segments.
   * Smoothly interpolates `camera: { x, y, scale }` and fires `onCue` deterministically on seek.
   */
  function bindSceneCues(opts) {
    var o = opts || {};
    var cues = Array.isArray(o.sceneCues) ? o.sceneCues.slice().sort(function (a, b) {
      return Number(a.atSec || 0) - Number(b.atSec || 0);
    }) : [];
    var tl = o.tl;
    var at = Number(o.at || 0);
    var dur = Math.max(0.2, Number(o.dur || 4));
    var transitionDur = Math.max(0.15, Number(o.transitionDur || 0.55));
    var onCue = typeof o.onCue === 'function' ? o.onCue : null;
    var onCamera = typeof o.onCamera === 'function' ? o.onCamera : null;
    var camEase = easeCurve('cameraInOut');

    function cameraOf(cue) {
      var c = (cue && cue.camera) || {};
      return {
        x: typeof c.x === 'number' && isFinite(c.x) ? c.x : 50,
        y: typeof c.y === 'number' && isFinite(c.y) ? c.y : 50,
        scale: typeof c.scale === 'number' && isFinite(c.scale) ? c.scale : 1,
      };
    }

    function evaluateAt(absSec) {
      if (!cues.length) return null;
      var idx = 0;
      for (var i = 0; i < cues.length; i += 1) {
        if (absSec >= Number(cues[i].atSec || 0)) idx = i;
      }
      var cur = cues[idx];
      var prev = idx > 0 ? cues[idx - 1] : cur;
      var curAt = Number(cur.atSec || 0);
      var nextAt = idx + 1 < cues.length ? Number(cues[idx + 1].atSec || (at + dur)) : at + dur;
      var segSpan = Math.max(0.05, nextAt - curAt);
      var localSec = Math.max(0, absSec - curAt);
      var blend = idx === 0 ? 1 : camEase(clamp01(localSec / transitionDur));
      var c0 = cameraOf(prev);
      var c1 = cameraOf(cur);
      var cam = {
        x: lerp(c0.x, c1.x, blend),
        y: lerp(c0.y, c1.y, blend),
        scale: lerp(c0.scale, c1.scale, blend),
      };
      var payload = {
        index: idx,
        cue: cur,
        prevCue: prev,
        localSec: localSec,
        localProgress: clamp01(localSec / segSpan),
        transitionProgress: blend,
        camera: cam,
      };
      if (onCue) onCue(payload);
      if (onCamera) onCamera(cam, payload);
      return payload;
    }

    if (tl && typeof tl.fromTo === 'function' && cues.length > 0) {
      var clock = { t: at };
      tl.fromTo(
        clock,
        { t: at },
        {
          t: at + dur,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            evaluateAt(clock.t);
          },
        },
        at
      );
      evaluateAt(at);
    }

    return {
      cues: cues,
      evaluateAt: evaluateAt,
    };
  }

  var KFPrimitives = {
    version: '1.5.0',
    license: 'MIT',
    sharedProps: SHARED_PROPS,
    bindSceneCues: bindSceneCues,
    createCursor: createCursor,
    createPhoneShell: createPhoneShell,
    createWindowShell: createWindowShell,
    createStamp: createStamp,
    createStrikeLine: createStrikeLine,
    createEditorialOverlay: createEditorialOverlay,
    createCurvedArrow: createCurvedArrow,
    createStickyTag: createStickyTag,
    createSpotlightCutout: createSpotlightCutout,
    createIsometricSlab: createIsometricSlab,
    createEvidencePop: createEvidencePop,
    createSpatialHub: createSpatialHub,
    createCleanHeading: createCleanHeading,
    createSharedBaseline: createSharedBaseline,
    createFormRecordSim: createFormRecordSim,
    createLiveChatSync: createLiveChatSync,
    createFlipCalendar: createFlipCalendar,
    createGhostWatermark: createGhostWatermark,
    createCommentCta: createCommentCta,
    createSchematicStage: createSchematicStage,
    createInfiniteCanvas: createInfiniteCanvas,
    createKineticTypo: createKineticTypo,
    createPaperCutout: createPaperCutout,
    createDataAxisCollapse: createDataAxisCollapse,
    // Legacy metaphor SVG helpers (retained for backwards compatibility with older custom components)
    createRobotSvg: createRobotSvg,
    createCloudSvg: createCloudSvg,
    /** @deprecated Legacy episode metaphor icon */
    createHurdleSvg: createHurdleSvg,
    /** @deprecated Legacy episode metaphor icon */
    createBrickWallSvg: createBrickWallSvg,
    /** @deprecated Legacy episode metaphor icon */
    createBatterySvg: createBatterySvg,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = KFPrimitives;
  }
  if (root) {
    root.KFPrimitives = KFPrimitives;
  }
})(typeof window !== 'undefined' ? window : globalThis);
