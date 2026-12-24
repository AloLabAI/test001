/*
  kf-media-stage：单图 / 单录屏全能素材展示舞台（clean / tilt-reveal / phone）。
  3 层防脱离外壳结构（shell → viewport 硬裁切 → camera 内部画布），正交支持平缓放大聚焦（focus）与随图圈重点/划线（marks）。
*/
(function (window, document) {
  'use strict';

  var KF = window.KF;
  if (!KF || typeof KF.define !== 'function') {
    throw new Error('[KF media-stage] 请先加载 kf.js');
  }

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

  function easeOutCubic(t) {
    var u = 1 - clamp01(t);
    return 1 - u * u * u;
  }

  function easeInOutCubic(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function buildOfflineMockup(container, el) {
    var mock = el('div', 'mock');
    mock.setAttribute('aria-hidden', 'true');
    var bar = el('div', 'mock-bar');
    bar.appendChild(el('span', 'mock-pill', 'LIVE WORKSPACE'));
    bar.appendChild(el('span', 'mock-meta', '1920 × 1080'));
    mock.appendChild(bar);

    var grid = el('div', 'mock-grid');
    for (var i = 0; i < 4; i += 1) {
      var tile = el('div', 'mock-tile');
      tile.appendChild(el('span', 'mock-kicker', 'MODULE 0' + (i + 1)));
      tile.appendChild(el('span', 'mock-val', i === 1 ? '+68%' : i === 0 ? '2.4s' : i === 2 ? '99.4%' : '4x'));
      tile.appendChild(el('div', 'mock-line'));
      grid.appendChild(tile);
    }
    mock.appendChild(grid);
    container.appendChild(mock);
    return mock;
  }

  function normalizeFocusStops(rawFocus, dur) {
    if (!rawFocus) return [];
    var list = Array.isArray(rawFocus) ? rawFocus : [rawFocus];
    var valid = [];
    for (var i = 0; i < list.length && valid.length < 4; i += 1) {
      var item = list[i];
      if (!item || typeof item !== 'object') continue;
      var x = clamp(typeof item.x === 'number' && isFinite(item.x) ? item.x : 20, 0, 94);
      var y = clamp(typeof item.y === 'number' && isFinite(item.y) ? item.y : 20, 0, 94);
      var w = clamp(typeof item.w === 'number' && isFinite(item.w) ? item.w : 40, 4, 100 - x);
      var h = clamp(typeof item.h === 'number' && isFinite(item.h) ? item.h : 30, 4, 100 - y);
      var scale = clamp(typeof item.scale === 'number' && isFinite(item.scale) ? item.scale : 1.45, 1.0, 3.0);
      var moveDur = clamp(typeof item.moveDur === 'number' && isFinite(item.moveDur) ? item.moveDur : 0.55, 0.18, 1.4);
      var dimOpacity = clamp(
        typeof item.dimOpacity === 'number' && isFinite(item.dimOpacity) ? item.dimOpacity : 0.54,
        0,
        0.88
      );
      var radius = typeof item.radius === 'number' && isFinite(item.radius) ? Math.max(0, item.radius) : 10;
      valid.push({
        x: x,
        y: y,
        w: w,
        h: h,
        scale: scale,
        moveDur: moveDur,
        dimOpacity: dimOpacity,
        radius: radius,
        at: typeof item.at === 'number' && isFinite(item.at) ? Math.max(0.05, item.at) : null,
        tag: item.tag ? String(item.tag) : '',
        label: item.label ? String(item.label) : '',
      });
    }
    var count = valid.length;
    for (var k = 0; k < count; k += 1) {
      if (valid[k].at === null) {
        valid[k].at = Number((0.45 + (k * Math.max(0.7, (dur - 0.8) / Math.max(1, count)))).toFixed(3));
      }
    }
    return valid;
  }

  function normalizeMarks(rawMarks, dur) {
    if (!Array.isArray(rawMarks) || rawMarks.length === 0) return [];
    var out = [];
    for (var i = 0; i < rawMarks.length && out.length < 6; i += 1) {
      var m = rawMarks[i];
      if (!m || typeof m !== 'object') continue;
      var type =
        m.type === 'circle' || m.type === 'underline' || m.type === 'box' ? m.type : 'highlight';
      var tone =
        m.tone === 'warning' || m.tone === 'success' || m.tone === 'accent'
          ? m.tone
          : (type === 'highlight' ? 'warning' : 'accent');
      var x = clamp(typeof m.x === 'number' && isFinite(m.x) ? m.x : 15, 0, 96);
      var y = clamp(typeof m.y === 'number' && isFinite(m.y) ? m.y : 20, 0, 96);
      var w = clamp(typeof m.w === 'number' && isFinite(m.w) ? m.w : 32, 3, 100 - x);
      var h = clamp(typeof m.h === 'number' && isFinite(m.h) ? m.h : 8, 2, 100 - y);
      var at =
        typeof m.at === 'number' && isFinite(m.at)
          ? Math.max(0.05, m.at)
          : Math.min(dur * 0.7, 0.42 + out.length * 0.48);
      var mdur = clamp(typeof m.dur === 'number' && isFinite(m.dur) ? m.dur : 0.42, 0.14, 1.4);
      out.push({ type: type, tone: tone, x: x, y: y, w: w, h: h, at: at, dur: mdur });
    }
    return out;
  }

  function computeFocusCamera(stops, s, clampToViewport, kenBurns) {
    if (!stops.length) {
      return {
        scale: kenBurns ? 1 + 0.05 * clamp01(s) : 1,
        txPct: 0,
        tyPct: 0,
        activeStop: null,
        focusWeight: 0,
        box: null,
      };
    }

    var first = stops[0];
    var scale = 1;
    var txPct = 0;
    var tyPct = 0;
    var focusWeight = 0;
    var activeStop = null;
    var curBox = { x: first.x, y: first.y, w: first.w, h: first.h, radius: first.radius, dimOpacity: first.dimOpacity };

    function stopTarget(st) {
      var fx = (st.x + st.w * 0.5) / 100;
      var fy = (st.y + st.h * 0.5) / 100;
      var tx = (0.5 - fx) * 100 * st.scale;
      var ty = (0.5 - fy) * 100 * st.scale;
      if (clampToViewport && st.scale > 1.001) {
        var maxShift = (st.scale - 1) * 50;
        tx = clamp(tx, -maxShift, maxShift);
        ty = clamp(ty, -maxShift, maxShift);
      }
      return { scale: st.scale, tx: tx, ty: ty };
    }

    var enterStart = Math.max(0, first.at - first.moveDur);
    if (s < enterStart) {
      return { scale: 1, txPct: 0, tyPct: 0, activeStop: null, focusWeight: 0, box: curBox };
    }

    var t0 = stopTarget(first);
    var p0 = easeInOutCubic(clamp01((s - enterStart) / first.moveDur));
    scale = lerp(1, t0.scale, p0);
    txPct = lerp(0, t0.tx, p0);
    tyPct = lerp(0, t0.ty, p0);
    focusWeight = p0;
    if (p0 > 0.35) activeStop = first;

    for (var i = 1; i < stops.length; i += 1) {
      var prev = stops[i - 1];
      var next = stops[i];
      var segStart = Math.max(prev.at + 0.08, next.at - next.moveDur);
      if (s < segStart) break;
      var u = easeInOutCubic(clamp01((s - segStart) / next.moveDur));
      var tn = stopTarget(next);
      scale = lerp(scale, tn.scale, u);
      txPct = lerp(txPct, tn.tx, u);
      tyPct = lerp(tyPct, tn.ty, u);
      curBox = {
        x: lerp(curBox.x, next.x, u),
        y: lerp(curBox.y, next.y, u),
        w: lerp(curBox.w, next.w, u),
        h: lerp(curBox.h, next.h, u),
        radius: lerp(curBox.radius, next.radius, u),
        dimOpacity: lerp(curBox.dimOpacity, next.dimOpacity, u),
      };
      if (u > 0.45) activeStop = next;
    }

    if (clampToViewport && scale > 1.001) {
      var finalMax = (scale - 1) * 50;
      txPct = clamp(txPct, -finalMax, finalMax);
      tyPct = clamp(tyPct, -finalMax, finalMax);
    }

    return { scale: scale, txPct: txPct, tyPct: tyPct, activeStop: activeStop, focusWeight: focusWeight, box: curBox };
  }

  KF.define('media-stage', {
    variants: ['clean', 'tilt-reveal', 'phone'],
    defaults: { dur: 3.6, variant: 'clean' },
    mediaPolicy: 'required',
    capabilities: ['video-sync', 'camera-zoom', 'focal-handoff'],
    mediaSlots: ['media'],
    doc:
      '单图 / 单录屏全能素材展示舞台（内置 clean 展板、tilt-reveal 3D 倾角立起、phone 竖屏手机容器），' +
      '采用 3 层防脱离外壳并正交支持平缓放大聚焦（focus + 边界钳位 + 真镂空聚光）与随图圈重点/划线（marks: highlight|circle|underline|box）。' +
      'props：{ media（图片/录屏路径或 { src, kind?, fit?, startSec?, playbackRate?, loop? }），frame?: "card"|"bleed"，fit?: "cover"|"contain"，tightFrame?: boolean，tightAlign?: "center"|"left"|"right"，kenBurns?: boolean，sourceTag?，caption?，reflection?: boolean，tiltDeg?，tiltReveal?: { startAt?, dur?, rotY?, rotX? }，clampToViewport?: boolean，focus?: stop | stop[]，marks?: [{ type, x, y, w, h, at?, dur?, tone? }] }。' +
      '不适用：全片强重音 6 帧急推点名（改用 media-crash-zoom）、2–4 张多图变形展示（改用 media-grid-hero）或多视频同屏（改用 media-live-bento）；禁止无真实素材用于成片举证。',
    demo: {
      dur: 3.6,
      variant: 'clean',
      props: {
        sourceTag: 'STUDIO DEMO',
        caption: '平缓聚焦与随图局部标注重绘演示',
        focus: [
          { x: 52, y: 18, w: 40, h: 36, scale: 1.48, at: 1.0, tag: '01', label: '核心涨幅区' },
        ],
        marks: [
          { type: 'highlight', x: 56, y: 34, w: 30, h: 9, at: 1.35, tone: 'warning' },
          { type: 'circle', x: 54, y: 21, w: 34, h: 28, at: 2.0, tone: 'accent' },
        ],
      },
    },
    demoAlt: {
      dur: 3.6,
      variant: 'tilt-reveal',
      props: {
        sourceTag: '3D REVEAL',
        reflection: true,
        tiltReveal: { startAt: 0.65, dur: 1.25, rotY: -14, rotX: 5 },
      },
    },
    build: function (ctx) {
      var props = ctx.props || {};
      var variant = ctx.variant;
      var el = ctx.el;
      var isBleed = variant !== 'phone' && props.frame === 'bleed';
      var isTightFrame = variant !== 'phone' && Boolean(props.tightFrame);
      var isPhone = variant === 'phone';

      var wrap = el('div', 'wrap');
      if (isBleed) wrap.classList.add('is-bleed');
      if (isTightFrame) wrap.classList.add('is-tight-frame');
      if (isPhone) wrap.classList.add('is-phone');

      var shell = el('div', 'shell');
      if (isBleed) shell.classList.add('is-bleed');
      if (isTightFrame) shell.classList.add('is-tight-frame');
      if (isPhone) {
        shell.classList.add('is-phone');
        var notch = el('div', 'phone-notch');
        notch.setAttribute('aria-hidden', 'true');
        notch.setAttribute('data-layout-ignore', 'true');
        shell.appendChild(notch);
        if (typeof props.tiltDeg === 'number' && isFinite(props.tiltDeg) && Math.abs(props.tiltDeg) > 0.05) {
          shell.style.transform = 'perspective(1200px) rotateY(' + clamp(props.tiltDeg, -14, 14).toFixed(2) + 'deg)';
        }
      }

      var viewport = el('div', 'viewport');
      var camera = el('div', 'camera');

      var mediaInput = props.media !== undefined ? props.media : (props.mediaSrc || props.imageSrc || '');
      var fitMode = props.fit === 'contain' ? 'contain' : 'cover';
      var mediaHandle = KF.mountMedia(camera, mediaInput, {
        className: 'kf-media-stage-media',
        fit: fitMode,
        alt: props.caption || props.sourceTag || '',
        startSec: typeof props.videoStartSec === 'number' ? props.videoStartSec : undefined,
        playbackRate: typeof props.playbackRate === 'number' ? props.playbackRate : undefined,
        loop: props.loop,
        fallback: function (targetEl) {
          return buildOfflineMockup(targetEl, el);
        },
      });

      // Layer 3b: Optional true cutout spotlight + focus ring inside camera space
      var hasFocus = Boolean(props.focus && (!Array.isArray(props.focus) || props.focus.length > 0));
      var cutoutSvg = null;
      var maskHole = null;
      var dimRect = null;
      var focusRing = null;
      if (hasFocus) {
        var maskId = ctx.uid('focus-mask');
        cutoutSvg = document.createElementNS(SVG_NS, 'svg');
        cutoutSvg.setAttribute('class', 'kf-media-stage-cutout');
        cutoutSvg.setAttribute('viewBox', '0 0 1000 1000');
        cutoutSvg.setAttribute('preserveAspectRatio', 'none');
        cutoutSvg.setAttribute('aria-hidden', 'true');
        cutoutSvg.setAttribute('data-layout-ignore', 'true');

        var defs = document.createElementNS(SVG_NS, 'defs');
        var mask = document.createElementNS(SVG_NS, 'mask');
        mask.setAttribute('id', maskId);
        var mBg = document.createElementNS(SVG_NS, 'rect');
        mBg.setAttribute('x', '0');
        mBg.setAttribute('y', '0');
        mBg.setAttribute('width', '1000');
        mBg.setAttribute('height', '1000');
        mBg.setAttribute('fill', 'white');
        mask.appendChild(mBg);

        maskHole = document.createElementNS(SVG_NS, 'rect');
        maskHole.setAttribute('x', '0');
        maskHole.setAttribute('y', '0');
        maskHole.setAttribute('width', '1000');
        maskHole.setAttribute('height', '1000');
        maskHole.setAttribute('rx', '10');
        maskHole.setAttribute('ry', '10');
        maskHole.setAttribute('fill', 'black');
        mask.appendChild(maskHole);
        defs.appendChild(mask);
        cutoutSvg.appendChild(defs);

        dimRect = document.createElementNS(SVG_NS, 'rect');
        dimRect.setAttribute('x', '0');
        dimRect.setAttribute('y', '0');
        dimRect.setAttribute('width', '1000');
        dimRect.setAttribute('height', '1000');
        dimRect.setAttribute('fill', 'var(--kf-color-backdrop)');
        dimRect.setAttribute('mask', 'url(#' + maskId + ')');
        dimRect.setAttribute('opacity', '0');
        cutoutSvg.appendChild(dimRect);
        camera.appendChild(cutoutSvg);

        focusRing = el('div', 'focus-ring');
        focusRing.setAttribute('aria-hidden', 'true');
        camera.appendChild(focusRing);
      }

      // Layer 3c: Camera-space marks (highlight / circle / underline / box)
      var marksLayer = null;
      var markNodes = [];
      var rawMarks = Array.isArray(props.marks) ? props.marks : [];
      if (rawMarks.length > 0) {
        marksLayer = el('div', 'marks');
        marksLayer.setAttribute('aria-hidden', 'true');
        marksLayer.setAttribute('data-layout-ignore', 'true');
        for (var mi = 0; mi < rawMarks.length && mi < 6; mi += 1) {
          var rm = rawMarks[mi];
          if (!rm || typeof rm !== 'object') continue;
          var mType = rm.type === 'circle' || rm.type === 'underline' || rm.type === 'box' ? rm.type : 'highlight';
          var mTone = rm.tone === 'warning' || rm.tone === 'success' || rm.tone === 'accent'
            ? rm.tone
            : (mType === 'highlight' ? 'warning' : 'accent');
          var node = el('div', 'mark');
          node.classList.add('is-' + mType);
          node.classList.add('is-tone-' + mTone);
          var strokePath = null;
          var pathLen = 300;
          if (mType === 'circle' || mType === 'underline') {
            var mSvg = document.createElementNS(SVG_NS, 'svg');
            mSvg.setAttribute('class', 'kf-media-stage-mark-svg');
            mSvg.setAttribute('viewBox', '0 0 100 100');
            mSvg.setAttribute('preserveAspectRatio', 'none');
            strokePath = document.createElementNS(SVG_NS, 'path');
            strokePath.setAttribute('class', 'kf-media-stage-mark-path');
            if (mType === 'circle') {
              strokePath.setAttribute(
                'd',
                'M 52 6 C 82 5, 97 24, 95 52 C 93 80, 74 96, 46 95 C 18 94, 4 76, 5 48 C 6 20, 26 7, 56 8'
              );
              pathLen = 290;
            } else {
              strokePath.setAttribute('d', 'M 2 76 Q 48 54 98 72');
              pathLen = 110;
            }
            strokePath.setAttribute('stroke-dasharray', String(pathLen));
            strokePath.setAttribute('stroke-dashoffset', String(pathLen));
            mSvg.appendChild(strokePath);
            node.appendChild(mSvg);
          }
          marksLayer.appendChild(node);
          markNodes.push({ el: node, path: strokePath, pathLen: pathLen, type: mType });
        }
        camera.appendChild(marksLayer);
      }

      viewport.appendChild(camera);
      shell.appendChild(viewport);

      // Layer 4: Fixed HUD (sourceTag / focus step pill / caption) outside camera zoom
      var hud = el('div', 'hud');
      hud.setAttribute('data-layout-ignore', 'true');
      var sourceBadge = null;
      if (props.sourceTag && !isPhone) {
        sourceBadge = el('span', 'source-tag', String(props.sourceTag));
        hud.appendChild(sourceBadge);
      }
      var focusHud = null;
      var focusTagEl = null;
      var focusLabelEl = null;
      if (hasFocus) {
        focusHud = el('div', 'focus-hud');
        focusTagEl = el('span', 'focus-tag');
        focusLabelEl = el('span', 'focus-label');
        focusHud.appendChild(focusTagEl);
        focusHud.appendChild(focusLabelEl);
        hud.appendChild(focusHud);
      }
      if (sourceBadge || focusHud) {
        shell.appendChild(hud);
      }

      var captionEl = null;
      if (props.caption && !isPhone && !isBleed) {
        captionEl = el('div', 'caption', String(props.caption));
        shell.appendChild(captionEl);
      }

      if (isPhone) {
        var phoneBar = el('div', 'phone-bar');
        phoneBar.setAttribute('aria-hidden', 'true');
        phoneBar.setAttribute('data-layout-ignore', 'true');
        shell.appendChild(phoneBar);
      }

      wrap.appendChild(shell);

      if (props.reflection && !isBleed) {
        var refl = el('div', 'reflection');
        refl.setAttribute('aria-hidden', 'true');
        refl.setAttribute('data-layout-ignore', 'true');
        wrap.appendChild(refl);
      }

      ctx.root.appendChild(wrap);

      return {
        wrap: wrap,
        shell: shell,
        viewport: viewport,
        camera: camera,
        mediaHandle: mediaHandle,
        maskHole: maskHole,
        dimRect: dimRect,
        focusRing: focusRing,
        focusHud: focusHud,
        focusTagEl: focusTagEl,
        focusLabelEl: focusLabelEl,
        markNodes: markNodes,
        isBleed: isBleed,
        isPhone: isPhone,
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var props = ctx.props || {};
      var variant = ctx.variant;
      var stops = normalizeFocusStops(props.focus, dur);
      var marks = normalizeMarks(props.marks, dur);
      var clampToViewport = props.clampToViewport !== false;
      var enableKenBurns = stops.length === 0 && props.kenBurns !== false;
      var basePhoneTilt =
        n.isPhone && typeof props.tiltDeg === 'number' && isFinite(props.tiltDeg)
          ? clamp(props.tiltDeg, -14, 14)
          : 0;

      // Apply normalized box coords to mark nodes
      for (var mi = 0; mi < marks.length && mi < n.markNodes.length; mi += 1) {
        var mk = marks[mi];
        var mn = n.markNodes[mi];
        mn.el.style.left = mk.x.toFixed(2) + '%';
        mn.el.style.top = mk.y.toFixed(2) + '%';
        mn.el.style.width = mk.w.toFixed(2) + '%';
        mn.el.style.height = mk.h.toFixed(2) + '%';
      }

      var trCfg = props.tiltReveal && typeof props.tiltReveal === 'object' ? props.tiltReveal : {};
      var trStart = typeof trCfg.startAt === 'number' && isFinite(trCfg.startAt) ? trCfg.startAt : Math.min(0.65, dur * 0.24);
      var trDur = Math.max(0.35, Number(trCfg.dur || Math.min(1.35, dur * 0.42)));
      var targetRotY = typeof trCfg.rotY === 'number' && isFinite(trCfg.rotY) ? trCfg.rotY : -15;
      var targetRotX = typeof trCfg.rotX === 'number' && isFinite(trCfg.rotX) ? trCfg.rotX : 5.5;
      var introDur = Math.min(0.42, dur * 0.22);

      var clock = { s: 0 };

      function render() {
        var s = clamp(clock.s, 0, dur);

        if (n.mediaHandle && n.mediaHandle.isVideo) {
          n.mediaHandle.sync(s);
        }

        // Layer 1: Shell intro & optional 3D tilt-reveal (never zooms media out of viewport)
        var introP = easeOutCubic(clamp01(s / Math.max(0.08, introDur)));
        n.shell.style.opacity = introP.toFixed(3);
        if (variant === 'tilt-reveal') {
          var tp = easeInOutCubic(clamp01((s - trStart) / trDur));
          var drift = tp > 0.99 ? Math.sin((s - (trStart + trDur)) * 0.9) * 1.15 : 0;
          var ry = targetRotY * tp + drift;
          var rx = targetRotX * tp;
          var scIntro = lerp(0.96, 1, introP);
          n.shell.style.transform =
            'perspective(1150px) rotateY(' + ry.toFixed(2) + 'deg) rotateX(' + rx.toFixed(2) + 'deg) scale(' + scIntro.toFixed(4) + ')';
        } else if (n.isPhone && Math.abs(basePhoneTilt) > 0.05) {
          n.shell.style.transform =
            'perspective(1200px) rotateY(' + basePhoneTilt.toFixed(2) + 'deg) translateY(' + lerp(16, 0, introP).toFixed(2) + 'px) scale(' + lerp(0.96, 1, introP).toFixed(4) + ')';
        } else if (!n.isBleed) {
          n.shell.style.transform =
            'translateY(' + lerp(14, 0, introP).toFixed(2) + 'px) scale(' + lerp(0.97, 1, introP).toFixed(4) + ')';
        }

        // Layer 3: Camera zoom & pan (strictly clipped inside Layer 2 viewport)
        var cam = computeFocusCamera(stops, stops.length ? s : s / Math.max(0.2, dur), clampToViewport, enableKenBurns);
        n.camera.style.transform =
          'translate(' + cam.txPct.toFixed(3) + '%, ' + cam.tyPct.toFixed(3) + '%) scale(' + cam.scale.toFixed(4) + ')';

        // True cutout spotlight + focus ring
        if (n.maskHole && n.dimRect && n.focusRing && cam.box) {
          var b = cam.box;
          var fw = cam.focusWeight;
          n.maskHole.setAttribute('x', (b.x * 10).toFixed(1));
          n.maskHole.setAttribute('y', (b.y * 10).toFixed(1));
          n.maskHole.setAttribute('width', (b.w * 10).toFixed(1));
          n.maskHole.setAttribute('height', (b.h * 10).toFixed(1));
          n.maskHole.setAttribute('rx', (b.radius * 0.9).toFixed(1));
          n.maskHole.setAttribute('ry', (b.radius * 0.9).toFixed(1));
          n.dimRect.setAttribute('opacity', (b.dimOpacity * fw).toFixed(3));

          n.focusRing.style.left = b.x.toFixed(2) + '%';
          n.focusRing.style.top = b.y.toFixed(2) + '%';
          n.focusRing.style.width = b.w.toFixed(2) + '%';
          n.focusRing.style.height = b.h.toFixed(2) + '%';
          n.focusRing.style.borderRadius = b.radius.toFixed(1) + 'px';
          n.focusRing.style.opacity = fw.toFixed(3);
        }

        // Layer 4: Fixed HUD step readout
        if (n.focusHud) {
          if (cam.activeStop && (cam.activeStop.tag || cam.activeStop.label)) {
            n.focusHud.style.opacity = cam.focusWeight.toFixed(3);
            n.focusTagEl.textContent = cam.activeStop.tag || '';
            n.focusTagEl.hidden = !cam.activeStop.tag;
            n.focusLabelEl.textContent = cam.activeStop.label || '';
          } else {
            n.focusHud.style.opacity = '0';
            n.focusTagEl.textContent = '';
            n.focusTagEl.hidden = false;
            n.focusLabelEl.textContent = '';
          }
        }

        // Layer 3c: Camera-space marks
        for (var i = 0; i < marks.length && i < n.markNodes.length; i += 1) {
          var m = marks[i];
          var node = n.markNodes[i];
          var mp = easeOutCubic(clamp01((s - m.at) / m.dur));
          if (m.type === 'highlight') {
            node.el.style.opacity = mp > 0.01 ? '1' : '0';
            node.el.style.transform = 'scaleX(' + mp.toFixed(4) + ')';
          } else if (m.type === 'box') {
            node.el.style.opacity = mp.toFixed(3);
            node.el.style.transform = 'scale(' + lerp(1.06, 1, mp).toFixed(4) + ')';
          } else if (node.path) {
            node.el.style.opacity = mp > 0.01 ? '1' : '0';
            node.path.setAttribute('stroke-dashoffset', (node.pathLen * (1 - mp)).toFixed(2));
          }
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    },
  });
})(window, document);
