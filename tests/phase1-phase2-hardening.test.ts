import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  ProjectConfigSchema,
  RoughCutPlanSchema,
  SAFE_ZONES,
  StoryboardSchema,
  TranscriptFileSchema,
  type Timeline,
} from '@studio/schema';
import {
  DEFAULT_COMPONENT_DURS,
  MEDIA_OPTIONAL_COMPONENTS,
  MEDIA_REQUIRED_COMPONENTS,
  auditUiLibCatalogParity,
  buildOverlayRoiSampleTimes,
  buildRenderPlan,
  buildRoughCutMap,
  buildSubtitleTrack,
  clearUiLibRegistryCache,
  collectGlobalRuntimeFingerprints,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  getUnifiedSemanticCatalog,
  lintStoryboard,
  loadUiLibComponentMetaMap,
  quantizeSegmentDurationToFps,
  registerPromotedComponentMeta,
  shouldSkipTightOverlayRoi,
  spliceStereoPcmByPlan,
  splitSubtitleIntoSingleLineChunks,
} from '@studio/compiler';
// @ts-expect-error CLI module is plain ESM JS without .d.ts
import { parseArgs } from '../cli/commands/context.mjs';

const STUDIO_ROOT = process.cwd();

function makeMinimalTimeline(overrides?: Partial<Timeline>): Timeline {
  const project = ProjectConfigSchema.parse({
    projectId: 'ep-hardening',
    title: 'Phase 1 & 2 Hardening Test',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'matte-charcoal',
    subtitleStyle: 'cinema-clean',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.35 },
  });
  const transcript = TranscriptFileSchema.parse({
    projectId: 'ep-hardening',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0.5, endSec: 2.5, text: '第一句短字幕' },
      { index: 2, startSec: 3.1, endSec: 3.8, text: '这是一条宽度最大的中间字幕提示' },
      { index: 3, startSec: 7.0, endSec: 9.0, text: '第二段收尾字幕' },
    ],
  });
  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'ep-hardening',
    title: 'Phase 1 & 2 Hardening Test',
    aspectRatio: '16:9',
    durationSec: 12,
    themeId: 'matte-charcoal',
    directorNotes: ['单元测试'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        recipe: 'pure-speaker',
        transcriptExcerpt: '第一段口播',
        visualSubject: '口播定场',
        speakerLayout: 'full-center',
        layoutRationale: '开场纯口播',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: { mode: 'none', motionRationale: '纯口播呼吸' },
      },
      {
        id: 'seg-02',
        startSec: 6,
        endSec: 12,
        recipe: 'hero-type',
        transcriptExcerpt: '第二段重点',
        visualSubject: '核心结论',
        speakerLayout: 'pip-canvas',
        layoutRationale: '画中画配组件',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'clean-heading',
          props: { kicker: 'CORE', title: '单行字幕更清爽' },
          motionRationale: '强调单行字幕',
        },
      },
    ],
  });
  const base = compileStoryboardToTimeline({ project, storyboard, transcript });
  return { ...base, ...overrides };
}

test('Phase 1-1: Hybrid render ROI guard & dense sampling cover mid-slice cues and short overlays', () => {
  const timeline = makeMinimalTimeline();
  const slice = { startSec: 0, endSec: 10, durationSec: 10 };

  assert.equal(shouldSkipTightOverlayRoi(timeline, slice), false);

  const withAnn: Timeline = {
    ...timeline,
    annotationTrack: [
      {
        id: 'ann-1',
        segmentId: 'seg-01',
        startSec: 2,
        endSec: 4,
        callouts: [{ at: 0, text: '重点', x: 30, y: 40 }],
      },
    ],
  };
  assert.equal(shouldSkipTightOverlayRoi(withAnn, slice), true);

  const withShared: Timeline = {
    ...timeline,
    bRollTrack: [
      {
        ...timeline.bRollTrack[0]!,
        sharedTransition: { mode: 'flip-to-next', durSec: 0.48, borderRadiusPx: 16 },
      },
    ],
  };
  assert.equal(shouldSkipTightOverlayRoi(withShared, slice), true);

  const samples = buildOverlayRoiSampleTimes(timeline, slice, 30, 48);
  assert.ok(samples.length >= 10 && samples.length <= 48);
  // Must include at least one sample squarely inside the mid-slice wide subtitle cue [3.1, 3.8]
  assert.ok(
    samples.some((t) => t >= 3.1 && t <= 3.8),
    `Expected ROI samples to hit mid-slice wide cue [3.1, 3.8], got ${JSON.stringify(samples)}`,
  );
  // Strictly monotonic ascending
  for (let i = 1; i < samples.length; i += 1) {
    assert.ok(samples[i]! > samples[i - 1]!);
  }
});

test('Phase 1-2: Global runtime fingerprints cover all runtime/slot-effects & compiler emitters while preserving slice locality', () => {
  const fps = collectGlobalRuntimeFingerprints(STUDIO_ROOT);
  const joined = fps.join('\n');
  assert.ok(joined.includes('aroll-camera-math.js'));
  assert.ok(joined.includes('aroll-camera-runtime.js'));
  assert.ok(joined.includes(path.join('slot-effects', 'core.js')));
  assert.ok(joined.includes('stage-css.ts'));
  assert.ok(joined.includes('slot-effects.ts'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-cache-loc-'));
  try {
    const t1 = makeMinimalTimeline();
    const p1 = buildRenderPlan({ timeline: t1, projectDir: tmpDir, studioRoot: STUDIO_ROOT });

    const t2: Timeline = {
      ...t1,
      bRollTrack: t1.bRollTrack.map((c) => ({
        ...c,
        props: { ...c.props, title: '仅修改第二段文案' },
      })),
    };
    const p2 = buildRenderPlan({ timeline: t2, projectDir: tmpDir, studioRoot: STUDIO_ROOT });

    assert.equal(p1.slices[0]!.sliceHash, p2.slices[0]!.sliceHash, 'seg-01 sliceHash must remain cached');
    assert.notEqual(
      p1.slices[p1.slices.length - 1]!.sliceHash,
      p2.slices[p2.slices.length - 1]!.sliceHash,
      'edited seg-02 sliceHash must invalidate',
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1-3: Atomic compileTimelineToHyperFrames preserves last working dist-hf on failure and leaves no staging dir', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-atomic-compile-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'mock-mp4');

    const goodTimeline = makeMinimalTimeline();
    const first = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline: goodTimeline,
      buildProxies: false,
    });
    const sentinel = '<!-- ATOMIC-SENTINEL -->';
    fs.appendFileSync(first.indexHtmlPath, sentinel, 'utf8');

    const brokenTimeline: Timeline = {
      ...goodTimeline,
      bRollTrack: [
        {
          ...goodTimeline.bRollTrack[0]!,
          mode: 'custom',
          componentId: 'does-not-exist-custom-comp',
        },
      ],
    };

    assert.throws(() => {
      compileTimelineToHyperFrames({
        studioRoot: STUDIO_ROOT,
        projectDir: tmpDir,
        timeline: brokenTimeline,
        buildProxies: false,
      });
    }, /未找到自绘组件/);

    // Original dist-hf must remain intact
    assert.ok(fs.readFileSync(first.indexHtmlPath, 'utf8').includes(sentinel));
    // No leaked staging directories
    const entries = fs.readdirSync(tmpDir);
    assert.equal(
      entries.filter((e) => e.startsWith('.dist-hf.staging-') || e.startsWith('.dist-hf.backup-')).length,
      0,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1-4: Rough-cut frame quantization locks 40 irregular segments to exact 30fps grid with 0ms A/V drift', () => {
  const q = quantizeSegmentDurationToFps(0.317, 30);
  assert.equal(q.frameCount, 10);
  assert.ok(Math.abs(q.durationSec - 10 / 30) < 1e-9);

  const sr = 48000;
  const sourceLen = sr * 40;
  const srcL = new Float32Array(sourceLen).fill(0.1);
  const srcR = new Float32Array(sourceLen).fill(0.1);

  const segments: Array<
    | { id: string; kind: 'keep'; srcStartSec: number; srcEndSec: number }
    | { id: string; kind: 'gap'; gapDurationSec: number }
  > = [];
  let srcCursor = 0.1;
  let seqIdx = 1;
  for (let i = 0; i < 40; i += 1) {
    const dur = 0.317 + (i % 5) * 0.113; // intentionally sub-frame fractional durations
    segments.push({
      id: `rc-${String(seqIdx++).padStart(2, '0')}`,
      kind: 'keep',
      srcStartSec: Number(srcCursor.toFixed(4)),
      srcEndSec: Number((srcCursor + dur).toFixed(4)),
    });
    srcCursor += dur + 0.25;
    if (i % 10 === 4) {
      segments.push({ id: `rc-${String(seqIdx++).padStart(2, '0')}`, kind: 'gap', gapDurationSec: 0.183 });
    }
  }

  const plan = RoughCutPlanSchema.parse({
    projectId: 'ep-drift-test',
    sourceVideo: 'assets/raw.mp4',
    segments,
  });

  const spliced = spliceStereoPcmByPlan({
    sourceLeft: srcL,
    sourceRight: srcR,
    plan,
    sampleRate: sr,
    videoFps: 30,
  });
  const cutMap = buildRoughCutMap(plan, {
    sourceDurationSec: 40,
    videoFps: 30,
  });

  // Audio spliced duration and cut-map edited duration stay frame-locked (<0.5ms tolerance)
  assert.ok(
    Math.abs(spliced.durationSec - cutMap.editedDurationSec) < 0.0005,
    `Expected <0.5ms A/V drift, got audio=${spliced.durationSec} vs map=${cutMap.editedDurationSec}`,
  );
  // Total frames in cutMap is exact integer frames at 30fps
  const totalFrames = cutMap.editedDurationSec * 30;
  assert.ok(Math.abs(totalFrames - Math.round(totalFrames)) < 0.05);
});

test('Phase 1-5: CLI parseArgs handles boolean flags before positionals, --key=value, -- separator, and dual-mode flags', () => {
  const r1 = parseArgs(['validate', '--strict', 'ep01']);
  assert.deepEqual(r1.positional, ['validate', 'ep01']);
  assert.equal(r1.flags.strict, true);

  const r2 = parseArgs(['patch-seg', 'ep01', '--approve', 'seg-02']);
  assert.deepEqual(r2.positional, ['patch-seg', 'ep01', 'seg-02']);
  assert.equal(r2.flags.approve, true);

  const r3 = parseArgs(['rough-cut', 'render', '--hw', '--seam-asr', 'ep01']);
  assert.deepEqual(r3.positional, ['rough-cut', 'render', 'ep01']);
  assert.equal(r3.flags.hw, true);
  assert.equal(r3.flags['seam-asr'], true);

  const r4 = parseArgs(['compile', 'ep01', '--theme=smoked-ember', '--', '--literal-arg']);
  assert.deepEqual(r4.positional, ['compile', 'ep01', '--literal-arg']);
  assert.equal(r4.flags.theme, 'smoked-ember');

  const r5 = parseArgs(['inspect', '--compact', '--json', 'media-stage']);
  assert.deepEqual(r5.positional, ['inspect', 'media-stage']);
  assert.equal(r5.flags.compact, true);
  assert.equal(r5.flags.json, true);

  const r6 = parseArgs(['patch-seg', 'ep01', '--json', '{"cameraMove":"static"}']);
  assert.deepEqual(r6.positional, ['patch-seg', 'ep01']);
  assert.equal(r6.flags.json, '{"cameraMove":"static"}');

  const r7 = parseArgs(['audio-audit', '--post-mix', 'ep01']);
  assert.deepEqual(r7.positional, ['audio-audit', 'ep01']);
  assert.equal(r7.flags['post-mix'], true);

  const r8 = parseArgs(['audio-audit', '--post-mix', 'out/final.mp4', 'ep01']);
  assert.deepEqual(r8.positional, ['audio-audit', 'ep01']);
  assert.equal(r8.flags['post-mix'], 'out/final.mp4');
});

test('Phase 1-6: Global single-line subtitles enforce maxLines=1 and <=17 (16:9) / <=13 (9:16)', () => {
  assert.equal(SAFE_ZONES['16:9'].maxLines, 1);
  assert.equal(SAFE_ZONES['16:9'].maxCharsPerLine, 17);
  assert.equal(SAFE_ZONES['9:16'].maxLines, 1);
  assert.equal(SAFE_ZONES['9:16'].maxCharsPerLine, 13);

  const longText = '今天我们来聊聊怎么用自动化工程流水线，彻底解决口播动效渲染卡顿和字幕两行遮挡的问题。';
  const chunks16 = splitSubtitleIntoSingleLineChunks(longText, '16:9');
  const chunks9 = splitSubtitleIntoSingleLineChunks(longText, '9:16');
  assert.ok(chunks16.length >= 2);
  assert.ok(chunks9.length >= chunks16.length);

  const track = buildSubtitleTrack({
    cues: [{ index: 1, startSec: 0, endSec: 6, text: longText }],
    aspectRatio: '16:9',
    aRollSegments: [],
    bRollClips: [],
  });
  assert.equal(track.length, chunks16.length);
  for (let i = 0; i < track.length; i += 1) {
    assert.equal(track[i]!.lines.length, 1);
    if (i > 0) {
      assert.ok(track[i]!.startSec >= track[i - 1]!.endSec - 0.001);
    }
  }
  assert.ok(Math.abs(track[0]!.startSec - 0) < 0.01);
  assert.ok(Math.abs(track[track.length - 1]!.endSec - 6) < 0.01);
});

test('Phase 1-7: storyboard-lint covers recipe-missing, sequence/overlays checks, all light themes, and strict caution rationale', () => {
  const project = ProjectConfigSchema.parse({
    projectId: 'ep-lint-hardening',
    title: 'Lint Hardening',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'tech-light',
    subtitleStyle: 'dark-pill',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.22, y: 0.35 },
    faceSafeZone: { x: 0.12, y: 0.18, w: 0.22, h: 0.38 },
  });

  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: 'ep-lint-hardening',
    title: 'Lint Hardening',
    aspectRatio: '16:9',
    durationSec: 12,
    themeId: 'tech-light',
    directorNotes: ['lint 边界覆盖'],
    segments: [
      {
        id: 'seg-01',
        startSec: 0,
        endSec: 6,
        // recipe intentionally omitted -> recipe-missing warning
        transcriptExcerpt: '测试分镜检查',
        visualSubject: '双层叠放',
        speakerLayout: 'full-center',
        layoutRationale: '测试',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'clean-heading',
          slotPlacement: 'overlay-top',
          props: { title: '主层' },
          motionRationale: '测试主层',
          overlays: [
            {
              mode: 'library',
              componentId: 'stat-card',
              slotPlacement: 'overlay-left', // collides with speakerFocus x=0.22 on full-center
              props: { value: '99%', label: '命中' },
            },
          ],
        },
      },
      {
        id: 'seg-02',
        startSec: 6,
        endSec: 12,
        recipe: 'hero-type',
        transcriptExcerpt: '序列尾部测试',
        visualSubject: '序列收尾',
        speakerLayout: 'pip-canvas',
        layoutRationale: '测试序列',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: 'kpi-row',
          props: { items: [{ value: '1', label: 'A' }] },
          motionRationale: '这里只是为了好看一下', // weak rationale if caution component
          sequence: [
            {
              mode: 'library',
              componentId: 'kpi-row',
              startOffsetSec: 0,
              endOffsetSec: 1.8,
              props: { items: [{ value: '1', label: 'A' }] },
            },
            {
              mode: 'library',
              componentId: 'kpi-row',
              startOffsetSec: 1.8,
              endOffsetSec: 3.4,
              props: { items: [{ value: '2', label: 'B' }] },
            },
            {
              mode: 'library',
              componentId: 'kpi-row', // 3rd consecutive repeat inside sequence[]
              startOffsetSec: 3.4,
              endOffsetSec: 5.0,
              props: { items: [{ value: '3', label: 'C' }] },
            },
            {
              mode: 'library',
              componentId: 'neon-counter', // cue at 0.85s in a 1.0s sub-clip breaches tail-guard + caution component
              startOffsetSec: 5.0,
              endOffsetSec: 6.0,
              props: { value: 100, cues: [0.85] },
            },
          ],
        },
      },
    ],
  });

  const report = lintStoryboard(storyboard, {
    project,
    componentTiers: {
      signature: [],
      preferred: ['clean-heading', 'stat-card'],
      caution: ['neon-counter'],
      banned: [],
    },
  });

  const allIssues = [...report.errors, ...report.warnings];
  const kinds = new Set(allIssues.map((i) => i.kind));
  assert.ok(kinds.has('recipe-missing'), 'must warn when recipe is omitted');
  assert.ok(kinds.has('light-theme-craft'), 'must catch tech-light + dark-pill');
  assert.ok(kinds.has('face-collision'), 'must catch overlay-left face collision inside bRoll.overlays[]');
  assert.ok(kinds.has('tail-guard'), 'must catch short sub-clip inside bRoll.sequence[]');
  assert.ok(kinds.has('component-rotation'), 'must catch consecutive repeat inside bRoll.sequence[]');
  assert.ok(
    allIssues.some((i) => i.kind === 'component-tier' && i.segmentId === 'seg-02'),
    'must reject vague rationale for caution component inside bRoll.sequence[]',
  );
});

test('Phase 2: Zero .agents coupling in engine & single-source component registry parity + promote roundtrip', () => {
  // 1. Ensure neither packages/ nor cli/ references `.agents`
  const scanDirs = [path.join(STUDIO_ROOT, 'packages'), path.join(STUDIO_ROOT, 'cli')];
  const offending: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(?:ts|js|mjs|cjs|py)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        if (content.includes('.agents')) {
          offending.push(path.relative(STUDIO_ROOT, full));
        }
      }
    }
  };
  for (const d of scanDirs) walk(d);
  assert.deepEqual(offending, [], `Engine/CLI must not couple to .agents: ${offending.join(', ')}`);

  // 2. Live KF.define metadata matches DEFAULT_COMPONENT_DURS and media-slots sets 1:1
  const liveMeta = loadUiLibComponentMetaMap(STUDIO_ROOT);
  assert.ok(liveMeta.size >= 90);
  for (const [id, info] of liveMeta.entries()) {
    assert.equal(DEFAULT_COMPONENT_DURS[id], info.defaultDur, `defaultDur mismatch for ${id}`);
    assert.equal(MEDIA_REQUIRED_COMPONENTS.has(id), info.mediaPolicy === 'required', `required policy mismatch for ${id}`);
    assert.equal(MEDIA_OPTIONAL_COMPONENTS.has(id), info.mediaPolicy === 'optional', `optional policy mismatch for ${id}`);
  }

  // 3. Full catalog parity across ui-lib/components, INDEX.md, preview.html, and registry
  const parity = auditUiLibCatalogParity(STUDIO_ROOT);
  assert.equal(parity.pass, true, `Catalog parity failed: ${JSON.stringify(parity)}`);

  // 4. Promoted component registration roundtrip into temp studio root
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-promote-reg-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'ui-lib', 'components'), { recursive: true });
    fs.copyFileSync(path.join(STUDIO_ROOT, 'ui-lib', 'kf.js'), path.join(tmpRoot, 'ui-lib', 'kf.js'));
    registerPromotedComponentMeta(tmpRoot, {
      id: 'custom-radar-card',
      mode: 'library',
      category: 'num',
      semantics: ['data-metric', 'comparison'],
      energy: 'mid',
      priority: 'P1',
      inputs: ['text'],
      position: 'any',
      summary: '自定义雷达评分卡',
    });
    const unified = getUnifiedSemanticCatalog(tmpRoot, { refresh: true });
    const found = unified.find((e) => e.id === 'custom-radar-card');
    assert.ok(found, 'Promoted component must immediately appear in getUnifiedSemanticCatalog');
    assert.equal(found.category, 'num');
    assert.deepEqual(found.semantics, ['data-metric', 'comparison']);
  } finally {
    clearUiLibRegistryCache(tmpRoot);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
