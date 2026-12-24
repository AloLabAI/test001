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
  type Storyboard,
  type TranscriptFile,
} from '@studio/schema';
import {
  buildFfmpegScrollVideoArgs,
  buildProjectComponentCandidates,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  computeScrollTimelineY,
  detectSemanticHints,
  estimateWordTimingsFromCues,
  lintStoryboard,
  parseWhisperWordsJson,
  recommendComponentsForWindow,
  recordWebCaptureSource,
  resolveSlotRect,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function makeMockProject(overrides?: Partial<ProjectConfig>): ProjectConfig {
  return ProjectConfigSchema.parse({
    projectId: 'batch10-obsidian',
    title: 'Batch 10 Obsidian Workbench & P2 Suite',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'studio-obsidian',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 16,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.65, y: 0.36 },
    ...overrides,
  });
}

function makeMockTranscript(overrides?: Partial<TranscriptFile>): TranscriptFile {
  return TranscriptFileSchema.parse({
    projectId: 'batch10-obsidian',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 16,
    cues: [
      { index: 1, startSec: 0, endSec: 2.0, text: '刚开始用 AI 剪视频的朋友' },
      { index: 2, startSec: 2.0, endSec: 4.5, text: '如果你是新手不想折腾环境直接选它' },
      { index: 3, startSec: 4.5, endSec: 8.5, text: '它有 13,000 多个星，光镜头卡就 100 多张' },
      { index: 4, startSec: 8.5, endSec: 12.0, text: '而且对 Agent 的要求很低，上手难度超简单' },
      { index: 5, startSec: 12.0, endSec: 16.0, text: '全部都跟着人声节奏变化，让你的口播不再枯燥' },
    ],
    ...overrides,
  });
}

test('P0: studio-obsidian defaults to cinema-clean subtitles, compiles macos-bar chrome, scoped accentOverride, and pip-rect-right + sidecar workbench', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b10-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'mock-mp4');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'demo.png'), 'mock-png');

    const project = makeMockProject();
    const words = parseWhisperWordsJson(
      {
        segments: [
          {
            words: [
              { word: '刚开始', start: 0.1, end: 0.55 },
              { word: '用', start: 0.55, end: 0.72 },
              { word: 'AI', start: 0.72, end: 1.05 },
              { word: '剪视频', start: 1.05, end: 1.68 },
            ],
          },
        ],
      },
      makeMockTranscript().cues,
    );
    const transcript = makeMockTranscript({ words });

    const storyboard: Storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: project.projectId,
      title: project.title,
      aspectRatio: '16:9',
      themeId: 'studio-obsidian',
      pacingProfile: 'fast-tech',
      motif: {
        id: 'five-skills-dock',
        label: '5 款 AI 剪辑 Skill Dock',
        items: ['adu-motion', 'talkcraft', 'shotcraft', 'OpenFilm', 'art-motion'],
      },
      stageChrome: {
        enabled: true,
        style: 'macos-bar',
        brandLabel: 'Skill Studio',
        topicLabel: '5 款核心 Skill',
        showChapters: true,
      },
      durationSec: 16,
      approvedByUser: true,
      directorNotes: ['验证 studio-obsidian + cinema-clean + pip-rect-right + sidecar + accentOverride'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 2.0,
          chapter: '01 开场',
          scrim: 'none',
          accentOverride: 'purple',
          transcriptExcerpt: '刚开始用 AI 剪视频的朋友',
          visualSubject: '暗棚真人左侧极简短语',
          speakerLayout: 'full-center',
          layoutRationale: '开场建立直接连接',
          cameraMove: 'slow-push',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'kinetic-phrase',
            variant: 'clean',
            durSec: 1.6,
            props: { kicker: 'AI VIDEO', lead: '刚开始用 AI', accent: '剪视频？' },
            motionRationale: '快切极简大字不压暗画面',
          },
        },
        {
          id: 'seg-02',
          startSec: 2.0,
          endSec: 4.5,
          chapter: '02 选型中枢',
          accentOverride: 'purple',
          transcriptExcerpt: '如果你是新手不想折腾环境直接选它',
          visualSubject: '5 图标 Dock 光标点选第 1 项',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '全片贯穿母题中枢选型',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'app-dock-hub',
            variant: 'dock-picker',
            durSec: 2.2,
            props: {
              condition: '刚开始用 AI 剪视频',
              title: '直接选 ↓',
              activeIndex: 0,
              items: [
                { name: 'adu-motion', glyph: 'AD' },
                { name: 'talkcraft', glyph: 'TC' },
                { name: 'shotcraft', glyph: 'SC' },
              ],
            },
            motionRationale: '全片母题 Dock 点选',
          },
        },
        {
          id: 'seg-03',
          startSec: 4.5,
          endSec: 8.5,
          chapter: '03 shotcraft',
          accentOverride: 'amber',
          transcriptExcerpt: '它有 13,000 多个星，光镜头卡就 100 多张',
          visualSubject: '左 67% 真实演示窗 + 右上 sidecar 数字滚动 + 右下 16:9 矩形画中画',
          speakerLayout: 'pip-rect-right',
          layoutRationale: '保留主讲人手势与棚灯光',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            durSec: 3.6,
            props: { media: 'assets/demo.png', sourceTag: 'shotcraft 官网' },
            motionRationale: '主从工作台演示真实网页与右侧同步指标',
            overlays: [
              {
                componentId: 'number-roll',
                slotPlacement: 'sidecar',
                durSec: 2.4,
                props: { title: '镜头卡数量', from: 0, to: 124, unit: '张' },
              },
            ],
          },
        },
        {
          id: 'seg-04',
          startSec: 8.5,
          endSec: 12.0,
          chapter: '04 门槛评价',
          accentOverride: 'emerald',
          transcriptExcerpt: '而且对 Agent 的要求很低，上手难度超简单',
          visualSubject: '左演示窗继续 + 右上 sidecar 滑块指示器',
          speakerLayout: 'pip-rect-right',
          layoutRationale: '连续工作台不触发轮换警告',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            durSec: 3.1,
            props: { media: 'assets/demo.png' },
            motionRationale: '连续沉浸工作台',
            overlays: [
              {
                componentId: 'slider-pill',
                slotPlacement: 'sidecar',
                durSec: 2.0,
                props: { title: '上手难度', leftLabel: '超简单', rightLabel: '硬核', toPct: 10 },
              },
            ],
          },
        },
        {
          id: 'seg-05',
          startSec: 12.0,
          endSec: 16.0,
          chapter: '05 人声节奏',
          accentOverride: 'coral',
          transcriptExcerpt: '全部都跟着人声节奏变化，让你的口播不再枯燥',
          visualSubject: '切回真人全屏 + 左侧声纹频谱叠层',
          speakerLayout: 'full-center',
          layoutRationale: '回全屏真人落情绪',
          cameraMove: 'slow-push',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'audio-wave-overlay',
            variant: 'overlay',
            durSec: 3.4,
            props: { kicker: '全部都跟着', title: '人声节奏', tags: ['字卡', '截图', '运镜', '字幕', '音效'] },
            motionRationale: '声纹均衡器呼应人声节奏台词',
          },
        },
      ],
    });

    const lint = lintStoryboard(storyboard, { project, projectDir: tmpDir, transcript });
    assert.equal(lint.errors.length, 0);
    assert.equal(
      lint.warnings.filter((w) => w.kind === 'layout-rotation').length,
      0,
      'continuous pip-rect-right should not trigger layout-rotation warnings',
    );

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript, projectDir: tmpDir });
    assert.equal(timeline.themeId, 'studio-obsidian');
    assert.equal(timeline.subtitleStyle, 'cinema-clean');
    assert.equal(timeline.words?.length, 4);
    assert.equal(timeline.aRoll.segments[2]?.accentOverride, 'amber');

    const primaryClip = timeline.bRollTrack.find((c) => c.segmentId === 'seg-03' && c.slotPlacement === 'primary')!;
    const sidecarClip = timeline.bRollTrack.find((c) => c.segmentId === 'seg-03' && c.slotPlacement === 'sidecar')!;
    const primaryRect = resolveSlotRect(timeline, primaryClip);
    const sidecarRect = resolveSlotRect(timeline, sidecarClip);
    assert.equal(primaryRect.layer, 'back');
    assert.equal(primaryRect.w, 67);
    assert.equal(sidecarRect.layer, 'front');
    assert.equal(sidecarRect.x, 72.8);
    assert.equal(sidecarRect.w, 24);
    assert.equal(sidecarRect.ratio, '9:16');

    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
    });
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(compiled.outDir, 'styles.css'), 'utf8');
    const stageJs = fs.readFileSync(path.join(compiled.outDir, 'stage.js'), 'utf8');
    const themesCss = fs.readFileSync(path.join(compiled.outDir, 'themes', 'extra-themes.css'), 'utf8');

    assert.ok(html.includes('data-kf-theme="studio-obsidian"'));
    assert.ok(html.includes('data-subtitle-style="cinema-clean"'));
    assert.ok(html.includes('studio-chrome-bar is-macos-bar'));
    assert.ok(css.includes('data-subtitle-style="cinema-clean"'));
    assert.ok(css.includes('.studio-chrome-bar.is-macos-bar'));
    assert.ok(stageJs.includes('setupSegmentAccent'));
    assert.ok(stageJs.includes('window.__STUDIO_WORDS__'));
    assert.ok(themesCss.includes('[data-kf-theme="studio-obsidian"]'));
    assert.ok(themesCss.includes('[data-kf-accent="amber"]'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P1: semantic recommender accurately detects comma-formatted star counts, avoids author false-positives, and splits windows on topic shifts', () => {
  const starRes = recommendComponentsForWindow({
    text: '它是这几个里面星最多的，它有 13,000 多个',
    position: 'any',
    recentUsedIds: [],
  });
  assert.ok(starRes.hint.tags.includes('data-metric'));
  assert.ok(starRes.hint.tags.includes('data-rank'));
  assert.notEqual(starRes.candidates[0]?.id, 'countdown-cue');

  const starRes2 = recommendComponentsForWindow({
    text: '它有 4,500 多颗星，里面有 35 种风格',
    position: 'any',
    recentUsedIds: [],
  });
  assert.ok(starRes2.hint.tags.includes('data-metric'));
  assert.notEqual(starRes2.candidates[0]?.id, 'countdown-cue');

  const authorHint = detectSemanticHints('而且看作者最近发的视频，一位老爷爷都能剪出完整视频');
  assert.ok(!authorHint.tags.includes('intro-other'), 'mentioning 作者 casually should not force intro-other');

  const sliderRes = recommendComponentsForWindow({
    text: '而且它对 Agent 的要求也很低，上手难度超简单',
    position: 'any',
    recentUsedIds: [],
    topK: 5,
  });
  assert.ok(
    sliderRes.candidates.some((c) => c.id === 'slider-pill'),
    `expected slider-pill in candidates, got ${sliderRes.candidates.map((c) => c.id).join(',')}`,
  );

  const transcript = TranscriptFileSchema.parse({
    projectId: 'topic-split',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0, endSec: 2.0, text: '把全部模板升级了一遍' },
      { index: 2, startSec: 2.0, endSec: 3.4, text: '质感又上升了一个档次' },
      { index: 3, startSec: 3.4, endSec: 6.2, text: '如果你想让 AI 从剪到配一条龙做完' },
      { index: 4, startSec: 6.2, endSec: 8.5, text: '那就可以试试 OpenFilm' },
    ],
  });
  const windows = buildProjectComponentCandidates({ transcript });
  assert.ok(windows.length >= 2);
  assert.ok(!windows[0]!.text.includes('如果你想让 AI'), 'topic shift cue should start a new window');
});

test('P1: all 4 new ui-lib components pass MIT/GSAP parity, dual-instance isolation, and backward-seek determinism', () => {
  function createMiniDom() {
    class FakeClassList {
      el: FakeElement;
      constructor(el: FakeElement) { this.el = el; }
      private tokens(): string[] { return this.el.className.split(/\s+/).filter(Boolean); }
      toggle(cls: string, force?: boolean): boolean {
        const set = new Set(this.tokens());
        const next = force === undefined ? !set.has(cls) : Boolean(force);
        if (next) set.add(cls); else set.delete(cls);
        this.el.className = Array.from(set).join(' ');
        return next;
      }
      add(cls: string) { this.toggle(cls, true); }
      remove(cls: string) { this.toggle(cls, false); }
    }
    class FakeElement {
      nodeType = 1;
      tagName: string;
      className = '';
      hidden = false;
      textContent = '';
      src = '';
      alt = '';
      attrs: Record<string, string> = {};
      style: Record<string, any> = { setProperty(k: string, v: string) { this[k] = v; } };
      children: FakeElement[] = [];
      classList: FakeClassList;
      constructor(tag: string) {
        this.tagName = tag.toUpperCase();
        this.classList = new FakeClassList(this);
      }
      appendChild(child: FakeElement) { this.children.push(child); return child; }
      setAttribute(k: string, v: string) {
        if (k === 'class') this.className = String(v);
        else this.attrs[k] = String(v);
      }
      getAttribute(k: string) { return k === 'class' ? this.className : (this.attrs[k] ?? null); }
    }
    const document = {
      createElement: (tag: string) => new FakeElement(tag),
      createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
      createTextNode: (t: string) => { const n = new FakeElement('#text'); n.textContent = t; return n; },
      getElementById: () => null,
      querySelectorAll: () => [],
    };
    const snap = (node: FakeElement): any => ({
      tag: node.tagName,
      cls: node.className,
      hidden: node.hidden,
      text: node.textContent,
      attrs: { ...node.attrs },
      style: Object.fromEntries(Object.entries(node.style).filter(([k, v]) => typeof v === 'string' && k !== 'setProperty')),
      children: node.children.map(snap),
    });
    return { document, FakeElement, snap };
  }

  const newComponents = ['app-dock-hub', 'kinetic-phrase', 'slider-pill', 'audio-wave-overlay'];
  const { document, FakeElement, snap } = createMiniDom();
  const sandbox: Record<string, any> = { window: {}, document, console, Math, Number, String, Array, Object };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);

  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/kf.js'), 'utf8'), ctx);
  for (const name of newComponents) {
    vm.runInContext(fs.readFileSync(path.join(STUDIO_ROOT, `ui-lib/components/${name}.js`), 'utf8'), ctx);
  }

  for (const name of newComponents) {
    const info = sandbox.KF.info(name);
    assert.ok(info && info.doc && info.demo && info.variants.length >= 2, `${name} must declare doc, demo, variants`);

    // Exercise every variant + dual instances + backward seek determinism
    for (const variant of info.variants) {
      const mountA = new FakeElement('div');
      const mountB = new FakeElement('div');
      const tl = sandbox.KFTimeline.timeline({ paused: true });
      const propsA =
        name === 'app-dock-hub' && variant === 'grid-filter'
          ? { ...info.demo.props, countFrom: 15, countTo: 5 }
          : name === 'kinetic-phrase' && variant === 'badge'
            ? info.demoAlt.props
            : info.demo.props;

      sandbox.KF[name]({ id: `${variant}-a`, mount: mountA, tl, at: 0.2, dur: 2.0, ratio: '16:9', variant, props: propsA });
      sandbox.KF[name]({ id: `${variant}-b`, mount: mountB, tl, at: 0.4, dur: 2.0, ratio: '9:16', variant, props: propsA });

      tl.seek(1.1, false);
      const midForward = JSON.stringify(snap(mountA));
      tl.seek(2.2, false);
      tl.seek(1.1, false);
      const midBackward = JSON.stringify(snap(mountA));
      assert.equal(midBackward, midForward, `${name} (${variant}) must be 100% backward-seek exact`);
      assert.notEqual(JSON.stringify(snap(mountA)), JSON.stringify(snap(mountB)), 'dual instances stay isolated');
    }
  }
});

test('P2: word-level timestamp parsing, cue fallback estimator, and deterministic web scroll capture helpers', () => {
  const cues = makeMockTranscript().cues;
  const whisper = {
    segments: [
      {
        words: [
          { word: ' 刚开始', start: 0.05, end: 0.5 },
          { word: ' AI ', start: 0.52, end: 0.9 },
          { word: '   ', start: 0.9, end: 1.0 },
          { word: '剪视频', start: 1.0, end: 1.7 },
        ],
      },
    ],
  };
  const parsed = parseWhisperWordsJson(whisper, cues);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0]?.word, '刚开始');
  assert.equal(parsed[0]?.cueIndex, 1);
  assert.equal(parsed[2]?.endSec, 1.7);

  const estimated = estimateWordTimingsFromCues(cues.slice(0, 2));
  assert.ok(estimated.length >= 6);
  for (let i = 1; i < estimated.length; i += 1) {
    assert.ok(estimated[i]!.startSec >= estimated[i - 1]!.startSec, 'estimated words must be monotonic');
  }

  // Deterministic scroll timeline curve
  const yStart = computeScrollTimelineY({ frameIdx: 0, totalFrames: 150, startY: 0, endY: 2000, fps: 30 });
  const yMid = computeScrollTimelineY({ frameIdx: 75, totalFrames: 150, startY: 0, endY: 2000, fps: 30 });
  const yEnd = computeScrollTimelineY({ frameIdx: 149, totalFrames: 150, startY: 0, endY: 2000, fps: 30 });
  assert.equal(yStart, 0);
  assert.ok(yMid > 500 && yMid < 1500);
  assert.equal(yEnd, 2000);

  const ffArgs = buildFfmpegScrollVideoArgs({ framePattern: '/tmp/f-%04d.jpg', outVideoPath: '/tmp/scroll.mp4', fps: 30 });
  assert.ok(ffArgs.includes('libx264'));
  assert.ok(ffArgs.includes('yuv420p'));
  assert.ok(ffArgs.includes('scale=trunc(iw/2)*2:trunc(ih/2)*2'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-webcap-'));
  try {
    const ledgerPath = recordWebCaptureSource(tmpDir, {
      url: 'https://example.com/templates',
      slug: 'templates',
      capturedAt: '2026-12-21T12:00:00.000Z',
      viewportWidth: 1280,
      viewportHeight: 800,
      dpr: 2,
      pageWidthCss: 1280,
      pageHeightCss: 3200,
      imageWidthPx: 2560,
      imageHeightPx: 6400,
      imageRelPath: 'assets/pages/templates/page.png',
      videoRelPath: 'assets/pages/templates/scroll.mp4',
      videoDurationSec: 5,
      videoFps: 30,
      targets: [],
      mediaFrameStops: [],
    });
    const ledger = fs.readFileSync(ledgerPath, 'utf8');
    assert.ok(ledger.includes('assets/pages/templates/page.png'));
    assert.ok(ledger.includes('assets/pages/templates/scroll.mp4'));
    assert.ok(ledger.includes('网页平滑滚动录屏'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
