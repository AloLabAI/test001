/*
  kf-media-live-bento：2–4 路实时画面（视频/截图）同屏 Bento 网格同步播放 + 按拍焦点轮换。
  variants: hero-left (1+2) | hero-right (2+1) | quad (2x2)。
*/
(function (window) {
  'use strict';

  var KF = window.KF;
  if (!KF || typeof KF.define !== 'function') {
    throw new Error('[KF media-live-bento] 请先加载 kf.js');
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutCubic(t) {
    var u = 1 - clamp01(t);
    return 1 - u * u * u;
  }

  KF.define('media-live-bento', {
    variants: ['hero-left', 'hero-right', 'quad'],
    defaults: { dur: 4.6, variant: 'hero-left' },
    mediaPolicy: 'required',
    capabilities: ['video-sync'],
    mediaSlots: ['items[].media'],
    doc:
      '2–4 路真实录屏或截图同屏 Bento 网格实时同播 + 按拍轮换焦点高亮（variant="hero-left" 左1右2 / "hero-right" 左2右1 / "quad" 2×2 四宫格）。' +
      'props：{ items: [{ media（路径或 MediaInput）, label?, tag?, badge? }]（2–4 项），focusSequence?: [{ at: number, index: number }]，frame?: "card"|"bleed" }。' +
      '不适用：纯文字卖点格（改用 bento-grid）、单图放大讲解（改用 media-stage）或网格向单主图变形（改用 media-grid-hero）；禁止无真实素材用于成片举证。',
    demo: {
      dur: 4.6,
      variant: 'hero-left',
      props: {
        items: [
          { tag: 'LIVE', label: '主画面 · 实时运行态' },
          { tag: 'CAM 2', label: '侧视角 · 参数面板' },
          { tag: 'CAM 3', label: '输出端 · 成片预览' },
        ],
        focusSequence: [
          { at: 0.5, index: 0 },
          { at: 1.9, index: 1 },
          { at: 3.2, index: 2 },
        ],
      },
    },
    demoAlt: {
      dur: 4.6,
      variant: 'quad',
      props: {
        items: [
          { tag: '01', label: '视窗 A' },
          { tag: '02', label: '视窗 B' },
          { tag: '03', label: '视窗 C' },
          { tag: '04', label: '视窗 D' },
        ],
        focusSequence: [
          { at: 0.6, index: 0 },
          { at: 2.2, index: 3 },
        ],
      },
    },
    build: function (ctx) {
      var props = ctx.props || {};
      var el = ctx.el;
      var variant = ctx.variant;
      var isPortrait = ctx.ratio === '9:16';
      var isBleed = props.frame === 'bleed';
      var rawItems = Array.isArray(props.items) ? props.items.slice(0, 4) : [];
      if (rawItems.length < 2) {
        rawItems = [
          { tag: '01', label: 'VIEW 01' },
          { tag: '02', label: 'VIEW 02' },
        ];
      }

      var wrap = el('div', 'wrap');
      if (isBleed) wrap.classList.add('is-bleed');

      var grid = el('div', 'grid');
      grid.classList.add('is-' + variant);
      if (isPortrait) grid.classList.add('is-portrait');

      var cards = rawItems.map(function (it, idx) {
        var item = it && typeof it === 'object' ? it : {};
        var card = el('div', 'card');
        card.classList.add('is-idx-' + idx);

        var mediaWrap = el('div', 'viewport');
        var mediaInput = item.media !== undefined ? item.media : (item.src || item.imageSrc || item.imgSrc || '');
        var handle = KF.mountMedia(mediaWrap, mediaInput, {
          className: 'kf-media-live-bento-media',
          fit: item.fit === 'contain' ? 'contain' : 'cover',
          alt: String(item.label || ''),
          loop: item.loop !== false,
          startSec: typeof item.startOffsetSec === 'number' ? item.startOffsetSec : undefined,
          playbackRate: typeof item.playbackRate === 'number' ? item.playbackRate : undefined,
          fallback: function (container) {
            var ph = el('div', 'ph');
            ph.appendChild(el('span', 'ph-code', 'STREAM 0' + (idx + 1)));
            ph.appendChild(el('span', 'ph-title', String(item.label || 'VIEW 0' + (idx + 1))));
            container.appendChild(ph);
            return ph;
          },
        });
        card.appendChild(mediaWrap);

        if (item.tag || item.badge || item.label) {
          var meta = el('div', 'meta');
          if (item.tag || item.badge) {
            meta.appendChild(el('span', 'tag', String(item.tag || item.badge)));
          }
          if (item.label) {
            meta.appendChild(el('span', 'label', String(item.label)));
          }
          card.appendChild(meta);
        }

        grid.appendChild(card);
        return { el: card, handle: handle };
      });

      wrap.appendChild(grid);
      ctx.root.appendChild(wrap);
      return { cards: cards };
    },
    animate: function (ctx, tl, at, dur) {
      var cards = ctx.nodes.cards;
      var props = ctx.props || {};
      var focusSeq = Array.isArray(props.focusSequence) ? props.focusSequence : [];
      var easeSnap =
        (window.KFTimeline && window.KFTimeline.motion && window.KFTimeline.motion.curves.snapSettle) ||
        easeOutCubic;

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var activeIdx = -1;
        for (var fi = 0; fi < focusSeq.length; fi += 1) {
          var entry = focusSeq[fi];
          if (!entry || typeof entry !== 'object') continue;
          if (s >= Number(entry.at || 0)) {
            activeIdx = Number(entry.index);
          }
        }

        for (var i = 0; i < cards.length; i += 1) {
          var c = cards[i];
          var enterP = easeSnap(clamp01((s - i * 0.12) / 0.36));
          var isHot = activeIdx === i;
          var isDim = activeIdx >= 0 && !isHot;
          var sc = (0.93 + 0.07 * enterP) * (isHot ? 1.02 : isDim ? 0.985 : 1);
          var op = enterP * (isDim ? 0.72 : 1);
          c.el.style.opacity = clamp01(op).toFixed(3);
          c.el.style.transform = 'translateY(' + ((1 - enterP) * 18).toFixed(2) + 'px) scale(' + sc.toFixed(4) + ')';
          c.el.classList.toggle('is-active', isHot);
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
