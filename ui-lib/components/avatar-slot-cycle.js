/*
  kf-avatar-slot-cycle：句中四角对焦框角色轮换卡（card / inline / transparent）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) ui-entrance/avatar-bracket-carousel。
  核心机制：句子两侧文字钉死不动，中央四角对焦框锁定开场收拢，内置 12 种极简单线角色矢量图标（或字符徽标）在框内垂直物理弹簧轮换（含速度拉伸、距离缩淡微糊、切换瞬时 7% 对焦框呼吸与底部角色胶囊同步滚换）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF avatar-slot-cycle] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF avatar-slot-cycle] ' + msg);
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

  function seg(u, a, b, easeFn) {
    if (b <= a) return u >= a ? 1 : 0;
    var p = clamp01((u - a) / (b - a));
    return easeFn ? easeFn(p) : p;
  }

  // 解析阻尼弹簧（用于竖向轮换步进，带轻盈过冲）
  function spring01(elapsedSec, settleSec, damping, stiffness, mass) {
    if (elapsedSec <= 0) return 0;
    if (elapsedSec >= settleSec) return 1;
    var w0 = Math.sqrt(stiffness / mass);
    var zeta = damping / (2 * Math.sqrt(stiffness * mass));
    var val;
    if (zeta < 0.9999) {
      var sq = Math.sqrt(1 - zeta * zeta);
      var wd = w0 * sq;
      val = 1 - Math.exp(-zeta * w0 * elapsedSec) * (Math.cos(wd * elapsedSec) + (zeta / sq) * Math.sin(wd * elapsedSec));
    } else {
      val = 1 - Math.exp(-w0 * elapsedSec) * (1 + w0 * elapsedSec);
    }
    if (elapsedSec > settleSec * 0.85) {
      var tail = clamp01((elapsedSec - settleSec * 0.85) / (settleSec * 0.15));
      val = lerp(val, 1, tail * tail * (3 - 2 * tail));
    }
    return val;
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  // 12 种纯矢量单线角色图标（24x24 viewBox，currentColor 描边）
  var ROLE_ICONS = {
    director: [
      { tag: 'path', d: 'M4.5 10h15v8.3c0 .7-.5 1.2-1.2 1.2H5.7c-.7 0-1.2-.5-1.2-1.2Z' },
      { tag: 'path', d: 'M4.3 10 3.8 7.3c-.1-.6.3-1.2.9-1.3l12.6-2.3c.6-.1 1.2.3 1.3.9l.4 2.2Z' },
      { tag: 'path', d: 'M8.4 5.2l2 3.3M12.8 4.4l2 3.3' }
    ],
    editor: [
      { tag: 'circle', cx: '6.6', cy: '6.8', r: '2.5' },
      { tag: 'circle', cx: '6.6', cy: '17.2', r: '2.5' },
      { tag: 'path', d: 'M8.7 8.3 19.5 17.6M8.7 15.7 19.5 6.4' }
    ],
    animator: [
      { tag: 'path', d: 'M4.5 18.5C10 18.5 9.5 5.5 19.5 5.5' },
      { tag: 'circle', cx: '4.5', cy: '18.5', r: '2' },
      { tag: 'circle', cx: '19.5', cy: '5.5', r: '2' }
    ],
    audio: [
      { tag: 'path', d: 'M4.5 12h.01M8 9.2v5.6M11.2 5.8v12.4M14.4 8.4v7.2M17.6 10.4v3.2M20 12h.01' }
    ],
    writer: [
      { tag: 'path', d: 'M12 20h9' },
      { tag: 'path', d: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' }
    ],
    coder: [
      { tag: 'path', d: 'M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12' }
    ],
    analyst: [
      { tag: 'path', d: 'M4 19h16M7 15v-4M12 15V7M17 15v-6' }
    ],
    designer: [
      { tag: 'circle', cx: '12', cy: '12', r: '7.5' },
      { tag: 'path', d: 'M12 4.5v15M4.5 12h15' }
    ],
    shield: [
      { tag: 'path', d: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z' },
      { tag: 'path', d: 'M9 12l2 2 4-4' }
    ],
    spark: [
      { tag: 'path', d: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z' }
    ],
    bot: [
      { tag: 'rect', x: '4', y: '8', width: '16', height: '11', rx: '3' },
      { tag: 'path', d: 'M12 4v4M9 13h.01M15 13h.01M9.5 16h5' }
    ],
    globe: [
      { tag: 'circle', cx: '12', cy: '12', r: '8.5' },
      { tag: 'path', d: 'M3.5 12h17M12 3.5c2.6 2.5 2.6 14.5 0 17M12 3.5c-2.6 2.5-2.6 14.5 0 17' }
    ]
  };

  var DEFAULT_ICON_CYCLE = ['director', 'editor', 'animator', 'audio', 'writer', 'coder'];

  function buildRoleSvg(iconName) {
    var shapes = ROLE_ICONS[iconName] || ROLE_ICONS.spark;
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'kf-avatar-slot-cycle-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.85');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    for (var i = 0; i < shapes.length; i += 1) {
      var s = shapes[i];
      var node = document.createElementNS(SVG_NS, s.tag);
      var keys = Object.keys(s);
      for (var k = 0; k < keys.length; k += 1) {
        if (keys[k] !== 'tag') node.setAttribute(keys[k], s[keys[k]]);
      }
      svg.appendChild(node);
    }
    return svg;
  }

  function normalizeItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) {
      fail('props.items 必填，且必须包含 2–6 个角色/身份项');
    }
    return raw.map(function (it, idx) {
      if (typeof it === 'string') {
        return {
          label: requiredText(it, 'items[' + idx + ']'),
          sub: '',
          icon: DEFAULT_ICON_CYCLE[idx % DEFAULT_ICON_CYCLE.length],
          monogram: ''
        };
      }
      if (!it || typeof it !== 'object') {
        fail('props.items[' + idx + '] 必须是字符串或对象');
      }
      var icon = optionalText(it.icon, 'items[' + idx + '].icon', DEFAULT_ICON_CYCLE[idx % DEFAULT_ICON_CYCLE.length]);
      if (!ROLE_ICONS[icon]) icon = 'spark';
      return {
        label: requiredText(it.label, 'items[' + idx + '].label'),
        sub: optionalText(it.sub, 'items[' + idx + '].sub', ''),
        icon: icon,
        monogram: optionalText(it.monogram, 'items[' + idx + '].monogram', '')
      };
    });
  }

  function normalizeSwitchTimes(rawCues, count, dur) {
    var switches = count - 1;
    var out = [];
    if (Array.isArray(rawCues) && rawCues.length >= switches) {
      for (var i = 0; i < switches; i += 1) {
        var v = Number(rawCues[i]);
        if (!isFinite(v)) fail('props.cues[' + i + '] 必须是有限数字（秒）');
        out.push(Math.min(0.84, Math.max(0.14, v / dur)));
      }
      return out;
    }
    // 默认均分于 [0.22, 0.76] 区间，保证首项与末项均有充足停留
    var span = switches === 1 ? 0 : 0.52 / switches;
    for (var j = 0; j < switches; j += 1) {
      out.push(switches === 1 ? 0.36 : 0.22 + j * span);
    }
    return out;
  }

  var BRACKET_CORNERS = [
    { d: 'M4,26 L4,4 L26,4', dx: -1, dy: -1 },
    { d: 'M66,4 L88,4 L88,26', dx: 1, dy: -1 },
    { d: 'M88,66 L88,88 L66,88', dx: 1, dy: 1 },
    { d: 'M26,88 L4,88 L4,66', dx: -1, dy: 1 }
  ];

  KF.define('avatar-slot-cycle', {
    variants: ['card', 'inline', 'transparent'],
    defaults: { dur: 4.4, variant: 'card' },
    doc: [
      '适用：“一个位置 × 多种角色/身份/岗位/人格”的一句话枚举（如“一个 AI，同时顶导演/剪辑/动画/音效”）；句干钉死、中央四角对焦框内角色图标垂直弹簧轮换并同步滚换身份胶囊，零外部图片依赖，约 4.4s。',
      '不适用：超过 6 项的密集长清单（改用 scroll-brake / num-list）、纯短词无角色意象轮换（改用 word-slot-cycle）或需配合左侧真实截图翻页（改用声明式积木 filmstrip-verb-relay）。',
      '变体：card（默认编辑舞台卡）、inline（极简无框居中）、transparent（透明底，适配真人负空间）。',
      'props：{ kicker?, prefix（必填）, suffix?, items: [{ label, sub?, icon?: "director"|"editor"|"animator"|"audio"|"writer"|"coder"|"analyst"|"designer"|"shield"|"spark"|"bot"|"globe", monogram? }]（2–6 项）, cues?: number[] }。',
      '默认 dur：4.4s（建议片段时长 ≥ 3.8s）。'
    ].join('\n'),
    demo: {
      at: 0,
      dur: 4.4,
      variant: 'card',
      props: {
        kicker: 'ONE SLOT · FOUR ROLES',
        prefix: '一个 AI，替你当',
        suffix: '全能搭档',
        items: [
          { label: '导演', sub: '自动拆解口播修辞与分镜节奏', icon: 'director' },
          { label: '剪辑', sub: '精准控气口与无痕声学拼接', icon: 'editor' },
          { label: '动效', sub: '单强调色确定性组件实时编排', icon: 'animator' },
          { label: '音频师', sub: '离线 -14 LUFS 母带与 BGM 闪避', icon: 'audio' }
        ]
      }
    },
    demoAlt: {
      at: 0,
      dur: 4.2,
      variant: 'inline',
      props: {
        kicker: 'TEAM PRESETS',
        prefix: 'Your',
        suffix: 'agent',
        items: [
          { label: 'Writer', sub: 'Drafts crisp hook & script', icon: 'writer' },
          { label: 'Coder', sub: 'Compiles deterministic timeline', icon: 'coder' },
          { label: 'Reviewer', sub: 'Runs blind A/B quality checks', icon: 'shield' }
        ]
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      var kicker = optionalText(p.kicker, 'kicker', '');
      var prefix = requiredText(p.prefix, 'prefix');
      var suffix = optionalText(p.suffix, 'suffix', '');
      var items = normalizeItems(p.items);
      var isPortrait = ctx.ratio === '9:16';
      var hasSubs = items.some(function (it) { return it.sub !== ''; });

      var frame = ctx.el('div', 'frame');
      var stage = ctx.el('div', 'stage');
      var surface = ctx.el('div', 'surface');

      var kickerEl = null;
      if (kicker) {
        kickerEl = ctx.el('div', 'kicker');
        kickerEl.textContent = kicker;
        surface.appendChild(kickerEl);
      }

      var line = ctx.el('div', 'line');
      var prefixEl = ctx.el('div', 'word');
      prefixEl.textContent = prefix;
      line.appendChild(prefixEl);

      var slot = ctx.el('div', 'slot');
      var halo = ctx.el('div', 'halo');
      slot.appendChild(halo);

      var reel = ctx.el('div', 'reel');
      var discEls = items.map(function (it) {
        var disc = ctx.el('div', 'disc');
        if (it.monogram) {
          var m = ctx.el('span', 'mono');
          m.textContent = it.monogram.slice(0, 2);
          disc.appendChild(m);
        } else {
          disc.appendChild(buildRoleSvg(it.icon));
        }
        reel.appendChild(disc);
        return disc;
      });
      slot.appendChild(reel);

      var bracketWrap = ctx.el('div', 'bracket');
      var bSvg = document.createElementNS(SVG_NS, 'svg');
      bSvg.setAttribute('class', 'kf-avatar-slot-cycle-bsvg');
      bSvg.setAttribute('viewBox', '0 0 92 92');
      var cornerPaths = BRACKET_CORNERS.map(function (bc) {
        var path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', bc.d);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '3.6');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        bSvg.appendChild(path);
        return { el: path, dx: bc.dx, dy: bc.dy };
      });
      bracketWrap.appendChild(bSvg);
      slot.appendChild(bracketWrap);

      var chip = ctx.el('div', 'chip');
      var chipItems = items.map(function (it) {
        var ci = ctx.el('div', 'citem');
        var dot = ctx.el('span', 'cdot');
        var txt = document.createElement('span');
        txt.textContent = it.label;
        ci.appendChild(dot);
        ci.appendChild(txt);
        chip.appendChild(ci);
        return ci;
      });
      slot.appendChild(chip);

      line.appendChild(slot);

      var suffixEl = null;
      if (suffix) {
        suffixEl = ctx.el('div', 'word');
        suffixEl.textContent = suffix;
        line.appendChild(suffixEl);
      }

      surface.appendChild(line);

      var subItems = [];
      if (hasSubs) {
        var subWrap = ctx.el('div', 'subwrap');
        subItems = items.map(function (it) {
          var si = ctx.el('div', 'subitem');
          si.textContent = it.sub;
          subWrap.appendChild(si);
          return si;
        });
        surface.appendChild(subWrap);
      }

      stage.appendChild(surface);
      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        isPortrait: isPortrait,
        kickerEl: kickerEl,
        prefixEl: prefixEl,
        suffixEl: suffixEl,
        halo: halo,
        bracketWrap: bracketWrap,
        cornerPaths: cornerPaths,
        chip: chip,
        chipItems: chipItems,
        discEls: discEls,
        subItems: subItems,
        itemCount: items.length,
        rawCues: p.cues
      };
    },

    animate: function (ctx, tl, at, rawDur) {
      var n = ctx.nodes;
      var dur = Math.max(0.8, rawDur);
      var switchTimes = normalizeSwitchTimes(n.rawCues, n.itemCount, dur);

      var STEP_CQW = n.isPortrait ? 19.5 : 11.4;
      var CHIP_Y_CQW = n.isPortrait ? 14.8 : 8.5;
      var CHIP_STEP_CQW = n.isPortrait ? 3.8 : 2.2;
      var SUB_STEP_CQW = n.isPortrait ? 3.4 : 2.1;
      var STEP_SPAN_U = 0.145;
      var STEP_SETTLE_SEC = Math.max(0.32, STEP_SPAN_U * dur);

      function posAt(u) {
        var pVal = 0;
        for (var i = 0; i < switchTimes.length; i += 1) {
          var s0 = switchTimes[i];
          if (u > s0) {
            var elapsed = (u - s0) * dur;
            pVal += spring01(elapsed, STEP_SETTLE_SEC, 13, 185, 0.9);
          }
        }
        return pVal;
      }

      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var pos = posAt(u);
        var du = 0.006;
        var vel = (posAt(Math.min(1, u + du)) - posAt(Math.max(0, u - du))) / (2 * du);
        var smear = Math.min(0.08, Math.abs(vel) * 0.018);

        var breath = 0;
        for (var bi = 0; bi < switchTimes.length; bi += 1) {
          var bp = seg(u, switchTimes[bi], switchTimes[bi] + 0.1);
          if (bp > 0 && bp < 1) {
            breath += Math.sin(bp * Math.PI);
          }
        }

        var lock = seg(u, 0.02, 0.16, easeOutCubic);
        var lockOp = seg(u, 0.02, 0.09, easeOutCubic);
        var wl = seg(u, 0, 0.12, easeOutCubic);
        var wr = seg(u, 0.035, 0.155, easeOutCubic);

        if (n.kickerEl) {
          n.kickerEl.style.opacity = wl.toFixed(3);
          n.kickerEl.style.transform = 'translateY(' + lerp(0.7, 0, wl).toFixed(3) + 'cqw)';
        }

        n.prefixEl.style.opacity = wl.toFixed(3);
        n.prefixEl.style.transform = 'translateY(' + lerp(1.1, 0, wl).toFixed(3) + 'cqw)';

        if (n.suffixEl) {
          n.suffixEl.style.opacity = wr.toFixed(3);
          n.suffixEl.style.transform = 'translateY(' + lerp(1.1, 0, wr).toFixed(3) + 'cqw)';
        }

        n.halo.style.opacity = lockOp.toFixed(3);
        n.bracketWrap.style.opacity = lockOp.toFixed(3);
        n.bracketWrap.style.transform = 'scale(' + (1 + Math.min(1, breath) * 0.07).toFixed(4) + ')';

        var cornerOff = (1 - lock) * 14;
        for (var ci = 0; ci < n.cornerPaths.length; ci += 1) {
          var cp = n.cornerPaths[ci];
          cp.el.setAttribute(
            'transform',
            'translate(' + (cp.dx * cornerOff).toFixed(2) + ' ' + (cp.dy * cornerOff).toFixed(2) + ')'
          );
        }

        n.chip.style.opacity = lockOp.toFixed(3);
        n.chip.style.transform =
          'translate(-50%, ' + (CHIP_Y_CQW + (1 - lockOp) * 1.1).toFixed(3) + 'cqw)';
        for (var k = 0; k < n.itemCount; k += 1) {
          var d = Math.abs(k - pos);
          var sc = Math.max(0.5, 1 - d * 0.36);
          var op = Math.max(0, 1 - d * 0.62);
          var enter = seg(u, 0.02 + k * 0.025, 0.12 + k * 0.025, easeOutCubic);
          var dy = (k - pos) * STEP_CQW + (1 - enter) * 1.8;
          var sx = sc * (1 - smear * 0.5);
          var sy = sc * (1 + smear);
          var disc = n.discEls[k];
          disc.style.transform =
            'translateY(' + dy.toFixed(3) + 'cqw) scale(' + sx.toFixed(4) + ', ' + sy.toFixed(4) + ')';
          disc.style.opacity = (op * enter).toFixed(3);
          var blurPx = d > 0.08 && op * enter > 0.02 ? Math.min(2.6, d * 2.1) : 0;
          disc.style.filter = blurPx > 0.05 ? 'blur(' + blurPx.toFixed(2) + 'px)' : '';

          var cItem = n.chipItems[k];
          cItem.style.transform = 'translateY(' + ((k - pos) * CHIP_STEP_CQW).toFixed(3) + 'cqw)';
          cItem.style.opacity = Math.max(0, 1 - d * 2.1).toFixed(3);

          if (n.subItems[k]) {
            n.subItems[k].style.transform = 'translateY(' + ((k - pos) * SUB_STEP_CQW).toFixed(3) + 'cqw)';
            n.subItems[k].style.opacity = (Math.max(0, 1 - d * 1.9) * lockOp).toFixed(3);
          }
        }
      }

      render();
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
    }
  });
})();
