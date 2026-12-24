/*
  kf-kinetic-phrase：极简无框负空间动力学短语（适合 1.0–2.6s 快切微拍与真人侧边叠层）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF kinetic-phrase] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF kinetic-phrase] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutExpo(t) {
    var x = clamp01(t);
    return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
  }

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.45;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function requiredText(v, field) {
    if (typeof v !== 'string' || v.trim() === '') fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null) return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
  }

  KF.define('kinetic-phrase', {
    variants: ['clean', 'emphasis', 'split-line', 'badge', 'serif-contrast'],
    defaults: { dur: 1.8, variant: 'clean' },

    doc: [
      '适用：暗棚/亮棚全屏真人侧边负空间的 1.0–2.6s 极简短语卡点（如「刚开始用 AI / 剪视频？」「OK，直接开始 →」「✕ 不顺手」「不再枯燥」），零厚重底框不压画面。',
      '不适用：超过 20 字的长段说明或多条列表。',
      '何时选哪个变体：',
      '  - clean（默认）：清爽无框双行节奏短语，适合常规快切过渡；',
      '  - emphasis / split-line：带底部强调色短横线锁定重点，适合核心判断或转折句；',
      '  - badge：带图标的紧凑发光短胶囊（如 [✕ 不顺手]），适合短促表态/状态标记；',
      '  - serif-contrast：无衬线小字配 1.5–1.8× 放大衬线体（Noto Serif SC）重音词，靠字形气质落差制造极克制的高级转折强调（运动刻意放轻无过冲）。',
      'props：lead 必填主短语；kicker 可选英文/小眉标；accent 可选强强调第二行；accentWord 可选 lead 中的行内衬线/强调词；strike 可选先划掉再切 accent 的旧词；mark 可选 badge 变体图标字（默认 ✦）；arrow 可选布尔（尾随箭头 →）；align 可选 left / center / right（默认 left）；flipAt 可选秒数（划掉/强调触发点）。',
      '默认 dur：1.8。',
      '节奏：基线遮罩升起 + 可选红线划掉 + 强调词锁定，极度干脆利落。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 1.8,
      variant: 'clean',
      props: {
        kicker: 'AI VIDEO EDITING · SKILLS',
        lead: '刚开始用 AI',
        accent: '剪视频？',
        arrow: true,
        align: 'left'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 1.8,
      variant: 'badge',
      props: {
        mark: '✕',
        lead: '不顺手',
        align: 'left'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var lead = requiredText(props.lead, 'lead');
      var kicker = optionalText(props.kicker, 'kicker', '');
      var accent = optionalText(props.accent, 'accent', '');
      var strike = optionalText(props.strike, 'strike', '');
      var mark = optionalText(props.mark, 'mark', '✦');
      var arrow = Boolean(props.arrow);
      var align = optionalText(props.align, 'align', 'left');
      if (align !== 'left' && align !== 'center' && align !== 'right') {
        fail('props.align 必须是 left / center / right');
      }

      var stageCls = 'stage' + (align === 'center' ? ' is-center' : align === 'right' ? ' is-right' : '');
      var stage = el('div', stageCls);

      if (ctx.variant === 'badge') {
        var pill = el('div', 'pill');
        pill.appendChild(el('span', 'pill-mark', mark));
        pill.appendChild(el('span', 'pill-text', lead));
        stage.appendChild(pill);
        ctx.root.appendChild(stage);
        return { mode: 'badge', pill: pill };
      }

      var kickerEl = el('div', 'kicker', kicker);
      kickerEl.hidden = !kicker;
      stage.appendChild(kickerEl);

      var leadMask = el('div', 'mask');
      var accentWord = optionalText(props.accentWord, 'accentWord', '');
      var isSerifMode = ctx.variant === 'serif-contrast' || props.emphasisStyle === 'serif-contrast';
      var leadEl = el('div', 'lead');
      if (accentWord && lead.indexOf(accentWord) >= 0) {
        var lParts = lead.split(accentWord);
        for (var li = 0; li < lParts.length; li += 1) {
          if (lParts[li]) leadEl.appendChild(document.createTextNode(lParts[li]));
          if (li < lParts.length - 1) {
            leadEl.appendChild(el('span', isSerifMode ? 'serif-inline' : 'accent-text', accentWord));
          }
        }
      } else {
        leadEl.textContent = lead;
      }
      leadMask.appendChild(leadEl);
      stage.appendChild(leadMask);

      var strikeRow = el('div', 'strike-row');
      strikeRow.hidden = !strike;
      var dashEl = el('span', 'dash');
      var strikeWord = el('span', 'strike-word', strike);
      var strikeBar = el('span', 'strike-bar');
      strikeWord.appendChild(strikeBar);
      strikeRow.appendChild(dashEl);
      strikeRow.appendChild(strikeWord);
      stage.appendChild(strikeRow);

      var accentMask = el('div', 'mask');
      var accentEl = el('div', 'accent-line');
      accentEl.hidden = !accent;
      accentEl.appendChild(el('span', 'accent-text', accent));
      var arrowEl = el('span', 'arrow', '→');
      arrowEl.hidden = !arrow;
      accentEl.appendChild(arrowEl);
      accentMask.appendChild(accentEl);
      stage.appendChild(accentMask);

      var ruleEl = el('div', 'rule');
      ruleEl.hidden = ctx.variant !== 'split-line' && ctx.variant !== 'emphasis';
      stage.appendChild(ruleEl);

      ctx.root.appendChild(stage);
      return {
        mode: 'typo',
        kickerEl: kickerEl,
        leadEl: leadEl,
        strikeRow: strikeRow,
        dashEl: dashEl,
        strikeBar: strikeBar,
        accentEl: accentEl,
        arrowEl: arrowEl,
        ruleEl: ruleEl,
        hasStrike: Boolean(strike),
        hasAccent: Boolean(accent)
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var flipAt = ctx.props.flipAt;
      if (flipAt !== undefined && flipAt !== null) {
        if (typeof flipAt !== 'number' || !Number.isFinite(flipAt) || flipAt < 0 || flipAt > dur) {
          fail('props.flipAt 必须是 0–dur 之间的有限数字');
        }
      }
      var flipU = typeof flipAt === 'number' ? clamp01(flipAt / Math.max(0.01, dur)) : (n.hasStrike ? 0.45 : 0.24);
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        if (n.mode === 'badge') {
          var bp = easeOutBack(clamp01(u / 0.45));
          n.pill.style.opacity = clamp01(u / 0.22).toFixed(3);
          n.pill.style.transform = 'translateX(' + ((1 - bp) * -22).toFixed(2) + 'px) scale(' + (0.84 + 0.16 * bp).toFixed(3) + ')';
          return;
        }

        if (!n.kickerEl.hidden) {
          var kp = easeOutExpo(clamp01(u / 0.25));
          n.kickerEl.style.opacity = kp.toFixed(3);
          n.kickerEl.style.transform = 'translateY(' + ((1 - kp) * 10).toFixed(2) + 'px)';
        }

        var lp = easeOutExpo(clamp01((u - 0.04) / 0.34));
        n.leadEl.style.opacity = clamp01((u - 0.02) / 0.16).toFixed(3);
        n.leadEl.style.transform = 'translateY(' + ((1 - lp) * 106).toFixed(2) + '%)';

        if (n.hasStrike) {
          var sp = easeOutExpo(clamp01((u - 0.14) / 0.24));
          var barP = easeOutExpo(clamp01((u - flipU) / 0.2));
          n.strikeRow.style.opacity = (sp * (1 - barP * 0.45)).toFixed(3);
          n.dashEl.style.transform = 'scaleX(' + sp.toFixed(3) + ')';
          n.strikeBar.style.transform = 'scaleX(' + barP.toFixed(3) + ')';
        }

        if (n.hasAccent) {
          var aStart = n.hasStrike ? Math.min(0.74, flipU + 0.12) : flipU;
          var ap = easeOutExpo(clamp01((u - aStart) / 0.34));
          var pop = ctx.variant === 'emphasis' ? 0.94 + 0.06 * easeOutBack(clamp01((u - aStart) / 0.36)) : 1;
          n.accentEl.style.opacity = clamp01((u - aStart) / 0.14).toFixed(3);
          n.accentEl.style.transform = 'translateY(' + ((1 - ap) * 106).toFixed(2) + '%) scale(' + pop.toFixed(3) + ')';
          if (!n.arrowEl.hidden) {
            var arrP = easeOutExpo(clamp01((u - (aStart + 0.16)) / 0.28));
            n.arrowEl.style.transform = 'translateX(' + ((1 - arrP) * -14).toFixed(2) + 'px)';
          }
        }

        if (!n.ruleEl.hidden) {
          var rp = easeOutExpo(clamp01((u - 0.3) / 0.38));
          n.ruleEl.style.transform = 'scaleX(' + rp.toFixed(3) + ')';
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
      render();
    }
  });
})();
