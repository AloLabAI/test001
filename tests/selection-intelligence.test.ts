import assert from 'node:assert/strict';
import test from 'node:test';
import {
  StoryboardSchema,
  type ChannelComponentTiers,
} from '@studio/schema';
import {
  capComponentTypeScale,
  checkRecipeStructure,
  lintStoryboard,
} from '@studio/compiler';

const CURRENT_CHANNEL_TIERS: ChannelComponentTiers = {
  signature: [
    'clean-heading',
    'kinetic-phrase',
    'timeline-travel',
    'media-stage',
    'media-crash-zoom',
    'media-grid-hero',
    'media-live-bento',
  ],
  preferred: [
    'beat-stack',
    'title-demote',
    'true-focus',
    'kpi-row',
    'big-left',
    'num-list',
    'line-swap',
    'bento-grid',
    'comparison-split',
    'tier-compare',
    'error-retype',
    'card-stack',
    'drift-wall',
    'circular-gallery',
    'reflective-card',
    'timeline-scan',
    'text-highlight',
    'scroll-brake',
    'terminal-3d',
    'code-walk',
    'scan-verify',
  ],
  caution: [
    'stack-count',
    'funnel-stages',
    'entity-card',
    'world-canvas',
    'branch-tree',
    'io-pipeline',
    'map-route',
    'danmu-praise',
  ],
  banned: [],
};

test('selection intelligence: hardened storyboard-lint guards and 3D component type-scale caps', () => {
  // 1. Expanded recipe whitelists accept aligned components without false alarms
  const sbOk = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'lint-ok',
    title: 'Expanded Recipe Whitelist',
    aspectRatio: '16:9',
    durationSec: 24,
    approvedByUser: false,
    directorNotes: ['验证白名单与真实素材轮换豁免'],
    segments: [
      {
        id: 'seg-01', startSec: 0, endSec: 4, recipe: 'triptych',
        visualSubject: '核心归因大数', speakerLayout: 'cutaway-full-broll', layoutRationale: 'R5',
        bRoll: { mode: 'library', componentId: 'big-left', props: {}, motionRationale: '数据归因' },
      },
      {
        id: 'seg-02', startSec: 4, endSec: 8, recipe: 'triptych',
        visualSubject: '多案例网格', speakerLayout: 'cutaway-full-broll', layoutRationale: 'R5',
        bRoll: { mode: 'library', componentId: 'media-grid-hero', props: {}, motionRationale: '四宫格特写' },
      },
      {
        id: 'seg-03', startSec: 8, endSec: 12, recipe: 'chapter-page',
        visualSubject: '演进章节', speakerLayout: 'pip-canvas', layoutRationale: 'R6',
        bRoll: { mode: 'library', componentId: 'timeline-travel', props: {}, motionRationale: '招牌演进' },
      },
      {
        id: 'seg-04', startSec: 12, endSec: 16, recipe: 'text-window',
        visualSubject: '证据1', speakerLayout: 'pip-canvas', layoutRationale: 'R3',
        bRoll: {
          mode: 'library', componentId: 'media-stage', slotPlacement: 'window-right',
          props: { media: 'assets/shot-1.png' }, motionRationale: '图1',
          overlays: [{ componentId: 'beat-stack', slotPlacement: 'column-left', props: {} }],
        },
      },
      {
        id: 'seg-05', startSec: 16, endSec: 20, recipe: 'text-window',
        visualSubject: '证据2', speakerLayout: 'pip-canvas', layoutRationale: 'R3',
        bRoll: {
          mode: 'library', componentId: 'media-stage', slotPlacement: 'window-right',
          props: { media: 'assets/shot-2.png' }, motionRationale: '图2',
          overlays: [{ componentId: 'clean-heading', slotPlacement: 'column-left', props: {} }],
        },
      },
      {
        id: 'seg-06', startSec: 20, endSec: 24, recipe: 'text-window',
        visualSubject: '证据3', speakerLayout: 'pip-canvas', layoutRationale: 'R3',
        bRoll: {
          mode: 'library', componentId: 'media-stage', slotPlacement: 'window-right',
          props: { media: 'assets/shot-3.png' }, motionRationale: '图3',
          overlays: [{ componentId: 'true-focus', slotPlacement: 'column-left', props: {} }],
        },
      },
    ],
  });

  const okReport = lintStoryboard(sbOk, { componentTiers: CURRENT_CHANNEL_TIERS });
  assert.equal(okReport.warnings.filter((w) => w.kind === 'recipe-mismatch').length, 0);
  assert.equal(
    okReport.warnings.filter((w) => w.kind === 'component-rotation').length,
    0,
    'media-stage showing 3 distinct real assets must not trigger false template-overuse warnings',
  );
  assert.equal(checkRecipeStructure(sbOk.segments[0]!), null);
  assert.equal(checkRecipeStructure(sbOk.segments[1]!), null);
  assert.equal(checkRecipeStructure(sbOk.segments[2]!), null);

  // 2. Narrow slot guard catches heavy cards inside column-left, and visual-density catches single-layer text-window
  const sbBad = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'lint-bad',
    title: 'Guard Checks',
    aspectRatio: '16:9',
    durationSec: 20,
    approvedByUser: false,
    directorNotes: ['验证窄栏重卡、空荡全出血与连刷轻叠层'],
    segments: [
      {
        id: 'seg-01', startSec: 0, endSec: 4, recipe: 'text-window',
        visualSubject: '窄栏塞重卡', speakerLayout: 'pip-canvas', layoutRationale: 'R3',
        bRoll: {
          mode: 'library', componentId: 'media-stage', slotPlacement: 'window-right', props: {}, motionRationale: '主窗',
          overlays: [{ componentId: 'bento-grid', slotPlacement: 'column-left', props: {} }],
        },
      },
      {
        id: 'seg-02', startSec: 4, endSec: 8, recipe: 'tutorial-console',
        visualSubject: '单层空全出血', speakerLayout: 'pip-canvas', layoutRationale: 'R4',
        bRoll: { mode: 'library', componentId: 'code-walk', props: {}, motionRationale: '单层无导航' },
      },
      {
        id: 'seg-03', startSec: 8, endSec: 11, recipe: 'speaker-sidebar',
        visualSubject: '连刷1', speakerLayout: 'full-center', layoutRationale: 'R2',
        bRoll: { mode: 'library', componentId: 'kinetic-phrase', slotPlacement: 'overlay-left', props: {}, motionRationale: '1' },
      },
      {
        id: 'seg-04', startSec: 11, endSec: 14, recipe: 'speaker-sidebar',
        visualSubject: '连刷2', speakerLayout: 'full-center', layoutRationale: 'R2',
        bRoll: { mode: 'library', componentId: 'kinetic-phrase', slotPlacement: 'overlay-left', props: {}, motionRationale: '2' },
      },
      {
        id: 'seg-05', startSec: 14, endSec: 17, recipe: 'speaker-sidebar',
        visualSubject: '连刷3', speakerLayout: 'full-center', layoutRationale: 'R2',
        bRoll: { mode: 'library', componentId: 'kinetic-phrase', slotPlacement: 'overlay-left', props: {}, motionRationale: '3' },
      },
      {
        id: 'seg-06', startSec: 17, endSec: 20, recipe: 'speaker-sidebar',
        visualSubject: '连刷4', speakerLayout: 'full-center', layoutRationale: 'R2',
        bRoll: { mode: 'library', componentId: 'kinetic-phrase', slotPlacement: 'overlay-left', props: {}, motionRationale: '4' },
      },
    ],
  });

  const badReport = lintStoryboard(sbBad, { componentTiers: CURRENT_CHANNEL_TIERS });
  assert.ok(
    badReport.warnings.some((w) => w.kind === 'recipe-mismatch' && w.message.includes('窄辅栏')),
    'heavy card inside column-left must be flagged',
  );
  assert.ok(
    badReport.warnings.some((w) => w.kind === 'visual-density' && w.segmentId === 'seg-02'),
    'single-layer full-bleed tutorial-console without chrome/overlays must trigger visual-density',
  );
  assert.ok(
    badReport.warnings.some((w) => w.kind === 'component-rotation' && w.message.includes('kinetic-phrase')),
    '4 consecutive identical light text overlays must trigger monotony warning',
  );

  // 3. New dense/3D components have sane type-scale ceilings
  assert.equal(capComponentTypeScale('drift-wall', 1.65), 1.15);
  assert.equal(capComponentTypeScale('circular-gallery', 1.65), 1.15);
  assert.equal(capComponentTypeScale('reflective-card', 1.65), 1.15);
  assert.equal(capComponentTypeScale('terminal-3d', 1.65), 1.1);
  assert.equal(capComponentTypeScale('timeline-travel', 1.65), 1.2);
});
