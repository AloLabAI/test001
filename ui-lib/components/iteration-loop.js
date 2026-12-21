/*
  kf-iteration-loop：迭代闭环（移植并重构自 hyperframes-motion-library，MIT License）。
  顶线展开 → 标题升起 → 3–4 个节点与箭头依次展开 → 底部回流闭环轨擦入 → 结论浮现。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF iteration-loop] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF iteration-loop] ' + message);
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

  function validateSteps(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 4) {
      fail('props.steps 必填，且必须是包含 3–4 项的数组');
    }
    return raw.map(function (st, i) {
      var defaultIdx = (i + 1 < 10 ? '0' : '') + (i + 1);
      if (typeof st === 'string') {
        return { index: defaultIdx, text: requiredText(st, 'steps[' + i + ']') };
      }
      if (!st || typeof st !== 'object') {
        fail('props.steps[' + i + '] 必须是字符串或对象');
      }
      var idx = optionalText(st.index, 'steps[' + i + '].index', defaultIdx) || defaultIdx;
      var text = requiredText(st.text, 'steps[' + i + '].text');
      return { index: idx, text: text };
    });
  }

  KF.define('iteration-loop', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：口播讲解“执行 → 复盘 → 优化 → 再执行”的飞轮或持续迭代闭环（3–4 步），约 3.4s。',
      '不适用：单向线性步骤（改用 three-step-flow）或纯时间线（改用 timeline-scan）。',
      'props：title 必填字符串；steps 必填 3–4 项数组（字符串或 { index?, text }）；takeaway 可选闭环结论字符串（留空隐藏）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：顶线展开 → 标题升起 → 各步与箭头依次推进 → 底部回流轨从右向左擦回起点 → 结论浮现；单轮止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '成片有问题，不用推倒重来',
        steps: ['生成初稿', '时间码复盘', '局部重写', '再次渲染'],
        takeaway: '每次修改都沉淀为下一版规则'
      }
    },

    demoAlt: {
      at: 0.5,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '爆款内容飞轮',
        steps: ['发布测试', '看完播曲线', '提炼高光结构', '复用模板'],
        takeaway: '数据反馈持续放大复利'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var steps = validateSteps(props.steps);
      var takeaway = optionalText(props.takeaway, 'takeaway', '');

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var topRule = el('span', 'top-rule');
      topRule.setAttribute('aria-hidden', 'true');
      panel.appendChild(topRule);

      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      panel.appendChild(titleEl);

      var flow = el('div', 'flow');
      var stepsWrap = el('div', 'steps');
      stepsWrap.style.gridTemplateColumns = 'repeat(' + steps.length + ', minmax(0, 1fr))';

      var nums = [];
      var texts = [];
      var arrows = [];

      steps.forEach(function (st, i) {
        var stepEl = el('div', 'step');
        var numEl = el('div', 'num', st.index);
        var textWrap = el('div', 'text');
        var textSpan = el('span', 'text-span', st.text);
        textWrap.appendChild(textSpan);

        stepEl.appendChild(numEl);
        stepEl.appendChild(textWrap);

        if (i < steps.length - 1) {
          var arrow = el('span', 'arrow');
          arrow.setAttribute('aria-hidden', 'true');
          stepEl.appendChild(arrow);
          arrows.push(arrow);
        }

        stepsWrap.appendChild(stepEl);
        nums.push(numEl);
        texts.push(textSpan);
      });

      var ret = el('div', 'return');
      ret.setAttribute('aria-hidden', 'true');
      ret.appendChild(el('span', 'return-head'));

      var takeEl = el('p', 'takeaway', takeaway);
      if (!takeaway) {
        takeEl.hidden = true;
      }

      flow.appendChild(stepsWrap);
      flow.appendChild(ret);
      flow.appendChild(takeEl);
      panel.appendChild(flow);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        topRule: topRule,
        titleText: titleText,
        nums: nums,
        texts: texts,
        arrows: arrows,
        ret: ret,
        takeEl: takeEl,
        hasTakeaway: Boolean(takeaway)
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, yPercent: 2.5 },
        { opacity: 1, yPercent: 0, duration: d(0.12), ease: 'power2.out' },
        t(0)
      );

      tl.fromTo(
        n.topRule,
        { scaleX: 0 },
        { scaleX: 1, duration: d(0.18), ease: 'power3.inOut' },
        t(0.04)
      );

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.22), ease: 'expo.out' },
        t(0.08)
      );

      tl.fromTo(
        n.nums,
        { opacity: 0 },
        { opacity: 1, duration: d(0.12), stagger: d(0.07), ease: 'none' },
        t(0.18)
      );

      tl.fromTo(
        n.texts,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.22), stagger: d(0.07), ease: 'expo.out' },
        t(0.2)
      );

      if (n.arrows.length > 0) {
        tl.fromTo(
          n.arrows,
          { clipPath: 'inset(0% 100% 0% 0%)' },
          { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.14), stagger: d(0.07), ease: 'power3.out' },
          t(0.28)
        );
      }

      tl.fromTo(
        n.ret,
        { clipPath: 'inset(0% 0% 0% 100%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.32), ease: 'power3.inOut' },
        t(0.52)
      );

      if (n.hasTakeaway) {
        tl.fromTo(
          n.takeEl,
          { opacity: 0, yPercent: 26 },
          { opacity: 1, yPercent: 0, duration: d(0.18), ease: 'power2.out' },
          t(0.8)
        );
      }
    }
  });
})();
