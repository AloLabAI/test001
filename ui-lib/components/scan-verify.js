/*
  kf-scan-verify：四角取景括号 + 扫光解析校验卡（document / code / transparent）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) effects/scan-bracket-sweep。
  核心机制：文档卡先稳住 → 四角 L 形取景括号带过冲咬合 → 单强调色速度耦合扫描光带往复扫掠（趟末停顿拖尾自然收 0）→ 光带经过处行高亮点亮 ✓ 并递增计数 → 底部校验结论印章锁定。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF scan-verify] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF scan-verify] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function easeOutBack(t, s) {
    var x = clamp01(t) - 1;
    return 1 + (s + 1) * x * x * x + s * x * x;
  }

  function inOutSine(t) {
    return 0.5 - Math.cos(Math.PI * clamp01(t)) * 0.5;
  }

  function seg(u, a, b, easeFn) {
    if (b <= a) return u >= a ? 1 : 0;
    var p = clamp01((u - a) / (b - a));
    return easeFn ? easeFn(p) : p;
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function normalizeItems(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 7) {
      fail('props.items 必填，且必须包含 3–7 条待扫描校验项');
    }
    return raw.map(function (it, idx) {
      if (typeof it === 'string') {
        return { label: requiredText(it, 'items[' + idx + ']'), value: '', status: 'pass' };
      }
      if (!it || typeof it !== 'object') {
        fail('props.items[' + idx + '] 必须是字符串或对象');
      }
      var status = optionalText(it.status, 'items[' + idx + '].status', 'pass');
      if (status !== 'pass' && status !== 'warn' && status !== 'fix') {
        fail('props.items[' + idx + '].status 仅支持 "pass" | "warn" | "fix"');
      }
      return {
        label: requiredText(it.label, 'items[' + idx + '].label'),
        value: optionalText(it.value, 'items[' + idx + '].value', ''),
        status: status
      };
    });
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function statusGlyph(kind) {
    if (kind === 'warn') return 'WARN';
    if (kind === 'fix') return 'FIX';
    return '✓ OK';
  }

  var CORNER_DEFS = [
    { pos: 'tl', d: 'M2 34V2h32', dx: 1, dy: 1 },
    { pos: 'tr', d: 'M2 2h32v32', dx: -1, dy: 1 },
    { pos: 'br', d: 'M34 2v32H2', dx: -1, dy: -1 },
    { pos: 'bl', d: 'M34 34H2V2', dx: 1, dy: -1 }
  ];

  KF.define('scan-verify', {
    variants: ['document', 'code', 'transparent'],
    defaults: { dur: 4.2, variant: 'document' },
    doc: [
      '适用：“AI 正在解析/体检/审核这份文档、分镜、规则或代码”的过程镜头（零外部图片依赖）；四角 L 括号咬合 + 单强调色速度耦合扫光往复巡检并逐项点亮 ✓ 与印章，约 4.2s。',
      '不适用：已有真实网页/软件截图并需在原图像素位置逐处标出问题（改用 media-frame scanlineAnnotate）或仅需简单静态勾选清单（改用 checklist-pop）。',
      '变体：document（默认文档/清单体检）、code（等宽代码/配置体检）、transparent（半通透版）。',
      'props：{ title（必填）, tag?, statusScanning?, statusDone?, summaryBadge?, items: [{ label, value?, status?: "pass"|"warn"|"fix" }]（3–7 项） }。',
      '默认 dur：4.2s（建议片段时长 ≥ 3.8s）。'
    ].join('\n'),
    demo: {
      at: 0,
      dur: 4.2,
      variant: 'document',
      props: {
        title: '分镜自动体检清单',
        tag: 'STORYBOARD LINT · 1080P · 30FPS',
        statusScanning: 'SCANNING',
        statusDone: 'VERIFIED',
        summaryBadge: '✓ 6/6 全部通过',
        items: [
          { label: 'Zod Schema 结构校验', value: '0 err', status: 'pass' },
          { label: '人脸安全区防碰撞检测', value: '360px', status: 'pass' },
          { label: '镜尾保护带时长核验', value: '≥ 0.5s', status: 'pass' },
          { label: '单强调色与浅底光学审查', value: 'PASS', status: 'pass' },
          { label: '跨镜组件轮换与节奏密度', value: '82%', status: 'pass' },
          { label: 'MIT 运行时零 GSAP 校验', value: 'CLEAN', status: 'pass' }
        ]
      }
    },
    demoAlt: {
      at: 0,
      dur: 4.2,
      variant: 'code',
      props: {
        title: 'pipeline.config.ts',
        tag: 'STATIC AUDIT · DETERMINISTIC',
        statusScanning: 'PARSING',
        statusDone: 'READY',
        summaryBadge: '✓ 可安全发布',
        items: [
          { label: 'export const fps = 30;', value: 'CFR', status: 'pass' },
          { label: 'audio.sampleRate = 48000;', value: 'LOCK', status: 'pass' },
          { label: 'theme.accent = "single";', value: 'OK', status: 'pass' },
          { label: 'render.workers = 1;', value: '8GB', status: 'fix' },
          { label: 'license.strict = true;', value: 'MIT', status: 'pass' }
        ]
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      var title = requiredText(p.title, 'title');
      var tag = optionalText(p.tag, 'tag', 'AUTOMATED CHECK');
      var statusScanning = optionalText(p.statusScanning, 'statusScanning', 'SCANNING');
      var statusDone = optionalText(p.statusDone, 'statusDone', 'VERIFIED');
      var items = normalizeItems(p.items);
      var summaryBadge = optionalText(p.summaryBadge, 'summaryBadge', '✓ ' + items.length + '/' + items.length + ' PASS');
      var isPortrait = ctx.ratio === '9:16';

      var frame = ctx.el('div', 'frame');
      var stage = ctx.el('div', 'stage');
      var holder = ctx.el('div', 'holder');
      var card = ctx.el('div', 'card');

      var head = ctx.el('div', 'head');
      var headL = ctx.el('div', 'head-l');
      var docIcon = ctx.el('div', 'docicon');
      var docSvg = document.createElementNS(SVG_NS, 'svg');
      docSvg.setAttribute('class', 'kf-scan-verify-docsvg');
      docSvg.setAttribute('viewBox', '0 0 24 24');
      docSvg.setAttribute('fill', 'none');
      docSvg.setAttribute('stroke', 'currentColor');
      docSvg.setAttribute('stroke-width', '2');
      docSvg.setAttribute('stroke-linecap', 'round');
      docSvg.setAttribute('stroke-linejoin', 'round');
      var p1 = document.createElementNS(SVG_NS, 'path');
      p1.setAttribute('d', 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z');
      var p2 = document.createElementNS(SVG_NS, 'path');
      p2.setAttribute('d', 'M14 3v5h5');
      docSvg.appendChild(p1);
      docSvg.appendChild(p2);
      docIcon.appendChild(docSvg);

      var titles = ctx.el('div', 'titles');
      var titleEl = ctx.el('div', 'title');
      titleEl.textContent = title;
      var tagEl = ctx.el('div', 'tag');
      tagEl.textContent = tag;
      titles.appendChild(titleEl);
      titles.appendChild(tagEl);

      headL.appendChild(docIcon);
      headL.appendChild(titles);

      var progEl = ctx.el('div', 'progress');
      progEl.setAttribute('data-done', '0');
      var pDot = ctx.el('span', 'pdot');
      var pTxt = document.createElement('span');
      pTxt.textContent = statusScanning + ' 00/' + pad2(items.length);
      progEl.appendChild(pDot);
      progEl.appendChild(pTxt);

      head.appendChild(headL);
      head.appendChild(progEl);
      card.appendChild(head);

      var rowsWrap = ctx.el('div', 'rows');
      var rowCtrls = items.map(function (it, idx) {
        var row = ctx.el('div', 'row');
        var hl = ctx.el('div', 'row-hl');
        row.appendChild(hl);

        var rL = ctx.el('div', 'row-l');
        var ln = ctx.el('span', 'lineno');
        ln.textContent = pad2(idx + 1);
        var lb = ctx.el('span', 'label');
        lb.textContent = it.label;
        rL.appendChild(ln);
        rL.appendChild(lb);

        var rR = ctx.el('div', 'row-r');
        if (it.value) {
          var valEl = ctx.el('span', 'val');
          valEl.textContent = it.value;
          rR.appendChild(valEl);
        }
        var st = ctx.el('span', 'state');
        st.setAttribute('data-kind', it.status);
        st.setAttribute('data-checked', '0');
        st.textContent = 'WAIT';
        rR.appendChild(st);

        row.appendChild(rL);
        row.appendChild(rR);
        rowsWrap.appendChild(row);

        var yPct = 22 + ((idx + 0.5) / items.length) * 58;
        return {
          item: it,
          hl: hl,
          stateEl: st,
          yPct: yPct
        };
      });
      card.appendChild(rowsWrap);

      var foot = ctx.el('div', 'foot');
      var footL = ctx.el('div', 'foot-l');
      footL.textContent = 'CHECKPOINTS · ' + items.length + ' RULES';
      var stampEl = ctx.el('div', 'stamp');
      stampEl.textContent = summaryBadge;
      foot.appendChild(footL);
      foot.appendChild(stampEl);
      card.appendChild(foot);

      var beamClip = ctx.el('div', 'beamclip');
      var beam = ctx.el('div', 'beam');
      var tail = ctx.el('div', 'tail');
      var glow = ctx.el('div', 'glow');
      var core = ctx.el('div', 'core');
      beam.appendChild(tail);
      beam.appendChild(glow);
      beam.appendChild(core);
      beamClip.appendChild(beam);
      card.appendChild(beamClip);

      holder.appendChild(card);

      var corners = CORNER_DEFS.map(function (cd) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'kf-scan-verify-corner');
        svg.setAttribute('data-pos', cd.pos);
        svg.setAttribute('viewBox', '0 0 36 36');
        var path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', cd.d);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '2.8');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        svg.appendChild(path);
        holder.appendChild(svg);
        return { el: svg, dx: cd.dx, dy: cd.dy };
      });

      stage.appendChild(holder);
      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        isPortrait: isPortrait,
        card: card,
        corners: corners,
        beamClip: beamClip,
        beam: beam,
        tail: tail,
        rowCtrls: rowCtrls,
        progEl: progEl,
        pTxt: pTxt,
        stampEl: stampEl,
        statusScanning: statusScanning,
        statusDone: statusDone,
        itemCount: items.length
      };
    },

    animate: function (ctx, tl, at, rawDur) {
      var n = ctx.nodes;
      var dur = Math.max(0.8, rawDur);
      var PASSES = 3;
      var SCAN_A = 0.16;
      var SCAN_B = 0.86;
      var MAX_TAIL_CQW = n.isPortrait ? 18 : 11.5;

      function scanAt(u) {
        var sp = seg(u, SCAN_A, SCAN_B);
        var raw = sp * PASSES;
        var pi = Math.min(PASSES - 1, Math.floor(raw));
        var local = clamp01((raw - pi) / 0.88);
        var dir = pi % 2 === 0 ? 1 : -1;
        var prog = inOutSine(local);
        var yPct = dir > 0 ? prog * 100 : (1 - prog) * 100;
        return { yPct: yPct, dir: dir, passIdx: pi, sp: sp };
      }

      var PEAK_SPEED = (100 * Math.PI * 0.5) / (((SCAN_B - SCAN_A) / PASSES) * 0.88);
      var CORNER_OFF = n.isPortrait ? 2.4 : 1.4;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);

        var dp = seg(u, 0, 0.11, easeOutCubic);
        n.card.style.transform = 'scale(' + lerp(0.88, 1, dp).toFixed(4) + ')';
        n.card.style.opacity = clamp01(dp * 3).toFixed(3);

        for (var ci = 0; ci < n.corners.length; ci += 1) {
          var c = n.corners[ci];
          var t0 = 0.07 + ci * 0.022;
          var ca = seg(u, t0, t0 + 0.035, easeOutCubic);
          var cp = easeOutBack(clamp01((u - t0) / 0.065), 1.35);
          var off = (1 - cp) * CORNER_OFF;
          c.el.style.opacity = ca.toFixed(3);
          c.el.style.transform =
            'translate(' + (-off * c.dx).toFixed(3) + 'cqw, ' + (-off * c.dy).toFixed(3) + 'cqw)';
        }

        var sc = scanAt(u);
        var du = 0.004;
        var speed = Math.abs(scanAt(Math.min(1, u + du)).yPct - scanAt(Math.max(0, u - du)).yPct) / (2 * du);
        var sNorm = clamp01(speed / PEAK_SPEED);
        var tailH = MAX_TAIL_CQW * Math.pow(sNorm, 0.75);
        var clipOp = seg(u, SCAN_A - 0.015, SCAN_A + 0.03) * (1 - seg(u, SCAN_B - 0.02, SCAN_B + 0.05));

        n.beamClip.style.opacity = clipOp.toFixed(3);
        n.beam.style.top = sc.yPct.toFixed(2) + '%';

        if (tailH > 0.05 && clipOp > 0.01) {
          n.tail.style.height = tailH.toFixed(3) + 'cqw';
          n.tail.style.top = sc.dir > 0 ? (-tailH).toFixed(3) + 'cqw' : '0cqw';
          n.tail.style.background =
            sc.dir > 0
              ? 'linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--kf-color-accent) 7%, transparent) 55%, color-mix(in srgb, var(--kf-color-accent) 22%, transparent) 100%)'
              : 'linear-gradient(0deg, transparent 0%, color-mix(in srgb, var(--kf-color-accent) 7%, transparent) 55%, color-mix(in srgb, var(--kf-color-accent) 22%, transparent) 100%)';
        } else {
          n.tail.style.height = '0cqw';
          n.tail.style.top = '0cqw';
          n.tail.style.background = '';
        }

        var checkedCount = 0;
        var firstPassY = sc.passIdx > 0 || u >= SCAN_B ? 105 : (u < SCAN_A ? -10 : sc.yPct);
        for (var ri = 0; ri < n.rowCtrls.length; ri += 1) {
          var rc = n.rowCtrls[ri];
          var dist = (sc.yPct - rc.yPct) / 11;
          var lit = clipOp * Math.exp(-(dist * dist));
          rc.hl.style.opacity = lit > 0.005 ? lit.toFixed(3) : '0';

          var checked = firstPassY >= rc.yPct;
          if (checked) checkedCount += 1;

          var prevChecked = rc.stateEl.getAttribute('data-checked') === '1';
          if (checked !== prevChecked) {
            if (checked) {
              rc.stateEl.setAttribute('data-checked', '1');
              rc.stateEl.textContent = statusGlyph(rc.item.status);
            } else {
              rc.stateEl.setAttribute('data-checked', '0');
              rc.stateEl.textContent = 'WAIT';
            }
          }
          if (checked) {
            var popDelta = clamp01((firstPassY - rc.yPct) / 10);
            var popScale = lerp(0.86, 1, easeOutBack(popDelta, 1.5));
            rc.stateEl.style.transform = 'scale(' + popScale.toFixed(3) + ')';
          } else {
            rc.stateEl.style.transform = '';
          }
        }

        var allDone = checkedCount >= n.itemCount && u >= SCAN_B - 0.04;
        if (allDone) {
          n.progEl.setAttribute('data-done', '1');
          n.pTxt.textContent = n.statusDone + ' ' + pad2(n.itemCount) + '/' + pad2(n.itemCount);
        } else {
          n.progEl.setAttribute('data-done', '0');
          n.pTxt.textContent = n.statusScanning + ' ' + pad2(checkedCount) + '/' + pad2(n.itemCount);
        }

        var stampP = seg(u, SCAN_B - 0.03, SCAN_B + 0.07, function (x) { return easeOutBack(x, 1.4); });
        var stampOp = seg(u, SCAN_B - 0.03, SCAN_B + 0.03, easeOutCubic);
        n.stampEl.style.opacity = stampOp.toFixed(3);
        n.stampEl.style.transform = 'scale(' + lerp(0.82, 1, stampP).toFixed(4) + ')';
      }

      render();
      tl.fromTo(
        clock,
        { u: 0 },
        {
          u: 1,
          duration: dur,
          ease: 'none',
          onUpdate: render
        },
        at
      );
    }
  });
})();
