function mountMediaSpotlight(opts) {
    var mount = opts.mount;
    var tl = opts.tl;
    var at = opts.at;
    var dur = opts.dur;
    var props = opts.props || {};
    var ratio = opts.ratio || '16:9';
    var SVG_NS = 'http://www.w3.org/2000/svg';

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function easeOutCubic(t) { var inv = 1 - clamp01(t); return 1 - inv * inv * inv; }
    function easeOutExpo(t) { var x = clamp01(t); return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); }
    function easeInOutCubic(t) { var x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
    function easeOutBack(t) { var x = clamp01(t); var c1 = 1.6; var c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
    var ezSnap = (window.KFTimeline && window.KFTimeline.motion && window.KFTimeline.motion.curves.snapSettle) || easeOutExpo;
    var ezSoft = (window.KFTimeline && window.KFTimeline.motion && window.KFTimeline.motion.curves.softLand) || easeOutCubic;
    var ezGlide = (window.KFTimeline && window.KFTimeline.motion && window.KFTimeline.motion.curves.glide) || easeOutCubic;
    var ezExit = (window.KFTimeline && window.KFTimeline.motion && window.KFTimeline.motion.curves.accelExit) || easeInOutCubic;

    function isVideoMediaSrc(src, mediaType) {
      if (mediaType === 'video') return true;
      if (mediaType === 'image') return false;
      return typeof src === 'string' && /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src);
    }

    function createMediaSurfaceEl(src, isVideo, altText, fitMode, clipStartAt, clipDur) {
      if (isVideo) {
        var vid = document.createElement('video');
        vid.className = 'studio-media-spotlight-img';
        vid.src = src;
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.setAttribute('data-start', String(clipStartAt || 0));
        vid.setAttribute('data-duration', String(clipDur || 3));
        if (fitMode === 'contain') vid.style.objectFit = 'contain';
        return vid;
      }
      var im = document.createElement('img');
      im.className = 'studio-media-spotlight-img';
      im.src = src;
      im.alt = altText || '';
      if (fitMode === 'contain') im.style.objectFit = 'contain';
      return im;
    }

    function syncVideoAt(videoEl, localSec, startOffsetSec, playbackRate) {
      if (!videoEl || videoEl.tagName !== 'VIDEO') return;
      var rate = typeof playbackRate === 'number' && playbackRate > 0 ? playbackRate : 1;
      var offset = typeof startOffsetSec === 'number' && Number.isFinite(startOffsetSec) ? Math.max(0, startOffsetSec) : 0;
      var target = Math.max(0, offset + localSec * rate);
      if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
        target = Math.min(Math.max(0, videoEl.duration - 0.04), target);
      }
      try {
        if (videoEl.readyState >= 1 && Math.abs((videoEl.currentTime || 0) - target) > 0.016) {
          videoEl.currentTime = target;
        }
      } catch (_e) {
        // ignore seek before metadata in headless environments
      }
    }

    function createCursorController(container, cursorCfg) {
      if (!cursorCfg || !Array.isArray(cursorCfg.path) || cursorCfg.path.length === 0) return null;
      var waypoints = cursorCfg.path.map(function (pt) {
        return {
          at: Number(pt.at || 0),
          x: Number(pt.x || 50),
          y: Number(pt.y || 50),
          shape: pt.shape === 'pointer' ? 'pointer' : 'arrow'
        };
      });
      var clicks = Array.isArray(cursorCfg.clicks)
        ? cursorCfg.clicks.map(Number).filter(function (v) { return Number.isFinite(v); })
        : [];
      var autoPointer = cursorCfg.autoPointer !== false;
      var exitAt = typeof cursorCfg.exitAt === 'number' && Number.isFinite(cursorCfg.exitAt)
        ? cursorCfg.exitAt
        : null;
      var sizePx = typeof cursorCfg.size === 'number' && Number.isFinite(cursorCfg.size) ? cursorCfg.size : 46;
      var arcFactor = typeof cursorCfg.arc === 'number' && Number.isFinite(cursorCfg.arc) ? cursorCfg.arc : 0.12;
      var scaleUnit = sizePx / 34;
      var ENTER_SEC = 0.46;
      var EXIT_SEC = 0.33;

      var curEl = document.createElement('div');
      curEl.className = 'studio-media-cursor';
      var rippleEl = document.createElement('div');
      rippleEl.className = 'studio-media-cursor-ripple';
      curEl.appendChild(rippleEl);

      var sharedCursor = (window.KFPrimitives && window.KFPrimitives.sharedProps) || {};
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'studio-media-cursor-svg');
      svg.setAttribute('width', (32 * scaleUnit).toFixed(2));
      svg.setAttribute('height', (40 * scaleUnit).toFixed(2));
      svg.setAttribute('viewBox', sharedCursor.cursorViewBox || '-3 -3 32 40');
      svg.setAttribute('aria-hidden', 'true');

      var arrowPath = document.createElementNS(SVG_NS, 'path');
      arrowPath.setAttribute('class', 'studio-media-cursor-path');
      arrowPath.setAttribute('d', sharedCursor.cursorArrowPath || 'M0 0 L0 29 L7.5 22.5 L12.5 33.5 L17.5 31.3 L12.6 20.6 L22.5 20.6 Z');
      svg.appendChild(arrowPath);

      var handPath = document.createElementNS(SVG_NS, 'path');
      handPath.setAttribute('class', 'studio-media-cursor-hand');
      handPath.setAttribute('d', sharedCursor.cursorHandPath || 'M9 2 C9 0.4 11.8 0.4 11.8 2 L11.8 14 L13.4 12.6 C14.6 11.7 16.4 12.2 16.4 13.7 L16.4 15.2 L17.9 14.1 C19.1 13.3 20.8 14 20.8 15.5 L20.8 17 L22.2 16.2 C23.5 15.6 25 16.5 25 18.2 L25 23.6 C25 29.2 21.3 33.2 15.8 33.2 L13.2 33.2 C9.4 33.2 6.8 31 5.1 27.6 L1.5 21.1 C0.7 19.6 1.5 17.8 3.2 17.5 C4.5 17.3 5.7 17.9 6.6 19.1 L9 22.2 Z');
      handPath.style.display = 'none';
      svg.appendChild(handPath);

      curEl.appendChild(svg);
      container.appendChild(curEl);

      function posAt(sec) {
        if (sec <= waypoints[0].at) return { x: waypoints[0].x, y: waypoints[0].y, shape: waypoints[0].shape };
        for (var k = 1; k < waypoints.length; k += 1) {
          var a = waypoints[k - 1];
          var b = waypoints[k];
          if (sec > b.at) continue;
          var dist = Math.hypot(b.x - a.x, b.y - a.y);
          var travelSec = clamp(dist / 80, 0.32, 0.72);
          var depart = Math.max(a.at + 0.06, b.at - travelSec);
          var u = ezSoft(clamp01((sec - depart) / Math.max(0.05, b.at - depart)));
          var nx = -(b.y - a.y) / (dist || 1);
          var ny = (b.x - a.x) / (dist || 1);
          var bow = dist * arcFactor * Math.sin(Math.PI * u);
          return {
            x: lerp(a.x, b.x, u) + nx * bow,
            y: lerp(a.y, b.y, u) + ny * bow,
            shape: u > 0.78 ? b.shape : a.shape
          };
        }
        var last = waypoints[waypoints.length - 1];
        return { x: last.x, y: last.y, shape: last.shape };
      }

      function update(localSec, invScale) {
        var enterStart = waypoints[0].at - ENTER_SEC;
        if (localSec < enterStart || (exitAt !== null && localSec > exitAt + EXIT_SEC)) {
          curEl.style.opacity = '0';
          return;
        }
        var pNow = posAt(localSec);
        var pNext = posAt(localSec + 1 / 30);
        var xPct = pNow.x;
        var yPct = pNow.y;
        var vx = (pNext.x - pNow.x) * 14;
        var sc = 1;
        var blurPx = 0;
        var dipPx = 0;
        var opacity = 1;
        var isPointer = pNow.shape === 'pointer';
        var rippleOp = 0;
        var rippleScale = 0.4;

        if (localSec < waypoints[0].at) {
          var ep = ezSnap(clamp01((localSec - enterStart) / ENTER_SEC));
          xPct = lerp(waypoints[0].x + 16, waypoints[0].x, ep);
          yPct = lerp(waypoints[0].y + 18, waypoints[0].y, ep);
          sc = lerp(1.85, 1, ep);
          blurPx = lerp(4, 0, ep);
          vx = -8 * (1 - ep);
          opacity = clamp01((localSec - enterStart) / 0.14);
        }

        for (var ci = 0; ci < clicks.length; ci += 1) {
          var dtClick = localSec - clicks[ci];
          if (autoPointer && dtClick >= -0.14 && dtClick <= 0.36) {
            isPointer = true;
          }
          var kf = dtClick * 30;
          if (kf >= 0 && kf <= 5) {
            var press = kf <= 2 ? ezGlide(kf / 2) : 1 - ezSoft((kf - 2) / 3);
            sc *= 1 - 0.2 * press;
            dipPx += 4 * press;
          }
          if (dtClick >= 0 && dtClick <= 0.38) {
            var rp = clamp01(dtClick / 0.38);
            rippleScale = lerp(0.35, 1.85, ezSoft(rp));
            rippleOp = Math.max(rippleOp, (1 - rp) * 0.78);
          }
        }

        if (exitAt !== null && localSec >= exitAt) {
          var uExit = ezExit(clamp01((localSec - exitAt) / EXIT_SEC));
          xPct += 26 * uExit;
          yPct += 24 * uExit;
          blurPx = 3 * uExit;
          vx = 24 * uExit;
          opacity = 1 - clamp01((uExit - 0.55) / 0.45);
        }

        arrowPath.style.display = isPointer ? 'none' : 'block';
        handPath.style.display = isPointer ? 'block' : 'none';
        rippleEl.style.opacity = rippleOp.toFixed(3);
        rippleEl.style.transform = 'scale(' + rippleScale.toFixed(3) + ')';

        var tipX = (isPointer ? 10.5 : 3) * scaleUnit;
        var tipY = (isPointer ? 3.5 : 3) * scaleUnit;
        var lean = isPointer ? clamp(vx * 0.25, -8, 8) : clamp(vx * 0.6, -20, 20);
        var finalSc = sc * (invScale || 1);
        curEl.style.opacity = opacity.toFixed(3);
        curEl.style.left = xPct.toFixed(3) + '%';
        curEl.style.top = yPct.toFixed(3) + '%';
        curEl.style.transformOrigin = tipX.toFixed(2) + 'px ' + tipY.toFixed(2) + 'px';
        curEl.style.transform =
          'translate(' + (-tipX).toFixed(2) + 'px, ' + (-tipY + dipPx).toFixed(2) + 'px) ' +
          'rotate(' + lean.toFixed(2) + 'deg) scale(' + finalSc.toFixed(4) + ')';
        curEl.style.filter =
          'drop-shadow(0 8px 16px var(--kf-color-shadow))' + (blurPx > 0.1 ? ' blur(' + blurPx.toFixed(2) + 'px)' : '');
      }

      return { update: update, clicks: clicks };
    }

    var mediaSrc = props.mediaSrc || props.imageSrc;
    var isVideo = isVideoMediaSrc(mediaSrc, props.mediaType);
    var videoStartSec = typeof props.videoStartSec === 'number' && Number.isFinite(props.videoStartSec) ? props.videoStartSec : 0;
    var videoPlaybackRate = typeof props.playbackRate === 'number' && Number.isFinite(props.playbackRate) ? props.playbackRate : 1;
    var spotlightMode = props.spotlightMode === 'cutout' ? 'cutout' : 'tint';
    var dimOpacity = typeof props.dimOpacity === 'number' && Number.isFinite(props.dimOpacity) ? clamp(props.dimOpacity, 0, 0.9) : 0.64;
    var enableMotionBlur = props.motionBlur !== false;
    var tiltDeg = typeof props.tiltDeg === 'number' && Number.isFinite(props.tiltDeg) ? props.tiltDeg : 0;
    var showReflection = Boolean(props.reflection);
    var showCornerTicks = props.cornerTicks !== undefined ? Boolean(props.cornerTicks) : spotlightMode !== 'cutout';
    var kicker = String(props.kicker || props.sourceTag || 'ORIGINAL EVIDENCE');
    var aspectRatio = typeof props.aspectRatio === 'number' && Number.isFinite(props.aspectRatio) ? props.aspectRatio : 16 / 9;
    var exitDur = typeof props.exitDur === 'number' && Number.isFinite(props.exitDur) ? Math.max(0, props.exitDur) : 0;
    var clampToViewport = Boolean(props.clampToViewport);

    var rawStops = Array.isArray(props.stops) ? props.stops.slice(0, 6) : [];
    var stops = rawStops.map(function (entry, i) {
      var x = Number(entry.x || 0);
      var y = Number(entry.y || 0);
      var w = Math.max(1, Number(entry.w || 25));
      var h = Math.max(1, Number(entry.h || 12));
      var scale = typeof entry.scale === 'number' && Number.isFinite(entry.scale) ? entry.scale : 1.85;
      var ox = typeof entry.ox === 'number' && Number.isFinite(entry.ox) ? entry.ox : 0;
      var oy = typeof entry.oy === 'number' && Number.isFinite(entry.oy) ? entry.oy : 0;
      var defaultArrive = (dur * (0.08 + i * (0.7 / Math.max(1, rawStops.length))));
      var arriveAt = typeof entry.arriveAt === 'number' && Number.isFinite(entry.arriveAt) ? entry.arriveAt : defaultArrive;
      var moveDur = typeof entry.moveDur === 'number' && Number.isFinite(entry.moveDur) ? Math.max(0.12, entry.moveDur) : 0.45;
      var highlightAt = typeof entry.highlightAt === 'number' && Number.isFinite(entry.highlightAt) ? entry.highlightAt : arriveAt + Math.min(0.24, moveDur * 0.65);
      var highlightDur = typeof entry.highlightDur === 'number' && Number.isFinite(entry.highlightDur) ? Math.max(0.14, entry.highlightDur) : 0.42;
      var badgePos = entry.badgePos === 'bottom' ? 'bottom' : 'top';
      var secBox = entry.secondaryBox && typeof entry.secondaryBox === 'object'
        ? {
            x: Number(entry.secondaryBox.x || 0),
            y: Number(entry.secondaryBox.y || 0),
            w: Math.max(1, Number(entry.secondaryBox.w || 20)),
            h: Math.max(1, Number(entry.secondaryBox.h || 12)),
            radius: typeof entry.secondaryBox.radius === 'number' ? entry.secondaryBox.radius : 12
          }
        : null;
      return {
        x: x,
        y: y,
        w: w,
        h: h,
        radius: typeof entry.radius === 'number' ? entry.radius : 12,
        secondaryBox: secBox,
        fx: (x + w * 0.5) / 100,
        fy: (y + h * 0.5) / 100,
        scale: scale,
        ox: ox,
        oy: oy,
        label: String(entry.label || ''),
        tag: String(entry.tag || ''),
        stepText: String(entry.stepText || ('FOCUS 0' + (i + 1))),
        badgePos: badgePos,
        arriveAt: arriveAt,
        moveDur: moveDur,
        highlightAt: highlightAt,
        highlightDur: highlightDur
      };
    });

    var wrap = document.createElement('div');
    wrap.className = 'studio-media-frame';
    wrap.setAttribute('data-ratio', ratio);

    var frame = document.createElement('div');
    frame.className = 'studio-media-spotlight';

    var chrome = null;
    var stepPill = null;
    if (props.chrome !== false) {
      chrome = document.createElement('div');
      chrome.className = 'studio-media-spotlight-chrome';
      var kWrap = document.createElement('div');
      kWrap.className = 'studio-media-spotlight-kicker-wrap';
      var dot = document.createElement('span');
      dot.className = 'studio-media-spotlight-dot';
      dot.setAttribute('aria-hidden', 'true');
      var kEl = document.createElement('span');
      kEl.className = 'studio-media-spotlight-kicker';
      kEl.textContent = kicker;
      kWrap.appendChild(dot);
      kWrap.appendChild(kEl);
      chrome.appendChild(kWrap);
      stepPill = document.createElement('span');
      stepPill.className = 'studio-media-spotlight-step';
      stepPill.textContent = 'OVERVIEW';
      chrome.appendChild(stepPill);
      frame.appendChild(chrome);
    }

    var vp = document.createElement('div');
    vp.className = 'studio-media-spotlight-vp';
    if (showCornerTicks) {
      ['tl', 'tr', 'bl', 'br'].forEach(function (corner) {
        var tk = document.createElement('span');
        tk.className = 'studio-media-spotlight-tick studio-media-spotlight-tick-' + corner;
        tk.setAttribute('aria-hidden', 'true');
        vp.appendChild(tk);
      });
    }

    var camera = document.createElement('div');
    camera.className = 'studio-media-spotlight-camera';
    camera.style.aspectRatio = String(aspectRatio);
    camera.setAttribute('data-layout-allow-overflow', 'true');

    var sheet = document.createElement('div');
    sheet.className = 'studio-media-spotlight-sheet';
    sheet.setAttribute('data-layout-allow-overflow', 'true');

    var mediaSurface = createMediaSurfaceEl(mediaSrc, isVideo, kicker, props.fit, at, dur);
    sheet.appendChild(mediaSurface);

    // True Inverse Cutout Spotlight SVG mask + crisp glowing border rings
    var cutoutState = null;
    if (spotlightMode === 'cutout') {
      var maskUid = 'kf-cutout-mask-' + String(Math.round(at * 1000)) + '-' + Math.floor(aspectRatio * 100);
      var cSvg = document.createElementNS(SVG_NS, 'svg');
      cSvg.setAttribute('class', 'studio-media-cutout-svg');
      cSvg.setAttribute('viewBox', '0 0 1000 1000');
      cSvg.setAttribute('preserveAspectRatio', 'none');
      cSvg.setAttribute('aria-hidden', 'true');
      cSvg.setAttribute('data-layout-ignore', 'true');

      var cDefs = document.createElementNS(SVG_NS, 'defs');
      var cMask = document.createElementNS(SVG_NS, 'mask');
      cMask.setAttribute('id', maskUid);

      var maskBase = document.createElementNS(SVG_NS, 'rect');
      maskBase.setAttribute('x', '0');
      maskBase.setAttribute('y', '0');
      maskBase.setAttribute('width', '1000');
      maskBase.setAttribute('height', '1000');
      maskBase.setAttribute('fill', 'white');
      cMask.appendChild(maskBase);

      var hole1 = document.createElementNS(SVG_NS, 'rect');
      hole1.setAttribute('fill', 'black');
      hole1.setAttribute('opacity', '0');
      cMask.appendChild(hole1);

      var hole2 = document.createElementNS(SVG_NS, 'rect');
      hole2.setAttribute('fill', 'black');
      hole2.setAttribute('opacity', '0');
      cMask.appendChild(hole2);

      cDefs.appendChild(cMask);
      cSvg.appendChild(cDefs);

      var dimRect = document.createElementNS(SVG_NS, 'rect');
      dimRect.setAttribute('x', '0');
      dimRect.setAttribute('y', '0');
      dimRect.setAttribute('width', '1000');
      dimRect.setAttribute('height', '1000');
      dimRect.setAttribute('fill', 'rgba(10, 12, 16, ' + dimOpacity.toFixed(3) + ')');
      dimRect.setAttribute('mask', 'url(#' + maskUid + ')');
      dimRect.setAttribute('opacity', '0');
      cSvg.appendChild(dimRect);
      sheet.appendChild(cSvg);

      var ring1 = document.createElement('div');
      ring1.className = 'studio-media-cutout-ring';
      ring1.setAttribute('aria-hidden', 'true');
      ring1.setAttribute('data-layout-ignore', 'true');
      sheet.appendChild(ring1);

      var ring2 = document.createElement('div');
      ring2.className = 'studio-media-cutout-ring';
      ring2.setAttribute('aria-hidden', 'true');
      ring2.setAttribute('data-layout-ignore', 'true');
      sheet.appendChild(ring2);

      cutoutState = { dimRect: dimRect, hole1: hole1, hole2: hole2, ring1: ring1, ring2: ring2 };
    }

    var stopNodes = stops.map(function (st) {
      var box = document.createElement('div');
      box.className = 'studio-media-spotlight-stop';
      box.style.left = st.x + '%';
      box.style.top = st.y + '%';
      box.style.width = st.w + '%';
      box.style.height = st.h + '%';

      var mark = document.createElement('div');
      mark.className = 'studio-media-spotlight-mark';
      if (spotlightMode === 'cutout') {
        mark.style.display = 'none';
      }
      var sheen = document.createElement('span');
      sheen.className = 'studio-media-spotlight-sheen';
      sheen.setAttribute('aria-hidden', 'true');
      mark.appendChild(sheen);
      box.appendChild(mark);

      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 200 14');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('class', 'studio-media-spotlight-line-svg');
      if (spotlightMode === 'cutout') {
        svg.style.display = 'none';
      }
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M 2 9 Q 64 4 128 8 T 198 6');
      path.setAttribute('pathLength', '100');
      path.setAttribute('stroke-dasharray', '100');
      path.setAttribute('stroke-dashoffset', '100');
      path.setAttribute('class', 'studio-media-spotlight-line-path');
      svg.appendChild(path);
      box.appendChild(svg);

      var badge = null;
      if (st.label) {
        badge = document.createElement('div');
        badge.className = 'studio-media-spotlight-badge studio-media-spotlight-badge-' + st.badgePos;
        if (st.tag) {
          var tEl = document.createElement('span');
          tEl.className = 'studio-media-spotlight-badge-tag';
          tEl.textContent = st.tag;
          badge.appendChild(tEl);
        }
        var lEl = document.createElement('span');
        lEl.className = 'studio-media-spotlight-badge-label';
        lEl.textContent = st.label;
        badge.appendChild(lEl);
        box.appendChild(badge);
      }

      sheet.appendChild(box);
      return { spec: st, box: box, mark: mark, sheen: sheen, linePath: path, badge: badge };
    });

    camera.appendChild(sheet);
    var spotlightCursor = createCursorController(sheet, props.cursor);
    vp.appendChild(camera);

    // Optional floating tactile callouts layer (tilted paper stickers + strike-through + curved arrows)
    var calloutEntries = [];
    var rawCallouts = Array.isArray(props.callouts) ? props.callouts : [];
    if (rawCallouts.length > 0) {
      var calloutsLayer = document.createElement('div');
      calloutsLayer.className = 'studio-media-callouts-layer';
      var calloutsSvg = document.createElementNS(SVG_NS, 'svg');
      calloutsSvg.setAttribute('class', 'studio-media-callouts-svg');
      calloutsSvg.setAttribute('viewBox', '0 0 1000 562');
      calloutsSvg.setAttribute('preserveAspectRatio', 'none');
      calloutsSvg.setAttribute('aria-hidden', 'true');
      calloutsSvg.setAttribute('data-layout-ignore', 'true');
      calloutsLayer.appendChild(calloutsSvg);

      rawCallouts.forEach(function (item) {
        var cAt = typeof item.at === 'number' && Number.isFinite(item.at) ? item.at : 0.4;
        var cEnd = typeof item.endAt === 'number' && Number.isFinite(item.endAt) ? item.endAt : dur + 1;
        var cx = Number(item.x != null ? item.x : 74);
        var cy = Number(item.y != null ? item.y : 24);
        var cTilt = typeof item.tiltDeg === 'number' && Number.isFinite(item.tiltDeg) ? item.tiltDeg : -2.2;
        var strikeAt = typeof item.strikeAt === 'number' && Number.isFinite(item.strikeAt) ? item.strikeAt : null;

        var tagEl = document.createElement('div');
        tagEl.className = 'studio-media-callout-tag';
        if (item.tone) tagEl.setAttribute('data-tone', String(item.tone));
        tagEl.style.left = cx + '%';
        tagEl.style.top = cy + '%';

        var dotEl = document.createElement('span');
        dotEl.className = 'studio-media-callout-dot';
        dotEl.setAttribute('aria-hidden', 'true');
        tagEl.appendChild(dotEl);

        var txtEl = document.createElement('span');
        txtEl.textContent = String(item.text || '');
        tagEl.appendChild(txtEl);

        var strikePath = null;
        if (strikeAt !== null) {
          var sSvg = document.createElementNS(SVG_NS, 'svg');
          sSvg.setAttribute('class', 'studio-media-callout-strike');
          sSvg.setAttribute('viewBox', '0 0 200 18');
          sSvg.setAttribute('preserveAspectRatio', 'none');
          sSvg.setAttribute('aria-hidden', 'true');
          strikePath = document.createElementNS(SVG_NS, 'path');
          strikePath.setAttribute('class', 'studio-media-callout-strike-path');
          strikePath.setAttribute('d', 'M 4 13 Q 100 5 196 9');
          strikePath.setAttribute('pathLength', '100');
          strikePath.setAttribute('stroke-dasharray', '100');
          strikePath.setAttribute('stroke-dashoffset', '100');
          sSvg.appendChild(strikePath);
          tagEl.appendChild(sSvg);
        }
        calloutsLayer.appendChild(tagEl);

        var arrowPathEl = null;
        var arrowHeadEl = null;
        if (item.arrowTo && typeof item.arrowTo === 'object') {
          var sx = cx * 10;
          var sy = cy * 5.62;
          var tx = Number(item.arrowTo.x != null ? item.arrowTo.x : 50) * 10;
          var ty = Number(item.arrowTo.y != null ? item.arrowTo.y : 50) * 5.62;
          var bend = typeof item.bend === 'number' && Number.isFinite(item.bend) ? item.bend : -0.24;
          var mx = (sx + tx) * 0.5 - (ty - sy) * bend;
          var my = (sy + ty) * 0.5 + (tx - sx) * bend;
          arrowPathEl = document.createElementNS(SVG_NS, 'path');
          arrowPathEl.setAttribute('class', 'studio-media-callout-arrow');
          arrowPathEl.setAttribute('d', 'M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) + ' Q ' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + tx.toFixed(1) + ' ' + ty.toFixed(1));
          arrowPathEl.setAttribute('pathLength', '100');
          arrowPathEl.setAttribute('stroke-dasharray', '100');
          arrowPathEl.setAttribute('stroke-dashoffset', '100');
          calloutsSvg.appendChild(arrowPathEl);

          var ang = Math.atan2(ty - my, tx - mx);
          var headLen = 13;
          var h1x = tx - headLen * Math.cos(ang - 0.52);
          var h1y = ty - headLen * Math.sin(ang - 0.52);
          var h2x = tx - headLen * Math.cos(ang + 0.52);
          var h2y = ty - headLen * Math.sin(ang + 0.52);
          arrowHeadEl = document.createElementNS(SVG_NS, 'path');
          arrowHeadEl.setAttribute('class', 'studio-media-callout-arrow');
          arrowHeadEl.setAttribute('d', 'M ' + h1x.toFixed(1) + ' ' + h1y.toFixed(1) + ' L ' + tx.toFixed(1) + ' ' + ty.toFixed(1) + ' L ' + h2x.toFixed(1) + ' ' + h2y.toFixed(1));
          arrowHeadEl.style.opacity = '0';
          calloutsSvg.appendChild(arrowHeadEl);
        }

        calloutEntries.push({
          at: cAt,
          endAt: cEnd,
          tiltDeg: cTilt,
          strikeAt: strikeAt,
          tagEl: tagEl,
          strikePath: strikePath,
          arrowPathEl: arrowPathEl,
          arrowHeadEl: arrowHeadEl
        });
      });

      vp.appendChild(calloutsLayer);
    }

    frame.appendChild(vp);
    if (showReflection) {
      var refEl = document.createElement('div');
      refEl.className = 'studio-media-reflection';
      refEl.setAttribute('aria-hidden', 'true');
      refEl.setAttribute('data-layout-ignore', 'true');
      frame.appendChild(refEl);
    }
    wrap.appendChild(frame);
    mount.appendChild(wrap);

    var camBlurFilter =
      enableMotionBlur &&
      window.KFTimeline &&
      window.KFTimeline.motion &&
      typeof window.KFTimeline.motion.ensureDirectionalBlurSvg === 'function'
        ? window.KFTimeline.motion.ensureDirectionalBlurSvg('kf-media-blur-' + String(Math.round(at * 1000)))
        : null;

    var clock = { u: 0 };
    var count = stopNodes.length;

    function computeCameraAt(sec) {
      var iT = easeOutExpo(sec / Math.min(0.28, dur * 0.16));
      var camFx = 0.5;
      var camFy = 0.5;
      var camScale = lerp(0.93, 1.0, iT);
      var camOx = 0;
      var camOy = 0;
      var activeIdx = -1;
      var focusAlpha = 0;

      var prevFx = 0.5;
      var prevFy = 0.5;
      var prevScale = 1.0;
      var prevOx = 0;
      var prevOy = 0;

      for (var i = 0; i < count; i += 1) {
        var st = stopNodes[i].spec;
        var nextArrive = i < count - 1 ? stopNodes[i + 1].spec.arriveAt : dur;
        if (sec >= st.arriveAt) {
          activeIdx = i;
          var moveP = easeInOutCubic((sec - st.arriveAt) / st.moveDur);
          var holdSpan = Math.max(0.2, nextArrive - (st.arriveAt + st.moveDur));
          var holdP = clamp01((sec - (st.arriveAt + st.moveDur)) / holdSpan);
          var targetScale = st.scale + 0.06 * holdP;

          camFx = lerp(prevFx, st.fx, moveP);
          camFy = lerp(prevFy, st.fy, moveP);
          camScale = lerp(prevScale, targetScale, moveP);
          camOx = lerp(prevOx, st.ox, moveP);
          camOy = lerp(prevOy, st.oy, moveP);
          focusAlpha = i === 0 ? Math.max(focusAlpha, moveP) : 1;
        }
        prevFx = st.fx;
        prevFy = st.fy;
        prevScale = st.scale + 0.06;
        prevOx = st.ox;
        prevOy = st.oy;
      }

      return {
        fx: camFx,
        fy: camFy,
        scale: camScale,
        ox: camOx,
        oy: camOy,
        activeIdx: activeIdx,
        focusAlpha: focusAlpha
      };
    }

    function setCutoutHole(holeEl, ringEl, box, op) {
      if (!box || op <= 0.005) {
        holeEl.setAttribute('opacity', '0');
        ringEl.style.opacity = '0';
        return;
      }
      var rSvg = Math.max(4, (box.radius || 12) * 0.8);
      holeEl.setAttribute('x', (box.x * 10).toFixed(1));
      holeEl.setAttribute('y', (box.y * 10).toFixed(1));
      holeEl.setAttribute('width', (box.w * 10).toFixed(1));
      holeEl.setAttribute('height', (box.h * 10).toFixed(1));
      holeEl.setAttribute('rx', rSvg.toFixed(1));
      holeEl.setAttribute('ry', rSvg.toFixed(1));
      holeEl.setAttribute('opacity', op.toFixed(3));

      ringEl.style.left = box.x.toFixed(3) + '%';
      ringEl.style.top = box.y.toFixed(3) + '%';
      ringEl.style.width = box.w.toFixed(3) + '%';
      ringEl.style.height = box.h.toFixed(3) + '%';
      ringEl.style.borderRadius = (box.radius || 12) + 'px';
      ringEl.style.opacity = op.toFixed(3);
    }

    function render() {
      var s = clamp01(clock.u) * dur;
      if (isVideo) {
        syncVideoAt(mediaSurface, s, videoStartSec, videoPlaybackRate);
      }

      var introT = easeOutExpo(s / Math.min(0.28, dur * 0.16));
      var introOpacity = clamp01(s / Math.min(0.14, dur * 0.08));
      var exitP = 0;
      if (exitDur > 0.01) {
        var exitStart = Math.max(0.1, dur - exitDur);
        exitP = easeInOutCubic((s - exitStart) / exitDur);
      }

      var visibleOpacity = exitP >= 0.995 ? 0 : introOpacity * (1 - clamp01((exitP - 0.65) / 0.35));
      frame.style.opacity = visibleOpacity.toFixed(3);
      vp.style.opacity = String(introOpacity);
      vp.style.clipPath = exitP > 0.001
        ? 'inset(0% 0% ' + (exitP * 100).toFixed(2) + '% 0%)'
        : 'inset(0% 0% 0% 0%)';
      var tiltPrefix = tiltDeg !== 0 ? 'perspective(1400px) rotateX(' + tiltDeg.toFixed(2) + 'deg) ' : '';
      vp.style.transform =
        tiltPrefix +
        'translateY(' + (((1 - introT) * 2.4) - (exitP * 3.5)).toFixed(3) + '%) scale(' + lerp(0.955, 1, introT).toFixed(4) + ')';
      if (chrome) {
        chrome.style.opacity = (introT * (1 - clamp01(exitP * 2.2))).toFixed(3);
      }

      var camNow = computeCameraAt(s);
      var camFx = camNow.fx;
      var camFy = camNow.fy;
      var camScale = camNow.scale;
      var camOx = camNow.ox;
      var camOy = camNow.oy;
      var activeIdx = camNow.activeIdx;
      var focusAlpha = camNow.focusAlpha;

      var dx = 50 - camFx * 100;
      var dy = 50 - camFy * 100;
      if (clampToViewport && camScale > 1.02) {
        var maxShift = (camScale - 1) * 50;
        var screenTx = camOx + camScale * dx;
        var screenTy = camOy + camScale * dy;
        screenTx = clamp(screenTx, -maxShift, maxShift);
        screenTy = clamp(screenTy, -maxShift, maxShift);
        camera.style.transform =
          'translate(' + screenTx.toFixed(2) + '%, ' + screenTy.toFixed(2) + '%) scale(' + camScale.toFixed(4) + ')';
      } else {
        camera.style.transform =
          'translate(' + camOx.toFixed(2) + '%, ' + camOy.toFixed(2) + '%) ' +
          'scale(' + camScale.toFixed(4) + ') ' +
          'translate(' + dx.toFixed(2) + '%, ' + dy.toFixed(2) + '%)';
      }

      // Deterministic velocity-driven directional motion blur during fast camera pans/zooms
      if (camBlurFilter && window.KFTimeline && window.KFTimeline.motion && typeof window.KFTimeline.motion.velocityBlur === 'function') {
        var dtSample = 1 / 60;
        var camNext = computeCameraAt(Math.min(dur, s + dtSample));
        var vxPctPerSec = ((camNext.fx - camNow.fx) * 100 * camNow.scale + (camNext.ox - camNow.ox)) / dtSample;
        var vyPctPerSec = ((camNext.fy - camNow.fy) * 100 * camNow.scale + (camNext.oy - camNow.oy)) / dtSample;
        var vBlur = window.KFTimeline.motion.velocityBlur(vxPctPerSec, vyPctPerSec, {
          scale: 0.045,
          maxBlur: 5.5,
          threshold: 0.65
        });
        camBlurFilter.setBlur(vBlur.dx, vBlur.dy, sheet);
      }

      vp.classList.toggle('is-focused', focusAlpha > 0.25);
      if (stepPill) {
        stepPill.textContent = activeIdx >= 0 ? stopNodes[activeIdx].spec.stepText : 'OVERVIEW';
      }

      // Update true inverse cutout spotlight mask if active
      if (cutoutState) {
        if (activeIdx >= 0) {
          var curStop = stopNodes[activeIdx].spec;
          var prevStop = activeIdx > 0 ? stopNodes[activeIdx - 1].spec : null;
          var dimP = clamp01((s - curStop.highlightAt + 0.14) / 0.28);
          var prevDim = activeIdx > 0 ? 1 : 0;
          var maskAlpha = activeIdx > 0 ? Math.max(prevDim, dimP) : dimP;
          cutoutState.dimRect.setAttribute('opacity', maskAlpha.toFixed(3));

          var moveCutP = prevStop ? easeInOutCubic(clamp01((s - curStop.arriveAt) / curStop.moveDur)) : 1;
          var activeBox = prevStop
            ? {
                x: lerp(prevStop.x, curStop.x, moveCutP),
                y: lerp(prevStop.y, curStop.y, moveCutP),
                w: lerp(prevStop.w, curStop.w, moveCutP),
                h: lerp(prevStop.h, curStop.h, moveCutP),
                radius: lerp(prevStop.radius, curStop.radius, moveCutP)
              }
            : curStop;
          setCutoutHole(cutoutState.hole1, cutoutState.ring1, activeBox, maskAlpha);

          if (curStop.secondaryBox) {
            var secOp = maskAlpha * clamp01((s - curStop.highlightAt + 0.06) / 0.26);
            setCutoutHole(cutoutState.hole2, cutoutState.ring2, curStop.secondaryBox, secOp);
          } else {
            setCutoutHole(cutoutState.hole2, cutoutState.ring2, null, 0);
          }
        } else {
          cutoutState.dimRect.setAttribute('opacity', '0');
          setCutoutHole(cutoutState.hole1, cutoutState.ring1, null, 0);
          setCutoutHole(cutoutState.hole2, cutoutState.ring2, null, 0);
        }
      }

      var invScale = 1 / Math.max(0.85, camScale);
      for (var j = 0; j < count; j += 1) {
        var node = stopNodes[j];
        var sp = node.spec;
        var nextStart = j < count - 1 ? stopNodes[j + 1].spec.arriveAt : dur + 10;

        var hlP = easeOutExpo((s - sp.highlightAt) / sp.highlightDur);
        if (spotlightMode !== 'cutout') {
          node.mark.style.clipPath = 'inset(0 ' + ((1 - hlP) * 100).toFixed(2) + '% 0 0)';
          node.linePath.setAttribute('stroke-dashoffset', (100 * (1 - hlP)).toFixed(2));
        }

        var handoffP = j < count - 1 ? clamp01((s - nextStart) / 0.24) : 0;
        node.box.style.opacity = (hlP > 0.001 ? lerp(1, spotlightMode === 'cutout' ? 0 : 0.34, handoffP) : 0).toFixed(3);

        // Optional simultaneous hitScale squash when a UiCursor click lands on this stop
        var stopHitScale = 1;
        if (spotlightCursor && spotlightCursor.clicks.length > 0 && window.KFTimeline && window.KFTimeline.motion) {
          for (var hci = 0; hci < spotlightCursor.clicks.length; hci += 1) {
            var clickSec = spotlightCursor.clicks[hci];
            if (Math.abs(clickSec - sp.highlightAt) <= 0.22) {
              stopHitScale = Math.min(stopHitScale, window.KFTimeline.motion.hitScale(s, clickSec + 2 / 30, 0.92));
            }
          }
        }
        if (spotlightMode !== 'cutout') {
          node.mark.style.transform = stopHitScale < 0.999 ? 'scale(' + stopHitScale.toFixed(4) + ')' : '';
        }

        var sheenStart = sp.highlightAt + sp.highlightDur * 0.55;
        var sheenP = clamp01((s - sheenStart) / 0.52);
        if (spotlightMode !== 'cutout' && sheenP > 0 && sheenP < 1 && handoffP < 0.5) {
          node.sheen.style.opacity = (Math.sin(sheenP * Math.PI) * 0.85).toFixed(3);
          node.sheen.style.transform = 'translateX(' + lerp(-20, 420, sheenP).toFixed(1) + '%) skewX(-22deg)';
        } else {
          node.sheen.style.opacity = '0';
        }

        if (node.badge) {
          var badgeStart = sp.highlightAt + sp.highlightDur * 0.28;
          var badgeInP = clamp01((s - badgeStart) / 0.28);
          var badgePop = badgeInP > 0 ? easeOutBack(badgeInP) : 0;
          var badgeOut = 1 - easeOutCubic(handoffP);
          var badgeVis = badgeInP > 0 ? clamp01(badgeInP * 2.2) * badgeOut : 0;
          var bScale = invScale * lerp(0.76, 1, badgePop) * lerp(1, 0.88, handoffP);
          var bLift = sp.badgePos === 'top' ? lerp(8, 0, badgePop) : lerp(-8, 0, badgePop);
          node.badge.style.opacity = badgeVis.toFixed(3);
          node.badge.style.transform =
            'translateX(-50%) translateY(' + bLift.toFixed(2) + 'px) scale(' + bScale.toFixed(4) + ')';
        }
      }

      // Render floating tactile callouts
      for (var ci = 0; ci < calloutEntries.length; ci += 1) {
        var ce = calloutEntries[ci];
        var inP = clamp01((s - ce.at) / 0.30);
        var outP = s > ce.endAt - 0.22 ? clamp01((s - (ce.endAt - 0.22)) / 0.22) : 0;
        var vis = ezSnap(inP) * (1 - ezExit(outP));
        var popSc = lerp(0.84, 1, easeOutBack(inP));
        var liftY = lerp(12, 0, ezSnap(inP));
        ce.tagEl.style.opacity = clamp01(vis * 1.4).toFixed(3);
        ce.tagEl.style.transform =
          'translate(-50%, -50%) translateY(' + liftY.toFixed(1) + 'px) rotate(' + ce.tiltDeg.toFixed(2) + 'deg) scale(' + popSc.toFixed(4) + ')';
        if (ce.strikePath && ce.strikeAt !== null) {
          var stP = ezSnap(clamp01((s - ce.strikeAt) / 0.28));
          ce.strikePath.setAttribute('stroke-dashoffset', (100 * (1 - stP)).toFixed(2));
        }
        if (ce.arrowPathEl) {
          var arP = ezSnap(clamp01((s - (ce.at + 0.08)) / 0.34));
          var arVis = arP * (1 - outP);
          ce.arrowPathEl.setAttribute('stroke-dashoffset', (100 * (1 - arP)).toFixed(2));
          ce.arrowPathEl.style.opacity = arVis > 0.01 ? (1 - outP).toFixed(3) : '0';
          if (ce.arrowHeadEl) {
            ce.arrowHeadEl.style.opacity = (clamp01((arP - 0.65) / 0.35) * (1 - outP)).toFixed(3);
          }
        }
      }

      if (spotlightCursor) {
        spotlightCursor.update(s, invScale);
      }
    }

    render();
    tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
  }

  function applyFrameStyle(shell, props) {
    if (props.deviceMockup === 'phone') {
      shell.className = 'studio-media-shell is-device-phone';
      var notch = document.createElement('div');
      notch.className = 'studio-media-phone-notch';
      notch.setAttribute('aria-hidden', 'true');
      notch.setAttribute('data-layout-ignore', 'true');
      shell.appendChild(notch);
      if (typeof props.tiltDeg === 'number' && Math.abs(props.tiltDeg) > 0.05) {
        shell.style.transform = 'perspective(1200px) rotateY(' + props.tiltDeg.toFixed(2) + 'deg)';
      }
      return { showDefaultChrome: false, style: 'device-phone', deviceMockup: 'phone' };
    }
    if (props.deviceMockup === 'laptop') {
      shell.className = 'studio-media-shell is-device-laptop';
      var camDot = document.createElement('div');
      camDot.className = 'studio-media-laptop-cam';
      camDot.setAttribute('aria-hidden', 'true');
      camDot.setAttribute('data-layout-ignore', 'true');
      shell.appendChild(camDot);
      if (typeof props.tiltDeg === 'number' && Math.abs(props.tiltDeg) > 0.05) {
        shell.style.transform = 'perspective(1200px) rotateY(' + props.tiltDeg.toFixed(2) + 'deg)';
      }
      return { showDefaultChrome: false, style: 'device-laptop', deviceMockup: 'laptop' };
    }
    var style = props.frameStyle || (props.chrome === false ? 'frameless' : 'default');
    if (style === 'frameless') {
      shell.className = 'studio-media-shell is-frameless';
      return { showDefaultChrome: false, style: style };
    }
    if (style === 'hairline' || style === 'magazine' || style === 'blueprint' || style === 'polaroid') {
      shell.className = 'studio-media-shell is-frame-' + style;
      if (style === 'magazine') {
        var mHead = document.createElement('div');
        mHead.className = 'studio-media-magazine-head';
        var mLeft = document.createElement('span');
        mLeft.textContent = props.sourceTag || props.kicker || 'FIG. 01';
        var mRight = document.createElement('span');
        mRight.textContent = props.caption || 'ARCHIVE';
        mHead.appendChild(mLeft);
        mHead.appendChild(mRight);
        shell.appendChild(mHead);
      }
      return { showDefaultChrome: false, style: style };
    }
    shell.className = 'studio-media-shell';
    return { showDefaultChrome: props.chrome !== false, style: 'default' };
  }

  function finalizeDeviceShell(wrap, shell, frameMeta) {
    if (!frameMeta) return;
    if (frameMeta.deviceMockup === 'phone') {
      var bar = document.createElement('div');
      bar.className = 'studio-media-phone-bar';
      bar.setAttribute('aria-hidden', 'true');
      bar.setAttribute('data-layout-ignore', 'true');
      shell.appendChild(bar);
    } else if (frameMeta.deviceMockup === 'laptop') {
      var deck = document.createElement('div');
      deck.className = 'studio-media-laptop-deck';
      deck.setAttribute('aria-hidden', 'true');
      deck.setAttribute('data-layout-ignore', 'true');
      wrap.appendChild(deck);
    }
  }

  function attachMediaHighlights(container, tl, at, dur, highlights) {
    if (!container || !Array.isArray(highlights) || !highlights.length) return;
    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function easeOut(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }

    var layer = document.createElement('div');
    layer.className = 'studio-media-highlights-layer';
    layer.setAttribute('data-layout-ignore', 'true');

    var entries = [];
    for (var i = 0; i < highlights.length; i += 1) {
      var hl = highlights[i];
      if (!hl || typeof hl !== 'object') continue;
      var el = document.createElement('div');
      var tone = hl.tone === 'accent' || hl.tone === 'success' ? hl.tone : 'warning';
      el.className = 'studio-media-highlight-stroke' + (tone !== 'warning' ? ' is-tone-' + tone : '');
      el.style.left = (typeof hl.x === 'number' ? hl.x : 10) + '%';
      el.style.top = (typeof hl.y === 'number' ? hl.y : 20) + '%';
      el.style.width = (typeof hl.w === 'number' ? hl.w : 40) + '%';
      el.style.height = (typeof hl.h === 'number' ? hl.h : 6) + '%';
      layer.appendChild(el);
      var defAt = Math.min(dur * 0.65, 0.35 + i * 0.45);
      entries.push({
        el: el,
        at: typeof hl.at === 'number' && isFinite(hl.at) ? hl.at : defAt,
        dur: typeof hl.dur === 'number' && hl.dur > 0.05 ? hl.dur : 0.42,
        skewDeg: typeof hl.skewDeg === 'number' ? hl.skewDeg : -7,
      });
    }
    if (!entries.length) return;
    container.appendChild(layer);

    var hClock = { s: 0 };
    function renderHighlights() {
      var s = hClock.s;
      for (var j = 0; j < entries.length; j += 1) {
        var e = entries[j];
        var p = easeOut(clamp01((s - e.at) / e.dur));
        e.el.style.opacity = p > 0.01 ? '1' : '0';
        e.el.style.transform = 'skewX(' + e.skewDeg.toFixed(1) + 'deg) scaleX(' + p.toFixed(4) + ')';
      }
    }
    renderHighlights();
    tl.fromTo(hClock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: renderHighlights }, at);
  }

  function mountMediaGallery(opts) {
    var mount = opts.mount;
    var tl = opts.tl;
    var at = opts.at;
    var dur = opts.dur;
    var props = opts.props || {};
    var cfg = props.gallery || {};
    var items = Array.isArray(cfg.items) ? cfg.items.slice(0, 5) : [];
    if (items.length < 2) return;

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function easeOut(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }
    function easeInOut(t) { var x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

    var wrap = document.createElement('div');
    wrap.className = 'studio-media-frame';
    var stage = document.createElement('div');
    stage.className = 'studio-media-gallery-stage';

    var count = items.length;
    var layoutMode = cfg.layout === 'grid' ? 'grid' : 'fan';
    var cards = items.map(function (item, idx) {
      var card = document.createElement('div');
      card.className = 'studio-media-gallery-card';
      var img = document.createElement('img');
      img.className = 'studio-media-gallery-img';
      img.src = item.src || '';
      img.alt = item.label || '';
      card.appendChild(img);
      if (item.tag) {
        var tagEl = document.createElement('span');
        tagEl.className = 'studio-media-gallery-tag';
        tagEl.textContent = item.tag;
        card.appendChild(tagEl);
      }
      if (item.label) {
        var lblEl = document.createElement('div');
        lblEl.className = 'studio-media-gallery-label';
        lblEl.textContent = item.label;
        card.appendChild(lblEl);
      }
      stage.appendChild(card);

      var norm = count > 1 ? (idx / (count - 1)) * 2 - 1 : 0; // -1 .. +1
      var restX = layoutMode === 'grid' ? norm * 38 : norm * 32;
      var restY = layoutMode === 'grid' ? (idx % 2 === 0 ? -4 : 6) : Math.abs(norm) * 9;
      var restRot = layoutMode === 'grid' ? norm * 2 : norm * 9.5;
      var restScale = count >= 4 ? 0.78 : 0.86;
      return { el: card, restX: restX, restY: restY, restRot: restRot, restScale: restScale };
    });

    wrap.appendChild(stage);
    if (props.caption) {
      var cap = document.createElement('div');
      cap.className = 'studio-media-caption';
      cap.textContent = props.caption;
      wrap.appendChild(cap);
    }
    mount.appendChild(wrap);

    var seq = Array.isArray(cfg.focusSequence) && cfg.focusSequence.length
      ? cfg.focusSequence.filter(function (n) { return typeof n === 'number' && n >= 0 && n < count; })
      : items.map(function (_it, i) { return i; });
    var introDur = Math.min(0.45, dur * 0.16);
    var stepDur = seq.length > 0 ? Math.max(0.5, (dur - introDur) / seq.length) : dur;
    var transDur = Math.min(0.38, stepDur * 0.32);

    var gClock = { s: 0 };
    function renderGallery() {
      var s = gClock.s;
      var fanIn = easeOut(clamp01(s / Math.max(0.1, introDur)));
      var activeSlot = -1;
      var localIn = 0;
      if (s >= introDur && seq.length > 0) {
        var rel = s - introDur;
        var slotIdx = Math.min(seq.length - 1, Math.floor(rel / stepDur));
        activeSlot = seq[slotIdx];
        localIn = easeInOut(clamp01((rel - slotIdx * stepDur) / Math.max(0.08, transDur)));
      }

      for (var i = 0; i < cards.length; i += 1) {
        var c = cards[i];
        var isHero = i === activeSlot;
        var focusW = isHero ? localIn : 0;
        var dimW = activeSlot >= 0 && !isHero ? localIn : 0;
        var pushOut = activeSlot >= 0 && !isHero ? (c.restX < 0 ? -12 : 12) * dimW : 0;

        var tx = lerp(0, c.restX, fanIn) * (1 - focusW) + pushOut;
        var ty = lerp(18, c.restY, fanIn) * (1 - focusW) - 2 * focusW;
        var rot = lerp(0, c.restRot, fanIn) * (1 - focusW);
        var sc = lerp(0.72, c.restScale, fanIn) * (1 - focusW) + 1.24 * focusW - 0.08 * dimW;
        var op = fanIn * (1 - 0.52 * dimW);

        c.el.style.opacity = clamp01(op).toFixed(3);
        c.el.style.zIndex = isHero ? '20' : String(5 + i);
        c.el.style.transform =
          'translate(-50%, -50%) translate(' + tx.toFixed(2) + '%, ' + ty.toFixed(2) + '%) rotate(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
        c.el.classList.toggle('is-hero', isHero && focusW > 0.35);
      }
    }
    renderGallery();
    tl.fromTo(gClock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: renderGallery }, at);
  }

  function mountMediaScrollTour(opts) {
    var mount = opts.mount;
    var tl = opts.tl;
    var at = opts.at;
    var dur = opts.dur;
    var props = opts.props || {};
    var src = props.mediaSrc || props.imageSrc;
    var tour = props.scrollTour || {};

    var clamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
    var lerp = function (a, b, t) { return a + (b - a) * t; };
    var easeInOut = function (t) { var x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

    var wrap = document.createElement('div');
    wrap.className = 'studio-media-frame';
    var shell = document.createElement('div');
    var frameMeta = applyFrameStyle(shell, props);

    if (frameMeta.showDefaultChrome) {
      var chrome = document.createElement('div');
      chrome.className = 'studio-media-chrome';
      var dots = document.createElement('span');
      dots.className = 'studio-media-dots';
      ['dot-accent', 'dot', 'dot'].forEach(function (cls) {
        var d = document.createElement('span');
        d.className = cls === 'dot-accent' ? 'studio-media-dot studio-media-dot-accent' : 'studio-media-dot';
        dots.appendChild(d);
      });
      chrome.appendChild(dots);
      var srcLabel = document.createElement('span');
      srcLabel.className = 'studio-media-source';
      srcLabel.textContent = props.sourceTag || props.caption || 'WEB SCROLL TOUR';
      chrome.appendChild(srcLabel);
      shell.appendChild(chrome);
    }

    var vp = document.createElement('div');
    vp.className = 'studio-media-viewport';
    vp.setAttribute('data-layout-allow-overflow', 'true');

    var canvas = document.createElement('div');
    canvas.className = 'studio-media-scroll-canvas';
    canvas.setAttribute('data-layout-allow-overflow', 'true');

    var img = document.createElement('img');
    img.className = 'studio-media-scroll-img';
    img.src = src;
    img.alt = props.caption || '';
    canvas.appendChild(img);

    var rawStops = Array.isArray(tour.stops) ? tour.stops : [];
    var startY = typeof tour.startY === 'number' ? tour.startY : 0;
    var endY = typeof tour.endY === 'number' ? tour.endY : 68;
    var stopEls = rawStops.map(function (st, idx) {
      var frac = rawStops.length > 0 ? (idx + 1) / (rawStops.length + 1) : 0.5;
      var arriveAt = typeof st.arriveAt === 'number' ? st.arriveAt : dur * frac * 0.85;
      var holdSec = typeof st.holdSec === 'number' ? st.holdSec : Math.min(1.3, dur * 0.22);
      var hlEl = null;
      if (st.highlightBox && typeof st.highlightBox === 'object') {
        hlEl = document.createElement('div');
        hlEl.className = 'studio-media-scroll-hl';
        hlEl.style.left = Number(st.highlightBox.x || 8) + '%';
        hlEl.style.top = Number(st.highlightBox.y || 10) + '%';
        hlEl.style.width = Number(st.highlightBox.w || 60) + '%';
        hlEl.style.height = Number(st.highlightBox.h || 12) + '%';
        canvas.appendChild(hlEl);
      }
      return {
        yPct: Math.max(0, Math.min(85, Number(st.yPct != null ? st.yPct : (st.highlightBox ? st.highlightBox.y : 25)))),
        arriveAt: arriveAt,
        holdSec: holdSec,
        label: st.label || st.tag || '',
        hlEl: hlEl,
      };
    });

    var badgeEl = document.createElement('div');
    badgeEl.className = 'studio-media-scroll-badge';
    vp.appendChild(canvas);
    vp.appendChild(badgeEl);
    shell.appendChild(vp);
    wrap.appendChild(shell);
    mount.appendChild(wrap);

    tl.fromTo(
      shell,
      { opacity: 0, yPercent: 4, scale: 0.97 },
      { opacity: 1, yPercent: 0, scale: 1, duration: Math.min(0.4, dur * 0.2), ease: 'power3.out' },
      at
    );

    var clock = { s: 0 };
    function renderScroll() {
      var s = clock.s;
      var curY = startY;
      var activeBadge = '';
      var activeBadgeOp = 0;

      if (stopEls.length === 0) {
        curY = lerp(startY, endY, clamp01(s / Math.max(0.1, dur)));
      } else {
        var prevY = startY;
        var prevT = 0;
        curY = stopEls[stopEls.length - 1].yPct;
        for (var i = 0; i < stopEls.length; i += 1) {
          var st = stopEls[i];
          var holdEnd = st.arriveAt + st.holdSec;
          if (st.hlEl) st.hlEl.style.opacity = '0';
          if (s <= st.arriveAt) {
            var moveU = easeInOut(clamp01((s - prevT) / Math.max(0.12, st.arriveAt - prevT)));
            curY = lerp(prevY, st.yPct, moveU);
            break;
          } else if (s <= holdEnd) {
            curY = st.yPct;
            var holdIn = clamp01((s - st.arriveAt) / 0.22);
            var holdOut = clamp01((holdEnd - s) / 0.18);
            var op = Math.min(holdIn, holdOut);
            if (st.hlEl) st.hlEl.style.opacity = op.toFixed(3);
            if (st.label) {
              activeBadge = st.label;
              activeBadgeOp = op;
            }
            break;
          }
          prevY = st.yPct;
          prevT = holdEnd;
          if (i === stopEls.length - 1 && s > holdEnd) {
            var tailU = easeInOut(clamp01((s - holdEnd) / Math.max(0.2, dur - holdEnd)));
            curY = lerp(st.yPct, Math.max(st.yPct, endY), tailU);
          }
        }
      }

      canvas.style.transform = 'translateY(-' + curY.toFixed(3) + '%)';
      if (activeBadge) {
        badgeEl.textContent = activeBadge;
        badgeEl.style.opacity = activeBadgeOp.toFixed(3);
      } else {
        badgeEl.style.opacity = '0';
      }
    }

    renderScroll();
    tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: renderScroll }, at);
  }

  function mountMediaSplitSlider(opts) {
    var mount = opts.mount;
    var tl = opts.tl;
    var at = opts.at;
    var dur = opts.dur;
    var props = opts.props || {};
    var cfg = props.splitSlider || {};
    var beforeSrc = props.mediaSrc || props.imageSrc;
    var afterSrc = cfg.compareMediaSrc || props.compareMediaSrc;

    var clamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
    var lerp = function (a, b, t) { return a + (b - a) * t; };
    var easeInOut = function (t) { var x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

    var wrap = document.createElement('div');
    wrap.className = 'studio-media-frame';
    var shell = document.createElement('div');
    applyFrameStyle(shell, props);

    var vp = document.createElement('div');
    vp.className = 'studio-media-viewport';

    var imgBefore = document.createElement('img');
    imgBefore.className = 'studio-media-split-layer';
    imgBefore.src = beforeSrc;
    imgBefore.alt = cfg.beforeLabel || 'Before';
    vp.appendChild(imgBefore);

    var imgAfter = document.createElement('img');
    imgAfter.className = 'studio-media-split-layer';
    imgAfter.src = afterSrc;
    imgAfter.alt = cfg.afterLabel || 'After';
    vp.appendChild(imgAfter);

    var divider = document.createElement('div');
    divider.className = 'studio-media-split-divider';
    var handle = document.createElement('div');
    handle.className = 'studio-media-split-handle';
    handle.textContent = '↔';
    divider.appendChild(handle);
    vp.appendChild(divider);

    if (cfg.beforeLabel) {
      var pillL = document.createElement('div');
      pillL.className = 'studio-media-split-pill is-left';
      pillL.textContent = cfg.beforeLabel;
      vp.appendChild(pillL);
    }
    if (cfg.afterLabel) {
      var pillR = document.createElement('div');
      pillR.className = 'studio-media-split-pill is-right';
      pillR.textContent = cfg.afterLabel;
      vp.appendChild(pillR);
    }

    shell.appendChild(vp);
    if (props.caption) {
      var cap = document.createElement('div');
      cap.className = 'studio-media-caption';
      cap.textContent = props.caption;
      shell.appendChild(cap);
    }
    wrap.appendChild(shell);
    mount.appendChild(wrap);

    tl.fromTo(
      shell,
      { opacity: 0, yPercent: 4, scale: 0.97 },
      { opacity: 1, yPercent: 0, scale: 1, duration: Math.min(0.4, dur * 0.2), ease: 'power3.out' },
      at
    );

    var startPct = typeof cfg.startPct === 'number' ? cfg.startPct : 18;
    var endPct = typeof cfg.endPct === 'number' ? cfg.endPct : 82;
    var sweepAt = typeof cfg.sweepAt === 'number' ? cfg.sweepAt : Math.min(0.5, dur * 0.18);
    var sweepDur = typeof cfg.sweepDur === 'number' ? cfg.sweepDur : Math.max(0.6, dur * 0.58);

    var clock = { s: 0 };
    function renderSplit() {
      var u = easeInOut(clamp01((clock.s - sweepAt) / Math.max(0.1, sweepDur)));
      var pct = lerp(startPct, endPct, u);
      imgAfter.style.clipPath = 'inset(0 0 0 ' + pct.toFixed(2) + '%)';
      divider.style.left = pct.toFixed(2) + '%';
    }
    renderSplit();
    tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: renderSplit }, at);
  }

  function mountMediaFrame(opts) {
    var props = opts.props || {};
    if (props.gallery && Array.isArray(props.gallery.items) && props.gallery.items.length >= 2) {
      mountMediaGallery(opts);
      return;
    }
    var src = props.mediaSrc || props.imageSrc;
    if (src && typeof src === 'string' && props.scrollTour && typeof props.scrollTour === 'object') {
      mountMediaScrollTour(opts);
      return;
    }
    if (
      src &&
      typeof src === 'string' &&
      props.splitSlider &&
      typeof props.splitSlider === 'object' &&
      (props.splitSlider.compareMediaSrc || props.compareMediaSrc)
    ) {
      mountMediaSplitSlider(opts);
      return;
    }
    if (src && typeof src === 'string' && Array.isArray(props.stops) && props.stops.length > 0) {
      mountMediaSpotlight(opts);
      return;
    }

    var mount = opts.mount;
    var tl = opts.tl;
    var at = opts.at;
    var dur = opts.dur;

    var wrap = document.createElement('div');
    wrap.className = 'studio-media-frame';

    var shell = document.createElement('div');
    var frameMeta = applyFrameStyle(shell, props);

    if (frameMeta.showDefaultChrome) {
      var chrome = document.createElement('div');
      chrome.className = 'studio-media-chrome';
      var dots = document.createElement('span');
      dots.className = 'studio-media-dots';
      ['dot-accent', 'dot', 'dot'].forEach(function (cls) {
        var d = document.createElement('span');
        d.className = cls === 'dot-accent' ? 'studio-media-dot studio-media-dot-accent' : 'studio-media-dot';
        dots.appendChild(d);
      });
      chrome.appendChild(dots);
      var srcLabel = document.createElement('span');
      srcLabel.className = 'studio-media-source';
      srcLabel.textContent = props.sourceTag || props.caption || 'MEDIA PREVIEW';
      chrome.appendChild(srcLabel);
      shell.appendChild(chrome);
    }

    var vp = document.createElement('div');
    vp.className = 'studio-media-viewport';

    var mediaEl = null;
    var isClassicVideo =
      props.mediaType === 'video' ||
      (props.mediaType !== 'image' && typeof src === 'string' && /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src));
    if (src && typeof src === 'string') {
      if (props.echoBlur) {
        var bedEl = document.createElement(isClassicVideo ? 'video' : 'img');
        bedEl.className = 'studio-media-echo-bed';
        bedEl.src = src;
        if (isClassicVideo) {
          bedEl.muted = true;
          bedEl.playsInline = true;
        } else {
          bedEl.alt = '';
        }
        bedEl.setAttribute('aria-hidden', 'true');
        bedEl.setAttribute('data-layout-ignore', 'true');
        vp.appendChild(bedEl);
      }

      if (isClassicVideo) {
        mediaEl = document.createElement('video');
        mediaEl.className = 'studio-media-img';
        mediaEl.src = src;
        mediaEl.muted = true;
        mediaEl.playsInline = true;
        mediaEl.preload = 'auto';
        mediaEl.setAttribute('data-start', String(at || 0));
        mediaEl.setAttribute('data-duration', String(dur || 3));
      } else {
        mediaEl = document.createElement('img');
        mediaEl.className = 'studio-media-img';
        mediaEl.src = src;
        mediaEl.alt = props.caption || '';
      }
      if (props.fit === 'contain') {
        mediaEl.style.objectFit = 'contain';
      }
      if (props.echoBlur) {
        var fgWrap = document.createElement('div');
        fgWrap.className = 'studio-media-echo-fg';
        fgWrap.appendChild(mediaEl);
        vp.appendChild(fgWrap);
      } else {
        vp.appendChild(mediaEl);
      }
    } else {
      var ph = document.createElement('div');
      ph.className = 'studio-media-placeholder';
      var b = document.createElement('span');
      b.className = 'studio-media-placeholder-badge';
      b.textContent = '待补充视觉素材';
      var pt = document.createElement('div');
      pt.className = 'studio-media-placeholder-title';
      pt.textContent = props.placeholderTitle || props.caption || '请在门禁 1 补充截图或素材路径';
      ph.appendChild(b);
      ph.appendChild(pt);
      vp.appendChild(ph);
    }

    var focusEl = null;
    if (props.focusBox && typeof props.focusBox === 'object') {
      focusEl = document.createElement('div');
      focusEl.className = 'studio-media-focus-box';
      focusEl.style.left = (props.focusBox.x || 15) + '%';
      focusEl.style.top = (props.focusBox.y || 20) + '%';
      focusEl.style.width = (props.focusBox.w || 40) + '%';
      focusEl.style.height = (props.focusBox.h || 30) + '%';
      vp.appendChild(focusEl);
    }

    shell.appendChild(vp);
    attachMediaHighlights(vp, tl, at, dur, props.highlights);

    if (props.caption && !frameMeta.deviceMockup) {
      var cap = document.createElement('div');
      cap.className = 'studio-media-caption';
      cap.textContent = props.caption;
      shell.appendChild(cap);
    }

    wrap.appendChild(shell);
    finalizeDeviceShell(wrap, shell, frameMeta);
    if (props.reflection) {
      var classicRef = document.createElement('div');
      classicRef.className = 'studio-media-reflection';
      classicRef.setAttribute('aria-hidden', 'true');
      classicRef.setAttribute('data-layout-ignore', 'true');
      wrap.appendChild(classicRef);
    }
    mount.appendChild(wrap);

    if (mediaEl && isClassicVideo) {
      var vClock = { s: 0 };
      var vStart = typeof props.videoStartSec === 'number' && Number.isFinite(props.videoStartSec) ? Math.max(0, props.videoStartSec) : 0;
      var vRate = typeof props.playbackRate === 'number' && props.playbackRate > 0 ? props.playbackRate : 1;
      var syncClassicVideo = function () {
        var target = vStart + vClock.s * vRate;
        if (Number.isFinite(mediaEl.duration) && mediaEl.duration > 0) {
          target = Math.min(Math.max(0, mediaEl.duration - 0.04), target);
        }
        try {
          if (mediaEl.readyState >= 1 && Math.abs((mediaEl.currentTime || 0) - target) > 0.016) {
            mediaEl.currentTime = target;
          }
        } catch (_e) {}
      };
      tl.fromTo(vClock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: syncClassicVideo }, at);
      syncClassicVideo();
    }

    tl.fromTo(
      shell,
      { opacity: 0, yPercent: 5, scale: 0.96 },
      { opacity: 1, yPercent: 0, scale: 1, duration: Math.min(0.42, dur * 0.25), ease: 'power3.out' },
      at
    );

    if (mediaEl && props.kenBurns !== false) {
      tl.fromTo(
        mediaEl,
        { scale: 1 },
        { scale: 1.05, duration: dur, ease: 'none' },
        at
      );
    }

    if (focusEl) {
      tl.fromTo(
        focusEl,
        { opacity: 0, scale: 1.08 },
        { opacity: 1, scale: 1, duration: 0.35, ease: 'power2.out' },
        at + Math.min(0.55, dur * 0.28)
      );
    }

    // Optional deterministic Circular Magnifier Loupe (image evidence detail callout)
    if (src && !isClassicVideo && props.magnifier && typeof props.magnifier === 'object') {
      var mag = props.magnifier;
      var SVG_NS_MAG = 'http://www.w3.org/2000/svg';
      var mx = typeof mag.x === 'number' ? mag.x : 50;
      var my = typeof mag.y === 'number' ? mag.y : 50;
      var mZoom = typeof mag.zoom === 'number' && mag.zoom > 1 ? mag.zoom : 2.1;
      var mSizePct = typeof mag.r === 'number' ? mag.r * 2 : 34;
      var ax = typeof mag.anchorX === 'number' ? mag.anchorX : (mx > 52 ? 22 : 76);
      var ay = typeof mag.anchorY === 'number' ? mag.anchorY : (my > 55 ? 28 : 68);
      var popAt = typeof mag.popAt === 'number' ? mag.popAt : Math.min(0.65, dur * 0.22);
      var exitAt = typeof mag.exitAt === 'number' ? mag.exitAt : dur - 0.15;

      var magDim = document.createElement('div');
      magDim.className = 'studio-media-mag-dim';
      vp.appendChild(magDim);

      var magSvg = document.createElementNS(SVG_NS_MAG, 'svg');
      magSvg.setAttribute('class', 'studio-media-mag-svg');
      magSvg.setAttribute('viewBox', '0 0 100 100');
      magSvg.setAttribute('preserveAspectRatio', 'none');
      var magLine = document.createElementNS(SVG_NS_MAG, 'line');
      magLine.setAttribute('class', 'studio-media-mag-line');
      magLine.setAttribute('x1', mx.toFixed(2));
      magLine.setAttribute('y1', my.toFixed(2));
      magLine.setAttribute('x2', ax.toFixed(2));
      magLine.setAttribute('y2', ay.toFixed(2));
      var magDot = document.createElementNS(SVG_NS_MAG, 'circle');
      magDot.setAttribute('class', 'studio-media-mag-dot');
      magDot.setAttribute('cx', mx.toFixed(2));
      magDot.setAttribute('cy', my.toFixed(2));
      magDot.setAttribute('r', '1.4');
      magSvg.appendChild(magLine);
      magSvg.appendChild(magDot);
      vp.appendChild(magSvg);

      var loupe = document.createElement('div');
      loupe.className = 'studio-media-mag-loupe';
      loupe.style.width = mSizePct.toFixed(2) + '%';
      loupe.style.aspectRatio = '1 / 1';
      loupe.style.left = (ax - mSizePct * 0.5).toFixed(2) + '%';
      loupe.style.top = (ay - mSizePct * 0.5).toFixed(2) + '%';

      var loupeImg = document.createElement('img');
      loupeImg.className = 'studio-media-mag-img';
      loupeImg.src = src;
      loupeImg.alt = mag.label || '';
      var imgScale = (100 / Math.max(10, mSizePct)) * mZoom;
      loupeImg.style.width = (imgScale * 100).toFixed(2) + '%';
      loupeImg.style.height = (imgScale * 100).toFixed(2) + '%';
      loupeImg.style.left = (50 - mx * imgScale).toFixed(2) + '%';
      loupeImg.style.top = (50 - my * imgScale).toFixed(2) + '%';
      loupe.appendChild(loupeImg);

      if (mag.label) {
        var mLbl = document.createElement('div');
        mLbl.className = 'studio-media-mag-label';
        mLbl.textContent = mag.label;
        loupe.appendChild(mLbl);
      }
      vp.appendChild(loupe);

      var mClock = { s: 0 };
      var mClamp01 = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
      var mEase = function (t) { var inv = 1 - mClamp01(t); return 1 - inv * inv * inv; };
      function renderMagnifier() {
        var s = mClock.s;
        var inP = mEase(mClamp01((s - popAt) / 0.34));
        var outP = s >= exitAt ? mEase(mClamp01((s - exitAt) / 0.25)) : 0;
        var vis = inP * (1 - outP);
        magDim.style.opacity = vis.toFixed(3);
        magSvg.style.opacity = vis.toFixed(3);
        loupe.style.opacity = vis.toFixed(3);
        loupe.style.transform = 'scale(' + (0.72 + 0.28 * inP - 0.14 * outP).toFixed(4) + ')';
      }
      renderMagnifier();
      tl.fromTo(mClock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: renderMagnifier }, at);
    }

    // Optional deterministic UiCursor overlay in classic media-frame mode
    if (props.cursor && Array.isArray(props.cursor.path) && props.cursor.path.length > 0) {
      var SVG_NS_CLASSIC = 'http://www.w3.org/2000/svg';
      var cPts = props.cursor.path.map(function (pt) {
        return { at: Number(pt.at || 0), x: Number(pt.x || 50), y: Number(pt.y || 50) };
      });
      var cClicks = Array.isArray(props.cursor.clicks) ? props.cursor.clicks.map(Number) : [];
      var cExitAt = typeof props.cursor.exitAt === 'number' ? props.cursor.exitAt : null;
      var cSize = typeof props.cursor.size === 'number' ? props.cursor.size : 46;
      var cArc = typeof props.cursor.arc === 'number' ? props.cursor.arc : 0.12;
      var cScaleUnit = cSize / 34;

      var cEl = document.createElement('div');
      cEl.className = 'studio-media-cursor';
      var cSvg = document.createElementNS(SVG_NS_CLASSIC, 'svg');
      cSvg.setAttribute('class', 'studio-media-cursor-svg');
      cSvg.setAttribute('width', (30 * cScaleUnit).toFixed(2));
      cSvg.setAttribute('height', (38 * cScaleUnit).toFixed(2));
      cSvg.setAttribute('viewBox', '-3 -3 30 38');
      cSvg.setAttribute('aria-hidden', 'true');
      var cPath = document.createElementNS(SVG_NS_CLASSIC, 'path');
      cPath.setAttribute('class', 'studio-media-cursor-path');
      cPath.setAttribute('d', 'M0 0 L0 29 L7.5 22.5 L12.5 33.5 L17.5 31.3 L12.6 20.6 L22.5 20.6 Z');
      cSvg.appendChild(cPath);
      cEl.appendChild(cSvg);
      vp.appendChild(cEl);

      var cClock = { s: 0 };
      var cCurves = (window.KFTimeline && window.KFTimeline.motion && window.KFTimeline.motion.curves) || null;
      var cSnap = (cCurves && cCurves.snapSettle) || function (v) { return 1 - Math.pow(1 - v, 3); };
      var cSoft = (cCurves && cCurves.softLand) || function (v) { return 1 - Math.pow(1 - v, 3); };
      var cGlide = (cCurves && cCurves.glide) || function (v) { return 1 - Math.pow(1 - v, 2); };
      var cExit = (cCurves && cCurves.accelExit) || function (v) { return v * v * v; };
      var cClamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
      var cLerp = function (a, b, t) { return a + (b - a) * t; };

      function cPosAt(sec) {
        if (sec <= cPts[0].at) return { x: cPts[0].x, y: cPts[0].y };
        for (var k = 1; k < cPts.length; k += 1) {
          var a = cPts[k - 1];
          var b = cPts[k];
          if (sec > b.at) continue;
          var dist = Math.hypot(b.x - a.x, b.y - a.y);
          var travel = cClamp(dist / 80, 0.32, 0.72);
          var depart = Math.max(a.at + 0.06, b.at - travel);
          var u = cSoft(cClamp((sec - depart) / Math.max(0.05, b.at - depart), 0, 1));
          var nx = -(b.y - a.y) / (dist || 1);
          var ny = (b.x - a.x) / (dist || 1);
          var bow = dist * cArc * Math.sin(Math.PI * u);
          return { x: cLerp(a.x, b.x, u) + nx * bow, y: cLerp(a.y, b.y, u) + ny * bow };
        }
        var last = cPts[cPts.length - 1];
        return { x: last.x, y: last.y };
      }

      function renderClassicCursor() {
        var s = cClock.s;
        var enterStart = cPts[0].at - 0.46;
        if (s < enterStart || (cExitAt !== null && s > cExitAt + 0.33)) {
          cEl.style.opacity = '0';
          return;
        }
        var p0 = cPosAt(s);
        var p1 = cPosAt(s + 1 / 30);
        var x = p0.x;
        var y = p0.y;
        var vx = (p1.x - p0.x) * 14;
        var sc = 1;
        var blur = 0;
        var dip = 0;
        var op = 1;

        if (s < cPts[0].at) {
          var ep = cSnap(cClamp((s - enterStart) / 0.46, 0, 1));
          x = cLerp(cPts[0].x + 16, cPts[0].x, ep);
          y = cLerp(cPts[0].y + 18, cPts[0].y, ep);
          sc = cLerp(1.85, 1, ep);
          blur = cLerp(4, 0, ep);
          vx = -8 * (1 - ep);
          op = cClamp((s - enterStart) / 0.14, 0, 1);
        }
        for (var ci = 0; ci < cClicks.length; ci += 1) {
          var kf = (s - cClicks[ci]) * 30;
          if (kf >= 0 && kf <= 5) {
            var pr = kf <= 2 ? cGlide(kf / 2) : 1 - cSoft((kf - 2) / 3);
            sc *= 1 - 0.2 * pr;
            dip += 4 * pr;
          }
        }
        if (cExitAt !== null && s >= cExitAt) {
          var eu = cExit(cClamp((s - cExitAt) / 0.33, 0, 1));
          x += 26 * eu;
          y += 24 * eu;
          blur = 3 * eu;
          vx = 24 * eu;
          op = 1 - cClamp((eu - 0.55) / 0.45, 0, 1);
        }
        var lean = cClamp(vx * 0.6, -20, 20);
        cEl.style.opacity = op.toFixed(3);
        cEl.style.left = x.toFixed(3) + '%';
        cEl.style.top = y.toFixed(3) + '%';
        cEl.style.transformOrigin = (3 * cScaleUnit).toFixed(2) + 'px ' + (3 * cScaleUnit).toFixed(2) + 'px';
        cEl.style.transform =
          'translate(' + (-3 * cScaleUnit).toFixed(2) + 'px, ' + (-3 * cScaleUnit + dip).toFixed(2) + 'px) ' +
          'rotate(' + lean.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
        cEl.style.filter =
          'drop-shadow(0 8px 16px var(--kf-color-shadow))' + (blur > 0.1 ? ' blur(' + blur.toFixed(2) + 'px)' : '');
      }

      renderClassicCursor();
      tl.fromTo(cClock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: renderClassicCursor }, at);
    }
  }
