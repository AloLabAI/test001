/*
  kf-sprite-player.js — 100% MIT, zero-dependency deterministic Sprite Filmstrip
  & Smart LOD Video Conform runtime.

  Modes:
  - 'sprite-preview' (default in interactive browser preview):
      Every video (including primary A-roll, live Bento windows, and 15-tile 3D walls)
      renders via lightweight chunked JPEG sprite sheets on <canvas> for instant scrubbing
      with zero hardware video decoder contention.
  - 'smart-conform' (default in headless check/snapshot/render):
      A-roll, B-roll, Bento, and focused Hero tiles conform to original full-res <video>;
      unfocused 1/15 wall tiles / defocused backdrop tiles use sprite sheets to stay well
      within 8GB RAM (--workers 1).
  - 'full-conform' (render --full-conform / variables.conform='full'):
      All video surfaces conform to original full-res <video>.
*/
(function (root) {
  'use strict';

  var VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i;
  var videoSeq = 0;

  function normalizeSrc(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  }

  function isVideoSrc(src, mediaType) {
    if (mediaType === 'video') return true;
    if (mediaType === 'image') return false;
    return typeof src === 'string' && VIDEO_EXT_RE.test(src.trim());
  }

  function isHeadlessEnv() {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return true;
    if (root && (root.__HF_VIRTUAL_TIME__ || root.__hfRenderMode)) return true;
    return false;
  }

  function getMediaMode() {
    var vars =
      root && root.__hyperframes && typeof root.__hyperframes.getVariables === 'function'
        ? root.__hyperframes.getVariables() || {}
        : {};
    if (String(vars.conform || '').toLowerCase() === 'full' || (root && root.__STUDIO_RENDER_CONFORM__ === 'full')) {
      return 'full-conform';
    }
    if (isHeadlessEnv()) {
      return 'smart-conform';
    }
    if (root && root.__STUDIO_PREVIEW_PROXY__ === false) {
      return 'smart-conform';
    }
    return 'sprite-preview';
  }

  function getProxyManifest(rawSrc) {
    var map = (root && root.__STUDIO_PROXIES__) || null;
    if (!map || !rawSrc) return null;
    var key = normalizeSrc(rawSrc);
    if (map[key]) return map[key];
    var base = key.split('/').pop();
    if (base && map['assets/' + base]) return map['assets/' + base];
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i += 1) {
      if (keys[i].split('/').pop() === base) {
        return map[keys[i]];
      }
    }
    return null;
  }

  function hasAnyProxy() {
    var map = (root && root.__STUDIO_PROXIES__) || null;
    return Boolean(map && Object.keys(map).length > 0);
  }

  function registerToggleListener(fn) {
    if (!root || typeof fn !== 'function') return;
    if (!Array.isArray(root.__STUDIO_ON_PROXY_TOGGLE__)) {
      root.__STUDIO_ON_PROXY_TOGGLE__ = [];
    }
    root.__STUDIO_ON_PROXY_TOGGLE__.push(fn);
  }

  function notifyModeChange() {
    var list = root && root.__STUDIO_ON_PROXY_TOGGLE__;
    if (!Array.isArray(list)) return;
    var mode = getMediaMode();
    for (var i = 0; i < list.length; i += 1) {
      try {
        list[i](mode);
      } catch (_e) {
        // ignore listener failure
      }
    }
  }

  function setPreviewProxyEnabled(enabled) {
    if (!root) return getMediaMode();
    root.__STUDIO_PREVIEW_PROXY__ = Boolean(enabled);
    notifyModeChange();
    return getMediaMode();
  }

  /**
   * Creates a deterministic <canvas> sprite-sheet frame player with LRU caching
   * (max 8 sheets resident in memory) and next-sheet prewarming.
   */
  function createCanvasPlayer(proxyManifest, opts) {
    var o = opts || {};
    var tileW = Math.max(16, Number(proxyManifest.tileW || 320));
    var tileH = Math.max(16, Number(proxyManifest.tileH || 180));
    var cols = Math.max(1, Number(proxyManifest.cols || 8));
    var rows = Math.max(1, Number(proxyManifest.rows || 8));
    var framesPerSheet = Math.max(1, Number(proxyManifest.framesPerSheet || cols * rows));
    var fps = Math.max(1, Number(proxyManifest.fps || 12));
    var totalFrames = Math.max(1, Number(proxyManifest.totalFrames || 1));
    var durationSec = Math.max(0.05, Number(proxyManifest.durationSec || totalFrames / fps));
    var sheets = Array.isArray(proxyManifest.sheets) ? proxyManifest.sheets : [];
    var MAX_CACHE = Math.max(2, Math.min(16, Number(o.maxCachedSheets || 8)));

    var canvas = o.canvas || (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (canvas) {
      canvas.width = tileW;
      canvas.height = tileH;
      if (o.className) canvas.className = o.className;
      if (canvas.style) {
        canvas.style.objectFit = o.fit || 'cover';
        if (o.objectPosition) canvas.style.objectPosition = o.objectPosition;
      }
    }
    var ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;

    var sheetCache = {};
    var lruOrder = [];
    var desiredFrameIdx = 0;
    var lastDrawnFrameIdx = -1;
    var lastDrawnSheetIdx = -1;

    function touchLru(idx) {
      var pos = lruOrder.indexOf(idx);
      if (pos >= 0) lruOrder.splice(pos, 1);
      lruOrder.push(idx);
      while (lruOrder.length > MAX_CACHE) {
        var evict = lruOrder.shift();
        if (evict !== undefined && evict !== lastDrawnSheetIdx) {
          delete sheetCache[evict];
        }
      }
    }

    function drawFrameFromImage(img, frameIdx, sheetIdx) {
      if (!ctx || !img) return false;
      var localIdx = frameIdx % framesPerSheet;
      var col = localIdx % cols;
      var row = Math.floor(localIdx / cols);
      try {
        ctx.drawImage(
          img,
          col * tileW,
          row * tileH,
          tileW,
          tileH,
          0,
          0,
          tileW,
          tileH
        );
        lastDrawnFrameIdx = frameIdx;
        lastDrawnSheetIdx = sheetIdx;
        return true;
      } catch (_e) {
        return false;
      }
    }

    function ensureSheet(sheetIdx, isPrewarm) {
      if (sheetIdx < 0 || sheetIdx >= sheets.length) return null;
      var cached = sheetCache[sheetIdx];
      if (cached) {
        touchLru(sheetIdx);
        return cached;
      }
      if (typeof Image === 'undefined') return null;
      var img = new Image();
      img.decoding = 'async';
      var entry = { img: img, loaded: false, failed: false };
      sheetCache[sheetIdx] = entry;
      touchLru(sheetIdx);
      img.onload = function () {
        entry.loaded = true;
        if (!isPrewarm) {
          var targetSheet = Math.floor(desiredFrameIdx / framesPerSheet);
          if (targetSheet === sheetIdx) {
            drawFrameFromImage(img, desiredFrameIdx, sheetIdx);
          }
        }
      };
      img.onerror = function () {
        entry.failed = true;
      };
      img.src = sheets[sheetIdx];
      return entry;
    }

    function computeFrameIdx(localSec, playOpts) {
      var po = playOpts || {};
      var rate = typeof po.playbackRate === 'number' && po.playbackRate > 0 ? po.playbackRate : 1;
      var offset = typeof po.startOffsetSec === 'number' && Number.isFinite(po.startOffsetSec) ? Math.max(0, po.startOffsetSec) : 0;
      var t = Math.max(0, offset + Number(localSec || 0) * rate);
      if (po.loop !== false && durationSec > 0.05) {
        t = t % durationSec;
      } else {
        t = Math.min(Math.max(0, durationSec - 1 / fps), t);
      }
      return Math.max(0, Math.min(totalFrames - 1, Math.floor(t * fps)));
    }

    function seek(localSec, playOpts) {
      var frameIdx = computeFrameIdx(localSec, playOpts);
      desiredFrameIdx = frameIdx;
      if (frameIdx === lastDrawnFrameIdx) {
        return frameIdx;
      }
      var sheetIdx = Math.floor(frameIdx / framesPerSheet);
      var entry = ensureSheet(sheetIdx, false);
      if (entry && entry.loaded && !entry.failed) {
        drawFrameFromImage(entry.img, frameIdx, sheetIdx);
      }
      if (sheetIdx + 1 < sheets.length) {
        ensureSheet(sheetIdx + 1, true);
      }
      return frameIdx;
    }

    function setObjectPosition(pos) {
      if (canvas && canvas.style && pos) {
        canvas.style.objectPosition = String(pos);
      }
    }

    // Prewarm first sheet immediately
    if (sheets.length > 0) {
      ensureSheet(0, false);
    }

    return {
      el: canvas,
      proxy: proxyManifest,
      seek: seek,
      setObjectPosition: setObjectPosition,
      computeFrameIdx: computeFrameIdx,
      getLastFrameIdx: function () { return lastDrawnFrameIdx; },
    };
  }

  var mountWindowStack = [];

  function pushMountWindow(startAt, dur) {
    var s = Number(startAt);
    var d = Number(dur);
    mountWindowStack.push({
      at: Number.isFinite(s) && s >= 0 ? s : 0,
      dur: Number.isFinite(d) && d > 0 ? d : 3,
    });
  }

  function popMountWindow() {
    if (mountWindowStack.length > 0) {
      mountWindowStack.pop();
    }
  }

  function getActiveMountWindow() {
    return mountWindowStack.length > 0 ? mountWindowStack[mountWindowStack.length - 1] : null;
  }

  /**
   * Dual-mode media surface wrapper (Sprite Preview <-> Smart/Full LOD Conform).
   * In 'sprite-preview' mode, NEVER creates a <video> decoder element unless user toggles to original.
   */
  function createMediaSurface(cfg) {
    var o = cfg || {};
    var src = String(o.src || '');
    var isVideo = isVideoSrc(src, o.mediaType);
    var fit = o.fit === 'contain' ? 'contain' : 'cover';
    var className = o.className || 'studio-media-spotlight-img';
    var activeWin = getActiveMountWindow();
    var clipStartAt =
      typeof o.clipStartAt === 'number' && Number.isFinite(o.clipStartAt) && o.clipStartAt >= 0
        ? o.clipStartAt
        : activeWin
          ? activeWin.at
          : 0;
    var clipDur = Math.max(
      0.2,
      typeof o.clipDur === 'number' && Number.isFinite(o.clipDur) && o.clipDur > 0
        ? o.clipDur
        : activeWin
          ? activeWin.dur
          : 3,
    );
    var loop = o.loop !== undefined ? Boolean(o.loop) : false;
    var defaultStartOffset = typeof o.startOffsetSec === 'number' && Number.isFinite(o.startOffsetSec) ? o.startOffsetSec : 0;
    var defaultRate = typeof o.playbackRate === 'number' && o.playbackRate > 0 ? o.playbackRate : 1;
    var isHeroOnly = Boolean(o.isHeroOnly);

    var wrap = typeof document !== 'undefined' ? document.createElement('div') : null;
    if (wrap) {
      wrap.className = 'kfs-surface';
      wrap.style.position = 'relative';
      wrap.style.isolation = 'isolate';
      wrap.style.zIndex = '0';
      wrap.style.width = '100%';
      wrap.style.height = '100%';
      wrap.style.overflow = 'hidden';
    }

    if (!isVideo) {
      var imgEl = typeof document !== 'undefined' ? document.createElement('img') : null;
      if (imgEl) {
        imgEl.className = className;
        imgEl.src = src;
        imgEl.alt = o.alt || '';
        imgEl.style.width = '100%';
        imgEl.style.height = '100%';
        imgEl.style.objectFit = fit;
        if (o.objectPosition) imgEl.style.objectPosition = o.objectPosition;
        if (wrap) wrap.appendChild(imgEl);
      }
      return {
        el: wrap || imgEl,
        mediaEl: imgEl,
        isVideo: false,
        syncAt: function () {},
        setHeroActive: function () {},
        setObjectPosition: function (pos) {
          if (imgEl && imgEl.style && pos) imgEl.style.objectPosition = String(pos);
        },
        getActiveKind: function () { return 'image'; },
      };
    }

    var proxy = getProxyManifest(src);
    var spritePlayer = null;
    var videoEl = null;
    var heroActive = false;
    var lastLocalSec = 0;
    var lastOffset = defaultStartOffset;
    var lastRate = defaultRate;
    var activeKind = 'none';

    function ensureSprite() {
      if (!proxy || spritePlayer) return spritePlayer;
      spritePlayer = createCanvasPlayer(proxy, {
        className: className,
        fit: fit,
        objectPosition: o.objectPosition,
      });
      if (spritePlayer.el && wrap) {
        spritePlayer.el.style.position = 'absolute';
        spritePlayer.el.style.inset = '0';
        spritePlayer.el.style.width = '100%';
        spritePlayer.el.style.height = '100%';
        spritePlayer.el.style.display = 'none';
        spritePlayer.el.style.zIndex = '1';
        spritePlayer.el.setAttribute('aria-hidden', 'true');
        spritePlayer.el.setAttribute('data-layout-ignore', 'true');
        wrap.appendChild(spritePlayer.el);
      }
      return spritePlayer;
    }

    function ensureVideo() {
      if (videoEl || typeof document === 'undefined') return videoEl;
      videoEl = document.createElement('video');
      videoEl.id = o.id || ('kfs-vid-' + String(Math.round(clipStartAt * 1000)) + '-' + String(++videoSeq));
      videoEl.className = className;
      videoEl.src = src;
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.preload = 'auto';
      videoEl.setAttribute('data-start', String(clipStartAt));
      videoEl.setAttribute('data-duration', String(clipDur));
      if (lastOffset > 0) {
        videoEl.setAttribute('data-media-start', String(lastOffset));
      }
      if (Math.abs(lastRate - 1) > 0.0001) {
        videoEl.setAttribute('data-playback-rate', String(lastRate));
      }
      if (loop) {
        videoEl.loop = true;
        videoEl.setAttribute('loop', '');
      }
      videoEl.style.position = 'absolute';
      videoEl.style.inset = '0';
      videoEl.style.width = '100%';
      videoEl.style.height = '100%';
      videoEl.style.objectFit = fit;
      if (o.objectPosition) videoEl.style.objectPosition = o.objectPosition;
      videoEl.style.display = 'none';
      videoEl.style.zIndex = '2';
      // In headless HyperFrames render/snapshot, HyperFrames hides <video> via visibility:hidden
      // and copies computed opacity onto its injected <img class="__render_frame__">, so opacity MUST stay 1.
      videoEl.style.opacity = isHeadlessEnv() ? '1' : '0';
      if (typeof videoEl.addEventListener === 'function') {
        var revealVideo = function () {
          if (videoEl && typeof videoEl.readyState === 'number' && videoEl.readyState >= 2) {
            videoEl.style.opacity = '1';
          }
        };
        videoEl.addEventListener('loadeddata', revealVideo);
        videoEl.addEventListener('canplay', revealVideo);
        videoEl.addEventListener('seeked', revealVideo);
      }
      if (wrap) wrap.appendChild(videoEl);
      return videoEl;
    }

    function shouldUseSprite() {
      if (!proxy) return false;
      var mode = getMediaMode();
      if (mode === 'full-conform') return false;
      if (mode === 'sprite-preview') return true;
      // smart-conform (headless render/check/snapshot):
      // Hero-only tiles stay on sprite until focused, keeping 15-tile walls fast in 8GB RAM.
      return isHeroOnly ? !heroActive : false;
    }

    function applyModeAndSync() {
      var useSprite = shouldUseSprite();
      if (useSprite) {
        var sp = ensureSprite();
        activeKind = 'sprite';
        if (sp && sp.el) sp.el.style.display = 'block';
        if (videoEl) videoEl.style.display = 'none';
        if (sp) {
          sp.seek(lastLocalSec, { loop: loop, startOffsetSec: lastOffset, playbackRate: lastRate });
        }
      } else {
        var vid = ensureVideo();
        activeKind = 'video';
        if (proxy) {
          var bgSp = ensureSprite();
          if (bgSp && bgSp.el) {
            bgSp.el.style.display = 'block';
            bgSp.seek(lastLocalSec, { loop: loop, startOffsetSec: lastOffset, playbackRate: lastRate });
          }
        } else if (spritePlayer && spritePlayer.el) {
          spritePlayer.el.style.display = 'none';
        }
        if (vid) {
          vid.style.display = 'block';
          vid.style.opacity =
            isHeadlessEnv() || (typeof vid.readyState === 'number' && vid.readyState >= 2) ? '1' : '0';
          var target = Math.max(0, lastOffset + lastLocalSec * lastRate);
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            target = loop
              ? target % vid.duration
              : Math.min(Math.max(0, vid.duration - 0.04), target);
          }
          try {
            if (vid.readyState >= 1 && Math.abs((vid.currentTime || 0) - target) > 0.016) {
              vid.currentTime = target;
            }
          } catch (_e) {
            // ignore seek before metadata in headless env
          }
        }
      }
    }

    function syncAt(localSec, startOffsetSec, playbackRate) {
      lastLocalSec = Math.max(0, Number(localSec || 0));
      if (typeof startOffsetSec === 'number' && Number.isFinite(startOffsetSec)) {
        lastOffset = Math.max(0, startOffsetSec);
        if (videoEl) {
          if (lastOffset > 0 && typeof videoEl.setAttribute === 'function') {
            videoEl.setAttribute('data-media-start', String(lastOffset));
          } else if (lastOffset <= 0 && typeof videoEl.removeAttribute === 'function') {
            videoEl.removeAttribute('data-media-start');
          }
        }
      }
      if (typeof playbackRate === 'number' && playbackRate > 0) {
        lastRate = playbackRate;
        if (videoEl) {
          if (Math.abs(lastRate - 1) > 0.0001 && typeof videoEl.setAttribute === 'function') {
            videoEl.setAttribute('data-playback-rate', String(lastRate));
          } else if (Math.abs(lastRate - 1) <= 0.0001 && typeof videoEl.removeAttribute === 'function') {
            videoEl.removeAttribute('data-playback-rate');
          }
        }
      }
      applyModeAndSync();
    }

    function setHeroActive(active) {
      var next = Boolean(active);
      if (next === heroActive) return;
      heroActive = next;
      applyModeAndSync();
    }

    function setObjectPosition(pos) {
      if (spritePlayer) spritePlayer.setObjectPosition(pos);
      if (videoEl && videoEl.style && pos) videoEl.style.objectPosition = String(pos);
    }

    function setTimelineWindow(startAt, dur) {
      clipStartAt = Math.max(0, Number(startAt) || 0);
      clipDur = Math.max(0.2, Number(dur) || clipDur);
      if (videoEl) {
        videoEl.setAttribute('data-start', String(clipStartAt));
        videoEl.setAttribute('data-duration', String(clipDur));
      }
    }

    applyModeAndSync();
    registerToggleListener(function () {
      applyModeAndSync();
    });

    return {
      el: wrap,
      mediaEl: wrap,
      isVideo: true,
      hasProxy: Boolean(proxy),
      syncAt: syncAt,
      setHeroActive: setHeroActive,
      setObjectPosition: setObjectPosition,
      setTimelineWindow: setTimelineWindow,
      getActiveKind: function () { return activeKind; },
      getVideoEl: function () { return videoEl; },
      getCanvasEl: function () { return spritePlayer ? spritePlayer.el : null; },
    };
  }

  var KFSpritePlayer = {
    version: '1.0.0',
    license: 'MIT',
    normalizeSrc: normalizeSrc,
    isVideoSrc: isVideoSrc,
    isHeadlessEnv: isHeadlessEnv,
    getMediaMode: getMediaMode,
    getProxyManifest: getProxyManifest,
    hasAnyProxy: hasAnyProxy,
    setPreviewProxyEnabled: setPreviewProxyEnabled,
    registerToggleListener: registerToggleListener,
    createCanvasPlayer: createCanvasPlayer,
    createMediaSurface: createMediaSurface,
    pushMountWindow: pushMountWindow,
    popMountWindow: popMountWindow,
    getActiveMountWindow: getActiveMountWindow,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = KFSpritePlayer;
  }
  if (root) {
    root.KFSpritePlayer = KFSpritePlayer;
  }
})(typeof window !== 'undefined' ? window : globalThis);
