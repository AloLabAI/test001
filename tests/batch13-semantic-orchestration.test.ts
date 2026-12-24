import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '@studio/schema';
import {
  COMPONENT_SEMANTIC_CATALOG,
  DEFAULT_COMPONENT_DURS,
  buildProjectComponentCandidates,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  detectMacroStructures,
  detectSemanticHints,
  emitPrimitivesJs,
  formatComponentCandidatesMarkdown,
  lintStoryboard,
  recommendComponentsForWindow,
  recommendMediaCameraMode,
  summarizeEpisodeForChannel,
} from '@studio/compiler';

const STUDIO_ROOT = path.resolve(import.meta.dirname, '..');

function createMockDomSandbox() {
  class MockEl {
    tagName: string;
    className = '';
    textContent = '';
    innerHTML = '';
    src = '';
    alt = '';
    style: Record<string, string> = {};
    attrs: Record<string, string> = {};
    children: MockEl[] = [];
    childNodes: MockEl[] = [];
    private classes = new Set<string>();
    classList = {
      add: (...names: string[]) => names.forEach((n) => this.classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => this.classes.delete(n)),
      toggle: (name: string, force?: boolean) => {
        const next = force === undefined ? !this.classes.has(name) : Boolean(force);
        if (next) this.classes.add(name);
        else this.classes.delete(name);
        return next;
      },
      contains: (name: string) => this.classes.has(name),
    };
    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
    }
    setAttribute(k: string, v: string) {
      this.attrs[k] = String(v);
    }
    getAttribute(k: string) {
      return this.attrs[k] ?? null;
    }
    appendChild(child: MockEl) {
      this.children.push(child);
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child: MockEl) {
      this.children.unshift(child);
      this.childNodes.unshift(child);
      return child;
    }
    get firstChild(): MockEl | null {
      return this.children[0] ?? null;
    }
  }

  const sandbox: Record<string, any> = {
    window: null,
    document: {
      createElement: (tag: string) => new MockEl(tag),
      createElementNS: (_ns: string, tag: string) => new MockEl(tag),
      createTextNode: (t: string) => {
        const n = new MockEl('#text');
        n.textContent = String(t);
        return n;
      },
    },
    Math,
    Number,
    String,
    Array,
    Object,
    Infinity,
    isFinite,
    parseFloat,
    parseInt,
    console,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const timelineCode = fs.readFileSync(
    path.join(STUDIO_ROOT, 'packages', 'runtime', 'kf-timeline.js'),
    'utf8',
  );
  vm.runInContext(timelineCode, sandbox);
  vm.runInContext(emitPrimitivesJs(), sandbox);

  return { sandbox, MockEl };
}

test('Batch 13-1: 100% parity across ui-lib, DEFAULT_COMPONENT_DURS, catalog, and rhetoric-routing.md', () => {
  const uiLibComps = fs
    .readdirSync(path.join(STUDIO_ROOT, 'ui-lib', 'components'))
    .filter((f) => f.endsWith('.js') && f !== 'sample.js')
    .map((f) => f.replace(/\.js$/, ''))
    .sort();

  const catalogIds = new Set(COMPONENT_SEMANTIC_CATALOG.map((e) => e.id));

  for (const id of uiLibComps) {
    assert.ok(id in DEFAULT_COMPONENT_DURS, `ui-lib component "${id}" missing from DEFAULT_COMPONENT_DURS`);
    assert.ok(catalogIds.has(id), `ui-lib component "${id}" missing from COMPONENT_SEMANTIC_CATALOG`);
  }
  assert.ok('media-stage' in DEFAULT_COMPONENT_DURS);
  assert.ok('media-crash-zoom' in DEFAULT_COMPONENT_DURS);
  assert.ok('media-grid-hero' in DEFAULT_COMPONENT_DURS);
  assert.ok('media-live-bento' in DEFAULT_COMPONENT_DURS);
  assert.equal(
    fs.existsSync(
      path.join(STUDIO_ROOT, '.agents', 'skills', 'talking-head-editor', 'references', 'primitives-index.md'),
    ),
    false,
    'removed primitives-index.md should no longer exist',
  );

  const rhetoricPath = path.join(
    STUDIO_ROOT,
    '.agents',
    'skills',
    'talking-head-editor',
    'references',
    'rhetoric-routing.md',
  );
  assert.ok(fs.existsSync(rhetoricPath), 'rhetoric-routing.md must exist');
});

test('Batch 13-2: internal KFPrimitives engine helpers (cursor, curvedArrow, stickyTag) seek deterministically', () => {
  const { sandbox, MockEl } = createMockDomSandbox();
  const KFP = sandbox.window.KFPrimitives;

  assert.equal(KFP.mountPrimitive, undefined, 'declarative mountPrimitive should be removed');

  const cursor = KFP.createCursor(new MockEl('div'), {
    path: [
      { at: 0, x: 15, y: 20 },
      { at: 1.5, x: 75, y: 60, shape: 'pointer' },
    ],
    clicks: [1.5],
  });
  cursor.update(0.75);
  const cMid = JSON.stringify(cursor.el.style);
  cursor.update(2.0);
  cursor.update(0.75);
  assert.equal(JSON.stringify(cursor.el.style), cMid, 'createCursor backward seek deterministic');

  const arrow = KFP.createCurvedArrow({
    from: { x: 20, y: 30 },
    to: { x: 70, y: 55 },
    at: 0.2,
    dur: 0.8,
  });
  arrow.update(0.6);
  const aMid = JSON.stringify(arrow.el.style) + '|' + arrow.el.children[0]!.attrs['stroke-dashoffset'];
  arrow.update(1.5);
  arrow.update(0.6);
  assert.equal(JSON.stringify(arrow.el.style) + '|' + arrow.el.children[0]!.attrs['stroke-dashoffset'], aMid, 'createCurvedArrow deterministic');

  const tag = KFP.createStickyTag({ text: '已淘汰', at: 0.2, strikeAt: 1.0, tone: 'danger' });
  tag.update(1.2);
  const tMid = JSON.stringify(tag.el.style);
  tag.update(0.0);
  tag.update(1.2);
  assert.equal(JSON.stringify(tag.el.style), tMid, 'createStickyTag deterministic');
});

test('Batch 13-3: sequence[] + stage annotations compile cleanly end-to-end in MIT mode with zero GSAP and non-custom budget classification', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b13-compile-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub-mp4');

    const project = ProjectConfigSchema.parse({
      projectId: 'b13-seq',
      title: 'Sequence + Annotations E2E',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'studio-obsidian',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/subtitles.srt',
      durationSec: 12,
      sourceWidth: 1920,
      sourceHeight: 1080,
      speakerFocus: { x: 0.62, y: 0.34 },
    });

    const transcript = TranscriptFileSchema.parse({
      projectId: 'b13-seq',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 12,
      cues: [
        { index: 1, startSec: 0, endSec: 8, text: '先看全局架构地图，再平滑切换到指标总结' },
        { index: 2, startSec: 8, endSec: 12, text: '最后在侧边总结两条核心原则' },
      ],
    });

    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b13-seq',
      title: 'Sequence + Annotations E2E',
      aspectRatio: '16:9',
      durationSec: 12,
      approvedByUser: true,
      directorNotes: ['验证 sequence[] + bRoll.annotations 全链路编译'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 8,
          transcriptExcerpt: '先看全局架构地图，再平滑切换到指标总结',
          visualSubject: '世界地图 → 指标卡双幕编排 + 镜级标注',
          speakerLayout: 'pip-canvas-right',
          layoutRationale: '人物偏右，切 pip-canvas-right',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            motionRationale: '镜内 sequence[] 交替主卡槽并叠加镜级光标与弯箭头',
            sequence: [
              {
                startOffsetSec: 0,
                endOffsetSec: 4,
                mode: 'library',
                componentId: 'world-canvas',
                props: { title: '探针层到编译层' },
                sharedTransition: { mode: 'swap', durSec: 0.42 },
              },
              {
                startOffsetSec: 4,
                mode: 'library',
                componentId: 'kpi-row',
                props: { items: [{ value: '3×', label: '产能提速' }] },
              },
            ],
            annotations: {
              cursor: {
                path: [{ at: 0.5, x: 20, y: 30 }, { at: 1.8, x: 60, y: 50, shape: 'pointer' }],
                clicks: [1.9],
              },
              callouts: [
                { at: 2.0, x: 75, y: 28, text: '核心升级', tone: 'accent', arrowTo: { x: 60, y: 48 } },
              ],
            },
          },
          subtitleEmphasisWords: ['全局架构'],
          requiredUserInputs: [],
        },
        {
          id: 'seg-02',
          startSec: 8,
          endSec: 12,
          transcriptExcerpt: '最后在侧边总结两条核心原则',
          visualSubject: '全屏侧边无框要点卡',
          speakerLayout: 'full-center',
          layoutRationale: '回全屏收束，人物偏右自动落左侧负空间',
          cameraMove: 'slow-pull',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'beat-stack',
            props: { items: ['用语义选能力', '零代码叠标注'] },
            motionRationale: '全屏叠加要点列',
          },
          subtitleEmphasisWords: ['核心原则'],
          requiredUserInputs: [],
        },
      ],
    });

    const epSummary = summarizeEpisodeForChannel(storyboard);
    assert.equal(epSummary.modeRatios.custom, 0);
    assert.equal(epSummary.modeRatios.library, 1);

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript, projectDir: tmpDir });
    const mapClip = timeline.bRollTrack.find((c) => c.componentId === 'world-canvas');
    assert.ok(mapClip);
    assert.equal(mapClip.mode, 'library');
    assert.equal(mapClip.endSec, 4);
    assert.equal(timeline.annotationTrack?.length, 1);

    const sideClip = timeline.bRollTrack.find((c) => c.componentId === 'beat-stack');
    assert.ok(sideClip);
    assert.equal(sideClip.slotPlacement, 'overlay-left', 'speakerFocus.x=0.62 should place beat-stack on overlay-left');

    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(compiled.outDir, 'stage.js'), 'utf8');
    assert.ok(html.includes('id="layer-annotations"'), 'compiled HTML must include #layer-annotations');
    assert.ok(html.includes('runtime/kf-primitives.js'), 'annotations must auto-bundle kf-primitives.js');
    assert.ok(html.includes('runtime/kf-primitives.css'), 'annotations must auto-bundle kf-primitives.css');
    assert.ok(!html.includes('gsap.min.js'), 'MIT output must never leak gsap.min.js');
    assert.ok(stageJs.includes('setupStageAnnotations'), 'stage.js must emit setupStageAnnotations');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 13-4: unbiased semantic recommender eliminates ordinal->funnel false positives, A-Z monopoly, and P1 lockout', () => {
  // 1. Ordinal step copy & Chinese indefinite "一个/一条" must NOT falsely trigger hasNumbers or funnel/countdown
  for (const stepCopy of [
    '第一步：选题，每天自动看热点',
    '第三步：写稿，按我的口吻生成',
    '第五步：剪辑，逐句配画面',
    '而且每一条的质量都超级超级高',
    '这个东西就是一个量变堆起质变的效果',
  ]) {
    const hint = detectSemanticHints(stepCopy);
    assert.equal(hint.hasNumbers, false, `non-metric copy "${stepCopy}" must not trigger hasNumbers`);
    const rec = recommendComponentsForWindow({ text: stepCopy, position: 'any', recentUsedIds: [], topK: 3 });
    assert.notEqual(
      rec.candidates[0]?.id,
      'funnel-stages',
      `non-metric copy "${stepCopy}" must not recommend funnel-stages #1`,
    );
    assert.notEqual(
      rec.candidates[0]?.id,
      'countdown-cue',
      `non-metric copy "${stepCopy}" must not recommend countdown-cue #1`,
    );
  }

  // 2. Specialized P1 & tail components + declarative primitives rank in Top-3 on matching semantics
  const semanticProbes: Array<{ copy: string; expectedOneOf: string[] }> = [
    { copy: '我们画一个二维四象限坐标系来定位这四个产品', expectedOneOf: ['quadrant-matrix'] },
    { copy: '这三件事的交集重叠区域才是真正的护城河', expectedOneOf: ['venn-overlap'] },
    { copy: '把所有工具放在一条从低到高的连续光谱标尺上', expectedOneOf: ['spectrum-scale'] },
    { copy: '从底层地基到塔尖，这是一套四层能力金字塔', expectedOneOf: ['pyramid-layers'] },
    { copy: '核心层被外层层层包含，构成同心圆关系', expectedOneOf: ['nested-rings'] },
    { copy: '看看免费版、专业版和旗舰版三档定价套餐的区别', expectedOneOf: ['tier-compare'] },
    { copy: '把三个方案拉一张多维度打勾打叉横评表对比优缺点', expectedOneOf: ['vs-table'] },
    { copy: '整个方法论拆成三步流程，一步一步照着做', expectedOneOf: ['three-step-flow'] },
    { copy: '这份 2026 研报原文摘录的档案剪报里直接划出了重点条款', expectedOneOf: ['text-highlight'] },
    { copy: '拉远鸟瞰整张系统全局地图，再俯冲巡游三个核心模块', expectedOneOf: ['world-canvas'] },
    { copy: '转化漏斗每一层都在筛选淘汰，最后留存率只剩 5%', expectedOneOf: ['funnel-stages'] },
  ];

  for (const probe of semanticProbes) {
    const rec = recommendComponentsForWindow({
      text: probe.copy,
      position: 'any',
      recentUsedIds: [],
      topK: 3,
    });
    const topIds = rec.candidates.map((c) => c.id);
    assert.ok(
      probe.expectedOneOf.some((id) => topIds.includes(id)),
      `copy "${probe.copy}" expected one of [${probe.expectedOneOf.join(',')}] in Top-3, got [${topIds.join(',')}]`,
    );
  }

  // 3. Repeated generic accent-cue windows must NOT lock onto identical A-Z trio
  const genericCues = [
    { index: 1, startSec: 0, endSec: 4, text: '其实这件事没你想的那么难' },
    { index: 2, startSec: 4, endSec: 8, text: '换个角度看就顺畅很多' },
    { index: 3, startSec: 8, endSec: 12, text: '关键在于把节奏理顺' },
    { index: 4, startSec: 12, endSec: 16, text: '做到这一步就赢了一大半' },
    { index: 5, startSec: 16, endSec: 20, text: '顺手把细节收干净' },
  ];
  const tr = TranscriptFileSchema.parse({
    projectId: 'no-az-lock',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 20,
    cues: genericCues,
  });
  const windows = buildProjectComponentCandidates({ transcript: tr });
  const topOnes = new Set(windows.map((w) => w.candidates[0]?.id));
  assert.ok(topOnes.size >= 3, `expected diverse Top-1 across generic windows, got [${Array.from(topOnes).join(',')}]`);
});

test('Batch 13-5: full-dimension Director Brief integrates speakerFocus, prosody, transitions, and media-frame camera sub-modes', () => {
  const rightProject = ProjectConfigSchema.parse({
    projectId: 'brief-right',
    title: 'Director Brief Test',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'studio-obsidian',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 26,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.62, y: 0.34 },
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'brief-right',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 26,
    cues: [
      { index: 1, startSec: 0, endSec: 4.5, text: '但是很多人以为做视频只能硬剪，其实恰恰相反' },
      { index: 2, startSec: 4.5, endSec: 9.5, text: '慢慢捋一遍，你就能体会到节奏和留白的力量' },
      { index: 3, startSec: 9.5, endSec: 14.5, text: '我们打开官方文档长网页滚动看看具体结构' },
      { index: 4, startSec: 14.5, endSec: 19.5, text: '一边是旧版手动剪辑，一边是新版 AI 方案，我们左右对比优劣' },
      { index: 5, startSec: 19.5, endSec: 26.0, text: '如果觉得有启发，欢迎在评论区聊聊你最想自动化的环节' },
    ],
    prosody: {
      sampleRate: 8000,
      windowSec: 0.05,
      medianDb: -22,
      emphasisPeaks: [{ atSec: 1.8, dbAboveMedian: 8.5, strength: 'high', suggestedMove: 'punch-in', cueIndex: 1 }],
      pauseBreaks: [{ startSec: 9.1, endSec: 9.8, durationSec: 0.7, suggestedAction: 'reframe-slide' }],
      paceProfile: [
        { cueIndex: 1, charsPerSec: 4.8, pace: 'normal' },
        { cueIndex: 2, charsPerSec: 2.6, pace: 'slow' },
        { cueIndex: 3, charsPerSec: 4.2, pace: 'normal' },
        { cueIndex: 4, charsPerSec: 4.4, pace: 'normal' },
        { cueIndex: 5, charsPerSec: 3.1, pace: 'slow' },
      ],
    },
  });

  const suggestions = buildProjectComponentCandidates({ transcript, project: rightProject });
  assert.equal(suggestions.length, 5);

  // Window 1: high emphasis peak -> punch-in + snapToBeat + right speaker uses overlay-left
  assert.equal(suggestions[0]!.directorAdvice?.camera.move, 'punch-in');
  assert.equal(suggestions[0]!.directorAdvice?.camera.snapToBeat, true);
  assert.equal(suggestions[0]!.directorAdvice?.staging.slotPlacement, 'overlay-left');

  // Window 2: slow pace after punch-in -> punch-out or slow-pull
  assert.ok(
    suggestions[1]!.directorAdvice?.camera.move === 'punch-out' ||
      suggestions[1]!.directorAdvice?.camera.move === 'slow-pull',
    `expected punch-out/slow-pull on slow window after punch-in, got ${suggestions[1]!.directorAdvice?.camera.move}`,
  );

  // Window 3: long web page -> media-stage + captureHint
  assert.equal(suggestions[2]!.directorAdvice?.mediaCamera?.mode, 'media-stage');
  assert.ok(suggestions[2]!.directorAdvice?.mediaCamera?.captureHint?.includes('capture-page'));

  // Window 4: two-sided comparison -> center-wings
  assert.equal(suggestions[3]!.directorAdvice?.staging.layout, 'center-wings');

  // Window 5: closing CTA -> rack-focus
  assert.equal(suggestions[4]!.directorAdvice?.transition.enterEffect, 'rack-focus');

  const macros = detectMacroStructures(suggestions);
  assert.ok(macros.some((m) => m.kind === 'two-sided-verdict'));

  const md = formatComponentCandidatesMarkdown('brief-right', suggestions, {
    macroHints: macros,
    project: rightProject,
    transcript,
  });
  assert.ok(md.includes('## 感知与镜头基线'));
  assert.ok(md.includes('声学韵律探针'));
  assert.ok(md.includes('## 真实世界相机素材采集提示'));

  // Direct sub-mode probe for unified 4 media-* components
  assert.equal(recommendMediaCameraMode('四个里挑一个网格放大展开主角案例', ['evidence-ui'], true)?.mode, 'media-grid-hero');
  assert.equal(recommendMediaCameraMode('多视窗同屏对比局部改字同步预览', ['evidence-ui'], true)?.mode, 'media-live-bento');
  assert.equal(recommendMediaCameraMode('左边旧版视频右边新版AI成片对比', ['comparison'], true)?.mode, 'media-live-bento');
  assert.equal(recommendMediaCameraMode('盯紧这个模块一拍急推看数据', ['evidence-ui'], true)?.mode, 'media-crash-zoom');
  assert.equal(recommendMediaCameraMode('手机 App 竖屏截图展示交互界面', ['evidence-ui'], true)?.mode, 'media-stage (phone)');
  assert.equal(recommendMediaCameraMode('高颜值产品首页立体亮相', ['evidence-ui'], true)?.mode, 'media-stage (tilt-reveal)');
});

test('Batch 13-6: storyboard-lint catches camera-monotony, unresolved-input, and custom primitive-reinvention', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b13-lint-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'custom-components'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'custom-components', 'diy-arrow.js'),
      `KF.define('diy-arrow', { build() { function createCustomCurvedArrow() {} }, animate() {} });`,
    );

    const transcript = TranscriptFileSchema.parse({
      projectId: 'lint-b13',
      sourceSrt: 'assets/subtitles.srt',
      durationSec: 24,
      cues: [{ index: 1, startSec: 0, endSec: 24, text: '测试分镜质量检查' }],
      prosody: {
        sampleRate: 8000,
        windowSec: 0.05,
        medianDb: -20,
        emphasisPeaks: [
          { atSec: 2.0, dbAboveMedian: 8.1, strength: 'high', suggestedMove: 'punch-in' },
          { atSec: 12.0, dbAboveMedian: 7.9, strength: 'high', suggestedMove: 'punch-in' },
        ],
        pauseBreaks: [],
        paceProfile: [],
      },
    });

    const mkSeg = (idx: number, bRoll: Record<string, unknown>) => ({
      id: `seg-0${idx}`,
      startSec: (idx - 1) * 4,
      endSec: idx * 4,
      transcriptExcerpt: `第 ${idx} 段测试`,
      visualSubject: `主体 ${idx}`,
      speakerLayout: idx % 2 === 0 ? ('full-center' as const) : ('split-primary' as const),
      layoutRationale: '测试',
      cameraMove: 'static' as const,
      transitionIn: 'reframe-slide' as const,
      bRoll: { motionRationale: '测试', props: {}, ...bRoll },
      subtitleEmphasisWords: [],
      requiredUserInputs: [],
    });

    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'lint-b13',
      title: 'Lint B13',
      aspectRatio: '16:9',
      durationSec: 24,
      approvedByUser: true,
      directorNotes: ['测试新 lint 规则'],
      segments: [
        mkSeg(1, { mode: 'library', componentId: 'clean-heading', props: { title: '起镜' } }),
        mkSeg(2, { mode: 'custom', componentId: 'diy-arrow' }),
        mkSeg(3, { mode: 'library', componentId: 'media-stage', props: { media: 'assets/missing-proof.png' } }),
        mkSeg(4, { mode: 'library', componentId: 'kpi-row' }),
        mkSeg(5, { mode: 'library', componentId: 'num-list' }),
        mkSeg(6, { mode: 'library', componentId: 'quote-card' }),
      ],
    });

    const report = lintStoryboard(sb, { projectDir: tmpDir, transcript });
    assert.ok(report.warnings.some((w) => w.kind === 'camera-monotony'));
    assert.ok(report.warnings.some((w) => w.kind === 'primitive-reinvention'));
    assert.ok(report.warnings.some((w) => w.kind === 'unresolved-input' && w.segmentId === 'seg-03'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
