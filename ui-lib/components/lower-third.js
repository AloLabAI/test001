/*
  kf-lower-third：人物身份 / 专业术语 / 来源出处底栏角标（单轮）。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF lower-third] 请先加载 kf.js');
  }

  function fail(message) {
    throw new Error('[KF lower-third] ' + message);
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

  KF.define('lower-third', {
    variants: ['card', 'transparent'],
    defaults: { dur: 2.2, variant: 'card' },

    doc: [
      '适用：主讲人首次自我介绍、提及嘉宾姓名、或口播抛出专业术语/概念名词做简短注释（约 2.2s）。',
      '不适用：大段解释、数据对比。',
      'props：name 必填非空字符串（人名或术语名）；role 可选头衔/一句话解释；tag 可选徽章短标（如 主讲人 / 概念 / 来源）；留空即隐藏。variants 支持 card（默认实体名片）与 transparent（无底板通透版）；具体画幅落位由上层 AI 通过 slotPlacement 决定。',
      '默认 dur：2.2。',
      '节奏：强调色竖条向上伸展 → 卡片向右滑出 → 名称与副说明错峰浮现，止于清晰终态。'
    ].join('\n'),

    demo: {
      at: 0.15,
      dur: 2.2,
      variant: 'card',
      props: {
        tag: '主讲人',
        name: '林深 · 产品架构师',
        role: '10 年音视频与 AI 工作流实战经验'
      }
    },

    demoAlt: {
      at: 0.25,
      dur: 2.2,
      variant: 'transparent',
      props: {
        tag: '术语注释',
        name: 'Design Tokens',
        role: '将配色、字体与圆角抽离为全局语义变量的设计约束体系'
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;

      var name = requiredText(props.name, 'name');
      var role = optionalText(props.role, 'role');
      var tag = optionalText(props.tag, 'tag');

      var frame = el('div', 'frame');
      var wrap = el('div', 'wrap');

      var anchor = el('span', 'anchor');
      anchor.setAttribute('aria-hidden', 'true');
      wrap.appendChild(anchor);

      var card = el('div', 'card');
      var top = el('div', 'top');

      var tagEl = el('span', 'tag', tag);
      tagEl.hidden = tag === '';
      top.appendChild(tagEl);

      var nameEl = el('span', 'name', name);
      top.appendChild(nameEl);
      card.appendChild(top);

      var roleEl = el('div', 'role', role);
      roleEl.hidden = role === '';
      card.appendChild(roleEl);

      wrap.appendChild(card);
      frame.appendChild(wrap);
      ctx.root.appendChild(frame);

      return {
        anchor: anchor,
        card: card,
        name: nameEl,
        role: roleEl,
        hasRole: role !== ''
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var t = function (ratio) { return at + dur * ratio; };
      var s = function (ratio) { return dur * ratio; };

      tl.fromTo(
        n.anchor,
        { scaleY: 0 },
        { scaleY: 1, duration: s(0.24), ease: 'expo.out' },
        t(0)
      );

      tl.fromTo(
        n.card,
        { opacity: 0, xPercent: -10 },
        { opacity: 1, xPercent: 0, duration: s(0.32), ease: 'power3.out' },
        t(0.1)
      );

      tl.fromTo(
        n.name,
        { opacity: 0, yPercent: 20 },
        { opacity: 1, yPercent: 0, duration: s(0.26), ease: 'power2.out' },
        t(0.2)
      );

      if (n.hasRole) {
        tl.fromTo(
          n.role,
          { opacity: 0, yPercent: 22 },
          { opacity: 1, yPercent: 0, duration: s(0.28), ease: 'power2.out' },
          t(0.32)
        );
      }
    }
  });
})();
