(function () {
  'use strict';

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }
  function easeInOutCubic(t) { var x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  KF.define('rack-focus-pair', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },
    doc: [
      '适用：两张核心论点/方案/证据卡前后错落叠放，先聚焦前卡，随口播转折平滑切换光学焦段（前卡轻失焦退居背景、后卡清晰前推成主角）。',
      '不适用：超过 2 个对象的对比（请用 vs-table 或 tier-compare）。',
      'props：{ first: { tag?, title, desc?, metric? }, second: { tag?, title, desc?, metric? }, switchAt?: 可选焦点切换相对秒数 }。',
      '留空隐藏：tag / desc / metric 留空隐藏。',
      '默认 dur：3.2s。',
      '节奏：0~switchAt 聚焦第一张卡，switchAt 处 0.45s 平滑拉焦切换至第二张卡并锁定。'
    ].join('\n'),
    demo: {
      at: 0.1,
      dur: 3.2,
      variant: 'card',
      props: {
        first: {
          tag: 'BEFORE · 单遍动态',
          title: '单遍 loudnorm 压缩瞬态',
          desc: '短促转场音效被动态增益压平，响度起伏发飘',
          metric: 'Dynamic'
        },
        second: {
          tag: 'AFTER · 两遍线性',
          title: '2-Pass 线性母带',
          desc: '先全片量测再 linear=true 归一，人声与音效质感完整保留',
          metric: '-14 LUFS'
        }
      }
    },
    demoAlt: {
      at: 0.1,
      dur: 3.4,
      variant: 'transparent',
      props: {
        switchAt: 1.55,
        first: {
          tag: '方案 A',
          title: '肉眼网格估读坐标',
          desc: '截图坐标易偏 20–40px，缩放后圈注错位'
        },
        second: {
          tag: '方案 B',
          title: 'DOM 实测 targets.json',
          desc: '同会话 2x 长图直出百分比坐标，聚光与滚动零偏差'
        }
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      function parseCard(obj, fieldName) {
        if (!obj || typeof obj !== 'object' || typeof obj.title !== 'string' || !obj.title.trim()) {
          throw new Error('[KF rack-focus-pair] props.' + fieldName + '.title 必须是非空字符串');
        }
        return {
          tag: typeof obj.tag === 'string' ? obj.tag.trim() : '',
          title: obj.title.trim(),
          desc: typeof obj.desc === 'string' ? obj.desc.trim() : '',
          metric: typeof obj.metric === 'string' ? obj.metric.trim() : ''
        };
      }
      var first = parseCard(p.first, 'first');
      var second = parseCard(p.second, 'second');

      var switchAt = null;
      if (p.switchAt !== undefined) {
        var sw = Number(p.switchAt);
        if (!Number.isFinite(sw) || sw <= 0 || sw >= ctx.dur) {
          throw new Error('[KF rack-focus-pair] props.switchAt 必须落在 (0, dur)');
        }
        switchAt = sw;
      }

      var frame = ctx.el('div', 'frame');
      var stage = ctx.el('div', 'stage');

      function buildCardNode(data) {
        var card = ctx.el('div', 'card');
        if (data.tag) card.appendChild(ctx.el('span', 'tag', data.tag));
        card.appendChild(ctx.el('h3', 'title', data.title));
        if (data.desc) card.appendChild(ctx.el('p', 'desc', data.desc));
        if (data.metric) card.appendChild(ctx.el('div', 'metric', data.metric));
        stage.appendChild(card);
        return card;
      }

      var cardA = buildCardNode(first);
      var cardB = buildCardNode(second);

      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        cardA: cardA,
        cardB: cardB,
        switchAt: switchAt
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var enterDur = Math.min(0.42, dur * 0.16);
      var switchAt = n.switchAt !== null ? n.switchAt : dur * 0.48;
      var switchDur = Math.min(0.48, dur * 0.18);
      var isPortrait = ctx.ratio === '9:16';

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var inP = easeOutCubic(clamp01(s / Math.max(0.1, enterDur)));
        var swP = easeInOutCubic(clamp01((s - switchAt) / Math.max(0.12, switchDur)));

        var shiftX = isPortrait ? 18 : 115;
        var shiftY = isPortrait ? 115 : 32;

        // Card A starts focused front-left, then softens & recedes to back-left
        var ax = lerp(-shiftX * 0.65, -shiftX * 1.15, swP);
        var ay = lerp(-shiftY * 0.35 + (1 - inP) * 26, -shiftY * 1.05, swP);
        var aScale = lerp(0.94 + 0.06 * inP, 0.88, swP);
        var aBlur = lerp(0, 3.2, swP);
        var aOp = inP * lerp(1, 0.56, swP);

        // Card B starts softened back-right, then glides cleanly into foreground focus
        var bx = lerp(shiftX * 1.15, shiftX * 0.55, swP);
        var by = lerp(shiftY * 1.05 + (1 - inP) * 32, shiftY * 0.25, swP);
        var bScale = lerp(0.86 + 0.02 * inP, 1.02, swP);
        var bBlur = lerp(3.2, 0, swP);
        var bOp = inP * lerp(0.54, 1, swP);

        n.cardA.style.opacity = aOp.toFixed(3);
        n.cardA.style.zIndex = swP < 0.5 ? '3' : '1';
        n.cardA.style.transform =
          'translate(' + ax.toFixed(2) + 'px, ' + ay.toFixed(2) + 'px) scale(' + aScale.toFixed(4) + ')';
        n.cardA.style.filter = aBlur > 0.1 ? 'blur(' + aBlur.toFixed(2) + 'px)' : 'none';
        n.cardA.classList.toggle('is-focused', swP < 0.5);

        n.cardB.style.opacity = bOp.toFixed(3);
        n.cardB.style.zIndex = swP >= 0.5 ? '3' : '1';
        n.cardB.style.transform =
          'translate(' + bx.toFixed(2) + 'px, ' + by.toFixed(2) + 'px) scale(' + bScale.toFixed(4) + ')';
        n.cardB.style.filter = bBlur > 0.1 ? 'blur(' + bBlur.toFixed(2) + 'px)' : 'none';
        n.cardB.classList.toggle('is-focused', swP >= 0.5);
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
