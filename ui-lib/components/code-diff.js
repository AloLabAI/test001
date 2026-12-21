/*
  kf-code-diff：代码 / Prompt 改前改后 Diff 对比窗口（等宽行号 + `-` 删改 + `+` 新增高亮）。
  面向 AI / 效率工具 / 技术口播，支持可选 cues 对齐每行显现时刻。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF code-diff] 请先加载 kf.js');
  }

  var VALID_TYPES = { ctx: true, del: true, add: true };

  function fail(message) {
    throw new Error('[KF code-diff] ' + message);
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    var trimmed = value.trim();
    return trimmed === '' ? fallback : trimmed;
  }

  function normalizeLines(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 10) {
      fail('props.lines 必填，且必须是长度 2~10 的数组');
    }
    return raw.map(function (entry, idx) {
      if (typeof entry === 'string') {
        return { type: 'ctx', text: entry };
      }
      if (!entry || typeof entry !== 'object' || typeof entry.text !== 'string') {
        fail('props.lines[' + idx + '].text 必填，且必须是字符串');
      }
      var type = entry.type === undefined || entry.type === null ? 'ctx' : String(entry.type).trim();
      if (!VALID_TYPES[type]) {
        fail('props.lines[' + idx + '].type 仅支持 ctx / del / add，收到 ' + type);
      }
      return { type: type, text: entry.text };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 长度必须等于 props.lines 长度（' + count + '）');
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

  KF.define('code-diff', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：展示 Prompt 改写前后、配置项改动或代码重构的逐行 Diff（`-` 划掉旧写法、`+` 高亮新写法），非常适合 AI/效率/技术类口播，约 3.4s。',
      '不适用：普通观点的误区纠偏（改用 myth-vs-fact）或长篇报告摘录（改用 text-highlight）。',
      'props：lines 必填 2~10 项（{ type?: "ctx" | "del" | "add", text }）；title 可选文件名/标题（默认 "prompt.diff"）；lang 可选角标（默认 "DIFF"）；summary 可选底部改动结论；cues 可选与 lines 等长的严格递增秒数数组。',
      '默认 dur：3.4。variants：card（默认完整窗口）/ transparent（轻透窗口）。',
      '节奏：窗口弹出 → 代码/Prompt 逐行滑入，删除行压暗划线、新增行主色高亮锁定 → 底部结论栏浮入。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'system-prompt.md',
        lang: 'PROMPT DIFF',
        lines: [
          { type: 'ctx', text: '# 角色设定：资深短视频分镜导演' },
          { type: 'del', text: '请帮我把这个口播视频剪得好看一点。' },
          { type: 'add', text: '每 12 秒安排 1 个视觉锚点，保留 30% 真人镜头。' },
          { type: 'add', text: '输出严格 JSON，所有组件只消费设计令牌。' },
          { type: 'ctx', text: '# 输出前必须通过安全区防重校验' }
        ],
        summary: '改动核心：把模糊形容词换成可校验的量化约束'
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: 'render.config.ts',
        lang: 'TS',
        lines: [
          { type: 'ctx', text: 'export const renderConfig = {' },
          { type: 'del', text: '  workers: 8, // 8GB 内存容易 OOM' },
          { type: 'add', text: '  workers: 1, // 单进程稳态渲染' },
          { type: 'ctx', text: '};' }
        ],
        cues: [0.35, 0.78, 1.35, 1.85]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title', 'prompt.diff');
      var lang = optionalText(props.lang, 'lang', 'DIFF');
      var summary = optionalText(props.summary, 'summary', '');
      var lines = normalizeLines(props.lines);
      validateCues(props.cues, lines.length);

      var frame = el('div', 'frame');
      var win = el('div', 'window');

      var head = el('div', 'head');
      var headLeft = el('div', 'head-left');
      var dots = el('span', 'dots');
      dots.setAttribute('aria-hidden', 'true');
      dots.appendChild(el('span', 'dot'));
      dots.appendChild(el('span', 'dot'));
      dots.appendChild(el('span', 'dot'));
      headLeft.appendChild(dots);
      headLeft.appendChild(el('span', 'title', title));
      head.appendChild(headLeft);
      head.appendChild(el('span', 'lang', lang));
      win.appendChild(head);

      var body = el('div', 'body');
      var lineEls = [];
      for (var i = 0; i < lines.length; i += 1) {
        var ln = lines[i];
        var row = el('div', 'line');
        row.classList.add('is-' + ln.type);
        row.appendChild(el('span', 'ln', String(i + 1)));
        var sign = ln.type === 'del' ? '−' : (ln.type === 'add' ? '+' : ' ');
        row.appendChild(el('span', 'sign', sign));
        row.appendChild(el('span', 'code', ln.text));
        body.appendChild(row);
        lineEls.push(row);
      }
      win.appendChild(body);

      var summaryEl = null;
      if (summary) {
        summaryEl = el('div', 'summary', summary);
        win.appendChild(summaryEl);
      }

      frame.appendChild(win);
      ctx.root.appendChild(frame);

      return {
        win: win,
        lineEls: lineEls,
        summaryEl: summaryEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };
      var count = refs.lineEls.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      tl.fromTo(
        refs.win,
        { opacity: 0, y: 20, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: d(0.18), ease: 'power3.out' },
        at
      );

      var lastEnd = t(0.5);
      for (var i = 0; i < count; i += 1) {
        var start = cues
          ? at + cues[i]
          : t(0.15 + (count === 1 ? 0 : (i / (count - 1)) * 0.45));
        var rowDur = Math.min(d(0.2), Math.max(0.06, at + dur - start));
        tl.fromTo(
          refs.lineEls[i],
          { opacity: 0, x: -14 },
          { opacity: 1, x: 0, duration: rowDur, ease: 'power2.out' },
          start
        );
        lastEnd = Math.max(lastEnd, start + rowDur * 0.65);
      }

      if (refs.summaryEl) {
        var sumStart = Math.min(lastEnd, t(0.76));
        tl.fromTo(
          refs.summaryEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: Math.min(d(0.2), Math.max(0.06, at + dur - sumStart)), ease: 'power2.out' },
          sumStart
        );
      }
    }
  });
})();
