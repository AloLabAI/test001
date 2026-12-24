/*
  kf-platform-cta：多平台互动转化组件（B站长按三连 / YouTube 订阅摇铃 / 通用关注确认）。
  纯确定性时钟驱动，零硬编码色值，兼容 MIT KFTimeline 与倒拖。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF platform-cta] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF platform-cta] ' + msg);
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

  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.65;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function createSvg(viewBox, cls) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    return svg;
  }

  function addPath(svg, d, cls, sw) {
    var p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', String(sw || 2.1));
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    if (cls) p.setAttribute('class', cls);
    svg.appendChild(p);
    return p;
  }

  function buildIcon(kind, cls) {
    var svg = createSvg('0 0 24 24', cls);
    if (kind === 'like') {
      addPath(svg, 'M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3zm0 0 3.7-6.6A1.8 1.8 0 0 1 13.9 5.5L13 10h6.2a2 2 0 0 1 1.96 2.4l-1.3 6A2 2 0 0 1 17.9 20H7');
    } else if (kind === 'coin') {
      var c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('cx', '12');
      c.setAttribute('cy', '12');
      c.setAttribute('r', '8.5');
      c.setAttribute('stroke', 'currentColor');
      c.setAttribute('stroke-width', '2.1');
      svg.appendChild(c);
      addPath(svg, 'M9 9.5h6M12 9.5v6.5M9.5 13h5');
    } else if (kind === 'star') {
      addPath(svg, 'M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9L12 3.2z');
    } else if (kind === 'bell') {
      addPath(svg, 'M18 8a6 6 0 0 0-12 0c0 7-3 8.5-3 8.5h18S18 15 18 8z');
      addPath(svg, 'M10 20a2.2 2.2 0 0 0 4 0');
    } else {
      addPath(svg, 'M5 12.5l4.5 4.5L19 7.5');
    }
    return svg;
  }

  function buildCursorSvg() {
    var svg = createSvg('0 0 28 28', 'kf-platform-cta-cursor-svg');
    var p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', 'M5 3.5L21 13.8L13.6 15.6L10.4 23.2L5 3.5Z');
    p.setAttribute('fill', 'var(--kf-color-surface)');
    p.setAttribute('stroke', 'var(--kf-color-text)');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
    return svg;
  }

  KF.define('platform-cta', {
    variants: ['bilibili', 'youtube', 'generic'],
    defaults: { dur: 2.8, variant: 'bilibili' },

    doc: [
      '适用：视频中段或片尾发出平台原生互动号召（一键三连、订阅开启小铃铛、点击关注），通过拟真光标交互增强转化，约 2.8s。',
      '不适用：需要同时展示多条行动文字说明与下期预告大卡片（改用 cta-endcard）或评论区提问框（改用 primitive: comment-cta）。',
      '何时选哪个变体：',
      '  - bilibili：口播提到“一键三连 / 长按点赞 / 投币收藏”或 B 站渠道出片，光标长按蓄力环走满后三图标依次点亮；',
      '  - youtube：口播提到“订阅频道 / 打开小铃铛”或海外/科技频道出片，光标点击订阅按钮翻态并触发铃铛衰减摇摆；',
      '  - generic：通用抖音/视频号/小红书“点个关注不迷路”，光标点击胶囊翻转并手绘对勾确认。',
      'props：headline 可选主标题；sub 可选副说明；kicker 可选顶眉标；buttonText / doneText 可选按钮前后文案；actions 可选 3 项数组（仅 bilibili 生效，默认 ["点赞","投币","收藏"]）。',
      '默认 dur：2.8。节奏：卡片弹入 → 光标弧线移入目标 → 按压/长按蓄力 → 状态翻转与确认反馈锁定。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.8,
      variant: 'bilibili',
      props: {
        kicker: 'SUPPORT CREATOR',
        headline: '觉得有收获，长按点赞一键三连',
        sub: '你的每次三连，都是持续更新干货的最大动力',
        doneText: '✓ 一键三连已点亮'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 2.8,
      variant: 'youtube',
      props: {
        kicker: 'SUBSCRIBE',
        headline: '订阅频道并打开小铃铛',
        sub: '每周拆解一套可直接复用的 AI 效率工作流',
        buttonText: '订阅频道',
        doneText: '已订阅'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var variant = ctx.variant || 'bilibili';

      var defaultHeadline = variant === 'bilibili'
        ? '长按点赞，一键三连支持'
        : variant === 'youtube'
          ? '订阅频道，不错过下期更新'
          : '点个关注，下期继续拆解';
      var kicker = optionalText(props.kicker, 'kicker', variant === 'bilibili' ? 'TRIPLE SUPPORT' : variant === 'youtube' ? 'SUBSCRIBE' : 'FOLLOW');
      var headline = optionalText(props.headline, 'headline', defaultHeadline);
      var sub = optionalText(props.sub, 'sub', '');
      var buttonText = optionalText(props.buttonText, 'buttonText', variant === 'youtube' ? '订阅' : '+ 关注');
      var doneText = optionalText(props.doneText, 'doneText', variant === 'bilibili' ? '✓ 三连已点亮' : variant === 'youtube' ? '已订阅' : '已关注');

      var actionLabels = ['点赞', '投币', '收藏'];
      if (props.actions !== undefined && props.actions !== null) {
        if (!Array.isArray(props.actions) || props.actions.length !== 3) {
          fail('props.actions 若提供，必须是长度为 3 的字符串数组');
        }
        actionLabels = props.actions.map(function (it, i) {
          if (typeof it !== 'string' || !it.trim()) fail('props.actions[' + i + '] 必须是非空字符串');
          return it.trim();
        });
      }

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var head = el('div', 'head');
      var kickerEl = el('span', 'kicker', kicker);
      kickerEl.hidden = !kicker;
      head.appendChild(kickerEl);
      head.appendChild(el('h3', 'title', headline));
      var subEl = el('p', 'sub', sub);
      subEl.hidden = !sub;
      head.appendChild(subEl);
      card.appendChild(head);

      var stage = el('div', 'stage');
      var trioNodes = [];
      var btnEl = null;
      var btnDoneBg = null;
      var btnIdle = null;
      var btnDone = null;
      var checkPath = null;
      var bellWrap = null;
      var bellSvg = null;

      if (variant === 'bilibili') {
        var trio = el('div', 'trio');
        var icons = ['like', 'coin', 'star'];
        for (var i = 0; i < 3; i += 1) {
          var node = el('div', 'node');
          var orb = el('div', 'orb');
          var fill = el('span', 'orb-fill');
          orb.appendChild(fill);

          var ringSvg = createSvg('0 0 60 60', 'kf-platform-cta-ring-svg');
          var rTrack = document.createElementNS(SVG_NS, 'circle');
          rTrack.setAttribute('cx', '30');
          rTrack.setAttribute('cy', '30');
          rTrack.setAttribute('r', '26');
          rTrack.setAttribute('class', 'kf-platform-cta-ring-track');
          var rProg = document.createElementNS(SVG_NS, 'circle');
          rProg.setAttribute('cx', '30');
          rProg.setAttribute('cy', '30');
          rProg.setAttribute('r', '26');
          rProg.setAttribute('pathLength', '100');
          rProg.setAttribute('stroke-dasharray', '100');
          rProg.setAttribute('stroke-dashoffset', '100');
          rProg.setAttribute('transform', 'rotate(-90 30 30)');
          rProg.setAttribute('class', 'kf-platform-cta-ring-prog');
          ringSvg.appendChild(rTrack);
          ringSvg.appendChild(rProg);
          orb.appendChild(ringSvg);

          orb.appendChild(buildIcon(icons[i], 'kf-platform-cta-icon'));
          var hotIcon = buildIcon(icons[i], 'kf-platform-cta-icon-hot');
          orb.appendChild(hotIcon);

          node.appendChild(orb);
          node.appendChild(el('span', 'lbl', actionLabels[i]));
          trio.appendChild(node);
          trioNodes.push({ orb: orb, fill: fill, ring: rProg, hotIcon: hotIcon });
        }
        stage.appendChild(trio);
      } else {
        var pillRow = el('div', 'pill-row');
        btnEl = el('div', 'btn');
        btnDoneBg = el('span', 'btn-done-bg');
        btnIdle = el('span', 'btn-idle', buttonText);
        btnDone = el('span', 'btn-done');

        var chkSvg = createSvg('0 0 24 24', 'kf-platform-cta-check-svg');
        checkPath = addPath(chkSvg, 'M5 12.5l4.5 4.5L19 7.5', '', 2.6);
        checkPath.setAttribute('pathLength', '100');
        checkPath.setAttribute('stroke-dasharray', '100');
        checkPath.setAttribute('stroke-dashoffset', '100');
        btnDone.appendChild(chkSvg);
        btnDone.appendChild(document.createTextNode(doneText));

        btnEl.appendChild(btnDoneBg);
        btnEl.appendChild(btnIdle);
        btnEl.appendChild(btnDone);
        pillRow.appendChild(btnEl);

        if (variant === 'youtube') {
          bellWrap = el('div', 'bell-wrap');
          bellSvg = buildIcon('bell', 'kf-platform-cta-bell-svg');
          bellWrap.appendChild(bellSvg);
          pillRow.appendChild(bellWrap);
        }
        stage.appendChild(pillRow);
      }

      var ripple = el('span', 'ripple');
      stage.appendChild(ripple);

      var cursor = el('div', 'cursor');
      cursor.appendChild(buildCursorSvg());
      stage.appendChild(cursor);

      card.appendChild(stage);

      var statusEl = el('div', 'status', doneText);
      card.appendChild(statusEl);

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        variant: variant,
        card: card,
        trioNodes: trioNodes,
        btnEl: btnEl,
        btnDoneBg: btnDoneBg,
        btnIdle: btnIdle,
        btnDone: btnDone,
        checkPath: checkPath,
        bellWrap: bellWrap,
        bellSvg: bellSvg,
        ripple: ripple,
        cursor: cursor,
        statusEl: statusEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var cardP = easeOutBack(clamp01(u / 0.22));
        n.card.style.opacity = clamp01(u / 0.14).toFixed(3);
        n.card.style.transform = 'translateY(' + lerp(20, 0, cardP).toFixed(2) + 'px) scale(' + lerp(0.92, 1, cardP).toFixed(4) + ')';

        // Cursor flies in along subtle arc from bottom-right toward target
        var moveP = easeOutCubic(clamp01((u - 0.14) / 0.24));
        var curFadeIn = clamp01((u - 0.12) / 0.08);
        var curFadeOut = 1 - clamp01((u - 0.84) / 0.12);
        var targetX = n.variant === 'bilibili' ? -92 : -10;
        var cx = lerp(120, targetX, moveP);
        var cy = lerp(64, 6, moveP) - Math.sin(moveP * Math.PI) * 18;

        if (n.variant === 'bilibili') {
          var holdP = clamp01((u - 0.40) / 0.26);
          var pressSc = (u >= 0.39 && u <= 0.67) ? 0.86 : 1;
          n.cursor.style.opacity = (curFadeIn * curFadeOut).toFixed(3);
          n.cursor.style.transform = 'translate(' + cx.toFixed(1) + 'px, ' + cy.toFixed(1) + 'px) scale(' + pressSc.toFixed(3) + ')';

          for (var i = 0; i < n.trioNodes.length; i += 1) {
            var nd = n.trioNodes[i];
            var ringOffset = (1 - holdP) * 100;
            nd.ring.setAttribute('stroke-dashoffset', ringOffset.toFixed(2));
            var litAt = 0.66 + i * 0.06;
            var litP = clamp01((u - litAt) / 0.11);
            var litE = easeOutBack(litP);
            nd.fill.style.opacity = clamp01(litP * 1.4).toFixed(3);
            nd.hotIcon.style.opacity = clamp01(litP * 1.4).toFixed(3);
            var holdSquash = (i === 0 && u >= 0.40 && u < 0.66) ? (1 - 0.06 * Math.sin(holdP * Math.PI)) : 1;
            var orbSc = litP > 0 ? lerp(0.92, 1, litE) + 0.09 * Math.sin(litP * Math.PI) : holdSquash;
            nd.orb.style.transform = 'scale(' + orbSc.toFixed(4) + ')';
          }

          var ripP = clamp01((u - 0.66) / 0.20);
          n.ripple.style.opacity = ripP > 0 && ripP < 1 ? ((1 - ripP) * 0.7).toFixed(3) : '0';
          n.ripple.style.transform = 'translateX(-92px) scale(' + lerp(0.85, 2.2, easeOutCubic(ripP)).toFixed(3) + ')';

          var stP = easeOutBack(clamp01((u - 0.74) / 0.16));
          n.statusEl.style.opacity = clamp01((u - 0.74) / 0.10).toFixed(3);
          n.statusEl.style.transform = 'translateY(' + lerp(10, 0, stP).toFixed(2) + 'px)';
        } else {
          var clickT = 0.44;
          var pressDist = Math.abs(u - clickT);
          var curSc = pressDist < 0.05 ? lerp(0.84, 1, pressDist / 0.05) : 1;
          n.cursor.style.opacity = (curFadeIn * curFadeOut).toFixed(3);
          n.cursor.style.transform = 'translate(' + cx.toFixed(1) + 'px, ' + cy.toFixed(1) + 'px) scale(' + curSc.toFixed(3) + ')';

          var flipP = easeOutCubic(clamp01((u - clickT) / 0.12));
          var btnSc = pressDist < 0.055 ? lerp(0.93, 1, pressDist / 0.055) : 1;
          n.btnEl.style.transform = 'scale(' + btnSc.toFixed(4) + ')';
          n.btnDoneBg.style.opacity = flipP.toFixed(3);
          n.btnIdle.style.opacity = (1 - flipP).toFixed(3);
          n.btnDone.style.opacity = flipP.toFixed(3);

          var chkP = easeOutCubic(clamp01((u - (clickT + 0.06)) / 0.18));
          n.checkPath.setAttribute('stroke-dashoffset', ((1 - chkP) * 100).toFixed(2));

          var ripP2 = clamp01((u - clickT) / 0.22);
          n.ripple.style.opacity = ripP2 > 0 && ripP2 < 1 ? ((1 - ripP2) * 0.65).toFixed(3) : '0';
          n.ripple.style.transform = 'scale(' + lerp(0.8, 2.1, easeOutCubic(ripP2)).toFixed(3) + ')';

          if (n.bellWrap && n.bellSvg) {
            var bellP = clamp01((u - (clickT + 0.04)) / 0.16);
            var bellE = easeOutBack(bellP);
            n.bellWrap.style.opacity = clamp01(bellP * 1.4).toFixed(3);
            n.bellWrap.style.transform = 'scale(' + lerp(0.65, 1, bellE).toFixed(4) + ')';
            var swingU = clamp01((u - (clickT + 0.10)) / 0.36);
            var deg = swingU > 0 && swingU < 1 ? Math.sin(swingU * Math.PI * 4) * 16 * (1 - swingU) : 0;
            n.bellSvg.style.transform = 'rotate(' + deg.toFixed(2) + 'deg)';
          }

          var stP2 = easeOutBack(clamp01((u - 0.60) / 0.16));
          n.statusEl.style.opacity = clamp01((u - 0.60) / 0.10).toFixed(3);
          n.statusEl.style.transform = 'translateY(' + lerp(10, 0, stP2).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
