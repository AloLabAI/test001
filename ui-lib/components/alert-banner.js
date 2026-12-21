/*
  kf-alert-banner：轻量语义提醒条（避坑提醒 / 实操技巧 / 关键前提 / 数据来源 / 已验证）。
  专供全屏人像透明叠层（overlay-top / overlay-left / overlay-right）与 secondaryOverlay。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF alert-banner] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var KIND_DEFAULTS = {
    warn: '避坑提醒',
    tip: '实操技巧',
    note: '关键前提',
    source: '数据来源',
    check: '已验证'
  };

  function fail(message) {
    throw new Error('[KF alert-banner] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null) {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function createIconSvg(kind) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-alert-banner-svg');

    function addPath(d) {
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2.2');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(p);
    }

    if (kind === 'warn') {
      addPath('M12 3.5L21 19.5H3L12 3.5z');
      addPath('M12 10v4.2M12 17.2h.01');
    } else if (kind === 'tip') {
      addPath('M9 18h6M10 21h4');
      addPath('M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.4 1.5 2.4h4.6c.2-1 .8-1.8 1.5-2.4A6 6 0 0 0 12 3z');
    } else if (kind === 'note') {
      addPath('M12 17v5');
      addPath('M7 4h10l-1.5 5 2.5 3.5H6L8.5 9 7 4z');
    } else if (kind === 'source') {
      addPath('M6 4h8l4 4v12H6V4z');
      addPath('M14 4v4h4M9 13h6M9 16.5h4');
    } else {
      addPath('M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6l7-3z');
      addPath('M9 12.2l2.1 2.1 4-4.2');
    }
    return svg;
  }

  KF.define('alert-banner', {
    variants: ['banner', 'pill', 'card'],
    defaults: { dur: 2.2, variant: 'banner' },

    doc: [
      '适用：在真人画面或 B-roll 上轻量叠加「避坑提醒」「实操技巧」「关键前提」「数据来源」或「结论验证」提示条，约 2.2s。',
      '不适用：大段正文阐释、多条要点列表（改用 beat-stack / checklist-pop）。',
      'props：title 必填提示主文案；kind 可选 warn | tip | note | source | check（默认 tip）；badge 可选自定义语义标签（缺省取 kind 默认中文名）；detail 可选补充说明（留空隐藏）。',
      '默认 dur：2.2。variants：banner（默认横向提醒条）/ pill（紧凑胶囊浮条）/ card（窄侧栏纵向提醒卡）。',
      '节奏：容器滑入 → 左侧强调竖条展开 + 语义图标弹性弹出 → 标题遮罩升起并伴随轻扫光 → 可选补充说明浮入。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.2,
      variant: 'banner',
      props: {
        kind: 'warn',
        badge: '避坑提醒',
        title: '不要把复杂表格塞进全屏人像顶部',
        detail: '超过 3 项的横评请切到左人右图或画中画主舞台。'
      }
    },

    demoAlt: {
      at: 0.45,
      dur: 2.0,
      variant: 'pill',
      props: {
        kind: 'source',
        badge: '数据来源',
        title: '2026 短视频创作者效率白皮书 · 抽样 N=1,200'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kind = optionalText(props.kind, 'kind') || 'tip';
      if (!Object.prototype.hasOwnProperty.call(KIND_DEFAULTS, kind)) {
        fail('props.kind 仅支持 warn / tip / note / source / check，收到 ' + kind);
      }
      var badge = optionalText(props.badge, 'badge') || KIND_DEFAULTS[kind];
      var title = requiredText(props.title, 'title');
      var detail = optionalText(props.detail, 'detail');

      var frame = el('div', 'frame');
      var box = el('div', 'box');

      var bar = el('span', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      box.appendChild(bar);

      var sheen = el('span', 'sheen');
      sheen.setAttribute('aria-hidden', 'true');
      box.appendChild(sheen);

      var icon = el('span', 'icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.appendChild(createIconSvg(kind));
      box.appendChild(icon);

      var copy = el('div', 'copy');
      var badgeEl = el('span', 'badge', badge);
      copy.appendChild(badgeEl);

      var titleClip = el('div', 'title-clip');
      var titleEl = el('h3', 'title', title);
      titleClip.appendChild(titleEl);
      copy.appendChild(titleClip);

      var detailEl = null;
      if (detail) {
        detailEl = el('p', 'detail', detail);
        copy.appendChild(detailEl);
      }
      box.appendChild(copy);

      frame.appendChild(box);
      ctx.root.appendChild(frame);

      return {
        box: box,
        bar: bar,
        sheen: sheen,
        icon: icon,
        badgeEl: badgeEl,
        titleEl: titleEl,
        detailEl: detailEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.box,
        { opacity: 0, xPercent: -6, scale: 0.96 },
        { opacity: 1, xPercent: 0, scale: 1, duration: d(0.2), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.bar,
        { scaleY: 0 },
        { scaleY: 1, duration: d(0.24), ease: 'expo.out' },
        t(0.06)
      );

      tl.fromTo(
        n.icon,
        { opacity: 0, scale: 0.5, rotation: -14 },
        { opacity: 1, scale: 1, rotation: 0, duration: d(0.24), ease: 'back.out(1.65)' },
        t(0.1)
      );

      tl.fromTo(
        n.badgeEl,
        { opacity: 0, xPercent: -12 },
        { opacity: 1, xPercent: 0, duration: d(0.18), ease: 'power2.out' },
        t(0.16)
      );

      tl.fromTo(
        n.titleEl,
        { yPercent: 110 },
        { yPercent: 0, duration: d(0.24), ease: 'expo.out' },
        t(0.2)
      );

      if (n.detailEl) {
        tl.fromTo(
          n.detailEl,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: d(0.2), ease: 'power2.out' },
          t(0.36)
        );
      }

      tl.fromTo(
        n.sheen,
        { opacity: 0, xPercent: 0 },
        { opacity: 0.85, xPercent: 165, duration: d(0.14), ease: 'power1.out' },
        t(0.46)
      );
      tl.to(
        n.sheen,
        { opacity: 0, xPercent: 420, duration: d(0.26), ease: 'power2.out' },
        t(0.6)
      );
    }
  });
})();
