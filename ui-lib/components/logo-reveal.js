/*
  kf-logo-reveal：品牌/产品圆标登场落版组件。
  圆标弹簧弹入（唯一过冲）→ 外环描线合拢 → 字标从圆标一侧推出 → 副标收尾定格。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF logo-reveal] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF logo-reveal] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.7;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function requiredText(v, field) {
    if (typeof v !== 'string' || !v.trim()) fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
  }

  KF.define('logo-reveal', {
    variants: ['card', 'transparent'],
    defaults: { dur: 2.4, variant: 'card' },
    mediaPolicy: 'optional',
    mediaSlots: ['media', 'logoSrc'],

    doc: [
      '适用：片头/片尾频道品牌落版、重点产品首次揭晓或赞助品牌优雅亮相，约 2.4s。',
      '不适用：长段产品功能介绍（改用 entity-card）或人物个人身份注脚（改用 lower-third）。',
      '何时选哪个变体：',
      '  - card：带面板底盒的完整品牌落版，适合全屏片头/片尾或独立介绍镜；',
      '  - transparent：无底盒通透版，适合直接浮在暗棚实拍或氛围底床上。',
      'props：brand 必填品牌/产品名；tagline 可选一句话定位；kicker 可选眉标；monogram 可选 1–3 字符首字母（无 logoSrc 时兜底）；logoSrc 可选外置透明 Logo 路径。',
      '默认 dur：2.4。节奏：圆标弹簧弹入 → 外环一笔画闭合 → 品牌字标从圆标侧方平滑推出 → 副标轻落定格。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.4,
      variant: 'card',
      props: {
        kicker: 'PRESENTED BY',
        brand: 'Talking-Head Studio',
        monogram: 'TH',
        tagline: '商业合规 · 确定性口播动效工作台'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 2.2,
      variant: 'transparent',
      props: {
        brand: 'HyperFrames',
        monogram: 'HF',
        tagline: 'HTML-first deterministic video engine'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var brand = requiredText(props.brand, 'brand');
      var tagline = optionalText(props.tagline, 'tagline', '');
      var kicker = optionalText(props.kicker, 'kicker', '');
      var logoInput = props.media !== undefined ? props.media : optionalText(props.logoSrc, 'logoSrc', '');
      var monogram = optionalText(props.monogram, 'monogram', brand.slice(0, 2).toUpperCase());

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var orb = el('div', 'orb');
      var ringSvg = document.createElementNS(SVG_NS, 'svg');
      ringSvg.setAttribute('viewBox', '0 0 100 100');
      ringSvg.setAttribute('fill', 'none');
      ringSvg.setAttribute('aria-hidden', 'true');
      ringSvg.setAttribute('class', 'kf-logo-reveal-ring-svg');

      var ring = document.createElementNS(SVG_NS, 'circle');
      ring.setAttribute('cx', '50');
      ring.setAttribute('cy', '50');
      ring.setAttribute('r', '46');
      ring.setAttribute('pathLength', '100');
      ring.setAttribute('stroke-dasharray', '100');
      ring.setAttribute('stroke-dashoffset', '100');
      ring.setAttribute('transform', 'rotate(-90 50 50)');
      ring.setAttribute('class', 'kf-logo-reveal-ring');
      ringSvg.appendChild(ring);
      orb.appendChild(ringSvg);

      KF.mountMedia(orb, logoInput, {
        className: 'kf-logo-reveal-img',
        fit: 'contain',
        alt: brand,
        fallback: function (container) {
          var mono = el('span', 'mono', monogram);
          container.appendChild(mono);
          return mono;
        }
      });
      card.appendChild(orb);

      var copy = el('div', 'copy');
      var kickerEl = el('span', 'kicker', kicker);
      kickerEl.hidden = !kicker;
      copy.appendChild(kickerEl);
      var brandEl = el('h2', 'brand', brand);
      copy.appendChild(brandEl);
      var tagEl = el('p', 'tagline', tagline);
      tagEl.hidden = !tagline;
      copy.appendChild(tagEl);
      card.appendChild(copy);

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        orb: orb,
        ring: ring,
        kickerEl: kickerEl,
        brandEl: brandEl,
        tagEl: tagEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        n.card.style.opacity = clamp01(u / 0.14).toFixed(3);

        var orbP = easeOutBack(clamp01(u / 0.30));
        n.orb.style.opacity = clamp01(u / 0.12).toFixed(3);
        n.orb.style.transform = 'scale(' + lerp(0.52, 1, orbP).toFixed(4) + ')';

        var ringP = easeOutCubic(clamp01((u - 0.10) / 0.42));
        n.ring.setAttribute('stroke-dashoffset', ((1 - ringP) * 100).toFixed(2));

        var brandP = easeOutCubic(clamp01((u - 0.24) / 0.28));
        n.brandEl.style.opacity = brandP.toFixed(3);
        n.brandEl.style.transform = 'translateX(' + lerp(-28, 0, brandP).toFixed(2) + 'px)';

        if (!n.kickerEl.hidden) {
          var kp = easeOutCubic(clamp01((u - 0.20) / 0.24));
          n.kickerEl.style.opacity = kp.toFixed(3);
          n.kickerEl.style.transform = 'translateY(' + lerp(8, 0, kp).toFixed(2) + 'px)';
        }

        if (!n.tagEl.hidden) {
          var tp = easeOutCubic(clamp01((u - 0.42) / 0.26));
          n.tagEl.style.opacity = tp.toFixed(3);
          n.tagEl.style.transform = 'translateY(' + lerp(10, 0, tp).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
