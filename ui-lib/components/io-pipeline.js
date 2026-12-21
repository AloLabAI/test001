/*
  kf-io-pipeline：多输入 → 核心引擎 → 多输出流水线（通用工作流 / 加工转化管道图）。
  连接箭头通过 pathLength="100" + 时钟代理绘制；支持可选 3 段 cues（输入 / 引擎 / 输出）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF io-pipeline] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF io-pipeline] ' + message);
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

  function normalizeChips(raw, field) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) {
      fail('props.' + field + ' 必填，且必须是长度 1~3 的数组');
    }
    return raw.map(function (entry, idx) {
      if (typeof entry === 'string') {
        var trimmed = entry.trim();
        if (!trimmed) {
          fail('props.' + field + '[' + idx + '] 不能为空字符串');
        }
        return { label: trimmed, tag: '' };
      }
      if (!entry || typeof entry !== 'object' || typeof entry.label !== 'string' || entry.label.trim() === '') {
        fail('props.' + field + '[' + idx + '].label 必填，且必须是非空字符串');
      }
      return {
        label: entry.label.trim(),
        tag: entry.tag === undefined || entry.tag === null ? '' : String(entry.tag).trim()
      };
    });
  }

  function normalizeEngine(raw) {
    if (typeof raw === 'string') {
      var trimmed = raw.trim();
      if (!trimmed) {
        fail('props.engine 必填，且不能为空');
      }
      return { label: trimmed, sub: '', badge: 'CORE' };
    }
    if (!raw || typeof raw !== 'object' || typeof raw.label !== 'string' || raw.label.trim() === '') {
      fail('props.engine 必填，且必须是字符串或 { label, sub?, badge? }');
    }
    return {
      label: raw.label.trim(),
      sub: raw.sub === undefined || raw.sub === null ? '' : String(raw.sub).trim(),
      badge: raw.badge === undefined || raw.badge === null ? 'CORE' : String(raw.badge).trim() || 'CORE'
    };
  }

  function validateCues(raw, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== 3) {
      fail('props.cues 必须是长度为 3 的秒数数组（依次对应 输入 / 核心引擎 / 输出）');
    }
    for (var i = 0; i < 3; i += 1) {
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

  function createArrowSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 44 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-io-pipeline-arrow-svg');

    var shaft = document.createElementNS(SVG_NS, 'path');
    shaft.setAttribute('d', 'M 4 12 L 36 12');
    shaft.setAttribute('pathLength', '100');
    shaft.setAttribute('stroke-dasharray', '100');
    shaft.setAttribute('stroke-dashoffset', '100');
    shaft.setAttribute('class', 'kf-io-pipeline-arrow-path');

    var head = document.createElementNS(SVG_NS, 'path');
    head.setAttribute('d', 'M 28 5 L 38 12 L 28 19');
    head.setAttribute('pathLength', '100');
    head.setAttribute('stroke-dasharray', '100');
    head.setAttribute('stroke-dashoffset', '100');
    head.setAttribute('class', 'kf-io-pipeline-arrow-path');

    svg.appendChild(shaft);
    svg.appendChild(head);
    return { svg: svg, paths: [shaft, head] };
  }

  KF.define('io-pipeline', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：表达「多源输入 → 核心引擎/黑盒处理 → 结构化产出」的端到端工作流、AI 流水线或业务转化管道，约 3.4s。',
      '不适用：线性多步 SOP（改用 timeline-steps / flow-arrow）或 1→N 树形分叉（改用 branch-tree）。',
      'props：inputs 必填 1~3 项（字符串或 { label, tag? }）；engine 必填（字符串或 { label, sub?, badge? }）；outputs 必填 1~3 项；title 可选；cues 可选长度为 3 的严格递增秒数数组（对应输入 / 引擎 / 输出三阶段）。',
      '默认 dur：3.4。variants：card（默认完整卡片）/ transparent（无底板叠层）。',
      '节奏：左侧输入项依次滑入 → 左箭头绘制 → 中央引擎弹性弹出并扫光 → 右箭头绘制 → 右侧产出项顺次落位。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'AI 口播自动剪辑管线',
        inputs: [
          { label: '口播粗剪视频', tag: 'MP4' },
          { label: '带时间戳字幕', tag: 'SRT' },
          { label: '动效组件索引', tag: 'INDEX' }
        ],
        engine: {
          badge: 'ENGINE',
          label: 'AI 导演编排引擎',
          sub: '分镜规划 · 节拍对齐 · 安全区防重'
        },
        outputs: [
          { label: '交互预览时间轴', tag: 'LIVE' },
          { label: '成片高质量导出', tag: '1080P' }
        ]
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 3.0,
      variant: 'transparent',
      props: {
        inputs: ['原始访谈录音', '竞品数据表'],
        engine: { badge: 'AGENT', label: '结构化洞察引擎', sub: '自动聚类 + 提炼金句' },
        outputs: ['1 页决策简报', '3 条爆款选题'],
        cues: [0.35, 1.15, 1.95]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var inputs = normalizeChips(props.inputs, 'inputs');
      var engine = normalizeEngine(props.engine);
      var outputs = normalizeChips(props.outputs, 'outputs');
      validateCues(props.cues);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var titleEl = null;
      if (title) {
        titleEl = el('h3', 'title', title);
        panel.appendChild(titleEl);
      }

      var grid = el('div', 'grid');

      // 输入列
      var inCol = el('div', 'col');
      inCol.appendChild(el('span', 'col-label', 'INPUT'));
      var inEls = [];
      for (var i = 0; i < inputs.length; i += 1) {
        var inChip = el('div', 'chip');
        inChip.appendChild(el('span', 'chip-label', inputs[i].label));
        if (inputs[i].tag) {
          inChip.appendChild(el('span', 'chip-tag', inputs[i].tag));
        }
        inCol.appendChild(inChip);
        inEls.push(inChip);
      }
      grid.appendChild(inCol);

      // 左箭头
      var arrow1Wrap = el('div', 'arrow');
      var arrow1 = createArrowSvg();
      arrow1Wrap.appendChild(arrow1.svg);
      grid.appendChild(arrow1Wrap);

      // 中央引擎
      var engineEl = el('div', 'engine');
      var engineSheen = el('span', 'engine-sheen');
      engineSheen.setAttribute('aria-hidden', 'true');
      engineEl.appendChild(engineSheen);
      engineEl.appendChild(el('span', 'engine-badge', engine.badge));
      engineEl.appendChild(el('div', 'engine-label', engine.label));
      if (engine.sub) {
        engineEl.appendChild(el('div', 'engine-sub', engine.sub));
      }
      grid.appendChild(engineEl);

      // 右箭头
      var arrow2Wrap = el('div', 'arrow');
      var arrow2 = createArrowSvg();
      arrow2Wrap.appendChild(arrow2.svg);
      grid.appendChild(arrow2Wrap);

      // 输出列
      var outCol = el('div', 'col');
      outCol.appendChild(el('span', 'col-label', 'OUTPUT'));
      var outEls = [];
      for (var j = 0; j < outputs.length; j += 1) {
        var outChip = el('div', 'chip');
        outChip.classList.add('is-output');
        outChip.appendChild(el('span', 'chip-label', outputs[j].label));
        if (outputs[j].tag) {
          outChip.appendChild(el('span', 'chip-tag', outputs[j].tag));
        }
        outCol.appendChild(outChip);
        outEls.push(outChip);
      }
      grid.appendChild(outCol);

      panel.appendChild(grid);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        titleEl: titleEl,
        inEls: inEls,
        arrow1Paths: arrow1.paths,
        engineEl: engineEl,
        engineSheen: engineSheen,
        arrow2Paths: arrow2.paths,
        outEls: outEls
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };
      var cues = validateCues(ctx.props.cues, dur);

      var inStart = cues ? at + cues[0] : t(0.12);
      var engStart = cues ? at + cues[1] : t(0.38);
      var outStart = cues ? at + cues[2] : t(0.64);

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
          { opacity: 1, y: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.05)
        );
      }

      for (var i = 0; i < refs.inEls.length; i += 1) {
        var s = Math.min(inStart + i * d(0.06), at + dur - 0.12);
        tl.fromTo(
          refs.inEls[i],
          { opacity: 0, x: -18 },
          { opacity: 1, x: 0, duration: Math.min(d(0.18), at + dur - s), ease: 'power3.out' },
          s
        );
      }

      function drawArrow(paths, startAt) {
        var arrowClock = { p: 0 };
        var aDur = Math.min(d(0.16), Math.max(0.06, at + dur - startAt));
        tl.fromTo(
          arrowClock,
          { p: 0 },
          {
            p: 1,
            duration: aDur,
            ease: 'power2.out',
            onUpdate: function () {
              var offset = String(100 * (1 - arrowClock.p));
              paths[0].setAttribute('stroke-dashoffset', offset);
              paths[1].setAttribute('stroke-dashoffset', offset);
            }
          },
          startAt
        );
      }

      drawArrow(refs.arrow1Paths, Math.max(inStart + d(0.08), engStart - d(0.1)));

      tl.fromTo(
        refs.engineEl,
        { opacity: 0, scale: 0.86 },
        { opacity: 1, scale: 1, duration: Math.min(d(0.22), Math.max(0.08, at + dur - engStart)), ease: 'back.out(1.6)' },
        engStart
      );

      var sheenStart = Math.min(engStart + d(0.1), t(0.74));
      tl.fromTo(
        refs.engineSheen,
        { xPercent: -120, opacity: 0 },
        { xPercent: 120, opacity: 1, duration: Math.min(d(0.24), at + dur - sheenStart), ease: 'power2.inOut' },
        sheenStart
      );

      drawArrow(refs.arrow2Paths, Math.max(engStart + d(0.1), outStart - d(0.1)));

      for (var j = 0; j < refs.outEls.length; j += 1) {
        var os = Math.min(outStart + j * d(0.07), at + dur - 0.1);
        tl.fromTo(
          refs.outEls[j],
          { opacity: 0, x: 18 },
          { opacity: 1, x: 0, duration: Math.min(d(0.2), at + dur - os), ease: 'power3.out' },
          os
        );
      }
    }
  });
})();
