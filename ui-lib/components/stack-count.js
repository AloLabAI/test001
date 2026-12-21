/*
  kf-stack-count：实物换算——一叠纸片越落越快摞成堆，计数同步增长，落完压一下并弹出提示胶囊（单轮）。
  节拍沿用参考母版的秒数比例：0.5s 预备 → 2.6s 落满（每张间隔按 ((i+1)/n)^0.7 递减，越落越快，
  落下的 0.3s 内空中最多 3 张）→ 落完整叠纵向压 6%（0.5s 正弦半波）→ 0.25s 后胶囊弹簧弹出。
  整段 4.0s 等比映射到外部传入的 dur；只向外部 tl 写一个时钟补间，画面全部由 onUpdate 写成。
  不使用计时器、逐帧循环、随机数、画布或布局读取。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF stack-count] 请先加载 kf.js');
  }

  var PRE = 0.5;
  var STACK = 2.6;
  var DONE = PRE + STACK;
  var ROUND = 4;
  var PRESS_FOR = 0.5;
  var PRESS_AMOUNT = 0.06;
  var FALL_FOR = 0.3;
  var FALL_LIFT = 240;
  var FLYERS = 3;
  var TAG_DELAY = 0.25;
  var SPRING_FOR = 0.65;
  var SHEET_THICKNESS = 9;
  var MAX_SHEETS = 40;

  function fail(message) {
    throw new Error('[KF stack-count] ' + message);
  }

  function optionalText(value, field, fallback) {
    if (value === undefined || value === null) {
      return fallback;
    }
    if (typeof value !== 'string') {
      fail('props.' + field + ' 必须是字符串');
    }
    return value.trim();
  }

  function requiredCount(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('props.count 必填，且必须是有限数字');
    }
    if (!Number.isInteger(value) || value < 1) {
      fail('props.count 必须是大于等于 1 的整数');
    }
    return value;
  }

  // 固定规则格式化，不依赖运行环境的区域设置。
  function formatInt(value) {
    var text = String(Math.abs(Math.round(value)));
    return (value < 0 ? '-' : '') + text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // 与参考母版同一条弹簧（阻尼 12 / 刚度 200 / 质量 1），用来做提示胶囊的过冲弹出。
  function spring(s, damping, stiffness, mass) {
    if (s <= 0) {
      return 0;
    }
    var w0 = Math.sqrt(stiffness / mass);
    var z = damping / (2 * Math.sqrt(stiffness * mass));
    if (z >= 1) {
      return 1 - Math.exp(-w0 * s) * (1 + w0 * s);
    }
    var wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * s) * (Math.cos(wd * s) + ((z * w0) / wd) * Math.sin(wd * s));
  }

  function buildIcon() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 80 60');
    svg.setAttribute('class', 'kf-stack-count-icon');
    svg.setAttribute('aria-hidden', 'true');
    var parts = [
      ['rect', { x: '4', y: '4', width: '72', height: '52', rx: '10' }],
      ['circle', { cx: '24', cy: '20', r: '7' }],
      ['path', { d: 'M6 46 L26 30 L40 40 L52 30 L74 46' }]
    ];
    parts.forEach(function (part) {
      var node = document.createElementNS(ns, part[0]);
      Object.keys(part[1]).forEach(function (key) {
        node.setAttribute(key, part[1][key]);
      });
      svg.appendChild(node);
    });
    return svg;
  }

  KF.define('stack-count', {
    variants: ['default'],
    defaults: { dur: 4, variant: 'default' },

    doc: [
      '适用：口播把数量换算成看得见的一摞实物来强调分量 / 规模 / 积累（釉片、纸张、订单、名额、零件等）；约 4s 窗口。',
      '不适用：多指标对比、明细列表。',
      'props：count 必填，≥ 1 的整数（画面最多画 40 张纸片，其余折算进计数）；unit 可选单位；label 可选计数上方小标签；tagText 可选落完后胶囊文案；unit / label / tagText 留空即隐藏。',
      '默认 dur：4。',
      '节奏：斜视投影卡片越落越快摞起（0.5s 预备 + 2.6s 落满 + 压 6% + 胶囊弹簧弹出），计数同步递增；顶面为中性渐变占位 + 内联图片图标；单轮止于胶囊弹稳，不含停留 / 退场 / 循环。'
    ].join('\n'),
    demo: {
      at: 0.2,
      dur: 4,
      variant: 'default',
      props: {
        count: 137,
        unit: '枚',
        label: '一共',
        tagText: '有了分量'
      }
    },
    demoAlt: {
      at: 0.55,
      dur: 4,
      variant: 'default',
      props: {
        count: 86,
        unit: '件',
        label: '已入库',
        tagText: '沉甸甸'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var count = requiredCount(props.count);
      var unit = optionalText(props.unit, 'unit', '');
      var label = optionalText(props.label, 'label', '');
      var tagText = optionalText(props.tagText, 'tagText', '');
      var sheetCount = Math.max(1, Math.min(MAX_SHEETS, count));

      var stage = el('div', 'stage');

      var shadow = el('div', 'shadow');
      shadow.setAttribute('aria-hidden', 'true');
      stage.appendChild(shadow);

      var sheets = [];
      for (var i = 0; i < sheetCount; i += 1) {
        var sheet = el('div', 'sheet');
        sheet.setAttribute('aria-hidden', 'true');
        var card = el('div', 'card');
        var face = el('div', 'face');
        face.appendChild(buildIcon());
        card.appendChild(face);
        sheet.appendChild(card);
        stage.appendChild(sheet);
        sheets.push({ el: sheet, top: false, opacity: -1, transform: '' });
      }

      var info = el('div', 'info');
      var labelEl = el('div', 'label', label);
      labelEl.hidden = label === '';
      info.appendChild(labelEl);
      var countRow = el('div', 'count');
      var valueEl = el('span', 'value', '0');
      countRow.appendChild(valueEl);
      var unitEl = el('span', 'unit', unit);
      unitEl.hidden = unit === '';
      countRow.appendChild(unitEl);
      info.appendChild(countRow);
      stage.appendChild(info);

      var tag = el('div', 'tag', tagText);
      tag.hidden = tagText === '';
      stage.appendChild(tag);

      ctx.root.appendChild(stage);

      return {
        sheetCount: sheetCount,
        sheets: sheets,
        shadow: shadow,
        value: valueEl,
        tag: tag,
        hasTag: tagText !== ''
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var total = ctx.props.count;
      var sheetCount = n.sheetCount;
      var clock = { u: 0 };
      var lastValue = -1;

      function landAt(i) {
        return PRE + STACK * Math.pow((i + 1) / sheetCount, 0.7);
      }

      function update() {
        var u = clock.u;
        if (u < 0) {
          u = 0;
        }
        if (u > ROUND) {
          u = ROUND;
        }

        var press = u > DONE
          ? 1 - PRESS_AMOUNT * Math.sin(Math.min(1, (u - DONE) / PRESS_FOR) * Math.PI)
          : 1;

        var landed = 0;
        var i;
        for (i = 0; i < sheetCount; i += 1) {
          if (u >= landAt(i)) {
            landed = i + 1;
          }
        }

        n.shadow.style.opacity = landed > 0 || u > PRE ? '1' : '0';

        // 压一下时，整叠沿 y 轴以落点 OY 为中心纵向缩放：把缩放折进投影矩阵的 b / d。
        var b = (-0.296 * press).toFixed(4);
        var d = (0.439 * press).toFixed(4);

        for (i = 0; i < sheetCount; i += 1) {
          var s = n.sheets[i];
          var z = 0;
          var alpha = 0;
          var top = false;
          var visible = false;

          if (i < landed) {
            z = i * SHEET_THICKNESS * press;
            alpha = 1;
            top = i === landed - 1;
            visible = true;
          } else if (i < landed + FLYERS) {
            var la = landAt(i);
            var fall = (u - (la - FALL_FOR)) / FALL_FOR;
            if (fall > 0) {
              if (fall > 1) {
                fall = 1;
              }
              fall = fall * fall;   // 越落越快
              z = i * SHEET_THICKNESS * press + (1 - fall) * FALL_LIFT;
              alpha = Math.min(1, fall * 2.5);
              top = true;
              visible = true;
            }
          }

          if (!visible) {
            if (s.opacity !== 0) {
              s.el.style.opacity = '0';
              s.opacity = 0;
            }
            if (s.top) {
              s.el.classList.remove('kf-stack-count-top');
              s.top = false;
            }
            continue;
          }

          var transform =
            'translate(calc(var(--kf-stack-count-ox) * var(--kf-stack-count-u)), ' +
            'calc((var(--kf-stack-count-oy) - ' + z.toFixed(2) + ') * var(--kf-stack-count-u))) ' +
            'matrix(0.829, ' + b + ', 0.559, ' + d + ', 0, 0)';
          if (s.transform !== transform) {
            s.el.style.transform = transform;
            s.transform = transform;
          }
          var alphaText = alpha >= 1 ? '1' : alpha.toFixed(3);
          if (s.opacity !== alphaText) {
            s.el.style.opacity = alphaText;
            s.opacity = alphaText;
          }
          if (s.top !== top) {
            s.el.classList.toggle('kf-stack-count-top', top);
            s.top = top;
          }
        }

        var shown = Math.round((landed / sheetCount) * total);
        if (shown !== lastValue) {
          lastValue = shown;
          n.value.textContent = formatInt(shown);
        }

        if (n.hasTag) {
          var st = u - DONE - TAG_DELAY;
          var p = 0;
          if (st > 0) {
            p = st >= SPRING_FOR ? 1 : spring(st, 12, 200, 1);
          }
          n.tag.style.opacity = Math.min(1, p * 2).toFixed(3);
          n.tag.style.transform = 'translate(-50%, -50%) scale(' + (0.6 + 0.4 * p).toFixed(4) + ')';
        }
      }

      tl.fromTo(
        clock,
        { u: 0 },
        {
          u: ROUND,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            update();
          }
        },
        at
      );

      update();
    }
  });
})();
