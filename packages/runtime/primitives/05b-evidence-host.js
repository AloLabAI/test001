/**
 * KFPrimitives — 05b-evidence-host (MIT, clean-room):
 * 1. createDocParkExtract (doc-park-extract)
 * 2. createFilmstripVerbRelay (filmstrip-verb-relay)
 * 3. createHostParallelCards (host-parallel-cards)
 */
(function (root) {
  'use strict';
  var P = (root && root.KFPrimitives) || (typeof module !== 'undefined' && module.exports) || {};
  var h = P._h;
  var clamp01 = h.clamp01, lerp = h.lerp, easeCurve = h.easeCurve, el = h.el;

  /**
   * 1. Document Park Left + Right Takeaway Pill Deal (doc-park-extract)
   * opts: { docTitle?, docTag?, imgSrc?, docLines?: string[], items: [{ tag?, title, desc? }], parkAt?, cues?: number[] }
   */
  function createDocParkExtract(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-docpark-wrap' + (o.className ? ' ' + o.className : ''));

    var doc = el('div', 'kfp-docpark-doc');
    var bar = el('div', 'kfp-docpark-bar');
    bar.appendChild(el('span', 'kfp-docpark-bar-title', String(o.docTitle || 'SOURCE DOCUMENT · 原文证据')));
    bar.appendChild(el('span', 'kfp-docpark-bar-tag', String(o.docTag || 'LIVE PROOF')));
    doc.appendChild(bar);

    var scrollBox = el('div', 'kfp-docpark-scroll');
    var scrollInner = el('div', 'kfp-docpark-scroll-inner');
    if (o.imgSrc) {
      var img = el('img', 'kfp-docpark-img');
      img.src = String(o.imgSrc);
      img.alt = '';
      scrollInner.appendChild(img);
    } else {
      scrollInner.appendChild(el('h3', 'kfp-docpark-h1', String(o.docTitle || '核心研究报告与原始条款摘录')));
      var docLines = Array.isArray(o.docLines) && o.docLines.length > 0
        ? o.docLines
        : [
            '01. 实测对比显示，视觉连贯性与人声节拍对齐度是留存的核心分水岭。',
            '02. 单镜聚焦唯一核心论点，避免信息超载与频繁切换背景极性。',
            '03. 原文档持续在场背书，同时提炼右侧可执行要点，显著降低理解门槛。',
            '04. 全流程采用确定性时间轴与令牌体系，保证离线预览与成片像素一致。'
          ];
      docLines.forEach(function (ln) {
        scrollInner.appendChild(el('p', 'kfp-docpark-p', String(ln)));
      });
    }
    scrollBox.appendChild(scrollInner);
    doc.appendChild(scrollBox);
    wrap.appendChild(doc);

    var items = Array.isArray(o.items) && o.items.length > 0
      ? o.items.slice(0, 4)
      : [
          { tag: '要点 01', title: '原文在场背书', desc: '先展示完整来源，再停驻左侧建立信任锚点' },
          { tag: '要点 02', title: '逐条发牌提炼', desc: '按口播节拍拆解核心结论，降低阅读负荷' }
        ];
    var pillsWrap = el('div', 'kfp-docpark-pills');
    var pillEls = items.map(function (it, idx) {
      var card = el('div', 'kfp-docpark-pill');
      var head = el('div', 'kfp-docpark-pill-head');
      head.appendChild(el('span', 'kfp-docpark-pill-tag', String(it.tag || ('0' + (idx + 1)))));
      head.appendChild(el('span', 'kfp-docpark-pill-title', String(it.title || it)));
      card.appendChild(head);
      if (it.desc) {
        card.appendChild(el('p', 'kfp-docpark-pill-desc', String(it.desc)));
      }
      pillsWrap.appendChild(card);
      return card;
    });
    wrap.appendChild(pillsWrap);

    var ezSnap = easeCurve('snapSettle');
    var ezCam = easeCurve('cameraInOut');
    var parkAt = typeof o.parkAt === 'number' ? o.parkAt : 0.72;
    var parkDur = Math.max(0.3, Number(o.parkDur || 0.68));
    var cues = Array.isArray(o.cues) && o.cues.length === pillEls.length ? o.cues : null;

    function update(localSec, totalDur) {
      var dur = Math.max(2.0, Number(totalDur) || 4.2);
      var t = Math.max(0, Number(localSec) || 0);

      var enterP = ezSnap(clamp01(t / 0.36));
      var parkP = ezCam(clamp01((t - parkAt) / parkDur));

      // Park document to left edge (showing ~35% on left) while gently scrolling content upward
      var txPct = lerp(0, -68, parkP);
      var sc = lerp(0.95 + 0.05 * enterP, 0.90, parkP);
      doc.style.opacity = clamp01(enterP * 1.4).toFixed(3);
      doc.style.transform = 'translateX(' + txPct.toFixed(2) + '%) scale(' + sc.toFixed(4) + ')';

      var scrollY = -Math.min(180, t * 22);
      scrollInner.style.transform = 'translateY(' + scrollY.toFixed(2) + 'px)';

      var dealStart = parkAt + parkDur * 0.65;
      var dealSpan = Math.max(0.6, dur - dealStart - 0.55);
      for (var i = 0; i < pillEls.length; i += 1) {
        var atI = cues ? cues[i] : dealStart + (pillEls.length > 1 ? (i / pillEls.length) * dealSpan : 0);
        var p = ezSnap(clamp01((t - atI) / 0.38));
        pillEls[i].style.opacity = clamp01(p * 1.4).toFixed(3);
        pillEls[i].style.transform = 'translateX(' + lerp(36, 0, p).toFixed(2) + 'px) scale(' + lerp(0.94, 1, p).toFixed(4) + ')';
      }
    }

    update(0, 4.2);
    return { el: wrap, docEl: doc, pillEls: pillEls, update: update };
  }

  /**
   * 2. Vertical Screenshot Filmstrip + Fixed Noun Verb Relay (filmstrip-verb-relay)
   * opts: { kicker?, prefix, items: [{ verb, imgSrc?, tag?, caption? }], cues?: number[] }
   */
  function createFilmstripVerbRelay(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-frelay-wrap' + (o.className ? ' ' + o.className : ''));

    var items = Array.isArray(o.items) && o.items.length >= 2
      ? o.items.slice(0, 6)
      : [
          { verb: '写分镜', tag: '01', caption: '自动识别语义拍与重音峰' },
          { verb: '配动效', tag: '02', caption: '按修辞路由匹配专业组件' },
          { verb: '出成片', tag: '03', caption: '离线交互预览后一键导出' }
        ];

    var viewport = el('div', 'kfp-frelay-viewport');
    var strip = el('div', 'kfp-frelay-strip');
    var cardEls = items.map(function (it, idx) {
      var card = el('div', 'kfp-frelay-card');
      if (it.imgSrc) {
        var img = el('img', 'kfp-frelay-img');
        img.src = String(it.imgSrc);
        img.alt = '';
        card.appendChild(img);
        card.appendChild(el('span', 'kfp-frelay-tag', String(it.tag || ('0' + (idx + 1)))));
        if (it.caption) card.appendChild(el('p', 'kfp-frelay-caption', String(it.caption)));
      } else {
        var fb = el('div', 'kfp-frelay-fallback');
        fb.appendChild(el('span', 'kfp-frelay-tag', String(it.tag || ('0' + (idx + 1)))));
        fb.appendChild(el('p', 'kfp-frelay-caption', String(it.caption || it.verb || '')));
        card.appendChild(fb);
      }
      strip.appendChild(card);
      return card;
    });
    viewport.appendChild(strip);
    wrap.appendChild(viewport);

    var copy = el('div', 'kfp-frelay-copy');
    if (o.kicker) copy.appendChild(el('span', 'kfp-frelay-kicker', String(o.kicker)));
    copy.appendChild(el('h2', 'kfp-frelay-prefix', String(o.prefix || '一套工作流，帮你')));

    var verbSlot = el('div', 'kfp-frelay-verb-slot');
    var verbEls = items.map(function (it, idx) {
      var vEl = el('div', idx === items.length - 1 ? 'kfp-frelay-verb is-final' : 'kfp-frelay-verb', String(it.verb || ''));
      verbSlot.appendChild(vEl);
      return vEl;
    });
    copy.appendChild(verbSlot);

    var counterEl = el('span', 'kfp-frelay-counter', '01 / 0' + items.length);
    copy.appendChild(counterEl);
    wrap.appendChild(copy);

    var ezCam = easeCurve('cameraInOut');
    var cues = Array.isArray(o.cues) && o.cues.length === items.length ? o.cues : null;
    var stepPx = 238; // 220px card + 18px gap

    function update(localSec, totalDur) {
      var dur = Math.max(1.8, Number(totalDur) || 3.8);
      var t = Math.max(0, Number(localSec) || 0);
      var count = items.length;

      var starts = [];
      for (var i = 0; i < count; i += 1) {
        starts.push(cues ? cues[i] : (i / count) * (dur * 0.84));
      }

      // Compute continuous filmstrip index
      var activeIdx = 0;
      var stripIdx = 0;
      for (var si = 0; si < count; si += 1) {
        if (t >= starts[si]) activeIdx = si;
      }
      if (activeIdx === 0) {
        stripIdx = 0;
      } else {
        var transP = ezCam(clamp01((t - starts[activeIdx]) / 0.36));
        stripIdx = (activeIdx - 1) + transP;
      }

      // Center active card vertically inside viewport
      var offsetY = -110 - stripIdx * stepPx;
      strip.style.transform = 'translateY(' + offsetY.toFixed(2) + 'px)';

      for (var ci = 0; ci < count; ci += 1) {
        var dist = Math.abs(ci - stripIdx);
        cardEls[ci].classList.toggle('is-active', dist < 0.45);
        cardEls[ci].style.opacity = lerp(1, 0.42, clamp01(dist)).toFixed(3);
      }

      for (var vi = 0; vi < count; vi += 1) {
        var vStart = starts[vi];
        var vNext = vi + 1 < count ? starts[vi + 1] : dur + 10;
        var inP = ezCam(clamp01((t - vStart) / 0.24));
        var outP = vi + 1 < count ? ezCam(clamp01((t - vNext) / 0.18)) : 0;
        var op = t < vStart ? 0 : (inP * (1 - outP));
        var ty = lerp(22, 0, inP) - lerp(0, 18, outP);
        verbEls[vi].style.opacity = op.toFixed(3);
        verbEls[vi].style.transform = 'translateY(' + ty.toFixed(2) + 'px)';
      }

      counterEl.textContent = '0' + (activeIdx + 1) + ' / 0' + count;
    }

    update(0, 3.8);
    return { el: wrap, stripEl: strip, verbEls: verbEls, update: update };
  }

  /**
   * 3. Parallel Real-Image Items with Host On Screen (host-parallel-cards)
   * opts: { layout?: 'top-row'|'gray-to-color-bars'|'side-stack'|'vertical-triptych', items: [{ label, sub?, tag?, imgSrc? }], cues?: number[] }
   */
  function createHostParallelCards(opts) {
    var o = opts || {};
    var layout = o.layout || 'top-row';
    if (
      layout !== 'top-row' &&
      layout !== 'gray-to-color-bars' &&
      layout !== 'side-stack' &&
      layout !== 'vertical-triptych'
    ) {
      layout = 'top-row';
    }
    var wrap = el('div', 'kfp-hpar-wrap is-' + layout + (o.className ? ' ' + o.className : ''));
    var items = Array.isArray(o.items) && o.items.length >= 2
      ? o.items.slice(0, 4)
      : [
          { tag: '01', label: '选题结构', sub: '前 3 秒抛出反差' },
          { tag: '02', label: '画面节奏', sub: '人声重音踩拍推镜' },
          { tag: '03', label: '实证背书', sub: '真截图与数据图表' }
        ];

    var grid = el('div', 'kfp-hpar-grid');
    var cardEls = items.map(function (it, idx) {
      var card = el('div', 'kfp-hpar-card');
      if (it.imgSrc) {
        var img = el('img', 'kfp-hpar-img');
        img.src = String(it.imgSrc);
        img.alt = '';
        card.appendChild(img);
        card.appendChild(el('div', 'kfp-hpar-scrim'));
      }
      var meta = el('div', 'kfp-hpar-meta');
      if (it.tag) meta.appendChild(el('span', 'kfp-hpar-tag', String(it.tag)));
      meta.appendChild(el('span', 'kfp-hpar-lbl', String(it.label || ('项目 ' + (idx + 1)))));
      if (it.sub) meta.appendChild(el('span', 'kfp-hpar-sub', String(it.sub)));
      card.appendChild(meta);
      grid.appendChild(card);
      return card;
    });
    wrap.appendChild(grid);

    var ezSnap = easeCurve('snapSettle');
    var cues = Array.isArray(o.cues) && o.cues.length === items.length ? o.cues : null;

    function update(localSec, totalDur) {
      var dur = Math.max(1.6, Number(totalDur) || 3.4);
      var t = Math.max(0, Number(localSec) || 0);
      var count = cardEls.length;
      var activeIdx = -1;

      var starts = [];
      for (var i = 0; i < count; i += 1) {
        var sAt = cues ? cues[i] : 0.14 + i * Math.min(0.62, (dur * 0.68) / count);
        starts.push(sAt);
        if (t >= sAt) activeIdx = i;
      }

      for (var ci = 0; ci < count; ci += 1) {
        var p = ezSnap(clamp01((t - starts[ci]) / 0.34));
        var isActive = ci === activeIdx;
        cardEls[ci].classList.toggle('is-active', isActive);
        if (layout === 'gray-to-color-bars') {
          var entered = clamp01((t - 0.08) / 0.26);
          var lit = clamp01((t - starts[ci]) / 0.24);
          cardEls[ci].style.opacity = (entered * lerp(0.55, 1, lit)).toFixed(3);
          cardEls[ci].style.filter = lit < 0.98 ? 'grayscale(' + ((1 - lit) * 100).toFixed(0) + '%)' : 'none';
          cardEls[ci].style.transform = 'translateX(' + lerp(-18, 0, entered).toFixed(2) + 'px) scale(' + (isActive ? 1.03 : 1).toFixed(4) + ')';
        } else {
          cardEls[ci].style.opacity = clamp01(p * 1.4).toFixed(3);
          var dy = layout === 'top-row' ? lerp(-24, 0, p) : lerp(22, 0, p);
          cardEls[ci].style.transform = 'translateY(' + dy.toFixed(2) + 'px) scale(' + lerp(0.92, isActive ? 1.02 : 1, p).toFixed(4) + ')';
        }
      }
    }

    update(0, 3.4);
    return { el: wrap, cardEls: cardEls, update: update };
  }

  P.createDocParkExtract = createDocParkExtract;
  P.createFilmstripVerbRelay = createFilmstripVerbRelay;
  P.createHostParallelCards = createHostParallelCards;
})(typeof window !== 'undefined' ? window : globalThis);
