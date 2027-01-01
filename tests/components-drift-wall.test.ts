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
    get src(): string {
      return this.attrs.src ?? '';
    }
    set src(v: string) {
      this.attrs.src = String(v);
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

  const byId = new Map<string, FakeEl>();
  const document = {
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    getElementById: (id: string) => byId.get(id) ?? null,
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
  load('ui-lib/components/drift-wall.js');

  return { sandbox, FakeEl, snap };
}

function parseTranslate3dCqw(transform: string): { x: number; y: number; z: number } {
  const m = /translate3d\(\s*([^,]+),\s*([^,]+),\s*([^)]+)\)/.exec(transform);
  assert.ok(m, `expected translate3d(...) in "${transform}"`);
  return {
    x: parseFloat(m[1]!),
    y: parseFloat(m[2]!),
    z: parseFloat(m[3]!),
  };
}

test('drift-wall: seeks bit-exact across spotlight / focus-front / ambient & 16:9 / 9:16 with pure text card wall', () => {
  const { sandbox, FakeEl, snap } = bootRuntime();
  const info = sandbox.KF.info('drift-wall');
  assert.deepEqual(Array.from(info.variants), ['spotlight', 'focus-front', 'ambient']);
  assert.equal(info.defaultDur, 4.4);
  assert.equal(info.mediaPolicy, 'optional');
  assert.deepEqual(Array.from(info.mediaSlots), ['items[].media']);

  const cases: Array<{ variant: string; useAlt?: boolean }> = [
    { variant: 'spotlight' },
    { variant: 'focus-front', useAlt: true },
    { variant: 'ambient' },
  ];

  for (const ratio of ['16:9', '9:16'] as const) {
    for (const tc of cases) {
      const mount = new FakeEl('div');
      const tl = sandbox.KFTimeline.timeline({ paused: true });
      const at = 0.1;
      const dur = 4.4;
      const props = tc.useAlt ? info.demoAlt.props : info.demo.props;

      sandbox.KF['drift-wall']({
        id: `dw-${tc.variant}-${ratio.replace(':', 'x')}`,
        mount,
        tl,
        at,
        dur,
        ratio,
        variant: tc.variant,
        props,
      });

      assert.ok(tl.duration() <= at + dur + 1e-4, 'drift-wall must stay within [at, at+dur]');
      assert.equal(mount.querySelectorAll('img').length, 0, 'pure text demo must render zero broken imgs');

      const cols = mount.querySelectorAll('.kf-drift-wall-col');
      assert.equal(cols.length, ratio === '9:16' ? 3 : 5);

      tl.seek(at, false);
      const s0 = JSON.stringify(snap(mount));
      tl.seek(at + dur * 0.2, false);
      const sDrift = JSON.stringify(snap(mount));
      tl.seek(at + dur * 0.52, false);
      const sLocked = JSON.stringify(snap(mount));
      tl.seek(at + dur, false);
      const sEnd = JSON.stringify(snap(mount));

      // Backward seek determinism
      tl.seek(at + dur * 0.52, false);
      assert.equal(JSON.stringify(snap(mount)), sLocked, `drift-wall(${tc.variant}, ${ratio}) locked backward seek`);
      tl.seek(at + dur * 0.2, false);
      assert.equal(JSON.stringify(snap(mount)), sDrift, `drift-wall(${tc.variant}, ${ratio}) drift backward seek`);
      tl.seek(at, false);
      assert.equal(JSON.stringify(snap(mount)), s0, `drift-wall(${tc.variant}, ${ratio}) start backward seek`);
      tl.seek(at + dur, false);
      assert.equal(JSON.stringify(snap(mount)), sEnd, `drift-wall(${tc.variant}, ${ratio}) end re-seek`);
      assert.notEqual(sEnd, s0, `drift-wall(${tc.variant}, ${ratio}) must visibly animate`);
    }
  }
});

test('drift-wall: mixes 1-3 real images into text tool wall, centers and lifts the exact designated image tile with zero duplicates', () => {
  const { sandbox, FakeEl } = bootRuntime();
  const mount = new FakeEl('div');
  const tl = sandbox.KFTimeline.timeline({ paused: true });
  const focusAt = 1.6;

  const props = {
    focusIndex: 2,
    focusAt,
    selectedBadge: 'PICKED',
    items: [
      { tag: 'TOOL', title: 'Cursor', sub: 'AI 代码编辑器' },
      { title: '参考图 A', media: 'assets/shot-a.png' },
      { title: '目标选中图 B', media: 'assets/shot-b.png', badge: 'TARGET' },
      { media: 'assets/shot-c.png' },
      { tag: 'TOOL', title: 'Whisper', sub: '语音时间戳对齐' },
      { tag: 'TOOL', title: 'FFmpeg', sub: '音频混音母带' },
      { tag: 'TOOL', title: 'HyperFrames', sub: '确定性渲染引擎' },
      { tag: 'TOOL', title: 'Chromium', sub: '无头逐帧导出' },
    ],
  };

  // Compiler media-slot extractor picks up all 3 image refs automatically
  const refs = extractClipMediaRefs('drift-wall', props);
  assert.equal(refs.length, 3);
  assert.deepEqual(
    refs.map((r) => r.src),
    ['assets/shot-a.png', 'assets/shot-b.png', 'assets/shot-c.png'],
  );
  assert.ok(refs.every((r) => r.optional === true));

  sandbox.KF['drift-wall']({
    id: 'dw-3imgs',
    mount,
    tl,
    at: 0,
    dur: 4.4,
    ratio: '16:9',
    variant: 'spotlight',
    props,
  });

  // Each of the 3 images appears exactly once on the wall (no cloned hero distraction)
  const imgs = mount.querySelectorAll('img');
  assert.equal(imgs.length, 3);
  assert.deepEqual(
    imgs.map((el) => el.src).sort(),
    ['assets/shot-a.png', 'assets/shot-b.png', 'assets/shot-c.png'],
  );

  // Seek to exact focusAt + full lift settle: designated image B is centered, lifted, glowing, and full-color
  tl.seek(focusAt, false);
  const tiles = mount.querySelectorAll('.kf-drift-wall-tile');
  const targetTile = tiles.find((t) => {
    const img = t.querySelector('img');
    return img && img.src === 'assets/shot-b.png';
  });
  assert.ok(targetTile, 'target image tile shot-b.png must exist');

  const posAtLock = parseTranslate3dCqw(targetTile.style.transform);
  assert.ok(Math.abs(posAtLock.y) < 0.08, `expected phase-locked target tile centered near y=0, got ${posAtLock.y}`);

  // After lift completes, target tile lifts forward along +Z, restores full color, and dims non-target tiles
  tl.seek(focusAt + 0.6, false);
  const posAfterLift = parseTranslate3dCqw(targetTile.style.transform);
  assert.ok(posAfterLift.z > 6, `expected lifted tile z > 6cqw, got ${posAfterLift.z}`);
  assert.equal(targetTile.style.zIndex, '30');

  const targetGlow = targetTile.querySelector('.kf-drift-wall-glow')!;
  assert.ok(parseFloat(targetGlow.style.opacity) > 0.9, 'target tile glow must illuminate');
  const targetBadge = targetTile.querySelector('.kf-drift-wall-badge')!;
  assert.equal(targetBadge.textContent, 'TARGET');
  assert.ok(parseFloat(targetBadge.style.opacity) > 0.9, 'target badge must appear');

  // Non-target image A must stay dimmed and unlifted
  const otherImgTile = tiles.find((t) => {
    const img = t.querySelector('img');
    return img && img.src === 'assets/shot-a.png';
  });
  assert.ok(otherImgTile, 'non-target image tile shot-a.png must exist');
  assert.ok(parseFloat(otherImgTile.style.opacity) < 0.5, 'non-target tile must dim when hero lifts');
  assert.equal(otherImgTile.querySelector('.kf-drift-wall-reticle'), null, 'non-target tile must not get reticle');

  // Image without title/tag renders cleanly without forcing a default watermark tag
  const bareImgTile = tiles.find((t) => {
    const img = t.querySelector('img');
    return img && img.src === 'assets/shot-c.png';
  });
  assert.ok(bareImgTile);
  assert.equal(bareImgTile.querySelector('.kf-drift-wall-tag-base'), null);
});

test('drift-wall: supports multi-focus relay (focusIndices + cues) and dual-instance isolation', () => {
  const { sandbox, FakeEl } = bootRuntime();
  const slotA = new FakeEl('div');
  const slotB = new FakeEl('div');
  const tl = sandbox.KFTimeline.timeline({ paused: true });

  sandbox.KF['drift-wall']({
    id: 'inst-a',
    mount: slotA,
    tl,
    at: 0,
    dur: 4.8,
    ratio: '16:9',
    variant: 'focus-front',
    props: {
      focusIndices: [0, 1],
      cues: [1.1, 2.9],
      items: [
        { title: '第一张图', media: 'assets/p1.png' },
        { title: '第二张图', media: 'assets/p2.png' },
        { title: '辅助卡 A' },
        { title: '辅助卡 B' },
        { title: '辅助卡 C' },
      ],
    },
  });

  sandbox.KF['drift-wall']({
    id: 'inst-b',
    mount: slotB,
    tl,
    at: 0,
    dur: 4.8,
    ratio: '16:9',
    variant: 'ambient',
    props: {
      items: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    },
  });

  const findImgTile = (root: any, src: string) =>
    root.querySelectorAll('.kf-drift-wall-tile').find((t: any) => t.querySelector('img')?.src === src);

  const t1 = findImgTile(slotA, 'assets/p1.png');
  const t2 = findImgTile(slotA, 'assets/p2.png');
  assert.ok(t1 && t2);

  // At cue 1 + settle: p1 is lifted, p2 is dimmed
  tl.seek(1.6, false);
  assert.ok(parseTranslate3dCqw(t1.style.transform).z > 6);
  assert.ok(parseTranslate3dCqw(t2.style.transform).z <= 0);

  // At cue 2 + settle: p2 is lifted, p1 has released
  tl.seek(3.4, false);
  assert.ok(parseTranslate3dCqw(t2.style.transform).z > 6);
  assert.ok(parseTranslate3dCqw(t1.style.transform).z <= 0.5);

  // Second instance in ambient mode remains unaffected
  assert.equal(slotB.querySelectorAll('.kf-drift-wall-reticle').length, 0);
});

test('drift-wall: autoAspect morphs lifted image tile to native aspect (portrait & landscape) and restores grid size on backward seek', () => {
  const { sandbox, FakeEl } = bootRuntime();
  const mount = new FakeEl('div');
  const tl = sandbox.KFTimeline.timeline({ paused: true });

  sandbox.KF['drift-wall']({
    id: 'dw-aspect',
    mount,
    tl,
    at: 0,
    dur: 4.8,
    ratio: '16:9',
    variant: 'focus-front',
    props: {
      focusIndices: [0, 1],
      cues: [1.1, 2.9],
      items: [
        // 1. Explicit portrait aspect (9:16 mobile screenshot)
        { title: '竖屏 App 截图', media: 'assets/mobile-ui.png', aspect: '9:16' },
        // 2. Implicit landscape aspect via naturalWidth / naturalHeight (16:9 web screenshot)
        { title: '宽屏网页截图', media: 'assets/web-ui.png' },
        { title: '工具卡 A' },
        { title: '工具卡 B' },
        { title: '工具卡 C' },
      ],
    },
  });

  const tiles = mount.querySelectorAll('.kf-drift-wall-tile');
  const mobileTile = tiles.find((t) => t.querySelector('img')?.src === 'assets/mobile-ui.png')!;
  const webTile = tiles.find((t) => t.querySelector('img')?.src === 'assets/web-ui.png')!;
  assert.ok(mobileTile && webTile);

  // Simulate loaded natural dimensions on the second image (1920x1080 -> 16:9)
  const webImg = webTile.querySelector('img') as any;
  webImg.naturalWidth = 1920;
  webImg.naturalHeight = 1080;

  // Before focus: both tiles sit at standard grid dimensions (20.6 x 13.8 cqw)
  tl.seek(0.2, false);
  assert.ok(Math.abs(parseFloat(mobileTile.style.width) - 20.6) < 0.05);
  assert.ok(Math.abs(parseFloat(mobileTile.style.height) - 13.8) < 0.05);

  // Cue 1 settled: mobile screenshot morphs into tall 9:16 aspect inside focus-front envelope (maxH 38cqw)
  tl.seek(1.65, false);
  const mW = parseFloat(mobileTile.style.width);
  const mH = parseFloat(mobileTile.style.height);
  assert.ok(mH > mW * 1.65, `expected portrait morphed tile (h > 1.65*w), got ${mW}x${mH}`);
  assert.ok(Math.abs(mW / mH - 9 / 16) < 0.03, `expected ~9:16 ratio, got ${(mW / mH).toFixed(3)}`);

  // Cue 2 settled: mobile tile shrinks back to grid, web screenshot expands to wide 16:9 aspect (48 x 27 cqw)
  tl.seek(3.55, false);
  assert.ok(Math.abs(parseFloat(mobileTile.style.width) - 20.6) < 0.2, 'released tile must return to grid width');
  const wW = parseFloat(webTile.style.width);
  const wH = parseFloat(webTile.style.height);
  assert.ok(wW > 45, `expected expanded wide tile w > 45cqw, got ${wW}`);
  assert.ok(Math.abs(wW / wH - 16 / 9) < 0.03, `expected ~16:9 ratio, got ${(wW / wH).toFixed(3)}`);

  // Backward seek to t=0.2 restores grid size bit-cleanly
  tl.seek(0.2, false);
  assert.ok(Math.abs(parseFloat(mobileTile.style.width) - 20.6) < 0.05);
  assert.ok(Math.abs(parseFloat(webTile.style.width) - 20.6) < 0.05);

  // autoAspect: false keeps fixed grid box even with explicit aspect
  const mountFixed = new FakeEl('div');
  const tlFixed = sandbox.KFTimeline.timeline({ paused: true });
  sandbox.KF['drift-wall']({
    id: 'dw-fixed-aspect',
    mount: mountFixed,
    tl: tlFixed,
    at: 0,
    dur: 4.0,
    ratio: '16:9',
    variant: 'spotlight',
    props: {
      autoAspect: false,
      focusIndex: 0,
      focusAt: 1.2,
      items: [
        { title: '竖屏图', media: 'assets/mobile-ui.png', aspect: '9:16' },
        { title: '卡片 B' },
        { title: '卡片 C' },
      ],
    },
  });
  tlFixed.seek(1.8, false);
  const fixedTile = mountFixed
    .querySelectorAll('.kf-drift-wall-tile')
    .find((t) => t.querySelector('img')?.src === 'assets/mobile-ui.png')!;
  assert.ok(Math.abs(parseFloat(fixedTile.style.width) - 20.6) < 0.05);
  assert.ok(Math.abs(parseFloat(fixedTile.style.height) - 13.8) < 0.05);
});

test('drift-wall: single-source catalog, catalog inspector, and MIT HyperFrames build work end-to-end', () => {
  const cat = buildComponentCatalogEntries({ studioRoot: STUDIO_ROOT }).find((e) => e.id === 'drift-wall');
  assert.ok(cat);
  assert.equal(cat.slotCompat, 'wide-only');
  assert.equal(cat.minDurSec, 3.8);

  const direct = inspectCatalogItem(STUDIO_ROOT, 'drift-wall');
  assert.equal(direct.found, true);
  assert.equal(direct.entry?.id, 'drift-wall');
  assert.equal(direct.entry?.mediaPolicy, 'optional');
  assert.equal(direct.entry?.defaultDur, 4.4);

  const byZh = searchCatalog(STUDIO_ROOT, { query: '漂移卡片墙' });
  assert.ok(byZh.some((e) => e.id === 'drift-wall'), 'Chinese search 漂移卡片墙 must return drift-wall');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-dw-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = ProjectConfigSchema.parse({
      projectId: 'dw-mit-test',
      title: 'Drift Wall MIT Test',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 4.8,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'dw-mit-test',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 4.8,
      cues: [{ index: 1, startSec: 0, endSec: 4.8, text: '从工具漂移卡片墙中精准选中指定卡片' }],
    });
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'dw-mit-test',
      title: 'Drift Wall MIT Test',
      aspectRatio: '16:9',
      durationSec: 4.8,
      approvedByUser: true,
      directorNotes: ['验证 drift-wall 组件在 MIT 模式下完整编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4.8,
          transcriptExcerpt: '从工具漂移卡片墙中精准选中指定卡片',
          visualSubject: '3D 漂移工具卡片墙点选',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全舞台展示 3D 漂移工具墙并居中抬升核心卡片',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'drift-wall',
            variant: 'spotlight',
            props: {
              kicker: 'TOOL MATRIX',
              headline: '从工具墙中选中核心卡片',
              focusIndex: 2,
              items: [
                { tag: '01', title: '选题拆解', sub: '前 3 秒钩子' },
                { tag: '02', title: '语音粗剪', sub: '气口保留' },
                { tag: '03', title: 'HyperFrames', sub: '确定性渲染', badge: 'CORE' },
                { tag: '04', title: '字阶排印', sub: '单强调色' },
                { tag: '05', title: '音频母带', sub: '-14 LUFS' },
              ],
            },
            motionRationale: '多列 3D 漂移建立工具矩阵感，在拍点缓刹并沿 Z 轴抬升高亮指定卡片',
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
    assert.ok(html.includes('drift-wall.css') && html.includes('drift-wall.js'));
    assert.ok(!html.includes('gsap.min.js'), 'MIT compiled output must remain zero-GSAP');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
