import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
  type ProjectConfig,
  type TranscriptFile,
} from '@studio/schema';
import {
  buildProjectComponentCandidates,
  buildVideoSpriteProxy,
  cleanProjectCache,
  emitPrimitivesJs,
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  detectMacroStructures,
  lintStoryboard,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function makeMockProject(overrides?: Partial<ProjectConfig>): ProjectConfig {
  return ProjectConfigSchema.parse({
    projectId: 'batch12-world',
    title: 'Batch 12 Continuous World & Sprite Proxy',
    aspectRatio: '16:9',
    fps: 30,
    themeId: 'studio-obsidian',
    subtitleStyle: 'cinema-clean',
    motionEngine: 'mit',
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec: 18,
    sourceWidth: 1920,
    sourceHeight: 1080,
    speakerFocus: { x: 0.5, y: 0.36 },
    ...overrides,
  });
}

function makeMockTranscript(): TranscriptFile {
  return TranscriptFileSchema.parse({
    projectId: 'batch12-world',
    sourceSrt: 'assets/subtitles.srt',
    durationSec: 18,
    cues: [
      { index: 1, startSec: 0, endSec: 3.2, text: '这条动效视频，我只输入了一句提示词' },
      { index: 2, startSec: 3.2, endSec: 8.2, text: '包括科普拆解、时间线图谱、产品演示都能搞定' },
      { index: 3, startSec: 8.2, endSec: 12.2, text: '把参考图丢给 AI，一句话生成' },
      { index: 4, startSec: 12.2, endSec: 15.8, text: '不满意还能直接改字、局部换图，同屏多视窗同步验证' },
      { index: 5, startSec: 15.8, endSec: 18.0, text: '进入正片' },
    ],
  });
}

test('world-backdrop, demote-backdrop, absorb, expand-from, and liveBento compile cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b12-compile-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'mock-mp4');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'tile-a.mp4'), 'mock-tile-a');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'tile-b.mp4'), 'mock-tile-b');

    const project = makeMockProject();
    const transcript = makeMockTranscript();
    const sb = StoryboardSchema.parse({
      version: '1.0',
      projectId: project.projectId,
      title: project.title,
      aspectRatio: '16:9',
      themeId: 'studio-obsidian',
      subtitleStyle: 'cinema-clean',
      durationSec: 18,
      approvedByUser: true,
      directorNotes: ['验证 world-backdrop + demote-backdrop + sharedTransition 多模式'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 3.2,
          transcriptExcerpt: '这条动效视频，我只输入了一句提示词',
          visualSubject: '成片暴击并吸入',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '强开场钩子',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'media-stage',
            slotPlacement: 'fullscreen',
            durSec: 3.0,
            sharedTransition: {
              mode: 'absorb',
              targetRect: { x: 45, y: 45, w: 10, h: 10 },
              durSec: 0.45,
              borderRadiusPx: 24,
              tiltDeg: 6,
            },
            props: { media: { src: 'assets/tile-a.mp4', kind: 'video' } },
            motionRationale: '成片缩入发射区',
          },
        },
        {
          id: 'seg-02',
          startSec: 3.2,
          endSec: 8.2,
          transcriptExcerpt: '包括科普拆解、时间线图谱、产品演示都能搞定',
          visualSubject: '3D 弧面视频墙降级背景',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '持久世界背景层',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'media-live-bento',
            variant: 'hero-left',
            slotPlacement: 'world-backdrop',
            sharedTransition: {
              mode: 'demote-backdrop',
              scale: 0.94,
              dimOpacity: 0.45,
              blurPx: 8,
              keepVisibleUntilSec: 18.0,
            },
            props: {
              items: [
                { src: 'assets/tile-a.mp4', label: '科普' },
                { src: 'assets/tile-b.mp4', label: '图谱' },
              ],
            },
            motionRationale: '多视窗活体案例墙随后降级退居背景',
          },
        },
        {
          id: 'seg-03',
          startSec: 8.2,
          endSec: 12.2,
          transcriptExcerpt: '把参考图丢给 AI，一句话生成',
          visualSubject: 'expand-from 容器展开',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '前景展开主槽',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'clean-heading',
            variant: 'hero',
            sharedTransition: {
              mode: 'expand-from',
              originRect: { x: 25, y: 35, w: 50, h: 25 },
              targetRect: { x: 0, y: 0, w: 100, h: 100 },
              durSec: 0.42,
            },
            props: { title: '一句话生成' },
            motionRationale: '从提示框原地展开',
          },
        },
        {
          id: 'seg-04',
          startSec: 12.2,
          endSec: 18.0,
          transcriptExcerpt: '同屏多视窗同步验证',
          visualSubject: '1+2 liveBento',
          speakerLayout: 'cutaway-full-broll',
          layoutRationale: '背景保持活体流动',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'media-live-bento',
            variant: 'hero-left',
            props: {
              items: [
                { src: 'assets/tile-a.mp4', label: 'A' },
                { src: 'assets/tile-b.mp4', label: 'B' },
                { src: 'assets/tile-a.mp4', label: 'C' },
              ],
            },
            motionRationale: '1+2 活体多视窗',
          },
        },
      ],
    });

    const lint = lintStoryboard(sb, { project, projectDir: tmpDir, transcript });
    assert.equal(lint.pass, true, `Lint should pass: ${JSON.stringify(lint.errors)}`);

    const timeline = compileStoryboardToTimeline({ project, storyboard: sb, transcript, projectDir: tmpDir });
    const wallClip = timeline.bRollTrack.find((c) => c.segmentId === 'seg-02');
    assert.ok(wallClip, 'world-backdrop clip must exist');
    assert.equal(wallClip.slotPlacement, 'world-backdrop');
    assert.equal(wallClip.sharedTransition?.mode, 'demote-backdrop');
    assert.equal(wallClip.sharedTransition?.keepVisibleUntilSec, 18.0);

    const compiled = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
    });
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(compiled.outDir, 'styles.css'), 'utf8');
    const stageJs = fs.readFileSync(path.join(compiled.outDir, 'stage.js'), 'utf8');

    assert.match(html, /id="layer-world-backdrop"/);
    assert.match(html, /id="a-roll-proxy-canvas"/);
    assert.match(html, /runtime\/kf-sprite-player\.js/);
    assert.match(html, /"id":"conform"/);
    assert.match(css, /#layer-world-backdrop[\s\S]*?z-index:\s*5;/);
    assert.match(stageJs, /window\.__STUDIO_PROXIES__/);
    assert.match(stageJs, /mode === 'expand-from'/);
    assert.match(stageJs, /mode === 'absorb'/);
    assert.match(stageJs, /mode === 'demote-backdrop'/);
    assert.equal(fs.existsSync(path.join(compiled.outDir, 'runtime', 'kf-sprite-player.js')), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('clean-break schema rejects removed mode:primitive and mode:continue', () => {
  const baseSeg = {
    id: 'seg-01',
    startSec: 0,
    endSec: 5,
    transcriptExcerpt: '测试废弃模式拦截',
    visualSubject: '测试',
    speakerLayout: 'full-center',
    layoutRationale: '测试',
    cameraMove: 'static',
    transitionIn: 'hard-cut',
  };
  assert.throws(() =>
    StoryboardSchema.parse({
      version: '1.0',
      projectId: 'err-prim',
      title: 'Removed primitive',
      aspectRatio: '16:9',
      durationSec: 5,
      approvedByUser: false,
      directorNotes: ['test'],
      segments: [{ ...baseSeg, bRoll: { mode: 'primitive', componentId: 'kinetic-typo', motionRationale: 'deprecated' } }],
    }),
  );
  assert.throws(() =>
    StoryboardSchema.parse({
      version: '1.0',
      projectId: 'err-cont',
      title: 'Removed continue',
      aspectRatio: '16:9',
      durationSec: 5,
      approvedByUser: false,
      directorNotes: ['test'],
      segments: [{ ...baseSeg, bRoll: { mode: 'continue', motionRationale: 'deprecated' } }],
    }),
  );
});

test('video sprite proxy pipeline builds chunked sheets, caches warmly, skips stubs, and cleans .proxy-cache', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-b12-proxy-'));
  try {
    const assetsDir = path.join(tmpDir, 'assets');
    const distDir = path.join(tmpDir, 'dist-hf');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.mkdirSync(distDir, { recursive: true });

    // Stub < 2KB must gracefully skip
    const stubPath = path.join(assetsDir, 'stub.mp4');
    fs.writeFileSync(stubPath, 'tiny-mock-mp4');
    assert.equal(
      buildVideoSpriteProxy({
        projectDir: tmpDir,
        distDir,
        sourceAbsPath: stubPath,
        sourceRel: 'assets/stub.mp4',
        role: 'broll',
      }),
      null,
    );

    // Real short video generated with ffmpeg
    const realPath = path.join(assetsDir, 'real.mp4');
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'color=c=0x1d4ed8:s=320x180:r=24:d=2',
      '-vf', 'drawbox=x=40:y=40:w=120:h=80:color=0xfbbf24:t=fill',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      realPath,
    ]);

    const first = buildVideoSpriteProxy({
      projectDir: tmpDir,
      distDir,
      sourceAbsPath: realPath,
      sourceRel: 'assets/real.mp4',
      role: 'wall-tile',
      aspectRatio: '16:9',
      fpsOverride: 8,
    });
    assert.ok(first, 'should generate sprite manifest for real video');
    assert.equal(first.tileW, 320);
    assert.equal(first.tileH, 180);
    assert.ok(first.sheets.length >= 1);
    assert.equal(fs.existsSync(path.join(distDir, first.sheets[0]!)), true);

    // Second call should reuse warm cache
    const second = buildVideoSpriteProxy({
      projectDir: tmpDir,
      distDir,
      sourceAbsPath: realPath,
      sourceRel: 'assets/real.mp4',
      role: 'wall-tile',
      aspectRatio: '16:9',
      fpsOverride: 8,
    });
    assert.ok(second);
    assert.equal(second.cacheKey, first.cacheKey);

    // cleanProjectCache should remove .proxy-cache too
    assert.equal(fs.existsSync(path.join(tmpDir, '.proxy-cache')), true);
    const cleaned = cleanProjectCache(tmpDir);
    assert.equal(cleaned.removedDirs.includes('.proxy-cache'), true);
    assert.equal(fs.existsSync(path.join(tmpDir, '.proxy-cache')), false);
    assert.equal(fs.existsSync(realPath), true, 'source video must never be deleted');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('macro structure routing lock detects continuous-world-hook, multi-case-wall, prompt-to-result, and multi-view-bento', () => {
  const candidates = buildProjectComponentCandidates({ transcript: makeMockTranscript() });
  const hints = detectMacroStructures(candidates);
  const kinds = new Set(hints.map((h) => h.kind));
  assert.equal(kinds.has('continuous-world-hook'), true, 'should detect continuous-world-hook');
  assert.equal(kinds.has('multi-case-wall'), true, 'should detect multi-case-wall');
  assert.equal(kinds.has('prompt-to-result'), true, 'should detect prompt-to-result');
  assert.equal(kinds.has('multi-view-bento'), true, 'should detect multi-view-bento');
});

test('v1.6 primitives & KFSpritePlayer run deterministically and support backward seek', () => {
  function makeMockEl(tag: string) {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    const children: any[] = [];
    const el: any = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      style: {},
      textContent: '',
      children,
      className: '',
      width: 0,
      height: 0,
      classList: {
        add: (...names: string[]) => names.forEach((n) => classes.add(n)),
        remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
        toggle: (name: string, force?: boolean) => {
          const on = force === undefined ? !classes.has(name) : Boolean(force);
          if (on) classes.add(name);
          else classes.delete(name);
          return on;
        },
        contains: (name: string) => classes.has(name),
      },
      setAttribute: (k: string, v: string) => attrs.set(k, String(v)),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      appendChild: (c: any) => {
        children.push(c);
        return c;
      },
      insertBefore: (c: any) => {
        children.unshift(c);
        return c;
      },
      querySelector: () => null,
      getContext: () => ({ drawImage: () => {} }),
    };
    return el;
  }

  const sandbox: any = {
    window: null,
    navigator: { webdriver: false },
    document: {
      body: makeMockEl('body'),
      createElement: (tag: string) => makeMockEl(tag),
      createElementNS: (_ns: string, tag: string) => makeMockEl(tag),
      createTextNode: (t: string) => ({ nodeType: 3, textContent: t }),
      getElementById: () => null,
    },
    Image: class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      decoding = '';
      set src(_v: string) {
        if (this.onload) this.onload();
      }
    },
    Math,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    isFinite,
    console,
  };
  sandbox.window = sandbox;
  sandbox.__STUDIO_PROXIES__ = {
    'assets/wall-01.mp4': {
      sourceRel: 'assets/wall-01.mp4',
      cacheKey: 'abc',
      fps: 12,
      durationSec: 4,
      totalFrames: 48,
      tileW: 320,
      tileH: 180,
      cols: 8,
      rows: 8,
      framesPerSheet: 64,
      sheets: ['proxies/abc/sheet-001.jpg'],
      role: 'wall-tile',
    },
  };

  vm.createContext(sandbox);
  for (const file of ['kf-timeline.js', 'kf-sprite-player.js']) {
    const code = fs.readFileSync(path.join(STUDIO_ROOT, 'packages', 'runtime', file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }
  vm.runInContext(emitPrimitivesJs(), sandbox, { filename: 'kf-primitives.js' });

  const SP = sandbox.KFSpritePlayer;
  assert.equal(SP.getMediaMode(), 'sprite-preview');
  const surf = SP.createMediaSurface({ src: 'assets/wall-01.mp4', mediaType: 'video', isHeroOnly: true });
  assert.equal(surf.getActiveKind(), 'sprite', 'preview mode must use sprite canvas without creating <video>');
  assert.equal(surf.getVideoEl(), null);

  // Switch to headless smart-conform: unfocused wall tile stays sprite, hero switches to video
  sandbox.navigator.webdriver = true;
  assert.equal(SP.getMediaMode(), 'smart-conform');
  const wallSurf = SP.createMediaSurface({ src: 'assets/wall-01.mp4', mediaType: 'video', isHeroOnly: true });
  assert.equal(wallSurf.getActiveKind(), 'sprite');
  wallSurf.setHeroActive(true);
  assert.equal(wallSurf.getActiveKind(), 'video');
  wallSurf.setHeroActive(false);
  assert.equal(wallSurf.getActiveKind(), 'sprite');

  const P = sandbox.KFPrimitives;
  // Test 6DoF bindSceneCues
  const cues = P.bindSceneCues({
    at: 0,
    dur: 10,
    transitionDur: 1,
    sceneCues: [
      { atSec: 0, segmentId: 's1', camera: { x: 50, y: 50, z: 0, pitch: 0, blurPx: 0 } },
      { atSec: 4, segmentId: 's2', camera: { x: 50, y: 50, z: -240, pitch: 12, blurPx: 10, mode: 'backdrop' } },
    ],
  });
  const atEnd = cues.evaluateAt(6);
  const atStartAgain = cues.evaluateAt(0.5);
  assert.equal(atEnd.camera.z, -240);
  assert.equal(atEnd.camera.blurPx, 10);
  assert.equal(atStartAgain.camera.z, 0);

  // Test createSpatialStage3D backward-seek determinism
  const s3d = P.createSpatialStage3D({
    layout: 'cylindrical-arc',
    columns: 3,
    items: [
      { id: 't1', src: 'assets/wall-01.mp4', title: 'One' },
      { id: 't2', title: 'Two' },
      { id: 't3', title: 'Three' },
    ],
    keyframes: [
      { at: 0, x: 0, y: 0, z: -100, scale: 0.9, pitch: 10 },
      { at: 2, targetTile: 't1', z: 80, scale: 1.4, pitch: 4 },
    ],
  });
  s3d.update(0.5);
  const tfFirst = s3d.worldEl.style.transform;
  s3d.update(2.2);
  assert.notEqual(s3d.worldEl.style.transform, tfFirst);
  s3d.update(0.5);
  assert.equal(s3d.worldEl.style.transform, tfFirst, 'spatialStage3D must be backward-seek exact');

  // Test FlyerBridge, PromptComposer, WorkspaceShell instantiate and update cleanly
  const fb = P.createFlyerBridge({
    flyers: [{ tag: 'A', from: { x: 10, y: 10, w: 10, h: 10 }, to: { x: 50, y: 50, w: 5, h: 5 }, at: 0, dur: 0.5 }],
  });
  fb.update(0.25);
  assert.ok(Number(fb.entries[0].el.style.opacity) > 0.5);

  const pc = P.createPromptComposer({ promptText: '你好世界', typeStartAt: 0.1, typeDur: 0.5, chargeAt: 0.5, submitAt: 0.8 });
  pc.update(0.9);
  assert.equal(pc.cardEl.classList.contains('is-charged'), true);

  const ws = P.createWorkspaceShell({
    dur: 2,
    inspectorFields: [{ label: '标题', value: '旧词', editAt: 0.5, editDur: 0.5, editTo: '新词' }],
    leftLogs: [{ at: 0.1, title: 'Step 1', text: 'ok' }],
  });
  ws.update(1.5);
  assert.equal(ws.playheadEl.style.left, '65.00%');
});
