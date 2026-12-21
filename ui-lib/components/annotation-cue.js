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
    if (variant === 'circle') {
      svg.setAttribute('viewBox', '0 0 320 140');
      svg.setAttribute('preserveAspectRatio', 'none');
      paths.push(createPath('M 34 32 C 95 6, 238 6, 290 36 C 322 58, 314 106, 266 122 C 198 140, 86 138, 32 110 C 4 92, 6 44, 52 24', false));
    } else if (variant === 'underline') {
      svg.setAttribute('viewBox', '0 0 300 44');
      paths.push(createPath('M 10 18 Q 145 8 290 16', false));
      paths.push(createPath('M 28 32 Q 160 25 274 30', true));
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
    return { svg: svg, paths: paths };
  }

  KF.define('annotation-cue', {
    variants: ['circle', 'arrow', 'underline'],
    defaults: { dur: 2.0, variant: 'circle' },

    doc: [
      '适用：在录屏、B-roll、报表或人像侧边叠加纯矢量手绘圈选、指向箭头或手绘下划线，瞬间抓住观众视线，约 2.0s。',
      '不适用：承载多行说明文字或结构化列表（改用 alert-banner / bullet-list）。',
      'props：label 可选核心短词（建议 ≤10 字）；sub 可选角标短注；direction 仅在 arrow 变体生效，可选 right | left | up | down（默认 right）。',
      '默认 dur：2.0。variants：circle（默认手绘圈选）/ arrow（手绘指向箭头）/ underline（手绘双下划线）。',
      '节奏：短词浮入 → 手绘矢量笔触从 0%→100% 流畅勾勒 → 副注轻弹出并微弹性收尾。'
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
      } else if (variant === 'underline') {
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
        paths: stroke.paths,
        labelEl: labelEl,
        subEl: subEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };

      if (refs.labelEl) {
        tl.fromTo(
          refs.labelEl,
          { opacity: 0, y: 12, scale: 0.92 },
          { opacity: 1, y: 0, scale: 1, duration: d(0.24), ease: 'back.out(1.6)' },
          at
        );
      }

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
