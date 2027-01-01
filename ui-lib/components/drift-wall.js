/*
  kf-drift-wall：3D 倾斜多列交替漂移卡片墙（spotlight / focus-front / ambient）。
  净室自研（Clean-room MIT）：
  1. 默认无图即可构成高质感纯文字/工具卡片墙，同时支持混入 1–3 张（或更多）真实图片（items[].media / imageSrc）；
  2. 通过闭合余弦变速积分 + 列相位反推（Phase-Locking），确保指定高亮的卡片在 focusAt / cues 时刻精准漂入视觉黄金区并减速锁位，
     随后沿 Z 轴凌空抬升 + 彩色还原 + 单强调色精描边与四角对焦括号亮起，其余卡片退暗退饱和；
  3. 全程单时钟无状态确定性驱动，无 rAF / 随机数 / CSS 动画，任意拖动与倒拖 100% 精确一致。
*/
(function (window) {
  'use strict';

  var KF = window.KF;
  if (!KF || typeof KF.define !== 'function') {
    throw new Error('[KF drift-wall] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF drift-wall] ' + msg);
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

  function smoothstep(t) {
    var x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  // 解析阻尼弹簧（轻微过冲后稳稳咬合，无状态确定性）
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

  function resolveTileAspect(tile) {
    if (tile.explicitAspect !== null) return tile.explicitAspect;
    if (tile.detectedAspect !== null) return tile.detectedAspect;
    var el = tile.mediaHandle && tile.mediaHandle.el;
    if (el) {
      var nw = el.naturalWidth || el.videoWidth || 0;
      var nh = el.naturalHeight || el.videoHeight || 0;
      if (nw > 0 && nh > 0) {
        tile.detectedAspect = Math.max(0.42, Math.min(2.6, nw / nh));
        return tile.detectedAspect;
      }
    }
    return null;
  }

  function wrapCentered(val, period) {
    var half = period * 0.5;
    var m = ((val + half) % period + period) % period;
    return m - half;
  }

  function normalizeItems(raw) {
    if (!Array.isArray(raw) || raw.length < 3 || raw.length > 24) {
      fail('props.items 必填，且必须包含 3–24 项卡片（字符串或对象）');
    }

    return raw.map(function (entry, idx) {
      if (typeof entry === 'string') {
        var trimmed = entry.trim();
        if (!trimmed) fail('props.items[' + idx + '] 必须是非空字符串');
        return {
          index: idx,
          title: trimmed,
          tag: 'ITEM ' + pad2(idx + 1),
          sub: '',
          metric: '',
          badge: '',
          media: '',
          hasMedia: false,
          fit: 'cover',
          highlight: false
        };
      }
      if (!entry || typeof entry !== 'object') {
        fail('props.items[' + idx + '] 必须是字符串或对象');
      }

      var mediaRaw = entry.media !== undefined
        ? entry.media
        : (entry.imageSrc !== undefined ? entry.imageSrc : (entry.src !== undefined ? entry.src : (entry.imgSrc !== undefined ? entry.imgSrc : '')));
      var normalizedMedia = KF.normalizeMediaInput ? KF.normalizeMediaInput(mediaRaw) : null;
      var hasMedia = Boolean(normalizedMedia && normalizedMedia.src);

      var title = optionalText(entry.title, 'items[' + idx + '].title', '');
      if (!title && !hasMedia) {
        fail('props.items[' + idx + '] 在未提供 media/imageSrc 时必须填写非空 title');
      }

      var tag = optionalText(entry.tag, 'items[' + idx + '].tag', '');
      var sub = optionalText(entry.sub, 'items[' + idx + '].sub', '');
      var metric = optionalText(entry.metric, 'items[' + idx + '].metric', '');
      var badge = optionalText(entry.badge, 'items[' + idx + '].badge', '');
      var fit = entry.fit === 'contain' ? 'contain' : 'cover';
      var aspect = parseAspect(entry.aspect, 'items[' + idx + '].aspect');
      var highlight = Boolean(entry.highlight || entry.featured);

      return {
        index: idx,
        title: title,
        tag: tag || (hasMedia ? '' : 'TOOL ' + pad2(idx + 1)),
        sub: sub,
        metric: metric,
        badge: badge,
        media: mediaRaw,
        hasMedia: hasMedia,
        fit: fit,
        aspect: aspect,
        highlight: highlight
      };
    });
  }

  function resolveFocusList(props, items, variant) {
    if (variant === 'ambient') return [];

    var count = items.length;
    if (props.focusIndices !== undefined) {
      if (!Array.isArray(props.focusIndices) || props.focusIndices.length < 1 || props.focusIndices.length > 3) {
        fail('props.focusIndices 必须是 1–3 个有效索引的数组');
      }
      var seen = {};
      return props.focusIndices.map(function (v, idx) {
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= count) {
          fail('props.focusIndices[' + idx + '] 必须是 0..' + (count - 1) + ' 的整数');
        }
        if (seen[v]) {
          fail('props.focusIndices 不允许包含重复索引：' + v);
        }
        seen[v] = true;
        return v;
      });
    }

    if (props.focusIndex !== undefined && props.focusIndex !== null) {
      if (typeof props.focusIndex !== 'number' || !Number.isInteger(props.focusIndex) || props.focusIndex < 0 || props.focusIndex >= count) {
        fail('props.focusIndex 必须是 0..' + (count - 1) + ' 的整数');
      }
      return [props.focusIndex];
    }

    var flagged = [];
    for (var i = 0; i < count; i += 1) {
      if (items[i].highlight) flagged.push(i);
    }
    if (flagged.length > 0) {
      return flagged.slice(0, 3);
    }

    // 若未显式指定，有图则默认优先高亮第一张图片卡；全纯文字卡则高亮正中间项
    for (var j = 0; j < count; j += 1) {
      if (items[j].hasMedia) return [j];
    }
    return [Math.floor(count * 0.5)];
  }

  // 把 1–3 个焦点分配到最靠近画面中央且互不重叠的列
  function pickHeroColumns(numCols, focusCount) {
    var mid = Math.floor(numCols / 2);
    if (focusCount <= 0) return [];
    if (focusCount === 1) return [mid];
    if (focusCount === 2) {
      if (numCols >= 5) return [mid - 1, mid + 1];
      if (numCols === 4) return [1, 2];
      return [0, 2];
    }
    if (numCols >= 5) return [mid - 1, mid, mid + 1];
    if (numCols === 4) return [0, 1, 2];
    return [0, 1, 2];
  }

  // 为每列构建卡片序列：焦点卡与图片卡优先独占黄金位，避免同一张图在屏幕内到处克隆穿帮
  function buildColumnGrid(items, numCols, rowsPerCol, focusList) {
    var heroCols = pickHeroColumns(numCols, focusList.length);
    var heroRow = Math.floor(rowsPerCol * 0.5);

    var focusSet = {};
    for (var f = 0; f < focusList.length; f += 1) {
      focusSet[focusList[f]] = true;
    }

    // 额外带图但非焦点的卡片（最多再安排到空闲的居中列，每张图尽量只出现 1 次）
    var extraMediaIndices = [];
    var fillerIndices = [];
    for (var i = 0; i < items.length; i += 1) {
      if (focusSet[i]) continue;
      if (items[i].hasMedia) {
        extraMediaIndices.push(i);
      } else {
        fillerIndices.push(i);
      }
    }
    // 兜底：若用户传入的全都是图片卡/焦点卡，没有无图背景卡，则允许所有卡参与背景补位
    if (fillerIndices.length === 0) {
      for (var k = 0; k < items.length; k += 1) {
        fillerIndices.push(k);
      }
    }

    // 预分配每列的固定格子：grid[col][row] = { item, heroOrder }
    var grid = [];
    var cursor = 0;
    for (var c = 0; c < numCols; c += 1) {
      var colSlots = [];
      for (var r = 0; r < rowsPerCol; r += 1) {
        var idx = fillerIndices[(cursor + c * 2) % fillerIndices.length];
        cursor += 1;
        colSlots.push({ item: items[idx], heroOrder: -1 });
      }
      grid.push(colSlots);
    }

    // 放入焦点卡（每个焦点精确占据自己目标列的 heroRow）
    var heroCoords = [];
    for (var h = 0; h < focusList.length; h += 1) {
      var hc = heroCols[h];
      grid[hc][heroRow] = { item: items[focusList[h]], heroOrder: h };
      heroCoords.push({ col: hc, row: heroRow, focusOrder: h, itemIndex: focusList[h] });
    }

    // 把其余带图卡片放到靠近中央的其它列，尽量不和焦点撞行，营造真实图片混排的卡片墙感
    var colOrder = [];
    var mid = Math.floor(numCols / 2);
    for (var offset = 0; offset < numCols; offset += 1) {
      var left = mid - offset;
      var right = mid + offset;
      if (offset === 0) {
        colOrder.push(mid);
      } else {
        if (left >= 0) colOrder.push(left);
        if (right < numCols) colOrder.push(right);
      }
    }

    var occupiedCol = {};
    for (var hcIdx = 0; hcIdx < heroCols.length; hcIdx += 1) {
      occupiedCol[heroCols[hcIdx]] = true;
    }

    var extraSlotCursor = 0;
    for (var m = 0; m < extraMediaIndices.length; m += 1) {
      var mediaItem = items[extraMediaIndices[m]];
      var placed = false;
      for (var co = 0; co < colOrder.length; co += 1) {
        var candCol = colOrder[co];
        if (!occupiedCol[candCol]) {
          var candRow = (heroRow + (m % 2 === 0 ? 1 : rowsPerCol - 1)) % rowsPerCol;
          grid[candCol][candRow] = { item: mediaItem, heroOrder: -1 };
          occupiedCol[candCol] = true;
          placed = true;
          break;
        }
      }
      if (!placed) {
        var fallbackCol = colOrder[extraSlotCursor % colOrder.length];
        var fallbackRow = (heroRow + 2 + extraSlotCursor) % rowsPerCol;
        if (grid[fallbackCol][fallbackRow].heroOrder === -1) {
          grid[fallbackCol][fallbackRow] = { item: mediaItem, heroOrder: -1 };
        }
        extraSlotCursor += 1;
      }
    }

    return { grid: grid, heroCoords: heroCoords };
  }

  // 分段闭合余弦速度积分：每段 [t0, t1] 从 v0 余弦平滑过渡到 v1，保证 C1 连续、O(K) 无状态确定性
  function buildSpeedTimeline(dur, focusTimes, isAmbient) {
    if (isAmbient || focusTimes.length === 0) {
      return [{ t0: 0, t1: dur, v0: 1, v1: 1 }];
    }
    var vMin = 0.035;
    var segs = [];
    var prevT = 0;
    var prevV = 1;

    for (var i = 0; i < focusTimes.length; i += 1) {
      var tf = focusTimes[i];
      var nextTf = i + 1 < focusTimes.length ? focusTimes[i + 1] : dur;
      var brakeSpan = Math.min(0.46, Math.max(0.14, (tf - prevT) * 0.65));
      var brakeStart = Math.max(prevT, tf - brakeSpan);

      if (brakeStart > prevT) {
        segs.push({ t0: prevT, t1: brakeStart, v0: prevV, v1: 1 });
        prevV = 1;
      }
      if (tf > brakeStart) {
        segs.push({ t0: brakeStart, t1: tf, v0: prevV, v1: vMin });
      }

      if (i + 1 < focusTimes.length) {
        var gap = nextTf - tf;
        var holdEnd = tf + Math.min(gap * 0.42, 0.72);
        var accelEnd = Math.min(nextTf - 0.16, holdEnd + Math.min(gap * 0.28, 0.34));
        if (holdEnd > tf) {
          segs.push({ t0: tf, t1: holdEnd, v0: vMin, v1: vMin });
        }
        if (accelEnd > holdEnd) {
          segs.push({ t0: holdEnd, t1: accelEnd, v0: vMin, v1: 1 });
          prevT = accelEnd;
          prevV = 1;
        } else {
          prevT = holdEnd;
          prevV = vMin;
        }
      } else {
        if (dur > tf) {
          segs.push({ t0: tf, t1: dur, v0: vMin, v1: vMin });
        }
        prevT = dur;
        prevV = vMin;
      }
    }

    return segs;
  }

  function evalIntegral(segs, s) {
    if (s <= 0) return 0;
    var total = 0;
    for (var i = 0; i < segs.length; i += 1) {
      var seg = segs[i];
      if (s <= seg.t0) break;
      var end = s < seg.t1 ? s : seg.t1;
      var span = seg.t1 - seg.t0;
      if (span <= 0) continue;
      var u = (end - seg.t0) / span;
      var avg = 0.5 * (seg.v0 + seg.v1);
      var diff = 0.5 * (seg.v0 - seg.v1);
      total += span * (avg * u + diff * (Math.sin(Math.PI * u) / Math.PI));
      if (s <= seg.t1) break;
    }
    return total;
  }

  KF.define('drift-wall', {
    variants: ['spotlight', 'focus-front', 'ambient'],
    defaults: { dur: 4.4, variant: 'spotlight' },
    mediaPolicy: 'optional',
    mediaSlots: ['items[].media'],

    doc: [
      '适用：展示多工具生态、案例矩阵、模块卡片墙，并在漂移中精准锁定抬升指定卡片（默认无图即可呈现高质感纯文字/工具卡片墙，同时支持混入 1–3 张真实图片并指定高亮某张图，模拟“在图片墙中选中指定卡片”），约 4.4s。',
      '不适用：少于 3 项的简单对比（改用 comparison-split 或 media-grid-hero）；多路真实录屏视频同屏实时播放（改用 media-live-bento）；全片不宜高频堆叠，建议单期 1–2 次。',
      '何时选哪个变体：',
      '  - spotlight（默认）：保持 3D 倾斜漂移视角，到拍点平滑缓刹并将指定卡片沿 Z 轴凌空抬升、彩色还原、亮起单强调色描边与四角对焦括号，其余卡片退暗；',
      '  - focus-front：锁定瞬间整面墙同步轻微拉近并回正倾角、相机横向对准选中列，适合被选中卡片含截图细节需观众近距看清的场景；',
      '  - ambient：持续舒缓交错漂移氛围墙（无单卡打断），适合作为工具/案例总览铺底或搭配前景大标题。',
      'props：items 必填 3–24 项（字符串或对象 { title?, tag?, sub?, metric?, media?（或 imageSrc/src，可选外置图）, aspect?（可选原图宽高比，如 16:9 / 9:16 / 1.5）, badge?, highlight? }，无图时 title 必填）；focusIndex（指定高亮索引 0..N-1）或 focusIndices（1–3 项按序接力高亮）可选；focusAt（单焦点秒数）或 cues（多焦点严格升序相对秒数数组）可选；autoAspect（布尔，默认 true：高亮弹出图片卡时自动按原图宽高比平滑展开，零裁切）；columns（3–6，横屏默认 5 / 竖屏默认 3）、tilt（-28..28，默认 14）、turn（-28..28，默认 -12）、roll（-15..15，默认 -2）、speed（0.2..2.5，默认 1）、direction（"up"|"down"）、lift（0.3..1.8，默认 1）、dim（0.12..0.85，默认 0.36）、grayscale（布尔，默认 true）、selectedBadge（默认 "SELECTED"）、kicker / headline / note 可选。',
      '默认 dur：4.4。节奏：3D 墙体多列交替漂移建立空间感 → 锁定拍点缓刹并反推相位使目标卡精准居中 → 目标卡沿 Z 轴过冲抬升亮框聚焦 → 稳态停留（或接力切换下 1 张）。'
    ].join('\n'),

    demo: {
      at: 0.12,
      dur: 4.4,
      variant: 'spotlight',
      props: {
        kicker: 'AI WORKFLOW MATRIX',
        headline: '从一墙工具里，只锁定真正核心的一张',
        focusIndex: 4,
        selectedBadge: 'CORE PICK',
        note: '支持纯文字卡片墙与 1–3 张外置图片混排，指定索引即可精准居中抬升',
        items: [
          { tag: 'SCRIPT', title: '选题拆解', sub: '受众痛点与黄金前 3 秒钩子', metric: '01' },
          { tag: 'VOICE', title: '人声精修', sub: '气口保留与响度统一 -14 LUFS', metric: '02' },
          { tag: 'ROUGH', title: '语义粗剪', sub: '口癖复读剔除与声学接缝护栏', metric: '03' },
          { tag: 'BOARD', title: '视觉分镜', sub: '构图配方 R0–R6 与一主一辅', metric: '04' },
          { tag: 'ENGINE', title: 'HyperFrames', sub: '单时钟确定性时间轴与离线渲染', metric: 'MIT' },
          { tag: 'MEDIA', title: '实证截图', sub: '焦点放大与随图手绘圈选', metric: '06' },
          { tag: 'TYPE', title: '字阶排印', sub: '四级编辑字阶与单强调色克制', metric: '07' },
          { tag: 'MOTION', title: '3D 动效库', sub: '零构建组件契约与双主题令牌', metric: '08' },
          { tag: 'REVIEW', title: '三层门禁', sub: '音频听审、分镜确认与互动预览', metric: '09' },
          { tag: 'EXPORT', title: '混合导出', sub: '零掉帧 H.264 1080p 成片交付', metric: '10' }
        ]
      }
    },

    demoAlt: {
      at: 0.12,
      dur: 4.8,
      variant: 'focus-front',
      props: {
        kicker: 'MULTI-SELECT',
        headline: '依次点名两张关键卡片',
        focusIndices: [1, 5],
        cues: [1.2, 3.0],
        selectedBadge: 'LOCKED',
        items: [
          { tag: 'MODEL', title: 'Claude Opus', sub: '长文深度架构与复杂重构' },
          { tag: 'MODEL', title: 'Gemini Pro', sub: '多模态视觉理解与超长上下文', metric: 'PICK 01' },
          { tag: 'IDE', title: 'Cursor', sub: '行内补全与多文件协同编辑' },
          { tag: 'CLI', title: 'FFmpeg', sub: '音视频无损裁剪与混音母带' },
          { tag: 'AUDIO', title: 'Whisper', sub: '字级时间戳与口播对齐' },
          { tag: 'RENDER', title: 'Chromium', sub: '确定性逐帧截图与零锯齿矢量', metric: 'PICK 02' },
          { tag: 'STYLE', title: 'Matte Charcoal', sub: '阳极炭黑底床与陶土暖橙强调' },
          { tag: 'QA', title: 'Slot Gallery', sub: '横竖屏槽位防重叠目检矩阵' }
        ]
      }
    },

    build: function (ctx) {
      var p = ctx.props || {};
      var el = ctx.el;
      var isPortrait = ctx.ratio === '9:16';
      var variant = ctx.variant;

      var items = normalizeItems(p.items);
      var focusList = resolveFocusList(p, items, variant);

      var defaultCols = isPortrait ? 3 : 5;
      var rawCols = optionalNumber(p.columns, 'columns', defaultCols, 3, 6);
      var numCols = isPortrait ? Math.min(3, Math.round(rawCols)) : Math.round(rawCols);
      var rowsPerCol = isPortrait ? 9 : 7;

      var tilt = optionalNumber(p.tilt, 'tilt', isPortrait ? 11 : 14, -28, 28);
      var turn = optionalNumber(p.turn, 'turn', isPortrait ? -8 : -12, -28, 28);
      var roll = optionalNumber(p.roll, 'roll', isPortrait ? -1.5 : -2, -15, 15);
      var speed = optionalNumber(p.speed, 'speed', 1, 0.2, 2.5);
      var direction = optionalText(p.direction, 'direction', 'up');
      if (direction !== 'up' && direction !== 'down') {
        fail('props.direction 仅支持 "up" | "down"');
      }
      var lift = optionalNumber(p.lift, 'lift', 1, 0.3, 1.8);
      var dim = optionalNumber(p.dim, 'dim', 0.36, 0.12, 0.85);
      var grayscale = optionalBool(p.grayscale, 'grayscale', true);
      var autoAspect = optionalBool(p.autoAspect, 'autoAspect', true);
      var selectedBadge = optionalText(p.selectedBadge, 'selectedBadge', 'SELECTED');
      var kicker = optionalText(p.kicker, 'kicker', '');
      var headline = optionalText(p.headline, 'headline', '');
      var note = optionalText(p.note, 'note', '');

      // 校验可选 focusAt / cues（注意：ctx.dur 在 build 时不一定传，此处在 animate 内也做完整界限校验）
      var focusAtRaw = p.focusAt !== undefined && p.focusAt !== null
        ? optionalNumber(p.focusAt, 'focusAt', 0, 0.05, 600)
        : null;
      var cuesRaw = null;
      if (p.cues !== undefined) {
        if (focusList.length === 0) {
          fail('ambient 变体不使用 props.cues');
        }
        if (!Array.isArray(p.cues) || p.cues.length !== focusList.length) {
          fail('props.cues 长度必须等于高亮卡片数量（' + focusList.length + '）');
        }
        cuesRaw = p.cues.map(function (v, idx) {
          if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
            fail('props.cues[' + idx + '] 必须是大于等于 0 的有限秒数');
          }
          if (idx > 0 && v <= p.cues[idx - 1]) {
            fail('props.cues 必须严格升序');
          }
          return v;
        });
      }

      // 16:9 与 9:16 独立几何参数（全 cqw 单位，绝不整体压扁）
      var tileW = isPortrait ? 35.5 : (numCols >= 6 ? 17.6 : (numCols === 3 ? 28.5 : (numCols === 4 ? 23.8 : 20.6)));
      var tileH = isPortrait ? 25.5 : (numCols >= 6 ? 12.2 : (numCols === 3 ? 18.8 : (numCols === 4 ? 15.6 : 13.8)));
      var gapX = isPortrait ? 2.8 : 1.7;
      var gapY = isPortrait ? 2.8 : 1.7;
      var pitchX = tileW + gapX;
      var pitchY = tileH + gapY;
      var cycleH = rowsPerCol * pitchY;
      var perspCqw = isPortrait ? 135 : 92;

      var layout = buildColumnGrid(items, numCols, rowsPerCol, focusList);
      var grid = layout.grid;
      var heroCoords = layout.heroCoords;

      var frame = el('div', 'frame');
      var viewport = el('div', 'viewport');
      viewport.style.perspective = perspCqw.toFixed(2) + 'cqw';

      var plane = el('div', 'plane');

      // 确定性列速差与方向
      var colSpeedPattern = [0.84, 1.12, 0.94, 1.18, 0.88, 1.05];
      var primaryDir = direction === 'up' ? -1 : 1;
      var colOffsetCenter = (numCols - 1) * 0.5;

      var columnsData = [];
      var allTiles = [];

      for (var c = 0; c < numCols; c += 1) {
        var colX = (c - colOffsetCenter) * pitchX;
        var colEl = el('div', 'col');
        colEl.style.transform = 'translate3d(' + colX.toFixed(3) + 'cqw, 0, 0)';

        var dir = c % 2 === 0 ? primaryDir : -primaryDir;
        var speedMul = colSpeedPattern[c % colSpeedPattern.length];
        var basePhase = ((c * 0.37) % 1) * cycleH - cycleH * 0.5;

        var colTiles = [];
        for (var r = 0; r < rowsPerCol; r += 1) {
          var cell = grid[c][r];
          var item = cell.item;
          var heroOrder = cell.heroOrder;

          var tileEl = el('div', 'tile');
          if (item.hasMedia) {
            tileEl.classList.add('kf-drift-wall-tile-has-media');
          }
          tileEl.style.width = tileW.toFixed(3) + 'cqw';
          tileEl.style.height = tileH.toFixed(3) + 'cqw';
          tileEl.style.left = (-tileW * 0.5).toFixed(3) + 'cqw';
          tileEl.style.top = (-tileH * 0.5).toFixed(3) + 'cqw';

          var shadowEl = el('div', 'tile-shadow');
          tileEl.appendChild(shadowEl);

          var cardEl = el('div', 'card');

          var mediaHandle = null;
          if (item.hasMedia) {
            var mediaLayer = el('div', 'media-layer');
            mediaHandle = KF.mountMedia(mediaLayer, item.media, {
              className: 'kf-drift-wall-media-el',
              fit: item.fit,
              alt: item.title || item.tag,
              loop: true
            });
            cardEl.appendChild(mediaLayer);
            if (item.title || item.sub) {
              cardEl.appendChild(el('div', 'media-scrim'));
            }
          }

          var bodyEl = el('div', 'body');
          var topEl = el('div', 'top');
          var tagBase = null;
          var tagHot = null;
          if (item.tag) {
            var tagWrap = el('div', 'tag-wrap');

            tagBase = el('span', 'tag-base');
            tagBase.appendChild(el('span', 'dot'));
            tagBase.appendChild(el('span', 'tag-text', item.tag));

            tagHot = el('span', 'tag-hot');
            tagHot.setAttribute('aria-hidden', 'true');
            tagHot.appendChild(el('span', 'dot'));
            tagHot.appendChild(el('span', 'tag-text', item.tag));

            tagWrap.appendChild(tagBase);
            tagWrap.appendChild(tagHot);
            topEl.appendChild(tagWrap);
          }

          if (item.metric && !item.hasMedia) {
            topEl.appendChild(el('span', 'metric', item.metric));
          }
          bodyEl.appendChild(topEl);

          var titleBase = null;
          var titleHot = null;
          if (item.title || item.sub) {
            var mainEl = el('div', 'main');
            if (item.title) {
              var titleWrap = el('div', 'title-wrap');
              titleBase = el('div', 'title-base', item.title);
              titleHot = el('div', 'title-hot', item.title);
              titleHot.setAttribute('aria-hidden', 'true');
              titleWrap.appendChild(titleBase);
              titleWrap.appendChild(titleHot);
              mainEl.appendChild(titleWrap);
            }
            if (item.sub) {
              mainEl.appendChild(el('div', 'sub', item.sub));
            }
            bodyEl.appendChild(mainEl);
          }

          var railFill = null;
          if (!item.hasMedia) {
            var footEl = el('div', 'foot');
            var railEl = el('div', 'rail');
            railFill = el('div', 'rail-fill');
            railEl.appendChild(railFill);
            footEl.appendChild(railEl);
            bodyEl.appendChild(footEl);
          }

          cardEl.appendChild(bodyEl);

          var tintEl = el('div', 'tint');
          cardEl.appendChild(tintEl);

          var glowEl = el('div', 'glow');
          cardEl.appendChild(glowEl);

          tileEl.appendChild(cardEl);

          var reticleEl = null;
          var badgeEl = null;
          if (heroOrder >= 0) {
            reticleEl = el('div', 'reticle');
            ['tl', 'tr', 'bl', 'br'].forEach(function (pos) {
              var corner = el('span', 'corner');
              corner.classList.add('kf-drift-wall-corner-' + pos);
              reticleEl.appendChild(corner);
            });
            tileEl.appendChild(reticleEl);

            var badgeLabel = item.badge || selectedBadge;
            if (badgeLabel) {
              badgeEl = el('div', 'badge', badgeLabel);
              tileEl.appendChild(badgeEl);
            }
          }

          colEl.appendChild(tileEl);

          var tileRec = {
            col: c,
            row: r,
            colX: colX,
            heroOrder: heroOrder,
            hasMedia: item.hasMedia,
            explicitAspect: item.aspect,
            detectedAspect: null,
            tileEl: tileEl,
            cardEl: cardEl,
            shadowEl: shadowEl,
            tagBase: tagBase,
            tagHot: tagHot,
            titleBase: titleBase,
            titleHot: titleHot,
            railFill: railFill,
            tintEl: tintEl,
            glowEl: glowEl,
            reticleEl: reticleEl,
            badgeEl: badgeEl,
            mediaHandle: mediaHandle
          };
          colTiles.push(tileRec);
          allTiles.push(tileRec);
        }

        plane.appendChild(colEl);
        columnsData.push({
          col: c,
          colX: colX,
          dir: dir,
          speedMul: speedMul,
          basePhase: basePhase,
          tiles: colTiles
        });
      }

      viewport.appendChild(plane);
      frame.appendChild(viewport);

      // 四周景深渐隐雾层
      var vignette = el('div', 'vignette');
      vignette.appendChild(el('div', 'fade-top'));
      vignette.appendChild(el('div', 'fade-bottom'));
      vignette.appendChild(el('div', 'fade-left'));
      vignette.appendChild(el('div', 'fade-right'));
      frame.appendChild(vignette);

      // 可选标题/结语叠层（全空则不插入多余层）
      var headerEl = null;
      var noteBarEl = null;
      if (kicker || headline || note) {
        var hud = el('div', 'hud');
        if (kicker || headline) {
          headerEl = el('div', 'header');
          if (kicker) headerEl.appendChild(el('div', 'kicker', kicker));
          if (headline) headerEl.appendChild(el('h2', 'headline', headline));
          hud.appendChild(headerEl);
        } else {
          hud.appendChild(el('div', 'spacer'));
        }
        if (note) {
          noteBarEl = el('div', 'note-bar');
          noteBarEl.appendChild(el('span', 'note-dot'));
          noteBarEl.appendChild(el('p', 'note', note));
          hud.appendChild(noteBarEl);
        }
        frame.appendChild(hud);
      }

      ctx.root.appendChild(frame);

      return {
        isPortrait: isPortrait,
        variant: variant,
        frame: frame,
        plane: plane,
        headerEl: headerEl,
        noteBarEl: noteBarEl,
        hasHeader: Boolean(headerEl),
        hasNote: Boolean(noteBarEl),
        columnsData: columnsData,
        allTiles: allTiles,
        heroCoords: heroCoords,
        tileW: tileW,
        tileH: tileH,
        pitchY: pitchY,
        cycleH: cycleH,
        tilt: tilt,
        turn: turn,
        roll: roll,
        speed: speed,
        lift: lift,
        dim: dim,
        grayscale: grayscale,
        autoAspect: autoAspect,
        focusAtRaw: focusAtRaw,
        cuesRaw: cuesRaw
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var isAmbient = n.variant === 'ambient';
      var isFocusFront = n.variant === 'focus-front';
      var heroCount = n.heroCoords.length;

      // 1. 解析并校验聚焦拍点时间表
      var focusTimes = [];
      if (!isAmbient && heroCount > 0) {
        if (n.cuesRaw) {
          for (var ci = 0; ci < n.cuesRaw.length; ci += 1) {
            if (n.cuesRaw[ci] > dur) {
              fail('props.cues[' + ci + '] 超出组件时长 dur (' + dur + ')');
            }
          }
          focusTimes = n.cuesRaw.slice();
        } else if (heroCount === 1) {
          var singleAt = n.focusAtRaw !== null ? n.focusAtRaw : dur * 0.34;
          if (singleAt >= dur) {
            fail('props.focusAt (' + singleAt + ') 必须小于组件时长 dur (' + dur + ')');
          }
          focusTimes = [singleAt];
        } else {
          var lead = Math.min(dur * 0.24, 1.05);
          var tail = Math.min(dur * 0.18, 0.85);
          var usable = Math.max(0.4, dur - lead - tail);
          for (var fi = 0; fi < heroCount; fi += 1) {
            focusTimes.push(lead + (fi / heroCount) * usable);
          }
        }
      }

      // 2. 构建闭合余弦速度积分时间轴
      var speedSegs = buildSpeedTimeline(dur, focusTimes, isAmbient);
      var baseSpeedCqw = (n.isPortrait ? 18.5 : 11.2) * n.speed;

      // 3. 列相位反推（Phase-Locking）：含焦点卡的列，保证焦点卡在各自锁定时点精准停在黄金视觉中心
      var targetY = n.hasHeader && !n.hasNote
        ? (n.isPortrait ? 4.5 : 2.6)
        : (n.hasNote && !n.hasHeader ? (n.isPortrait ? -4.5 : -2.6) : 0);

      var colPhases = n.columnsData.map(function (col) {
        return col.basePhase;
      });
      for (var h = 0; h < heroCount; h += 1) {
        var hc = n.heroCoords[h];
        var colInfo = n.columnsData[hc.col];
        var lockIntegral = evalIntegral(speedSegs, focusTimes[h]);
        colPhases[hc.col] =
          targetY -
          hc.row * n.pitchY -
          colInfo.dir * colInfo.speedMul * baseSpeedCqw * lockIntegral;
      }

      var enterDur = Math.min(0.42, dur * 0.16);
      var liftDur = Math.min(0.46, Math.max(0.22, dur * 0.12));
      var releaseDur = Math.min(0.32, Math.max(0.16, dur * 0.08));
      var liftCqw = (n.isPortrait ? 13.5 : 8.8) * n.lift;
      var baseDepthCqw = n.isPortrait ? -10 : -7.5;
      var maxFocusW = n.isPortrait ? (isFocusFront ? 76 : 68) : (isFocusFront ? 48 : 42);
      var maxFocusH = n.isPortrait ? (isFocusFront ? 92 : 82) : (isFocusFront ? 38 : 34);

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var normT = clamp01(s / Math.max(0.001, dur));

        // 容器柔和入场
        var enterP = easeOutCubic(clamp01(s / Math.max(0.08, enterDur)));
        n.frame.style.opacity = enterP.toFixed(3);

        // 计算每个焦点卡的权重 w_h ∈ [0, 1] 与整体聚焦权重 totalFocus
        var heroWeights = [];
        var totalFocus = 0;
        var focusCamX = 0;

        for (var h = 0; h < heroCount; h += 1) {
          var tStart = focusTimes[h];
          var riseU = (s - (tStart - 0.08)) / Math.max(0.12, liftDur);
          var w = riseU <= 0 ? 0 : spring01(riseU);
          if (h + 1 < heroCount) {
            var nextStart = focusTimes[h + 1];
            var dropStart = Math.max(tStart + liftDur * 0.7, nextStart - releaseDur - 0.06);
            if (s > dropStart) {
              var dropP = smoothstep((s - dropStart) / Math.max(0.1, releaseDur));
              w *= (1 - dropP);
            }
          }
          var wClamped = clamp01(w);
          heroWeights.push({ spring: w, smooth: wClamped });
          if (wClamped > totalFocus) totalFocus = wClamped;
          focusCamX += n.columnsData[n.heroCoords[h].col].colX * wClamped;
        }

        // 3D 墙体姿态：确定性正弦呼吸微摇 + focus-front 变体下的拉近回正居中
        var swayX = Math.sin(normT * Math.PI * 2) * 1.4;
        var swayY = Math.cos(normT * Math.PI * 1.5) * 1.8;
        var frontP = isFocusFront ? smoothstep(totalFocus) : 0;

        var curTilt = lerp(n.tilt + swayX, n.tilt * 0.24, frontP);
        var curTurn = lerp(n.turn + swayY, n.turn * 0.22, frontP);
        var curRoll = lerp(n.roll, n.roll * 0.2, frontP);
        var enterPush = (1 - enterP) * 9;
        var curZ = isFocusFront
          ? lerp(baseDepthCqw - enterPush, 4.5, frontP)
          : baseDepthCqw - enterPush + 1.8 * smoothstep(totalFocus);
        var curCamX = isFocusFront ? -focusCamX * frontP : -focusCamX * 0.18 * totalFocus;
        var curCamY = isFocusFront ? -targetY * 0.5 * frontP : 0;

        n.plane.style.transform =
          'translate3d(' + curCamX.toFixed(3) + 'cqw, ' + curCamY.toFixed(3) + 'cqw, ' + curZ.toFixed(3) + 'cqw) ' +
          'rotateX(' + curTilt.toFixed(3) + 'deg) ' +
          'rotateY(' + curTurn.toFixed(3) + 'deg) ' +
          'rotateZ(' + curRoll.toFixed(3) + 'deg)';

        // 列漂移累计积分
        var integ = evalIntegral(speedSegs, s);
        var bgDimFactor = smoothstep(totalFocus);

        for (var c = 0; c < n.columnsData.length; c += 1) {
          var col = n.columnsData[c];
          var colShift = col.dir * col.speedMul * baseSpeedCqw * integ;

          for (var r = 0; r < col.tiles.length; r += 1) {
            var tile = col.tiles[r];
            var rawY = colPhases[c] + r * n.pitchY + colShift;
            var y = wrapCentered(rawY, n.cycleH);

            var isHero = tile.heroOrder >= 0;
            var hw = isHero ? heroWeights[tile.heroOrder] : null;
            var focusSpring = hw ? hw.spring : 0;
            var focusSmooth = hw ? hw.smooth : 0;

            var tileZ = focusSpring * liftCqw - (1 - focusSmooth) * bgDimFactor * 1.6;
            var didMorph = false;
            if (isHero && tile.hasMedia && n.autoAspect) {
              var mediaAspect = resolveTileAspect(tile);
              if (mediaAspect !== null) {
                var box = computeFocusBox(mediaAspect, maxFocusW, maxFocusH);
                var morphP = Math.max(0, focusSpring);
                var curW = lerp(n.tileW, box.w, morphP);
                var curH = lerp(n.tileH, box.h, morphP);
                tile.tileEl.style.width = curW.toFixed(3) + 'cqw';
                tile.tileEl.style.height = curH.toFixed(3) + 'cqw';
                tile.tileEl.style.left = (-curW * 0.5).toFixed(3) + 'cqw';
                tile.tileEl.style.top = (-curH * 0.5).toFixed(3) + 'cqw';
                didMorph = true;
              }
            }
            var tileScale = didMorph ? 1 : (1 + focusSpring * (isFocusFront ? 0.14 : 0.085));
            tile.tileEl.style.transform =
              'translate3d(0, ' + y.toFixed(3) + 'cqw, ' + tileZ.toFixed(3) + 'cqw) ' +
              'scale(' + tileScale.toFixed(4) + ')';
            tile.tileEl.style.zIndex = focusSmooth > 0.15 ? '30' : '1';

            // 透明度与退暗
            var targetOp = isAmbient
              ? 0.92
              : lerp(0.92, lerp(n.dim, 1, focusSmooth), bgDimFactor);
            tile.tileEl.style.opacity = targetOp.toFixed(3);

            // 去饱和对比（未选中时进入轻度去色，被选中时还原 100% 全彩）
            if (n.grayscale && !isAmbient) {
              var grayAmt = (1 - focusSmooth) * lerp(0.35, 0.85, bgDimFactor);
              tile.cardEl.style.filter = grayAmt > 0.02 ? 'grayscale(' + grayAmt.toFixed(3) + ')' : '';
            } else if (n.grayscale && isAmbient) {
              tile.cardEl.style.filter = 'grayscale(0.35)';
            } else {
              tile.cardEl.style.filter = '';
            }

            // 休眠蒙层与焦点高光
            var tintOp = isAmbient ? 0.22 : (1 - focusSmooth) * bgDimFactor * 0.62;
            tile.tintEl.style.opacity = tintOp.toFixed(3);
            tile.glowEl.style.opacity = focusSmooth.toFixed(3);
            tile.shadowEl.style.opacity = focusSmooth.toFixed(3);

            // 双层强调色交叉淡入（不补间颜色）
            if (tile.tagHot && tile.tagBase) {
              tile.tagHot.style.opacity = focusSmooth.toFixed(3);
              tile.tagBase.style.opacity = (1 - focusSmooth * 0.92).toFixed(3);
            }
            if (tile.titleHot && tile.titleBase) {
              tile.titleHot.style.opacity = focusSmooth.toFixed(3);
              tile.titleBase.style.opacity = (1 - focusSmooth * 0.88).toFixed(3);
            }
            if (tile.railFill) {
              tile.railFill.style.transform = 'scaleX(' + clamp01(focusSpring).toFixed(4) + ')';
            }

            if (tile.reticleEl) {
              var retScale = lerp(1.14, 1, focusSpring);
              tile.reticleEl.style.opacity = focusSmooth.toFixed(3);
              tile.reticleEl.style.transform = 'scale(' + retScale.toFixed(4) + ')';
            }
            if (tile.badgeEl) {
              tile.badgeEl.style.opacity = focusSmooth.toFixed(3);
              tile.badgeEl.style.transform = 'translateY(' + ((1 - focusSpring) * 0.65).toFixed(3) + 'cqw)';
            }

            if (tile.mediaHandle && tile.mediaHandle.isVideo) {
              tile.mediaHandle.sync(s);
            }
          }
        }

        // 顶部克制标题入场
        if (n.headerEl) {
          var headP = easeOutCubic(clamp01((s - 0.06) / Math.max(0.14, enterDur)));
          n.headerEl.style.opacity = headP.toFixed(3);
          n.headerEl.style.transform = 'translateY(' + ((1 - headP) * 1.2).toFixed(3) + 'cqw)';
        }

        // 底部注脚伴随首焦点抬升出现（ambient 下随入场出现）
        if (n.noteBarEl) {
          var noteTrigger = !isAmbient && focusTimes.length > 0 ? focusTimes[0] : 0.25;
          var noteP = easeOutCubic(clamp01((s - noteTrigger) / 0.34));
          n.noteBarEl.style.opacity = noteP.toFixed(3);
          n.noteBarEl.style.transform = 'translateY(' + ((1 - noteP) * 1.0).toFixed(3) + 'cqw)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})(window);
