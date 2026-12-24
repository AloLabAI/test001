/**
 * KFPrimitives — 01-core: Shared helpers, cursor, shells, stamps, strike lines & scene-cue binder (MIT).
 */
(function (root) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeCurve(name) {
    if (root && root.KFTimeline && typeof root.KFTimeline.resolveEase === 'function') {
      return root.KFTimeline.resolveEase(name);
    }
    return function (t) {
      var u = 1 - clamp01(t);
      return 1 - u * u * u;
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  function toneVar(tone) {
    if (tone === 'success') return 'var(--kf-color-success)';
    if (tone === 'warning') return 'var(--kf-color-warning)';
    if (tone === 'danger') return 'var(--kf-color-danger)';
    if (tone === 'info') return 'var(--kf-color-info)';
    return 'var(--kf-color-accent)';
  }

  function onToneVar(tone) {
    if (tone === 'success') return 'var(--kf-color-on-success)';
    if (tone === 'warning') return 'var(--kf-color-on-warning)';
    if (tone === 'danger') return 'var(--kf-color-on-danger)';
    if (tone === 'info') return 'var(--kf-color-on-info)';
    return 'var(--kf-color-on-accent)';
  }

  /**
   * 1. Universal realistic pointer cursor (arc movement, velocity lean, press squash)
   * cfg: { path: [{ at, x, y }], clicks?: number[], exitAt?: number, size?: number, arc?: number }
   */
  function createCursor(container, cfg) {
    var conf = cfg || {};
    var waypoints = Array.isArray(conf.path)
      ? conf.path.map(function (pt) {
          return {
            at: Number(pt.at || 0),
            x: Number(pt.x || 50),
            y: Number(pt.y || 50),
            shape: pt.shape === 'pointer' ? 'pointer' : 'arrow',
          };
        })
      : [];
    if (waypoints.length === 0) {
      return { el: null, update: function () {} };
    }
    var clicks = Array.isArray(conf.clicks)
      ? conf.clicks.map(Number).filter(function (v) { return Number.isFinite(v); })
      : [];
    var autoPointer = conf.autoPointer !== false;
    var exitAt = typeof conf.exitAt === 'number' && Number.isFinite(conf.exitAt) ? conf.exitAt : null;
    var sizePx = typeof conf.size === 'number' && Number.isFinite(conf.size) ? conf.size : 40;
    var arcFactor = typeof conf.arc === 'number' && Number.isFinite(conf.arc) ? conf.arc : 0.12;
    var scaleUnit = sizePx / 34;
    var ENTER_SEC = 0.42;
    var EXIT_SEC = 0.30;

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');
    var ezGlide = easeCurve('glide');
    var ezExit = easeCurve('accelExit');

    var curEl = el('div', 'kfp-cursor');
    var rippleEl = el('div', 'kfp-cursor-ripple');
    curEl.appendChild(rippleEl);

    var svg = svgEl('svg', {
      class: 'kfp-cursor-svg',
      width: (32 * scaleUnit).toFixed(2),
      height: (40 * scaleUnit).toFixed(2),
      viewBox: '-3 -3 32 40',
      'aria-hidden': 'true',
    });
    var pathEl = svgEl('path', {
      class: 'kfp-cursor-path',
      d: 'M0 0 L0 29 L7.5 22.5 L12.5 33.5 L17.5 31.3 L12.6 20.6 L22.5 20.6 Z',
    });
    svg.appendChild(pathEl);
    var handEl = svgEl('path', {
      class: 'kfp-cursor-hand',
      d: 'M9 2 C9 0.4 11.8 0.4 11.8 2 L11.8 14 L13.4 12.6 C14.6 11.7 16.4 12.2 16.4 13.7 L16.4 15.2 L17.9 14.1 C19.1 13.3 20.8 14 20.8 15.5 L20.8 17 L22.2 16.2 C23.5 15.6 25 16.5 25 18.2 L25 23.6 C25 29.2 21.3 33.2 15.8 33.2 L13.2 33.2 C9.4 33.2 6.8 31 5.1 27.6 L1.5 21.1 C0.7 19.6 1.5 17.8 3.2 17.5 C4.5 17.3 5.7 17.9 6.6 19.1 L9 22.2 Z',
    });
    handEl.style.display = 'none';
    svg.appendChild(handEl);
    curEl.appendChild(svg);
    if (container && typeof container.appendChild === 'function') {
      container.appendChild(curEl);
    }

    function posAt(sec) {
      if (sec <= waypoints[0].at) return { x: waypoints[0].x, y: waypoints[0].y, shape: waypoints[0].shape };
      for (var k = 1; k < waypoints.length; k += 1) {
        var a = waypoints[k - 1];
        var b = waypoints[k];
        if (sec > b.at) continue;
        var dist = Math.hypot(b.x - a.x, b.y - a.y);
        var travelSec = clamp(dist / 80, 0.28, 0.72);
        var depart = Math.max(a.at + 0.05, b.at - travelSec);
        var u = ezSoft(clamp01((sec - depart) / Math.max(0.05, b.at - depart)));
        var nx = -(b.y - a.y) / (dist || 1);
        var ny = (b.x - a.x) / (dist || 1);
        var bow = dist * arcFactor * Math.sin(Math.PI * u);
        return {
          x: lerp(a.x, b.x, u) + nx * bow,
          y: lerp(a.y, b.y, u) + ny * bow,
          shape: u > 0.78 ? b.shape : a.shape,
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
      var dipPx = 0;
      var opacity = 1;
      var isPointer = pNow.shape === 'pointer';
      var rippleOp = 0;
      var rippleScale = 0.4;

      if (localSec < waypoints[0].at) {
        var ep = ezSnap(clamp01((localSec - enterStart) / ENTER_SEC));
        xPct = lerp(waypoints[0].x + 14, waypoints[0].x, ep);
        yPct = lerp(waypoints[0].y + 16, waypoints[0].y, ep);
        sc = lerp(1.65, 1, ep);
        vx = -7 * (1 - ep);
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
        xPct += 22 * uExit;
        yPct += 20 * uExit;
        vx = 20 * uExit;
        opacity = 1 - clamp01((uExit - 0.55) / 0.45);
      }

      pathEl.style.display = isPointer ? 'none' : 'block';
      handEl.style.display = isPointer ? 'block' : 'none';
      rippleEl.style.opacity = rippleOp.toFixed(3);
      rippleEl.style.transform = 'scale(' + rippleScale.toFixed(3) + ')';

      var tipX = (isPointer ? 10.5 : 3) * scaleUnit;
      var tipY = (isPointer ? 3.5 : 3) * scaleUnit;
      var lean = isPointer ? clamp(vx * 0.25, -8, 8) : clamp(vx * 0.6, -18, 18);
      var finalSc = sc * (invScale || 1);
      curEl.style.opacity = opacity.toFixed(3);
      curEl.style.left = xPct.toFixed(3) + '%';
      curEl.style.top = yPct.toFixed(3) + '%';
      curEl.style.transformOrigin = tipX.toFixed(2) + 'px ' + tipY.toFixed(2) + 'px';
      curEl.style.transform =
        'translate(' + (-tipX).toFixed(2) + 'px, ' + (-tipY + dipPx).toFixed(2) + 'px) ' +
        'rotate(' + lean.toFixed(2) + 'deg) scale(' + finalSc.toFixed(4) + ')';
    }

    return { el: curEl, update: update, clicks: clicks };
  }

  /**
   * 2. Minimalist Phone Mockup Shell
   */
  function createPhoneShell(opts) {
    var o = opts || {};
    var rootEl = el('div', 'kfp-phone' + (o.className ? ' ' + o.className : ''));
    var headerEl = el('div', 'kfp-phone-header');
    var titleEl = el('span', 'kfp-phone-title', o.title || 'AI 助手');
    headerEl.appendChild(titleEl);
    if (o.statusText !== false) {
      var statusEl = el('span', 'kfp-phone-status');
      statusEl.appendChild(el('span', 'kfp-phone-dot'));
      statusEl.appendChild(el('span', '', o.statusText || 'online'));
      headerEl.appendChild(statusEl);
    }
    var bodyEl = el('div', 'kfp-phone-body');
    rootEl.appendChild(headerEl);
    rootEl.appendChild(bodyEl);
    return { el: rootEl, headerEl: headerEl, titleEl: titleEl, bodyEl: bodyEl };
  }

  /**
   * 3. Minimalist Desktop / Cloud App Window Shell
   */
  function createWindowShell(opts) {
    var o = opts || {};
    var rootEl = el('div', 'kfp-window' + (o.className ? ' ' + o.className : ''));
    var barEl = el('div', 'kfp-window-bar');
    var dots = el('span', 'kfp-window-dots');
    dots.appendChild(el('span', 'kfp-window-dot kfp-window-dot-r'));
    dots.appendChild(el('span', 'kfp-window-dot kfp-window-dot-y'));
    dots.appendChild(el('span', 'kfp-window-dot kfp-window-dot-g'));
    barEl.appendChild(dots);
    var titleEl = el('span', 'kfp-window-title', o.title || 'Workspace');
    barEl.appendChild(titleEl);
    var badgeEl = null;
    if (o.badge) {
      badgeEl = el('span', 'kfp-window-badge', o.badge);
      barEl.appendChild(badgeEl);
    }
    var bodyEl = el('div', 'kfp-window-body');
    rootEl.appendChild(barEl);
    rootEl.appendChild(bodyEl);
    return { el: rootEl, barEl: barEl, titleEl: titleEl, badgeEl: badgeEl, bodyEl: bodyEl };
  }

  /**
   * 4. Elastic Tilted Rubber Stamp Badge
   */
  function createStamp(opts) {
    var o = opts || {};
    var node = el('div', 'kfp-stamp' + (o.className ? ' ' + o.className : ''), o.text || 'DONE');
    node.setAttribute('data-tone', o.tone || 'accent');
    var tiltDeg = typeof o.tiltDeg === 'number' ? o.tiltDeg : -7;
    var ezPop = easeCurve('popOver');

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      if (p <= 0.001) {
        node.style.opacity = '0';
        node.style.transform = 'rotate(' + (tiltDeg - 6).toFixed(2) + 'deg) scale(1.65)';
        return;
      }
      var e = ezPop(p);
      var sc = lerp(1.62, 1, e);
      var rot = lerp(tiltDeg - 5, tiltDeg, clamp01(p * 1.4));
      node.style.opacity = clamp01(p * 3.5).toFixed(3);
      node.style.transform = 'rotate(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
    }

    return { el: node, update: update };
  }

  /**
   * 5. Hand-Drawn Strike-Through SVG Overlay
   */
  function createStrikeLine(opts) {
    var o = opts || {};
    var svg = svgEl('svg', {
      class: 'kfp-strike-svg',
      viewBox: '0 0 200 40',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
      'data-tone': o.tone || 'danger',
    });
    var path = svgEl('path', {
      class: 'kfp-strike-path',
      d: o.diagonal ? 'M 6 32 Q 98 18 194 8' : 'M 4 21 Q 100 18 196 20',
      pathLength: '100',
      'stroke-dasharray': '100',
      'stroke-dashoffset': '100',
    });
    svg.appendChild(path);

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      path.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
    }

    return { el: svg, pathEl: path, update: update };
  }

  function appendAccentSpan(parent, text, accentWord, emClass) {
    var str = String(text || '');
    if (accentWord && str.indexOf(accentWord) >= 0) {
      var parts = str.split(accentWord);
      for (var i = 0; i < parts.length; i += 1) {
        if (parts[i]) parent.appendChild(document.createTextNode(parts[i]));
        if (i < parts.length - 1) parent.appendChild(el('span', emClass, accentWord));
      }
    } else {
      parent.textContent = str;
    }
  }

  // =========================================================================
  // v1.5 Shared Prop Geometry (single source of truth for both media-frame & KFPrimitives)
  // =========================================================================
  var SHARED_PROPS = {
    cursorViewBox: '-3 -3 32 40',
    cursorArrowPath: 'M0 0 L0 29 L7.5 22.5 L12.5 33.5 L17.5 31.3 L12.6 20.6 L22.5 20.6 Z',
    cursorHandPath:
      'M9 2 C9 0.4 11.8 0.4 11.8 2 L11.8 14 L13.4 12.6 C14.6 11.7 16.4 12.2 16.4 13.7 L16.4 15.2 L17.9 14.1 C19.1 13.3 20.8 14 20.8 15.5 L20.8 17 L22.2 16.2 C23.5 15.6 25 16.5 25 18.2 L25 23.6 C25 29.2 21.3 33.2 15.8 33.2 L13.2 33.2 C9.4 33.2 6.8 31 5.1 27.6 L1.5 21.1 C0.7 19.6 1.5 17.8 3.2 17.5 C4.5 17.3 5.7 17.9 6.6 19.1 L9 22.2 Z',
    defaultCursorSizePx: 46,
  };

  /**
   * Deterministically drives a persistent multi-segment scene across `sceneCues[]`
   * compiled from `sceneId` + `mode: 'continue'` / `worldCue` storyboard segments.
   * Smoothly interpolates 6DoF `camera: { x, y, z, scale/zoom, pitch, yaw, roll, blurPx, dimOpacity }`
   * and passes `targetTile` + `mode` deterministically on seek.
   */
  function bindSceneCues(opts) {
    var o = opts || {};
    var cues = Array.isArray(o.sceneCues) ? o.sceneCues.slice().sort(function (a, b) {
      return Number(a.atSec || 0) - Number(b.atSec || 0);
    }) : [];
    var tl = o.tl;
    var at = Number(o.at || 0);
    var dur = Math.max(0.2, Number(o.dur || 4));
    var transitionDur = Math.max(0.15, Number(o.transitionDur || 0.62));
    var onCue = typeof o.onCue === 'function' ? o.onCue : null;
    var onCamera = typeof o.onCamera === 'function' ? o.onCamera : null;
    var camEase = easeCurve('cameraInOut');

    function numOr(v, fallback) {
      return typeof v === 'number' && isFinite(v) ? v : fallback;
    }

    function cameraOf(cue) {
      var c = (cue && cue.camera) || {};
      var sc = numOr(c.scale, numOr(c.zoom, 1));
      return {
        x: numOr(c.x, 50),
        y: numOr(c.y, 50),
        z: numOr(c.z, 0),
        scale: sc,
        zoom: sc,
        pitch: numOr(c.pitch, 0),
        yaw: numOr(c.yaw, 0),
        roll: numOr(c.roll, 0),
        blurPx: numOr(c.blurPx, 0),
        dimOpacity: numOr(c.dimOpacity, 0),
        targetTile: c.targetTile !== undefined ? c.targetTile : null,
        mode: c.mode || (numOr(c.blurPx, 0) > 0.5 || numOr(c.dimOpacity, 0) > 0.15 ? 'backdrop' : 'foreground'),
      };
    }

    function evaluateAt(absSec) {
      if (!cues.length) return null;
      var idx = 0;
      for (var i = 0; i < cues.length; i += 1) {
        if (absSec >= Number(cues[i].atSec || 0)) idx = i;
      }
      var cur = cues[idx];
      var prev = idx > 0 ? cues[idx - 1] : cur;
      var curAt = Number(cur.atSec || 0);
      var nextAt = idx + 1 < cues.length ? Number(cues[idx + 1].atSec || (at + dur)) : at + dur;
      var segSpan = Math.max(0.05, nextAt - curAt);
      var localSec = Math.max(0, absSec - curAt);
      var blend = idx === 0 ? 1 : camEase(clamp01(localSec / transitionDur));
      var c0 = cameraOf(prev);
      var c1 = cameraOf(cur);
      var interpScale = lerp(c0.scale, c1.scale, blend);
      var cam = {
        x: lerp(c0.x, c1.x, blend),
        y: lerp(c0.y, c1.y, blend),
        z: lerp(c0.z, c1.z, blend),
        scale: interpScale,
        zoom: interpScale,
        pitch: lerp(c0.pitch, c1.pitch, blend),
        yaw: lerp(c0.yaw, c1.yaw, blend),
        roll: lerp(c0.roll, c1.roll, blend),
        blurPx: lerp(c0.blurPx, c1.blurPx, blend),
        dimOpacity: lerp(c0.dimOpacity, c1.dimOpacity, blend),
        targetTile: blend > 0.35 ? c1.targetTile : c0.targetTile,
        mode: blend > 0.35 ? c1.mode : c0.mode,
      };
      var payload = {
        index: idx,
        cue: cur,
        prevCue: prev,
        localSec: localSec,
        localProgress: clamp01(localSec / segSpan),
        transitionProgress: blend,
        camera: cam,
      };
      if (onCue) onCue(payload);
      if (onCamera) onCamera(cam, payload);
      return payload;
    }

    if (tl && typeof tl.fromTo === 'function' && cues.length > 0) {
      var clock = { t: at };
      tl.fromTo(
        clock,
        { t: at },
        {
          t: at + dur,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            evaluateAt(clock.t);
          },
        },
        at
      );
      evaluateAt(at);
    }

    return {
      cues: cues,
      evaluateAt: evaluateAt,
    };
  }

  var KFPrimitives = {
    version: '1.6.0',
    license: 'MIT',
    _h: {
      SVG_NS: SVG_NS,
      clamp01: clamp01,
      clamp: clamp,
      lerp: lerp,
      easeCurve: easeCurve,
      el: el,
      svgEl: svgEl,
      toneVar: toneVar,
      onToneVar: onToneVar,
      appendAccentSpan: appendAccentSpan,
    },
    sharedProps: SHARED_PROPS,
    bindSceneCues: bindSceneCues,
    createCursor: createCursor,
    createPhoneShell: createPhoneShell,
    createWindowShell: createWindowShell,
    createStamp: createStamp,
    createStrikeLine: createStrikeLine,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = KFPrimitives;
  }
  if (root) {
    root.KFPrimitives = KFPrimitives;
  }
})(typeof window !== 'undefined' ? window : globalThis);
