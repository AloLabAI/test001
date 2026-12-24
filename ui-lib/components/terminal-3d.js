/*
  kf-terminal-3d：3D 空间终端巡航（2–4 窗散布 3D 空间 + 相机逆变换飞行 + 正弦拉远鼓包 + 透视网格地面）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) terminal-3d。
  纯单时钟确定性驱动：窗口/世界/SVG 地面与背光严格同构投影，飞行段施加方向模糊，静止段零开销。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF terminal-3d] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SPIN_GLYPHS = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

  function fail(msg) {
    throw new Error('[KF terminal-3d] ' + msg);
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

  function easeInOutSine(t) {
    return -(Math.cos(Math.PI * clamp01(t)) - 1) * 0.5;
  }

  function easeOutBack(t, s) {
    var x = clamp01(t) - 1;
    return 1 + (s + 1) * x * x * x + s * x * x;
  }

  function cubicBezier(x1, y1, x2, y2) {
    var cx = 3 * x1;
    var bx = 3 * (x2 - x1) - cx;
    var ax = 1 - cx - bx;
    var cy = 3 * y1;
    var by = 3 * (y2 - y1) - cy;
    var ay = 1 - cy - by;
    function sx(u) { return ((ax * u + bx) * u + cx) * u; }
    function sy(u) { return ((ay * u + by) * u + cy) * u; }
    function dx(u) { return (3 * ax * u + 2 * bx) * u + cx; }
    return function (t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      var u = t;
      for (var i = 0; i < 6; i += 1) {
        var err = sx(u) - t;
        if (Math.abs(err) < 1e-6) return sy(u);
        var d = dx(u);
        if (Math.abs(d) < 1e-6) break;
        u -= err / d;
        if (u < 0 || u > 1) break;
      }
      var lo = 0;
      var hi = 1;
      u = t;
      for (var j = 0; j < 20; j += 1) {
        var cur = sx(u);
        if (Math.abs(cur - t) < 1e-6) return sy(u);
        if (cur < t) lo = u;
        else hi = u;
        u = (lo + hi) * 0.5;
      }
      return sy(u);
    };
  }

  var EASE_SWIFT = cubicBezier(0.65, 0, 0.25, 1);
  var EASE_SNAPPY = cubicBezier(0.18, 0.92, 0.28, 1);

  // 确定性伪随机（禁止 Math.random）
  function seededRand(n) {
    var x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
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

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function normalizeLines(raw, winIdx) {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.length > 5) {
      fail('props.windows[' + winIdx + '].lines 必须是最多 5 项的数组');
    }
    return raw.map(function (entry, k) {
      var defaultAt = k * 4.5;
      if (typeof entry === 'string') {
        return {
          kind: 'text',
          mark: null,
          at: defaultAt,
          segs: [{ text: entry, cls: 'seg-val' }]
        };
      }
      if (!entry || typeof entry !== 'object') {
        fail('props.windows[' + winIdx + '].lines[' + k + '] 必须是字符串或对象');
      }
      var kind = optionalText(entry.kind, 'windows[' + winIdx + '].lines[' + k + '].kind', 'kv');
      var atF = typeof entry.at === 'number' && Number.isFinite(entry.at) && entry.at >= 0 ? entry.at : defaultAt;

      if (kind === 'progress') {
        var total = typeof entry.total === 'number' && Number.isFinite(entry.total) && entry.total >= 1
          ? Math.round(entry.total)
          : 24;
        return {
          kind: 'progress',
          at: atF,
          total: total,
          unit: optionalText(entry.unit, 'lines[' + k + '].unit', 'shots')
        };
      }
      if (kind === 'ready') {
        return {
          kind: 'ready',
          at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : Math.max(defaultAt, k * 4.8 + 1.5),
          badge: optionalText(entry.badge, 'lines[' + k + '].badge', 'READY'),
          text: requiredText(entry.text, 'windows[' + winIdx + '].lines[' + k + '].text')
        };
      }
      if (kind === 'done') {
        var tag = optionalText(entry.tag, 'lines[' + k + '].tag', 'DONE');
        var label = requiredText(entry.text, 'windows[' + winIdx + '].lines[' + k + '].text');
        var meta = optionalText(entry.meta, 'lines[' + k + '].meta', '');
        var segsDone = [
          { text: tag + '  ', cls: 'seg-ok' },
          { text: label, cls: 'seg-val' }
        ];
        if (meta) segsDone.push({ text: '  ' + meta, cls: 'seg-dim' });
        return { kind: 'done', mark: null, at: atF, segs: segsDone };
      }

      var mark = entry.mark === 'spin' || entry.mark === 'pass' ? entry.mark : null;
      var segs = [];
      if (typeof entry.key === 'string' && entry.key.length > 0) {
        var keyPad = entry.key;
        while (keyPad.length < 10) keyPad += ' ';
        segs.push({ text: keyPad + ' ', cls: entry.accentKey ? 'seg-ok' : 'seg-key' });
      }
      if (typeof entry.value === 'string' && entry.value.length > 0) {
        segs.push({ text: entry.value, cls: 'seg-val' });
      }
      if (typeof entry.dim === 'string' && entry.dim.length > 0) {
        segs.push({ text: ' ' + entry.dim, cls: 'seg-dim' });
      }
      if (segs.length === 0 && typeof entry.text === 'string' && entry.text.length > 0) {
        segs.push({ text: entry.text, cls: entry.accent ? 'seg-ok' : 'seg-val' });
      }
      if (segs.length === 0) {
        fail('props.windows[' + winIdx + '].lines[' + k + '] 至少需要 text 或 key/value');
      }
      return { kind: 'kv', mark: mark, at: atF, segs: segs };
    });
  }

  function validateWindows(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.windows 必填，且必须是包含 2–4 个终端窗口对象的数组');
    }
    return raw.map(function (w, i) {
      if (!w || typeof w !== 'object') {
        fail('props.windows[' + i + '] 必须是对象');
      }
      return {
        step: optionalText(w.step, 'windows[' + i + '].step', pad2(i + 1)),
        name: requiredText(w.name, 'windows[' + i + '].name'),
        path: optionalText(w.path, 'windows[' + i + '].path', '~/workspace'),
        shell: optionalText(w.shell, 'windows[' + i + '].shell', 'zsh'),
        command: requiredText(w.command, 'windows[' + i + '].command'),
        lines: normalizeLines(w.lines, i)
      };
    });
  }

  // 生成每字确定性抖动节奏（基础 ~1.15f/字 + 空格微停 0.6f）
  function buildCharTimes(cmd, seed) {
    var out = [];
    var t = 0;
    for (var k = 0; k < cmd.length; k += 1) {
      out.push(t);
      var ch = cmd.charAt(k);
      t += 0.75 + seededRand(seed * 31 + k) * 0.9 + (ch === ' ' ? 0.6 : 0);
    }
    return { times: out, end: t };
  }

  function buildPoses(count, isPortrait) {
    var xStep = isPortrait ? 1120 : 1500;
    var baseRy = isPortrait ? [18, -12, 20, -16] : [24, -14, 28, -18];
    var baseView = isPortrait ? [7, -6, 8, -7] : [9, -8, 10, -8];
    var baseZ = isPortrait ? [-160, 200, -140, 180] : [-220, 260, -160, 220];
    var baseY = isPortrait ? [-24, 26, -30, 22] : [-30, 30, -40, 24];

    var poses = [];
    var views = [];
    var centerOffset = (count - 1) * 0.5;
    for (var i = 0; i < count; i += 1) {
      poses.push({
        x: (i - centerOffset) * xStep,
        y: baseY[i % baseY.length],
        z: baseZ[i % baseZ.length],
        ry: baseRy[i % baseRy.length]
      });
      views.push(baseView[i % baseView.length]);
    }
    return { poses: poses, views: views };
  }

  KF.define('terminal-3d', {
    variants: ['stage', 'transparent'],
    defaults: { dur: 7.2, variant: 'stage' },

    doc: [
      '适用：AI 工具、CLI 工作流、构建部署或自动化三步命令的空间叙事演示——2–4 个终端窗散布 3D 空间，相机在窗间飞行并途中正弦拉远展露全貌，每站人手节奏敲命令、Braille 菊花/进度格/READY 高亮逐行输出，约 7.2s（2 窗可配 4.6–5.5s）。',
      '不适用：单条命令极速演示（改用 terminal-window）或源码逐行走读（改用 code-walk）。',
      '何时选哪个变体：',
      '  - stage（默认）：完整 3D 空间舞台（透视 SVG 地面网格 + 焦点窗背光与地面反光 + 后置巨型描边步骤号）；',
      '  - transparent：更轻透的半透明终端与柔和网格，适合直接叠在暗棚 studio-obsidian 或实拍氛围底床上。',
      'props：windows 必填 2–4 项数组 [{ step?, name, path?, shell?, command, lines: [...] }]；lines 支持字符串或对象（{ mark?: "spin"|"pass", key?, value?, dim?, accentKey? } / { kind: "progress", total?, unit? } / { kind: "done", tag?, text, meta? } / { kind: "ready", badge?, text }）；prompt（默认“❯”）、showGrid（默认 true）可选。',
      '默认 dur：7.2。节奏：开场推近首窗 → 站内打字+输出+读秒 → 窗间飞行（正弦拉远同框 + 横向速度模糊 + 景深动态收窄）→ 末站 ● READY 泛光收官并微推定格。'
    ].join('\n'),

    demo: {
      at: 0.1,
      dur: 7.2,
      variant: 'stage',
      props: {
        windows: [
          {
            step: '01',
            name: 'storyboard',
            path: '~/studio',
            command: 'studio init ep01',
            lines: [
              { mark: 'spin', key: 'theme', value: 'espresso-amber', dim: '· 16:9' },
              { mark: 'spin', key: 'shots', value: '18 recipe cards', dim: '· 3D' },
              { mark: 'spin', key: 'prosody', value: 'word-level cues', dim: '· 48kHz' },
              { mark: 'pass', key: 'ready', value: 'next: studio render', accentKey: true }
            ]
          },
          {
            step: '02',
            name: 'render',
            path: '~/studio',
            command: 'studio render ep01',
            lines: [
              { kind: 'progress', at: 0, total: 24, unit: 'shots' },
              { kind: 'done', at: 10, tag: 'DONE', text: 'act-1 / opening   ', meta: '08' },
              { kind: 'done', at: 14, tag: 'DONE', text: 'act-2 / showcase  ', meta: '10' },
              { kind: 'done', at: 18, tag: 'DONE', text: 'act-3 / outro     ', meta: '06' },
              { mark: 'pass', at: 24, key: '24 shots', value: '1080p · 30fps', accentKey: true }
            ]
          },
          {
            step: '03',
            name: 'export',
            path: '~/studio',
            command: 'studio export --mix',
            lines: [
              { mark: 'spin', key: 'master', value: 'voice + sfx', dim: '· -14 LUFS' },
              { mark: 'spin', key: 'encode', value: 'h264 · 1080p30' },
              { mark: 'spin', key: 'verify', value: '0 frame drop' },
              { kind: 'ready', badge: 'READY', text: 'ep01-final.mp4' }
            ]
          }
        ]
      }
    },

    demoAlt: {
      at: 0.1,
      dur: 5.2,
      variant: 'transparent',
      props: {
        windows: [
          {
            step: '01',
            name: 'capture',
            path: '~/demo',
            command: 'npm run capture-page',
            lines: [
              { mark: 'spin', key: 'viewport', value: '2x retina full-page' },
              { mark: 'spin', key: 'targets', value: '6 DOM rects locked' },
              { mark: 'pass', key: 'saved', value: 'assets/page.png', accentKey: true }
            ]
          },
          {
            step: '02',
            name: 'compile',
            path: '~/demo',
            command: 'npm run compile -- ep02',
            lines: [
              { kind: 'progress', total: 16, unit: 'clips' },
              { kind: 'done', tag: 'DONE', text: 'MIT timeline bundle', meta: '0 GSAP' },
              { kind: 'ready', badge: 'READY', text: 'dist-hf/index.html' }
            ]
          }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var isPortrait = ctx.ratio === '9:16';
      var windows = validateWindows(props.windows);
      var promptText = optionalText(props.prompt, 'prompt', '❯');
      var showGrid = props.showGrid === undefined ? true : Boolean(props.showGrid);

      // 虚拟 3D 坐标与 cqw 转换基数（严格同构：100cqw === VW）
      var VW = isPortrait ? 1080 : 1920;
      var VH = isPortrait ? 1920 : 1080;
      var CX = VW * 0.5;
      var CY = VH * 0.5;
      var UNIT = VW / 100;
      var PERSP = 1800;
      var WIN_W = isPortrait ? 920 : 1180;
      var WIN_H = isPortrait ? 650 : 620;
      var FLOOR_Y = isPortrait ? 560 : 480;
      var PULL_PEAK = isPortrait ? 1080 : 1220;
      var TILT_DEG = -4;

      var layout = buildPoses(windows.length, isPortrait);
      var poses = layout.poses;
      var views = layout.views;

      // Per-instance SVG 方向运动模糊滤镜
      var blurId = ctx.uid('blur');
      var defsSvg = document.createElementNS(SVG_NS, 'svg');
      defsSvg.setAttribute('class', 'kf-terminal-3d-defs');
      defsSvg.setAttribute('aria-hidden', 'true');
      defsSvg.setAttribute('data-layout-ignore', 'true');
      var defs = document.createElementNS(SVG_NS, 'defs');
      var filter = document.createElementNS(SVG_NS, 'filter');
      filter.setAttribute('id', blurId);
      filter.setAttribute('x', '-15%');
      filter.setAttribute('y', '-10%');
      filter.setAttribute('width', '130%');
      filter.setAttribute('height', '120%');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      var feBlur = document.createElementNS(SVG_NS, 'feGaussianBlur');
      feBlur.setAttribute('in', 'SourceGraphic');
      feBlur.setAttribute('stdDeviation', '0 0');
      filter.appendChild(feBlur);
      defs.appendChild(filter);
      defsSvg.appendChild(defs);
      ctx.root.appendChild(defsSvg);

      var frame = el('div', 'frame');
      var stage = el('div', 'stage');

      // 1. 空间背景：预分配固定 SVG 透视地面线段池 + 背光 + 地面反光
      var backdrop = el('div', 'backdrop');
      var floorLines = [];
      var floorSpecs = [];

      if (showGrid) {
        var floorSvg = document.createElementNS(SVG_NS, 'svg');
        floorSvg.setAttribute('class', 'kf-terminal-3d-floor');
        floorSvg.setAttribute('viewBox', '0 0 ' + VW + ' ' + VH);
        floorSvg.setAttribute('preserveAspectRatio', 'none');
        floorSvg.setAttribute('aria-hidden', 'true');
        var floorGroup = document.createElementNS(SVG_NS, 'g');
        floorGroup.setAttribute('class', 'kf-terminal-3d-floor-group');

        var CELL = 260;
        var SEGS = 6;
        var colHalf = isPortrait ? 9 : 12;
        for (var ci = -colHalf; ci <= colHalf; ci += 1) {
          for (var cs = 0; cs < SEGS; cs += 1) {
            var zA = lerp(-3200, 2200, cs / SEGS);
            var zB = lerp(-3200, 2200, (cs + 1) / SEGS);
            var lnC = document.createElementNS(SVG_NS, 'line');
            floorGroup.appendChild(lnC);
            floorLines.push(lnC);
            floorSpecs.push({ ax: ci * CELL, az: zA, bx: ci * CELL, bz: zB });
          }
        }
        for (var ri = -12; ri <= 8; ri += 1) {
          for (var rs = 0; rs < SEGS; rs += 1) {
            var xA = lerp(-3200, 3200, rs / SEGS);
            var xB = lerp(-3200, 3200, (rs + 1) / SEGS);
            var lnR = document.createElementNS(SVG_NS, 'line');
            floorGroup.appendChild(lnR);
            floorLines.push(lnR);
            floorSpecs.push({ ax: xA, az: ri * CELL, bx: xB, bz: ri * CELL });
          }
        }
        floorSvg.appendChild(floorGroup);
        backdrop.appendChild(floorSvg);
      }

      var backlights = [];
      var floorPools = [];
      for (var bi = 0; bi < windows.length; bi += 1) {
        var bl = el('div', 'backlight');
        backdrop.appendChild(bl);
        backlights.push(bl);
        var fp = el('div', 'pool');
        backdrop.appendChild(fp);
        floorPools.push(fp);
      }
      stage.appendChild(backdrop);

      // 2. 飞行模糊层 + 3D 相机 + 世界容器
      var blurLayer = el('div', 'blur-layer');
      var camera = el('div', 'camera');
      camera.style.perspective = (PERSP / UNIT).toFixed(3) + 'cqw';

      var world = el('div', 'world');

      var winNodes = windows.map(function (w, i) {
        var p = poses[i];

        // 后置巨型描边步骤号（z - 380 视差）
        var stepBg = el('div', 'step-bg', w.step);
        stepBg.style.left = ((-WIN_W * 0.5 - (isPortrait ? 55 : 115)) / UNIT).toFixed(3) + 'cqw';
        stepBg.style.top = ((-WIN_H * 0.5 - (isPortrait ? 180 : 250)) / UNIT).toFixed(3) + 'cqw';
        stepBg.style.transform =
          'translate3d(' + (p.x / UNIT).toFixed(3) + 'cqw, ' + (p.y / UNIT).toFixed(3) + 'cqw, ' + ((p.z - 380) / UNIT).toFixed(3) + 'cqw) ' +
          'rotateY(' + p.ry + 'deg)';
        world.appendChild(stepBg);

        // 终端窗容器
        var wrap = el('div', 'win-wrap');
        wrap.style.left = ((-WIN_W * 0.5) / UNIT).toFixed(3) + 'cqw';
        wrap.style.top = ((-WIN_H * 0.5) / UNIT).toFixed(3) + 'cqw';
        wrap.style.width = (WIN_W / UNIT).toFixed(3) + 'cqw';
        wrap.style.height = (WIN_H / UNIT).toFixed(3) + 'cqw';
        wrap.style.transform =
          'translate3d(' + (p.x / UNIT).toFixed(3) + 'cqw, ' + (p.y / UNIT).toFixed(3) + 'cqw, ' + (p.z / UNIT).toFixed(3) + 'cqw) ' +
          'rotateY(' + p.ry + 'deg)';

        var glowEl = el('div', 'win-glow');
        glowEl.setAttribute('aria-hidden', 'true');
        wrap.appendChild(glowEl);

        var winEl = el('div', 'win');

        // 标题栏
        var bar = el('div', 'bar');
        bar.appendChild(el('span', 'dot dot-hot'));
        bar.appendChild(el('span', 'dot'));
        bar.appendChild(el('span', 'dot'));
        bar.appendChild(el('span', 'bar-step', w.step));
        bar.appendChild(el('span', 'bar-name', w.name));
        bar.appendChild(el('span', 'bar-path', w.path + ' — ' + w.shell));
        winEl.appendChild(bar);

        // 命令行
        var cmdRow = el('div', 'cmd');
        cmdRow.appendChild(el('span', 'prompt', promptText + ' '));
        var cmdText = el('span', 'cmd-text', '');
        var caret = el('span', 'caret');
        cmdRow.appendChild(cmdText);
        cmdRow.appendChild(caret);
        winEl.appendChild(cmdRow);

        // 输出行
        var outBox = el('div', 'out');
        var pitchCqw = isPortrait ? 6.8 : 3.55;
        var lineCtrls = w.lines.map(function (ln, k) {
          var rowEl = el('div', 'line');
          rowEl.style.top = (k * pitchCqw + (ln.kind === 'ready' ? (isPortrait ? 1.4 : 0.8) : 0)).toFixed(3) + 'cqw';

          if (ln.kind === 'progress') {
            rowEl.classList.add('kf-terminal-3d-prog-wrap');
            var blocksWrap = el('div', 'prog-blocks');
            var blockCount = isPortrait ? Math.min(14, ln.total) : Math.min(20, ln.total);
            var cellEls = [];
            for (var c = 0; c < blockCount; c += 1) {
              var cell = el('span', 'prog-cell');
              blocksWrap.appendChild(cell);
              cellEls.push(cell);
            }
            var numEl = el('span', 'prog-num', '00');
            var totalEl = el('span', 'prog-total', '/ ' + ln.total + ' ' + ln.unit);
            rowEl.appendChild(blocksWrap);
            rowEl.appendChild(numEl);
            rowEl.appendChild(totalEl);
            outBox.appendChild(rowEl);
            return {
              kind: 'progress',
              at: ln.at,
              total: ln.total,
              el: rowEl,
              cellEls: cellEls,
              numEl: numEl
            };
          }

          if (ln.kind === 'ready') {
            rowEl.classList.add('kf-terminal-3d-ready-line');
            var pill = el('div', 'ready-pill');
            var rDot = el('span', 'ready-dot');
            pill.appendChild(rDot);
            pill.appendChild(el('span', 'ready-badge', ln.badge));
            var rText = el('span', 'ready-text', ln.text);
            rowEl.appendChild(pill);
            rowEl.appendChild(rText);
            outBox.appendChild(rowEl);
            return {
              kind: 'ready',
              at: ln.at,
              el: rowEl,
              rDot: rDot
            };
          }

          var markEl = null;
          if (ln.mark) {
            markEl = el('span', ln.mark === 'pass' ? 'mark mark-done' : 'mark', ln.mark === 'pass' ? '✓' : SPIN_GLYPHS[0]);
            rowEl.appendChild(markEl);
          }
          for (var si = 0; si < ln.segs.length; si += 1) {
            rowEl.appendChild(el('span', ln.segs[si].cls, ln.segs[si].text));
          }
          outBox.appendChild(rowEl);
          return {
            kind: ln.kind,
            mark: ln.mark,
            at: ln.at,
            el: rowEl,
            markEl: markEl
          };
        });

        winEl.appendChild(outBox);
        wrap.appendChild(winEl);
        world.appendChild(wrap);

        return {
          cmd: w.command,
          typing: buildCharTimes(w.command, i + 3),
          stepBg: stepBg,
          wrap: wrap,
          glowEl: glowEl,
          cmdText: cmdText,
          caret: caret,
          lineCtrls: lineCtrls
        };
      });

      camera.appendChild(world);
      blurLayer.appendChild(camera);
      stage.appendChild(blurLayer);

      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        isPortrait: isPortrait,
        VW: VW,
        VH: VH,
        CX: CX,
        CY: CY,
        UNIT: UNIT,
        PERSP: PERSP,
        FLOOR_Y: FLOOR_Y,
        PULL_PEAK: PULL_PEAK,
        TILT_DEG: TILT_DEG,
        poses: poses,
        views: views,
        blurId: blurId,
        feBlur: feBlur,
        blurLayer: blurLayer,
        world: world,
        floorLines: floorLines,
        floorSpecs: floorSpecs,
        backlights: backlights,
        floorPools: floorPools,
        winNodes: winNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.winNodes.length;

      // 按窗口数构建参考帧表（3 窗严格对齐上游 246f：站内 62f + 飞 30f + 站内 60f + 飞 30f + 末站 64f）
      var STAY_F = 62;
      var FLY_F = 30;
      var END_STAY_F = 64;
      var flyRanges = [];
      var typeStartF = [];
      var cursorF = 0;

      for (var w = 0; w < count; w += 1) {
        typeStartF.push(w === 0 ? 8 : cursorF + 2);
        var stayLen = w === count - 1 ? END_STAY_F : STAY_F;
        cursorF += stayLen;
        if (w < count - 1) {
          flyRanges.push([cursorF, cursorF + FLY_F]);
          cursorF += FLY_F;
        }
      }
      var TOTAL_F = cursorF;
      var endPushStart = TOTAL_F - 24;

      function camAt(f) {
        var s = 0;
        var pull = 260 * (1 - easeOutCubic(clamp01(f / 24)));
        for (var i = 0; i < flyRanges.length; i += 1) {
          var a = flyRanges[i][0];
          var b = flyRanges[i][1];
          var raw = clamp01((f - a) / Math.max(1, b - a));
          s += EASE_SWIFT(raw);
          pull += Math.sin(Math.PI * Math.pow(raw, 0.85)) * n.PULL_PEAK * (i % 2 === 0 ? 1 : 1.05);
        }
        pull -= 36 * easeInOutSine(clamp01((f - endPushStart) / 24));

        var maxIdx = Math.max(0, count - 2);
        var i0 = Math.min(maxIdx, Math.floor(s));
        var k = s - i0;
        var pa = n.poses[i0];
        var pb = n.poses[Math.min(count - 1, i0 + 1)];
        var pose = {
          x: lerp(pa.x, pb.x, k),
          y: lerp(pa.y, pb.y, k),
          z: lerp(pa.z, pb.z, k),
          ry: lerp(pa.ry, pb.ry, k)
        };
        var view = lerp(n.views[i0], n.views[Math.min(count - 1, i0 + 1)], k);
        return { s: s, pull: pull, pose: pose, yaw: view - pose.ry };
      }

      var txRad = (n.TILT_DEG * Math.PI) / 180;
      var cosTx = Math.cos(txRad);
      var sinTx = Math.sin(txRad);

      function projectPoint(cam, px, py, pz) {
        var x0 = px - cam.pose.x;
        var y0 = py - cam.pose.y;
        var z0 = pz - cam.pose.z;
        var tyRad = (cam.yaw * Math.PI) / 180;
        var cosTy = Math.cos(tyRad);
        var sinTy = Math.sin(tyRad);
        var x1 = x0 * cosTy + z0 * sinTy;
        var z1 = -x0 * sinTy + z0 * cosTy;
        var y2 = y0 * cosTx - z1 * sinTx;
        var z2 = y0 * sinTx + z1 * cosTx - cam.pull;
        return { x: x1, y: y2, z: z2 };
      }

      function toScreen(q) {
        var k = n.PERSP / (n.PERSP - q.z);
        return { x: n.CX + q.x * k, y: n.CY + q.y * k, k: k };
      }

      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var f = u * TOTAL_F;
        var cam = camAt(f);
        var vp = cam.pose;

        // 飞行段横向+纵向屏幕速度 → SVG 方向性运动模糊（静止段清零）
        var cPrev = camAt(Math.max(0, f - 0.5));
        var cNext = camAt(Math.min(TOTAL_F, f + 0.5));
        var kS = n.PERSP / (n.PERSP + cam.pull);
        var vx = Math.abs(cNext.pose.x - cPrev.pose.x) * kS;
        var vy = Math.abs(cNext.pose.y - cPrev.pose.y) * kS;
        var bx = vx < 1.2 ? 0 : Math.min(10, (vx - 1.0) * 0.14);
        var by = vy < 1.2 ? 0 : Math.min(4, (vy - 1.0) * 0.10);

        if (bx >= 0.16 || by >= 0.16) {
          n.feBlur.setAttribute('stdDeviation', bx.toFixed(2) + ' ' + by.toFixed(2));
          n.blurLayer.style.filter = 'url(#' + n.blurId + ')';
        } else {
          n.feBlur.setAttribute('stdDeviation', '0 0');
          n.blurLayer.style.filter = '';
        }

        // 相机逆变换（与 projectPoint 严格同构）
        n.world.style.transform =
          'translateZ(' + (-cam.pull / n.UNIT).toFixed(3) + 'cqw) ' +
          'rotateX(' + n.TILT_DEG + 'deg) ' +
          'rotateY(' + cam.yaw.toFixed(3) + 'deg) ' +
          'translate3d(' + (-vp.x / n.UNIT).toFixed(3) + 'cqw, ' + (-vp.y / n.UNIT).toFixed(3) + 'cqw, ' + (-vp.z / n.UNIT).toFixed(3) + 'cqw)';

        // 透视 SVG 地面网格更新
        var nearZ = n.PERSP - 140;
        for (var li = 0; li < n.floorLines.length; li += 1) {
          var spec = n.floorSpecs[li];
          var lineEl = n.floorLines[li];
          var pa = projectPoint(cam, spec.ax, n.FLOOR_Y, spec.az);
          var pb = projectPoint(cam, spec.bx, n.FLOOR_Y, spec.bz);
          if (pa.z > nearZ || pb.z > nearZ) {
            lineEl.setAttribute('stroke-opacity', '0');
            lineEl.setAttribute('x1', '0');
            lineEl.setAttribute('y1', '0');
            lineEl.setAttribute('x2', '0');
            lineEl.setAttribute('y2', '0');
          } else {
            var depth = n.PERSP - (pa.z + pb.z) * 0.5;
            var op = clamp01(1.22 - depth / 4100);
            if (op < 0.025) {
              lineEl.setAttribute('stroke-opacity', '0');
              lineEl.setAttribute('x1', '0');
              lineEl.setAttribute('y1', '0');
              lineEl.setAttribute('x2', '0');
              lineEl.setAttribute('y2', '0');
            } else {
              var sa = toScreen(pa);
              var sb = toScreen(pb);
              lineEl.setAttribute('x1', sa.x.toFixed(1));
              lineEl.setAttribute('y1', sa.y.toFixed(1));
              lineEl.setAttribute('x2', sb.x.toFixed(1));
              lineEl.setAttribute('y2', sb.y.toFixed(1));
              lineEl.setAttribute('stroke-opacity', (op * op).toFixed(3));
            }
          }
        }

        // 各站背光、地面反光、景深虚化、打字与输出
        var wide = clamp01(cam.pull / n.PULL_PEAK);

        for (var i = 0; i < count; i += 1) {
          var wn = n.winNodes[i];
          var pose = n.poses[i];
          var on = clamp01(1 - Math.abs(cam.s - i));
          var focus = clamp01(1 - Math.abs(cam.s - i) * 1.25 + wide * 0.45);
          var dofBlur = (1 - focus) * 2.8;

          // 投影背光
          var blEl = n.backlights[i];
          var qB = projectPoint(cam, pose.x, pose.y - 60, pose.z - 300);
          if (on < 0.02 || qB.z > n.PERSP - 200) {
            blEl.style.opacity = '0';
            blEl.style.left = '';
            blEl.style.top = '';
            blEl.style.width = '';
            blEl.style.height = '';
          } else {
            var sB = toScreen(qB);
            var bw = (2200 * sB.k) / n.UNIT;
            var bh = (1150 * sB.k) / n.UNIT;
            blEl.style.left = ((sB.x / n.UNIT) - bw * 0.5).toFixed(2) + 'cqw';
            blEl.style.top = (((sB.y / n.VH) * 100) - (bh * n.VW / n.VH) * 0.5).toFixed(2) + 'cqh';
            blEl.style.width = bw.toFixed(2) + 'cqw';
            blEl.style.height = bh.toFixed(2) + 'cqw';
            blEl.style.opacity = on.toFixed(3);
          }

          // 投影地面反光
          var fpEl = n.floorPools[i];
          var qF = projectPoint(cam, pose.x, n.FLOOR_Y, pose.z);
          if (on < 0.02 || qF.z > n.PERSP - 200) {
            fpEl.style.opacity = '0';
            fpEl.style.left = '';
            fpEl.style.top = '';
            fpEl.style.width = '';
            fpEl.style.height = '';
          } else {
            var sF = toScreen(qF);
            var fw = (1450 * sF.k) / n.UNIT;
            var fh = (250 * sF.k) / n.UNIT;
            fpEl.style.left = ((sF.x / n.UNIT) - fw * 0.5).toFixed(2) + 'cqw';
            fpEl.style.top = (((sF.y / n.VH) * 100) - (fh * n.VW / n.VH) * 0.5).toFixed(2) + 'cqh';
            fpEl.style.width = fw.toFixed(2) + 'cqw';
            fpEl.style.height = fh.toFixed(2) + 'cqw';
            fpEl.style.opacity = on.toFixed(3);
          }

          // 景深与焦点描边
          wn.stepBg.style.opacity = (0.28 + 0.72 * focus).toFixed(3);
          wn.glowEl.style.opacity = focus.toFixed(3);
          wn.wrap.style.opacity = (0.72 + 0.28 * focus).toFixed(3);
          if (dofBlur > 0.28) {
            wn.wrap.style.filter = 'blur(' + dofBlur.toFixed(2) + 'px) brightness(' + (0.68 + 0.32 * focus).toFixed(3) + ')';
          } else {
            wn.wrap.style.filter = '';
          }

          // 站内打字机（飞行中不打字，打字中常亮、待机 8f 半周期闪烁）
          var t0 = typeStartF[i];
          var tf = f - t0;
          var typed = 0;
          if (tf >= 0) {
            var times = wn.typing.times;
            for (var ci = 0; ci < times.length; ci += 1) {
              if (times[ci] <= tf) typed += 1;
              else break;
            }
          }
          wn.cmdText.textContent = wn.cmd.slice(0, typed);

          var enterF = t0 + wn.typing.end + 2;
          var isTyping = tf >= 0 && typed < wn.cmd.length;
          var blinkBase = tf < 0 ? f : Math.max(0, f - (t0 + wn.typing.end));
          var caretOn = isTyping || (Math.floor(blinkBase / 8) % 2 === 0);
          wn.caret.style.opacity = f < enterF + 1 ? (caretOn ? '0.95' : '0') : '0';

          // 输出行（回车后 2f 开始快速吐出）
          var out0 = enterF + 2;
          for (var lk = 0; lk < wn.lineCtrls.length; lk += 1) {
            var lc = wn.lineCtrls[lk];
            var lt = f - (out0 + lc.at);
            var p = EASE_SNAPPY(clamp01(lt / 6));
            if (lt <= 0) {
              lc.el.style.opacity = '0';
              lc.el.style.transform = 'translateX(-0.6cqw)';
              if (lc.kind === 'ready' && lc.rDot) {
                lc.rDot.style.opacity = '';
              }
              if (lc.kind === 'progress') {
                lc.numEl.textContent = '00';
                for (var pc0 = 0; pc0 < lc.cellEls.length; pc0 += 1) {
                  lc.cellEls[pc0].classList.remove('kf-terminal-3d-prog-cell-on');
                }
              } else if (lc.markEl && lc.mark === 'spin') {
                lc.markEl.textContent = SPIN_GLYPHS[0];
                lc.markEl.classList.remove('kf-terminal-3d-mark-done');
              }
              continue;
            }

            var shiftX = (1 - p) * -0.55;
            if (lc.kind === 'ready') {
              var pop = easeOutBack(clamp01(lt / 14), 1.7);
              var sc = lerp(0.93, 1, pop);
              var pulse = 0.5 + 0.5 * Math.cos(Math.max(0, lt) / 5.5);
              lc.el.style.opacity = clamp01(p * 1.8).toFixed(3);
              lc.el.style.transform = 'translateX(' + shiftX.toFixed(3) + 'cqw) scale(' + sc.toFixed(4) + ')';
              lc.rDot.style.opacity = (0.4 + 0.6 * pulse).toFixed(3);
            } else {
              lc.el.style.opacity = clamp01(p * 1.8).toFixed(3);
              lc.el.style.transform = 'translateX(' + shiftX.toFixed(3) + 'cqw)';
            }

            if (lc.kind === 'progress') {
              var prog = easeOutCubic(clamp01(lt / 20));
              var filledVal = Math.round(prog * lc.total);
              var filledCells = Math.round(prog * lc.cellEls.length);
              lc.numEl.textContent = pad2(filledVal);
              for (var pc = 0; pc < lc.cellEls.length; pc += 1) {
                lc.cellEls[pc].classList.toggle('kf-terminal-3d-prog-cell-on', pc < filledCells);
              }
            } else if (lc.markEl && lc.mark === 'spin') {
              var done = lt > 6;
              lc.markEl.textContent = done ? '✓' : SPIN_GLYPHS[Math.floor(lt * 1.5) % SPIN_GLYPHS.length];
              lc.markEl.classList.toggle('kf-terminal-3d-mark-done', done);
            }
          }
        }
      }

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
