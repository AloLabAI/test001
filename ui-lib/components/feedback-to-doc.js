/*
  kf-feedback-to-doc：审片意见气泡写入 SKILL.md 决定表 + 规则计数增长。
  纯确定性 timeline clock 驱动（MIT MiniTimeline 与 GSAP 双引擎一致）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF feedback-to-doc] 请先加载 kf.js');
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }

  KF.define('feedback-to-doc', {
    variants: ['split', 'compact'],
    defaults: { dur: 5.5, variant: 'split' },

    doc: [
      '适用：展示“用户每次修改意见 → 写入 SKILL.md 规则手册 → 系统越改越懂我”的正反馈闭环；约 5.5s 窗口。',
      '不适用：普通无反馈源的静态清单。',
      'props：title 可选左侧标题；docTitle 可选文档标题（默认 "SKILL.md · 决定表"）；fromCount / toCount 可选计数起止；countUnit 可选单位（默认 "条规则"）；doneLabel 可选完成角标；feedbacks 必填数组 [{ quote, author?, ruleDate, ruleText }]（2–6 项）。',
      '默认 dur：5.5。'
    ].join('\n'),

    demo: {
      at: 0.1,
      dur: 5.5,
      variant: 'split',
      props: {
        title: '02 规则',
        docTitle: 'SKILL.md · 决定表',
        fromCount: 7,
        toCount: 56,
        countUnit: '条规则',
        doneLabel: '✓ 已生效',
        feedbacks: [
          { quote: '好几个重复大胶囊，很丑', author: '门禁 1 · 反馈', ruleDate: '12-06', ruleText: '大胶囊每期最多出现 2 处' },
          { quote: '这种廉价特效以后不许再用', author: '门禁 2 · 反馈', ruleDate: '12-10', ruleText: '禁用廉价弹跳闪白与旋转转场' },
          { quote: '毛刷高亮别满屏涂', author: '审片决定', ruleDate: '12-14', ruleText: '毛刷高亮：每个场景最多 1 处' },
          { quote: '录屏一定要有头有尾', author: '审片决定', ruleDate: '12-18', ruleText: '录屏首尾保留 0.3s 完整状态' }
        ]
      }
    },

    demoAlt: {
      at: 0.1,
      dur: 4.0,
      variant: 'compact',
      props: {
        title: '规则沉淀',
        docTitle: 'channel-taste-rules.md',
        fromCount: 1,
        toCount: 24,
        countUnit: '条',
        doneLabel: '已同步',
        feedbacks: [
          { quote: '暗棚配暗舞台', ruleDate: '01', ruleText: '暗棚口播优先 studio-obsidian' },
          { quote: '字幕零跳动', ruleDate: '02', ruleText: '横屏字幕底边距锁死 6.5%' },
          { quote: '单色克制', ruleDate: '03', ruleText: '单镜仅消费 1 个强调色' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props || {};
      var items = Array.isArray(props.feedbacks) && props.feedbacks.length > 0
        ? props.feedbacks.slice(0, 6)
        : [];
      var fromCount = typeof props.fromCount === 'number' ? props.fromCount : 0;
      var toCount = typeof props.toCount === 'number' ? props.toCount : Math.max(fromCount, items.length);

      var frame = el('div', 'frame');
      var left = el('div', 'left');
      left.appendChild(el('div', 'title', String(props.title || '规则手册')));

      var bubblesWrap = el('div', 'bubbles');
      var bubbleEls = [];
      for (var bi = 0; bi < Math.min(2, items.length); bi += 1) {
        var bItem = items[bi] || {};
        var bEl = el('div', 'bubble');
        bEl.appendChild(el('div', 'quote', '“' + String(bItem.quote || bItem.ruleText || '') + '”'));
        if (bItem.author) bEl.appendChild(el('div', 'author', String(bItem.author)));
        bubblesWrap.appendChild(bEl);
        bubbleEls.push(bEl);
      }
      left.appendChild(bubblesWrap);

      var counter = el('div', 'counter');
      var cNum = el('span', 'cnum', String(fromCount));
      counter.appendChild(cNum);
      counter.appendChild(el('span', 'cunit', String(props.countUnit || '条规则')));
      left.appendChild(counter);
      frame.appendChild(left);

      var doc = el('div', 'doc');
      var head = el('div', 'dochead');
      head.appendChild(el('span', 'doctitle', String(props.docTitle || 'SKILL.md · 决定表')));
      var doneEl = el('span', 'done', String(props.doneLabel || '✓ 已写入'));
      head.appendChild(doneEl);
      doc.appendChild(head);

      var rowsWrap = el('div', 'rows');
      var rowEls = [];
      for (var ri = 0; ri < items.length; ri += 1) {
        var rItem = items[ri] || {};
        var row = el('div', 'row');
        row.appendChild(el('span', 'rdate', String(rItem.ruleDate || '—')));
        row.appendChild(el('span', 'rtext', String(rItem.ruleText || '')));
        rowsWrap.appendChild(row);
        rowEls.push(row);
      }
      doc.appendChild(rowsWrap);
      frame.appendChild(doc);
      ctx.root.appendChild(frame);

      return {
        bubbleEls: bubbleEls,
        rowEls: rowEls,
        cNum: cNum,
        doneEl: doneEl,
        fromCount: fromCount,
        toCount: toCount
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { s: 0 };

      function render() {
        var u = clamp01(clock.s / Math.max(0.1, dur));

        for (var b = 0; b < n.bubbleEls.length; b += 1) {
          var bStart = 0.08 + b * 0.28;
          var bp = easeOutCubic(clamp01((u - bStart) / 0.14));
          n.bubbleEls[b].style.opacity = bp.toFixed(3);
          n.bubbleEls[b].style.transform = 'translateY(' + ((1 - bp) * 14).toFixed(2) + 'px)';
        }

        var rowCount = Math.max(1, n.rowEls.length);
        var activeIdx = -1;
        for (var r = 0; r < n.rowEls.length; r += 1) {
          var rStart = 0.16 + (r / rowCount) * 0.56;
          var rp = easeOutCubic(clamp01((u - rStart) / 0.14));
          n.rowEls[r].style.opacity = rp.toFixed(3);
          n.rowEls[r].style.transform = 'translateX(' + ((1 - rp) * 18).toFixed(2) + 'px)';
          if (u >= rStart) activeIdx = r;
        }
        for (var j = 0; j < n.rowEls.length; j += 1) {
          n.rowEls[j].classList.toggle('is-new', j === activeIdx);
        }

        var countU = easeOutCubic(clamp01((u - 0.16) / 0.62));
        var val = Math.round(n.fromCount + (n.toCount - n.fromCount) * countU);
        n.cNum.textContent = String(val);

        var doneP = easeOutCubic(clamp01((u - 0.8) / 0.14));
        n.doneEl.style.opacity = doneP.toFixed(3);
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
