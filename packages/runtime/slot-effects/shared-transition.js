/**
 * Shared-element match-cut transition engine for B-roll slots.
 * Supports: `zoom-into-target`, `flip-to-next`, `swap`, `demote-backdrop`,
 * `extract-box`, `expand-from`, `absorb` (incl. `keepSource: true`), and `dock`.
 *
 * Standalone static JS file syntax-checked by `cli/tools/validate-project.mjs`.
 */
function attachSharedTransition(ctx, st, isEnterPhase) {
  var tl = ctx.tl;
  var slot = ctx.slot;
  var clip = ctx.clip;
  var STAGE_DATA = ctx.STAGE_DATA;
  var clipStart = ctx.clipStart;
  var effectiveEnd = ctx.effectiveEnd;
  var endsAtStageEnd = ctx.endsAtStageEnd;
  var enterEffect = ctx.enterEffect;
  var sharedIn = ctx.sharedIn;
  var sharedOut = ctx.sharedOut;
  var carouselBlur = ctx.carouselBlur;

  var mode = st.mode || 'dock';
  var isEnter = isEnterPhase === true || mode === 'expand-from' || st.role === 'enter';
  var stageW = STAGE_DATA.width || 1920;
  var stageH = STAGE_DATA.height || 1080;
  var x0 = (clip.rect.x / 100) * stageW;
  var y0 = (clip.rect.y / 100) * stageH;
  var w0 = Math.max(1, (clip.rect.w / 100) * stageW);
  var h0 = Math.max(1, (clip.rect.h / 100) * stageH);
  var refRect =
    (mode === 'expand-from' && st.originRect) ||
    st.targetRect || {
      x: clip.rect.x + clip.rect.w * 0.26,
      y: clip.rect.y + clip.rect.h * 0.26,
      w: clip.rect.w * 0.48,
      h: clip.rect.h * 0.48,
    };
  var x1 = (refRect.x / 100) * stageW;
  var y1 = (refRect.y / 100) * stageH;
  var w1 = Math.max(1, (refRect.w / 100) * stageW);
  var h1 = Math.max(1, (refRect.h / 100) * stageH);
  var durSt = Math.max(0.2, st.durSec || 0.48);
  var radMax = typeof st.borderRadiusPx === 'number' ? st.borderRadiusPx : 16;
  var tiltMax = typeof st.tiltDeg === 'number' ? st.tiltDeg : mode === 'absorb' ? 6 : 0;
  var partnerRect = st.partnerRect || null;
  var px0 = partnerRect ? (partnerRect.x / 100) * stageW : x0;
  var py0 = partnerRect ? (partnerRect.y / 100) * stageH : y0;
  var pw0 = partnerRect ? Math.max(1, (partnerRect.w / 100) * stageW) : w0;
  var ph0 = partnerRect ? Math.max(1, (partnerRect.h / 100) * stageH) : h0;
  var flyClone = null;
  var stClock = { p: 0 };
  var dirty = false;
  var hasDomEnterTransform =
    !sharedIn &&
    (enterEffect === 'push-from-left' ||
      enterEffect === 'push-from-right' ||
      enterEffect === 'carousel-left' ||
      enterEffect === 'carousel-right' ||
      enterEffect === 'carousel-up' ||
      enterEffect === 'carousel-down' ||
      enterEffect === 'drop-from-top' ||
      enterEffect === 'slide-left-in' ||
      enterEffect === 'slide-right-in' ||
      enterEffect === 'zoom-through' ||
      enterEffect === 'rack-focus' ||
      enterEffect === 'pullback-cool');

  function clearSharedStyles(keepDomTransform) {
    if (flyClone) {
      flyClone.style.opacity = '0';
      flyClone.style.display = 'none';
    }
    if (!dirty) return;
    slot.style.transformOrigin = '';
    if (!keepDomTransform) {
      slot.style.transform = '';
    }
    slot.style.borderRadius = '';
    slot.style.boxShadow = '';
    slot.style.filter = '';
    slot.style.zIndex = '';
    if (carouselBlur) carouselBlur.setBlur(0, 0, slot);
    dirty = false;
  }

  function applyShared(rawP) {
    var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
    var curT = typeof tl.time === 'function' ? tl.time() : isEnter ? clipStart + p * durSt : clip.endSec + p * durSt;
    var outsideClip = curT < clipStart - 0.001 || (!endsAtStageEnd && curT >= effectiveEnd - 0.0005);

    if (outsideClip) {
      clearSharedStyles(false);
      return;
    }

    if (isEnter) {
      // If this clip also has an outgoing sharedTransition and playhead reached exit phase, yield to sharedOut
      if (sharedOut && curT >= clip.endSec - 0.001) {
        return;
      }
      if (p >= 0.999) {
        clearSharedStyles(false);
        return;
      }
    } else {
      // Outgoing phase only owns slot from clip.endSec onwards
      if (curT < clip.endSec - 0.001 || p <= 0.001) {
        var protectEnter =
          (sharedIn && curT < clipStart + Math.max(0.2, sharedIn.durSec || 0.48) + 0.01) ||
          (hasDomEnterTransform && curT < clipStart + 0.85);
        var wasDirty = dirty;
        clearSharedStyles(protectEnter);
        if (wasDirty && !protectEnter && curT >= clipStart - 0.001) {
          slot.style.opacity = '1';
        }
        return;
      }
    }

    var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    dirty = true;

    if (mode === 'zoom-into-target') {
      var tcx = x1 + w1 * 0.5;
      var tcy = y1 + h1 * 0.5;
      if (isEnter) {
        if (p < 0.34) {
          slot.style.opacity = '0';
          slot.style.transform = '';
          slot.style.zIndex = '27';
          return;
        }
        var zu = (p - 0.34) / 0.66;
        if (zu > 1) zu = 1;
        var ze = 1 - Math.pow(1 - zu, 4);
        var inSc = 0.8 + 0.2 * ze;
        var inDx = (tcx - stageW * 0.5) * 0.12 * (1 - ze);
        var inDy = (tcy - stageH * 0.5) * 0.12 * (1 - ze);
        var inOp = Math.min(1, zu / 0.35);
        slot.style.transformOrigin = '50% 50%';
        slot.style.transform =
          'translate(' + inDx.toFixed(2) + 'px, ' + inDy.toFixed(2) + 'px) scale(' + inSc.toFixed(4) + ')';
        slot.style.opacity = inOp.toFixed(3);
        slot.style.zIndex = '29';
        return;
      }
      var oxPct = ((tcx - x0) / w0) * 100;
      var oyPct = ((tcy - y0) / h0) * 100;
      if (oxPct < -25) oxPct = -25;
      if (oxPct > 125) oxPct = 125;
      if (oyPct < -25) oyPct = -25;
      if (oyPct > 125) oyPct = 125;
      var autoZoom = Math.max(w0 / w1, h0 / h1) * 1.15;
      if (autoZoom < 2.2) autoZoom = 2.2;
      if (autoZoom > 4.2) autoZoom = 4.2;
      var zoomMax = typeof st.zoomScale === 'number' && st.zoomScale > 1.2 ? st.zoomScale : autoZoom;
      var du = p / 0.64;
      if (du > 1) du = 1;
      var de = du * du * du;
      var zSc = Math.exp(Math.log(zoomMax) * de);
      var zTx = (stageW * 0.5 - tcx) * de;
      var zTy = (stageH * 0.5 - tcy) * de;
      var zOp = p <= 0.38 ? 1 : p >= 0.62 ? 0 : 1 - (p - 0.38) / 0.24;
      slot.style.transformOrigin = oxPct.toFixed(1) + '% ' + oyPct.toFixed(1) + '%';
      slot.style.transform =
        'translate(' + zTx.toFixed(2) + 'px, ' + zTy.toFixed(2) + 'px) scale(' + zSc.toFixed(4) + ')';
      slot.style.opacity = zOp.toFixed(3);
      slot.style.zIndex = '28';
      if (carouselBlur) {
        var zb = du > 0.22 && du < 0.96 && zOp > 0.02 ? Math.sin(Math.PI * ((du - 0.22) / 0.74)) * 3.4 : 0;
        carouselBlur.setBlur(zb, zb, slot);
      }
      return;
    }

    if (mode === 'flip-to-next') {
      var flipAxis = st.axis === 'x' ? 'X' : 'Y';
      var flipDir = st.direction === -1 ? -1 : 1;
      var arcSin = Math.sin(Math.PI * p);
      var flipScale = 1 - 0.06 * arcSin;
      var flipRad = radMax * arcSin;
      var c0x = x0 + w0 * 0.5;
      var c0y = y0 + h0 * 0.5;
      var cpx = px0 + pw0 * 0.5;
      var cpy = py0 + ph0 * 0.5;
      if (isEnter) {
        if (p < 0.5) {
          slot.style.opacity = '0';
          slot.style.transform = '';
          slot.style.borderRadius = '';
          slot.style.boxShadow = '';
          slot.style.zIndex = '29';
          return;
        }
        var fu2 = (p - 0.5) / 0.5;
        if (fu2 > 1) fu2 = 1;
        var fe2 = 1 - Math.pow(1 - fu2, 2.2);
        var deg2 = -flipDir * 90 * (1 - fe2);
        // Smoothly morph center & dimensions from partnerRect (outgoing Rect_A) midpoint into Rect_B
        var gp2 = 0.5 + 0.5 * fe2;
        var curCx2 = cpx + (c0x - cpx) * gp2;
        var curCy2 = cpy + (c0y - cpy) * gp2;
        var curW2 = pw0 + (w0 - pw0) * gp2;
        var curH2 = ph0 + (h0 - ph0) * gp2;
        var dx2 = curCx2 - c0x;
        var dy2 = curCy2 - c0y;
        var sx2 = (curW2 / w0) * flipScale;
        var sy2 = (curH2 / h0) * flipScale;
        slot.style.transformOrigin = '50% 50%';
        slot.style.transform =
          'translate(' +
          dx2.toFixed(2) +
          'px, ' +
          dy2.toFixed(2) +
          'px) perspective(1400px) scale(' +
          sx2.toFixed(4) +
          ', ' +
          sy2.toFixed(4) +
          ') rotate' +
          flipAxis +
          '(' +
          deg2.toFixed(2) +
          'deg)';
        slot.style.borderRadius = flipRad.toFixed(1) + 'px';
        slot.style.boxShadow = arcSin > 0.04 ? '0 18px 42px var(--kf-color-shadow)' : '';
        slot.style.opacity = '1';
        slot.style.zIndex = '29';
        return;
      }
      if (p >= 0.5) {
        slot.style.opacity = '0';
        slot.style.transform = '';
        slot.style.borderRadius = '';
        slot.style.boxShadow = '';
        slot.style.zIndex = '28';
        return;
      }
      var fu1 = p / 0.5;
      var fe1 = Math.pow(fu1, 2.2);
      var deg1 = flipDir * 90 * fe1;
      // Smoothly morph center & dimensions from Rect_A toward partnerRect (incoming Rect_B) midpoint
      var gp1 = 0.5 * fe1;
      var curCx1 = c0x + (cpx - c0x) * gp1;
      var curCy1 = c0y + (cpy - c0y) * gp1;
      var curW1 = w0 + (pw0 - w0) * gp1;
      var curH1 = h0 + (ph0 - h0) * gp1;
      var dx1 = curCx1 - c0x;
      var dy1 = curCy1 - c0y;
      var sx1 = (curW1 / w0) * flipScale;
      var sy1 = (curH1 / h0) * flipScale;
      slot.style.transformOrigin = '50% 50%';
      slot.style.transform =
        'translate(' +
        dx1.toFixed(2) +
        'px, ' +
        dy1.toFixed(2) +
        'px) perspective(1400px) scale(' +
        sx1.toFixed(4) +
        ', ' +
        sy1.toFixed(4) +
        ') rotate' +
        flipAxis +
        '(' +
        deg1.toFixed(2) +
        'deg)';
      slot.style.borderRadius = flipRad.toFixed(1) + 'px';
      slot.style.boxShadow = arcSin > 0.04 ? '0 18px 42px var(--kf-color-shadow)' : '';
      slot.style.opacity = '1';
      slot.style.zIndex = '28';
      return;
    }

    if (mode === 'swap') {
      var sInv = 1 - ep;
      if (isEnter) {
        var swDx = partnerRect ? (px0 - x0) * sInv * 0.45 : 0;
        var swDy = partnerRect ? (py0 - y0) * sInv * 0.45 : 18 * sInv;
        var swSc = 0.94 + 0.06 * ep;
        var swOp = p < 0.14 ? 0 : Math.min(1, (p - 0.14) / 0.42);
        slot.style.transformOrigin = '50% 50%';
        slot.style.transform =
          'translate(' + swDx.toFixed(2) + 'px, ' + swDy.toFixed(2) + 'px) scale(' + swSc.toFixed(4) + ')';
        slot.style.opacity = swOp.toFixed(3);
        slot.style.zIndex = '29';
        return;
      }
      var outDx = partnerRect ? (px0 - x0) * ep * 0.35 : 0;
      var outDy = partnerRect ? (py0 - y0) * ep * 0.35 : -14 * ep;
      var outSc = 1 - 0.06 * ep;
      var outOp = p >= 0.56 ? 0 : 1 - p / 0.56;
      slot.style.transformOrigin = '50% 50%';
      slot.style.transform =
        'translate(' + outDx.toFixed(2) + 'px, ' + outDy.toFixed(2) + 'px) scale(' + outSc.toFixed(4) + ')';
      slot.style.opacity = Math.max(0, outOp).toFixed(3);
      slot.style.zIndex = '26';
      return;
    }

    if (mode === 'demote-backdrop') {
      var targetScale = typeof st.scale === 'number' ? st.scale : 0.94;
      var targetDim = typeof st.dimOpacity === 'number' ? st.dimOpacity : 0.45;
      var targetBlur = typeof st.blurPx === 'number' ? st.blurPx : 8;
      var polRoot = document.getElementById('root');
      var isLightPolarity = Boolean(
        polRoot && typeof polRoot.getAttribute === 'function' && polRoot.getAttribute('data-kf-polarity') === 'light',
      );
      var dmScale = 1 + (targetScale - 1) * ep;
      slot.style.transformOrigin = '50% 50%';
      slot.style.transform = 'scale(' + dmScale.toFixed(4) + ')';
      slot.style.borderRadius = (radMax * ep).toFixed(1) + 'px';
      if (isLightPolarity) {
        // Optical rule: strictly zero blur on light themes to prevent gray haze
        slot.style.filter = '';
        slot.style.opacity = (1 - targetDim * 0.65 * ep).toFixed(3);
      } else {
        var bright = Math.max(0.25, 1 - targetDim * ep);
        var blurVal = targetBlur * ep;
        slot.style.filter =
          'brightness(' + bright.toFixed(3) + ')' + (blurVal > 0.1 ? ' blur(' + blurVal.toFixed(2) + 'px)' : '');
        slot.style.opacity = '1';
      }
      slot.style.zIndex = '8';
      return;
    }

    if (mode === 'extract-box') {
      if (isEnter) {
        var xInv = 1 - ep;
        var lift = Math.sin(Math.PI * p);
        var xDx = (x1 - x0) * xInv;
        var xDy = (y1 - y0) * xInv - lift * 10;
        var xSx = 1 + (w1 / w0 - 1) * xInv;
        var xSy = 1 + (h1 / h0 - 1) * xInv;
        slot.style.transformOrigin = '0% 0%';
        slot.style.transform =
          'translate(' +
          xDx.toFixed(2) +
          'px, ' +
          xDy.toFixed(2) +
          'px) scale(' +
          xSx.toFixed(4) +
          ', ' +
          xSy.toFixed(4) +
          ')' +
          (tiltMax ? ' rotate(' + (tiltMax * xInv).toFixed(2) + 'deg)' : '');
        var useRim = st.accentRim !== false;
        slot.style.borderRadius = useRim ? (radMax * xInv).toFixed(1) + 'px' : '';
        var rimAlpha = useRim ? Math.max(0, 1 - p * 1.25) : 0;
        if (useRim && (lift > 0.03 || rimAlpha > 0.05)) {
          var rimPart =
            rimAlpha > 0.05
              ? '0 0 0 2px color-mix(in srgb, var(--kf-color-accent) ' + Math.round(rimAlpha * 88) + '%, transparent), '
              : '';
          slot.style.boxShadow = rimPart + '0 18px 44px var(--kf-color-shadow)';
        } else {
          slot.style.boxShadow = '';
        }
        slot.style.opacity = useRim ? Math.min(1, p * 5.0).toFixed(3) : '1';
        slot.style.zIndex = '30';
        return;
      }
      var exU = p / 0.68;
      if (exU > 1) exU = 1;
      var exE = exU < 0.5 ? 4 * exU * exU * exU : 1 - Math.pow(-2 * exU + 2, 3) / 2;
      var exSc = 1 - 0.065 * exE;
      var exOp = p < 0.14 ? 1 : p >= 0.62 ? 0 : 1 - (p - 0.14) / 0.48;
      slot.style.transformOrigin = '50% 50%';
      slot.style.transform = 'scale(' + exSc.toFixed(4) + ')';
      slot.style.opacity = exOp.toFixed(3);
      slot.style.zIndex = '24';
      return;
    }

    if (mode === 'expand-from') {
      var inv = 1 - ep;
      var edx = (x1 - x0) * inv;
      var edy = (y1 - y0) * inv;
      var esx = 1 + (w1 / w0 - 1) * inv;
      var esy = 1 + (h1 / h0 - 1) * inv;
      slot.style.transformOrigin = '0% 0%';
      slot.style.transform =
        'translate(' +
        edx.toFixed(2) +
        'px, ' +
        edy.toFixed(2) +
        'px) scale(' +
        esx.toFixed(4) +
        ', ' +
        esy.toFixed(4) +
        ')' +
        (tiltMax ? ' rotate(' + (tiltMax * inv).toFixed(2) + 'deg)' : '');
      slot.style.borderRadius = (radMax * inv).toFixed(1) + 'px';
      slot.style.opacity = Math.min(1, p * 3.2).toFixed(3);
      slot.style.zIndex = '28';
      return;
    }

    if (mode === 'absorb' && st.keepSource === true) {
      var transLayer = document.getElementById('layer-transitions');
      if (!flyClone && transLayer) {
        flyClone = slot.cloneNode(true);
        flyClone.id = '';
        flyClone.className = 'studio-slot-fly-clone';
        flyClone.setAttribute('aria-hidden', 'true');
        flyClone.setAttribute('data-layout-ignore', 'true');
        flyClone.style.left = clip.rect.x + '%';
        flyClone.style.top = clip.rect.y + '%';
        flyClone.style.width = clip.rect.w + '%';
        flyClone.style.height = clip.rect.h + '%';
        flyClone.style.transformOrigin = '0% 0%';
        transLayer.appendChild(flyClone);
      }
      if (flyClone) {
        if (p <= 0.002 || p >= 0.998) {
          flyClone.style.opacity = '0';
          flyClone.style.display = 'none';
        } else {
          var cDx = (x1 - x0) * ep;
          var cDy = (y1 - y0) * ep - Math.sin(Math.PI * p) * 28;
          var cSx = 1 + (w1 / w0 - 1) * ep;
          var cSy = 1 + (h1 / h0 - 1) * ep;
          var cFade = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
          flyClone.style.display = 'block';
          flyClone.style.transform =
            'translate(' +
            cDx.toFixed(2) +
            'px, ' +
            cDy.toFixed(2) +
            'px) scale(' +
            cSx.toFixed(4) +
            ', ' +
            cSy.toFixed(4) +
            ')' +
            (tiltMax ? ' rotate(' + (tiltMax * ep).toFixed(2) + 'deg)' : '');
          flyClone.style.borderRadius = (radMax * ep).toFixed(1) + 'px';
          flyClone.style.boxShadow = '0 14px 36px var(--kf-color-shadow)';
          flyClone.style.opacity = Math.max(0, cFade).toFixed(3);
        }
      }
      // Original slot stays completely intact in place
      slot.style.opacity = '1';
      return;
    }

    var dx = (x1 - x0) * ep;
    var dy = (y1 - y0) * ep;
    var sx = 1 + (w1 / w0 - 1) * ep;
    var sy = 1 + (h1 / h0 - 1) * ep;
    slot.style.transformOrigin = '0% 0%';
    slot.style.transform =
      'translate(' +
      dx.toFixed(2) +
      'px, ' +
      dy.toFixed(2) +
      'px) scale(' +
      sx.toFixed(4) +
      ', ' +
      sy.toFixed(4) +
      ')' +
      (tiltMax ? ' rotate(' + (tiltMax * ep).toFixed(2) + 'deg)' : '');
    var useDockShadow = st.shadow !== false && radMax > 0;
    slot.style.borderRadius = radMax > 0 ? (radMax * ep).toFixed(1) + 'px' : '';
    slot.style.boxShadow =
      useDockShadow && ep > 0.05 && w1 < w0 ? '0 14px 36px var(--kf-color-shadow)' : '';
    if (mode === 'absorb') {
      var fadeOut = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
      slot.style.opacity = Math.max(0, fadeOut).toFixed(3);
    }
    slot.style.zIndex = '26';
  }

  if (isEnter) {
    tl.fromTo(
      stClock,
      { p: 0 },
      {
        p: 1,
        duration: durSt,
        ease: 'none',
        immediateRender: true,
        alwaysUpdate: true,
        onUpdate: function () {
          applyShared(stClock.p);
        },
      },
      clipStart,
    );
    return;
  }

  tl.fromTo(
    stClock,
    { p: 0 },
    {
      p: 1,
      duration: durSt,
      ease: 'none',
      immediateRender: false,
      alwaysUpdate: true,
      onUpdate: function () {
        applyShared(stClock.p);
      },
    },
    clip.endSec,
  );
  if (!endsAtStageEnd) {
    tl.set(slot, { opacity: 0 }, effectiveEnd);
  }
}
