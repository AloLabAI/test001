/*
  kf-number-arc-hook：圆弧数字滚落锁入标题钩子（如“5 分钟搭好 AI 剪辑系统”）。
  一串相邻数字沿弧线转入急停锁定目标数 → 目标数平移接入标题首字 → 后续标题显影并染色收尾。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF number-arc-hook] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF number-arc-hook] ' + msg);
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

  function easeInOutCubic(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.5;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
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

  KF.define('number-arc-hook', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：开场或章节开头用明确小数字抛出高记忆点钩子（如“5 分钟搭好创作系统”、“3 个动作拉开差距”、“7 天跑通闭环”），约 3.0s。',
      '不适用：纯 3-2-1 悬念倒计时（改用 countdown-cue）或纯业务 KPI 数值滚动（改用 number-roll / metric-sparkline）。',
      '何时选哪个变体：',
      '  - card：带面板底盒的主舞台钩子卡，适合全屏幕布或画中画开题；',
      '  - transparent：无底盒通透版，适合直接叠加在暗棚或带氛围底床的画面上。',
      'props：targetNumber 必填核心数字（整数或数字串，如 5 或 "3"）；headline 必填数字之后的标题文案；unit 可选紧跟数字的量词（如 "分钟" / "个步骤"）；emphasisWord 可选标题末尾需高亮的关键词；kicker / subtitle 可选。',
      '默认 dur：3.0。节奏：相邻数字沿圆弧旋转急停锁定目标数 → 其余数字柔退、目标数滑入标题首字位 → 量词与标题依次显影并点亮强调词。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 3.0,
      variant: 'card',
      props: {
        kicker: 'QUICK SYSTEM',
        targetNumber: 5,
        unit: '分钟',
        headline: '搭好整套 AI 口播工作流',
        emphasisWord: 'AI 口播工作流',
        subtitle: '从原片粗剪到交互预览，一条命令跑通'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 2.8,
      variant: 'transparent',
      props: {
        targetNumber: 3,
        unit: '个原则',
        headline: '彻底告别廉价 PPT 剪辑感',
        emphasisWord: 'PPT 剪辑感'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var rawNum = props.targetNumber;
      if (rawNum === undefined || rawNum === null || String(rawNum).trim() === '') {
        fail('props.targetNumber 必填');
      }
      var targetStr = String(rawNum).trim();
      var parsedInt = parseInt(targetStr, 10);
      var baseNum = Number.isFinite(parsedInt) ? parsedInt : 5;

      var unit = optionalText(props.unit, 'unit', '');
      var headline = requiredText(props.headline, 'headline');
      var emphasisWord = optionalText(props.emphasisWord, 'emphasisWord', '');
      var kicker = optionalText(props.kicker, 'kicker', '');
      var subtitle = optionalText(props.subtitle, 'subtitle', '');

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var kickerEl = el('span', 'kicker', kicker);
      kickerEl.hidden = !kicker;
      card.appendChild(kickerEl);

      var stage = el('div', 'stage');
      var arcLayer = el('div', 'arc');
      var offsets = [-3, -2, -1, 1, 2, 3];
      var ghostNodes = offsets.map(function (delta) {
        var val = Math.max(0, baseNum + delta);
        var g = el('span', 'ghost', String(val));
        arcLayer.appendChild(g);
        return { el: g, baseAngle: delta * 24 };
      });
      stage.appendChild(arcLayer);

      var row = el('div', 'headline-row');
      var heroNum = el('span', 'hero-num', targetStr);
      row.appendChild(heroNum);

      var unitEl = el('span', 'unit', unit);
      unitEl.hidden = !unit;
      row.appendChild(unitEl);

      var textEl = el('span', 'text');
      var emHotEl = null;
      if (emphasisWord && headline.indexOf(emphasisWord) >= 0) {
        var idx = headline.indexOf(emphasisWord);
        var before = headline.slice(0, idx);
        var after = headline.slice(idx + emphasisWord.length);
        if (before) textEl.appendChild(document.createTextNode(before));
        var emWrap = el('span', 'em');
        emWrap.appendChild(el('span', 'em-base', emphasisWord));
        emHotEl = el('span', 'em-hot', emphasisWord);
        emWrap.appendChild(emHotEl);
        textEl.appendChild(emWrap);
        if (after) textEl.appendChild(document.createTextNode(after));
      } else {
        textEl.textContent = headline;
      }
      row.appendChild(textEl);
      stage.appendChild(row);
      card.appendChild(stage);

      var subEl = el('p', 'sub', subtitle);
      subEl.hidden = !subtitle;
      card.appendChild(subEl);

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        kickerEl: kickerEl,
        ghostNodes: ghostNodes,
        heroNum: heroNum,
        unitEl: unitEl,
        textEl: textEl,
        emHotEl: emHotEl,
        subEl: subEl,
        ratio: ctx.ratio
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var radius = n.ratio === '9:16' ? 210 : 180;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var cardP = easeOutCubic(clamp01(u / 0.12));
        n.card.style.opacity = cardP.toFixed(3);

        // Phase 1 [0..0.34]: Arc sweep from +84deg -> 0deg
        var sweepP = easeOutCubic(clamp01(u / 0.34));
        var dialAngle = lerp(84, 0, sweepP);
        // Phase 2 [0.34..0.52]: Ghosts fade out, hero number settles into headline row
        var scatterP = easeInOutCubic(clamp01((u - 0.34) / 0.18));

        for (var i = 0; i < n.ghostNodes.length; i += 1) {
          var gn = n.ghostNodes[i];
          var angDeg = gn.baseAngle + dialAngle;
          var rad = (angDeg * Math.PI) / 180;
          var gx = Math.sin(rad) * radius;
          var gy = (1 - Math.cos(rad)) * radius * 0.42;
          var vis = clamp01(1 - Math.abs(angDeg) / 76) * (1 - scatterP) * 0.62;
          gn.el.style.opacity = vis.toFixed(3);
          gn.el.style.transform = 'translate(-50%, -50%) translate(' + gx.toFixed(1) + 'px, ' + gy.toFixed(1) + 'px) rotate(' + (angDeg * 0.35).toFixed(1) + 'deg)';
        }

        // Hero number travels from centered arc apex into inline title start
        var heroAng = dialAngle;
        var heroRad = (heroAng * Math.PI) / 180;
        var arcX = Math.sin(heroRad) * radius * (1 - scatterP);
        var arcY = ((1 - Math.cos(heroRad)) * radius * 0.42 - 18) * (1 - scatterP);
        var heroSc = lerp(1.24, 1.0, scatterP);
        n.heroNum.style.opacity = clamp01(u / 0.10).toFixed(3);
        n.heroNum.style.transform = 'translate(' + arcX.toFixed(1) + 'px, ' + arcY.toFixed(1) + 'px) rotate(' + (heroAng * 0.3 * (1 - scatterP)).toFixed(1) + 'deg) scale(' + heroSc.toFixed(4) + ')';

        if (!n.kickerEl.hidden) {
          var kp = easeOutCubic(clamp01((u - 0.40) / 0.14));
          n.kickerEl.style.opacity = kp.toFixed(3);
          n.kickerEl.style.transform = 'translateY(' + lerp(8, 0, kp).toFixed(2) + 'px)';
        }

        if (!n.unitEl.hidden) {
          var up = easeOutBack(clamp01((u - 0.42) / 0.16));
          n.unitEl.style.opacity = clamp01((u - 0.42) / 0.10).toFixed(3);
          n.unitEl.style.transform = 'translateX(' + lerp(-14, 0, up).toFixed(2) + 'px)';
        }

        var tp = easeOutCubic(clamp01((u - 0.48) / 0.18));
        n.textEl.style.opacity = tp.toFixed(3);
        n.textEl.style.transform = 'translateY(' + lerp(10, 0, tp).toFixed(2) + 'px)';

        if (n.emHotEl) {
          var ep = easeOutCubic(clamp01((u - 0.66) / 0.14));
          n.emHotEl.style.opacity = ep.toFixed(3);
        }

        if (!n.subEl.hidden) {
          var sp = easeOutCubic(clamp01((u - 0.64) / 0.18));
          n.subEl.style.opacity = sp.toFixed(3);
          n.subEl.style.transform = 'translateY(' + lerp(8, 0, sp).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
