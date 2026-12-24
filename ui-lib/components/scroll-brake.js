/*
  kf-scroll-brake：长卷急刹两式（changelog 基本款 + reticle-lock 准星咬合款 + transparent 通透款）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) scroll-brake-moves。
  纯单时钟确定性驱动：纵向方向模糊由帧间位移差分实时决定，停稳清零，支持任意正拖/倒拖。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF scroll-brake] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(msg) {
    throw new Error('[KF scroll-brake] ' + msg);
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

  function easeOutQuad(t) {
    var x = clamp01(t);
    return 1 - (1 - x) * (1 - x);
  }

  function easeInSine(t) {
    return 1 - Math.cos((clamp01(t) * Math.PI) * 0.5);
  }

  function easeOutBack(t, s) {
    var x = clamp01(t) - 1;
    return 1 + (s + 1) * x * x * x + s * x * x;
  }

  function cubicBezier(x1, y1, x2, y2) {
    var cx = 3 * x1;
    var bx = 3 * (x2 - x1) - cx;
    var ax = 1 - cx - bx;
    var cy = 3 * y1;
    var by = 3 * (y2 - y1) - cy;
    var ay = 1 - cy - by;
    function sx(u) { return ((ax * u + bx) * u + cx) * u; }
    function sy(u) { return ((ay * u + by) * u + cy) * u; }
    function dx(u) { return (3 * ax * u + 2 * bx) * u + cx; }
    return function (t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      var u = t;
      for (var i = 0; i < 6; i += 1) {
        var err = sx(u) - t;
        if (Math.abs(err) < 1e-6) return sy(u);
        var d = dx(u);
        if (Math.abs(d) < 1e-6) break;
        u -= err / d;
        if (u < 0 || u > 1) break;
      }
      var lo = 0;
      var hi = 1;
      u = t;
      for (var j = 0; j < 20; j += 1) {
        var cur = sx(u);
        if (Math.abs(cur - t) < 1e-6) return sy(u);
        if (cur < t) lo = u;
        else hi = u;
        u = (lo + hi) * 0.5;
      }
      return sy(u);
    };
  }

  // 快起步（~5f 拉满速度）+ 长尾指数式减速：完全对齐上游 cubic-bezier(0.45, 0, 0.06, 1)
  var BRAKE_EASE = cubicBezier(0.45, 0, 0.06, 1);

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') fail('props.' + field + ' 必须是字符串');
    return value.trim();
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function normalizeItem(raw, field, fallbackKind) {
    if (typeof raw === 'string') {
      return {
        title: requiredText(raw, field),
        desc: '',
        version: '',
        kind: fallbackKind,
        date: ''
      };
    }
    if (!raw || typeof raw !== 'object') {
      fail('props.' + field + ' 必须是字符串或对象');
    }
    return {
      title: requiredText(raw.title, field + '.title'),
      desc: optionalText(raw.desc, field + '.desc', ''),
      version: optionalText(raw.version, field + '.version', ''),
      kind: optionalText(raw.kind, field + '.kind', fallbackKind),
      date: optionalText(raw.date, field + '.date', ''),
      badge: optionalText(raw.badge, field + '.badge', '')
    };
  }

  var DEFAULT_BEFORE = [
    { version: 'v2.14', kind: 'Feature', title: '词级时间轴自动对齐', desc: '字幕重音自动回写分镜锚点。', date: 'Jan 12' },
    { version: 'v2.16', kind: 'Improved', title: '本地渲染提速 3 倍', desc: '单线程内存占用压低 40%。', date: 'Feb 04' },
    { version: 'v2.18', kind: 'Fix', title: '修复长片音画漂移', desc: '重采样时钟锁死 48kHz 基准。', date: 'Feb 22' },
    { version: 'v2.20', kind: 'Feature', title: '8 套全局无代码皮肤包', desc: '暗棚暖咖与冷白编辑一键切换。', date: 'Mar 09' },
    { version: 'v2.23', kind: 'Improved', title: '人声韵律与气口探针', desc: '自动标记重音峰与长停顿切点。', date: 'Apr 03' },
    { version: 'v2.26', kind: 'Feature', title: '2× 真实网页长图采集', desc: '自动清场懒加载并输出 DOM 坐标。', date: 'May 11' },
    { version: 'v2.29', kind: 'Fix', title: '修正竖屏安全区避让', desc: '杜绝标题栏与字幕互相压字。', date: 'Jun 02' },
    { version: 'v2.32', kind: 'Feature', title: '真镂空聚光多点运镜', desc: '聚焦区域 100% 保持原色清晰。', date: 'Jul 14' },
    { version: 'v2.35', kind: 'Improved', title: '速度联动方向运动模糊', desc: '急移加丝滑拖尾，停稳零模糊。', date: 'Aug 08' },
    { version: 'v2.38', kind: 'Feature', title: '离线双模母带自动混音', desc: '人声闪避与 -14 LUFS 一步到位。', date: 'Sep 16' }
  ];

  var DEFAULT_AFTER = [
    { version: '—', kind: 'Planned', title: '多机位自动切换路由', desc: '规划于下季度上线。', date: 'Q4' },
    { version: '—', kind: 'Planned', title: '品牌动效规范包导入', desc: '规划于下季度上线。', date: 'Q4' },
    { version: '—', kind: 'Planned', title: '批量审片 A/B 盲测墙', desc: '规划于下季度上线。', date: 'Q4' },
    { version: '—', kind: 'Planned', title: '多语种字幕同步生成', desc: '规划于下季度上线。', date: 'Q4' }
  ];

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];

  function buildScrollEntries(props) {
    if (!props.target || typeof props.target !== 'object') {
      fail('props.target 必填，且必须是包含 title 的对象');
    }
    var target = normalizeItem(props.target, 'target', 'Launch');
    if (!target.version) target.version = 'NEW';
    if (!target.date) target.date = 'Today';
    if (!target.badge) target.badge = 'NEW';

    var rawBefore;
    if (props.beforeItems === undefined || props.beforeItems === null) {
      rawBefore = DEFAULT_BEFORE;
    } else {
      if (!Array.isArray(props.beforeItems) || props.beforeItems.length < 1 || props.beforeItems.length > 36) {
        fail('props.beforeItems 必须是 1–36 项的数组');
      }
      rawBefore = props.beforeItems.map(function (it, idx) {
        return normalizeItem(it, 'beforeItems[' + idx + ']', idx % 3 === 2 ? 'Fix' : idx % 2 === 0 ? 'Feature' : 'Improved');
      });
    }

    var rawAfter;
    if (props.afterItems === undefined || props.afterItems === null) {
      rawAfter = DEFAULT_AFTER;
    } else {
      if (!Array.isArray(props.afterItems) || props.afterItems.length > 10) {
        fail('props.afterItems 必须是最多 10 项的数组');
      }
      rawAfter = props.afterItems.map(function (it, idx) {
        return normalizeItem(it, 'afterItems[' + idx + ']', 'Planned');
      });
    }

    // 至少铺 22 行历史条目让高速急刹拉出足够密度感，紧贴停点前方的条目精确使用用户输入的末几条
    var beforeCount = Math.max(22, rawBefore.length);
    var entries = [];
    for (var i = 0; i < beforeCount; i += 1) {
      var distFromEnd = beforeCount - 1 - i;
      var src = distFromEnd < rawBefore.length
        ? rawBefore[rawBefore.length - 1 - distFromEnd]
        : rawBefore[i % rawBefore.length];
      var ver = src.version || ('v1.' + (10 + i));
      var date = src.date || (MONTHS[Math.min(8, Math.floor((i / beforeCount) * 9))] + ' ' + (1 + ((i * 11) % 27)));
      entries.push({
        version: ver,
        kind: src.kind || 'Feature',
        title: src.title,
        desc: src.desc || '已全量推送至全部工作区项目。',
        date: date,
        isTarget: false,
        isPlanned: false
      });
    }

    var targetIndex = entries.length;
    entries.push({
      version: target.version,
      kind: target.kind || 'Launch',
      title: target.title,
      desc: target.desc || '',
      date: target.date,
      badge: target.badge,
      isTarget: true,
      isPlanned: false
    });

    var afterCount = Math.max(4, rawAfter.length);
    for (var j = 0; j < afterCount; j += 1) {
      var af = rawAfter.length > 0 ? rawAfter[j % rawAfter.length] : DEFAULT_AFTER[j % DEFAULT_AFTER.length];
      entries.push({
        version: af.version || '—',
        kind: af.kind || 'Planned',
        title: af.title,
        desc: af.desc || '已列入下阶段迭代路线图。',
        date: af.date || 'Next',
        isTarget: false,
        isPlanned: true
      });
    }

    return { entries: entries, targetIndex: targetIndex };
  }

  function createBrandMark(el) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'kf-scroll-brake-mark');
    svg.setAttribute('viewBox', '0 0 28 28');
    svg.setAttribute('aria-hidden', 'true');
    var rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', '3');
    rect.setAttribute('y', '3');
    rect.setAttribute('width', '22');
    rect.setAttribute('height', '22');
    rect.setAttribute('rx', '6');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', 'currentColor');
    rect.setAttribute('stroke-width', '2.4');
    var dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', '14');
    dot.setAttribute('cy', '14');
    dot.setAttribute('r', '4.2');
    dot.setAttribute('fill', 'currentColor');
    svg.appendChild(rect);
    svg.appendChild(dot);
    return svg;
  }

  function glyphForKind(kind, isTarget) {
    if (isTarget) return '✦';
    var k = String(kind || '').toLowerCase();
    if (k.indexOf('fix') !== -1 || k.indexOf('修') !== -1) return '✓';
    if (k.indexOf('improv') !== -1 || k.indexOf('优') !== -1 || k.indexOf('提') !== -1) return '↗';
    return '✦';
  }

  function kindClassSuffix(kind, isTarget, isPlanned) {
    if (isTarget) return 'kind kind-launch';
    if (isPlanned) return 'kind kind-planned';
    var k = String(kind || '').toLowerCase();
    if (k.indexOf('feat') !== -1 || k.indexOf('新') !== -1 || k.indexOf('launch') !== -1) {
      return 'kind kind-feature';
    }
    return 'kind';
  }

  KF.define('scroll-brake', {
    variants: ['changelog', 'reticle-lock', 'transparent'],
    defaults: { dur: 4.5, variant: 'changelog' },

    doc: [
      '适用：版本更新日志（Changelog）、产品发布史、密集清单或高密度进展汇总中用“高速长卷掠过 + 指数急刹”精准定格最重磅一条，约 4.5s。',
      '不适用：仅有 2–4 条的简单要点列举（改用 num-list / checklist-pop）或横向年份演进史（改用 timeline-travel）。',
      '何时选哪个变体：',
      '  - changelog（默认）：三档错落行高长卷 + 快起步长尾指数急刹 + 纵向速度方向模糊 + 目标行抬升描边高亮 + 其余退暗 0.38；',
      '  - reticle-lock：三段加速超调急刹 + 急刹同帧四角 L 准星飞入咬合 + 旁弹状态胶囊，打击感最强；',
      '  - transparent：去外框通透长卷，适合暗棚深底或实拍底床叠加。',
      'props：target 必填对象 { title, desc?, version?, kind?, date?, badge? }；title（默认“更新日志”）、subtitle、beforeItems（可选 1–36 条历史条目，不足自动补足长卷且紧邻停点优先显示真实条目）、afterItems（可选路线图条目）、reticleTag（默认“今日上线”）、avatarText（默认“V2”）、brakeAt（可选相对秒数）可选。',
      '默认 dur：4.5。节奏：短暂静置 → 高速上掠并自动施加纵向运动模糊 → 精准刹停清零模糊 → 目标行抬升（或四角准星同帧咬合）+ 稳态读秒。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 4.5,
      variant: 'changelog',
      props: {
        title: 'Changelog',
        subtitle: 'Studio Release',
        target: {
          version: 'v2.41',
          kind: 'Launch',
          title: '统一动效工作台上线',
          desc: '所有镜头参数、皮肤与节拍在一处实时微调。',
          date: 'Today',
          badge: 'NEW'
        }
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 4.6,
      variant: 'reticle-lock',
      props: {
        title: 'Studio',
        subtitle: 'Changelog',
        reticleTag: '今日正式上线',
        target: {
          version: 'v2.41',
          kind: 'Launch',
          title: '长卷急刹 × 准星锁定引擎',
          desc: '高速掠过拉满密度感，急刹同帧四角准星共振锁定。',
          date: 'Today'
        }
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var variant = ctx.variant;
      var isReticle = variant === 'reticle-lock';
      var isPortrait = ctx.ratio === '9:16';

      var title = optionalText(props.title, 'title', isReticle ? 'Studio' : 'Changelog');
      var subtitle = optionalText(props.subtitle, 'subtitle', isReticle ? 'Changelog' : '');
      var reticleTag = optionalText(props.reticleTag, 'reticleTag', '今日上线');
      var avatarText = optionalText(props.avatarText, 'avatarText', 'AI');
      var data = buildScrollEntries(props);

      // 计算虚拟单位（百分比 cqh）坐标，确保 16:9 与 9:16 精确居中停位且跨分辨率一致
      var gapCqh = isReticle ? (isPortrait ? 1.8 : 3.0) : (isPortrait ? 1.3 : 1.8);
      var rowHeights = [];
      var rowTops = [];
      var cursorY = 0;

      for (var i = 0; i < data.entries.length; i += 1) {
        var h;
        if (isReticle) {
          h = isPortrait ? 8.8 : 11.4;
        } else {
          // 72 / 94 / 116 三档错落行高映射为 cqh
          var tier = (i * 29) % 3;
          if (i === data.targetIndex) tier = 2;
          h = isPortrait ? (6.4 + tier * 1.4) : (7.2 + tier * 2.1);
        }
        rowHeights.push(h);
        rowTops.push(cursorY);
        cursorY += h + gapCqh;
      }

      // Per-instance inline SVG 方向性运动模糊滤镜（零全局 ID 冲突）
      var blurId = ctx.uid('blur');
      var defsSvg = document.createElementNS(SVG_NS, 'svg');
      defsSvg.setAttribute('class', 'kf-scroll-brake-defs');
      defsSvg.setAttribute('aria-hidden', 'true');
      defsSvg.setAttribute('data-layout-ignore', 'true');
      var defs = document.createElementNS(SVG_NS, 'defs');
      var filter = document.createElementNS(SVG_NS, 'filter');
      filter.setAttribute('id', blurId);
      filter.setAttribute('x', '-10%');
      filter.setAttribute('y', '-20%');
      filter.setAttribute('width', '120%');
      filter.setAttribute('height', '140%');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      var feBlur = document.createElementNS(SVG_NS, 'feGaussianBlur');
      feBlur.setAttribute('in', 'SourceGraphic');
      feBlur.setAttribute('stdDeviation', '0 0');
      filter.appendChild(feBlur);
      defs.appendChild(filter);
      defsSvg.appendChild(defs);
      ctx.root.appendChild(defsSvg);

      var frame = el('div', 'frame');
      var stage = el('div', 'stage');

      // 顶部固定页眉
      var header = el('div', 'header');
      header.appendChild(createBrandMark(el));
      header.appendChild(el('div', 'title', title));
      if (isReticle && subtitle) {
        header.appendChild(el('span', 'slash', '/'));
      }
      if (subtitle) {
        header.appendChild(el('div', 'sub', subtitle));
      }
      if (isReticle) {
        header.appendChild(el('div', 'avatar', avatarText));
      }
      stage.appendChild(header);

      // 列表视口 + 模糊层 + 滚动轨道
      var viewport = el('div', 'viewport');
      var blurLayer = el('div', 'blur-layer');
      var track = el('div', 'track');

      var rowEls = [];
      var targetRingEl = null;
      var targetBadgeEl = null;

      for (var r = 0; r < data.entries.length; r += 1) {
        var entry = data.entries[r];
        var cls = 'row';
        if (entry.isTarget) cls += ' row-target';
        if (entry.isPlanned) cls += ' row-planned';
        var row = el('div', cls);
        row.style.top = rowTops[r].toFixed(3) + 'cqh';
        row.style.height = rowHeights[r].toFixed(3) + 'cqh';

        if (entry.isTarget) {
          var ring = el('span', 'row-ring');
          ring.setAttribute('aria-hidden', 'true');
          row.appendChild(ring);
          targetRingEl = ring;
        }

        if (isReticle) {
          var iconCls = 'icon';
          if (entry.isTarget) iconCls += ' icon-target';
          else if (String(entry.kind || '').toLowerCase().indexOf('feat') !== -1) iconCls += ' icon-feature';
          row.appendChild(el('div', iconCls, glyphForKind(entry.kind, entry.isTarget)));
        } else {
          row.appendChild(el('div', 'ver', entry.version));
          row.appendChild(el('div', kindClassSuffix(entry.kind, entry.isTarget, entry.isPlanned), entry.kind));
        }

        var body = el('div', 'body');
        body.appendChild(el('div', 'item-title', entry.title));
        var showDesc = isReticle || entry.isTarget || rowHeights[r] >= (isPortrait ? 7.6 : 9.1);
        if (showDesc && entry.desc) {
          body.appendChild(el('div', 'item-desc', entry.desc));
        }
        row.appendChild(body);

        if (isReticle) {
          row.appendChild(el('div', 'ver', entry.version));
        } else if (entry.isTarget && entry.badge) {
          var badgeEl = el('div', 'badge', entry.badge);
          row.appendChild(badgeEl);
          targetBadgeEl = badgeEl;
        }

        row.appendChild(el('div', 'date', entry.date));
        track.appendChild(row);
        rowEls.push(row);
      }

      blurLayer.appendChild(track);
      viewport.appendChild(blurLayer);
      stage.appendChild(viewport);

      // reticle-lock 四角 L 形准星 + 旁弹标签
      var cornerEls = [];
      var tagEl = null;
      if (isReticle) {
        var reticleLayer = el('div', 'reticle');
        for (var c = 0; c < 4; c += 1) {
          var corner = el('div', 'corner');
          corner.appendChild(el('span', 'corner-h'));
          corner.appendChild(el('span', 'corner-v'));
          reticleLayer.appendChild(corner);
          cornerEls.push(corner);
        }
        tagEl = el('div', 'tag');
        tagEl.appendChild(el('span', 'tag-dot'));
        tagEl.appendChild(el('span', 'tag-text', reticleTag));
        reticleLayer.appendChild(tagEl);
        stage.appendChild(reticleLayer);
      }

      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        isReticle: isReticle,
        isPortrait: isPortrait,
        blurId: blurId,
        feBlur: feBlur,
        blurLayer: blurLayer,
        track: track,
        rowEls: rowEls,
        targetIndex: data.targetIndex,
        targetRowEl: rowEls[data.targetIndex],
        targetRingEl: targetRingEl,
        targetBadgeEl: targetBadgeEl,
        rowTops: rowTops,
        rowHeights: rowHeights,
        cornerEls: cornerEls,
        tagEl: tagEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var props = ctx.props;
      var brakeFrac = 0.425;
      if (props.brakeAt !== undefined && props.brakeAt !== null) {
        if (typeof props.brakeAt !== 'number' || !Number.isFinite(props.brakeAt) || props.brakeAt <= 0.4 || props.brakeAt >= dur - 0.5) {
          fail('props.brakeAt 必须是介于 0.4 与 dur - 0.5 之间的有限秒数');
        }
        brakeFrac = props.brakeAt / dur;
      }

      // 目标行中心停在舞台垂直正中偏下（52cqh 位置，避开顶部页眉）
      var stageH = 100;
      var targetCenterY = n.rowTops[n.targetIndex] + n.rowHeights[n.targetIndex] * 0.5;
      var restCenterY = stageH * 0.52;
      var startShift = n.isReticle ? (n.isPortrait ? 10.5 : 11.5) : (n.isPortrait ? 16.5 : 17.5);
      var endShift = restCenterY - targetCenterY;  // 最终 translateY（负值）

      // 折算为 150 帧参考节拍
      var TOTAL_F = 150;
      var brakeF = brakeFrac * TOTAL_F;
      var startF = n.isReticle ? Math.min(12, brakeF * 0.21) : Math.min(14, brakeF * 0.22);

      function scrollShiftAt(f) {
        if (!n.isReticle) {
          // 式 A：changelog-scroll-brake（cubic-bezier(.45, 0, .06, 1) 长尾指数急刹）
          if (f <= startF) return startShift;
          if (f >= brakeF) return endShift;
          var p = (f - startF) / Math.max(1, brakeF - startF);
          return lerp(startShift, endShift, BRAKE_EASE(p));
        }
        // 式 B：brake-reticle-lock（sin-in 加速冲刺 → cubic-out 猛减速超调 → quad-out 回弹）
        var decelF = brakeF - 9;
        var overshoot = n.isPortrait ? 2.1 : 2.6; // 超调量（cqh）
        var preBrakeShift = endShift + (startShift - endShift) * 0.14;
        if (f <= startF) return startShift;
        if (f <= decelF) {
          var p1 = (f - startF) / Math.max(1, decelF - startF);
          return lerp(startShift, preBrakeShift, easeInSine(p1));
        }
        if (f <= brakeF) {
          var p2 = (f - decelF) / Math.max(1, brakeF - decelF);
          return lerp(preBrakeShift, endShift - overshoot, easeOutCubic(p2));
        }
        var p3 = clamp01((f - brakeF) / 4.5);
        return lerp(endShift - overshoot, endShift, easeOutQuad(p3));
      }

      // 准星四角参数：锚点 (0/1, 0/1)、画外起飞偏移 (cqw, cqh)、翻转方向
      var colW = n.isPortrait ? 84 : 60;
      var colLeft = (100 - colW) * 0.5;
      var padX = n.isPortrait ? 1.5 : 0.9;
      var padY = n.isPortrait ? 0.95 : 1.05;
      var cornerSizeCqw = n.isPortrait ? 4.8 : 2.5;
      var cornerConfigs = [
        { ax: 0, ay: 0, fx: -34, fy: -28, sx: 1, sy: 1 },
        { ax: 1, ay: 0, fx: 34, fy: -28, sx: -1, sy: 1 },
        { ax: 0, ay: 1, fx: -34, fy: 28, sx: 1, sy: -1 },
        { ax: 1, ay: 1, fx: 34, fy: 28, sx: -1, sy: -1 }
      ];

      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var f = u * TOTAL_F;
        var shiftY = scrollShiftAt(f);

        // 帧间位移差分驱动纵向速度方向模糊（停稳后归零、清除 filter）
        var vCqh = Math.abs(scrollShiftAt(f + 0.5) - scrollShiftAt(Math.max(0, f - 0.5)));
        var blurCoeff = n.isReticle ? 2.4 : 3.2;
        var maxBlur = n.isReticle ? 22 : 20;
        var blurY = vCqh < 0.08 ? 0 : Math.min(maxBlur, (vCqh - 0.06) * blurCoeff);

        n.track.style.transform = 'translateY(' + shiftY.toFixed(3) + 'cqh)';
        if (blurY >= 0.18) {
          n.feBlur.setAttribute('stdDeviation', '0 ' + blurY.toFixed(2));
          n.blurLayer.style.filter = 'url(#' + n.blurId + ')';
        } else {
          n.feBlur.setAttribute('stdDeviation', '0 0');
          n.blurLayer.style.filter = '';
        }

        // 高亮与其余行退暗
        var lift;
        var dim;
        if (!n.isReticle) {
          var liftP = easeOutCubic(clamp01((f - (brakeF + 4)) / 14));
          lift = liftP;
          dim = liftP;
        } else {
          lift = clamp01((f - brakeF) / 6);
          dim = easeOutCubic(clamp01((f - (brakeF + 2)) / 12));
        }

        var targetScale = n.isReticle ? (1 + 0.018 * lift) : (1 + 0.03 * lift);
        n.targetRowEl.style.transform = 'scale(' + targetScale.toFixed(4) + ')';
        if (n.targetRingEl) {
          n.targetRingEl.style.opacity = lift.toFixed(3);
        }
        if (n.targetBadgeEl) {
          n.targetBadgeEl.style.opacity = lift.toFixed(3);
          n.targetBadgeEl.style.transform = 'translateX(' + ((1 - lift) * 0.65).toFixed(3) + 'cqw)';
        }

        var otherOp = (1 - 0.62 * dim).toFixed(3);
        for (var i = 0; i < n.rowEls.length; i += 1) {
          if (i === n.targetIndex) {
            n.rowEls[i].style.opacity = '1';
          } else {
            n.rowEls[i].style.opacity = otherOp;
          }
        }

        // 式 B：严格同帧（f === brakeF）起跳的四角 L 准星咬合 + 旁弹标签
        if (n.isReticle) {
          var lockRaw = clamp01((f - brakeF) / 9);
          var lockEased = easeOutBack(lockRaw, 2.4);
          var fly = 1 - lockEased;
          var showReticle = f >= brakeF;

          var rowTopNow = n.rowTops[n.targetIndex] + shiftY;
          var rowH = n.rowHeights[n.targetIndex];
          var bx = colLeft - padX;
          var bw = colW + padX * 2;
          var by = rowTopNow - padY;
          var bh = rowH + padY * 2;

          for (var c = 0; c < 4; c += 1) {
            var cfg = cornerConfigs[c];
            var cEl = n.cornerEls[c];
            if (!showReticle) {
              cEl.style.opacity = '0';
              cEl.style.left = '';
              cEl.style.top = '';
              cEl.style.transform = 'translate3d(0,0,0) scale(' + cfg.sx + ',' + cfg.sy + ')';
            } else {
              var cx = bx + cfg.ax * bw - (cfg.ax === 1 ? cornerSizeCqw : 0) + cfg.fx * fly;
              var cy = by + cfg.ay * bh - (cfg.ay === 1 ? (n.isPortrait ? 2.7 : 4.44) : 0) + cfg.fy * fly;
              cEl.style.left = cx.toFixed(3) + 'cqw';
              cEl.style.top = cy.toFixed(3) + 'cqh';
              cEl.style.opacity = clamp01(lockRaw * 3.2 + 0.25).toFixed(3);
              cEl.style.transform = 'scale(' + cfg.sx + ',' + cfg.sy + ')';
            }
          }

          if (n.tagEl) {
            var tagRaw = clamp01((f - (brakeF + 4)) / 8);
            if (f < brakeF + 4) {
              n.tagEl.style.opacity = '0';
              n.tagEl.style.left = '';
              n.tagEl.style.right = '';
              n.tagEl.style.top = '';
              n.tagEl.style.transform = 'scale(0.6)';
            } else {
              var tagPop = easeOutBack(tagRaw, 2.6);
              var tagOp = clamp01((f - (brakeF + 4)) / 3.5);
              if (n.isPortrait) {
                n.tagEl.style.right = (colLeft - 0.4).toFixed(2) + 'cqw';
                n.tagEl.style.left = '';
                n.tagEl.style.top = (by - 4.8).toFixed(3) + 'cqh';
              } else {
                n.tagEl.style.left = (bx + bw + 1.5).toFixed(3) + 'cqw';
                n.tagEl.style.right = '';
                n.tagEl.style.top = (by + bh * 0.5 - 2.3).toFixed(3) + 'cqh';
              }
              n.tagEl.style.opacity = tagOp.toFixed(3);
              n.tagEl.style.transform = 'scale(' + (0.6 + 0.4 * tagPop).toFixed(4) + ')';
            }
          }
        }
      }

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
