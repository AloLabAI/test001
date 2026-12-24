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
  recommendComponentsForWindow,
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
  load('ui-lib/components/scroll-brake.js');
  load('ui-lib/components/timeline-travel.js');
  load('ui-lib/components/terminal-3d.js');

  return { sandbox, FakeEl, snap };
}

test('Batch 17-1: KFTimeline.motion.spring() computes deterministic underdamped, critically damped, and overdamped physics', () => {
  const { sandbox } = bootRuntime();
  const spring = sandbox.KFTimeline.motion.spring;
  assert.equal(typeof spring, 'function');

  // Boundary conditions
  assert.equal(spring(-0.1), 0);
  assert.equal(spring(0), 0);
  assert.equal(spring(0.87, { durationSec: 0.87, damping: 11, stiffness: 160, mass: 0.9 }), 1);

  // Underdamped overshoot (matching timeline-travel damping=11, stiffness=160, mass=0.9)
  const peak = spring(0.265, { damping: 11, stiffness: 160, mass: 0.9, durationSec: 26 / 30 });
  assert.ok(peak > 1.15 && peak < 1.24, `expected ~1.20 overshoot peak, got ${peak}`);

  // Critically damped (zeta = 1 -> damping = 2*sqrt(k*m)) should approach 1 monotonically without overshoot
  const crit = spring(0.25, { damping: 24, stiffness: 144, mass: 1 });
  assert.ok(crit > 0.75 && crit <= 1.0, `critically damped should not overshoot, got ${crit}`);

  // Overdamped (zeta > 1) should also stay <= 1
  const over = spring(0.25, { damping: 40, stiffness: 144, mass: 1 });
  assert.ok(over > 0.4 && over < crit, `overdamped should settle slower than critically damped, got ${over}`);
});

test('Batch 17-2: scroll-brake, timeline-travel, and terminal-3d seek bit-exact across all variants & ratios', () => {
  const { sandbox, FakeEl, snap } = bootRuntime();

  const matrix: Array<{ name: string; variant: string; useAlt?: boolean }> = [
    { name: 'scroll-brake', variant: 'changelog' },
    { name: 'scroll-brake', variant: 'reticle-lock', useAlt: true },
    { name: 'scroll-brake', variant: 'transparent' },
    { name: 'timeline-travel', variant: 'card' },
    { name: 'timeline-travel', variant: 'transparent', useAlt: true },
    { name: 'terminal-3d', variant: 'stage' },
    { name: 'terminal-3d', variant: 'transparent', useAlt: true },
  ];

  matrix.forEach((tc, idx) => {
    const info = sandbox.KF.info(tc.name);
    const srcDemo = tc.useAlt && info.demoAlt ? info.demoAlt : info.demo;
    for (const ratio of ['16:9', '9:16'] as const) {
      const mount = new FakeEl('div');
      const tl = sandbox.KFTimeline.timeline({ paused: true });
      const at = srcDemo.at ?? 0.1;
      const dur = srcDemo.dur ?? info.defaultDur;

      sandbox.KF[tc.name]({
        id: `b17-${idx}-${ratio.replace(':', 'x')}`,
        mount,
        tl,
        at,
        dur,
        ratio,
        variant: tc.variant,
        props: srcDemo.props,
      });

      assert.ok(tl.duration() <= at + dur + 1e-4, `${tc.name} must stay within [at, at+dur]`);

      tl.seek(0, false);
      const s0 = JSON.stringify(snap(mount));
      tl.seek(at + dur * 0.35, false);
      const sEarly = JSON.stringify(snap(mount));
      tl.seek(at + dur * 0.52, false);
      const sMid = JSON.stringify(snap(mount));
      tl.seek(at + dur, false);
      const sEnd = JSON.stringify(snap(mount));

      // Scrub backwards and re-verify bit-exact equality
      tl.seek(at + dur * 0.52, false);
      assert.equal(JSON.stringify(snap(mount)), sMid, `${tc.name}(${tc.variant}, ${ratio}) mid backward seek`);
      tl.seek(at + dur * 0.35, false);
      assert.equal(JSON.stringify(snap(mount)), sEarly, `${tc.name}(${tc.variant}, ${ratio}) early backward seek`);
      tl.seek(0, false);
      assert.equal(JSON.stringify(snap(mount)), s0, `${tc.name}(${tc.variant}, ${ratio}) start backward seek`);
      tl.seek(at + dur, false);
      assert.equal(JSON.stringify(snap(mount)), sEnd, `${tc.name}(${tc.variant}, ${ratio}) end re-seek`);
      assert.notEqual(sEnd, s0, `${tc.name}(${tc.variant}, ${ratio}) must visibly animate`);
    }
  });
});

test('Batch 17-3: semantic recommender & MIT HyperFrames compiler wire scroll-brake, timeline-travel, and terminal-3d cleanly', () => {
  const sbRec = recommendComponentsForWindow({ text: '看这一整年的更新日志 changelog，一直在更新，今天这条最重磅', position: 'any', recentUsedIds: [] });
  assert.equal(sbRec.candidates[0]?.id, 'scroll-brake');

  const ttRec = recommendComponentsForWindow({ text: '沿着版本史做一次时间旅行，从 v1.0 到现在一路演进', position: 'any', recentUsedIds: [] });
  assert.equal(ttRec.candidates[0]?.id, 'timeline-travel');

  const t3Rec = recommendComponentsForWindow({ text: '用三个终端做 3D 终端空间巡航，把三步命令一口气跑完', position: 'any', recentUsedIds: [] });
  assert.equal(t3Rec.candidates[0]?.id, 'terminal-3d');

  // Full MIT compile check
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b17-sc-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = ProjectConfigSchema.parse({
      projectId: 'b17-shotcraft',
      title: 'Batch 17 Shotcraft Cards',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'studio-obsidian',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 18,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'b17-shotcraft',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 18,
      cues: [
        { index: 1, startSec: 0, endSec: 5, text: '先看一整年的更新日志，长卷急刹停在最重磅这一条' },
        { index: 2, startSec: 5, endSec: 10, text: '再沿版本史水平加速旅行，直抵今天的新版本' },
        { index: 3, startSec: 10, endSec: 18, text: '最后用三站 3D 空间终端命令，一键初始化、渲染并导出成片' },
      ],
    });
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b17-shotcraft',
      title: 'Batch 17 Shotcraft Cards',
      aspectRatio: '16:9',
      durationSec: 18,
      approvedByUser: true,
      directorNotes: ['验证三个 video-shotcraft 重构组件在 MIT 模式下完整编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 5,
          transcriptExcerpt: '先看一整年的更新日志，长卷急刹停在最重磅这一条',
          visualSubject: '更新日志长卷急刹',
          speakerLayout: 'pip-canvas',
          layoutRationale: '高密度长卷急刹主舞台展示',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'scroll-brake',
            variant: 'reticle-lock',
            props: {
              title: 'Studio',
              subtitle: 'Changelog',
              target: { version: 'v2.41', title: '统一工作台上线', desc: '全流程可视化微调' },
            },
            motionRationale: '长卷高速掠过加同帧准星锁定',
          },
        },
        {
          id: 'seg-02',
          startSec: 5,
          endSec: 10,
          transcriptExcerpt: '再沿版本史水平加速旅行，直抵今天的新版本',
          visualSubject: '版本史时间轴横移旅行',
          speakerLayout: 'pip-canvas',
          layoutRationale: '横向时间旅行展示演进节奏',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'timeline-travel',
            variant: 'card',
            props: {
              title: '演进历程',
              stops: [
                { label: 'v1.0', time: '2025', title: '起步' },
                { label: 'v2.0', time: '2026 Q1', title: '提速' },
                { label: 'Today', time: 'NOW', title: 'AI 导演' },
              ],
            },
            motionRationale: '沿水平轴三段变速旅行并推近末卡',
          },
        },
        {
          id: 'seg-03',
          startSec: 10,
          endSec: 18,
          transcriptExcerpt: '最后用三站 3D 空间终端命令，一键初始化、渲染并导出成片',
          visualSubject: '3D 空间三终端工作流',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全屏展现 3D 空间深度与终端巡航',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'terminal-3d',
            variant: 'stage',
            props: {
              windows: [
                { step: '01', name: 'init', command: 'studio init ep01', lines: [{ mark: 'pass', key: 'ok', value: 'ready' }] },
                { step: '02', name: 'render', command: 'studio render ep01', lines: [{ kind: 'progress', total: 12, unit: 'shots' }] },
                { step: '03', name: 'export', command: 'studio export', lines: [{ kind: 'ready', badge: 'READY', text: 'final.mp4' }] },
              ],
            },
            motionRationale: '三窗 3D 飞行巡航配正弦拉远全貌',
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
    assert.ok(html.includes('scroll-brake.css') && html.includes('scroll-brake.js'));
    assert.ok(html.includes('timeline-travel.css') && html.includes('timeline-travel.js'));
    assert.ok(html.includes('terminal-3d.css') && html.includes('terminal-3d.js'));
    assert.ok(!html.includes('gsap.min.js'), 'MIT compiled output must remain zero-GSAP');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
