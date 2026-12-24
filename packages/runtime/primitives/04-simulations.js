/**
 * KFPrimitives — 04-simulations: Playable micro-simulations & dynamic data axis morph (MIT).
 */
(function (root) {
  'use strict';
  var P = (root && root.KFPrimitives) || (typeof module !== 'undefined' && module.exports) || {};
  var h = P._h;
  var clamp01 = h.clamp01, clamp = h.clamp, lerp = h.lerp, easeCurve = h.easeCurve, el = h.el, svgEl = h.svgEl;
  var createCursor = P.createCursor, createWindowShell = P.createWindowShell, createPhoneShell = P.createPhoneShell;

  /**
   * 19. Shared Horizontal Comparison Baseline (persistent floor + optional actor silhouette)
   * opts: { yPct?: 84, actorLabel?: '你', actorXPct?: 34, showActor?: true, ticks?: [{ xPct, label }] }
   */
  function createSharedBaseline(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-baseline' + (o.className ? ' ' + o.className : ''));
    wrap.style.top = (typeof o.yPct === 'number' ? o.yPct : 74) + '%';
    wrap.setAttribute('data-layout-allow-overlap', 'true');

    var rail = el('div', 'kfp-baseline-rail');
    wrap.appendChild(rail);

    var actorEl = null;
    if (o.showActor !== false) {
      actorEl = el('div', 'kfp-baseline-actor');
      actorEl.style.left = (typeof o.actorXPct === 'number' ? o.actorXPct : 32) + '%';
      var svg = svgEl('svg', { viewBox: '0 0 36 56', class: 'kfp-baseline-actor-svg' });
      svg.appendChild(svgEl('circle', { cx: 18, cy: 11, r: 7.5, fill: 'var(--kf-color-text)' }));
      svg.appendChild(svgEl('rect', { x: 8, y: 21, width: 20, height: 32, rx: 9, fill: 'var(--kf-color-text)' }));
      actorEl.appendChild(svg);
      if (o.actorLabel) {
        actorEl.appendChild(el('span', 'kfp-baseline-actor-lbl', o.actorLabel));
      }
      wrap.appendChild(actorEl);
    }

    var tickEls = [];
    if (Array.isArray(o.ticks)) {
      o.ticks.forEach(function (tk) {
        var tEl = el('span', 'kfp-baseline-tick', tk.label || '');
        tEl.style.left = (typeof tk.xPct === 'number' ? tk.xPct : 50) + '%';
        wrap.appendChild(tEl);
        tickEls.push(tEl);
      });
    }

    function update(progress) {
      var p = clamp01(Number(progress) || 0);
      wrap.style.opacity = clamp01(p * 2.2).toFixed(3);
      if (actorEl) {
        actorEl.style.opacity = clamp01((p - 0.1) * 2.4).toFixed(3);
      }
    }

    return { el: wrap, rail: rail, actorEl: actorEl, tickEls: tickEls, update: update };
  }

  /**
   * 20. Form-to-Workflow Playable UI Micro-Simulation (left form + cursor -> right recorded steps)
   * opts: { title?, fields: [{ label, value }], submitLabel?, steps: string[], doneLabel?, stepCues?: number[] }
   */
  function createFormRecordSim(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-form-sim' + (o.className ? ' ' + o.className : ''));
    var win = createWindowShell({
      title: o.title || 'Cloud Workspace · 演示录制中',
      className: 'kfp-form-sim-win',
    });
    var body = el('div', 'kfp-form-sim-body');
    var fields = Array.isArray(o.fields) && o.fields.length > 0
      ? o.fields
      : [
          { label: '客户名称', value: '星辰科技' },
          { label: '需求说明', value: '每周数据周报' },
        ];

    var inputEls = [];
    fields.forEach(function (f) {
      var fBox = el('div', 'kfp-form-sim-field');
      fBox.appendChild(el('span', 'kfp-form-sim-lbl', f.label || ''));
      var inp = el('div', 'kfp-form-sim-input', '');
      fBox.appendChild(inp);
      body.appendChild(fBox);
      inputEls.push({ el: inp, full: String(f.value || '') });
    });

    var controlNodes = [];
    if (Array.isArray(o.controls) && o.controls.length > 0) {
      o.controls.slice(0, 4).forEach(function (ctrlSpec, ci) {
        var row = el('div', 'kfp-form-sim-ctrl-row');
        row.appendChild(el('span', 'kfp-form-sim-lbl', String(ctrlSpec.label || ('设置 ' + (ci + 1)))));
        var kind = ctrlSpec.type || 'toggle';
        if (kind === 'segment') {
          var segsWrap = el('div', 'kfp-form-sim-segs');
          var optsArr = Array.isArray(ctrlSpec.options) && ctrlSpec.options.length > 0 ? ctrlSpec.options : ['默认', '自动'];
          var segEls = optsArr.map(function (optLbl, oi) {
            var s = el('span', oi === 0 ? 'kfp-form-sim-seg is-active' : 'kfp-form-sim-seg', String(optLbl));
            segsWrap.appendChild(s);
            return s;
          });
          row.appendChild(segsWrap);
          controlNodes.push({ kind: 'segment', segEls: segEls, atFrac: typeof ctrlSpec.atFrac === 'number' ? ctrlSpec.atFrac : 0.28 + ci * 0.20, targetIdx: Math.min(segEls.length - 1, Number(ctrlSpec.to || 1)) });
        } else if (kind === 'slider') {
          var tr = el('div', 'kfp-form-sim-slider-track');
          var fl = el('div', 'kfp-form-sim-slider-fill');
          tr.appendChild(fl);
          row.appendChild(tr);
          controlNodes.push({ kind: 'slider', fillEl: fl, from: typeof ctrlSpec.from === 'number' ? ctrlSpec.from : 25, to: typeof ctrlSpec.to === 'number' ? ctrlSpec.to : 85, atFrac: typeof ctrlSpec.atFrac === 'number' ? ctrlSpec.atFrac : 0.34 + ci * 0.18 });
        } else {
          var tog = el('div', 'kfp-form-sim-toggle');
          var knob = el('span', 'kfp-form-sim-toggle-knob');
          tog.appendChild(knob);
          row.appendChild(tog);
          controlNodes.push({ kind: 'toggle', togEl: tog, knobEl: knob, atFrac: typeof ctrlSpec.atFrac === 'number' ? ctrlSpec.atFrac : 0.24 + ci * 0.20 });
        }
        body.appendChild(row);
      });
    }

    var submitBtn = el('div', 'kfp-form-sim-submit', o.submitLabel || '提交');
    body.appendChild(submitBtn);
    var toastEl = null;
    if (o.toastText) {
      toastEl = el('div', 'kfp-form-sim-toast', String(o.toastText));
      body.appendChild(toastEl);
    }
    win.bodyEl.appendChild(body);
    wrap.appendChild(win.el);

    var cursor = createCursor(win.el, {
      size: 24,
      path: [
        { at: 0, x: 74, y: 78, shape: 'arrow' },
        { at: 0.25, x: 46, y: 38, shape: 'arrow' },
        { at: 0.56, x: 46, y: 61, shape: 'arrow' },
        { at: 0.80, x: 14, y: 83, shape: 'pointer' },
      ],
      clicks: [0.82],
    });

    var stepsWrap = el('div', 'kfp-form-sim-steps');
    var steps = Array.isArray(o.steps) && o.steps.length > 0
      ? o.steps
      : ['打开表单', '填写信息', '点击提交'];
    var stepEls = [];
    steps.forEach(function (st, idx) {
      var row = el('div', 'kfp-form-sim-step');
      row.appendChild(el('span', 'kfp-form-sim-step-num', String(idx + 1)));
      row.appendChild(el('span', 'kfp-form-sim-step-text', String(st)));
      stepsWrap.appendChild(row);
      stepEls.push(row);
    });

    var doneEl = el('div', 'kfp-form-sim-done', o.doneLabel || '✓ 固定工作流 · 已学会');
    stepsWrap.appendChild(doneEl);
    wrap.appendChild(stepsWrap);

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');

    function update(localSec, totalDur) {
      var dur = Math.max(1.2, Number(totalDur) || 4.0);
      var p = clamp01((Number(localSec) || 0) / dur);

      cursor.update(p);

      // Type form fields across [0.16 .. 0.72]
      var fSpan = 0.54 / Math.max(1, inputEls.length);
      for (var fi = 0; fi < inputEls.length; fi += 1) {
        var fStart = 0.16 + fi * fSpan;
        var fP = clamp01((p - fStart) / Math.max(0.08, fSpan * 0.82));
        var chars = Math.round(inputEls[fi].full.length * fP);
        inputEls[fi].el.textContent = inputEls[fi].full.slice(0, chars);
        inputEls[fi].el.classList.toggle('is-active', fP > 0 && fP < 1);
      }

      // Interactive settings controls (toggle / segment / slider)
      for (var ci = 0; ci < controlNodes.length; ci += 1) {
        var cn = controlNodes[ci];
        var cp = clamp01((p - cn.atFrac) / 0.14);
        if (cn.kind === 'toggle') {
          var on = cp > 0.45;
          cn.togEl.classList.toggle('is-on', on);
          cn.knobEl.style.transform = 'translateX(' + lerp(0, 20, cp).toFixed(1) + 'px)';
        } else if (cn.kind === 'segment') {
          var activeSeg = cp > 0.45 ? cn.targetIdx : 0;
          for (var sgi = 0; sgi < cn.segEls.length; sgi += 1) {
            cn.segEls[sgi].classList.toggle('is-active', sgi === activeSeg);
          }
        } else if (cn.kind === 'slider') {
          var pct = lerp(cn.from, cn.to, ezSoft(cp));
          cn.fillEl.style.width = clamp(pct, 0, 100).toFixed(1) + '%';
        }
      }

      if (toastEl) {
        var tp = ezSnap(clamp01((p - 0.84) / 0.12));
        toastEl.style.opacity = tp.toFixed(3);
        toastEl.style.transform = 'translateY(' + lerp(12, 0, tp).toFixed(2) + 'px)';
      }

      // Submit button press around p = 0.82
      var clickDist = Math.abs(p - 0.82);
      var btnScale = clickDist < 0.05 ? lerp(0.92, 1, clickDist / 0.05) : 1;
      submitBtn.style.transform = 'scale(' + btnScale.toFixed(4) + ')';

      // Steps reveal sequentially
      var cues = Array.isArray(o.stepCues) && o.stepCues.length === stepEls.length ? o.stepCues : null;
      for (var si = 0; si < stepEls.length; si += 1) {
        var sAt = cues ? clamp01(cues[si] / dur) : 0.12 + si * 0.28;
        var sp = ezSoft(clamp01((p - sAt) / 0.14));
        stepEls[si].style.opacity = sp.toFixed(3);
        stepEls[si].style.transform = 'translateX(' + lerp(22, 0, sp).toFixed(2) + 'px)';
      }

      var dp = ezSnap(clamp01((p - 0.84) / 0.12));
      doneEl.style.opacity = dp.toFixed(3);
      doneEl.style.transform = 'scale(' + lerp(0.86, 1, dp).toFixed(4) + ')';
    }

    return {
      el: wrap,
      windowEl: win.el,
      stepEls: stepEls,
      doneEl: doneEl,
      update: update,
    };
  }

  /**
   * 21. Live Chat + Synchronized Checklist Micro-Simulation
   * opts: { headerTitle?, statusText?, items: [{ title, userText, replyText, resultTag?, resultTone? }], cues?: number[] }
   */
  function createLiveChatSync(opts) {
    var o = opts || {};
    var wrap = el('div', 'kfp-chat-sync' + (o.className ? ' ' + o.className : ''));
    var items = Array.isArray(o.items) && o.items.length > 0
      ? o.items
      : [
          { title: '自动对比价格', userText: '帮我砍个价', replyText: '已协商降价', resultTag: '¥1200 → ¥1000', resultTone: 'success' },
          { title: '退订闲置会员', userText: '退掉没用的会员', replyText: '已退订 2 项续费', resultTag: '每月省 ¥45', resultTone: 'success' },
        ];

    var listEl = el('div', 'kfp-chat-sync-list');
    var listNodes = [];
    items.forEach(function (it) {
      var row = el('div', 'kfp-chat-sync-item');
      row.appendChild(el('span', 'kfp-chat-sync-item-text', it.title || ''));
      var chk = el('span', 'kfp-chat-sync-check', '✓');
      row.appendChild(chk);
      listEl.appendChild(row);
      listNodes.push({ row: row, check: chk });
    });
    wrap.appendChild(listEl);

    var phone = createPhoneShell({
      title: o.headerTitle || 'Assistant',
      status: o.statusText || 'online',
      className: 'kfp-chat-sync-phone',
    });
    var feed = el('div', 'kfp-chat-sync-feed');
    var msgNodes = [];
    items.forEach(function (it) {
      var uEl = el('div', 'kfp-chat-sync-user', it.userText || '');
      var bEl = el('div', 'kfp-chat-sync-bot');
      bEl.appendChild(document.createTextNode(it.replyText || ''));
      if (it.resultTag) {
        var tag = el('span', 'kfp-chat-sync-tag', it.resultTag);
        if (it.resultTone) tag.setAttribute('data-tone', it.resultTone);
        bEl.appendChild(tag);
      }
      feed.appendChild(uEl);
      feed.appendChild(bEl);
      msgNodes.push({ user: uEl, bot: bEl });
    });
    phone.bodyEl.appendChild(feed);
    wrap.appendChild(phone.el);

    var ezSnap = easeCurve('snapSettle');
    var ezSoft = easeCurve('softLand');

    function update(localSec, totalDur) {
      var dur = Math.max(1.0, Number(totalDur) || 4.0);
      var t = Math.max(0, Number(localSec) || 0);
      var cues = Array.isArray(o.cues) && o.cues.length === items.length ? o.cues : null;
      var slotDur = dur / Math.max(1, items.length);

      for (var i = 0; i < items.length; i += 1) {
        var start = cues ? cues[i] : i * slotDur * 0.85;
        var lt = Math.max(0, t - start);
        var rowP = ezSoft(clamp01(lt / 0.28));
        var userP = ezSoft(clamp01((lt - 0.08) / 0.26));
        var botP = ezSnap(clamp01((lt - 0.34) / 0.30));
        var chkP = ezSnap(clamp01((lt - 0.44) / 0.24));

        listNodes[i].row.style.opacity = rowP.toFixed(3);
        listNodes[i].row.style.transform = 'translateX(' + lerp(-18, 0, rowP).toFixed(2) + 'px)';
        listNodes[i].check.style.opacity = chkP.toFixed(3);
        listNodes[i].check.style.transform = 'scale(' + lerp(0.5, 1, chkP).toFixed(4) + ')';

        msgNodes[i].user.style.opacity = userP.toFixed(3);
        msgNodes[i].user.style.transform = 'translateY(' + lerp(12, 0, userP).toFixed(2) + 'px)';
        msgNodes[i].bot.style.opacity = botP.toFixed(3);
        msgNodes[i].bot.style.transform = 'translateY(' + lerp(14, 0, botP).toFixed(2) + 'px)';
      }
    }

    return { el: wrap, listNodes: listNodes, msgNodes: msgNodes, update: update };
  }

  function createDataAxisCollapse(opts) {
    var cfg = opts || {};
    var items = Array.isArray(cfg.items) ? cfg.items : [];
    var revealIdx = typeof cfg.revealIndex === 'number' ? cfg.revealIndex : Math.max(0, items.length - 1);
    var revealAt = typeof cfg.revealAt === 'number' ? cfg.revealAt : 1.3;
    var revealDur = Math.max(0.15, Number(cfg.revealDur || 0.72));
    var introDur = Math.max(0.15, Number(cfg.introDur || 0.6));

    var wrap = el('div', 'kfp-axis-wrap');
    var head = el('div', 'kfp-axis-head');
    head.appendChild(el('div', 'kfp-axis-title', cfg.title || '数据量级对比'));
    var scaleLbl = el('div', 'kfp-axis-scale', '');
    head.appendChild(scaleLbl);
    wrap.appendChild(head);

    var plot = el('div', 'kfp-axis-plot');
    var labels = el('div', 'kfp-axis-labels');

    var maxBefore = 1;
    var maxAfter = 1;
    for (var i = 0; i < items.length; i += 1) {
      var val = Math.max(0, Number(items[i].value || 0));
      if (val > maxAfter) maxAfter = val;
      if (i !== revealIdx && val > maxBefore) maxBefore = val;
    }

    var cols = items.map(function (item, idx) {
      var isHero = idx === revealIdx || Boolean(item.highlight);
      var col = el('div', isHero ? 'kfp-axis-col is-hero' : 'kfp-axis-col');
      var valEl = el('span', 'kfp-axis-val', '0');
      var barEl = el('div', 'kfp-axis-bar');
      col.appendChild(valEl);
      col.appendChild(barEl);
      plot.appendChild(col);

      var lbl = el('div', isHero ? 'kfp-axis-lbl is-hero' : 'kfp-axis-lbl', item.label || '');
      labels.appendChild(lbl);
      return {
        valEl: valEl,
        barEl: barEl,
        value: Math.max(0, Number(item.value || 0)),
        unit: item.unit || '',
        isReveal: idx === revealIdx,
      };
    });

    wrap.appendChild(plot);
    wrap.appendChild(labels);

    var easeBar = easeCurve('snapSettle');
    var easeCollapse = easeCurve('cameraInOut');

    function update(localSec) {
      var sec = Math.max(0, Number(localSec || 0));
      var introP = easeBar(clamp01(sec / introDur));
      var revP = easeCollapse(clamp01((sec - revealAt) / revealDur));
      var axisMax = lerp(maxBefore * 1.15, maxAfter * 1.12, revP);
      scaleLbl.textContent = 'Y-MAX: ' + Math.round(axisMax) + (cols[revealIdx] ? cols[revealIdx].unit : '');

      for (var j = 0; j < cols.length; j += 1) {
        var c = cols[j];
        var growth = c.isReveal ? revP : introP;
        var shownVal = c.value * growth;
        var hPct = axisMax > 0 ? clamp((shownVal / axisMax) * 86, growth > 0.02 ? 3 : 0, 88) : 0;
        c.barEl.style.height = hPct.toFixed(2) + '%';
        c.barEl.style.opacity = growth > 0.01 ? '1' : '0';
        c.valEl.style.opacity = growth > 0.05 ? '1' : '0';
        c.valEl.textContent = Math.round(shownVal) + c.unit;
      }
    }

    update(0);
    return {
      el: wrap,
      barEls: cols.map(function (c) { return c.barEl; }),
      valueEls: cols.map(function (c) { return c.valEl; }),
      axisLabelEl: scaleLbl,
      update: update,
    };
  }

  P.createSharedBaseline = createSharedBaseline;
  P.createFormRecordSim = createFormRecordSim;
  P.createLiveChatSync = createLiveChatSync;
  P.createDataAxisCollapse = createDataAxisCollapse;
})(typeof window !== 'undefined' ? window : globalThis);
