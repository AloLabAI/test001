import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  emitPrimitivesCss,
  emitPrimitivesJs,
} from '../packages/compiler/src/index.ts';

function loadFullMitSandbox() {
  class MockStyle {
    [k: string]: string;
  }
  const byId = new Map<string, MockElement>();
  class MockClassList {
    private el: MockElement;
    constructor(el: MockElement) {
      this.el = el;
    }
    private tokens(): string[] {
      return this.el.className.split(/\s+/).filter(Boolean);
    }
    add(...names: string[]) {
      const set = new Set(this.tokens());
      for (const n of names) if (n) set.add(n);
      this.el.className = Array.from(set).join(' ');
    }
    remove(...names: string[]) {
      const rem = new Set(names);
      this.el.className = this.tokens().filter((t) => !rem.has(t)).join(' ');
    }
    toggle(name: string, force?: boolean) {
      const has = this.contains(name);
      const next = force === undefined ? !has : Boolean(force);
      if (next) this.add(name);
      else this.remove(name);
      return next;
    }
    contains(name: string) {
      return this.tokens().includes(name);
    }
  }
  class MockElement {
    nodeType = 1;
    tagName: string;
    className = '';
    textContent = '';
    innerHTML = '';
    src = '';
    alt = '';
    hidden = false;
    style = new MockStyle();
    classList: MockClassList;
    attrs: Record<string, string> = {};
    children: any[] = [];
    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
      this.classList = new MockClassList(this);
    }
    get childNodes() {
      return this.children;
    }
    get firstChild(): any {
      return this.children[0] ?? null;
    }
    setAttribute(k: string, v: string) {
      this.attrs[k] = String(v);
      if (k === 'id') byId.set(String(v), this);
    }
    getAttribute(k: string) {
      return this.attrs[k] ?? null;
    }
    appendChild(child: any) {
      this.children.push(child);
      return child;
    }
    remove() {}
    insertBefore(child: any, ref: any) {
      const idx = ref ? this.children.indexOf(ref) : -1;
      if (idx >= 0) this.children.splice(idx, 0, child);
      else this.children.push(child);
      return child;
    }
    querySelector(sel: string): MockElement | null {
      const wantClass = sel.startsWith('.') ? sel.slice(1) : null;
      const wantTag = !wantClass ? sel.toUpperCase() : null;
      for (const ch of this.children) {
        if (ch.nodeType !== 1) continue;
        if (wantClass && ch.classList.contains(wantClass)) return ch;
        if (wantTag && ch.tagName === wantTag) return ch;
        const found = ch.querySelector(sel);
        if (found) return found;
      }
      return null;
    }
  }

  const body = new MockElement('body');
  const sandbox: Record<string, unknown> = {
    window: {},
    __STUDIO_MASCOT_SRC__: 'assets/studio-mascot.svg',
    document: {
      body,
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
      createTextNode: (txt: string) => ({ nodeType: 3, textContent: String(txt) }),
    },
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Map,
    Set,
    Error,
    TypeError,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const rootDir = process.cwd();
  vm.runInNewContext(
    fs.readFileSync(path.join(rootDir, 'packages/runtime/kf-timeline.js'), 'utf8'),
    sandbox,
    { filename: 'packages/runtime/kf-timeline.js' },
  );
  vm.runInNewContext(emitPrimitivesJs(), sandbox, { filename: 'packages/runtime/primitives/bundle.js' });
  for (const rel of ['ui-lib/kf.js', 'ui-lib/components/clean-heading.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(rootDir, rel), 'utf8'), sandbox, { filename: rel });
  }

  return {
    KFTimeline: sandbox.KFTimeline as any,
    KFPrimitives: sandbox.KFPrimitives as any,
    KF: sandbox.KF as any,
    MockElement,
  };
}

test('ui-lib clean-heading registers cleanly, supports hero/header/centered frameless variants, cues validation, and backward-seek determinism', () => {
  const { KFTimeline, KF, MockElement } = loadFullMitSandbox();

  assert.equal(typeof KF['clean-heading'], 'function');
  const info = KF.info('clean-heading');
  assert.deepEqual(Array.from(info.variants), ['hero', 'header', 'centered']);
  assert.equal(info.defaultVariant, 'hero');

  // 1. Hero variant (2-line frameless display title + kicker + subtitle)
  const tl1 = KFTimeline.timeline({ paused: true });
  const slot1 = new MockElement('div');
  const root1 = KF['clean-heading']({
    id: 'ch-hero',
    mount: slot1,
    tl: tl1,
    at: 0,
    dur: 2.2,
    ratio: '16:9',
    variant: 'hero',
    props: {
      kicker: 'DEEP REVIEW',
      title: 'Personal Agent',
      accentTitle: '深度盘点',
      subtitle: 'Muse、Grok Bot、Dots 到底选哪个？',
    },
  });

  const title1 = root1.querySelector('.kf-clean-heading-title');
  const accent1 = root1.querySelector('.kf-clean-heading-accent-line');
  const sub1 = root1.querySelector('.kf-clean-heading-sub');
  assert.ok(title1 && accent1 && sub1);
  assert.equal(title1.textContent, 'Personal Agent');
  assert.equal(accent1.textContent, '深度盘点');
  assert.equal(sub1.hidden, false);

  tl1.seek(2.2);
  const endTransform = title1.style.transform ?? '';
  assert.equal(Number(sub1.style.opacity), 1);
  tl1.seek(0);
  const startTransform = title1.style.transform ?? '';
  assert.notEqual(startTransform, endTransform);
  tl1.seek(2.2);
  assert.equal(title1.style.transform, endTransform);

  // 2. Header variant (single-line compact heading with inline accentWord)
  const tl2 = KFTimeline.timeline({ paused: true });
  const slot2 = new MockElement('div');
  const root2 = KF['clean-heading']({
    id: 'ch-header',
    mount: slot2,
    tl: tl2,
    at: 0,
    dur: 2.0,
    ratio: '16:9',
    variant: 'header',
    props: {
      title: '最近很火的 3 款海外产品',
      accentWord: '3 款海外产品',
      cues: [0.05, 0.2],
    },
  });
  const emSpan = root2.querySelector('.kf-clean-heading-em');
  assert.ok(emSpan);
  assert.equal(emSpan.textContent, '3 款海外产品');

  // 3. Invalid non-ascending cues should throw
  const tlBad = KFTimeline.timeline({ paused: true });
  assert.throws(() => {
    KF['clean-heading']({
      id: 'ch-bad',
      mount: new MockElement('div'),
      tl: tlBad,
      at: 0,
      dur: 2.0,
      ratio: '16:9',
      variant: 'centered',
      props: { title: '测试', cues: [0.8, 0.3] },
    });
  }, /升序/);

  // 4. Token-lint check on both clean-heading.css & modular primitives CSS (zero raw colors/fonts/keyframes)
  const cssTargets = [
    { rel: 'ui-lib/components/clean-heading.css', raw: fs.readFileSync(path.join(process.cwd(), 'ui-lib/components/clean-heading.css'), 'utf8') },
    { rel: 'packages/runtime/primitives/*.css', raw: emitPrimitivesCss() },
  ];
  for (const { rel, raw } of cssTargets) {
    const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), `${rel} must not contain raw hex colors`);
    assert.ok(!/\b(?:rgba?|hsla?)\s*\(/i.test(css), `${rel} must not contain raw rgb/hsl colors`);
    assert.ok(!/@keyframes\b/i.test(css), `${rel} must not contain CSS @keyframes`);
  }
});

test('KFPrimitives v1.2+ supports modular createEditorialOverlay blocks and all 7 new micro-simulation primitives', () => {
  const { KFPrimitives } = loadFullMitSandbox();
  assert.ok(/^1\.[2-9]\./.test(KFPrimitives.version), `expected KFPrimitives >= 1.2.0, got ${KFPrimitives.version}`);

  // 1. Modular createEditorialOverlay (eyebrowBar + all block types)
  const ed = KFPrimitives.createEditorialOverlay({
    eyebrow: 'PRICE & ACCESS',
    subHeading: '价格与门槛',
    subHeadingSoft: '小结',
    blocks: [
      { type: 'heading', text: '没有绝对的好坏', accentWord: '好坏', size: 'lg' },
      { type: 'strike-pill', prefix: '告别', text: '等你提问的聊天框' },
      { type: 'tiles', label: 'BLEND INTO LIFE', items: ['衣', '食', '住', '行'], tone: 'warning' },
      {
        type: 'matrix-rows',
        rows: [
          { index: '01', name: 'Muse', badges: [{ text: '免费', tone: 'success' }, { text: '需网络', tone: 'danger' }] },
          { index: '02', name: 'Grok', badges: [{ text: '免网络', tone: 'success' }, { text: '需付费', tone: 'warning' }] },
        ],
        stamp: { text: '不建议', tone: 'danger' },
      },
      { type: 'dim-badges', items: ['WhatsApp', 'Stripe', 'Slack'], verdictText: '国内日常用不到' },
      { type: 'punchline', text: '还给真正的生活', accentWord: '真正的生活', tone: 'warning' },
      { type: 'cta-trio', items: [{ label: '关注', icon: 'follow' }, { label: '收藏', icon: 'star' }], nextPill: '正片开始' },
    ],
  });
  ed.update(0);
  assert.equal(ed.headerEl.style.opacity, '0.000');
  ed.update(5.0);
  assert.equal(ed.headerEl.style.opacity, '1.000');
  assert.equal(ed.blockCtrls.length, 7);
  assert.equal(ed.blockCtrls[0].el.style.opacity, '1.000');

  // 2. createCleanHeading continuous hero -> compact header morph
  const ch = KFPrimitives.createCleanHeading({
    kicker: 'DEEP REVIEW',
    title: 'Personal Agent',
    accentTitle: '深度盘点',
    subtitle: '到底选哪个？',
  });
  ch.update(1.0, { compactP: 0 });
  assert.equal(ch.el.classList.contains('is-inline'), false);
  assert.equal(ch.kickerEl.style.opacity, '1.000');
  ch.update(2.0, { compactP: 1 });
  assert.equal(ch.el.classList.contains('is-inline'), true);
  assert.equal(ch.kickerEl.style.opacity, '0.000');
  ch.setContent({ title: '最近很火的 3 款产品', accentWord: '3 款产品' });
  assert.ok(ch.titleEl.querySelector('.kfp-clean-head-em'));

  // 3. createSharedBaseline
  const base = KFPrimitives.createSharedBaseline({ yPct: 84, actorLabel: '你', ticks: [{ xPct: 50, label: '门槛 = 0' }] });
  base.update(1);
  assert.equal(base.el.style.opacity, '1.000');
  assert.equal(base.tickEls.length, 1);

  // 4. createFormRecordSim
  const form = KFPrimitives.createFormRecordSim({
    title: 'Cloud Desktop',
    fields: [{ label: '客户名称', value: '星辰科技' }, { label: '需求', value: '每周周报' }],
    steps: ['打开表单', '填写信息', '点击提交'],
    doneLabel: '✓ 已学会',
  });
  form.update(0, 4.0);
  assert.equal(form.doneEl.style.opacity, '0.000');
  form.update(4.0, 4.0);
  assert.equal(form.doneEl.style.opacity, '1.000');
  assert.equal(form.stepEls[2].style.opacity, '1.000');

  // 5. createLiveChatSync
  const chat = KFPrimitives.createLiveChatSync({
    items: [
      { title: '自动砍价', userText: '帮我砍价', replyText: '已降价', resultTag: '¥1200 → ¥1000' },
      { title: '退订会员', userText: '退订闲置会员', replyText: '已退订', resultTag: '省 ¥45/月' },
    ],
  });
  chat.update(0, 4.0);
  assert.equal(chat.listNodes[0].check.style.opacity, '0.000');
  chat.update(3.5, 4.0);
  assert.equal(chat.listNodes[1].check.style.opacity, '1.000');

  // 6. createFlipCalendar
  const cal = KFPrimitives.createFlipCalendar({ label: '出发倒计时', from: 30, to: 1, unit: '天' });
  cal.update(0);
  assert.equal(cal.numEl.textContent, '30');
  cal.update(1);
  assert.equal(cal.numEl.textContent, '1');

  // 7. createGhostWatermark
  const wm = KFPrimitives.createGhostWatermark({ text: 'PAST', style: 'outline' });
  wm.update(0.8, -120);
  assert.equal(wm.el.style.transform, 'translateX(-120.0px)');
  assert.equal(wm.el.getAttribute('aria-hidden'), 'true');

  // 8. createCommentCta (auto-loads __STUDIO_MASCOT_SRC__ + types question)
  const cta = KFPrimitives.createCommentCta({
    question: '你最想让 AI 接管哪件麻烦事？',
    signOff: '我是测试频道',
    nextBadge: '下期再见',
  });
  cta.update(0.05, 3.6);
  assert.equal(cta.questionEl.textContent, '');
  cta.update(2.4, 3.6);
  assert.equal(cta.questionEl.textContent, '你最想让 AI 接管哪件麻烦事？');
  assert.ok(cta.mascotWrap.children.length > 0);
  assert.equal(cta.footEl.style.opacity, '1.000');
});

test('compiler auto-infers page-peel for full->pip-canvas, supports rack-focus & clean-heading overlay placement, and emits valid JS', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-batch6-'));
  const assetsDir = path.join(tmpDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(path.join(assetsDir, 'a-roll.mp4'), Buffer.from('00000018667479706d703432', 'hex'));

  const project = ProjectConfigSchema.parse({
    projectId: 'batch6-unit',
    title: 'Batch 6 Transition & Heading Test',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/sub.srt',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-light',
    motionEngine: 'mit',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.56, y: 0.34 },
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'batch6-unit',
    sourceSrt: 'assets/sub.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0, endSec: 3, text: '欢迎来到无框标题测试' },
      { index: 2, startSec: 3, endSec: 6, text: '先切回真人左栏总结' },
      { index: 3, startSec: 6, endSec: 9, text: '翻页进入白板情景剧' },
      { index: 4, startSec: 9, endSec: 12, text: '景深变焦穿镜收尾' },
    ],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'batch6-unit',
    title: 'Batch 6 Transition & Heading Test',
    aspectRatio: '16:9',
    themeId: 'tech-light',
    durationSec: 12,
    approvedByUser: true,
    directorNotes: ['验证 clean-heading、page-peel 自动推断与 rack-focus 编译'],
    stageChrome: { enabled: true, brandLabel: 'Studio', topicLabel: 'Batch 6', showChapters: true },
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 3,
        chapter: '01 开场',
        transcriptExcerpt: '欢迎来到无框标题测试',
        visualSubject: '无背景双色封面大标题',
        speakerLayout: 'pip-canvas',
        layoutRationale: '全出血浅白画布搭配无背景大标题',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'clean-heading',
          variant: 'hero',
          props: { kicker: 'DEEP REVIEW', title: 'Personal Agent', accentTitle: '深度盘点' },
          motionRationale: '无框双色主标开场',
        },
      },
      {
        id: 'seg-02',
        startSec: 3,
        endSec: 6,
        chapter: '02 锚点',
        transcriptExcerpt: '先切回真人左栏总结',
        visualSubject: '真人负空间无框标题',
        speakerLayout: 'full-center',
        layoutRationale: '真人出镜做阶段锚点',
        cameraMove: 'slow-push',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'clean-heading',
          variant: 'header',
          props: { title: '核心结论', accentWord: '结论' },
          motionRationale: '验证 clean-heading 在全屏自动落 overlay-left',
        },
      },
      {
        id: 'seg-03',
        startSec: 6,
        endSec: 9,
        chapter: '03 翻页白板',
        transcriptExcerpt: '翻页进入白板情景剧',
        visualSubject: '自动触发 page-peel 翻页进白板',
        speakerLayout: 'pip-canvas',
        layoutRationale: '从全屏真人自动翻页切入白板',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'clean-heading',
          variant: 'centered',
          exitEffect: 'rack-focus',
          props: { title: '翻页揭幕', accentTitle: '景深退场' },
          overlays: [
            {
              mode: 'library',
              componentId: 'clean-heading',
              variant: 'header',
              props: { title: '顶置副标' },
            },
          ],
          motionRationale: '验证自动 page-peel 与 rack-focus 退场',
        },
      },
      {
        id: 'seg-04',
        startSec: 9,
        endSec: 12,
        chapter: '04 收尾',
        transcriptExcerpt: '景深变焦穿镜收尾',
        visualSubject: 'rack-focus 入镜收尾',
        speakerLayout: 'pip-canvas',
        layoutRationale: '景深聚焦落位片尾',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'clean-heading',
          variant: 'centered',
          enterEffect: 'rack-focus',
          props: { title: '欢迎在评论区聊聊' },
          motionRationale: '验证 rack-focus 入场模糊归零',
        },
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  const seg02Clip = timeline.bRollTrack.find((c) => c.segmentId === 'seg-02')!;
  const seg03Clip = timeline.bRollTrack.find((c) => c.segmentId === 'seg-03' && c.slotPlacement === 'primary')!;
  const seg03Sec = timeline.bRollTrack.find((c) => c.segmentId === 'seg-03' && c.role === 'overlay')!;
  const seg04Clip = timeline.bRollTrack.find((c) => c.segmentId === 'seg-04')!;

  assert.equal(seg02Clip.slotPlacement, 'overlay-left');
  assert.equal(seg03Clip.enterEffect, 'page-peel');
  assert.equal(seg03Clip.exitEffect, 'rack-focus');
  assert.equal(seg03Sec.slotPlacement, 'overlay-top');
  assert.equal(seg04Clip.enterEffect, 'rack-focus');

  const res = compileTimelineToHyperFrames({
    studioRoot: process.cwd(),
    projectDir: tmpDir,
    timeline,
  });

  const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
  const html = fs.readFileSync(path.join(res.outDir, 'index.html'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(stageJs), 'compiled stage.js must be syntactically valid JS');
  assert.ok(html.includes('id="layer-transitions"'));
  assert.ok(html.includes('ui-lib/components/clean-heading.js'));
  assert.ok(!html.includes('gsap.min.js'));
  assert.ok(stageJs.includes('attachPagePeel'));
  assert.ok(stageJs.includes('blur(10px)'));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
