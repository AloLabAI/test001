/*
  kf-beat-stack：侧边负空间多拍速弹条（支持可选 cues 口播节拍对齐）。
  节奏：眉标滑入 → 左侧进度轨逐拍推进 → 2–5 条拍卡按 cues 或均匀节拍依次弹入、焦点扫光并切换已锁定态。
  严格确定性：全部动画写入外部暂停态 tl，颜色切换采用静态双层 opacity 交叉淡入，兼容倒拖与任意跳转。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF beat-stack] 请先加载 kf.js');
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function fail(message) {
    throw new Error('[KF beat-stack] ' + message);
  }

  function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim() === '') {
      fail('props.' + field + ' 必填，且必须是非空字符串');
    }
    return value.trim();
  }

  function optionalText(value, field) {
    if (value === undefined || value === null) {
      return '';
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function normalizeItems(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      fail('props.items 必填，且必须包含 2–5 项');
    }
    return raw.map(function (entry, i) {
      var idxLabel = i < 9 ? '0' + (i + 1) : String(i + 1);
      if (typeof entry === 'string') {
        return {
          no: idxLabel,
          title: requiredText(entry, 'items[' + i + ']'),
          sub: '',
          tag: ''
        };
      }
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        fail('props.items[' + i + '] 必须是非空字符串或对象 { title, sub?, no?, tag? }');
      }
      var title = requiredText(entry.title, 'items[' + i + '].title');
      var no = optionalText(entry.no, 'items[' + i + '].no') || idxLabel;
      var sub = optionalText(entry.sub, 'items[' + i + '].sub');
      var tag = optionalText(entry.tag, 'items[' + i + '].tag');
      return { no: no, title: title, sub: sub, tag: tag };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 若提供，必须是与 props.items 等长（' + count + ' 项）的有限秒数数组');
    }
    var cues = [];
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        fail('props.cues[' + i + '] 必须是有限数字');
      }
      if (v < 0 || v >= dur) {
        fail('props.cues[' + i + '] 必须落在 [0, dur) 区间内，收到 ' + v + '（dur=' + dur + '）');
      }
      if (i > 0 && v <= cues[i - 1]) {
        fail('props.cues 必须按严格递增顺序排列，第 ' + i + ' 项 ' + v + ' 不大于前一项 ' + cues[i - 1]);
      }
      cues.push(v);
    }
    return cues;
  }

  function computeBeatTimes(cues, count, dur) {
    if (cues) {
      return cues;
    }
    var startFrac = 0.1;
    var endFrac = count === 2 ? 0.52 : 0.7;
    var step = count > 1 ? (endFrac - startFrac) / (count - 1) : 0;
    var out = [];
    for (var i = 0; i < count; i += 1) {
      out.push(dur * (startFrac + i * step));
    }
    return out;
  }

  function createCheckSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'kf-beat-stack-check-svg');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M3.2 8.4L6.5 11.6L12.8 4.8');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.3');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  KF.define('beat-stack', {
    variants: ['overlay', 'card', 'transparent'],
    defaults: { dur: 2.6, variant: 'overlay' },

    doc: [
      '适用：口播连续报出 2–5 个并列要点、功能或快节奏节拍词（如「字幕、动效、BGM」），在全屏人像侧边负空间（overlay-left / overlay-right）或分屏中逐拍弹入并切换当前焦点态，约 2.6s。',
      '不适用：长篇说明书、超过 5 项的明细表、需要多维度横评的内容（改用 checklist-pop / num-list / vs-table）。',
      'props：items 必填 2–5 项（支持字符串数组，或对象数组 [{ title, sub?, no?, tag? }]）；kicker 可选眉标字符串（留空隐藏）；cues 可选与 items 等长的严格递增有限秒数数组（相对 at，落在 [0, dur)），用于精准对齐口播词时间戳，未传时按默认均匀节拍推进。',
      '默认 dur：2.6。variants：overlay（默认，无外底板、每拍独立浮卡，适合侧边负空间叠层）/ card（带整体收纳面板）/ transparent（极致通透无卡片底）。',
      '节奏：可选眉标淡入 → 左侧进度轨随每拍阶梯推进 → 拍卡逐条从左弹入并触发焦点光环与斜向扫光 → 下一拍亮起时上一拍平滑转为已锁定态；单轮止于终态，不含退场。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 2.6,
      variant: 'overlay',
      props: {
        kicker: 'AUTO PIPELINE · 03 拍同步',
        items: [
          { title: '智能字幕', sub: '自动断行与重点词高亮', tag: 'SYNC' },
          { title: '匹配动效', sub: '按口播语义直出分镜', tag: 'AUTO' },
          { title: '成片导出', sub: '离线确定性逐帧渲染', tag: 'LOCK' }
        ]
      }
    },

    demoAlt: {
      at: 0.35,
      dur: 3.0,
      variant: 'card',
      props: {
        kicker: '爆款口播四拍',
        items: [
          '前 3 秒抛反常识钩子',
          '用数据建立信任感',
          '三步法讲透解决方案',
          '结尾明确行动指令'
        ],
        cues: [0.22, 0.86, 1.52, 2.18]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var kicker = optionalText(props.kicker, 'kicker');
      var items = normalizeItems(props.items);

      // 在写 DOM 前校验 cues 结构与非负递增性（上限 dur 在 animate 再做精确范围校验）
      if (props.cues !== undefined && props.cues !== null) {
        if (!Array.isArray(props.cues) || props.cues.length !== items.length) {
          fail('props.cues 若提供，必须是与 props.items 等长（' + items.length + ' 项）的有限秒数数组');
        }
        for (var ci = 0; ci < props.cues.length; ci += 1) {
          var cv = props.cues[ci];
          if (typeof cv !== 'number' || !Number.isFinite(cv) || cv < 0) {
            fail('props.cues[' + ci + '] 必须是非负有限数字');
          }
          if (ci > 0 && cv <= props.cues[ci - 1]) {
            fail('props.cues 必须按严格递增顺序排列');
          }
        }
      }

      var frame = el('div', items.length >= 4 ? 'frame dense' : 'frame');
      var shell = el('div', 'shell');

      var head = null;
      if (kicker) {
        head = el('div', 'head');
        var dot = el('span', 'dot');
        dot.setAttribute('aria-hidden', 'true');
        head.appendChild(dot);
        head.appendChild(el('span', 'kicker', kicker));
        shell.appendChild(head);
      }

      var list = el('div', 'list');
      var rail = el('div', 'rail');
      rail.setAttribute('aria-hidden', 'true');
      var railFill = el('div', 'rail-fill');
      rail.appendChild(railFill);
      list.appendChild(rail);

      var rows = items.map(function (it) {
        var row = el('div', 'item');

        var doneRing = el('span', 'item-done');
        doneRing.setAttribute('aria-hidden', 'true');
        var hotRing = el('span', 'item-hot');
        hotRing.setAttribute('aria-hidden', 'true');
        row.appendChild(doneRing);
        row.appendChild(hotRing);

        var sheenWrap = el('span', 'sheen-wrap');
        sheenWrap.setAttribute('aria-hidden', 'true');
        var sheen = el('span', 'sheen');
        sheenWrap.appendChild(sheen);
        row.appendChild(sheenWrap);

        var no = el('div', 'no');
        var noBase = el('span', 'no-base', it.no);
        var noHot = el('span', 'no-hot', it.no);
        noHot.setAttribute('aria-hidden', 'true');
        noHot.setAttribute('data-layout-ignore', 'true');
        no.appendChild(noBase);
        no.appendChild(noHot);
        row.appendChild(no);

        var copy = el('div', 'copy');
        copy.appendChild(el('div', 'title', it.title));
        if (it.sub) {
          copy.appendChild(el('div', 'sub', it.sub));
        }
        row.appendChild(copy);

        var tagHotBg = null;
        var tagHotText = null;
        var checkHot = null;

        if (it.tag) {
          var tag = el('span', 'tag');
          tagHotBg = el('span', 'tag-hot-bg');
          tagHotBg.setAttribute('aria-hidden', 'true');
          var tagBase = el('span', 'tag-base', it.tag);
          tagHotText = el('span', 'tag-hot', it.tag);
          tagHotText.setAttribute('aria-hidden', 'true');
          tagHotText.setAttribute('data-layout-ignore', 'true');
          tag.appendChild(tagHotBg);
          tag.appendChild(tagBase);
          tag.appendChild(tagHotText);
          row.appendChild(tag);
        } else {
          var check = el('span', 'check');
          check.setAttribute('aria-hidden', 'true');
          checkHot = el('span', 'check-hot');
          checkHot.appendChild(createCheckSvg());
          check.appendChild(checkHot);
          row.appendChild(check);
        }

        list.appendChild(row);
        return {
          row: row,
          doneRing: doneRing,
          hotRing: hotRing,
          sheen: sheen,
          noHot: noHot,
          tagHotBg: tagHotBg,
          tagHotText: tagHotText,
          checkHot: checkHot
        };
      });

      shell.appendChild(list);
      frame.appendChild(shell);
      ctx.root.appendChild(frame);

      return {
        shell: shell,
        head: head,
        rail: rail,
        railFill: railFill,
        rows: rows
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.rows.length;
      var cues = validateCues(ctx.props.cues, count, dur);
      var beats = computeBeatTimes(cues, count, dur);
      var firstBeat = beats[0];

      // card 变体外面板先落位
      if (ctx.variant === 'card') {
        var panelDur = Math.max(0.14, Math.min(dur * 0.18, firstBeat > 0.08 ? firstBeat + 0.12 : dur * 0.16));
        tl.fromTo(
          n.shell,
          { opacity: 0, yPercent: 4, scale: 0.97 },
          { opacity: 1, yPercent: 0, scale: 1, duration: panelDur, ease: 'power3.out' },
          at
        );
      }

      // 眉标与左侧底轨入场
      var introDur = Math.max(0.14, Math.min(0.28, dur * 0.14));
      if (n.head) {
        tl.fromTo(
          n.head,
          { opacity: 0, xPercent: -12 },
          { opacity: 1, xPercent: 0, duration: introDur, ease: 'power3.out' },
          at
        );
      }

      tl.fromTo(
        n.rail,
        { opacity: 0, scaleY: 0.25 },
        { opacity: 1, scaleY: 1, duration: Math.min(0.26, dur * 0.16), ease: 'power2.out' },
        at + Math.min(firstBeat * 0.5, dur * 0.04)
      );

      // 逐拍弹入 + 轨道阶梯推进 + 焦点切换（所有补间严格约束在 [at, at + dur] 内）
      for (var i = 0; i < count; i += 1) {
        var r = n.rows[i];
        var beatOffset = beats[i];
        var beatStart = at + beatOffset;
        var nextOffset = i < count - 1 ? beats[i + 1] : dur;
        var windowSpan = Math.max(0.06, nextOffset - beatOffset);
        var remaining = Math.max(0.04, dur - beatOffset);
        var enterDur = Math.min(0.32, Math.max(0.12, windowSpan * 0.62), remaining);

        // 拍卡弹性推入并进入微放大焦点态
        tl.fromTo(
          r.row,
          { opacity: 0, xPercent: -10, scale: 0.94 },
          { opacity: 1, xPercent: 0, scale: 1.018, duration: enterDur, ease: 'back.out(1.35)' },
          beatStart
        );

        // 焦点强调边框与实心编号点亮
        var hotInDur = Math.min(0.16, enterDur * 0.7);
        tl.fromTo(
          [r.hotRing, r.noHot],
          { opacity: 0 },
          { opacity: 1, duration: hotInDur, ease: 'power2.out' },
          beatStart
        );

        // 标签或勾选图标高亮
        var badgeDelay = Math.min(enterDur * 0.25, Math.max(0, remaining - hotInDur));
        var badgeTargets = [];
        if (r.tagHotBg) badgeTargets.push(r.tagHotBg);
        if (r.tagHotText) badgeTargets.push(r.tagHotText);
        if (badgeTargets.length) {
          tl.fromTo(
            badgeTargets,
            { opacity: 0 },
            { opacity: 1, duration: Math.min(hotInDur, remaining - badgeDelay), ease: 'power2.out' },
            beatStart + badgeDelay
          );
        }
        if (r.checkHot) {
          var checkDelay = Math.min(enterDur * 0.35, Math.max(0, remaining - 0.06));
          var checkDur = Math.min(0.2, enterDur * 0.75, Math.max(0.04, remaining - checkDelay));
          tl.fromTo(
            r.checkHot,
            { opacity: 0, scale: 0.55 },
            { opacity: 1, scale: 1, duration: checkDur, ease: 'back.out(1.7)' },
            beatStart + checkDelay
          );
        }

        // 斜向扫光横掠拍卡（起点与终点均 opacity: 0，零闪烁、零越界）
        var sheenDelay = Math.min(0.04, enterDur * 0.2);
        var sheenMaxDur = remaining - sheenDelay;
        if (sheenMaxDur >= 0.14) {
          var sheenDur = Math.min(0.4, sheenMaxDur);
          var sheenRise = sheenDur * 0.35;
          var sheenFade = sheenDur - sheenRise;
          tl.fromTo(
            r.sheen,
            { opacity: 0, xPercent: 0 },
            { opacity: 0.9, xPercent: 165, duration: sheenRise, ease: 'power1.out' },
            beatStart + sheenDelay
          );
          tl.to(
            r.sheen,
            { opacity: 0, xPercent: 420, duration: sheenFade, ease: 'power2.out' },
            beatStart + sheenDelay + sheenRise
          );
        }

        // 左侧纵向轨道阶梯推进
        var targetFill = (i + 1) / count;
        var railStepDur = Math.min(0.28, enterDur);
        if (i === 0) {
          tl.fromTo(
            n.railFill,
            { scaleY: 0 },
            { scaleY: targetFill, duration: railStepDur, ease: 'power2.out' },
            beatStart
          );
        } else {
          tl.to(
            n.railFill,
            { scaleY: targetFill, duration: railStepDur, ease: 'power2.out' },
            beatStart
          );
        }

        // 下一拍开始（或末拍收尾）时，本拍从焦点态平稳退回已锁定态
        var settleOffset;
        if (i < count - 1) {
          settleOffset = Math.max(beatOffset + enterDur, nextOffset);
        } else {
          settleOffset = Math.max(beatOffset + enterDur, dur - Math.min(0.22, Math.max(0.08, (remaining - enterDur) * 0.5)));
        }

        if (settleOffset >= beatOffset + enterDur - 0.001 && settleOffset < dur - 0.01) {
          var settleDur = i < count - 1
            ? Math.min(0.22, Math.max(0.05, dur - settleOffset))
            : Math.max(0.04, dur - settleOffset);
          tl.to(
            r.row,
            { scale: 1, duration: settleDur, ease: 'power2.out' },
            at + settleOffset
          );
          if (i < count - 1) {
            tl.to(
              r.hotRing,
              { opacity: 0, duration: settleDur, ease: 'sine.out' },
              at + settleOffset
            );
            tl.to(
              r.noHot,
              { opacity: 0, duration: settleDur, ease: 'sine.out' },
              at + settleOffset
            );
            tl.fromTo(
              r.doneRing,
              { opacity: 0 },
              { opacity: 1, duration: settleDur, ease: 'sine.out', immediateRender: false },
              at + settleOffset
            );
          }
        }
      }
    }
  });
})();
