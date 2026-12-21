(function () {
  'use strict';

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }
  function easeInOutCubic(t) { var x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  KF.define('title-demote', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },
    doc: [
      '适用：小节开题“先立大标题定调，再自动缩到左上角当路标，下方顺势展开 2–4 条拆解要点”。',
      '不适用：超过 4 条要点或需要复杂图表的数据段。',
      'props：{ title: 必填核心大标题, items: 必填 2–4 条短要点数组, badge?: 可选短角标(如 STEP 02), demoteAt?: 可选降格启动相对秒数, cues?: 可选各要点展开相对秒数 }。',
      '留空隐藏：badge 留空隐藏。',
      '默认 dur：3.4s。',
      '节奏：0~30% 大标题居中醒目立起，demoteAt 处平滑缩回左上角形成结构路标，随后逐条展开要点。'
    ].join('\n'),
    demo: {
      at: 0.1,
      dur: 3.4,
      variant: 'card',
      props: {
        badge: 'CHAPTER 02',
        title: '为什么很多口播像 PPT',
        items: [
          '缺镜头连续性：每切一镜重画陌生卡片',
          '缺主次预算：满屏文字与底部字幕撞车',
          '缺节奏呼吸：动画 2 秒播完后静止死等'
        ]
      }
    },
    demoAlt: {
      at: 0.1,
      dur: 3.6,
      variant: 'transparent',
      props: {
        badge: 'CORE',
        title: '三步落地原则',
        demoteAt: 0.85,
        cues: [1.35, 2.05, 2.75],
        items: [
          '先用语义标注锁定正确组件族',
          '长网页走 2x 自动抓图与 DOM 实测坐标',
          '导出前跑 2-pass 线性母带与残差复检'
        ]
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      if (typeof p.title !== 'string' || !p.title.trim()) {
        throw new Error('[KF title-demote] props.title 必须是非空字符串');
      }
      if (!Array.isArray(p.items) || p.items.length < 2 || p.items.length > 4) {
        throw new Error('[KF title-demote] props.items 必须是 2–4 条字符串数组');
      }
      var items = p.items.map(function (it, i) {
        if (typeof it !== 'string' || !it.trim()) {
          throw new Error('[KF title-demote] props.items[' + i + '] 必须是非空字符串');
        }
        return it.trim();
      });

      var demoteAt = null;
      if (p.demoteAt !== undefined) {
        var dVal = Number(p.demoteAt);
        if (!Number.isFinite(dVal) || dVal <= 0 || dVal >= ctx.dur) {
          throw new Error('[KF title-demote] props.demoteAt 必须落在 (0, dur)');
        }
        demoteAt = dVal;
      }

      var cues = null;
      if (p.cues !== undefined) {
        if (!Array.isArray(p.cues) || p.cues.length !== items.length) {
          throw new Error('[KF title-demote] props.cues 长度必须等于 props.items');
        }
        cues = p.cues.map(function (v, idx) {
          var n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > ctx.dur) {
            throw new Error('[KF title-demote] props.cues[' + idx + '] 必须落在 [0, dur]');
          }
          if (idx > 0 && n <= Number(p.cues[idx - 1])) {
            throw new Error('[KF title-demote] props.cues 必须严格升序');
          }
          return n;
        });
      }

      var frame = ctx.el('div', 'frame');
      var stage = ctx.el('div', 'stage');

      var hero = ctx.el('div', 'hero');
      hero.appendChild(ctx.el('span', 'bar'));
      if (typeof p.badge === 'string' && p.badge.trim()) {
        hero.appendChild(ctx.el('span', 'badge', p.badge.trim()));
      }
      hero.appendChild(ctx.el('h2', 'heading', p.title.trim()));
      stage.appendChild(hero);

      var divider = ctx.el('div', 'divider');
      stage.appendChild(divider);

      var body = ctx.el('div', 'body');
      var itemEls = items.map(function (txt, idx) {
        var row = ctx.el('div', 'item');
        row.appendChild(ctx.el('span', 'num', '0' + (idx + 1)));
        row.appendChild(ctx.el('span', 'text', txt));
        body.appendChild(row);
        return row;
      });
      stage.appendChild(body);

      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        hero: hero,
        divider: divider,
        itemEls: itemEls,
        demoteAt: demoteAt,
        cues: cues
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var demoteAt = n.demoteAt !== null ? n.demoteAt : dur * 0.28;
      var demoteDur = Math.min(0.48, dur * 0.16);
      var bodyStart = demoteAt + demoteDur * 0.65;
      var count = n.itemEls.length;
      var itemStarts = n.cues
        ? n.cues.slice()
        : n.itemEls.map(function (_el, i) {
            var span = Math.max(0.35, dur - bodyStart - 0.35);
            return bodyStart + (i / count) * span;
          });

      var isPortrait = ctx.ratio === '9:16';
      var startTy = isPortrait ? 220 : 145;
      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var inP = easeOutCubic(clamp01(s / Math.max(0.1, Math.min(0.36, demoteAt * 0.85))));
        var dmP = easeInOutCubic(clamp01((s - demoteAt) / Math.max(0.12, demoteDur)));

        var tx = lerp(isPortrait ? 8 : 36, 0, dmP);
        var ty = lerp(startTy + (1 - inP) * 26, 0, dmP);
        var sc = lerp(0.92 + 0.08 * inP, 0.56, dmP);

        n.hero.style.opacity = inP.toFixed(3);
        n.hero.style.transform =
          'translate(' + tx.toFixed(2) + 'px, ' + ty.toFixed(2) + 'px) scale(' + sc.toFixed(4) + ')';

        var divP = easeOutCubic(clamp01((s - (demoteAt + demoteDur * 0.45)) / 0.28));
        n.divider.style.opacity = divP.toFixed(3);
        n.divider.style.transform = 'scaleX(' + divP.toFixed(4) + ')';

        for (var i = 0; i < count; i += 1) {
          var ip = easeOutCubic(clamp01((s - itemStarts[i]) / 0.32));
          n.itemEls[i].style.opacity = ip.toFixed(3);
          n.itemEls[i].style.transform = 'translateX(' + ((1 - ip) * -28).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
