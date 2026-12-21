/*
  kf-cta-endcard：片尾行动引导卡（点赞/关注/收藏/领资料/下期预告）。
  支持可选 cues 对齐每项行动提示的口播节拍；全量内联 SVG，零硬编码色值。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF cta-endcard] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var ICON_TYPES = ['like', 'star', 'follow', 'comment', 'share', 'bell'];

  function fail(message) {
    throw new Error('[KF cta-endcard] ' + message);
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

  function normalizeActions(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.actions 必填，且必须包含 2–4 项');
    }
    var defaultIcons = ['like', 'star', 'follow', 'comment'];
    return raw.map(function (entry, i) {
      if (typeof entry === 'string') {
        return {
          icon: defaultIcons[i % defaultIcons.length],
          label: requiredText(entry, 'actions[' + i + ']'),
          sub: ''
        };
      }
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        fail('props.actions[' + i + '] 必须是字符串或对象 { label, icon?, sub? }');
      }
      var label = requiredText(entry.label, 'actions[' + i + '].label');
      var icon = optionalText(entry.icon, 'actions[' + i + '].icon') || defaultIcons[i % defaultIcons.length];
      if (ICON_TYPES.indexOf(icon) === -1) {
        fail('props.actions[' + i + '].icon 仅支持 ' + ICON_TYPES.join(' / ') + '，收到 ' + icon);
      }
      var sub = optionalText(entry.sub, 'actions[' + i + '].sub');
      return { icon: icon, label: label, sub: sub };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 若提供，必须与 props.actions 等长（' + count + ' 项）');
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

  function createIconSvg(kind) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-cta-endcard-icon-svg');

    function addPath(d) {
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2.1');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(p);
    }

    if (kind === 'like') {
      addPath('M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3zm0 0 3.7-6.6A1.8 1.8 0 0 1 13.9 5.5L13 10h6.2a2 2 0 0 1 1.96 2.4l-1.3 6A2 2 0 0 1 17.9 20H7');
    } else if (kind === 'star') {
      addPath('M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9L12 3.2z');
    } else if (kind === 'follow') {
      addPath('M15 19a6 6 0 0 0-12 0');
      addPath('M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z');
      addPath('M19 8v6M16 11h6');
    } else if (kind === 'comment') {
      addPath('M20 12a7.5 7.5 0 0 1-7.5 7.5c-1.3 0-2.5-.3-3.6-.9L4 20l1.4-4.2A7.5 7.5 0 1 1 20 12z');
      addPath('M8.5 11.5h7M8.5 14.5h4.5');
    } else if (kind === 'share') {
      addPath('M14 5l6 6-6 6');
      addPath('M20 11H10a6 6 0 0 0-6 6v2');
    } else {
      addPath('M18 8a6 6 0 0 0-12 0c0 7-3 8.5-3 8.5h18S18 15 18 8z');
      addPath('M10 20a2.2 2.2 0 0 0 4 0');
    }
    return svg;
  }

  function createArrowSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-cta-endcard-next-arrow');
    var p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', 'M5 12h14M13 6l6 6-6 6');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2.2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
    return svg;
  }

  KF.define('cta-endcard', {
    variants: ['card', 'transparent'],
    defaults: { dur: 2.8, variant: 'card' },

    doc: [
      '适用：视频片尾三连引导（点赞/关注/收藏）、评论区关键词领资料或下期预告转化，约 2.8s。',
      '不适用：正文数据对比、步骤流程拆解。',
      'props：title 必填主行动标题；actions 必填 2–4 项（字符串或 { label, icon?: like|star|follow|comment|share|bell, sub? }）；kicker / subtitle / nextTitle / nextBadge（默认 NEXT）可选，留空隐藏；cues 可选与 actions 等长的递增秒数数组。',
      '默认 dur：2.8。variants：card（默认）/ transparent。',
      '节奏：卡片浮现 → 主标题升起 → 2–4 枚行动卡按 cues 或错峰弹入并点亮图标 → 底部下期预告条擦入；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.8,
      variant: 'card',
      props: {
        kicker: 'END SCREEN · 互动引导',
        title: '觉得有收获？三连支持一下',
        subtitle: '评论区回复「分镜模板」领取完整工作流清单',
        actions: [
          { icon: 'like', label: '点赞支持', sub: '帮内容推给更多人' },
          { icon: 'star', label: '收藏备用', sub: '剪辑前随时对照' },
          { icon: 'follow', label: '关注更新', sub: '每周实测 AI 效率工具' }
        ],
        nextTitle: '下期拆解：3 分钟全自动字幕与动效节奏对齐实战'
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 2.6,
      variant: 'transparent',
      props: {
        title: '下一条视频见',
        actions: [
          { icon: 'follow', label: '点个关注' },
          { icon: 'comment', label: '评论区领资料' }
        ],
        cues: [0.45, 1.15]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kicker = optionalText(props.kicker, 'kicker');
      var title = requiredText(props.title, 'title');
      var subtitle = optionalText(props.subtitle, 'subtitle');
      var actions = normalizeActions(props.actions);
      var nextTitle = optionalText(props.nextTitle, 'nextTitle');
      var nextBadge = optionalText(props.nextBadge, 'nextBadge') || 'NEXT';

      if (props.cues !== undefined && props.cues !== null) {
        if (!Array.isArray(props.cues) || props.cues.length !== actions.length) {
          fail('props.cues 若提供，必须与 props.actions 等长（' + actions.length + ' 项）');
        }
      }

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var head = el('div', 'head');
      var kickerEl = null;
      if (kicker) {
        kickerEl = el('div', 'kicker');
        var dot = el('span', 'kicker-dot');
        dot.setAttribute('aria-hidden', 'true');
        kickerEl.appendChild(dot);
        kickerEl.appendChild(el('span', 'kicker-text', kicker));
        head.appendChild(kickerEl);
      }

      var titleClip = el('div', 'title-clip');
      var titleEl = el('h2', 'title', title);
      titleClip.appendChild(titleEl);
      head.appendChild(titleClip);

      var subEl = null;
      if (subtitle) {
        subEl = el('p', 'subtitle', subtitle);
        head.appendChild(subEl);
      }
      panel.appendChild(head);

      var actionsEl = el('div', 'actions');
      actionsEl.style.setProperty('--kf-cta-endcard-cols', String(actions.length === 4 ? 2 : actions.length));

      var actionNodes = actions.map(function (act) {
        var card = el('div', 'action');
        var hotRing = el('span', 'action-hot');
        hotRing.setAttribute('aria-hidden', 'true');
        card.appendChild(hotRing);

        var iconBox = el('div', 'icon');
        var iconBase = el('span', 'icon-base');
        iconBase.appendChild(createIconSvg(act.icon));
        var iconHot = el('span', 'icon-hot');
        iconHot.setAttribute('aria-hidden', 'true');
        iconHot.appendChild(createIconSvg(act.icon));
        iconBox.appendChild(iconBase);
        iconBox.appendChild(iconHot);
        card.appendChild(iconBox);

        var copy = el('div', 'action-copy');
        copy.appendChild(el('div', 'action-label', act.label));
        if (act.sub) {
          copy.appendChild(el('div', 'action-sub', act.sub));
        }
        card.appendChild(copy);
        actionsEl.appendChild(card);

        return { card: card, hotRing: hotRing, iconHot: iconHot };
      });
      panel.appendChild(actionsEl);

      var nextEl = null;
      if (nextTitle) {
        nextEl = el('div', 'next');
        var nextMain = el('div', 'next-main');
        nextMain.appendChild(el('span', 'next-badge', nextBadge));
        nextMain.appendChild(el('span', 'next-title', nextTitle));
        nextEl.appendChild(nextMain);
        nextEl.appendChild(createArrowSvg());
        panel.appendChild(nextEl);
      }

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        kickerEl: kickerEl,
        titleEl: titleEl,
        subEl: subEl,
        actionNodes: actionNodes,
        nextEl: nextEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.actionNodes.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      tl.fromTo(
        n.panel,
        { opacity: 0, yPercent: 4, scale: 0.96 },
        { opacity: 1, yPercent: 0, scale: 1, duration: d(0.16), ease: 'power3.out' },
        t(0)
      );

      if (n.kickerEl) {
        tl.fromTo(
          n.kickerEl,
          { opacity: 0, yPercent: 25 },
          { opacity: 1, yPercent: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.05)
        );
      }

      tl.fromTo(
        n.titleEl,
        { yPercent: 110 },
        { yPercent: 0, duration: d(0.2), ease: 'expo.out' },
        t(0.08)
      );

      if (n.subEl) {
        tl.fromTo(
          n.subEl,
          { opacity: 0, yPercent: 20 },
          { opacity: 1, yPercent: 0, duration: d(0.16), ease: 'power2.out' },
          t(0.18)
        );
      }

      var starts = [];
      if (cues) {
        starts = cues;
      } else {
        var first = dur * 0.24;
        var last = dur * (n.nextEl ? 0.56 : 0.66);
        var step = count > 1 ? (last - first) / (count - 1) : 0;
        for (var i = 0; i < count; i += 1) {
          starts.push(first + i * step);
        }
      }

      n.actionNodes.forEach(function (act, idx) {
        var s = starts[idx];
        var rem = Math.max(0.08, dur - s);
        var popDur = Math.min(dur * 0.18, rem);
        tl.fromTo(
          act.card,
          { opacity: 0, yPercent: 22, scale: 0.9 },
          { opacity: 1, yPercent: 0, scale: 1, duration: popDur, ease: 'back.out(1.45)' },
          at + s
        );

        var hotDelay = Math.min(popDur * 0.45, Math.max(0, rem - 0.06));
        var hotDur = Math.min(dur * 0.12, Math.max(0.05, rem - hotDelay));
        tl.fromTo(
          [act.hotRing, act.iconHot],
          { opacity: 0 },
          { opacity: 1, duration: hotDur, ease: 'sine.out' },
          at + s + hotDelay
        );
      });

      if (n.nextEl) {
        var nextStart = cues
          ? Math.min(dur * 0.82, starts[count - 1] + Math.min(0.28, (dur - starts[count - 1]) * 0.45))
          : dur * 0.72;
        var nextDur = Math.max(0.1, dur - nextStart);
        tl.fromTo(
          n.nextEl,
          { clipPath: 'inset(0% 100% 0% 0%)' },
          { clipPath: 'inset(0% 0% 0% 0%)', duration: nextDur, ease: 'expo.out' },
          at + nextStart
        );
      }
    }
  });
})();
