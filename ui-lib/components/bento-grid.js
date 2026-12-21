/*
  kf-bento-grid：Bento 亮点网格（移植并重构自 ai-video-edit-skill/Bento，MIT License）。
  标题升起 → 1 主格 + 2–4 辅格按发布会 Bento 网格错峰弹出落位。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF bento-grid] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF bento-grid] ' + message);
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

  function validateItems(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 5) {
      fail('props.items 必填，且必须是包含 3–5 个亮点的数组');
    }
    return raw.map(function (it, i) {
      if (!it || typeof it !== 'object') {
        fail('props.items[' + i + '] 必须是对象');
      }
      return {
        title: requiredText(it.title, 'items[' + i + '].title'),
        value: optionalText(it.value, 'items[' + i + '].value'),
        sub: optionalText(it.sub, 'items[' + i + '].sub'),
        highlight: Boolean(it.highlight)
      };
    });
  }

  KF.define('bento-grid', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：发布会风 Bento 网格总览一个产品、系统或方案的 3–5 个核心亮点（首格或高亮格为主视觉），约 3.4s。',
      '不适用：有严格先后顺序的流程（改用 three-step-flow）或二维坐标定位（改用 quadrant-matrix）。',
      'props：title 可选标题；items 必填 3–5 项：{ title: string, value?: string, sub?: string, highlight?: boolean }。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：标题升起 → 主格率先缩放浮现 → 其余辅格依次从外侧轻滑落位；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: '口播引擎五大亮点',
        items: [
          { value: '30+', title: '官方组件库', sub: '覆盖数据、对比、结构与叙事全场景', highlight: true },
          { value: '100%', title: 'MIT 可商用', sub: '零商业字体与版权隐患' },
          { value: '2 比例', title: '16:9 / 9:16', sub: '容器查询自动重排' },
          { value: '0 构建', title: '离线秒开', sub: '纯 HTML/CSS/JS 直出' },
          { value: '30fps', title: '确定性回放', sub: '任意拖动无帧漂移' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        items: [
          { value: '10x', title: '剪辑提效', sub: '从脚本到成片一气呵成', highlight: true },
          { value: '2 套', title: '浅色 / 深色皮肤', sub: '一键切换零硬编码' },
          { value: '1 核', title: '轻量本地渲染', sub: '8GB 内存稳定出片' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var items = validateItems(props.items);

      var frame = el('div', 'frame');
      var wrap = el('div', 'wrap');

      var titleText = null;
      if (title) {
        var titleEl = el('h2', 'title');
        titleText = el('span', 'title-text', title);
        titleEl.appendChild(titleText);
        wrap.appendChild(titleEl);
      }

      var grid = el('div', 'grid');
      if (items.length === 3) {
        grid.classList.add('kf-bento-grid-grid-3');
      }

      var heroIdx = 0;
      for (var h = 0; h < items.length; h++) {
        if (items[h].highlight) {
          heroIdx = h;
          break;
        }
      }

      var cellNodes = items.map(function (it, i) {
        var cell = el('div', 'cell');
        if (i === heroIdx) {
          cell.classList.add('kf-bento-grid-cell-hero');
        } else if (items.length === 4 && i === 3) {
          cell.classList.add('kf-bento-grid-cell-wide');
        }
        if (it.value) {
          cell.appendChild(el('p', 'val', it.value));
        }
        cell.appendChild(el('h3', 'name', it.title));
        if (it.sub) {
          cell.appendChild(el('p', 'sub', it.sub));
        }
        grid.appendChild(cell);
        return cell;
      });

      wrap.appendChild(grid);
      frame.appendChild(wrap);
      ctx.root.appendChild(frame);

      return {
        titleText: titleText,
        cellNodes: cellNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.cellNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      if (n.titleText) {
        tl.fromTo(
          n.titleText,
          { yPercent: 105 },
          { yPercent: 0, duration: d(0.16), ease: 'expo.out' },
          t(0)
        );
      }

      var base = 0.08;
      var span = 0.5;
      var step = count > 1 ? span / (count - 1) : 0;

      n.cellNodes.forEach(function (cell, i) {
        var s = base + i * step;
        tl.fromTo(
          cell,
          { opacity: 0, y: 20, scale: 0.94 },
          { opacity: 1, y: 0, scale: 1, duration: d(0.22), ease: 'power3.out' },
          t(s)
        );
      });
    }
  });
})();
