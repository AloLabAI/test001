/*
  kf-daw-waveform-editor：macOS 音频波形编辑器 + 同步字幕轨 + 错词修正脉冲。
  纯确定性 timeline clock 驱动（MIT MiniTimeline 与 GSAP 双引擎一致）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF daw-waveform-editor] 请先加载 kf.js');
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }

  KF.define('daw-waveform-editor', {
    variants: ['editor', 'compact'],
    defaults: { dur: 4.8, variant: 'editor' },

    doc: [
      '适用：配音、声音克隆、字幕自动对齐与读错词自动修复演示；约 4.8s 窗口。',
      '不适用：纯单数字 KPI、长篇静态文本。',
      'props：title 可选窗口标题；badges 可选顶部标签数组（最多 3 个）；clips 可选底部对齐字幕块数组 [{ tc, text }]（最多 5 项）；envelope 可选 0..1 归一化能量数组；fix 可选错词修正 { wrong, right, note? }。',
      '默认 dur：4.8。',
      '节奏：窗口浮现 → 播放头匀速扫过 48 根波形并逐格点亮 → 同步激活底部字幕块 → 尾段弹出错词修正条。'
    ].join('\n'),

    demo: {
      at: 0.1,
      dur: 4.8,
      variant: 'editor',
      props: {
        title: 'final-audio-v1.wav · 字幕按稿自动对齐',
        badges: ['声音复刻 · 我的音色', '字幕自动对齐'],
        clips: [
          { tc: '00:52', text: '配音和字幕' },
          { tc: '00:54', text: '复刻我的声音' },
          { tc: '00:56', text: '字幕自动对齐' },
          { tc: '00:58', text: '读错自动修掉' }
        ],
        fix: { wrong: 'FradTalk', right: 'FredTalk', note: '已自动重生成' }
      }
    },

    demoAlt: {
      at: 0.1,
      dur: 3.6,
      variant: 'compact',
      props: {
        title: 'voice-sync.wav',
        badges: ['自动降噪', '对齐完成'],
        fix: { wrong: '漏字 2 处', right: '全部对齐' }
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props || {};
      var title = typeof props.title === 'string' && props.title.trim() ? props.title.trim() : 'audio-track.wav';
      var badges = Array.isArray(props.badges) ? props.badges.slice(0, 3) : [];
      var clips = Array.isArray(props.clips) ? props.clips.slice(0, 5) : [];
      var env = Array.isArray(props.envelope) && props.envelope.length > 0 ? props.envelope : null;
      var fix = props.fix && typeof props.fix === 'object' ? props.fix : null;

      var frame = el('div', 'frame');
      var win = el('div', 'win');

      var bar = el('div', 'bar');
      var dots = el('span', 'dots');
      dots.appendChild(el('span', 'dot is-accent'));
      dots.appendChild(el('span', 'dot'));
      dots.appendChild(el('span', 'dot'));
      bar.appendChild(dots);
      bar.appendChild(el('span', 'title', title));
      win.appendChild(bar);

      var body = el('div', 'body');
      if (badges.length > 0) {
        var bRow = el('div', 'badges');
        for (var bi = 0; bi < badges.length; bi += 1) {
          bRow.appendChild(el('span', bi === 0 ? 'badge is-primary' : 'badge', String(badges[bi])));
        }
        body.appendChild(bRow);
      }

      var waveBox = el('div', 'wavebox');
      var barCount = 48;
      var barEls = [];
      for (var i = 0; i < barCount; i += 1) {
        var hRatio;
        if (env) {
          var eIdx = Math.min(env.length - 1, Math.floor((i / barCount) * env.length));
          hRatio = clamp01(Number(env[eIdx]) || 0.25);
        } else {
          hRatio = 0.22 + 0.68 * Math.abs(Math.sin(i * 0.42) * Math.cos(i * 0.17 + 0.5));
        }
        var wb = el('span', 'wbar');
        wb.style.height = (14 + hRatio * 74).toFixed(1) + '%';
        waveBox.appendChild(wb);
        barEls.push(wb);
      }
      var playhead = el('div', 'playhead');
      waveBox.appendChild(playhead);
      body.appendChild(waveBox);

      var clipEls = [];
      if (clips.length > 0) {
        var cRow = el('div', 'clips');
        for (var ci = 0; ci < clips.length; ci += 1) {
          var cItem = clips[ci] || {};
          var cEl = el('div', 'clip');
          if (cItem.tc) cEl.appendChild(el('div', 'tc', String(cItem.tc)));
          cEl.appendChild(el('div', 'ctxt', String(cItem.text || '')));
          cRow.appendChild(cEl);
          clipEls.push(cEl);
        }
        body.appendChild(cRow);
      }

      var fixEl = null;
      if (fix && fix.wrong && fix.right) {
        fixEl = el('div', 'fix');
        var mainFix = el('div', 'fix-main');
        mainFix.appendChild(el('span', 'wrong', String(fix.wrong)));
        mainFix.appendChild(el('span', 'arrow', '→'));
        mainFix.appendChild(el('span', 'right', String(fix.right)));
        fixEl.appendChild(mainFix);
        if (fix.note) fixEl.appendChild(el('span', 'note', String(fix.note)));
        body.appendChild(fixEl);
      }

      win.appendChild(body);
      frame.appendChild(win);
      ctx.root.appendChild(frame);

      return { win: win, barEls: barEls, playhead: playhead, clipEls: clipEls, fixEl: fixEl };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var winP = easeOutCubic(clamp01(s / Math.min(0.42, dur * 0.2)));
        n.win.style.opacity = winP.toFixed(3);
        n.win.style.transform = 'translateY(' + ((1 - winP) * 18).toFixed(2) + 'px) scale(' + (0.96 + 0.04 * winP).toFixed(4) + ')';

        var sweepP = clamp01((s - 0.18) / Math.max(0.2, dur - 0.36));
        n.playhead.style.left = (sweepP * 100).toFixed(2) + '%';

        var playedCount = Math.floor(sweepP * n.barEls.length);
        for (var i = 0; i < n.barEls.length; i += 1) {
          n.barEls[i].classList.toggle('is-played', i <= playedCount);
        }

        if (n.clipEls.length > 0) {
          var activeIdx = Math.min(n.clipEls.length - 1, Math.floor(sweepP * n.clipEls.length));
          for (var c = 0; c < n.clipEls.length; c += 1) {
            n.clipEls[c].classList.toggle('is-active', c <= activeIdx);
          }
        }

        if (n.fixEl) {
          var fixAt = dur * 0.68;
          var fp = easeOutCubic(clamp01((s - fixAt) / 0.34));
          n.fixEl.style.opacity = fp.toFixed(3);
          n.fixEl.style.transform = 'translateY(' + ((1 - fp) * 10).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
