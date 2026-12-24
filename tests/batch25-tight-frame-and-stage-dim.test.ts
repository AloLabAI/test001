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
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  emitStageRuntimeScript,
  fitTightMediaRect,
  inspectCatalogItem,
  resolveOverlaySlotRect,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

/** Minimal valid PNG binary with arbitrary width/height in IHDR for fast zero-external-dep image probe tests. */
function makePngHeader(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = 2;
  return buf;
}

function makeProject(overrides?: Partial<ProjectConfig>): ProjectConfig {
  return ProjectConfigSchema.parse({
    projectId: 'b25-tight-dim',
    title: 'Batch 25 TightFrame & StageDim',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'espresso-amber',
    subtitleStyle: 'dark-pill',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 12,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.56, y: 0.35 },
    ...overrides,
  });
}

function makeTranscript(durationSec = 12): TranscriptFile {
  return TranscriptFileSchema.parse({
    projectId: 'b25-tight-dim',
    sourceSrt: 'assets/subtitles.srt',
    durationSec,
    cues: [
      { index: 1, startSec: 0, endSec: 6, text: '全屏口播展示竖版截图并压暗原画面弹居中反转卡' },
      { index: 2, startSec: 6, endSec: 12, text: '画中画模式下压暗白板同时保持左下圆头像与导航栏清晰' },
    ],
  });
}

function createFakeEl(id = '') {
  const classes = new Set<string>();
  const attrs: Record<string, string> = {};
  return {
    id,
    attrs,
    style: {
      opacity: '',
      background: '',
      backdropFilter: '',
      webkitBackdropFilter: '',
      zIndex: '',
    } as Record<string, string>,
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
      attrs[k] = String(v);
    },
    getAttribute(k: string) {
      return attrs[k] ?? null;
    },
  };
}

test('Batch 25-1: fitTightMediaRect strictly inscribes portrait & landscape media inside slot safe box with alignment support', () => {
  const colLeft = resolveOverlaySlotRect('16:9', 'full-center', 'column-left')!;
  assert.deepEqual({ x: colLeft.x, y: colLeft.y, w: colLeft.w, h: colLeft.h }, { x: 5, y: 14, w: 34, h: 66 });

  // Portrait 380x500 (AR = 0.76) in column-left (652.8 x 712.8px) with hairline padding (20px)
  const tightPortrait = fitTightMediaRect({
    safeRect: colLeft,
    stageWidth: 1920,
    stageHeight: 1080,
    mediaWidth: 380,
    mediaHeight: 500,
    frameStyle: 'hairline',
    align: 'center',
  });
  assert.ok(tightPortrait.w < colLeft.w, `portrait tight width (${tightPortrait.w}%) must shrink below ${colLeft.w}%`);
  assert.equal(tightPortrait.h, colLeft.h, 'height-limited portrait fills full safe height');
  assert.ok(tightPortrait.x > colLeft.x && tightPortrait.x + tightPortrait.w < colLeft.x + colLeft.w);
  const vpW = (tightPortrait.w / 100) * 1920 - 32 - 20;
  const vpH = (tightPortrait.h / 100) * 1080 - 32 - 20;
  assert.ok(Math.abs(vpW / vpH - 380 / 500) < 0.005, `inner viewport AR (${(vpW / vpH).toFixed(4)}) must match 0.76`);

  // Flush-left / flush-right alignment stay strictly inside safe box
  const tightLeft = fitTightMediaRect({
    safeRect: colLeft,
    stageWidth: 1920,
    stageHeight: 1080,
    mediaWidth: 380,
    mediaHeight: 500,
    frameStyle: 'hairline',
    align: 'left',
  });
  assert.equal(tightLeft.x, colLeft.x);

  // Landscape 1920x1080 (AR = 1.778) in column-left shrinks height while keeping full safe width
  const tightLand = fitTightMediaRect({
    safeRect: colLeft,
    stageWidth: 1920,
    stageHeight: 1080,
    mediaWidth: 1920,
    mediaHeight: 1080,
    frameStyle: 'frameless',
    align: 'center',
  });
  assert.equal(tightLand.w, colLeft.w);
  assert.ok(tightLand.h < colLeft.h, `landscape tight height (${tightLand.h}%) must shrink below ${colLeft.h}%`);
  assert.ok(tightLand.y > colLeft.y && tightLand.y + tightLand.h < colLeft.y + colLeft.h);
});

test('Batch 25-2: Compile tightFrame + stageDim + overlay-center / overlay-bottom-center emits exact DOM, CSS, and _mediaAspect', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b25-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), Buffer.from('stub-mp4'));
    fs.writeFileSync(path.join(tmpDir, 'assets', 'portrait.png'), makePngHeader(380, 500));

    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'b25-tight-dim',
      title: 'TightFrame & StageDim Compile',
      aspectRatio: '16:9',
      durationSec: 12,
      approvedByUser: true,
      stageChrome: { enabled: true, style: 'stepper' },
      directorNotes: ['验证 tightFrame 贴边框与 stageDim 整幅压暗及层级隔离'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 6,
          transcriptExcerpt: '全屏口播展示竖版截图并压暗原画面弹居中反转卡',
          visualSubject: '贴边框截图 + 居中花字 + 整幅压暗居中反转卡',
          speakerLayout: 'full-center',
          layoutRationale: '全屏连续镜头测试',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          scrim: 'left',
          scrimStrength: 'strong',
          bRoll: {
            mode: 'library',
            motionRationale: '两幕测试 tightFrame 与 stageDim',
            sequence: [
              {
                startOffsetSec: 0,
                endOffsetSec: 3,
                mode: 'library',
                componentId: 'media-stage',
                slotPlacement: 'column-left',
                props: {
                  media: 'assets/portrait.png',
                  tightFrame: true,
                },
              },
              {
                startOffsetSec: 3,
                mode: 'library',
                componentId: 'error-retype',
                variant: 'transparent',
                slotPlacement: 'overlay-center',
                stageDim: { opacity: 0.72, blurPx: 10, fadeInSec: 0.3, fadeOutSec: 0.25 },
                props: { prefix: '教你', wrong: '硬贴黑框', right: '原画面压暗' },
              },
            ],
            overlays: [
              {
                mode: 'library',
                componentId: 'keyword-callout',
                variant: 'stamp',
                slotPlacement: 'overlay-bottom-center',
                startOffsetSec: 0.4,
                endOffsetSec: 2.8,
                props: { tag: '揭秘', keyword: '怎么做的？' },
              },
            ],
          },
        },
        {
          id: 'seg-02',
          startSec: 6,
          endSec: 12,
          transcriptExcerpt: '画中画模式下压暗白板同时保持左下圆头像与导航栏清晰',
          visualSubject: 'PiP 站位下压暗白板保留头像层与导航栏',
          speakerLayout: 'pip-canvas',
          layoutRationale: 'PiP 头像保留测试',
          cameraMove: 'static',
          transitionIn: 'reframe-slide',
          subTabs: { items: ['步骤一', '步骤二'], activeIndex: 0 },
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            variant: 'centered',
            slotPlacement: 'overlay-center',
            stageDim: true,
            props: { title: 'PiP 聚焦层' },
            motionRationale: '验证 PiP 下 stageDim 保留左下角头像层',
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({
      project: makeProject(),
      storyboard: sb,
      transcript: makeTranscript(),
      projectDir: tmpDir,
    });
    const res = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
      buildProxies: false,
    });

    const html = fs.readFileSync(res.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(res.outDir, 'styles.css'), 'utf8');
    const stageJs = fs.readFileSync(path.join(res.outDir, 'stage.js'), 'utf8');

    // 1. Tight-frame portrait slot shrank strictly inside column-left (w < 34%) and injected _mediaAspect = 0.76
    const portraitMatch = html.match(/id="slot-seg-01-seq1-media-stage"[^>]*style="left:([\d.]+)%;top:([\d.]+)%;width:([\d.]+)%;height:([\d.]+)%;/);
    assert.ok(portraitMatch, 'portrait media-stage slot must exist in index.html');
    assert.ok(Number(portraitMatch[3]) < 30 && Number(portraitMatch[3]) > 27, `tight width expected ~28.8%, got ${portraitMatch[3]}%`);
    assert.ok(stageJs.includes('"_mediaAspect": 0.76'), 'compiler must inject exact _mediaAspect for zero-flash tightFrame');
    const stageCompCss = fs.readFileSync(path.join(res.outDir, 'ui-lib', 'components', 'media-stage.css'), 'utf8');
    assert.ok(stageCompCss.includes('.kf-media-stage-wrap.is-tight-frame'), 'compiled media-stage.css must include tight-frame rules');

    // 2. overlay-bottom-center sits symmetrically centered above subtitles (x=20%, w=60%)
    assert.ok(html.includes('id="slot-seg-01-ov1-keyword-callout" class="clip studio-broll-slot is-overlay"'));
    assert.ok(html.includes('left:20%;top:58%;width:60%;height:24%;'));

    // 3. Stage-dim veil & focus layer emitted strictly between front (z:30) and stage-chrome (z:35) / subtitles (z:50)
    assert.ok(html.includes('<div id="layer-stage-dim"'), 'index.html must include #layer-stage-dim');
    assert.ok(html.includes('<div id="layer-broll-focus">'), 'index.html must include #layer-broll-focus');
    const focusBlock = html.slice(html.indexOf('<div id="layer-broll-focus">'), html.indexOf('<div id="layer-annotations"'));
    assert.ok(focusBlock.includes('slot-seg-01-seq2-error-retype'), 'full-center stageDim clip must mount in #layer-broll-focus');
    assert.ok(focusBlock.includes('slot-seg-02-clean-heading'), 'pip-canvas stageDim clip must mount in #layer-broll-focus');
    assert.ok(!focusBlock.includes('is-curtain'), 'overlay-center focus clip must NEVER carry opaque is-curtain');
    assert.ok(css.includes('#layer-stage-dim') && css.includes('z-index: 31;'));
    assert.ok(css.includes('#layer-broll-focus') && css.includes('z-index: 32;'));
    assert.ok(stageJs.includes('setupStageDim('));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Batch 25-3: setupStageDim & setupARollScrim runtime deterministically dim full-screen A-roll, elevate PiP avatar, suppress side scrim, and support backward scrubbing', () => {
  const rootEl = createFakeEl('root');
  rootEl.setAttribute('data-kf-polarity', 'dark');
  const dimEl = createFakeEl('layer-stage-dim');
  const arollLayer = createFakeEl('layer-aroll');
  const scrimEl = createFakeEl('aroll-scrim');

  const kfTimelineSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'packages/runtime/kf-timeline.js'), 'utf8');
  const stageRuntimeSrc = emitStageRuntimeScript();

  const ctx: Record<string, any> = {
    window: {},
    document: {
      getElementById(id: string) {
        if (id === 'root') return rootEl;
        if (id === 'layer-stage-dim') return dimEl;
        if (id === 'layer-aroll') return arollLayer;
        if (id === 'aroll-scrim') return scrimEl;
        return null;
      },
    },
    rootEl,
    isLightThemeId: (id: string) => id === 'light' || id === 'warm-cream',
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(kfTimelineSrc, ctx);
  vm.runInContext(stageRuntimeSrc, ctx);

  const tl = ctx.KFTimeline.timeline({ paused: true });
  const segments = [
    { segmentId: 'seg-01', startSec: 0, endSec: 6, layout: 'full-center', scrim: 'left', scrimStrength: 'strong' },
    { segmentId: 'seg-02', startSec: 6, endSec: 12, layout: 'pip-canvas' },
  ];
  const clips = [
    {
      id: 'seg-01-seq2-error-retype',
      segmentId: 'seg-01',
      startSec: 3.0,
      endSec: 6.0,
      effectiveStartSec: 3.0,
      effectiveEndSec: 6.0,
      slotPlacement: 'overlay-center',
      stageDim: { opacity: 0.72, blurPx: 10, fadeInSec: 0.3, fadeOutSec: 0.3, keepAvatarBright: true },
    },
    {
      id: 'seg-02-clean-heading',
      segmentId: 'seg-02',
      startSec: 7.0,
      endSec: 11.0,
      effectiveStartSec: 7.0,
      effectiveEndSec: 11.0,
      slotPlacement: 'overlay-center',
      stageDim: { opacity: 0.65, blurPx: 8, fadeInSec: 0.3, fadeOutSec: 0.3, keepAvatarBright: true },
    },
  ];

  ctx.setupARollScrim(tl, 12, segments, clips);
  ctx.setupStageDim(tl, 12, segments, clips);
  tl.set({}, {}, 12);

  // 1. Before dim (t = 1.5s): no dim veil, side scrim active, arollLayer default z-index
  tl.seek(1.5, false);
  assert.equal(dimEl.style.opacity, '0');
  assert.equal(dimEl.style.backdropFilter, 'none');
  assert.equal(arollLayer.style.zIndex, '');
  assert.ok(Number(scrimEl.style.opacity) > 0.95, `side scrim should be active before dim, got ${scrimEl.style.opacity}`);

  // 2. Peak dim during full-center (t = 4.5s): full veil active, A-roll stays BELOW veil (zIndex ''), side scrim suppressed
  tl.seek(4.5, false);
  assert.equal(dimEl.style.opacity, '1');
  assert.equal(dimEl.style.background, 'rgba(5, 6, 8, 0.720)');
  assert.equal(dimEl.style.backdropFilter, 'blur(10.00px)');
  assert.equal(arollLayer.style.zIndex, '', 'full-center A-roll must remain below z:31 dim veil');
  assert.equal(Number(scrimEl.style.opacity), 0, 'directional side scrim must yield during uniform full-stage dim');

  // 3. Peak dim during pip-canvas (t = 9.0s): full veil active, PiP avatar (#layer-aroll) elevated to z:33 ABOVE veil & focus
  tl.seek(9.0, false);
  assert.equal(dimEl.style.opacity, '1');
  assert.equal(dimEl.style.background, 'rgba(5, 6, 8, 0.650)');
  assert.equal(dimEl.style.backdropFilter, 'blur(8.00px)');
  assert.equal(arollLayer.style.zIndex, '33', 'PiP avatar layer must elevate to z:33 above #layer-stage-dim (z:31) and #layer-broll-focus (z:32)');

  // 4. After dim ends (t = 11.5s) and reverse scrub back to t = 1.5s: 100% deterministic restore
  tl.seek(11.5, false);
  assert.equal(dimEl.style.opacity, '0');
  assert.equal(arollLayer.style.zIndex, '');

  tl.seek(1.5, false);
  assert.equal(dimEl.style.opacity, '0');
  assert.equal(arollLayer.style.zIndex, '');
  assert.ok(Number(scrimEl.style.opacity) > 0.95);

  // 5. Light polarity defaults blurPx to 0 (optical rule: zero gray haze when blurPx omitted)
  const lightTl = ctx.KFTimeline.timeline({ paused: true });
  rootEl.setAttribute('data-kf-polarity', 'light');
  ctx.setupStageDim(lightTl, 12, segments, [{ ...clips[0]!, stageDim: true }]);
  lightTl.set({}, {}, 12);
  lightTl.seek(4.5, false);
  assert.equal(dimEl.style.backdropFilter, 'none', 'light theme default stageDim must keep blur=0');
});

test('Batch 25-4: Catalog inspector aliases resolve tightFrame and stageDim cleanly', () => {
  const tight = inspectCatalogItem(STUDIO_ROOT, 'tightFrame');
  assert.equal(tight.found, true);
  assert.equal(tight.entry?.id, 'media-stage');

  const dim = inspectCatalogItem(STUDIO_ROOT, 'stageDim');
  assert.equal(dim.found, true);
  assert.equal(dim.entry?.id, 'demote-backdrop');
});
