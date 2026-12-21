/*
  kf-branch-tree：1→N 树形拆分 / 决策分叉图（1 个核心命题分出 2~4 条分支路径）。
  SVG 贝塞尔连线通过 pathLength="100" + 时钟代理绘制，兼容 MIT KFTimeline 精确 seek。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF branch-tree] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF branch-tree] ' + message);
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

  function normalizeRoot(raw) {
    if (typeof raw === 'string') {
      var trimmed = raw.trim();
      if (!trimmed) {
        fail('props.root 必填，且不能为空');
      }
      return { label: trimmed, sub: '' };
    }
    if (!raw || typeof raw !== 'object' || typeof raw.label !== 'string' || raw.label.trim() === '') {
      fail('props.root 必填，且必须是字符串或 { label, sub? }');
    }
    return {
      label: raw.label.trim(),
      sub: raw.sub === undefined || raw.sub === null ? '' : String(raw.sub).trim()
    };
  }

  function normalizeBranches(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.branches 必填，且必须是长度 2~4 的数组');
    }
    return raw.map(function (entry, idx) {
      if (typeof entry === 'string') {
        var trimmed = entry.trim();
        if (!trimmed) {
          fail('props.branches[' + idx + '] 不能为空字符串');
        }
        return { label: trimmed, sub: '', tag: '', highlight: false };
      }
      if (!entry || typeof entry !== 'object' || typeof entry.label !== 'string' || entry.label.trim() === '') {
        fail('props.branches[' + idx + '].label 必填，且必须是非空字符串');
      }
      return {
        label: entry.label.trim(),
        sub: entry.sub === undefined || entry.sub === null ? '' : String(entry.sub).trim(),
        tag: entry.tag === undefined || entry.tag === null ? '' : String(entry.tag).trim(),
        highlight: Boolean(entry.highlight)
      };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 长度必须等于 props.branches 长度（' + count + '）');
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

  KF.define('branch-tree', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：表达「一拆多」分类树、决策分叉路径或「1 个核心原因 → 3 条下游结果」的逻辑展开，约 3.4s。',
      '不适用：线性先后步骤（改用 timeline-steps / flow-arrow）或双边横评（改用 comparison-split）。',
      'props：root 必填（字符串或 { label, sub? }）；branches 必填 2~4 项（字符串或 { label, sub?, tag?, highlight? }）；kicker 可选；cues 可选与 branches 等长的严格递增秒数数组。',
      '默认 dur：3.4。variants：card（默认完整卡片）/ transparent（无底板叠层）。',
      '节奏：根节点弹性弹出 → SVG 贝塞尔分支线顺次绘制 → 各分支卡片对应滑入，highlight 分支以强调色锁定。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        kicker: 'DECISION TREE · 路径分流',
        root: {
          label: '口播选题怎么定',
          sub: '按受众决策阶段分流'
        },
        branches: [
          { label: '痛点避坑类', sub: '拉新泛流量，前 3 秒强情绪钩子', tag: '冷启动' },
          { label: '方法拆解类', sub: '建立专业信任，高收藏与转发', tag: '主推', highlight: true },
          { label: '案例复盘类', sub: '用真实数据临门一脚促转化', tag: '转化' }
        ]
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 3.0,
      variant: 'transparent',
      props: {
        root: 'AI 提效两条路',
        branches: [
          { label: '单点提示词', sub: '临时凑合，结果看运气', tag: '低上限' },
          { label: '结构化工作流', sub: '模板 + 校验，稳定量产', tag: '推荐', highlight: true }
        ],
        cues: [0.85, 1.55]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kicker = optionalText(props.kicker, 'kicker');
      var rootData = normalizeRoot(props.root);
      var branches = normalizeBranches(props.branches);
      validateCues(props.cues, branches.length);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var kickerEl = null;
      if (kicker) {
        kickerEl = el('div', 'kicker', kicker);
        panel.appendChild(kickerEl);
      }

      var body = el('div', 'body');

      // 根节点
      var rootEl = el('div', 'root');
      rootEl.appendChild(el('div', 'root-label', rootData.label));
      if (rootData.sub) {
        rootEl.appendChild(el('div', 'root-sub', rootData.sub));
      }
      body.appendChild(rootEl);

      // 中间贝塞尔连线 SVG
      var svgWrap = el('div', 'svg-wrap');
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 200');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('class', 'kf-branch-tree-svg');

      var paths = [];
      var count = branches.length;
      for (var i = 0; i < count; i += 1) {
        var targetY = ((i + 0.5) / count) * 200;
        var path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', 'M 0 100 C 48 100, 52 ' + targetY.toFixed(1) + ', 100 ' + targetY.toFixed(1));
        path.setAttribute('pathLength', '100');
        path.setAttribute('stroke-dasharray', '100');
        path.setAttribute('stroke-dashoffset', '100');
        path.setAttribute('class', 'kf-branch-tree-path' + (branches[i].highlight ? ' is-highlight' : ''));
        svg.appendChild(path);
        paths.push(path);
      }
      svgWrap.appendChild(svg);
      body.appendChild(svgWrap);

      // 分支卡片列表
      var branchesEl = el('div', 'branches');
      var nodeEls = [];
      for (var j = 0; j < count; j += 1) {
        var b = branches[j];
        var node = el('div', 'node');
        if (b.highlight) {
          node.classList.add('is-highlight');
        }
        var top = el('div', 'node-top');
        top.appendChild(el('span', 'node-label', b.label));
        if (b.tag) {
          top.appendChild(el('span', 'node-tag', b.tag));
        }
        node.appendChild(top);
        if (b.sub) {
          node.appendChild(el('div', 'node-sub', b.sub));
        }
        branchesEl.appendChild(node);
        nodeEls.push(node);
      }
      body.appendChild(branchesEl);

      panel.appendChild(body);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        kickerEl: kickerEl,
        rootEl: rootEl,
        paths: paths,
        nodeEls: nodeEls
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };
      var count = refs.nodeEls.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      tl.fromTo(
        refs.panel,
        { opacity: 0, y: 18, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: d(0.16), ease: 'power3.out' },
        at
      );

      if (refs.kickerEl) {
        tl.fromTo(
          refs.kickerEl,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.05)
        );
      }

      tl.fromTo(
        refs.rootEl,
        { opacity: 0, scale: 0.9, x: -14 },
        { opacity: 1, scale: 1, x: 0, duration: d(0.22), ease: 'back.out(1.4)' },
        t(0.08)
      );

      for (var i = 0; i < count; i += 1) {
        (function (idx) {
          var nodeStart = cues
            ? at + cues[idx]
            : t(0.26 + (count === 1 ? 0 : (idx / (count - 1)) * 0.36));
          var pathStart = Math.max(t(0.16), nodeStart - d(0.1));
          var pathDur = Math.min(d(0.2), Math.max(0.06, at + dur - pathStart));
          var nodeDur = Math.min(d(0.22), Math.max(0.06, at + dur - nodeStart));

          var clock = { p: 0 };
          var pathEl = refs.paths[idx];
          tl.fromTo(
            clock,
            { p: 0 },
            {
              p: 1,
              duration: pathDur,
              ease: 'power2.out',
              onUpdate: function () {
                pathEl.setAttribute('stroke-dashoffset', String(100 * (1 - clock.p)));
              }
            },
            pathStart
          );

          tl.fromTo(
            refs.nodeEls[idx],
            { opacity: 0, x: 20, scale: 0.97 },
            { opacity: 1, x: 0, scale: 1, duration: nodeDur, ease: 'power3.out' },
            nodeStart
          );
        })(i);
      }
    }
  });
})();
