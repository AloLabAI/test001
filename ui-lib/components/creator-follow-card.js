/*
  kf-creator-follow-card：创作者主页关注卡（抖音 / X / B站资料卡 + 光标点击关注与粉丝数变化）。
  支持可选 avatarSrc，缺失或离线预览自动降级首字母徽章。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF creator-follow-card] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF creator-follow-card] ' + msg);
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
    var c1 = 1.6;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || !value.trim()) fail('props.' + field + ' 必填且非空');
    return value.trim();
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function formatInt(n) {
    var s = String(Math.round(n));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function normalizeStats(raw) {
    if (raw === undefined || raw === null) {
      return [
        { label: '粉丝', value: '12.8万', countFrom: null },
        { label: '获赞', value: '186万', countFrom: null }
      ];
    }
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) {
      fail('props.stats 若提供，必须是 1–3 项数组 [{ label, value, countFrom? }]');
    }
    return raw.map(function (it, i) {
      if (!it || typeof it !== 'object') fail('props.stats[' + i + '] 必须是对象');
      var label = requiredText(it.label, 'stats[' + i + '].label');
      var value = it.value !== undefined && it.value !== null ? String(it.value).trim() : '';
      if (!value) fail('props.stats[' + i + '].value 必填');
      var countFrom = null;
      if (it.countFrom !== undefined && it.countFrom !== null) {
        if (typeof it.countFrom !== 'number' || !Number.isFinite(it.countFrom)) {
          fail('props.stats[' + i + '].countFrom 必须是有限数字');
        }
        countFrom = it.countFrom;
      }
      return { label: label, value: value, countFrom: countFrom };
    });
  }

  function buildCursorSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 28 28');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-creator-follow-card-cursor-svg');
    var p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', 'M5 3.5L21 13.8L13.6 15.6L10.4 23.2L5 3.5Z');
    p.setAttribute('fill', 'var(--kf-color-surface)');
    p.setAttribute('stroke', 'var(--kf-color-text)');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
    return svg;
  }

  KF.define('creator-follow-card', {
    variants: ['douyin', 'x', 'bilibili'],
    defaults: { dur: 3.2, variant: 'douyin' },
    mediaPolicy: 'optional',
    mediaSlots: ['media', 'avatarSrc'],

    doc: [
      '适用：引荐创作者、开源项目作者、行业博主或展示自身主页账号时，弹出拟物社媒资料卡并由光标完成“点击关注”交互，约 3.2s。',
      '不适用：展示单条高赞评论或系统推送（改用 social-card）或纯片尾三连号召（改用 platform-cta）。',
      '何时选哪个变体：',
      '  - douyin：引荐抖音博主/展示抖音主页，点击「+ 关注」后翻转为「已关注」并弹出「发私信」次按钮；',
      '  - x：引荐 X(Twitter) 科技作者/官方账号，支持粉丝数 countFrom 触发点击瞬间 +1 翻页跳字；',
      '  - bilibili：引荐 B 站 UP 主主页，点击关注后同步展示充电/发消息状态。',
      'props：name 必填昵称；handle / bio / badge / avatarSrc（可选，留空自动首字母徽章）/ followText / followedText / secondaryText 可选；stats 可选 1–3 项 [{ label, value, countFrom? }]。',
      '默认 dur：3.2。节奏：卡片弹入 → 头像/身份/简介/数据按阅读顺序依次落位 → 光标弧线点击关注 → 按钮翻态与反馈生效。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 3.2,
      variant: 'douyin',
      props: {
        name: '林澈 · AI 影像实验室',
        handle: '抖音号：linche_studio',
        badge: '工具创作者',
        bio: '专注口播自动化工作流、信息可视化分镜与零门槛开源工具实测。',
        stats: [
          { label: '粉丝', value: '24.6万' },
          { label: '获赞', value: '310万' },
          { label: '作品', value: '148' }
        ]
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 3.2,
      variant: 'x',
      props: {
        name: 'Studio Labs',
        handle: '@studiolabs_ai',
        badge: 'OFFICIAL',
        bio: 'Building deterministic open-source motion tools for creators & educators.',
        followText: 'Follow',
        followedText: 'Following',
        stats: [
          { label: 'Following', value: '184' },
          { label: 'Followers', value: '42,891', countFrom: 42890 }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var variant = ctx.variant || 'douyin';

      var name = requiredText(props.name, 'name');
      var handle = optionalText(props.handle, 'handle', '');
      var bio = optionalText(props.bio, 'bio', '');
      var badge = optionalText(props.badge, 'badge', '');
      var avatarInput = props.media !== undefined ? props.media : optionalText(props.avatarSrc, 'avatarSrc', '');
      var followText = optionalText(props.followText, 'followText', variant === 'x' ? 'Follow' : '+ 关注');
      var followedText = optionalText(props.followedText, 'followedText', variant === 'x' ? 'Following' : '已关注');
      var secondaryText = optionalText(props.secondaryText, 'secondaryText', variant === 'x' ? '' : '发私信');
      var stats = normalizeStats(props.stats);

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var banner = el('div', 'banner');
      var platLabel = variant === 'douyin' ? 'DOUYIN PROFILE' : variant === 'x' ? 'X PROFILE' : 'BILIBILI SPACE';
      banner.appendChild(el('span', 'platform', platLabel));
      card.appendChild(banner);

      var body = el('div', 'body');
      var top = el('div', 'top');

      var avatar = el('div', 'avatar');
      KF.mountMedia(avatar, avatarInput, {
        className: 'kf-creator-follow-card-avatar-img',
        fit: 'cover',
        alt: name,
        fallback: function (container) {
          var mono = el('span', 'avatar-mono', name.slice(0, 1).toUpperCase());
          container.appendChild(mono);
          return mono;
        }
      });
      top.appendChild(avatar);

      var actions = el('div', 'actions');
      var followBtn = el('div', 'follow');
      var doneBg = el('span', 'follow-done-bg');
      var idleSpan = el('span', 'follow-idle', followText);
      var doneSpan = el('span', 'follow-done', followedText);
      followBtn.appendChild(doneBg);
      followBtn.appendChild(idleSpan);
      followBtn.appendChild(doneSpan);
      actions.appendChild(followBtn);

      var secBtn = el('div', 'secondary', secondaryText);
      secBtn.hidden = !secondaryText;
      actions.appendChild(secBtn);

      var ripple = el('span', 'ripple');
      actions.appendChild(ripple);

      var cursor = el('div', 'cursor');
      cursor.appendChild(buildCursorSvg());
      actions.appendChild(cursor);

      top.appendChild(actions);
      body.appendChild(top);

      var identity = el('div', 'identity');
      var nameRow = el('div', 'name-row');
      nameRow.appendChild(el('h3', 'name', name));
      var badgeEl = el('span', 'badge', badge);
      badgeEl.hidden = !badge;
      nameRow.appendChild(badgeEl);
      identity.appendChild(nameRow);
      var handleEl = el('span', 'handle', handle);
      handleEl.hidden = !handle;
      identity.appendChild(handleEl);
      body.appendChild(identity);

      var bioEl = el('p', 'bio', bio);
      bioEl.hidden = !bio;
      body.appendChild(bioEl);

      var statsRow = el('div', 'stats');
      var statNodes = stats.map(function (st) {
        var box = el('div', 'stat');
        var valEl = el('span', 'stat-val', st.countFrom !== null ? formatInt(st.countFrom) : st.value);
        var lblEl = el('span', 'stat-lbl', st.label);
        box.appendChild(valEl);
        box.appendChild(lblEl);
        statsRow.appendChild(box);
        return { valEl: valEl, value: st.value, countFrom: st.countFrom };
      });
      body.appendChild(statsRow);

      card.appendChild(body);
      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        avatar: avatar,
        identity: identity,
        bioEl: bioEl,
        statsRow: statsRow,
        statNodes: statNodes,
        followBtn: followBtn,
        doneBg: doneBg,
        idleSpan: idleSpan,
        doneSpan: doneSpan,
        secBtn: secBtn,
        ripple: ripple,
        cursor: cursor
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var cardP = easeOutBack(clamp01(u / 0.20));
        n.card.style.opacity = clamp01(u / 0.12).toFixed(3);
        n.card.style.transform = 'translateY(' + lerp(22, 0, cardP).toFixed(2) + 'px) scale(' + lerp(0.93, 1, cardP).toFixed(4) + ')';

        var avP = easeOutCubic(clamp01((u - 0.08) / 0.16));
        n.avatar.style.opacity = avP.toFixed(3);
        n.avatar.style.transform = 'scale(' + lerp(0.84, 1, avP).toFixed(4) + ')';

        var idP = easeOutCubic(clamp01((u - 0.14) / 0.16));
        n.identity.style.opacity = idP.toFixed(3);
        n.identity.style.transform = 'translateY(' + lerp(10, 0, idP).toFixed(2) + 'px)';

        if (!n.bioEl.hidden) {
          var bioP = easeOutCubic(clamp01((u - 0.21) / 0.16));
          n.bioEl.style.opacity = bioP.toFixed(3);
          n.bioEl.style.transform = 'translateY(' + lerp(8, 0, bioP).toFixed(2) + 'px)';
        }

        var stP = easeOutCubic(clamp01((u - 0.27) / 0.16));
        n.statsRow.style.opacity = stP.toFixed(3);
        n.statsRow.style.transform = 'translateY(' + lerp(8, 0, stP).toFixed(2) + 'px)';

        // Cursor flies toward follow button and clicks at u = 0.56
        var clickU = 0.56;
        var moveP = easeOutCubic(clamp01((u - 0.34) / 0.20));
        var curIn = clamp01((u - 0.32) / 0.06);
        var curOut = 1 - clamp01((u - 0.84) / 0.12);
        var cx = lerp(64, -22, moveP);
        var cy = lerp(48, 4, moveP) - Math.sin(moveP * Math.PI) * 14;
        var dist = Math.abs(u - clickU);
        var pressSc = dist < 0.045 ? lerp(0.84, 1, dist / 0.045) : 1;
        n.cursor.style.opacity = (curIn * curOut).toFixed(3);
        n.cursor.style.transform = 'translate(' + cx.toFixed(1) + 'px, ' + cy.toFixed(1) + 'px) scale(' + pressSc.toFixed(3) + ')';

        var flipP = easeOutCubic(clamp01((u - clickU) / 0.10));
        var btnSc = dist < 0.05 ? lerp(0.92, 1, dist / 0.05) : 1;
        n.followBtn.style.transform = 'scale(' + btnSc.toFixed(4) + ')';
        n.doneBg.style.opacity = flipP.toFixed(3);
        n.idleSpan.style.opacity = (1 - flipP).toFixed(3);
        n.doneSpan.style.opacity = flipP.toFixed(3);

        if (!n.secBtn.hidden) {
          var secP = easeOutBack(clamp01((u - (clickU + 0.04)) / 0.16));
          n.secBtn.style.opacity = clamp01(secP * 1.3).toFixed(3);
          n.secBtn.style.transform = 'translateX(' + lerp(-8, 0, secP).toFixed(2) + 'px) scale(' + lerp(0.88, 1, secP).toFixed(4) + ')';
        }

        var ripP = clamp01((u - clickU) / 0.20);
        n.ripple.style.opacity = ripP > 0 && ripP < 1 ? ((1 - ripP) * 0.65).toFixed(3) : '0';
        n.ripple.style.transform = 'scale(' + lerp(0.7, 2.0, easeOutCubic(ripP)).toFixed(3) + ')';

        for (var i = 0; i < n.statNodes.length; i += 1) {
          var sn = n.statNodes[i];
          if (sn.countFrom !== null) {
            sn.valEl.textContent = u >= clickU + 0.04 ? formatInt(sn.countFrom + 1) : formatInt(sn.countFrom);
          }
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
