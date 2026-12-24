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
  load('ui-lib/components/brace-expand.js');
  load('ui-lib/components/card-flip-reveal.js');
  load('ui-lib/components/scan-verify.js');
  load('ui-lib/components/avatar-slot-cycle.js');

  return { sandbox, FakeEl, snap };
}

test('Batch 18-1: brace-expand, card-flip-reveal, scan-verify, and avatar-slot-cycle seek bit-exact across all variants & ratios', () => {
  const { sandbox, FakeEl, snap } = bootRuntime();

  const matrix: Array<{ name: string; variant: string; useAlt?: boolean }> = [
    { name: 'brace-expand', variant: 'braces' },
    { name: 'brace-expand', variant: 'brackets', useAlt: true },
    { name: 'brace-expand', variant: 'transparent' },
    { name: 'card-flip-reveal', variant: 'row' },
    { name: 'card-flip-reveal', variant: 'single', useAlt: true },
    { name: 'card-flip-reveal', variant: 'transparent' },
    { name: 'scan-verify', variant: 'document' },
    { name: 'scan-verify', variant: 'code', useAlt: true },
    { name: 'scan-verify', variant: 'transparent' },
    { name: 'avatar-slot-cycle', variant: 'card' },
    { name: 'avatar-slot-cycle', variant: 'inline', useAlt: true },
    { name: 'avatar-slot-cycle', variant: 'transparent' },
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
        id: `b18-${idx}-${ratio.replace(':', 'x')}`,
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
      tl.seek(at + dur * 0.28, false);
      const sEarly = JSON.stringify(snap(mount));
      tl.seek(at + dur * 0.56, false);
      const sMid = JSON.stringify(snap(mount));
      tl.seek(at + dur, false);
      const sEnd = JSON.stringify(snap(mount));

      tl.seek(at + dur * 0.56, false);
      assert.equal(JSON.stringify(snap(mount)), sMid, `${tc.name}(${tc.variant}, ${ratio}) mid backward seek`);
      tl.seek(at + dur * 0.28, false);
      assert.equal(JSON.stringify(snap(mount)), sEarly, `${tc.name}(${tc.variant}, ${ratio}) early backward seek`);
      tl.seek(0, false);
      assert.equal(JSON.stringify(snap(mount)), s0, `${tc.name}(${tc.variant}, ${ratio}) start backward seek`);
      tl.seek(at + dur, false);
      assert.equal(JSON.stringify(snap(mount)), sEnd, `${tc.name}(${tc.variant}, ${ratio}) end re-seek`);
      assert.notEqual(sEnd, s0, `${tc.name}(${tc.variant}, ${ratio}) must visibly animate`);
    }
  });
});

test('Batch 18-2: semantic recommender accurately surfaces all 4 new P0 Shotcraft components on natural Chinese prompts', () => {
  const beRec = recommendComponentsForWindow({
    text: '用一对花括号拉开幕布做极简技术概念定调，直接点出核心引擎',
    position: 'opening',
    recentUsedIds: [],
  });
  assert.equal(beRec.candidates[0]?.id, 'brace-expand', `expected brace-expand #1, got ${beRec.candidates.slice(0, 3).map((c) => c.id).join(', ')}`);

  const cfRec = recommendComponentsForWindow({
    text: '把这三项改造逐张翻面揭晓，正面是功能，背面翻出三个硬核成果数据',
    position: 'any',
    recentUsedIds: [],
  });
  assert.equal(cfRec.candidates[0]?.id, 'card-flip-reveal', `expected card-flip-reveal #1, got ${cfRec.candidates.slice(0, 3).map((c) => c.id).join(', ')}`);

  const svRec = recommendComponentsForWindow({
    text: 'AI 正在扫光解析这份文档，自动校验每一条规则逐项体检通过',
    position: 'any',
    recentUsedIds: [],
  });
  assert.equal(svRec.candidates[0]?.id, 'scan-verify', `expected scan-verify #1, got ${svRec.candidates.slice(0, 3).map((c) => c.id).join(', ')}`);

  const asRec = recommendComponentsForWindow({
    text: '一个 AI 同时扮演导演、剪辑、动效、音频师多种角色，一个位置轮换切换不同身份',
    position: 'any',
    recentUsedIds: [],
  });
  assert.equal(asRec.candidates[0]?.id, 'avatar-slot-cycle', `expected avatar-slot-cycle #1, got ${asRec.candidates.slice(0, 3).map((c) => c.id).join(', ')}`);
});

test('Batch 18-3: MIT HyperFrames compilation & Skill knowledge layer consistency across all 7 Shotcraft P0 components', () => {
  // 1. Skill knowledge layer consistency assertions
  const indexMd = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib', 'INDEX.md'), 'utf8');
  const routingMd = fs.readFileSync(
    path.join(STUDIO_ROOT, '.agents', 'skills', 'talking-head-editor', 'references', 'rhetoric-routing.md'),
    'utf8',
  );
  const policyMd = fs.readFileSync(
    path.join(STUDIO_ROOT, '.agents', 'skills', 'talking-head-editor', 'references', 'component-selection-policy.md'),
    'utf8',
  );
  const skillMd = fs.readFileSync(
    path.join(STUDIO_ROOT, '.agents', 'skills', 'talking-head-editor', 'SKILL.md'),
    'utf8',
  );

  const allSevenShotcraft = [
    'scroll-brake',
    'timeline-travel',
    'terminal-3d',
    'brace-expand',
    'card-flip-reveal',
    'scan-verify',
    'avatar-slot-cycle',
  ];

  for (const id of allSevenShotcraft) {
    assert.ok(indexMd.includes('`' + id + '`'), `ui-lib/INDEX.md missing ${id}`);
    assert.ok(routingMd.includes('`' + id + '`'), `rhetoric-routing.md missing ${id}`);
    assert.ok(policyMd.includes('`' + id + '`'), `component-selection-policy.md missing ${id}`);
  }
  const countMatch = policyMd.match(/全量\s*(\d+)\s*个可用官方组件/);
  assert.ok(countMatch && Number(countMatch[1]) >= 85, 'component-selection-policy.md must reflect >= 85 usable components');
  assert.ok(!skillMd.includes('14 个声明式导演积木'), 'SKILL.md must not contain stale 14 declarative primitives count');

  // 2. Full MIT HyperFrames compilation smoke check for the 4 new components
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b18-sc-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = ProjectConfigSchema.parse({
      projectId: 'b18-shotcraft-p0',
      title: 'Batch 18 Shotcraft P0',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'espresso-amber',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 18,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const transcript = TranscriptFileSchema.parse({
      projectId: 'b18-shotcraft-p0',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 18,
      cues: [
        { index: 1, startSec: 0, endSec: 4, text: '先用括号拉幕引出核心引擎概念' },
        { index: 2, startSec: 4, endSec: 9, text: '这三项改造逐张翻面揭晓量化成果' },
        { index: 3, startSec: 9, endSec: 13.5, text: '接着由 AI 扫光自动校验六项发布规则' },
        { index: 4, startSec: 13.5, endSec: 18, text: '一个 AI 在同一槽位里轮换导演剪辑动效音频师' },
      ],
    });
    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b18-shotcraft-p0',
      title: 'Batch 18 Shotcraft P0',
      aspectRatio: '16:9',
      durationSec: 18,
      approvedByUser: true,
      directorNotes: ['验证 Batch 18 四个新 P0 组件在 MIT 模式下完整编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: '先用括号拉幕引出核心引擎概念',
          visualSubject: '括号拉幕定调',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '开场符号定调',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'brace-expand',
            variant: 'braces',
            props: { kicker: '// CORE', title: '确定性时间轴', accentWord: '确定性', subtitle: '单强调色零抖动' },
            motionRationale: '符号弹开拉开主标题',
          },
        },
        {
          id: 'seg-02',
          startSec: 4,
          endSec: 9,
          transcriptExcerpt: '这三项改造逐张翻面揭晓量化成果',
          visualSubject: '3D 因果翻面卡',
          speakerLayout: 'pip-canvas',
          layoutRationale: '主舞台展示三卡 3D 翻面',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'card-flip-reveal',
            variant: 'row',
            props: {
              title: '三项改造',
              items: [
                { frontTitle: '自动粗剪', backValue: '3.2×', backLabel: '出片提速' },
                { frontTitle: '语义选卡', backValue: '−68%', backLabel: '手调耗时', highlight: true },
              ],
            },
            motionRationale: '正面功能翻出背面结论数字',
          },
        },
        {
          id: 'seg-03',
          startSec: 9,
          endSec: 13.5,
          transcriptExcerpt: '接着由 AI 扫光自动校验六项发布规则',
          visualSubject: '四角取景扫光校验',
          speakerLayout: 'pip-canvas',
          layoutRationale: '全出血展示规则扫描校验',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'scan-verify',
            variant: 'document',
            props: {
              title: '发布前体检',
              items: [
                { label: 'Schema 校验', value: '0 err', status: 'pass' },
                { label: '人脸防碰撞', value: '360px', status: 'pass' },
                { label: 'MIT 零 GSAP', value: 'CLEAN', status: 'pass' },
              ],
            },
            motionRationale: '单强调色扫描光带逐行点亮通过',
          },
        },
        {
          id: 'seg-04',
          startSec: 13.5,
          endSec: 18,
          transcriptExcerpt: '一个 AI 在同一槽位里轮换导演剪辑动效音频师',
          visualSubject: '对焦框角色轮换',
          speakerLayout: 'pip-canvas',
          layoutRationale: '句中四角对焦框轮换角色图标',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'avatar-slot-cycle',
            variant: 'card',
            props: {
              prefix: '一个 AI，替你当',
              suffix: '全能搭档',
              items: [
                { label: '导演', icon: 'director' },
                { label: '剪辑', icon: 'editor' },
                { label: '动效', icon: 'animator' },
              ],
            },
            motionRationale: '钉死对焦框垂直弹簧切换角色',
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
    assert.ok(html.includes('brace-expand.css') && html.includes('brace-expand.js'));
    assert.ok(html.includes('card-flip-reveal.css') && html.includes('card-flip-reveal.js'));
    assert.ok(html.includes('scan-verify.css') && html.includes('scan-verify.js'));
    assert.ok(html.includes('avatar-slot-cycle.css') && html.includes('avatar-slot-cycle.js'));
    assert.ok(!html.includes('gsap.min.js'), 'MIT compiled output must remain zero-GSAP');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
