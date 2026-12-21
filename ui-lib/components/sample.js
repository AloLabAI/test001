/*
  kf-sample：极简验证桩（占位文字框 + SVG 装饰线）。
  只创建 DOM 与向外部传入的暂停时间轴写补间；没有自有时间轴、计时器、事件监听或随机数。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF sample] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF sample] ' + message);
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

  function svgEl(tag, className) {
    var node = document.createElementNS(SVG_NS, tag);
    if (className) {
      node.setAttribute('class', className);
    }
    return node;
  }

  KF.define('sample', {
    variants: ['solid', 'outline'],
    defaults: { dur: 1.4, variant: 'solid' },

    doc: [
      '适用：只用于预览 / 验通契约、多实例隔离、换肤与拖动，不用于正式口播。',
      'props：label 可选字符串；text 必填，字符串（\\n 分行）或字符串数组；note 可选字符串。',
      '默认 dur：1.4。',
      '节奏：占位文字框 + SVG 装饰线，不承载业务。'
    ].join('\n'),
    demo: {
      at: 0.35,
      dur: 1.4,
      variant: 'solid',
      props: {
        label: '验证桩',
        text: ['组件契约', '一次跑通'],
        note: '16:9 / 9:16 · 换肤 · 可拖动'
      }
    },
    demoAlt: {
      at: 0.65,
      dur: 1.4,
      variant: 'outline',
      props: {
        label: '实例 B',
        text: '第二块\n占位文字',
        note: 'id = beta'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var rawText = props.text;
      var rawLines;
      if (typeof rawText === 'string') {
        rawLines = rawText.split(/\r?\n/);
      } else if (Array.isArray(rawText)) {
        rawLines = rawText.slice();
      } else {
        fail('props.text 必填，必须是字符串或字符串数组');
      }
      var lines = rawLines.map(function (line) {
        if (typeof line !== 'string') {
          fail('props.text 的每一项都必须是字符串');
        }
        return line.trim();
      }).filter(function (line) {
        return line.length > 0;
      });
      if (lines.length === 0) {
        fail('props.text 至少需要一行非空文字');
      }
      var label = optionalText(props.label, 'label');
      var note = optionalText(props.note, 'note');

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      if (label) {
        var head = el('div', 'head');
        var labelNode = el('span', 'label', label);
        head.appendChild(labelNode);
        panel.appendChild(head);
      }

      var textNode = el('p', 'text');
      var lineInners = lines.map(function (line) {
        var row = el('span', 'line');
        var inner = el('span', 'line-in', line);
        row.appendChild(inner);
        textNode.appendChild(row);
        return inner;
      });
      panel.appendChild(textNode);

      var noteNode = null;
      if (note) {
        noteNode = el('p', 'note', note);
        panel.appendChild(noteNode);
      }

      var rule = el('div', 'rule');
      var svg = svgEl('svg', 'kf-sample-rule-svg');
      svg.setAttribute('viewBox', '0 0 200 12');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');

      var gradientId = ctx.uid('rule-gradient');
      var defs = svgEl('defs');
      var gradient = svgEl('linearGradient');
      gradient.setAttribute('id', gradientId);
      gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
      gradient.setAttribute('x1', '4');
      gradient.setAttribute('y1', '6');
      gradient.setAttribute('x2', '196');
      gradient.setAttribute('y2', '6');
      var stopA = svgEl('stop', 'kf-sample-rule-stop-a');
      stopA.setAttribute('offset', '0');
      var stopB = svgEl('stop', 'kf-sample-rule-stop-b');
      stopB.setAttribute('offset', '1');
      gradient.appendChild(stopA);
      gradient.appendChild(stopB);
      defs.appendChild(gradient);
      svg.appendChild(defs);

      var stroke = svgEl('path', 'kf-sample-rule-stroke');
      stroke.setAttribute('d', 'M4 6 H196');
      stroke.setAttribute('pathLength', '1');
      stroke.setAttribute('stroke', 'url(#' + gradientId + ')');
      svg.appendChild(stroke);

      var dot = svgEl('circle', 'kf-sample-rule-dot');
      dot.setAttribute('cx', '4');
      dot.setAttribute('cy', '6');
      dot.setAttribute('r', '3.2');
      svg.appendChild(dot);

      rule.appendChild(svg);
      frame.appendChild(panel);
      frame.appendChild(rule);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        label: label ? labelNode : null,
        lineInners: lineInners,
        note: noteNode,
        stroke: stroke,
        dot: dot
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;

      function start(fraction) {
        return at + dur * fraction;
      }
      function span(fraction) {
        return dur * fraction;
      }

      // 框体从左向右揭开。每个元素只有一段补间，避免后续 fromTo 覆盖首帧。
      tl.fromTo(
        n.panel,
        { clipPath: 'inset(0% 100% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: span(0.56), ease: 'power3.out' },
        start(0)
      );

      if (n.label) {
        tl.fromTo(
          n.label,
          { yPercent: 60, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: span(0.26), ease: 'power2.out' },
          start(0.16)
        );
      }

      // 多行文字依次从遮罩下升起，整组动作始终落在 0.18–0.68 的窗口内。
      var lineCount = n.lineInners.length;
      var riseLength = span(0.5);
      var each = lineCount === 1 ? riseLength : riseLength * 0.72;
      var stagger = lineCount === 1 ? 0 : (riseLength - each) / (lineCount - 1);
      tl.fromTo(
        n.lineInners,
        { yPercent: 118, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: each, stagger: stagger, ease: 'power3.out' },
        start(0.18)
      );

      tl.fromTo(
        n.stroke,
        { strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: span(0.36), ease: 'power2.inOut' },
        start(0.24)
      );

      tl.fromTo(
        n.dot,
        { attr: { cx: 4 }, opacity: 0 },
        { attr: { cx: 196 }, opacity: 1, duration: span(0.36), ease: 'power2.inOut' },
        start(0.24)
      );

      if (n.note) {
        tl.fromTo(
          n.note,
          { yPercent: 40, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: span(0.3), ease: 'power2.out' },
          start(0.7)
        );
      }
    }
  });
})();
