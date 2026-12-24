/*
  kf-annotation-cue：手绘动态视线引导（圈选 circle / 指向箭头 arrow / 手绘下划线 underline）。
  纯矢量路径通过 pathLength="100" + 时钟代理精确绘制，零硬编码色值，兼容 MIT KFTimeline seek。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF annotation-cue] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var VALID_DIRS = { right: true, left: true, up: true, down: true };

  function fail(message) {
    throw new Error('[KF annotation-cue] ' + message);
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

  function createPath(d, secondary) {
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('pathLength', '100');
    path.setAttribute('stroke-dasharray', '100');
    path.setAttribute('stroke-dashoffset', '100');
    path.setAttribute('class', 'kf-annotation-cue-path' + (secondary ? ' is-secondary' : ''));
    return path;
  }

  function buildStrokeSvg(variant, direction) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-annotation-cue-svg');

    var paths = [];
    var extra = { inkPath: null, dot: null, ripple: null };
    if (variant === 'circle') {
      svg.setAttribute('viewBox', '0 0 320 140');
      svg.setAttribute('preserveAspectRatio', 'none');
      paths.push(createPath('M 34 32 C 95 6, 238 6, 290 36 C 322 58, 314 106, 266 122 C 198 140, 86 138, 32 110 C 4 92, 6 44, 52 24', false));
    } else if (variant === 'underline') {
      svg.setAttribute('viewBox', '0 0 300 44');
      paths.push(createPath('M 10 18 Q 145 8 290 16', false));
      paths.push(createPath('M 28 32 Q 160 25 274 30', true));
    } else if (variant === 'ink-underline') {
      svg.setAttribute('viewBox', '0 0 300 32');
      var ink = document.createElementNS(SVG_NS, 'path');
      // Variable-width tapered brush ribbon: thick press at start, sharp tapered tail at end
      ink.setAttribute('d', 'M 8 19 C 78 9, 198 9, 292 15 C 228 19, 108 24, 14 27 C 7 27, 5 22, 8 19 Z');
      ink.setAttribute('class', 'kf-annotation-cue-ink');
      svg.appendChild(ink);
      extra.inkPath = ink;
    } else if (variant === 'callout') {
      svg.setAttribute('viewBox', '0 0 320 100');
      var isLeft = direction === 'left';
      var cx = isLeft ? 286 : 34;
      var cy = 78;
      var ripple = document.createElementNS(SVG_NS, 'circle');
      ripple.setAttribute('cx', String(cx));
      ripple.setAttribute('cy', String(cy));
      ripple.setAttribute('r', '7');
      ripple.setAttribute('class', 'kf-annotation-cue-ripple');
      svg.appendChild(ripple);
      extra.ripple = ripple;

      var leader = createPath(isLeft ? 'M 286 78 L 236 28 L 48 28' : 'M 34 78 L 84 28 L 272 28', false);
      leader.setAttribute('class', 'kf-annotation-cue-leader');
      paths.push(leader);

      var dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', '7');
      dot.setAttribute('class', 'kf-annotation-cue-dot');
      svg.appendChild(dot);
      extra.dot = dot;
    } else {
      // arrow
      svg.setAttribute('viewBox', '0 0 220 90');
      var shaft = 'M 18 64 Q 98 20 194 42';
      var head = 'M 172 24 L 198 42 L 170 60';
      if (direction === 'left') {
        shaft = 'M 202 64 Q 122 20 26 42';
        head = 'M 48 24 L 22 42 L 50 60';
      } else if (direction === 'up') {
        svg.setAttribute('viewBox', '0 0 120 140');
        shaft = 'M 42 126 Q 74 72 60 18';
        head = 'M 40 38 L 60 14 L 82 38';
      } else if (direction === 'down') {
        svg.setAttribute('viewBox', '0 0 120 140');
        shaft = 'M 42 14 Q 74 68 60 122';
        head = 'M 40 102 L 60 126 L 82 102';
      }
      paths.push(createPath(shaft, false));
      paths.push(createPath(head, false));
    }

    for (var i = 0; i < paths.length; i += 1) {
      svg.appendChild(paths[i]);
    }
    return { svg: svg, paths: paths, extra: extra };
  }

  KF.define('annotation-cue', {
    variants: ['circle', 'arrow', 'underline', 'callout', 'ink-underline'],
    defaults: { dur: 2.0, variant: 'circle' },

    doc: [
      '适用：在录屏、B-roll、报表或人像侧边叠加纯矢量动态视线引导（手绘圈选、指向箭头、双下划线、工程折线引出标或可变笔锋墨迹下划线），约 2.0s。',
      '不适用：承载多行说明文字或结构化列表（改用 alert-banner / num-list）。',
      '何时选哪个变体：',
      '  - circle（默认）：手绘歪椭圆圈选重点短语，适合通用强调与口语提示；',
      '  - arrow：手绘弯箭头指向画面某侧（配 direction: right|left|up|down）；',
      '  - underline：等宽双线手绘下划线；',
      '  - callout：精密工程/产品拆解引出线（圆点涟漪 → 45° 折线生长 → 端点标签揭示），适合硬件参数、界面部件或结构标注；',
      '  - ink-underline：起笔压满、收笔提细的可变笔锋墨迹缎带下划线，极契合暖手账/杂志叙事美学。',
      'props：label 可选核心短词（建议 ≤10 字）；sub 可选角标短注；direction 仅在 arrow / callout 生效（right | left | up | down）。',
      '默认 dur：2.0。节奏：引导笔触或折线确定性绘出 → 核心短词与角标短注顺势锁定。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.0,
      variant: 'circle',
      props: {
        label: '注意这个转折点',
        sub: 'KEY SIGNAL'
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 1.8,
      variant: 'arrow',
      props: {
        label: '核心看这里',
        direction: 'right'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var variant = ctx.variant || 'circle';
      var label = optionalText(props.label, 'label');
      var sub = optionalText(props.sub, 'sub');
      var direction = optionalText(props.direction, 'direction') || 'right';
      if (!VALID_DIRS[direction]) {
        fail('props.direction 仅支持 right / left / up / down，收到 ' + direction);
      }

      var frame = el('div', 'frame');
      var stage = el('div', 'stage');
      var box = el('div', 'box');

      var stroke = buildStrokeSvg(variant, direction);
      var labelEl = null;
      var subEl = null;

      if (variant === 'circle') {
        box.appendChild(stroke.svg);
        if (label) {
          labelEl = el('p', 'label', label);
          box.appendChild(labelEl);
        }
        if (sub) {
          subEl = el('p', 'sub', sub);
          box.appendChild(subEl);
        }
      } else if (variant === 'underline' || variant === 'ink-underline') {
        if (label) {
          labelEl = el('p', 'label', label);
          box.appendChild(labelEl);
        }
        box.appendChild(stroke.svg);
        if (sub) {
          subEl = el('p', 'sub', sub);
          box.appendChild(subEl);
        }
      } else {
        if (label) {
          labelEl = el('p', 'label', label);
          box.appendChild(labelEl);
        }
        box.appendChild(stroke.svg);
        if (sub) {
          subEl = el('p', 'sub', sub);
          box.appendChild(subEl);
        }
      }

      stage.appendChild(box);
      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        variant: variant,
        svg: stroke.svg,
        paths: stroke.paths,
        extra: stroke.extra,
        labelEl: labelEl,
        subEl: subEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };

      if (refs.variant === 'callout') {
        var cClock = { u: 0 };
        var renderCallout = function () {
          var u = cClock.u < 0 ? 0 : cClock.u > 1 ? 1 : cClock.u;
          var dotP = Math.min(1, u / 0.16);
          if (refs.extra.dot) {
            refs.extra.dot.setAttribute('r', (7 * (1 - Math.pow(1 - dotP, 3))).toFixed(2));
          }
          if (refs.extra.ripple) {
            var ripP = Math.max(0, Math.min(1, (u - 0.04) / 0.34));
            refs.extra.ripple.setAttribute('r', (7 + 18 * (1 - Math.pow(1 - ripP, 3))).toFixed(2));
            refs.extra.ripple.style.opacity = ripP > 0 && ripP < 1 ? ((1 - ripP) * 0.85).toFixed(3) : '0';
          }
          if (refs.paths[0]) {
            var lineP = Math.max(0, Math.min(1, (u - 0.16) / 0.38));
            var lineE = 1 - Math.pow(1 - lineP, 3);
            refs.paths[0].setAttribute('stroke-dashoffset', (100 * (1 - lineE)).toFixed(2));
          }
          if (refs.labelEl) {
            var lblP = Math.max(0, Math.min(1, (u - 0.50) / 0.24));
            var lblE = 1 - Math.pow(1 - lblP, 3);
            refs.labelEl.style.opacity = lblE.toFixed(3);
            refs.labelEl.style.transform = 'translateX(' + ((1 - lblE) * -14).toFixed(2) + 'px)';
          }
          if (refs.subEl) {
            var subP = Math.max(0, Math.min(1, (u - 0.64) / 0.22));
            refs.subEl.style.opacity = subP.toFixed(3);
            refs.subEl.style.transform = 'translateY(' + ((1 - subP) * 8).toFixed(2) + 'px)';
          }
        };
        renderCallout();
        tl.fromTo(cClock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: renderCallout }, at);
        return;
      }

      if (refs.labelEl) {
        tl.fromTo(
          refs.labelEl,
          { opacity: 0, y: 12, scale: 0.92 },
          { opacity: 1, y: 0, scale: 1, duration: d(0.24), ease: 'back.out(1.6)' },
          at
        );
      }

      if (refs.variant === 'ink-underline' && refs.extra && refs.extra.inkPath) {
        var inkClock = { p: 0 };
        var renderInk = function () {
          var p = inkClock.p < 0 ? 0 : inkClock.p > 1 ? 1 : inkClock.p;
          var e = 1 - Math.pow(1 - p, 3);
          refs.svg.style.clipPath = 'inset(0 ' + ((1 - e) * 100).toFixed(2) + '% 0 0)';
        };
        renderInk();
        tl.fromTo(inkClock, { p: 0 }, { p: 1, duration: d(0.46), ease: 'none', onUpdate: renderInk }, t(0.16));
      } else {
        var pCount = refs.paths.length;
        for (var i = 0; i < pCount; i += 1) {
          (function (idx) {
            var pathEl = refs.paths[idx];
            var start = t(0.14 + idx * 0.24);
            var drawDur = Math.min(d(0.42), Math.max(0.08, at + dur - start));
            var clock = { p: 0 };
            tl.fromTo(
              clock,
              { p: 0 },
              {
                p: 1,
                duration: drawDur,
                ease: 'power2.out',
                onUpdate: function () {
                  pathEl.setAttribute('stroke-dashoffset', String(100 * (1 - clock.p)));
                }
              },
              start
            );
          })(i);
        }
      }

      if (refs.subEl) {
        tl.fromTo(
          refs.subEl,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.22), ease: 'power2.out' },
          t(0.48)
        );
      }
    }
  });
})();
