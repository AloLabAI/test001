/*
  kf-archive-stamp：纪录片风等宽打字机时间/地点档案戳。
  独立用于历史回溯、事件时间轴起点、地点背景交待，零随机数完全确定性。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF archive-stamp] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF archive-stamp] ' + msg);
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

  function requiredText(v, field) {
    if (typeof v !== 'string' || !v.trim()) fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
  }

  KF.define('archive-stamp', {
    variants: ['editorial', 'terminal', 'transparent'],
    defaults: { dur: 2.4, variant: 'editorial' },

    doc: [
      '适用：口播回溯历史年份、日期、发生地点或案件/产品发布背景时的纪录片风等宽打字机档案戳（如“2023.11 · 旧金山”），约 2.4s。',
      '不适用：开篇大标题钩子（改用 title-card / clean-heading）或人物身份头衔（改用 lower-third）。',
      '何时选哪个变体：',
      '  - editorial：带左侧强调色竖条与轻纸感面板，适合商业/观点/传记类时间背景交待；',
      '  - terminal：偏暗冷终端日志卡片感，适合硬核科技/AI 发展史时间节点；',
      '  - transparent：无底盒纯左竖线，适合直接浮在实拍或人物侧边负空间。',
      'props：timestamp 必填时间/档案主行；location 可选地点短语；sub 可选一句话背景副注；tag 可选顶部英文微标（默认 ARCHIVE）。',
      '默认 dur：2.4。节奏：档案盒轻显 → 等宽主行带自然停顿节奏逐字敲出 + 方块光标闪烁 → 分割线展开 + 地点与副注延迟浮入。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.4,
      variant: 'editorial',
      props: {
        tag: 'ARCHIVE · CASE 01',
        timestamp: '2024.06 · SAN FRANCISCO',
        location: '旧金山 · 某 12 人 AI 实验室',
        sub: '第一版自动化剪辑原型在这里诞生'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 2.2,
      variant: 'transparent',
      props: {
        tag: 'TIMELINE',
        timestamp: '2026-12-22 09:00',
        location: '线上发布',
        sub: '新版本正式开放下载'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var timestamp = requiredText(props.timestamp, 'timestamp');
      var location = optionalText(props.location, 'location', '');
      var sub = optionalText(props.sub, 'sub', '');
      var tag = optionalText(props.tag, 'tag', 'ARCHIVE');

      var frame = el('div', 'frame');
      var box = el('div', 'box');

      var meta = el('div', 'meta');
      meta.appendChild(el('span', 'dot'));
      meta.appendChild(el('span', 'tag', tag));
      box.appendChild(meta);

      var mainRow = el('div', 'main-row');
      var typedEl = el('span', 'typed', '');
      var caretEl = el('span', 'caret');
      caretEl.setAttribute('aria-hidden', 'true');
      mainRow.appendChild(typedEl);
      mainRow.appendChild(caretEl);
      box.appendChild(mainRow);

      var rule = el('div', 'rule');
      rule.hidden = !location && !sub;
      box.appendChild(rule);

      var subRow = el('div', 'sub-row');
      subRow.hidden = !location && !sub;
      var locEl = el('span', 'loc', location);
      locEl.hidden = !location;
      var subEl = el('span', 'sub', sub);
      subEl.hidden = !sub;
      subRow.appendChild(locEl);
      subRow.appendChild(subEl);
      box.appendChild(subRow);

      frame.appendChild(box);
      ctx.root.appendChild(frame);

      // Deterministic non-uniform char timing curve (zero Math.random)
      var chars = Array.from(timestamp);
      var weights = chars.map(function (ch, idx) {
        var base = (ch === ' ' || ch === '·' || ch === '-' || ch === '.') ? 1.5 : 1.0;
        var cadence = 0.82 + 0.36 * (0.5 + 0.5 * Math.sin(idx * 2.17 + 0.6));
        return base * cadence;
      });
      var totalW = 0;
      var cum = weights.map(function (w) {
        totalW += w;
        return totalW;
      });

      return {
        box: box,
        typedEl: typedEl,
        caretEl: caretEl,
        rule: rule,
        subRow: subRow,
        chars: chars,
        cum: cum,
        totalW: Math.max(1, totalW)
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var boxP = easeOutCubic(clamp01(u / 0.14));
        n.box.style.opacity = boxP.toFixed(3);
        n.box.style.transform = 'translateX(' + lerp(-14, 0, boxP).toFixed(2) + 'px)';

        // Type main archival line across [0.08 .. 0.54]
        var typeP = clamp01((u - 0.08) / 0.46);
        var targetW = typeP * n.totalW;
        var shown = 0;
        for (var i = 0; i < n.cum.length; i += 1) {
          if (targetW >= n.cum[i] * 0.999) shown = i + 1;
        }
        if (typeP >= 0.999) shown = n.chars.length;
        n.typedEl.textContent = n.chars.slice(0, shown).join('');

        // Caret stays solid while typing, blinks 3 times after finish, then hides cleanly
        var caretOp = 0;
        if (u < 0.08) {
          caretOp = 0;
        } else if (u <= 0.54) {
          caretOp = 1;
        } else if (u <= 0.88) {
          var blinkStep = Math.floor((u - 0.54) / 0.06);
          caretOp = blinkStep % 2 === 0 ? 1 : 0.15;
        } else {
          caretOp = 0;
        }
        n.caretEl.style.opacity = caretOp.toFixed(2);

        if (!n.rule.hidden) {
          var ruleP = easeOutCubic(clamp01((u - 0.56) / 0.16));
          n.rule.style.transform = 'scaleX(' + ruleP.toFixed(4) + ')';
        }
        if (!n.subRow.hidden) {
          var subP = easeOutCubic(clamp01((u - 0.64) / 0.20));
          n.subRow.style.opacity = subP.toFixed(3);
          n.subRow.style.transform = 'translateY(' + lerp(8, 0, subP).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
