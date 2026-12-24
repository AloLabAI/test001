/*
  kf-entity-card：结构化实体档案卡（书 / AI 工具 / 硬件 / 人物逐字段自建 + 马克笔划重点）。
  支持可选 coverSrc 外置封面图，缺省自动降级为几何首字徽章。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF entity-card] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF entity-card] ' + msg);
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
    var c1 = 1.5;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function requiredText(v, field) {
    if (typeof v !== 'string' || !v.trim()) fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
  }

  function normalizeTags(raw) {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.length > 4) fail('props.tags 若提供，最多包含 4 个短标签');
    return raw.map(function (it, i) {
      return requiredText(it, 'tags[' + i + ']');
    });
  }

  function normalizeBullets(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) {
      fail('props.bullets 必填，且必须包含 2–4 条要点');
    }
    return raw.map(function (it, i) {
      if (typeof it === 'string') {
        return { text: requiredText(it, 'bullets[' + i + ']'), highlight: i === 0 };
      }
      if (!it || typeof it !== 'object') fail('props.bullets[' + i + '] 必须是字符串或 { text, highlight? }');
      return {
        text: requiredText(it.text, 'bullets[' + i + '].text'),
        highlight: Boolean(it.highlight)
      };
    });
  }

  KF.define('entity-card', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },
    mediaPolicy: 'optional',
    capabilities: ['video-sync'],
    mediaSlots: ['media', 'coverSrc'],

    doc: [
      '适用：书评、AI 工具/模型档案、硬件单品评测或人物履历卡，字段像被结构化抽取般紧密涌现并划出核心卖点，约 3.2s。',
      '不适用：多产品横向对比（改用 vs-table / tier-compare）或纯概念定义（改用 concept-spotlight）。',
      '何时选哪个变体：',
      '  - card：带实体底卡的标准单品档案，适合分屏或画中画评测；',
      '  - transparent：去底卡轻透版，适合叠放在已带视觉背景的舞台上。',
      'props：name 必填实体名；bullets 必填 2–4 项（字符串或 { text, highlight?: boolean }）；category / price / tags（0–4 项）/ coverSrc（可选外置封面图，缺省降级首字母封面）/ verdict（可选底部结论胶囊）可选。',
      '默认 dur：3.2。节奏：封面升起 → 标题与价格 → 标签逐枚弹入 → 要点密集涌现并在重点行扫过荧光底 → 底部结论芯片锁定。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 3.2,
      variant: 'card',
      props: {
        name: 'AI Talking-Head Studio',
        category: 'OPEN SOURCE',
        price: 'MIT · 免费商用',
        tags: ['零构建', '离线预览', '8GB 稳渲'],
        bullets: [
          { text: '68+ 令牌化动效组件，换肤零硬编码', highlight: true },
          { text: '声学三件套自动粗剪 + 字级字幕重映射', highlight: false },
          { text: '全链路 MIT 确定性时间轴，告别版权隐患', highlight: true }
        ],
        verdict: '推荐指数 · 核心主力'
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 3.0,
      variant: 'transparent',
      props: {
        name: '《金字塔原理》',
        category: 'BOOK',
        price: '结构化表达',
        tags: ['结论先行', 'MECE'],
        bullets: [
          { text: '先抛核心结论，再按逻辑层级逐层展开', highlight: true },
          { text: '极其适合拆解 60 秒知识类口播脚本', highlight: false }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var name = requiredText(props.name, 'name');
      var category = optionalText(props.category, 'category', 'PROFILE');
      var price = optionalText(props.price, 'price', '');
      var coverInput = props.media !== undefined ? props.media : optionalText(props.coverSrc, 'coverSrc', '');
      var verdict = optionalText(props.verdict, 'verdict', '');
      var tags = normalizeTags(props.tags);
      var bullets = normalizeBullets(props.bullets);

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var cover = el('div', 'cover');
      var coverHandle = KF.mountMedia(cover, coverInput, {
        className: 'kf-entity-card-cover-img',
        fit: 'cover',
        alt: name,
        loop: true,
        fallback: function (container) {
          var mono = name.replace(/^[《「【"\s]+/, '').slice(0, 2).toUpperCase() || 'ID';
          container.appendChild(el('span', 'cover-mono', mono));
          container.appendChild(el('span', 'cover-cat', category));
          return container;
        }
      });
      card.appendChild(cover);

      var info = el('div', 'info');

      var head = el('div', 'head');
      head.appendChild(el('h3', 'name', name));
      var priceEl = el('span', 'price', price);
      priceEl.hidden = !price;
      head.appendChild(priceEl);
      info.appendChild(head);

      var tagsWrap = el('div', 'tags');
      tagsWrap.hidden = tags.length === 0;
      var tagEls = tags.map(function (t) {
        var tg = el('span', 'tag', t);
        tagsWrap.appendChild(tg);
        return tg;
      });
      info.appendChild(tagsWrap);

      var bulletsWrap = el('div', 'bullets');
      var bulletNodes = bullets.map(function (b) {
        var row = el('div', 'bullet');
        row.appendChild(el('span', 'bdot'));
        var bt = el('span', 'btext');
        var hl = null;
        if (b.highlight) {
          hl = el('span', 'hl');
          bt.appendChild(hl);
        }
        bt.appendChild(el('span', 'blbl', b.text));
        row.appendChild(bt);
        bulletsWrap.appendChild(row);
        return { row: row, hl: hl };
      });
      info.appendChild(bulletsWrap);

      var verdictEl = el('div', 'verdict', verdict);
      verdictEl.hidden = !verdict;
      info.appendChild(verdictEl);

      card.appendChild(info);
      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        cover: cover,
        coverHandle: coverHandle,
        head: head,
        tagEls: tagEls,
        bulletNodes: bulletNodes,
        verdictEl: verdictEl
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        if (n.coverHandle && n.coverHandle.isVideo) {
          n.coverHandle.sync(u * dur);
        }
        var cardP = easeOutCubic(clamp01(u / 0.12));
        var driftSc = lerp(1.0, 1.03, u);
        n.card.style.opacity = cardP.toFixed(3);
        n.card.style.transform = 'scale(' + driftSc.toFixed(4) + ')';

        var covP = easeOutCubic(clamp01((u - 0.04) / 0.16));
        n.cover.style.opacity = covP.toFixed(3);
        n.cover.style.transform = 'translateY(' + lerp(16, 0, covP).toFixed(2) + 'px)';

        var hdP = easeOutCubic(clamp01((u - 0.10) / 0.16));
        n.head.style.opacity = hdP.toFixed(3);
        n.head.style.transform = 'translateY(' + lerp(14, 0, hdP).toFixed(2) + 'px)';

        for (var i = 0; i < n.tagEls.length; i += 1) {
          var tp = easeOutBack(clamp01((u - (0.18 + i * 0.04)) / 0.14));
          n.tagEls[i].style.opacity = clamp01((u - (0.18 + i * 0.04)) / 0.08).toFixed(3);
          n.tagEls[i].style.transform = 'scale(' + lerp(0.84, 1, tp).toFixed(4) + ')';
        }

        for (var bi = 0; bi < n.bulletNodes.length; bi += 1) {
          var bn = n.bulletNodes[bi];
          var bAt = 0.28 + bi * 0.09;
          var bp = easeOutCubic(clamp01((u - bAt) / 0.16));
          bn.row.style.opacity = bp.toFixed(3);
          bn.row.style.transform = 'translateY(' + lerp(12, 0, bp).toFixed(2) + 'px)';
          if (bn.hl) {
            var hp = easeOutCubic(clamp01((u - (bAt + 0.12)) / 0.14));
            bn.hl.style.transform = 'scaleX(' + hp.toFixed(4) + ')';
          }
        }

        if (!n.verdictEl.hidden) {
          var vp = easeOutBack(clamp01((u - 0.72) / 0.16));
          n.verdictEl.style.opacity = clamp01((u - 0.72) / 0.09).toFixed(3);
          n.verdictEl.style.transform = 'translateY(' + lerp(10, 0, vp).toFixed(2) + 'px) scale(' + lerp(0.88, 1, vp).toFixed(4) + ')';
        }
      }

      render();
      tl.fromTo(clock, { u: 0 }, { u: 1, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
