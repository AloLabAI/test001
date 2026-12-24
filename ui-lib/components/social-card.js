/*
  kf-social-card：社交评论 / 新闻快讯 / 手机通知弹窗卡。
  用于口播引用评论区高赞反馈、行业新闻快讯或模拟手机顶部推送弹窗。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF social-card] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var VALID_KINDS = { comment: true, news: true, notify: true };

  function fail(message) {
    throw new Error('[KF social-card] ' + message);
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

  function createKindIcon(kind) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-social-card-avatar-svg');
    var p = document.createElementNS(SVG_NS, 'path');
    if (kind === 'news') {
      p.setAttribute('d', 'M4 5h13v14H6a2 2 0 0 1-2-2V5zm13 4h3v8a2 2 0 0 1-2 2h-1M8 9h5M8 13h5M8 16h3');
    } else {
      p.setAttribute('d', 'M12 4a5 5 0 0 0-5 5v3.5L5.2 15a1 1 0 0 0 .8 1.6h12a1 1 0 0 0 .8-1.6L17 12.5V9a5 5 0 0 0-5-5zm-2 15a2 2 0 0 0 4 0');
    }
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
    return svg;
  }

  KF.define('social-card', {
    variants: ['card', 'notification', 'transparent'],
    defaults: { dur: 2.8, variant: 'card' },
    mediaPolicy: 'optional',
    mediaSlots: ['media', 'avatarSrc'],

    doc: [
      '适用：口播展示评论区高赞留言、热搜新闻头条或模拟手机推送通知弹窗，提供强社会认同与真实感，约 2.8s。',
      '不适用：多轮微信聊天来回对话（改用 chat-thread）或长篇报告划重点（改用 text-highlight）。',
      'props：author 必填发布者/媒体名；content 必填正文内容；kind 可选 comment | news | notify（默认 comment）；handle / time / badge / metric / avatarSrc（可选外置头像路径，留空降级首字母或 SVG 图标）可选。',
      '默认 dur：2.8。variants：card（默认标准评论/新闻卡）/ notification（高光通知弹窗）/ transparent（轻透叠层）。',
      '节奏：卡片弹簧浮入 → 正文显现 → 底部互动指标亮起并伴随轻扫光。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.8,
      variant: 'card',
      props: {
        kind: 'comment',
        author: '林澈 · 独立开发者',
        handle: '@linche_dev',
        time: '2 小时前',
        badge: '高赞评论',
        content: '把前 3 秒改成先抛反常识结论 + 左侧轻量提示条之后，这条口播的完播率直接从 18% 拉到了 41%。',
        metric: '1.8k 赞同 · 214 收藏'
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 2.6,
      variant: 'notification',
      props: {
        kind: 'notify',
        author: '系统推送 · 行业快讯',
        time: '刚刚',
        badge: '热点',
        content: '2026 Q1 知识类短视频平均完播时长同比提升 27%，结构化可视化成为关键分水岭。',
        metric: '热搜 #3'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kind = optionalText(props.kind, 'kind') || 'comment';
      if (!VALID_KINDS[kind]) {
        fail('props.kind 仅支持 comment / news / notify，收到 ' + kind);
      }
      var author = requiredText(props.author, 'author');
      var content = requiredText(props.content, 'content');
      var handle = optionalText(props.handle, 'handle');
      var time = optionalText(props.time, 'time');
      var badge = optionalText(props.badge, 'badge');
      var metric = optionalText(props.metric, 'metric');
      var avatarInput = props.media !== undefined ? props.media : optionalText(props.avatarSrc, 'avatarSrc');

      var frame = el('div', 'frame');
      var box = el('div', 'box');
      box.classList.add('is-' + kind);

      var sheen = el('span', 'sheen');
      sheen.setAttribute('aria-hidden', 'true');
      box.appendChild(sheen);

      var head = el('div', 'head');
      var avatar = el('div', 'avatar');
      avatar.setAttribute('aria-hidden', 'true');
      KF.mountMedia(avatar, avatarInput, {
        className: 'kf-social-card-avatar-img',
        fit: 'cover',
        alt: '',
        fallback: function (container) {
          if (kind === 'comment') {
            container.textContent = author.slice(0, 1).toUpperCase();
          } else {
            container.appendChild(createKindIcon(kind));
          }
          return container;
        }
      });
      head.appendChild(avatar);

      var identity = el('div', 'identity');
      var nameRow = el('div', 'name-row');
      nameRow.appendChild(el('span', 'author', author));
      if (badge) {
        nameRow.appendChild(el('span', 'badge', badge));
      }
      identity.appendChild(nameRow);
      if (handle) {
        identity.appendChild(el('span', 'handle', handle));
      }
      head.appendChild(identity);

      if (time) {
        head.appendChild(el('span', 'time', time));
      }
      box.appendChild(head);

      var contentEl = el('p', 'content', content);
      box.appendChild(contentEl);

      var foot = null;
      if (metric) {
        foot = el('div', 'foot');
        var metricEl = el('span', 'metric');
        var dot = el('span', 'dot');
        dot.setAttribute('aria-hidden', 'true');
        metricEl.appendChild(dot);
        metricEl.appendChild(document.createTextNode(metric));
        foot.appendChild(metricEl);
        box.appendChild(foot);
      }

      frame.appendChild(box);
      ctx.root.appendChild(frame);

      return {
        box: box,
        sheen: sheen,
        contentEl: contentEl,
        foot: foot
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };

      tl.fromTo(
        refs.box,
        { opacity: 0, y: 24, scale: 0.94 },
        { opacity: 1, y: 0, scale: 1, duration: d(0.24), ease: 'back.out(1.4)' },
        at
      );

      tl.fromTo(
        refs.contentEl,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: d(0.22), ease: 'power2.out' },
        t(0.14)
      );

      if (refs.foot) {
        tl.fromTo(
          refs.foot,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.2), ease: 'power2.out' },
          t(0.28)
        );
      }

      tl.fromTo(
        refs.sheen,
        { xPercent: -120, opacity: 0 },
        { xPercent: 120, opacity: 1, duration: d(0.28), ease: 'power2.inOut' },
        t(0.42)
      );
    }
  });
})();
