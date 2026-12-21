/*
  kf-icon-pop：极简矢量图标弹性弹出（10 种内置纯线条语义图标 + 强记忆短词 + 扩散光环）。
  适合全屏人像肩侧叠层或画中画轻点缀，零外部图标库、零 emoji 字体依赖。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF icon-pop] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var ICON_PATHS = {
    clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3.5 2'],
    money: ['M12 2.5v19', 'M16.5 6.8c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.8 4.5 3.3 4.5 1.5 4.5 3.4-2 3.2-4.5 3.2-4.5-1.3-4.5-3'],
    warn: ['M12 3.5L21 19.5H3L12 3.5z', 'M12 9.8v4.5M12 17.2h.01'],
    like: ['M7 10v10H4V10h3z', 'M7 10l4.2-6.5a1.8 1.8 0 0 1 3 1.4L13.5 10h5.2a2 2 0 0 1 1.9 2.5l-1.4 5.5A2.2 2.2 0 0 1 17 20H7'],
    check: ['M4.5 12.5l5 5L19.5 6.5'],
    cross: ['M6 6l12 12M18 6L6 18'],
    rocket: ['M14.5 4.5c3-.5 5 1.5 4.5 4.5-.8 3.5-3.5 6.2-7 7L8 12c.8-3.5 3.5-6.2 6.5-7.5z', 'M8 12l-3.5 1.5L6 18l4.5-1.5', 'M13.5 9.5a1 1 0 1 0 0 .01'],
    bulb: ['M9 18h6M10 21h4', 'M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.4 1.5 2.4h4.6c.2-1 .8-1.8 1.5-2.4A6 6 0 0 0 12 3z'],
    fire: ['M12 2.5c2.2 3 5.5 5.4 5.5 10a5.5 5.5 0 1 1-11 0c0-2.1.8-4 2-5.4.3 1.4 1.1 2.2 2 2.4-.5-2.5.1-5 1.5-7z'],
    target: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z', 'M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z']
  };

  function fail(message) {
    throw new Error('[KF icon-pop] ' + message);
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

  function createIconSvg(iconName) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-icon-pop-svg');
    var list = ICON_PATHS[iconName];
    for (var i = 0; i < list.length; i += 1) {
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', list[i]);
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2.2');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(p);
    }
    return svg;
  }

  KF.define('icon-pop', {
    variants: ['badge', 'minimal', 'card'],
    defaults: { dur: 2.0, variant: 'badge' },

    doc: [
      '适用：口播提到时间、成本、警告、点赞、灵感、目标等具象意象时，在肩侧弹出极简矢量图标 + 2~6 字短词强化瞬时记忆，约 2.0s。',
      '不适用：长句解释或完整提示条（改用 alert-banner）。',
      'props：icon 必填，支持 clock | money | warn | like | check | cross | rocket | bulb | fire | target；label 必填核心短词；sub 可选副标。',
      '默认 dur：2.0。variants：badge（默认胶囊徽章）/ minimal（纯图标+无底板短词）/ card（纵向居中图标卡）。',
      '节奏：容器弹簧弹出 → 图标缩放定格并扩散一圈脉冲光环 → 短词与副标干脆滑入。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.0,
      variant: 'badge',
      props: {
        icon: 'bulb',
        label: '关键洞察',
        sub: '省下 80% 返工时间'
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 1.8,
      variant: 'card',
      props: {
        icon: 'clock',
        label: '3 秒定生死',
        sub: 'HOOK WINDOW'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var icon = requiredText(props.icon, 'icon');
      if (!Object.prototype.hasOwnProperty.call(ICON_PATHS, icon)) {
        fail('props.icon 不支持 "' + icon + '"，可选：' + Object.keys(ICON_PATHS).join(' / '));
      }
      var label = requiredText(props.label, 'label');
      var sub = optionalText(props.sub, 'sub');

      var frame = el('div', 'frame');
      var shell = el('div', 'shell');

      var iconWrap = el('div', 'icon-wrap');
      var ring = el('span', 'ring');
      ring.setAttribute('aria-hidden', 'true');
      iconWrap.appendChild(ring);
      iconWrap.appendChild(createIconSvg(icon));
      shell.appendChild(iconWrap);

      var copy = el('div', 'copy');
      var labelEl = el('span', 'label', label);
      copy.appendChild(labelEl);

      var subEl = null;
      if (sub) {
        subEl = el('span', 'sub', sub);
        copy.appendChild(subEl);
      }
      shell.appendChild(copy);

      frame.appendChild(shell);
      ctx.root.appendChild(frame);

      return {
        shell: shell,
        iconWrap: iconWrap,
        ring: ring,
        labelEl: labelEl,
        subEl: subEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };

      tl.fromTo(
        refs.shell,
        { opacity: 0, scale: 0.78, y: 18 },
        { opacity: 1, scale: 1, y: 0, duration: d(0.28), ease: 'back.out(1.9)' },
        at
      );

      tl.fromTo(
        refs.iconWrap,
        { scale: 0.65, rotation: -14 },
        { scale: 1, rotation: 0, duration: d(0.3), ease: 'back.out(2.1)' },
        t(0.05)
      );

      tl.fromTo(
        refs.ring,
        { opacity: 0.85, scale: 0.85 },
        { opacity: 0, scale: 1.48, duration: d(0.42), ease: 'power2.out' },
        t(0.14)
      );

      tl.fromTo(
        refs.labelEl,
        { opacity: 0, x: -10 },
        { opacity: 1, x: 0, duration: d(0.22), ease: 'power3.out' },
        t(0.16)
      );

      if (refs.subEl) {
        tl.fromTo(
          refs.subEl,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.2), ease: 'power2.out' },
          t(0.28)
        );
      }
    }
  });
})();
