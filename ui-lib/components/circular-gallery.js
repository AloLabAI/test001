/*
  kf-circular-gallery：弧形 / 3D 环轨旋转卡片画廊（arc / orbit / ambient）。
  净室自研（Clean-room MIT）：
  1. 默认无图即可渲染高质感纯文字/工具卡片画廊，同时支持混入 1–N 张真实图片（items[].media / imageSrc / src）；
  2. 卡片沿确定性圆弧或 3D 环轨平滑滑行，自动带有切线倾角、纵深缩放与边缘退暗；
  3. 支持指定 focusIndex / focusIndices（或 item.highlight）与 cues，在焦点时刻精准减速居中锁定，
     亮起单强调色描边、四角取景括号与徽章；若焦点卡含图片且开启 autoAspect，弹出时自动平滑贴合图片真实比例；
  4. 全程单时钟无状态确定性驱动，零 rAF / 随机数 / CSS 动画，任意拖动与倒拖 100% 精确一致。
*/
(function (window) {
  'use strict';

  var KF = window.KF;
  if (!KF || typeof KF.define !== 'function') {
    throw new Error('[KF circular-gallery] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF circular-gallery] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(t) {
    var x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  function easeInOutCubic(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  // 解析阻尼弹簧（轻微过冲后稳稳咬合）
  function spring01(u) {
    var t = clamp01(u);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var zeta = 0.72;
    var w0 = 9.0;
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

  function wrapSigned(delta, n) {
    if (n <= 0) return 0;
    var r = ((delta % n) + n) % n;
    if (r > n / 2) r -= n;
    return r;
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
      fail('props.' + field + ' 必须是正数或 "W:H" 比例字符串（如 16:9、9:16、1.5）');
    }
    return Math.max(0.42, Math.min(2.6, ratio));
  }

  function computeFocusBox(aspect, maxW, maxH) {
    var clamped = Math.max(0.42, Math.min(2.6, aspect));
    var w = maxW;
    var h = w / clamped;
    if (h > maxH) {
      h = maxH;
      w = h * clamped;
    }
    return { w: w, h: h };
  }

  function resolveCardAspect(card) {
    if (card.explicitAspect !== null) return card.explicitAspect;
    if (card.detectedAspect !== null) return card.detectedAspect;
    var el = card.mediaHandle && card.mediaHandle.el;
    if (el) {
      var nw = el.naturalWidth || el.videoWidth || 0;
      var nh = el.naturalHeight || el.videoHeight || 0;
      if (nw > 0 && nh > 0) {
        card.detectedAspect = Math.max(0.42, Math.min(2.6, nw / nh));
        return card.detectedAspect;
      }
    }
    return null;
  }

  function normalizeItems(rawItems) {
    if (!Array.isArray(rawItems) || rawItems.length < 3 || rawItems.length > 12) {
      fail('props.items 必须是 3–12 项的数组');
    }
    var out = [];
    for (var i = 0; i < rawItems.length; i++) {
      var item = rawItems[i];
      if (!item || typeof item !== 'object') {
        fail('props.items[' + i + '] 必须是对象');
      }
      var mediaSrc = optionalText(
        item.media || item.imageSrc || item.src || item.imgSrc,
        'items[' + i + '].media',
        ''
      );
      var title = optionalText(item.title || item.label || item.name, 'items[' + i + '].title', '');
      var tag = optionalText(item.tag || item.category || item.kicker, 'items[' + i + '].tag', '');
      var sub = optionalText(item.sub || item.desc || item.caption, 'items[' + i + '].sub', '');
      var metric = optionalText(item.metric || item.stat || item.meta, 'items[' + i + '].metric', '');
      var badge = optionalText(item.badge, 'items[' + i + '].badge', '');
      var alt = optionalText(item.alt, 'items[' + i + '].alt', title || tag || ('画廊卡片 ' + (i + 1)));
      var highlight = optionalBool(item.highlight, 'items[' + i + '].highlight', false);
      var aspect = parseAspect(item.aspect, 'items[' + i + '].aspect');

      if (!mediaSrc && !title) {
        fail('props.items[' + i + '] 至少需要提供 title 或 media');
      }
      out.push({
        index: i,
        media: mediaSrc,
        title: title,
        tag: tag,
        sub: sub,
        metric: metric,
        badge: badge,
        alt: alt,
        highlight: highlight,
        explicitAspect: aspect
      });
    }
    return out;
  }

  function resolveFocusTargets(props, items, variant) {
    if (variant === 'ambient') return [];
    var n = items.length;
    var targets = [];
    if (Array.isArray(props.focusIndices) && props.focusIndices.length > 0) {
      for (var i = 0; i < props.focusIndices.length; i++) {
        var idx = props.focusIndices[i];
        if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= n) {
          fail('props.focusIndices[' + i + '] 必须是 0–' + (n - 1) + ' 的整数');
        }
        targets.push(idx);
      }
      return targets;
    }
    if (props.focusIndex !== undefined && props.focusIndex !== null) {
      var fi = props.focusIndex;
      if (typeof fi !== 'number' || !Number.isInteger(fi) || fi < 0 || fi >= n) {
        fail('props.focusIndex 必须是 0–' + (n - 1) + ' 的整数');
      }
      return [fi];
    }
    for (var j = 0; j < n; j++) {
      if (items[j].highlight) targets.push(j);
    }
    if (targets.length > 0) return targets;
    return [Math.floor(n / 2)];
  }

  function resolveCues(rawCues, count, focusAt, dur) {
    if (count <= 0) return [];
    if (Array.isArray(rawCues) && rawCues.length > 0) {
      var arr = [];
      for (var i = 0; i < count; i++) {
        var c = i < rawCues.length ? rawCues[i] : rawCues[rawCues.length - 1];
        if (typeof c !== 'number' || !Number.isFinite(c) || c < 0) {
          fail('props.cues 元素必须是非负有限数字');
        }
        // 支持归一化 [0, 1] 或秒数（>1 时按 dur 归一化）
        var norm = c > 1 ? c / Math.max(0.01, dur) : c;
        arr.push(clamp01(norm));
      }
      return arr;
    }
    if (count === 1) return [focusAt];
    var out = [];
    var start = Math.max(0.18, Math.min(0.28, focusAt));
    var end = 0.78;
    for (var k = 0; k < count; k++) {
      out.push(lerp(start, end, k / (count - 1)));
    }
    return out;
  }

  KF.define('circular-gallery', {
    variants: ['arc', 'orbit', 'ambient'],
    defaults: { dur: 4.4, variant: 'arc' },
    mediaPolicy: 'optional',
    mediaSlots: ['items[].media'],
    doc:
      '弧形/3D 环轨旋转卡片画廊（arc 弧形滑轨聚焦 / orbit 3D 环轨转盘 / ambient 持续巡航）。默认无图即可呈现高质感纯文字/工具卡片墙，同时支持混入 1–N 张真实图片（items[].media），通过 focusIndex / focusIndices / cues 精准减速居中锁定指定卡片并自动贴合图片比例（autoAspect），支持 extractExit: true 在跨镜 extract-box 交接时只退散周边副卡、将中心卡无重影移交给下镜。不适用单张核心大图全屏精讲（改用 media-stage）或严谨多维打勾对比表（改用 vs-table）。',

    demo: {
      at: 0.12,
      dur: 4.6,
      variant: 'arc',
      props: {
        kicker: 'AI WORKFLOW GALLERY',
        title: '六大核心模块 · 弧形总览与焦点锁定',
        focusIndex: 2,
        focusBadge: 'CORE ENGINE',
        bend: 2.6,
        cardAspect: 0.78,
        items: [
          { tag: 'INGEST', title: '素材自动归档', sub: '识别分镜与静音段，自动切片编号', metric: '01 · RAW' },
          { tag: 'SCRIPT', title: '结构化分镜脚本', sub: '口播字幕逐句绑定视觉节拍点', metric: '02 · BEAT' },
          { tag: 'RENDER', title: '零构建动效编译', sub: '确定性单时钟驱动，任意拖拽零抖动', metric: '60 FPS', highlight: true },
          { tag: 'AUDIO', title: '离线人声母带', sub: 'LUFS 响度统一与爆破音自动压限', metric: '-14 LUFS' },
          { tag: 'LAYOUT', title: '横竖双画幅适配', sub: '同一套分镜无缝切换 16:9 与 9:16', metric: '2× RATIO' },
          { tag: 'EXPORT', title: '静默批量出片', sub: '哈希缓存跳过未改镜头，极速复渲', metric: 'MP4 · H264' }
        ]
      }
    },

    demoAlt: {
      at: 0.12,
      dur: 4.8,
      variant: 'orbit',
      props: {
        kicker: '3D ORBIT SHOWCASE',
        title: '多工具方案环轨巡检',
        focusIndices: [1, 3],
        cues: [1.3, 3.1],
        focusBadge: 'ACTIVE',
        items: [
          { tag: 'SEARCH', title: '深度语义检索', sub: '直接命中结构与案例', metric: '12 ms' },
          { tag: 'EDITOR', title: '时间轴精剪台', sub: '所见即所得交互审片', metric: 'KEY PICK' },
          { tag: 'STYLE', title: '频道视觉母版', sub: '单强调色克制统一全片', metric: 'TOKENIZED' },
          { tag: 'VERIFY', title: '自动体检门禁', sub: '零外部字体与合规校验', metric: '100% PASS' },
          { tag: 'PUBLISH', title: '多平台成片打包', sub: '封面字幕成片一键归档', metric: 'READY' }
        ]
      }
    },

    build: function (ctx) {
      var props = ctx.props || {};
      var variant = ctx.variant || 'arc';
      var isPortrait = ctx.ratio === '9:16';
      ctx.root.setAttribute('data-kf-clip', 'true');

      var items = normalizeItems(props.items);
      var kicker = optionalText(props.kicker, 'kicker', '');
      var title = optionalText(props.title, 'title', '');
      var bend = optionalNumber(props.bend, 'bend', 2.6, -4, 4);
      var cardAspect = parseAspect(props.cardAspect !== undefined ? props.cardAspect : props.itemAspect, 'cardAspect');
      if (cardAspect === null) cardAspect = 0.78;
      var focusAt = optionalNumber(props.focusAt, 'focusAt', 0.36, 0.14, 0.82);
      var autoAspect = optionalBool(props.autoAspect, 'autoAspect', true);
      var showDots = optionalBool(props.showDots, 'showDots', true);
      var extractExit = optionalBool(props.extractExit, 'extractExit', false);
      var focusBadge = optionalText(props.focusBadge, 'focusBadge', 'SELECTED');
      var direction = optionalText(props.direction, 'direction', 'left');
      if (direction !== 'left' && direction !== 'right') {
        fail('props.direction 只能是 "left" 或 "right"');
      }
      var dirSign = direction === 'right' ? -1 : 1;
      var targets = resolveFocusTargets(props, items, variant);

      var headerEl = null;
      if (kicker || title) {
        headerEl = ctx.el('div', 'header');
        if (kicker) headerEl.appendChild(ctx.el('div', 'kicker', kicker));
        if (title) headerEl.appendChild(ctx.el('div', 'title', title));
        ctx.root.appendChild(headerEl);
      }

      var stage = ctx.el('div', 'stage');
      ctx.root.appendChild(stage);

      var floor = ctx.el('div', 'floor');
      stage.appendChild(floor);

      var cards = [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var cardEl = ctx.el('div', 'card');
        if (it.media) {
          cardEl.classList.add('kf-circular-gallery-card--media');
        }
        var innerEl = ctx.el('div', 'card-inner');
        cardEl.appendChild(innerEl);

        var mediaHandle = null;
        if (it.media) {
          var mediaBox = ctx.el('div', 'media');
          innerEl.appendChild(mediaBox);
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
            innerEl.appendChild(scrim);
          }
        } else {
          var topRow = ctx.el('div', 'card-top');
          topRow.appendChild(ctx.el('span', 'card-idx', pad2(i + 1)));
          if (it.tag) {
            topRow.appendChild(ctx.el('span', 'card-tag', it.tag));
          }
          innerEl.appendChild(topRow);

          var body = ctx.el('div', 'card-body');
          body.appendChild(ctx.el('div', 'card-title', it.title));
          if (it.sub) {
            body.appendChild(ctx.el('div', 'card-sub', it.sub));
          }
          innerEl.appendChild(body);

          var foot = ctx.el('div', 'card-foot');
          foot.appendChild(
            ctx.el('span', 'card-metric', it.metric || ('ITEM ' + pad2(i + 1)))
          );
          foot.appendChild(ctx.el('span', 'card-rail'));
          innerEl.appendChild(foot);
        }

        var ringEl = ctx.el('div', 'ring');
        cardEl.appendChild(ringEl);

        var cTL = ctx.el('div', 'corner');
        cTL.classList.add('kf-circular-gallery-corner--tl');
        var cTR = ctx.el('div', 'corner');
        cTR.classList.add('kf-circular-gallery-corner--tr');
        var cBL = ctx.el('div', 'corner');
        cBL.classList.add('kf-circular-gallery-corner--bl');
        var cBR = ctx.el('div', 'corner');
        cBR.classList.add('kf-circular-gallery-corner--br');
        var corners = [cTL, cTR, cBL, cBR];
        for (var c = 0; c < corners.length; c++) {
          cardEl.appendChild(corners[c]);
        }

        var badgeEl = ctx.el('div', 'badge', it.badge || focusBadge);
        cardEl.appendChild(badgeEl);

        stage.appendChild(cardEl);

        cards.push({
          index: i,
          item: it,
          el: cardEl,
          ringEl: ringEl,
          corners: corners,
          badgeEl: badgeEl,
          mediaHandle: mediaHandle,
          explicitAspect: it.explicitAspect,
          detectedAspect: null
        });
      }

      var dotEls = [];
      if (showDots) {
        var dotsWrap = ctx.el('div', 'dots');
        for (var d = 0; d < items.length; d++) {
          var dot = ctx.el('div', 'dot');
          dotsWrap.appendChild(dot);
          dotEls.push(dot);
        }
        ctx.root.appendChild(dotsWrap);
      }

      return {
        variant: variant,
        isPortrait: isPortrait,
        bend: bend,
        cardAspect: cardAspect,
        focusAt: focusAt,
        autoAspect: autoAspect,
        extractExit: extractExit,
        dirSign: dirSign,
        targets: targets,
        rawCues: props.cues,
        headerEl: headerEl,
        cards: cards,
        dotEls: dotEls
      };
    },

    animate: function (ctx, tl, at, dur) {
      var st = ctx.nodes;
      var variant = st.variant;
      var isPortrait = st.isPortrait;
      var bend = st.bend;
      var autoAspect = st.autoAspect;
      var extractExit = Boolean(st.extractExit);
      var dirSign = st.dirSign;
      var targets = st.targets;
      var cards = st.cards;
      var dotEls = st.dotEls;
      var headerEl = st.headerEl;
      var n = cards.length;

      var cues = resolveCues(st.rawCues, targets.length, st.focusAt, dur);

      // 按 cardAspect（默认对齐原版 0.78 竖版，也支持 "4:3" 等横版）推导基础卡片尺寸
      var baseCardH = isPortrait ? 65 : 31.5;
      var baseCardW = baseCardH * st.cardAspect;
      var maxBaseW = isPortrait ? 62 : 33;
      if (baseCardW > maxBaseW) {
        baseCardW = maxBaseW;
        baseCardH = baseCardW / st.cardAspect;
      }
      var maxFocusW = isPortrait ? 76 : 44;
      var maxFocusH = isPortrait ? 82 : 41;

      var targetPositions = [];
      if (targets.length > 0) {
        var curPos = targets[0];
        targetPositions.push(curPos);
        for (var ti = 1; ti < targets.length; ti++) {
          var stepDelta = wrapSigned(targets[ti] - curPos, n);
          if (stepDelta === 0) stepDelta = dirSign;
          curPos += stepDelta;
          targetPositions.push(curPos);
        }
      }

      var startPos =
        targets.length > 0
          ? targetPositions[0] - dirSign * Math.min(2.0, Math.max(1.2, n * 0.32))
          : 0;

      function evaluateTrack(u) {
        if (variant === 'ambient' || targets.length === 0) {
          var totalSweep = Math.min(3.2, Math.max(1.8, n * 0.48));
          return {
            pos: dirSign * (u * totalSweep),
            activeIdx: -1,
            focusLift: 0
          };
        }

        if (targets.length === 1) {
          var arriveU = cues[0];
          var settleU = Math.min(0.94, arriveU + 0.14);
          var pos;
          if (u < arriveU) {
            pos = lerp(startPos, targetPositions[0], easeOutCubic(u / Math.max(0.01, arriveU)));
          } else {
            pos = targetPositions[0];
          }
          var lift = 0;
          if (u >= arriveU - 0.06) {
            lift = spring01((u - (arriveU - 0.06)) / Math.max(0.08, settleU - (arriveU - 0.06)));
          }
          if (!extractExit && u > 0.94) {
            lift *= lerp(1, 0.92, smoothstep((u - 0.94) / 0.06));
          }
          return {
            pos: pos,
            activeIdx: targets[0],
            focusLift: lift
          };
        }

        var posVal = startPos;
        var activeIdx = targets[0];
        var focusLift = 0;
        var dwellSpan = Math.max(0.12, ((0.86 - cues[0]) / targets.length) * 0.62);

        if (u < cues[0]) {
          posVal = lerp(startPos, targetPositions[0], easeOutCubic(u / Math.max(0.01, cues[0])));
          if (u > cues[0] - 0.05) {
            focusLift = spring01((u - (cues[0] - 0.05)) / 0.1);
          }
          return { pos: posVal, activeIdx: targets[0], focusLift: focusLift };
        }

        for (var k = 0; k < targets.length; k++) {
          var cueK = cues[k];
          var nextCue = k + 1 < targets.length ? cues[k + 1] : 1.0;
          var holdEnd =
            k + 1 < targets.length ? Math.min(cueK + dwellSpan, nextCue - 0.06) : 0.96;

          if (u <= holdEnd) {
            var enterT = clamp01((u - (cueK - 0.05)) / 0.12);
            return {
              pos: targetPositions[k],
              activeIdx: targets[k],
              focusLift: spring01(enterT)
            };
          }

          if (k + 1 < targets.length && u < nextCue) {
            var segT = (u - holdEnd) / Math.max(0.01, nextCue - holdEnd);
            var eased = easeInOutCubic(segT);
            posVal = lerp(targetPositions[k], targetPositions[k + 1], eased);
            if (segT < 0.35) {
              activeIdx = targets[k];
              focusLift = 1 - smoothstep(segT / 0.35);
            } else if (segT > 0.72) {
              activeIdx = targets[k + 1];
              focusLift = spring01((segT - 0.72) / 0.28);
            } else {
              activeIdx = -1;
              focusLift = 0;
            }
            return { pos: posVal, activeIdx: activeIdx, focusLift: focusLift };
          }
        }

        return {
          pos: targetPositions[targets.length - 1],
          activeIdx: targets[targets.length - 1],
          focusLift: 0.95
        };
      }

      var totalDur =
        extractExit && typeof ctx.clipDur === 'number' && ctx.clipDur > dur ? ctx.clipDur : dur;
      var exitSpan = Math.max(0.18, totalDur - dur);
      var clock = { s: 0 };

      function render() {
        var u = dur > 0 ? clamp01(clock.s / dur) : 1;
        var inExtractExit = extractExit && clock.s >= dur - 0.0005;
        var exitP = inExtractExit ? clamp01((clock.s - dur) / exitSpan) : 0;
        var exitEase = easeOutCubic(exitP);
        var intro = easeOutCubic(clamp01(u / 0.16));
        var track = evaluateTrack(u);

        if (headerEl) {
          headerEl.style.opacity = String(intro * (1 - exitEase));
          headerEl.style.transform =
            'translate3d(0, ' + ((1 - intro) * -1.4).toFixed(3) + 'cqw, 0)';
        }

        var spacingX = isPortrait
          ? baseCardW + 6
          : variant === 'orbit'
            ? baseCardW + 2.5
            : baseCardW + 3.6;
        var arcDrop = (isPortrait ? 4.4 : 3.2) * bend;
        var rotZFactor =
          (isPortrait ? 7.5 : 6.8) *
          (bend >= 0 ? 1 : -1) *
          Math.min(1.6, Math.abs(bend) / 1.8 || 0.4);

        var closestIdx = 0;
        var closestAbs = 999;

        for (var i = 0; i < cards.length; i++) {
          var card = cards[i];
          var d = wrapSigned(i - track.pos, n);
          var absD = Math.abs(d);
          if (absD < closestAbs) {
            closestAbs = absD;
            closestIdx = i;
          }

          var isFocused = card.index === track.activeIdx && track.focusLift > 0.001;
          var lift = isFocused ? track.focusLift : 0;
          var dimOthers = track.activeIdx >= 0 ? track.focusLift : 0;

          var x, y, z, rotY, rotZ, scale, opacity;
          if (variant === 'orbit') {
            var angle = (d / Math.max(3, Math.min(n, 6))) * Math.PI * 1.15;
            var radiusX = isPortrait ? 48 : 37;
            var radiusZ = isPortrait ? 28 : 24;
            x = Math.sin(angle) * radiusX;
            z = (Math.cos(angle) - 1) * radiusZ;
            y = Math.abs(Math.sin(angle)) * (isPortrait ? 3.2 : 2.4) * (bend >= 0 ? 1 : -1);
            rotY = -angle * (180 / Math.PI) * 0.62;
            rotZ = Math.sin(angle) * 3.5 * (bend >= 0 ? 1 : -1);
            scale = lerp(1.0, 0.72, clamp01(absD / 2.6));
            opacity = clamp01(1.15 - absD * 0.34);
          } else {
            x = d * spacingX;
            y = d * d * arcDrop;
            z = -absD * (isPortrait ? 12 : 9.5);
            rotY = -d * (isPortrait ? 10 : 12);
            rotZ = d * rotZFactor;
            scale = lerp(1.0, 0.78, clamp01(absD / 2.8));
            opacity = clamp01(1.18 - absD * 0.32);
          }

          var introOffsetY = (1 - intro) * (isPortrait ? 10 : 6.5);
          opacity *= intro;

          if (isFocused) {
            x = lerp(x, 0, lift);
            y = lerp(y, isPortrait ? -1.5 : -1.0, lift);
            z = lerp(z, isPortrait ? 14 : 11, lift);
            rotY = lerp(rotY, 0, lift);
            rotZ = lerp(rotZ, 0, lift);
            scale = lerp(scale, isPortrait ? 1.06 : 1.08, lift);
            opacity = inExtractExit ? 0 : lerp(opacity, 1, lift);
          } else if (dimOthers > 0 || inExtractExit) {
            var pushSign = d === 0 ? 1 : d > 0 ? 1 : -1;
            x += pushSign * dimOthers * (isPortrait ? 3.5 : 2.6);
            opacity *= lerp(1, 0.42, dimOthers);
            scale *= lerp(1, 0.94, dimOthers);
            if (inExtractExit) {
              x += pushSign * exitEase * (isPortrait ? 18 : 14);
              z -= exitEase * 14;
              scale *= lerp(1, 0.86, exitEase);
              opacity *= 1 - exitEase;
            }
          }

          var targetW = baseCardW;
          var targetH = baseCardH;
          if (autoAspect && card.item.media && lift > 0.001) {
            var natAspect = resolveCardAspect(card);
            if (natAspect !== null) {
              var box = computeFocusBox(natAspect, maxFocusW, maxFocusH);
              targetW = lerp(baseCardW, box.w, lift);
              targetH = lerp(baseCardH, box.h, lift);
            }
          }

          card.el.style.width = targetW.toFixed(3) + 'cqw';
          card.el.style.height = targetH.toFixed(3) + 'cqw';
          card.el.style.marginLeft = (-targetW / 2).toFixed(3) + 'cqw';
          card.el.style.marginTop = (-targetH / 2).toFixed(3) + 'cqw';

          card.el.style.transform =
            'translate3d(' +
            x.toFixed(3) +
            'cqw, ' +
            (y + introOffsetY).toFixed(3) +
            'cqw, ' +
            z.toFixed(3) +
            'cqw) rotateY(' +
            rotY.toFixed(2) +
            'deg) rotateZ(' +
            rotZ.toFixed(2) +
            'deg) scale(' +
            scale.toFixed(4) +
            ')';
          card.el.style.opacity = opacity.toFixed(4);
          card.el.style.zIndex = String(isFocused ? 50 : Math.max(1, Math.round(30 - absD * 8)));

          var sat = isFocused ? 1 : lerp(1, 0.55, dimOthers);
          card.el.style.filter = sat < 0.99 ? 'saturate(' + sat.toFixed(3) + ')' : 'none';

          var chromeFade =
            extractExit && isFocused && u > 0.84
              ? 1 - smoothstep((u - 0.84) / 0.14)
              : 1;
          var ringOp = inExtractExit ? 0 : lift;
          var chromeOp = inExtractExit ? 0 : lift * chromeFade;
          card.ringEl.style.opacity = ringOp.toFixed(4);
          var cScale = lerp(1.18, 1.0, lift);
          for (var ci = 0; ci < card.corners.length; ci++) {
            card.corners[ci].style.opacity = chromeOp.toFixed(4);
            card.corners[ci].style.transform = 'scale(' + cScale.toFixed(4) + ')';
          }
          card.badgeEl.style.opacity = chromeOp.toFixed(4);
          card.badgeEl.style.transform =
            'translateX(-50%) translateY(' + ((1 - lift) * 0.9).toFixed(3) + 'cqw)';
        }

        for (var di = 0; di < dotEls.length; di++) {
          var isAct =
            di === (track.activeIdx >= 0 && track.focusLift > 0.3 ? track.activeIdx : closestIdx);
          dotEls[di].style.width =
            (isAct ? (isPortrait ? 4.2 : 2.1) : isPortrait ? 1.4 : 0.68) + 'cqw';
          dotEls[di].style.background = isAct
            ? 'var(--kf-color-accent)'
            : 'color-mix(in srgb, var(--kf-color-text) 24%, transparent)';
          dotEls[di].style.opacity = String(intro * (1 - exitEase));
        }
      }

      render();

      tl.fromTo(
        clock,
        { s: 0 },
        {
          s: totalDur,
          duration: totalDur,
          ease: 'none',
          onUpdate: render
        },
        at
      );
    }
  });
})(window);
