/*
  kf-media-grid-hero：2×2 网格总览平滑变形 1 主 3 辅特写（morph / hold-hero）。
  支持 2–4 路真实图片与录屏视频混排，单卡复用统一组件外框。
*/
(function (window) {
  'use strict';

  var KF = window.KF;
  if (!KF || typeof KF.define !== 'function') {
    throw new Error('[KF media-grid-hero] 请先加载 kf.js');
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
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

  KF.define('media-grid-hero', {
    variants: ['morph', 'hold-hero'],
    defaults: { dur: 4.4, variant: 'morph' },
    mediaPolicy: 'required',
    capabilities: ['video-sync'],
    mediaSlots: ['items[].media'],
    doc:
      '2×2 多作品/案例网格总览平滑变形为 1 主 3 辅焦点特写（variant="morph" 收尾回总览 / variant="hold-hero" 落定特写），支持图片与录屏视频混排。' +
      'props：{ items: [{ media（路径或 MediaInput）, label?, tag? }]（2–4 项），heroIndex?: number，focusAt?: number，returnAt?: number，frame?: "card"|"bleed" }。' +
      '不适用：单张截图放大讲解（改用 media-stage）或多路视频全程等权同播（改用 media-live-bento）；禁止无真实素材用于成片举证。',
    demo: {
      dur: 4.4,
      variant: 'morph',
      props: {
        heroIndex: 1,
        items: [
          { tag: '01', label: '方案 A · 桌面端总览' },
          { tag: 'HERO', label: '方案 B · 终稿特写' },
          { tag: '03', label: '方案 C · 移动端适配' },
          { tag: '04', label: '方案 D · 导出交付页' },
        ],
      },
    },
    demoAlt: {
      dur: 4.2,
      variant: 'hold-hero',
      props: {
        heroIndex: 0,
        items: [
          { tag: 'MAIN', label: '核心版本实测' },
          { tag: '02', label: '对照样本 A' },
          { tag: '03', label: '对照样本 B' },
          { tag: '04', label: '对照样本 C' },
        ],
      },
    },
    build: function (ctx) {
      var props = ctx.props || {};
      var el = ctx.el;
      var isPortrait = ctx.ratio === '9:16';
      var isBleed = props.frame === 'bleed';
      var rawItems = Array.isArray(props.items) ? props.items.slice(0, 4) : [];
      if (rawItems.length < 2) {
        rawItems = [
          { tag: '01', label: 'ITEM 01' },
          { tag: '02', label: 'ITEM 02' },
        ];
      }

      var count = rawItems.length;
      var heroIndex =
        typeof props.heroIndex === 'number' && props.heroIndex >= 0 && props.heroIndex < count
          ? props.heroIndex
          : 0;

      var gridRects = isPortrait
        ? [
            { l: 2, t: 3, w: 46.5, h: 45 },
            { l: 51.5, t: 3, w: 46.5, h: 45 },
            { l: 2, t: 51, w: 46.5, h: 45 },
            { l: 51.5, t: 51, w: 46.5, h: 45 },
          ]
        : [
            { l: 2, t: 3, w: 47, h: 45 },
            { l: 51, t: 3, w: 47, h: 45 },
            { l: 2, t: 52, w: 47, h: 45 },
            { l: 51, t: 52, w: 47, h: 45 },
          ];
      var heroRect = isPortrait ? { l: 2, t: 3, w: 96, h: 61 } : { l: 2, t: 4, w: 64, h: 92 };
      var sideRects = isPortrait
        ? [
            { l: 2, t: 67, w: 30, h: 29 },
            { l: 35, t: 67, w: 30, h: 29 },
            { l: 68, t: 67, w: 30, h: 29 },
          ]
        : [
            { l: 68.5, t: 4, w: 29.5, h: 28.5 },
            { l: 68.5, t: 35.75, w: 29.5, h: 28.5 },
            { l: 68.5, t: 67.5, w: 29.5, h: 28.5 },
          ];

      var wrap = el('div', 'wrap');
      if (isBleed) wrap.classList.add('is-bleed');
      var stage = el('div', 'stage');

      var sideCounter = 0;
      var cards = rawItems.map(function (it, idx) {
        var item = it && typeof it === 'object' ? it : {};
        var card = el('div', 'card');
        var vp = el('div', 'viewport');
        var mediaInput = item.media !== undefined ? item.media : (item.src || item.imageSrc || item.imgSrc || '');
        var handle = KF.mountMedia(vp, mediaInput, {
          className: 'kf-media-grid-hero-media',
          fit: item.fit === 'contain' ? 'contain' : 'cover',
          alt: String(item.label || ''),
          loop: item.loop !== false,
          startSec: typeof item.startOffsetSec === 'number' ? item.startOffsetSec : undefined,
          playbackRate: typeof item.playbackRate === 'number' ? item.playbackRate : undefined,
          fallback: function (container) {
            var ph = el('div', 'ph');
            ph.appendChild(el('span', 'ph-code', 'VIEW 0' + (idx + 1)));
            ph.appendChild(el('span', 'ph-title', String(item.label || 'CASE 0' + (idx + 1))));
            container.appendChild(ph);
            return ph;
          },
        });
        card.appendChild(vp);

        if (item.label || item.tag) {
          var meta = el('div', 'meta');
          if (item.tag) meta.appendChild(el('span', 'tag', String(item.tag)));
          if (item.label) meta.appendChild(el('span', 'lbl', String(item.label)));
          card.appendChild(meta);
        }
        stage.appendChild(card);

        var targetRect = idx === heroIndex ? heroRect : sideRects[Math.min(sideRects.length - 1, sideCounter++)];
        return {
          el: card,
          handle: handle,
          gRect: gridRects[idx],
          hRect: targetRect,
          isHero: idx === heroIndex,
        };
      });

      wrap.appendChild(stage);
      ctx.root.appendChild(wrap);
      return { cards: cards };
    },
    animate: function (ctx, tl, at, dur) {
      var cards = ctx.nodes.cards;
      var props = ctx.props || {};
      var returnToGrid = ctx.variant !== 'hold-hero' && props.returnToGrid !== false;
      var focusAt = typeof props.focusAt === 'number' && isFinite(props.focusAt) ? props.focusAt : dur * 0.25;
      var returnAt = typeof props.returnAt === 'number' && isFinite(props.returnAt) ? props.returnAt : dur * 0.78;
      var morphDur = Math.min(0.62, dur * 0.22);

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var toHero = easeInOutCubic(clamp01((s - focusAt) / morphDur));
        var toGrid = returnToGrid ? easeInOutCubic(clamp01((s - returnAt) / morphDur)) : 0;
        var w = toHero * (1 - toGrid);

        for (var i = 0; i < cards.length; i += 1) {
          var c = cards[i];
          var enterP = easeOutCubic(clamp01((s - i * 0.08) / 0.30));
          var l = lerp(c.gRect.l, c.hRect.l, w);
          var t = lerp(c.gRect.t, c.hRect.t, w);
          var cw = lerp(c.gRect.w, c.hRect.w, w);
          var ch = lerp(c.gRect.h, c.hRect.h, w);

          c.el.style.left = l.toFixed(2) + '%';
          c.el.style.top = t.toFixed(2) + '%';
          c.el.style.width = cw.toFixed(2) + '%';
          c.el.style.height = ch.toFixed(2) + '%';
          c.el.style.opacity = (enterP * (c.isHero ? 1 : lerp(1, 0.72, w))).toFixed(3);
          c.el.classList.toggle('is-hero', c.isHero && w > 0.35);
          if (c.handle && c.handle.isVideo) {
            c.handle.sync(s);
          }
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    },
  });
})(window);
