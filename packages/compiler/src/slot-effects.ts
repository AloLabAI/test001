export interface SlotEaseTokens {
  cameraInOut: string;
  snapSettle: string;
  softLand: string;
  accelExit: string;
}

/**
 * Emits deterministic browser JS that mounts every B-roll slot onto its timeline
 * with physical directional enter/exit choreography, carousel motion blur,
 * iris reveal, page-peel curl, shared-element match cuts, and persistent sceneCues.
 */
export function emitSlotMountChoreographyScript(
  easeTokens: SlotEaseTokens,
  options?: { usedEffects?: ReadonlySet<string> },
): string {
  const used = options?.usedEffects;
  const includeCaretWipe = !used || used.has('caret-wipe');
  const includeLineCarry = !used || used.has('line-carry');
  const includeCrashZoom = !used || used.has('crash-zoom-punch');
  const includeSharedTransition = !used || used.has('shared:any');
  const includeSharedZoom = !used || used.has('shared:zoom-into-target');
  const includeSharedFlip = !used || used.has('shared:flip-to-next');
  const includeSharedExtract = !used || used.has('shared:extract-box');
  const includeSharedSwap = !used || used.has('shared:swap');
  const includeSharedDemote = !used || used.has('shared:demote-backdrop');
  return `
  // Mount every B-roll clip onto its deterministic slot with physical directional enter/exit choreography
  STAGE_DATA.clips.forEach(function (clip) {
    var slot = document.getElementById('slot-' + clip.id);
    if (!slot) return;

    var enterEffect = clip.enterEffect || 'fade';
    var exitEffect = clip.exitEffect || 'fade';
    var sharedIn =
      clip.sharedTransitionIn ||
      (clip.sharedTransition && (clip.sharedTransition.mode === 'expand-from' || clip.sharedTransition.role === 'enter')
        ? clip.sharedTransition
        : null);
    var sharedOut = clip.sharedTransition && clip.sharedTransition !== sharedIn ? clip.sharedTransition : null;
    var clipStart = clip.effectiveStartSec != null ? clip.effectiveStartSec : clip.startSec;
    var animDur = clip.effectiveAnimateDurSec || clip.animateDurSec;
    var clipDur = Math.max(0.2, clip.endSec - clipStart);
    var effectiveEnd = clip.effectiveEndSec || clip.endSec;
    var endsAtStageEnd = effectiveEnd >= STAGE_DATA.durationSec - 0.01;

    // 1. Visibility envelope: crisp on/off unless explicitly using 'fade', 'zoom-through', or 'rack-focus'
    if (sharedIn) {
      if (clipStart > 0) {
        tl.set(slot, { opacity: 0 }, 0);
      }
      tl.set(slot, { opacity: 1 }, clipStart);
    } else if (enterEffect === 'fade') {
      if (clipStart > 0) {
        tl.set(slot, { opacity: 0 }, 0);
      }
      tl.fromTo(slot, { opacity: 0 }, { opacity: 1, duration: 0.14, ease: 'none' }, clipStart);
    } else if (enterEffect === 'crash-zoom-punch') {
      if (clipStart > 0) {
        tl.set(slot, { opacity: 0 }, 0);
      }
      tl.fromTo(slot, { opacity: 0 }, { opacity: 1, duration: 0.06, ease: 'none' }, clipStart);
    } else if (enterEffect === 'zoom-through' || enterEffect === 'rack-focus' || enterEffect === 'pullback-cool') {
      if (clipStart > 0) {
        tl.set(slot, { opacity: 0 }, 0);
      }
    } else {
      if (clipStart > 0) {
        tl.set(slot, { opacity: 0 }, 0);
      }
      tl.set(slot, { opacity: 1 }, clipStart);
    }

    var carouselBlur =
      (enterEffect === 'carousel-left' ||
        enterEffect === 'carousel-right' ||
        enterEffect === 'carousel-up' ||
        enterEffect === 'carousel-down' ||
        enterEffect === 'crash-zoom-punch' ||
        exitEffect === 'carousel-left' ||
        exitEffect === 'carousel-right' ||
        exitEffect === 'carousel-up' ||
        exitEffect === 'carousel-down' ||
        (sharedOut && sharedOut.mode === 'zoom-into-target')) &&
      window.KFTimeline &&
      window.KFTimeline.motion &&
      typeof window.KFTimeline.motion.ensureDirectionalBlurSvg === 'function'
        ? window.KFTimeline.motion.ensureDirectionalBlurSvg('kf-slot-blur-' + clip.id)
        : null;

    function attachSwipeBlur(startAt, durSec, maxDx, maxDy) {
      if (!carouselBlur || durSec <= 0.05) return;
      var blurClock = { p: 0 };
      tl.fromTo(
        blurClock,
        { p: 0 },
        {
          p: 1,
          duration: durSec,
          ease: 'none',
          immediateRender: false,
          onUpdate: function () {
            var p = blurClock.p;
            var s = p <= 0.04 || p >= 0.96 ? 0 : Math.sin(Math.PI * p);
            var dx = s * s * maxDx;
            var dy = s * s * maxDy;
            carouselBlur.setBlur(dx, dy, slot);
          },
        },
        startAt
      );
    }

    function attachHorizontalSwipeBlur(startAt, durSec, maxDx) {
      attachSwipeBlur(startAt, durSec, maxDx, 0);
    }

    function attachIrisReveal(startAt, durSec, isExit, hasOtherClipExit) {
      var origin = (clip.props && clip.props.irisOrigin) || {};
      var ox = typeof origin.x === 'number' && isFinite(origin.x) ? origin.x : 50;
      var oy = typeof origin.y === 'number' && isFinite(origin.y) ? origin.y : 50;
      var irisClock = { p: 0 };

      function applyIris(rawP) {
        var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
        var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        if (!isExit) {
          if (p >= 0.995) {
            if (!hasOtherClipExit) slot.style.clipPath = 'none';
            return;
          }
          var rIn = ep * 145;
          slot.style.clipPath = 'circle(' + rIn.toFixed(2) + '% at ' + ox.toFixed(1) + '% ' + oy.toFixed(1) + '%)';
        } else if (p > 0.005) {
          var rOut = (1 - ep) * 145;
          slot.style.clipPath = 'circle(' + rOut.toFixed(2) + '% at ' + ox.toFixed(1) + '% ' + oy.toFixed(1) + '%)';
        }
      }

      tl.fromTo(
        irisClock,
        { p: 0 },
        {
          p: 1,
          duration: durSec,
          ease: 'none',
          immediateRender: !isExit,
          onUpdate: function () {
            applyIris(irisClock.p);
          },
        },
        startAt
      );
    }

    ${includeSharedTransition ? `function attachSharedTransition(st, isEnterPhase) {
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
      var tiltMax = typeof st.tiltDeg === 'number' ? st.tiltDeg : (mode === 'absorb' ? 6 : 0);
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
        var curT = typeof tl.time === 'function' ? tl.time() : (isEnter ? clipStart + p * durSt : clip.endSec + p * durSt);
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
            var protectEnter = (sharedIn && curT < clipStart + Math.max(0.2, sharedIn.durSec || 0.48) + 0.01) || (hasDomEnterTransform && curT < clipStart + 0.85);
            clearSharedStyles(protectEnter);
            return;
          }
        }

        var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        dirty = true;
${includeSharedZoom ? `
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
            var inSc = 0.80 + 0.20 * ze;
            var inDx = (tcx - stageW * 0.5) * 0.12 * (1 - ze);
            var inDy = (tcy - stageH * 0.5) * 0.12 * (1 - ze);
            var inOp = Math.min(1, zu / 0.35);
            slot.style.transformOrigin = '50% 50%';
            slot.style.transform = 'translate(' + inDx.toFixed(2) + 'px, ' + inDy.toFixed(2) + 'px) scale(' + inSc.toFixed(4) + ')';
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
          slot.style.transform = 'translate(' + zTx.toFixed(2) + 'px, ' + zTy.toFixed(2) + 'px) scale(' + zSc.toFixed(4) + ')';
          slot.style.opacity = zOp.toFixed(3);
          slot.style.zIndex = '28';
          if (carouselBlur) {
            var zb = du > 0.22 && du < 0.96 && zOp > 0.02 ? Math.sin(Math.PI * ((du - 0.22) / 0.74)) * 3.4 : 0;
            carouselBlur.setBlur(zb, zb, slot);
          }
          return;
        }` : ''}
${includeSharedFlip ? `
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
              'translate(' + dx2.toFixed(2) + 'px, ' + dy2.toFixed(2) + 'px) perspective(1400px) scale(' + sx2.toFixed(4) + ', ' + sy2.toFixed(4) + ') rotate' + flipAxis + '(' + deg2.toFixed(2) + 'deg)';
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
            'translate(' + dx1.toFixed(2) + 'px, ' + dy1.toFixed(2) + 'px) perspective(1400px) scale(' + sx1.toFixed(4) + ', ' + sy1.toFixed(4) + ') rotate' + flipAxis + '(' + deg1.toFixed(2) + 'deg)';
          slot.style.borderRadius = flipRad.toFixed(1) + 'px';
          slot.style.boxShadow = arcSin > 0.04 ? '0 18px 42px var(--kf-color-shadow)' : '';
          slot.style.opacity = '1';
          slot.style.zIndex = '28';
          return;
        }` : ''}
${includeSharedSwap ? `
        if (mode === 'swap') {
          var sInv = 1 - ep;
          if (isEnter) {
            var swDx = partnerRect ? (px0 - x0) * sInv * 0.45 : 0;
            var swDy = partnerRect ? (py0 - y0) * sInv * 0.45 : 18 * sInv;
            var swSc = 0.94 + 0.06 * ep;
            var swOp = p < 0.14 ? 0 : Math.min(1, (p - 0.14) / 0.42);
            slot.style.transformOrigin = '50% 50%';
            slot.style.transform = 'translate(' + swDx.toFixed(2) + 'px, ' + swDy.toFixed(2) + 'px) scale(' + swSc.toFixed(4) + ')';
            slot.style.opacity = swOp.toFixed(3);
            slot.style.zIndex = '29';
            return;
          }
          var outDx = partnerRect ? (px0 - x0) * ep * 0.35 : 0;
          var outDy = partnerRect ? (py0 - y0) * ep * 0.35 : -14 * ep;
          var outSc = 1 - 0.06 * ep;
          var outOp = p >= 0.56 ? 0 : 1 - p / 0.56;
          slot.style.transformOrigin = '50% 50%';
          slot.style.transform = 'translate(' + outDx.toFixed(2) + 'px, ' + outDy.toFixed(2) + 'px) scale(' + outSc.toFixed(4) + ')';
          slot.style.opacity = Math.max(0, outOp).toFixed(3);
          slot.style.zIndex = '26';
          return;
        }` : ''}
${includeSharedDemote ? `
        if (mode === 'demote-backdrop') {
          var targetScale = typeof st.scale === 'number' ? st.scale : 0.94;
          var targetDim = typeof st.dimOpacity === 'number' ? st.dimOpacity : 0.45;
          var targetBlur = typeof st.blurPx === 'number' ? st.blurPx : 8;
          var polRoot = document.getElementById('root');
          var isLightPolarity = Boolean(polRoot && typeof polRoot.getAttribute === 'function' && polRoot.getAttribute('data-kf-polarity') === 'light');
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
            slot.style.filter = 'brightness(' + bright.toFixed(3) + ')' + (blurVal > 0.1 ? ' blur(' + blurVal.toFixed(2) + 'px)' : '');
            slot.style.opacity = '1';
          }
          slot.style.zIndex = '8';
          return;
        }` : ''}
${includeSharedExtract ? `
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
              'translate(' + xDx.toFixed(2) + 'px, ' + xDy.toFixed(2) + 'px) scale(' + xSx.toFixed(4) + ', ' + xSy.toFixed(4) + ')' +
              (tiltMax ? ' rotate(' + (tiltMax * xInv).toFixed(2) + 'deg)' : '');
            slot.style.borderRadius = (radMax * xInv).toFixed(1) + 'px';
            var rimAlpha = st.accentRim === false ? 0 : Math.max(0, 1 - p * 1.25);
            if (lift > 0.03 || rimAlpha > 0.05) {
              var rimPart = rimAlpha > 0.05
                ? '0 0 0 2px color-mix(in srgb, var(--kf-color-accent) ' + Math.round(rimAlpha * 88) + '%, transparent), '
                : '';
              slot.style.boxShadow = rimPart + '0 18px 44px var(--kf-color-shadow)';
            } else {
              slot.style.boxShadow = '';
            }
            slot.style.opacity = Math.min(1, p * 5.0).toFixed(3);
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
        }` : ''}

        if (mode === 'expand-from') {
          var inv = 1 - ep;
          var edx = (x1 - x0) * inv;
          var edy = (y1 - y0) * inv;
          var esx = 1 + (w1 / w0 - 1) * inv;
          var esy = 1 + (h1 / h0 - 1) * inv;
          slot.style.transformOrigin = '0% 0%';
          slot.style.transform =
            'translate(' + edx.toFixed(2) + 'px, ' + edy.toFixed(2) + 'px) scale(' + esx.toFixed(4) + ', ' + esy.toFixed(4) + ')' +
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
                'translate(' + cDx.toFixed(2) + 'px, ' + cDy.toFixed(2) + 'px) scale(' + cSx.toFixed(4) + ', ' + cSy.toFixed(4) + ')' +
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
          'translate(' + dx.toFixed(2) + 'px, ' + dy.toFixed(2) + 'px) scale(' + sx.toFixed(4) + ', ' + sy.toFixed(4) + ')' +
          (tiltMax ? ' rotate(' + (tiltMax * ep).toFixed(2) + 'deg)' : '');
        slot.style.borderRadius = (radMax * ep).toFixed(1) + 'px';
        slot.style.boxShadow = ep > 0.05 && w1 < w0 ? '0 14px 36px var(--kf-color-shadow)' : '';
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
          clipStart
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
        clip.endSec
      );
      if (!endsAtStageEnd) {
        tl.set(slot, { opacity: 0 }, effectiveEnd);
      }
    }` : ''}

    function attachPagePeel(startAt, durSec, isExit, hasOtherClipExit) {
      var transLayer = document.getElementById('layer-transitions');
      var curlEl = null;
      if (transLayer) {
        curlEl = document.createElement('div');
        curlEl.className = 'studio-peel-curl';
        curlEl.setAttribute('aria-hidden', 'true');
        curlEl.setAttribute('data-layout-allow-overlap', 'true');
        transLayer.appendChild(curlEl);
      }
      var stageW = STAGE_DATA.width || 1920;
      var stageH = STAGE_DATA.height || 1080;
      var sx = (clip.rect.x / 100) * stageW;
      var sy = (clip.rect.y / 100) * stageH;
      var sw = (clip.rect.w / 100) * stageW;
      var sh = (clip.rect.h / 100) * stageH;
      var maxCurl = Math.min(sw, sh) * 0.16;
      var fullDiagLen = Math.hypot(stageW, stageH) * 1.35;
      var peelClock = { p: 0 };

      function applyPeel(rawP) {
        var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
        var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        var d = isExit ? -0.05 + 2.1 * ep : 2.05 - 2.1 * ep;

        if (!isExit) {
          if (p >= 0.995 || d <= 0) {
            if (!hasOtherClipExit) {
              slot.style.clipPath = 'none';
            }
          } else if (d >= 2) {
            slot.style.clipPath = 'polygon(100% 100%, 100% 100%, 100% 100%)';
          } else if (d >= 1) {
            var a = ((d - 1) * 100).toFixed(2);
            slot.style.clipPath = 'polygon(100% ' + a + '%, 100% 100%, ' + a + '% 100%)';
          } else {
            var b = (d * 100).toFixed(2);
            slot.style.clipPath = 'polygon(' + b + '% 0%, 100% 0%, 100% 100%, 0% 100%, 0% ' + b + '%)';
          }
        } else if (p > 0.005) {
          if (d >= 2) {
            slot.style.clipPath = 'polygon(0% 0%, 0% 0%, 0% 0%)';
          } else if (d >= 1) {
            var ea = ((d - 1) * 100).toFixed(2);
            slot.style.clipPath = 'polygon(0% 0%, 100% 0%, 100% ' + ea + '%, ' + ea + '% 100%, 0% 100%)';
          } else {
            var eb = (d * 100).toFixed(2);
            slot.style.clipPath = 'polygon(0% 0%, ' + eb + '% 0%, 0% ' + eb + '%)';
          }
        }

        if (!curlEl) return;
        if (p <= 0.01 || p >= 0.99 || d <= 0.01 || d >= 1.99) {
          curlEl.style.opacity = '0';
          return;
        }

        var x1, y1, x2, y2;
        if (d >= 1) {
          x1 = sw;
          y1 = (d - 1) * sh;
          x2 = (d - 1) * sw;
          y2 = sh;
        } else {
          x1 = d * sw;
          y1 = 0;
          x2 = 0;
          y2 = d * sh;
        }
        var mx = sx + (x1 + x2) * 0.5;
        var my = sy + (y1 + y2) * 0.5;
        var len = fullDiagLen;
        var angleDeg = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
        var swell = Math.sin(Math.PI * ep);
        var curlH = Math.max(8, maxCurl * swell);

        curlEl.style.left = (mx - len * 0.5).toFixed(1) + 'px';
        curlEl.style.top = my.toFixed(1) + 'px';
        curlEl.style.width = len.toFixed(1) + 'px';
        curlEl.style.height = curlH.toFixed(1) + 'px';
        curlEl.style.transform = 'rotate(' + angleDeg.toFixed(2) + 'deg)';
        curlEl.style.opacity = Math.min(1, swell * 1.45).toFixed(3);
      }

      tl.fromTo(
        peelClock,
        { p: 0 },
        {
          p: 1,
          duration: durSec,
          ease: 'none',
          immediateRender: !isExit,
          onUpdate: function () {
            applyPeel(peelClock.p);
          },
        },
        startAt
      );
    }

${includeCaretWipe ? `    function attachCaretWipe(startAt, durSec, isExit, hasOtherClipExit) {
      var transLayer = document.getElementById('layer-transitions');
      var barEl = null;
      var stageW = STAGE_DATA.width || 1920;
      var stageH = STAGE_DATA.height || 1080;
      var sx = (clip.rect.x / 100) * stageW;
      var sy = (clip.rect.y / 100) * stageH;
      var sw = (clip.rect.w / 100) * stageW;
      var sh = (clip.rect.h / 100) * stageH;
      if (transLayer) {
        barEl = document.createElement('div');
        barEl.className = 'studio-caret-bar';
        barEl.setAttribute('aria-hidden', 'true');
        barEl.setAttribute('data-layout-allow-overlap', 'true');
        barEl.style.top = sy.toFixed(1) + 'px';
        barEl.style.height = sh.toFixed(1) + 'px';
        transLayer.appendChild(barEl);
      }
      var cwClock = { p: 0 };
      function applyCaret(rawP) {
        var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
        var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        if (!isExit) {
          if (p >= 0.995) {
            if (!hasOtherClipExit) slot.style.clipPath = 'none';
            slot.style.transform = '';
          } else {
            slot.style.clipPath = 'inset(0% ' + ((1 - ep) * 100).toFixed(2) + '% 0% 0%)';
            slot.style.transform = 'translateY(' + ((1 - ep) * 6).toFixed(2) + 'px)';
          }
        } else if (p > 0.005) {
          slot.style.clipPath = 'inset(0% 0% 0% ' + (ep * 100).toFixed(2) + '%)';
          slot.style.transform = 'translateY(' + (-ep * 6).toFixed(2) + 'px)';
        }
        if (barEl) {
          var vis = p > 0.01 && p < 0.99 ? Math.sin(Math.PI * p) * 1.4 : 0;
          barEl.style.opacity = Math.min(1, vis).toFixed(3);
          barEl.style.left = (sx + ep * sw).toFixed(1) + 'px';
        }
      }
      tl.fromTo(cwClock, { p: 0 }, { p: 1, duration: durSec, ease: 'none', immediateRender: !isExit, onUpdate: function () { applyCaret(cwClock.p); } }, startAt);
    }` : ''}

${includeLineCarry ? `    function attachLineCarry(startAt, durSec, isExit, hasOtherClipExit) {
      var transLayer = document.getElementById('layer-transitions');
      var SVG_NS_LC = 'http://www.w3.org/2000/svg';
      var lcSvg = null;
      var lcPath = null;
      var stageW = STAGE_DATA.width || 1920;
      var stageH = STAGE_DATA.height || 1080;
      var sx = (clip.rect.x / 100) * stageW;
      var sy = (clip.rect.y / 100) * stageH;
      var sw = (clip.rect.w / 100) * stageW;
      var sh = (clip.rect.h / 100) * stageH;
      if (transLayer) {
        lcSvg = document.createElementNS(SVG_NS_LC, 'svg');
        lcSvg.setAttribute('class', 'studio-line-carry-svg');
        lcSvg.setAttribute('viewBox', '0 0 ' + sw.toFixed(0) + ' ' + sh.toFixed(0));
        lcSvg.setAttribute('aria-hidden', 'true');
        lcSvg.style.left = sx.toFixed(1) + 'px';
        lcSvg.style.top = sy.toFixed(1) + 'px';
        lcSvg.style.width = sw.toFixed(1) + 'px';
        lcSvg.style.height = sh.toFixed(1) + 'px';
        lcPath = document.createElementNS(SVG_NS_LC, 'path');
        lcPath.setAttribute('class', 'studio-line-carry-path');
        lcPath.setAttribute('d', 'M 2 ' + (sh - 2).toFixed(1) + ' L ' + (sw - 2).toFixed(1) + ' ' + (sh - 2).toFixed(1) + ' L ' + (sw - 2).toFixed(1) + ' 2 L 2 2 Z');
        lcPath.setAttribute('pathLength', '100');
        lcPath.setAttribute('stroke-dasharray', '100');
        lcPath.setAttribute('stroke-dashoffset', '100');
        lcSvg.appendChild(lcPath);
        transLayer.appendChild(lcSvg);
      }
      var lcClock = { p: 0 };
      function applyLineCarry(rawP) {
        var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
        var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        if (!isExit) {
          var revealP = p < 0.35 ? 0 : (p - 0.35) / 0.65;
          var revE = 1 - Math.pow(1 - revealP, 3);
          if (p >= 0.995) {
            if (!hasOtherClipExit) slot.style.clipPath = 'none';
          } else {
            slot.style.clipPath = 'inset(' + ((1 - revE) * 100).toFixed(2) + '% 0% 0% 0%)';
          }
          if (lcSvg && lcPath) {
            var drawP = Math.min(1, p / 0.68);
            var fadeOut = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
            lcSvg.style.opacity = (p > 0.01 && p < 0.99 ? fadeOut : 0).toFixed(3);
            lcPath.setAttribute('stroke-dashoffset', ((1 - drawP) * 100).toFixed(2));
          }
        } else if (p > 0.005) {
          slot.style.clipPath = 'inset(0% ' + (ep * 100).toFixed(2) + '% 0% 0%)';
          if (lcSvg && lcPath) {
            lcSvg.style.opacity = (p < 0.95 ? (1 - p) : 0).toFixed(3);
            lcPath.setAttribute('stroke-dashoffset', (ep * 100).toFixed(2));
          }
        }
      }
      tl.fromTo(lcClock, { p: 0 }, { p: 1, duration: durSec, ease: 'none', immediateRender: !isExit, onUpdate: function () { applyLineCarry(lcClock.p); } }, startAt);
    }` : ''}

${includeCrashZoom ? `    function attachCrashZoomPunch(startAt, hasTransformExit) {
      var landing = clip.props && clip.props.crashLanding === 'slam' ? 'slam' : 'rebound';
      var orig = (clip.props && clip.props.crashOrigin) || {};
      var ox = typeof orig.x === 'number' && isFinite(orig.x) ? orig.x : 50;
      var oy = typeof orig.y === 'number' && isFinite(orig.y) ? orig.y : 50;
      var pushDur = 0.20;
      var settleDur = landing === 'slam' ? 0.30 : 0.42;
      var totalEffDur = pushDur + settleDur;
      var czClock = { p: 0 };

      function applyCrashZoom(rawP) {
        var nowT = typeof tl.time === 'function' ? tl.time() : startAt + rawP * totalEffDur;
        if (hasTransformExit && nowT >= clip.endSec - 0.46) {
          if (carouselBlur) carouselBlur.setBlur(0, 0, slot);
          return;
        }
        var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
        var s = p * totalEffDur;
        if (s <= 0.0001) {
          slot.style.transformOrigin = ox.toFixed(1) + '% ' + oy.toFixed(1) + '%';
          slot.style.transform = 'scale(0.56)';
          if (carouselBlur) carouselBlur.setBlur(0, 0, slot);
          return;
        }
        if (s < pushDur) {
          var u = s / pushDur;
          var e = u * u * u;
          var peakSc = landing === 'rebound' ? 1.055 : 1.0;
          var sc = Math.exp(Math.log(0.56) + (Math.log(peakSc) - Math.log(0.56)) * e);
          slot.style.transformOrigin = ox.toFixed(1) + '% ' + oy.toFixed(1) + '%';
          slot.style.transform = 'scale(' + sc.toFixed(4) + ')';
          if (carouselBlur) {
            var b = u > 0.16 ? Math.sin(Math.PI * ((u - 0.16) / 0.84)) * 4.2 * u : 0;
            carouselBlur.setBlur(b, b, slot);
          }
          return;
        }
        // Strictly zero motion blur on/after hit frame (rebound & slam shake stay razor sharp)
        if (carouselBlur) carouselBlur.setBlur(0, 0, slot);
        if (s >= totalEffDur - 0.002) {
          slot.style.transform = '';
          slot.style.transformOrigin = '';
          return;
        }
        var dtFrames = (s - pushDur) * 30;
        slot.style.transformOrigin = ox.toFixed(1) + '% ' + oy.toFixed(1) + '%';
        if (landing === 'rebound') {
          var rSc = 1.0 + 0.055 * Math.exp(-dtFrames / 2.2) * Math.cos((Math.PI * dtFrames) / 5.2);
          slot.style.transform = 'scale(' + rSc.toFixed(4) + ')';
        } else {
          var env = 9.0 * Math.exp(-dtFrames / 1.8);
          if (env < 0.12) {
            slot.style.transform = '';
          } else {
            var sx = env * 0.55 * Math.sin(dtFrames * 2.4 + 0.6);
            var sy = env * Math.cos(dtFrames * 2.9);
            var rot = env * 0.022 * Math.sin(dtFrames * 3.7 + 1.9);
            slot.style.transform =
              'translate(' + sx.toFixed(2) + 'px, ' + sy.toFixed(2) + 'px) rotate(' + rot.toFixed(3) + 'deg)';
          }
        }
      }

      tl.fromTo(
        czClock,
        { p: 0 },
        {
          p: 1,
          duration: totalEffDur,
          ease: 'none',
          immediateRender: true,
          onUpdate: function () {
            applyCrashZoom(czClock.p);
          },
        },
        startAt
      );
    }` : ''}

    var hasTransformExit =
      exitEffect === 'carousel-left' ||
      exitEffect === 'carousel-right' ||
      exitEffect === 'carousel-up' ||
      exitEffect === 'carousel-down' ||
      exitEffect === 'zoom-through' ||
      exitEffect === 'rack-focus' ||
      exitEffect === 'pullback-cool' ||
      exitEffect === 'crash-zoom-punch' ||
      exitEffect === 'slide-left-out' ||
      exitEffect === 'slide-right-out' ||
      exitEffect === 'wipe-up' ||
      exitEffect === 'curtain-up';

    var hasClipExit =
      exitEffect === 'curtain-up' ||
      exitEffect === 'wipe-up' ||
      exitEffect === 'wipe-left' ||
      exitEffect === 'wipe-right' ||
      exitEffect === 'page-peel' ||
      exitEffect === 'iris-reveal' ||
      exitEffect === 'caret-wipe' ||
      exitEffect === 'line-carry';

    // 2. Physical entrance motion (role-specific measured curves, zero generic fade mush)
    if (sharedIn) {
      ${includeSharedTransition ? 'attachSharedTransition(sharedIn, true);' : ''}
    } else if (enterEffect === 'push-from-left') {
      tl.fromTo(slot, { xPercent: -108 }, { xPercent: 0, duration: 0.46, ease: '${easeTokens.cameraInOut}' }, clipStart);
    } else if (enterEffect === 'push-from-right') {
      tl.fromTo(slot, { xPercent: 108 }, { xPercent: 0, duration: 0.46, ease: '${easeTokens.cameraInOut}' }, clipStart);
    } else if (enterEffect === 'carousel-left') {
      tl.fromTo(slot, { xPercent: 100 }, { xPercent: 0, duration: 0.46, ease: '${easeTokens.cameraInOut}' }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 5.2, 0);
    } else if (enterEffect === 'carousel-right') {
      tl.fromTo(slot, { xPercent: -100 }, { xPercent: 0, duration: 0.46, ease: '${easeTokens.cameraInOut}' }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 5.2, 0);
    } else if (enterEffect === 'carousel-up') {
      tl.fromTo(slot, { yPercent: 100 }, { yPercent: 0, duration: 0.46, ease: '${easeTokens.cameraInOut}' }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 0, 5.2);
    } else if (enterEffect === 'carousel-down') {
      tl.fromTo(slot, { yPercent: -100 }, { yPercent: 0, duration: 0.46, ease: '${easeTokens.cameraInOut}' }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 0, 5.2);
    } else if (enterEffect === 'iris-reveal') {
      attachIrisReveal(clipStart, 0.46, false, hasClipExit);
    } else if (enterEffect === 'zoom-through') {
      tl.fromTo(slot, { scale: 0.90, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.42, ease: '${easeTokens.snapSettle}' }, clipStart);
    } else if (enterEffect === 'page-peel') {
      attachPagePeel(clipStart, 0.48, false, hasClipExit);
    } else if (enterEffect === 'caret-wipe') {
      attachCaretWipe(clipStart, 0.54, false, hasClipExit);
    } else if (enterEffect === 'line-carry') {
      attachLineCarry(clipStart, 0.62, false, hasClipExit);
    } else if (enterEffect === 'pullback-cool') {
      tl.fromTo(
        slot,
        { scale: 0.90, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.78, ease: '${easeTokens.softLand}' },
        clipStart
      );
    } else if (enterEffect === 'crash-zoom-punch') {
      attachCrashZoomPunch(clipStart, hasTransformExit);
    } else if (enterEffect === 'rack-focus') {
      tl.fromTo(
        slot,
        { scale: 0.90, opacity: 0, filter: 'blur(10px)' },
        { scale: 1, opacity: 1, filter: 'blur(0px)', duration: 0.48, ease: '${easeTokens.snapSettle}' },
        clipStart
      );
      tl.set(slot, { filter: 'none' }, clipStart + 0.48);
    } else if (enterEffect === 'drop-from-top') {
      tl.fromTo(slot, { yPercent: -106 }, { yPercent: 0, duration: 0.46, ease: '${easeTokens.snapSettle}' }, clipStart);
    } else if (enterEffect === 'slide-left-in') {
      tl.fromTo(slot, { xPercent: -112 }, { xPercent: 0, duration: 0.38, ease: '${easeTokens.snapSettle}' }, clipStart);
    } else if (enterEffect === 'slide-right-in') {
      tl.fromTo(slot, { xPercent: 112 }, { xPercent: 0, duration: 0.38, ease: '${easeTokens.snapSettle}' }, clipStart);
    } else if (enterEffect === 'wipe-up') {
      tl.fromTo(
        slot,
        { clipPath: 'inset(100% 0% 0% 0%)', yPercent: 4 },
        { clipPath: 'inset(0% 0% 0% 0%)', yPercent: 0, duration: 0.36, ease: '${easeTokens.softLand}' },
        clipStart
      );
    } else if (enterEffect === 'wipe-left') {
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.36, ease: '${easeTokens.softLand}' },
        clipStart
      );
    } else if (enterEffect === 'wipe-right') {
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 100%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.36, ease: '${easeTokens.softLand}' },
        clipStart
      );
    }

    // 3. Physical exit motion (exits faster than entrance via accelerated exit curve)
    if (sharedOut) {
      ${includeSharedTransition ? 'attachSharedTransition(sharedOut, false);' : ''}
    } else if (exitEffect === 'curtain-up') {
      var curtainDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)', yPercent: 0 },
        { clipPath: 'inset(0% 0% 100% 0%)', yPercent: -4, duration: curtainDur, ease: 'expo.inOut', immediateRender: false },
        clip.endSec
      );
      if (!endsAtStageEnd) {
        tl.set(slot, { opacity: 0 }, effectiveEnd);
      }
    } else if (clip.holdBehindExpand) {
      if (!endsAtStageEnd) {
        tl.set(slot, { opacity: 0 }, effectiveEnd);
      }
    } else if (exitEffect === 'carousel-left' && !endsAtStageEnd) {
      var clDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { xPercent: 0 },
        { xPercent: -100, duration: clDur, ease: '${easeTokens.cameraInOut}', immediateRender: false },
        clip.endSec
      );
      attachSwipeBlur(clip.endSec, clDur, 5.2, 0);
      tl.set(slot, { opacity: 0 }, effectiveEnd);
    } else if (exitEffect === 'carousel-right' && !endsAtStageEnd) {
      var crDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { xPercent: 0 },
        { xPercent: 100, duration: crDur, ease: '${easeTokens.cameraInOut}', immediateRender: false },
        clip.endSec
      );
      attachSwipeBlur(clip.endSec, crDur, 5.2, 0);
      tl.set(slot, { opacity: 0 }, effectiveEnd);
    } else if (exitEffect === 'carousel-up' && !endsAtStageEnd) {
      var cuDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { yPercent: 0 },
        { yPercent: -100, duration: cuDur, ease: '${easeTokens.cameraInOut}', immediateRender: false },
        clip.endSec
      );
      attachSwipeBlur(clip.endSec, cuDur, 0, 5.2);
      tl.set(slot, { opacity: 0 }, effectiveEnd);
    } else if (exitEffect === 'carousel-down' && !endsAtStageEnd) {
      var cdDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { yPercent: 0 },
        { yPercent: 100, duration: cdDur, ease: '${easeTokens.cameraInOut}', immediateRender: false },
        clip.endSec
      );
      attachSwipeBlur(clip.endSec, cdDur, 0, 5.2);
      tl.set(slot, { opacity: 0 }, effectiveEnd);
    } else if (exitEffect === 'iris-reveal') {
      var irExitDur = Math.min(0.42, clipDur * 0.26);
      attachIrisReveal(Math.max(clipStart + 0.1, clip.endSec - irExitDur), irExitDur, true, false);
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'zoom-through') {
      var ztDur = Math.min(0.28, clipDur * 0.22);
      tl.fromTo(
        slot,
        { scale: 1, opacity: 1 },
        { scale: 1.08, opacity: 0, duration: ztDur, ease: '${easeTokens.accelExit}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - ztDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'rack-focus') {
      var rfExitDur = Math.min(0.40, clipDur * 0.25);
      tl.fromTo(
        slot,
        { scale: 1, opacity: 1, filter: 'blur(0px)' },
        { scale: 1.15, opacity: 0, filter: 'blur(11px)', duration: rfExitDur, ease: '${easeTokens.accelExit}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - rfExitDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0, filter: 'none' }, clip.endSec);
    } else if (exitEffect === 'page-peel') {
      var ppExitDur = Math.min(0.42, clipDur * 0.26);
      attachPagePeel(Math.max(clipStart + 0.1, clip.endSec - ppExitDur), ppExitDur, true, false);
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'caret-wipe') {
      var cwExitDur = Math.min(0.42, clipDur * 0.26);
      attachCaretWipe(Math.max(clipStart + 0.1, clip.endSec - cwExitDur), cwExitDur, true, false);
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'line-carry') {
      var lcExitDur = Math.min(0.38, clipDur * 0.24);
      attachLineCarry(Math.max(clipStart + 0.1, clip.endSec - lcExitDur), lcExitDur, true, false);
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'pullback-cool') {
      var pcExitDur = Math.min(0.38, clipDur * 0.25);
      tl.fromTo(
        slot,
        { scale: 1, opacity: 1 },
        { scale: 0.96, opacity: 0, duration: pcExitDur, ease: '${easeTokens.softLand}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - pcExitDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'crash-zoom-punch') {
      var czExitDur = Math.min(0.20, clipDur * 0.20);
      tl.fromTo(
        slot,
        { scale: 1, opacity: 1 },
        { scale: 1.22, opacity: 0, duration: czExitDur, ease: 'power3.in', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - czExitDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'slide-left-out') {
      var slDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { xPercent: 0 },
        { xPercent: -115, duration: slDur, ease: '${easeTokens.accelExit}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - slDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'slide-right-out') {
      var srDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { xPercent: 0 },
        { xPercent: 115, duration: srDur, ease: '${easeTokens.accelExit}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - srDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'wipe-up') {
      var wuDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)', yPercent: 0 },
        { clipPath: 'inset(0% 0% 100% 0%)', yPercent: -3, duration: wuDur, ease: '${easeTokens.accelExit}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - wuDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'wipe-left') {
      var wlDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)' },
        { clipPath: 'inset(0% 100% 0% 0%)', duration: wlDur, ease: '${easeTokens.accelExit}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - wlDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'wipe-right') {
      var wrDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 100%)', duration: wrDur, ease: '${easeTokens.accelExit}', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - wrDur)
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'fade') {
      var fadeDur = Math.max(0.05, Math.min(clip.exitFadeSec || 0.25, clipDur * 0.25));
      tl.fromTo(
        slot,
        { opacity: 1 },
        { opacity: 0, duration: fadeDur, ease: 'power2.in', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - fadeDur)
      );
    } else if (!endsAtStageEnd) {
      tl.set(slot, { opacity: 0 }, clip.endSec);
    }

    var mergedProps = Object.assign({}, clip.props || {});

    var factory = window.KF && window.KF[clip.componentId];
    if (typeof factory !== 'function') {
      throw new Error('[Studio Compiler] 组件未注册：' + clip.componentId);
    }
    var kfOpts = {
      id: clip.id,
      mount: slot,
      tl: tl,
      at: clipStart,
      dur: animDur,
      ratio: clip.rect.ratio,
      props: mergedProps
    };
    if (clip.variant) {
      kfOpts.variant = clip.variant;
    }
    factory(kfOpts);
  });
`;
}
