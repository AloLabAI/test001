/*
  kf-brace-expand：括号拉幕极简定调卡（braces / brackets / transparent）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) typography/brace-expand。
  核心机制：开场光标硬切为紧贴 0.4× 符号 → 物理弹簧过冲向两侧弹开并放大 → 主标题 clip 宽度严格绑括号内缘拉开 → 落定字距松弛与副标浮现。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF brace-expand] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF brace-expand] ' + msg);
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

  function smoothstep(t) {
    var x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  function ramp(u, start, span, easeFn) {
    if (span <= 0) return u >= start ? 1 : 0;
    var p = clamp01((u - start) / span);
    return easeFn ? easeFn(p) : p;
  }

  // 解析阻尼谐振子弹簧（对齐上游 damping: 14, stiffness: 130, mass: 1，约 9% 过冲）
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

  // 估算中英文混排的字符等效宽度（全角 ≈ 1.0，半角 ≈ 0.58）
  function visualUnits(str) {
    var total = 0;
    for (var i = 0; i < str.length; i += 1) {
      var code = str.charCodeAt(i);
      if (code > 255) total += 1.02;
      else if (str[i] === ' ') total += 0.36;
      else if (/[ilI1.,:;|!]/.test(str[i])) total += 0.38;
      else if (/[mwMW]/.test(str[i])) total += 0.78;
      else total += 0.58;
    }
    return Math.max(2, total);
  }

  function appendHighlightedText(parent, text, accentWord, accentCls) {
    if (!accentWord) {
      parent.textContent = text;
      return;
    }
    var idx = text.indexOf(accentWord);
    if (idx < 0) {
      parent.textContent = text;
      return;
    }
    if (idx > 0) {
      parent.appendChild(document.createTextNode(text.slice(0, idx)));
    }
    var sp = document.createElement('span');
    sp.className = accentCls;
    sp.textContent = accentWord;
    parent.appendChild(sp);
    if (idx + accentWord.length < text.length) {
      parent.appendChild(document.createTextNode(text.slice(idx + accentWord.length)));
    }
  }

  KF.define('brace-expand', {
    variants: ['braces', 'brackets', 'transparent'],
    defaults: { dur: 3.2, variant: 'braces' },
    doc: [
      '适用：技术概念开题、章节定调与极简金句揭示；开场光标硬切为紧贴括号并弹簧过冲向两侧弹开，主标题如幕布拉开，约 3.2s。',
      '不适用：超过 14 字的长句、多行要点清单或表格对比（改用 clean-heading / num-list / vs-table）。',
      '变体：braces（默认 { } 花括号卡片）、brackets（[ ] 方括号卡片）、transparent（透明底，适配真人负空间与暗棚叠层）。',
      'props：{ title（必填，2–14 字）, kicker?（可选等宽眉题）, subtitle?（可选副标）, accentWord?（可选主标局部强调词）, symbol?（transparent 下可选 "braces"|"brackets"） }。',
      '默认 dur：3.2s，支持任意比例重排与双向确定性 seek。'
    ].join('\n'),
    demo: {
      at: 0,
      dur: 3.2,
      variant: 'braces',
      props: {
        kicker: '// WORKFLOW ENGINE',
        title: '确定性时间轴',
        accentWord: '确定性',
        subtitle: '一句口播驱动分镜、动效与离线成片'
      }
    },
    demoAlt: {
      at: 0,
      dur: 3.2,
      variant: 'brackets',
      props: {
        kicker: 'CHAPTER 02 · ARCHITECTURE',
        title: '单强调色克制',
        accentWord: '单强调色',
        subtitle: '让观众视线只落在最关键的数字与结论'
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      var title = requiredText(p.title, 'title');
      var kicker = optionalText(p.kicker, 'kicker', '');
      var subtitle = optionalText(p.subtitle, 'subtitle', '');
      var accentWord = optionalText(p.accentWord, 'accentWord', '');
      var symbolOpt = optionalText(p.symbol, 'symbol', '');
      if (symbolOpt && symbolOpt !== 'braces' && symbolOpt !== 'brackets') {
        fail('props.symbol 仅支持 "braces" 或 "brackets"');
      }

      var useBrackets = ctx.variant === 'brackets' || (ctx.variant === 'transparent' && symbolOpt === 'brackets');
      var leftChar = useBrackets ? '[' : '{';
      var rightChar = useBrackets ? ']' : '}';
      var isPortrait = ctx.ratio === '9:16';

      // 根据标题视觉宽度自适应字号与括号最终半距（单位 cqw）
      var units = visualUnits(title);
      var baseTitleFs = isPortrait ? 9.2 : 6.8;
      var maxInnerCqw = isPortrait ? 66 : 64;
      var rawTitleW = units * baseTitleFs;
      var titleFs = rawTitleW > maxInnerCqw ? (maxInnerCqw / units) : baseTitleFs;
      titleFs = Math.max(isPortrait ? 5.2 : 3.8, Math.min(baseTitleFs, titleFs));
      var estTextW = units * titleFs;
      var braceInnerCqw = isPortrait ? 4.4 : 3.4;
      var halfCqw = Math.min(isPortrait ? 41 : 38, Math.max(isPortrait ? 18 : 14, estTextW * 0.54 + braceInnerCqw + (isPortrait ? 3.2 : 2.6)));
      var innerSpanCqw = Math.max(6, halfCqw - braceInnerCqw);

      var frame = ctx.el('div', 'frame');
      var stage = ctx.el('div', 'stage');
      var surface = ctx.el('div', 'surface');
      var glowEl = ctx.el('div', 'glow');
      surface.appendChild(glowEl);

      // 预建水平方向 SVG 模糊滤镜（括号弹开速度模糊，落定清零）
      var filterId = ctx.uid('blur');
      var svgDefs = document.createElementNS(SVG_NS, 'svg');
      svgDefs.setAttribute('class', 'kf-brace-expand-svgdefs');
      svgDefs.setAttribute('aria-hidden', 'true');
      var defs = document.createElementNS(SVG_NS, 'defs');
      var filterEl = document.createElementNS(SVG_NS, 'filter');
      filterEl.setAttribute('id', filterId);
      filterEl.setAttribute('x', '-35%');
      filterEl.setAttribute('y', '-20%');
      filterEl.setAttribute('width', '170%');
      filterEl.setAttribute('height', '140%');
      var feBlur = document.createElementNS(SVG_NS, 'feGaussianBlur');
      feBlur.setAttribute('in', 'SourceGraphic');
      feBlur.setAttribute('stdDeviation', '0 0');
      filterEl.appendChild(feBlur);
      defs.appendChild(filterEl);
      svgDefs.appendChild(defs);
      surface.appendChild(svgDefs);

      var cam = ctx.el('div', 'cam');

      var kickerEl = null;
      if (kicker) {
        kickerEl = ctx.el('div', 'kicker');
        kickerEl.textContent = kicker;
        cam.appendChild(kickerEl);
      }

      var hero = ctx.el('div', 'hero');
      var caretEl = ctx.el('div', 'caret');
      var clipEl = ctx.el('div', 'clip');
      var titleEl = ctx.el('div', 'title');
      // Follows the compiler's slot-aware type scale (falls back to 1 outside the studio).
      titleEl.style.fontSize = 'calc(' + titleFs.toFixed(2) + 'cqw * var(--kf-type-scale, 1))';
      appendHighlightedText(titleEl, title, accentWord, 'kf-brace-expand-accent');
      clipEl.appendChild(titleEl);

      var leftBrace = ctx.el('div', 'brace');
      leftBrace.textContent = leftChar;
      var rightBrace = ctx.el('div', 'brace');
      rightBrace.textContent = rightChar;

      hero.appendChild(clipEl);
      hero.appendChild(leftBrace);
      hero.appendChild(rightBrace);
      hero.appendChild(caretEl);
      cam.appendChild(hero);

      var subEl = null;
      if (subtitle) {
        subEl = ctx.el('div', 'sub');
        subEl.textContent = subtitle;
        cam.appendChild(subEl);
      }

      surface.appendChild(cam);
      stage.appendChild(surface);
      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        cam: cam,
        glowEl: glowEl,
        kickerEl: kickerEl,
        caretEl: caretEl,
        clipEl: clipEl,
        titleEl: titleEl,
        leftBrace: leftBrace,
        rightBrace: rightBrace,
        subEl: subEl,
        feBlur: feBlur,
        filterId: filterId,
        braceInnerCqw: braceInnerCqw,
        innerSpanCqw: innerSpanCqw
      };
    },

    animate: function (ctx, tl, at, rawDur) {
      var n = ctx.nodes;
      var dur = Math.max(0.4, rawDur);
      var U_APPEAR = 0.05;
      var U_EXPAND = 0.12;
      var SETTLE_SEC = Math.max(0.65, dur * 0.34);

      function expandAt(u) {
        if (u <= U_EXPAND) return 0;
        var elapsed = (u - U_EXPAND) * dur;
        return spring01(elapsed, SETTLE_SEC, 14, 130, 1);
      }

      function halfClipAt(u) {
        var ex = expandAt(u);
        var sc = lerp(0.4, 1, ex);
        return n.innerSpanCqw * ex * sc;
      }

      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var on = u >= U_APPEAR;
        var ex = expandAt(u);
        var sc = lerp(0.4, 1, ex);
        var x = halfClipAt(u);

        var du = 0.008;
        var vel = Math.abs(halfClipAt(Math.min(1, u + du)) - halfClipAt(Math.max(0, u - du))) / (2 * du);
        var blurDx = on && vel > 4 ? Math.min(9, (vel - 4) * 0.085) : 0;

        var caretOn = !on && (Math.floor(u * 40) % 2 === 0);
        n.caretEl.style.opacity = caretOn ? '1' : '0';

        if (!on) {
          n.leftBrace.style.opacity = '0';
          n.rightBrace.style.opacity = '0';
          n.leftBrace.style.transform = 'translate(-50%, -52%) scale(0.4)';
          n.rightBrace.style.transform = 'translate(-50%, -52%) scale(0.4)';
          n.leftBrace.style.filter = '';
          n.rightBrace.style.filter = '';
          n.feBlur.setAttribute('stdDeviation', '0 0');
        } else {
          var bx = x + n.braceInnerCqw * sc;
          n.leftBrace.style.opacity = '1';
          n.rightBrace.style.opacity = '1';
          n.leftBrace.style.transform = 'translate(calc(-50% - ' + bx.toFixed(3) + 'cqw), -52%) scale(' + sc.toFixed(4) + ')';
          n.rightBrace.style.transform = 'translate(calc(-50% + ' + bx.toFixed(3) + 'cqw), -52%) scale(' + sc.toFixed(4) + ')';
          if (blurDx > 0.12) {
            n.feBlur.setAttribute('stdDeviation', blurDx.toFixed(2) + ' 0');
            n.leftBrace.style.filter = 'url(#' + n.filterId + ')';
            n.rightBrace.style.filter = 'url(#' + n.filterId + ')';
          } else {
            n.feBlur.setAttribute('stdDeviation', '0 0');
            n.leftBrace.style.filter = '';
            n.rightBrace.style.filter = '';
          }
        }

        var clipW = on ? Math.max(0, 2 * x) : 0;
        var relax = ramp(u, 0.34, 0.2, smoothstep);
        var ls = lerp(-0.045, -0.015, relax);
        n.clipEl.style.width = clipW.toFixed(3) + 'cqw';
        n.clipEl.style.opacity = on && clipW > 0.05 ? '1' : '0';
        var feather = Math.min(1.4, clipW * 0.22);
        if (on && clipW > 0.5) {
          var maskStr =
            'linear-gradient(90deg, transparent 0cqw, var(--kf-color-text) ' +
            feather.toFixed(2) +
            'cqw, var(--kf-color-text) calc(100% - ' +
            feather.toFixed(2) +
            'cqw), transparent 100%)';
          n.clipEl.style.webkitMaskImage = maskStr;
          n.clipEl.style.maskImage = maskStr;
        } else {
          n.clipEl.style.webkitMaskImage = '';
          n.clipEl.style.maskImage = '';
        }
        n.titleEl.style.transform = 'scale(' + sc.toFixed(4) + ')';
        n.titleEl.style.letterSpacing = ls.toFixed(4) + 'em';

        var glowK = on ? clamp01(ex) * (1 - 0.32 * ramp(u, 0.3, 0.25, easeOutCubic)) : 0;
        n.glowEl.style.opacity = glowK.toFixed(3);
        n.glowEl.style.width = (22 + clipW * 0.9).toFixed(2) + 'cqw';

        if (n.kickerEl) {
          var kp = ramp(u, 0.36, 0.17, easeOutCubic);
          n.kickerEl.style.opacity = ramp(u, 0.36, 0.11, easeOutCubic).toFixed(3);
          n.kickerEl.style.letterSpacing = lerp(0.36, 0.1, kp).toFixed(3) + 'em';
          n.kickerEl.style.transform = 'translateY(' + lerp(0.8, 0, kp).toFixed(3) + 'cqw)';
        }

        if (n.subEl) {
          var sp = ramp(u, 0.45, 0.18, easeOutCubic);
          n.subEl.style.opacity = sp.toFixed(3);
          n.subEl.style.transform = 'translateY(' + lerp(1.1, 0, sp).toFixed(3) + 'cqw)';
        }

        var camScale = 1 + 0.014 * ramp(u, 0.58, 0.42, smoothstep);
        n.cam.style.transform = 'scale(' + camScale.toFixed(5) + ')';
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
