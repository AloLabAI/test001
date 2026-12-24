/*
  kf-media-crash-zoom：6 帧指数级急推点名摄影机（rebound 过冲回弹 / slam 撞停震屏二选一）。
  采用统一组件外框（card / bleed）+ 3 层防脱离裁切，支持 hiresSrc 高清替换、scanHops 跳格锁定与 sideReadout 侧边读数板。
*/
(function (window, document) {
  'use strict';

  var KF = window.KF;
  if (!KF || typeof KF.define !== 'function') {
    throw new Error('[KF media-crash-zoom] 请先加载 kf.js');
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

  function easeOutExpo(t) {
    var x = clamp01(t);
    return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
  }

  function easeInOutCubic(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.5;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function buildOfflineMockup(container, el) {
    var mock = el('div', 'mock');
    mock.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 6; i += 1) {
      var cell = el('div', 'mock-cell');
      cell.appendChild(el('span', 'mock-kicker', 'PANEL 0' + (i + 1)));
      cell.appendChild(el('span', 'mock-num', i === 2 ? '-68%' : String((i + 1) * 14) + '%'));
      mock.appendChild(cell);
    }
    container.appendChild(mock);
    return mock;
  }

  KF.define('media-crash-zoom', {
    variants: ['rebound', 'slam'],
    defaults: { dur: 3.8, variant: 'rebound' },
    mediaPolicy: 'required',
    capabilities: ['video-sync', 'camera-zoom', 'focal-handoff', 'crash-zoom'],
    mediaSlots: ['media', 'hiresSrc'],
    doc:
      '全景一拍 6 帧指数级急推点名摄影机（variant="rebound" 过冲阻尼回弹 / variant="slam" 撞停震屏+冲击波+扫面二选一），' +
      '支持 hiresSrc 2× 高清局部替换、scanHops 跳格锁定与 sideReadout 侧边读数板，仅急推 6 帧加轻方向模糊、落位严格 0 模糊。' +
      'props：{ media（全景图/录屏），target: { x, y, w, h, radius?, tag?, label? }，hiresSrc?，frame?: "card"|"bleed"，sourceTag?，scale?: 1.25–4.0，pushAt?，pushDur?，windupDur?，overshoot?，shakePx?，tiltDeg?，dimOpacity?，clampToViewport?: boolean，motionBlur?: boolean，scanHops?: [{ x, y, w, h, tag? }]，sideReadout?: { side?: "left"|"right", kicker?, metric?, headline?, sub?, items?: [{ label, value }] } }。' +
      '不适用：常规平缓多点浏览（改用 media-stage + focus）或单期高频滥用（全片 crash-zoom 合计建议 ≤ 2 次）。',
    demo: {
      dur: 3.8,
      variant: 'rebound',
      props: {
        sourceTag: 'DASHBOARD',
        target: { x: 56, y: 18, w: 34, h: 34, tag: 'KEY', label: '核心耗时暴降 68%' },
        scale: 2.35,
        pushAt: 1.05,
        scanHops: [{ x: 10, y: 18, w: 32, h: 32, tag: '01' }],
        sideReadout: {
          side: 'left',
          kicker: 'RESULT',
          metric: '-68%',
          headline: '手调耗时骤降',
          sub: '急推 6 帧锁定焦点',
        },
      },
    },
    demoAlt: {
      dur: 3.8,
      variant: 'slam',
      props: {
        sourceTag: 'IMPACT LOCK',
        target: { x: 30, y: 24, w: 38, h: 36, tag: 'TARGET', label: '硬停冲击锁定' },
        scale: 2.4,
        pushAt: 1.0,
      },
    },
    build: function (ctx) {
      var props = ctx.props || {};
      var landing = ctx.variant === 'slam' ? 'slam' : 'rebound';
      var el = ctx.el;
      var isBleed = props.frame === 'bleed';

      var rawTarget = props.target && typeof props.target === 'object' ? props.target : {};
      var target = {
        x: clamp(typeof rawTarget.x === 'number' && isFinite(rawTarget.x) ? rawTarget.x : 28, 0, 95),
        y: clamp(typeof rawTarget.y === 'number' && isFinite(rawTarget.y) ? rawTarget.y : 26, 0, 95),
        w: clamp(typeof rawTarget.w === 'number' && isFinite(rawTarget.w) ? rawTarget.w : 44, 4, 96),
        h: clamp(typeof rawTarget.h === 'number' && isFinite(rawTarget.h) ? rawTarget.h : 40, 4, 96),
        radius: typeof rawTarget.radius === 'number' && isFinite(rawTarget.radius) ? Math.max(0, rawTarget.radius) : 10,
        label: String(rawTarget.label || ''),
        tag: String(rawTarget.tag || ''),
      };

      var readoutCfg = props.sideReadout && typeof props.sideReadout === 'object' ? props.sideReadout : null;
      var readoutSide = readoutCfg && readoutCfg.side === 'left' ? 'left' : 'right';
      var hasReadout = Boolean(
        readoutCfg &&
        (readoutCfg.metric || readoutCfg.headline || (Array.isArray(readoutCfg.items) && readoutCfg.items.length > 0))
      );

      var wrap = el('div', 'wrap');
      if (isBleed) wrap.classList.add('is-bleed');

      var shell = el('div', 'shell');
      shell.setAttribute('data-landing', landing);
      if (isBleed) shell.classList.add('is-bleed');

      var vp = el('div', 'viewport');
      var shakeWrap = el('div', 'shake');
      var tiltWrap = el('div', 'tilt');
      var camera = el('div', 'camera');
      var aspectRatio = typeof props.aspectRatio === 'number' && isFinite(props.aspectRatio) ? props.aspectRatio : 16 / 9;
      camera.style.aspectRatio = String(aspectRatio);
      camera.setAttribute('data-layout-allow-overflow', 'true');

      var sheet = el('div', 'sheet');
      sheet.setAttribute('data-layout-allow-overflow', 'true');

      var mediaInput = props.media !== undefined ? props.media : (props.mediaSrc || props.imageSrc || '');
      var mediaHandle = KF.mountMedia(sheet, mediaInput, {
        className: 'kf-media-crash-zoom-img',
        fit: props.fit === 'contain' ? 'contain' : 'cover',
        alt: target.label || String(props.sourceTag || ''),
        startSec: typeof props.videoStartSec === 'number' ? props.videoStartSec : undefined,
        playbackRate: typeof props.playbackRate === 'number' ? props.playbackRate : undefined,
        loop: false,
        fallback: function (container) {
          return buildOfflineMockup(container, el);
        },
      });

      // Inverse cutout spotlight mask
      var maskId = ctx.uid('mask');
      var cutoutSvg = document.createElementNS(SVG_NS, 'svg');
      cutoutSvg.setAttribute('class', 'kf-media-crash-zoom-cutout');
      cutoutSvg.setAttribute('viewBox', '0 0 1000 1000');
      cutoutSvg.setAttribute('preserveAspectRatio', 'none');
      cutoutSvg.setAttribute('aria-hidden', 'true');
      cutoutSvg.setAttribute('data-layout-ignore', 'true');

      var defs = document.createElementNS(SVG_NS, 'defs');
      var mask = document.createElementNS(SVG_NS, 'mask');
      mask.setAttribute('id', maskId);

      var maskBg = document.createElementNS(SVG_NS, 'rect');
      maskBg.setAttribute('x', '0');
      maskBg.setAttribute('y', '0');
      maskBg.setAttribute('width', '1000');
      maskBg.setAttribute('height', '1000');
      maskBg.setAttribute('fill', 'white');
      mask.appendChild(maskBg);

      var maskHole = document.createElementNS(SVG_NS, 'rect');
      var rSvg = Math.max(4, target.radius * 0.9);
      maskHole.setAttribute('x', (target.x * 10).toFixed(1));
      maskHole.setAttribute('y', (target.y * 10).toFixed(1));
      maskHole.setAttribute('width', (target.w * 10).toFixed(1));
      maskHole.setAttribute('height', (target.h * 10).toFixed(1));
      maskHole.setAttribute('rx', rSvg.toFixed(1));
      maskHole.setAttribute('ry', rSvg.toFixed(1));
      maskHole.setAttribute('fill', 'black');
      mask.appendChild(maskHole);
      defs.appendChild(mask);
      cutoutSvg.appendChild(defs);

      var dimRect = document.createElementNS(SVG_NS, 'rect');
      dimRect.setAttribute('x', '0');
      dimRect.setAttribute('y', '0');
      dimRect.setAttribute('width', '1000');
      dimRect.setAttribute('height', '1000');
      dimRect.setAttribute('fill', 'var(--kf-color-backdrop)');
      dimRect.setAttribute('mask', 'url(#' + maskId + ')');
      dimRect.setAttribute('opacity', '0');
      cutoutSvg.appendChild(dimRect);
      sheet.appendChild(cutoutSvg);

      // Optional hires target overlay
      var hiresImg = null;
      if (typeof props.hiresSrc === 'string' && props.hiresSrc.trim()) {
        hiresImg = el('img', 'hires');
        hiresImg.setAttribute('src', props.hiresSrc.trim());
        hiresImg.setAttribute('alt', target.label || '');
        hiresImg.style.left = target.x + '%';
        hiresImg.style.top = target.y + '%';
        hiresImg.style.width = target.w + '%';
        hiresImg.style.height = target.h + '%';
        hiresImg.style.borderRadius = target.radius + 'px';
        sheet.appendChild(hiresImg);
      }

      var targetRing = el('div', 'target-ring');
      targetRing.style.left = target.x + '%';
      targetRing.style.top = target.y + '%';
      targetRing.style.width = target.w + '%';
      targetRing.style.height = target.h + '%';
      targetRing.style.borderRadius = target.radius + 'px';
      targetRing.setAttribute('aria-hidden', 'true');
      sheet.appendChild(targetRing);

      // Slam shockwaves & scanline
      var shockwaves = [];
      var scanWrap = null;
      var scanBeam = null;
      var scanTrail = null;
      if (landing === 'slam') {
        for (var swi = 0; swi < 2; swi += 1) {
          var swEl = el('div', 'shockwave');
          swEl.setAttribute('aria-hidden', 'true');
          swEl.setAttribute('data-layout-ignore', 'true');
          sheet.appendChild(swEl);
          shockwaves.push(swEl);
        }
        scanWrap = el('div', 'scan-wrap');
        scanWrap.style.left = target.x + '%';
        scanWrap.style.top = target.y + '%';
        scanWrap.style.width = target.w + '%';
        scanWrap.style.height = target.h + '%';
        scanWrap.style.borderRadius = target.radius + 'px';
        scanWrap.setAttribute('aria-hidden', 'true');
        scanTrail = el('div', 'scan-trail');
        scanBeam = el('div', 'scan-beam');
        scanWrap.appendChild(scanTrail);
        scanWrap.appendChild(scanBeam);
        sheet.appendChild(scanWrap);
      }

      // 4-corner lock-on reticle
      var reticle = el('div', 'reticle');
      reticle.setAttribute('aria-hidden', 'true');
      ['tl', 'tr', 'bl', 'br'].forEach(function (c) {
        var cr = el('span', 'corner');
        cr.classList.add('is-' + c);
        reticle.appendChild(cr);
      });
      sheet.appendChild(reticle);

      var badgeEl = null;
      if (target.label && !hasReadout) {
        badgeEl = el('div', 'badge');
        if (target.tag) {
          badgeEl.appendChild(el('span', 'badge-tag', target.tag));
        }
        badgeEl.appendChild(el('span', 'badge-label', target.label));
        targetRing.appendChild(badgeEl);
      }

      camera.appendChild(sheet);
      tiltWrap.appendChild(camera);
      shakeWrap.appendChild(tiltWrap);
      vp.appendChild(shakeWrap);

      var hitGlint = el('div', 'hit-glint');
      hitGlint.setAttribute('aria-hidden', 'true');
      vp.appendChild(hitGlint);

      // Optional side readout overlay in HUD layer
      var readoutScrim = null;
      var readoutEl = null;
      var roRuleEl = null;
      if (hasReadout) {
        readoutScrim = el('div', 'readout-scrim');
        readoutScrim.classList.add('is-' + readoutSide);
        readoutScrim.setAttribute('aria-hidden', 'true');
        vp.appendChild(readoutScrim);

        readoutEl = el('div', 'readout');
        readoutEl.classList.add('is-' + readoutSide);
        if (readoutCfg.kicker) {
          var rk = el('div', 'ro-kicker');
          rk.appendChild(el('span', 'ro-dot'));
          rk.appendChild(el('span', 'ro-kicker-txt', String(readoutCfg.kicker)));
          readoutEl.appendChild(rk);
        }
        if (readoutCfg.metric) {
          readoutEl.appendChild(el('div', 'ro-metric', String(readoutCfg.metric)));
        }
        roRuleEl = el('div', 'ro-rule');
        readoutEl.appendChild(roRuleEl);
        if (readoutCfg.headline) {
          readoutEl.appendChild(el('div', 'ro-headline', String(readoutCfg.headline)));
        }
        if (readoutCfg.sub) {
          readoutEl.appendChild(el('div', 'ro-sub', String(readoutCfg.sub)));
        }
        if (Array.isArray(readoutCfg.items) && readoutCfg.items.length > 0) {
          var itemsWrap = el('div', 'ro-items');
          readoutCfg.items.slice(0, 3).forEach(function (it) {
            var row = el('div', 'ro-item');
            row.appendChild(el('span', 'ro-item-lbl', String(it.label || '')));
            row.appendChild(el('span', 'ro-item-val', String(it.value || '')));
            itemsWrap.appendChild(row);
          });
          readoutEl.appendChild(itemsWrap);
        }
        vp.appendChild(readoutEl);
      }

      shell.appendChild(vp);

      if (props.sourceTag) {
        var hud = el('div', 'hud');
        hud.setAttribute('data-layout-ignore', 'true');
        hud.appendChild(el('span', 'source-tag', String(props.sourceTag)));
        shell.appendChild(hud);
      }

      wrap.appendChild(shell);
      ctx.root.appendChild(wrap);

      return {
        shell: shell,
        vp: vp,
        shakeWrap: shakeWrap,
        tiltWrap: tiltWrap,
        camera: camera,
        sheet: sheet,
        mediaHandle: mediaHandle,
        dimRect: dimRect,
        targetRing: targetRing,
        shockwaves: shockwaves,
        scanWrap: scanWrap,
        scanBeam: scanBeam,
        scanTrail: scanTrail,
        reticle: reticle,
        badgeEl: badgeEl,
        hitGlint: hitGlint,
        readoutScrim: readoutScrim,
        readoutEl: readoutEl,
        roRuleEl: roRuleEl,
        target: target,
        hasReadout: hasReadout,
        readoutSide: readoutSide,
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var props = ctx.props || {};
      var landing = ctx.variant === 'slam' ? 'slam' : 'rebound';
      var isPortrait = ctx.ratio === '9:16';
      var target = n.target;
      var targetFx = (target.x + target.w * 0.5) / 100;
      var targetFy = (target.y + target.h * 0.5) / 100;

      var targetScale = clamp(typeof props.scale === 'number' && isFinite(props.scale) ? props.scale : 2.35, 1.25, 4.0);
      var defaultPushAt = clamp(dur * 0.28, 0.45, Math.max(0.45, Math.min(1.30, dur - 0.9)));
      var pushAt = clamp(
        typeof props.pushAt === 'number' && isFinite(props.pushAt) ? props.pushAt : defaultPushAt,
        0.18,
        Math.max(0.24, dur - 0.45)
      );
      var pushDur = clamp(typeof props.pushDur === 'number' && isFinite(props.pushDur) ? props.pushDur : 0.20, 0.12, 0.36);
      var hitAt = pushAt + pushDur;
      var windupDur = clamp(
        typeof props.windupDur === 'number' && isFinite(props.windupDur) ? props.windupDur : Math.min(0.20, pushAt * 0.30),
        0.06,
        0.30
      );
      var windStart = Math.max(0.04, pushAt - windupDur);
      var overshoot = landing === 'rebound'
        ? clamp(typeof props.overshoot === 'number' && isFinite(props.overshoot) ? props.overshoot : 0.055, 0.02, 0.08)
        : 0;
      var shakePx = landing === 'slam'
        ? clamp(typeof props.shakePx === 'number' && isFinite(props.shakePx) ? props.shakePx : 13, 0, 20)
        : 0;
      var initTiltDeg = typeof props.tiltDeg === 'number' && isFinite(props.tiltDeg)
        ? clamp(props.tiltDeg, -18, 18)
        : (landing === 'rebound' ? 7.5 : 0);
      var dimOpacity = clamp(typeof props.dimOpacity === 'number' && isFinite(props.dimOpacity) ? props.dimOpacity : 0.74, 0, 0.92);
      var clampToViewport = props.clampToViewport !== false;
      var enableMotionBlur = props.motionBlur !== false;

      var scanHops = Array.isArray(props.scanHops)
        ? props.scanHops.slice(0, 4).map(function (h) {
            return {
              x: clamp(Number(h.x || 12), 0, 95),
              y: clamp(Number(h.y || 14), 0, 95),
              w: clamp(Number(h.w || 28), 4, 96),
              h: clamp(Number(h.h || 20), 4, 96),
              tag: String(h.tag || ''),
            };
          })
        : [];

      var blurFilter =
        enableMotionBlur &&
        window.KFTimeline &&
        window.KFTimeline.motion &&
        typeof window.KFTimeline.motion.ensureDirectionalBlurSvg === 'function'
          ? window.KFTimeline.motion.ensureDirectionalBlurSvg(ctx.uid('blur'))
          : null;

      var shiftStart = hitAt + (landing === 'rebound' ? 0.34 : 0.28);
      var shiftDur = 0.56;
      var zPeak = landing === 'rebound' ? targetScale * (1 + overshoot) : targetScale;

      function computeCam(s) {
        var creepP = easeInOutCubic(clamp01(s / Math.max(0.1, windStart)));
        var windP = easeInOutCubic(clamp01((s - windStart) / Math.max(0.05, pushAt - windStart)));
        var z0 = lerp(0.94, 0.965, creepP) * lerp(1.0, 0.96, windP);
        var tilt0 = initTiltDeg * lerp(1.08, 1.0, creepP) + (initTiltDeg !== 0 ? 1.4 * windP : 0);

        var wideOffX = z0 * (targetFx - 0.5) * 100;
        var wideOffY = z0 * (targetFy - 0.5) * 100;

        var zoom = z0;
        var k = 0;
        var tilt = tilt0;

        if (s >= pushAt && s < hitAt) {
          var u = clamp01((s - pushAt) / pushDur);
          var p = u * u * u;
          zoom = Math.exp(lerp(Math.log(z0), Math.log(zPeak), p));
          k = p;
          tilt = tilt0 * (1 - p);
        } else if (s >= hitAt) {
          var dtFrames = (s - hitAt) * 30;
          if (landing === 'rebound') {
            var reb = (zPeak - targetScale) * Math.exp(-dtFrames / 2.2) * Math.cos((Math.PI * dtFrames) / 5.2);
            zoom = targetScale + (Math.abs(reb) < 0.001 ? 0 : reb);
          } else {
            zoom = targetScale;
          }
          var holdStart = hitAt + 0.55;
          if (s > holdStart && dur > holdStart + 0.2) {
            var holdP = easeInOutCubic(clamp01((s - holdStart) / (dur - holdStart)));
            zoom *= 1 + (landing === 'rebound' ? 0.015 : 0.012) * holdP;
          }
          k = 1;
          tilt = 0;
        }

        var shiftP = n.hasReadout ? easeOutCubic(clamp01((s - shiftStart) / shiftDur)) : 0;
        var endOffX = !n.hasReadout || isPortrait ? 0 : (n.readoutSide === 'right' ? -17 : 17) * shiftP;
        var endOffY = n.hasReadout && isPortrait ? -16 * shiftP : 0;

        var curOffX = lerp(wideOffX, endOffX, k);
        var curOffY = lerp(wideOffY, endOffY, k);
        var txPct = curOffX - zoom * (targetFx - 0.5) * 100;
        var tyPct = curOffY - zoom * (targetFy - 0.5) * 100;

        if (clampToViewport && zoom > 1.02) {
          var maxShift = (zoom - 1) * 50;
          txPct = clamp(txPct, -maxShift, maxShift);
          tyPct = clamp(tyPct, -maxShift, maxShift);
        }

        return { zoom: zoom, txPct: txPct, tyPct: tyPct, tilt: tilt };
      }

      function computeShake(s) {
        if (landing !== 'slam' || shakePx <= 0 || s < hitAt) {
          return { sx: 0, sy: 0, rot: 0 };
        }
        var dtFrames = (s - hitAt) * 30;
        var env = shakePx * Math.exp(-dtFrames / 1.8);
        if (env < 0.15) return { sx: 0, sy: 0, rot: 0 };
        return {
          sx: env * 0.55 * Math.sin(dtFrames * 2.4 + 0.6),
          sy: env * Math.cos(dtFrames * 2.9),
          rot: env * 0.022 * Math.sin(dtFrames * 3.7 + 1.9),
        };
      }

      function computeReticleRect(s) {
        if (scanHops.length === 0) {
          var lockP = easeOutExpo(clamp01((s - 0.14) / Math.max(0.22, windStart - 0.14)));
          var breath = easeInOutCubic(clamp01((s - windStart) / Math.max(0.05, pushAt - windStart))) *
            (1 - clamp01((s - pushAt) / Math.max(0.04, pushDur * 0.45)));
          var pad = lerp(9.5, 1.1, lockP) + 1.8 * breath;
          return {
            x: target.x - pad,
            y: target.y - pad,
            w: target.w + pad * 2,
            h: target.h + pad * 2,
            vis: clamp01((s - 0.10) / 0.14),
          };
        }
        var allBoxes = scanHops.concat([target]);
        var hopWindow = Math.max(0.25, windStart - 0.12);
        var hopStep = hopWindow / allBoxes.length;
        var cur = { x: allBoxes[0].x, y: allBoxes[0].y, w: allBoxes[0].w, h: allBoxes[0].h };
        for (var i = 1; i < allBoxes.length; i += 1) {
          var hopStart = 0.08 + i * hopStep;
          var u = easeOutExpo(clamp01((s - hopStart) / Math.min(0.22, hopStep * 0.85)));
          cur = {
            x: lerp(cur.x, allBoxes[i].x, u),
            y: lerp(cur.y, allBoxes[i].y, u),
            w: lerp(cur.w, allBoxes[i].w, u),
            h: lerp(cur.h, allBoxes[i].h, u),
          };
        }
        var isLocked = s >= windStart - 0.04;
        var breathH = easeInOutCubic(clamp01((s - windStart) / Math.max(0.05, pushAt - windStart))) *
          (1 - clamp01((s - pushAt) / Math.max(0.04, pushDur * 0.45)));
        var padH = (isLocked ? 0.9 : 1.8) + 1.8 * breathH;
        return {
          x: cur.x - padH,
          y: cur.y - padH,
          w: cur.w + padH * 2,
          h: cur.h + padH * 2,
          vis: clamp01(s / 0.12),
        };
      }

      var clock = { s: 0 };

      function render() {
        var s = clamp(clock.s, 0, dur);

        if (n.mediaHandle && n.mediaHandle.isVideo) {
          n.mediaHandle.sync(s);
        }

        var introOp = clamp01(s / Math.min(0.14, dur * 0.08));
        n.shell.style.opacity = introOp.toFixed(3);

        var cam = computeCam(s);
        var shk = computeShake(s);

        if (Math.abs(shk.sx) > 0.01 || Math.abs(shk.sy) > 0.01 || Math.abs(shk.rot) > 0.001) {
          n.shakeWrap.style.transform =
            'translate(' + shk.sx.toFixed(2) + 'px, ' + shk.sy.toFixed(2) + 'px) rotate(' + shk.rot.toFixed(3) + 'deg)';
        } else {
          n.shakeWrap.style.transform = '';
        }

        if (Math.abs(cam.tilt) > 0.02) {
          n.tiltWrap.style.transform = 'perspective(1800px) rotateX(' + cam.tilt.toFixed(2) + 'deg)';
        } else {
          n.tiltWrap.style.transform = '';
        }

        n.camera.style.transform =
          'translate(' + cam.txPct.toFixed(2) + '%, ' + cam.tyPct.toFixed(2) + '%) scale(' + cam.zoom.toFixed(4) + ')';

        if (blurFilter) {
          if (s >= pushAt && s < hitAt) {
            var prevCam = computeCam(Math.max(0, s - 1 / 45));
            var dz = Math.abs(cam.zoom - prevCam.zoom);
            var dtx = Math.abs(cam.txPct - prevCam.txPct);
            var dty = Math.abs(cam.tyPct - prevCam.tyPct);
            var speed = dz * 11 + Math.hypot(dtx, dty) * 0.22;
            var blurAmt = speed > 0.35 ? clamp((speed - 0.35) * 0.95, 0, 5.8) : 0;
            var bx = blurAmt * (dtx >= dty ? 1.0 : 0.72);
            var by = blurAmt * (dty >= dtx ? 1.0 : 0.72);
            blurFilter.setBlur(bx, by, n.sheet);
          } else {
            blurFilter.setBlur(0, 0, n.sheet);
          }
        }

        var afterHit = s >= hitAt;
        var dimP = afterHit
          ? (landing === 'slam' ? clamp01((s - hitAt) / 0.08) : easeOutCubic(clamp01((s - hitAt) / 0.24)))
          : 0;
        n.dimRect.setAttribute('opacity', (dimOpacity * dimP).toFixed(3));
        n.targetRing.style.opacity = dimP.toFixed(3);

        var ret = computeReticleRect(s);
        var retFadeAfterHit = afterHit ? (landing === 'slam' ? 0.92 : 0.55) : 1;
        n.reticle.style.left = ret.x.toFixed(2) + '%';
        n.reticle.style.top = ret.y.toFixed(2) + '%';
        n.reticle.style.width = ret.w.toFixed(2) + '%';
        n.reticle.style.height = ret.h.toFixed(2) + '%';
        n.reticle.style.opacity = (ret.vis * retFadeAfterHit).toFixed(3);

        if (landing === 'rebound') {
          var gFrames = afterHit ? (s - hitAt) * 30 : -1;
          var gOp = gFrames >= 0 && gFrames < 14 ? Math.exp(-gFrames / 3.0) * 0.85 : 0;
          n.hitGlint.style.opacity = gOp > 0.01 ? gOp.toFixed(3) : '0';
        } else {
          var sFrames = afterHit ? (s - hitAt) * 30 : -1;
          n.hitGlint.style.opacity = sFrames >= 0 && sFrames < 2 ? (sFrames < 1 ? '0.65' : '0.22') : '0';
          for (var k = 0; k < n.shockwaves.length; k += 1) {
            var swStart = hitAt + k * 0.09;
            var swU = clamp01((s - swStart) / 0.48);
            var swE = easeOutExpo(swU);
            var grow = (k === 0 ? 7.5 : 4.2) * swE;
            var swOp = s >= swStart && swU < 0.99 ? (1 - swU) * (k === 0 ? 0.95 : 0.6) : 0;
            n.shockwaves[k].style.left = (target.x - grow).toFixed(2) + '%';
            n.shockwaves[k].style.top = (target.y - grow).toFixed(2) + '%';
            n.shockwaves[k].style.width = (target.w + grow * 2).toFixed(2) + '%';
            n.shockwaves[k].style.height = (target.h + grow * 2).toFixed(2) + '%';
            n.shockwaves[k].style.borderRadius = (target.radius + grow * 2.2).toFixed(1) + 'px';
            n.shockwaves[k].style.opacity = swOp.toFixed(3);
          }
          if (n.scanWrap && n.scanBeam && n.scanTrail) {
            var scanStart = hitAt + 0.22;
            var scanU = clamp01((s - scanStart) / 0.52);
            var scanActive = s >= scanStart && scanU < 0.99;
            n.scanWrap.style.opacity = scanActive ? '1' : '0';
            if (scanActive) {
              var beamPct = lerp(-8, 106, easeOutCubic(scanU));
              n.scanBeam.style.top = beamPct.toFixed(2) + '%';
              n.scanTrail.style.top = (beamPct - 28).toFixed(2) + '%';
            }
          }
        }

        if (n.badgeEl) {
          var bInP = clamp01((s - (hitAt + 0.12)) / 0.26);
          var bPop = bInP > 0 ? easeOutBack(bInP) : 0;
          var invScale = 1 / Math.max(0.85, cam.zoom);
          n.badgeEl.style.opacity = clamp01(bInP * 2.4).toFixed(3);
          n.badgeEl.style.transform =
            'translateX(-50%) translateY(' + lerp(10, 0, bPop).toFixed(2) + 'px) scale(' + (invScale * lerp(0.82, 1, bPop)).toFixed(4) + ')';
        }

        if (n.readoutEl && n.readoutScrim) {
          var roStart = shiftStart + 0.14;
          var roP = easeOutCubic(clamp01((s - roStart) / 0.36));
          var scrimP = easeOutCubic(clamp01((s - shiftStart) / 0.32));
          n.readoutScrim.style.opacity = scrimP.toFixed(3);
          n.readoutEl.style.opacity = roP.toFixed(3);
          var slideShift = isPortrait ? 0 : (n.readoutSide === 'right' ? 18 : -18) * (1 - roP);
          var yBase = isPortrait ? (1 - roP) * 14 : 0;
          n.readoutEl.style.transform = isPortrait
            ? 'translateY(' + yBase.toFixed(2) + 'px)'
            : 'translateY(-50%) translateX(' + slideShift.toFixed(2) + 'px)';
          if (n.roRuleEl) {
            n.roRuleEl.style.transform = 'scaleX(' + easeOutExpo(clamp01((s - (roStart + 0.08)) / 0.32)).toFixed(4) + ')';
          }
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    },
  });
})(window, document);
