/*
  kf-spec-fill：维度拆解卡（移植并重构自 cyxj-hyperframes/spec-fill，MIT License）。
  卡片浮现 → 标题升起 → 2–6 行维度键先依次立起 → 各行右侧视觉标签/样张/标尺依次弹起填入。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF spec-fill] 请先加载 kf.js');
  }

  var VALID_KINDS = { tags: true, scale: true, meter: true, rule: true };

  function fail(message) {
    throw new Error('[KF spec-fill] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null || value === '') {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function validateRows(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) {
      fail('props.rows 必填，且必须是包含 2–6 项的数组');
    }
    return raw.map(function (row, i) {
      if (!row || typeof row !== 'object') {
        fail('props.rows[' + i + '] 必须是对象');
      }
      var key = requiredText(row.key, 'rows[' + i + '].key');
      var kind = row.kind === undefined ? 'tags' : row.kind;
      if (typeof kind !== 'string' || !VALID_KINDS[kind]) {
        fail('props.rows[' + i + '].kind 只能是 tags | scale | meter | rule');
      }
      var value = optionalText(row.value, 'rows[' + i + '].value');
      var chips = [];
      if (row.chips !== undefined && row.chips !== null) {
        if (!Array.isArray(row.chips) || row.chips.length < 1 || row.chips.length > 3) {
          fail('props.rows[' + i + '].chips 必须是包含 1–3 项非空字符串的数组');
        }
        chips = row.chips.map(function (c, j) {
          return requiredText(c, 'rows[' + i + '].chips[' + j + ']');
        });
      }
      var level = 82;
      if (row.level !== undefined && row.level !== null) {
        if (typeof row.level !== 'number' || !isFinite(row.level) || row.level < 10 || row.level > 100) {
          fail('props.rows[' + i + '].level 必须是 10–100 的有限数字');
        }
        level = row.level;
      }

      if (kind === 'tags' && chips.length === 0 && !value) {
        fail('props.rows[' + i + '] 在 kind="tags" 时必须提供 chips 或 value');
      }
      if (kind === 'rule' && !value) {
        fail('props.rows[' + i + '] 在 kind="rule" 时必须提供 value');
      }
      if (kind === 'scale' && chips.length === 0) {
        chips = ['A', 'A', 'A'];
      }
      if (kind === 'tags' && chips.length === 0 && value) {
        chips = [value];
      }

      return {
        key: key,
        kind: kind,
        value: value,
        chips: chips,
        level: level
      };
    });
  }

  KF.define('spec-fill', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：把一个抽象对象、设计稿、产品、技术栈或方法论拆解成 2–6 个维度并逐行填入规格值，约 3.4s。',
      '不适用：纯勾选行动项（改用 checklist-pop）或 A/B 双栏正反对比（改用 comparison-split）。',
      'props：title 必填字符串；eyebrow 可选眉标（留空隐藏）；rows 必填 2–6 项对象：',
      '  { key, kind?: "tags"|"scale"|"meter"|"rule", chips?: string[1..3], value?: string, level?: 10..100 }。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：卡片擦入 → 标题升起 → 全部维度 key 先依次立起 → 各行右侧芯片/样张/标尺依次弹起填满；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        eyebrow: 'DESIGN SPEC',
        title: '视觉系统四维拆解',
        rows: [
          { key: '色彩令牌', kind: 'tags', chips: ['底色', '强调色', '描边'] },
          { key: '字号层级', kind: 'scale', chips: ['A', 'A', 'A'] },
          { key: '版面留白', kind: 'meter', level: 88, value: '3 栏节奏' },
          { key: '间距栅格', kind: 'rule', value: '8 · 16 · 24' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.4,
      variant: 'transparent',
      props: {
        eyebrow: 'ARCHITECTURE',
        title: '一条口播片的技术栈',
        rows: [
          { key: '脚本分镜', kind: 'tags', chips: ['SRT 对齐', '节奏卡点'] },
          { key: '动效组件', kind: 'tags', chips: ['零硬编码', '双比例'] },
          { key: '渲染管线', kind: 'meter', level: 94, value: '30fps 确定性' },
          { key: '输出规范', kind: 'rule', value: '1080p · H.264' }
        ]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var eyebrow = optionalText(props.eyebrow, 'eyebrow');
      var rows = validateRows(props.rows);

      var frame = el('div', 'frame');
      var card = el('div', 'card');

      var head = el('div', 'head');
      var eyebrowEl = null;
      if (eyebrow) {
        eyebrowEl = el('p', 'eyebrow', eyebrow);
        head.appendChild(eyebrowEl);
      }
      var titleEl = el('h2', 'title');
      var titleText = el('span', 'title-text', title);
      titleEl.appendChild(titleText);
      head.appendChild(titleEl);
      card.appendChild(head);

      var rowsWrap = el('div', 'rows');
      var rowNodes = rows.map(function (r) {
        var rowEl = el('div', 'row');
        var keyEl = el('span', 'key', r.key);
        var valEl = el('div', 'val');
        var items = [];
        var bars = [];
        var ruleBox = null;
        var ruleText = null;

        if (r.kind === 'tags') {
          r.chips.forEach(function (chipText, idx) {
            var chip = el('span', 'chip', chipText);
            if (idx === 0) {
              chip.classList.add('kf-spec-fill-chip-hot');
            }
            valEl.appendChild(chip);
            items.push(chip);
          });
        } else if (r.kind === 'scale') {
          var scaleWrap = el('div', 'scale-wrap');
          var roles = ['scale-lg', 'scale-md', 'scale-sm'];
          r.chips.forEach(function (label, idx) {
            var sEl = el('span', roles[Math.min(idx, roles.length - 1)], label);
            scaleWrap.appendChild(sEl);
            items.push(sEl);
          });
          valEl.appendChild(scaleWrap);
        } else if (r.kind === 'meter') {
          var meterWrap = el('div', 'meter-wrap');
          var barsBox = el('div', 'bars');
          var ratios = [r.level / 100, Math.max(0.28, (r.level * 0.72) / 100), Math.max(0.2, (r.level * 0.48) / 100)];
          ratios.forEach(function (ratio, idx) {
            var track = el('span', 'bar-track');
            var fill = el('span', 'bar-fill');
            if (idx === 0) {
              fill.classList.add('kf-spec-fill-bar-fill-accent');
            }
            track.appendChild(fill);
            barsBox.appendChild(track);
            bars.push({ el: fill, ratio: ratio });
          });
          meterWrap.appendChild(barsBox);
          if (r.value) {
            var mVal = el('span', 'meter-val', r.value);
            meterWrap.appendChild(mVal);
            items.push(mVal);
          }
          valEl.appendChild(meterWrap);
        } else {
          var ruleWrap = el('div', 'rule-wrap');
          ruleBox = el('span', 'rule-box');
          ruleText = el('span', 'rule-text', r.value);
          ruleWrap.appendChild(ruleBox);
          ruleWrap.appendChild(ruleText);
          valEl.appendChild(ruleWrap);
        }

        rowEl.appendChild(keyEl);
        rowEl.appendChild(valEl);
        rowsWrap.appendChild(rowEl);

        return {
          kind: r.kind,
          rowEl: rowEl,
          items: items,
          bars: bars,
          ruleBox: ruleBox,
          ruleText: ruleText
        };
      });

      card.appendChild(rowsWrap);
      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        eyebrowEl: eyebrowEl,
        titleText: titleText,
        rowNodes: rowNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.rowNodes.length;

      function t(r) { return at + dur * r; }
      function d(r) { return dur * r; }

      // 1. 卡片浮现与标题升起
      tl.fromTo(
        n.card,
        { opacity: 0, x: 24 },
        { opacity: 1, x: 0, duration: d(0.16), ease: 'power3.out' },
        t(0)
      );

      if (n.eyebrowEl) {
        tl.fromTo(
          n.eyebrowEl,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: d(0.14), ease: 'power2.out' },
          t(0.05)
        );
      }

      tl.fromTo(
        n.titleText,
        { yPercent: 105 },
        { yPercent: 0, duration: d(0.18), ease: 'expo.out' },
        t(0.06)
      );

      // 2. 维度行骨架先依次立起（只显 key，右侧芯片尚处于隐藏初始态）
      var rowStep = count > 1 ? 0.16 / (count - 1) : 0;
      n.rowNodes.forEach(function (rn, i) {
        tl.fromTo(
          rn.rowEl,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: d(0.14), ease: 'power3.out' },
          t(0.16 + i * rowStep)
        );
      });

      // 3. 右侧规格值逐行弹起填充
      var fillBase = 0.4;
      var fillSpan = 0.42;
      var fillStep = count > 1 ? fillSpan / (count - 1) : 0;

      n.rowNodes.forEach(function (rn, i) {
        var s = fillBase + i * fillStep;

        if (rn.kind === 'tags') {
          rn.items.forEach(function (chip, j) {
            tl.fromTo(
              chip,
              { opacity: 0, scale: 0.65 },
              { opacity: 1, scale: 1, duration: d(0.13), ease: 'back.out(1.7)' },
              t(Math.min(0.88, s + j * 0.03))
            );
          });
        } else if (rn.kind === 'scale') {
          rn.items.forEach(function (sEl, j) {
            tl.fromTo(
              sEl,
              { opacity: 0, y: 12 },
              { opacity: 1, y: 0, duration: d(0.13), ease: 'back.out(1.6)' },
              t(Math.min(0.88, s + j * 0.03))
            );
          });
        } else if (rn.kind === 'meter') {
          rn.bars.forEach(function (bar, j) {
            tl.fromTo(
              bar.el,
              { scaleX: 0 },
              { scaleX: bar.ratio, duration: d(0.15), ease: 'expo.out' },
              t(Math.min(0.86, s + j * 0.025))
            );
          });
          rn.items.forEach(function (mVal) {
            tl.fromTo(
              mVal,
              { opacity: 0, x: -8 },
              { opacity: 1, x: 0, duration: d(0.12), ease: 'power2.out' },
              t(Math.min(0.88, s + 0.05))
            );
          });
        } else {
          if (rn.ruleBox) {
            tl.fromTo(
              rn.ruleBox,
              { opacity: 0, scale: 0.6 },
              { opacity: 1, scale: 1, duration: d(0.13), ease: 'back.out(1.7)' },
              t(s)
            );
          }
          if (rn.ruleText) {
            tl.fromTo(
              rn.ruleText,
              { opacity: 0, x: -10 },
              { opacity: 1, x: 0, duration: d(0.12), ease: 'power2.out' },
              t(Math.min(0.88, s + 0.04))
            );
          }
        }
      });
    }
  });
})();
