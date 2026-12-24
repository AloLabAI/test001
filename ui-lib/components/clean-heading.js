/*
  kf-clean-heading：无背景大/小标题排印组件（单轮，完全去底盒去边框）。
  适合开篇封面双色巨标（hero）、白板顶置单行小标题（header）与居中无框宣言（centered）。
  只向外部 tl 写补间；不创建自有时间轴，不使用计时器、随机数或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF clean-heading] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF clean-heading] ' + message);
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

  function optionalAlign(value) {
    if (value === undefined || value === null || value === '') {
      return '';
    }
    if (value !== 'left' && value !== 'center' && value !== 'right') {
      fail('props.align 仅支持 left / center / right');
    }
    return value;
  }

  function optionalCues(value, dur) {
    if (value === undefined || value === null) {
      return null;
    }
    if (!Array.isArray(value) || value.length === 0 || value.length > 4) {
      fail('props.cues 必须是长度 1..4 的有限数字数组');
    }
    var out = [];
    for (var i = 0; i < value.length; i += 1) {
      var n = value[i];
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > dur) {
        fail('props.cues[' + i + '] 必须为 [0, dur] 内的有限数字');
      }
      if (i > 0 && n < out[i - 1]) {
        fail('props.cues 必须按升序排列');
      }
      out.push(n);
    }
    return out;
  }

  function optionalReveal(value) {
    if (value === undefined || value === null || value === '') {
      return 'mask';
    }
    if (
      value !== 'mask' &&
      value !== 'baseline-grow' &&
      value !== 'cinematic-focus' &&
      value !== 'wave-rise'
    ) {
      fail('props.reveal 仅支持 mask / baseline-grow / cinematic-focus / wave-rise');
    }
    return value;
  }

  function optionalEmphasisStyle(value) {
    if (value === undefined || value === null || value === '') {
      return 'accent';
    }
    if (value !== 'accent' && value !== 'serif-contrast') {
      fail('props.emphasisStyle 仅支持 accent / serif-contrast');
    }
    return value;
  }

  function appendCharSpans(el, parent, str, charNodes, isEm, emCls) {
    var chars = Array.from(str);
    for (var i = 0; i < chars.length; i += 1) {
      var clip = el('span', 'char-clip');
      var span = el('span', isEm ? 'char ' + emCls : 'char', chars[i] === ' ' ? '\u00a0' : chars[i]);
      clip.appendChild(span);
      parent.appendChild(clip);
      charNodes.push(span);
    }
  }

  function appendHighlightedText(el, parent, text, accentWord, emCls, charNodes) {
    if (!accentWord || text.indexOf(accentWord) < 0) {
      if (charNodes) {
        appendCharSpans(el, parent, text, charNodes, false, emCls);
      } else {
        parent.textContent = text;
      }
      return;
    }
    var parts = text.split(accentWord);
    for (var i = 0; i < parts.length; i += 1) {
      if (parts[i]) {
        if (charNodes) {
          appendCharSpans(el, parent, parts[i], charNodes, false, emCls);
        } else {
          parent.appendChild(document.createTextNode(parts[i]));
        }
      }
      if (i < parts.length - 1) {
        if (charNodes) {
          appendCharSpans(el, parent, accentWord, charNodes, true, emCls);
        } else {
          parent.appendChild(el('span', emCls, accentWord));
        }
      }
    }
  }

  KF.define('clean-heading', {
    variants: ['hero', 'header', 'centered'],
    defaults: { dur: 2.2, variant: 'hero' },

    doc: [
      '适用：无背景无边框的纯粹大小标题排印——hero 用于开篇左侧双色巨标+副标；header 用于白板顶置单行小标题（支持行内强调词，亦可作 secondaryOverlay）；centered 用于无框居中宣言或章节开题。',
      '不适用：需要深色卡片底盒遮盖杂乱实拍背景的场景（杂乱实拍背景请配 Scrim 或改用 title-card）。',
      '何时选哪个 reveal 动效预设（props.reveal）：',
      '  - mask（默认）：整行基线遮罩升起，适合常规清晰干货主标；',
      '  - baseline-grow：底部强调线同步向右生长 + 逐字从裁切盒裂升，适合杂志风方法论主标或核心结论定调；',
      '  - cinematic-focus：字距由松收拢 + 轻柔解糊聚焦，适合开场悬念、金句宣言或情绪沉淀；',
      '  - wave-rise：紧错峰逐字轻升（零缩放零模糊），适合轻快观点句与金句连读。',
      '何时选 emphasisStyle：accent（默认主题强调色）或 serif-contrast（行内强调词切为放大衬线体 Noto Serif SC，靠字形气质制造克制重音）。',
      'props：title 必填非空字符串；accentTitle / accentWord / kicker / subtitle / align(left|center|right) / reveal / emphasisStyle / cues(1..4) 可选。可选字段留空均自动隐藏。',
      '默认 dur：2.2。节奏：眉标轻推入 → 主标题按 reveal 预设显影 → 双色强调行跟进 → 副标题柔落定格。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.2,
      variant: 'hero',
      props: {
        kicker: 'DEEP REVIEW',
        title: 'Personal Agent',
        accentTitle: '深度盘点',
        subtitle: '三款热门海外产品与本土生态，到底怎么选？'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 2.2,
      variant: 'header',
      props: {
        title: '最近很火的 3 款海外产品',
        accentWord: '3 款海外产品',
        subtitle: '从价格门槛、工具生态到日常体验逐项横评'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var title = requiredText(props.title, 'title');
      var accentTitle = optionalText(props.accentTitle, 'accentTitle');
      var accentWord = optionalText(props.accentWord, 'accentWord');
      var kicker = optionalText(props.kicker, 'kicker');
      var subtitle = optionalText(props.subtitle, 'subtitle');
      var align = optionalAlign(props.align);
      var reveal = optionalReveal(props.reveal);
      var emphasisStyle = optionalEmphasisStyle(props.emphasisStyle);
      var emCls = emphasisStyle === 'serif-contrast' ? 'em em-serif' : 'em';
      var useChars = reveal === 'baseline-grow' || reveal === 'wave-rise';
      var charNodes = useChars ? [] : null;

      var frame = el('div', 'frame');
      var stackClass = align ? 'stack align-' + align : 'stack';
      var stack = el('div', stackClass);

      var kickerEl = el('p', 'kicker', kicker);
      kickerEl.hidden = kicker === '';
      stack.appendChild(kickerEl);

      var linesWrap = el('div', 'lines');
      var line1Mask = el('div', 'line-mask');
      var titleEl = el('h2', 'title');

      var isHeader = ctx.variant === 'header';
      if (isHeader && accentTitle !== '') {
        appendHighlightedText(el, titleEl, title, accentWord, emCls, charNodes);
        titleEl.appendChild(document.createTextNode(' '));
        if (charNodes) {
          appendCharSpans(el, titleEl, accentTitle, charNodes, true, emCls);
        } else {
          titleEl.appendChild(el('span', emCls, accentTitle));
        }
      } else {
        appendHighlightedText(el, titleEl, title, accentWord, emCls, charNodes);
      }
      line1Mask.appendChild(titleEl);
      linesWrap.appendChild(line1Mask);

      var baselineEl = el('div', 'baseline');
      baselineEl.hidden = reveal !== 'baseline-grow';
      linesWrap.appendChild(baselineEl);

      var hasSecondLine = !isHeader && accentTitle !== '';
      var line2Mask = el('div', 'line-mask');
      line2Mask.hidden = !hasSecondLine;
      var accentLineEl = el('div', emphasisStyle === 'serif-contrast' ? 'accent-line em-serif' : 'accent-line', hasSecondLine ? accentTitle : '');
      line2Mask.appendChild(accentLineEl);
      linesWrap.appendChild(line2Mask);

      stack.appendChild(linesWrap);

      var subEl = el('p', 'sub', subtitle);
      subEl.hidden = subtitle === '';
      stack.appendChild(subEl);

      frame.appendChild(stack);
      ctx.root.appendChild(frame);

      return {
        kicker: kickerEl,
        title: titleEl,
        accentLine: accentLineEl,
        baseline: baselineEl,
        charNodes: charNodes,
        reveal: reveal,
        sub: subEl,
        hasKicker: kicker !== '',
        hasSecondLine: hasSecondLine,
        hasSub: subtitle !== ''
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var cues = optionalCues(ctx.props.cues, dur);
      var t = function (ratio) { return at + dur * ratio; };
      var s = function (ratio) { return dur * ratio; };

      var kickerAt = cues ? at + cues[0] : t(0);
      var titleAt = cues ? at + (cues[1] !== undefined ? cues[1] : cues[0]) : t(0.08);
      var line2At = cues
        ? at + (cues[2] !== undefined ? cues[2] : Math.min(dur * 0.72, (cues[1] !== undefined ? cues[1] : cues[0]) + 0.14))
        : t(0.18);
      var subAt = cues
        ? at + (cues[3] !== undefined ? cues[3] : cues[cues.length - 1])
        : t(0.36);

      if (n.hasKicker) {
        tl.fromTo(
          n.kicker,
          { opacity: 0, xPercent: -6 },
          { opacity: 1, xPercent: 0, duration: Math.min(0.42, s(0.24)), ease: 'power2.out' },
          kickerAt
        );
      }

      if (n.reveal === 'cinematic-focus') {
        var fClock = { p: 0 };
        var renderFocus = function () {
          var p = fClock.p < 0 ? 0 : fClock.p > 1 ? 1 : fClock.p;
          var e = 1 - Math.pow(1 - p, 3);
          var track = 0.34 * (1 - e) - 0.02 * e;
          var blur = 7.5 * (1 - e);
          n.title.style.opacity = Math.min(1, p * 2.1).toFixed(3);
          n.title.style.letterSpacing = track.toFixed(3) + 'em';
          n.title.style.filter = blur > 0.15 ? 'blur(' + blur.toFixed(2) + 'px)' : 'none';
        };
        renderFocus();
        tl.fromTo(fClock, { p: 0 }, { p: 1, duration: Math.min(0.76, s(0.42)), ease: 'none', onUpdate: renderFocus }, titleAt);
      } else if ((n.reveal === 'baseline-grow' || n.reveal === 'wave-rise') && n.charNodes && n.charNodes.length > 0) {
        var totalChars = n.charNodes.length;
        var spanDur = Math.min(0.68, s(0.40));
        var stagger = totalChars > 1 ? Math.min(n.reveal === 'baseline-grow' ? 0.052 : 0.032, (spanDur * 0.55) / (totalChars - 1)) : 0;
        var charDur = Math.max(0.22, spanDur - stagger * Math.max(0, totalChars - 1));
        var cClock = { t: 0 };
        var isBaseline = n.reveal === 'baseline-grow';
        var renderChars = function () {
          var elapsed = cClock.t;
          for (var ci = 0; ci < totalChars; ci += 1) {
            var lp = (elapsed - ci * stagger) / charDur;
            if (lp < 0) lp = 0;
            if (lp > 1) lp = 1;
            var eased = isBaseline
              ? (1 + 2.2 * Math.pow(lp - 1, 3) + 1.2 * Math.pow(lp - 1, 2))
              : (1 - Math.pow(1 - lp, 3));
            var yPct = isBaseline ? 115 * (1 - eased) : 48 * (1 - eased);
            n.charNodes[ci].style.transform = 'translateY(' + yPct.toFixed(2) + '%)';
            n.charNodes[ci].style.opacity = Math.min(1, lp * 2.4).toFixed(3);
          }
          if (isBaseline && !n.baseline.hidden) {
            var bp = elapsed / Math.max(0.18, spanDur * 0.92);
            if (bp < 0) bp = 0;
            if (bp > 1) bp = 1;
            var be = 1 - Math.pow(1 - bp, 3);
            n.baseline.style.transform = 'scaleX(' + be.toFixed(4) + ')';
          }
        };
        renderChars();
        tl.fromTo(cClock, { t: 0 }, { t: spanDur, duration: spanDur, ease: 'none', onUpdate: renderChars }, titleAt);
      } else {
        tl.fromTo(
          n.title,
          { yPercent: 120, y: 0 },
          { yPercent: 0, y: 0, duration: Math.min(0.56, s(0.34)), ease: 'expo.out' },
          titleAt
        );
      }

      if (n.hasSecondLine) {
        tl.fromTo(
          n.accentLine,
          { yPercent: 120, y: 0 },
          { yPercent: 0, y: 0, duration: Math.min(0.56, s(0.34)), ease: 'expo.out' },
          line2At
        );
      }

      if (n.hasSub) {
        tl.fromTo(
          n.sub,
          { opacity: 0, yPercent: 26 },
          { opacity: 1, yPercent: 0, duration: Math.min(0.5, s(0.30)), ease: 'power2.out' },
          subAt
        );
      }
    }
  });
})();
