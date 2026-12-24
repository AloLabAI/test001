/*
  kf-true-focus：逐词光学对焦与四角取景框切焦卡（brackets / card / pill）。
  核心机制：2–6 个核心词或短语居中铺开，四角 L 型取景括号随口播节拍（或均匀时间轴）以解析阻尼弹簧在词间平滑飞掠咬合；
  当前对焦词清晰锐利并呈现强调色重音，其余词平滑进入景深光学模糊与退暗，全程纯时间轴确定性驱动，可任意前后拖动与倒拖。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF true-focus] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF true-focus] ' + msg);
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

  // 解析阻尼弹簧（轻盈过冲后自然咬合，确定性无状态）
  function spring01(u) {
    var t = clamp01(u);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var zeta = 0.72;
    var w0 = 9.2;
    var sq = Math.sqrt(1 - zeta * zeta);
    var wd = w0 * sq;
    var val = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + (zeta / sq) * Math.sin(wd * t));
    if (t > 0.82) {
      var tail = clamp01((t - 0.82) / 0.18);
      val = lerp(val, 1, tail * tail * (3 - 2 * tail));
    }
    return val;
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function optionalNumber(value, field, fallback, min, max) {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('props.' + field + ' 必须是有限数字');
    }
    if (value < min || value > max) {
      fail('props.' + field + ' 必须落在 [' + min + ', ' + max + ']');
    }
    return value;
  }

  function normalizeWords(p) {
    var raw = null;
    if (p.words !== undefined) {
      if (!Array.isArray(p.words)) {
        fail('props.words 必须是字符串数组');
      }
      raw = p.words.map(function (w, idx) {
        if (typeof w !== 'string' || !w.trim()) {
          fail('props.words[' + idx + '] 必须是非空字符串');
        }
        return w.trim();
      });
    } else if (typeof p.sentence === 'string' && p.sentence.trim()) {
      raw = p.sentence.trim().split(/\s+/).filter(Boolean);
    } else {
      fail('props.words 或 props.sentence 至少需填一项（2–6 个词）');
    }

    if (raw.length < 2 || raw.length > 6) {
      fail('词项总数必须是 2–6 个（当前为 ' + raw.length + ' 个）');
    }
    return raw;
  }

  KF.define('true-focus', {
    variants: ['brackets', 'card', 'pill'],
    defaults: { dur: 3.2, variant: 'brackets' },

    doc: [
      '适用：口播强调 2–6 个并列核心关键词、方法论要素或短句逐词重音（四角取景框依次飞掠咬合，非焦点词进入光学失焦），约 3.2s。',
      '不适用：超过 6 个词或单条超过 8 字的长句说明；二元误区反转请用 myth-vs-fact。',
      '何时选哪个变体：',
      '  - brackets：无底盒极简四角 L 型取景括号，适合网格底或真人侧边负空间；',
      '  - card：带面板底盒的标准定调卡，适合主舞台 B-roll 与画中画；',
      '  - pill：完整细线强调框 + 柔和微光底，适合轻快现代节奏。',
      'props：words（推荐，2–6 个中文/英文短词数组）或 sentence（空格分词字符串）二选一必填；kicker / note 可选（留空隐藏）；blurAmount 可选 0–12（默认 4.5）；focusScale 可选 1–1.25（默认 1.04）；unfocusedOpacity 可选 0.1–1（默认 0.38）；highlightFocus 可选布尔（默认 true）；order 可选 "sequential" | "reverse"（默认 "sequential"）；cues 可选各词切焦相对秒数数组（严格升序且落在 [0, dur]）。',
      '默认 dur：3.2。节奏：词组入场并咬合首词 → 取景框以阻尼弹簧逐词飞掠切焦 → 末词锁定定格。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 3.2,
      variant: 'brackets',
      props: {
        kicker: 'TRUE FOCUS',
        words: ['选题钩子', '信息密度', '视听节奏'],
        note: '三条同时在线，才是一条真正能跑完播的口播'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 3.2,
      variant: 'card',
      props: {
        kicker: 'CORE ENGINE',
        sentence: 'True Focus Motion',
        blurAmount: 5,
        unfocusedOpacity: 0.34,
        cues: [0.35, 1.35, 2.35]
      }
    },

    build: function (ctx) {
      var p = ctx.props || {};
      var words = normalizeWords(p);
      var kicker = optionalText(p.kicker, 'kicker', '');
      var note = optionalText(p.note, 'note', '');
      var blurAmount = optionalNumber(p.blurAmount, 'blurAmount', 4.5, 0, 12);
      var focusScale = optionalNumber(p.focusScale, 'focusScale', 1.04, 1, 1.25);
      var unfocusedOpacity = optionalNumber(p.unfocusedOpacity, 'unfocusedOpacity', 0.38, 0.1, 1);
      var highlightFocus = p.highlightFocus === undefined ? true : Boolean(p.highlightFocus);
      var order = optionalText(p.order, 'order', 'sequential');
      if (order !== 'sequential' && order !== 'reverse') {
        fail('props.order 仅支持 "sequential" | "reverse"');
      }

      var cues = null;
      if (p.cues !== undefined) {
        if (!Array.isArray(p.cues) || p.cues.length !== words.length) {
          fail('props.cues 长度必须等于词项总数 (' + words.length + ')');
        }
        cues = p.cues.map(function (v, idx) {
          var n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > ctx.dur) {
            fail('props.cues[' + idx + '] 必须落在 [0, dur]');
          }
          if (idx > 0 && n <= Number(p.cues[idx - 1])) {
            fail('props.cues 必须严格升序');
          }
          return n;
        });
      }

      var frame = ctx.el('div', 'frame');
      var shell = ctx.el('div', 'shell');

      var kickerEl = null;
      if (kicker) {
        kickerEl = ctx.el('div', 'kicker', kicker);
        shell.appendChild(kickerEl);
      }

      var stage = ctx.el('div', 'stage');

      var reticle = ctx.el('div', 'reticle');
      var reticleBox = ctx.el('div', 'reticle-box');
      reticle.appendChild(reticleBox);
      ['tl', 'tr', 'bl', 'br'].forEach(function (pos) {
        var corner = ctx.el('span', 'corner');
        corner.classList.add('kf-true-focus-corner-' + pos);
        reticle.appendChild(corner);
      });
      stage.appendChild(reticle);

      var wordEls = [];
      var baseEls = [];
      var hotEls = [];
      words.forEach(function (w) {
        var item = ctx.el('span', 'word');
        var base = ctx.el('span', 'word-base', w);
        var hot = ctx.el('span', 'word-hot', w);
        hot.setAttribute('aria-hidden', 'true');
        item.appendChild(base);
        item.appendChild(hot);
        stage.appendChild(item);
        wordEls.push(item);
        baseEls.push(base);
        hotEls.push(hot);
      });
      shell.appendChild(stage);

      var dotsWrap = ctx.el('div', 'dots');
      var dotEls = words.map(function () {
        var d = ctx.el('span', 'dot');
        dotsWrap.appendChild(d);
        return d;
      });
      shell.appendChild(dotsWrap);

      var noteEl = null;
      if (note) {
        noteEl = ctx.el('p', 'note', note);
        shell.appendChild(noteEl);
      }

      frame.appendChild(shell);
      ctx.root.appendChild(frame);

      var sequence = words.map(function (_w, i) { return i; });
      if (order === 'reverse') {
        sequence.reverse();
      }

      return {
        shell: shell,
        stage: stage,
        reticle: reticle,
        wordEls: wordEls,
        baseEls: baseEls,
        hotEls: hotEls,
        dotEls: dotEls,
        noteEl: noteEl,
        words: words,
        sequence: sequence,
        cues: cues,
        blurAmount: blurAmount,
        focusScale: focusScale,
        unfocusedOpacity: unfocusedOpacity,
        highlightFocus: highlightFocus
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.words.length;
      var seq = n.sequence;

      var starts = n.cues
        ? n.cues.slice()
        : seq.map(function (_wordIdx, step) {
            var lead = Math.min(0.32, dur * 0.12);
            var usable = Math.max(0.4, dur - lead - Math.min(0.48, dur * 0.16));
            return lead + (step / count) * usable;
          });

      var enterDur = Math.min(0.34, dur * 0.14);
      var moveDur = Math.min(0.42, Math.max(0.18, dur / (count * 2.1)));

      // 惰性缓存各词相对 stage 的几何框（仅在尺寸变化或首次测量时读取一次，避免每帧回流）
      var cachedStageW = -1;
      var cachedStageH = -1;
      var cachedRects = null;

      function getRects() {
        var sw = n.stage.offsetWidth || 0;
        var sh = n.stage.offsetHeight || 0;
        if (cachedRects && sw === cachedStageW && sh === cachedStageH && sw > 0) {
          return cachedRects;
        }
        cachedStageW = sw;
        cachedStageH = sh;
        cachedRects = n.wordEls.map(function (el, idx) {
          var w = el.offsetWidth || 0;
          var h = el.offsetHeight || 0;
          if (w > 0 && h > 0) {
            return { x: el.offsetLeft, y: el.offsetTop, w: w, h: h };
          }
          // 无头非渲染环境下的确定性几何兜底
          var estW = 120;
          var estH = 56;
          return { x: idx * 140, y: 0, w: estW, h: estH };
        });
        return cachedRects;
      }

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var rects = getRects();

        // 1. 整体容器入场
        var shellP = easeOutCubic(clamp01(s / Math.max(0.08, enterDur)));
        n.shell.style.opacity = shellP.toFixed(3);
        n.shell.style.transform = 'translateY(' + ((1 - shellP) * 16).toFixed(2) + 'px)';

        // 2. 判定当前步骤与切焦插值进度
        var stepIdx = 0;
        for (var i = 0; i < count; i += 1) {
          if (s >= starts[i]) stepIdx = i;
        }

        var prevStep = stepIdx > 0 ? stepIdx - 1 : 0;
        var transP = 1;
        if (stepIdx > 0) {
          transP = spring01((s - starts[stepIdx]) / Math.max(0.08, moveDur));
        }

        var fromWord = seq[prevStep];
        var toWord = seq[stepIdx];
        var fromR = rects[fromWord];
        var toR = rects[toWord];

        // 3. 四角取景框位置、宽高与呼吸缩放
        var lockInP = spring01((s - Math.max(0, starts[0] - enterDur * 0.5)) / Math.max(0.14, moveDur * 0.9));
        var rx = lerp(fromR.x, toR.x, transP);
        var ry = lerp(fromR.y, toR.y, transP);
        var rw = lerp(fromR.w, toR.w, transP);
        var rh = lerp(fromR.h, toR.h, transP);

        var padExtra = (1 - lockInP) * 14;
        var flightBreath = stepIdx > 0 ? Math.sin(clamp01((s - starts[stepIdx]) / Math.max(0.08, moveDur)) * Math.PI) * 0.05 : 0;
        var retScale = 1 + flightBreath + (1 - lockInP) * 0.12;
        var retOp = clamp01(shellP * 1.15);

        n.reticle.style.opacity = retOp.toFixed(3);
        n.reticle.style.width = Math.max(8, rw + padExtra * 2).toFixed(2) + 'px';
        n.reticle.style.height = Math.max(8, rh + padExtra * 2).toFixed(2) + 'px';
        n.reticle.style.transform =
          'translate(' + (rx - padExtra).toFixed(2) + 'px, ' + (ry - padExtra).toFixed(2) + 'px) scale(' + retScale.toFixed(4) + ')';

        // 4. 每个词的景深模糊、透明度、微缩放与双层强调色交叉淡入
        var linearT = stepIdx > 0
          ? easeOutCubic(clamp01((s - starts[stepIdx]) / Math.max(0.08, moveDur * 0.78)))
          : lockInP;

        for (var k = 0; k < count; k += 1) {
          var focusWeight = 0;
          if (k === toWord && k === fromWord) {
            focusWeight = lockInP;
          } else if (k === toWord) {
            focusWeight = linearT;
          } else if (k === fromWord) {
            focusWeight = 1 - linearT;
          } else {
            focusWeight = 0;
          }

          var blurPx = (1 - focusWeight) * n.blurAmount;
          var op = lerp(n.unfocusedOpacity, 1, focusWeight);
          var sc = lerp(1, n.focusScale, focusWeight);

          var wEl = n.wordEls[k];
          wEl.style.filter = blurPx > 0.05 ? 'blur(' + blurPx.toFixed(2) + 'px)' : 'none';
          wEl.style.opacity = op.toFixed(3);
          wEl.style.transform = 'scale(' + sc.toFixed(4) + ')';

          if (n.highlightFocus) {
            n.hotEls[k].style.opacity = focusWeight.toFixed(3);
            n.baseEls[k].style.opacity = (1 - focusWeight * 0.92).toFixed(3);
          } else {
            n.hotEls[k].style.opacity = '0';
            n.baseEls[k].style.opacity = '1';
          }
        }

        // 5. 底部进度点与收尾短注
        for (var d = 0; d < count; d += 1) {
          n.dotEls[d].classList.toggle('is-active', d === stepIdx);
        }

        if (n.noteEl) {
          var noteStart = Math.min(dur * 0.72, starts[count - 1] + 0.08);
          var noteP = easeOutCubic(clamp01((s - noteStart) / Math.max(0.14, Math.min(0.36, dur - noteStart))));
          n.noteEl.style.opacity = noteP.toFixed(3);
          n.noteEl.style.transform = 'translateY(' + ((1 - noteP) * 10).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
