/**
 * Stage-level deterministic runtime controllers compiled into dist-hf/stage.js.
 * Kept as a standalone static JS file so syntax is checked by `cli/tools/validate-project.mjs`
 * instead of living inside an untyped TypeScript template string.
 *
 * Expects enclosing scope to provide `rootEl` and `isLightThemeId(id)`.
 */
function _stageClamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function _stageEaseOutCubic(v) {
  var u = 1 - _stageClamp01(v);
  return 1 - u * u * u;
}

function _isPipAvatarLayout(layout) {
  return (
    layout === 'pip-canvas' ||
    layout === 'pip-corner' ||
    layout === 'pip-canvas-right' ||
    layout === 'pip-rect-right' ||
    layout === 'pip-rect-left'
  );
}

function _buildStageDimIntervals(clips) {
  var list = [];
  if (!Array.isArray(clips)) return list;
  for (var i = 0; i < clips.length; i += 1) {
    var c = clips[i];
    if (!c || !c.stageDim) continue;
    var cfg = typeof c.stageDim === 'object' && c.stageDim !== null ? c.stageDim : {};
    var startSec = c.effectiveStartSec != null ? c.effectiveStartSec : c.startSec;
    var endSec = c.effectiveEndSec != null ? c.effectiveEndSec : c.endSec;
    if (!(endSec > startSec)) continue;
    list.push({
      startSec: startSec,
      endSec: endSec,
      opacity: typeof cfg.opacity === 'number' && isFinite(cfg.opacity) ? cfg.opacity : 0.68,
      blurPx: typeof cfg.blurPx === 'number' && isFinite(cfg.blurPx) ? cfg.blurPx : null,
      fadeInSec: typeof cfg.fadeInSec === 'number' && isFinite(cfg.fadeInSec) ? cfg.fadeInSec : 0.32,
      fadeOutSec: typeof cfg.fadeOutSec === 'number' && isFinite(cfg.fadeOutSec) ? cfg.fadeOutSec : 0.28,
      keepAvatarBright: cfg.keepAvatarBright !== false,
      joinBefore: false,
      joinAfter: false,
    });
  }
  list.sort(function (a, b) {
    return a.startSec - b.startSec;
  });
  for (var j = 0; j < list.length - 1; j += 1) {
    if (list[j + 1].startSec - list[j].endSec <= 0.08 && list[j + 1].startSec >= list[j].endSec - 0.08) {
      list[j].joinAfter = true;
      list[j + 1].joinBefore = true;
    }
  }
  return list;
}

function _evalStageDimIntervals(t, totalDur, intervals, isLightPolarity) {
  var maxProgress = 0;
  var maxAlpha = 0;
  var maxBlur = 0;
  var keepAvatar = false;
  for (var i = 0; i < intervals.length; i += 1) {
    var it = intervals[i];
    if (t < it.startSec || t > it.endSec) continue;
    var inP =
      it.joinBefore || it.fadeInSec <= 0.001
        ? 1
        : _stageEaseOutCubic(_stageClamp01((t - it.startSec) / it.fadeInSec));
    var atStageEnd = it.endSec >= totalDur - 0.02;
    var outP =
      it.joinAfter || atStageEnd || it.fadeOutSec <= 0.001
        ? 1
        : _stageEaseOutCubic(_stageClamp01((it.endSec - t) / it.fadeOutSec));
    var env = Math.min(inP, outP);
    if (env <= 0.0005) continue;
    var effBlur = it.blurPx != null ? it.blurPx : isLightPolarity ? 0 : 8;
    if (env > maxProgress) maxProgress = env;
    if (it.opacity * env > maxAlpha) maxAlpha = it.opacity * env;
    if (effBlur * env > maxBlur) maxBlur = effBlur * env;
    if (it.keepAvatarBright) keepAvatar = true;
  }
  return {
    progress: maxProgress,
    alpha: maxAlpha,
    blurPx: maxBlur,
    keepAvatarBright: keepAvatar,
  };
}

function setupStageDim(tl, totalDur, segments, clips) {
  var dimEl = document.getElementById('layer-stage-dim');
  var arollLayer = document.getElementById('layer-aroll');
  var _root = (typeof rootEl !== 'undefined' && rootEl) || document.getElementById('root');
  var intervals = _buildStageDimIntervals(clips);
  if (!dimEl || !intervals.length) {
    if (dimEl) {
      dimEl.style.opacity = '0';
      dimEl.style.background = 'transparent';
      dimEl.style.backdropFilter = 'none';
      dimEl.style.webkitBackdropFilter = 'none';
    }
    return;
  }
  var clock = { t: 0 };
  var lastDimKey = '';

  function renderStageDim() {
    var t = clock.t;
    var isLightPolarity = Boolean(
      _root &&
        typeof _root.getAttribute === 'function' &&
        _root.getAttribute('data-kf-polarity') === 'light'
    );
    var st = _evalStageDimIntervals(t, totalDur, intervals, isLightPolarity);
    if (st.alpha <= 0.001) {
      if (lastDimKey === 'off') return;
      lastDimKey = 'off';
      dimEl.style.opacity = '0';
      dimEl.style.background = 'transparent';
      dimEl.style.backdropFilter = 'none';
      dimEl.style.webkitBackdropFilter = 'none';
      if (arollLayer) arollLayer.style.zIndex = '';
      return;
    }

    var seg = null;
    if (Array.isArray(segments)) {
      for (var i = 0; i < segments.length; i += 1) {
        if (t >= segments[i].startSec && (t < segments[i].endSec || i === segments.length - 1)) {
          seg = segments[i];
          break;
        }
      }
    }
    var isPipAvatar = Boolean(seg && _isPipAvatarLayout(seg.layout));

    var skipBlur =
      (typeof window !== 'undefined' && window.__STUDIO_RENDER_LAYER__ === 'overlay') ||
      Boolean(
        _root &&
          typeof _root.getAttribute === 'function' &&
          _root.getAttribute('data-preview-lite') === 'true',
      );
    var bf = !skipBlur && st.blurPx >= 0.15 ? 'blur(' + st.blurPx.toFixed(2) + 'px)' : 'none';
    var nextZ = isPipAvatar && st.keepAvatarBright ? '33' : '';
    var dimKey = st.alpha.toFixed(3) + '|' + bf + '|' + nextZ;
    if (dimKey === lastDimKey) return;
    lastDimKey = dimKey;

    dimEl.style.opacity = '1';
    dimEl.style.background = 'rgba(5, 6, 8, ' + st.alpha.toFixed(3) + ')';
    dimEl.style.backdropFilter = bf;
    dimEl.style.webkitBackdropFilter = bf;

    if (arollLayer) {
      arollLayer.style.zIndex = nextZ;
    }
  }

  tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderStageDim }, 0);
  renderStageDim();
}

function setupARollScrim(tl, totalDur, segments, clips) {
  var scrimEl = document.getElementById('aroll-scrim');
  if (!scrimEl || !segments || !segments.length) return;
  var dimIntervals = _buildStageDimIntervals(clips);
  var clock = { t: 0 };
  var lastScrimKey = '';

  function renderScrim() {
    var t = clock.t;
    var seg = null;
    for (var i = 0; i < segments.length; i += 1) {
      if (t >= segments[i].startSec && t < segments[i].endSec) {
        seg = segments[i];
        break;
      }
    }
    if (!seg || (seg.layout !== 'full-center' && seg.layout !== 'full-punch-in') || seg.scrim === 'none') {
      if (lastScrimKey === 'off') return;
      lastScrimKey = 'off';
      scrimEl.style.opacity = '0';
      scrimEl.classList.remove('is-left', 'is-right', 'is-strong');
      return;
    }

    var side = null;
    var op = 0;

    if (seg.scrim === 'left' || seg.scrim === 'right') {
      side = seg.scrim;
      var inP = _stageClamp01((t - seg.startSec) / 0.30);
      var outP = seg.endSec >= totalDur - 0.02 ? 1 : _stageClamp01((seg.endSec - t) / 0.24);
      op = Math.min(inP, outP);
    } else {
      for (var j = 0; j < clips.length; j += 1) {
        var c = clips[j];
        var isLeftSlot = c.slotPlacement === 'overlay-left' || c.slotPlacement === 'column-left';
        var isRightSlot = c.slotPlacement === 'overlay-right' || c.slotPlacement === 'column-right';
        if (!isLeftSlot && !isRightSlot) continue;
        var cs = c.effectiveStartSec != null ? c.effectiveStartSec : c.startSec;
        var ce = c.endSec;
        if (t >= cs && t <= ce) {
          side = isLeftSlot ? 'left' : 'right';
          var cin = _stageClamp01((t - cs) / 0.30);
          var cout = ce >= totalDur - 0.02 ? 1 : _stageClamp01((ce - t) / 0.24);
          op = Math.max(op, Math.min(cin, cout));
        }
      }
    }

    if (dimIntervals.length > 0 && op > 0) {
      var dimState = _evalStageDimIntervals(t, totalDur, dimIntervals, false);
      op = op * (1 - dimState.progress);
    }

    var strong = Boolean(side) && seg.scrimStrength === 'strong';
    var opStr = side ? op.toFixed(3) : '0';
    var scrimKey = (side || '') + '|' + (strong ? '1' : '0') + '|' + opStr;
    if (scrimKey === lastScrimKey) return;
    lastScrimKey = scrimKey;

    scrimEl.classList.toggle('is-left', side === 'left');
    scrimEl.classList.toggle('is-right', side === 'right');
    scrimEl.classList.toggle('is-strong', strong);
    scrimEl.style.opacity = opStr;
  }

  tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderScrim }, 0);
  renderScrim();
}

function setupStageChrome(tl, totalDur, chromeCfg, segments, _fallbackTitle) {
  var barEl = document.getElementById('studio-chrome-bar');
  var chapterEl = document.getElementById('studio-chrome-chapter');
  var subTabsEl = document.getElementById('studio-subtabs');
  var secHeaderEl = document.getElementById('studio-section-header');
  var secIdxEl = document.getElementById('studio-sec-idx');
  var secTitleEl = document.getElementById('studio-sec-title');
  if (!segments || !segments.length || (!barEl && !subTabsEl && !secHeaderEl)) return;

  function isChromeVisibleLayout(layout) {
    return (
      layout === 'pip-canvas' ||
      layout === 'pip-canvas-right' ||
      layout === 'pip-rect-right' ||
      layout === 'pip-rect-left' ||
      layout === 'pip-corner' ||
      layout === 'cutaway-full-broll' ||
      layout === 'split-primary' ||
      layout === 'split-secondary' ||
      layout === 'center-wings'
    );
  }

  var isStepper = Boolean(chromeCfg && chromeCfg.style === 'stepper');
  var showBar = Boolean(chromeCfg && chromeCfg.enabled !== false && !isStepper);
  var showChapters = chromeCfg ? chromeCfg.showChapters !== false : true;
  var lastItemsKey = '';
  var lastActiveIdx = -1;
  var prevIndicatorRect = null;
  var pillEls = [];
  var indicatorEl = null;
  var lastSecKey = '';
  var lastBarOp = '';
  var lastChapterText = null;
  var lastSubTabsOp = '';
  var lastIndLeft = '';
  var lastIndW = '';
  var lastSecOp = '';
  var clock = { t: 0 };

  function measurePillRect(idx, total) {
    if (pillEls[idx] && pillEls[idx].offsetWidth > 0) {
      return { left: pillEls[idx].offsetLeft, width: pillEls[idx].offsetWidth };
    }
    var fallbackW =
      subTabsEl && subTabsEl.clientWidth > 0 ? (subTabsEl.clientWidth - 12) / Math.max(1, total) : 112;
    var pad = isStepper ? 6 : 4;
    return { left: pad + idx * fallbackW, width: Math.max(48, fallbackW) };
  }

  function renderChrome() {
    var t = clock.t;
    var idx = 0;
    for (var i = 0; i < segments.length; i += 1) {
      if (t >= segments[i].startSec) idx = i;
    }
    var seg = segments[idx];
    var prev = idx > 0 ? segments[idx - 1] : null;
    var visNow = isChromeVisibleLayout(seg.layout);
    var visPrev = prev ? isChromeVisibleLayout(prev.layout) : visNow;

    // Resolve optional intra-segment chromeCues (e.g. from bRoll.sequence[]) for smooth in-place header/subTab refresh
    var activeSubTabs = seg.subTabs || null;
    var activeSecHeader = seg.sectionHeader || null;
    var activeChromeStart = seg.startSec;
    var prevCueSubTabs = prev ? (prev.subTabs || null) : null;
    var prevCueSecHeader = prev ? (prev.sectionHeader || null) : null;
    if (Array.isArray(seg.chromeCues) && seg.chromeCues.length > 0) {
      for (var ci = 0; ci < seg.chromeCues.length; ci += 1) {
        var cue = seg.chromeCues[ci];
        if (t >= cue.atSec) {
          if (cue.subTabs) {
            prevCueSubTabs = activeSubTabs;
            activeSubTabs = cue.subTabs;
            activeChromeStart = cue.atSec;
          }
          if (cue.sectionHeader) {
            prevCueSecHeader = activeSecHeader;
            activeSecHeader = cue.sectionHeader;
            activeChromeStart = cue.atSec;
          }
        }
      }
    }

    var visOpacity = visNow ? 1 : 0;
    if (prev && visNow !== visPrev) {
      var blend = _stageClamp01((t - seg.startSec) / 0.24);
      visOpacity = visNow ? blend : 1 - blend;
    }

    if (barEl) {
      var nextBarOp = showBar ? visOpacity.toFixed(3) : '0';
      if (nextBarOp !== lastBarOp) {
        barEl.style.opacity = nextBarOp;
        lastBarOp = nextBarOp;
      }
      if (chapterEl) {
        var nextCh = showChapters && seg.chapter ? seg.chapter : '';
        if (nextCh !== lastChapterText) {
          chapterEl.textContent = nextCh;
          lastChapterText = nextCh;
        }
      }
    }

    if (subTabsEl) {
      var tabs = visNow && activeSubTabs && Array.isArray(activeSubTabs.items) ? activeSubTabs : null;
      if (!tabs) {
        if (lastSubTabsOp !== '0') {
          subTabsEl.style.opacity = '0';
          lastSubTabsOp = '0';
        }
      } else {
        var itemsKey = tabs.items.join('|');
        if (itemsKey !== lastItemsKey) {
          lastItemsKey = itemsKey;
          lastActiveIdx = -1;
          prevIndicatorRect = null;
          lastIndLeft = '';
          lastIndW = '';
          subTabsEl.innerHTML = '';
          indicatorEl = document.createElement('span');
          indicatorEl.className = 'studio-subtab-indicator';
          subTabsEl.appendChild(indicatorEl);
          pillEls = tabs.items.map(function (label) {
            var span = document.createElement('span');
            span.className = 'studio-subtab-pill';
            span.textContent = label;
            subTabsEl.appendChild(span);
            return span;
          });
        }
        var targetIdx = Math.max(0, Math.min(pillEls.length - 1, tabs.activeIndex || 0));
        if (targetIdx !== lastActiveIdx) {
          prevIndicatorRect =
            lastActiveIdx >= 0 && prevCueSubTabs && Array.isArray(prevCueSubTabs.items) && prevCueSubTabs.items.join('|') === itemsKey
              ? measurePillRect(lastActiveIdx, pillEls.length)
              : null;
          lastActiveIdx = targetIdx;
          for (var pi = 0; pi < pillEls.length; pi += 1) {
            pillEls[pi].classList.toggle('is-active', pi === targetIdx);
          }
        }
        if (indicatorEl) {
          var targetRect = measurePillRect(targetIdx, pillEls.length);
          var moveU = prevIndicatorRect ? _stageEaseOutCubic(_stageClamp01((t - activeChromeStart) / 0.34)) : 1;
          var curLeft = prevIndicatorRect
            ? prevIndicatorRect.left + (targetRect.left - prevIndicatorRect.left) * moveU
            : targetRect.left;
          var curW = prevIndicatorRect
            ? prevIndicatorRect.width + (targetRect.width - prevIndicatorRect.width) * moveU
            : targetRect.width;
          var nextLeft = curLeft.toFixed(2) + 'px';
          var nextW = curW.toFixed(2) + 'px';
          if (nextLeft !== lastIndLeft) {
            indicatorEl.style.left = nextLeft;
            lastIndLeft = nextLeft;
          }
          if (nextW !== lastIndW) {
            indicatorEl.style.width = nextW;
            lastIndW = nextW;
          }
        }
        var nextSubOp = visOpacity.toFixed(3);
        if (nextSubOp !== lastSubTabsOp) {
          subTabsEl.style.opacity = nextSubOp;
          lastSubTabsOp = nextSubOp;
        }
      }
    }

    if (secHeaderEl) {
      var hdr = activeSecHeader || null;
      if (!hdr || !hdr.title) {
        if (lastSecOp !== '0') {
          secHeaderEl.style.opacity = '0';
          lastSecOp = '0';
        }
        lastSecKey = '';
      } else {
        var secKey = (hdr.index || '') + '::' + hdr.title;
        var sameAsPrev = Boolean(
          prevCueSecHeader &&
            (prevCueSecHeader.index || '') + '::' + prevCueSecHeader.title === secKey,
        );
        if (secKey !== lastSecKey) {
          lastSecKey = secKey;
          if (secIdxEl) {
            secIdxEl.textContent = hdr.index || '';
            secIdxEl.style.display = hdr.index ? 'inline' : 'none';
          }
          if (secTitleEl) {
            secTitleEl.textContent = hdr.title;
          }
        }
        var hdrOp = sameAsPrev ? 1 : _stageEaseOutCubic(_stageClamp01((t - activeChromeStart) / 0.28));
        var nextSecOp = hdrOp.toFixed(3);
        if (nextSecOp !== lastSecOp) {
          secHeaderEl.style.opacity = nextSecOp;
          lastSecOp = nextSecOp;
        }
      }
    }
  }

  tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderChrome }, 0);
  renderChrome();
}

function setupSegmentTheme(tl, totalDur, segments, baseTheme) {
  if (!segments || !segments.length) return;
  var hasAny = segments.some(function (s) {
    return Boolean(s.themeOverride);
  });
  if (!hasAny) return;
  var _root = (typeof rootEl !== 'undefined' && rootEl) || document.getElementById('root');
  var _isLight =
    typeof isLightThemeId === 'function'
      ? isLightThemeId
      : function (id) {
          return id === 'light' || id === 'paper-warm' || id === 'minimal-chalk' || id === 'editorial-slate';
        };
  var lastTheme = '';
  var clock = { t: 0 };
  function renderTheme() {
    var t = clock.t;
    var idx = 0;
    for (var i = 0; i < segments.length; i += 1) {
      if (t >= segments[i].startSec) idx = i;
    }
    var nextTheme = segments[idx].themeOverride || window.__STUDIO_MANUAL_THEME__ || baseTheme;
    if (nextTheme === lastTheme) return;
    lastTheme = nextTheme;
    if (_root) {
      _root.setAttribute('data-kf-theme', nextTheme);
      _root.setAttribute('data-kf-polarity', _isLight(nextTheme) ? 'light' : 'dark');
    }
  }
  tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderTheme }, 0);
  renderTheme();
}

function setupBackdropMedia(tl, totalDur, items) {
  if (!items || !items.length) return;
  var qSearch = (typeof location !== 'undefined' && location.search) || '';
  var isOverlayLayer =
    qSearch.indexOf('renderLayer=overlay') >= 0 ||
    (typeof window !== 'undefined' && window.__STUDIO_RENDER_LAYER__ === 'overlay');
  var isHeadlessEnv = Boolean(
    (typeof navigator !== 'undefined' && navigator.webdriver) ||
      (typeof window !== 'undefined' && (window.__HF_VIRTUAL_TIME__ || window.__hfRenderMode))
  );
  var underLayer = document.getElementById('layer-under-aroll');
  var spriteApi = typeof window !== 'undefined' ? window.KFSpritePlayer : null;

  var refs = items.map(function (it) {
    var el = document.getElementById('studio-backdrop-' + it.segmentId);
    var videoEl = el ? el.querySelector('video.studio-backdrop-media') : null;
    var proxyCanvas = el ? el.querySelector('canvas.studio-backdrop-proxy') : null;
    var imgEl = el ? el.querySelector('img.studio-backdrop-media') : null;
    var isSelfARoll = Boolean(it.isVideo && /(?:^|\/)a-roll\.mp4(?:\?|#|$)/i.test(String(it.src || '')));
    var proxyManifest =
      it.isVideo && spriteApi && typeof spriteApi.getProxyManifest === 'function'
        ? spriteApi.getProxyManifest(it.src)
        : null;

    if (isOverlayLayer && isSelfARoll) {
      if (el) el.style.display = 'none';
      if (videoEl) {
        videoEl.removeAttribute('src');
        videoEl.removeAttribute('data-start');
        videoEl.style.display = 'none';
      }
      if (proxyCanvas) proxyCanvas.style.display = 'none';
    }

    return {
      item: it,
      el: el,
      videoEl: videoEl,
      proxyCanvas: proxyCanvas,
      imgEl: imgEl,
      isSelfARoll: isSelfARoll,
      proxyManifest: proxyManifest,
      spritePlayer: null,
      proxyActive: false,
      lastOp: '',
      lastTf: '',
    };
  });

  function syncBackdropMediaModes() {
    var wantSprite = Boolean(
      !isHeadlessEnv &&
        spriteApi &&
        typeof spriteApi.getMediaMode === 'function' &&
        spriteApi.getMediaMode() === 'sprite-preview'
    );
    for (var i = 0; i < refs.length; i += 1) {
      var r = refs[i];
      if (!r.item.isVideo) continue;
      if (isOverlayLayer && r.isSelfARoll) {
        r.proxyActive = false;
        if (r.videoEl) {
          r.videoEl.removeAttribute('src');
          r.videoEl.removeAttribute('data-start');
          r.videoEl.style.display = 'none';
        }
        if (r.proxyCanvas) r.proxyCanvas.style.display = 'none';
        continue;
      }
      var useProxy = Boolean(wantSprite && r.proxyCanvas && r.proxyManifest && spriteApi);
      r.proxyActive = useProxy;
      if (useProxy) {
        if (!r.spritePlayer) {
          r.spritePlayer = spriteApi.createCanvasPlayer(r.proxyManifest, {
            canvas: r.proxyCanvas,
            fit: 'cover',
          });
        }
        r.proxyCanvas.style.display = 'block';
        if (r.videoEl) {
          r.videoEl.style.display = 'none';
          r.videoEl.removeAttribute('data-start');
        }
      } else {
        if (r.proxyCanvas) r.proxyCanvas.style.display = 'none';
        if (r.videoEl) {
          if (!r.videoEl.getAttribute('src')) {
            r.videoEl.setAttribute('src', r.videoEl.getAttribute('data-src') || r.item.src);
          }
          r.videoEl.setAttribute('data-start', String(r.item.startSec));
          r.videoEl.style.display = 'block';
        }
      }
      r.lastTf = '';
    }
  }

  var lastSelfBgActive = false;
  var clock = { t: 0 };
  function renderBackdrop() {
    var t = clock.t;
    var selfBgActive = false;
    for (var i = 0; i < refs.length; i += 1) {
      var r = refs[i];
      if (!r.el) continue;
      var s0 = r.item.startSec;
      var s1 = r.item.endSec;
      if (t < s0 || t > s1) {
        if (r.lastOp !== '0') {
          r.el.style.opacity = '0';
          r.lastOp = '0';
        }
        continue;
      }
      if (isOverlayLayer && r.isSelfARoll) {
        selfBgActive = true;
        continue;
      }
      var fadeIn = _stageClamp01((t - s0) / 0.24);
      var fadeOut = s1 >= totalDur - 0.02 ? 1 : _stageClamp01((s1 - t) / 0.24);
      var nextOp = Math.min(fadeIn, fadeOut).toFixed(3);
      if (nextOp !== r.lastOp) {
        r.el.style.opacity = nextOp;
        r.lastOp = nextOp;
      }
      var localSec = Math.max(0, t - s0);
      var span = Math.max(0.1, s1 - s0);
      var activeMediaEl = r.item.isVideo ? (r.proxyActive ? r.proxyCanvas : r.videoEl) : r.imgEl;
      if (activeMediaEl && r.item.kenBurns !== false) {
        var sc = 1.06 + 0.06 * _stageClamp01(localSec / span);
        var nextTf = 'scale(' + sc.toFixed(4) + ')';
        if (nextTf !== r.lastTf) {
          activeMediaEl.style.transform = nextTf;
          r.lastTf = nextTf;
        }
      }
      if (r.item.isVideo) {
        if (r.proxyActive && r.spritePlayer) {
          r.spritePlayer.seek(localSec, { loop: true });
        } else if (r.videoEl && r.videoEl.tagName === 'VIDEO') {
          try {
            if (r.videoEl.readyState >= 1) {
              var vDur = isFinite(r.videoEl.duration) && r.videoEl.duration > 0 ? r.videoEl.duration : span;
              var target = localSec % vDur;
              if (Math.abs((r.videoEl.currentTime || 0) - target) > 0.03) {
                r.videoEl.currentTime = target;
              }
            }
          } catch (_e) {}
        }
      }
    }
    if (isOverlayLayer && underLayer && selfBgActive !== lastSelfBgActive) {
      lastSelfBgActive = selfBgActive;
      underLayer.classList.toggle('is-transparent-backdrop', selfBgActive);
    }
  }

  syncBackdropMediaModes();
  if (spriteApi && typeof spriteApi.registerToggleListener === 'function') {
    spriteApi.registerToggleListener(function () {
      syncBackdropMediaModes();
      renderBackdrop();
    });
  }
  tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderBackdrop }, 0);
  renderBackdrop();
}

function setupSegmentAccent(tl, totalDur, segments) {
  if (!segments || !segments.length) return;
  var hasAny = segments.some(function (s) {
    return Boolean(s.accentOverride);
  });
  if (!hasAny) return;
  var _root = (typeof rootEl !== 'undefined' && rootEl) || document.getElementById('root');
  var lastAccent = '';
  var clock = { t: 0 };
  function renderAccent() {
    var t = clock.t;
    var idx = 0;
    for (var i = 0; i < segments.length; i += 1) {
      if (t >= segments[i].startSec) idx = i;
    }
    var nextAccent = segments[idx].accentOverride || '';
    if (nextAccent === lastAccent) return;
    lastAccent = nextAccent;
    if (_root) {
      if (nextAccent) {
        _root.setAttribute('data-kf-accent', nextAccent);
      } else {
        _root.removeAttribute('data-kf-accent');
      }
    }
  }
  tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderAccent }, 0);
  renderAccent();
}
