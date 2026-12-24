/*
  kf-card-stack：发牌叠压 → 扇面展开 → 主角卡抽出卡（fan / compact / transparent）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) ui-entrance/card-stack。
  核心机制：
  1. 两层运动解耦叠加：每张卡各自带阻尼弹簧（damping 13 / stiffness 150）从画外下方以 EASE.out 越落越快节奏弹入叠成一摞，
     飞行带交替 ±9° 倾角与速度耦合纵向模糊（停稳清零）；每张落座压低整摞（sin 包络下沉），呈现真实分量；
  2. 全员落位后 2% 蓄力收紧预备，随后由单一解析弹簧（damping 20 / stiffness 95）绕手腕支点（transform-origin: 50% 130%）一次性展开成对称扇面，
     相机同步从 1.06 拉远至 0.88 收纳全幅扇面，地面接触影随扇面宽度平滑扩张；
  3. 结尾主角卡沿自身轴线过冲抽出 + 单强调色描边 + 单次斜向扫光，主标题逐词/逐段升起、副句跟进，全程单时钟无状态确定性驱动。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF card-stack] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var COVER_KINDS = ['gantt', 'bars', 'line', 'rings', 'hero', 'table', 'calendar', 'kanban', 'metric'];
  var AUTO_KINDS = ['gantt', 'bars', 'line', 'rings', 'table', 'calendar', 'kanban', 'metric'];

  function fail(msg) {
    throw new Error('[KF card-stack] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutQuad(t) {
    var x = clamp01(t);
    return 1 - (1 - x) * (1 - x);
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp01(t);
    return 1 - inv * inv * inv;
  }

  function smoothstep(t) {
    var x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  function easeOutBack(t, s) {
    var x = clamp01(t) - 1;
    return 1 + (s + 1) * x * x * x + s * x * x;
  }

  function seededRand(n) {
    var x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  // 解析二阶阻尼弹簧（纯闭式公式，时间以秒计，对齐 30fps 物理参数）
  function springAtSec(elapsedSec, damping, stiffness, mass) {
    if (elapsedSec <= 0) return 0;
    var w0 = Math.sqrt(stiffness / mass);
    var zeta = damping / (2 * Math.sqrt(stiffness * mass));
    var val;
    if (zeta < 0.9999) {
      var sq = Math.sqrt(1 - zeta * zeta);
      var wd = w0 * sq;
      val = 1 - Math.exp(-zeta * w0 * elapsedSec) * (Math.cos(wd * elapsedSec) + (zeta / sq) * Math.sin(wd * elapsedSec));
    } else {
      val = 1 - Math.exp(-w0 * elapsedSec) * (1 + w0 * elapsedSec);
    }
    return Math.abs(1 - val) < 1e-4 && elapsedSec > 1.2 ? 1 : val;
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

  function optionalBool(value, field, fallback) {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'boolean') fail('props.' + field + ' 必须是布尔值');
    return value;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  // 把英文按词、中文按短句/标点或 2–4 字节奏段拆分为逐段升起单元
  function splitTitleSegments(text) {
    var trimmed = text.trim();
    if (!trimmed) return [];
    if (/\s+/.test(trimmed)) {
      return trimmed.split(/\s+/).filter(Boolean);
    }
    // 中文无空格时按标点先分，过长片段再按 3–4 字切分以保留逐词升起层次
    var parts = trimmed.split(/([，。、：；！？·—])/).filter(Boolean);
    var merged = [];
    for (var i = 0; i < parts.length; i += 1) {
      var cur = parts[i];
      if (/^[，。、：；！？·—]$/.test(cur) && merged.length > 0) {
        merged[merged.length - 1] += cur;
      } else {
        merged.push(cur);
      }
    }
    var out = [];
    for (var j = 0; j < merged.length; j += 1) {
      var seg = merged[j];
      if (seg.length <= 5) {
        out.push(seg);
      } else {
        var step = seg.length <= 8 ? Math.ceil(seg.length / 2) : 4;
        for (var k = 0; k < seg.length; k += step) {
          out.push(seg.slice(k, k + step));
        }
      }
    }
    return out;
  }

  function normalizeItems(raw, rawFeaturedIndex) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 9) {
      fail('props.items 必填，且必须包含 3–9 张卡片（建议 5 / 7 / 9 奇数张以获得对称中心主角）');
    }

    var explicitFlagIdx = -1;
    var list = raw.map(function (it, idx) {
      if (typeof it === 'string') {
        return {
          title: requiredText(it, 'items[' + idx + ']'),
          meta: 'CARD · ' + pad2(idx + 1),
          footer: '',
          badge: '',
          kind: '',
          imageSrc: '',
          featured: false
        };
      }
      if (!it || typeof it !== 'object') {
        fail('props.items[' + idx + '] 必须是对象或非空字符串');
      }
      var kind = optionalText(it.kind, 'items[' + idx + '].kind', '');
      if (kind && COVER_KINDS.indexOf(kind) === -1) {
        fail('props.items[' + idx + '].kind 只支持 ' + COVER_KINDS.join(' / '));
      }
      var featured = Boolean(it.featured);
      if (featured && explicitFlagIdx === -1) explicitFlagIdx = idx;
      return {
        title: requiredText(it.title, 'items[' + idx + '].title'),
        meta: optionalText(it.meta, 'items[' + idx + '].meta', 'CARD · ' + pad2(idx + 1)),
        footer: optionalText(it.footer, 'items[' + idx + '].footer', ''),
        badge: optionalText(it.badge, 'items[' + idx + '].badge', ''),
        kind: kind,
        imageSrc: optionalText(it.imageSrc, 'items[' + idx + '].imageSrc', ''),
        media: it.media !== undefined ? it.media : optionalText(it.imageSrc, 'items[' + idx + '].imageSrc', ''),
        featured: featured
      };
    });

    var featuredIndex = Math.floor((list.length - 1) / 2);
    if (rawFeaturedIndex !== undefined && rawFeaturedIndex !== null) {
      if (typeof rawFeaturedIndex !== 'number' || !Number.isInteger(rawFeaturedIndex) || rawFeaturedIndex < 0 || rawFeaturedIndex >= list.length) {
        fail('props.featuredIndex 必须是 0 到 ' + (list.length - 1) + ' 之间的整数');
      }
      featuredIndex = rawFeaturedIndex;
    } else if (explicitFlagIdx >= 0) {
      featuredIndex = explicitFlagIdx;
    }

    for (var i = 0; i < list.length; i += 1) {
      list[i].isFeatured = i === featuredIndex;
      if (!list[i].kind) {
        list[i].kind = i === featuredIndex ? 'hero' : AUTO_KINDS[i % AUTO_KINDS.length];
      }
    }

    return { items: list, featuredIndex: featuredIndex };
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  function buildProceduralCover(ctx, item, idx) {
    var kind = item.kind;
    var W = 296;
    var H = 256;

    if (kind === 'table') {
      var wrap = ctx.el('div', 'mini-table');
      for (var r = 0; r < 6; r += 1) {
        var row = ctx.el('div', 'mini-trow');
        var dot = ctx.el('span', 'mini-tdot');
        if (r === 1) dot.setAttribute('data-on', '1');
        var bar = ctx.el('span', 'mini-tbar');
        if (r === 0) bar.setAttribute('data-strong', '1');
        bar.style.width = (28 + Math.round(seededRand(idx * 3 + r) * 30)) + '%';
        var pill = ctx.el('span', 'mini-tpill');
        if (r === 1) pill.setAttribute('data-on', '1');
        row.appendChild(dot);
        row.appendChild(bar);
        row.appendChild(pill);
        wrap.appendChild(row);
      }
      return wrap;
    }

    if (kind === 'calendar') {
      var cal = ctx.el('div', 'mini-cal');
      for (var c = 0; c < 35; c += 1) {
        var cell = ctx.el('div', 'mini-cell');
        if (c === 17) cell.setAttribute('data-hl', '1');
        else if (seededRand(idx * 13 + c) > 0.66) cell.setAttribute('data-lit', '1');
        cal.appendChild(cell);
      }
      return cal;
    }

    if (kind === 'kanban') {
      var kb = ctx.el('div', 'mini-kanban');
      var counts = [4, 3, 2];
      for (var col = 0; col < 3; col += 1) {
        var kcol = ctx.el('div', 'mini-kcol');
        kcol.appendChild(ctx.el('div', 'mini-khead'));
        for (var kr = 0; kr < counts[col]; kr += 1) {
          var kcard = ctx.el('div', 'mini-kcard');
          if (col === 1 && kr === 0) kcard.setAttribute('data-hl', '1');
          var kline = ctx.el('div', 'mini-kline');
          kline.style.width = (42 + Math.round(seededRand(idx + col * 5 + kr) * 38)) + '%';
          kcard.appendChild(kline);
          kcol.appendChild(kcard);
        }
        kb.appendChild(kcol);
      }
      return kb;
    }

    var svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      preserveAspectRatio: 'xMidYMid slice',
      'aria-hidden': 'true'
    });
    svg.setAttribute('class', 'kf-card-stack-cover-svg');

    var accent = 'var(--kf-color-accent)';
    var onAccent = 'var(--kf-color-on-accent)';
    var ink = 'var(--kf-color-text)';
    var surface = 'var(--kf-color-surface)';

    if (kind === 'gantt') {
      for (var gr = 0; gr < 6; gr += 1) {
        var gx = 24 + seededRand(idx * 9 + gr) * 108;
        var gw = 64 + seededRand(idx * 5 + gr) * 108;
        var gFill = gr === 2 ? accent : ink;
        var gOp = gr === 2 ? '0.92' : gr === 4 ? '0.32' : '0.16';
        svg.appendChild(svgEl('rect', {
          x: gx.toFixed(1),
          y: (34 + gr * 32).toFixed(1),
          width: gw.toFixed(1),
          height: 18,
          rx: 9,
          fill: gFill,
          'fill-opacity': gOp
        }));
      }
      svg.appendChild(svgEl('line', {
        x1: 168,
        x2: 168,
        y1: 20,
        y2: 236,
        stroke: accent,
        'stroke-width': 2.2,
        'stroke-dasharray': '4 5'
      }));
      return svg;
    }

    if (kind === 'bars') {
      for (var bk = 0; bk < 7; bk += 1) {
        var bh = 48 + seededRand(idx * 11 + bk) * 132;
        svg.appendChild(svgEl('rect', {
          x: 28 + bk * 36,
          y: (216 - bh).toFixed(1),
          width: 22,
          height: bh.toFixed(1),
          rx: 5,
          fill: bk === 5 ? accent : ink,
          'fill-opacity': bk === 5 ? '0.96' : '0.16'
        }));
      }
      svg.appendChild(svgEl('line', {
        x1: 20,
        x2: 276,
        y1: 216.5,
        y2: 216.5,
        stroke: ink,
        'stroke-opacity': '0.14'
      }));
      return svg;
    }

    if (kind === 'line') {
      var pts = [];
      for (var lk = 0; lk < 9; lk += 1) {
        pts.push([24 + lk * 31, 192 - lk * 14 - seededRand(idx * 7 + lk) * 38]);
      }
      var d = pts.map(function (pt, pi) {
        return (pi ? 'L' : 'M') + pt[0].toFixed(1) + ',' + pt[1].toFixed(1);
      }).join(' ');
      svg.appendChild(svgEl('path', {
        d: d + ' L272,232 L24,232 Z',
        fill: accent,
        'fill-opacity': '0.16'
      }));
      svg.appendChild(svgEl('path', {
        d: d,
        fill: 'none',
        stroke: accent,
        'stroke-width': 4,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round'
      }));
      var lastPt = pts[pts.length - 1];
      svg.appendChild(svgEl('circle', {
        cx: lastPt[0].toFixed(1),
        cy: lastPt[1].toFixed(1),
        r: 7.5,
        fill: surface,
        stroke: accent,
        'stroke-width': 4
      }));
      var lTxt = svgEl('text', {
        x: 24,
        y: 54,
        fill: ink,
        'font-family': 'var(--kf-font-num)',
        'font-size': 42,
        'font-weight': 900,
        'letter-spacing': '-0.02em'
      });
      lTxt.textContent = item.badge || '+38%';
      svg.appendChild(lTxt);
      return svg;
    }

    if (kind === 'rings') {
      var vals = [0.82, 0.64, 0.46];
      for (var rk = 0; rk < vals.length; rk += 1) {
        var rr = 84 - rk * 22;
        var circ = 2 * Math.PI * rr;
        var g = svgEl('g', { transform: 'rotate(-90 148 128)' });
        g.appendChild(svgEl('circle', {
          cx: 148,
          cy: 128,
          r: rr,
          fill: 'none',
          stroke: ink,
          'stroke-opacity': '0.1',
          'stroke-width': 13
        }));
        g.appendChild(svgEl('circle', {
          cx: 148,
          cy: 128,
          r: rr,
          fill: 'none',
          stroke: rk === 0 ? accent : ink,
          'stroke-opacity': rk === 0 ? '0.96' : rk === 1 ? '0.45' : '0.24',
          'stroke-width': 13,
          'stroke-linecap': 'round',
          'stroke-dasharray': (circ * vals[rk]).toFixed(1) + ' ' + circ.toFixed(1)
        }));
        svg.appendChild(g);
      }
      return svg;
    }

    if (kind === 'hero') {
      for (var hk = 0; hk < 5; hk += 1) {
        svg.appendChild(svgEl('circle', {
          cx: 248,
          cy: 42,
          r: 58 + hk * 44,
          fill: 'none',
          stroke: onAccent,
          'stroke-opacity': (0.24 - hk * 0.038).toFixed(3),
          'stroke-width': 2
        }));
      }
      // 极简几何取景角标（纯矢量，零外部资源）
      var mark = svgEl('g', { transform: 'translate(24 128)' });
      mark.appendChild(svgEl('rect', {
        x: 0,
        y: 0,
        width: 58,
        height: 58,
        rx: 14,
        fill: onAccent,
        'fill-opacity': '0.16',
        stroke: onAccent,
        'stroke-opacity': '0.52',
        'stroke-width': 2
      }));
      mark.appendChild(svgEl('path', {
        d: 'M16 20 H34 L22 38 H42',
        fill: 'none',
        stroke: onAccent,
        'stroke-width': 4.5,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }));
      svg.appendChild(mark);

      var hTxt = svgEl('text', {
        x: 24,
        y: 230,
        fill: onAccent,
        'fill-opacity': '0.94',
        'font-family': 'var(--kf-font-sans)',
        'font-size': 28,
        'font-weight': 900,
        'letter-spacing': '-0.02em'
      });
      hTxt.textContent = item.badge || 'FEATURED';
      svg.appendChild(hTxt);
      return svg;
    }

    // metric（默认）
    var mNum = svgEl('text', {
      x: 24,
      y: 94,
      fill: ink,
      'font-family': 'var(--kf-font-num)',
      'font-size': 66,
      'font-weight': 900,
      'letter-spacing': '-0.02em'
    });
    mNum.textContent = item.badge || '3.2×';
    svg.appendChild(mNum);

    svg.appendChild(svgEl('rect', {
      x: 24,
      y: 114,
      width: 96,
      height: 28,
      rx: 14,
      fill: accent,
      'fill-opacity': '0.18'
    }));
    var mSub = svgEl('text', {
      x: 38,
      y: 133,
      fill: accent,
      'font-family': 'var(--kf-font-mono)',
      'font-size': 15,
      'font-weight': 700
    });
    mSub.textContent = '+42.6%';
    svg.appendChild(mSub);

    var spark = [];
    for (var sk = 0; sk < 12; sk += 1) {
      spark.push((sk ? 'L' : 'M') + (24 + sk * 22.5).toFixed(1) + ',' + (228 - sk * 4.2 - seededRand(idx + sk + 40) * 24).toFixed(1));
    }
    svg.appendChild(svgEl('path', {
      d: spark.join(' '),
      fill: 'none',
      stroke: accent,
      'stroke-width': 4,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    }));
    return svg;
  }

  KF.define('card-stack', {
    variants: ['fan', 'compact', 'transparent'],
    defaults: { dur: 5.0, variant: 'fan' },
    mediaPolicy: 'optional',
    capabilities: ['video-sync'],
    mediaSlots: ['items[].media', 'items[].imageSrc'],
    doc: [
      '适用：“我们有一整套模板 / 方案 / 案例 / 工具库”的产品建立镜头或开篇蓄势镜头；3–9 张卡（推荐 5 / 7 / 9 奇数张）先从底部越落越快弹簧叠成有分量的一摞，再绕手腕支点一次性展成对称扇面，最后主角卡沿自身轴线抽出并升起主副标题，约 5.0s。',
      '不适用：只有 1–2 个要点（改用 comparison-split / rack-focus-pair）、需要展示每张卡的长段正文（改用 bento-grid / num-list）或纯因果正反面数据揭晓（改用 card-flip-reveal）。',
      '何时选哪个变体：',
      '  - fan：默认全舞台电影版（推荐 5–9 张，配 cutaway-full-broll / pip-canvas）；',
      '  - compact：紧凑扇面版（推荐 3–7 张，张角和卡幅收敛，适配分屏或 pip-corner）；',
      '  - transparent：通透无底床版（叠在模糊视频/压暗截图墙底床上零遮挡）。',
      'props：{ eyebrow?, showCounter?: boolean, title?, subtitle?, featuredIndex?: number, extract?: boolean, fanAt?: number, items: [{ title（必填）, meta?, footer?, badge?, kind?: "gantt"|"bars"|"line"|"rings"|"hero"|"table"|"calendar"|"kanban"|"metric", imageSrc?, featured?: boolean }] }。',
      '默认 dur：5.0s，建议片段时长 ≥ 4.6s 以完整走完「叠牌 → 展扇 → 抽主角读标题」三拍节奏。'
    ].join('\n'),
    demo: {
      at: 0,
      dur: 5.0,
      variant: 'fan',
      props: {
        eyebrow: 'STUDIO · SHOT RECIPES',
        showCounter: true,
        title: '一整套成片模板，开箱即用',
        subtitle: '9 套高复用镜头配方，逐帧确定性渲染',
        items: [
          { title: '节拍卡点轨', meta: 'EDIT · 6 TRACKS', footer: '3.2s · 30 fps', kind: 'gantt' },
          { title: '柱图生长对比', meta: 'DATA · 7 BARS', footer: '3.0s · 30 fps', kind: 'bars' },
          { title: '趋势拐点折线', meta: 'CHART · LIVE', footer: '3.4s · 30 fps', kind: 'line', badge: '+38%' },
          { title: '多环占比仪表', meta: 'DATA · 3 RINGS', footer: '3.0s · 30 fps', kind: 'rings' },
          { title: '全自动发布片', meta: 'TEMPLATE · 主推首选', footer: '5.0s · 30 fps', kind: 'hero', badge: '主推模板', featured: true },
          { title: '渲染任务队列', meta: 'QUEUE · 6 JOBS', footer: '4.2s · 30 fps', kind: 'table' },
          { title: '分镜网格矩阵', meta: 'BOARD · 35 FRAMES', footer: '3.6s · 30 fps', kind: 'calendar' },
          { title: '三幕脚本看板', meta: 'PLAN · 3 ACTS', footer: '3.8s · 30 fps', kind: 'kanban' },
          { title: '核心指标飙升', meta: 'DATA · KPI', footer: '2.8s · 30 fps', kind: 'metric', badge: '3.2×' }
        ]
      }
    },
    demoAlt: {
      at: 0,
      dur: 4.6,
      variant: 'compact',
      props: {
        eyebrow: 'WORKFLOW · 5 CORE SKILLS',
        showCounter: true,
        title: '五个核心技能，一次收齐',
        subtitle: '从粗剪、分镜、动效到混音全链路覆盖',
        items: [
          { title: '智能声学粗剪', meta: '01 · ROUGH CUT', footer: '自动去口误', kind: 'gantt' },
          { title: '修辞意图分镜', meta: '02 · DIRECTOR', footer: '4 轨并行选卡', kind: 'kanban' },
          { title: '全自动出片引擎', meta: '03 · CORE', footer: '单核稳跑', kind: 'hero', badge: 'CORE', featured: true },
          { title: '网页长图实拍', meta: '04 · CAMERA', footer: '2× 无损推拉', kind: 'calendar' },
          { title: '母带响度混音', meta: '05 · AUDIO', footer: '-14 LUFS', kind: 'metric', badge: '10×' }
        ]
      }
    },

    build: function (ctx) {
      var p = ctx.props || {};
      var isPortrait = ctx.ratio === '9:16';
      var isCompact = ctx.variant === 'compact';

      var eyebrow = optionalText(p.eyebrow, 'eyebrow', '');
      var title = optionalText(p.title, 'title', '');
      var subtitle = optionalText(p.subtitle, 'subtitle', '');
      var parsed = normalizeItems(p.items, p.featuredIndex);
      var items = parsed.items;
      var featuredIndex = parsed.featuredIndex;
      var showCounter = optionalBool(p.showCounter, 'showCounter', Boolean(eyebrow || items.length >= 5));
      var extract = optionalBool(p.extract, 'extract', true);

      var frame = ctx.el('div', 'frame');
      frame.appendChild(ctx.el('div', 'ambient'));
      frame.appendChild(ctx.el('div', 'floor'));

      // 预置唯一 SVG 纵向速度模糊滤镜（飞行中生效，停稳清零）
      var svgDefs = svgEl('svg', { 'aria-hidden': 'true' });
      svgDefs.setAttribute('class', 'kf-card-stack-svgdefs');
      var defs = svgEl('defs');
      svgDefs.appendChild(defs);
      frame.appendChild(svgDefs);

      // 顶栏（眉题 + 计数器）
      var eyebrowEl = null;
      var counterEl = null;
      if (eyebrow || showCounter) {
        var topbar = ctx.el('div', 'topbar');
        if (eyebrow) {
          eyebrowEl = ctx.el('div', 'eyebrow');
          eyebrowEl.appendChild(ctx.el('span', 'eyebrow-mark'));
          var ebText = document.createElement('span');
          ebText.textContent = eyebrow;
          eyebrowEl.appendChild(ebText);
          topbar.appendChild(eyebrowEl);
        } else {
          topbar.appendChild(document.createElement('span'));
        }
        if (showCounter) {
          counterEl = ctx.el('div', 'counter', '00 / ' + pad2(items.length));
          topbar.appendChild(counterEl);
        }
        frame.appendChild(topbar);
      }

      // 主副标题
      var wordEls = [];
      var subtitleEl = null;
      var hasHeader = Boolean(title || subtitle);
      if (hasHeader) {
        var header = ctx.el('div', 'header');
        if (title) {
          var titleEl = ctx.el('div', 'title');
          var segs = splitTitleSegments(title);
          for (var w = 0; w < segs.length; w += 1) {
            var mask = ctx.el('span', 'title-mask');
            var word = ctx.el('span', 'title-word', segs[w]);
            mask.appendChild(word);
            titleEl.appendChild(mask);
            wordEls.push(word);
          }
          header.appendChild(titleEl);
        }
        if (subtitle) {
          subtitleEl = ctx.el('div', 'subtitle', subtitle);
          header.appendChild(subtitleEl);
        }
        frame.appendChild(header);
      }

      // 相机 + 地面影 + 3D 卡片栈
      var camera = ctx.el('div', 'camera');
      camera.setAttribute('data-has-header', hasHeader ? '1' : '0');

      var shadowEl = ctx.el('div', 'shadow');
      camera.appendChild(shadowEl);

      var deck = ctx.el('div', 'deck');

      var cardNodes = items.map(function (item, idx) {
        var blurId = ctx.uid('vb-' + idx);
        var filterNode = svgEl('filter', {
          id: blurId,
          x: '-10%',
          y: '-30%',
          width: '120%',
          height: '160%'
        });
        var feBlur = svgEl('feGaussianBlur', { stdDeviation: '0 0' });
        filterNode.appendChild(feBlur);
        defs.appendChild(filterNode);

        var card = ctx.el('div', 'card');
        card.style.zIndex = String(idx + 1);
        if (item.isFeatured) card.setAttribute('data-featured', '1');

        var surface = ctx.el('div', 'surface');

        var cover = ctx.el('div', 'cover');
        var hasCoverMedia = Boolean(KF.normalizeMediaInput && KF.normalizeMediaInput(item.media));
        if (item.isFeatured && !hasCoverMedia && item.kind === 'hero') {
          cover.setAttribute('data-hero', '1');
        } else {
          cover.setAttribute('data-tint', String(idx % 3));
        }

        var coverHandle = KF.mountMedia(cover, item.media, {
          className: 'kf-card-stack-cover-img',
          fit: 'cover',
          alt: item.title,
          loop: true,
          fallback: function (container) {
            var proc = buildProceduralCover(ctx, item, idx);
            container.appendChild(proc);
            return proc;
          }
        });
        surface.appendChild(cover);

        var body = ctx.el('div', 'body');
        var topBlock = document.createElement('div');
        topBlock.appendChild(ctx.el('div', 'meta', item.meta));
        topBlock.appendChild(ctx.el('div', 'ctitle', item.title));
        body.appendChild(topBlock);

        var foot = ctx.el('div', 'foot');
        var dots = ctx.el('div', 'dots');
        for (var dk = 0; dk < 3; dk += 1) {
          var dot = ctx.el('span', 'dot');
          dot.setAttribute('data-tone', String((dk + idx) % 3));
          dots.appendChild(dot);
        }
        foot.appendChild(dots);
        var flabel = item.footer || ((2.0 + seededRand(idx) * 3.2).toFixed(1) + 's · 30 fps');
        foot.appendChild(ctx.el('span', 'flabel', flabel));
        body.appendChild(foot);
        surface.appendChild(body);

        var ringEl = null;
        var sheenEl = null;
        if (item.isFeatured) {
          ringEl = ctx.el('div', 'ring');
          sheenEl = ctx.el('div', 'sheen');
          surface.appendChild(ringEl);
          surface.appendChild(sheenEl);
        }

        card.appendChild(surface);
        deck.appendChild(card);

        // 确定性成摞微错位（±3.2° / ±0.6cqw），像随手码齐的一摞，展开时理顺
        var jitR = (seededRand(idx * 3 + 1) - 0.5) * 6.4;
        var jitX = (seededRand(idx * 5 + 2) - 0.5) * (isPortrait ? 2.0 : 1.15);

        return {
          idx: idx,
          item: item,
          card: card,
          surface: surface,
          blurId: blurId,
          feBlur: feBlur,
          ringEl: ringEl,
          sheenEl: sheenEl,
          mediaHandle: coverHandle,
          jitR: jitR,
          jitX: jitX
        };
      });

      camera.appendChild(deck);
      frame.appendChild(camera);
      ctx.root.appendChild(frame);

      return {
        isPortrait: isPortrait,
        isCompact: isCompact,
        items: items,
        featuredIndex: featuredIndex,
        extract: extract,
        eyebrowEl: eyebrowEl,
        counterEl: counterEl,
        wordEls: wordEls,
        subtitleEl: subtitleEl,
        camera: camera,
        shadowEl: shadowEl,
        cards: cardNodes,
        rawFanAt: p.fanAt
      };
    },

    animate: function (ctx, tl, at, rawDur) {
      var n = ctx.nodes;
      var dur = Math.max(1.2, rawDur);
      var N = n.items.length;
      var TOTAL_F = 150;

      // 展开起跳帧（默认 68f / 150f，与上游 100% 对齐；支持 props.fanAt 精准卡口播）
      var fanF = 68;
      if (n.rawFanAt !== undefined && n.rawFanAt !== null) {
        if (typeof n.rawFanAt !== 'number' || !Number.isFinite(n.rawFanAt) || n.rawFanAt <= dur * 0.24 || n.rawFanAt >= dur * 0.74) {
          fail('props.fanAt 必须是介于 dur*0.24 与 dur*0.74 之间的有限秒数');
        }
        fanF = (n.rawFanAt / dur) * TOTAL_F;
      }

      // 错峰发牌起跳帧：末张至少在 fanF - 26f 起跳，避免“还在飞就开始展扇”
      var dealSpanF = Math.max(18, Math.min(40, fanF - 28));
      var starts = [];
      for (var s = 0; s < N; s += 1) {
        var frac = N === 1 ? 0 : s / (N - 1);
        starts.push(2 + easeOutQuad(frac) * dealSpanF);
      }

      var preStartF = fanF - 6;
      var camPullStartF = fanF - 4;
      var liftStartF = Math.min(114, fanF + 34);
      var titleStartF = Math.min(120, liftStartF + 4);
      var subStartF = Math.min(126, liftStartF + 14);
      var holdStartF = Math.min(132, liftStartF + 20);

      // 几何参数：根据卡数 N 与 16:9 / 9:16 比例自适应，确保最外卡始终在安全区内
      var halfSpan = Math.max(1, (N - 1) / 2);
      var perRot = n.isPortrait
        ? Math.min(9.5, 22 / halfSpan)
        : Math.min(11, 26 / halfSpan);
      var perTx = n.isPortrait
        ? Math.min(15.5, 26 / halfSpan)
        : Math.min(13.8, 28.75 / halfSpan);
      if (n.isCompact) {
        perRot *= 0.88;
        perTx *= 0.84;
      }

      var DROP_CQH = n.isPortrait ? 54 : 76;
      var DIP_CQH = n.isPortrait ? 0.34 : 0.46;
      var LIFT_CQH = n.isPortrait ? 5.2 : 6.6;
      var CAM_FAN = n.isPortrait ? 0.86 : (n.isCompact ? 0.90 : 0.88);
      var SHADOW_STACK_W = n.isPortrait ? 32 : 14;
      var SHADOW_FAN_W = n.isPortrait ? 76 : (n.isCompact ? 38 : 44);

      function cardInAt(f, idx) {
        var df = f - starts[idx];
        if (df <= 0) return 0;
        return springAtSec(df / 30, 13, 150, 1);
      }

      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var f = u * TOTAL_F;

        // 1. 眉题与实时落座计数器
        if (n.eyebrowEl) {
          n.eyebrowEl.style.opacity = easeOutCubic(clamp01(f / 12)).toFixed(3);
        }
        if (n.counterEl) {
          var landed = 0;
          for (var lc = 0; lc < N; lc += 1) {
            if (f >= starts[lc] + 6) landed += 1;
          }
          n.counterEl.textContent = pad2(landed) + ' / ' + pad2(N);
          n.counterEl.style.opacity = easeOutCubic(clamp01((f - 4) / 12)).toFixed(3);
        }

        // 2. 重量下压（每张落座约起跳后 6f 压低整摞，9f sin 包络回弹）
        var dip = 0;
        for (var di = 0; di < N; di += 1) {
          var dipP = clamp01((f - starts[di] - 6) / 9);
          if (dipP > 0 && dipP < 1) {
            dip += Math.sin(dipP * Math.PI) * DIP_CQH;
          }
        }

        // 3. 展扇前 2% 蓄力收紧 + 唯一扇面展开弹簧（damping 20 / stiffness 95）
        var sqP = clamp01((f - preStartF) / 10);
        var squeeze = 1 - 0.02 * Math.sin(sqP * Math.PI);
        var fan = f < fanF ? 0 : springAtSec((f - fanF) / 30, 20, 95, 1);

        // 4. 相机：成摞 1→1.06 推近 → 展扇拉远至 CAM_FAN → 末段极缓呼吸 ×1.017
        var camPush = lerp(1, 1.06, smoothstep(clamp01(f / Math.max(1, camPullStartF))));
        var camBase = lerp(camPush, CAM_FAN, smoothstep(clamp01((f - camPullStartF) / 42)));
        var camHold = lerp(1, 1.017, smoothstep(clamp01((f - holdStartF) / Math.max(1, TOTAL_F - holdStartF))));
        var cam = camBase * camHold;
        n.camera.style.transform = 'scale(' + cam.toFixed(5) + ')';

        // 5. 地面接触影：随 fan 变宽，随 dip 下移
        var sw = lerp(SHADOW_STACK_W, SHADOW_FAN_W, Math.max(0, fan));
        n.shadowEl.style.width = sw.toFixed(2) + 'cqw';
        n.shadowEl.style.marginLeft = (-sw * 0.5).toFixed(2) + 'cqw';
        n.shadowEl.style.transform = 'translateY(' + dip.toFixed(3) + 'cqh)';
        n.shadowEl.style.opacity = easeOutCubic(clamp01((f - 6) / 20)).toFixed(3);

        // 6. 结尾主角卡抽出 + 单强调色描边 + 单次扫光
        var lift = n.extract ? easeOutBack(clamp01((f - liftStartF) / 18), 1.55) : 0;
        var ring = n.extract ? easeOutCubic(clamp01((f - (liftStartF + 2)) / 12)) : 0;
        var sheen = n.extract ? smoothstep(clamp01((f - (liftStartF + 6)) / 22)) : 0;

        // 7. 逐卡合成两层运动
        for (var i = 0; i < N; i += 1) {
          var cn = n.cards[i];
          if (f < starts[i]) {
            cn.card.style.opacity = '0';
            cn.card.style.transform = 'translate3d(0cqw, ' + DROP_CQH.toFixed(2) + 'cqh, ' + (i * 2) + 'px)';
            cn.feBlur.setAttribute('stdDeviation', '0 0');
            cn.surface.style.filter = '';
            if (cn.ringEl) cn.ringEl.style.opacity = '0';
            if (cn.sheenEl) {
              cn.sheenEl.style.opacity = '0';
              cn.sheenEl.style.background = '';
            }
            continue;
          }

          var p = cardInAt(f, i);
          var y = (1 - p) * DROP_CQH;
          var vy = ((1 - cardInAt(f + 0.5, i)) - (1 - cardInAt(Math.max(0, f - 0.5), i))) * DROP_CQH;
          // 速度耦合纵向模糊：只在高速弹入帧启用，落座后严格归零
          var blurY = Math.min(9.5, Math.abs(vy) * 1.65);

          var k = i - (N - 1) / 2;
          var tilt = (i % 2 ? 1 : -1) * 9 * (y / DROP_CQH);
          var rot = lerp(cn.jitR + tilt, k * perRot, fan);
          var tx = lerp(cn.jitX, k * perTx, fan);
          var tz = i * 2;
          var isFeat = cn.item.isFeatured;
          var ly = isFeat ? -LIFT_CQH * lift : 0;

          cn.card.style.opacity = '1';
          // 沿自身轴线抽出（居中卡 rot=0 等价于纯竖向抽出，偏心主角卡也能顺着牌面方向滑出）
          var tf =
            'translate3d(' +
            tx.toFixed(3) +
            'cqw, ' +
            (y + dip).toFixed(3) +
            'cqh, ' +
            tz +
            'px) rotate(' +
            rot.toFixed(3) +
            'deg) translateY(' +
            ly.toFixed(3) +
            'cqh) scale(' +
            squeeze.toFixed(4) +
            ')';
          cn.card.style.transform = tf;

          if (blurY > 0.35) {
            cn.feBlur.setAttribute('stdDeviation', '0 ' + blurY.toFixed(2));
            cn.surface.style.filter = 'url(#' + cn.blurId + ')';
          } else {
            cn.feBlur.setAttribute('stdDeviation', '0 0');
            cn.surface.style.filter = '';
          }

          if (cn.mediaHandle && cn.mediaHandle.isVideo) {
            cn.mediaHandle.sync(clock.u * dur);
          }

          if (isFeat) {
            if (cn.ringEl) {
              cn.ringEl.style.opacity = (ring * 0.94).toFixed(3);
            }
            if (cn.sheenEl) {
              if (sheen > 0.01 && sheen < 0.99) {
                var pos = lerp(-24, 124, sheen);
                var bandOp = Math.sin(sheen * Math.PI) * 0.56;
                cn.sheenEl.style.opacity = bandOp.toFixed(3);
                cn.sheenEl.style.background =
                  'linear-gradient(112deg, transparent ' +
                  (pos - 16).toFixed(1) +
                  '%, color-mix(in srgb, var(--kf-color-on-accent) 88%, transparent) ' +
                  pos.toFixed(1) +
                  '%, transparent ' +
                  (pos + 16).toFixed(1) +
                  '%)';
              } else {
                cn.sheenEl.style.opacity = '0';
                cn.sheenEl.style.background = '';
              }
            }
          }
        }

        // 8. 标题逐段升起 + 副句柔和落位
        for (var wi = 0; wi < n.wordEls.length; wi += 1) {
          var wp = easeOutCubic(clamp01((f - (titleStartF + wi * 3)) / 16));
          n.wordEls[wi].style.opacity = wp.toFixed(3);
          n.wordEls[wi].style.transform = 'translateY(' + lerp(110, 0, wp).toFixed(2) + '%)';
        }
        if (n.subtitleEl) {
          var sp = easeOutCubic(clamp01((f - subStartF) / 14));
          var sm = easeOutCubic(clamp01((f - subStartF) / 18));
          n.subtitleEl.style.opacity = sp.toFixed(3);
          n.subtitleEl.style.transform = 'translateY(' + lerp(1.5, 0, sm).toFixed(3) + 'cqh)';
        }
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
