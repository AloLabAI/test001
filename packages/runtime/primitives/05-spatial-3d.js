/**
 * KFPrimitives — 05-spatial-3d: Schematic diagram stage, 2.5D infinite canvas, 3D spatial wall & high-craft containers (MIT).
 */
(function (root) {
  'use strict';
  var P = (root && root.KFPrimitives) || (typeof module !== 'undefined' && module.exports) || {};
  var h = P._h;
  var clamp01 = h.clamp01, clamp = h.clamp, lerp = h.lerp, easeCurve = h.easeCurve, el = h.el, svgEl = h.svgEl;
  var createCursor = P.createCursor;

  /**
   * 25. G5 Lightweight Schematic Stage (v1.3 — pure-text shot companion diagrams)
   * Declarative SVG draw-on paths, connectors with auto-arrows, "light-on-arrival" nodes,
   * 12 clean-room minimal stroke icons, and path travellers — 100% deterministic & tokenized.
   */
  var SCHEMATIC_ICON_PATHS = {
    doc: ['M6 3 H14 L19 8 V21 H6 Z', 'M14 3 V8 H19', 'M9 13 H16', 'M9 17 H14'],
    stack: ['M4 8 L12 4 L20 8 L12 12 Z', 'M4 13 L12 17 L20 13', 'M4 17 L12 21 L20 17'],
    cpu: ['M7 7 H17 V17 H7 Z', 'M10 10 H14 V14 H10 Z', 'M9 3 V7 M15 3 V7 M9 17 V21 M15 17 V21 M3 9 H7 M3 15 H7 M17 9 H21 M17 15 H21'],
    database: ['M5 6 C5 4.3 8.1 3 12 3 C15.9 3 19 4.3 19 6 C19 7.7 15.9 9 12 9 C8.1 9 5 7.7 5 6 Z', 'M5 6 V18 C5 19.7 8.1 21 12 21 C15.9 21 19 19.7 19 18 V6', 'M5 12 C5 13.7 8.1 15 12 15 C15.9 15 19 13.7 19 12'],
    branch: ['M7 5 V19', 'M7 12 C12 12 13 8 18 8', 'M15 5 L18 8 L15 11', 'M7 12 C12 12 13 17 18 17'],
    check: ['M4 12.5 L9.5 18 L20 6.5'],
    cross: ['M6 6 L18 18', 'M18 6 L6 18'],
    clock: ['M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 Z', 'M12 7 V12 L15.5 14'],
    search: ['M10.5 4 A6.5 6.5 0 1 0 10.5 17 A6.5 6.5 0 1 0 10.5 4 Z', 'M15.5 15.5 L20 20'],
    spark: ['M12 3 L14.2 9.8 L21 12 L14.2 14.2 L12 21 L9.8 14.2 L3 12 L9.8 9.8 Z'],
    globe: ['M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 Z', 'M3 12 H21', 'M12 3 C15 6.5 15 17.5 12 21', 'M12 3 C9 6.5 9 17.5 12 21'],
    layers: ['M4 9 L12 5 L20 9 L12 13 Z', 'M4 15 L12 19 L20 15'],
  };

  function createSchematicStage(opts) {
    var o = opts || {};
    var width = typeof o.width === 'number' && o.width > 0 ? o.width : 960;
    var height = typeof o.height === 'number' && o.height > 0 ? o.height : 540;
    var wrap = el('div', 'kfp-schematic' + (o.frostedPanel ? ' is-frosted' : '') + (o.className ? ' ' + o.className : ''));
    var svg = svgEl('svg', {
      class: 'kfp-schematic-svg',
      viewBox: '0 0 ' + width + ' ' + height,
      preserveAspectRatio: 'xMidYMid meet',
    });
    wrap.appendChild(svg);

    var ezDraw = easeCurve('softLand');
    var ezPop = easeCurve('popOver');
    var updaters = [];

    function toneCls(tone) {
      if (tone === 'accent' || tone === 'muted' || tone === 'danger' || tone === 'success') return ' is-' + tone;
      return '';
    }

    function quadPoint(p0, cp, p1, u) {
      var inv = 1 - u;
      return {
        x: inv * inv * p0.x + 2 * inv * u * cp.x + u * u * p1.x,
        y: inv * inv * p0.y + 2 * inv * u * cp.y + u * u * p1.y,
      };
    }

    function computeControlPoint(from, to, bow) {
      var dx = to.x - from.x;
      var dy = to.y - from.y;
      var len = Math.hypot(dx, dy) || 1;
      var nx = -dy / len;
      var ny = dx / len;
      var midX = (from.x + to.x) * 0.5;
      var midY = (from.y + to.y) * 0.5;
      var b = typeof bow === 'number' ? bow : 0;
      return { x: midX + nx * b, y: midY + ny * b };
    }

    function addPath(cfg) {
      var c = cfg || {};
      var at = Number(c.at || 0);
      var dur = Math.max(0.08, Number(c.dur || 0.45));
      var attrs = {
        class: 'kfp-sch-path' + toneCls(c.tone),
        d: String(c.d || 'M0 0 L10 0'),
        pathLength: '1',
      };
      if (c.strokeWidth) attrs['stroke-width'] = String(c.strokeWidth);
      var pEl = svgEl('path', attrs);
      if (c.dashed) {
        pEl.setAttribute('stroke-dasharray', '0.04 0.025');
      } else {
        pEl.setAttribute('stroke-dasharray', '1');
        pEl.setAttribute('stroke-dashoffset', '1');
      }
      svg.appendChild(pEl);

      updaters.push(function (sec) {
        var u = ezDraw(clamp01((sec - at) / dur));
        if (u <= 0.002) {
          pEl.style.opacity = '0';
          if (!c.dashed) pEl.setAttribute('stroke-dashoffset', '1');
        } else {
          pEl.style.opacity = c.dashed ? u.toFixed(3) : '1';
          if (!c.dashed) pEl.setAttribute('stroke-dashoffset', (1 - u).toFixed(4));
        }
      });
      return pEl;
    }

    function addConnector(cfg) {
      var c = cfg || {};
      var from = c.from || { x: 100, y: 270 };
      var to = c.to || { x: 400, y: 270 };
      var clearance = typeof c.tipClearance === 'number' ? c.tipClearance : 14;
      var dx = to.x - from.x;
      var dy = to.y - from.y;
      var len = Math.hypot(dx, dy) || 1;
      var endPt = {
        x: to.x - (dx / len) * Math.min(clearance, len * 0.35),
        y: to.y - (dy / len) * Math.min(clearance, len * 0.35),
      };
      var cp = computeControlPoint(from, endPt, c.bow || 0);
      var d = 'M' + from.x.toFixed(1) + ' ' + from.y.toFixed(1) +
        ' Q' + cp.x.toFixed(1) + ' ' + cp.y.toFixed(1) +
        ' ' + endPt.x.toFixed(1) + ' ' + endPt.y.toFixed(1);

      var at = Number(c.at || 0);
      var dur = Math.max(0.08, Number(c.dur || 0.36));
      var connEl = svgEl('path', {
        class: 'kfp-sch-conn' + toneCls(c.tone),
        d: d,
        pathLength: '1',
      });
      if (c.dashed) {
        connEl.setAttribute('stroke-dasharray', '0.04 0.025');
      } else {
        connEl.setAttribute('stroke-dasharray', '1');
        connEl.setAttribute('stroke-dashoffset', '1');
      }
      svg.appendChild(connEl);

      var arrowEl = null;
      if (c.arrow !== false) {
        var ang = Math.atan2(endPt.y - cp.y, endPt.x - cp.x);
        var headLen = 11;
        var spread = 0.48;
        var ax1 = endPt.x - headLen * Math.cos(ang - spread);
        var ay1 = endPt.y - headLen * Math.sin(ang - spread);
        var ax2 = endPt.x - headLen * Math.cos(ang + spread);
        var ay2 = endPt.y - headLen * Math.sin(ang + spread);
        arrowEl = svgEl('path', {
          class: 'kfp-sch-arrow' + toneCls(c.tone),
          d: 'M' + ax1.toFixed(1) + ' ' + ay1.toFixed(1) +
            ' L' + endPt.x.toFixed(1) + ' ' + endPt.y.toFixed(1) +
            ' L' + ax2.toFixed(1) + ' ' + ay2.toFixed(1),
        });
        arrowEl.style.opacity = '0';
        svg.appendChild(arrowEl);
      }

      updaters.push(function (sec) {
        var u = ezDraw(clamp01((sec - at) / dur));
        if (u <= 0.002) {
          connEl.style.opacity = '0';
          if (!c.dashed) connEl.setAttribute('stroke-dashoffset', '1');
          if (arrowEl) arrowEl.style.opacity = '0';
        } else {
          connEl.style.opacity = c.dashed ? u.toFixed(3) : '1';
          if (!c.dashed) connEl.setAttribute('stroke-dashoffset', (1 - u).toFixed(4));
          if (arrowEl) {
            arrowEl.style.opacity = clamp01((u - 0.88) / 0.12).toFixed(3);
          }
        }
      });

      return { pathEl: connEl, arrowEl: arrowEl, arriveAt: at + dur };
    }

    function addNode(cfg) {
      var c = cfg || {};
      var x = Number(c.x || 0);
      var y = Number(c.y || 0);
      var shape = c.shape || 'pill';
      var r = Number(c.r || 32);
      var w = Number(c.w || (shape === 'pill' ? 164 : 148));
      var h = Number(c.h || 52);
      var at = Number(c.at || 0);
      var arriveAt = typeof c.arriveAt === 'number' ? c.arriveAt : null;

      var g = svgEl('g', {
        class: 'kfp-sch-node',
        ...(c.tone ? { 'data-tone': String(c.tone) } : {}),
      });
      var bgEl;
      if (shape === 'circle') {
        bgEl = svgEl('circle', { class: 'kfp-sch-node-bg', cx: '0', cy: '0', r: String(r) });
      } else {
        var rx = shape === 'pill' ? String(h * 0.5) : '12';
        bgEl = svgEl('rect', {
          class: 'kfp-sch-node-bg',
          x: String(-w * 0.5),
          y: String(-h * 0.5),
          width: String(w),
          height: String(h),
          rx: rx,
        });
      }
      g.appendChild(bgEl);

      if (c.label) {
        var lbl = svgEl('text', { class: 'kfp-sch-node-label', x: '0', y: '0' });
        lbl.textContent = String(c.label);
        g.appendChild(lbl);
      }
      if (c.sublabel) {
        var subY = shape === 'circle' ? r + 24 : h * 0.5 + 24;
        var sub = svgEl('text', { class: 'kfp-sch-node-sub', x: '0', y: String(subY) });
        sub.textContent = String(c.sublabel);
        g.appendChild(sub);
      }
      svg.appendChild(g);

      updaters.push(function (sec) {
        var popP = ezPop(clamp01((sec - at) / 0.30));
        var isLit = arriveAt !== null && sec >= arriveAt;
        g.classList.toggle('is-lit', isLit);
        var litKick = isLit ? Math.sin(clamp01((sec - arriveAt) / 0.24) * Math.PI) * 0.08 : 0;
        var sc = popP <= 0.002 ? 0.65 : (0.72 + 0.28 * popP + litKick);
        g.style.opacity = clamp01(popP * 1.4).toFixed(3);
        g.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') scale(' + sc.toFixed(4) + ')');
      });

      return g;
    }

    function addIcon(cfg) {
      var c = cfg || {};
      var paths = SCHEMATIC_ICON_PATHS[c.name] || SCHEMATIC_ICON_PATHS.doc;
      var size = Number(c.size || 56);
      var x = Number(c.x || 0);
      var y = Number(c.y || 0);
      var at = Number(c.at || 0);
      var dur = Math.max(0.12, Number(c.dur || 0.42));
      var scale = size / 24;

      var g = svgEl('g', {
        class: 'kfp-sch-icon' + toneCls(c.tone),
        transform: 'translate(' + (x - size * 0.5).toFixed(1) + ',' + (y - size * 0.5).toFixed(1) + ') scale(' + scale.toFixed(3) + ')',
      });

      var els = paths.map(function (d) {
        var p = svgEl('path', {
          class: 'kfp-sch-icon-stroke',
          d: d,
          pathLength: '1',
          'stroke-dasharray': '1',
          'stroke-dashoffset': '1',
        });
        g.appendChild(p);
        return p;
      });
      svg.appendChild(g);

      updaters.push(function (sec) {
        var totalP = clamp01((sec - at) / dur);
        g.style.opacity = totalP <= 0.002 ? '0' : '1';
        var n = els.length;
        for (var i = 0; i < n; i += 1) {
          var segStart = (i / n) * 0.55;
          var segSpan = 1 - segStart;
          var u = ezDraw(clamp01((totalP - segStart) / Math.max(0.1, segSpan)));
          els[i].setAttribute('stroke-dashoffset', (1 - u).toFixed(4));
        }
      });

      return g;
    }

    function addTraveller(cfg) {
      var c = cfg || {};
      var from = c.from || { x: 100, y: 270 };
      var to = c.to || { x: 400, y: 270 };
      var cp = computeControlPoint(from, to, c.bow || 0);
      var at = Number(c.at || 0);
      var dur = Math.max(0.1, Number(c.dur || 0.45));
      var r = Number(c.r || 6);
      var dot = svgEl('circle', { class: 'kfp-sch-traveller', cx: String(from.x), cy: String(from.y), r: String(r) });
      dot.style.opacity = '0';
      svg.appendChild(dot);

      updaters.push(function (sec) {
        var raw = (sec - at) / dur;
        if (raw <= 0 || raw >= 1) {
          dot.style.opacity = '0';
          return;
        }
        var u = ezDraw(raw);
        var pt = quadPoint(from, cp, to, u);
        dot.setAttribute('cx', pt.x.toFixed(2));
        dot.setAttribute('cy', pt.y.toFixed(2));
        var fade = Math.min(clamp01(raw / 0.12), clamp01((1 - raw) / 0.12));
        dot.style.opacity = fade.toFixed(3);
      });

      return dot;
    }

    function update(localSec) {
      var sec = Number(localSec || 0);
      for (var i = 0; i < updaters.length; i += 1) {
        updaters[i](sec);
      }
    }

    return {
      el: wrap,
      svgEl: svg,
      iconNames: Object.keys(SCHEMATIC_ICON_PATHS),
      addPath: addPath,
      addConnector: addConnector,
      addNode: addNode,
      addIcon: addIcon,
      addTraveller: addTraveller,
      update: update,
    };
  }

  /* =====================================================================
     v1.4 Director-Level Primitives
     1) createInfiniteCanvas (2.5D spatial camera pan-zoom map)
     2) createKineticTypo (frameless kinetic typography engine)
     3) createPaperCutout (tactile paper cutout + highlighter + optional low-fps quantize)
     4) createDataAxisCollapse (dynamic Y-axis collapse data morph chart)
     ===================================================================== */

  function createInfiniteCanvas(opts) {
    var cfg = opts || {};
    var worldW = Number(cfg.width || 1920);
    var worldH = Number(cfg.height || 1080);
    var nodes = Array.isArray(cfg.nodes) ? cfg.nodes : [];
    var paths = Array.isArray(cfg.paths) ? cfg.paths : [];
    var keyframes = Array.isArray(cfg.keyframes) && cfg.keyframes.length
      ? cfg.keyframes.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); })
      : [{ at: 0, x: worldW * 0.5, y: worldH * 0.5, scale: 1, rotateDeg: 0 }];

    var stage = el('div', 'kfp-inf-stage');
    var world = el('div', 'kfp-inf-world');
    world.style.width = worldW + 'px';
    world.style.height = worldH + 'px';

    var svg = svgEl('svg', { class: 'kfp-inf-svg', viewBox: '0 0 ' + worldW + ' ' + worldH });
    var pathEntries = paths.map(function (p) {
      var attrs = { class: 'kfp-inf-path', d: p.d || '', pathLength: '100', 'stroke-dasharray': '100', 'stroke-dashoffset': '100' };
      var pe = svgEl('path', attrs);
      svg.appendChild(pe);
      return {
        el: pe,
        startAt: Number(p.startAt || 0),
        dur: Math.max(0.1, Number(p.dur || 0.55)),
      };
    });
    world.appendChild(svg);

    var nodeEls = nodes.map(function (n) {
      var box = el('div', 'kfp-inf-node');
      box.style.left = Number(n.x || 0) + 'px';
      box.style.top = Number(n.y || 0) + 'px';
      if (n.w) box.style.width = Number(n.w) + 'px';
      if (n.tag) box.appendChild(el('div', 'kfp-inf-node-tag', n.tag));
      if (n.title) box.appendChild(el('div', 'kfp-inf-node-title', n.title));
      if (n.subtitle) box.appendChild(el('div', 'kfp-inf-node-sub', n.subtitle));
      if (n.imageSrc) {
        var img = el('img', 'kfp-inf-node-img');
        img.src = n.imageSrc;
        img.alt = '';
        box.appendChild(img);
      }
      world.appendChild(box);
      return { el: box, x: Number(n.x || 0), y: Number(n.y || 0), focusAt: n.focusAt };
    });

    stage.appendChild(world);

    var easeCam = easeCurve('cameraInOut');
    var easePath = easeCurve('softLand');

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      var cur = keyframes[0];
      var next = keyframes[0];
      for (var i = 0; i < keyframes.length; i += 1) {
        if (sec >= (keyframes[i].at || 0)) {
          cur = keyframes[i];
          next = keyframes[Math.min(keyframes.length - 1, i + 1)];
        }
      }
      var p = 0;
      if (next !== cur) {
        var span = Math.max(0.05, (next.at || 0) - (cur.at || 0));
        p = easeCam(clamp01((sec - (cur.at || 0)) / span));
      }
      var cx = lerp(Number(cur.x || worldW * 0.5), Number(next.x || worldW * 0.5), p);
      var cy = lerp(Number(cur.y || worldH * 0.5), Number(next.y || worldH * 0.5), p);
      var sc = lerp(Number(cur.scale || 1), Number(next.scale || 1), p);
      var rot = lerp(Number(cur.rotateDeg || 0), Number(next.rotateDeg || 0), p);

      var tx = worldW * 0.5 - cx * sc;
      var ty = worldH * 0.5 - cy * sc;
      world.style.transform =
        'translate(' + tx.toFixed(2) + 'px, ' + ty.toFixed(2) + 'px) rotate(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';

      for (var j = 0; j < pathEntries.length; j += 1) {
        var pe = pathEntries[j];
        var pp = easePath(clamp01((sec - pe.startAt) / pe.dur));
        pe.el.setAttribute('stroke-dashoffset', (100 * (1 - pp)).toFixed(2));
      }

      var closestIdx = -1;
      var bestDist = Infinity;
      for (var k = 0; k < nodeEls.length; k += 1) {
        var d = Math.hypot(nodeEls[k].x - cx, nodeEls[k].y - cy);
        if (d < bestDist) {
          bestDist = d;
          closestIdx = k;
        }
      }
      for (var m = 0; m < nodeEls.length; m += 1) {
        nodeEls[m].el.classList.toggle('is-focused', m === closestIdx && sc > 1.05);
      }
    }

    update(0);
    return { el: stage, worldEl: world, svgEl: svg, nodeEls: nodeEls, update: update };
  }

  /* =====================================================================
     v1.6 Continuous 3D World & High-Craft Container Primitives
     1) createSpatialStage3D (flat-grid / masonry / cylindrical-arc IMAX wall + 6DoF camera + LOD)
     2) createFlyerBridge (cross-layer parabolic arc flyers + hitScale / absorb)
     3) createPromptComposer (glass AI prompt bar + attachments + typing + charging halo send btn)
     4) createWorkspaceShell (3-column vector NLE/editor shell + live edit + timeline playhead)
     ===================================================================== */

  var spatialBlurSeq = 0;

  function createSpatialStage3D(opts) {
    var cfg = opts || {};
    var items = Array.isArray(cfg.items) ? cfg.items : [];
    var isPortrait = cfg.ratio === '9:16';
    var layout = cfg.layout === 'flat-grid' || cfg.layout === 'masonry' ? cfg.layout : 'cylindrical-arc';
    var cols = Math.max(2, Math.min(7, Number(cfg.columns || (isPortrait ? 3 : Math.min(5, Math.max(3, Math.ceil(Math.sqrt(items.length * 1.6))))))));
    var rows = Math.max(1, Math.ceil(items.length / cols));
    var tileW = Number(cfg.tileWidth || (isPortrait ? 300 : 344));
    var tileH = Number(cfg.tileHeight || (isPortrait ? 420 : 204));
    var gapX = Number(cfg.gapX || (isPortrait ? 30 : 36));
    var gapY = Number(cfg.gapY || (isPortrait ? 34 : 34));
    var arcAngleDeg = Number(cfg.arcAngleDeg !== undefined ? cfg.arcAngleDeg : (layout === 'cylindrical-arc' ? 11.5 : 0));
    var arcRadiusPx = Number(cfg.arcRadiusPx || (isPortrait ? 780 : 1240));
    var perspectivePx = Number(cfg.perspective || 1350);
    var defaultLiftZ = Number(cfg.liftZ || 115);
    var enableMotionBlur = cfg.velocityBlur !== false;
    var spriteWin =
      root && root.KFSpritePlayer && typeof root.KFSpritePlayer.getActiveMountWindow === 'function'
        ? root.KFSpritePlayer.getActiveMountWindow()
        : null;
    var clipStartAt =
      typeof cfg.clipStartAt === 'number' && Number.isFinite(cfg.clipStartAt)
        ? cfg.clipStartAt
        : spriteWin
          ? spriteWin.at
          : 0;
    var clipDur = Math.max(
      0.5,
      typeof cfg.clipDur === 'number' && cfg.clipDur > 0
        ? cfg.clipDur
        : spriteWin
          ? spriteWin.dur
          : 10,
    );

    var stage = el('div', 'kfp-s3d-stage' + (cfg.className ? ' ' + cfg.className : ''));
    stage.setAttribute('data-layout-allow-overflow', 'true');
    stage.setAttribute('data-layout-allow-overlap', 'true');
    stage.setAttribute('data-layout-allow-occlusion', 'true');
    stage.style.perspective = perspectivePx.toFixed(0) + 'px';

    var blurWrap = el('div', 'kfp-s3d-blur-wrap');
    blurWrap.setAttribute('data-layout-allow-overflow', 'true');
    blurWrap.setAttribute('data-layout-allow-overlap', 'true');
    blurWrap.setAttribute('data-layout-allow-occlusion', 'true');

    var world = el('div', 'kfp-s3d-world');
    world.setAttribute('data-layout-allow-overflow', 'true');
    world.setAttribute('data-layout-allow-overlap', 'true');
    world.setAttribute('data-layout-allow-occlusion', 'true');

    var spriteApi = root && root.KFSpritePlayer;
    var motionApi = root && root.KFTimeline && root.KFTimeline.motion;
    var blurFilter =
      enableMotionBlur && motionApi && typeof motionApi.ensureDirectionalBlurSvg === 'function'
        ? motionApi.ensureDirectionalBlurSvg('kfp-s3d-blur-' + (++spatialBlurSeq))
        : null;

    var gridW = cols * tileW + (cols - 1) * gapX;
    var gridH = rows * tileH + (rows - 1) * gapY;
    var centerCol = (cols - 1) * 0.5;
    var centerRow = (rows - 1) * 0.5;

    var tileCtrls = items.map(function (item, idx) {
      var col = idx % cols;
      var row = Math.floor(idx / cols);
      var dc = col - centerCol;
      var dr = row - centerRow;
      var masonryOffsetY = layout === 'masonry' && (col % 2 === 1) ? gapY * 1.15 : 0;
      var baseX = dc * (tileW + gapX);
      var baseY = dr * (tileH + gapY) + masonryOffsetY;

      var tile = el('div', 'kfp-s3d-tile');
      if (item && item.tone) tile.setAttribute('data-tone', String(item.tone));
      tile.setAttribute('data-tile-id', String((item && item.id) || idx));
      tile.style.width = tileW + 'px';
      tile.style.height = tileH + 'px';
      tile.style.marginLeft = (-tileW * 0.5) + 'px';
      tile.style.marginTop = (-tileH * 0.5) + 'px';

      var mediaWrap = el('div', 'kfp-s3d-tile-media');
      var surface = null;
      if (item && item.src) {
        if (spriteApi && typeof spriteApi.createMediaSurface === 'function') {
          surface = spriteApi.createMediaSurface({
            src: String(item.src),
            mediaType: item.mediaType,
            fit: item.fit || 'cover',
            className: 'kfp-s3d-tile-img',
            clipStartAt: clipStartAt,
            clipDur: clipDur,
            loop: item.loop !== false,
            startOffsetSec: typeof item.startOffsetSec === 'number' ? item.startOffsetSec : (idx * 0.35) % 2.4,
            playbackRate: typeof item.playbackRate === 'number' ? item.playbackRate : 1,
            isHeroOnly: true,
          });
          if (surface.el) mediaWrap.appendChild(surface.el);
        } else {
          var fallbackImg = el('img', 'kfp-s3d-tile-img');
          fallbackImg.src = String(item.src);
          fallbackImg.alt = String(item.title || '');
          mediaWrap.appendChild(fallbackImg);
        }
      } else {
        var placeholder = el('div', 'kfp-s3d-tile-art');
        if (item && item.tag) placeholder.appendChild(el('span', 'kfp-s3d-tile-art-tag', item.tag));
        placeholder.appendChild(el('div', 'kfp-s3d-tile-art-title', (item && item.title) || ('CASE 0' + (idx + 1))));
        if (item && item.subtitle) {
          placeholder.appendChild(el('div', 'kfp-s3d-tile-art-sub', item.subtitle));
        }
        mediaWrap.appendChild(placeholder);
      }
      tile.appendChild(mediaWrap);

      if (item && (item.title || item.tag) && item.src && item.showCaption !== false) {
        var cap = el('div', 'kfp-s3d-tile-cap');
        if (item.tag) cap.appendChild(el('span', 'kfp-s3d-tile-tag', item.tag));
        if (item.title) cap.appendChild(el('span', 'kfp-s3d-tile-title', item.title));
        tile.appendChild(cap);
      }

      world.appendChild(tile);
      return {
        id: (item && item.id !== undefined) ? String(item.id) : String(idx),
        index: idx,
        col: col,
        row: row,
        dc: dc,
        dr: dr,
        x: baseX,
        y: baseY,
        el: tile,
        surface: surface,
        item: item || {},
      };
    });

    blurWrap.appendChild(world);
    stage.appendChild(blurWrap);

    var dimLayer = el('div', 'kfp-s3d-dim');
    dimLayer.setAttribute('aria-hidden', 'true');
    dimLayer.setAttribute('data-layout-ignore', 'true');
    stage.appendChild(dimLayer);

    var keyframes = Array.isArray(cfg.keyframes) && cfg.keyframes.length
      ? cfg.keyframes.slice().sort(function (a, b) { return Number(a.at || 0) - Number(b.at || 0); })
      : [{ at: 0, x: 0, y: 0, z: -80, scale: 0.92, pitch: 8, yaw: 0, roll: 0, curveFactor: layout === 'cylindrical-arc' ? 1 : 0 }];

    var easeCam = easeCurve('cameraInOut');

    function findTile(ref) {
      if (ref === null || ref === undefined) return null;
      if (typeof ref === 'number' && ref >= 0 && ref < tileCtrls.length) return tileCtrls[ref];
      var key = String(ref);
      for (var i = 0; i < tileCtrls.length; i += 1) {
        if (tileCtrls[i].id === key || String(tileCtrls[i].index) === key) return tileCtrls[i];
      }
      return null;
    }

    function computeStateAt(localSec, extCam) {
      var sec = Math.max(0, Number(localSec || 0));
      var cur = keyframes[0];
      var next = keyframes[0];
      for (var i = 0; i < keyframes.length; i += 1) {
        if (sec >= Number(keyframes[i].at || 0)) {
          cur = keyframes[i];
          next = keyframes[Math.min(keyframes.length - 1, i + 1)];
        }
      }
      var p = 0;
      if (next !== cur) {
        var span = Math.max(0.05, Number(next.at || 0) - Number(cur.at || 0));
        p = easeCam(clamp01((sec - Number(cur.at || 0)) / span));
      }

      var curTile = findTile(cur.targetTile);
      var nextTile = findTile(next.targetTile);
      var cx0 = curTile ? curTile.x : Number(cur.x || 0);
      var cy0 = curTile ? curTile.y : Number(cur.y || 0);
      var cx1 = nextTile ? nextTile.x : Number(next.x || 0);
      var cy1 = nextTile ? nextTile.y : Number(next.y || 0);

      var bankFactor = next !== cur ? Math.sin(Math.PI * p) : 0;
      var moveDir = cx1 >= cx0 ? 1 : -1;
      var moveDist = Math.hypot(cx1 - cx0, cy1 - cy0);
      var autoBank = moveDist > 120 ? moveDir * 2.4 * bankFactor : 0;
      var autoDip = moveDist > 120 ? 0.10 * bankFactor : 0;

      var defaultCurve = layout === 'cylindrical-arc' ? 1 : 0;
      var state = {
        x: lerp(cx0, cx1, p) + Number(lerp(Number(cur.panDriftX || 0), Number(next.panDriftX || 0), p)),
        y: lerp(cy0, cy1, p),
        z: lerp(Number(cur.z || 0), Number(next.z || 0), p),
        scale: lerp(Number(cur.scale || 1), Number(next.scale || 1), p) * (1 - autoDip),
        pitch: lerp(Number(cur.pitch || 0), Number(next.pitch || 0), p),
        yaw: lerp(Number(cur.yaw || 0), Number(next.yaw || 0), p),
        roll: lerp(Number(cur.roll || 0), Number(next.roll || 0), p) + autoBank,
        liftZ: lerp(Number(cur.liftZ !== undefined ? cur.liftZ : defaultLiftZ), Number(next.liftZ !== undefined ? next.liftZ : defaultLiftZ), p),
        blurPx: lerp(Number(cur.blurPx || 0), Number(next.blurPx || 0), p),
        dimOpacity: lerp(Number(cur.dimOpacity || 0), Number(next.dimOpacity || 0), p),
        curveFactor: lerp(
          cur.curveFactor !== undefined ? Number(cur.curveFactor) : defaultCurve,
          next.curveFactor !== undefined ? Number(next.curveFactor) : defaultCurve,
          p
        ),
        activeTileIdx: next !== cur
          ? (p > 0.45 ? (nextTile ? nextTile.index : -1) : (curTile ? curTile.index : -1))
          : (curTile ? curTile.index : -1),
      };

      if (extCam && typeof extCam === 'object') {
        var extTile = extCam.targetTile !== undefined ? findTile(extCam.targetTile) : null;
        if (extTile) {
          state.x = extTile.x;
          state.y = extTile.y;
          state.activeTileIdx = extTile.index;
        } else {
          if (typeof extCam.x === 'number' && isFinite(extCam.x)) {
            state.x = ((extCam.x - 50) / 100) * gridW;
          }
          if (typeof extCam.y === 'number' && isFinite(extCam.y)) {
            state.y = ((extCam.y - 50) / 100) * gridH;
          }
          if (extCam.targetTile === null) {
            state.activeTileIdx = -1;
          }
        }
        if (typeof extCam.z === 'number' && isFinite(extCam.z)) state.z = extCam.z;
        if (typeof extCam.scale === 'number' && isFinite(extCam.scale)) state.scale = extCam.scale;
        else if (typeof extCam.zoom === 'number' && isFinite(extCam.zoom)) state.scale = extCam.zoom;
        if (typeof extCam.pitch === 'number' && isFinite(extCam.pitch)) state.pitch = extCam.pitch;
        if (typeof extCam.yaw === 'number' && isFinite(extCam.yaw)) state.yaw = extCam.yaw;
        if (typeof extCam.roll === 'number' && isFinite(extCam.roll)) state.roll = extCam.roll;
        if (typeof extCam.blurPx === 'number' && isFinite(extCam.blurPx)) state.blurPx = extCam.blurPx;
        if (typeof extCam.dimOpacity === 'number' && isFinite(extCam.dimOpacity)) state.dimOpacity = extCam.dimOpacity;
        if (extCam.mode === 'backdrop') {
          state.x += Math.sin(sec * 0.28) * 90;
          state.activeTileIdx = -1;
        }
      }
      return state;
    }

    function update(localSec, extCam) {
      var sec = Math.max(0, Number(localSec || 0));
      var st = computeStateAt(sec, extCam);

      world.style.transform =
        'translate3d(0px, 0px, ' + st.z.toFixed(1) + 'px) ' +
        'scale(' + st.scale.toFixed(4) + ') ' +
        'rotateX(' + st.pitch.toFixed(2) + 'deg) ' +
        'rotateY(' + st.yaw.toFixed(2) + 'deg) ' +
        'rotateZ(' + st.roll.toFixed(2) + 'deg) ' +
        'translate3d(' + (-st.x).toFixed(2) + 'px, ' + (-st.y).toFixed(2) + 'px, 0px)';

      var depthBlur = st.blurPx > 0.2 ? 'blur(' + st.blurPx.toFixed(2) + 'px)' : '';
      if (blurFilter && motionApi && typeof motionApi.velocityBlur === 'function' && st.blurPx < 1) {
        var dtSample = 1 / 60;
        var stNext = computeStateAt(sec + dtSample, null);
        var vx = (stNext.x - st.x) * st.scale / dtSample;
        var vy = (stNext.y - st.y) * st.scale / dtSample;
        var vBlur = motionApi.velocityBlur(vx, vy, { scale: 0.0028, maxBlur: 6.5, threshold: 0.45 });
        blurFilter.setBlur(vBlur.dx, vBlur.dy, blurWrap, depthBlur);
      } else {
        blurWrap.style.filter = depthBlur;
      }

      dimLayer.style.opacity = clamp01(st.dimOpacity).toFixed(3);

      var hasFocus = st.activeTileIdx >= 0 && st.blurPx < 1.5;
      for (var i = 0; i < tileCtrls.length; i += 1) {
        var tc = tileCtrls[i];
        var isHot = i === st.activeTileIdx;
        var thetaDeg = -tc.dc * arcAngleDeg * st.curveFactor;
        var thetaRad = (Math.abs(tc.dc * arcAngleDeg) * Math.PI) / 180;
        var arcZ = arcRadiusPx * (1 - Math.cos(thetaRad)) * st.curveFactor;
        var liftZ = isHot ? st.liftZ : 0;
        var totalZ = arcZ + liftZ;
        var effectiveRotY = isHot ? thetaDeg * 0.25 : thetaDeg;
        var op = hasFocus ? (isHot ? 1 : 0.46) : 1;

        tc.el.style.transform =
          'translate3d(' + tc.x.toFixed(1) + 'px, ' + tc.y.toFixed(1) + 'px, ' + totalZ.toFixed(1) + 'px) ' +
          'rotateY(' + effectiveRotY.toFixed(2) + 'deg)';
        tc.el.style.opacity = op.toFixed(3);
        tc.el.style.zIndex = isHot ? '30' : String(10 - Math.round(Math.abs(tc.dc)));
        tc.el.classList.toggle('is-hot', isHot);

        if (tc.surface) {
          tc.surface.setHeroActive(isHot && st.blurPx < 1.5);
          tc.surface.syncAt(sec, typeof tc.item.startOffsetSec === 'number' ? tc.item.startOffsetSec : (i * 0.35) % 2.4, tc.item.playbackRate);
        }
      }
    }

    function getTileScreenRect(ref) {
      var tc = findTile(ref);
      if (!tc) return { x: 50, y: 50, w: 18, h: 18 };
      return {
        x: clamp(50 + (tc.x / Math.max(1, gridW)) * 84, 5, 95),
        y: clamp(50 + (tc.y / Math.max(1, gridH)) * 78, 5, 95),
        w: Math.round((tileW / 1920) * 100),
        h: Math.round((tileH / 1080) * 100),
      };
    }

    update(0, null);
    return {
      el: stage,
      worldEl: world,
      tileCtrls: tileCtrls,
      getTileScreenRect: getTileScreenRect,
      update: update,
    };
  }

  function createFlyerBridge(opts) {
    var cfg = opts || {};
    var flyers = Array.isArray(cfg.flyers) ? cfg.flyers : [];
    var layer = el('div', 'kfp-fly-layer' + (cfg.className ? ' ' + cfg.className : ''));
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-layout-ignore', 'true');

    var spriteApi = root && root.KFSpritePlayer;
    var easeFly = easeCurve('cameraInOut');
    var easePop = easeCurve('popOver');

    var entries = flyers.map(function (f, idx) {
      var card = el('div', 'kfp-fly-card');
      if (f.tone) card.setAttribute('data-tone', String(f.tone));
      var surface = null;
      if (f.src) {
        if (spriteApi && typeof spriteApi.createMediaSurface === 'function') {
          var flyWin =
            spriteApi && typeof spriteApi.getActiveMountWindow === 'function'
              ? spriteApi.getActiveMountWindow()
              : null;
          surface = spriteApi.createMediaSurface({
            src: String(f.src),
            mediaType: f.mediaType,
            fit: 'cover',
            className: 'kfp-fly-media',
            clipStartAt:
              typeof cfg.clipStartAt === 'number' && Number.isFinite(cfg.clipStartAt)
                ? cfg.clipStartAt
                : flyWin
                  ? flyWin.at
                  : 0,
            clipDur:
              typeof cfg.clipDur === 'number' && cfg.clipDur > 0
                ? cfg.clipDur
                : flyWin
                  ? flyWin.dur
                  : Math.max(0.2, Number(f.dur || 3)),
            loop: true,
          });
          if (surface.el) card.appendChild(surface.el);
        } else {
          var im = el('img', 'kfp-fly-media');
          im.src = String(f.src);
          im.alt = '';
          card.appendChild(im);
        }
      } else {
        if (f.tag) card.appendChild(el('span', 'kfp-fly-tag', String(f.tag)));
        if (f.title) card.appendChild(el('span', 'kfp-fly-title', String(f.title)));
      }
      layer.appendChild(card);

      var from = f.from || { x: 18 + idx * 14, y: 20, w: 14, h: 10, rot: -6 };
      var to = f.to || { x: 32 + idx * 7, y: 48, w: 6, h: 4.5, rot: 0 };
      return {
        el: card,
        surface: surface,
        from: from,
        to: to,
        at: Number(f.at || idx * 0.14),
        dur: Math.max(0.18, Number(f.dur || 0.56)),
        arcHeight: typeof f.arcHeight === 'number' ? f.arcHeight : -11,
        absorb: Boolean(f.absorb),
        keepAfterLand: Boolean(f.keepAfterLand),
      };
    });

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      for (var i = 0; i < entries.length; i += 1) {
        var e = entries[i];
        var dt = sec - e.at;
        if (dt < 0) {
          e.el.style.opacity = '0';
          continue;
        }
        var rawP = clamp01(dt / e.dur);
        var p = easeFly(rawP);
        var midX = (e.from.x + e.to.x) * 0.5;
        var midY = (e.from.y + e.to.y) * 0.5 + e.arcHeight;
        var inv = 1 - p;
        var cx = inv * inv * e.from.x + 2 * inv * p * midX + p * p * e.to.x;
        var cy = inv * inv * e.from.y + 2 * inv * p * midY + p * p * e.to.y;
        var cw = lerp(Number(e.from.w || 12), Number(e.to.w || 6), p);
        var ch = lerp(Number(e.from.h || 8), Number(e.to.h || 4), p);
        var rot = lerp(Number(e.from.rot || 0), Number(e.to.rot || 0), p);
        var op = 1;
        var sc = 1;

        if (rawP < 0.08) {
          op = rawP / 0.08;
        } else if (rawP >= 1) {
          if (e.keepAfterLand && !e.absorb) {
            op = 1;
            var hit = easePop(clamp01((dt - e.dur) / 0.22));
            sc = lerp(0.88, 1, hit);
          } else {
            op = 0;
          }
        } else if (e.absorb && rawP > 0.7) {
          op = 1 - (rawP - 0.7) / 0.3;
          sc = lerp(1, 0.25, (rawP - 0.7) / 0.3);
        } else if (!e.keepAfterLand && rawP > 0.88) {
          op = 1 - (rawP - 0.88) / 0.12;
        }

        e.el.style.left = cx.toFixed(2) + '%';
        e.el.style.top = cy.toFixed(2) + '%';
        e.el.style.width = cw.toFixed(2) + '%';
        e.el.style.height = ch.toFixed(2) + '%';
        e.el.style.opacity = clamp01(op).toFixed(3);
        e.el.style.transform = 'translate(-50%, -50%) rotate(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
        if (e.surface) e.surface.syncAt(sec);
      }
    }

    update(0);
    return { el: layer, entries: entries, update: update };
  }

  function createPromptComposer(opts) {
    var cfg = opts || {};
    var wrap = el('div', 'kfp-composer-wrap' + (cfg.className ? ' ' + cfg.className : ''));
    var card = el('div', 'kfp-composer-card');

    var attachments = Array.isArray(cfg.attachments) ? cfg.attachments : [];
    var slotEls = [];
    if (attachments.length > 0) {
      var attRow = el('div', 'kfp-composer-atts');
      attachments.forEach(function (att, idx) {
        var slot = el('div', 'kfp-composer-att');
        if (att.src) {
          var im = el('img', 'kfp-composer-att-img');
          im.src = String(att.src);
          im.alt = '';
          slot.appendChild(im);
        } else {
          slot.appendChild(el('span', 'kfp-composer-att-tag', String(att.tag || ('REF 0' + (idx + 1)))));
        }
        attRow.appendChild(slot);
        slotEls.push({ el: slot, appearAt: typeof att.appearAt === 'number' ? att.appearAt : 0.25 + idx * 0.22 });
      });
      card.appendChild(attRow);
    }

    var promptRow = el('div', 'kfp-composer-prompt');
    var textEl = el('span', 'kfp-composer-text', '');
    var caretEl = el('span', 'kfp-composer-caret');
    caretEl.setAttribute('aria-hidden', 'true');
    promptRow.appendChild(textEl);
    promptRow.appendChild(caretEl);
    card.appendChild(promptRow);

    var footer = el('div', 'kfp-composer-foot');
    var chipsWrap = el('div', 'kfp-composer-chips');
    var chips = Array.isArray(cfg.chips) ? cfg.chips : ['16:9', '30s', '连续世界'];
    chips.forEach(function (label) {
      chipsWrap.appendChild(el('span', 'kfp-composer-chip', String(label)));
    });
    footer.appendChild(chipsWrap);

    var rightWrap = el('div', 'kfp-composer-right');
    if (cfg.modelLabel) {
      rightWrap.appendChild(el('span', 'kfp-composer-model', String(cfg.modelLabel)));
    }
    var sendWrap = el('div', 'kfp-composer-send-wrap');
    var haloEl = el('div', 'kfp-composer-halo');
    haloEl.setAttribute('aria-hidden', 'true');
    var sendBtn = el('div', 'kfp-composer-send', String(cfg.sendLabel || '↑'));
    sendWrap.appendChild(haloEl);
    sendWrap.appendChild(sendBtn);
    rightWrap.appendChild(sendWrap);
    footer.appendChild(rightWrap);
    card.appendChild(footer);

    var replyWrap = null;
    var replyTextEl = null;
    var replyFull = '';
    if (typeof cfg.responseText === 'string' && cfg.responseText.trim()) {
      replyFull = cfg.responseText.trim();
    } else if (Array.isArray(cfg.responseChunks) && cfg.responseChunks.length > 0) {
      replyFull = cfg.responseChunks.map(String).join(' ');
    }
    if (replyFull) {
      replyWrap = el('div', 'kfp-composer-reply');
      replyWrap.appendChild(el('span', 'kfp-composer-reply-badge', String(cfg.replyBadge || 'AI RESPONSE · STREAMING')));
      replyTextEl = el('p', 'kfp-composer-reply-text', '');
      replyWrap.appendChild(replyTextEl);
      card.appendChild(replyWrap);
    }

    wrap.appendChild(card);

    var fullText = String(cfg.promptText || '');
    var typeStartAt = typeof cfg.typeStartAt === 'number' ? cfg.typeStartAt : 0.35;
    var typeDur = Math.max(0.4, Number(cfg.typeDur || (replyFull ? 1.1 : 1.45)));
    var chargeAt = typeof cfg.chargeAt === 'number' ? cfg.chargeAt : typeStartAt + typeDur * 0.72;
    var submitAt = typeof cfg.submitAt === 'number' ? cfg.submitAt : typeStartAt + typeDur + 0.22;
    var replyAt = typeof cfg.replyAt === 'number' ? cfg.replyAt : submitAt + 0.20;
    var replyDur = Math.max(0.4, Number(cfg.replyDur || 1.1));
    var showHalo = cfg.showHalo !== false;
    var easeSnap = easeCurve('snapSettle');
    var easePop = easeCurve('popOver');
    var motionApi = root && root.KFTimeline && root.KFTimeline.motion;

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      var inP = easeSnap(clamp01(sec / 0.34));
      card.style.opacity = clamp01(inP * 1.4).toFixed(3);
      card.style.transform = 'translateY(' + lerp(24, 0, inP).toFixed(2) + 'px) scale(' + lerp(0.95, 1, inP).toFixed(4) + ')';

      for (var i = 0; i < slotEls.length; i += 1) {
        var se = slotEls[i];
        var sp = clamp01((sec - se.appearAt) / 0.24);
        var ep = easePop(sp);
        se.el.classList.toggle('is-filled', sp > 0.15);
        se.el.style.opacity = (0.28 + 0.72 * clamp01(sp * 1.4)).toFixed(3);
        se.el.style.transform = 'scale(' + (sp > 0 ? lerp(0.82, 1, ep) : 0.94).toFixed(4) + ')';
      }

      var typeP = clamp01((sec - typeStartAt) / typeDur);
      if (motionApi && typeof motionApi.typeText === 'function') {
        var typed = motionApi.typeText(fullText, typeP, { keepCaret: sec < submitAt + 0.2 });
        textEl.textContent = typed.text;
        caretEl.style.opacity = typed.caretVisible ? '1' : '0';
      } else {
        var chars = Array.from(fullText);
        textEl.textContent = chars.slice(0, Math.floor(chars.length * typeP)).join('');
        caretEl.style.opacity = typeP > 0 && typeP < 1 ? '1' : '0';
      }

      var charged = sec >= chargeAt;
      card.classList.toggle('is-charged', charged);
      sendBtn.classList.toggle('is-ready', charged);
      var btnScale = 1;
      if (motionApi && typeof motionApi.hitScale === 'function' && sec >= submitAt - 0.05) {
        btnScale = motionApi.hitScale(sec, submitAt, 0.80);
      }
      sendBtn.style.transform = 'scale(' + btnScale.toFixed(4) + ')';

      if (showHalo && sec >= chargeAt) {
        var hP = clamp01((sec - chargeAt) / 0.65);
        var hWave = (sec >= submitAt) ? clamp01((sec - submitAt) / 0.48) : hP * 0.5;
        haloEl.style.opacity = ((sec >= submitAt ? (1 - hWave) : 0.55 * hP)).toFixed(3);
        haloEl.style.transform = 'scale(' + lerp(0.95, sec >= submitAt ? 2.15 : 1.38, hWave).toFixed(3) + ')';
      } else {
        haloEl.style.opacity = '0';
      }

      if (replyWrap && replyTextEl) {
        var rEnter = easeSnap(clamp01((sec - replyAt) / 0.28));
        var rStream = clamp01((sec - (replyAt + 0.08)) / replyDur);
        replyWrap.style.opacity = clamp01(rEnter * 1.4).toFixed(3);
        replyWrap.style.transform = 'translateY(' + lerp(14, 0, rEnter).toFixed(2) + 'px)';
        var rChars = Array.from(replyFull);
        replyTextEl.textContent = rStream <= 0 ? '' : rChars.slice(0, Math.max(1, Math.round(rChars.length * rStream))).join('');
      }
    }

    update(0);
    return {
      el: wrap,
      cardEl: card,
      sendBtnEl: sendBtn,
      slotEls: slotEls.map(function (s) { return s.el; }),
      update: update,
    };
  }

  function createWorkspaceShell(opts) {
    var cfg = opts || {};
    var wrap = el('div', 'kfp-ws-wrap' + (cfg.className ? ' ' + cfg.className : ''));
    var shell = el('div', 'kfp-ws-shell');

    // Top bar
    var topBar = el('div', 'kfp-ws-bar');
    var dots = el('div', 'kfp-ws-dots');
    dots.appendChild(el('span', 'kfp-ws-dot is-r'));
    dots.appendChild(el('span', 'kfp-ws-dot is-y'));
    dots.appendChild(el('span', 'kfp-ws-dot is-g'));
    topBar.appendChild(dots);
    topBar.appendChild(el('span', 'kfp-ws-title', String(cfg.appTitle || 'Studio Motion Editor')));
    if (cfg.statusBadge) {
      topBar.appendChild(el('span', 'kfp-ws-badge', String(cfg.statusBadge)));
    }
    shell.appendChild(topBar);

    var mainGrid = el('div', 'kfp-ws-main');

    // Left panel: Agent / execution log
    var leftPane = el('div', 'kfp-ws-left');
    leftPane.appendChild(el('div', 'kfp-ws-pane-head', String(cfg.leftTitle || 'AGENT LOG')));
    var logs = Array.isArray(cfg.leftLogs) ? cfg.leftLogs : [];
    var logEntries = logs.map(function (lg, idx) {
      var row = el('div', 'kfp-ws-log' + (lg.active ? ' is-accent' : ''));
      if (lg.title) row.appendChild(el('div', 'kfp-ws-log-title', String(lg.title)));
      if (lg.text) row.appendChild(el('div', 'kfp-ws-log-text', String(lg.text)));
      leftPane.appendChild(row);
      return { el: row, at: typeof lg.at === 'number' ? lg.at : idx * 0.45 };
    });
    mainGrid.appendChild(leftPane);

    // Center panel: Live preview canvas
    var centerPane = el('div', 'kfp-ws-center');
    var canvasFrame = el('div', 'kfp-ws-canvas');
    var spriteApi = root && root.KFSpritePlayer;
    var previewSurface = null;
    if (cfg.previewSrc) {
      if (spriteApi && typeof spriteApi.createMediaSurface === 'function') {
        var wsWin =
          spriteApi && typeof spriteApi.getActiveMountWindow === 'function'
            ? spriteApi.getActiveMountWindow()
            : null;
        previewSurface = spriteApi.createMediaSurface({
          src: String(cfg.previewSrc),
          mediaType: cfg.previewMediaType,
          fit: 'cover',
          className: 'kfp-ws-preview-media',
          clipStartAt:
            typeof cfg.clipStartAt === 'number' && Number.isFinite(cfg.clipStartAt)
              ? cfg.clipStartAt
              : wsWin
                ? wsWin.at
                : 0,
          clipDur:
            typeof cfg.clipDur === 'number' && cfg.clipDur > 0
              ? cfg.clipDur
              : wsWin
                ? wsWin.dur
                : Math.max(0.2, Number(cfg.dur || 3.4)),
          loop: true,
        });
        if (previewSurface.el) canvasFrame.appendChild(previewSurface.el);
      } else {
        var pim = el('img', 'kfp-ws-preview-media');
        pim.src = String(cfg.previewSrc);
        pim.alt = '';
        canvasFrame.appendChild(pim);
      }
    } else {
      var art = el('div', 'kfp-ws-preview-art');
      art.appendChild(el('div', 'kfp-ws-preview-title', String(cfg.previewTitle || 'LIVE PREVIEW')));
      if (cfg.previewSubtitle) art.appendChild(el('div', 'kfp-ws-preview-sub', String(cfg.previewSubtitle)));
      canvasFrame.appendChild(art);
    }
    centerPane.appendChild(canvasFrame);
    mainGrid.appendChild(centerPane);

    // Right panel: Live inspector fields (supports deterministic typing rewrite)
    var rightPane = el('div', 'kfp-ws-right');
    rightPane.appendChild(el('div', 'kfp-ws-pane-head', String(cfg.rightTitle || 'INSPECTOR')));
    var fields = Array.isArray(cfg.inspectorFields) ? cfg.inspectorFields : [];
    var fieldCtrls = fields.map(function (fld) {
      var box = el('div', 'kfp-ws-field');
      box.appendChild(el('div', 'kfp-ws-field-lbl', String(fld.label || '')));
      var valEl = el('div', 'kfp-ws-field-val', String(fld.value || ''));
      box.appendChild(valEl);
      rightPane.appendChild(box);
      return {
        box: box,
        valEl: valEl,
        value: String(fld.value || ''),
        editAt: typeof fld.editAt === 'number' ? fld.editAt : null,
        editDur: Math.max(0.25, Number(fld.editDur || 0.72)),
        editTo: fld.editTo !== undefined ? String(fld.editTo) : null,
      };
    });
    mainGrid.appendChild(rightPane);
    shell.appendChild(mainGrid);

    // Bottom timeline bar
    var tlBar = el('div', 'kfp-ws-timeline');
    var track = el('div', 'kfp-ws-track');
    var clipBar = el('div', 'kfp-ws-clip', String(cfg.timelineLabel || 'Main Composition · Editable'));
    track.appendChild(clipBar);
    var playhead = el('div', 'kfp-ws-playhead');
    playhead.setAttribute('aria-hidden', 'true');
    track.appendChild(playhead);
    tlBar.appendChild(track);
    shell.appendChild(tlBar);

    var cursorCtrl = cfg.cursor ? createCursor(shell, cfg.cursor) : null;
    wrap.appendChild(shell);

    var easeSnap = easeCurve('snapSettle');
    var totalDur = Math.max(1, Number(cfg.dur || 3.4));
    var phStart = typeof cfg.playheadStart === 'number' ? cfg.playheadStart : 8;
    var phEnd = typeof cfg.playheadEnd === 'number' ? cfg.playheadEnd : 84;
    var motionApi = root && root.KFTimeline && root.KFTimeline.motion;

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      var u = clamp01(sec / totalDur);

      for (var i = 0; i < logEntries.length; i += 1) {
        var le = logEntries[i];
        var lp = easeSnap(clamp01((sec - le.at) / 0.30));
        le.el.style.opacity = lp.toFixed(3);
        le.el.style.transform = 'translateX(' + lerp(-12, 0, lp).toFixed(2) + 'px)';
      }

      if (previewSurface) previewSurface.syncAt(sec);

      for (var j = 0; j < fieldCtrls.length; j += 1) {
        var fc = fieldCtrls[j];
        if (fc.editAt !== null && fc.editTo !== null && sec >= fc.editAt) {
          var ep = clamp01((sec - fc.editAt) / fc.editDur);
          fc.box.classList.add('is-editing');
          if (motionApi && typeof motionApi.typeText === 'function') {
            fc.valEl.textContent = motionApi.typeText(fc.editTo, ep).text || fc.editTo.slice(0, 1);
          } else {
            var chars = Array.from(fc.editTo);
            fc.valEl.textContent = chars.slice(0, Math.max(1, Math.round(chars.length * ep))).join('');
          }
        } else {
          fc.box.classList.remove('is-editing');
          fc.valEl.textContent = fc.value;
        }
      }

      playhead.style.left = lerp(phStart, phEnd, u).toFixed(2) + '%';
      if (cursorCtrl) cursorCtrl.update(sec, 1);
    }

    update(0);
    return {
      el: wrap,
      shellEl: shell,
      canvasEl: canvasFrame,
      playheadEl: playhead,
      setTimelineWindow: function (startAt, dur) {
        if (previewSurface && typeof previewSurface.setTimelineWindow === 'function') {
          previewSurface.setTimelineWindow(startAt, dur);
        }
      },
      update: update,
    };
  }

  P.createSchematicStage = createSchematicStage;
  P.createInfiniteCanvas = createInfiniteCanvas;
  P.createSpatialStage3D = createSpatialStage3D;
  P.createFlyerBridge = createFlyerBridge;
  P.createPromptComposer = createPromptComposer;
  P.createWorkspaceShell = createWorkspaceShell;
})(typeof window !== 'undefined' ? window : globalThis);
