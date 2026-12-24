/*
  kf-code-walk：代码 / Prompt 逐行跟焦走读窗口。
  相机放大到 1.25–1.55× 沿目标行平滑滑动，非当前行压暗，末尾拉回全景。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF code-walk] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF code-walk] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOutCubic(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function normalizeLines(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 12) {
      fail('props.lines 必填，且必须包含 3–12 行字符串或 { text, note?, highlight? }');
    }
    return raw.map(function (entry, i) {
      if (typeof entry === 'string') {
        return { text: entry, note: '', highlight: false };
      }
      if (!entry || typeof entry !== 'object') {
        fail('props.lines[' + i + '] 必须是字符串或对象');
      }
      if (typeof entry.text !== 'string') {
        fail('props.lines[' + i + '].text 必须是字符串');
      }
      return {
        text: entry.text,
        note: optionalText(entry.note, 'lines[' + i + '].note', ''),
        highlight: Boolean(entry.highlight)
      };
    });
  }

  function normalizeSteps(raw, lines) {
    if (raw === undefined || raw === null) {
      var marked = [];
      for (var i = 0; i < lines.length; i += 1) {
        if (lines[i].highlight) marked.push({ line: i, note: lines[i].note || '' });
      }
      if (marked.length > 0) return marked;
      var last = lines.length - 1;
      var mid = Math.floor(last / 2);
      return [
        { line: 0, note: lines[0].note || '' },
        { line: mid, note: lines[mid].note || '' },
        { line: last, note: lines[last].note || '' }
      ];
    }
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 6) {
      fail('props.focusSteps 必须是长度 1–6 的数组');
    }
    return raw.map(function (st, idx) {
      if (typeof st === 'number') {
        if (!Number.isInteger(st) || st < 0 || st >= lines.length) {
          fail('props.focusSteps[' + idx + '] 行号越界');
        }
        return { line: st, note: lines[st].note || '' };
      }
      if (!st || typeof st !== 'object') fail('props.focusSteps[' + idx + '] 必须是整数或 { line, note? }');
      if (!Number.isInteger(st.line) || st.line < 0 || st.line >= lines.length) {
        fail('props.focusSteps[' + idx + '].line 行号越界');
      }
      return {
        line: st.line,
        note: optionalText(st.note, 'focusSteps[' + idx + '].note', lines[st.line].note || '')
      };
    });
  }

  KF.define('code-walk', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.6, variant: 'card' },

    doc: [
      '适用：科技/AI/编程口播中逐行拆解源码、Prompt 模板、JSON 配置或核心函数逻辑（相机放大并沿目标行平滑跟焦走读，读完拉回全景），约 3.6s。',
      '不适用：展示改前改后增删对比（改用 code-diff）或命令行交互执行回显（改用 terminal-window）。',
      '何时选哪个变体：',
      '  - card：默认玻璃代码窗，适合主舞台分屏/画中画展示完整代码段；',
      '  - transparent：轻透叠层，适合暗棚深底或叠在已带背景底床上。',
      'props：lines 必填 3–12 行（字符串或 { text, note?, highlight? }）；focusSteps 可选 1–6 项（0 起行号或 { line, note? }，缺省自动取 highlight 行或首中尾 3 行）；title / language / zoom（默认 1.28）可选。',
      '默认 dur：3.6。节奏：窗口与代码行依次落位 → 相机放大推进并沿 focusSteps 平滑滑动高亮带（非当前行压暗至 0.34）→ 末段拉回全景恢复全亮。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 3.6,
      variant: 'card',
      props: {
        title: 'director-router.ts',
        language: 'TS',
        lines: [
          { text: 'export function routeShot(cue: TranscriptCue) {' },
          { text: '  const intent = detectRhetoricIntent(cue.text);', highlight: true, note: '第一步：识别口播修辞意图' },
          { text: '  const layout = pickMirrorLayout(speakerFocus.x);' },
          { text: '  const asset = matchEvidenceAsset(cue, assets);', highlight: true, note: '第二步：实有素材优先走真实相机' },
          { text: '  const comp = rankCatalogWithRotation(intent);' },
          { text: '  return { layout, asset, comp, snapToBeat: true };', highlight: true, note: '第三步：联合绑定站位与重音踩拍' },
          { text: '}' }
        ]
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: 'system-prompt.md',
        language: 'PROMPT',
        lines: [
          { text: 'Role: Talking-Head Motion Director' },
          { text: 'Rule 1: One accent color per shot', highlight: true, note: '单镜单强调色克制' },
          { text: 'Rule 2: Zero dead freeze after beat' },
          { text: 'Rule 3: Align cues to word timestamps', highlight: true, note: '视觉节拍锁死人声词锚' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title', 'snippet.ts');
      var language = optionalText(props.language, 'language', 'CODE');
      var lines = normalizeLines(props.lines);
      var steps = normalizeSteps(props.focusSteps, lines);
      var zoom = typeof props.zoom === 'number' && Number.isFinite(props.zoom)
        ? Math.max(1.0, Math.min(1.6, props.zoom))
        : 1.26;

      var frame = el('div', 'frame');
      var win = el('div', 'win');

      var bar = el('div', 'bar');
      var dots = el('div', 'dots');
      dots.appendChild(el('span', 'dot dot-hot'));
      dots.appendChild(el('span', 'dot'));
      dots.appendChild(el('span', 'dot'));
      bar.appendChild(dots);
      bar.appendChild(el('span', 'title', title));
      bar.appendChild(el('span', 'lang', language));
      win.appendChild(bar);

      var viewport = el('div', 'viewport');
      var canvas = el('div', 'canvas');
      var band = el('div', 'band');
      canvas.appendChild(band);

      var rowEls = lines.map(function (ln, idx) {
        var row = el('div', 'row');
        row.appendChild(el('span', 'lno', String(idx + 1)));
        row.appendChild(el('span', 'text', ln.text));
        canvas.appendChild(row);
        return row;
      });

      viewport.appendChild(canvas);
      win.appendChild(viewport);

      var footer = el('div', 'footer');
      var noteEl = el('span', 'note', steps[0].note || title);
      var stepEl = el('span', 'step', '1 / ' + steps.length);
      footer.appendChild(noteEl);
      footer.appendChild(stepEl);
      win.appendChild(footer);

      frame.appendChild(win);
      ctx.root.appendChild(frame);

      return {
        win: win,
        canvas: canvas,
        band: band,
        rowEls: rowEls,
        steps: steps,
        lineCount: lines.length,
        zoom: zoom,
        noteEl: noteEl,
        stepEl: stepEl,
        ratio: ctx.ratio
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var rowCqw = n.ratio === '9:16' ? 5.8 : 3.1;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var winP = easeOutCubic(clamp01(u / 0.14));
        n.win.style.opacity = winP.toFixed(3);
        n.win.style.transform = 'translateY(' + lerp(16, 0, winP).toFixed(2) + 'px)';

        // Focus zoom envelope: zoom in [0.14..0.24], walk [0.24..0.82], pull back [0.82..0.95]
        var zoomInP = easeInOutCubic(clamp01((u - 0.14) / 0.10));
        var zoomOutP = easeInOutCubic(clamp01((u - 0.82) / 0.13));
        var focusWeight = zoomInP * (1 - zoomOutP);

        var stepCount = n.steps.length;
        var activeLine = n.steps[0].line;
        var activeStepIdx = 0;

        if (stepCount > 1 && u > 0.24) {
          var walkU = clamp01((u - 0.24) / 0.56);
          var segSpan = 1 / (stepCount - 1);
          var rawSeg = Math.min(stepCount - 2, Math.floor(walkU / segSpan));
          var segLocal = clamp01((walkU - rawSeg * segSpan) / segSpan);
          // Hold 48% on current step, glide smoothly over next 52%
          var glideP = easeInOutCubic(clamp01((segLocal - 0.48) / 0.52));
          activeLine = lerp(n.steps[rawSeg].line, n.steps[rawSeg + 1].line, glideP);
          activeStepIdx = glideP > 0.5 ? rawSeg + 1 : rawSeg;
        }

        var centerIdx = (n.lineCount - 1) * 0.5;
        var curScale = lerp(1, n.zoom, focusWeight);
        var shiftCqw = (centerIdx - activeLine) * rowCqw * 0.62 * focusWeight;

        n.canvas.style.transform = 'translateY(' + shiftCqw.toFixed(3) + 'cqw) scale(' + curScale.toFixed(4) + ')';
        n.band.style.opacity = (focusWeight * 0.95).toFixed(3);
        n.band.style.transform = 'translateY(' + (activeLine * rowCqw).toFixed(3) + 'cqw)';

        for (var i = 0; i < n.rowEls.length; i += 1) {
          var enterP = easeOutCubic(clamp01((u - (0.04 + i * 0.014)) / 0.12));
          var dist = Math.abs(i - activeLine);
          var spotlight = dist <= 0.65 ? 1 : lerp(1, 0.34, clamp01((dist - 0.65) / 0.9));
          var rowOp = enterP * lerp(1, spotlight, focusWeight);
          n.rowEls[i].style.opacity = rowOp.toFixed(3);
        }

        var stepObj = n.steps[activeStepIdx];
        if (focusWeight < 0.08 && u > 0.85) {
          n.noteEl.textContent = '全景总览 · 共 ' + n.lineCount + ' 行';
          n.stepEl.textContent = 'OVERVIEW';
        } else {
          n.noteEl.textContent = stepObj.note || ('第 ' + (stepObj.line + 1) + ' 行关键逻辑');
          n.stepEl.textContent = (activeStepIdx + 1) + ' / ' + stepCount;
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
