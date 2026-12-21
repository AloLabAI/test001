(function () {
  'use strict';

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }
  function easeInCubic(t) { var x = clamp01(t); return x * x * x; }

  KF.define('word-slot-cycle', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },
    doc: [
      '适用：口播列举“不管是 A、B 还是 C”或句干固定、句尾关键词胶囊随语速滚动轮换并锁定终词。',
      '不适用：超过 6 个词条或单个词条超过 8 字的长句说明。',
      'props：{ prefix: 必填前句干, words: 必填 2–6 个轮换短词数组, suffix?: 可选后句干, kicker?: 可选顶部微标, note?: 可选总结短注, cues?: 可选各词切换相对秒数数组 }。',
      '留空隐藏：suffix / kicker / note 留空时自动隐藏。',
      '默认 dur：3.0s。',
      '节奏：总时长内各词槽顺滑纵向滚动切换，末词锁定并微弹收束，支持可选 cues 严格对齐口播词锚。'
    ].join('\n'),
    demo: {
      at: 0.1,
      dur: 3.0,
      variant: 'card',
      props: {
        kicker: 'ONE WORKFLOW',
        prefix: '一套分镜搞定',
        words: ['字幕排版', '镜头站位', '动效节拍', '音频混音'],
        suffix: '',
        note: '全流程一次编译，零反复手工对齐'
      }
    },
    demoAlt: {
      at: 0.1,
      dur: 3.2,
      variant: 'transparent',
      props: {
        prefix: 'AI 真正改变的是',
        words: ['信息密度', '迭代速度', '创作门槛'],
        suffix: '的上限',
        cues: [0.35, 1.25, 2.15]
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      var prefix = typeof p.prefix === 'string' ? p.prefix.trim() : '';
      var suffix = typeof p.suffix === 'string' ? p.suffix.trim() : '';
      if (!prefix && !suffix) {
        throw new Error('[KF word-slot-cycle] props.prefix 或 props.suffix 至少需填一项');
      }
      if (!Array.isArray(p.words) || p.words.length < 2 || p.words.length > 6) {
        throw new Error('[KF word-slot-cycle] props.words 必须是 2–6 个非空短词数组');
      }
      var words = p.words.map(function (w, i) {
        if (typeof w !== 'string' || !w.trim()) {
          throw new Error('[KF word-slot-cycle] props.words[' + i + '] 必须是非空字符串');
        }
        return w.trim();
      });

      var cues = null;
      if (p.cues !== undefined) {
        if (!Array.isArray(p.cues) || p.cues.length !== words.length) {
          throw new Error('[KF word-slot-cycle] props.cues 长度必须等于 props.words');
        }
        cues = p.cues.map(function (v, idx) {
          var n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > ctx.dur) {
            throw new Error('[KF word-slot-cycle] props.cues[' + idx + '] 必须落在 [0, dur]');
          }
          if (idx > 0 && n <= Number(p.cues[idx - 1])) {
            throw new Error('[KF word-slot-cycle] props.cues 必须严格升序');
          }
          return n;
        });
      }

      var frame = ctx.el('div', 'frame');
      var card = ctx.el('div', 'card');

      var kickerEl = null;
      if (typeof p.kicker === 'string' && p.kicker.trim()) {
        kickerEl = ctx.el('div', 'kicker', p.kicker.trim());
        card.appendChild(kickerEl);
      }

      var line = ctx.el('div', 'line');
      if (prefix) {
        line.appendChild(ctx.el('span', 'stem', prefix));
      }

      var win = ctx.el('span', 'window');
      var longest = words.reduce(function (a, b) { return b.length > a.length ? b : a; }, words[0]);
      var ghost = ctx.el('span', 'ghost', longest);
      ghost.setAttribute('aria-hidden', 'true');
      win.appendChild(ghost);

      var wordEls = words.map(function (w) {
        var el = ctx.el('span', 'word', w);
        win.appendChild(el);
        return el;
      });
      line.appendChild(win);

      if (suffix) {
        line.appendChild(ctx.el('span', 'stem', suffix));
      }
      card.appendChild(line);

      var dotsWrap = ctx.el('div', 'dots');
      var dotEls = words.map(function () {
        var d = ctx.el('span', 'dot');
        dotsWrap.appendChild(d);
        return d;
      });
      card.appendChild(dotsWrap);

      var subEl = null;
      if (typeof p.note === 'string' && p.note.trim()) {
        subEl = ctx.el('p', 'sub', p.note.trim());
        card.appendChild(subEl);
      }

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        win: win,
        wordEls: wordEls,
        dotEls: dotEls,
        subEl: subEl,
        words: words,
        cues: cues
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.words.length;
      var starts = n.cues
        ? n.cues.slice()
        : n.words.map(function (_w, i) {
            var usable = Math.max(0.4, dur * 0.78);
            return 0.14 * dur + (i / count) * usable;
          });
      var enterDur = Math.min(0.36, dur * 0.16);
      var transDur = Math.min(0.28, dur / (count * 2.4));

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var cardP = easeOutCubic(clamp01(s / Math.max(0.08, enterDur)));
        n.card.style.opacity = cardP.toFixed(3);
        n.card.style.transform = 'translateY(' + ((1 - cardP) * 18).toFixed(2) + 'px) scale(' + (0.96 + 0.04 * cardP).toFixed(4) + ')';

        var activeIdx = 0;
        for (var i = 0; i < count; i += 1) {
          if (s >= starts[i]) activeIdx = i;
        }

        for (var k = 0; k < count; k += 1) {
          var wEl = n.wordEls[k];
          var dEl = n.dotEls[k];
          dEl.classList.toggle('is-active', k === activeIdx);

          if (k === activeIdx) {
            var inU = k === 0 && s < starts[0]
              ? clamp01(s / Math.max(0.08, enterDur))
              : easeOutCubic(clamp01((s - starts[k]) / Math.max(0.08, transDur)));
            var nextStart = k + 1 < count ? starts[k + 1] : dur + 10;
            var exitU = k + 1 < count && s > nextStart - transDur * 0.65
              ? easeInCubic(clamp01((s - (nextStart - transDur * 0.65)) / Math.max(0.06, transDur * 0.65)))
              : 0;
            var yPct = (1 - inU) * 105 - exitU * 105;
            var op = inU * (1 - exitU);
            wEl.style.opacity = op.toFixed(3);
            wEl.style.transform = 'translateY(' + yPct.toFixed(2) + '%)';
          } else if (k === activeIdx - 1) {
            var outU = easeInCubic(clamp01((s - starts[activeIdx]) / Math.max(0.06, transDur * 0.75)));
            wEl.style.opacity = (1 - outU).toFixed(3);
            wEl.style.transform = 'translateY(' + (-outU * 110).toFixed(2) + '%)';
          } else {
            wEl.style.opacity = '0';
            wEl.style.transform = k < activeIdx ? 'translateY(-110%)' : 'translateY(110%)';
          }
        }

        var lastStart = starts[count - 1];
        var lockDt = s - lastStart;
        var kick = lockDt >= 0 && lockDt <= 0.34 ? Math.sin(clamp01(lockDt / 0.34) * Math.PI) * 0.05 : 0;
        n.win.style.transform = 'scale(' + (1 + kick).toFixed(4) + ')';

        if (n.subEl) {
          var subStart = Math.min(dur * 0.74, lastStart + 0.12);
          var subP = easeOutCubic(clamp01((s - subStart) / Math.max(0.12, Math.min(0.36, dur - subStart))));
          n.subEl.style.opacity = subP.toFixed(3);
          n.subEl.style.transform = 'translateY(' + ((1 - subP) * 10).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
