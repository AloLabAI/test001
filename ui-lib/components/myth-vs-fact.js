/*
  kf-myth-vs-fact：误区纠偏 / 划掉反转卡（先出旧认知 → 手绘划掉 + 叉号盖章退暗 → 反转弹出正解）。
  支持可选 flipAt 秒数精准对齐「但其实 / 错！」的口播转折点。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF myth-vs-fact] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF myth-vs-fact] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    var trimmed = value.trim();
    return trimmed === '' ? fallback : trimmed;
  }

  function createIconSvg(kind) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-myth-vs-fact-stamp-svg');
    var p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', kind === 'x' ? 'M4 4L12 12M12 4L4 12' : 'M3.2 8.4L6.5 11.6L12.8 4.8');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2.4');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
    return svg;
  }

  KF.define('myth-vs-fact', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：口播高频反转句式「你以为是 X，其实是 Y」「别再做 X 了，真正有效的是 Y」的认知纠偏，约 3.0s。',
      '不适用：平行中立的方案优劣横评（改用 comparison-split / vs-table）。',
      'props：myth / fact 必填非空字符串；kicker / note 可选（留空隐藏）；mythLabel（默认「常见误区」）/ factLabel（默认「真实规律」）可选；flipAt 可选有限秒数（落在 (0.15*dur, 0.8*dur) 内），精准对齐口播反转词时间戳。',
      '默认 dur：3.0。variants：card（默认）/ transparent。',
      '节奏：误区卡先入场建立预期 → 到达 flipAt 时斜向手绘删除线划过 + 叉号盖章并退暗 → 正解卡弹性弹出并扫光锁定。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        kicker: '认知纠偏 · MYTH VS FACT',
        mythLabel: '常见误区',
        myth: '画面堆满酷炫特效，观众就会留下来',
        factLabel: '真实规律',
        fact: '前 3 秒强钩子 + 精准节拍锚点，才决定完播',
        note: '特效只是辅助理解，保留 30% 真人呼吸感反而转化更高。'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 2.8,
      variant: 'transparent',
      props: {
        mythLabel: '你以为',
        myth: '提示词写得越长，AI 生成效果越好',
        factLabel: '实际上',
        fact: '给清角色、边界和示例，3 句话胜过 1000 字',
        flipAt: 1.1
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kicker = optionalText(props.kicker, 'kicker', '');
      var mythLabel = optionalText(props.mythLabel, 'mythLabel', '常见误区');
      var myth = requiredText(props.myth, 'myth');
      var factLabel = optionalText(props.factLabel, 'factLabel', '真实规律');
      var fact = requiredText(props.fact, 'fact');
      var note = optionalText(props.note, 'note', '');

      if (props.flipAt !== undefined && props.flipAt !== null) {
        if (typeof props.flipAt !== 'number' || !Number.isFinite(props.flipAt) || props.flipAt <= 0) {
          fail('props.flipAt 必须是大于 0 的有限秒数');
        }
      }

      var frame = el('div', 'frame');
      var stack = el('div', 'stack');

      var kickerEl = null;
      if (kicker) {
        kickerEl = el('div', 'kicker');
        var dot = el('span', 'kicker-dot');
        dot.setAttribute('aria-hidden', 'true');
        kickerEl.appendChild(dot);
        kickerEl.appendChild(el('span', 'kicker-text', kicker));
        stack.appendChild(kickerEl);
      }

      // 误区卡
      var mythCard = el('div', 'myth-card');
      var mythTop = el('div', 'row-top');
      mythTop.appendChild(el('span', 'badge badge-myth', mythLabel));
      var xStamp = el('span', 'x-stamp');
      xStamp.setAttribute('aria-hidden', 'true');
      xStamp.appendChild(createIconSvg('x'));
      mythTop.appendChild(xStamp);
      mythCard.appendChild(mythTop);

      var mythWrap = el('div', 'myth-wrap');
      mythWrap.appendChild(el('p', 'myth-text', myth));
      var strikeSvg = document.createElementNS(SVG_NS, 'svg');
      strikeSvg.setAttribute('viewBox', '0 0 200 40');
      strikeSvg.setAttribute('preserveAspectRatio', 'none');
      strikeSvg.setAttribute('aria-hidden', 'true');
      strikeSvg.setAttribute('class', 'kf-myth-vs-fact-strike-svg');
      var strikePath = document.createElementNS(SVG_NS, 'path');
      strikePath.setAttribute('d', 'M 2 24 Q 100 16 198 20');
      strikePath.setAttribute('pathLength', '100');
      strikePath.setAttribute('stroke-dasharray', '100');
      strikePath.setAttribute('stroke-dashoffset', '100');
      strikePath.setAttribute('class', 'kf-myth-vs-fact-strike-path');
      strikeSvg.appendChild(strikePath);
      mythWrap.appendChild(strikeSvg);
      mythCard.appendChild(mythWrap);
      stack.appendChild(mythCard);

      // 正解卡
      var factCard = el('div', 'fact-card');
      var sheenWrap = el('span', 'sheen-wrap');
      sheenWrap.setAttribute('aria-hidden', 'true');
      var sheen = el('span', 'sheen');
      sheenWrap.appendChild(sheen);
      factCard.appendChild(sheenWrap);

      var factTop = el('div', 'row-top');
      factTop.appendChild(el('span', 'badge badge-fact', '✓ ' + factLabel));
      factCard.appendChild(factTop);
      factCard.appendChild(el('p', 'fact-text', fact));

      var noteEl = null;
      if (note) {
        noteEl = el('p', 'note', note);
        factCard.appendChild(noteEl);
      }
      stack.appendChild(factCard);

      frame.appendChild(stack);
      ctx.root.appendChild(frame);

      return {
        kickerEl: kickerEl,
        mythCard: mythCard,
        xStamp: xStamp,
        strikePath: strikePath,
        factCard: factCard,
        sheen: sheen,
        noteEl: noteEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var flipOffset = dur * 0.4;
      if (ctx.props.flipAt !== undefined && ctx.props.flipAt !== null) {
        var fa = ctx.props.flipAt;
        if (fa <= dur * 0.14 || fa >= dur * 0.82) {
          fail('props.flipAt 必须落在 (0.14*dur, 0.82*dur) 区间内，收到 ' + fa + '（dur=' + dur + '）');
        }
        flipOffset = fa;
      }

      var introDur = Math.min(dur * 0.16, flipOffset * 0.6);

      if (n.kickerEl) {
        tl.fromTo(
          n.kickerEl,
          { opacity: 0, xPercent: -10 },
          { opacity: 1, xPercent: 0, duration: introDur, ease: 'power2.out' },
          at
        );
      }

      // Phase 1: 误区卡入场
      tl.fromTo(
        n.mythCard,
        { opacity: 0, yPercent: 14, scale: 0.96 },
        { opacity: 1, yPercent: 0, scale: 1, duration: introDur, ease: 'power3.out' },
        at + Math.min(dur * 0.04, flipOffset * 0.2)
      );

      // Phase 2: 到达反转节拍 -> 删除线划过 + 叉号盖章 + 误区卡退暗微缩
      var remAfterFlip = Math.max(0.2, dur - flipOffset);
      var strikeDur = Math.min(dur * 0.14, remAfterFlip * 0.32);

      var strikeClock = { p: 0 };
      function syncStrike() {
        var p = Math.max(0, Math.min(1, strikeClock.p));
        n.strikePath.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
      }
      syncStrike();

      tl.fromTo(
        strikeClock,
        { p: 0 },
        { p: 1, duration: strikeDur, ease: 'power2.out', onUpdate: syncStrike },
        at + flipOffset
      );

      tl.fromTo(
        n.xStamp,
        { opacity: 0, scale: 1.65, rotation: -18 },
        { opacity: 1, scale: 1, rotation: 0, duration: strikeDur, ease: 'back.out(1.7)' },
        at + flipOffset
      );

      tl.to(
        n.mythCard,
        { opacity: 0.46, scale: 0.97, duration: Math.min(dur * 0.16, remAfterFlip * 0.35), ease: 'power2.out' },
        at + flipOffset + strikeDur * 0.5
      );

      // Phase 3: 正解卡强力反转弹出 + 斜向扫光
      var factDelay = Math.min(strikeDur * 0.9, remAfterFlip * 0.25);
      var factStart = at + flipOffset + factDelay;
      var remFact = Math.max(0.12, dur - (flipOffset + factDelay));
      var factInDur = Math.min(dur * 0.24, remFact * 0.65);

      tl.fromTo(
        n.factCard,
        { opacity: 0, yPercent: 18, scale: 0.92 },
        { opacity: 1, yPercent: 0, scale: 1, duration: factInDur, ease: 'back.out(1.38)' },
        factStart
      );

      var sheenDur = Math.min(0.42, remFact);
      if (sheenDur >= 0.14) {
        var sheenRise = sheenDur * 0.35;
        tl.fromTo(
          n.sheen,
          { opacity: 0, xPercent: 0 },
          { opacity: 0.9, xPercent: 165, duration: sheenRise, ease: 'power1.out' },
          factStart + Math.min(0.05, factInDur * 0.2)
        );
        tl.to(
          n.sheen,
          { opacity: 0, xPercent: 420, duration: sheenDur - sheenRise, ease: 'power2.out' },
          factStart + Math.min(0.05, factInDur * 0.2) + sheenRise
        );
      }

      if (n.noteEl) {
        var noteDelay = Math.min(factInDur * 0.65, Math.max(0.04, remFact - 0.12));
        tl.fromTo(
          n.noteEl,
          { opacity: 0, yPercent: 18 },
          { opacity: 1, yPercent: 0, duration: Math.max(0.08, Math.min(dur * 0.16, remFact - noteDelay)), ease: 'power2.out' },
          factStart + noteDelay
        );
      }
    }
  });
})();
