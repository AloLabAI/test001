import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ProjectConfigSchema,
  StoryboardSchema,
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
        cameraMove: 'reframe-slide',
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
          mode: 'media-frame',
          props: {
            mediaSrc: 'assets/tweet.png',
            aspectRatio: 2.24,
            kicker: 'X.COM',
            stops: [
              { x: 30, y: 86, w: 15, h: 8, label: '500 万浏览', arriveAt: 0.2, highlightAt: 0.45 },
              { x: 2, y: 44, w: 32, h: 8, label: '让它快 100 倍', arriveAt: 1.5, highlightAt: 1.85 },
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

    // Verify upgraded media-frame multi-stop spotlight runtime & CSS emitted cleanly
    assert.ok(stageJs.includes('function mountMediaSpotlight(opts)'));
    assert.ok(stylesCss.includes('.studio-media-spotlight-badge'));

    // Verify Batch 1 upgrades: measured MIT curves, film texture layer, and 48px landscape subtitle readability
    const indexHtml = fs.readFileSync(path.join(res.outDir, 'index.html'), 'utf8');
    assert.ok(stageJs.includes("ease: 'snapSettle'"));
    assert.ok(stageJs.includes("ease: 'accelExit'"));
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
