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
  buildComponentCatalogEntries,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  extractClipMediaRefs,
  inspectCatalogItem,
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
    contains(cls: string) { return this.tokens().includes(cls); }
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
    get src(): string { return this.attrs.src ?? ''; }
    set src(v: string) { this.attrs.src = String(v); }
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
  }

  const byId = new Map<string, FakeEl>();
  const document = {
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    getElementById: (id: string) => byId.get(id) ?? null,
    querySelectorAll: () => [],
  };

  function snap(node: FakeEl): any {
    const cleanStyle: Record<string, any> = {};
    for (const [k, v] of Object.entries(node.style)) {
      if (typeof v !== 'function') cleanStyle[k] = v;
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

  return { FakeEl, document, snap };
}

function loadComponents(names: string[]) {
  const dom = createMiniDom();
  const sandbox: any = {
    window: {} as any,
    document: dom.document,
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    RegExp,
    Error,
    parseFloat,
    parseInt,
    isNaN,
    isFinite,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const runScript = (rel: string) => {
    const abs = path.join(STUDIO_ROOT, rel);
    const code = fs.readFileSync(abs, 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
  };

  runScript('packages/runtime/kf-timeline.js');
  runScript('ui-lib/kf.js');
  for (const name of names) {
    runScript(`ui-lib/components/${name}.js`);
  }

  return { sandbox, KF: sandbox.window.KF, KFTimeline: sandbox.window.KFTimeline, dom };
}

test('circular-gallery: all variants x 16:9 & 9:16 deterministic seek & pure-text zero <img>', () => {
  const { KF, KFTimeline, dom } = loadComponents(['circular-gallery']);
  const meta = KF.info('circular-gallery');
  assert.ok(meta);
  assert.equal(meta.mediaPolicy, 'optional');
  assert.deepEqual(Array.from(meta.mediaSlots), ['items[].media']);
  assert.deepEqual(Array.from(meta.variants), ['arc', 'orbit', 'ambient']);

  let seq = 0;
  for (const ratio of ['16:9', '9:16'] as const) {
    for (const variant of Array.from(meta.variants) as string[]) {
      const mount = dom.document.createElement('div');
      const tl = KFTimeline.timeline({ paused: true });
      const props = variant === 'orbit' ? meta.demoAlt.props : meta.demo.props;
      KF['circular-gallery']({
        id: `cg-${++seq}`,
        mount,
        tl,
        at: 0,
        dur: 4.4,
        ratio,
        variant,
        props,
      });

      assert.equal(mount.querySelectorAll('img').length, 0, `${variant}/${ratio} pure text should render 0 <img>`);
      const cards = mount.querySelectorAll('.kf-circular-gallery-card');
      assert.ok(cards.length >= 5);

      const sampleTs = [0, 0.9, 2.2, 3.5, 4.4];
      const forward = sampleTs.map((t) => {
        tl.time(t);
        return JSON.stringify(dom.snap(mount));
      });
      const backward = [...sampleTs].reverse().map((t) => {
        tl.time(t);
        return JSON.stringify(dom.snap(mount));
      }).reverse();

      assert.deepEqual(backward, forward, `${variant}/${ratio} forward/backward seek mismatch`);
    }
  }
});

test('circular-gallery: optional media injection, autoAspect morph & extractClipMediaRefs', () => {
  const { KF, KFTimeline, dom } = loadComponents(['circular-gallery']);
  const props = {
    kicker: 'MEDIA + TOOL GALLERY',
    title: '混入真实截图并自动适配纵横比',
    focusIndex: 1,
    focusAt: 0.35,
    autoAspect: true,
    items: [
      { tag: 'TOOL', title: '脚本编排', sub: '纯文字卡片', metric: '01' },
      { tag: 'DEMO', title: '16:9 界面截图', media: 'assets/demo-wide.png', aspect: '16:9' },
      { tag: 'TOOL', title: '自动配音', sub: '纯文字卡片', metric: '03' },
      { tag: 'SHOT', title: '竖屏案例', media: 'assets/demo-tall.png', aspect: '9:16' },
    ],
  };

  const refs = extractClipMediaRefs('circular-gallery', props).map((r) => r.src);
  assert.deepEqual(refs.sort(), ['assets/demo-tall.png', 'assets/demo-wide.png']);

  const mount = dom.document.createElement('div');
  const tl = KFTimeline.timeline({ paused: true });
  KF['circular-gallery']({
    id: 'cg-media',
    mount,
    tl,
    at: 0,
    dur: 4.4,
    ratio: '16:9',
    variant: 'arc',
    props,
  });

  const imgs = mount.querySelectorAll('img');
  assert.equal(imgs.length, 2, 'should mount 2 optional images');

  const cards = mount.querySelectorAll('.kf-circular-gallery-card');
  const card1 = cards[1]!;
  tl.time(0);
  const w0 = parseFloat(card1.style.width);
  const h0 = parseFloat(card1.style.height);

  tl.time(2.8);
  const w1 = parseFloat(card1.style.width);
  const h1 = parseFloat(card1.style.height);

  assert.ok(w1 > w0, `focused 16:9 image card should widen via autoAspect (w0=${w0}, w1=${w1})`);
  assert.ok(w1 / h1 > w0 / h0 + 0.3, `aspect ratio should morph toward 16:9 (r0=${(w0 / h0).toFixed(2)}, r1=${(w1 / h1).toFixed(2)})`);

  const ring = card1.querySelectorAll('.kf-circular-gallery-ring')[0]!;
  assert.ok(parseFloat(ring.style.opacity) > 0.85, 'focused card ring should be visible');
});

test('reflective-card: all variants x 16:9 & 9:16 deterministic seek & pure-text zero <img>', () => {
  const { KF, KFTimeline, dom } = loadComponents(['reflective-card']);
  const meta = KF.info('reflective-card');
  assert.ok(meta);
  assert.equal(meta.mediaPolicy, 'optional');
  assert.deepEqual(Array.from(meta.mediaSlots), ['media', 'items[].media']);
  assert.deepEqual(Array.from(meta.variants), ['hero', 'showcase', 'wall']);

  const wallProps = {
    kicker: 'TOOL WALL',
    title: '四卡反光工具墙',
    focusIndex: 2,
    items: [
      { tag: 'AI', title: '脚本引擎', sub: '自动拆解分镜', metric: '01' },
      { tag: 'UI', title: '动效组件库', sub: '零硬编码令牌', metric: '02' },
      { tag: 'RENDER', title: '离线导出核', sub: '单时钟零抖动', metric: '03', highlight: true },
      { tag: 'QA', title: '自动体检门禁', sub: '合规校验通过', metric: '04' },
    ],
  };

  let seq = 0;
  for (const ratio of ['16:9', '9:16'] as const) {
    for (const variant of Array.from(meta.variants) as string[]) {
      const mount = dom.document.createElement('div');
      const tl = KFTimeline.timeline({ paused: true });
      const props = variant === 'hero' ? meta.demo.props : variant === 'wall' ? wallProps : meta.demoAlt.props;
      KF['reflective-card']({
        id: `rc-${++seq}`,
        mount,
        tl,
        at: 0,
        dur: 3.8,
        ratio,
        variant,
        props,
      });

      assert.equal(mount.querySelectorAll('img').length, 0, `${variant}/${ratio} pure text should render 0 <img>`);
      const sheenEls = mount.querySelectorAll('.kf-reflective-card-sheen');
      assert.ok(sheenEls.length >= 1, 'should render reflective sheen layers');

      const sampleTs = [0, 0.8, 1.9, 3.0, 3.8];
      const forward = sampleTs.map((t) => {
        tl.time(t);
        return JSON.stringify(dom.snap(mount));
      });
      const backward = [...sampleTs].reverse().map((t) => {
        tl.time(t);
        return JSON.stringify(dom.snap(mount));
      }).reverse();

      assert.deepEqual(backward, forward, `${variant}/${ratio} forward/backward seek mismatch`);
    }
  }
});

test('reflective-card: supports both top-level single media hero and multi-card wall media + focus', () => {
  const { KF, KFTimeline, dom } = loadComponents(['reflective-card']);

  const heroProps = {
    tag: 'HERO SHOT',
    title: '旗舰界面展示',
    media: 'assets/hero-shot.png',
    aspect: '16:9',
    badge: 'FEATURED',
  };
  assert.deepEqual(extractClipMediaRefs('reflective-card', heroProps).map((r) => r.src), ['assets/hero-shot.png']);

  const mountHero = dom.document.createElement('div');
  const tlHero = KFTimeline.timeline({ paused: true });
  KF['reflective-card']({
    id: 'rc-hero',
    mount: mountHero,
    tl: tlHero,
    at: 0,
    dur: 3.6,
    ratio: '16:9',
    variant: 'hero',
    props: heroProps,
  });
  assert.equal(mountHero.querySelectorAll('img').length, 1);
  tlHero.time(1.8);
  const heroItem = mountHero.querySelectorAll('.kf-reflective-card-item')[0]!;
  const hw = parseFloat(heroItem.style.width);
  const hh = parseFloat(heroItem.style.height);
  assert.ok(Math.abs(hw / hh - 16 / 9) < 0.05, `hero media card should match 16:9 aspect (got ${(hw / hh).toFixed(2)})`);

  const wallProps = {
    title: '图文混排反光墙',
    focusIndex: 1,
    items: [
      { tag: 'TEXT', title: '纯文字工具卡', sub: '无图同样清晰' },
      { tag: 'SHOT', title: '实拍截图卡', media: 'assets/card-b.png' },
      { tag: 'TEXT', title: '数据卡片', sub: '保持克制单强调色' },
    ],
  };
  assert.deepEqual(extractClipMediaRefs('reflective-card', wallProps).map((r) => r.src), ['assets/card-b.png']);

  const mountWall = dom.document.createElement('div');
  const tlWall = KFTimeline.timeline({ paused: true });
  KF['reflective-card']({
    id: 'rc-wall',
    mount: mountWall,
    tl: tlWall,
    at: 0,
    dur: 3.8,
    ratio: '16:9',
    variant: 'wall',
    props: wallProps,
  });
  assert.equal(mountWall.querySelectorAll('img').length, 1);
  tlWall.time(2.6);
  const rings = mountWall.querySelectorAll('.kf-reflective-card-accent-ring');
  assert.ok(parseFloat(rings[1]!.style.opacity) > 0.85, 'focused card accent ring should glow');
  assert.equal(parseFloat(rings[0]!.style.opacity), 0, 'non-focused card accent ring should stay hidden');
});

test('circular-gallery & reflective-card: dual-instance isolation, catalog & MIT HyperFrames compile', () => {
  const { KF, KFTimeline, dom } = loadComponents(['circular-gallery', 'reflective-card']);
  const r1 = dom.document.createElement('div');
  const r2 = dom.document.createElement('div');
  const tl1 = KFTimeline.timeline({ paused: true });
  const tl2 = KFTimeline.timeline({ paused: true });

  KF['circular-gallery']({
    id: 'cg-iso',
    mount: r1,
    tl: tl1,
    at: 0,
    dur: 4.4,
    ratio: '16:9',
    variant: 'arc',
    props: KF.info('circular-gallery').demo.props,
  });
  KF['reflective-card']({
    id: 'rc-iso',
    mount: r2,
    tl: tl2,
    at: 0,
    dur: 3.8,
    ratio: '16:9',
    variant: 'hero',
    props: KF.info('reflective-card').demo.props,
  });

  tl1.time(2.0);
  const snap2Before = JSON.stringify(dom.snap(r2));
  tl1.time(3.6);
  const snap2After = JSON.stringify(dom.snap(r2));
  assert.equal(snap2After, snap2Before, 'seeking one instance must not mutate another instance');

  // Catalog inspect + search + single-source catalog entries
  const catalog = buildComponentCatalogEntries({ studioRoot: STUDIO_ROOT });
  const cgInfo = inspectCatalogItem(STUDIO_ROOT, 'circular-gallery');
  assert.equal(cgInfo.found, true);
  assert.equal(cgInfo.entry?.mediaPolicy, 'optional');
  assert.ok(searchCatalog(STUDIO_ROOT, { query: '弧形画廊' }).some((m) => m.id === 'circular-gallery'));
  assert.equal(catalog.find((e) => e.id === 'circular-gallery')?.slotCompat, 'wide-only');

  const rcInfo = inspectCatalogItem(STUDIO_ROOT, 'reflective-card');
  assert.equal(rcInfo.found, true);
  assert.equal(rcInfo.entry?.mediaPolicy, 'optional');
  assert.ok(searchCatalog(STUDIO_ROOT, { query: '反光卡' }).some((m) => m.id === 'reflective-card'));
  assert.equal(catalog.find((e) => e.id === 'reflective-card')?.mediaPolicy, 'optional');

  // End-to-end MIT HyperFrames compile (zero gsap.min.js)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-cg-rc-compile-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = ProjectConfigSchema.parse({
      projectId: 'ep-cg-rc',
      title: 'Gallery & Reflective Card Compile Test',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 10,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'ep-cg-rc',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 10,
      cues: [
        { index: 1, startSec: 0, endSec: 5, text: '先看弧形画廊选中核心模块' },
        { index: 2, startSec: 5, endSec: 10, text: '再看金属反光卡片墙陈列' },
      ],
    });
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'ep-cg-rc',
      title: 'Compile Test',
      aspectRatio: '16:9',
      durationSec: 10,
      approvedByUser: true,
      directorNotes: ['验证 circular-gallery 与 reflective-card 在 MIT 模式下完整编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0.4,
          endSec: 4.8,
          transcriptExcerpt: '先看弧形画廊选中核心模块',
          visualSubject: '弧形画廊展示与聚焦',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全舞台展示弧形工具画廊',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'circular-gallery',
            variant: 'arc',
            props: KF.info('circular-gallery').demo.props,
            motionRationale: '弧形滑轨聚焦核心模块',
          },
        },
        {
          id: 'seg-02',
          startSec: 5.2,
          endSec: 9.2,
          transcriptExcerpt: '再看金属反光卡片墙陈列',
          visualSubject: '金属反光卡片墙',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全舞台展示金属反光三联卡片',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'reflective-card',
            variant: 'hero',
            props: KF.info('reflective-card').demo.props,
            motionRationale: '3D 倾角金属扫光呈现核心能力铭牌',
          },
        },
      ],
    });

    fs.writeFileSync(path.join(tmpDir, 'project.json'), JSON.stringify(project, null, 2));
    fs.writeFileSync(path.join(tmpDir, 'transcript.json'), JSON.stringify(transcript, null, 2));
    fs.writeFileSync(path.join(tmpDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2));

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript, projectDir: tmpDir });
    const res = compileTimelineToHyperFrames({
      timeline,
      projectDir: tmpDir,
      studioRoot: STUDIO_ROOT,
      buildProxies: false,
    });

    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    assert.ok(html.includes('circular-gallery.js') && html.includes('circular-gallery.css'));
    assert.ok(html.includes('reflective-card.js') && html.includes('reflective-card.css'));
    assert.ok(!html.includes('gsap.min.js'), 'MIT HyperFrames compile must not bundle gsap.min.js');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
