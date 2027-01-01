import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

import {
  ProjectConfigSchema,
  StageAnnotationCursorSchema,
  StoryboardSchema,
  TranscriptFileSchema,
} from '../packages/schema/src/index.ts';
import {
  compileStoryboardToTimeline,
  compileTimelineToHyperFrames,
  auditUiLibCatalogParity,
} from '../packages/compiler/src/index.ts';

const STUDIO_ROOT = process.cwd();

class MockStyle {
  private props = new Map<string, string>();
  [key: string]: unknown;
  setProperty(k: string, v: string) {
    this.props.set(k, String(v));
    (this as Record<string, unknown>)[k] = String(v);
  }
  getPropertyValue(k: string) {
    return this.props.get(k) ?? '';
  }
}

class MockElement {
  tagName: string;
  nodeType = 1;
  id = '';
  className = '';
  textContent = '';
  style: MockStyle & Record<string, unknown> = new MockStyle();
  attrs: Record<string, string> = {};
  children: MockElement[] = [];
  width = 0;
  height = 0;

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  appendChild(child: MockElement) {
    this.children.push(child);
    return child;
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
    if (k === 'id') this.id = String(v);
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k: string) {
    return k in this.attrs ? this.attrs[k] : null;
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
  }
  querySelectorAll(selector: string): MockElement[] {
    const out: MockElement[] = [];
    const cls = selector.startsWith('.') ? selector.slice(1) : null;
    const walk = (node: MockElement) => {
      for (const ch of node.children) {
        if (cls && ch.className.split(/\s+/).includes(cls)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  getContext(kind: string) {
    if (kind !== '2d') return null;
    return {
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
    };
  }
  toDataURL() {
    return 'data:image/png;base64,STUB_TILE';
  }
}

function createRuntimeSandbox(options?: { loadTimeline?: boolean; loadPrimitives?: boolean; loadKf?: boolean }) {
  const byId = new Map<string, MockElement>();
  const register = (id: string, el: MockElement) => {
    el.id = id;
    byId.set(id, el);
    return el;
  };
  const body = new MockElement('body');
  const document = {
    body,
    createElement: (tag: string) => new MockElement(tag),
    createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    createTextNode: (text: string) => {
      const n = new MockElement('#text');
      n.textContent = String(text);
      return n;
    },
    getElementById: (id: string) => byId.get(id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };

  const sandbox: Record<string, unknown> = {
    document,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    RegExp,
    JSON,
    Map,
    Set,
    Float32Array,
    Float64Array,
    Uint8Array,
    Uint8ClampedArray,
    Error,
    TypeError,
    RangeError,
    isFinite,
    isNaN,
    parseFloat,
    parseInt,
    console,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  const load = (relPath: string) => {
    const abs = path.join(STUDIO_ROOT, relPath);
    vm.runInContext(fs.readFileSync(abs, 'utf8'), ctx, { filename: relPath });
  };

  if (options?.loadTimeline !== false) {
    load('packages/runtime/kf-timeline.js');
  }
  if (options?.loadPrimitives) {
    load('packages/runtime/primitives/01-core.js');
    load('packages/runtime/primitives/01a-annotations.js');
  }
  if (options?.loadKf) {
    load('ui-lib/kf.js');
  }

  return { sandbox, ctx, load, register, byId };
}

test('Upgrade 1: 240Hz springTrack & lnLerp are stable, underdamped-capable, and backward-seek deterministic', () => {
  const { sandbox } = createRuntimeSandbox({ loadTimeline: true });
  const M = (sandbox.window as { KFTimeline: { motion: Record<string, (...args: unknown[]) => unknown> } }).KFTimeline.motion;

  assert.equal(typeof M.springTrack, 'function');
  assert.equal(typeof M.lnLerp, 'function');

  // Exact geometric midpoint in log zoom space
  assert.ok(Math.abs((M.lnLerp!(100, 400, 0.5) as number) - 200) < 1e-9);

  // 240Hz RK2 spring track with mid-flight target change and underdamped overshoot
  const track = M.springTrack!({
    durationSec: 2.5,
    stepHz: 240,
    stiffness: 180,
    damping: 14,
    initial: { x: 0, y: 0, z: 1.8 },
    targetAt: (t: number) => (t < 1.0 ? { x: 100, y: -50, z: 1.8 } : { x: 0, y: 0, z: 1.0, stiffness: 90, damping: 16 }),
  }) as { sample: (t: number) => { x: number; y: number; z: number; vx: number; value: number } };

  let peakX = 0;
  for (let t = 0; t <= 1.0; t += 0.01) {
    peakX = Math.max(peakX, track.sample(t).x);
  }
  assert.ok(peakX > 102, `expected crisp underdamped overshoot > 102, got ${peakX}`);

  const atMid = track.sample(0.62);
  const atEnd = track.sample(2.4);
  assert.ok(Math.abs(atEnd.x) < 2 && Math.abs(atEnd.z - 1.0) < 0.05, `expected settle near (0, 0, 1.0), got ${JSON.stringify(atEnd)}`);

  // Deterministic random-access / backward seek
  assert.deepEqual(track.sample(0.62), atMid);
});

test('Upgrade 2: MIT cursorRoute, dragSwing & upgraded createCursor (spline, grab, spring tag) work deterministically', () => {
  const { sandbox } = createRuntimeSandbox({ loadTimeline: true, loadPrimitives: true });
  const win = sandbox.window as {
    KFTimeline: { motion: Record<string, (...args: unknown[]) => unknown> };
    KFPrimitives: Record<string, (...args: unknown[]) => unknown>;
  };
  const M = win.KFTimeline.motion;
  const P = win.KFPrimitives;

  // 1. Natural cubic spline route across 4 waypoints
  const route = M.cursorRoute!({
    points: [
      { x: 10, y: 20 },
      { x: 40, y: 12 },
      { x: 70, y: 65 },
      { x: 85, y: 40 },
    ],
    start: 0.2,
    duration: 1.2,
    curve: 'strike',
    maxTiltDeg: 28,
  }) as { sample: (t: number) => { x: number; y: number; vx: number; tiltDeg: number }; totalLength: number };
  assert.ok(route.totalLength > 90);
  const rStart = route.sample(0.2);
  const rMid = route.sample(0.75);
  const rEnd = route.sample(1.4);
  assert.ok(Math.abs(rStart.x - 10) < 0.1 && Math.abs(rStart.y - 20) < 0.1);
  assert.ok(Math.abs(rEnd.x - 85) < 0.1 && Math.abs(rEnd.y - 40) < 0.1);
  assert.ok(Math.abs(rMid.tiltDeg) > 1, 'mid-route spline motion should compute adaptive tilt');

  // 2. 240Hz analytical dragSwing pendulum
  const drag = M.dragSwing!({
    from: { x: 100, y: 300 },
    to: { x: 700, y: 320 },
    at: 0.5,
    duration: 1.2,
    pin: { x: 0, y: -80 },
  }) as { sample: (t: number) => { x: number; tiltDeg: number; body: { angle: number; angleDeg: number }; released: boolean }; end: number };
  const dMid = drag.sample(1.0);
  const dEnd = drag.sample(drag.end + 0.05);
  assert.ok(Math.abs(dMid.body.angle) > 0.02, `expected pendulum swing angle during drag, got ${dMid.body.angle}`);
  assert.ok(Math.abs(dMid.tiltDeg) > 1, `expected wrist tilt during drag, got ${dMid.tiltDeg}`);
  assert.equal(dEnd.released, true);
  assert.equal(dEnd.body.angle, 0);

  // 3. Schema validates upgraded StageAnnotationCursorSchema fields
  const parsedCursor = StageAnnotationCursorSchema.parse({
    path: [
      { at: 0.2, x: 15, y: 20, shape: 'arrow' },
      { at: 1.0, x: 52, y: 40, shape: 'grab' },
      { at: 1.8, x: 80, y: 55, shape: 'pointer' },
    ],
    clicks: [1.8],
    motion: 'spline',
    curve: 'strike',
    maxTiltDeg: 26,
    tag: { text: '划重点', tone: 'accent' },
  });
  assert.equal(parsedCursor.motion, 'spline');
  assert.equal(parsedCursor.path[1]!.shape, 'grab');

  // 4. Upgraded createCursor mounts tagEl, lags via spring, and backward seeks deterministically
  const host = new MockElement('div');
  const cursor = P.createCursor!(host, parsedCursor) as {
    el: MockElement;
    tagEl: MockElement;
    update: (sec: number, inv?: number) => void;
  };
  assert.ok(cursor.tagEl, 'tag option should mount .kfp-cursor-tag');
  assert.equal(cursor.tagEl.textContent, '划重点');

  cursor.update(0.95);
  const midCursorLeft = cursor.el.style.left;
  const midTagLeft = cursor.tagEl.style.left;
  const midStyleSnap = JSON.stringify(cursor.el.style) + '|' + JSON.stringify(cursor.tagEl.style);
  assert.notEqual(midCursorLeft, midTagLeft, 'spring-lagged status tag should trail cursor position in motion');

  cursor.update(2.2);
  cursor.update(0.95);
  assert.equal(
    JSON.stringify(cursor.el.style) + '|' + JSON.stringify(cursor.tagEl.style),
    midStyleSnap,
    'upgraded createCursor must be bit-exact deterministic on backward seek',
  );
});

test('Upgrade 3: opticalLens compiles end-to-end (global + per-segment) and switches deterministically in film-texture runtime', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-optical-lens-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'assets', 'a-roll.mp4'), 'stub-mp4');

    const project = ProjectConfigSchema.parse({
      projectId: 'optical-e2e',
      title: 'Optical Lens E2E',
      aspectRatio: '16:9',
      fps: 30,
      themeId: 'matte-charcoal',
      motionEngine: 'mit',
      aRollPath: 'assets/a-roll.mp4',
      srtPath: 'assets/sub.srt',
      durationSec: 8,
      sourceWidth: 1920,
      sourceHeight: 1080,
      filmTexture: true,
      opticalLens: 'subtle-glass',
    });

    const transcript = TranscriptFileSchema.parse({
      projectId: 'optical-e2e',
      sourceSrt: 'assets/sub.srt',
      durationSec: 8,
      cues: [
        { index: 1, startSec: 0, endSec: 4, text: '第一段使用默认镜头光学质感。' },
        { index: 2, startSec: 4, endSec: 8, text: '第二段切换为拍屏微距子像素质感。' },
      ],
    });

    const storyboard = StoryboardSchema.parse({
      version: '1.0',
      projectId: 'optical-e2e',
      title: 'Optical Lens E2E',
      aspectRatio: '16:9',
      durationSec: 8,
      approvedByUser: true,
      directorNotes: ['验证 opticalLens 全局与分镜级覆盖'],
      segments: [
        {
          id: 'seg-01',
          startSec: 0,
          endSec: 4,
          visualSubject: '主讲人',
          speakerLayout: 'full-center',
          layoutRationale: '默认 subtle-glass',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: { mode: 'none', motionRationale: '呼吸镜' },
        },
        {
          id: 'seg-02',
          startSec: 4,
          endSec: 8,
          opticalLens: { preset: 'macro-screen', scanlines: 0.45 },
          visualSubject: '评论墙',
          speakerLayout: 'pip-corner',
          layoutRationale: '拍屏微距强化质感',
          cameraMove: 'static',
          transitionIn: 'hard-cut',
          bRoll: {
            mode: 'library',
            componentId: 'comment-storm',
            variant: 'drop-clear',
            motionRationale: '物理评论墙测试',
            props: {
              items: [
                { user: 'A', text: '测试评论一', likes: 12, highlight: true },
                { user: 'B', text: '测试评论二', likes: 8 },
                { user: 'C', text: '测试评论三', likes: 5 },
                { user: 'D', text: '测试评论四', likes: 9 },
                { user: 'E', text: '测试评论五', likes: 4 },
                { user: 'F', text: '测试评论六', likes: 7 },
              ],
            },
          },
        },
      ],
    });

    const timeline = compileStoryboardToTimeline({ project, storyboard, transcript, projectDir: tmpDir });
    assert.equal(timeline.opticalLens, 'subtle-glass');
    assert.deepEqual(timeline.aRoll.segments[1]!.opticalLens, { preset: 'macro-screen', scanlines: 0.45 });

    const compiled = compileTimelineToHyperFrames({
      timeline,
      studioRoot: STUDIO_ROOT,
      projectDir: tmpDir,
      buildProxies: false,
    });
    const html = fs.readFileSync(compiled.indexHtmlPath, 'utf8');
    const css = fs.readFileSync(path.join(compiled.outDir, 'styles.css'), 'utf8');
    assert.ok(html.includes('id="studio-optical"'));
    assert.ok(html.includes('ui-lib/components/comment-storm.js'));
    assert.ok(css.includes('.studio-optical'));

    // Runtime deterministic test for setupFilmTexture with per-segment opticalLens
    const { sandbox, load, register } = createRuntimeSandbox({ loadTimeline: true });
    const rootEl = register('root', new MockElement('div'));
    register('studio-grain', new MockElement('div'));
    const opticalEl = register('studio-optical', new MockElement('div'));
    const screenEl = register('studio-optical-screen', new MockElement('div'));

    load('packages/runtime/film-texture-runtime.js');
    const KFT = (sandbox.window as { KFTimeline: { timeline: (opts: unknown) => { seek: (t: number) => void } } }).KFTimeline;
    const tl = KFT.timeline({ paused: true });
    (sandbox as { setupFilmTexture: (...args: unknown[]) => void }).setupFilmTexture(
      tl,
      8,
      true,
      'subtle-glass',
      timeline.aRoll.segments,
    );

    tl.seek(1.0);
    assert.equal(opticalEl.getAttribute('data-optical-lens'), 'subtle-glass');
    assert.equal(screenEl.style.backgroundImage, '');

    tl.seek(5.5);
    assert.equal(opticalEl.getAttribute('data-optical-lens'), 'macro-screen');
    assert.ok(String(screenEl.style.backgroundImage).includes('data:image/png'));

    // Backward seek switches cleanly back to subtle-glass
    tl.seek(1.0);
    assert.equal(opticalEl.getAttribute('data-optical-lens'), 'subtle-glass');

    // Preview-lite bypasses grain & optical cleanly
    rootEl.setAttribute('data-preview-lite', 'true');
    (sandbox.window as { __STUDIO_ON_PREVIEW_LITE_TOGGLE__: () => void }).__STUDIO_ON_PREVIEW_LITE_TOGGLE__();
    assert.equal(opticalEl.getAttribute('data-optical-lens'), null);
    assert.equal(opticalEl.style.opacity, '0');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Upgrade 4: comment-storm component works offline & with KFTimeline, enforces single accent, runs 120Hz collision + gravity clear, and passes parity', () => {
  // Verify catalog parity across ui-lib/components, INDEX.md, preview.html, and registry
  const parity = auditUiLibCatalogParity(STUDIO_ROOT);
  assert.equal(parity.pass, true, `Catalog parity failed: ${JSON.stringify(parity)}`);

  // Test in BOTH standalone offline mode (no KFTimeline) and full studio runtime mode
  for (const loadTimeline of [false, true]) {
    const { sandbox, load } = createRuntimeSandbox({ loadTimeline, loadKf: true });
    load('ui-lib/components/comment-storm.js');

    const KF = (sandbox.window as { KF: Record<string, (...args: unknown[]) => unknown> }).KF;
    const info = KF.info!('comment-storm') as { variants: string[]; defaultDur: number; demo: { props: Record<string, unknown> } };
    assert.deepEqual(Array.from(info.variants), ['drop-clear', 'hold-wall', 'transparent']);
    assert.equal(info.defaultDur, 4.0);

    // Lightweight stub timeline when loadTimeline=false (like standalone GSAP contract)
    let onUpdateFn: (() => void) | null = null;
    let clockRef: { s: number } | null = null;
    const stubTl = {
      paused: () => true,
      to: () => stubTl,
      set: () => stubTl,
      duration: () => 4.0,
      eventCallback: () => stubTl,
      fromTo: (target: { s: number }, _from: unknown, to: { onUpdate?: () => void }) => {
        clockRef = target;
        onUpdateFn = to.onUpdate ?? null;
        return stubTl;
      },
      seek: (t: number) => {
        if (clockRef) clockRef.s = Math.max(0, Math.min(4.0, t));
        if (onUpdateFn) onUpdateFn();
      },
    };
    const tl = loadTimeline
      ? (sandbox.window as { KFTimeline: { timeline: (o: unknown) => { seek: (t: number) => void } } }).KFTimeline.timeline({ paused: true })
      : stubTl;

    const mount = new MockElement('div');
    // Intentionally pass 2 highlight=true items to verify single-accent enforcement
    const items = (info.demo.props.items as Array<Record<string, unknown>>).map((it, idx) =>
      idx === 2 ? { ...it, highlight: true } : it,
    );
    const root = KF['comment-storm']!({
      id: 'storm-a',
      mount,
      tl,
      at: 0,
      dur: 4.0,
      ratio: '16:9',
      variant: 'drop-clear',
      props: { items },
    }) as MockElement;

    const cards = root.querySelectorAll('.kf-comment-storm-card');
    assert.equal(cards.length, items.length);
    const accentCards = cards.filter((c) => c.className.includes('is-accent'));
    assert.equal(accentCards.length, 1, 'comment-storm must enforce single-accent discipline');

    const cam = root.querySelectorAll('.kf-comment-storm-camera')[0]!;

    // Act 1 (t = 0.5s): Macro zoom active (> 1.4x) and Hero #1 visible while later storm cards hidden
    tl.seek(0.5);
    const macroScaleMatch = /scale\(([0-9.]+)\)/.exec(String(cam.style.transform));
    assert.ok(macroScaleMatch && Number(macroScaleMatch[1]) > 1.4, `expected macro zoom > 1.4 at 0.5s, got ${cam.style.transform}`);
    assert.equal(cards[0]!.style.visibility, 'visible');
    assert.equal(cards[cards.length - 1]!.style.visibility, 'hidden');

    // Act 2 (t = 3.0s): Panorama (~1.0x) and all cards spawned & spread via rigid-body collision
    tl.seek(3.0);
    const panoScaleMatch = /scale\(([0-9.]+)\)/.exec(String(cam.style.transform));
    assert.ok(panoScaleMatch && Number(panoScaleMatch[1]) < 1.15, `expected panorama scale < 1.15 at 3.0s, got ${cam.style.transform}`);
    const snapAt3 = cards.map((c) => `${c.style.left}|${c.style.top}|${c.style.transform}`).join(';');
    for (const c of cards) {
      assert.equal(c.style.visibility, 'visible', 'all cards should be visible at panorama hold');
    }

    // Act 3 (t = 4.0s): Gravity release cascades cards downward past bottom of viewport
    tl.seek(4.0);
    const avgTopEnd =
      cards.reduce((sum, c) => sum + parseFloat(String(c.style.top || '50')), 0) / cards.length;
    assert.ok(avgTopEnd > 110, `expected gravity drop to carry cards below viewport (>110%), got avg ${avgTopEnd.toFixed(1)}%`);

    // Backward seek back to 3.0s must be bit-exact deterministic
    tl.seek(3.0);
    const snapAt3Again = cards.map((c) => `${c.style.left}|${c.style.top}|${c.style.transform}`).join(';');
    assert.equal(snapAt3Again, snapAt3, 'comment-storm backward seek must be bit-exact');
  }

  // Test hold-wall + 9:16 vertical mode keeps cards on screen at end
  const { sandbox, load } = createRuntimeSandbox({ loadTimeline: true, loadKf: true });
  load('ui-lib/components/comment-storm.js');
  const win = sandbox.window as {
    KF: Record<string, (...args: unknown[]) => unknown>;
    KFTimeline: { timeline: (o: unknown) => { seek: (t: number) => void } };
  };
  const tlVert = win.KFTimeline.timeline({ paused: true });
  const mountVert = new MockElement('div');
  const rootVert = win.KF['comment-storm']!({
    id: 'storm-vert',
    mount: mountVert,
    tl: tlVert,
    at: 0,
    dur: 4.2,
    ratio: '9:16',
    variant: 'hold-wall',
    props: {
      header: '评论区高频追问',
      items: ['问题一', '问题二', '问题三', '问题四', '问题五', '问题六', '问题七', '问题八'],
    },
  }) as MockElement;
  tlVert.seek(4.2);
  const vertCards = rootVert.querySelectorAll('.kf-comment-storm-card');
  const avgTopHold =
    vertCards.reduce((sum, c) => sum + parseFloat(String(c.style.top || '50')), 0) / vertCards.length;
  assert.ok(avgTopHold > 20 && avgTopHold < 80, `hold-wall should keep cards framed at end, got avg ${avgTopHold.toFixed(1)}%`);
  const header = rootVert.querySelectorAll('.kf-comment-storm-header')[0]!;
  assert.equal(header.style.opacity, '1.000');

  // Adaptive density scaling boosts card scale when fewer items are provided in 16:9
  const mountFew = new MockElement('div');
  const rootFew = win.KF['comment-storm']!({
    id: 'storm-few',
    mount: mountFew,
    tl: win.KFTimeline.timeline({ paused: true }),
    at: 0,
    dur: 4.0,
    ratio: '16:9',
    props: { items: ['一条', '两条', '三条', '四条', '五条', '六条', '七条', '八条'] },
  }) as MockElement;
  const fewFrame = rootFew.querySelectorAll('.kf-comment-storm-frame')[0]!;
  const fewScale = parseFloat(String(fewFrame.style.getPropertyValue('--kf-cs-scale') || '1'));
  assert.ok(fewScale > 1.2, `8-item 16:9 wall should boost --kf-cs-scale (>1.2), got ${fewScale}`);

  // Invalid props (< 6 items) must throw cleanly
  assert.throws(() => {
    win.KF['comment-storm']!({
      id: 'storm-bad',
      mount: new MockElement('div'),
      tl: win.KFTimeline.timeline({ paused: true }),
      props: { items: ['a', 'b', 'c'] },
    });
  }, /6–24/);
});
