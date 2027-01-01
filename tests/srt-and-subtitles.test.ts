import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectConfigSchema, TimelineSchema } from '../packages/schema/src/index.ts';
import {
  parseSrt,
  cleanSubtitleText,
  wrapSubtitleLines,
  splitSubtitleIntoSingleLineChunks,
  buildSubtitleTrack,
  applyTermDictionary,
  applyTermDictionaryToCues,
} from '../packages/compiler/src/index.ts';

test('parseSrt handles UTF-8 BOM, CRLF, multi-line cues, and HTML tags', () => {
  const raw = `\uFEFF1\r\n00:00:00,200 --> 00:00:02,850\r\n<i>大家好</i>，今天聊聊 AI 口播剪辑。\r\n\r\n2\r\n00:00:03,000 --> 00:00:06,400\r\n第一行内容\r\n第二行补充！\r\n`;
  const cues = parseSrt(raw);
  assert.equal(cues.length, 2);
  assert.equal(cues[0]!.startSec, 0.2);
  assert.equal(cues[0]!.endSec, 2.85);
  assert.equal(cues[0]!.text, '大家好，今天聊聊 AI 口播剪辑。');
  assert.equal(cues[1]!.text, '第一行内容 第二行补充！');
});

test('cleanSubtitleText removes trailing soft punctuation but keeps ? and !', () => {
  assert.equal(cleanSubtitleText('今天我们只讲三件事。'), '今天我们只讲三件事');
  assert.equal(cleanSubtitleText('为什么要换肤，'), '为什么要换肤');
  assert.equal(cleanSubtitleText('真的需要重写组件吗？'), '真的需要重写组件吗？');
  assert.equal(cleanSubtitleText('一行代码都不用改！'), '一行代码都不用改！');
});

test('wrapSubtitleLines always emits 1 line and splitSubtitleIntoSingleLineChunks respects 16:9 (<=17) vs 9:16 (<=13)', () => {
  const longLine = '真正拉开差距的不是特效数量，而是分镜节奏与全局约束';
  // Global single-line discipline: wrapSubtitleLines never stacks 2 lines simultaneously
  assert.equal(wrapSubtitleLines(longLine, '16:9').length, 1);
  assert.equal(wrapSubtitleLines(longLine, '9:16').length, 1);

  const landscapeChunks = splitSubtitleIntoSingleLineChunks(longLine, '16:9');
  assert.equal(landscapeChunks.length, 2);
  for (const ch of landscapeChunks) {
    assert.ok(ch.length <= 17, `16:9 chunk exceeds 17 chars: ${ch}`);
  }

  const portraitChunks = splitSubtitleIntoSingleLineChunks(longLine, '9:16');
  assert.ok(portraitChunks.length >= 2);
  for (const ch of portraitChunks) {
    assert.ok(ch.length <= 13, `9:16 chunk exceeds 13 chars: ${ch}`);
  }

  const shortLine = '克制比堆特效更高级';
  assert.deepEqual(wrapSubtitleLines(shortLine, '16:9'), [shortLine]);
  assert.deepEqual(wrapSubtitleLines(shortLine, '9:16'), [shortLine]);
});

test('buildSubtitleTrack triggers dynamic collision avoidance and emphasis words', () => {
  const track = buildSubtitleTrack({
    cues: [
      { index: 1, startSec: 0.5, endSec: 2.5, text: '你好，我是产品架构师林深。' },
      { index: 2, startSec: 3.0, endSec: 5.5, text: '看这组核心增长数据。' },
    ],
    aspectRatio: '16:9',
    aRollSegments: [
      { segmentId: 'seg-01', startSec: 0, endSec: 3, layout: 'full-center', cameraMove: 'static', transitionIn: 'hard-cut' },
      { segmentId: 'seg-02', startSec: 3, endSec: 6, layout: 'split-primary', cameraMove: 'static', transitionIn: 'reframe-slide' },
    ],
    bRollClips: [
      {
        id: 'seg-01-lower-third',
        segmentId: 'seg-01',
        mode: 'library',
        componentId: 'lower-third',
        variant: 'card',
        startSec: 0.3,
        endSec: 2.8,
        animateDurSec: 2.2,
        slotPlacement: 'overlay-bottom',
        props: { name: '林深' },
        exitFadeSec: 0.2,
      },
    ],
    storyboardSegments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 3,
        transcriptExcerpt: '你好，我是产品架构师林深',
        visualSubject: '主讲人自我介绍',
        speakerLayout: 'full-center',
        layoutRationale: '开场拉近距离',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'library', componentId: 'lower-third', props: { name: '林深' }, motionRationale: '身份角标' },
        subtitleEmphasisWords: ['林深'],
        requiredUserInputs: [],
      },
    ],
  });

  assert.equal(track[0]!.avoidCollision, true);
  assert.deepEqual(track[0]!.emphasisWords, ['林深']);
  assert.equal(track[1]!.avoidCollision, false);
});

test('splitSubtitleIntoSingleLineChunks & buildSubtitleTrack protect Latin phrases, ban leading particles, honor | split, and emit strictly single-line cues', () => {
  // Never split Latin multi-word proper noun like "Claude Code" across chunks
  const mixed = '我们今天直接用 Claude Code 完成整条口播剪辑';
  const mixedChunks = splitSubtitleIntoSingleLineChunks(mixed, '9:16');
  assert.ok(mixedChunks.length >= 2);
  assert.ok(
    mixedChunks.some((ch) => ch.includes('Claude Code')),
    `expected "Claude Code" to stay intact, got: ${JSON.stringify(mixedChunks)}`,
  );

  // Hard ban on line-leading particles (的/了/吗/呢/啊/嘛/吧/呀)
  const particleCases = [
    '你现在看到的这条非常酷的视频真的是一秒都没剪的',
    '所有字幕动效和节奏编排全部自动完成难道不香吗',
    '这就是为什么大家都在用自动化流程来做口播视频了',
  ];
  for (const sample of particleCases) {
    for (const ratio of ['16:9', '9:16'] as const) {
      const chunks = splitSubtitleIntoSingleLineChunks(sample, ratio);
      for (let i = 1; i < chunks.length; i += 1) {
        assert.equal(
          /^[的了吗呢啊嘛吧呀啦哦喔](?![\u4e00-\u9fff])/.test(chunks[i]!),
          false,
          `chunk ${i} must not start with standalone particle (${ratio}): ${JSON.stringify(chunks)}`,
        );
      }
    }
  }

  // Manual explicit split via "|" turns into sequential single-line cues in buildSubtitleTrack
  const manualChunks = splitSubtitleIntoSingleLineChunks('字幕动效和节奏|全都自动搞定', '16:9');
  assert.deepEqual(manualChunks, ['字幕动效和节奏', '全都自动搞定']);

  const track = buildSubtitleTrack({
    cues: [{ index: 1, startSec: 0, endSec: 4, text: '真正拉开差距的不是特效数量，而是分镜节奏与全局约束。' }],
    aspectRatio: '16:9',
    aRollSegments: [
      { segmentId: 'seg-01', startSec: 0, endSec: 4, layout: 'full-center', cameraMove: 'static', transitionIn: 'hard-cut' },
    ],
    bRollClips: [],
  });
  assert.equal(track.length, 2, 'over-17-char cue must temporally split into 2 single-line cues');
  assert.equal(track[0]!.lines.length, 1);
  assert.equal(track[1]!.lines.length, 1);
  assert.equal(track[0]!.startSec, 0);
  assert.equal(track[1]!.endSec, 4);
  assert.equal(track[0]!.endSec, track[1]!.startSec);
});

test('applyTermDictionary auto-fixes unambiguous tech terms without altering timestamps and flags confirm terms with unless exemptions', () => {
  const cues = [
    { index: 1, startSec: 1.2, endSec: 3.4, text: '我把代码推到 get Hub 再调 api 用克劳德跑一遍。' },
    { index: 2, startSec: 3.5, endSec: 6.1, text: '今天试一下 Cloud 写代码，也顺便对比 Google Cloud。' },
    { index: 3, startSec: 6.2, endSec: 8.8, text: '看看双子座和 Groq 的实测表现。' },
  ];

  const res = applyTermDictionaryToCues(cues);
  assert.equal(res.cues.length, 3);
  // Timestamps must stay bit-exact
  assert.equal(res.cues[0]!.startSec, 1.2);
  assert.equal(res.cues[0]!.endSec, 3.4);
  // Auto fixes applied
  assert.equal(res.cues[0]!.text, '我把代码推到 GitHub 再调 API 用Claude跑一遍。');
  assert.ok(res.autoChanges.some((c) => c.to === 'GitHub'));
  assert.ok(res.autoChanges.some((c) => c.to === 'API'));
  assert.ok(res.autoChanges.some((c) => c.to === 'Claude'));

  // Confirm terms are NOT silently rewritten
  assert.equal(res.cues[1]!.text, cues[1]!.text);
  assert.equal(res.cues[2]!.text, cues[2]!.text);

  // "Cloud" near "写代码" is flagged, while "Google Cloud" is exempted by `unless`
  const cloudFlags = res.confirmations.filter((c) => c.suggested === 'Claude');
  assert.equal(cloudFlags.length, 1);
  assert.equal(cloudFlags[0]!.cueIndex, 2);

  // "双子座" -> Gemini and "Groq" -> Grok flagged
  assert.ok(res.confirmations.some((c) => c.cueIndex === 3 && c.suggested === 'Gemini'));
  assert.ok(res.confirmations.some((c) => c.cueIndex === 3 && c.suggested === 'Grok'));

  // Already-correct casing records zero spurious auto changes
  const clean = applyTermDictionary('GitHub 和 API 已经是对的');
  assert.equal(clean.autoChanges.length, 0);
});

test('buildSubtitleTrack enforces single-emphasis restraint (max 1 word per cue)', () => {
  const track = buildSubtitleTrack({
    cues: [
      { index: 1, startSec: 0.2, endSec: 2.8, text: '解耦后复用率从 12% 涨到了 92%！' },
    ],
    aspectRatio: '16:9',
    aRollSegments: [
      { segmentId: 'seg-01', startSec: 0, endSec: 3, layout: 'split-primary', cameraMove: 'static', transitionIn: 'reframe-slide' },
    ],
    bRollClips: [],
    storyboardSegments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 3,
        transcriptExcerpt: '解耦后复用率从 12% 涨到了 92%',
        visualSubject: '数值对比',
        speakerLayout: 'split-primary',
        layoutRationale: '边讲边看数据',
        cameraMove: 'static',
        transitionIn: 'reframe-slide',
        bRoll: { mode: 'library', componentId: 'number-roll', props: {}, motionRationale: '数字滚动' },
        subtitleEmphasisWords: ['12%', '92%', '复用率'],
        requiredUserInputs: [],
      },
    ],
  });

  assert.equal(track.length, 1);
  assert.equal(track[0]!.lines.length, 1);
  assert.deepEqual(track[0]!.emphasisWords, ['12%']);
});

test('ProjectConfigSchema and TimelineSchema default themeId to matte-charcoal', () => {
  const proj = ProjectConfigSchema.parse({
    projectId: 'ep-default-theme',
    title: '默认皮肤校验',
    aspectRatio: '16:9',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 10,
    sourceWidth: 1920,
    sourceHeight: 1080,
  });
  assert.equal(proj.themeId, 'matte-charcoal');

  const tl = TimelineSchema.parse({
    version: '1.0',
    projectId: 'ep-default-theme',
    title: '默认皮肤校验',
    aspectRatio: '16:9',
    width: 1920,
    height: 1080,
    durationSec: 10,
    aRoll: {
      src: 'assets/a-roll.mp4',
      segments: [
        { segmentId: 'seg-01', startSec: 0, endSec: 10, layout: 'full-center', cameraMove: 'static', transitionIn: 'hard-cut' },
      ],
    },
    bRollTrack: [],
    subtitleTrack: [],
  });
  assert.equal(tl.themeId, 'matte-charcoal');
});
