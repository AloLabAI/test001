import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isLightThemeId,
  ProjectConfigSchema,
  StoryboardSchema,
  THEME_CATALOG,
  ThemeIdSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
} from '../packages/compiler/src/index.ts';

test('compileStoryboardToTimeline compiles valid storyboard & transcript into canonical Timeline IR', () => {
  const project = ProjectConfigSchema.parse({
    projectId: 'unit-demo',
    title: '单元测试样片',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-dark',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'unit-demo',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0.2, endSec: 3.0, text: '大家好，今天讲全局设计约束。' },
      { index: 2, startSec: 3.2, endSec: 7.0, text: '组件不带风格，皮肤一键切换！' },
      { index: 3, startSec: 7.2, endSec: 11.5, text: '实测渲染效率提升三倍。' },
    ],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'unit-demo',
    title: '单元测试样片',
    aspectRatio: '16:9',
    themeId: 'tech-dark',
    durationSec: 12,
    approvedByUser: true,
    directorNotes: ['节奏紧凑，保留中段纯人像微推'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 3.1,
        transcriptExcerpt: '大家好，今天讲全局设计约束',
        visualSubject: '开场标题 + 主讲人声音',
        speakerLayout: 'cutaway-full-broll',
        layoutRationale: '前 3 秒强视觉钩子抓注意力',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'title-card',
          variant: 'hook',
          props: { title: '全局设计约束如何落地？', kicker: 'EP 01', index: '01' },
          motionRationale: '开场主题定调',
        },
        subtitleEmphasisWords: ['全局设计约束'],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 3.1,
        endSec: 7.1,
        transcriptExcerpt: '组件不带风格，皮肤一键切换！',
        visualSubject: '主讲人正面 + 身份角标',
        speakerLayout: 'full-punch-in',
        layoutRationale: '回归真人建立信任感，微推加强语气',
        cameraMove: 'punch-in',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'lower-third',
          variant: 'card',
          props: { name: '林深', role: 'AI 视频架构师', tag: '主讲人' },
          motionRationale: '首次出镜补齐主讲人身份',
        },
        subtitleEmphasisWords: ['一键切换'],
        requiredUserInputs: [],
      },
      {
        id: 'seg-03',
        startSec: 7.1,
        endSec: 12,
        transcriptExcerpt: '实测渲染效率提升三倍',
        visualSubject: '左人右数分屏展示效率数据',
        speakerLayout: 'split-primary',
        layoutRationale: '数据量化用左人右图最直观',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'number-roll',
          variant: 'card',
          props: { title: '剪辑提效倍率', from: 1, to: 3, unit: 'x' },
          motionRationale: '单指标起止变化匹配 number-roll',
        },
        subtitleEmphasisWords: ['三倍'],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.width, 1920);
  assert.equal(timeline.height, 1080);
  assert.equal(timeline.aRoll.segments.length, 3);
  assert.equal(timeline.bRollTrack.length, 3);
  assert.equal(timeline.subtitleTrack.length, 3);
  // Cue 2 overlaps lower-third (left) -> triggers subtitle collision avoidance
  assert.equal(timeline.subtitleTrack[1]!.avoidCollision, true);
  assert.equal(timeline.audioTrack.length, 0);
});

test('numeric projectId is accepted and omitted storyboard.themeId inherits project.themeId', () => {
  const project = ProjectConfigSchema.parse({
    projectId: '20261219001',
    title: '数字日期 ID 测试',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-dark',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 6,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: '20261219001',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 6,
    cues: [{ index: 1, startSec: 0, endSec: 5.5, text: '测试主题继承。' }],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: '20261219001',
    title: '数字日期 ID 测试',
    aspectRatio: '16:9',
    durationSec: 6,
    approvedByUser: true,
    directorNotes: ['省略 storyboard.themeId 时应继承 project.themeId'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        transcriptExcerpt: '测试主题继承',
        visualSubject: '主讲人',
        speakerLayout: 'full-center',
        layoutRationale: '测试',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'none', motionRationale: '无' },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.projectId, '20261219001');
  assert.equal(timeline.themeId, 'tech-dark');
});

test('pip-corner transition guards: split exits cleanly (no holdBehindExpand), full-screen delays overlay entrance, and media-frame stops compile', () => {
  const project = ProjectConfigSchema.parse({
    projectId: '20261219-pip-guard',
    title: 'PiP 转场与多点聚焦单测',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-dark',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 15,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: '20261219-pip-guard',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 15,
    cues: [
      { index: 1, startSec: 0, endSec: 4.5, text: '画中画切分屏' },
      { index: 2, startSec: 4.6, endSec: 8.5, text: '分屏再切画中画' },
      { index: 3, startSec: 8.6, endSec: 14.5, text: '画中画展开回全屏叠层' },
    ],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: '20261219-pip-guard',
    title: 'PiP 转场与多点聚焦单测',
    aspectRatio: '16:9',
    durationSec: 15,
    approvedByUser: true,
    directorNotes: ['覆盖 pip-corner -> split-primary 与 pip-corner -> full-center + overlay'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 4.5,
        transcriptExcerpt: '画中画切分屏',
        visualSubject: '真实推文多点运镜聚焦',
        speakerLayout: 'pip-corner',
        layoutRationale: '居中展示截图多点聚焦',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'media-stage',
          variant: 'clean',
          props: {
            media: 'assets/tweet.png',
            sourceTag: 'X.COM',
            focus: [
              { x: 30, y: 76, w: 20, h: 12, label: '500 万浏览', at: 0.4, scale: 1.5 },
              { x: 4, y: 44, w: 32, h: 12, label: '让它快 100 倍', at: 1.8, scale: 1.6 },
            ],
            marks: [
              { type: 'highlight', x: 30, y: 76, w: 20, h: 8, at: 0.65, tone: 'warning' },
            ],
          },
          motionRationale: '多点聚焦划线高亮',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-02',
        startSec: 4.5,
        endSec: 8.5,
        transcriptExcerpt: '分屏再切画中画',
        visualSubject: '左人右图数值滚动',
        speakerLayout: 'split-primary',
        layoutRationale: '分屏展示数据',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'number-roll',
          variant: 'card',
          props: { title: '提速', from: 1, to: 1500, unit: '倍' },
          motionRationale: '单指标滚动',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-03',
        startSec: 8.5,
        endSec: 11.5,
        transcriptExcerpt: '画中画准备展开',
        visualSubject: '画中画',
        speakerLayout: 'pip-corner',
        layoutRationale: '再次切入画中画',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'concept-spotlight',
          variant: 'card',
          props: { term: '重构层', definition: '从第一性原理重新思考' },
          motionRationale: '核心定义',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
      {
        id: 'seg-04',
        startSec: 11.5,
        endSec: 15,
        transcriptExcerpt: '画中画展开回全屏叠层',
        visualSubject: '全屏人像配右侧三层叠层',
        speakerLayout: 'full-center',
        layoutRationale: '展开回全屏并叠加右侧三层架构',
        cameraMove: 'slow-push',
        transitionIn: 'reframe-slide',
        bRoll: {
          mode: 'library',
          componentId: 'layer-stack',
          variant: 'transparent',
          slotPlacement: 'overlay-right',
          props: {
            title: '思考层级',
            layers: [
              { name: '重构层', accent: true },
              { name: '修补层' },
            ],
            cues: [0.3, 1.2],
          },
          motionRationale: '侧边叠层呼应台词',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  // seg-01 (pip-corner -> split-primary) must default to wipe-up, NOT none
  assert.equal(timeline.bRollTrack[0]!.exitEffect, 'wipe-up');
  // seg-03 (pip-corner -> full-center + reframe-slide) keeps exitEffect none to hold behind expand
  assert.equal(timeline.bRollTrack[2]!.exitEffect, 'none');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-pip-guard-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'tweet.png'), 'stub');

    const res = compileTimelineToHyperFrames({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      timeline,
    });
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const stylesCss = fs.readFileSync(path.join(res.outDir, 'styles.css'), 'utf8');

    // Verify STAGE_DATA clip properties
    const match = stageJs.match(/var STAGE_DATA = (\{[\s\S]*?\n\});/);
    assert.ok(match, 'STAGE_DATA should be emitted');
    const stageData = JSON.parse(match[1]!);

    const clip1 = stageData.clips.find((c: { segmentId: string }) => c.segmentId === 'seg-01');
    const clip3 = stageData.clips.find((c: { segmentId: string }) => c.segmentId === 'seg-03');
    const clip4 = stageData.clips.find((c: { segmentId: string }) => c.segmentId === 'seg-04');

    assert.equal(clip1.holdBehindExpand, false);
    assert.equal(clip1.effectiveEndSec, 4.5);

    assert.equal(clip3.holdBehindExpand, true);
    assert.equal(clip3.effectiveEndSec, 11.96);

    assert.equal(clip4.effectiveStartSec, 11.86);

    // Verify unified media-stage component runtime & CSS emitted cleanly
    const indexHtml = fs.readFileSync(path.join(res.outDir, 'index.html'), 'utf8');
    const mediaStageCss = fs.readFileSync(path.join(res.outDir, 'ui-lib', 'components', 'media-stage.css'), 'utf8');
    assert.ok(indexHtml.includes('ui-lib/components/media-stage.js'));
    assert.ok(mediaStageCss.includes('.kf-media-stage-focus-hud'));

    // Verify Batch 1 upgrades: measured MIT curves, film texture layer, and 48px landscape subtitle readability
    assert.ok(stageJs.includes('"snapSettle":"snapSettle"') && stageJs.includes('ease: easeTokens.snapSettle'));
    assert.ok(stageJs.includes('"accelExit":"accelExit"') && stageJs.includes('ease: easeTokens.accelExit'));
    assert.ok(stageJs.includes('function setupFilmTexture('));
    assert.ok(indexHtml.includes('id="layer-film-texture"'));
    assert.ok(stylesCss.includes('font-size: 48px;'));
    assert.ok(stylesCss.includes('.studio-grain'));
    assert.ok(stylesCss.includes('.studio-vignette'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('cueLeadSec shifts component cues earlier cleanly and filmTexture=false omits texture DOM', () => {
  const project = ProjectConfigSchema.parse({
    projectId: 'batch1-lead-texture',
    title: '节拍提前量与质感层开关测试',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'dark',
    motionEngine: 'mit',
    filmTexture: false,
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 6,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'batch1-lead-texture',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 6,
    cues: [{ index: 1, startSec: 0, endSec: 5.5, text: '我用 get Hub 和 api 自动剪完。' }],
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'batch1-lead-texture',
    title: '节拍提前量与质感层开关测试',
    aspectRatio: '16:9',
    durationSec: 6,
    approvedByUser: true,
    directorNotes: ['测试 cueLeadSec 与 filmTexture 关闭'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        transcriptExcerpt: '自动剪完',
        visualSubject: '三拍要点',
        speakerLayout: 'full-center',
        layoutRationale: '测试侧边三拍',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'beat-stack',
          variant: 'overlay',
          durSec: 4.5,
          cueLeadSec: 0.15,
          props: {
            items: ['字幕', '动效', 'BGM'],
            cues: [0.5, 1.5, 2.5],
          },
          motionRationale: '验证提前 0.15s 触发',
        },
        subtitleEmphasisWords: ['GitHub'],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.filmTexture, false);
  assert.deepEqual(timeline.bRollTrack[0]!.props.cues, [0.35, 1.35, 2.35]);
  // Term auto-fix applied during subtitle track compilation and emphasis matches corrected word
  assert.ok(timeline.subtitleTrack[0]!.lines.join('').includes('GitHub'));
  assert.ok(timeline.subtitleTrack[0]!.lines.join('').includes('API'));
  assert.deepEqual(timeline.subtitleTrack[0]!.emphasisWords, ['GitHub']);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-batch1-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');

    const res = compileTimelineToHyperFrames({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      timeline,
    });
    const indexHtml = fs.readFileSync(path.join(res.outDir, 'index.html'), 'utf8');
    assert.equal(indexHtml.includes('id="layer-film-texture"'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 2: wordsPath externalization, conditional runtime bundling, THEME_CATALOG parity, and ui-lib standalone boundary', () => {
  // 1. THEME_CATALOG covers every ThemeIdSchema option with deterministic polarity
  assert.deepEqual(
    THEME_CATALOG.map((t) => t.id),
    ThemeIdSchema.options,
  );
  assert.equal(isLightThemeId('warm-cream'), true);
  assert.equal(isLightThemeId('espresso-amber'), false);
  assert.equal(isLightThemeId('studio-obsidian'), false);
  assert.equal(isLightThemeId('matte-charcoal'), false);
  assert.equal(isLightThemeId('smoked-ember'), false);

  // 2. ui-lib/preview.html stays strictly self-contained (no ../packages/ parent dependency)
  const previewHtml = fs.readFileSync(path.join(process.cwd(), 'ui-lib', 'preview.html'), 'utf8');
  assert.equal(previewHtml.includes('../packages/'), false);

  // 3. wordsPath externalization + conditional bundling (library-only + buildProxies=false omits media-frame, kf-primitives & kf-sprite-player)
  const project = ProjectConfigSchema.parse({
    projectId: 'phase2-lean',
    title: 'Phase 2 按需打包与外置词级测试',
    aspectRatio: '16:9',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 6,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });

  const transcript = TranscriptFileSchema.parse({
    projectId: 'phase2-lean',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 6,
    cues: [{ index: 1, startSec: 0.2, endSec: 5.5, text: '测试按需打包与外置词级时间戳。' }],
    wordsPath: 'assets/words.json',
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'phase2-lean',
    title: 'Phase 2 测试',
    aspectRatio: '16:9',
    durationSec: 6,
    approvedByUser: true,
    directorNotes: ['验证按需打包'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        transcriptExcerpt: '测试按需打包与外置词级时间戳',
        visualSubject: '纯库组件卡',
        speakerLayout: 'split-primary',
        layoutRationale: '验证零 media-frame / 零 custom 精简产物',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'number-roll',
          props: { from: 0, to: 75, unit: '%' },
          motionRationale: '标准库组件',
        },
        subtitleEmphasisWords: ['按需打包'],
        requiredUserInputs: [],
      },
    ],
  });

  const timeline = compileStoryboardToTimeline({ project, storyboard, transcript });
  assert.equal(timeline.words, undefined);
  assert.equal(timeline.wordsPath, 'assets/words.json');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-phase2-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub');
    fs.writeFileSync(
      path.join(tmpDir, 'assets', 'words.json'),
      JSON.stringify({
        segments: [
          {
            words: [
              { word: '按需', start: 0.4, end: 0.9 },
              { word: '打包', start: 0.9, end: 1.4 },
            ],
          },
        ],
      }),
      'utf8',
    );

    const res = compileTimelineToHyperFrames({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });

    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');
    const stylesCss = fs.readFileSync(path.join(res.outDir, 'styles.css'), 'utf8');

    // Library-only build skips dead words.json payload from stage.js AND dist-hf/assets/
    assert.equal(stageJs.includes('"word":"按需"'), false);
    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'words.json')), false);

    // Explicit includeStageWords resolves external words.json into compact STAGE_DATA.words
    const resWithWords = compileTimelineToHyperFrames({
      studioRoot: process.cwd(),
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
      includeStageWords: true,
    });
    const stageWithWords = fs.readFileSync(path.join(resWithWords.outDir, 'stage.js'), 'utf8');
    assert.ok(stageWithWords.includes('"word":"按需"'));
    assert.ok(stageWithWords.includes('"word":"打包"'));

    // Unused runtimes cleanly omitted
    assert.equal(stageJs.includes('function mountMediaSpotlight'), false);
    assert.equal(stylesCss.includes('.mf-stage'), false);
    assert.equal(fs.existsSync(path.join(res.outDir, 'runtime', 'kf-primitives.js')), false);
    assert.equal(fs.existsSync(path.join(res.outDir, 'runtime', 'kf-sprite-player.js')), false);
    assert.equal(html.includes('runtime/kf-primitives.js'), false);
    assert.equal(html.includes('runtime/kf-sprite-player.js'), false);
    // Bundle size dramatically smaller than unconditional ~140KB stage.js / ~55KB styles.css
    assert.ok(stageJs.length < 65_000, `expected lean stage.js (<65KB), got ${stageJs.length}B`);
    assert.ok(stylesCss.length < 22_000, `expected lean styles.css (<22KB), got ${stylesCss.length}B`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
