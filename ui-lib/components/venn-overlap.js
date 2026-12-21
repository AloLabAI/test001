/*
  kf-venn-overlap：韦恩交集图（移植并重构自 ai-video-edit-skill/Venn，MIT License）。
  面板浮现 → 2–3 个集合圆从外侧滑入交叠 → 中心交集核心结论徽章弹出高亮。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF venn-overlap] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF venn-overlap] ' + message);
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

  function validateSets(raw) {
    if (!Array.isArray(raw) || (raw.length !== 2 && raw.length !== 3)) {
      fail('props.sets 必填，且必须是包含 2 或 3 个集合的数组');
    }
    return raw.map(function (s, i) {
      if (typeof s === 'string') {
        return { label: requiredText(s, 'sets[' + i + ']'), sub: '' };
      }
      if (!s || typeof s !== 'object') {
        fail('props.sets[' + i + '] 必须是字符串或对象');
      }
      return {
        label: requiredText(s.label, 'sets[' + i + '].label'),
        sub: optionalText(s.sub, 'sets[' + i + '].sub')
      };
    });
  }

  KF.define('venn-overlap', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：表达 2–3 个要素的黄金交集、“既要又要”核心落点或跨界优势（2–3 集合），约 3.4s。',
      '不适用：同心包含层级（改用 nested-rings）或正反二元对立（改用 comparison-split）。',
      'props：title 可选；sets 必填 2–3 项（字符串或 { label, sub? }）；overlap 必填交集核心结论词。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片浮入 → 各集合圆从外侧滑入交叠 → 中心交集核心结论徽章缩放弹出；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '爆款口播的黄金交集',
        sets: [
          { label: '硬核观点', sub: '信息密度' },
          { label: '节奏动效', sub: '视觉锚点' },
          { label: '真实人设', sub: '信任背书' }
        ],
        overlap: '高完播成交'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        sets: [
          { label: '低门槛 HTML', sub: 'AI 易写易改' },
          { label: '确定性时间轴', sub: '逐帧稳定渲染' }
        ],
        overlap: '工业化出片'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var sets = validateSets(props.sets);
      var overlap = requiredText(props.overlap, 'overlap');

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        panel.appendChild(titleEl);
      }

      var stage = el('div', 'stage');
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 600 380');
      svg.setAttribute('class', 'kf-venn-overlap-svg');

      var layout2 = [
        { cx: 215, cy: 190, r: 132, lx: 158, ly: 185, dx: -70, dy: 0 },
        { cx: 385, cy: 190, r: 132, lx: 442, ly: 185, dx: 70, dy: 0 }
      ];
      var layout3 = [
        { cx: 300, cy: 134, r: 112, lx: 300, ly: 82, dx: 0, dy: -60 },
        { cx: 222, cy: 244, r: 112, lx: 162, ly: 274, dx: -64, dy: 44 },
        { cx: 378, cy: 244, r: 112, lx: 438, ly: 274, dx: 64, dy: 44 }
      ];
      var coords = sets.length === 2 ? layout2 : layout3;

      var groups = sets.map(function (s, i) {
        var c = coords[i];
        var g = document.createElementNS(SVG_NS, 'g');

        var circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('cx', String(c.cx));
        circle.setAttribute('cy', String(c.cy));
        circle.setAttribute('r', String(c.r));
        circle.setAttribute('class', 'kf-venn-overlap-circle-' + i);
        g.appendChild(circle);

        var lbl = document.createElementNS(SVG_NS, 'text');
        lbl.setAttribute('x', String(c.lx));
        lbl.setAttribute('y', String(c.ly));
        lbl.setAttribute('class', 'kf-venn-overlap-set-label');
        lbl.textContent = s.label;
        g.appendChild(lbl);

        if (s.sub) {
          var sub = document.createElementNS(SVG_NS, 'text');
          sub.setAttribute('x', String(c.lx));
          sub.setAttribute('y', String(c.ly + 22));
          sub.setAttribute('class', 'kf-venn-overlap-set-sub');
          sub.textContent = s.sub;
          g.appendChild(sub);
        }

        svg.appendChild(g);
        return { g: g, dx: c.dx, dy: c.dy };
      });

      stage.appendChild(svg);

      var core = el('div', 'core', overlap);
      if (sets.length === 3) {
        core.style.marginTop = '22px';
      }
      stage.appendChild(core);

      panel.appendChild(stage);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleText: titleText,
        groups: groups,
        core: core
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.groups.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: d(0.14), ease: 'power3.out' },
        t(0)
      );

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.16), ease: 'expo.out' },
          t(0.04)
        );
      }

      var base = 0.14;
      var span = 0.36;
      var step = count > 1 ? span / (count - 1) : 0;

      n.groups.forEach(function (grp, i) {
        var s = base + i * step;
        tl.fromTo(
          grp.g,
          { opacity: 0, x: grp.dx, y: grp.dy },
          { opacity: 1, x: 0, y: 0, duration: d(0.28), ease: 'power3.out' },
          t(s)
        );
      });

      tl.fromTo(
        n.core,
        { opacity: 0, scale: 0.65 },
        { opacity: 1, scale: 1, duration: d(0.22), ease: 'back.out(1.7)' },
        t(0.7)
      );
    }
  });
})();
