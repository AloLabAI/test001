/*
  kf-timeline-scan：时间线推进（移植并重构自 hyperframes-motion-library，MIT License）。
  面板擦入 → 标题升起 → 主轴展开 → 扫描线推进并依次点亮 2–5 个时间节点。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF timeline-scan] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF timeline-scan] ' + message);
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

  function validateNodes(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      fail('props.nodes 必填，且必须是包含 2–5 项的数组');
    }
    return raw.map(function (node, i) {
      if (!node || typeof node !== 'object') {
        fail('props.nodes[' + i + '] 必须是对象');
      }
      var time = requiredText(node.time, 'nodes[' + i + '].time');
      var label = requiredText(node.label, 'nodes[' + i + '].label');
      var desc = optionalText(node.desc, 'nodes[' + i + '].desc', '');
      return { time: time, label: label, desc: desc };
    });
  }

  KF.define('timeline-scan', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：口播按时间顺序或演进阶段推进（年份演进、项目里程碑、从 0 到 1 的阶段变化），2–5 个节点，约 3.4s。',
      '不适用：并列无序条目（改用 checklist-pop）或因果逻辑推导（改用 cause-chain）。',
      'props：title 必填字符串；nodes 必填 2–5 项数组 [{ time, label, desc? }]（desc 留空隐藏）。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：面板擦入 → 标题升起 → 主轴展开 → 扫描线逐节点推进并双层点亮刻度与编号；单轮止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '从想法到系统',
        nodes: [
          { time: '01', label: '做一次', desc: '先跑通单期手工样本' },
          { time: '02', label: '存模板', desc: '把高频结构沉淀进组件库' },
          { time: '03', label: '反复生成', desc: '只改数据实现批量出片' }
        ]
      }
    },

    demoAlt: {
      at: 0.45,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '内容生产演进',
        nodes: [
          { time: '2023', label: '纯手工剪辑' },
          { time: '2024', label: '半自动模板' },
          { time: '2025', label: '脚本化编排' },
          { time: '2026', label: 'AI 导演流' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var nodes = validateNodes(props.nodes);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      panel.appendChild(titleEl);

      var trackWrap = el('div', 'track-wrap');
      trackWrap.style.gridTemplateColumns = 'repeat(' + nodes.length + ', minmax(0, 1fr))';

      var line = el('div', 'line');
      line.setAttribute('aria-hidden', 'true');
      var lineFill = el('div', 'line-fill');
      lineFill.setAttribute('aria-hidden', 'true');
      trackWrap.appendChild(line);
      trackWrap.appendChild(lineFill);

      var itemNodes = nodes.map(function (nd) {
        var nodeEl = el('div', 'node');

        var dot = el('div', 'dot');
        var dotBase = el('span', 'dot-base', nd.time);
        var dotHot = el('span', 'dot-hot', nd.time);
        dotHot.setAttribute('aria-hidden', 'true');
        dot.appendChild(dotBase);
        dot.appendChild(dotHot);

        var tick = el('div', 'tick');
        var tickHot = el('span', 'tick-hot');
        tickHot.setAttribute('aria-hidden', 'true');
        tick.appendChild(tickHot);

        var labelEl = el('p', 'label', nd.label);
        var descEl = el('p', 'desc', nd.desc);
        if (!nd.desc) {
          descEl.hidden = true;
        }

        nodeEl.appendChild(dot);
        nodeEl.appendChild(tick);
        nodeEl.appendChild(labelEl);
        nodeEl.appendChild(descEl);
        trackWrap.appendChild(nodeEl);

        return {
          dotBase: dotBase,
          dotHot: dotHot,
          tick: tick,
          tickHot: tickHot,
          labelEl: labelEl,
          descEl: descEl,
          hasDesc: Boolean(nd.desc)
        };
      });

      panel.appendChild(trackWrap);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        line: line,
        lineFill: lineFill,
        itemNodes: itemNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var isPortrait = ctx.ratio === '9:16';
      var count = n.itemNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: d(0.18), ease: 'expo.out' },
        t(0)
      );

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.22), ease: 'expo.out' },
        t(0.08)
      );

      if (isPortrait) {
        tl.fromTo(n.line, { scaleY: 0 }, { scaleY: 1, duration: d(0.2), ease: 'power3.inOut' }, t(0.16));
        tl.fromTo(n.lineFill, { scaleY: 0 }, { scaleY: 1, duration: d(0.62), ease: 'power2.inOut' }, t(0.26));
      } else {
        tl.fromTo(n.line, { scaleX: 0 }, { scaleX: 1, duration: d(0.2), ease: 'power3.inOut' }, t(0.16));
        tl.fromTo(n.lineFill, { scaleX: 0 }, { scaleX: 1, duration: d(0.62), ease: 'power2.inOut' }, t(0.26));
      }

      var base = 0.28;
      var span = 0.48;
      var step = count > 1 ? span / (count - 1) : 0;

      n.itemNodes.forEach(function (it, i) {
        var s = base + i * step;
        tl.fromTo([it.dotBase, it.tick], { opacity: 0 }, { opacity: 1, duration: d(0.1), ease: 'none' }, t(s));
        tl.fromTo([it.dotHot, it.tickHot], { opacity: 0 }, { opacity: 1, duration: d(0.14), ease: 'sine.inOut' }, t(s + 0.03));
        tl.fromTo(
          it.labelEl,
          { opacity: 0, yPercent: 22 },
          { opacity: 1, yPercent: 0, duration: d(0.16), ease: 'power2.out' },
          t(s + 0.04)
        );
        if (it.hasDesc) {
          tl.fromTo(
            it.descEl,
            { opacity: 0, yPercent: 18 },
            { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power2.out' },
            t(Math.min(0.86, s + 0.1))
          );
        }
      });
    }
  });
})();
