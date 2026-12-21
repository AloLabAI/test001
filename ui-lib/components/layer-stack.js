/*
  kf-layer-stack：等宽架构分层堆叠卡（2~5 层，自下而上夯实底座或自上而下逐层拆解）。
  支持可选 cues 数组按口播节奏逐层落位。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF layer-stack] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF layer-stack] ' + message);
  }

  function optionalText(value, field) {
    if (value === undefined || value === null) {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function normalizeLayers(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      fail('props.layers 必填，且必须是长度 2~5 的数组');
    }
    return raw.map(function (entry, idx) {
      if (typeof entry === 'string') {
        var trimmed = entry.trim();
        if (!trimmed) {
          fail('props.layers[' + idx + '] 不能为空字符串');
        }
        return { name: trimmed, sub: '', tag: '', accent: false };
      }
      if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || entry.name.trim() === '') {
        fail('props.layers[' + idx + '].name 必填，且必须是非空字符串');
      }
      return {
        name: entry.name.trim(),
        sub: entry.sub === undefined || entry.sub === null ? '' : String(entry.sub).trim(),
        tag: entry.tag === undefined || entry.tag === null ? '' : String(entry.tag).trim(),
        accent: Boolean(entry.accent)
      };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 长度必须等于 props.layers 长度（' + count + '）');
    }
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
        fail('props.cues[' + i + '] 必须是 >= 0 的有限秒数');
      }
      if (i > 0 && v <= raw[i - 1]) {
        fail('props.cues 必须严格递增');
      }
      if (typeof dur === 'number' && v >= dur) {
        fail('props.cues[' + i + '] (' + v + 's) 必须小于 dur (' + dur + 's)');
      }
    }
    return raw;
  }

  KF.define('layer-stack', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },

    doc: [
      '适用：展示系统架构分层、技术栈、产品能力底座或组织层级（等宽水平堆叠，无金字塔大小隐喻），约 3.2s。',
      '不适用：上尖下宽的少数精英/漏斗缩减模型（改用 pyramid-tiers / funnel-flow）。',
      'props：layers 必填 2~5 项（字符串或 { name, sub?, tag?, accent? }，数组从顶层到底层排列）；title 可选；direction 可选 up（默认自底向上筑基）| down（自顶向下拆解）；cues 可选与 layers 等长的严格递增秒数数组。',
      '默认 dur：3.2。variants：card（默认完整卡片）/ transparent（无底板叠层）。',
      '节奏：外框与标题显现 → 按 direction 顺序逐层弹落堆叠，accent 层以主色高亮锁定。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.2,
      variant: 'card',
      props: {
        title: 'AI 视频工程四层架构',
        direction: 'up',
        layers: [
          { name: '导演编排层', sub: '分镜规划 · 节拍对齐 · 视觉审校', tag: 'L4', accent: true },
          { name: '组件资产层', sub: '50+ 令牌化动效组件 · 零硬编码', tag: 'L3' },
          { name: '编译与校验层', sub: 'Schema 校验 · 安全区碰撞防重', tag: 'L2' },
          { name: '渲染底座层', sub: 'MIT 时间轴运行时 · 确定性出片', tag: 'L1' }
        ]
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: '能力拆解 · TOP-DOWN',
        direction: 'down',
        layers: [
          { name: '外显表达', sub: '镜头感与语言节奏', tag: '表层' },
          { name: '结构框架', sub: '钩子 · 论证 · 反转', tag: '中层', accent: true },
          { name: '底层认知', sub: '行业一线实战经验', tag: '底座' }
        ],
        cues: [0.45, 1.05, 1.65]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var direction = optionalText(props.direction, 'direction') || 'up';
      if (direction !== 'up' && direction !== 'down') {
        fail('props.direction 仅支持 up 或 down，收到 ' + direction);
      }
      var layers = normalizeLayers(props.layers);
      validateCues(props.cues, layers.length);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleEl = null;
      if (title) {
        titleEl = el('h3', 'title', title);
        panel.appendChild(titleEl);
      }

      var wrap = el('div', 'layers');
      var layerEls = [];
      for (var i = 0; i < layers.length; i += 1) {
        var item = layers[i];
        var row = el('div', 'layer');
        if (item.accent) {
          row.classList.add('is-accent');
        }
        var left = el('div', 'left');
        left.appendChild(el('span', 'idx', '0' + (layers.length - i)));
        var copy = el('div', 'copy');
        copy.appendChild(el('span', 'name', item.name));
        if (item.sub) {
          copy.appendChild(el('span', 'sub', item.sub));
        }
        left.appendChild(copy);
        row.appendChild(left);
        if (item.tag) {
          row.appendChild(el('span', 'tag', item.tag));
        }
        wrap.appendChild(row);
        layerEls.push(row);
      }

      panel.appendChild(wrap);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleEl: titleEl,
        layerEls: layerEls,
        direction: direction
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };
      var count = refs.layerEls.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      tl.fromTo(
        refs.panel,
        { opacity: 0, y: 18, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: d(0.16), ease: 'power3.out' },
        at
      );

      if (refs.titleEl) {
        tl.fromTo(
          refs.titleEl,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.15), ease: 'power2.out' },
          t(0.05)
        );
      }

      var ordered = refs.direction === 'up'
        ? refs.layerEls.slice().reverse()
        : refs.layerEls.slice();
      var fromY = refs.direction === 'up' ? 22 : -22;

      for (var i = 0; i < count; i += 1) {
        var start = cues
          ? at + cues[i]
          : t(0.16 + (count === 1 ? 0 : (i / (count - 1)) * 0.44));
        var rowDur = Math.min(d(0.26), Math.max(0.08, at + dur - start));
        tl.fromTo(
          ordered[i],
          { opacity: 0, y: fromY, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: rowDur, ease: 'back.out(1.25)' },
          start
        );
      }
    }
  });
})();
