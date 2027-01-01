/*
  kf-reflective-card：金属拉丝 / 烟熏玻璃反光 3D 倾角卡片（showcase / wall / hero）。
  净室自研（Clean-room MIT）：
  1. 默认无图即可呈现高质感纯文字/工具卡片（支持单卡特写、3 卡陈列与 4–6 卡反光卡片墙），
     同时支持传入真实图片（顶层 media/imageSrc 或 items[].media/imageSrc/src）；
  2. 每张卡具备金属拉丝纹理、菲涅尔边缘高光与随 3D 倾角同步掠过的镜面扫光束，
     支持指定 focusIndex / item.highlight 在 focusAt 时刻抬升聚焦、亮起单强调色精描边与徽章；
  3. 单卡图片模式支持 autoAspect 自动适配图片纵横比；全程单时钟无状态确定性驱动，任意拖动与倒拖 100% 一致。
*/
(function (window) {
  'use strict';

  var KF = window.KF;
  if (!KF || typeof KF.define !== 'function') {
    throw new Error('[KF reflective-card] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF reflective-card] ' + msg);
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

  function spring01(u) {
    var t = clamp01(u);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var zeta = 0.74;
    var w0 = 8.8;
    var sq = Math.sqrt(1 - zeta * zeta);
    var wd = w0 * sq;
    var val = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + (zeta / sq) * Math.sin(wd * t));
    if (t > 0.84) {
      var tail = clamp01((t - 0.84) / 0.16);
      val = lerp(val, 1, tail * tail * (3 - 2 * tail));
    }
    return val;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function optionalNumber(value, field, fallback, min, max) {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('props.' + field + ' 必须是有限数字');
    }
    if (value < min || value > max) {
      fail('props.' + field + ' 必须落在 [' + min + ', ' + max + ']');
    }
    return value;
  }

  function optionalBool(value, field, fallback) {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'boolean') fail('props.' + field + ' 必须是布尔值');
    return value;
  }

  function parseAspect(value, field) {
    if (value === undefined || value === null || value === '') return null;
    var ratio = NaN;
    if (typeof value === 'number') {
      ratio = value;
    } else if (typeof value === 'string') {
      var trimmed = value.trim();
      var m = /^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
      if (m) {
        var w = parseFloat(m[1]);
        var h = parseFloat(m[2]);
        if (h > 0) ratio = w / h;
      } else {
        ratio = parseFloat(trimmed);
      }
    }
    if (!Number.isFinite(ratio) || ratio <= 0) {
      fail('props.' + field + ' 必须是正数或 "W:H" 比例字符串（如 16:9、4:3）');
    }
    return Math.max(0.5, Math.min(2.2, ratio));
  }

  function normalizeSpecs(rawSpecs, field) {
    if (rawSpecs === undefined || rawSpecs === null) return [];
    if (!Array.isArray(rawSpecs) || rawSpecs.length > 5) {
      fail('props.' + field + ' 必须是最多 5 项的数组');
    }
    var out = [];
    for (var i = 0; i < rawSpecs.length; i++) {
      var s = rawSpecs[i];
      if (!s || typeof s !== 'object') fail('props.' + field + '[' + i + '] 必须是对象');
      var k = optionalText(s.key || s.label, field + '[' + i + '].key', '');
      var v = optionalText(s.value || s.val, field + '[' + i + '].value', '');
      if (k || v) out.push({ key: k, value: v });
    }
    return out;
  }

  function normalizeCard(item, idx, prefix) {
    if (!item || typeof item !== 'object') {
      fail(prefix + ' 必须是对象');
    }
    var mediaSrc = optionalText(
      item.media || item.imageSrc || item.coverSrc || item.src || item.imgSrc,
      prefix + '.media',
      ''
    );
    var title = optionalText(item.title || item.name || item.label, prefix + '.title', '');
    var tag = optionalText(item.tag || item.category || item.kicker, prefix + '.tag', '');
    var sub = optionalText(item.sub || item.desc || item.caption, prefix + '.sub', '');
    var metric = optionalText(item.metric || item.stat || item.meta, prefix + '.metric', '');
    var serial = optionalText(item.serial || item.id, prefix + '.serial', 'NO.' + pad2(idx + 1));
    var badge = optionalText(item.badge, prefix + '.badge', '');
    var alt = optionalText(item.alt, prefix + '.alt', title || tag || ('反光卡片 ' + (idx + 1)));
    var highlight = optionalBool(item.highlight, prefix + '.highlight', false);
    var explicitAspect = parseAspect(item.aspect, prefix + '.aspect');
    var specs = normalizeSpecs(item.specs, prefix + '.specs');

    if (!mediaSrc && !title) {
      fail(prefix + ' 至少需要提供 title 或 media');
    }

    return {
      index: idx,
      media: mediaSrc,
      title: title,
      tag: tag,
      sub: sub,
      metric: metric,
      serial: serial,
      badge: badge,
      alt: alt,
      highlight: highlight,
      explicitAspect: explicitAspect,
      specs: specs
    };
  }

  function normalizeItems(props, variant) {
    if (Array.isArray(props.items) && props.items.length > 0) {
      if (props.items.length > 6) {
        fail('props.items 最多支持 6 张卡片');
      }
      var list = [];
      var maxCount = variant === 'hero' ? 1 : props.items.length;
      for (var i = 0; i < maxCount; i++) {
        list.push(normalizeCard(props.items[i], i, 'items[' + i + ']'));
      }
      return list;
    }

    var single = normalizeCard(
      {
        media: props.media || props.imageSrc || props.coverSrc || props.src,
        title: props.cardTitle || props.title,
        tag: props.tag || props.kicker,
        sub: props.sub || props.desc,
        metric: props.metric || props.stat,
        serial: props.serial,
        badge: props.badge,
        alt: props.alt,
        highlight: true,
        aspect: props.aspect,
        specs: props.specs
      },
      0,
      'props'
    );
    return [single];
  }

  function resolveFocusIndex(props, items) {
    if (items.length <= 1) return 0;
    if (props.focusIndex !== undefined && props.focusIndex !== null) {
      var fi = props.focusIndex;
      if (typeof fi !== 'number' || !Number.isInteger(fi) || fi < 0 || fi >= items.length) {
        fail('props.focusIndex 必须是 0–' + (items.length - 1) + ' 的整数');
      }
      return fi;
    }
    for (var i = 0; i < items.length; i++) {
      if (items[i].highlight) return i;
    }
    return -1;
  }

  function resolveCardAspect(card) {
    if (card.explicitAspect !== null) return card.explicitAspect;
    if (card.detectedAspect !== null) return card.detectedAspect;
    var el = card.mediaHandle && card.mediaHandle.el;
    if (el) {
      var nw = el.naturalWidth || el.videoWidth || 0;
      var nh = el.naturalHeight || el.videoHeight || 0;
      if (nw > 0 && nh > 0) {
        card.detectedAspect = Math.max(0.5, Math.min(2.2, nw / nh));
        return card.detectedAspect;
      }
    }
    return null;
  }

  KF.define('reflective-card', {
    variants: ['hero', 'showcase', 'wall'],
    defaults: { dur: 3.8, variant: 'hero' },
    mediaPolicy: 'optional',
    mediaSlots: ['media', 'items[].media'],
    doc:
      '金属拉丝/烟熏玻璃反光卡片（hero 单卡 320:500 修长金属铭牌特写 / showcase 2–3 卡竖版反光陈列 / wall 4–6 张反光卡片墙）。默认无图纯文字/工具卡片即可呈现微金属质感与随 3D 倾角掠过的动态镜面扫光，也支持传入真实图片（media / items[].media）、自定义 cardAspect / cardScale、skipEnter: true（无缝承接跨镜抽出卡片零重影起飞）与指定 focusIndex 高亮某张卡片。不适用需要长列表高速滚停的场景（改用 scroll-brake）或多维数据折线图（改用 line-chart）。',

    demo: {
      at: 0.12,
      dur: 3.8,
      variant: 'hero',
      props: {
        kicker: 'HARDWARE GRADE SPEC',
        title: '单卡金属反光铭牌特写',
        items: [
          {
            serial: 'EDITION · 2026',
            tag: 'AI STUDIO',
            title: 'Talking-Head Engine',
            sub: '全离线、零外部商业字体、单强调色克制美学的口播视频引擎',
            metric: 'READY · v2.4',
            badge: 'VERIFIED',
            specs: [
              { key: 'TIMELINE', value: 'Deterministic' },
              { key: 'TOKENS', value: 'Matte Charcoal' },
              { key: 'LICENSE', value: 'Clean-Room MIT' }
            ]
          }
        ]
      }
    },

    demoAlt: {
      at: 0.12,
      dur: 4.0,
      variant: 'showcase',
      props: {
        kicker: 'REFLECTIVE TOOL CARDS',
        title: '三张核心能力铭牌 · 镜面反光陈列',
        focusIndex: 1,
        focusBadge: 'FLAGSHIP',
        items: [
          {
            serial: 'MOD-01',
            tag: 'COMPILER',
            title: '声明式动效编译',
            sub: '分镜 JSON 直接编译为确定性时间轴，零运行时抖动',
            metric: 'MIT · 0 DEP'
          },
          {
            serial: 'MOD-02',
            tag: 'AUDIO',
            title: '声学防爆剪辑核',
            sub: '中文气口三联卫士 + 交叉淡化，自动消除切点咔嗒声',
            metric: '-14 LUFS',
            highlight: true
          },
          {
            serial: 'MOD-03',
            tag: 'PREVIEW',
            title: '所见即所得审片',
            sub: '双画幅实时拖拽回放，任意帧回看比特级一致',
            metric: '60 FPS'
          }
        ]
      }
    },

    build: function (ctx) {
      var props = ctx.props || {};
      var variant = ctx.variant || 'hero';
      var isPortrait = ctx.ratio === '9:16';

      var items = normalizeItems(props, variant);
      var focusIdx = resolveFocusIndex(props, items);
      var focusAt = optionalNumber(props.focusAt, 'focusAt', 0.34, 0.14, 0.78);
      var tiltStrength = optionalNumber(props.tiltStrength, 'tiltStrength', 1.0, 0.2, 2.0);
      var cardScale = optionalNumber(props.cardScale, 'cardScale', 1.0, 0.6, 1.35);
      var skipEnter = optionalBool(props.skipEnter, 'skipEnter', false);
      var autoAspect = optionalBool(props.autoAspect, 'autoAspect', true);
      var cardAspect = parseAspect(props.cardAspect !== undefined ? props.cardAspect : props.itemAspect, 'cardAspect');
      var focusBadge = optionalText(props.focusBadge, 'focusBadge', 'SELECTED');
      if (cardAspect !== null) {
        ctx.root.style.setProperty('--kf-rc-aspect', String(cardAspect));
      }

      var hasArrayItems = Array.isArray(props.items) && props.items.length > 0;
      var kicker = optionalText(props.kicker, 'kicker', '');
      var title = hasArrayItems
        ? optionalText(props.title, 'title', '')
        : optionalText(props.heading, 'heading', '');

      var headerEl = null;
      if (kicker || title) {
        headerEl = ctx.el('div', 'header');
        if (kicker) headerEl.appendChild(ctx.el('div', 'kicker', kicker));
        if (title) headerEl.appendChild(ctx.el('div', 'title', title));
        ctx.root.appendChild(headerEl);
      }

      var stage = ctx.el('div', 'stage');
      ctx.root.appendChild(stage);

      var count = items.length;
      var colBucket = count === 1 ? '1' : count === 2 ? '2' : count === 3 ? '3' : count === 4 ? '4' : '6';
      var grid = ctx.el('div', 'grid');
      grid.classList.add('kf-reflective-card-grid--' + colBucket);
      stage.appendChild(grid);

      var cards = [];
      for (var i = 0; i < count; i++) {
        var it = items[i];
        var itemEl = ctx.el('div', 'item');
        if (it.media) {
          itemEl.classList.add('kf-reflective-card-item--media');
        }

        var shellEl = ctx.el('div', 'shell');
        itemEl.appendChild(shellEl);

        var mediaHandle = null;
        if (it.media) {
          var mediaBox = ctx.el('div', 'media');
          shellEl.appendChild(mediaBox);
          if (typeof KF.mountMedia === 'function') {
            mediaHandle = KF.mountMedia(mediaBox, it.media, {
              fit: 'cover',
              alt: it.alt
            });
          }
          if (it.title || it.tag || it.sub) {
            var scrim = ctx.el('div', 'media-scrim');
            if (it.tag) scrim.appendChild(ctx.el('div', 'media-tag', it.tag));
            if (it.title) scrim.appendChild(ctx.el('div', 'media-title', it.title));
            if (it.sub) scrim.appendChild(ctx.el('div', 'media-sub', it.sub));
            shellEl.appendChild(scrim);
          }
        } else {
          var topRow = ctx.el('div', 'top');
          topRow.appendChild(ctx.el('span', 'serial', it.serial));
          if (it.tag) {
            topRow.appendChild(ctx.el('span', 'tag', it.tag));
          }
          shellEl.appendChild(topRow);

          var body = ctx.el('div', 'body');
          body.appendChild(ctx.el('div', 'name', it.title));
          if (it.sub) {
            body.appendChild(ctx.el('div', 'sub', it.sub));
          }
          if (it.specs && it.specs.length > 0) {
            var specsWrap = ctx.el('div', 'specs');
            for (var si = 0; si < it.specs.length; si++) {
              var row = ctx.el('div', 'spec-row');
              row.appendChild(ctx.el('span', 'spec-key', it.specs[si].key));
              row.appendChild(ctx.el('span', 'spec-val', it.specs[si].value));
              specsWrap.appendChild(row);
            }
            body.appendChild(specsWrap);
          }
          shellEl.appendChild(body);

          var foot = ctx.el('div', 'foot');
          foot.appendChild(ctx.el('span', 'metric', it.metric || it.serial));
          foot.appendChild(ctx.el('span', 'chip'));
          shellEl.appendChild(foot);
        }

        var sheenEl = ctx.el('div', 'sheen');
        shellEl.appendChild(sheenEl);

        var rimEl = ctx.el('div', 'rim');
        shellEl.appendChild(rimEl);

        var accentRingEl = ctx.el('div', 'accent-ring');
        itemEl.appendChild(accentRingEl);

        var badgeEl = ctx.el('div', 'badge', it.badge || focusBadge);
        itemEl.appendChild(badgeEl);

        grid.appendChild(itemEl);

        cards.push({
          index: i,
          item: it,
          el: itemEl,
          sheenEl: sheenEl,
          rimEl: rimEl,
          accentRingEl: accentRingEl,
          badgeEl: badgeEl,
          mediaHandle: mediaHandle,
          explicitAspect: it.explicitAspect,
          detectedAspect: null
        });
      }

      return {
        isPortrait: isPortrait,
        focusIdx: focusIdx,
        focusAt: focusAt,
        tiltStrength: tiltStrength,
        cardScale: cardScale,
        skipEnter: skipEnter,
        autoAspect: autoAspect,
        headerEl: headerEl,
        cards: cards
      };
    },

    animate: function (ctx, tl, at, dur) {
      var st = ctx.nodes;
      var isPortrait = st.isPortrait;
      var focusIdx = st.focusIdx;
      var focusAt = st.focusAt;
      var tiltStrength = st.tiltStrength;
      var cardScale = typeof st.cardScale === 'number' ? st.cardScale : 1.0;
      var skipEnter = Boolean(st.skipEnter);
      var autoAspect = st.autoAspect;
      var headerEl = st.headerEl;
      var cards = st.cards;
      var count = cards.length;

      var clock = { s: 0 };

      function render() {
        var u = dur > 0 ? clamp01(clock.s / dur) : 1;
        var headerIn = skipEnter ? 1 : easeOutCubic(clamp01(u / 0.16));

        if (headerEl) {
          headerEl.style.opacity = String(headerIn);
          headerEl.style.transform =
            'translate3d(0, ' + ((1 - headerIn) * -1.2).toFixed(3) + 'cqw, 0)';
        }

        var focusLift = 0;
        if (focusIdx >= 0 && count > 1) {
          if (u >= focusAt) {
            focusLift = spring01((u - focusAt) / Math.max(0.12, 0.22));
          }
        } else if (count === 1) {
          focusLift = skipEnter ? 1 : easeOutCubic(clamp01((u - 0.14) / 0.24));
        }

        var maxTiltY = (count === 1 ? 11.5 : 8.2) * tiltStrength;
        var maxTiltX = (count === 1 ? 7.2 : 5.2) * tiltStrength;
        var tiltRamp = skipEnter ? easeOutCubic(clamp01(u / 0.28)) : 1;

        for (var i = 0; i < cards.length; i++) {
          var card = cards[i];
          var stagger = count > 1 ? i * 0.055 : 0;
          var enterT = skipEnter ? 1 : clamp01((u - stagger) / 0.22);
          var enterEase = skipEnter ? 1 : easeOutCubic(enterT);

          var isFocused = count > 1 ? card.index === focusIdx : true;
          var hasOtherFocus = count > 1 && focusIdx >= 0 && !isFocused;

          if (count === 1 && autoAspect && card.item.media) {
            var natAspect = resolveCardAspect(card);
            if (natAspect !== null) {
              var boxW = (isPortrait ? 80 : 44) * cardScale;
              var boxH = boxW / natAspect;
              var maxH = (isPortrait ? 105 : 44) * cardScale;
              if (boxH > maxH) {
                boxH = maxH;
                boxW = boxH * natAspect;
              }
              card.el.style.width = boxW.toFixed(2) + 'cqw';
              card.el.style.minHeight = boxH.toFixed(2) + 'cqw';
              card.el.style.height = boxH.toFixed(2) + 'cqw';
              card.el.style.margin = '0 auto';
            }
          }

          var phase = u * Math.PI * 2 + i * 0.85;
          var rotY = Math.sin(phase) * maxTiltY * tiltRamp;
          var rotX = Math.cos(phase * 0.75 + 0.4) * maxTiltX * tiltRamp;

          rotX += (1 - enterEase) * 14;
          var enterY = (1 - enterEase) * (isPortrait ? 8 : 4.5);

          var zLift = 0;
          var scale = count === 1 && !(autoAspect && card.item.media) ? cardScale : 1;
          var opacity = enterEase;
          var sat = 1;

          if (count > 1 && focusIdx >= 0) {
            if (isFocused) {
              zLift = focusLift * (isPortrait ? 8 : 6.5);
              scale = lerp(1, 1.045, focusLift);
              rotY *= lerp(1, 0.72, focusLift);
              rotX *= lerp(1, 0.72, focusLift);
            } else if (hasOtherFocus) {
              scale = lerp(1, 0.96, focusLift);
              opacity *= lerp(1, 0.56, focusLift);
              sat = lerp(1, 0.62, focusLift);
            }
          }

          card.el.style.transform =
            'translate3d(0, ' +
            enterY.toFixed(3) +
            'cqw, ' +
            zLift.toFixed(3) +
            'cqw) rotateX(' +
            rotX.toFixed(2) +
            'deg) rotateY(' +
            rotY.toFixed(2) +
            'deg) scale(' +
            scale.toFixed(4) +
            ')';
          card.el.style.opacity = opacity.toFixed(4);
          card.el.style.zIndex = String(isFocused && focusLift > 0.1 ? 20 : 5 + i);
          card.el.style.filter = sat < 0.99 ? 'saturate(' + sat.toFixed(3) + ')' : 'none';

          var sweepWave = (((u * 1.45 - i * 0.14) % 1) + 1) % 1;
          var sheenX = lerp(-42, 42, sweepWave) + rotY * 1.15;
          var sheenY = rotX * -0.9;
          var sheenOpacity =
            (isFocused ? 0.85 : 0.58) *
            enterEase *
            (0.45 + 0.55 * Math.sin(sweepWave * Math.PI));

          card.sheenEl.style.transform =
            'translate3d(' + sheenX.toFixed(2) + '%, ' + sheenY.toFixed(2) + '%, 0)';
          card.sheenEl.style.opacity = sheenOpacity.toFixed(4);

          var tiltMag = clamp01((Math.abs(rotY) + Math.abs(rotX)) / (maxTiltY + maxTiltX + 0.01));
          card.rimEl.style.opacity = lerp(0.45, 1.0, tiltMag).toFixed(4);

          var showAccent = isFocused ? focusLift : 0;
          if (count === 1 && !card.item.badge) {
            card.accentRingEl.style.opacity = (showAccent * 0.55).toFixed(4);
            card.badgeEl.style.opacity = '0';
          } else {
            card.accentRingEl.style.opacity = showAccent.toFixed(4);
            card.badgeEl.style.opacity = showAccent.toFixed(4);
            card.badgeEl.style.transform =
              'translateY(' + ((1 - showAccent) * 0.7).toFixed(3) + 'cqw)';
          }
        }
      }

      render();

      tl.fromTo(
        clock,
        { s: 0 },
        {
          s: dur,
          duration: dur,
          ease: 'none',
          onUpdate: render
        },
        at
      );
    }
  });
})(window);
