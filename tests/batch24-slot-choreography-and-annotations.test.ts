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
  type ProjectConfig,
  type TranscriptFile,
} from '@studio/schema';
import {
  buildCameraSchedule,
  buildProjectComponentCandidates,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  detectMacroStructures,
  emitARollCameraScript,
  emitPrimitivesJs,
  emitSlotMountChoreographyScript,
  emitStageAnnotationsScript,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function makeProject(overrides?: Partial<ProjectConfig>): ProjectConfig {
  return ProjectConfigSchema.parse({
    projectId: 'b24-choreography',
    title: 'Batch 24 Universal Slot Choreography & Zero-Code Annotations',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'matte-charcoal',
    subtitleStyle: 'cinema-clean',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 16,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.35 },
    ...overrides,
  });
}

function makeTranscript(durationSec = 16): TranscriptFile {
  return TranscriptFileSchema.parse({
    projectId: 'b24-choreography',
    sourceSrt: 'assets/subtitles.srt',
    durationSec,
    cues: [
      { index: 1, startSec: 0, endSec: 4, text: '先全屏展示四宫格，再反转落地到右侧边栏同时切出全屏真人' },
      { index: 2, startSec: 4, endSec: 8, text: '全屏口播里主槽稳定在右侧，真人镜头镜内平滑推拉呼吸' },
      { index: 3, startSec: 8, endSec: 16, text: '单镜长镜头依次完成降级背景、分身吸入、顶栏刷新与光标弯箭头批注' },
    ],
  });
}

function createFakeEl(tag = 'div', id = '') {
  const attrs: Record<string, string> = {};
  const classes = new Set<string>();
  const children: any[] = [];
  const el: any = {
    tagName: tag.toUpperCase(),
    nodeType: 1,
    id,
    className: '',
    textContent: '',
    innerHTML: '',
    attrs,
    children,
    childNodes: children,
    style: {
      opacity: '',
      transform: '',
      transformOrigin: '',
      borderRadius: '',
      boxShadow: '',
      zIndex: '',
      filter: '',
      left: '',
      top: '',
      width: '',
      height: '',
      display: '',
      objectPosition: '',
      strokeDashoffset: '',
      setProperty(k: string, v: string) {
        (this as Record<string, any>)[k] = v;
      },
    } as Record<string, any>,
    classList: {
      add: (...names: string[]) => names.forEach((n) => classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
      toggle: (n: string, force?: boolean) => {
        const next = force === undefined ? !classes.has(n) : Boolean(force);
        if (next) classes.add(n);
        else classes.delete(n);
        return next;
      },
      contains: (n: string) => classes.has(n),
    },
    setAttribute(k: string, v: string) {
      if (k === 'id') this.id = String(v);
      else if (k === 'class') this.className = String(v);
      else attrs[k] = String(v);
    },
    getAttribute(k: string) {
      if (k === 'id') return this.id;
      if (k === 'class') return this.className;
      return attrs[k] ?? null;
    },
    appendChild(child: any) {
      children.push(child);
      return child;
    },
    insertBefore(child: any) {
      children.unshift(child);
      return child;
    },
    cloneNode() {
      return createFakeEl(tag, '');
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  return el;
}

test('Batch 24-1: sequence[] enforces strict non-overlap, clean-break rejects legacy modes, and chromeCues update stage chrome deterministically', () => {
  const base = {
    version: '1.0' as const,
    projectId: 'b24-seq',
    title: 'Sequence Validation',
    aspectRatio: '16:9' as const,
    durationSec: 10,
    approvedByUser: true,
    directorNotes: ['校验 sequence 非重叠与废弃模式剔除'],
  };

  // 1. Overlapping sequence[] acts must fail schema validation (spatial uniqueness enforced)
  assert.throws(
    () =>
      StoryboardSchema.parse({
        ...base,
        segments: [
          {
            id: 'seg-01',
            startSec: 0,
            endSec: 10,
            transcriptExcerpt: '重叠测试',
            visualSubject: '重叠测试',
            speakerLayout: 'pip-canvas',
            layoutRationale: '测试',
            bRoll: {
              mode: 'library',
              motionRationale: '重叠非法',
              sequence: [
                { startOffsetSec: 0, endOffsetSec: 5, mode: 'library', componentId: 'clean-heading', props: {} },
                { startOffsetSec: 4.5, mode: 'library', componentId: 'kpi-row', props: {} },
              ],
            },
          },
        ],
      }),
    /同一时刻主卡槽唯一/,
  );

  // 2. Removed modes & deprecated cameraMove: 'reframe-slide' rejected cleanly
  for (const bad of [
    { cameraMove: 'reframe-slide', bRoll: { mode: 'none', motionRationale: 'x' } },
    { cameraMove: 'static', bRoll: { mode: 'primitive', componentId: 'kinetic-typo', motionRationale: 'x' } },
    { cameraMove: 'static', bRoll: { mode: 'continue', motionRationale: 'x' } },
  ]) {
    assert.throws(() =>
      StoryboardSchema.parse({
        ...base,
        segments: [
          {
            id: 'seg-01',
            startSec: 0,
            endSec: 10,
            transcriptExcerpt: '废弃测试',
            visualSubject: '废弃测试',
            speakerLayout: 'full-center',
            layoutRationale: '测试',
            ...(bad as Record<string, unknown>),
          },
        ],
      }),
    );
  }

  // 3. Valid multi-act sequence[] with sectionHeader & subTabs emits chromeCues and drives setupStageChrome deterministically
  const sb = StoryboardSchema.parse({
    ...base,
    stageChrome: { enabled: true, brandLabel: 'STUDIO', subTabsStyle: 'pills' },
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 10,
        transcriptExcerpt: '单镜三幕顶栏原地刷新',
        visualSubject: '三幕演进',
        speakerLayout: 'pip-canvas',
        layoutRationale: '长镜头单站位',
        sectionHeader: { index: '01', title: '初始阶段' },
        subTabs: { items: ['拆解', '对比', '结论'], activeIndex: 0 },
        bRoll: {
          mode: 'library',
          motionRationale: 'sequence[] 串联三幕并原地更新顶栏标签',
          sequence: [
            {
              startOffsetSec: 0,
              endOffsetSec: 3.5,
              mode: 'library',
              componentId: 'clean-heading',
              props: { title: '第一幕' },
              sharedTransition: { mode: 'swap', durSec: 0.4 },
            },
            {
              startOffsetSec: 3.5,
              endOffsetSec: 7.0,
              mode: 'library',
              componentId: 'vs-table',
              props: {},
              sectionHeader: { index: '02', title: '中段对比' },
              subTabs: { items: ['拆解', '对比', '结论'], activeIndex: 1 },
              sharedTransition: { mode: 'swap', durSec: 0.4 },
            },
            {
              startOffsetSec: 7.0,
              mode: 'library',
              componentId: 'kpi-row',
              props: {},
              sectionHeader: { index: '03', title: '最终结论' },
              subTabs: { items: ['拆解', '对比', '结论'], activeIndex: 2 },
            },
          ],
        },
      },
    ],
  });

  const project = makeProject({ durationSec: 10 });
  const transcript = makeTranscript(10);
  const timeline = compileStoryboardToTimeline({ project, storyboard: sb, transcript });
  const cues = timeline.aRoll.segments[0]?.chromeCues;
  assert.ok(cues && cues.length === 2, 'should emit 2 intra-segment chromeCues');
  assert.equal(cues[0]?.atSec, 3.5);
  assert.equal(cues[0]?.sectionHeader?.title, '中段对比');
  assert.equal(cues[1]?.atSec, 7.0);
  assert.equal(cues[1]?.subTabs?.activeIndex, 2);

  // Run stage-runtime.js setupStageChrome in VM and verify forward & backward determinism
  const kfTimelineCode = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
  const stageRuntimeCode = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/stage-runtime.js'), 'utf8');
  const els: Record<string, any> = {
    'layer-stage-chrome': createFakeEl('div', 'layer-stage-chrome'),
    'studio-chrome-chapter': createFakeEl('div', 'studio-chrome-chapter'),
    'studio-subtabs': createFakeEl('div', 'studio-subtabs'),
    'studio-section-header': createFakeEl('div', 'studio-section-header'),
    'studio-sec-idx': createFakeEl('span', 'studio-sec-idx'),
    'studio-sec-title': createFakeEl('span', 'studio-sec-title'),
  };
  const sandbox: Record<string, any> = {
    window: null,
    document: {
      getElementById: (id: string) => els[id] ?? null,
      createElement: (tag: string) => createFakeEl(tag),
    },
    Math,
    Array,
    Object,
    String,
    Number,
    Boolean,
    isFinite,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfTimelineCode, sandbox);
  vm.runInContext(stageRuntimeCode, sandbox);
  sandbox.__segs = timeline.aRoll.segments;
  vm.runInContext(
    `var tl = window.KFTimeline.timeline({ paused: true });
     tl.duration(10);
     setupStageChrome(tl, 10, { enabled: true }, window.__segs);
     tl.set({}, {}, 10);
     window.__tl = tl;`,
    sandbox,
  );

  const activeTabText = () =>
    els['studio-subtabs'].children.find((c: any) => c.classList.contains('is-active'))?.textContent;

  sandbox.__tl.seek(1.0);
  assert.equal(els['studio-sec-title'].textContent, '初始阶段');
  assert.equal(activeTabText(), '拆解');

  sandbox.__tl.seek(5.0);
  assert.equal(els['studio-sec-title'].textContent, '中段对比');
  assert.equal(activeTabText(), '对比');

  sandbox.__tl.seek(8.5);
  assert.equal(els['studio-sec-title'].textContent, '最终结论');
  assert.equal(activeTabText(), '结论');

  // Rewind back to 1.0s
  sandbox.__tl.seek(1.0);
  assert.equal(els['studio-sec-title'].textContent, '初始阶段');
  assert.equal(activeTabText(), '拆解');
});

test('Batch 24-2: Cross-segment flip-to-next morphs geometry from fullscreen B-roll (Rect_A) into overlay-right (Rect_B) while fullscreen A-roll reveals', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b24-flip-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const project = makeProject({ durationSec: 8 });
    const transcript = makeTranscript(8);
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: project.projectId,
      title: 'Fullscreen Flip Landing',
      aspectRatio: '16:9',
      durationSec: 8,
      approvedByUser: true,
      directorNotes: ['全屏 B-roll 反转落地至下一镜右侧卡槽，同时出现全屏 A-roll'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          transcriptExcerpt: '先看全屏四宫格总览',
          visualSubject: '全屏 B-roll',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全屏 B-roll 开场',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'bento-grid',
            sharedTransition: { mode: 'flip-to-next', axis: 'y', direction: 1, durSec: 0.54 },
            props: { cells: [{ title: 'A' }, { title: 'B' }] },
            motionRationale: '全屏 B-roll 反转缩小落位到下一镜右侧侧栏',
          },
        },
        {
          id: 'seg-02',
          startSec: 4,
          endSec: 8,
          transcriptExcerpt: '切回全屏真人同时右侧翻出 KPI 结论卡',
          visualSubject: '全屏真人 + 右侧承接卡',
          speakerLayout: 'full-center',
          layoutRationale: '全屏 A-roll 出现',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'kpi-row',
            slotPlacement: 'overlay-right',
            props: { items: [{ value: '100×', label: '提效' }] },
            motionRationale: '右侧槽位承接全屏翻面并换组件',
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    const { outDir } = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });
    const stageJs = fs.readFileSync(path.join(outDir, 'stage.js'), 'utf8');
    const stageMatch = /var STAGE_DATA = (\{[\s\S]*?\n\});/.exec(stageJs);
    assert.ok(stageMatch);
    const stageData = JSON.parse(stageMatch[1]!);

    const [c1, c2] = stageData.clips;
    assert.equal(c1.rect.w, 100);
    assert.ok(c2.rect.w < 55 && c2.rect.x > 40, `expected overlay-right rect, got ${JSON.stringify(c2.rect)}`);
    // Bidirectional partnerRect injected by compiler
    assert.deepEqual(c1.sharedTransition.partnerRect, {
      x: c2.rect.x,
      y: c2.rect.y,
      w: c2.rect.w,
      h: c2.rect.h,
    });
    assert.deepEqual(c2.sharedTransitionIn.partnerRect, {
      x: c1.rect.x,
      y: c1.rect.y,
      w: c1.rect.w,
      h: c1.rect.h,
    });

    // Scrub runtime in VM and verify geometry + flip interpolation & backward determinism
    const kfTimelineCode = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
    const slotScript = emitSlotMountChoreographyScript({
      cameraInOut: 'cameraInOut',
      snapSettle: 'snapSettle',
      softLand: 'softLand',
      accelExit: 'accelExit',
    });
    const slot1 = createFakeEl('div', `slot-${c1.id}`);
    const slot2 = createFakeEl('div', `slot-${c2.id}`);
    const root = createFakeEl('div', 'root');
    root.setAttribute('data-kf-polarity', 'dark');
    const sandbox: Record<string, any> = {
      window: null,
      document: {
        getElementById: (id: string) => {
          if (id === 'root') return root;
          if (id === `slot-${c1.id}`) return slot1;
          if (id === `slot-${c2.id}`) return slot2;
          return null;
        },
      },
      STAGE_DATA: stageData,
      Math,
      Number,
      String,
      Array,
      Object,
      isFinite,
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.KF = { 'bento-grid': () => {}, 'kpi-row': () => {} };
    vm.createContext(sandbox);
    vm.runInContext(kfTimelineCode, sandbox);
    vm.runInContext(
      `var tl = window.KFTimeline.timeline({ paused: true });
       tl.duration(STAGE_DATA.durationSec);
       ${slotScript}
       tl.set({}, {}, STAGE_DATA.durationSec);
       window.__tl = tl;`,
      sandbox,
    );

    // First half (p ≈ 0.25 -> t = 4.135): c1 translates rightward (> 0px) & rotates Y > 0°, c2 hidden
    sandbox.__tl.seek(4.135);
    const s1First = slot1.style.transform;
    assert.equal(Number(slot1.style.opacity), 1);
    assert.match(s1First, /translate\([1-9][0-9.]*px,/);
    assert.match(s1First, /rotateY\([0-9.]+deg\)/);
    assert.equal(Number(slot2.style.opacity), 0);

    // Second half (p ≈ 0.75 -> t = 4.405): c1 hidden, c2 translates from left (< 0px relative to Rect_B) & rotates Y < 0°
    sandbox.__tl.seek(4.405);
    assert.equal(Number(slot1.style.opacity), 0);
    assert.equal(Number(slot2.style.opacity), 1);
    assert.match(slot2.style.transform, /translate\(-[0-9.]+px,/);
    assert.match(slot2.style.transform, /rotateY\(-[0-9.]+deg\)/);

    // Settled in seg-02 (t = 6.0): c2 clean with zero transform
    sandbox.__tl.seek(6.0);
    assert.equal(Number(slot2.style.opacity), 1);
    assert.equal(slot2.style.transform, '');

    // Rewind to t = 4.135: bit-exact match
    sandbox.__tl.seek(4.135);
    assert.equal(slot1.style.transform, s1First);
    assert.equal(Number(slot2.style.opacity), 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 24-3: demote-backdrop honors dark blur vs light zero-blur rule, and overlay absorb(keepSource:true) auto-targets primary slot with clone-fly', () => {
  const kfTimelineCode = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
  const slotScript = emitSlotMountChoreographyScript({
    cameraInOut: 'cameraInOut',
    snapSettle: 'snapSettle',
    softLand: 'softLand',
    accelExit: 'accelExit',
  });

  function runDemoteScenario(polarity: 'dark' | 'light') {
    const slotA = createFakeEl('div', 'slot-a');
    const slotB = createFakeEl('div', 'slot-b');
    const slotOv = createFakeEl('div', 'slot-ov');
    const transLayer = createFakeEl('div', 'layer-transitions');
    const root = createFakeEl('div', 'root');
    root.setAttribute('data-kf-polarity', polarity);

    const sandbox: Record<string, any> = {
      window: null,
      document: {
        getElementById: (id: string) => {
          if (id === 'root') return root;
          if (id === 'slot-a') return slotA;
          if (id === 'slot-b') return slotB;
          if (id === 'slot-ov') return slotOv;
          if (id === 'layer-transitions') return transLayer;
          return null;
        },
      },
      STAGE_DATA: {
        width: 1920,
        height: 1080,
        durationSec: 10,
        clips: [
          {
            id: 'a',
            mode: 'library',
            componentId: 'mock',
            startSec: 0,
            endSec: 4,
            effectiveStartSec: 0,
            effectiveEndSec: 10,
            animateDurSec: 3.5,
            enterEffect: 'none',
            exitEffect: 'none',
            rect: { x: 0, y: 0, w: 100, h: 100, ratio: '16:9' },
            sharedTransition: { mode: 'demote-backdrop', scale: 0.94, dimOpacity: 0.45, blurPx: 8, durSec: 0.5 },
          },
          {
            id: 'b',
            mode: 'library',
            componentId: 'mock',
            startSec: 4,
            endSec: 10,
            effectiveStartSec: 4,
            effectiveEndSec: 10,
            animateDurSec: 4,
            enterEffect: 'fade',
            exitEffect: 'none',
            rect: { x: 30, y: 20, w: 40, h: 60, ratio: '16:9' },
          },
          {
            id: 'ov',
            mode: 'library',
            componentId: 'mock',
            startSec: 4.5,
            endSec: 6.5,
            effectiveStartSec: 4.5,
            effectiveEndSec: 10,
            animateDurSec: 1.5,
            enterEffect: 'fade',
            exitEffect: 'none',
            rect: { x: 4, y: 20, w: 20, h: 20, ratio: '16:9' },
            sharedTransition: {
              mode: 'absorb',
              keepSource: true,
              targetRect: { x: 30, y: 20, w: 40, h: 60 },
              durSec: 0.5,
              tiltDeg: 6,
            },
          },
        ],
      },
      Math,
      Number,
      String,
      Array,
      Object,
      isFinite,
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.KF = { mock: () => {} };
    vm.createContext(sandbox);
    vm.runInContext(kfTimelineCode, sandbox);
    vm.runInContext(
      `var tl = window.KFTimeline.timeline({ paused: true });
       tl.duration(10);
       ${slotScript}
       tl.set({}, {}, 10);
       window.__tl = tl;`,
      sandbox,
    );
    return { tl: sandbox.__tl, slotA, slotOv, transLayer };
  }

  // Dark polarity: demote-backdrop applies scale(0.94), brightness + blur, zIndex 8
  const dark = runDemoteScenario('dark');
  dark.tl.seek(5.0);
  assert.equal(dark.slotA.style.zIndex, '8');
  assert.equal(dark.slotA.style.transform, 'scale(0.9400)');
  assert.match(dark.slotA.style.filter, /brightness\(0\.550\) blur\(8\.00px\)/);

  // Light polarity: strictly ZERO blur to prevent gray haze
  const light = runDemoteScenario('light');
  light.tl.seek(5.0);
  assert.equal(light.slotA.style.zIndex, '8');
  assert.equal(light.slotA.style.transform, 'scale(0.9400)');
  assert.equal(light.slotA.style.filter, '');
  assert.ok(Number(light.slotA.style.opacity) < 0.8 && Number(light.slotA.style.opacity) > 0.5);

  // absorb(keepSource: true) spawns clone on #layer-transitions at t = 6.75 while original stays visible
  dark.tl.seek(6.75);
  assert.equal(dark.transLayer.children.length, 1);
  const clone = dark.transLayer.children[0];
  assert.equal(clone.className, 'studio-slot-fly-clone');
  assert.equal(clone.style.display, 'block');
  assert.ok(Number(clone.style.opacity) > 0.5);
  assert.equal(dark.slotOv.style.opacity, '1');

  // Rewind before absorb start: clone cleanly hidden, slotA restored to clean scale
  dark.tl.seek(2.0);
  assert.equal(clone.style.display, 'none');
  assert.equal(clone.style.opacity, '0');
  assert.equal(dark.slotA.style.transform, '');
  assert.equal(dark.slotA.style.filter, '');

  // Verify compiler auto-resolves overlay absorb targetRect to primary slot rect when targetRect omitted
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b24-absorb-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    const project = makeProject({ durationSec: 8 });
    const transcript = makeTranscript(8);
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: project.projectId,
      title: 'Auto Absorb Overlay',
      aspectRatio: '16:9',
      durationSec: 8,
      approvedByUser: true,
      directorNotes: ['验证副槽省略 targetRect 自动吸入主槽'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 8,
          transcriptExcerpt: '副槽飞入主槽',
          visualSubject: '副槽吸入主槽',
          speakerLayout: 'split-primary',
          layoutRationale: '分屏',
          bRoll: {
            mode: 'library',
            componentId: 'bento-grid',
            props: {},
            motionRationale: '主槽接收副槽飞入',
            overlays: [
              {
                componentId: 'icon-pop',
                slotPlacement: 'overlay-left',
                startOffsetSec: 1.0,
                endOffsetSec: 3.5,
                sharedTransition: { mode: 'absorb', keepSource: true },
                props: {},
              },
            ],
          },
        },
      ],
    });
    const tl = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    const { outDir } = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline: tl,
      buildProxies: false,
    });
    const stageJs = fs.readFileSync(path.join(outDir, 'stage.js'), 'utf8');
    const stageData = JSON.parse(/var STAGE_DATA = (\{[\s\S]*?\n\});/.exec(stageJs)![1]!);
    const primaryClip = stageData.clips.find((c: any) => c.componentId === 'bento-grid');
    const ovClip = stageData.clips.find((c: any) => c.componentId === 'icon-pop');
    assert.deepEqual(ovClip.sharedTransition.targetRect, {
      x: primaryClip.rect.x,
      y: primaryClip.rect.y,
      w: primaryClip.rect.w,
      h: primaryClip.rect.h,
    });
    assert.equal(ovClip.effectiveEndSec, 8, 'keepSource overlay should remain alive until segment end');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 24-4: bRoll.annotations auto-bundles primitives, mounts #layer-annotations, and seeks deterministically forward & backward', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b24-ann-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    const project = makeProject({ durationSec: 8 });
    const transcript = makeTranscript(8);
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: project.projectId,
      title: 'Zero-Code Stage Annotations',
      aspectRatio: '16:9',
      durationSec: 8,
      approvedByUser: true,
      directorNotes: ['任意 ui-lib 组件零代码叠光标 + 弯箭头 + 划红杠便签'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 8,
          transcriptExcerpt: '光标点中表格同时贴出斜便签划掉旧流程',
          visualSubject: '表格 + 镜级标注层',
          speakerLayout: 'pip-canvas',
          layoutRationale: '全画布展示表格',
          bRoll: {
            mode: 'library',
            componentId: 'vs-table',
            props: {},
            motionRationale: '纯 ui-lib 组件叠零代码标注层',
            annotations: {
              cursor: {
                path: [
                  { at: 0.4, x: 20, y: 30 },
                  { at: 1.6, x: 64, y: 52, shape: 'pointer' },
                ],
                clicks: [1.7],
              },
              callouts: [
                {
                  at: 1.8,
                  endAt: 6.0,
                  x: 78,
                  y: 26,
                  text: '旧流程已淘汰',
                  tone: 'danger',
                  tiltDeg: -3,
                  strikeAt: 2.8,
                  arrowTo: { x: 62, y: 50 },
                },
              ],
            },
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    assert.equal(timeline.annotationTrack?.length, 1);

    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      omitUnusedPrimitives: true,
      buildProxies: false,
    });
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(compiled.outDir, 'styles.css'), 'utf8');
    assert.ok(html.includes('id="layer-annotations"'));
    assert.ok(html.includes('runtime/kf-primitives.js'), 'omitUnusedPrimitives must still bundle primitives when annotations present');
    assert.ok(css.includes('#layer-annotations'));
    assert.match(css, /\.studio-broll-slot\s*\{[^}]*z-index:\s*10;/, 'default broll slot z-index must stay above demote-backdrop z-index 8');

    // Execute setupStageAnnotations in VM and verify cursor + arrow + sticky tag + strike + backward seek
    const kfTimelineCode = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
    const annLayer = createFakeEl('div', 'layer-annotations');
    const sandbox: Record<string, any> = {
      window: null,
      document: {
        getElementById: (id: string) => (id === 'layer-annotations' ? annLayer : null),
        createElement: (tag: string) => createFakeEl(tag),
        createElementNS: (_ns: string, tag: string) => createFakeEl(tag),
        createTextNode: (t: string) => ({ nodeType: 3, textContent: String(t) }),
      },
      Math,
      Number,
      String,
      Array,
      Object,
      isFinite,
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(kfTimelineCode, sandbox);
    vm.runInContext(emitPrimitivesJs(), sandbox);
    vm.runInContext(emitStageAnnotationsScript(), sandbox);
    sandbox.__annClips = timeline.annotationTrack;
    vm.runInContext(
      `var tl = window.KFTimeline.timeline({ paused: true });
       tl.duration(8);
       setupStageAnnotations(tl, 8, window.__annClips, '16:9');
       tl.set({}, {}, 8);
       window.__tl = tl;`,
      sandbox,
    );

    const host = annLayer.children[0];
    assert.ok(host && host.getAttribute('data-layout-ignore') === 'true');
    assert.ok(host.children.length >= 3, 'host should mount cursor + callout anchor + curved arrow SVG');

    sandbox.__tl.seek(0.2);
    const anchor = host.children.find((c: any) => c.className === 'studio-ann-anchor');
    assert.equal(anchor.style.opacity, '0', 'callout must be hidden before at=1.8s');

    sandbox.__tl.seek(3.5);
    assert.equal(Number(anchor.style.opacity), 1);
    const snapMid = JSON.stringify(host.children.map((c: any) => ({ cls: c.className, op: c.style.opacity, tf: c.style.transform })));

    sandbox.__tl.seek(6.5);
    assert.equal(anchor.style.opacity, '0', 'callout must hide after endAt=6.0s');

    // Rewind to 3.5s -> bit-exact restoration
    sandbox.__tl.seek(3.5);
    const snapBack = JSON.stringify(host.children.map((c: any) => ({ cls: c.className, op: c.style.opacity, tf: c.style.transform })));
    assert.equal(snapBack, snapMid, 'stage annotations backward seek must be deterministic');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 24-5: cameraBeats[] validates monotonic bounds and drives deterministic multi-beat push/pull on full-screen long shots', () => {
  const baseSb = {
    version: '1.0' as const,
    projectId: 'b24-beats',
    title: 'Camera Beats Test',
    aspectRatio: '16:9' as const,
    durationSec: 12,
    approvedByUser: true,
    directorNotes: ['长镜头单站位镜内推拉'],
  };

  // Reject non-increasing cameraBeats
  assert.throws(
    () =>
      StoryboardSchema.parse({
        ...baseSb,
        segments: [
          {
            id: 'seg-01',
            startSec: 0,
            endSec: 12,
            transcriptExcerpt: '非法倒序',
            visualSubject: '测试',
            speakerLayout: 'full-center',
            layoutRationale: '测试',
            cameraBeats: [
              { atSec: 5.0, move: 'punch-in' },
              { atSec: 4.0, move: 'slow-pull' },
            ],
            bRoll: { mode: 'none', motionRationale: '纯口播' },
          },
        ],
      }),
    /严格递增/,
  );

  // Reject out-of-bounds cameraBeats (>= segment duration)
  assert.throws(
    () =>
      StoryboardSchema.parse({
        ...baseSb,
        segments: [
          {
            id: 'seg-01',
            startSec: 0,
            endSec: 12,
            transcriptExcerpt: '越界测试',
            visualSubject: '测试',
            speakerLayout: 'full-center',
            layoutRationale: '测试',
            cameraBeats: [{ atSec: 12.0, move: 'punch-in' }],
            bRoll: { mode: 'none', motionRationale: '纯口播' },
          },
        ],
      }),
    /超出本镜时长/,
  );

  // Valid multi-beat long shot
  const sb = StoryboardSchema.parse({
    ...baseSb,
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 12,
        transcriptExcerpt: '12 秒长镜头全屏口播，2.5s 急推强调，6.5s 缓拉释放',
        visualSubject: '全屏长镜头推拉呼吸',
        speakerLayout: 'full-center',
        layoutRationale: '保持全屏站位，镜内推拉',
        cameraMove: 'static',
        cameraBeats: [
          { atSec: 2.5, move: 'punch-in' },
          { atSec: 6.5, move: 'slow-pull', durSec: 3.0 },
        ],
        bRoll: { mode: 'none', motionRationale: '纯口播节奏呼吸' },
      },
    ],
  });

  const project = makeProject({ durationSec: 12 });
  const transcript = makeTranscript(12);
  const timeline = compileStoryboardToTimeline({ project, storyboard: sb, transcript });
  const schedule = buildCameraSchedule(timeline);
  assert.equal(schedule[0]?.cameraBeats?.length, 2);

  // Execute setupARollCamera in VM
  const kfTimelineCode = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
  const box = createFakeEl('div', 'aroll-camera');
  const video = createFakeEl('video', 'a-roll-master');
  const sandbox: Record<string, any> = {
    window: null,
    document: {
      getElementById: (id: string) => {
        if (id === 'aroll-camera') return box;
        if (id === 'a-roll-master') return video;
        return null;
      },
    },
    Math,
    Number,
    String,
    Array,
    Object,
    isFinite,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(kfTimelineCode, sandbox);
  vm.runInContext(emitARollCameraScript(), sandbox);
  sandbox.__schedule = schedule;
  vm.runInContext(
    `var tl = window.KFTimeline.timeline({ paused: true });
     tl.duration(12);
     setupARollCamera(tl, 12, window.__schedule, { x: 0.5, y: 0.35 });
     tl.set({}, {}, 12);
     window.__tl = tl;`,
    sandbox,
  );

  // t = 1.0s (initial static): video scale === 1.0000
  sandbox.__tl.seek(1.0);
  const tfStatic = video.style.transform;
  assert.match(tfStatic, /scale\(1\.0000\)/);

  // t = 3.5s (after punch-in beat at 2.5s): video scale === 1.1200
  sandbox.__tl.seek(3.5);
  const tfPunched = video.style.transform;
  assert.match(tfPunched, /scale\(1\.1200\)/);

  // t = 8.0s (midway through 3s slow-pull from 6.5s..9.5s): scale strictly between 1.01 and 1.11
  sandbox.__tl.seek(8.0);
  const mMid = /scale\(([0-9.]+)\)/.exec(video.style.transform);
  assert.ok(mMid && Number(mMid[1]) > 1.01 && Number(mMid[1]) < 1.11, `expected mid slow-pull scale, got ${video.style.transform}`);

  // t = 10.5s (settled after slow-pull): scale === 1.0000
  sandbox.__tl.seek(10.5);
  assert.match(video.style.transform, /scale\(1\.0000\)/);

  // Rewind to t = 3.5s and t = 1.0s -> exact deterministic match
  sandbox.__tl.seek(3.5);
  assert.equal(video.style.transform, tfPunched);
  sandbox.__tl.seek(1.0);
  assert.equal(video.style.transform, tfStatic);
});

test('Batch 24-6: detectMacroStructures surfaces sequence-merge-candidate for consecutive same-staging beats and splits on jump cuts, long pauses & closing CTA', () => {
  const project = makeProject({ durationSec: 24 });
  const transcript = TranscriptFileSchema.parse({
    projectId: 'b24-merge',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 24,
    cues: [
      { index: 1, startSec: 0, endSec: 4, text: '我们先聊聊为什么这套底层逻辑这么关键' },
      { index: 2, startSec: 4, endSec: 8, text: '把节奏理顺之后，整体观感会立刻上一个台阶' },
      { index: 3, startSec: 8, endSec: 12, text: '而且你不需要来回切换机位也能讲得很通透' },
      { index: 4, startSec: 12, endSec: 16, text: '继续顺着这个思路把最后一个细节讲清楚' },
      { index: 5, startSec: 16, endSec: 20, text: '把这几个点串起来你就完全掌握了' },
      { index: 6, startSec: 20, endSec: 24, text: '如果觉得有收获，欢迎点个关注评论区聊聊' },
    ],
  });

  const suggestions = buildProjectComponentCandidates({ transcript, project });
  // Force clean synthetic staging runs to verify both B-roll sequence[] merge & full-center cameraBeats[] merge + hard break boundaries
  suggestions[0]!.directorAdvice!.staging.layout = 'pip-canvas';
  suggestions[0]!.directorAdvice!.transition.exitEffect = undefined;
  suggestions[1]!.directorAdvice!.staging.layout = 'pip-canvas';
  suggestions[2]!.directorAdvice!.staging.layout = 'full-center';
  suggestions[3]!.directorAdvice!.staging.layout = 'full-center';
  suggestions[4]!.directorAdvice!.staging.layout = 'full-center';
  suggestions[5]!.directorAdvice!.staging.layout = 'full-center';

  // 1. Clean case: win-01..win-02 merge into pip-canvas sequence[]; win-03..win-05 merge into full-center cameraBeats[]; closing CTA win-06 stays separate
  const cleanHints = detectMacroStructures(suggestions);
  const merges = cleanHints.filter((h) => h.kind === 'sequence-merge-candidate');
  assert.equal(merges.length, 2);
  assert.equal(merges[0]!.startWindowId, 'win-01');
  assert.equal(merges[0]!.endWindowId, 'win-02');
  assert.ok(merges[0]!.recommendation.includes('sequence[]'));
  assert.equal(merges[1]!.startWindowId, 'win-03');
  assert.equal(merges[1]!.endWindowId, 'win-05');
  assert.ok(merges[1]!.recommendation.includes('cameraBeats[]'));

  // 2. Major rough-cut jump cut at 4.0s blocks win-01..win-02 merge; long pause (>= 0.65s) after win-03 splits win-03 from win-04..win-05
  suggestions[2]!.directorAdvice!.prosody = {
    ...(suggestions[2]!.directorAdvice!.prosody ?? { peakCount: 0, pace: 'normal' }),
    pauseAfterSec: 0.8,
  };
  const guardedHints = detectMacroStructures(suggestions, {
    jumpCuts: [{ atSec: 4.0, removedSec: 2.2, visualJumpRisk: 'high' }],
  });
  const guardedMerges = guardedHints.filter((h) => h.kind === 'sequence-merge-candidate');
  assert.equal(guardedMerges.length, 1, 'jump cut at 4.0s must block win-01..win-02 merge');
  assert.equal(guardedMerges[0]!.startWindowId, 'win-04', 'long pause after win-03 must split win-03 out of win-04..win-05');
  assert.equal(guardedMerges[0]!.endWindowId, 'win-05');
});
