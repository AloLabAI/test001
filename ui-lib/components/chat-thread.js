/*
  kf-chat-thread：对话气泡 / AI 问答流（2–5 条气泡按 cues 或均匀节奏依次弹出）。
  适合 AI Prompt 演示、微信/职场沟通话术示范与粉丝 Q&A 模拟。
*/
(function () {
  'use strict';

  var KF = window.KF;
  if (!KF) {
    throw new Error('[KF chat-thread] 请先加载 kf.js');
  }

  var ROLES = ['user', 'assistant', 'other'];

  function fail(message) {
    throw new Error('[KF chat-thread] ' + message);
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

  function normalizeMessages(raw) {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      fail('props.messages 必填，且必须包含 2–5 条消息对象 { role, text, sender?, tag? }');
    }
    return raw.map(function (m, i) {
      if (!m || typeof m !== 'object' || Array.isArray(m)) {
        fail('props.messages[' + i + '] 必须是对象');
      }
      var role = optionalText(m.role, 'messages[' + i + '].role') || (i % 2 === 0 ? 'user' : 'assistant');
      if (ROLES.indexOf(role) === -1) {
        fail('props.messages[' + i + '].role 仅支持 ' + ROLES.join(' / ') + '，收到 ' + role);
      }
      var text = requiredText(m.text, 'messages[' + i + '].text');
      var sender = optionalText(m.sender, 'messages[' + i + '].sender');
      var tag = optionalText(m.tag, 'messages[' + i + '].tag');
      return { role: role, text: text, sender: sender, tag: tag };
    });
  }

  function validateCues(raw, count, dur) {
    if (raw === undefined || raw === null) {
      return null;
    }
    if (!Array.isArray(raw) || raw.length !== count) {
      fail('props.cues 若提供，必须与 props.messages 等长（' + count + ' 项）');
    }
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
      var v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= dur) {
        fail('props.cues[' + i + '] 必须是落在 [0, dur) 内的有限数字');
      }
      if (i > 0 && v <= out[i - 1]) {
        fail('props.cues 必须严格递增');
      }
      out.push(v);
    }
    return out;
  }

  KF.define('chat-thread', {
    variants: ['card', 'transparent'],
    defaults: { dur: 3.4, variant: 'card' },

    doc: [
      '适用：模拟 AI Prompt 提问与回复、微信/职场沟通话术示范或 Q&A 问答对话（2–5 条），约 3.4s。',
      '不适用：命令行代码输出（改用 terminal-window）或单段名人语录（改用 quote-card）。',
      'props：messages 必填 2–5 项 [{ role?: user|assistant|other, text, sender?, tag? }]（user 居右强调色，assistant/other 居左面板色）；title / status 可选（透明模式下二者均空时隐藏顶栏）；cues 可选与 messages 等长的递增秒数数组。',
      '默认 dur：3.4。variants：card（默认）/ transparent。',
      '节奏：窗口浮现 → 气泡按 cues 或均匀间隔从左/右下方向依次弹性弹出；止于终态。'
    ].join('\n'),

    demo: {
      at: 0.2,
      dur: 3.4,
      variant: 'card',
      props: {
        title: 'AI 剪辑导演助手',
        status: 'PROMPT',
        messages: [
          { role: 'user', sender: '创作者', text: '帮我把这段 30 秒口播拆成带节奏锚点的分镜表。' },
          { role: 'assistant', sender: 'AI 导演', tag: '0.8s', text: '已切分 6 个镜头：前 3 秒全屏钩子，中段切换左人右图数据卡。' },
          { role: 'user', sender: '创作者', text: '第 4 镜改成侧边三拍速弹，和语速卡齐。' },
          { role: 'assistant', sender: 'AI 导演', tag: '已同步', text: '完成！已绑定 3 个词级时间戳，点击预览即可拖动核对。' }
        ]
      }
    },

    demoAlt: {
      at: 0.4,
      dur: 3.0,
      variant: 'transparent',
      props: {
        title: '职场高情商沟通',
        messages: [
          { role: 'other', sender: '甲方', text: '这个方案能不能今晚下班前再出三版？' },
          { role: 'user', sender: '正确回复', tag: '稳住边界', text: '没问题，今晚先交付核心方向 A 确认基调，明早 10 点补全其余两版。' }
        ],
        cues: [0.35, 1.45]
      }
    },

    build: function (ctx) {
      var el = ctx.el;
      var props = ctx.props;
      var title = optionalText(props.title, 'title');
      var status = optionalText(props.status, 'status');
      var messages = normalizeMessages(props.messages);

      if (props.cues !== undefined && props.cues !== null) {
        if (!Array.isArray(props.cues) || props.cues.length !== messages.length) {
          fail('props.cues 若提供，必须与 props.messages 等长（' + messages.length + ' 项）');
        }
      }

      var frame = el('div', messages.length >= 4 ? 'frame dense' : 'frame');
      var win = el('div', 'window');

      if (title || status || ctx.variant === 'card') {
        var head = el('div', 'head');
        var headLeft = el('div', 'head-left');
        var dot = el('span', 'dot');
        dot.setAttribute('aria-hidden', 'true');
        headLeft.appendChild(dot);
        headLeft.appendChild(el('span', 'title', title || '对话演示'));
        head.appendChild(headLeft);
        if (status) {
          head.appendChild(el('span', 'status', status));
        }
        win.appendChild(head);
      }

      var body = el('div', 'body');
      var msgNodes = messages.map(function (m) {
        var isUser = m.role === 'user';
        var item = el('div', isUser ? 'msg msg-user' : 'msg msg-reply');

        if (m.sender || m.tag) {
          var meta = el('div', 'meta');
          if (m.sender) {
            meta.appendChild(el('span', 'sender', m.sender));
          }
          if (m.tag) {
            meta.appendChild(el('span', 'tag', m.tag));
          }
          item.appendChild(meta);
        }

        item.appendChild(el('div', 'bubble', m.text));
        body.appendChild(item);
        return { el: item, isUser: isUser };
      });

      win.appendChild(body);
      frame.appendChild(win);
      ctx.root.appendChild(frame);

      return {
        win: win,
        msgNodes: msgNodes
      };
    },

    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.msgNodes.length;
      var cues = validateCues(ctx.props.cues, count, dur);

      tl.fromTo(
        n.win,
        { opacity: 0, yPercent: 4, scale: 0.97 },
        { opacity: 1, yPercent: 0, scale: 1, duration: Math.min(dur * 0.16, 0.36), ease: 'power3.out' },
        at
      );

      var starts = [];
      if (cues) {
        starts = cues;
      } else {
        var first = dur * 0.14;
        var last = dur * 0.72;
        var step = count > 1 ? (last - first) / (count - 1) : 0;
        for (var i = 0; i < count; i += 1) {
          starts.push(first + i * step);
        }
      }

      n.msgNodes.forEach(function (msg, idx) {
        var s = starts[idx];
        var rem = Math.max(0.08, dur - s);
        var popDur = Math.min(dur * 0.2, 0.42, rem);
        tl.fromTo(
          msg.el,
          { opacity: 0, yPercent: 22, xPercent: msg.isUser ? 7 : -7, scale: 0.93 },
          { opacity: 1, yPercent: 0, xPercent: 0, scale: 1, duration: popDur, ease: 'back.out(1.35)' },
          at + s
        );
      });
    }
  });
})();
