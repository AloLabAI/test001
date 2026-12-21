/*
  kf-chapter-toc：章节目录与进度定位导航（3~6 节，高亮当前章节、已完成打勾、未到退暗）。
  支持可选 cues 数组按口播节奏依次扫过章节并锁定到 activeIndex。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF chapter-toc] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF chapter-toc] ' + message);
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    var trimmed = value.trim();
    return trimmed === '' ? fallback : trimmed;
  }

  function normalizeItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 6) {
      fail('props.items 必填，且必须是长度 2~6 的数组');
    }
    return raw.map(function (entry, idx) {
      var fallbackNo = (idx + 1 < 10 ? '0' : '') + String(idx + 1);
      if (typeof entry === 'string') {
        var trimmed = entry.trim();
        if (!trimmed) {
          fail('props.items[' + idx + '] 不能为空字符串');
        }
        return { no: fallbackNo, title: trimmed, sub: '' };
      }
      if (!entry || typeof entry !== 'object') {
        fail('props.items[' + idx + '] 必须是字符串或对象 { no?, title, sub? }');
      }
      if (typeof entry.title !== 'string' || entry.title.trim() === '') {
        fail('props.items[' + idx + '].title 必填，且必须是非空字符串');
      }
      var no = entry.no === undefined || entry.no === null ? fallbackNo : String(entry.no).trim() || fallbackNo;
      var sub = entry.sub === undefined || entry.sub === null ? '' : String(entry.sub).trim();
      return { no: no, title: entry.title.trim(), sub: sub };
    });
  }

  function validateActiveIndex(raw, count) {
    if (raw === undefined || raw === null) {
      return 0;
    }
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw >= count) {
      fail('props.activeIndex 必须是 [0, ' + (count - 1) + '] 范围内的整数');
    }
    return raw;
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 长度必须等于 props.items 长度（' + count + '）');
    }
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
        fail('props.cues[' + i + '] 必须是 >= 0 的有限秒数');
      }
      if (i > 0 && v <= raw[i - 1]) {
        fail('props.cues 必须严格递增');
      }
      if (typeof dur === 'number' && v >= dur) {
        fail('props.cues[' + i + '] (' + v + 's) 必须小于 dur (' + dur + 's)');
      }
    }
    return raw;
  }

  function createCheckSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-chapter-toc-check');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M3.2 8.4L6.6 11.7L13 4.8');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.3');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  KF.define('chapter-toc', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.0, variant: 'card' },

    doc: [
      '适用：长口播开场总览全片结构，或进入第 2/3/4 章时高亮当前进度定位（已完成打勾、当前高亮、后续退暗），约 3.0s。',
      '不适用：单章节纯大字转场（改用 chapter-card）或无先后关系的要点罗列（改用 beat-stack / checklist-pop）。',
      'props：items 必填 2~6 项（字符串或 { no?, title, sub? }）；activeIndex 可选整数（0-based，默认 0）；title 可选顶部标题（默认「本期目录」）；nowLabel 可选当前标记文案（默认「NOW」）；cues 可选与 items 等长的严格递增秒数数组。',
      '默认 dur：3.0。variants：card（默认完整目录卡）/ transparent（无底板叠层）。',
      '节奏：面板浮入 → 进度条展开至当前章节占比 → 目录行逐条滑入 → 当前章节亮起强调竖条、NOW 徽章与扫光。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.0,
      variant: 'card',
      props: {
        title: '本期拆解路线',
        activeIndex: 1,
        nowLabel: '当前章节',
        items: [
          { no: '01', title: '为什么 90% 的口播留不住人', sub: '前 3 秒信息密度诊断' },
          { no: '02', title: '三层动效节奏模型', sub: '定调 · 论证 · 点缀' },
          { no: '03', title: '实战分镜与自动出片', sub: '从字幕到成片全流程' },
          { no: '04', title: '避坑清单与复用模板', sub: '直接抄作业的参数表' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 2.8,
      variant: 'transparent',
      props: {
        title: 'CHAPTERS',
        activeIndex: 2,
        nowLabel: 'NOW',
        items: [
          '痛点复盘',
          '核心公式',
          '案例拆解',
          '行动建议'
        ],
        cues: [0.35, 0.72, 1.1, 1.48]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title', '本期目录');
      var nowLabel = optionalText(props.nowLabel, 'nowLabel', 'NOW');
      var items = normalizeItems(props.items);
      var activeIndex = validateActiveIndex(props.activeIndex, items.length);
      validateCues(props.cues, items.length);

      var frame = el('div', 'frame');
      var panel = el('div', 'panel');

      var head = el('div', 'head');
      head.appendChild(el('h3', 'title', title));
      head.appendChild(el('span', 'counter', (activeIndex + 1) + ' / ' + items.length));
      panel.appendChild(head);

      var rail = el('div', 'rail');
      var railFill = el('span', 'rail-fill');
      rail.appendChild(railFill);
      panel.appendChild(rail);

      var list = el('ol', 'list');
      var rows = [];
      var activeRow = null;
      var activeBar = null;
      var activeSheen = null;
      var activeNow = null;

      for (var i = 0; i < items.length; i += 1) {
        var item = items[i];
        var state = i < activeIndex ? 'is-done' : (i === activeIndex ? 'is-active' : 'is-upcoming');
        var li = el('li', 'item');
        li.classList.add(state);

        if (state === 'is-active') {
          activeBar = el('span', 'bar');
          activeBar.setAttribute('aria-hidden', 'true');
          li.appendChild(activeBar);

          activeSheen = el('span', 'sheen');
          activeSheen.setAttribute('aria-hidden', 'true');
          li.appendChild(activeSheen);
        }

        var badge = el('span', 'badge');
        if (state === 'is-done') {
          badge.appendChild(createCheckSvg());
        } else {
          badge.textContent = item.no;
        }
        li.appendChild(badge);

        var copy = el('div', 'copy');
        copy.appendChild(el('span', 'label', item.title));
        if (item.sub) {
          copy.appendChild(el('span', 'sub', item.sub));
        }
        li.appendChild(copy);

        if (state === 'is-active') {
          activeNow = el('span', 'now', nowLabel);
          li.appendChild(activeNow);
          activeRow = li;
        }

        list.appendChild(li);
        rows.push({ el: li, state: state });
      }

      panel.appendChild(list);
      frame.appendChild(panel);
      ctx.root.appendChild(frame);

      return {
        panel: panel,
        head: head,
        railFill: railFill,
        rows: rows,
        activeIndex: activeIndex,
        activeRow: activeRow,
        activeBar: activeBar,
        activeSheen: activeSheen,
        activeNow: activeNow,
        total: items.length
      };
    },

    animate: function (ctx, tl, at, dur) {
      var refs = ctx.nodes;
      var t = function (r) { return at + dur * r; };
      var d = function (r) { return dur * r; };
      var cues = validateCues(ctx.props.cues, refs.total, dur);

      var progressRatio = (refs.activeIndex + 1) / refs.total;

      tl.fromTo(
        refs.panel,
        { opacity: 0, y: 20, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: d(0.18), ease: 'power3.out' },
        at
      );

      tl.fromTo(
        refs.head,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: d(0.16), ease: 'power2.out' },
        t(0.06)
      );

      tl.fromTo(
        refs.railFill,
        { scaleX: 0 },
        { scaleX: progressRatio, duration: d(0.32), ease: 'power3.out' },
        t(0.1)
      );

      var count = refs.rows.length;
      var lastEnd = t(0.24);
      for (var i = 0; i < count; i += 1) {
        var row = refs.rows[i];
        var start = cues
          ? at + cues[i]
          : t(0.14 + (count === 1 ? 0 : (i / (count - 1)) * 0.34));
        var rowDur = Math.min(d(0.22), Math.max(0.08, at + dur - start - 0.04));
        var targetOpacity = row.state === 'is-upcoming' ? 0.56 : (row.state === 'is-done' ? 0.78 : 1);

        tl.fromTo(
          row.el,
          { opacity: 0, x: -18 },
          { opacity: targetOpacity, x: 0, duration: rowDur, ease: 'power3.out' },
          start
        );
        if (i === refs.activeIndex) {
          lastEnd = Math.min(start + rowDur * 0.55, t(0.76));
        }
      }

      if (refs.activeBar) {
        tl.fromTo(
          refs.activeBar,
          { scaleY: 0 },
          { scaleY: 1, duration: Math.min(d(0.2), at + dur - lastEnd), ease: 'power3.out' },
          lastEnd
        );
      }

      if (refs.activeNow) {
        tl.fromTo(
          refs.activeNow,
          { opacity: 0, scale: 0.8 },
          { opacity: 1, scale: 1, duration: Math.min(d(0.18), at + dur - lastEnd), ease: 'back.out(1.7)' },
          lastEnd
        );
      }

      if (refs.activeSheen) {
        var sheenStart = Math.min(lastEnd + d(0.04), t(0.74));
        var sheenDur = Math.min(d(0.24), at + dur - sheenStart);
        tl.fromTo(
          refs.activeSheen,
          { xPercent: -120, opacity: 0 },
          { xPercent: 120, opacity: 1, duration: sheenDur, ease: 'power2.inOut' },
          sheenStart
        );
      }
    }
  });
})();
