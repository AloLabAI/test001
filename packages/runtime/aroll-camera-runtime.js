/**
 * Deterministic A-roll camera viewport runtime controller (`#aroll-camera`).
 * Extracted from TS template literal into a standalone static JS file so
 * `cli/tools/validate-project.mjs` syntax-checks it via `vm.Script`.
 *
 * Requires `window.KFARollCameraMath` (`packages/runtime/aroll-camera-math.js`).
 */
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
      spriteApi.getMediaMode() === 'sprite-preview',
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

  var clock = { t: 0 };
  var lastCamKey = '';
  var camMath = window.KFARollCameraMath;

  function renderCamera() {
    var t = clock.t;
    var srcAspect =
      video.videoWidth > 0 && video.videoHeight > 0
        ? video.videoWidth / video.videoHeight
        : aRollProxyManifest && aRollProxyManifest.tileW > 0 && aRollProxyManifest.tileH > 0
          ? aRollProxyManifest.tileW / aRollProxyManifest.tileH
          : 16 / 9;

    var ev = camMath.evaluateCameraFrameAt(schedule, focus, srcAspect, t);
    var x = ev.box.xPct;
    var y = ev.box.yPct;
    var w = ev.box.wPct;
    var h = ev.box.hPct;
    var r = ev.box.radiusPx;
    var fl = ev.box.featherLeftPct;
    var fr = ev.box.featherRightPct;
    var ft = ev.box.featherTopPct;
    var fb = ev.box.featherBottomPct;
    var activeObjPos = (ev.media.objPosX * 100).toFixed(2) + '% ' + (ev.media.objPosY * 100).toFixed(2) + '%';
    var visOpacity = ev.opacity;
    var tfStr =
      'translate(' + ev.media.txPct.toFixed(3) + '%, ' + ev.media.tyPct.toFixed(3) + '%) scale(' + ev.media.finalScale.toFixed(4) + ')';
    var tfOrigin = (ev.media.effFocusX * 100).toFixed(2) + '% ' + (ev.media.effFocusY * 100).toFixed(2) + '%';
    var fltStr = ev.media.blurPx >= 0.12 ? 'blur(' + ev.media.blurPx.toFixed(2) + 'px)' : '';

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
    0,
  );
  if (typeof video.addEventListener === 'function') {
    video.addEventListener('loadedmetadata', renderCamera);
  }
  renderCamera();
}
