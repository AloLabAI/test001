/**
 * KFPrimitives — 02-metaphors: Legacy geometric SVG metaphors (robot, hurdle, brick wall, battery) (MIT).
 */
(function (root) {
  'use strict';
  var P = (root && root.KFPrimitives) || (typeof module !== 'undefined' && module.exports) || {};
  var h = P._h;
  var clamp01 = h.clamp01, clamp = h.clamp, lerp = h.lerp, el = h.el, svgEl = h.svgEl, toneVar = h.toneVar, onToneVar = h.onToneVar;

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

  P.createRobotSvg = createRobotSvg;
  /** @deprecated Legacy episode metaphor icon */
  P.createHurdleSvg = createHurdleSvg;
  /** @deprecated Legacy episode metaphor icon */
  P.createBrickWallSvg = createBrickWallSvg;
  /** @deprecated Legacy episode metaphor icon */
  P.createBatterySvg = createBatterySvg;
})(typeof window !== 'undefined' ? window : globalThis);
