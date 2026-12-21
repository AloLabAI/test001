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

  function appendHighlightedText(el, parent, text, accentWord) {
    if (!accentWord || text.indexOf(accentWord) < 0) {
      parent.textContent = text;
      return;
    }
    var parts = text.split(accentWord);
    for (var i = 0; i < parts.length; i += 1) {
      if (parts[i]) {
        parent.appendChild(document.createTextNode(parts[i]));
      }
      if (i < parts.length - 1) {
        parent.appendChild(el('span', 'em', accentWord));
      }
    }
  }

  KF.define('clean-heading', {
    variants: ['hero', 'header', 'centered'],
    defaults: { dur: 2.2, variant: 'hero' },

    doc: [
      '适用：无背景无边框的纯粹大小标题排印——hero 用于开篇左侧双色巨标+副标；header 用于白板顶置单行小标题（支持行内强调词，亦可作 secondaryOverlay）；centered 用于无框居中宣言或章节开题。',
      '不适用：需要深色卡片底盒遮盖杂乱实拍背景的场景（杂乱实拍背景请配 Scrim 或改用 title-card）。',
      'props：title 必填非空字符串；accentTitle 可选强调色副主标（hero/centered 下自动换行成第二行强调色巨标，header 下与 title 同行拼接）；accentWord 可选行内高亮词（自动把 title 中匹配片段染成主题强调色）；kicker 可选顶部英文/短眉标；subtitle 可选下方柔灰副标题；align 可选 left / center / right；cues 可选 1..4 拍相对时间戳数组。可选字段留空均自动隐藏。',
      '默认 dur：2.2。',
      '节奏：眉标轻推入 → 主标题遮罩升起 → 双色强调行跟进升起 → 副标题柔落定格，全程零背景盒、零闪烁，止于清晰终态。'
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
        appendHighlightedText(el, titleEl, title, accentWord);
        titleEl.appendChild(document.createTextNode(' '));
        titleEl.appendChild(el('span', 'em', accentTitle));
      } else {
        appendHighlightedText(el, titleEl, title, accentWord);
      }
      line1Mask.appendChild(titleEl);
      linesWrap.appendChild(line1Mask);

      var hasSecondLine = !isHeader && accentTitle !== '';
      var line2Mask = el('div', 'line-mask');
      line2Mask.hidden = !hasSecondLine;
      var accentLineEl = el('div', 'accent-line', hasSecondLine ? accentTitle : '');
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

      tl.fromTo(
        n.title,
        { yPercent: 120, y: 0 },
        { yPercent: 0, y: 0, duration: Math.min(0.56, s(0.34)), ease: 'expo.out' },
        titleAt
      );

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
