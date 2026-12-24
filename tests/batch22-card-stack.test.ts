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
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  inspectCatalogItem,
  recommendComponentsForWindow,
  searchCatalog,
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
    remove() {
      if (this.parentElement) {
        this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
      }
    }
    setAttribute(k: string, v: string) {
      if (k === 'class') this.className = String(v);
      else if (k === 'id') this.id = String(v);
      else this.attrs[k] = String(v);
    }
    removeAttribute(k: string) {
      if (k === 'class') this.className = '';
      else if (k === 'id') this.id = '';
      else delete this.attrs[k];
    }
    getAttribute(k: string) {
      if (k === 'class') return this.className;
      if (k === 'id') return this.id;
      return this.attrs[k] ?? null;
    }
    querySelectorAll(sel: string): FakeEl[] {
      const out: FakeEl[] = [];
      const visit = (node: FakeEl) => {
        for (const ch of node.children) {
          if (sel.startsWith('.')) {
            const cls = sel.slice(1);
            if (ch.className.split(/\s+/).includes(cls)) out.push(ch);
          } else if (ch.tagName.toLowerCase() === sel.toLowerCase()) {
            out.push(ch);
          }
          visit(ch);
        }
      };
      visit(this);
      return out;
    }
    querySelector(sel: string): FakeEl | null {
      return this.querySelectorAll(sel)[0] ?? null;
    }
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
      attrs: { ...node.attrs },
      style: cleanStyle,
      children: node.children.map(snap),
    };
  }

  return { document, FakeEl, snap };
}

function bootRuntime() {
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
  load('ui-lib/components/card-stack.js');

  return { sandbox, FakeEl, snap };
}

test('Batch 22-1: card-stack seeks bit-exact across fan / compact / transparent & 16:9 / 9:16 with zero rest-state blur', () => {
  const { sandbox, FakeEl, snap } = bootRuntime();
  const info = sandbox.KF.info('card-stack');
  assert.deepEqual(Array.from(info.variants), ['fan', 'compact', 'transparent']);
  assert.equal(info.defaultDur, 5.0);

  const cases: Array<{ variant: string; useAlt?: boolean }> = [
    { variant: 'fan' },
    { variant: 'compact', useAlt: true },
    { variant: 'transparent' },
  ];

  cases.forEach((tc, idx) => {
    const srcDemo = tc.useAlt && info.demoAlt ? info.demoAlt : info.demo;
    for (const ratio of ['16:9', '9:16'] as const) {
      const mount = new FakeEl('div');
      const tl = sandbox.KFTimeline.timeline({ paused: true });
      const at = 0.1;
      const dur = srcDemo.dur ?? info.defaultDur;

      sandbox.KF['card-stack']({
        id: `b22-${idx}-${ratio.replace(':', 'x')}`,
        mount,
        tl,
        at,
        dur,
        ratio,
        variant: tc.variant,
        props: srcDemo.props,
      });

      assert.ok(tl.duration() <= at + dur + 1e-4, 'card-stack must stay within [at, at+dur]');

      // Initial state: all cards hidden, counter at 00 / N, zero blur
      tl.seek(0, false);
      const s0 = JSON.stringify(snap(mount));
      const counter = mount.querySelector('.kf-card-stack-counter');
      assert.ok(counter, 'counter element should exist');
      assert.ok(counter!.textContent.startsWith('00 / '), `expected 00 / N at start, got ${counter!.textContent}`);

      const cards = mount.querySelectorAll('.kf-card-stack-card');
      assert.equal(cards.length, srcDemo.props.items.length);
      for (const c of cards) {
        assert.equal(c.style.opacity, '0', 'all cards hidden before launch');
      }

      // Deal-in phase
      tl.seek(at + dur * 0.24, false);
      const sEarly = JSON.stringify(snap(mount));

      // Fan-out phase
      tl.seek(at + dur * 0.58, false);
      const sFan = JSON.stringify(snap(mount));
      const shadowEl = mount.querySelector('.kf-card-stack-shadow')!;
      const fanShadowW = parseFloat(shadowEl.style.width);
      assert.ok(fanShadowW > (ratio === '9:16' ? 50 : 24), `shadow should widen on fan, got ${shadowEl.style.width}`);

      // End hold phase: all landed, featured ring lit, words risen, zero rest-state blur
      tl.seek(at + dur, false);
      const sEnd = JSON.stringify(snap(mount));
      const padN = String(srcDemo.props.items.length).padStart(2, '0');
      assert.equal(counter!.textContent, `${padN} / ${padN}`);

      const surfaces = mount.querySelectorAll('.kf-card-stack-surface');
      for (const surf of surfaces) {
        assert.equal(surf.style.filter, '', 'rest-state surface filter must be empty (zero blur)');
      }
      const feBlurs = mount.querySelectorAll('feGaussianBlur');
      for (const fb of feBlurs) {
        assert.equal(fb.getAttribute('stdDeviation'), '0 0', 'rest-state feGaussianBlur must reset to 0 0');
      }
      const ringEl = mount.querySelector('.kf-card-stack-ring')!;
      assert.ok(parseFloat(ringEl.style.opacity) > 0.85, 'featured card accent ring must be visible at hold');

      // Bit-exact reverse seeking
      tl.seek(at + dur * 0.58, false);
      assert.equal(JSON.stringify(snap(mount)), sFan, `card-stack(${tc.variant}, ${ratio}) fan backward seek`);
      tl.seek(at + dur * 0.24, false);
      assert.equal(JSON.stringify(snap(mount)), sEarly, `card-stack(${tc.variant}, ${ratio}) early backward seek`);
      tl.seek(0, false);
      assert.equal(JSON.stringify(snap(mount)), s0, `card-stack(${tc.variant}, ${ratio}) start backward seek`);
      tl.seek(at + dur, false);
      assert.equal(JSON.stringify(snap(mount)), sEnd, `card-stack(${tc.variant}, ${ratio}) end re-seek`);
      assert.notEqual(sEnd, s0, `card-stack(${tc.variant}, ${ratio}) must visibly animate`);
    }
  });
});

test('Batch 22-2: card-stack supports optional imageSrc covers, custom fanAt, and featuredIndex', () => {
  const { sandbox, FakeEl } = bootRuntime();
  const mount = new FakeEl('div');
  const tl = sandbox.KFTimeline.timeline({ paused: true });

  sandbox.KF['card-stack']({
    id: 'b22-img',
    mount,
    tl,
    at: 0,
    dur: 5.0,
    ratio: '16:9',
    variant: 'fan',
    props: {
      fanAt: 2.0,
      featuredIndex: 1,
      items: [
        { title: '网页切片一', imageSrc: 'assets/page-1.png' },
        { title: '核心主角卡', imageSrc: 'assets/page-2.png' },
        { title: '网页切片三', kind: 'bars' },
      ],
    },
  });

  const imgs = mount.querySelectorAll('.kf-card-stack-cover-img');
  assert.equal(imgs.length, 2, 'should render <img> for items with imageSrc');
  assert.equal(imgs[0]!.getAttribute('src'), 'assets/page-1.png');

  const cards = mount.querySelectorAll('.kf-card-stack-card');
  assert.equal(cards[1]!.getAttribute('data-featured'), '1', 'featuredIndex=1 should mark second card as featured');
});

test('Batch 22-3: semantic recommender & catalog inspector surface card-stack accurately', () => {
  const rec = recommendComponentsForWindow({
    text: '我们内置了一整套模板库，9 张模板卡先叠成一摞再展开成扇面，最后抽出主角卡',
    position: 'opening',
    recentUsedIds: [],
  });
  assert.equal(
    rec.candidates[0]?.id,
    'card-stack',
    `expected card-stack #1, got ${rec.candidates.slice(0, 3).map((c) => c.id).join(', ')}`,
  );

  const direct = inspectCatalogItem(STUDIO_ROOT, 'card-stack');
  assert.equal(direct.found, true);
  assert.equal(direct.entry?.id, 'card-stack');
  assert.equal(direct.entry?.kind, 'library');
  assert.equal(direct.entry?.defaultDur, 5.0);

  const byZh = searchCatalog(STUDIO_ROOT, { query: '扇面' });
  assert.ok(byZh.some((e) => e.id === 'card-stack'), 'Chinese search 扇面 must return card-stack');
});

test('Batch 22-4: MIT HyperFrames compilation bundles card-stack cleanly with zero GSAP', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b22-cs-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = ProjectConfigSchema.parse({
      projectId: 'b22-card-stack',
      title: 'Batch 22 Card Stack',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 5.5,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'b22-card-stack',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 5.5,
      cues: [{ index: 1, startSec: 0, endSec: 5.5, text: '这里有一整套成片模板库，先叠成一摞再展成扇面抽出主角' }],
    });
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b22-card-stack',
      title: 'Batch 22 Card Stack',
      aspectRatio: '16:9',
      durationSec: 5.5,
      approvedByUser: true,
      directorNotes: ['验证 card-stack 组件在 MIT 模式下完整编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 5.5,
          transcriptExcerpt: '这里有一整套成片模板库，先叠成一摞再展成扇面抽出主角',
          visualSubject: '模板库发牌扇面抽卡',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全舞台展示 7 张卡片叠压并展成扇面',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'card-stack',
            variant: 'fan',
            props: {
              eyebrow: 'STUDIO · TEMPLATES',
              title: '一整套模板，开箱即用',
              subtitle: '7 套核心镜头配方',
              items: [
                { title: '节拍卡点', kind: 'gantt' },
                { title: '柱图生长', kind: 'bars' },
                { title: '折线趋势', kind: 'line' },
                { title: '发布主角', kind: 'hero', featured: true, badge: '主推' },
                { title: '任务队列', kind: 'table' },
                { title: '分镜网格', kind: 'calendar' },
                { title: '指标飙升', kind: 'metric' },
              ],
            },
            motionRationale: '先叠成一摞体现数量感，再展成扇面抽出主角卡',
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
    assert.ok(html.includes('card-stack.css') && html.includes('card-stack.js'));
    assert.ok(!html.includes('gsap.min.js'), 'MIT compiled output must remain zero-GSAP');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
