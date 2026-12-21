/*
  kf-equation-card：公式 / 拆解等式卡（如「爆款 = 选题 × 情绪 + 节奏」）。
  支持可选 cues 对齐每个右端要素的口播时间戳；窄侧栏与 9:16 自动切换为纵向等式栈。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF equation-card] 请先加载 kf.js');
  }

  var OP_MAP = {
    '+': '+',
    '-': '−',
    '−': '−',
    '*': '×',
    '×': '×',
    'x': '×',
    'X': '×',
    '/': '÷',
    '÷': '÷'
  };

  function fail(message) {
    throw new Error('[KF equation-card] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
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

  function normalizeResult(raw) {
    if (typeof raw === 'string') {
      return { label: requiredText(raw, 'result'), sub: '' };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      fail('props.result 必填，且必须是字符串或对象 { label, sub? }');
    }
    return {
      label: requiredText(raw.label, 'result.label'),
      sub: optionalText(raw.sub, 'result.sub')
    };
  }

  function normalizeTerms(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.terms 必填，且必须包含 2–4 个要素');
    }
    return raw.map(function (item, i) {
      if (typeof item === 'string') {
        return { label: requiredText(item, 'terms[' + i + ']'), sub: '', op: '+' };
      }
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        fail('props.terms[' + i + '] 必须是字符串或对象 { label, sub?, op? }');
      }
      var label = requiredText(item.label, 'terms[' + i + '].label');
      var sub = optionalText(item.sub, 'terms[' + i + '].sub');
      var rawOp = optionalText(item.op, 'terms[' + i + '].op') || '+';
      var op = OP_MAP[rawOp];
      if (!op) {
        fail('props.terms[' + i + '].op 仅支持 + / - / × / ÷，收到 ' + rawOp);
      }
      return { label: label, sub: sub, op: op };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 若提供，必须与 props.terms 等长（' + count + ' 项）');
    }
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= dur) {
        fail('props.cues[' + i + '] 必须是落在 [0, dur) 内的有限数字');
      }
      if (i > 0 && v <= out[i - 1]) {
        fail('props.cues 必须严格递增');
      }
      out.push(v);
    }
    return out;
  }

  KF.define('equation-card', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },

    doc: [
      '适用：用公式/等式高度浓缩核心方法论或商业模型（如「爆款 = 选题 × 情绪 + 节奏」「ROI = 收益 ÷ 成本」），约 3.2s。',
      '不适用：先后步骤操作流（改用 three-step-flow）或因果推演链（改用 cause-chain）。',
      'props：result 必填结果项（字符串或 { label, sub? }）；terms 必填 2–4 个右端要素（字符串或 { label, sub?, op?: +|-|×|÷ }，op 位于该项之前）；kicker / summary 可选（留空隐藏）；cues 可选与 terms 等长的递增秒数数组。',
      '默认 dur：3.2。variants：card（默认）/ transparent。',
      '节奏：结果主块与等号先落位 → 右端要素与运算符按 cues 或均分依次弹入 → 底部强调横线展开并浮现总结句。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.2,
      variant: 'card',
      props: {
        kicker: 'CORE FORMULA · 增长模型',
        result: { label: '爆款口播', sub: 'OUTPUT' },
        terms: [
          { label: '反常识选题', sub: '决定点击上限' },
          { label: '强情绪钩子', sub: '拉满前 3 秒', op: '×' },
          { label: '视觉节拍', sub: '稳住中后段完播', op: '+' }
        ],
        summary: '前两项相乘放大势能，第三项托住整条视频的留存底盘。'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.0,
      variant: 'transparent',
      props: {
        kicker: 'AI 提示词公式',
        result: '好输出',
        terms: [
          { label: '明确角色', op: '+' },
          { label: '清晰边界', op: '+' },
          { label: '真实示例', op: '+' }
        ],
        cues: [0.55, 1.25, 1.95]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kicker = optionalText(props.kicker, 'kicker');
      var result = normalizeResult(props.result);
      var terms = normalizeTerms(props.terms);
      var summary = optionalText(props.summary, 'summary');

      if (props.cues !== undefined && props.cues !== null) {
        if (!Array.isArray(props.cues) || props.cues.length !== terms.length) {
          fail('props.cues 若提供，必须与 props.terms 等长（' + terms.length + ' 项）');
        }
      }

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var kickerEl = null;
      if (kicker) {
        kickerEl = el('div', 'kicker', kicker);
        panel.appendChild(kickerEl);
      }

      var formula = el('div', 'formula');

      var resultBox = el('div', 'box result');
      resultBox.appendChild(el('div', 'label', result.label));
      if (result.sub) {
        resultBox.appendChild(el('div', 'sub', result.sub));
      }
      formula.appendChild(resultBox);

      var eqOp = el('div', 'op op-eq', '=');
      formula.appendChild(eqOp);

      var termNodes = terms.map(function (term, i) {
        var opEl = null;
        if (i > 0) {
          opEl = el('div', 'op', term.op);
          formula.appendChild(opEl);
        }
        var box = el('div', 'box term');
        box.appendChild(el('div', 'label', term.label));
        if (term.sub) {
          box.appendChild(el('div', 'sub', term.sub));
        }
        formula.appendChild(box);
        return { opEl: opEl, box: box };
      });

      panel.appendChild(formula);

      var rule = el('div', 'rule');
      rule.setAttribute('aria-hidden', 'true');
      panel.appendChild(rule);

      var summaryEl = null;
      if (summary) {
        summaryEl = el('p', 'summary', summary);
        panel.appendChild(summaryEl);
      }

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        kickerEl: kickerEl,
        resultBox: resultBox,
        eqOp: eqOp,
        termNodes: termNodes,
        rule: rule,
        summaryEl: summaryEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.termNodes.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, yPercent: 4, scale: 0.97 },
        { opacity: 1, yPercent: 0, scale: 1, duration: d(0.14), ease: 'power3.out' },
        t(0)
      );

      if (n.kickerEl) {
        tl.fromTo(
          n.kickerEl,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.04)
        );
      }

      tl.fromTo(
        n.resultBox,
        { opacity: 0, scale: 0.88, yPercent: 12 },
        { opacity: 1, scale: 1, yPercent: 0, duration: d(0.18), ease: 'back.out(1.45)' },
        t(0.08)
      );

      tl.fromTo(
        n.eqOp,
        { opacity: 0, scale: 0.5 },
        { opacity: 1, scale: 1, duration: d(0.14), ease: 'back.out(1.7)' },
        t(0.18)
      );

      var starts = [];
      if (cues) {
        starts = cues;
      } else {
        var first = dur * 0.28;
        var last = dur * 0.66;
        var step = count > 1 ? (last - first) / (count - 1) : 0;
        for (var i = 0; i < count; i += 1) {
          starts.push(first + i * step);
        }
      }

      n.termNodes.forEach(function (tn, idx) {
        var s = starts[idx];
        var rem = Math.max(0.08, dur - s);
        var popDur = Math.min(dur * 0.18, rem);

        if (tn.opEl) {
          var opStart = Math.max(0, s - Math.min(0.08, popDur * 0.3));
          tl.fromTo(
            tn.opEl,
            { opacity: 0, scale: 0.45 },
            { opacity: 1, scale: 1, duration: Math.min(dur * 0.12, dur - opStart), ease: 'back.out(1.8)' },
            at + opStart
          );
        }

        tl.fromTo(
          tn.box,
          { opacity: 0, yPercent: 18, scale: 0.9 },
          { opacity: 1, yPercent: 0, scale: 1, duration: popDur, ease: 'back.out(1.4)' },
          at + s
        );
      });

      var tailStart = cues
        ? Math.min(dur * 0.82, starts[count - 1] + Math.min(0.24, (dur - starts[count - 1]) * 0.45))
        : dur * 0.78;
      var tailDur = Math.max(0.1, dur - tailStart);

      tl.fromTo(
        n.rule,
        { scaleX: 0 },
        { scaleX: 1, duration: tailDur, ease: 'expo.out' },
        at + tailStart
      );

      if (n.summaryEl) {
        tl.fromTo(
          n.summaryEl,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: tailDur, ease: 'power2.out' },
          at + tailStart
        );
      }
    }
  });
})();
