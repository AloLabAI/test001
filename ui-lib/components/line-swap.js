/*
  kf-line-swap：三组话题逐行替换 + 联动配图卡（单轮）。
  时间轴按原 30fps / 252 帧单轮映射到外部传入的 dur：开场揭示 → 第 86 / 174 帧两次整组替换 → 第 3 组定格。
  只向外部 tl 写补间；不创建自有时间轴，不使用计时器、逐帧循环、随机数或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF line-swap] 请先加载 kf.js');
  }

  var FRAMES = 252;
  var SWITCHES = [86, 174];
  var SWAP_FRAMES = 28;
  var FADE_IN_FRAMES = 10;
  var TOPIC_COUNT = 3;
  var FIT_MIN = 0.58;
  // 每行可容纳的「字宽」上限（汉字 1；英文 / 数字按字形保守折算），按原片版心的 610px 反推并留余量。
  var FIT_CAPACITY = {
    '16:9': [10.3, 8.15],
    '9:16': [8.9, 6.4]
  };
  var DEFAULT_LABELS = {
    topTag: 'LINE SWAP · 换话题 · 一行一行换',
    maskNote: 'MASK · 每行独立遮罩 · 错开 0.13 秒',
    pictureNote: 'VISUAL · 配图随话题同步切换',
    phaseLabel: '旧退 · 新升',
    topicPrefix: '话题'
  };
  var PROP_KEYS = ['topics', 'labels'];
  var TOPIC_KEYS = ['lines', 'key', 'desc'];
  var HAS_OWN = Object.prototype.hasOwnProperty;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF line-swap] ' + message);
  }

  function isPlainObject(value) {
    return Object.prototype.toString.call(value) === '[object Object]';
  }

  function clamp01(value) {
    return Math.min(1, Math.max(0, value));
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function textWeight(text) {
    var weight = 0;
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code === 32) {
        weight += 0.32;
      } else if (code >= 65 && code <= 90) {
        // 大写字母普遍比小写宽，M / W 最宽。
        weight += code === 77 || code === 87 ? 0.92 : 0.72;
      } else if (code >= 97 && code <= 122) {
        weight += code === 109 || code === 119 ? 0.92 : 0.62;
      } else if (code >= 48 && code <= 57) {
        weight += 0.64;
      } else if (code <= 255) {
        weight += 0.45;
      } else if (code >= 0xd800 && code <= 0xdbff) {
        weight += 1;
        i += 1;
      } else {
        weight += 1;
      }
    }
    return weight;
  }

  function fitFor(text, lineIndex, ratio, field) {
    var capacity = FIT_CAPACITY[ratio][lineIndex];
    var scale = Math.min(1, capacity / textWeight(text));
    if (scale < FIT_MIN - 1e-9) {
      fail(
        field + ' 过长：' + ratio + ' 下请控制在约 ' + Math.floor(capacity / FIT_MIN) +
        ' 个汉字以内（英文 / 数字按字宽折算，大写更宽）'
      );
    }
    return scale;
  }

  function expoOut(t) {
    return t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }

  function easeInCubic(t) {
    return t * t * t;
  }

  // 原片配图卡的欠阻尼弹入：1 - e^(-11t)·cos(14t)，t 为秒；刻意保留轻微过冲。
  // 秒数由 dur 按帧比例换算，所以调整 dur 时弹入形状与整轮节奏保持同比。
  function popAt(frameDelta, dur) {
    if (frameDelta <= 0) {
      return 0;
    }
    var seconds = (frameDelta / FRAMES) * dur;
    return Math.max(0, 1 - Math.exp(-11 * seconds) * Math.cos(14 * seconds));
  }

  function setText(node, text) {
    if (node.textContent !== text) {
      node.textContent = text;
    }
  }

  function setHidden(node, hidden) {
    if (node.hidden !== hidden) {
      node.hidden = hidden;
    }
  }

  function svgNode(ctx, tag, suffix, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (suffix) {
      node.setAttribute('class', 'kf-' + ctx.name + '-' + suffix);
    }
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, String(attrs[key]));
      });
    }
    return node;
  }

  // 右侧配图卡的内置抽象插画（不接外部图片）：三组话题对应三套几何母题。
  function buildArt(index, ctx) {
    var svg = svgNode(ctx, 'svg', 'pic-art');
    svg.setAttribute('viewBox', '0 0 400 250');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    function add(tag, suffix, attrs) {
      svg.appendChild(svgNode(ctx, tag, 'art-' + suffix, attrs));
    }

    var variant = index % 3;
    if (variant === 0) {
      add('circle', 'fill', { cx: 308, cy: 78, r: 112 });
      add('circle', 'ring', { cx: 308, cy: 78, r: 72, 'stroke-width': 2.5 });
      add('circle', 'strong', { cx: 308, cy: 78, r: 30 });
      add('rect', 'soft', { x: 40, y: 48, width: 128, height: 14, rx: 7 });
      add('rect', 'mute', { x: 40, y: 74, width: 86, height: 14, rx: 7 });
      add('path', 'ring', { d: 'M40 158 H170', 'stroke-width': 3 });
      add('circle', 'strong', { cx: 186, cy: 158, r: 7 });
    } else if (variant === 1) {
      add('path', 'ring', { d: 'M52 78 H132 V122 H212 V62 H294', 'stroke-width': 3 });
      add('circle', 'strong', { cx: 52, cy: 78, r: 13 });
      add('circle', 'soft', { cx: 132, cy: 78, r: 9 });
      add('circle', 'strong', { cx: 132, cy: 122, r: 11 });
      add('circle', 'soft', { cx: 212, cy: 122, r: 9 });
      add('circle', 'strong', { cx: 212, cy: 62, r: 11 });
      add('circle', 'fill', { cx: 294, cy: 62, r: 20 });
      add('rect', 'mute', { x: 292, y: 148, width: 68, height: 12, rx: 6 });
      add('rect', 'mute', { x: 292, y: 170, width: 44, height: 12, rx: 6 });
    } else {
      add('rect', 'soft', { x: 232, y: 144, width: 40, height: 74, rx: 10 });
      add('rect', 'fill', { x: 282, y: 104, width: 40, height: 114, rx: 10 });
      add('rect', 'strong', { x: 332, y: 58, width: 40, height: 160, rx: 10 });
      add('path', 'ring', { d: 'M40 54 H186', 'stroke-width': 3 });
      add('circle', 'strong', { cx: 40, cy: 54, r: 7 });
      add('rect', 'soft', { x: 40, y: 82, width: 104, height: 14, rx: 7 });
      add('rect', 'mute', { x: 40, y: 108, width: 68, height: 14, rx: 7 });
    }
    return svg;
  }

  function readLabels(input) {
    var source = input === undefined || input === null ? {} : input;
    if (!isPlainObject(source)) {
      fail('props.labels 必须是对象');
    }
    var labels = {};
    Object.keys(source).forEach(function (key) {
      if (!HAS_OWN.call(DEFAULT_LABELS, key)) {
        fail('props.labels 不支持字段 ' + key);
      }
      var value = source[key];
      if (value === undefined || value === null) {
        labels[key] = DEFAULT_LABELS[key];
      } else if (typeof value !== 'string') {
        fail('props.labels.' + key + ' 必须是字符串');
      } else {
        labels[key] = value.trim();
      }
    });
    Object.keys(DEFAULT_LABELS).forEach(function (key) {
      if (!HAS_OWN.call(labels, key)) {
        labels[key] = DEFAULT_LABELS[key];
      }
    });
    return labels;
  }

  function readTopics(input, ratio) {
    if (!Array.isArray(input) || input.length !== TOPIC_COUNT) {
      fail('props.topics 必填，且必须是恰好 ' + TOPIC_COUNT + ' 项的数组');
    }
    return input.map(function (raw, ti) {
      var field = 'props.topics[' + ti + ']';
      if (!isPlainObject(raw)) {
        fail(field + ' 必须是对象');
      }
      Object.keys(raw).forEach(function (key) {
        if (TOPIC_KEYS.indexOf(key) === -1) {
          fail(field + ' 只支持 ' + TOPIC_KEYS.join(' / ') + '，不支持 ' + key);
        }
      });
      if (!Array.isArray(raw.lines) || raw.lines.length !== 2) {
        fail(field + '.lines 必须是恰好 2 项的字符串数组');
      }
      var lines = raw.lines.map(function (line, li) {
        if (typeof line !== 'string' || line.trim() === '') {
          fail(field + '.lines[' + li + '] 必填，且必须是非空字符串');
        }
        return line.trim();
      });
      if (typeof raw.key !== 'string' || raw.key.trim() === '') {
        fail(field + '.key 必填，且必须是非空字符串');
      }
      var desc = '';
      if (raw.desc !== undefined && raw.desc !== null) {
        if (typeof raw.desc !== 'string') {
          fail(field + '.desc 必须是字符串');
        }
        desc = raw.desc.trim();
      }
      var fit = lines.map(function (line, li) {
        return fitFor(line, li, ratio, field + '.lines[' + li + ']');
      });
      return { lines: lines, key: raw.key.trim(), desc: desc, fit: fit };
    });
  }

  KF.define('line-swap', {
    variants: ['default'],
    defaults: { dur: 8.4, variant: 'default' },

    doc: [
      '适用：口播中依次讲 3 个话题 / 步骤 / 要点时，左侧双行标题逐行上下替换，右侧配图卡同步切换；单轮约 8.4s。',
      '不适用：超过或少于 3 个话题、需要外部图片 / 视频配图、需要自动循环或结尾退场淡出（由页面负责）；配图是内置抽象 SVG 占位插画。',
      'props：topics 必填，恰好 3 项；每项 { lines: [第一行, 第二行] 两个非空字符串（按字宽自动缩小字号，16:9 约第一行 ≤17 字 / 第二行 ≤14 字，9:16 约 ≤15 字 / ≤11 字；英文 / 数字按字宽折算，大写更宽；超长抛错）, key: 非空短语（配图徽标，超长省略显示）, desc: 可选说明（留空隐藏，最多显示 2 行） }。',
      'props.labels 可选对象：topTag / maskNote / pictureNote / phaseLabel / topicPrefix；省略取默认文案，传空字符串隐藏对应标签（phaseLabel 为空时替换阶段隐藏状态胶囊）。',
      '默认 dur：8.4（对应原单轮 252 帧 / 30fps；已去掉原循环与第 252 帧之后的退场淡出）。',
      '节奏：开场淡入 → 第 1 组逐行揭示 → 第 86 / 174 帧两次整组替换（替换后 28 帧内显示 phaseLabel）→ 第 3 组定格；所有补间都在 [at, at + dur] 内完成，dur 之外保持终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 8.4,
      variant: 'default',
      props: {
        topics: [
          {
            lines: ['同样一个观点', '为何讲完毫无记忆'],
            key: '抛出痛点',
            desc: '先让观众意识到问题，再进入解释。'
          },
          {
            lines: ['先理清背后的', '核心因果关系'],
            key: '梳理逻辑',
            desc: '用一条清楚的因果线，替代零散信息。'
          },
          {
            lines: ['再决定画面', '怎么一步步展开'],
            key: '落地表达',
            desc: '让每一步动效都服务于正在讲的那句话。'
          }
        ],
        labels: {
          topTag: '换话题 · 一行一行替换',
          maskNote: 'MASK · 每行独立遮罩 · 错开 0.13 秒',
          pictureNote: 'VISUAL · 配图随话题同步切换',
          phaseLabel: '旧退 · 新升',
          topicPrefix: '话题'
        }
      }
    },

    demoAlt: {
      at: 0,
      dur: 8.4,
      variant: 'default',
      props: {
        topics: [
          {
            lines: ['开场先抛结论', '再补关键证据'],
            key: '结论先行',
            desc: '先给判断，观众才知道后面在证明什么。'
          },
          {
            lines: ['一段只讲一件事', '画面只留一个重点'],
            key: '单点推进',
            desc: '每换一行，只增加一个新信息。'
          },
          {
            lines: ['最后收束成一句', '留给观众记住'],
            key: '收束记忆',
            desc: '把整段内容压成一句可复述的话。'
          }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props !== null && typeof ctx.props === 'object' ? ctx.props : {};

      Object.keys(props).forEach(function (key) {
        if (PROP_KEYS.indexOf(key) === -1) {
          fail('props 只支持 ' + PROP_KEYS.join(' / ') + '，不支持 ' + key);
        }
      });

      var labels = readLabels(props.labels);
      var topics = readTopics(props.topics, ctx.ratio);

      function topicPillText(k) {
        var base = pad2(k + 1) + ' / ' + pad2(topics.length);
        return labels.topicPrefix ? labels.topicPrefix + ' ' + base : base;
      }

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      // 顶部标签栏
      var head = el('div', 'head');
      var kicker = el('div', 'kicker');
      var dot = el('span', 'kicker-dot');
      dot.setAttribute('aria-hidden', 'true');
      var kickerText = el('span', 'kicker-text', labels.topTag);
      kicker.appendChild(dot);
      kicker.appendChild(kickerText);
      kicker.hidden = labels.topTag === '';
      head.appendChild(kicker);

      var pill = el('div', 'pill', topicPillText(0));
      head.appendChild(pill);
      panel.appendChild(head);

      // 主体
      var body = el('div', 'body');
      var colMain = el('div', 'col-main');
      var linesArea = el('div', 'lines-area');
      var lineRefs = topics.map(function (topic, ti) {
        return topic.lines.map(function (text, li) {
          var mask = el('div', 'line-mask l' + li);
          var inner = el('div', 'line-txt l' + li + (ti === 0 && li === 1 ? ' first' : ''), text);
          inner.style.setProperty('--kf-line-swap-fit', topic.fit[li].toFixed(3));
          mask.appendChild(inner);
          linesArea.appendChild(mask);
          return { mask: mask, inner: inner };
        });
      });
      colMain.appendChild(linesArea);
      colMain.appendChild(el('div', 'accent-bar'));

      var lineNote = el('div', 'line-note', labels.maskNote);
      lineNote.hidden = labels.maskNote === '';
      colMain.appendChild(lineNote);

      var topicDesc = el('div', 'topic-desc', topics[0].desc);
      topicDesc.hidden = topics[0].desc === '';
      colMain.appendChild(topicDesc);
      body.appendChild(colMain);

      var colSide = el('div', 'col-side');
      var picArea = el('div', 'pic-area');
      var cardRefs = topics.map(function (topic, ti) {
        var card = el('div', 'pic-card');
        var ph = el('div', 'pic-ph');
        ph.appendChild(buildArt(ti, ctx));
        ph.appendChild(el('span', 'pic-badge', pad2(ti + 1) + ' · ' + topic.key));
        card.appendChild(ph);
        picArea.appendChild(card);
        return card;
      });
      colSide.appendChild(picArea);

      var picNote = el('div', 'pic-note', labels.pictureNote);
      picNote.hidden = labels.pictureNote === '';
      colSide.appendChild(picNote);
      body.appendChild(colSide);
      panel.appendChild(body);

      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        pill: pill,
        topicDesc: topicDesc,
        lineRefs: lineRefs,
        cardRefs: cardRefs,
        topics: topics,
        labels: labels
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var topics = n.topics;
      var labels = n.labels;

      function frameTime(frame) {
        return at + dur * (frame / FRAMES);
      }
      function frameSpan(frames) {
        return dur * (frames / FRAMES);
      }
      function pillTextFor(k) {
        var base = pad2(k + 1) + ' / ' + pad2(topics.length);
        return labels.topicPrefix ? labels.topicPrefix + ' ' + base : base;
      }

      // 开场：面板淡入（原片 0–10 帧，easeInOutCubic）；不包含结尾退场。
      tl.fromTo(
        n.panel,
        { opacity: 0 },
        { opacity: 1, duration: frameSpan(FADE_IN_FRAMES), ease: 'power2.inOut' },
        at
      );

      // 标题逐行替换：每行独立遮罩，进入与退场按话题错开。
      topics.forEach(function (_, ti) {
        n.lineRefs[ti].forEach(function (ref, li) {
          var inAt = ti === 0 ? 12 + li * 5 : SWITCHES[ti - 1] + 8 + li * 4;
          tl.fromTo(
            ref.inner,
            { yPercent: 104, y: 0 },
            { yPercent: 0, y: 0, duration: frameSpan(16), ease: 'expo.out' },
            frameTime(inAt)
          );
          if (ti < SWITCHES.length) {
            var outAt = SWITCHES[ti] + li * 4;
            tl.fromTo(
              ref.inner,
              { yPercent: 0, y: 0 },
              { yPercent: 104, y: 0, duration: frameSpan(12), ease: 'power2.in', immediateRender: false },
              frameTime(outAt)
            );
          }
        });
      });

      // 一个贯穿整轮的时钟代理：配图卡弹入 / 退场、状态胶囊与说明文字都由它唯一决定。
      var clock = { f: 0 };

      function renderClock() {
        var f = clock.f;
        var k = 0;
        for (var i = 0; i < SWITCHES.length; i += 1) {
          if (f >= SWITCHES[i]) {
            k += 1;
          }
        }
        var swapping = false;
        for (var j = 0; j < SWITCHES.length; j += 1) {
          if (f >= SWITCHES[j] && f < SWITCHES[j] + SWAP_FRAMES) {
            swapping = true;
          }
        }

        if (swapping) {
          setText(n.pill, labels.phaseLabel);
          setHidden(n.pill, labels.phaseLabel === '');
        } else {
          setText(n.pill, pillTextFor(k));
          setHidden(n.pill, false);
        }
        n.pill.classList.toggle('kf-line-swap-swap', swapping);

        var desc = topics[k].desc;
        setText(n.topicDesc, desc);
        setHidden(n.topicDesc, desc === '');

        for (var ti = 0; ti < topics.length; ti += 1) {
          var inK;
          if (ti === 0) {
            inK = f >= 16 ? expoOut(clamp01((f - 16) / 16)) : 0;
          } else {
            inK = popAt(f - (SWITCHES[ti - 1] + 10), dur);
          }
          var outK = ti < SWITCHES.length && f >= SWITCHES[ti]
            ? easeInCubic(clamp01((f - SWITCHES[ti]) / 10))
            : 0;
          var inClamped = clamp01(inK);
          var opacity = inClamped * (1 - outK);
          var scale = (0.76 + 0.24 * inClamped) * (1 - 0.16 * outK);
          var card = n.cardRefs[ti];
          card.style.opacity = opacity.toFixed(4);
          card.style.transform = 'scale(' + scale.toFixed(4) + ')';
        }
      }

      tl.fromTo(
        clock,
        { f: 0 },
        {
          f: FRAMES,
          duration: dur,
          ease: 'none',
          onUpdate: renderClock
        },
        at
      );
      renderClock();
    }
  });
})();
