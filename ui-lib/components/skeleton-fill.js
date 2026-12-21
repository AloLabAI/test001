/*
  kf-skeleton-fill：Bento 骨架 → 逐块扫光填充（单轮）。
  节拍按参考母版 30fps 帧号映射：0–18 帧展板浮现 → 6 帧起每 3 帧错峰浮出骨架（跨 14 帧）
  → 44 帧起每 10 帧按阅读顺序逐块扫光填充（填充 11 帧 / 扫光 14 帧 / 高亮 18 帧）
  → 4.8s 全部收束并保持清晰终态。整段映射到外部传入的 dur；只向外部 tl 写一个时钟补间，
  其余全部由 onUpdate 写成。不使用计时器、逐帧循环、随机数或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF skeleton-fill] 请先加载 kf.js');
  }

  var FRAMES = 144;          // 单轮总帧数（按 30fps 为 4.8s）
  var SHELL_FRAMES = 18;     // 展板浮现
  var SKEL_START = 6;        // 骨架首块起点
  var SKEL_STAGGER = 3;      // 骨架错峰
  var SKEL_SPAN = 14;        // 单块骨架浮现跨度
  var FILL_START = 44;       // 首块填充起点
  var FILL_STEP = 10;        // 填充错峰
  var FILL_FRAMES = 11;      // 内容淡入 + 缩放
  var SWEEP_FRAMES = 14;     // 扫光横掠
  var FILLED_FRAME = 2;      // 填充开始后点亮编号的提前量
  var JUST_FRAMES = 18;      // 刚填完高亮时长
  var BREATH_SCALE = 0.012;  // 展阅阶段轻微呼吸放大
  var RISE_PX = 14;          // 骨架浮出上移距离
  var BLOCK_COUNT = 6;

  var LABEL_KEYS = ['statusInitial', 'statusFilling', 'statusDone'];
  var LABEL_DEFAULTS = {
    statusInitial: 'SKELETON · STRUCTURE',
    statusFilling: 'FILLING',
    statusDone: 'COMPLETE · 06 / 06'
  };

  function fail(message) {
    throw new Error('[KF skeleton-fill] ' + message);
  }

  function isPlainObject(value) {
    return Object.prototype.toString.call(value) === '[object Object]';
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOut(t) {
    var left = 1 - t;
    return 1 - left * left * left;
  }

  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function ramp(frame, a, b, ease) {
    if (frame <= a) {
      return 0;
    }
    if (frame >= b) {
      return 1;
    }
    return (ease || easeOut)(clamp01((frame - a) / Math.max(1e-6, b - a)));
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function parseItems(props) {
    var items = props.items;
    if (!Array.isArray(items)) {
      fail('props.items 必填，且必须是长度为 ' + BLOCK_COUNT + ' 的数组');
    }
    if (items.length !== BLOCK_COUNT) {
      fail('props.items 必须恰好包含 ' + BLOCK_COUNT + ' 个区块，收到 ' + items.length + ' 个');
    }
    return items.map(function (item, i) {
      var field = 'props.items[' + i + ']';
      if (!isPlainObject(item)) {
        fail(field + ' 必须是对象，包含 title 与可选 desc');
      }
      Object.keys(item).forEach(function (key) {
        if (key !== 'title' && key !== 'desc') {
          fail(field + ' 含未知字段 ' + key + '；只支持 title、desc');
        }
      });
      if (typeof item.title !== 'string' || item.title.trim() === '') {
        fail(field + '.title 必填，且必须是非空字符串');
      }
      var desc = '';
      if (item.desc !== undefined && item.desc !== null) {
        if (typeof item.desc !== 'string') {
          fail(field + '.desc 必须是字符串');
        }
        desc = item.desc.trim();
      }
      return { title: item.title.trim(), desc: desc };
    });
  }

  function parseLabels(raw) {
    var out = {
      statusInitial: LABEL_DEFAULTS.statusInitial,
      statusFilling: LABEL_DEFAULTS.statusFilling,
      statusDone: LABEL_DEFAULTS.statusDone
    };
    if (raw === undefined || raw === null) {
      return out;
    }
    if (!isPlainObject(raw)) {
      fail('props.labels 必须是对象，可含 ' + LABEL_KEYS.join('、'));
    }
    Object.keys(raw).forEach(function (key) {
      if (LABEL_KEYS.indexOf(key) === -1) {
        fail('props.labels 含未知字段 ' + key + '；只支持 ' + LABEL_KEYS.join('、'));
      }
      var value = raw[key];
      if (value === undefined || value === null) {
        return;
      }
      if (typeof value !== 'string') {
        fail('props.labels.' + key + ' 必须是字符串');
      }
      if (value.trim() !== '') {
        out[key] = value.trim();
      }
    });
    return out;
  }

  // 通用图片占位线稿（内联 SVG，无外部资源、无 id）。
  function buildGlyph() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 64 44');
    svg.setAttribute('class', 'kf-skeleton-fill-glyph');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    var frame = document.createElementNS(ns, 'rect');
    frame.setAttribute('x', '3');
    frame.setAttribute('y', '3');
    frame.setAttribute('width', '58');
    frame.setAttribute('height', '38');
    frame.setAttribute('rx', '6');
    svg.appendChild(frame);

    var sun = document.createElementNS(ns, 'circle');
    sun.setAttribute('cx', '20');
    sun.setAttribute('cy', '15');
    sun.setAttribute('r', '4');
    svg.appendChild(sun);

    var ridge = document.createElementNS(ns, 'polyline');
    ridge.setAttribute('points', '8 35 25 21 35 30 43 23 56 35');
    svg.appendChild(ridge);

    return svg;
  }

  KF.define('skeleton-fill', {
    variants: ['bento'],
    defaults: { dur: 4.8, variant: 'bento' },

    doc: [
      '适用：口播先给结构骨架、再逐块填内容（目录、流程、看板、产品模块拆解）；固定 6 个 Bento 区块按阅读顺序依次扫光填充，约 4.8s 完整展示。',
      '不适用：真实图片或整图切片（仅文字 + 内联 SVG 占位）、多于或少于 6 个模块、需要停留循环或淡出（由页面负责）。',
      'props：items 必填，长度固定为 6 的数组，顺序为「主视觉 → 上中 → 上右 → 下中 → 下右 → 底部通栏」；每项 title 必填非空字符串，desc 可选（留空即隐藏），未知字段抛错。labels 可选对象：statusInitial / statusFilling / statusDone 为可选字符串，留空或空串回落默认值；填充过程中 statusFilling 后自动追加「 · 0N / 06」，填满后显示 statusDone 原文。',
      '默认 dur：4.8。',
      '节奏：0–0.6s 展板浮现、骨架每 0.1s 错峰浮出；1.47s 起每 0.33s 按阅读顺序逐块填充（淡入 0.37s、扫光 0.47s、编号与描边高亮 0.6s）；约 3.7s 起全部收束，此后保持清晰终态，不含淡出与循环。'
    ].join('\n'),
    demo: {
      at: 0.25,
      dur: 4.8,
      variant: 'bento',
      props: {
        items: [
          { title: '主视觉模块', desc: '一句话交代主题' },
          { title: '核心数据', desc: '一个关键数字' },
          { title: '状态概览', desc: '三行进度' },
          { title: '结构拆解', desc: '步骤与因果关系' },
          { title: '细节点睛', desc: '一个反常识细节' },
          { title: '底部汇总', desc: '收束与行动指引' }
        ],
        labels: {
          statusInitial: 'SKELETON · STRUCTURE',
          statusFilling: 'FILLING',
          statusDone: 'COMPLETE · 06 / 06'
        }
      }
    },
    demoAlt: {
      at: 0.25,
      dur: 4.8,
      variant: 'bento',
      props: {
        items: [
          { title: '制陶工序', desc: '从泥料到成品' },
          { title: '淘泥', desc: '去除杂质' },
          { title: '揉泥', desc: '排出气泡' },
          { title: '拉坯', desc: '定中心、开口' },
          { title: '施釉', desc: '均匀上釉' },
          { title: '出窑', desc: '成品验收' }
        ],
        labels: {
          statusInitial: '先摆出六格骨架',
          statusFilling: '逐块填充',
          statusDone: '全部填满 · 06 / 06'
        }
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var items = parseItems(props);
      var labels = parseLabels(props.labels);
      var lastIndex = BLOCK_COUNT - 1;

      var frame = el('div', 'frame');
      var shell = el('div', 'shell');
      var canvas = el('div', 'canvas');

      var hud = el('div', 'hud');
      var status = el('div', 'status');
      var dot = el('span', 'dot');
      dot.setAttribute('aria-hidden', 'true');
      var statusText = el('span', 'status-text', labels.statusInitial);
      status.appendChild(dot);
      status.appendChild(statusText);
      var steps = el('div', 'steps');
      hud.appendChild(status);
      hud.appendChild(steps);

      var blocks = items.map(function (item, i) {
        var block = el('div', 'block block-' + (i + 1) + (i === 0 ? ' hero' : '') + (i === lastIndex ? ' compact' : ''));

        var wire = el('div', 'wire');
        wire.setAttribute('aria-hidden', 'true');
        wire.appendChild(el('span', 'wire-bar wire-bar-a'));
        wire.appendChild(el('span', 'wire-bar wire-bar-b'));
        wire.appendChild(el('span', 'pulse'));
        block.appendChild(wire);

        var content = el('div', 'content');
        if (i !== lastIndex) {
          var media = el('div', 'media');
          media.setAttribute('aria-hidden', 'true');
          media.appendChild(buildGlyph());
          content.appendChild(media);
        }
        var foot = el('div', 'foot');
        foot.appendChild(el('div', 'title', item.title));
        if (item.desc) {
          foot.appendChild(el('div', 'desc', item.desc));
        }
        content.appendChild(foot);
        block.appendChild(content);

        block.appendChild(el('div', 'no', pad2(i + 1)));

        var sweep = el('span', 'sweep');
        sweep.setAttribute('aria-hidden', 'true');
        block.appendChild(sweep);

        canvas.appendChild(block);

        var bar = el('span', 'step');
        steps.appendChild(bar);

        return {
          block: block,
          blockClass: block.className,
          content: content,
          sweep: sweep,
          pulse: wire.lastChild,
          bar: bar,
          barClass: bar.className
        };
      });

      shell.appendChild(canvas);
      shell.appendChild(hud);
      frame.appendChild(shell);
      ctx.root.appendChild(frame);

      return {
        shell: shell,
        blocks: blocks,
        statusText: statusText,
        labels: labels
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var blocks = n.blocks;
      var labels = n.labels;
      var count = blocks.length;
      var clock = { u: 0 };
      var lastStatus = '';

      // 一个贯穿整轮的帧时钟：所有状态都由当前帧唯一决定，可任意拖动与倒拖。
      function update() {
        var u = clock.u;

        var shellIn = ramp(u, 0, SHELL_FRAMES, easeOut);
        var breath = lerp(0.97, 1, shellIn) * (1 + BREATH_SCALE * ramp(u, FILL_START, FRAMES, easeInOut));
        n.shell.style.opacity = shellIn.toFixed(3);
        n.shell.style.transform = 'scale(' + breath.toFixed(4) + ')';

        var filledCount = 0;
        var i;
        for (i = 0; i < count; i += 1) {
          var b = blocks[i];

          var inAt = SKEL_START + i * SKEL_STAGGER;
          var skelIn = ramp(u, inAt, inAt + SKEL_SPAN, easeOut);
          b.block.style.opacity = skelIn.toFixed(3);
          b.block.style.transform = 'translateY(' + ((1 - skelIn) * RISE_PX).toFixed(1) + 'px)';

          var pulsePos = ((u * 2.6 + i * 28) % 160) - 80;
          b.pulse.style.transform = 'translateX(' + pulsePos.toFixed(1) + '%)';

          var fillAt = FILL_START + i * FILL_STEP;
          var fp = ramp(u, fillAt, fillAt + FILL_FRAMES, easeOut);
          var sw = ramp(u, fillAt, fillAt + SWEEP_FRAMES, easeInOut);
          var isFilled = u >= fillAt + FILLED_FRAME;
          var isJust = u >= fillAt && u < fillAt + JUST_FRAMES;

          if (isFilled) {
            filledCount += 1;
          }

          // 整串 className 由当前帧唯一决定，倒拖时类名顺序也完全一致。
          var blockClass = b.blockClass +
            (isFilled ? ' kf-skeleton-fill-filled' : '') +
            (isJust ? ' kf-skeleton-fill-just' : '');
          if (b.block.className !== blockClass) {
            b.block.className = blockClass;
          }

          b.content.style.opacity = fp.toFixed(3);
          b.content.style.transform = 'scale(' + lerp(0.96, 1, fp).toFixed(4) + ')';

          b.sweep.style.opacity = sw > 0.01 && sw < 0.99 ? (Math.sin(sw * Math.PI) * 0.95).toFixed(3) : '0';
          b.sweep.style.transform = 'translateX(' + lerp(-110, 110, sw).toFixed(1) + '%)';

          var barClass = b.barClass +
            (isFilled && !isJust ? ' kf-skeleton-fill-done' : '') +
            (isJust ? ' kf-skeleton-fill-now' : '');
          if (b.bar.className !== barClass) {
            b.bar.className = barClass;
          }
        }

        var text;
        if (filledCount === 0) {
          text = labels.statusInitial;
        } else if (filledCount < count) {
          text = labels.statusFilling + ' · ' + pad2(filledCount) + ' / ' + pad2(count);
        } else {
          text = labels.statusDone;
        }
        if (text !== lastStatus) {
          lastStatus = text;
          n.statusText.textContent = text;
        }
      }

      tl.fromTo(
        clock,
        { u: 0 },
        {
          u: FRAMES,
          duration: dur,
          ease: 'none',
          onUpdate: update
        },
        at
      );

      update();
    }
  });
})();
