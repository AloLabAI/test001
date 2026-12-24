/*
  kf-multi-phone-showcase：2–4 台竖屏真机并排或扇形展示多赛道/多案例预览。
  纯确定性 timeline clock 驱动（MIT MiniTimeline 与 GSAP 双引擎一致）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF multi-phone-showcase] 请先加载 kf.js');
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }

  KF.define('multi-phone-showcase', {
    variants: ['row', 'fan'],
    defaults: { dur: 4.8, variant: 'row' },
    mediaPolicy: 'optional',
    capabilities: ['video-sync'],
    mediaSlots: ['items[].media', 'items[].imgSrc'],

    doc: [
      '适用：跨赛道/多案例竖屏成片并排展示（如财经、职场、Vlog、吃播），或移动端界面矩阵；支持可选图片/录屏贴入真机屏幕，缺省自动降级线框；约 4.8s 窗口。',
      '不适用：单张横屏截图聚焦讲解（改用 media-stage）或单点急推（改用 media-crash-zoom）。',
      'props：title 可选顶部标题；items 必填数组（2–4 项）[{ label, tag?, metric?, caption?, media?（或 imgSrc?，支持图片与 .mp4 录屏） }]；cues 可选聚焦高亮触发秒数数组。',
      '默认 dur：4.8。'
    ].join('\n'),

    demo: {
      at: 0.1,
      dur: 4.8,
      variant: 'row',
      props: {
        title: '换一个赛道，一样能用',
        items: [
          { label: '财经', tag: 'DATA', metric: '44.8 万亿', caption: '导出贸易规模分析' },
          { label: '职场', tag: 'TIPS', metric: '3 步法则', caption: '高效汇报话术拆解' },
          { label: 'Vlog', tag: 'DAILY', metric: '1080p', caption: '情绪节奏混剪样片' },
          { label: '吃播', tag: 'LIVE', metric: '12 万赞', caption: '探店字幕包装模板' }
        ],
        cues: [0.6, 1.6, 2.6, 3.6]
      }
    },

    demoAlt: {
      at: 0.1,
      dur: 4.2,
      variant: 'fan',
      props: {
        title: '多端成片矩阵',
        items: [
          { label: 'B站横屏', tag: '16:9', metric: '4K' },
          { label: '视频号', tag: '4:3', metric: '60fps' },
          { label: '抖音竖屏', tag: '9:16', metric: '1080p' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props || {};
      var items = Array.isArray(props.items) ? props.items.slice(0, 4) : [];

      var frame = el('div', 'frame');
      if (props.title) {
        frame.appendChild(el('div', 'title', String(props.title)));
      }
      var stage = el('div', 'stage');
      var itemEls = [];
      var mediaHandles = [];
      for (var i = 0; i < items.length; i += 1) {
        var it = items[i] || {};
        var wrap = el('div', 'item');
        var phone = el('div', 'phone');
        phone.appendChild(el('div', 'notch'));
        var screen = el('div', 'screen');
        var mediaInput = it.media !== undefined ? it.media : it.imgSrc;
        var handle = KF.mountMedia(screen, mediaInput, {
          className: 'kf-multi-phone-showcase-img',
          fit: 'cover',
          alt: String(it.label || ''),
          loop: true,
          fallback: function (container) {
            var wire = el('div', 'wire');
            wire.appendChild(el('div', 'wline is-short'));
            wire.appendChild(el('div', 'wline'));
            wire.appendChild(el('div', 'wline'));
            container.appendChild(wire);
            return wire;
          }
        });
        mediaHandles.push(handle);
        if (it.tag) screen.appendChild(el('span', 'tag', String(it.tag)));
        if (it.metric) screen.appendChild(el('div', 'metric', String(it.metric)));
        if (it.caption) screen.appendChild(el('div', 'cap', String(it.caption)));
        phone.appendChild(screen);
        phone.appendChild(el('div', 'bar'));
        wrap.appendChild(phone);
        wrap.appendChild(el('div', 'label', String(it.label || '')));
        stage.appendChild(wrap);
        itemEls.push(wrap);
      }
      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        itemEls: itemEls,
        mediaHandles: mediaHandles,
        cues: Array.isArray(props.cues) ? props.cues : null,
        isFan: ctx.variant === 'fan' && ctx.ratio !== '9:16'
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.itemEls.length;
      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var activeIdx = -1;
        if (n.cues && n.cues.length > 0) {
          for (var ci = 0; ci < Math.min(count, n.cues.length); ci += 1) {
            if (s >= Number(n.cues[ci])) activeIdx = ci;
          }
        } else if (count > 0) {
          activeIdx = Math.min(count - 1, Math.floor((s / Math.max(0.1, dur)) * count));
        }

        for (var i = 0; i < count; i += 1) {
          var startT = n.cues && typeof n.cues[i] === 'number'
            ? Math.max(0, Number(n.cues[i]) - 0.15)
            : (i / Math.max(1, count)) * Math.min(1.6, dur * 0.45);
          var ep = easeOutCubic(clamp01((s - startT) / 0.36));
          var norm = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
          var rot = n.isFan ? norm * 7.5 : 0;
          var yOff = n.isFan ? Math.abs(norm) * 14 : 0;
          var sc = (0.9 + 0.1 * ep) * (i === activeIdx ? 1.05 : 1);
          n.itemEls[i].style.opacity = ep.toFixed(3);
          n.itemEls[i].style.transform =
            'translateY(' + (yOff + (1 - ep) * 26).toFixed(2) + 'px) rotate(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
          n.itemEls[i].classList.toggle('is-active', i === activeIdx);
          if (n.mediaHandles[i] && n.mediaHandles[i].isVideo) {
            n.mediaHandles[i].sync(s);
          }
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
