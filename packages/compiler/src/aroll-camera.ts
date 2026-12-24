import { STAGING_GEOMETRY, type AspectRatio, type Timeline } from '@studio/schema';

export interface CompiledCameraKeyframe {
  segmentId: string;
  startSec: number;
  endSec: number;
  transitionIn: string;
  cameraMove: string;
  cameraBeats?: Array<{ atSec: number; move: string; durSec?: number }>;
  rect: {
    x: number;
    y: number;
    w: number;
    h: number;
    radiusPx: number;
    scale: number;
    visible: boolean;
    featherLeftPct: number;
    featherRightPct: number;
    featherTopPct: number;
    featherBottomPct: number;
  };
}

export function buildCameraSchedule(timeline: Timeline): CompiledCameraKeyframe[] {
  const ratio: AspectRatio = timeline.aspectRatio;
  return timeline.aRoll.segments.map((seg) => {
    const geom = STAGING_GEOMETRY[ratio][seg.layout];
    return {
      segmentId: seg.segmentId,
      startSec: seg.startSec,
      endSec: seg.endSec,
      transitionIn: seg.transitionIn,
      cameraMove: seg.cameraMove,
      ...(seg.cameraBeats && seg.cameraBeats.length > 0 ? { cameraBeats: seg.cameraBeats } : {}),
      rect: {
        ...geom.aroll,
        featherLeftPct: geom.aroll.featherLeftPct ?? 0,
        featherRightPct: geom.aroll.featherRightPct ?? 0,
        featherTopPct: geom.aroll.featherTopPct ?? 0,
        featherBottomPct: geom.aroll.featherBottomPct ?? 0,
      },
    };
  });
}

/**
 * Generates deterministic JS runtime code that drives the single continuous A-roll
 * video viewport (`#aroll-camera`) purely from timeline clock `t` (backward-seek exact).
 */
export function emitARollCameraScript(): string {
  return `
  function setupARollCamera(tl, totalDur, schedule, focus) {
    var box = document.getElementById('aroll-camera');
    var video = document.getElementById('a-roll-master');
    var audioProxy = document.getElementById('a-roll-audio');
    var proxyCanvas = document.getElementById('a-roll-proxy-canvas');
    var fgBox = document.getElementById('aroll-camera-fg');
    var fgVideo = document.getElementById('a-roll-fg-matte');
    var underArollLayer = document.getElementById('layer-under-aroll');
    var holeRect = document.getElementById('studio-aroll-hole-rect');
    var holeGrad = document.getElementById('studio-aroll-hole-grad');
    if (!box || !video || !schedule || !schedule.length) return;

    var qSearch = (typeof location !== 'undefined' && location.search) || '';
    var isOverlayLayer =
      qSearch.indexOf('renderLayer=overlay') >= 0 || window.__STUDIO_RENDER_LAYER__ === 'overlay';
    var isHeadlessEnv = Boolean(
      (typeof navigator !== 'undefined' && navigator.webdriver) ||
        window.__HF_VIRTUAL_TIME__ ||
        window.__hfRenderMode,
    );
    var stageRootEl = document.getElementById('root');
    if (isOverlayLayer) {
      window.__STUDIO_RENDER_LAYER__ = 'overlay';
      if (document.documentElement) {
        document.documentElement.setAttribute('data-render-layer', 'overlay');
      }
      video.removeAttribute('src');
      video.removeAttribute('data-start');
      video.removeAttribute('data-has-audio');
      video.style.display = 'none';
      if (audioProxy && audioProxy.parentNode) {
        audioProxy.parentNode.removeChild(audioProxy);
        audioProxy = null;
      }
    } else if (isHeadlessEnv && audioProxy) {
      if (!video.getAttribute('src')) {
        video.setAttribute('src', video.getAttribute('data-src') || 'assets/a-roll.mp4');
      }
      video.setAttribute('data-start', '0');
      video.setAttribute('data-has-audio', 'true');
      if (audioProxy.parentNode) {
        audioProxy.parentNode.removeChild(audioProxy);
      }
      audioProxy = null;
    } else if (!isHeadlessEnv && stageRootEl && !stageRootEl.getAttribute('data-preview-lite')) {
      stageRootEl.setAttribute('data-preview-lite', 'true');
    }

    var stageW = (typeof STAGE_DATA !== 'undefined' && STAGE_DATA.width) || 1920;
    var stageH = (typeof STAGE_DATA !== 'undefined' && STAGE_DATA.height) || 1080;

    var objPos = (focus.x * 100).toFixed(1) + '% ' + (focus.y * 100).toFixed(1) + '%';
    video.style.objectPosition = objPos;
    if (proxyCanvas) proxyCanvas.style.objectPosition = objPos;
    if (fgVideo) fgVideo.style.objectPosition = objPos;

    var spriteApi = window.KFSpritePlayer;
    var aRollProxyManifest = spriteApi && typeof spriteApi.getProxyManifest === 'function'
      ? spriteApi.getProxyManifest('assets/a-roll.mp4')
      : null;
    var aRollSpritePlayer = null;
    var proxyActive = false;

    function syncARollMediaMode() {
      lastCamKey = '';
      if (isOverlayLayer) {
        proxyActive = false;
        if (proxyCanvas) proxyCanvas.style.display = 'none';
        video.style.display = 'none';
        box.classList.add('is-overlay-hole');
        return;
      }
      var wantProxy = Boolean(
        proxyCanvas &&
        aRollProxyManifest &&
        spriteApi &&
        spriteApi.getMediaMode() === 'sprite-preview'
      );
      proxyActive = wantProxy;
      if (wantProxy) {
        if (!aRollSpritePlayer) {
          aRollSpritePlayer = spriteApi.createCanvasPlayer(aRollProxyManifest, {
            canvas: proxyCanvas,
            fit: 'cover',
            objectPosition: objPos,
          });
        }
        proxyCanvas.style.display = 'block';
        if (audioProxy) {
          // Pure-audio preview proxy handles sound: keep <video> detached (0 video decoders)
          video.style.display = 'none';
          video.removeAttribute('data-start');
          video.removeAttribute('data-has-audio');
          audioProxy.setAttribute('data-start', '0');
          audioProxy.setAttribute('data-has-audio', 'true');
        } else {
          video.style.display = 'block';
          video.style.opacity = '0.001';
        }
      } else {
        if (proxyCanvas) proxyCanvas.style.display = 'none';
        if (audioProxy) {
          audioProxy.removeAttribute('data-start');
          audioProxy.removeAttribute('data-has-audio');
          if (!video.getAttribute('src')) {
            video.setAttribute('src', video.getAttribute('data-src') || 'assets/a-roll.mp4');
          }
          video.setAttribute('data-start', '0');
          video.setAttribute('data-has-audio', 'true');
        }
        video.style.display = 'block';
        video.style.opacity = '1';
      }
    }
    syncARollMediaMode();
    if (spriteApi && typeof spriteApi.registerToggleListener === 'function') {
      spriteApi.registerToggleListener(function () {
        syncARollMediaMode();
        renderCamera();
      });
    }

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function easeOutCubic(t) { var u = 1 - t; return 1 - u * u * u; }
    function easeOutQuart(t) { var u = 1 - t; return 1 - u * u * u * u; }
    function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function crashZoomMoveScale(localT, baseScale) {
      var restMul = baseScale <= 1.01 ? 1.18 : 1.08;
      var peakMul = baseScale <= 1.01 ? 1.24 : 1.13;
      var pushDur = 0.20; // 6f @ 30fps strong ease-in crash zoom
      if (localT < pushDur) {
        var u = clamp01(localT / pushDur);
        var p = u * u * u;
        return Math.exp(lerp(Math.log(1.0), Math.log(peakMul), p));
      }
      var dtFrames = (localT - pushDur) * 30;
      var rebound = (peakMul - restMul) * Math.exp(-dtFrames / 2.2) * Math.cos((Math.PI * dtFrames) / 5.2);
      return Math.max(1.0, restMul + (Math.abs(rebound) < 0.0008 ? 0 : rebound));
    }
    function evalSingleMove(move, localT, spanDur, baseScale, fromScale, fromPanX) {
      var spanP = clamp01(localT / Math.max(0.001, spanDur));
      var sc = 1;
      var panX = 0;
      var blur = 0;
      if (move === 'static') {
        var settleU = easeOutCubic(clamp01(localT / 0.30));
        sc = lerp(fromScale, 1.0, settleU);
        panX = lerp(fromPanX, 0, settleU);
      } else if (move === 'slow-push') {
        var pushTarget = Math.min(1.18, Math.max(1.06, fromScale + 0.06));
        sc = lerp(fromScale, pushTarget, spanP);
        panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.40)));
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
        panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.20)));
        if (localT > 0.05 && localT < 0.198) {
          var cu = clamp01((localT - 0.05) / 0.148);
          blur = Math.sin(Math.PI * cu) * 2.2 * cu;
        }
      } else if (move === 'punch-in') {
        var targetIn = baseScale <= 1.01 ? 1.12 : 1.0;
        sc = fromScale === 1.0 ? targetIn : lerp(fromScale, targetIn, easeOutCubic(clamp01(localT / 0.22)));
        panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.22)));
      } else if (move === 'punch-out') {
        var startOut = Math.max(fromScale, 1.08);
        sc = lerp(startOut, 1.0, easeOutCubic(clamp01(localT / 0.28)));
        panX = lerp(fromPanX, 0, easeOutCubic(clamp01(localT / 0.28)));
      }
      return { scale: sc, panX: panX, blur: blur };
    }

    function evalSegmentMove(seg, localT, segDur) {
      var beats = seg.cameraBeats;
      if (!Array.isArray(beats) || beats.length === 0) {
        return evalSingleMove(seg.cameraMove, localT, segDur, seg.rect.scale, 1.0, 0);
      }
      var stages = [];
      if (beats[0].atSec > 0.001) {
        stages.push({ start: 0, end: beats[0].atSec, move: seg.cameraMove || 'static', isFirst: true });
      }
      for (var bi = 0; bi < beats.length; bi += 1) {
        var b = beats[bi];
        var nextStart = bi < beats.length - 1 ? beats[bi + 1].atSec : segDur;
        var span = typeof b.durSec === 'number' && b.durSec > 0 ? Math.min(nextStart - b.atSec, b.durSec) : Math.max(0.05, nextStart - b.atSec);
        stages.push({ start: b.atSec, end: Math.max(b.atSec + 0.05, nextStart), dur: Math.max(0.05, span), move: b.move, isFirst: bi === 0 && stages.length === 0 });
      }
      var curSc = 1.0;
      var curPan = 0;
      for (var si = 0; si < stages.length; si += 1) {
        var st = stages[si];
        var stDur = st.dur || Math.max(0.05, st.end - st.start);
        if (localT >= st.end && si < stages.length - 1) {
          var endState = evalSingleMove(st.move, stDur, stDur, seg.rect.scale, st.isFirst ? 1.0 : curSc, st.isFirst ? 0 : curPan);
          curSc = endState.scale;
          curPan = endState.panX;
          continue;
        }
        var lt = Math.max(0, localT - st.start);
        return evalSingleMove(st.move, lt, stDur, seg.rect.scale, st.isFirst ? 1.0 : curSc, st.isFirst ? 0 : curPan);
      }
      return { scale: curSc, panX: curPan, blur: 0 };
    }

    function endMoveStateOf(seg) {
      var segDur = Math.max(0.05, seg.endSec - seg.startSec);
      return evalSegmentMove(seg, segDur, segDur);
    }

    var REFRAME_DUR = 0.46;
    var clock = { t: 0 };
    var lastCamKey = '';

    function renderCamera() {
      var t = clock.t;
      var idx = 0;
      for (var i = 0; i < schedule.length; i += 1) {
        if (t >= schedule[i].startSec) idx = i;
      }
      var cur = schedule[idx];
      var prev = idx > 0 ? schedule[idx - 1] : cur;
      var localT = Math.max(0, t - cur.startSec);
      var segDur = Math.max(0.001, cur.endSec - cur.startSec);
      var segP = clamp01(localT / segDur);

      var blend = 1;
      if (idx > 0 && cur.transitionIn === 'reframe-slide') {
        blend = easeInOutCubic(clamp01(localT / REFRAME_DUR));
      }

      var x = lerp(prev.rect.x, cur.rect.x, blend);
      var y = lerp(prev.rect.y, cur.rect.y, blend);
      var w = lerp(prev.rect.w, cur.rect.w, blend);
      var h = lerp(prev.rect.h, cur.rect.h, blend);
      var r = lerp(prev.rect.radiusPx, cur.rect.radiusPx, blend);
      var fl = lerp(prev.rect.featherLeftPct || 0, cur.rect.featherLeftPct || 0, blend);
      var fr = lerp(prev.rect.featherRightPct || 0, cur.rect.featherRightPct || 0, blend);
      var ft = lerp(prev.rect.featherTopPct || 0, cur.rect.featherTopPct || 0, blend);
      var fb = lerp(prev.rect.featherBottomPct || 0, cur.rect.featherBottomPct || 0, blend);

      // Apply camera move modifier cleanly (supports both single cameraMove and intra-segment cameraBeats[])
      var curMoveState = evalSegmentMove(cur, localT, segDur);
      var curMoveScale = curMoveState.scale;
      var crashBlurPx = curMoveState.blur;

      // Chapter-wipe reveal: speaker is immediately 100% opaque behind lifting curtain and settles smoothly
      var wipeSettleScale = 1;
      if (idx > 0 && !prev.rect.visible && cur.rect.visible && cur.transitionIn === 'chapter-wipe') {
        wipeSettleScale = lerp(1.07, 1.0, easeOutQuart(clamp01(localT / 0.48)));
      }

      var prevEndState = idx > 0 ? endMoveStateOf(prev) : { scale: 1, panX: 0 };
      var prevFinalScale = prev.rect.scale * prevEndState.scale;
      var curFinalScale = cur.rect.scale * curMoveScale * wipeSettleScale;
      var finalScale = lerp(prevFinalScale, curFinalScale, blend);

      // Auto-center speaker face inside compact PiP circle/portrait frame OR apply full-screen push-pan / slow-pan without ever revealing black edges
      var prevPip = (prev.rect.w < 45 && prev.rect.h < 45) ? 1 : 0;
      var curPip = (cur.rect.w < 45 && cur.rect.h < 45) ? 1 : 0;
      var pipBlend = lerp(prevPip, curPip, blend);
      var prevCircle = (prevPip && prev.rect.radiusPx > 55) ? 1 : 0;
      var curCircle = (curPip && cur.rect.radiusPx > 55) ? 1 : 0;
      var circleBlend = lerp(prevCircle, curCircle, blend);

      // Exact object-position centering for circular 1:1 PiP so scale near 1.08 frames head + full shoulders with zero black edges
      var srcAspect =
        video.videoWidth > 0 && video.videoHeight > 0
          ? video.videoWidth / video.videoHeight
          : aRollProxyManifest && aRollProxyManifest.tileW > 0 && aRollProxyManifest.tileH > 0
            ? aRollProxyManifest.tileW / aRollProxyManifest.tileH
            : 16 / 9;
      var circleObjPosX = focus.x;
      var circleObjPosY = focus.y;
      var bxFocusAtCircle = focus.x;
      var byFocusAtCircle = focus.y;
      var targetCircleY = 0.35;
      if (srcAspect > 1.05) {
        circleObjPosX = clamp((srcAspect * focus.x - 0.5) / (srcAspect - 1), 0, 1);
        bxFocusAtCircle = srcAspect * focus.x - (srcAspect - 1) * circleObjPosX;
      } else if (srcAspect < 0.95) {
        var vRatio = 1 / Math.max(0.1, srcAspect);
        circleObjPosY = clamp((vRatio * focus.y - targetCircleY) / (vRatio - 1), 0, 1);
        byFocusAtCircle = vRatio * focus.y - (vRatio - 1) * circleObjPosY;
      }
      var activeObjPosX = lerp(focus.x, circleObjPosX, circleBlend);
      var activeObjPosY = lerp(focus.y, circleObjPosY, circleBlend);
      var effFocusX = lerp(focus.x, bxFocusAtCircle, circleBlend);
      var effFocusY = lerp(focus.y, byFocusAtCircle, circleBlend);
      var activeObjPos = (activeObjPosX * 100).toFixed(2) + '% ' + (activeObjPosY * 100).toFixed(2) + '%';

      var prevPanX = idx > 0 ? prevEndState.panX : 0;
      var curPanX = curMoveState.panX;
      var desiredPanX = lerp(prevPanX, curPanX, blend) * (1 - pipBlend);
      var maxScaleDelta = Math.max(0, finalScale - 1);
      var txPct = clamp(
        (0.5 - effFocusX) * 100 * pipBlend + desiredPanX,
        -(1 - effFocusX) * maxScaleDelta * 100,
        effFocusX * maxScaleDelta * 100
      );
      var tyPct = clamp(
        (targetCircleY - effFocusY) * 100 * pipBlend,
        -(1 - effFocusY) * maxScaleDelta * 100,
        effFocusY * maxScaleDelta * 100
      );

      var visOpacity = cur.rect.visible ? 1 : 0;
      if (idx > 0 && prev.rect.visible !== cur.rect.visible && cur.transitionIn === 'cross-dissolve') {
        visOpacity = lerp(prev.rect.visible ? 1 : 0, cur.rect.visible ? 1 : 0, clamp01(localT / 0.3));
      }

      var tfStr =
        'translate(' + txPct.toFixed(3) + '%, ' + tyPct.toFixed(3) + '%) scale(' + finalScale.toFixed(4) + ')';
      var tfOrigin = (effFocusX * 100).toFixed(2) + '% ' + (effFocusY * 100).toFixed(2) + '%';
      var fltStr = crashBlurPx >= 0.12 ? 'blur(' + crashBlurPx.toFixed(2) + 'px)' : '';

      var camKey = isOverlayLayer
        ? [
            x.toFixed(3),
            y.toFixed(3),
            w.toFixed(3),
            h.toFixed(3),
            r.toFixed(1),
            visOpacity.toFixed(3),
            fl.toFixed(2),
            fr.toFixed(2),
            ft.toFixed(2),
            fb.toFixed(2),
            'ov',
          ].join('|')
        : [
            x.toFixed(3),
            y.toFixed(3),
            w.toFixed(3),
            h.toFixed(3),
            r.toFixed(1),
            visOpacity.toFixed(3),
            fl.toFixed(2),
            fr.toFixed(2),
            ft.toFixed(2),
            fb.toFixed(2),
            activeObjPos,
            tfStr,
            tfOrigin,
            fltStr,
            'full',
          ].join('|');

      if (camKey === lastCamKey) {
        if (proxyCanvas && proxyActive && aRollSpritePlayer) {
          aRollSpritePlayer.seek(t, { loop: false });
        }
        return;
      }
      lastCamKey = camKey;

      if (!isOverlayLayer) {
        video.style.objectPosition = activeObjPos;
        if (proxyCanvas) proxyCanvas.style.objectPosition = activeObjPos;
        if (fgVideo) fgVideo.style.objectPosition = activeObjPos;
      }

      box.style.left = x.toFixed(3) + '%';
      box.style.top = y.toFixed(3) + '%';
      box.style.width = w.toFixed(3) + '%';
      box.style.height = h.toFixed(3) + '%';
      box.style.borderRadius = r.toFixed(1) + 'px';
      box.style.opacity = visOpacity.toFixed(3);
      box.classList.toggle('is-framed', r > 2);
      box.classList.toggle('is-circle', r > 55);

      var maskValue = '';
      if (fl > 0.2 || fr > 0.2) {
        var leftStop = fl.toFixed(2) + '%';
        var rightStop = (100 - fr).toFixed(2) + '%';
        maskValue = 'linear-gradient(90deg, ' +
          (fl > 0.2 ? 'transparent 0%, #000 ' + leftStop : '#000 0%') + ', ' +
          (fr > 0.2 ? '#000 ' + rightStop + ', transparent 100%' : '#000 100%') + ')';
      } else if (ft > 0.2 || fb > 0.2) {
        var topStop = ft.toFixed(2) + '%';
        var bottomStop = (100 - fb).toFixed(2) + '%';
        maskValue = 'linear-gradient(180deg, ' +
          (ft > 0.2 ? 'transparent 0%, #000 ' + topStop : '#000 0%') + ', ' +
          (fb > 0.2 ? '#000 ' + bottomStop + ', transparent 100%' : '#000 100%') + ')';
      }
      box.style.webkitMaskImage = maskValue;
      box.style.maskImage = maskValue;
      box.classList.toggle('is-feathered', maskValue !== '');
      if (!isOverlayLayer) {
        video.style.transform = tfStr;
        video.style.transformOrigin = tfOrigin;
        video.style.filter = fltStr;
      }
      if (proxyCanvas && proxyActive) {
        proxyCanvas.style.transform = tfStr;
        proxyCanvas.style.transformOrigin = tfOrigin;
        proxyCanvas.style.filter = fltStr;
        if (aRollSpritePlayer) {
          aRollSpritePlayer.seek(t, { loop: false });
        }
      }

      // Single-pass transparent alpha hole in #layer-under-aroll for Hybrid FFmpeg compositing
      if (isOverlayLayer && underArollLayer && holeRect) {
        if (visOpacity <= 0.005 || w <= 0.01 || h <= 0.01) {
          holeRect.setAttribute('fill-opacity', '0');
          underArollLayer.style.webkitMask = '';
          underArollLayer.style.mask = '';
        } else {
          var hx = (x / 100) * stageW;
          var hy = (y / 100) * stageH;
          var hw = (w / 100) * stageW;
          var hh = (h / 100) * stageH;
          var hr = Math.max(0, Math.min(r, hw * 0.5, hh * 0.5));
          holeRect.setAttribute('x', hx.toFixed(2));
          holeRect.setAttribute('y', hy.toFixed(2));
          holeRect.setAttribute('width', hw.toFixed(2));
          holeRect.setAttribute('height', hh.toFixed(2));
          holeRect.setAttribute('rx', hr.toFixed(2));
          holeRect.setAttribute('ry', hr.toFixed(2));
          holeRect.setAttribute('fill-opacity', visOpacity.toFixed(4));
          if (holeGrad && (fl > 0.2 || fr > 0.2 || ft > 0.2 || fb > 0.2)) {
            var isHoriz = fl > 0.2 || fr > 0.2;
            holeGrad.setAttribute('x1', '0%');
            holeGrad.setAttribute('y1', '0%');
            holeGrad.setAttribute('x2', isHoriz ? '100%' : '0%');
            holeGrad.setAttribute('y2', isHoriz ? '0%' : '100%');
            var sStart = isHoriz ? fl : ft;
            var sEnd = 100 - (isHoriz ? fr : fb);
            var stopsHtml = '';
            if (sStart > 0.2) {
              stopsHtml += '<stop offset="0%" stop-color="#ffffff"/><stop offset="' + sStart.toFixed(2) + '%" stop-color="#000000"/>';
            } else {
              stopsHtml += '<stop offset="0%" stop-color="#000000"/>';
            }
            if ((isHoriz ? fr : fb) > 0.2) {
              stopsHtml += '<stop offset="' + sEnd.toFixed(2) + '%" stop-color="#000000"/><stop offset="100%" stop-color="#ffffff"/>';
            } else {
              stopsHtml += '<stop offset="100%" stop-color="#000000"/>';
            }
            if (holeGrad.innerHTML !== stopsHtml) {
              holeGrad.innerHTML = stopsHtml;
            }
            holeRect.setAttribute('fill', 'url(#studio-aroll-hole-grad)');
          } else {
            holeRect.setAttribute('fill', '#000000');
          }
          underArollLayer.style.webkitMask = 'url(#studio-aroll-hole-mask)';
          underArollLayer.style.mask = 'url(#studio-aroll-hole-mask)';
        }
      }

      // Mirror identical camera rect & lens transform onto optional 2.5D Depth Sandwich matte foreground
      if (fgBox && fgVideo) {
        fgBox.style.left = box.style.left;
        fgBox.style.top = box.style.top;
        fgBox.style.width = box.style.width;
        fgBox.style.height = box.style.height;
        fgBox.style.borderRadius = box.style.borderRadius;
        fgBox.style.opacity = box.style.opacity;
        fgBox.style.webkitMaskImage = maskValue;
        fgBox.style.maskImage = maskValue;
        fgVideo.style.transform = video.style.transform;
        fgVideo.style.transformOrigin = video.style.transformOrigin;
        fgVideo.style.filter = fltStr;
      }
    }

    tl.fromTo(
      clock,
      { t: 0 },
      { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderCamera },
      0
    );
    if (typeof video.addEventListener === 'function') {
      video.addEventListener('loadedmetadata', renderCamera);
    }
    renderCamera();
  }
`;
}
