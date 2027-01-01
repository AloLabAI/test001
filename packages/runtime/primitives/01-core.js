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

  /* 1. Cursor (arc/spline route, spring tilt, arrow/pointer/grab, optional spring-lagged tag) */
  function createCursor(container, cfg) {
    var c = cfg || {};
    var M = root && root.KFTimeline && root.KFTimeline.motion;
    var wps = Array.isArray(c.path)
      ? c.path.map(function (pt) {
          return {
            at: Number(pt.at || 0),
            x: Number(pt.x || 50),
            y: Number(pt.y || 50),
            shape: pt && (pt.shape === 'pointer' || pt.shape === 'grab') ? pt.shape : 'arrow',
          };
        })
      : [];
    if (!wps.length) {
      return { el: null, tagEl: null, update: function () {}, sample: function () { return { x: 50, y: 50, tiltDeg: 0, shape: 'arrow' }; } };
    }
    var clicks = Array.isArray(c.clicks) ? c.clicks.map(Number).filter(Number.isFinite) : [];
    var autoPtr = c.autoPointer !== false;
    var exitAt = typeof c.exitAt === 'number' && Number.isFinite(c.exitAt) ? c.exitAt : null;
    var su = (typeof c.size === 'number' && Number.isFinite(c.size) ? c.size : 40) / 34;
    var arc = typeof c.arc === 'number' && Number.isFinite(c.arc) ? c.arc : 0.12;
    var maxTilt = typeof c.maxTiltDeg === 'number' && Number.isFinite(c.maxTiltDeg) ? Math.max(0, c.maxTiltDeg) : 22;
    var curveKey = typeof c.curve === 'string' ? c.curve : 'softLand';
    var ENT = 0.42, EXT = 0.30;
    var ezSnap = easeCurve('snapSettle'), ezExit = easeCurve('accelExit'), ezGlide = easeCurve('glide');
    var ezSoft = (M && M.cursorCurves && M.cursorCurves[curveKey]) || easeCurve('softLand');

    var curEl = el('div', 'kfp-cursor');
    var rippleEl = el('div', 'kfp-cursor-ripple');
    curEl.appendChild(rippleEl);
    var svg = svgEl('svg', { class: 'kfp-cursor-svg', width: (32 * su).toFixed(2), height: (40 * su).toFixed(2), viewBox: '-3 -3 32 40', 'aria-hidden': 'true' });
    var pathEl = svgEl('path', { class: 'kfp-cursor-path', d: 'M0 0 L0 29 L7.5 22.5 L12.5 33.5 L17.5 31.3 L12.6 20.6 L22.5 20.6 Z' });
    var handEl = svgEl('path', { class: 'kfp-cursor-hand', d: 'M9 2 C9 0.4 11.8 0.4 11.8 2 L11.8 14 L13.4 12.6 C14.6 11.7 16.4 12.2 16.4 13.7 L16.4 15.2 L17.9 14.1 C19.1 13.3 20.8 14 20.8 15.5 L20.8 17 L22.2 16.2 C23.5 15.6 25 16.5 25 18.2 L25 23.6 C25 29.2 21.3 33.2 15.8 33.2 L13.2 33.2 C9.4 33.2 6.8 31 5.1 27.6 L1.5 21.1 C0.7 19.6 1.5 17.8 3.2 17.5 C4.5 17.3 5.7 17.9 6.6 19.1 L9 22.2 Z' });
    var grabEl = svgEl('path', { class: 'kfp-cursor-grab', d: 'M7 11 C7 9.2 9.8 9.2 9.8 11 L9.8 15.5 L10.2 10 C10.2 8.2 13.1 8.2 13.1 10 L13.1 15.2 L13.6 10.4 C13.6 8.6 16.5 8.6 16.5 10.4 L16.5 15.5 L17 11.8 C17 10.1 19.7 10.1 19.7 11.8 L19.7 21.8 C19.7 27.2 16.3 30.8 11.4 30.8 L9.6 30.8 C6.1 30.8 3.7 28.4 2.4 25.1 L0.9 20.4 C0.4 18.8 1.5 17.2 3.1 17.1 C4.3 17 5.2 17.7 5.9 18.7 L7 20.4 Z' });
    handEl.style.display = 'none';
    grabEl.style.display = 'none';
    svg.appendChild(pathEl); svg.appendChild(handEl); svg.appendChild(grabEl);
    curEl.appendChild(svg);

    var tagTxt = typeof c.tag === 'string' ? c.tag.trim() : (c.tag && typeof c.tag.text === 'string' ? c.tag.text.trim() : '');
    var tagEl = tagTxt ? el('div', 'kfp-cursor-tag', tagTxt) : null;
    if (tagEl) {
      tagEl.setAttribute('data-tone', (c.tag && c.tag.tone) || 'accent');
      tagEl.style.opacity = '0';
    }
    if (container && typeof container.appendChild === 'function') {
      container.appendChild(curEl);
      if (tagEl) container.appendChild(tagEl);
    }

    var t0 = wps[0].at, tEnd = wps[wps.length - 1].at, ent0 = t0 - ENT;
    var route = c.motion === 'spline' && wps.length >= 2 && tEnd > t0 && M && M.cursorRoute
      ? M.cursorRoute({ points: wps, start: t0, duration: tEnd - t0, arc: arc, curve: curveKey, maxTiltDeg: maxTilt })
      : null;

    function posAt(sec) {
      if (sec <= t0) return { x: wps[0].x, y: wps[0].y, shape: wps[0].shape };
      if (route) {
        var sp = route.sample(sec), sh = wps[0].shape;
        for (var j = 1; j < wps.length; j += 1) if (sec >= wps[j].at - 0.08) sh = wps[j].shape;
        return { x: sp.x, y: sp.y, shape: sh, sTilt: sp.tiltDeg };
      }
      for (var k = 1; k < wps.length; k += 1) {
        var a = wps[k - 1], b = wps[k];
        if (sec > b.at) continue;
        var d = Math.hypot(b.x - a.x, b.y - a.y), dep = Math.max(a.at + 0.05, b.at - clamp(d / 80, 0.28, 0.72));
        var u = ezSoft(clamp01((sec - dep) / Math.max(0.05, b.at - dep)));
        var bow = d * arc * Math.sin(Math.PI * u);
        return { x: lerp(a.x, b.x, u) - ((b.y - a.y) / (d || 1)) * bow, y: lerp(a.y, b.y, u) + ((b.x - a.x) / (d || 1)) * bow, shape: u > 0.78 ? b.shape : a.shape };
      }
      var last = wps[wps.length - 1];
      return { x: last.x, y: last.y, shape: last.shape };
    }

    var bake0 = Math.min(0, ent0);
    var bakeDur = Math.max(0.5, Math.max(tEnd + 0.8, (exitAt !== null ? exitAt + EXT : 0) + 0.4, t0 + 1) - bake0);
    var tiltSp = M && M.springTrack ? M.springTrack({
      durationSec: bakeDur, stepHz: 120, stiffness: 250, damping: 22, initial: 0,
      targetAt: function (rt) {
        var sec = bake0 + rt, p0 = posAt(sec);
        if (typeof p0.sTilt === 'number') return p0.sTilt;
        var p1 = posAt(sec + 1 / 60);
        return M.adaptiveTiltDeg({ vx: (p1.x - p0.x) * 60, vy: (p1.y - p0.y) * 60, refSpeed: 95, maxTiltDeg: maxTilt });
      },
    }) : null;
    var tagSp = tagEl && M && M.springTrack ? M.springTrack({
      durationSec: bakeDur, stepHz: 120, stiffness: 220, damping: 22,
      initial: { x: wps[0].x + 14, y: wps[0].y + 16, z: 0 },
      targetAt: function (rt) {
        var sec = bake0 + rt, p = posAt(sec), tx = p.x, ty = p.y;
        if (sec < t0) { var ep = ezSnap(clamp01((sec - ent0) / ENT)); tx = lerp(wps[0].x + 14, wps[0].x, ep); ty = lerp(wps[0].y + 16, wps[0].y, ep); }
        else if (exitAt !== null && sec >= exitAt) { var ux = ezExit(clamp01((sec - exitAt) / EXT)); tx += 22 * ux; ty += 20 * ux; }
        return { x: tx, y: ty, z: 0 };
      },
    }) : null;

    function evaluate(sec) {
      var p0 = posAt(sec), p1 = posAt(sec + 1 / 30);
      var x = p0.x, y = p0.y, vx = (p1.x - p0.x) * 14, sc = 1, dip = 0, op = 1, sh = p0.shape, rOp = 0, rSc = 0.4;
      if (sec < t0) {
        var ep = ezSnap(clamp01((sec - ent0) / ENT));
        x = lerp(wps[0].x + 14, wps[0].x, ep); y = lerp(wps[0].y + 16, wps[0].y, ep);
        sc = lerp(1.65, 1, ep); vx = -7 * (1 - ep); op = clamp01((sec - ent0) / 0.14);
      }
      for (var i = 0; i < clicks.length; i += 1) {
        var dt = sec - clicks[i];
        if (autoPtr && sh !== 'grab' && dt >= -0.14 && dt <= 0.36) sh = 'pointer';
        if (M && M.clickScale) { var cs = M.clickScale(dt, 5 / 30); sc *= cs; if (cs < 0.999) dip += (1 - cs) * 22; }
        else if (dt * 30 >= 0 && dt * 30 <= 5) { var kf = dt * 30, pr = kf <= 2 ? ezGlide(kf / 2) : 1 - ezSoft((kf - 2) / 3); sc *= 1 - 0.2 * pr; dip += 4 * pr; }
        if (dt >= 0 && dt <= 0.38) { var rp = clamp01(dt / 0.38); rSc = lerp(0.35, 1.85, ezSoft(rp)); rOp = Math.max(rOp, (1 - rp) * 0.78); }
      }
      if (exitAt !== null && sec >= exitAt) {
        var ux = ezExit(clamp01((sec - exitAt) / EXT));
        x += 22 * ux; y += 20 * ux; vx = 20 * ux; op = 1 - clamp01((ux - 0.55) / 0.45);
      }
      var lean = tiltSp ? tiltSp.sample(sec - bake0).value : clamp(vx * 0.6, -maxTilt, maxTilt);
      if (sec < t0) lean = lerp(lean, clamp(vx * 0.6, -maxTilt, maxTilt), 0.5);
      var cap = sh === 'pointer' ? Math.min(10, maxTilt) : (sh === 'grab' ? Math.min(16, maxTilt) : maxTilt);
      return { x: x, y: y, scale: sc, dipPx: dip, opacity: op, shape: sh, tiltDeg: clamp(lean, -cap, cap), rippleOp: rOp, rippleScale: rSc };
    }

    function update(sec, invScale) {
      if (sec < ent0 || (exitAt !== null && sec > exitAt + EXT)) {
        curEl.style.opacity = '0';
        if (tagEl) tagEl.style.opacity = '0';
        return;
      }
      var st = evaluate(sec), isP = st.shape === 'pointer', isG = st.shape === 'grab';
      pathEl.style.display = !isP && !isG ? 'block' : 'none';
      handEl.style.display = isP ? 'block' : 'none';
      grabEl.style.display = isG ? 'block' : 'none';
      rippleEl.style.opacity = st.rippleOp.toFixed(3);
      rippleEl.style.transform = 'scale(' + st.rippleScale.toFixed(3) + ')';
      var tx = (isP ? 10.5 : isG ? 11 : 3) * su, ty = (isP ? 3.5 : isG ? 14 : 3) * su;
      curEl.style.opacity = st.opacity.toFixed(3);
      curEl.style.left = st.x.toFixed(3) + '%';
      curEl.style.top = st.y.toFixed(3) + '%';
      curEl.style.transformOrigin = tx.toFixed(2) + 'px ' + ty.toFixed(2) + 'px';
      curEl.style.transform = 'translate(' + (-tx).toFixed(2) + 'px, ' + (-ty + st.dipPx).toFixed(2) + 'px) rotate(' + st.tiltDeg.toFixed(2) + 'deg) scale(' + (st.scale * (invScale || 1)).toFixed(4) + ')';
      if (tagEl) {
        var tp = tagSp ? tagSp.sample(sec - bake0) : { x: st.x, y: st.y };
        tagEl.style.opacity = st.opacity.toFixed(3);
        tagEl.style.left = tp.x.toFixed(3) + '%';
        tagEl.style.top = tp.y.toFixed(3) + '%';
        tagEl.style.transform = 'translate(' + (22 * su).toFixed(1) + 'px, ' + (24 * su).toFixed(1) + 'px) scale(' + (invScale || 1).toFixed(4) + ')';
      }
    }
    return { el: curEl, tagEl: tagEl, update: update, sample: evaluate, clicks: clicks };
  }

  function dragSwing(opts) {
    var M = root && root.KFTimeline && root.KFTimeline.motion;
    if (M && typeof M.dragSwing === 'function') return M.dragSwing(opts);
    var o = opts || {}, f = o.from || { x: 0, y: 0 }, to = o.to || { x: 0, y: 0 }, at = Number(o.at || 0), dur = Math.max(0.05, Number(o.duration || 1.2)), ez = easeCurve('softLand');
    return {
      peak: at + dur * 0.45, end: at + dur, legs: [{ from: f, to: to, start: at, end: at + dur }],
      sample: function (t) { var u = ez(clamp01((t - at) / dur)), x = lerp(f.x, to.x, u), y = lerp(f.y, to.y, u); return { x: x, y: y, vx: 0, vy: 0, progress: u, tiltDeg: 0, body: { x: x, y: y, angle: 0, angleDeg: 0 }, released: t >= at + dur }; },
    };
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
    dragSwing: dragSwing,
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
