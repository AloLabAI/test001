/*
  kf-concept-spotlight：概念解释卡（移植并重构自 hyperframes-motion-library，MIT License）。
  卡片擦入 → 标签显现 → 概念名遮罩升起 → 强调横线展开 → 释义与补充说明浮现。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF concept-spotlight] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF concept-spotlight] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  KF.define('concept-spotlight', {
    variants: ['card', 'transparent'],
    defaults: { dur: 2.8, variant: 'card' },

    doc: [
      '适用：口播首次抛出专业术语、核心概念或方法论名词，并用一两句话讲透定义，约 2.8s。',
      '不适用：名人名言/书摘引用（改用 quote-card）或多步拆解（改用 three-step-flow）。',
      'props：term 必填概念名；definition 必填核心解释；label 可选顶部眉标（如“核心概念”，留空隐藏）；note 可选底部补充说明（留空隐藏）。',
      '默认 dur：2.8。variants：card（默认）/ transparent。',
      '节奏：卡片擦入 → 眉标显现 → 概念名遮罩升起 → 强调横线伸展 → 释义与补充淡入；单轮止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.8,
      variant: 'card',
      props: {
        label: '核心概念',
        term: '提示词工程',
        definition: '不是把问题说复杂，而是把目标、约束和判断标准一次说清楚。',
        note: '适用于所有需要稳定复现结果的 AI 工作流'
      }
    },

    demoAlt: {
      at: 0.45,
      dur: 2.8,
      variant: 'transparent',
      props: {
        label: '底层原则',
        term: '确定性时间轴',
        definition: '任意拖动或倒拖到某一毫秒，画面状态都只由时间戳唯一决定。'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var label = optionalText(props.label, 'label', '');
      var term = requiredText(props.term, 'term');
      var definition = requiredText(props.definition, 'definition');
      var note = optionalText(props.note, 'note', '');

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var labelEl = el('div', 'label', label);
      if (!label) {
        labelEl.hidden = true;
      }

      var termEl = el('h2', 'term');
      var termText = el('span', 'term-text', term);
      termEl.appendChild(termText);

      var rule = el('div', 'rule');
      rule.setAttribute('aria-hidden', 'true');

      var defEl = el('p', 'definition', definition);

      var noteEl = el('p', 'note', note);
      if (!note) {
        noteEl.hidden = true;
      }

      card.appendChild(labelEl);
      card.appendChild(termEl);
      card.appendChild(rule);
      card.appendChild(defEl);
      card.appendChild(noteEl);
      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        labelEl: labelEl,
        hasLabel: Boolean(label),
        termText: termText,
        rule: rule,
        defEl: defEl,
        noteEl: noteEl,
        hasNote: Boolean(note)
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.card,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.2), ease: 'expo.out' },
        t(0)
      );

      if (n.hasLabel) {
        tl.fromTo(
          n.labelEl,
          { opacity: 0 },
          { opacity: 1, duration: d(0.14), ease: 'none' },
          t(0.12)
        );
      }

      tl.fromTo(
        n.termText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.28), ease: 'expo.out' },
        t(0.16)
      );

      tl.fromTo(
        n.rule,
        { scaleX: 0 },
        { scaleX: 1, duration: d(0.22), ease: 'power3.inOut' },
        t(0.38)
      );

      tl.fromTo(
        n.defEl,
        { opacity: 0, yPercent: 16 },
        { opacity: 1, yPercent: 0, duration: d(0.22), ease: 'power2.out' },
        t(0.52)
      );

      if (n.hasNote) {
        tl.fromTo(
          n.noteEl,
          { opacity: 0 },
          { opacity: 1, duration: d(0.18), ease: 'none' },
          t(0.72)
        );
      }
    }
  });
})();
