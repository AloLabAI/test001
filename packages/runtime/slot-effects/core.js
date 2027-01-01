/**
 * Core B-roll slot mounter & physical directional enter/exit choreography engine.
 * Delegates optional heavy effects (`attachSharedTransition`, `attachCaretWipe`,
 * `attachLineCarry`, `attachCrashZoomPunch`) to tree-shaken sibling files in
 * `packages/runtime/slot-effects/`.
 *
 * Standalone static JS file syntax-checked by `cli/tools/validate-project.mjs`.
 */
function mountAllBrollSlots(tl, STAGE_DATA, easeTokens) {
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

    var slotCtx = {
      tl: tl,
      slot: slot,
      clip: clip,
      STAGE_DATA: STAGE_DATA,
      clipStart: clipStart,
      effectiveEnd: effectiveEnd,
      endsAtStageEnd: endsAtStageEnd,
      enterEffect: enterEffect,
      sharedIn: sharedIn,
      sharedOut: sharedOut,
      carouselBlur: carouselBlur,
    };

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
        startAt,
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
        startAt,
      );
    }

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
        startAt,
      );
    }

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
      if (typeof attachSharedTransition === 'function') {
        attachSharedTransition(slotCtx, sharedIn, true);
      }
    } else if (enterEffect === 'push-from-left') {
      tl.fromTo(slot, { xPercent: -108 }, { xPercent: 0, duration: 0.46, ease: easeTokens.cameraInOut }, clipStart);
    } else if (enterEffect === 'push-from-right') {
      tl.fromTo(slot, { xPercent: 108 }, { xPercent: 0, duration: 0.46, ease: easeTokens.cameraInOut }, clipStart);
    } else if (enterEffect === 'carousel-left') {
      tl.fromTo(slot, { xPercent: 100 }, { xPercent: 0, duration: 0.46, ease: easeTokens.cameraInOut }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 5.2, 0);
    } else if (enterEffect === 'carousel-right') {
      tl.fromTo(slot, { xPercent: -100 }, { xPercent: 0, duration: 0.46, ease: easeTokens.cameraInOut }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 5.2, 0);
    } else if (enterEffect === 'carousel-up') {
      tl.fromTo(slot, { yPercent: 100 }, { yPercent: 0, duration: 0.46, ease: easeTokens.cameraInOut }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 0, 5.2);
    } else if (enterEffect === 'carousel-down') {
      tl.fromTo(slot, { yPercent: -100 }, { yPercent: 0, duration: 0.46, ease: easeTokens.cameraInOut }, clipStart);
      attachSwipeBlur(clipStart, 0.46, 0, 5.2);
    } else if (enterEffect === 'iris-reveal') {
      attachIrisReveal(clipStart, 0.46, false, hasClipExit);
    } else if (enterEffect === 'zoom-through') {
      tl.fromTo(
        slot,
        { scale: 0.9, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.42, ease: easeTokens.snapSettle },
        clipStart,
      );
    } else if (enterEffect === 'page-peel') {
      attachPagePeel(clipStart, 0.48, false, hasClipExit);
    } else if (enterEffect === 'caret-wipe') {
      if (typeof attachCaretWipe === 'function') {
        attachCaretWipe(slotCtx, clipStart, 0.54, false, hasClipExit);
      }
    } else if (enterEffect === 'line-carry') {
      if (typeof attachLineCarry === 'function') {
        attachLineCarry(slotCtx, clipStart, 0.62, false, hasClipExit);
      }
    } else if (enterEffect === 'pullback-cool') {
      tl.fromTo(
        slot,
        { scale: 0.9, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.78, ease: easeTokens.softLand },
        clipStart,
      );
    } else if (enterEffect === 'crash-zoom-punch') {
      if (typeof attachCrashZoomPunch === 'function') {
        attachCrashZoomPunch(slotCtx, clipStart, hasTransformExit);
      }
    } else if (enterEffect === 'rack-focus') {
      tl.fromTo(
        slot,
        { scale: 0.9, opacity: 0, filter: 'blur(10px)' },
        { scale: 1, opacity: 1, filter: 'blur(0px)', duration: 0.48, ease: easeTokens.snapSettle },
        clipStart,
      );
      tl.set(slot, { filter: 'none' }, clipStart + 0.48);
    } else if (enterEffect === 'drop-from-top') {
      tl.fromTo(slot, { yPercent: -106 }, { yPercent: 0, duration: 0.46, ease: easeTokens.snapSettle }, clipStart);
    } else if (enterEffect === 'slide-left-in') {
      tl.fromTo(slot, { xPercent: -112 }, { xPercent: 0, duration: 0.38, ease: easeTokens.snapSettle }, clipStart);
    } else if (enterEffect === 'slide-right-in') {
      tl.fromTo(slot, { xPercent: 112 }, { xPercent: 0, duration: 0.38, ease: easeTokens.snapSettle }, clipStart);
    } else if (enterEffect === 'wipe-up') {
      tl.fromTo(
        slot,
        { clipPath: 'inset(100% 0% 0% 0%)', yPercent: 4 },
        { clipPath: 'inset(0% 0% 0% 0%)', yPercent: 0, duration: 0.36, ease: easeTokens.softLand },
        clipStart,
      );
    } else if (enterEffect === 'wipe-left') {
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.36, ease: easeTokens.softLand },
        clipStart,
      );
    } else if (enterEffect === 'wipe-right') {
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 100%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.36, ease: easeTokens.softLand },
        clipStart,
      );
    }

    // 3. Physical exit motion (exits faster than entrance via accelerated exit curve)
    if (sharedOut) {
      if (typeof attachSharedTransition === 'function') {
        attachSharedTransition(slotCtx, sharedOut, false);
      }
    } else if (exitEffect === 'curtain-up') {
      var curtainDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)', yPercent: 0 },
        { clipPath: 'inset(0% 0% 100% 0%)', yPercent: -4, duration: curtainDur, ease: 'expo.inOut', immediateRender: false },
        clip.endSec,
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
        { xPercent: -100, duration: clDur, ease: easeTokens.cameraInOut, immediateRender: false },
        clip.endSec,
      );
      attachSwipeBlur(clip.endSec, clDur, 5.2, 0);
      tl.set(slot, { opacity: 0 }, effectiveEnd);
    } else if (exitEffect === 'carousel-right' && !endsAtStageEnd) {
      var crDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { xPercent: 0 },
        { xPercent: 100, duration: crDur, ease: easeTokens.cameraInOut, immediateRender: false },
        clip.endSec,
      );
      attachSwipeBlur(clip.endSec, crDur, 5.2, 0);
      tl.set(slot, { opacity: 0 }, effectiveEnd);
    } else if (exitEffect === 'carousel-up' && !endsAtStageEnd) {
      var cuDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { yPercent: 0 },
        { yPercent: -100, duration: cuDur, ease: easeTokens.cameraInOut, immediateRender: false },
        clip.endSec,
      );
      attachSwipeBlur(clip.endSec, cuDur, 0, 5.2);
      tl.set(slot, { opacity: 0 }, effectiveEnd);
    } else if (exitEffect === 'carousel-down' && !endsAtStageEnd) {
      var cdDur = Math.max(0.1, effectiveEnd - clip.endSec);
      tl.fromTo(
        slot,
        { yPercent: 0 },
        { yPercent: 100, duration: cdDur, ease: easeTokens.cameraInOut, immediateRender: false },
        clip.endSec,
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
        { scale: 1.08, opacity: 0, duration: ztDur, ease: easeTokens.accelExit, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - ztDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'rack-focus') {
      var rfExitDur = Math.min(0.4, clipDur * 0.25);
      tl.fromTo(
        slot,
        { scale: 1, opacity: 1, filter: 'blur(0px)' },
        { scale: 1.15, opacity: 0, filter: 'blur(11px)', duration: rfExitDur, ease: easeTokens.accelExit, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - rfExitDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0, filter: 'none' }, clip.endSec);
    } else if (exitEffect === 'page-peel') {
      var ppExitDur = Math.min(0.42, clipDur * 0.26);
      attachPagePeel(Math.max(clipStart + 0.1, clip.endSec - ppExitDur), ppExitDur, true, false);
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'caret-wipe') {
      var cwExitDur = Math.min(0.42, clipDur * 0.26);
      if (typeof attachCaretWipe === 'function') {
        attachCaretWipe(slotCtx, Math.max(clipStart + 0.1, clip.endSec - cwExitDur), cwExitDur, true, false);
      }
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'line-carry') {
      var lcExitDur = Math.min(0.38, clipDur * 0.24);
      if (typeof attachLineCarry === 'function') {
        attachLineCarry(slotCtx, Math.max(clipStart + 0.1, clip.endSec - lcExitDur), lcExitDur, true, false);
      }
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'pullback-cool') {
      var pcExitDur = Math.min(0.38, clipDur * 0.25);
      tl.fromTo(
        slot,
        { scale: 1, opacity: 1 },
        { scale: 0.96, opacity: 0, duration: pcExitDur, ease: easeTokens.softLand, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - pcExitDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'crash-zoom-punch') {
      var czExitDur = Math.min(0.2, clipDur * 0.2);
      tl.fromTo(
        slot,
        { scale: 1, opacity: 1 },
        { scale: 1.22, opacity: 0, duration: czExitDur, ease: 'power3.in', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - czExitDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'slide-left-out') {
      var slDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { xPercent: 0 },
        { xPercent: -115, duration: slDur, ease: easeTokens.accelExit, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - slDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'slide-right-out') {
      var srDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { xPercent: 0 },
        { xPercent: 115, duration: srDur, ease: easeTokens.accelExit, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - srDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'wipe-up') {
      var wuDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)', yPercent: 0 },
        { clipPath: 'inset(0% 0% 100% 0%)', yPercent: -3, duration: wuDur, ease: easeTokens.accelExit, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - wuDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'wipe-left') {
      var wlDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)' },
        { clipPath: 'inset(0% 100% 0% 0%)', duration: wlDur, ease: easeTokens.accelExit, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - wlDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'wipe-right') {
      var wrDur = Math.min(0.26, clipDur * 0.22);
      tl.fromTo(
        slot,
        { clipPath: 'inset(0% 0% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 100%)', duration: wrDur, ease: easeTokens.accelExit, immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - wrDur),
      );
      if (!endsAtStageEnd) tl.set(slot, { opacity: 0 }, clip.endSec);
    } else if (exitEffect === 'fade') {
      var fadeDur = Math.max(0.05, Math.min(clip.exitFadeSec || 0.25, clipDur * 0.25));
      tl.fromTo(
        slot,
        { opacity: 1 },
        { opacity: 0, duration: fadeDur, ease: 'power2.in', immediateRender: false },
        Math.max(clipStart + 0.1, clip.endSec - fadeDur),
      );
    } else if (!endsAtStageEnd) {
      tl.set(slot, { opacity: 0 }, clip.endSec);
    }

    var mergedProps = Object.assign({}, clip.props || {});

    var factory = window.KF && window.KF[clip.componentId];
    if (typeof factory !== 'function') {
      throw new Error('[Studio Compiler] 组件未注册：' + clip.componentId);
    }
    var fullClipDur = Math.max(0.2, effectiveEnd - clipStart);
    var kfOpts = {
      id: clip.id,
      mount: slot,
      tl: tl,
      at: clipStart,
      dur: animDur,
      clipDur: fullClipDur,
      ratio: clip.rect.ratio,
      props: mergedProps,
    };
    if (clip.variant) {
      kfOpts.variant = clip.variant;
    }
    factory(kfOpts);
  });
}
