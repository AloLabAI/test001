import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  buildProjectComponentCandidates,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  emitPrimitivesJs,
  formatComponentCandidatesMarkdown,
  recommendComponentsForWindow,
  recommendMediaCameraMode,
} from '@studio/compiler';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

function createMiniDom() {
  class FakeClassList {
    el: FakeEl;
    constructor(el: FakeEl) { this.el = el; }
    private tokens(): string[] { return this.el.className.split(/\s+/).filter(Boolean); }
    toggle(cls: string, force?: boolean): boolean {
      const set = new Set(this.tokens());
      const next = force === undefined ? !set.has(cls) : Boolean(force);
      if (next) set.add(cls);
      else set.delete(cls);
      this.el.className = Array.from(set).join(' ');
      return next;
    }
    add(cls: string) { this.toggle(cls, true); }
    remove(cls: string) { this.toggle(cls, false); }
  }

  class FakeEl {
    nodeType = 1;
    tagName: string;
    id = '';
    className = '';
    hidden = false;
    textContent = '';
    src = '';
    alt = '';
    attrs: Record<string, string> = {};
    style: Record<string, any> = { setProperty(k: string, v: string) { this[k] = v; } };
    children: FakeEl[] = [];
    parentElement: FakeEl | null = null;
    classList: FakeClassList;

    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
      this.classList = new FakeClassList(this);
    }
    appendChild(child: FakeEl) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    setAttribute(k: string, v: string) {
      if (k === 'class') this.className = String(v);
      else if (k === 'id') this.id = String(v);
      else this.attrs[k] = String(v);
    }
    getAttribute(k: string) {
      if (k === 'class') return this.className;
      if (k === 'id') return this.id;
      return this.attrs[k] ?? null;
    }
    querySelectorAll() { return []; }
    querySelector() { return null; }
  }

  const document = {
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    createTextNode: (text: string) => {
      const node = new FakeEl('#text');
      node.textContent = String(text);
      return node;
    },
    getElementById: () => null,
    querySelectorAll: () => [],
  };

  function snap(node: FakeEl): any {
    const cleanStyle: Record<string, string> = {};
    for (const [k, v] of Object.entries(node.style)) {
      if (typeof v === 'string' && v !== '' && k !== 'setProperty') cleanStyle[k] = v;
    }
    return {
      tag: node.tagName,
      cls: node.className,
      text: node.textContent,
      attrs: node.attrs,
      style: cleanStyle,
      children: node.children.map(snap),
    };
  }

  return { document, FakeEl, snap };
}

function bootFullRuntime() {
  const { document, FakeEl, snap } = createMiniDom();
  const sandbox: Record<string, any> = {
    document,
    console,
    Math,
    Number,
    Object,
    Array,
    String,
    Boolean,
    Set,
    Map,
    Error,
    RegExp,
    JSON,
    isFinite,
    parseInt,
    performance: { now: () => 0 },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const load = (relPath: string) => {
    vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, relPath), 'utf8'), sandbox, { filename: relPath });
  };
  load('packages/runtime/kf-timeline.js');
  load('ui-lib/kf.js');
  for (const file of fs.readdirSync(path.join(STUDIO_ROOT, 'ui-lib', 'components')).sort()) {
    if (file.endsWith('.js') && file !== 'sample.js') {
      load(`ui-lib/components/${file}`);
    }
  }
  vm.runInContext(emitPrimitivesJs(), sandbox, { filename: 'primitives-bundle.js' });

  return { sandbox, FakeEl, snap };
}

test('Batch 16-1: all upgraded ui-lib semantic variants & presets seek deterministically forward and backward', () => {
  const { sandbox, FakeEl, snap } = bootFullRuntime();

  const cases: Array<{ name: string; variant: string; props: Record<string, unknown> }> = [
    { name: 'clean-heading', variant: 'hero', props: { title: '把复杂讲简单', accentWord: '简单', reveal: 'baseline-grow', emphasisStyle: 'serif-contrast' } },
    { name: 'clean-heading', variant: 'centered', props: { title: '电影感主标题', reveal: 'cinematic-focus' } },
    { name: 'clean-heading', variant: 'centered', props: { title: '轻快逐字顶起', reveal: 'wave-rise' } },
    { name: 'kinetic-phrase', variant: 'serif-contrast', props: { lead: '核心其实是节奏', accentWord: '节奏', accent: '而非特效数量' } },
    { name: 'annotation-cue', variant: 'callout', props: { label: '关键参数区', sub: 'SPEC 01', direction: 'right' } },
    { name: 'annotation-cue', variant: 'ink-underline', props: { label: '暖手账墨迹下划线', sub: 'NOTE' } },
    {
      name: 'line-chart',
      variant: 'card',
      props: {
        title: '拐点分段推演',
        xLabels: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'],
        series: [{ name: '优化方案', values: [20, 26, 32, 48, 65, 84] }],
        historySplitIndex: 2,
        branchSeries: { name: '保守路径', values: [32, 35, 38, 40], label: '保守 40%' },
        bands: [{ fromIndex: 2, toIndex: 5, label: '跃升期' }],
      },
    },
    { name: 'terminal-window', variant: 'macro-follow', props: { command: 'npm run compile -- ep01 --workers 1', lines: [{ kind: 'done', text: 'compiled' }] } },
    {
      name: 'chat-thread',
      variant: 'live-flow',
      props: {
        title: '实况沟通',
        messages: [
          { role: 'user', text: '把这句改得更有张力', reaction: '👍' },
          { role: 'assistant', text: '已切为无衬线+衬线反差重音', reaction: '✨' },
        ],
      },
    },
    {
      name: 'io-pipeline',
      variant: 'converge',
      props: {
        title: '多源归口',
        inputs: ['网页', '字幕', '声学探针'],
        engine: { label: '统一编排引擎', sub: '一张结构化总表' },
        outputs: ['一张分镜表'],
      },
    },
    { name: 'platform-cta', variant: 'generic', props: { headline: '点个关注不迷路' } },
    { name: 'creator-follow-card', variant: 'bilibili', props: { name: '林澈 UP', handle: 'UID 1024' } },
  ];

  cases.forEach((c, idx) => {
    const mount = new FakeEl('div');
    const tl = sandbox.KFTimeline.timeline({ paused: true });
    sandbox.KF[c.name]({
      id: `b16-v-${idx}`,
      mount,
      tl,
      at: 0.1,
      dur: 2.8,
      ratio: '16:9',
      variant: c.variant,
      props: c.props,
    });
    tl.seek(0, false);
    const s0 = JSON.stringify(snap(mount));
    tl.seek(1.5, false);
    const sMid1 = JSON.stringify(snap(mount));
    tl.seek(2.9, false);
    const sEnd = JSON.stringify(snap(mount));
    tl.seek(1.5, false);
    const sMid2 = JSON.stringify(snap(mount));
    tl.seek(0, false);
    const s0Back = JSON.stringify(snap(mount));

    assert.equal(sMid2, sMid1, `${c.name}(${c.variant}) mid backward seek must be deterministic`);
    assert.equal(s0Back, s0, `${c.name}(${c.variant}) start backward seek must be deterministic`);
    assert.notEqual(sEnd, s0, `${c.name}(${c.variant}) must visibly animate`);
  });
});

test('Batch 16-2: unified media-* components seek deterministically forward and backward', () => {
  const { sandbox, FakeEl, snap } = bootFullRuntime();
  const KFTl = sandbox.KFTimeline;

  const mediaCases: Array<{ label: string; name: string; variant: string; props: Record<string, unknown> }> = [
    {
      label: 'media-stage clean + focus + marks',
      name: 'media-stage',
      variant: 'clean',
      props: {
        media: 'assets/page.png',
        sourceTag: 'AUDIT',
        focus: [{ x: 20, y: 20, w: 30, h: 18, scale: 1.5, tag: '01', label: '锁定区' }],
        marks: [
          { type: 'highlight', x: 22, y: 24, w: 24, h: 6, at: 0.9, tone: 'warning' },
          { type: 'circle', x: 18, y: 18, w: 34, h: 22, at: 1.5, tone: 'accent' },
        ],
      },
    },
    {
      label: 'media-stage tilt-reveal',
      name: 'media-stage',
      variant: 'tilt-reveal',
      props: {
        media: 'assets/page.png',
        reflection: true,
        tiltReveal: { startAt: 0.4, dur: 1.0, rotY: -14, rotX: 5 },
      },
    },
    {
      label: 'media-stage phone',
      name: 'media-stage',
      variant: 'phone',
      props: {
        media: 'assets/mobile.png',
        marks: [{ type: 'underline', x: 15, y: 40, w: 60, h: 6, at: 0.8 }],
      },
    },
    {
      label: 'media-grid-hero morph',
      name: 'media-grid-hero',
      variant: 'morph',
      props: {
        heroIndex: 1,
        items: [
          { src: 'a.png', title: 'A' },
          { src: 'b.png', title: 'B' },
          { src: 'c.png', title: 'C' },
          { src: 'd.png', title: 'D' },
        ],
      },
    },
    {
      label: 'media-live-bento hero-left',
      name: 'media-live-bento',
      variant: 'hero-left',
      props: {
        items: [
          { src: 'a.png', label: '主视窗' },
          { src: 'b.png', label: '副视窗 1' },
          { src: 'c.png', label: '副视窗 2' },
        ],
        focusSequence: [{ at: 0.8, index: 1 }],
      },
    },
  ];

  mediaCases.forEach((mc, idx) => {
    const mount = new FakeEl('div');
    const tl = KFTl.timeline({ paused: true });
    sandbox.KF[mc.name]({
      id: `b16-m-${idx}`,
      mount,
      tl,
      at: 0,
      dur: 3.2,
      ratio: '16:9',
      variant: mc.variant,
      props: mc.props,
    });
    tl.seek(1.6, false);
    const m1 = JSON.stringify(snap(mount));
    tl.seek(3.2, false);
    tl.seek(0, false);
    tl.seek(1.6, false);
    const m2 = JSON.stringify(snap(mount));
    assert.equal(m2, m1, `${mc.label} backward seek deterministic`);
  });
});

test('Batch 16-3: semantic recommender surfaces variantHint & new media camera modes in Director Brief markdown', () => {
  const bili = recommendComponentsForWindow({ text: '觉得有帮助记得长按点赞一键三连支持一下', position: 'closing', recentUsedIds: [] });
  const biliTop = bili.candidates.find((c) => c.id === 'platform-cta');
  assert.ok(biliTop, 'platform-cta should rank for Bilibili triple-action copy');
  assert.equal(biliTop.variantHint, 'variant: bilibili');

  const codeRes = recommendComponentsForWindow({ text: '我们来逐行走读看这几行代码和核心函数逻辑', position: 'any', recentUsedIds: [] });
  assert.equal(codeRes.candidates[0]?.id, 'code-walk');

  const convRes = recommendComponentsForWindow({ text: '四个来源全部多源汇聚，汇成一张表直接输出', position: 'any', recentUsedIds: [] });
  const convHit = convRes.candidates.find((c) => c.id === 'io-pipeline');
  assert.ok(convHit && convHit.variantHint === 'variant: converge');

  const scanCam = recommendMediaCameraMode('我们打开网页截图一屏体检排查网页里的几处问题', ['evidence-ui'], true);
  assert.equal(scanCam?.mode, 'media-stage');

  const tr = TranscriptFileSchema.parse({
    projectId: 'b16-suggest',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0, endSec: 4, text: '回到 2024 年旧金山实验室，这套工具正式诞生' },
      { index: 2, startSec: 4, endSec: 8, text: '先看这份研报原文，再拆出三条核心要点' },
      { index: 3, startSec: 8, endSec: 12, text: '觉得干货满满，长按点赞一键三连支持一下' },
    ],
  });
  const suggestions = buildProjectComponentCandidates({ transcript: tr });
  const md = formatComponentCandidatesMarkdown('b16-suggest', suggestions);
  assert.ok(md.includes('建议 `variant:'), 'markdown brief should surface variantHint guidance');
});

test('Batch 16-4: caret-wipe, line-carry, and pullback-cool transitions compile cleanly in MIT mode', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b16-trans-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = ProjectConfigSchema.parse({
      projectId: 'b16-trans',
      title: 'Batch 16 Transitions & Components',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'espresso-amber',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 12,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'b16-trans',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 12,
      cues: [
        { index: 1, startSec: 0, endSec: 4, text: '第一段用代码走读配光标擦除转场' },
        { index: 2, startSec: 4, endSec: 8, text: '第二段用原文左停驻配单线围框转场' },
        { index: 3, startSec: 8, endSec: 12, text: '第三段用 B 站三连配冷静后拉转场' },
      ],
    });
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b16-trans',
      title: 'Batch 16 Transitions & Components',
      aspectRatio: '16:9',
      durationSec: 12,
      approvedByUser: true,
      directorNotes: ['验证三种新语义转场与新增组件全链路编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: '第一段用代码走读配光标擦除转场',
          visualSubject: '代码逐行走读',
          speakerLayout: 'pip-canvas',
          layoutRationale: '代码展示',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'code-walk',
            enterEffect: 'caret-wipe',
            exitEffect: 'caret-wipe',
            props: { lines: ['const a = 1;', 'const b = 2;', 'return a + b;'] },
            motionRationale: '光标擦除契合代码走读',
          },
        },
        {
          id: 'seg-02',
          startSec: 4,
          endSec: 8,
          transcriptExcerpt: '第二段用原文左停驻配单线围框转场',
          visualSubject: '研报原文提炼',
          speakerLayout: 'pip-canvas',
          layoutRationale: '文档证据',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'text-highlight',
            enterEffect: 'line-carry',
            exitEffect: 'line-carry',
            props: { title: '测试研报', lines: ['结论 A：原文高亮摘录'] },
            motionRationale: '单线画框顺势切入文档舞台',
          },
        },
        {
          id: 'seg-03',
          startSec: 8,
          endSec: 12,
          transcriptExcerpt: '第三段用 B 站三连配冷静后拉转场',
          visualSubject: 'B站三连互动',
          speakerLayout: 'full-center',
          layoutRationale: '收尾号召',
          cameraMove: 'slow-pull',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'platform-cta',
            variant: 'bilibili',
            enterEffect: 'pullback-cool',
            exitEffect: 'pullback-cool',
            props: { headline: '长按点赞一键三连' },
            motionRationale: '冷静后拉收束全片',
          },
        },
      ],
    });

    fs.writeFileSync(path.join(tmpDir, 'project.json'), JSON.stringify(project, null, 2));
    fs.writeFileSync(path.join(tmpDir, 'transcript.json'), JSON.stringify(transcript, null, 2));
    fs.writeFileSync(path.join(tmpDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2));

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript, projectDir: tmpDir });
    const res = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });
    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    assert.ok(stageJs.includes('attachCaretWipe'), 'compiled stage.js must include caret-wipe handler');
    assert.ok(stageJs.includes('attachLineCarry'), 'compiled stage.js must include line-carry handler');
    assert.ok(stageJs.includes('pullback-cool'), 'compiled stage.js must include pullback-cool handler');
    assert.ok(html.includes('code-walk'), 'compiled HTML must include new code-walk component');
    assert.ok(html.includes('platform-cta'), 'compiled HTML must include new platform-cta component');
    assert.ok(!html.includes('gsap.min.js'), 'MIT compiled output must remain zero-GSAP');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
