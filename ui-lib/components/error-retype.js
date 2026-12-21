(function () {
  'use strict';

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOutCubic(t) { var u = 1 - clamp01(t); return 1 - u * u * u; }

  function sliceGlyphs(str, count) {
    var chars = Array.from(String(str || ''));
    var n = Math.max(0, Math.min(chars.length, count));
    return chars.slice(0, n).join('');
  }

  KF.define('error-retype', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.2, variant: 'card' },
    doc: [
      '适用：代码、AI 提示词或写作观点纠偏——打字机先打出误区半句，短暂停顿后退格删除，再重新打出正确结论。',
      '不适用：需要大段多行对比的复杂表格（请用 myth-vs-fact 或 code-diff）。',
      'props：{ wrong: 必填误区旧说法, right: 必填纠正后新说法, prefix?: 可选固定前句干, wrongTag?: 旧状态徽章(默认“常见写法”), rightTag?: 新状态徽章(默认“正确姿势”), note?: 可选底部短评, flipAt?: 可选开始删改的相对秒数 }。',
      '留空隐藏：prefix / note 留空隐藏。',
      '默认 dur：3.2s。',
      '节奏：0~32% 打出误区词，32%~44% 停顿并划掉提示，44%~58% 快速退格清空，58%~88% 打出正解并锁定。'
    ].join('\n'),
    demo: {
      at: 0.1,
      dur: 3.2,
      variant: 'card',
      props: {
        prefix: '好的提示词靠',
        wrong: '堆满三千字规则',
        right: '给清晰验收标准',
        wrongTag: '误区',
        rightTag: '正解',
        note: '先定可机检标准，模型一次就能命中'
      }
    },
    demoAlt: {
      at: 0.1,
      dur: 3.4,
      variant: 'transparent',
      props: {
        prefix: '剪辑提速不是',
        wrong: '疯狂堆叠花哨特效',
        right: '把重复工序做成脚本',
        flipAt: 1.45
      }
    },
    build: function (ctx) {
      var p = ctx.props || {};
      if (typeof p.wrong !== 'string' || !p.wrong.trim()) {
        throw new Error('[KF error-retype] props.wrong 必须是非空字符串');
      }
      if (typeof p.right !== 'string' || !p.right.trim()) {
        throw new Error('[KF error-retype] props.right 必须是非空字符串');
      }

      var flipAt = null;
      if (p.flipAt !== undefined) {
        var fVal = Number(p.flipAt);
        if (!Number.isFinite(fVal) || fVal <= 0 || fVal >= ctx.dur) {
          throw new Error('[KF error-retype] props.flipAt 必须落在 (0, dur)');
        }
        flipAt = fVal;
      }

      var wrong = p.wrong.trim();
      var right = p.right.trim();
      var wrongTag = typeof p.wrongTag === 'string' && p.wrongTag.trim() ? p.wrongTag.trim() : '常见误区';
      var rightTag = typeof p.rightTag === 'string' && p.rightTag.trim() ? p.rightTag.trim() : '正确姿势';

      var frame = ctx.el('div', 'frame');
      var card = ctx.el('div', 'card');

      var header = ctx.el('div', 'header');
      var tagEl = ctx.el('span', 'tag', wrongTag);
      header.appendChild(tagEl);
      card.appendChild(header);

      var editor = ctx.el('div', 'editor');
      if (typeof p.prefix === 'string' && p.prefix.trim()) {
        editor.appendChild(ctx.el('span', 'prefix', p.prefix.trim()));
      }
      var typedEl = ctx.el('span', 'typed', '');
      var caretEl = ctx.el('span', 'caret');
      caretEl.setAttribute('aria-hidden', 'true');
      editor.appendChild(typedEl);
      editor.appendChild(caretEl);
      card.appendChild(editor);

      var noteEl = null;
      if (typeof p.note === 'string' && p.note.trim()) {
        noteEl = ctx.el('p', 'note', p.note.trim());
        card.appendChild(noteEl);
      }

      frame.appendChild(card);
      ctx.root.appendChild(frame);

      return {
        card: card,
        tagEl: tagEl,
        editor: editor,
        typedEl: typedEl,
        caretEl: caretEl,
        noteEl: noteEl,
        wrong: wrong,
        right: right,
        wrongChars: Array.from(wrong).length,
        rightChars: Array.from(right).length,
        wrongTag: wrongTag,
        rightTag: rightTag,
        flipAt: flipAt
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var enterDur = Math.min(0.34, dur * 0.14);
      var flipAt = n.flipAt !== null ? n.flipAt : dur * 0.44;
      var typeWrongStart = enterDur * 0.45;
      var typeWrongEnd = Math.max(typeWrongStart + 0.25, flipAt * 0.72);
      var strikeStart = typeWrongEnd + (flipAt - typeWrongEnd) * 0.35;
      var eraseEnd = Math.min(dur * 0.64, flipAt + Math.max(0.24, dur * 0.14));
      var retypeEnd = Math.min(dur * 0.92, eraseEnd + Math.max(0.42, (dur - eraseEnd) * 0.76));

      var clock = { s: 0 };

      function render() {
        var s = clock.s;
        var cardP = easeOutCubic(clamp01(s / Math.max(0.08, enterDur)));
        n.card.style.opacity = cardP.toFixed(3);
        n.card.style.transform = 'translateY(' + ((1 - cardP) * 16).toFixed(2) + 'px)';

        var blinkOn = Math.floor(s * 5.2) % 2 === 0;

        if (s < flipAt) {
          var pW = clamp01((s - typeWrongStart) / Math.max(0.1, typeWrongEnd - typeWrongStart));
          var shownW = Math.round(pW * n.wrongChars);
          n.typedEl.textContent = sliceGlyphs(n.wrong, shownW);
          var isStruck = s >= strikeStart;
          n.typedEl.classList.toggle('is-wrong', isStruck);
          n.typedEl.classList.toggle('is-right', false);
          n.tagEl.textContent = n.wrongTag;
          n.tagEl.classList.toggle('is-fixed', false);
          n.editor.classList.toggle('is-fixed', false);
          n.caretEl.style.opacity = s < typeWrongEnd || blinkOn ? '1' : '0.2';
        } else if (s < eraseEnd) {
          var pE = clamp01((s - flipAt) / Math.max(0.08, eraseEnd - flipAt));
          var leftW = Math.max(0, Math.round((1 - pE) * n.wrongChars));
          n.typedEl.textContent = sliceGlyphs(n.wrong, leftW);
          n.typedEl.classList.toggle('is-wrong', true);
          n.typedEl.classList.toggle('is-right', false);
          n.tagEl.textContent = n.wrongTag;
          n.tagEl.classList.toggle('is-fixed', false);
          n.editor.classList.toggle('is-fixed', false);
          n.caretEl.style.opacity = '1';
        } else {
          var pR = clamp01((s - eraseEnd) / Math.max(0.12, retypeEnd - eraseEnd));
          var shownR = Math.round(pR * n.rightChars);
          n.typedEl.textContent = sliceGlyphs(n.right, shownR);
          n.typedEl.classList.toggle('is-wrong', false);
          n.typedEl.classList.toggle('is-right', true);
          n.tagEl.textContent = n.rightTag;
          n.tagEl.classList.toggle('is-fixed', true);
          n.editor.classList.toggle('is-fixed', true);
          n.caretEl.style.opacity = s < retypeEnd || blinkOn ? '1' : '0.18';
        }

        if (n.noteEl) {
          var noteStart = Math.max(eraseEnd + 0.15, retypeEnd - 0.15);
          var noteP = easeOutCubic(clamp01((s - noteStart) / Math.max(0.14, Math.min(0.32, dur - noteStart))));
          n.noteEl.style.opacity = noteP.toFixed(3);
          n.noteEl.style.transform = 'translateY(' + ((1 - noteP) * 10).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    }
  });
})();
