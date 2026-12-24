/*
  kf-card-flip-reveal：功能→成果 3D 翻面揭示卡（row / single / transparent）。
  移植并重构自 Vincentwei1021/video-shotcraft (Apache-2.0) transition/card-flip-reveal。
  核心机制：4f 反向后仰预备(-10°) → 加速 Y 轴 3D 翻越至 194°（侧棱 56–124° 掠过受光扫条 + 离地抬升 + 接地影联动）→ 解析弹簧落回 180° 揭出背面大号结论数字与前后对照条。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF card-flip-reveal] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF card-flip-reveal] ' + msg);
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

  // 对齐上游翻转曲线 cubic-bezier(0.55, 0, 0.3, 1)
  var FLIP_EASE = cubicBezier(0.55, 0, 0.3, 1);

  function spring01(elapsedSec, settleSec, damping, stiffness, mass) {
    if (elapsedSec <= 0) return 0;
    if (elapsedSec >= settleSec) return 1;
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
    if (elapsedSec > settleSec * 0.85) {
      var tail = clamp01((elapsedSec - settleSec * 0.85) / (settleSec * 0.15));
      val = lerp(val, 1, tail * tail * (3 - 2 * tail));
    }
    return val;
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

  function normalizeItems(raw, isSingle) {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 4) {
      fail('props.items 必填，且必须包含 1–4 张翻面卡片');
    }
    var list = isSingle ? [raw[0]] : raw;
    return list.map(function (it, idx) {
      if (!it || typeof it !== 'object') {
        fail('props.items[' + idx + '] 必须是对象');
      }
      var bullets = [];
      if (Array.isArray(it.frontBullets)) {
        bullets = it.frontBullets.slice(0, 3).map(function (b, bi) {
          return requiredText(b, 'items[' + idx + '].frontBullets[' + bi + ']');
        });
      }
      var beforeRatio = typeof it.beforeRatio === 'number' && isFinite(it.beforeRatio) ? clamp01(it.beforeRatio) : 1;
      var afterRatio = typeof it.afterRatio === 'number' && isFinite(it.afterRatio) ? clamp01(it.afterRatio) : 0;
      return {
        tag: optionalText(it.tag, 'items[' + idx + '].tag', 'Feature'),
        frontTitle: requiredText(it.frontTitle, 'items[' + idx + '].frontTitle'),
        frontSub: optionalText(it.frontSub, 'items[' + idx + '].frontSub', ''),
        frontBullets: bullets,
        backValue: requiredText(String(it.backValue === undefined || it.backValue === null ? '' : it.backValue), 'items[' + idx + '].backValue'),
        backUnit: optionalText(it.backUnit, 'items[' + idx + '].backUnit', ''),
        backLabel: requiredText(it.backLabel, 'items[' + idx + '].backLabel'),
        beforeText: optionalText(it.beforeText, 'items[' + idx + '].beforeText', ''),
        afterText: optionalText(it.afterText, 'items[' + idx + '].afterText', ''),
        beforeRatio: beforeRatio,
        afterRatio: afterRatio,
        highlight: Boolean(it.highlight)
      };
    });
  }

  function normalizeCues(raw, count, dur) {
    if (raw === undefined || raw === null) return null;
    if (!Array.isArray(raw) || raw.length === 0) return null;
    var out = [];
    for (var i = 0; i < count; i += 1) {
      var v = Number(raw[Math.min(i, raw.length - 1)]);
      if (!isFinite(v)) fail('props.cues[' + i + '] 必须是有限数字（秒）');
      out.push(clamp01(v / dur));
    }
    return out;
  }

  KF.define('card-flip-reveal', {
    variants: ['row', 'single', 'transparent'],
    defaults: { dur: 4.6, variant: 'row' },
    doc: [
      '适用：“功能→量化结果”“投入→产出”“表面做法→真实收益”的因果连报；2–4 张卡错峰沿 Y 轴 3D 翻面 180°，背面揭出反相大号结论数字与前后对照条，约 4.6s。',
      '不适用：正反面无量化反差/都是普通标题（严禁强翻）、纯静态多维打勾横评（改用 vs-table）或仅有单一结论数（改用 big-left / number-roll）。',
      '变体：row（默认 2–4 卡错峰排布）、single（单卡大特写重锤翻面）、transparent（半通透正面）。',
      'props：{ kicker?, title?, items: [{ tag?, frontTitle（必填）, frontSub?, frontBullets?: string[], backValue（必填）, backUnit?, backLabel（必填）, beforeText?, afterText?, beforeRatio?, afterRatio?, highlight? }], cues?: number[] }。',
      '默认 dur：4.6s，建议片段时长 ≥ 4.2s 保证读清背面结论。'
    ].join('\n'),
    demo: {
      at: 0,
      dur: 4.6,
      variant: 'row',
      props: {
        kicker: 'WORKFLOW · 实测收益',
        title: '三项改造，三个硬结果',
        items: [
          {
            tag: '粗剪前置',
            frontTitle: '声学三件套',
            frontSub: '自动去口误与长气口',
            frontBullets: ['词级时间轴精对齐', '零爆音无缝拼接'],
            backValue: '3.2×',
            backLabel: '初剪出片速度提升',
            beforeText: '48 min',
            afterText: '15 min',
            beforeRatio: 1,
            afterRatio: 0.31
          },
          {
            tag: '语义选卡',
            frontTitle: '修辞意图路由',
            frontSub: '自动匹配 85 套组件',
            frontBullets: ['4 轨并行召回', '零硬编码换肤'],
            backValue: '−68%',
            backLabel: '手调关键帧耗时',
            beforeText: '6.0 h',
            afterText: '1.9 h',
            beforeRatio: 1,
            afterRatio: 0.32,
            highlight: true
          },
          {
            tag: '本地母带',
            frontTitle: '单核离线渲染',
            frontSub: '8GB 内存稳跑无崩',
            frontBullets: ['确定性逐帧复现', '-14 LUFS 自动混音'],
            backValue: '0',
            backUnit: '次',
            backLabel: '音画漂移与返工',
            beforeText: '频繁返工',
            afterText: '一次过审',
            beforeRatio: 1,
            afterRatio: 0.14
          }
        ]
      }
    },
    demoAlt: {
      at: 0,
      dur: 3.8,
      variant: 'single',
      props: {
        kicker: 'KEY OUTCOME',
        title: '一条命令替代手工堆叠',
        items: [
          {
            tag: 'AI 导演',
            frontTitle: '一句话生成分镜',
            frontSub: '输入原片与字幕自动完成全片策划',
            frontBullets: ['自动识别重音峰卡点', '自动避让人脸安全区', '门禁确认后再出片'],
            backValue: '10×',
            backLabel: '单人周更产能跃升',
            beforeText: '手剪 1 条/周',
            afterText: 'AI 流水线 10 条/周',
            beforeRatio: 1,
            afterRatio: 0.18,
            highlight: true
          }
        ]
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      var isSingle = ctx.variant === 'single';
      var kicker = optionalText(p.kicker, 'kicker', '');
      var title = optionalText(p.title, 'title', '');
      var items = normalizeItems(p.items, isSingle);

      var frame = ctx.el('div', 'frame');
      var stage = ctx.el('div', 'stage');

      var headerEl = null;
      var kickerEl = null;
      var titleEl = null;
      if (kicker || title) {
        headerEl = ctx.el('div', 'header');
        if (kicker) {
          kickerEl = ctx.el('div', 'kicker');
          kickerEl.textContent = kicker;
          headerEl.appendChild(kickerEl);
        }
        if (title) {
          titleEl = ctx.el('div', 'title');
          titleEl.textContent = title;
          headerEl.appendChild(titleEl);
        }
        stage.appendChild(headerEl);
      }

      var grid = ctx.el('div', 'grid');
      grid.setAttribute('data-count', String(items.length));

      var cards = items.map(function (it, idx) {
        var slot = ctx.el('div', 'slot');
        var card = ctx.el('div', 'card');

        var front = ctx.el('div', 'face');
        front.classList.add('kf-card-flip-reveal-front');

        var fhead = ctx.el('div', 'fhead');
        var idxEl = ctx.el('span', 'idx');
        idxEl.textContent = '0' + (idx + 1);
        var tagEl = ctx.el('span', 'tag');
        tagEl.textContent = it.tag;
        fhead.appendChild(idxEl);
        fhead.appendChild(tagEl);
        front.appendChild(fhead);

        if (it.frontBullets.length > 0) {
          var fbody = ctx.el('div', 'fbody');
          it.frontBullets.forEach(function (txt, bi) {
            var brow = ctx.el('div', 'bullet');
            var dot = ctx.el('span', 'bdot');
            if (bi === 0) dot.setAttribute('data-first', '1');
            var btxt = document.createElement('span');
            btxt.textContent = txt;
            brow.appendChild(dot);
            brow.appendChild(btxt);
            fbody.appendChild(brow);
          });
          front.appendChild(fbody);
        }

        var ffoot = ctx.el('div', 'ffoot');
        var ftitle = ctx.el('div', 'ftitle');
        ftitle.textContent = it.frontTitle;
        ffoot.appendChild(ftitle);
        if (it.frontSub) {
          var fsub = ctx.el('div', 'fsub');
          fsub.textContent = it.frontSub;
          ffoot.appendChild(fsub);
        }
        front.appendChild(ffoot);

        var frontShade = ctx.el('div', 'shade');
        var frontSheen = ctx.el('div', 'sheen');
        front.appendChild(frontShade);
        front.appendChild(frontSheen);

        var back = ctx.el('div', 'face');
        back.classList.add('kf-card-flip-reveal-back');
        if (it.highlight) back.setAttribute('data-hl', '1');

        var bhead = ctx.el('div', 'bhead');
        var bmarker = ctx.el('span', 'bmarker');
        var bname = ctx.el('span', 'bname');
        bname.textContent = it.frontTitle;
        bhead.appendChild(bmarker);
        bhead.appendChild(bname);
        back.appendChild(bhead);

        var afterBarFill = null;
        var afterValEl = null;
        if (it.beforeText && it.afterText) {
          var bars = ctx.el('div', 'bars');
          [
            { name: 'BEFORE', val: it.beforeText, ratio: it.beforeRatio, isAfter: false },
            { name: 'AFTER', val: it.afterText, ratio: it.afterRatio || 0.35, isAfter: true }
          ].forEach(function (br) {
            var row = ctx.el('div', 'barrow');
            var bh = ctx.el('div', 'barhead');
            var bn = document.createElement('span');
            bn.textContent = br.name;
            var bv = document.createElement('span');
            bv.textContent = br.val;
            bh.appendChild(bn);
            bh.appendChild(bv);
            var track = ctx.el('div', 'bartrack');
            var fill = ctx.el('div', 'barfill');
            if (br.isAfter) {
              fill.setAttribute('data-after', '1');
              afterBarFill = fill;
              afterValEl = bv;
            } else {
              fill.style.width = (br.ratio * 100).toFixed(1) + '%';
            }
            track.appendChild(fill);
            row.appendChild(bh);
            row.appendChild(track);
            bars.appendChild(row);
          });
          back.appendChild(bars);
        }

        var bfoot = ctx.el('div', 'bfoot');
        var valRow = ctx.el('div', 'valrow');
        var valEl = ctx.el('span', 'val');
        valEl.textContent = it.backValue;
        valRow.appendChild(valEl);
        if (it.backUnit) {
          var unitEl = ctx.el('span', 'unit');
          unitEl.textContent = it.backUnit;
          valRow.appendChild(unitEl);
        }
        var blabel = ctx.el('div', 'blabel');
        blabel.textContent = it.backLabel;
        bfoot.appendChild(valRow);
        bfoot.appendChild(blabel);
        back.appendChild(bfoot);

        var backShade = ctx.el('div', 'shade');
        var backSheen = ctx.el('div', 'sheen');
        back.appendChild(backShade);
        back.appendChild(backSheen);

        card.appendChild(front);
        card.appendChild(back);

        var gshadow = ctx.el('div', 'gshadow');
        slot.appendChild(card);
        slot.appendChild(gshadow);
        grid.appendChild(slot);

        return {
          item: it,
          slot: slot,
          card: card,
          frontShade: frontShade,
          frontSheen: frontSheen,
          backShade: backShade,
          backSheen: backSheen,
          valRow: valRow,
          blabel: blabel,
          afterBarFill: afterBarFill,
          afterValEl: afterValEl,
          gshadow: gshadow
        };
      });

      stage.appendChild(grid);
      frame.appendChild(stage);
      ctx.root.appendChild(frame);

      return {
        stage: stage,
        kickerEl: kickerEl,
        titleEl: titleEl,
        items: items,
        cards: cards,
        rawCues: p.cues
      };
    },

    animate: function (ctx, tl, at, rawDur) {
      var n = ctx.nodes;
      var dur = Math.max(0.6, rawDur);
      var cues = normalizeCues(n.rawCues, n.items.length, dur);
      var PRE_U = 0.032;
      var FLIP_U = 0.125;
      var PEAK_DEG = 194;
      var SETTLE_SEC = Math.max(0.35, dur * 0.16);

      var flipStarts = n.items.map(function (_, idx) {
        if (cues) return Math.min(0.72, Math.max(0.06, cues[idx]));
        if (n.items.length === 1) return 0.22;
        var span = n.items.length === 4 ? 0.085 : 0.105;
        return 0.15 + idx * span;
      });

      function angleAt(u, idx) {
        var s = flipStarts[idx];
        if (u <= s) return 0;
        if (u < s + PRE_U) {
          return -10 * easeOutCubic((u - s) / PRE_U);
        }
        if (u < s + PRE_U + FLIP_U) {
          var fp = (u - s - PRE_U) / FLIP_U;
          return lerp(-10, PEAK_DEG, FLIP_EASE(fp));
        }
        var settleElapsed = (u - (s + PRE_U + FLIP_U)) * dur;
        var sp = spring01(settleElapsed, SETTLE_SEC, 15, 190, 1);
        return PEAK_DEG - (PEAK_DEG - 180) * sp;
      }

      function applyFaceLight(shadeEl, sheenEl, faceAngle, strength) {
        var rad = (faceAngle * Math.PI) / 180;
        var c = Math.abs(Math.cos(rad));
        var shadeOp = (1 - c) * strength;
        shadeEl.style.opacity = shadeOp > 0.005 ? shadeOp.toFixed(3) : '0';

        var band = Math.max(0, 1 - Math.abs(faceAngle - 90) / 34);
        if (band > 0.01) {
          var pos = lerp(-18, 118, clamp01((faceAngle - 56) / 68));
          sheenEl.style.opacity = (band * 0.44).toFixed(3);
          sheenEl.style.background =
            'linear-gradient(100deg, transparent ' +
            (pos - 14).toFixed(1) +
            '%, color-mix(in srgb, var(--kf-color-on-accent) 88%, transparent) ' +
            pos.toFixed(1) +
            '%, transparent ' +
            (pos + 14).toFixed(1) +
            '%)';
        } else {
          sheenEl.style.opacity = '0';
          sheenEl.style.background = '';
        }
      }

      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var stageScale = 1 + 0.028 * smoothstep(u);
        n.stage.style.transform = 'scale(' + stageScale.toFixed(5) + ')';

        if (n.kickerEl) {
          var kp = easeOutCubic(clamp01(u / 0.1));
          n.kickerEl.style.opacity = kp.toFixed(3);
          n.kickerEl.style.transform = 'translateY(' + lerp(0.7, 0, kp).toFixed(3) + 'cqw)';
        }
        if (n.titleEl) {
          var tp = easeOutCubic(clamp01((u - 0.02) / 0.12));
          n.titleEl.style.opacity = tp.toFixed(3);
          n.titleEl.style.transform = 'translateY(' + lerp(1.0, 0, tp).toFixed(3) + 'cqw)';
        }

        for (var i = 0; i < n.cards.length; i += 1) {
          var c = n.cards[i];
          var enterP = easeOutCubic(clamp01((u - i * 0.022) / 0.11));
          c.slot.style.opacity = enterP.toFixed(3);
          c.slot.style.transform = 'translateY(' + lerp(1.8, 0, enterP).toFixed(3) + 'cqw)';

          var ang = angleAt(u, i);
          var clampedAng = Math.max(0, Math.min(180, ang));
          var lift = Math.max(0, Math.sin((clampedAng * Math.PI) / 180));
          var liftScale = 1 + lift * 0.055;
          c.card.style.transform =
            'translateZ(' + (lift * 3.2).toFixed(2) + 'cqw) scale(' + liftScale.toFixed(4) + ') rotateY(' + ang.toFixed(3) + 'deg)';

          applyFaceLight(c.frontShade, c.frontSheen, ang, 0.45);
          applyFaceLight(c.backShade, c.backSheen, 180 - ang, 0.34);

          var gScaleX = Math.max(0.14, Math.abs(Math.cos((ang * Math.PI) / 180)));
          c.gshadow.style.transform = 'scaleX(' + gScaleX.toFixed(3) + ')';
          c.gshadow.style.opacity = (0.35 + 0.55 * (1 - lift * 0.5)).toFixed(3);

          var landU = flipStarts[i] + PRE_U + FLIP_U;
          var numElapsed = (u - (landU - 0.015)) * dur;
          var numSp = numElapsed > 0 ? spring01(numElapsed, Math.max(0.28, dur * 0.14), 16, 175, 1) : 0;
          var numScale = lerp(1.08, 1, numSp);
          c.valRow.style.transform = 'scale(' + numScale.toFixed(4) + ')';

          var labP = easeOutCubic(clamp01((u - (landU + 0.012)) / 0.1));
          c.blabel.style.opacity = labP.toFixed(3);
          c.blabel.style.transform = 'translateY(' + lerp(0.9, 0, labP).toFixed(3) + 'cqw)';

          if (c.afterBarFill) {
            var barP = easeOutCubic(clamp01((u - (landU + 0.025)) / 0.13));
            var targetRatio = c.item.afterRatio || 0.32;
            var wPct = lerp(c.item.beforeRatio, targetRatio, barP) * 100;
            c.afterBarFill.style.width = wPct.toFixed(2) + '%';
            if (c.afterValEl) {
              c.afterValEl.style.opacity = labP.toFixed(3);
            }
          }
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
