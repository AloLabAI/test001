import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  cleanProjectCache,
  compileTimelineToHyperFrames,
  copyFileFast,
  resolveProjectDir,
  resolveProjectsDir,
} from '../packages/compiler/src/index.ts';
import { TimelineSchema } from '../packages/schema/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

test('copyFileFast performs independent copy (CoW-safe) and handles overwrite & same-path no-op', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-copy-test-'));
  try {
    const src = path.join(tmpDir, 'source.bin');
    const dst = path.join(tmpDir, 'cloned.bin');
    const original = Buffer.from('hello-apfs-cow-clone-payload-0123456789');
    fs.writeFileSync(src, original);

    copyFileFast(src, dst);
    assert.deepEqual(fs.readFileSync(dst), original);

    // Mutating dst must never mutate src (verifies independent CoW copy, not hardlink)
    fs.writeFileSync(dst, Buffer.from('mutated-destination-payload'));
    assert.deepEqual(fs.readFileSync(src), original);

    // Overwriting an existing dst should refresh its contents cleanly
    copyFileFast(src, dst);
    assert.deepEqual(fs.readFileSync(dst), original);

    // Copying onto itself is a safe no-op
    copyFileFast(src, src);
    assert.deepEqual(fs.readFileSync(src), original);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveProjectsDir & resolveProjectDir respect STUDIO_PROJECTS_DIR override', () => {
  assert.equal(resolveProjectsDir(STUDIO_ROOT, {}), path.join(STUDIO_ROOT, 'projects'));
  assert.equal(resolveProjectsDir(STUDIO_ROOT, { STUDIO_PROJECTS_DIR: '   ' }), path.join(STUDIO_ROOT, 'projects'));

  const customRoot = path.join(os.tmpdir(), 'external-video-library');
  assert.equal(
    resolveProjectsDir(STUDIO_ROOT, { STUDIO_PROJECTS_DIR: customRoot }),
    path.resolve(customRoot),
  );
  assert.equal(
    resolveProjectDir(STUDIO_ROOT, 'ep01-demo', { STUDIO_PROJECTS_DIR: customRoot }),
    path.join(path.resolve(customRoot), 'ep01-demo'),
  );
});

test('clean removes only dist-hf/ and snapshots/, preserves project files/output, and honors STUDIO_PROJECTS_DIR', () => {
  const externalProjectsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-ext-projects-'));
  try {
    const seedProject = (projectId: string) => {
      const pDir = path.join(externalProjectsDir, projectId);
      fs.mkdirSync(path.join(pDir, 'dist-hf', 'assets'), { recursive: true });
      fs.mkdirSync(path.join(pDir, 'snapshots'), { recursive: true });
      fs.mkdirSync(path.join(pDir, 'assets'), { recursive: true });
      fs.mkdirSync(path.join(pDir, 'output'), { recursive: true });
      fs.mkdirSync(path.join(pDir, 'custom-components'), { recursive: true });

      // Regenerable cache files (should be deleted)
      fs.writeFileSync(path.join(pDir, 'dist-hf', 'index.html'), '<html></html>', 'utf8');
      fs.writeFileSync(path.join(pDir, 'dist-hf', 'assets', 'a-roll.mp4'), Buffer.alloc(512 * 1024, 1));
      fs.writeFileSync(path.join(pDir, 'snapshots', 'frame-1.png'), Buffer.alloc(256 * 1024, 2));

      // Protected files & directories (must NEVER be deleted)
      fs.writeFileSync(path.join(pDir, 'assets', 'a-roll.mp4'), Buffer.from('source-video'));
      fs.writeFileSync(path.join(pDir, 'assets', 'subtitles.srt'), '1\n00:00:00,000 --> 00:00:02,000\n你好\n', 'utf8');
      fs.writeFileSync(path.join(pDir, 'output', `${projectId}.mp4`), Buffer.from('rendered-final-mp4'));
      fs.writeFileSync(
        path.join(pDir, 'custom-components', 'safe-badge.css'),
        '.kf-safe-badge { color: var(--kf-color-text); font-family: var(--kf-font-sans); }\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(pDir, 'custom-components', 'safe-badge.js'),
        'KF.define("safe-badge", { doc: "test", mount: function () {} });\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(pDir, 'project.json'),
        JSON.stringify(
          {
            projectId,
            title: '外置目录测试项目',
            aspectRatio: '16:9',
            fps: 30,
            themeId: 'light',
            motionEngine: 'mit',
            aRollPath: 'assets/a-roll.mp4',
            srtPath: 'assets/subtitles.srt',
            durationSec: 10,
            sourceWidth: 1920,
            sourceHeight: 1080,
          },
          null,
          2,
        ),
        'utf8',
      );
      fs.writeFileSync(path.join(pDir, 'storyboard.json'), '{"stub":true}\n', 'utf8');
      fs.writeFileSync(path.join(pDir, 'storyboard.md'), '# Storyboard\n', 'utf8');
      fs.writeFileSync(path.join(pDir, 'timeline.json'), '{"stub":true}\n', 'utf8');
      return pDir;
    };

    const ep1Dir = seedProject('ep01-ext');
    const ep2Dir = seedProject('ep02-ext');
    const env = { ...process.env, STUDIO_PROJECTS_DIR: externalProjectsDir };

    // 1. Single-project clean via CLI with STUDIO_PROJECTS_DIR
    const singleOut = execFileSync(
      process.execPath,
      ['--import', 'tsx', path.join(STUDIO_ROOT, 'cli', 'studio.mjs'), 'clean', 'ep01-ext'],
      { cwd: STUDIO_ROOT, env, encoding: 'utf8' },
    );
    assert.match(singleOut, /0\.75 MB/);
    assert.equal(fs.existsSync(path.join(ep1Dir, 'dist-hf')), false);
    assert.equal(fs.existsSync(path.join(ep1Dir, 'snapshots')), false);

    // Verify all protected assets, output, custom-components, and project drafts remain intact
    for (const kept of [
      'assets/a-roll.mp4',
      'assets/subtitles.srt',
      'output/ep01-ext.mp4',
      'custom-components/safe-badge.css',
      'custom-components/safe-badge.js',
      'project.json',
      'storyboard.json',
      'storyboard.md',
      'timeline.json',
    ]) {
      assert.equal(fs.existsSync(path.join(ep1Dir, kept)), true, `不应删除受保护文件: ${kept}`);
    }

    // ep02 should still have its cache before --all
    assert.equal(fs.existsSync(path.join(ep2Dir, 'dist-hf')), true);

    // 2. clean --all via CLI with STUDIO_PROJECTS_DIR
    const allOut = execFileSync(
      process.execPath,
      ['--import', 'tsx', path.join(STUDIO_ROOT, 'cli', 'studio.mjs'), 'clean', '--all'],
      { cwd: STUDIO_ROOT, env, encoding: 'utf8' },
    );
    assert.match(allOut, /ep02-ext/);
    assert.match(allOut, /0\.75 MB/);
    assert.equal(fs.existsSync(path.join(ep2Dir, 'dist-hf')), false);
    assert.equal(fs.existsSync(path.join(ep2Dir, 'snapshots')), false);
    assert.equal(fs.existsSync(path.join(ep2Dir, 'output', 'ep02-ext.mp4')), true);
    assert.equal(fs.existsSync(path.join(ep2Dir, 'storyboard.json')), true);

    // 3. Re-running cleanProjectCache on an already clean project frees 0 bytes safely
    const secondRun = cleanProjectCache(ep1Dir);
    assert.deepEqual(secondRun.removedDirs, []);
    assert.equal(secondRun.freedBytes, 0);

    // 4. validate_project.mjs honors STUDIO_PROJECTS_DIR
    // Remove stub JSONs that aren't valid full schemas so validate checks project.json + custom-components
    fs.rmSync(path.join(ep1Dir, 'storyboard.json'));
    fs.rmSync(path.join(ep1Dir, 'timeline.json'));
    const validateOut = execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        path.join(STUDIO_ROOT, '.agents', 'skills', 'talking-head-editor', 'scripts', 'validate_project.mjs'),
        '--project',
        'ep01-ext',
      ],
      { cwd: STUDIO_ROOT, env, encoding: 'utf8' },
    );
    assert.match(validateOut, /全部校验通过/);
  } finally {
    fs.rmSync(externalProjectsDir, { recursive: true, force: true });
  }
});

test('compileTimelineToHyperFrames skips unreferenced heavy media, .srt files, and empty dirs in assets/', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-asset-filter-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets', 'pages', 'empty-dir'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'aroll');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'source-raw.mp4'), 'unused-raw-backup');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'unused-bgm.wav'), 'unused-audio');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'subtitles.srt'), '1\n00:00:00,000 --> 00:00:01,000\nhi\n');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'broll-clip.mp4'), 'referenced-broll-video');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'shot.png'), 'png-bytes');

    const timeline = TimelineSchema.parse({
      version: '1.0',
      projectId: 'asset-filter-test',
      title: 'Asset Filter Test',
      aspectRatio: '16:9',
      width: 1920,
      height: 1080,
      fps: 30,
      durationSec: 4,
      themeId: 'light',
      motionEngine: 'mit',
      aRoll: {
        src: 'assets/a-roll.mp4',
        segments: [
          {
            segmentId: 'seg-01',
            startSec: 0,
            endSec: 4,
            layout: 'split-primary',
            cameraMove: 'static',
            transitionIn: 'hard-cut',
          },
        ],
      },
      bRollTrack: [
        {
          id: 'clip-01',
          segmentId: 'seg-01',
          mode: 'media-frame',
          componentId: 'media-frame',
          variant: 'default',
          startSec: 0,
          endSec: 4,
          animateDurSec: 3.5,
          slotPlacement: 'primary',
          props: {
            mediaSrc: 'assets/broll-clip.mp4',
            mediaType: 'video',
          },
        },
      ],
      subtitleTrack: [],
    });

    const res = compileTimelineToHyperFrames({
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      timeline,
    });

    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'a-roll.mp4')), true);
    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'broll-clip.mp4')), true);
    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'shot.png')), true);
    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'source-raw.mp4')), false);
    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'unused-bgm.wav')), false);
    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'subtitles.srt')), false);
    assert.equal(fs.existsSync(path.join(res.outDir, 'assets', 'pages', 'empty-dir')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
