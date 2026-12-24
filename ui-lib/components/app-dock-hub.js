/*
  kf-app-dock-hub：全片贯穿 App 图标 Launchpad / Dock 点选中枢 / 编号卡片总览 / 闭环星盘。
  单时钟 clock.u + onUpdate 纯数学确定性驱动，100% 兼容 MIT MiniTimeline 与 GSAP 且可任意倒拖。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF app-dock-hub] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF app-dock-hub] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutCubic(t) {
    var u = 1 - clamp01(t);
    return 1 - u * u * u;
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

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function parseItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 15) {
      fail('props.items 必填，且必须包含 2–15 项');
    }
    return raw.map(function (it, idx) {
      if (!it || typeof it !== 'object') {
        fail('props.items[' + idx + '] 必须是对象');
      }
      var name = typeof it.name === 'string' ? it.name.trim() : '';
      if (!name) fail('props.items[' + idx + '].name 必填且非空');
      var glyph = typeof it.glyph === 'string' && it.glyph.trim()
        ? it.glyph.trim().slice(0, 3)
        : name.replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g, '').slice(0, 2).toUpperCase() || String(idx + 1);
      return {
        name: name,
        badge: typeof it.badge === 'string' ? it.badge.trim() : '',
        subtitle: typeof it.subtitle === 'string' ? it.subtitle.trim() : '',
        glyph: glyph,
        iconSrc: typeof it.iconSrc === 'string' ? it.iconSrc.trim() : '',
        media: it.media !== undefined ? it.media : (typeof it.iconSrc === 'string' ? it.iconSrc.trim() : ''),
        keep: it.keep !== false,
        done: Boolean(it.done)
      };
    });
  }

  function validateCues(raw, dur) {
    if (raw === undefined || raw === null) return null;
    if (!Array.isArray(raw) || raw.length === 0) fail('props.cues 必须是非空数字数组');
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > dur) {
        fail('props.cues[' + i + '] 必须是 0–dur 之间的有限数字');
      }
      if (i > 0 && v <= out[i - 1]) {
        fail('props.cues 必须严格递增');
      }
      out.push(v);
    }
    return out;
  }

  function buildTileGraphic(el, item) {
    var mediaInput = item.media !== undefined ? item.media : item.iconSrc;
    var spec = KF.normalizeMediaInput ? KF.normalizeMediaInput(mediaInput) : null;
    if (spec && spec.src) {
      var img = el('img', 'icon-img');
      img.setAttribute('src', spec.src);
      img.setAttribute('alt', item.name);
      return img;
    }
    return el('span', 'glyph', item.glyph);
  }

  KF.define('app-dock-hub', {
    variants: ['dock-picker', 'grid-filter', 'cards-overview', 'constellation-outro'],
    defaults: { dur: 2.6, variant: 'dock-picker' },
    mediaPolicy: 'optional',
    mediaSlots: ['items[].media', 'items[].iconSrc'],

    doc: [
      '适用：多工具/多方案盘点视频的全片贯穿母题中枢——开场 15→5 网格筛选（grid-filter）、5 卡片总览扫光（cards-overview）、每章回访打勾并光标点选下一款（dock-picker）、片尾多图标几何星盘收官（constellation-outro）。',
      '不适用：单一纯文字句或复杂二维数据表。',
      'props：items 必填（2–15 项，含 name，可选 glyph / iconSrc / badge / subtitle / keep / done）；title / kicker / condition 可选；activeIndex 可选整数（dock-picker 选中项）；completedIndices 可选整数数组（已讲完打勾）；countFrom / countTo 可选有限数字（grid-filter 计数变化）；cues 可选递增秒数数组。',
      '默认 dur：2.6。',
      '节奏：单轮确定性推进并锁定终态，可跨章反复复用同一 items 列表建立强烈全片记忆锚点。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.6,
      variant: 'dock-picker',
      props: {
        kicker: '如果你是',
        condition: '刚开始用 AI 剪视频 · 不想折腾环境',
        title: '那我建议你直接选 ↓',
        activeIndex: 1,
        completedIndices: [0],
        items: [
          { name: 'adu-motion', glyph: 'AD' },
          { name: 'talkcraft', glyph: 'TC' },
          { name: 'shotcraft', glyph: 'SC' },
          { name: 'OpenFilm', glyph: 'OF' },
          { name: 'art-motion', glyph: 'AM' }
        ]
      }
    },

    demoAlt: {
      at: 0.2,
      dur: 3.0,
      variant: 'cards-overview',
      props: {
        kicker: 'FIVE SKILLS',
        title: '各管一类，总有一个适合你',
        items: [
          { name: 'adu-motion', badge: '新手入门', subtitle: '模板直出，零折腾', glyph: 'AD' },
          { name: 'talkcraft', badge: '口播博主', subtitle: '逐字对齐 · 100+配方', glyph: 'TC' },
          { name: 'shotcraft', badge: '产品宣传', subtitle: '120+ 镜头卡升级', glyph: 'SC' },
          { name: 'OpenFilm', badge: '一条龙成片', subtitle: '自带编辑器随手改', glyph: 'OF' },
          { name: 'art-motion', badge: '艺术短片', subtitle: '35 种艺术画风', glyph: 'AM' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var variant = ctx.variant;
      var items = parseItems(props.items);
      var title = optionalText(props.title, 'title', '');
      var kicker = optionalText(props.kicker, 'kicker', '');
      var condition = optionalText(props.condition, 'condition', '');

      var activeIndex = props.activeIndex === undefined ? 0 : props.activeIndex;
      if (!Number.isInteger(activeIndex) || activeIndex < 0 || activeIndex >= items.length) {
        fail('props.activeIndex 必须是 0–' + (items.length - 1) + ' 的整数');
      }

      var doneSet = {};
      if (Array.isArray(props.completedIndices)) {
        for (var d = 0; d < props.completedIndices.length; d += 1) {
          var idxDone = props.completedIndices[d];
          if (!Number.isInteger(idxDone) || idxDone < 0 || idxDone >= items.length) {
            fail('props.completedIndices[' + d + '] 越界');
          }
          doneSet[idxDone] = true;
        }
      }
      for (var k = 0; k < items.length; k += 1) {
        if (items[k].done) doneSet[k] = true;
      }

      var countFrom = props.countFrom === undefined ? items.length : props.countFrom;
      var countTo = props.countTo === undefined
        ? items.filter(function (it) { return it.keep; }).length
        : props.countTo;
      if (typeof countFrom !== 'number' || !Number.isFinite(countFrom)) fail('props.countFrom 必须是有限数字');
      if (typeof countTo !== 'number' || !Number.isFinite(countTo)) fail('props.countTo 必须是有限数字');

      var stage = el('div', 'stage');
      var header = el('div', 'header');
      var kickerEl = el('div', 'kicker', kicker);
      kickerEl.hidden = !kicker;
      header.appendChild(kickerEl);

      var countEl = null;
      if (variant === 'grid-filter') {
        var countRow = el('div', 'count-row');
        countEl = el('span', 'count', String(Math.round(countFrom)));
        countRow.appendChild(countEl);
        countRow.appendChild(el('span', 'count-unit', '个'));
        header.appendChild(countRow);
      }

      var condEl = null;
      if (variant === 'dock-picker') {
        condEl = el('div', 'cond');
        condEl.hidden = !condition;
        condEl.appendChild(el('span', 'cond-box', '✓'));
        condEl.appendChild(el('span', 'cond-text', condition));
        header.appendChild(condEl);
      }

      var titleEl = el('div', 'title', title);
      titleEl.hidden = !title || variant === 'constellation-outro';
      header.appendChild(titleEl);
      stage.appendChild(header);

      var body = el('div', 'body');
      var nodes = {
        variant: variant,
        items: items,
        activeIndex: activeIndex,
        doneSet: doneSet,
        countFrom: countFrom,
        countTo: countTo,
        header: header,
        condEl: condEl,
        countEl: countEl,
        tiles: [],
        cards: [],
        cardRings: [],
        constNodes: [],
        constLine: null,
        constLineLen: 0,
        constCenter: null,
        cursor: null,
        ripple: null
      };

      if (variant === 'dock-picker' || variant === 'grid-filter') {
        var container = el('div', variant === 'grid-filter' ? 'grid' : 'dock');
        for (var i = 0; i < items.length; i += 1) {
          var item = items[i];
          var isDone = Boolean(doneSet[i]);
          var wrap = el('div', 'tile-wrap' + (isDone ? ' is-done' : ''));
          var tile = el('div', 'tile');
          tile.appendChild(buildTileGraphic(el, item));
          wrap.appendChild(tile);
          if (isDone) {
            wrap.appendChild(el('span', 'check', '✓'));
          }
          wrap.appendChild(el('div', 'label', item.name));
          container.appendChild(wrap);
          nodes.tiles.push({ wrap: wrap, tile: tile, keep: item.keep, done: isDone });
        }
        body.appendChild(container);

        if (variant === 'dock-picker') {
          var cursor = el('div', 'cursor');
          var ripple = el('span', 'ripple');
          cursor.appendChild(ripple);
          var cSvg = document.createElementNS(SVG_NS, 'svg');
          cSvg.setAttribute('class', 'kf-app-dock-hub-cursor-svg');
          cSvg.setAttribute('viewBox', '-2 -2 30 38');
          cSvg.setAttribute('aria-hidden', 'true');
          var cPath = document.createElementNS(SVG_NS, 'path');
          cPath.setAttribute('class', 'kf-app-dock-hub-cursor-path');
          cPath.setAttribute('d', 'M0 0 L0 26 L7 20 L12 31 L16.5 29 L11.5 18.5 L20.5 18.5 Z');
          cSvg.appendChild(cPath);
          cursor.appendChild(cSvg);
          body.appendChild(cursor);
          nodes.cursor = cursor;
          nodes.ripple = ripple;
        }
      } else if (variant === 'cards-overview') {
        var cardsWrap = el('div', 'cards');
        var cardCount = Math.min(items.length, 5);
        cardsWrap.style.gridTemplateColumns = ctx.ratio === '9:16'
          ? '1fr'
          : 'repeat(' + cardCount + ', minmax(0, 1fr))';
        for (var ci = 0; ci < cardCount; ci += 1) {
          var cItem = items[ci];
          var card = el('div', 'card');
          var ring = el('div', 'card-ring');
          card.appendChild(ring);
          var top = el('div', 'card-top');
          var iconBox = el('div', 'card-icon');
          iconBox.appendChild(buildTileGraphic(el, cItem));
          top.appendChild(iconBox);
          top.appendChild(el('span', 'card-num', String(ci + 1).padStart(2, '0')));
          card.appendChild(top);
          card.appendChild(el('div', 'card-name', cItem.name));
          if (cItem.badge) card.appendChild(el('div', 'card-badge', cItem.badge));
          if (cItem.subtitle) card.appendChild(el('div', 'card-sub', cItem.subtitle));
          cardsWrap.appendChild(card);
          nodes.cards.push(card);
          nodes.cardRings.push(ring);
        }
        body.appendChild(cardsWrap);
      } else {
        // constellation-outro
        var constellation = el('div', 'constellation');
        var cItems = items.slice(0, 6);
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'kf-app-dock-hub-const-svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('aria-hidden', 'true');

        var pts = [];
        var rx = ctx.ratio === '9:16' ? 36 : 34;
        var ry = ctx.ratio === '9:16' ? 36 : 40;
        for (var pi = 0; pi < cItems.length; pi += 1) {
          var angle = -Math.PI / 2 + (pi * Math.PI * 2) / cItems.length;
          pts.push({
            x: 50 + Math.cos(angle) * rx,
            y: 50 + Math.sin(angle) * ry
          });
        }
        var dStr = pts.map(function (pt, idx) {
          return (idx === 0 ? 'M ' : 'L ') + pt.x.toFixed(2) + ' ' + pt.y.toFixed(2);
        }).join(' ') + ' Z';

        var lineLen = 0;
        for (var li = 0; li < pts.length; li += 1) {
          var nextPt = pts[(li + 1) % pts.length];
          lineLen += Math.hypot(nextPt.x - pts[li].x, nextPt.y - pts[li].y);
        }
        var poly = document.createElementNS(SVG_NS, 'path');
        poly.setAttribute('class', 'kf-app-dock-hub-const-line');
        poly.setAttribute('d', dStr);
        poly.setAttribute('stroke-dasharray', lineLen.toFixed(2));
        poly.setAttribute('stroke-dashoffset', lineLen.toFixed(2));
        svg.appendChild(poly);
        constellation.appendChild(svg);
        nodes.constLine = poly;
        nodes.constLineLen = lineLen;

        for (var ni = 0; ni < cItems.length; ni += 1) {
          var nodeWrap = el('div', 'const-node');
          nodeWrap.style.left = pts[ni].x.toFixed(2) + '%';
          nodeWrap.style.top = pts[ni].y.toFixed(2) + '%';
          var nTile = el('div', 'tile');
          nTile.appendChild(buildTileGraphic(el, cItems[ni]));
          nodeWrap.appendChild(nTile);
          constellation.appendChild(nodeWrap);
          nodes.constNodes.push(nodeWrap);
        }

        var center = el('div', 'const-center');
        if (kicker) center.appendChild(el('div', 'kicker', kicker));
        center.appendChild(el('div', 'const-title', title || '事半功倍'));
        constellation.appendChild(center);
        nodes.constCenter = center;
        body.appendChild(constellation);
      }

      stage.appendChild(body);
      ctx.root.appendChild(stage);
      return nodes;
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var cues = validateCues(ctx.props.cues, dur);
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var localSec = u * dur;

        if (n.variant === 'dock-picker') {
          if (n.condEl && !n.condEl.hidden) {
            var cp = easeOutBack(clamp01(u / 0.22));
            n.condEl.style.opacity = clamp01(u / 0.14).toFixed(3);
            n.condEl.style.transform = 'translateY(' + ((1 - cp) * 14).toFixed(2) + 'px) scale(' + (0.9 + 0.1 * cp).toFixed(3) + ')';
          }
          var total = n.tiles.length;
          var clickStart = cues ? clamp01(cues[0] / Math.max(0.01, dur)) : 0.44;
          var clickHit = Math.min(0.88, clickStart + 0.22);

          for (var i = 0; i < total; i += 1) {
            var tItem = n.tiles[i];
            var st = 0.06 + (i / Math.max(1, total)) * 0.2;
            var ip = easeOutCubic(clamp01((u - st) / 0.22));
            var isTarget = i === n.activeIndex;
            var hitP = isTarget ? easeOutBack(clamp01((u - clickHit) / 0.18)) : 0;
            var dimOther = !isTarget ? easeOutCubic(clamp01((u - clickHit) / 0.2)) : 0;
            var baseOp = tItem.done ? 0.52 : 1;
            var op = ip * (baseOp * (1 - dimOther * 0.48));
            var sc = (0.86 + 0.14 * ip) + (isTarget ? hitP * 0.14 : -dimOther * 0.05);
            var ty = (1 - ip) * 20 - (isTarget ? hitP * 8 : 0);
            tItem.wrap.style.opacity = op.toFixed(3);
            tItem.wrap.style.transform = 'translateY(' + ty.toFixed(2) + 'px) scale(' + sc.toFixed(3) + ')';
            tItem.wrap.classList.toggle('is-active', isTarget && u >= clickHit - 0.02);
          }

          if (n.cursor) {
            var targetFrac = total <= 1 ? 0.5 : (n.activeIndex + 0.5) / total;
            var targetLeftPct = 14 + targetFrac * 72;
            var moveP = easeInOutCubic(clamp01((u - clickStart) / Math.max(0.05, clickHit - clickStart)));
            var curX = 76 + (targetLeftPct - 76) * moveP;
            var curY = 86 + (48 - 86) * moveP - Math.sin(moveP * Math.PI) * 10;
            var curVis = clamp01((u - (clickStart - 0.06)) / 0.1);
            var pressDip = (u >= clickHit - 0.04 && u <= clickHit + 0.08)
              ? Math.sin(clamp01((u - (clickHit - 0.04)) / 0.12) * Math.PI) * 0.16
              : 0;
            n.cursor.style.opacity = curVis.toFixed(3);
            n.cursor.style.left = curX.toFixed(2) + '%';
            n.cursor.style.top = curY.toFixed(2) + '%';
            n.cursor.style.transform = 'scale(' + (1 - pressDip).toFixed(3) + ')';
            if (n.ripple) {
              var ripP = clamp01((u - clickHit) / 0.24);
              n.ripple.style.opacity = ripP > 0 && ripP < 1 ? ((1 - ripP) * 0.85).toFixed(3) : '0';
              n.ripple.style.transform = 'scale(' + (0.4 + ripP * 1.9).toFixed(3) + ')';
            }
          }
        } else if (n.variant === 'grid-filter') {
          var cutU = cues ? clamp01(cues[0] / Math.max(0.01, dur)) : 0.5;
          var filterP = easeInOutCubic(clamp01((u - cutU) / 0.26));
          if (n.countEl) {
            var curVal = Math.round(n.countFrom + (n.countTo - n.countFrom) * filterP);
            n.countEl.textContent = String(curVal);
          }
          for (var gi = 0; gi < n.tiles.length; gi += 1) {
            var gt = n.tiles[gi];
            var gStart = (gi / Math.max(1, n.tiles.length)) * 0.28;
            var gIn = easeOutCubic(clamp01((u - gStart) / 0.2));
            var opG = gt.keep ? gIn : gIn * (1 - filterP * 0.82);
            var scG = gt.keep
              ? (0.85 + 0.15 * gIn) + filterP * 0.1
              : (0.85 + 0.15 * gIn) * (1 - filterP * 0.22);
            gt.wrap.style.opacity = opG.toFixed(3);
            gt.wrap.style.transform = 'scale(' + scG.toFixed(3) + ')';
            gt.wrap.classList.toggle('is-active', gt.keep && filterP > 0.35);
          }
        } else if (n.variant === 'cards-overview') {
          var cardCount = n.cards.length;
          var activeIdx = -1;
          if (cues && cues.length > 0) {
            for (var q = 0; q < cues.length; q += 1) {
              if (localSec >= cues[q]) activeIdx = Math.min(cardCount - 1, q);
            }
          } else if (u >= 0.34) {
            var sweepP = clamp01((u - 0.34) / 0.58);
            activeIdx = Math.min(cardCount - 1, Math.floor(sweepP * cardCount));
          }
          for (var ci = 0; ci < cardCount; ci += 1) {
            var cStart = (ci / Math.max(1, cardCount)) * 0.24;
            var cp2 = easeOutCubic(clamp01((u - cStart) / 0.22));
            var isLit = ci === activeIdx;
            var lift = isLit ? -8 : 0;
            n.cards[ci].style.opacity = (cp2 * (activeIdx < 0 || isLit ? 1 : 0.72)).toFixed(3);
            n.cards[ci].style.transform = 'translateY(' + ((1 - cp2) * 24 + lift).toFixed(2) + 'px) scale(' + (isLit ? 1.035 : 0.94 + 0.06 * cp2).toFixed(3) + ')';
            n.cardRings[ci].style.opacity = isLit ? '1' : '0';
          }
        } else {
          // constellation-outro
          var nCount = n.constNodes.length;
          for (var ni = 0; ni < nCount; ni += 1) {
            var ns = (ni / Math.max(1, nCount)) * 0.32;
            var np = easeOutBack(clamp01((u - ns) / 0.26));
            n.constNodes[ni].style.opacity = clamp01((u - ns) / 0.16).toFixed(3);
            n.constNodes[ni].style.transform = 'translate(-50%, -50%) scale(' + (0.55 + 0.45 * np).toFixed(3) + ')';
          }
          if (n.constLine) {
            var lineP = easeInOutCubic(clamp01((u - 0.28) / 0.42));
            n.constLine.setAttribute('stroke-dashoffset', (n.constLineLen * (1 - lineP)).toFixed(2));
          }
          if (n.constCenter) {
            var cenP = easeOutCubic(clamp01((u - 0.42) / 0.3));
            n.constCenter.style.opacity = cenP.toFixed(3);
            n.constCenter.style.transform = 'translate(-50%, -50%) scale(' + (0.88 + 0.12 * cenP).toFixed(3) + ')';
          }
        }
      }

      tl.fromTo(
        clock,
        { u: 0 },
        {
          u: 1,
          duration: dur,
          ease: 'none',
          onUpdate: render
        },
        at
      );
      render();
    }
  });
})();
