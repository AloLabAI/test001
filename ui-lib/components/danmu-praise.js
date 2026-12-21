(function () {
  'use strict';

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }

  KF.define('danmu-praise', {
    variants: ['overlay', 'card', 'transparent'],
    defaults: { dur: 3.0, variant: 'overlay' },
    doc: [
      '适用：表达“评论区都在问 / 观众高频反馈 / 社区共识”，3–5 条弹幕/评论气泡从左右两侧错峰飘入，其中仅 1 条核心气泡用强调色点亮。',
      '不适用：单条长篇原文摘录（请用 social-card 或 quote-card）。',
      'props：{ items: 必填 3–5 条数组（字符串或 { text, author?, highlight? }）, header?: 可选顶部微标(如“评论区高频提问”), cues?: 可选逐条飘入相对秒数数组 }。',
      '留空隐藏：header / author 留空隐藏；若未标 highlight，默认最后一条为强调气泡。',
      '默认 dur：3.0s。',
      '节奏：气泡左右交替平滑入场，避免满屏杂乱，仅保留 1 枚视觉重音。'
    ].join('\n'),
    demo: {
      at: 0.1,
      dur: 3.0,
      variant: 'overlay',
      props: {
        header: 'COMMENTS · 评论区高频声音',
        items: [
          { author: '阿杰', text: '这个本地工作流终于不用怕版权问题了' },
          { author: '林同学', text: '8G 内存能稳稳跑起来太关键了' },
          { author: '小陈', text: '求一套可直接复用的开源模板！', highlight: true }
        ]
      }
    },
    demoAlt: {
      at: 0.1,
      dur: 3.2,
      variant: 'card',
      props: {
        items: [
          '以前一条口播剪到凌晨两点',
          '最烦改一句文案全片重对轴',
          '现在先审分镜再预览，返工少了一半',
          '什么时候支持自动抓网页坐标？'
        ],
        cues: [0.2, 0.85, 1.5, 2.15]
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      if (!Array.isArray(p.items) || p.items.length < 3 || p.items.length > 5) {
        throw new Error('[KF danmu-praise] props.items 必须是 3–5 条评论数组');
      }

      var hasExplicitHighlight = false;
      var items = p.items.map(function (raw, idx) {
        if (typeof raw === 'string') {
          var t = raw.trim();
          if (!t) throw new Error('[KF danmu-praise] props.items[' + idx + '] 不能为空');
          return { text: t, author: '', highlight: false };
        }
        if (!raw || typeof raw !== 'object' || typeof raw.text !== 'string' || !raw.text.trim()) {
          throw new Error('[KF danmu-praise] props.items[' + idx + '].text 必须是非空字符串');
        }
        var hl = Boolean(raw.highlight);
        if (hl) hasExplicitHighlight = true;
        return {
          text: raw.text.trim(),
          author: typeof raw.author === 'string' ? raw.author.trim() : '',
          highlight: hl
        };
      });

      if (!hasExplicitHighlight) {
        items[items.length - 1].highlight = true;
      } else {
        // Enforce single accent bubble discipline: keep only the first marked highlight
        var seenHl = false;
        for (var hi = 0; hi < items.length; hi += 1) {
          if (items[hi].highlight) {
            if (seenHl) items[hi].highlight = false;
            seenHl = true;
          }
        }
      }

      var cues = null;
      if (p.cues !== undefined) {
        if (!Array.isArray(p.cues) || p.cues.length !== items.length) {
          throw new Error('[KF danmu-praise] props.cues 长度必须等于 props.items');
        }
        cues = p.cues.map(function (v, idx) {
          var n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > ctx.dur) {
            throw new Error('[KF danmu-praise] props.cues[' + idx + '] 必须落在 [0, dur]');
          }
          if (idx > 0 && n <= Number(p.cues[idx - 1])) {
            throw new Error('[KF danmu-praise] props.cues 必须严格升序');
          }
          return n;
        });
      }

      var frame = ctx.el('div', 'frame');
      var stage = ctx.el('div', 'stage');

      var headEl = null;
      if (typeof p.header === 'string' && p.header.trim()) {
        headEl = ctx.el('div', 'head', p.header.trim());
        stage.appendChild(headEl);
      }

      var list = ctx.el('div', 'list');
      var bubbles = items.map(function (it, idx) {
        var sideLeft = idx % 2 === 0;
        var row = ctx.el('div', sideLeft ? 'row is-left' : 'row is-right');
        var bubble = ctx.el('div', it.highlight ? 'bubble is-accent' : 'bubble');
        var initial = it.author ? Array.from(it.author)[0] : String(idx + 1);
        bubble.appendChild(ctx.el('span', 'avatar', initial));
        var body = ctx.el('div', 'body');
        if (it.author) {
          body.appendChild(ctx.el('span', 'author', it.author));
        }
        body.appendChild(ctx.el('span', 'msg', it.text));
        bubble.appendChild(body);
        row.appendChild(bubble);
        list.appendChild(row);
        return { el: bubble, sideLeft: sideLeft, highlight: it.highlight };
      });
      stage.appendChild(list);

      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        headEl: headEl,
        bubbles: bubbles,
        cues: cues
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.bubbles.length;
      var starts = n.cues
        ? n.cues.slice()
        : n.bubbles.map(function (_b, i) {
            var span = Math.max(0.4, dur * 0.68);
            return 0.08 * dur + (i / count) * span;
          });
      var enterDur = Math.min(0.42, dur * 0.2);

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        if (n.headEl) {
          var hp = easeOutCubic(clamp01(s / Math.min(0.3, dur * 0.14)));
          n.headEl.style.opacity = hp.toFixed(3);
          n.headEl.style.transform = 'translateY(' + ((1 - hp) * -10).toFixed(2) + 'px)';
        }

        for (var i = 0; i < count; i += 1) {
          var b = n.bubbles[i];
          var p = easeOutCubic(clamp01((s - starts[i]) / Math.max(0.1, enterDur)));
          var dir = b.sideLeft ? -1 : 1;
          var driftX = (1 - p) * 56 * dir;
          var sc = b.highlight ? 0.92 + 0.08 * p : 0.95 + 0.05 * p;
          b.el.style.opacity = p.toFixed(3);
          b.el.style.transform =
            'translateX(' + driftX.toFixed(2) + 'px) scale(' + sc.toFixed(4) + ')';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
