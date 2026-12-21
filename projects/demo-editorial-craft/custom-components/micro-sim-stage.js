(function () {
  'use strict';
  var KF = window.KF;
  var P = window.KFPrimitives;
  if (!KF || !P) return;

  KF.define('micro-sim-stage', {
    variants: ['default'],
    defaults: { dur: 4.4, variant: 'default' },
    doc: '演示无框顶置小标题、巨型背景水印、表单录制情景剧、实体翻页倒计时与跨品共用地平线。',
    demo: { at: 0, dur: 4.4, variant: 'default', props: {} },
    build: function (ctx) {
      var wrap = ctx.el('div', 'wrap');
      var wm = P.createGhostWatermark({ text: 'NOW', style: 'outline', sizeCqw: 22, className: 'kf-micro-sim-stage-wm' });
      wrap.appendChild(wm.el);

      var headBox = ctx.el('div', 'head');
      var head = P.createCleanHeading({
        title: '手把手演示一遍，',
        accentTitle: '自动学会工作流',
        inlineHeader: true,
      });
      headBox.appendChild(head.el);
      wrap.appendChild(headBox);

      var mainBox = ctx.el('div', 'main');
      var form = P.createFormRecordSim({
        title: 'Cloud Desktop · 实景录制',
        fields: [
          { label: '客户名称', value: '星辰科技' },
          { label: '任务目标', value: '自动整理每周数据周报' },
        ],
        submitLabel: '提交执行',
        steps: ['打开云端表单', '填写业务字段', '点击提交归档'],
        doneLabel: '✓ 固定工作流 · 已学会',
      });
      mainBox.appendChild(form.el);
      wrap.appendChild(mainBox);

      var calBox = ctx.el('div', 'cal');
      var cal = P.createFlipCalendar({ label: '出发倒计时', from: 30, to: 1, unit: '天', tone: 'danger' });
      calBox.appendChild(cal.el);
      wrap.appendChild(calBox);

      var base = P.createSharedBaseline({
        yPct: 74,
        actorLabel: '你',
        actorXPct: 24,
        ticks: [
          { xPct: 50, label: '实操录制' },
          { xPct: 76, label: '零门槛复用' },
        ],
      });
      wrap.appendChild(base.el);

      ctx.root.appendChild(wrap);
      return { wm: wm, head: head, form: form, cal: cal, base: base };
    },
    animate: function (ctx, tl, at, dur) {
      var clock = { t: 0 };
      tl.fromTo(
        clock,
        { t: 0 },
        {
          t: dur,
          duration: dur,
          ease: 'none',
          onUpdate: function () {
            var n = ctx.nodes;
            var p = dur > 0 ? clock.t / dur : 1;
            n.wm.update(1, -p * 42);
            n.head.update(clock.t, { compactP: 1, compactScale: 0.56, compactShiftY: 0 });
            n.form.update(clock.t, dur * 0.92);
            n.cal.update(Math.min(1, Math.max(0, (p - 0.15) / 0.72)));
            n.base.update(Math.min(1, p * 2.5));
          },
        },
        at
      );
    },
  });
})();
