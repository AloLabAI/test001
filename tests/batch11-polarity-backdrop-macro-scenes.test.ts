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
  addChannelTasteRule,
  buildProjectComponentCandidates,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  detectMacroStructures,
  detectSemanticHints,
  formatComponentCandidatesMarkdown,
  lintStoryboard,
  loadChannelTasteRules,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function makeMockProject(overrides?: Partial<ProjectConfig>): ProjectConfig {
  return ProjectConfigSchema.parse({
    projectId: 'batch11-upgrades',
    title: 'Batch 11 Polarity, Backdrop, Macro Scenes & Taste Rules',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'studio-obsidian',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 28,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.35 },
    ...overrides,
  });
}

function makeMockTranscript(): TranscriptFile {
  return TranscriptFileSchema.parse({
    projectId: 'batch11-upgrades',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 28,
    cues: [
      { index: 1, startSec: 0, endSec: 3.0, text: '先看开场章节，切换纯白与深空双极性' },
      { index: 2, startSec: 3.0, endSec: 7.0, text: '第一步选题，第二步找素材，第三步写稿' },
      { index: 3, startSec: 7.0, endSec: 12.0, text: '第四步配音和字幕，用的是复刻我的声音波形自动对齐' },
      { index: 4, startSec: 12.0, endSec: 18.0, text: '前两天消息出来，查资料找原片，凌晨两点多自动发布' },
      { index: 5, startSec: 18.0, endSec: 23.0, text: '我改的每一句意见都写进规则手册，越改越懂我' },
      { index: 6, startSec: 23.0, endSec: 28.0, text: '财经、职场、Vlog、吃播，换一个赛道一样能用' },
    ],
  });
}

test('P0: themeOverride, polarity, backdropMedia, stepper chrome, sectionHeader, brandLogoSrc & lint guards', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b11-p0-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'mock-mp4');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'bg-night.jpg'), 'mock-img');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'logo-light.svg'), '<svg></svg>');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'logo-dark.svg'), '<svg></svg>');

    const project = makeMockProject();
    const transcript = makeMockTranscript();

    const storyboard: Storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: project.projectId,
      title: project.title,
      aspectRatio: '16:9',
      themeId: 'studio-obsidian',
      pacingProfile: 'deep-dive',
      stageChrome: {
        enabled: true,
        style: 'stepper',
        brandLabel: 'AI Studio',
        brandLogoSrc: 'assets/logo-light.svg',
        brandLogoDarkSrc: 'assets/logo-dark.svg',
        showChapters: true,
      },
      durationSec: 28,
      approvedByUser: true,
      directorNotes: ['验证 P0 双极性、底床层、居中步进顶栏与角标'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 3,
          chapter: '01 开场',
          themeOverride: 'studio-obsidian',
          backdropMedia: {
            src: 'assets/bg-night.jpg',
            blurPx: 16,
            dimOpacity: 0.72,
            kenBurns: true,
          },
          sectionHeader: { index: '01', title: '什么是全自动' },
          transcriptExcerpt: '先看开场章节，切换纯白与深空双极性',
          visualSubject: '乱码解码标题卡',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '开场定调',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'title-card',
            variant: 'scramble-decode',
            slotPlacement: 'fullscreen',
            durSec: 2.4,
            props: { index: '01', title: '全自动剪辑' },
            motionRationale: '测试乱码解码章节卡',
          },
        },
        {
          id: 'seg-02',
          startSec: 3,
          endSec: 7,
          chapter: '02 流程',
          themeOverride: 'tech-light',
          subTabs: { items: ['01 选题', '02 找素材', '03 写稿', '04 配音'], activeIndex: 0 },
          sectionHeader: { index: '01', title: '什么是全自动' },
          transcriptExcerpt: '第一步选题，第二步找素材，第三步写稿',
          visualSubject: '切到纯白画布工作台',
          speakerLayout: 'pip-rect-right',
          layoutRationale: '主从工作台',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'daw-waveform-editor',
            variant: 'editor',
            durSec: 3.6,
            props: {
              title: 'voice.wav',
              clips: [{ tc: '00:01', text: '第一步' }],
              fix: { wrong: '旧词', right: '新词' },
            },
            motionRationale: '测试声波编辑器',
          },
        },
        {
          id: 'seg-03',
          startSec: 7,
          endSec: 12,
          chapter: '02 流程',
          themeOverride: 'tech-light',
          subTabs: { items: ['01 选题', '02 找素材', '03 写稿', '04 配音'], activeIndex: 3 },
          transcriptExcerpt: '第四步配音和字幕',
          visualSubject: '时钟时间轴演示',
          speakerLayout: 'pip-rect-right',
          layoutRationale: '延续工作台',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'clock-timeline-case',
            variant: 'digital-timeline',
            durSec: 4.5,
            props: {
              steps: [
                { time: '23:29', label: '查资料' },
                { time: '02:17', label: '发布' },
              ],
            },
            motionRationale: '测试电子时钟时间轴',
          },
        },
        {
          id: 'seg-04',
          startSec: 12,
          endSec: 18,
          chapter: '03 规则',
          themeOverride: 'studio-obsidian',
          backdropMedia: {
            src: 'assets/missing-bg.jpg',
            blurPx: 12,
            dimOpacity: 0.65,
          },
          transcriptExcerpt: '我改的每一句意见都写进规则手册',
          visualSubject: '规则手册进化',
          speakerLayout: 'split-primary',
          layoutRationale: '左人右图',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'feedback-to-doc',
            variant: 'split',
            durSec: 5.2,
            props: {
              feedbacks: [
                { quote: '去掉重复胶囊', ruleDate: '12-01', ruleText: '每期最多 2 处' },
                { quote: '不要廉价闪白', ruleDate: '12-02', ruleText: '禁用过曝白闪' },
              ],
            },
            motionRationale: '测试反馈写入规则表',
          },
        },
        {
          id: 'seg-05',
          startSec: 18,
          endSec: 23,
          chapter: '04 多赛道',
          transcriptExcerpt: '财经、职场、Vlog、吃播',
          visualSubject: '多真机案例展示',
          speakerLayout: 'split-secondary',
          layoutRationale: '右人左图',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'multi-phone-showcase',
            variant: 'row',
            durSec: 4.4,
            props: {
              items: [
                { label: '财经', tag: 'DATA' },
                { label: '职场', tag: 'TIPS' },
                { label: 'Vlog', tag: 'DAILY' },
              ],
            },
            motionRationale: '测试多真机展示',
          },
        },
        {
          id: 'seg-06',
          startSec: 23,
          endSec: 28,
          chapter: '05 双对比',
          transcriptExcerpt: '左旧右新同屏对比',
          visualSubject: 'media-grid-hero 双图对比',
          speakerLayout: 'pip-canvas',
          layoutRationale: '全幅对比',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          bRoll: {
            mode: 'library',
            componentId: 'media-grid-hero',
            variant: 'morph',
            durSec: 4.5,
            props: {
              items: [
                { src: 'assets/bg-night.jpg', title: '旧版', sub: '手动精剪' },
                { src: 'assets/bg-night.jpg', title: '新版', sub: 'AI 自动出片' },
              ],
              heroIndex: 1,
            },
            motionRationale: '测试 media-grid-hero 双图主位对比',
          },
        },
      ],
    });

    const lint = lintStoryboard(storyboard, { project, projectDir: tmpDir, transcript });
    assert.equal(lint.errors.length, 0);
    assert.ok(
      lint.warnings.some((w) => w.kind === 'unresolved-input' && w.message.includes('missing-bg.jpg')),
      'missing backdropMedia should emit unresolved-input warning',
    );

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript, projectDir: tmpDir });
    assert.equal(timeline.aRoll.segments[1]?.themeOverride, 'tech-light');
    assert.equal(timeline.aRoll.segments[0]?.backdropMedia?.src, 'assets/bg-night.jpg');
    assert.equal(timeline.aRoll.segments[0]?.sectionHeader?.title, '什么是全自动');

    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
    });
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(compiled.outDir, 'styles.css'), 'utf8');
    const stageJs = fs.readFileSync(path.join(compiled.outDir, 'stage.js'), 'utf8');

    assert.ok(html.includes('data-kf-polarity="dark"'));
    assert.ok(html.includes('id="layer-backdrop-media"'));
    assert.ok(html.includes('studio-subtabs is-stepper'));
    assert.ok(html.includes('id="studio-section-header"'));
    assert.ok(html.includes('id="studio-brand-bug"'));
    assert.ok(html.includes('is-for-dark'));
    assert.ok(html.includes('is-for-light'));
    assert.ok(!html.includes('gsap.min.js'), 'MIT output must never leak gsap.min.js');
    assert.ok(css.includes('[data-kf-polarity="light"] #layer-subtitles[data-subtitle-style="cinema-clean"]'));
    assert.ok(css.includes('.studio-subtabs.is-stepper'));
    assert.ok(css.includes('.studio-section-header'));
    const stageRuntimeJs = fs.readFileSync(
      path.join(compiled.outDir, 'runtime', 'stage-runtime.js'),
      'utf8',
    );
    assert.ok(stageJs.includes('setupSegmentTheme'));
    assert.ok(stageJs.includes('setupBackdropMedia'));
    assert.ok(stageRuntimeJs.includes('studio-subtab-indicator'));
    assert.ok(fs.existsSync(path.join(compiled.outDir, 'assets', 'bg-night.jpg')));
    assert.ok(fs.existsSync(path.join(compiled.outDir, 'assets', 'logo-dark.svg')));

    // Verify no faceless/essay exemption was added: 3 consecutive cutaway-full-broll MUST still warn
    const cutawaySb = StoryboardSchema.parse({
      ...storyboard,
      segments: storyboard.segments.slice(0, 3).map((s, i) => ({
        ...s,
        id: `seg-0${i + 1}`,
        speakerLayout: 'cutaway-full-broll',
      })),
    });
    const cutawayLint = lintStoryboard(cutawaySb, { project, projectDir: tmpDir, transcript });
    assert.ok(
      cutawayLint.warnings.some((w) => w.kind === 'layout-rotation'),
      '3 consecutive cutaway-full-broll should still warn under A-roll+B-roll policy',
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P1: media-* & macro scene ui-lib components register cleanly with KF.define', () => {
  const registered = new Map<string, Record<string, unknown>>();
  const sandbox = {
    window: {
      KF: {
        define(name: string, def: Record<string, unknown>) {
          registered.set(name, def);
        },
      },
    },
    document: { createElement: () => ({}), createElementNS: () => ({}) },
    Math,
    Array,
    String,
    Number,
    Boolean,
    Object,
    isFinite,
  };
  vm.createContext(sandbox);

  for (const name of [
    'title-card',
    'daw-waveform-editor',
    'clock-timeline-case',
    'feedback-to-doc',
    'multi-phone-showcase',
    'media-stage',
    'media-grid-hero',
  ]) {
    const js = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib', 'components', `${name}.js`), 'utf8');
    vm.runInContext(js, sandbox, { filename: `${name}.js` });
    assert.ok(registered.has(name), `${name} must register via KF.define`);
  }
  const titleDef = registered.get('title-card') as { variants: string[] };
  assert.ok(titleDef.variants.includes('scramble-decode'));
});

test('P2: upgraded semantic recommender, macro-structure hints, and channel taste decision log round-trip', () => {
  const h1 = detectSemanticHints('以前我手动做一期要 20 小时，左边是旧版视频，右边是现在 AI 全自动出的');
  assert.ok(h1.tags.includes('comparison'));
  const h2 = detectSemanticHints('第四步配音和字幕，用的是复刻我的声音，声波自动对齐');
  assert.ok(h2.tags.includes('process'));
  assert.ok(h2.tags.includes('evidence-ui'));
  const h3 = detectSemanticHints('第二类是想日更、没团队的博主和老板，自己不会剪又费劲');
  assert.ok(h3.tags.includes('list'));
  assert.ok(h3.tags.includes('turn-myth'));

  const transcript = TranscriptFileSchema.parse({
    projectId: 'macro-test',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 40,
    cues: [
      { index: 1, startSec: 0, endSec: 3, text: '第一步选题' },
      { index: 2, startSec: 3, endSec: 6, text: '第二步找素材' },
      { index: 3, startSec: 6, endSec: 9, text: '第三步写稿' },
      { index: 4, startSec: 9, endSec: 12, text: '最后封面发布' },
      { index: 5, startSec: 12, endSec: 16, text: '以前我手动做一期要 20 个小时' },
      { index: 6, startSec: 16, endSec: 20, text: '现在我自己只花 30 分钟' },
      { index: 7, startSec: 20, endSec: 25, text: '前两天消息出来，查资料找原片' },
      { index: 8, startSec: 25, endSec: 30, text: '不到两个小时剪完，凌晨两点自动发布' },
    ],
  });

  const cands = buildProjectComponentCandidates({ transcript });
  const macros = detectMacroStructures(cands);
  assert.ok(macros.some((m) => m.kind === 'workflow-stepper'));
  assert.ok(macros.some((m) => m.kind === 'before-after-pair'));
  assert.ok(macros.some((m) => m.kind === 'chronological-case'));

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-taste-'));
  try {
    const added = addChannelTasteRule(tmpRoot, {
      rule: '大胶囊每期最多出现 2 处',
      category: 'visual',
      sourceEpisode: 'ep-001',
      date: '2026-12-21',
    });
    assert.equal(added.added, true);
    const dup = addChannelTasteRule(tmpRoot, { rule: '大胶囊每期最多出现 2 处', category: 'visual' });
    assert.equal(dup.added, false);

    const rules = loadChannelTasteRules(tmpRoot);
    assert.equal(rules.length, 1);
    const tasteMd = fs.readFileSync(added.mdPath, 'utf8');
    assert.ok(tasteMd.includes('大胶囊每期最多出现 2 处'));

    const candMd = formatComponentCandidatesMarkdown('macro-test', cands, {
      macroHints: macros,
      tasteRules: rules,
    });
    assert.ok(candMd.includes('## 频道审美决定表（生效规则）'));
    assert.ok(candMd.includes('## 宏结构编排建议'));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
