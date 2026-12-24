/**
 * KFPrimitives — 03-editorial: Frameless editorial overlays, anti-AI tactile craft, kinetic typo & paper cutout (MIT).
 */
(function (root) {
  'use strict';
  var P = (root && root.KFPrimitives) || (typeof module !== 'undefined' && module.exports) || {};
  var h = P._h;
  var clamp01 = h.clamp01, clamp = h.clamp, lerp = h.lerp, easeCurve = h.easeCurve, el = h.el, svgEl = h.svgEl, appendAccentSpan = h.appendAccentSpan;
  var createStamp = P.createStamp, createStrikeLine = P.createStrikeLine;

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

  function createKineticTypo(opts) {
    var cfg = opts || {};
    var beats = Array.isArray(cfg.beats) ? cfg.beats : [];
    var stage = el('div', 'kfp-kt-stage');
    var easeSnap = easeCurve('snapSettle');

    var beatEntries = beats.map(function (b, idx) {
      var nextAt = idx + 1 < beats.length ? Number(beats[idx + 1].at || 0) : Infinity;
      var row = el('div', 'kfp-kt-beat');
      var emBg = null;
      var leadWordEl = null;
      var restWordEls = [];
      var subEl = null;

      if (b.mode === 'lead-zoom') {
        var lwWrap = el('div', 'kfp-kt-lead-wrap');
        var lwRow = el('div', 'kfp-kt-lead-row');
        leadWordEl = el('span', 'kfp-kt-lead-word', String(b.leadWord || b.text || ''));
        lwRow.appendChild(leadWordEl);
        var restList = Array.isArray(b.words) ? b.words : (b.text && b.leadWord ? [b.text] : []);
        restList.forEach(function (w) {
          var wEl = el('span', 'kfp-kt-lead-rest', String(w));
          lwRow.appendChild(wEl);
          restWordEls.push(wEl);
        });
        if (b.conclusion || b.emphasis) {
          var cEl = el('span', 'kfp-kt-lead-rest is-conclusion', String(b.conclusion || b.emphasis));
          lwRow.appendChild(cEl);
          restWordEls.push(cEl);
        }
        lwWrap.appendChild(lwRow);
        if (b.subtitle) {
          subEl = el('div', 'kfp-kt-lead-sub', String(b.subtitle));
          lwWrap.appendChild(subEl);
        }
        row.appendChild(lwWrap);
      } else {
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
      }
      stage.appendChild(row);
      return {
        el: row,
        emBg: emBg,
        leadWordEl: leadWordEl,
        restWordEls: restWordEls,
        subEl: subEl,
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
        if (be.mode === 'lead-zoom' && be.leadWordEl) {
          var inP = easeSnap(clamp01(lt / 0.24));
          var shrinkP = easeCurve('cameraInOut')(clamp01((lt - 0.36) / 0.44));
          var lwSc = lerp(2.05, 1.0, shrinkP);
          var lwX = lerp(90, 0, shrinkP);
          be.el.style.opacity = clamp01(inP * 1.5).toFixed(3);
          be.el.style.transform = 'translateY(' + lerp(0, -10, shrinkP).toFixed(2) + 'px)';
          be.leadWordEl.style.transform = 'translateX(' + lwX.toFixed(1) + 'px) scale(' + lwSc.toFixed(4) + ')';
          for (var wi = 0; wi < be.restWordEls.length; wi += 1) {
            var wp = easeSnap(clamp01((lt - (0.50 + wi * 0.12)) / 0.28));
            be.restWordEls[wi].style.opacity = clamp01(wp * 1.6).toFixed(3);
            be.restWordEls[wi].style.transform = 'translateX(' + lerp(28, 0, wp).toFixed(2) + 'px)';
          }
          if (be.subEl) {
            var subP = easeSnap(clamp01((lt - 0.86) / 0.30));
            be.subEl.style.opacity = subP.toFixed(3);
            be.subEl.style.transform = 'translateY(' + lerp(12, 0, subP).toFixed(2) + 'px)';
          }
          continue;
        }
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

  P.createEditorialOverlay = createEditorialOverlay;
  P.createCurvedArrow = createCurvedArrow;
  P.createStickyTag = createStickyTag;
  P.createSpotlightCutout = createSpotlightCutout;
  P.createIsometricSlab = createIsometricSlab;
  P.createEvidencePop = createEvidencePop;
  P.createSpatialHub = createSpatialHub;
  P.createCleanHeading = createCleanHeading;
  P.createFlipCalendar = createFlipCalendar;
  P.createGhostWatermark = createGhostWatermark;
  P.createCommentCta = createCommentCta;
  P.createKineticTypo = createKineticTypo;
  P.createPaperCutout = createPaperCutout;
})(typeof window !== 'undefined' ? window : globalThis);
