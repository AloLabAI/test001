/*
  kf-terminal-window：终端演示窗口（移植并重构自 cyxj-hyperframes/cc-window，MIT License）。
  窗口浮现 → 命令逐字键入 → 输出行 / Agent 调用依次展开并落位 → 底部状态条与进度条填充。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF terminal-window] 请先加载 kf.js');
  }

  var VALID_KINDS = { info: true, agent: true, done: true, item: true };

  function fail(message) {
    throw new Error('[KF terminal-window] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function validateLines(raw) {
    if (raw === undefined || raw === null) {
      return [];
    }
    if (!Array.isArray(raw) || raw.length > 5) {
      fail('props.lines 必须是最多 5 项的数组');
    }
    return raw.map(function (entry, i) {
      if (typeof entry === 'string') {
        return { kind: 'info', text: requiredText(entry, 'lines[' + i + ']'), tag: '', active: false };
      }
      if (!entry || typeof entry !== 'object') {
        fail('props.lines[' + i + '] 必须是字符串或对象');
      }
      var kind = entry.kind === undefined ? 'info' : entry.kind;
      if (typeof kind !== 'string' || !VALID_KINDS[kind]) {
        fail('props.lines[' + i + '].kind 只能是 info | agent | done | item');
      }
      var text = requiredText(entry.text, 'lines[' + i + '].text');
      var tag = optionalText(entry.tag, 'lines[' + i + '].tag', '');
      var active = Boolean(entry.active);
      return { kind: kind, text: text, tag: tag, active: active };
    });
  }

  function validateStatus(raw) {
    if (raw === undefined || raw === null) {
      return [];
    }
    if (!Array.isArray(raw) || raw.length > 4) {
      fail('props.status 必须是最多 4 项的数组');
    }
    return raw.map(function (seg, i) {
      if (!seg || typeof seg !== 'object') {
        fail('props.status[' + i + '] 必须是对象');
      }
      var label = requiredText(seg.label, 'status[' + i + '].label');
      var value = requiredText(seg.value, 'status[' + i + '].value');
      var bar = null;
      if (seg.bar !== undefined && seg.bar !== null) {
        if (typeof seg.bar !== 'number' || !isFinite(seg.bar) || seg.bar < 0 || seg.bar > 100) {
          fail('props.status[' + i + '].bar 必须是 0–100 的有限数字');
        }
        bar = seg.bar;
      }
      return {
        label: label,
        value: value,
        bar: bar,
        accent: Boolean(seg.accent)
      };
    });
  }

  KF.define('terminal-window', {
    variants: ['card', 'transparent', 'macro-follow'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：AI 工具、编程、CLI 工作流或命令执行演示（输入命令、执行回显、Agent 阶段完成与底部状态条），约 3.4s。',
      '不适用：普通观点清单（改用 checklist-pop）或纯多行代码走读（改用 code-walk）。',
      '何时选哪个变体：',
      '  - card（默认）：完整终端窗，适合常规命令输入 + 多行执行回显；',
      '  - transparent：去实体底盒通透终端，适合暗棚或底床叠加；',
      '  - macro-follow（光标锁定跟拍）：演示长命令逐字敲入时，相机 1.85× 锁死在移动光标上横向喂入字符，打完平滑拉回全景展露执行结果。',
      'props：command 必填字符串；title / prompt / macroFollow（布尔）可选；',
      '  lines 可选 0–5 项（字符串或 { kind: "info"|"agent"|"done"|"item", text, tag?, active? }）；',
      '  status 可选 0–4 项（{ label, value, bar?: 0..100, accent?: boolean }）。',
      '默认 dur：3.4。节奏：窗口浮入 → 命令确定性逐字输入（macro-follow 同步微距跟拍拉回）→ 输出行与状态条填充。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'claude — ~/ai-studio',
        prompt: '>',
        command: '/statusline --sync',
        lines: [
          { kind: 'agent', tag: 'statusline-setup', text: '检测本地上下文与工作区配置' },
          { kind: 'done', text: '已挂载 4 项状态指标 · 延迟 18ms' },
          { kind: 'info', text: '终端工作流就绪，可直接进入下一轮编排' }
        ],
        status: [
          { label: 'model', value: 'opus-4', accent: true },
          { label: 'ctx', value: '38%' },
          { label: 'tokens', value: '12.4k' },
          { label: 'quota', value: '42%', bar: 42, accent: true }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: 'cli — ~/release',
        prompt: '$',
        command: 'npm run validate:all',
        lines: [
          { kind: 'info', text: '执行 3 项发布前自动检查' },
          { kind: 'item', text: '① Schema 契约与时间轴校验通过', active: true },
          { kind: 'item', text: '② 皮肤令牌与零硬编码校验通过' },
          { kind: 'item', text: '③ 商用许可证与依赖红线通过' }
        ],
        status: [
          { label: 'mode', value: 'verify', accent: true },
          { label: 'checks', value: '3/3', bar: 100 }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title', 'terminal — ~/project');
      var promptText = optionalText(props.prompt, 'prompt', '>');
      var command = requiredText(props.command, 'command');
      var lines = validateLines(props.lines);
      var status = validateStatus(props.status);

      var frame = el('div', 'frame');
      var win = el('div', 'win');

      var bar = el('div', 'bar');
      var dots = el('div', 'dots');
      dots.appendChild(el('span', 'dot-a'));
      dots.appendChild(el('span', 'dot-b'));
      dots.appendChild(el('span', 'dot-c'));
      bar.appendChild(dots);
      bar.appendChild(el('p', 'title', title));
      bar.appendChild(el('span', 'spacer'));
      win.appendChild(bar);

      var body = el('div', 'body');
      var promptRow = el('div', 'prompt-row');
      promptRow.appendChild(el('span', 'prompt', promptText));
      var cmdWrap = el('span', 'cmd-wrap');
      var cmdEl = el('span', 'cmd', '');
      var cursorEl = el('span', 'cursor');
      cmdWrap.appendChild(cmdEl);
      cmdWrap.appendChild(cursorEl);
      promptRow.appendChild(cmdWrap);
      body.appendChild(promptRow);

      var lineNodes = [];
      if (lines.length > 0) {
        var linesWrap = el('div', 'lines');
        lines.forEach(function (item) {
          var row = el('div', 'line');
          if (item.kind === 'info') {
            row.classList.add('kf-terminal-window-line-info');
            row.appendChild(el('span', 'mark', '✓'));
            row.appendChild(el('span', 'line-text', item.text));
            lineNodes.push({ row: row, spinner: null, doneBadge: null });
          } else if (item.kind === 'agent') {
            var indicator = el('span', 'agent-indicator');
            var spinner = el('span', 'spinner');
            var doneBadge = el('span', 'done-badge', '✓');
            indicator.appendChild(spinner);
            indicator.appendChild(doneBadge);
            row.appendChild(indicator);
            if (item.tag) {
              row.appendChild(el('span', 'tag', item.tag));
            }
            row.appendChild(el('span', 'line-text', item.text));
            lineNodes.push({ row: row, spinner: spinner, doneBadge: doneBadge });
          } else if (item.kind === 'done') {
            row.appendChild(el('span', 'pipe', '└'));
            row.appendChild(el('span', 'line-text', item.text));
            lineNodes.push({ row: row, spinner: null, doneBadge: null });
          } else {
            if (item.active) {
              row.classList.add('kf-terminal-window-line-active');
            }
            row.appendChild(el('span', 'line-text', item.text));
            lineNodes.push({ row: row, spinner: null, doneBadge: null });
          }
          linesWrap.appendChild(row);
        });
        body.appendChild(linesWrap);
      }
      win.appendChild(body);

      var statusBar = null;
      var barFills = [];
      if (status.length > 0) {
        statusBar = el('div', 'status');
        status.forEach(function (seg) {
          var segEl = el('span', 'seg');
          if (seg.accent) {
            segEl.classList.add('kf-terminal-window-seg-accent');
          }
          segEl.appendChild(el('span', 'seg-dot'));
          segEl.appendChild(el('span', 'seg-label', seg.label));
          if (seg.bar !== null) {
            var track = el('span', 'seg-track');
            var fill = el('span', 'seg-fill');
            track.appendChild(fill);
            segEl.appendChild(track);
            barFills.push({ el: fill, ratio: seg.bar / 100 });
          }
          segEl.appendChild(el('span', 'seg-val', seg.value));
          statusBar.appendChild(segEl);
        });
        win.appendChild(statusBar);
      }

      frame.appendChild(win);
      ctx.root.appendChild(frame);

      return {
        win: win,
        cmdEl: cmdEl,
        cursorEl: cursorEl,
        commandChars: Array.from(command),
        lineNodes: lineNodes,
        statusBar: statusBar,
        barFills: barFills
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      // 1. 终端窗口浮现
      tl.fromTo(
        n.win,
        { opacity: 0, y: 20, filter: 'blur(8px)' },
        { opacity: 1, y: 0, filter: 'blur(0px)', duration: d(0.18), ease: 'power3.out' },
        t(0)
      );

      // 2. 命令行确定性逐字输入（支持正向、跳转、倒拖；macro-follow 时锁光标微距跟拍再拉回全景）
      var isMacro = ctx.variant === 'macro-follow' || Boolean(ctx.props.macroFollow);
      var typeClock = { progress: 0 };
      var totalChars = n.commandChars.length;
      function syncCommand() {
        var count = Math.max(0, Math.min(totalChars, Math.round(typeClock.progress * totalChars)));
        n.cmdEl.textContent = n.commandChars.slice(0, count).join('');
      }
      syncCommand();

      tl.fromTo(
        typeClock,
        { progress: 0 },
        { progress: 1, duration: d(isMacro ? 0.34 : 0.28), ease: 'none', onUpdate: syncCommand },
        t(0.12)
      );

      if (isMacro) {
        var camClock = { u: 0 };
        var syncMacroCam = function () {
          var u = camClock.u < 0 ? 0 : camClock.u > 1 ? 1 : camClock.u;
          // [0..0.12] zoom into caret, [0.12..0.46] pan left tracking typed chars, [0.54..0.72] pull back to 1x
          var zIn = Math.min(1, u / 0.12);
          var zOut = u <= 0.54 ? 0 : Math.min(1, (u - 0.54) / 0.18);
          var easeOut = function (x) { return 1 - Math.pow(1 - x, 3); };
          var easeInOut = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
          var activeZ = easeOut(zIn) * (1 - easeInOut(zOut));
          var typeFrac = u <= 0.12 ? 0 : Math.min(1, (u - 0.12) / 0.34);
          var sc = 1 + 0.78 * activeZ;
          var panPct = -Math.min(28, totalChars * 0.9) * typeFrac * activeZ;
          n.win.style.transform = 'translateX(' + panPct.toFixed(2) + '%) scale(' + sc.toFixed(4) + ')';
        };
        syncMacroCam();
        tl.fromTo(camClock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: syncMacroCam }, at);
      }

      tl.fromTo(
        n.cursorEl,
        { opacity: 0 },
        { opacity: 1, duration: d(0.06), ease: 'none' },
        t(0.1)
      );
      if (n.lineNodes.length > 0) {
        tl.to(
          n.cursorEl,
          { opacity: 0.25, duration: d(0.08), ease: 'power2.out' },
          t(0.42)
        );
      }

      // 3. 输出行依次揭示（agent 行含有限圈旋转 → done 对勾双层切换）
      var lineCount = n.lineNodes.length;
      if (lineCount > 0) {
        var lineBase = 0.44;
        var lineSpan = 0.3;
        var lineStep = lineCount > 1 ? lineSpan / (lineCount - 1) : 0;

        n.lineNodes.forEach(function (ln, i) {
          var s = lineBase + i * lineStep;
          tl.fromTo(
            ln.row,
            { opacity: 0, y: 12 },
            { opacity: 1, y: 0, duration: d(0.14), ease: 'power3.out' },
            t(s)
          );
          if (ln.spinner && ln.doneBadge) {
            tl.fromTo(
              ln.spinner,
              { opacity: 1, rotation: 0 },
              { opacity: 1, rotation: 360, duration: d(0.2), ease: 'none' },
              t(s)
            );
            tl.fromTo(
              ln.spinner,
              { opacity: 1 },
              { opacity: 0, duration: d(0.06), ease: 'power2.out' },
              t(Math.min(0.84, s + 0.18))
            );
            tl.fromTo(
              ln.doneBadge,
              { opacity: 0, scale: 0.6 },
              { opacity: 1, scale: 1, duration: d(0.1), ease: 'back.out(1.6)' },
              t(Math.min(0.84, s + 0.18))
            );
          }
        });
      }

      // 4. 底部状态条与进度条填充
      if (n.statusBar) {
        tl.fromTo(
          n.statusBar,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: d(0.14), ease: 'power3.out' },
          t(0.76)
        );
        n.barFills.forEach(function (bf, idx) {
          tl.fromTo(
            bf.el,
            { scaleX: 0 },
            { scaleX: bf.ratio, duration: d(0.16), ease: 'expo.out' },
            t(Math.min(0.84, 0.8 + idx * 0.04))
          );
        });
      }
    }
  });
})();
