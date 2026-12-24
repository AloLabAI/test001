/*
  kf-audio-wave-overlay：人声节拍频谱与关键词标签叠层（纯数学确定性波形，可任意倒拖）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF audio-wave-overlay] 请先加载 kf.js');
  }

  function fail(msg) {
    throw new Error('[KF audio-wave-overlay] ' + msg);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeOutCubic(t) {
    var u = 1 - clamp01(t);
    return 1 - u * u * u;
  }

  function requiredText(v, field) {
    if (typeof v !== 'string' || v.trim() === '') fail('props.' + field + ' 必填且非空');
    return v.trim();
  }

  function optionalText(v, field, fallback) {
    if (v === undefined || v === null) return fallback;
    if (typeof v !== 'string') fail('props.' + field + ' 必须是字符串');
    return v.trim();
  }

  function validateCues(raw, dur) {
    if (raw === undefined || raw === null) return null;
    if (!Array.isArray(raw) || raw.length === 0) fail('props.cues 必须是非空数字数组');
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > dur) {
        fail('props.cues[' + i + '] 必须是 0–dur 之间的有限数字');
      }
      if (i > 0 && v <= out[i - 1]) fail('props.cues 必须严格递增');
      out.push(v);
    }
    return out;
  }

  KF.define('audio-wave-overlay', {
    variants: ['overlay', 'card'],
    defaults: { dur: 2.4, variant: 'overlay' },

    doc: [
      '适用：口播讲到人声节奏、声画同步、配音配乐、播客质感或情绪高潮时，在真人负空间或 sidecar 侧栏叠加实时确定性频谱跳动与要点胶囊。',
      '不适用：静态纯数字对比或长篇列表。',
      'props：title 必填主标题；kicker 可选眉标；tags 可选 1–6 条短词标签；bars 可选 12–36 整数（默认 22）；energy 可选 0–1 归一化能量序列（缺省使用确定性多频声波）；cues 可选递增秒数数组控制 tags 依次点亮。',
      '默认 dur：2.4。',
      '节奏：主标题与胶囊依次弹亮，底部频谱柱随时间轴连续确定性跃动，零静止死等。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.4,
      variant: 'overlay',
      props: {
        kicker: '全部都跟着',
        title: '人声节奏',
        tags: ['字卡', '截图', '运镜', '字幕', '音效'],
        bars: 22
      }
    },

    demoAlt: {
      at: 0.15,
      dur: 2.4,
      variant: 'card',
      props: {
        kicker: 'VOICE SYNC',
        title: '踩点剪辑 + 声画同步',
        tags: ['自动闪避', '重音卡点', '母带响度'],
        bars: 18
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = requiredText(props.title, 'title');
      var kicker = optionalText(props.kicker, 'kicker', '');
      var barsCount = props.bars === undefined ? 22 : props.bars;
      if (!Number.isInteger(barsCount) || barsCount < 12 || barsCount > 36) {
        fail('props.bars 必须是 12–36 的整数');
      }

      var tags = [];
      if (props.tags !== undefined && props.tags !== null) {
        if (!Array.isArray(props.tags) || props.tags.length > 6) {
          fail('props.tags 必须是最多 6 项的字符串数组');
        }
        for (var t = 0; t < props.tags.length; t += 1) {
          if (typeof props.tags[t] !== 'string' || !props.tags[t].trim()) {
            fail('props.tags[' + t + '] 必须是非空字符串');
          }
          tags.push(props.tags[t].trim());
        }
      }

      var energy = null;
      if (props.energy !== undefined && props.energy !== null) {
        if (!Array.isArray(props.energy) || props.energy.length === 0) {
          fail('props.energy 必须是非空数字数组');
        }
        energy = props.energy.map(function (v, idx) {
          if (typeof v !== 'number' || !Number.isFinite(v)) fail('props.energy[' + idx + '] 必须是有限数字');
          return clamp01(v);
        });
      }

      var stage = el('div', 'stage');
      var box = el('div', 'box');
      var kickerEl = el('div', 'kicker', kicker);
      kickerEl.hidden = !kicker;
      box.appendChild(kickerEl);
      box.appendChild(el('div', 'title', title));

      var tagsWrap = el('div', 'tags');
      tagsWrap.hidden = tags.length === 0;
      var tagEls = [];
      for (var i = 0; i < tags.length; i += 1) {
        var tEl = el('span', 'tag', tags[i]);
        tagsWrap.appendChild(tEl);
        tagEls.push(tEl);
      }
      box.appendChild(tagsWrap);

      var barsWrap = el('div', 'bars');
      var barEls = [];
      for (var b = 0; b < barsCount; b += 1) {
        var bEl = el('span', b % 3 === 0 ? 'bar is-soft' : 'bar');
        barsWrap.appendChild(bEl);
        barEls.push(bEl);
      }
      box.appendChild(barsWrap);
      stage.appendChild(box);
      ctx.root.appendChild(stage);

      return {
        box: box,
        tagEls: tagEls,
        barEls: barEls,
        energy: energy
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var cues = validateCues(ctx.props.cues, dur);
      var clock = { u: 0 };

      function render() {
        var u = clamp01(clock.u);
        var localSec = u * dur;
        var inP = easeOutCubic(clamp01(u / 0.2));

        n.box.style.opacity = inP.toFixed(3);
        n.box.style.transform = 'translateY(' + ((1 - inP) * 16).toFixed(2) + 'px)';

        var tagCount = n.tagEls.length;
        var activeTag = -1;
        if (tagCount > 0) {
          if (cues && cues.length > 0) {
            for (var q = 0; q < cues.length; q += 1) {
              if (localSec >= cues[q]) activeTag = Math.min(tagCount - 1, q);
            }
          } else {
            activeTag = Math.min(tagCount - 1, Math.floor(clamp01((u - 0.14) / 0.72) * tagCount));
          }
          for (var ti = 0; ti < tagCount; ti += 1) {
            var tStart = cues && cues[ti] !== undefined ? cues[ti] / Math.max(0.01, dur) : 0.1 + (ti / tagCount) * 0.42;
            var tp = easeOutCubic(clamp01((u - tStart) / 0.16));
            n.tagEls[ti].style.opacity = tp.toFixed(3);
            n.tagEls[ti].style.transform = 'translateY(' + ((1 - tp) * 8).toFixed(2) + 'px)';
            n.tagEls[ti].classList.toggle('is-lit', ti === activeTag && tp > 0.5);
          }
        }

        // 确定性能量包络 + 多频谐波（100% 可倒拖）
        var globalEnv = 1;
        if (n.energy && n.energy.length > 0) {
          var ePos = u * (n.energy.length - 1);
          var eLo = Math.floor(ePos);
          var eHi = Math.min(n.energy.length - 1, eLo + 1);
          var eFrac = ePos - eLo;
          globalEnv = 0.35 + 0.65 * (n.energy[eLo] + (n.energy[eHi] - n.energy[eLo]) * eFrac);
        }

        var count = n.barEls.length;
        for (var bi = 0; bi < count; bi += 1) {
          var normX = bi / Math.max(1, count - 1);
          var bell = 0.45 + 0.55 * Math.sin(normX * Math.PI);
          var wave =
            0.48 +
            0.28 * Math.sin(localSec * 7.8 + bi * 0.72) +
            0.22 * Math.cos(localSec * 12.6 - bi * 1.15);
          var h = Math.max(0.12, Math.min(1, wave * bell * globalEnv * inP));
          n.barEls[bi].style.transform = 'scaleY(' + h.toFixed(3) + ')';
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
      render();
    }
  });
})();
