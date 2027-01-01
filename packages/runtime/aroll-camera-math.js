/**
 * Shared Deterministic A-Roll Camera Math (MIT, zero-build).
 * Single source of truth consumed identically by:
 *  - Browser stage runtime (`packages/compiler/src/aroll-camera.ts`)
 *  - Node / FFmpeg hybrid renderer (`packages/compiler/src/aroll-camera-math.ts`)
 */
(function (root) {
  'use strict';

  var REFRAME_SLIDE_DUR_SEC = 0.46;

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    var u = 1 - t;
    return 1 - u * u * u;
  }

  function easeOutQuart(t) {
    var u = 1 - t;
    return 1 - u * u * u * u;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function crashZoomMoveScale(localT, baseScale) {
    var restMul = baseScale <= 1.01 ? 1.18 : 1.08;
    var peakMul = baseScale <= 1.01 ? 1.24 : 1.13;
    var pushDur = 0.2; // 6f @ 30fps strong ease-in crash zoom
    if (localT < pushDur) {
      var u = clamp01(localT / pushDur);
      var p = u * u * u;
      return Math.exp(lerp(Math.log(1.0), Math.log(peakMul), p));
    }
    var dtFrames = (localT - pushDur) * 30;
    var rebound =
      (peakMul - restMul) * Math.exp(-dtFrames / 2.2) * Math.cos((Math.PI * dtFrames) / 5.2);
    return Math.max(1.0, restMul + (Math.abs(rebound) < 0.0008 ? 0 : rebound));
  }

  function evalSingleMove(move, localT, spanDur, baseScale, fromScale, fromPanX, focus) {
    var spanP = clamp01(localT / Math.max(0.001, spanDur));
    var sc = 1;
    var panX = 0;
    var blur = 0;

    if (move === 'static') {
      var settleU = easeOutCubic(clamp01(localT / 0.3));
      sc = lerp(fromScale, 1.0, settleU);
      panX = lerp(fromPanX, 0, settleU);
    } else if (move === 'slow-push') {
      var pushTarget = Math.min(1.18, Math.max(1.06, fromScale + 0.06));
      sc = lerp(fromScale, pushTarget, spanP);
      panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.4)));
    } else if (move === 'slow-pull') {
      var pullStart = Math.max(fromScale, 1.06);
      sc = lerp(pullStart, 1.0, spanP);
      panX = lerp(fromPanX, 0, spanP);
    } else if (move === 'slow-pan') {
      sc = Math.max(fromScale, 1.08);
      panX = lerp(-2.4, 2.4, spanP);
    } else if (move === 'push-pan-left' || move === 'push-pan-right') {
      var pushEase = easeOutCubic(clamp01(localT / 0.48));
      sc = lerp(fromScale, 1.18, pushEase) + lerp(0, 0.03, spanP);
      var targetPan = ((move === 'push-pan-left' ? 0.28 : 0.72) - focus.x) * 100;
      panX = lerp(fromPanX, targetPan, pushEase);
    } else if (move === 'crash-zoom-punch') {
      sc = crashZoomMoveScale(localT, baseScale);
      panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.2)));
      if (localT > 0.05 && localT < 0.198) {
        var cu = clamp01((localT - 0.05) / 0.148);
        blur = Math.sin(Math.PI * cu) * 2.2 * cu;
      }
    } else if (move === 'punch-in') {
      var targetIn = baseScale <= 1.01 ? 1.12 : 1.0;
      sc =
        fromScale === 1.0
          ? targetIn
          : lerp(fromScale, targetIn, easeOutCubic(clamp01(localT / 0.22)));
      panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.22)));
    } else if (move === 'punch-out') {
      var startOut = Math.max(fromScale, 1.08);
      sc = lerp(startOut, 1.0, easeOutCubic(clamp01(localT / 0.28)));
      panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.28)));
    }

    return { scale: sc, panX: panX, blur: blur };
  }

  function evalSegmentMove(seg, localT, segDur, focus) {
    var beats = seg.cameraBeats;
    if (!Array.isArray(beats) || beats.length === 0) {
      return evalSingleMove(seg.cameraMove, localT, segDur, seg.rect.scale, 1.0, 0, focus);
    }

    var stages = [];
    if (beats[0].atSec > 0.001) {
      stages.push({
        start: 0,
        end: beats[0].atSec,
        move: seg.cameraMove || 'static',
        isFirst: true,
      });
    }
    for (var bi = 0; bi < beats.length; bi += 1) {
      var b = beats[bi];
      var nextStart = bi < beats.length - 1 ? beats[bi + 1].atSec : segDur;
      var span =
        typeof b.durSec === 'number' && b.durSec > 0
          ? Math.min(nextStart - b.atSec, b.durSec)
          : Math.max(0.05, nextStart - b.atSec);
      stages.push({
        start: b.atSec,
        end: Math.max(b.atSec + 0.05, nextStart),
        dur: Math.max(0.05, span),
        move: b.move,
        isFirst: bi === 0 && stages.length === 0,
      });
    }

    var curSc = 1.0;
    var curPan = 0;
    for (var si = 0; si < stages.length; si += 1) {
      var st = stages[si];
      var stDur = st.dur || Math.max(0.05, st.end - st.start);
      if (localT >= st.end && si < stages.length - 1) {
        var endState = evalSingleMove(
          st.move,
          stDur,
          stDur,
          seg.rect.scale,
          st.isFirst ? 1.0 : curSc,
          st.isFirst ? 0 : curPan,
          focus,
        );
        curSc = endState.scale;
        curPan = endState.panX;
        continue;
      }
      var lt = Math.max(0, localT - st.start);
      return evalSingleMove(
        st.move,
        lt,
        stDur,
        seg.rect.scale,
        st.isFirst ? 1.0 : curSc,
        st.isFirst ? 0 : curPan,
        focus,
      );
    }
    return { scale: curSc, panX: curPan, blur: 0 };
  }

  function endMoveStateOf(seg, focus) {
    var segDur = Math.max(0.05, seg.endSec - seg.startSec);
    return evalSegmentMove(seg, segDur, segDur, focus);
  }

  function evaluateCameraFrameAt(schedule, focus, srcAspect, t) {
    if (!schedule || !schedule.length) {
      return {
        visible: true,
        opacity: 1,
        box: {
          xPct: 0,
          yPct: 0,
          wPct: 100,
          hPct: 100,
          radiusPx: 0,
          featherLeftPct: 0,
          featherRightPct: 0,
          featherTopPct: 0,
          featherBottomPct: 0,
        },
        media: {
          objPosX: focus.x,
          objPosY: focus.y,
          effFocusX: focus.x,
          effFocusY: focus.y,
          txPct: 0,
          tyPct: 0,
          finalScale: 1,
          blurPx: 0,
        },
      };
    }

    var idx = 0;
    for (var i = 0; i < schedule.length; i += 1) {
      if (t >= schedule[i].startSec) idx = i;
    }
    var cur = schedule[idx];
    var prev = idx > 0 ? schedule[idx - 1] : cur;
    var localT = Math.max(0, t - cur.startSec);
    var segDur = Math.max(0.001, cur.endSec - cur.startSec);

    var blend = 1;
    if (idx > 0 && cur.transitionIn === 'reframe-slide') {
      blend = easeInOutCubic(clamp01(localT / REFRAME_SLIDE_DUR_SEC));
    }

    var xPct = lerp(prev.rect.x, cur.rect.x, blend);
    var yPct = lerp(prev.rect.y, cur.rect.y, blend);
    var wPct = lerp(prev.rect.w, cur.rect.w, blend);
    var hPct = lerp(prev.rect.h, cur.rect.h, blend);
    var radiusPx = lerp(prev.rect.radiusPx, cur.rect.radiusPx, blend);
    var featherLeftPct = lerp(prev.rect.featherLeftPct || 0, cur.rect.featherLeftPct || 0, blend);
    var featherRightPct = lerp(prev.rect.featherRightPct || 0, cur.rect.featherRightPct || 0, blend);
    var featherTopPct = lerp(prev.rect.featherTopPct || 0, cur.rect.featherTopPct || 0, blend);
    var featherBottomPct = lerp(
      prev.rect.featherBottomPct || 0,
      cur.rect.featherBottomPct || 0,
      blend,
    );

    var curMoveState = evalSegmentMove(cur, localT, segDur, focus);
    var wipeSettleScale = 1;
    if (idx > 0 && !prev.rect.visible && cur.rect.visible && cur.transitionIn === 'chapter-wipe') {
      wipeSettleScale = lerp(1.07, 1.0, easeOutQuart(clamp01(localT / 0.48)));
    }

    var prevEndState = idx > 0 ? endMoveStateOf(prev, focus) : { scale: 1, panX: 0, blur: 0 };
    var prevFinalScale = prev.rect.scale * prevEndState.scale;
    var curFinalScale = cur.rect.scale * curMoveState.scale * wipeSettleScale;
    var finalScale = lerp(prevFinalScale, curFinalScale, blend);

    var prevPip = prev.rect.w < 45 && prev.rect.h < 45 ? 1 : 0;
    var curPip = cur.rect.w < 45 && cur.rect.h < 45 ? 1 : 0;
    var pipBlend = lerp(prevPip, curPip, blend);
    var prevCircle = prevPip && prev.rect.radiusPx > 55 ? 1 : 0;
    var curCircle = curPip && cur.rect.radiusPx > 55 ? 1 : 0;
    var circleBlend = lerp(prevCircle, curCircle, blend);

    var safeSrcAspect = Number.isFinite(srcAspect) && srcAspect > 0.05 ? srcAspect : 16 / 9;
    var circleObjPosX = focus.x;
    var circleObjPosY = focus.y;
    var bxFocusAtCircle = focus.x;
    var byFocusAtCircle = focus.y;
    var targetCircleY = 0.35;

    if (safeSrcAspect > 1.05) {
      circleObjPosX = clamp((safeSrcAspect * focus.x - 0.5) / (safeSrcAspect - 1), 0, 1);
      bxFocusAtCircle = safeSrcAspect * focus.x - (safeSrcAspect - 1) * circleObjPosX;
    } else if (safeSrcAspect < 0.95) {
      var vRatio = 1 / Math.max(0.1, safeSrcAspect);
      circleObjPosY = clamp((vRatio * focus.y - targetCircleY) / (vRatio - 1), 0, 1);
      byFocusAtCircle = vRatio * focus.y - (vRatio - 1) * circleObjPosY;
    }

    var objPosX = lerp(focus.x, circleObjPosX, circleBlend);
    var objPosY = lerp(focus.y, circleObjPosY, circleBlend);
    var effFocusX = lerp(focus.x, bxFocusAtCircle, circleBlend);
    var effFocusY = lerp(focus.y, byFocusAtCircle, circleBlend);

    var prevPanX = idx > 0 ? prevEndState.panX : 0;
    var curPanX = curMoveState.panX;
    var desiredPanX = lerp(prevPanX, curPanX, blend) * (1 - pipBlend);
    var maxScaleDelta = Math.max(0, finalScale - 1);
    var txPct = clamp(
      (0.5 - effFocusX) * 100 * pipBlend + desiredPanX,
      -(1 - effFocusX) * maxScaleDelta * 100,
      effFocusX * maxScaleDelta * 100,
    );
    var tyPct = clamp(
      (targetCircleY - effFocusY) * 100 * pipBlend,
      -(1 - effFocusY) * maxScaleDelta * 100,
      effFocusY * maxScaleDelta * 100,
    );

    var opacity = cur.rect.visible ? 1 : 0;
    if (idx > 0 && prev.rect.visible !== cur.rect.visible && cur.transitionIn === 'cross-dissolve') {
      opacity = lerp(prev.rect.visible ? 1 : 0, cur.rect.visible ? 1 : 0, clamp01(localT / 0.3));
    }

    return {
      visible: opacity > 0.005,
      opacity: opacity,
      box: {
        xPct: xPct,
        yPct: yPct,
        wPct: wPct,
        hPct: hPct,
        radiusPx: radiusPx,
        featherLeftPct: featherLeftPct,
        featherRightPct: featherRightPct,
        featherTopPct: featherTopPct,
        featherBottomPct: featherBottomPct,
      },
      media: {
        objPosX: objPosX,
        objPosY: objPosY,
        effFocusX: effFocusX,
        effFocusY: effFocusY,
        txPct: txPct,
        tyPct: tyPct,
        finalScale: finalScale,
        blurPx: curMoveState.blur,
      },
    };
  }

  var api = {
    REFRAME_SLIDE_DUR_SEC: REFRAME_SLIDE_DUR_SEC,
    clamp01: clamp01,
    clamp: clamp,
    lerp: lerp,
    easeOutCubic: easeOutCubic,
    easeOutQuart: easeOutQuart,
    easeInOutCubic: easeInOutCubic,
    evaluateCameraFrameAt: evaluateCameraFrameAt,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.KFARollCameraMath = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
