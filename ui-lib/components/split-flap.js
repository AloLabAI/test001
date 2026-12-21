/*
  kf-split-flap：机场翻牌式逐位数字（单轮）。
  节拍沿用参考母版的秒数比例：0.4s 起翻 → 1.2s 齐翻（每 0.1s 换一位、上半片下扣）
  → 每位 0.233s 依次停住并上跳 0.35s → 全停 0.3s 后弹出提示胶囊。
  整段节拍等比映射到外部传入的 dur；只向外部 tl 写一个时钟补间，其余全部由 onUpdate 写成。
  不使用计时器、逐帧循环、随机数或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF split-flap] 请先加载 kf.js');
  }

  var FLIP_START = 0.4;
  var FLIP_FOR = 1.2;
  var STEP = 0.1;
  var GAP = 0.233;
  var JUMP_FOR = 0.35;
  var POP_DELAY = 0.3;
  var POP_FOR = 0.65;
  var MAX_DIGITS = 7;

  function fail(message) {
    throw new Error('[KF split-flap] ' + message);
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // 与参考母版同一条弹簧（阻尼 12 / 刚度 200 / 质量 1），用来做提示胶囊的过冲弹出。
  function spring(s, damping, stiffness, mass) {
    if (s <= 0) {
      return 0;
    }
    var w0 = Math.sqrt(stiffness / mass);
    var z = damping / (2 * Math.sqrt(stiffness * mass));
    if (z >= 1) {
      return 1 - Math.exp(-w0 * s) * (1 + w0 * s);
    }
    var wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * s) * (Math.cos(wd * s) + ((z * w0) / wd) * Math.sin(wd * s));
  }

  function buildIcon() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('class', 'kf-split-flap-source-icon-svg');
    svg.setAttribute('aria-hidden', 'true');
    var parts = [
      ['rect', { x: '5', y: '9', width: '38', height: '30', rx: '5' }],
      ['circle', { cx: '17', cy: '20', r: '3.6' }],
      ['path', { d: 'M7 35 L19 25 L27 31 L33 26 L41 33' }]
    ];
    parts.forEach(function (part) {
      var node = document.createElementNS(ns, part[0]);
      Object.keys(part[1]).forEach(function (key) {
        node.setAttribute(key, part[1][key]);
      });
      svg.appendChild(node);
    });
    return svg;
  }

  KF.define('split-flap', {
    variants: ['default'],
    defaults: { dur: 3, variant: 'default' },

    doc: [
      '适用：口播逐位亮出一个关键数字并强调锁定 / 已定（预约数、名额、编号、金额、达成数）；约 3s 窗口与一句短标签。',
      '不适用：多值对比、退场与停留。',
      'props：value 必填字符串，1–7 位数字，可带 , / . / % 等非数字字符（静态显示）；label 可选指标名称；sourceTitle / sourceDesc 可选左上来源小卡，两者都留空即隐藏；stopText 可选全停后胶囊文案，留空按位数显示「啪 · 啪 · …」。',
      '默认 dur：3（对齐原板 4 位 1:1 节奏用 3.249）。',
      '节奏：机场翻牌逐位滚动（每 0.1s 换数、上半片下扣）→ 从左到右依次停住描强调色并上跳 → 全停后下方胶囊弹簧弹出；整轮等比映射到 dur，按原板节奏时 at: 0 且 dur = 2.55 + (位数 - 1) × 0.233；无图片，来源卡用内联图标占位。'
    ].join('\n'),
    demo: {
      at: 0,
      dur: 3.249,
      variant: 'default',
      props: {
        value: '8,500',
        label: '已报名人数',
        sourceTitle: '现场登记',
        sourceDesc: '工作人员现场登记',
        stopText: '名额已满'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      if (typeof props.value !== 'string' || props.value.trim() === '') {
        fail('props.value 必填，且必须是非空字符串');
      }
      var value = props.value.trim();
      var chars = value.split('');
      var digitCount = 0;
      chars.forEach(function (ch) {
        if (/\d/.test(ch)) {
          digitCount += 1;
        }
      });
      if (digitCount < 1) {
        fail('props.value 至少要包含 1 位数字');
      }
      if (digitCount > MAX_DIGITS) {
        fail('props.value 最多 ' + MAX_DIGITS + ' 位数字，收到 ' + digitCount + ' 位');
      }

      var label = optionalText(props.label, 'label', '');
      var sourceTitle = optionalText(props.sourceTitle, 'sourceTitle', '');
      var sourceDesc = optionalText(props.sourceDesc, 'sourceDesc', '');
      var stopText = optionalText(props.stopText, 'stopText', '');

      var frame = el('div', 'frame');

      var source = el('div', 'source');
      var sourceIcon = el('span', 'source-icon');
      sourceIcon.appendChild(buildIcon());
      source.appendChild(sourceIcon);
      var sourceText = el('span', 'source-text');
      var sourceTitleEl = el('span', 'source-title', sourceTitle);
      sourceTitleEl.hidden = sourceTitle === '';
      var sourceDescEl = el('span', 'source-desc', sourceDesc);
      sourceDescEl.hidden = sourceDesc === '';
      sourceText.appendChild(sourceTitleEl);
      sourceText.appendChild(sourceDescEl);
      source.appendChild(sourceText);
      source.hidden = sourceTitle === '' && sourceDesc === '';
      frame.appendChild(source);

      var labelEl = el('div', 'label', label);
      labelEl.hidden = label === '';
      frame.appendChild(labelEl);

      var row = el('div', 'row');
      row.setAttribute('data-count', String(digitCount));
      var tiles = [];
      var digitIndex = 0;
      chars.forEach(function (ch) {
        if (!/\d/.test(ch)) {
          row.appendChild(el('span', 'sep', ch));
          return;
        }
        var tile = el('div', 'tile');
        tile.setAttribute('aria-hidden', 'true');
        var digit = el('div', 'digit', '0');
        var top = el('div', 'top');
        var topDigit = el('div', 'top-digit', '0');
        top.appendChild(topDigit);
        var seam = el('span', 'seam');
        var ring = el('span', 'ring');
        tile.appendChild(digit);
        tile.appendChild(top);
        tile.appendChild(seam);
        tile.appendChild(ring);
        row.appendChild(tile);
        tiles.push({
          el: tile,
          digit: digit,
          top: top,
          topDigit: topDigit,
          final: ch,
          index: digitIndex,
          stopped: false,
          flat: true
        });
        digitIndex += 1;
      });
      frame.appendChild(row);

      var tagWrap = el('div', 'tag-wrap');
      var tagText = stopText;
      if (tagText === '') {
        var pows = [];
        for (var i = 0; i < digitCount; i += 1) {
          pows.push('啪');
        }
        tagText = pows.join(' · ');
      }
      var tag = el('div', 'tag', tagText);
      tagWrap.appendChild(tag);
      frame.appendChild(tagWrap);

      ctx.root.appendChild(frame);

      return {
        tiles: tiles,
        digitCount: digitCount,
        tag: tag
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var allStop = FLIP_START + FLIP_FOR + (n.digitCount - 1) * GAP;
      var popAt = allStop + POP_DELAY;
      var round = popAt + POP_FOR;

      var clock = { u: 0 };

      function update() {
        var u = clock.u;
        var k;

        for (k = 0; k < n.tiles.length; k += 1) {
          var tile = n.tiles[k];
          var stopAt = FLIP_START + FLIP_FOR + tile.index * GAP;
          var stopped = u >= stopAt;
          var dig;
          if (stopped) {
            dig = tile.final;
          } else if (u < FLIP_START) {
            dig = '0';
          } else {
            dig = String((Math.floor(u / STEP) * 7 + tile.index * 3) % 10);
          }
          if (tile.digit.textContent !== dig) {
            tile.digit.textContent = dig;
            tile.topDigit.textContent = dig;
          }

          if (!stopped && u >= FLIP_START) {
            var frac = (u / STEP) % 1;
            tile.top.style.transform = 'rotateX(' + ((1 - frac) * 70).toFixed(2) + 'deg)';
            tile.top.style.filter = 'brightness(' + lerp(0.82, 1, frac).toFixed(3) + ')';
            tile.flat = false;
          } else if (!tile.flat) {
            tile.top.style.transform = 'none';
            tile.top.style.filter = 'none';
            tile.flat = true;
          }

          var lift = 0;
          if (stopped) {
            var s = u - stopAt;
            if (s < JUMP_FOR) {
              lift = Math.sin((s / JUMP_FOR) * Math.PI);
            }
          }
          var transform = lift > 0
            ? 'translateY(calc(' + (-lift).toFixed(4) + ' * var(--kf-split-flap-jump)))'
            : 'none';
          if (tile.el.style.transform !== transform) {
            tile.el.style.transform = transform;
          }
          if (tile.stopped !== stopped) {
            tile.stopped = stopped;
            tile.el.classList.toggle('kf-split-flap-stopped', stopped);
          }
        }

        var ps = u - popAt;
        var opacity = 0;
        var scale = 0.6;
        if (ps > 0) {
          var p = spring(ps, 12, 200, 1);
          opacity = clamp01(p * 2);
          scale = lerp(0.6, 1, p);
        }
        n.tag.style.opacity = opacity.toFixed(3);
        n.tag.style.transform = 'scale(' + scale.toFixed(4) + ')';
      }

      tl.fromTo(
        clock,
        { u: 0 },
        {
          u: round,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            update();
          }
        },
        at
      );

      update();
    }
  });
})();
