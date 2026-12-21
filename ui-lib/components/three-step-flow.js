/*
  kf-three-step-flow：三步流程（移植并重构自 hyperframes-motion-library，MIT License）。
  顶条伸展 → 标题遮罩升起 → 主轴轨道铺开 → 进度填充与 2–4 个步骤依次揭示。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF three-step-flow] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF three-step-flow] ' + message);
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
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.steps 必填，且必须是包含 2–4 项的数组');
    }
    return raw.map(function (step, i) {
      if (!step || typeof step !== 'object') {
        fail('props.steps[' + i + '] 必须是对象');
      }
      var defaultIdx = (i + 1 < 10 ? '0' : '') + (i + 1);
      var index = optionalText(step.index, 'steps[' + i + '].index', defaultIdx) || defaultIdx;
      var title = requiredText(step.title, 'steps[' + i + '].title');
      var desc = optionalText(step.desc, 'steps[' + i + '].desc', '');
      return { index: index, title: title, desc: desc };
    });
  }

  KF.define('three-step-flow', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：口播讲解方法论、操作步骤或三段式结构（2–4 步，经典为 3 步），约 3.4s。',
      '不适用：超过 4 步的长流程（改用 world-canvas 或 skeleton-fill）或无序列表（改用 checklist-pop）。',
      'props：title 必填字符串；steps 必填 2–4 项数组 [{ index?, title, desc? }]（index 缺省自动补 01/02/03，desc 留空隐藏）。',
      '默认 dur：3.4。variants：card（默认带表面卡片）/ transparent（透明无底盒）。',
      '节奏：顶条展开 → 标题升起 → 轨道推进 → 各步编号、标题、说明错峰揭示；单轮止于终态，不含退场。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '把知识讲清楚的三步',
        steps: [
          { index: '01', title: '定义问题', desc: '先说清楚它到底解决什么痛点' },
          { index: '02', title: '拆开机制', desc: '再讲背后的关键结构为什么成立' },
          { index: '03', title: '给出动作', desc: '最后落到观众立刻能照做的步骤' }
        ]
      }
    },

    demoAlt: {
      at: 0.5,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '口播自动化剪辑流',
        steps: [
          { title: '转字幕', desc: '提取精准时间码' },
          { title: '定分镜', desc: '规划景别与 B-roll' },
          { title: '一键成片', desc: '确定性离线渲染' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var steps = validateSteps(props.steps);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var head = el('div', 'head');
      var bar = el('span', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      head.appendChild(bar);
      head.appendChild(titleEl);
      panel.appendChild(head);

      var stepsWrap = el('div', 'steps');
      stepsWrap.style.gridTemplateColumns = 'repeat(' + steps.length + ', minmax(0, 1fr))';

      var rail = el('div', 'rail');
      rail.setAttribute('aria-hidden', 'true');
      var railFill = el('div', 'rail-fill');
      rail.appendChild(railFill);
      stepsWrap.appendChild(rail);

      var stepNodes = steps.map(function (st) {
        var art = el('article', 'step');
        var idxEl = el('div', 'index', st.index);
        var stTitle = el('h3', 'step-title');
        var stTitleText = el('span', 'step-title-text', st.title);
        stTitle.appendChild(stTitleText);
        var descEl = el('p', 'desc', st.desc);
        if (!st.desc) {
          descEl.hidden = true;
        }
        art.appendChild(idxEl);
        art.appendChild(stTitle);
        art.appendChild(descEl);
        stepsWrap.appendChild(art);
        return {
          idxEl: idxEl,
          titleText: stTitleText,
          descEl: descEl,
          hasDesc: Boolean(st.desc)
        };
      });

      panel.appendChild(stepsWrap);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        bar: bar,
        titleText: titleText,
        rail: rail,
        railFill: railFill,
        stepNodes: stepNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var isPortrait = ctx.ratio === '9:16';
      var count = n.stepNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, yPercent: 2.5 },
        { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power2.out' },
        t(0)
      );

      tl.fromTo(
        n.bar,
        { scaleX: 0 },
        { scaleX: 1, duration: d(0.18), ease: 'power3.inOut' },
        t(0.05)
      );

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.24), ease: 'expo.out' },
        t(0.1)
      );

      if (isPortrait) {
        tl.fromTo(n.rail, { scaleY: 0 }, { scaleY: 1, duration: d(0.2), ease: 'power2.inOut' }, t(0.22));
        tl.fromTo(n.railFill, { scaleY: 0 }, { scaleY: 1, duration: d(0.5), ease: 'power3.inOut' }, t(0.3));
      } else {
        tl.fromTo(n.rail, { scaleX: 0 }, { scaleX: 1, duration: d(0.2), ease: 'power2.inOut' }, t(0.22));
        tl.fromTo(n.railFill, { scaleX: 0 }, { scaleX: 1, duration: d(0.5), ease: 'power3.inOut' }, t(0.3));
      }

      var base = 0.34;
      var span = 0.38;
      var step = count > 1 ? span / (count - 1) : 0;

      n.stepNodes.forEach(function (sn, i) {
        var s = base + i * step;
        tl.fromTo(sn.idxEl, { opacity: 0 }, { opacity: 1, duration: d(0.12), ease: 'none' }, t(s));
        tl.fromTo(sn.titleText, { yPercent: 105 }, { yPercent: 0, duration: d(0.22), ease: 'expo.out' }, t(s + 0.03));
        if (sn.hasDesc) {
          tl.fromTo(
            sn.descEl,
            { opacity: 0, yPercent: 20 },
            { opacity: 1, yPercent: 0, duration: d(0.16), ease: 'power2.out' },
            t(Math.min(0.84, s + 0.1))
          );
        }
      });
    }
  });
})();
