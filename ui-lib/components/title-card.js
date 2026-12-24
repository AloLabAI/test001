/*
  kf-title-card：开场钩子 / 章节大标题卡（单轮）。
  只向外部 tl 写补间；不创建自有时间轴，不使用计时器、随机数或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF title-card] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF title-card] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null) {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  KF.define('title-card', {
    variants: ['hook', 'chapter', 'scramble-decode'],
    defaults: { dur: 2.2, variant: 'hook' },

    doc: [
      '适用：开场前 3 秒抛出核心主题钩子（hook），大章节切换定调（chapter），或极简无框科技感乱码解码章节卡（scramble-decode）；约 2.2s 窗口。',
      '不适用：长段落正文、多条目列表。',
      'props：title 必填非空字符串（建议 16:9 ≤ 18 字、9:16 ≤ 14 字）；kicker 可选顶部眉标；subtitle 可选副标题；index 可选大号背景编号（如 01 / 02）；留空均自动隐藏。',
      '默认 dur：2.2。',
      '节奏：卡片浮现 → 强调条扫开 → 主标题遮罩升起（或 scramble-decode 逐字锁定解码）→ 副标题与背景编号依次落位，止于清晰终态，不含退场。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.2,
      variant: 'hook',
      props: {
        kicker: 'OPENING HOOK',
        title: 'AI 口播剪辑为什么总像套模板？',
        subtitle: '真正拉开差距的，不是特效数量，而是分镜节奏与设计约束。',
        index: '01'
      }
    },

    demoAlt: {
      at: 0.25,
      dur: 2.2,
      variant: 'chapter',
      props: {
        kicker: 'CHAPTER 02',
        title: '全局设计约束如何解放动效生产',
        subtitle: '组件只管结构与节奏，皮肤统一接管色彩和字体。',
        index: '02'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var title = requiredText(props.title, 'title');
      var kicker = optionalText(props.kicker, 'kicker');
      var subtitle = optionalText(props.subtitle, 'subtitle');
      var indexText = optionalText(props.index, 'index');

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var bgIndex = el('span', 'bg-index', indexText);
      bgIndex.setAttribute('aria-hidden', 'true');
      bgIndex.hidden = indexText === '';
      panel.appendChild(bgIndex);

      var kickerRow = el('div', 'kicker-row');
      var bar = el('span', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      kickerRow.appendChild(bar);
      var kickerEl = el('span', 'kicker', kicker);
      kickerEl.hidden = kicker === '';
      kickerRow.appendChild(kickerEl);
      panel.appendChild(kickerRow);

      var titleMask = el('div', 'title-mask');
      var titleEl = el('h2', 'title', title);
      titleMask.appendChild(titleEl);
      panel.appendChild(titleMask);

      var subEl = el('p', 'sub', subtitle);
      subEl.hidden = subtitle === '';
      panel.appendChild(subEl);

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        bar: bar,
        kicker: kickerEl,
        title: titleEl,
        titleText: title,
        sub: subEl,
        bgIndex: bgIndex,
        hasKicker: kicker !== '',
        hasSub: subtitle !== '',
        hasIndex: indexText !== ''
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var t = function (ratio) { return at + dur * ratio; };
      var s = function (ratio) { return dur * ratio; };

      if (ctx.variant === 'scramble-decode') {
        var POOL = '图画动件线素水剪辑流控帧数编排码标轨点核';
        var chars = Array.from(n.titleText);
        var spans = [];
        n.title.textContent = '';
        for (var ci = 0; ci < chars.length; ci += 1) {
          var sp = document.createElement('span');
          sp.className = 'kf-title-card-glyph';
          sp.textContent = chars[ci];
          n.title.appendChild(sp);
          spans.push(sp);
        }
        var decClock = { p: 0 };
        var renderScramble = function () {
          var p = decClock.p;
          var panelOp = p < 0.08 ? p / 0.08 : 1;
          n.panel.style.opacity = panelOp.toFixed(3);
          var step = Math.floor(p * 32);
          var norm = (p - 0.08) / 0.64;
          for (var i = 0; i < chars.length; i += 1) {
            var ch = chars[i];
            if (ch === ' ' || ch === '\u3000') {
              spans[i].textContent = ch;
              spans[i].classList.add('is-locked');
              continue;
            }
            var threshold = chars.length > 1 ? i / chars.length : 0;
            if (norm >= threshold) {
              spans[i].textContent = ch;
              spans[i].classList.add('is-locked');
            } else {
              spans[i].textContent = POOL[(i * 17 + step * 31) % POOL.length];
              spans[i].classList.remove('is-locked');
            }
          }
        };
        renderScramble();
        tl.fromTo(decClock, { p: 0 }, { p: 1, duration: dur, ease: 'none', onUpdate: renderScramble }, at);
        tl.fromTo(n.bar, { scaleX: 0 }, { scaleX: 1, duration: s(0.28), ease: 'expo.out' }, t(0.1));
        if (n.hasIndex) {
          tl.fromTo(n.bgIndex, { opacity: 0, yPercent: 18 }, { opacity: 1, yPercent: 0, duration: s(0.26), ease: 'power2.out' }, t(0.05));
        }
        if (n.hasKicker) {
          tl.fromTo(n.kicker, { opacity: 0 }, { opacity: 1, duration: s(0.2), ease: 'power2.out' }, t(0.14));
        }
        if (n.hasSub) {
          tl.fromTo(n.sub, { opacity: 0, yPercent: 16 }, { opacity: 1, yPercent: 0, duration: s(0.26), ease: 'power2.out' }, t(0.55));
        }
        return;
      }

      tl.fromTo(
        n.panel,
        { opacity: 0, scale: 0.96, yPercent: 4 },
        { opacity: 1, scale: 1, yPercent: 0, duration: s(0.24), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.bar,
        { scaleX: 0 },
        { scaleX: 1, duration: s(0.28), ease: 'expo.out' },
        t(0.1)
      );

      if (n.hasKicker) {
        tl.fromTo(
          n.kicker,
          { opacity: 0, xPercent: -8 },
          { opacity: 1, xPercent: 0, duration: s(0.24), ease: 'power2.out' },
          t(0.16)
        );
      }

      tl.fromTo(
        n.title,
        { yPercent: 112, y: 0 },
        { yPercent: 0, y: 0, duration: s(0.36), ease: 'expo.out' },
        t(0.18)
      );

      if (n.hasSub) {
        tl.fromTo(
          n.sub,
          { opacity: 0, yPercent: 24 },
          { opacity: 1, yPercent: 0, duration: s(0.3), ease: 'power2.out' },
          t(0.4)
        );
      }

      if (n.hasIndex) {
        tl.fromTo(
          n.bgIndex,
          { opacity: 0, yPercent: 18 },
          { opacity: 1, yPercent: 0, duration: s(0.45), ease: 'power2.out' },
          t(0.25)
        );
      }
    }
  });
})();
