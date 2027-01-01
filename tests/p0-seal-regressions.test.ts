import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import {
  auditProjectSfx,
  buildFastBlurFilterChain,
  decodeFfmpegMonoFloat32,
  decodeFfmpegStereoFloat32,
  sortSnapshotFrameFiles,
  writeWav16Stereo,
} from '@studio/compiler';

const STUDIO_ROOT = process.cwd();

function createMinimalDomVm(opts: { headless?: boolean; videoReadyState?: number } = {}) {
  class FakeClassList {
    el: FakeEl;
    constructor(el: FakeEl) {
      this.el = el;
    }
    private tokens(): string[] {
      return this.el.className.split(/\s+/).filter(Boolean);
    }
    add(...names: string[]) {
      const set = new Set(this.tokens());
      for (const n of names) if (n) set.add(n);
      this.el.className = Array.from(set).join(' ');
    }
    remove(...names: string[]) {
      const set = new Set(this.tokens());
      for (const n of names) set.delete(n);
      this.el.className = Array.from(set).join(' ');
    }
    toggle(name: string, force?: boolean): boolean {
      const set = new Set(this.tokens());
      const next = force === undefined ? !set.has(name) : Boolean(force);
      if (next) set.add(name);
      else set.delete(name);
      this.el.className = Array.from(set).join(' ');
      return next;
    }
    contains(name: string): boolean {
      return this.tokens().includes(name);
    }
  }

  class FakeEl {
    nodeType = 1;
    tagName: string;
    id = '';
    className = '';
    hidden = false;
    textContent = '';
    src = '';
    alt = '';
    muted = false;
    loop = false;
    playsInline = false;
    preload = '';
    readyState: number;
    duration = 12;
    currentTime = 0;
    attrs: Record<string, string> = {};
    style: Record<string, any> = {
      setProperty(k: string, v: string) {
        this[k] = v;
      },
    };
    children: FakeEl[] = [];
    parentElement: FakeEl | null = null;
    classList: FakeClassList;

    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
      this.readyState = this.tagName === 'VIDEO' ? (opts.videoReadyState ?? 0) : 2;
      this.classList = new FakeClassList(this);
    }
    setAttribute(k: string, v: string) {
      this.attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
    }
    getAttribute(k: string): string | null {
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k]! : null;
    }
    removeAttribute(k: string) {
      delete this.attrs[k];
    }
    appendChild(child: FakeEl): FakeEl {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
    addEventListener() {}
    querySelectorAll(sel: string): FakeEl[] {
      const out: FakeEl[] = [];
      const walk = (node: FakeEl) => {
        for (const c of node.children) {
          if (sel === 'video' && c.tagName === 'VIDEO') out.push(c);
          else if (sel.startsWith('.') && c.classList.contains(sel.slice(1))) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel: string): FakeEl | null {
      return this.querySelectorAll(sel)[0] ?? null;
    }
  }

  const rootBody = new FakeEl('body');
  const findById = (node: FakeEl, id: string): FakeEl | null => {
    if (node.id === id) return node;
    for (const c of node.children) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  };

  const doc = {
    body: rootBody,
    documentElement: new FakeEl('html'),
    createElement: (tag: string) => new FakeEl(tag),
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
    getElementById: (id: string) => findById(rootBody, id),
    querySelector: (sel: string) => (sel.startsWith('#') ? findById(rootBody, sel.slice(1)) : rootBody.querySelector(sel)),
    querySelectorAll: (sel: string) => {
      if (sel.startsWith('#')) {
        const hit = findById(rootBody, sel.slice(1));
        return hit ? [hit] : [];
      }
      return rootBody.querySelectorAll(sel);
    },
  };

  const sandbox: any = {
    document: doc,
    navigator: { webdriver: Boolean(opts.headless), userAgent: opts.headless ? 'HeadlessChrome/130' : 'Mozilla/5.0' },
    location: { search: '' },
    URLSearchParams,
    Math,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    isFinite,
    parseFloat,
    parseInt,
    console,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  return { sandbox, doc, FakeEl };
}

test('P0-1: buildFastBlurFilterChain Ken Burns uses scale:eval=frame + static crop and runs cleanly on FFmpeg', () => {
  const filterKbDim = buildFastBlurFilterChain({
    inLabel: '0:v',
    outLabel: 'cam',
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 1.0,
    blurPx: 14,
    dimAlpha: 0.68,
    kenBurns: true,
  });
  assert.match(filterKbDim, /scale=w='max\(1280,.*clip\(t\//);
  assert.match(filterKbDim, /:eval=frame:flags=bilinear,crop=1280:720:\(iw-1280\)\/2:\(ih-720\)\/2/);
  assert.doesNotMatch(filterKbDim, /crop=w='[^']*t\//);

  const run = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=0.4:size=1280x720:rate=30',
      '-filter_complex',
      filterKbDim,
      '-map',
      '[cam]',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(run.status, 0, `FFmpeg Ken Burns filter failed: ${run.stderr}`);
});

test('P0-2: KF.mount propagates clipStart/clipDur/mediaStart/playbackRate/loop and headless opacity=1 to B-roll <video>', () => {
  const { sandbox, doc } = createMinimalDomVm({ headless: true, videoReadyState: 0 });
  const loadScript = (relPath: string) => {
    const abs = path.join(STUDIO_ROOT, relPath);
    vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: relPath });
  };
  loadScript('packages/runtime/kf-timeline.js');
  loadScript('packages/runtime/kf-sprite-player.js');
  loadScript('ui-lib/kf.js');
  loadScript('ui-lib/components/media-stage.js');

  const slot = doc.createElement('div');
  slot.id = 'slot-c1';
  doc.body.appendChild(slot);

  const tl = sandbox.KFTimeline.timeline({ paused: true });
  sandbox.KF['media-stage']({
    id: 'c1',
    mount: slot,
    tl,
    at: 18.5,
    dur: 2.2,
    clipDur: 7.4,
    ratio: '16:9',
    props: {
      media: {
        src: 'assets/demo-broll.mp4',
        startSec: 2.5,
        playbackRate: 1.5,
        loop: true,
      },
    },
  });

  const videos = slot.querySelectorAll('video');
  assert.equal(videos.length, 1);
  const vid = videos[0]!;
  assert.equal(vid.getAttribute('data-start'), '18.5');
  assert.equal(vid.getAttribute('data-duration'), '7.4');
  assert.equal(vid.getAttribute('data-media-start'), '2.5');
  assert.equal(vid.getAttribute('data-playback-rate'), '1.5');
  assert.equal(vid.getAttribute('loop'), '');
  assert.equal(vid.loop, true);
  // In headless mode, opacity must remain '1' even when readyState === 0 so HyperFrames injected frames stay visible
  assert.equal(vid.style.opacity, '1');
  // Stack must be cleanly unwound after KF.mount finishes
  assert.equal(sandbox.KFSpritePlayer.getActiveMountWindow(), null);
});

test('P0-2b: KF.mountMedia fallback without KFSpritePlayer still inherits clip window attributes', () => {
  const { sandbox, doc } = createMinimalDomVm({ headless: true, videoReadyState: 0 });
  const loadScript = (relPath: string) => {
    const abs = path.join(STUDIO_ROOT, relPath);
    vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: relPath });
  };
  loadScript('packages/runtime/kf-timeline.js');
  loadScript('ui-lib/kf.js');
  loadScript('ui-lib/components/media-stage.js');

  const slot = doc.createElement('div');
  slot.id = 'slot-c2';
  doc.body.appendChild(slot);

  const tl = sandbox.KFTimeline.timeline({ paused: true });
  sandbox.KF['media-stage']({
    id: 'c2',
    mount: slot,
    tl,
    at: 42.25,
    dur: 3.0,
    clipDur: 9.5,
    ratio: '16:9',
    props: {
      media: 'assets/clip.mp4',
      videoStartSec: 1.2,
      playbackRate: 0.75,
      loop: true,
    },
  });

  const videos = slot.querySelectorAll('video');
  assert.equal(videos.length, 1);
  const vid = videos[0]!;
  assert.equal(vid.getAttribute('data-start'), '42.25');
  assert.equal(vid.getAttribute('data-duration'), '9.5');
  assert.equal(vid.getAttribute('data-media-start'), '1.2');
  assert.equal(vid.getAttribute('data-playback-rate'), '0.75');
  assert.equal(vid.getAttribute('loop'), '');
});

test('P0-3: chunked temp-file PCM decoders decode mono/stereo without maxBuffer and auditSfxMix stays accurate', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-p0-pcm-'));
  try {
    const wavPath = path.join(tmpDir, 'stereo.wav');
    const sfxPath = path.join(tmpDir, 'sfx.wav');
    const sr = 48000;
    const n = sr; // 1.0s
    const left = new Float32Array(n);
    const right = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      left[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / sr);
      right[i] = 0.2 * Math.sin((2 * Math.PI * 880 * i) / sr);
    }
    writeWav16Stereo(wavPath, left, right, sr);
    writeWav16Stereo(sfxPath, left.subarray(0, sr / 4), right.subarray(0, sr / 4), sr);

    const decodedStereo = decodeFfmpegStereoFloat32([
      '-v',
      'error',
      '-i',
      wavPath,
      '-vn',
      '-ac',
      '2',
      '-ar',
      String(sr),
      '-f',
      'f32le',
    ]);
    assert.equal(decodedStereo.left.length, n);
    assert.equal(decodedStereo.right.length, n);
    const maxL = Math.max(...Array.from(decodedStereo.left.subarray(100, 1000)).map(Math.abs));
    const maxR = Math.max(...Array.from(decodedStereo.right.subarray(100, 1000)).map(Math.abs));
    assert.ok(maxL > 0.35 && maxL < 0.45, `Unexpected left amplitude ${maxL}`);
    assert.ok(maxR > 0.15 && maxR < 0.25, `Unexpected right amplitude ${maxR}`);

    const decodedMono = decodeFfmpegMonoFloat32([
      '-v',
      'error',
      '-i',
      wavPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-f',
      'f32le',
    ]);
    assert.equal(decodedMono.length, 16000);

    const audit = auditProjectSfx({
      voiceVideoOrAudioPath: wavPath,
      sfxLibDir: tmpDir,
      durationSec: 1.0,
      clips: [
        {
          id: 'sfx-1',
          kind: 'sfx',
          src: 'sfx.wav',
          startSec: 0.25,
          durationSec: 0.25,
          volume: 0.5,
          tier: 'main',
          cut: true,
        },
      ],
    });
    assert.equal(audit.totalClips, 1);
    assert.equal(audit.mainCount, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P0-4: sortSnapshotFrameFiles sorts >=100 HyperFrames snapshot PNGs numerically instead of lexicographically', () => {
  const names: string[] = [];
  for (let i = 0; i <= 125; i += 1) {
    names.push(`frame-${String(i).padStart(2, '0')}-at-${i * 4}s.png`);
  }
  const shuffled = [...names].reverse();
  shuffled.push('README.txt', 'frame-bad.jpg');

  const sorted = sortSnapshotFrameFiles(shuffled);
  assert.equal(sorted.length, 126);
  assert.equal(sorted[0], 'frame-00-at-0s.png');
  assert.equal(sorted[10], 'frame-10-at-40s.png');
  assert.equal(sorted[11], 'frame-11-at-44s.png');
  assert.equal(sorted[99], 'frame-99-at-396s.png');
  assert.equal(sorted[100], 'frame-100-at-400s.png');
  assert.equal(sorted[125], 'frame-125-at-500s.png');
});
