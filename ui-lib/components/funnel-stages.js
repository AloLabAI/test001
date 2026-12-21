/*
  kf-funnel-stages：转化漏斗（移植并重构自 ai-video-edit-skill/Funnel，MIT License）。
  面板浮现 → 标题升起 → 3–5 层梯形漏斗从上往下逐层收窄落位 → 最底层强调锁定转化结果。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF funnel-stages] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF funnel-stages] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null || value === '') {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function validateStages(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 5) {
      fail('props.stages 必填，且必须是包含 3–5 层的数组');
    }
    return raw.map(function (s, i) {
      if (!s || typeof s !== 'object') {
        fail('props.stages[' + i + '] 必须是对象');
      }
      return {
        label: requiredText(s.label, 'stages[' + i + '].label'),
        value: optionalText(s.value, 'stages[' + i + '].value')
      };
    });
  }

  KF.define('funnel-stages', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：转化漏斗、流量筛选、招聘/销售转化链路等逐层收窄结构（3–5 层），约 3.4s。',
      '不适用：自下而上的底座层级结构（改用 pyramid-layers）或平级步骤流（改用 three-step-flow）。',
      'props：title 必填字符串；stages 必填 3–5 项对象：{ label: string, value?: string }。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 标题升起 → 漏斗层从上至下依次落位展开 → 最终转化层实心高亮；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '内容获客转化漏斗',
        stages: [
          { label: '自然曝光触达', value: '100%' },
          { label: '前 3 秒有效停留', value: '48%' },
          { label: '完播与点赞互动', value: '19%' },
          { label: '私信咨询成交', value: '4.2%' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        title: '选题筛选三道关',
        stages: [
          { label: '热点灵感池', value: '50 条' },
          { label: '受众强痛点', value: '12 条' },
          { label: '本周精剪上片', value: '3 条' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var stages = validateStages(props.stages);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      panel.appendChild(titleEl);

      var stack = el('div', 'stack');
      var n = stages.length;
      var W = 600;
      var H = 80;

      var stageNodes = stages.map(function (st, i) {
        var row = el('div', 'stage');
        if (i === n - 1) {
          row.classList.add('kf-funnel-stages-stage-last');
        } else if (i >= Math.floor(n / 2)) {
          row.classList.add('kf-funnel-stages-stage-mid');
        }

        var topRatio = 1 - (i / n) * 0.52;
        var botRatio = 1 - ((i + 1) / n) * 0.52;
        var topW = W * topRatio;
        var botW = W * botRatio;
        var pts = [
          ((W - topW) / 2).toFixed(1) + ',2',
          ((W + topW) / 2).toFixed(1) + ',2',
          ((W + botW) / 2).toFixed(1) + ',' + (H - 2),
          ((W - botW) / 2).toFixed(1) + ',' + (H - 2)
        ].join(' ');

        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('class', 'kf-funnel-stages-svg');
        var poly = document.createElementNS(SVG_NS, 'polygon');
        poly.setAttribute('points', pts);
        poly.setAttribute('class', 'kf-funnel-stages-poly');
        svg.appendChild(poly);
        row.appendChild(svg);

        var content = el('div', 'content');
        content.appendChild(el('span', 'label', st.label));
        if (st.value) {
          content.appendChild(el('span', 'val', st.value));
        }
        row.appendChild(content);
        stack.appendChild(row);
        return row;
      });

      panel.appendChild(stack);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        stageNodes: stageNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.stageNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.15), ease: 'power3.out' },
        t(0)
      );

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.18), ease: 'expo.out' },
        t(0.05)
      );

      var base = 0.2;
      var span = 0.5;
      var step = count > 1 ? span / (count - 1) : 0;

      n.stageNodes.forEach(function (row, i) {
        var s = base + i * step;
        tl.fromTo(
          row,
          { opacity: 0, y: -18, scaleX: 0.92 },
          { opacity: 1, y: 0, scaleX: 1, duration: d(0.22), ease: 'power3.out' },
          t(s)
        );
      });
    }
  });
})();
