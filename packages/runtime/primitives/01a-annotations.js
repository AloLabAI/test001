/**
 * KFPrimitives — 01a-annotations: Stage-level curved arrows & tactile sticky tags (MIT).
 * Split directly after 01-core so annotation-only episodes bundle ~27 KB instead of 224 KB,
 * while full custom episodes concatenate the entire primitives directory seamlessly.
 */
(function (root) {
  'use strict';

  var P = root && root.KFPrimitives;
  if (!P || !P._h) return;

  var h = P._h;
  var clamp01 = h.clamp01;
  var lerp = h.lerp;
  var easeCurve = h.easeCurve;
  var el = h.el;
  var svgEl = h.svgEl;
  var createStrikeLine = P.createStrikeLine;

  /**
   * Natural Single-Arc Curved Organic Arrow (replaces robotic straight arrows)
   * opts: { from: {x, y}, to: {x, y}, bend?: number, tone?, strokeWidth?, headSize?, viewBox?: [w, h] }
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
      d:
        'M ' +
        sx.toFixed(1) +
        ' ' +
        sy.toFixed(1) +
        ' Q ' +
        mx.toFixed(1) +
        ' ' +
        my.toFixed(1) +
        ' ' +
        tx.toFixed(1) +
        ' ' +
        ty.toFixed(1),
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
      d:
        'M ' +
        h1x.toFixed(1) +
        ' ' +
        h1y.toFixed(1) +
        ' L ' +
        tx.toFixed(1) +
        ' ' +
        ty.toFixed(1) +
        ' L ' +
        h2x.toFixed(1) +
        ' ' +
        h2y.toFixed(1),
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
   * Tactile Tilted Paper Sticky Tag (with optional hand-drawn strike-through)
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
        node.style.transform =
          'translateY(14px) rotate(' + (tiltDeg - 3).toFixed(2) + 'deg) scale(0.86)';
      } else {
        var e = ezPop(p);
        node.style.opacity = clamp01(p * 2.2).toFixed(3);
        node.style.transform =
          'translateY(' +
          lerp(14, 0, clamp01(e)).toFixed(2) +
          'px) ' +
          'rotate(' +
          lerp(tiltDeg - 3, tiltDeg, clamp01(p * 1.4)).toFixed(2) +
          'deg) ' +
          'scale(' +
          lerp(0.86, 1, e).toFixed(4) +
          ')';
      }
      if (strikeCtrl) {
        strikeCtrl.update(clamp01(Number(strikeP) || 0));
      }
    }
    update(0, 0);

    return { el: node, textEl: textEl, strikeCtrl: strikeCtrl, update: update };
  }

  P.createCurvedArrow = createCurvedArrow;
  P.createStickyTag = createStickyTag;
})(typeof window !== 'undefined' ? window : globalThis);
