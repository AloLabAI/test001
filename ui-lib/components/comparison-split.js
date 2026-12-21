/*
  kf-comparison-split：A vs B 优劣 / 前后双栏对比卡（单轮）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF comparison-split] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF comparison-split] ' + message);
  }

  function isPlainObject(value) {
    return Object.prototype.toString.call(value) === '[object Object]';
  }

  function readSide(raw, name) {
    if (!isPlainObject(raw)) {
      fail('props.' + name + ' 必须是对象 { label, heading, points }');
    }
    if (typeof raw.heading !== 'string' || raw.heading.trim() === '') {
      fail('props.' + name + '.heading 必填非空字符串');
    }
    if (!Array.isArray(raw.points) || raw.points.length < 1 || raw.points.length > 4) {
      fail('props.' + name + '.points 必填，且为 1–4 条非空字符串数组');
    }
    var points = raw.points.map(function (item, idx) {
      if (typeof item !== 'string' || item.trim() === '') {
        fail('props.' + name + '.points[' + idx + '] 必须是非空字符串');
      }
      return item.trim();
    });
    var label = raw.label === undefined || raw.label === null ? '' : String(raw.label).trim();
    return {
      label: label,
      heading: raw.heading.trim(),
      points: points
    };
  }

  KF.define('comparison-split', {
    variants: ['default'],
    defaults: { dur: 3.4, variant: 'default' },

    doc: [
      '适用：口播进行 A vs B 方案对比、新旧做法反差、避坑对照（约 3.4s）；16:9 左右双卡，9:16 自动纵向重排为上下双卡。',
      '不适用：超过 2 方对比、单栏要点列表。',
      'props：left / right 必填对象 { label?, heading, points(1–4条) }；title 可选顶标题；badge 可选中央徽标（默认 VS）；highlight 可选 right（默认）| left | none，用强调色突出推荐侧。',
      '默认 dur：3.4。',
      '节奏：标题浮现 → 左侧卡片入场 → 中央 VS 徽章旋转弹入 → 右侧强调卡推进 → 两侧要点依次错峰显现，止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'default',
      props: {
        title: '口播剪辑架构对比',
        badge: 'VS',
        highlight: 'right',
        left: {
          label: '传统模板流',
          heading: '样式写死 · 不可商用',
          points: [
            '每个组件硬编码配色与字体',
            '依赖限制性商用渲染框架',
            '无法无缝升级为可视化工作台'
          ]
        },
        right: {
          label: '全局约束架构',
          heading: '皮肤解耦 · 全 MIT 商用',
          points: [
            '组件仅消费语义 Token，一键换肤',
            'HyperFrames + 纯 JS 时间轴全商用合规',
            'Timeline IR 直通二期可视化工作台'
          ]
        }
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var left = readSide(props.left, 'left');
      var right = readSide(props.right, 'right');
      var title = props.title ? String(props.title).trim() : '';
      var badgeText = props.badge === undefined || props.badge === null ? 'VS' : String(props.badge).trim();
      var highlight = props.highlight === undefined ? 'right' : String(props.highlight);
      if (highlight !== 'right' && highlight !== 'left' && highlight !== 'none') {
        fail('props.highlight 只支持 right / left / none');
      }

      var frame = el('div', 'frame');
      var titleEl = el('h3', 'title', title);
      titleEl.hidden = title === '';
      frame.appendChild(titleEl);

      var grid = el('div', 'grid');

      function buildCol(side, isHot) {
        var col = el('div', isHot ? 'col col-hot' : 'col');
        if (side.label) {
          col.appendChild(el('span', 'label', side.label));
        }
        col.appendChild(el('h4', 'heading', side.heading));
        var ul = el('ul', 'list');
        var itemEls = side.points.map(function (pt) {
          var li = el('li', 'item');
          var dot = el('span', 'dot');
          dot.setAttribute('aria-hidden', 'true');
          li.appendChild(dot);
          li.appendChild(el('span', 'text', pt));
          ul.appendChild(li);
          return li;
        });
        col.appendChild(ul);
        return { col: col, items: itemEls };
      }

      var leftRef = buildCol(left, highlight === 'left');
      var rightRef = buildCol(right, highlight === 'right');

      grid.appendChild(leftRef.col);
      grid.appendChild(rightRef.col);

      var badgeEl = el('div', 'badge', badgeText);
      badgeEl.hidden = badgeText === '';
      grid.appendChild(badgeEl);

      frame.appendChild(grid);
      ctx.root.appendChild(frame);

      return {
        title: titleEl,
        hasTitle: title !== '',
        leftCol: leftRef.col,
        leftItems: leftRef.items,
        rightCol: rightRef.col,
        rightItems: rightRef.items,
        badge: badgeEl,
        hasBadge: badgeText !== ''
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var t = function (ratio) { return at + dur * ratio; };
      var s = function (ratio) { return dur * ratio; };

      if (n.hasTitle) {
        tl.fromTo(
          n.title,
          { opacity: 0, yPercent: -16 },
          { opacity: 1, yPercent: 0, duration: s(0.18), ease: 'power2.out' },
          t(0)
        );
      }

      tl.fromTo(
        n.leftCol,
        { opacity: 0, xPercent: -6, scale: 0.96 },
        { opacity: 1, xPercent: 0, scale: 1, duration: s(0.24), ease: 'power3.out' },
        t(0.08)
      );

      if (n.hasBadge) {
        tl.fromTo(
          n.badge,
          { opacity: 0, xPercent: -50, yPercent: -50, scale: 0.4, rotation: -18 },
          { opacity: 1, xPercent: -50, yPercent: -50, scale: 1, rotation: 0, duration: s(0.24), ease: 'back.out(1.6)' },
          t(0.22)
        );
      }

      tl.fromTo(
        n.rightCol,
        { opacity: 0, xPercent: 6, scale: 0.96 },
        { opacity: 1, xPercent: 0, scale: 1, duration: s(0.24), ease: 'power3.out' },
        t(0.26)
      );

      var leftStep = 0.08;
      n.leftItems.forEach(function (item, idx) {
        tl.fromTo(
          item,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: s(0.18), ease: 'power2.out' },
          t(0.22 + idx * leftStep)
        );
      });

      var rightStep = 0.08;
      n.rightItems.forEach(function (item, idx) {
        tl.fromTo(
          item,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: s(0.18), ease: 'power2.out' },
          t(0.42 + idx * rightStep)
        );
      });
    }
  });
})();
