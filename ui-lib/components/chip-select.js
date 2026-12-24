/*
  kf-chip-select：N 选 1 反色聚焦决策卡。
  候选标签居中铺开 → 选中项按压反色锁定、其余退暗 → 底部展开选择后的核心结论或公式。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF chip-select] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF chip-select] ' + msg);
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

  KF.define('chip-select', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },

    doc: [
      '适用：口播面临 3–6 个候选方向、工具、指标或策略，经过筛选后唯一锁定其中 1 项并引出后续结论/动作（N 选 1 决策聚焦），约 3.2s。',
      '不适用：多方案多维度打分对照（改用 vs-table）或二元误区纠偏（改用 myth-vs-fact）。',
      '何时选哪个变体：',
      '  - card：带面板底盒的标准决策卡，适合主舞台分屏/画中画；',
      '  - transparent：无底盒轻透版，适合直接浮在网格底或真人侧边负空间。',
      'props：options 必填 3–6 个候选短词数组；selectedIndex 必填选中下标（0 起整数）；conclusion 必填锁定后的核心结论；title / formula（可选算式或方法论摘要）可选。',
      '默认 dur：3.2。节奏：候选芯片依次铺开 → 目标项轻按压并反色锁定（其余退暗至 22%）→ 结论与公式在下方弹出定格。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 3.2,
      variant: 'card',
      props: {
        title: '提升口播完播率，最先抓哪一项？',
        options: ['花哨转场', '昂贵镜头', '前 3 秒钩子', '高频切碎', '背景音乐'],
        selectedIndex: 2,
        conclusion: '先锁死前 3 秒视觉与语义钩子，其余都是锦上添花',
        formula: '完播率 = 前 3 秒留存 × 中段视觉推进'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: '4 种方案里真正可商用的路线',
        options: ['闭源 SaaS', 'AGPL 工具', '手工 AE', 'MIT 确定性编译'],
        selectedIndex: 3,
        conclusion: '零授权隐患 + 可批量复用'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      if (!Array.isArray(props.options) || props.options.length < 3 || props.options.length > 6) {
        fail('props.options 必填，且必须包含 3–6 个非空候选词');
      }
      var options = props.options.map(function (it, i) {
        return requiredText(it, 'options[' + i + ']');
      });
      var sel = props.selectedIndex;
      if (!Number.isInteger(sel) || sel < 0 || sel >= options.length) {
        fail('props.selectedIndex 必须是 0–' + (options.length - 1) + ' 的整数');
      }
      var title = optionalText(props.title, 'title', '');
      var conclusion = requiredText(props.conclusion, 'conclusion');
      var formula = optionalText(props.formula, 'formula', '');

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var titleEl = el('h3', 'title', title);
      titleEl.hidden = !title;
      card.appendChild(titleEl);

      var grid = el('div', 'grid');
      var chipNodes = options.map(function (txt, idx) {
        var chip = el('div', 'chip');
        var hotBg = el('span', 'chip-hot-bg');
        var baseSpan = el('span', 'chip-base', txt);
        var hotSpan = el('span', 'chip-hot', txt);
        chip.appendChild(hotBg);
        chip.appendChild(baseSpan);
        chip.appendChild(hotSpan);
        grid.appendChild(chip);
        return { chip: chip, hotBg: hotBg, baseSpan: baseSpan, hotSpan: hotSpan, isSel: idx === sel };
      });
      card.appendChild(grid);

      var result = el('div', 'result');
      result.appendChild(el('p', 'conc', conclusion));
      var formEl = el('p', 'formula', formula);
      formEl.hidden = !formula;
      result.appendChild(formEl);
      card.appendChild(result);

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        grid: grid,
        chipNodes: chipNodes,
        result: result
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var cardP = easeOutCubic(clamp01(u / 0.14));
        n.card.style.opacity = cardP.toFixed(3);
        n.card.style.transform = 'translateY(' + lerp(16, 0, cardP).toFixed(2) + 'px)';

        // Selection triggers at u = 0.38
        var selP = easeOutCubic(clamp01((u - 0.38) / 0.14));
        var pressDist = Math.abs(u - 0.37);
        var pressBoost = pressDist < 0.04 ? -0.05 * (1 - pressDist / 0.04) : 0;

        for (var i = 0; i < n.chipNodes.length; i += 1) {
          var cn = n.chipNodes[i];
          var enterP = easeOutBack(clamp01((u - (0.05 + i * 0.04)) / 0.16));
          var baseOp = clamp01((u - (0.05 + i * 0.04)) / 0.10);
          if (cn.isSel) {
            var selSc = lerp(0.9, 1, enterP) + 0.06 * selP + pressBoost;
            cn.chip.style.opacity = baseOp.toFixed(3);
            cn.chip.style.transform = 'translateY(' + (lerp(12, 0, enterP) - 4 * selP).toFixed(2) + 'px) scale(' + selSc.toFixed(4) + ')';
            cn.hotBg.style.opacity = selP.toFixed(3);
            cn.hotSpan.style.opacity = selP.toFixed(3);
            cn.baseSpan.style.opacity = (1 - selP).toFixed(3);
          } else {
            var dimOp = baseOp * lerp(1, 0.24, selP);
            cn.chip.style.opacity = dimOp.toFixed(3);
            cn.chip.style.transform = 'translateY(' + lerp(12, 0, enterP).toFixed(2) + 'px) scale(' + lerp(1, 0.94, selP).toFixed(4) + ')';
          }
        }

        var resP = easeOutBack(clamp01((u - 0.56) / 0.22));
        n.result.style.opacity = clamp01((u - 0.56) / 0.12).toFixed(3);
        n.result.style.transform = 'translateY(' + lerp(14, 0, resP).toFixed(2) + 'px)';
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
