/*
  kf-text-highlight：文本摘录荧光笔划重点卡（引文 / 报告 / 条款原文 + 逐句荧光笔涂亮 + 批注）。
  全部基于 textContent 拆分构造 DOM，严禁 innerHTML；支持可选 cues 对齐每处荧光笔划过时刻。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF text-highlight] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF text-highlight] ' + message);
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

  function normalizeHighlights(raw, excerpt) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) {
      fail('props.highlights 必填，且必须是长度 1~3 的非空字符串数组');
    }
    var spans = [];
    for (var i = 0; i < raw.length; i += 1) {
      var phrase = raw[i];
      if (typeof phrase !== 'string' || phrase.trim() === '') {
        fail('props.highlights[' + i + '] 必须是非空字符串');
      }
      var clean = phrase.trim();
      var start = excerpt.indexOf(clean);
      if (start === -1) {
        fail('props.highlights[' + i + '] ("' + clean + '") 未出现在 props.excerpt 中');
      }
      spans.push({ start: start, end: start + clean.length, text: clean, order: i });
    }
    spans.sort(function (a, b) { return a.start - b.start; });
    for (var j = 1; j < spans.length; j += 1) {
      if (spans[j].start < spans[j - 1].end) {
        fail('props.highlights 中存在重叠片段');
      }
    }
    return spans;
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 长度必须等于 props.highlights 长度（' + count + '）');
    }
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
        fail('props.cues[' + i + '] 必须是 >= 0 的有限秒数');
      }
      if (i > 0 && v <= raw[i - 1]) {
        fail('props.cues 必须严格递增');
      }
      if (typeof dur === 'number' && v >= dur) {
        fail('props.cues[' + i + '] (' + v + 's) 必须小于 dur (' + dur + 's)');
      }
    }
    return raw;
  }

  function createDocIcon() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-text-highlight-doc-icon');
    var p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M5 3h7l4 4v10H5V3z');
    p1.setAttribute('stroke', 'currentColor');
    p1.setAttribute('stroke-width', '1.8');
    p1.setAttribute('stroke-linejoin', 'round');
    var p2 = document.createElementNS(SVG_NS, 'path');
    p2.setAttribute('d', 'M12 3v4h4M7.5 11h5M7.5 14h3.5');
    p2.setAttribute('stroke', 'currentColor');
    p2.setAttribute('stroke-width', '1.8');
    p2.setAttribute('stroke-linecap', 'round');
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }

  KF.define('text-highlight', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：引用研报原文、政策条款、论文摘要或书籍段落，并用荧光笔逐句划出 1~3 处核心关键词 + 底部批注，约 3.0s。',
      '不适用：单句短名人金句（改用 quote-card）或社交评论/新闻弹窗（改用 social-card）。',
      'props：excerpt 必填摘录原文；highlights 必填 1~3 个出现在 excerpt 中的不重叠子串；source 可选出处标题；note 可选底部解读批注；cues 可选与 highlights 等长的严格递增秒数数组。',
      '默认 dur：3.0。variants：card（默认完整摘录卡）/ transparent（轻透底板叠层）。',
      '节奏：卡片与出处浮入 → 原文段落显现 → 荧光笔色带按顺序从左向右涂亮重点词 → 底部解读批注弹出。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        source: '《2026 内容留存率研究报告》 · 第 42 页',
        excerpt: '在信息过载的竖屏信息流中，观众在前 3 秒决定是否停留，而在第 15 秒决定是否完整看完。决定后者最关键的变量不是剪辑速度，而是每 12 秒一次的视觉信息锚点。',
        highlights: ['前 3 秒决定是否停留', '每 12 秒一次的视觉信息锚点'],
        note: '结论：节奏不是越快越好，而是用精准的视觉锚点承接关键论点。'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 2.8,
      variant: 'transparent',
      props: {
        source: 'MIT License · 开源许可条款',
        excerpt: '本软件按“原样”提供，允许免费使用、复制、修改、合并、出版发行以及用于商业用途，仅需保留原始版权声明。',
        highlights: ['允许免费使用', '用于商业用途'],
        cues: [0.65, 1.35]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var source = optionalText(props.source, 'source');
      var excerpt = requiredText(props.excerpt, 'excerpt');
      var note = optionalText(props.note, 'note');
      var spans = normalizeHighlights(props.highlights, excerpt);
      validateCues(props.cues, spans.length);

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var head = null;
      if (source) {
        head = el('div', 'head');
        head.appendChild(createDocIcon());
        head.appendChild(el('span', 'source', source));
        card.appendChild(head);
      }

      var excerptEl = el('p', 'excerpt');
      var markBgsByOrder = new Array(spans.length);
      var cursor = 0;

      for (var i = 0; i < spans.length; i += 1) {
        var sp = spans[i];
        if (sp.start > cursor) {
          excerptEl.appendChild(document.createTextNode(excerpt.slice(cursor, sp.start)));
        }
        var mark = el('span', 'mark');
        var bg = el('span', 'mark-bg');
        bg.setAttribute('aria-hidden', 'true');
        mark.appendChild(bg);
        mark.appendChild(el('span', 'mark-text', sp.text));
        excerptEl.appendChild(mark);
        markBgsByOrder[sp.order] = bg;
        cursor = sp.end;
      }
      if (cursor < excerpt.length) {
        excerptEl.appendChild(document.createTextNode(excerpt.slice(cursor)));
      }
      card.appendChild(excerptEl);

      var noteEl = null;
      if (note) {
        noteEl = el('div', 'note');
        noteEl.appendChild(el('span', 'note-tag', '批注'));
        noteEl.appendChild(el('p', 'note-text', note));
        card.appendChild(noteEl);
      }

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        head: head,
        excerptEl: excerptEl,
        markBgs: markBgsByOrder,
        noteEl: noteEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };
      var count = refs.markBgs.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      tl.fromTo(
        refs.card,
        { opacity: 0, y: 20, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: d(0.18), ease: 'power3.out' },
        at
      );

      if (refs.head) {
        tl.fromTo(
          refs.head,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.15), ease: 'power2.out' },
          t(0.06)
        );
      }

      tl.fromTo(
        refs.excerptEl,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: d(0.2), ease: 'power2.out' },
        t(0.1)
      );

      var lastHighlightEnd = t(0.45);
      for (var i = 0; i < count; i += 1) {
        var start = cues
          ? at + cues[i]
          : t(0.28 + (count === 1 ? 0 : (i / (count - 1)) * 0.3));
        var sweepDur = Math.min(d(0.24), Math.max(0.06, at + dur - start));
        tl.fromTo(
          refs.markBgs[i],
          { scaleX: 0 },
          { scaleX: 1, duration: sweepDur, ease: 'power2.out' },
          start
        );
        lastHighlightEnd = Math.max(lastHighlightEnd, start + sweepDur * 0.7);
      }

      if (refs.noteEl) {
        var noteStart = Math.min(lastHighlightEnd, t(0.76));
        var noteDur = Math.min(d(0.2), Math.max(0.06, at + dur - noteStart));
        tl.fromTo(
          refs.noteEl,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: noteDur, ease: 'power3.out' },
          noteStart
        );
      }
    }
  });
})();
