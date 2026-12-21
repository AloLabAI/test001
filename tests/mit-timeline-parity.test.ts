import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

/**
 * Minimal deterministic DOM shim so we can mount all 10 ui-lib KF components
 * in Node and verify MIT MiniTimeline vs GSAP parity + backward-seek exactness.
 */
function createMiniDom() {
  const byId = new Map<string, FakeElement>();

  class FakeClassList {
    el: FakeElement;
    constructor(el: FakeElement) { this.el = el; }
    private tokens(): string[] {
      return this.el.className.split(/\s+/).filter(Boolean);
    }
    toggle(cls: string, force?: boolean): boolean {
      const set = new Set(this.tokens());
      const has = set.has(cls);
      const next = force === undefined ? !has : Boolean(force);
      if (next) set.add(cls);
      else set.delete(cls);
      this.el.className = Array.from(set).join(' ');
      return next;
    }
    remove(cls: string): void {
      this.toggle(cls, false);
    }
    add(cls: string): void {
      this.toggle(cls, true);
    }
  }

  class FakeElement {
    nodeType = 1;
    tagName: string;
    private _id = '';
    className = '';
    hidden = false;
    textContent = '';
    attrs: Record<string, string> = {};
    style: Record<string, any> = {
      setProperty(k: string, v: string) { this[k] = v; },
    };
    children: FakeElement[] = [];
    parentElement: FakeElement | null = null;
    classList: FakeClassList;

    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
      this.classList = new FakeClassList(this);
    }
    get id() { return this._id; }
    set id(val: string) {
      if (this._id && byId.get(this._id) === this) byId.delete(this._id);
      this._id = val;
      if (val) byId.set(val, this);
    }
    get lastChild(): FakeElement | null { return this.children[this.children.length - 1] ?? null; }
    appendChild(child: FakeElement) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    remove() {
      if (this._id && byId.get(this._id) === this) byId.delete(this._id);
      if (this.parentElement) {
        this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
      }
    }
    setAttribute(k: string, v: string) {
      if (k === 'class') this.className = String(v);
      else if (k === 'id') this.id = String(v);
      else this.attrs[k] = String(v);
    }
    getAttribute(k: string) {
      if (k === 'class') return this.className;
      if (k === 'id') return this.id;
      return this.attrs[k] ?? null;
    }
    querySelectorAll() { return []; }
    querySelector() { return null; }
  }

  const document = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => {
      const node = new FakeElement('#text');
      node.textContent = String(text);
      return node;
    },
    getElementById: (id: string) => byId.get(id) ?? null,
    querySelectorAll: () => [],
  };

  function snapshotTree(node: FakeElement): any {
    const cleanStyle: Record<string, string> = {};
    for (const [k, v] of Object.entries(node.style)) {
      if (typeof v === 'string' && v !== '' && v !== 'none' && k !== 'setProperty') {
        cleanStyle[k] = v;
      }
    }
    if (cleanStyle.opacity === '0' || cleanStyle.opacity === '0.000' || cleanStyle.opacity === '0.0000') {
      delete cleanStyle.transform;
    }
    return {
      tag: node.tagName,
      cls: node.className,
      hidden: node.hidden,
      text: node.textContent,
      style: cleanStyle,
      children: node.children.map(snapshotTree),
    };
  }

  return { document, FakeElement, snapshotTree };
}

const ALL_COMPONENTS = fs
  .readdirSync(path.join(STUDIO_ROOT, 'ui-lib', 'components'))
  .filter((file) => file.endsWith('.js') && file !== 'sample.js')
  .map((file) => file.replace(/\.js$/, ''))
  .sort();

function bootKfSandbox() {
  const { document, FakeElement, snapshotTree } = createMiniDom();
  const sandbox: Record<string, any> = {
    document,
    console,
    Math,
    Number,
    Object,
    Array,
    String,
    Boolean,
    Set,
    Map,
    Error,
    RegExp,
    JSON,
    performance: { now: () => 0 },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const loadScript = (relPath: string) => {
    const code = fs.readFileSync(path.join(STUDIO_ROOT, relPath), 'utf8');
    vm.runInContext(code, sandbox, { filename: relPath });
  };

  loadScript('packages/runtime/kf-timeline.js');
  loadScript('ui-lib/kf.js');
  for (const name of ALL_COMPONENTS) {
    loadScript(`ui-lib/components/${name}.js`);
  }

  return { sandbox, FakeElement, snapshotTree };
}

test(`MIT MiniTimeline drives all ${ALL_COMPONENTS.length} ui-lib components deterministically across forward, jump, and backward seeks`, () => {
  const { sandbox, FakeElement, snapshotTree } = bootKfSandbox();

  for (const name of ALL_COMPONENTS) {
    for (const ratio of ['16:9', '9:16'] as const) {
      const info = sandbox.KF.info(name);
      assert.ok(info.demo, `${name} must declare demo`);

      const mount = new FakeElement('div');
      const tl = sandbox.KFTimeline.timeline({ paused: true });

      sandbox.KF[name]({
        id: `ratio-${ratio.replace(':', 'x')}`,
        mount,
        tl,
        at: info.demo.at ?? 0,
        dur: info.demo.dur ?? info.defaultDur,
        ratio,
        variant: info.demo.variant ?? info.defaultVariant,
        props: info.demo.props,
      });

      const dur = tl.duration();
      assert.ok(dur > 0, `${name} (${ratio}) timeline duration should be > 0`);

      // Capture exact state at start, mid, end
      tl.seek(0, false);
      const snapStart1 = JSON.stringify(snapshotTree(mount));

      const midT = dur * 0.52;
      tl.seek(midT, false);
      const snapMid1 = JSON.stringify(snapshotTree(mount));

      tl.seek(dur, false);
      const snapEnd1 = JSON.stringify(snapshotTree(mount));

      // Scrub backward to mid, then backward to 0, then forward to end again!
      tl.seek(midT, false);
      const snapMid2 = JSON.stringify(snapshotTree(mount));

      tl.seek(0, false);
      const snapStart2 = JSON.stringify(snapshotTree(mount));

      tl.seek(dur, false);
      const snapEnd2 = JSON.stringify(snapshotTree(mount));

      assert.equal(snapStart2, snapStart1, `${name} (${ratio}) backward seek to 0 must be bit-exact`);
      assert.equal(snapMid2, snapMid1, `${name} (${ratio}) backward seek to mid must be bit-exact`);
      assert.equal(snapEnd2, snapEnd1, `${name} (${ratio}) repeat seek to end must be bit-exact`);
      assert.notEqual(snapEnd1, snapStart1, `${name} (${ratio}) end state must differ from start state`);
    }
  }
});

test('MIT MiniTimeline exposes HyperFrames-compatible adapter methods', () => {
  const { sandbox } = bootKfSandbox();
  const tl = sandbox.KFTimeline.timeline({ paused: true });
  const clock = { v: 0 };
  tl.fromTo(clock, { v: 0 }, { v: 100, duration: 2, ease: 'none' }, 0.5);

  assert.equal(tl.paused(), true);
  assert.equal(tl.duration(), 2.5);
  assert.equal(tl.totalDuration(), 2.5);
  assert.equal(tl.startTime(), 0);
  assert.equal(tl.timeScale(), 1);
  assert.equal(tl.getChildren().length, 1);

  tl.seek(1.5, false);
  assert.equal(Math.round(clock.v), 50);

  tl.seek(0.2, false);
  assert.equal(clock.v, 0);

  tl.seek(2.5, false);
  assert.equal(clock.v, 100);
});

test('MIT MiniTimeline supports cubic-bezier, measured editorial curves, and deterministic motion helpers', () => {
  const { sandbox } = bootKfSandbox();
  const KFT = sandbox.KFTimeline;

  // Measured curves exist and satisfy boundary + shape invariants
  const snap = KFT.resolveEase('snapSettle');
  const soft = KFT.resolveEase('softLand');
  const accel = KFT.resolveEase('accelExit');
  const pop = KFT.resolveEase('popOver');
  const customCb = KFT.resolveEase('cubic-bezier(0.2, 0.7, 0.3, 1)');

  assert.equal(snap(0), 0);
  assert.equal(snap(1), 1);
  assert.ok(snap(0.25) > 0.65, `snapSettle should arrive fast by 25% (got ${snap(0.25)})`);
  assert.ok(Math.abs(soft(0.5) - customCb(0.5)) < 1e-5, 'softLand must match cubic-bezier(0.2, 0.7, 0.3, 1)');
  assert.ok(accel(0.3) < 0.2 && accel(0.85) > 0.55, 'accelExit must accelerate smoothly toward exit');
  assert.ok(pop(0.72) > 1.07 && pop(0.72) <= 1.081, `popOver must peak ~1.08 at 72% (got ${pop(0.72)})`);
  assert.equal(pop(1), 1);

  // Verify backward-seek exactness with named editorial easings on timeline
  const tl = KFT.timeline({ paused: true });
  const proxy = { x: 0, s: 0 };
  tl.fromTo(proxy, { x: -100 }, { x: 0, duration: 0.4, ease: 'snapSettle' }, 0);
  tl.fromTo(proxy, { s: 0 }, { s: 1, duration: 0.4, ease: 'popOver' }, 0.4);
  tl.to(proxy, { x: 100, duration: 0.25, ease: 'accelExit' }, 0.8);

  tl.seek(0.15, false);
  const at15 = { ...proxy };
  tl.seek(0.688, false);
  const atPop = { ...proxy };
  assert.ok(atPop.s > 1.05, `expected popOver overshoot > 1.05, got ${atPop.s}`);
  tl.seek(1.05, false);
  assert.equal(proxy.x, 100);
  tl.seek(0.15, false);
  assert.deepEqual(proxy, at15, 'editorial curve backward seek must be bit-exact');

  // Verify KFTimeline.motion deterministic helpers
  const m = KFT.motion;
  assert.equal(m.staggerAt(0, 0.5), 0.5);
  assert.ok(m.staggerAt(2, 0) > m.staggerAt(1, 0) && m.staggerAt(1, 0) > 0);
  const g1 = m.accelStaggerAt(1, 0) - m.accelStaggerAt(0, 0);
  const g3 = m.accelStaggerAt(3, 0) - m.accelStaggerAt(2, 0);
  assert.ok(g3 < g1, 'accelStaggerAt gaps should get progressively faster');

  const idle0 = m.aliveOffset(0, 1);
  assert.equal(idle0.x, 0);
  assert.equal(idle0.y, 0);
  const idle2 = m.aliveOffset(2.0, 1);
  assert.ok(Math.abs(idle2.y) <= 4.001 && Math.abs(idle2.rot) <= 0.351);

  assert.equal(m.hitScale(0.9, 1.0), 1);
  assert.ok(Math.abs(m.hitScale(1.0 + 3 / 30, 1.0) - 0.82) < 1e-4);
  assert.equal(m.glowAt(0.5, 1.0), 0);
  assert.ok(m.glowAt(1.0 + 3 / 30, 1.0) > 0.95);
  assert.ok(m.glowAt(1.5, 1.0) < 0.25);
});

test('beat-stack supports cues sync, shorthand items, all variants, and rejects invalid cues', () => {
  const { sandbox, FakeElement, snapshotTree } = bootKfSandbox();
  const info = sandbox.KF.info('beat-stack');
  assert.deepEqual(Array.from(info.variants), ['overlay', 'card', 'transparent']);
  assert.ok(info.demoAlt, 'beat-stack must declare demoAlt');

  // Verify demoAlt (explicit cues + string shorthand + card) backward-seek exactness
  const mount = new FakeElement('div');
  const tl = sandbox.KFTimeline.timeline({ paused: true });
  sandbox.KF['beat-stack']({
    id: 'cues-check',
    mount,
    tl,
    at: info.demoAlt.at,
    dur: info.demoAlt.dur,
    ratio: '16:9',
    variant: info.demoAlt.variant,
    props: info.demoAlt.props,
  });

  const endT = info.demoAlt.at + info.demoAlt.dur;
  assert.ok(tl.duration() <= endT + 1e-6, 'beat-stack must not emit tweens past at + dur');

  tl.seek(0, false);
  const s0 = JSON.stringify(snapshotTree(mount));
  tl.seek(info.demoAlt.at + 1.0, false);
  const sMid = JSON.stringify(snapshotTree(mount));
  tl.seek(endT, false);
  const sEnd = JSON.stringify(snapshotTree(mount));
  tl.seek(info.demoAlt.at + 1.0, false);
  assert.equal(JSON.stringify(snapshotTree(mount)), sMid, 'beat-stack mid backward seek must be exact');
  tl.seek(0, false);
  assert.equal(JSON.stringify(snapshotTree(mount)), s0, 'beat-stack start backward seek must be exact');
  tl.seek(endT, false);
  assert.equal(JSON.stringify(snapshotTree(mount)), sEnd, 'beat-stack end re-seek must be exact');

  // Verify invalid cues throw descriptive errors
  const badCases = [
    { cues: [0.2, 0.8], reason: 'length mismatch' },
    { cues: [0.8, 0.4, 1.2], reason: 'non-increasing' },
    { cues: [0.2, 0.8, 2.6], reason: 'cue >= dur' },
    { cues: [-0.1, 0.8, 1.5], reason: 'negative cue' },
  ];
  badCases.forEach((tc, idx) => {
    const badMount = new FakeElement('div');
    const badTl = sandbox.KFTimeline.timeline({ paused: true });
    assert.throws(
      () => {
        sandbox.KF['beat-stack']({
          id: `bad-${idx}`,
          mount: badMount,
          tl: badTl,
          at: 0,
          dur: 2.6,
          ratio: '16:9',
          variant: 'transparent',
          props: { items: ['A', 'B', 'C'], cues: tc.cues },
        });
      },
      /KF beat-stack/,
      `expected beat-stack to reject ${tc.reason}`,
    );
  });
});

test('all P0/P1/P2 components honor demoAlt cues/flipAt, stay within [at, at+dur], and seek deterministically', () => {
  const { sandbox, FakeElement, snapshotTree } = bootKfSandbox();
  const expandedNames = [
    'beat-stack',
    'cta-endcard',
    'line-chart',
    'donut-breakdown',
    'myth-vs-fact',
    'equation-card',
    'chat-thread',
    'alert-banner',
    'chapter-toc',
    'branch-tree',
    'text-highlight',
    'social-card',
    'annotation-cue',
    'icon-pop',
    'layer-stack',
    'io-pipeline',
    'code-diff',
    'countdown-cue',
    'word-slot-cycle',
    'title-demote',
    'error-retype',
    'danmu-praise',
    'rack-focus-pair',
  ];

  for (const name of expandedNames) {
    const info = sandbox.KF.info(name);
    assert.ok(info.demoAlt, `${name} must declare demoAlt`);
    for (const ratio of ['16:9', '9:16'] as const) {
      const mount = new FakeElement('div');
      const tl = sandbox.KFTimeline.timeline({ paused: true });
      const at = info.demoAlt.at ?? 0;
      const dur = info.demoAlt.dur ?? info.defaultDur;

      sandbox.KF[name]({
        id: `p0-alt-${ratio.replace(':', 'x')}`,
        mount,
        tl,
        at,
        dur,
        ratio,
        variant: info.demoAlt.variant ?? info.defaultVariant,
        props: info.demoAlt.props,
      });

      assert.ok(
        tl.duration() <= at + dur + 1e-3,
        `${name} (${ratio}) demoAlt exceeded at+dur (${tl.duration()} > ${at + dur})`,
      );

      tl.seek(0, false);
      const s0 = JSON.stringify(snapshotTree(mount));
      tl.seek(at + dur * 0.55, false);
      const sMid = JSON.stringify(snapshotTree(mount));
      tl.seek(at + dur, false);
      const sEnd = JSON.stringify(snapshotTree(mount));

      tl.seek(at + dur * 0.55, false);
      assert.equal(JSON.stringify(snapshotTree(mount)), sMid, `${name} (${ratio}) demoAlt mid backward seek`);
      tl.seek(0, false);
      assert.equal(JSON.stringify(snapshotTree(mount)), s0, `${name} (${ratio}) demoAlt start backward seek`);
      tl.seek(at + dur, false);
      assert.equal(JSON.stringify(snapshotTree(mount)), sEnd, `${name} (${ratio}) demoAlt end re-seek`);
      assert.notEqual(sEnd, s0, `${name} (${ratio}) demoAlt end state must differ from start state`);
    }
  }
});

test('all ui-lib components declare explicit variants + defaults.variant and delegate slot positioning to AI/compiler', () => {
  const compDir = path.join(STUDIO_ROOT, 'ui-lib', 'components');
  const posVariantRe = /^(?:left|right|top|bottom|top-left|top-right|bottom-left|bottom-right|corner)$/i;

  for (const name of ALL_COMPONENTS) {
    const js = fs.readFileSync(path.join(compDir, `${name}.js`), 'utf8');
    const css = fs.readFileSync(path.join(compDir, `${name}.css`), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

    const variantsMatch = js.match(/variants\s*:\s*\[([^\]]+)\]/);
    assert.ok(variantsMatch, `${name}.js must explicitly declare non-empty variants array`);
    const defaultsMatch = js.match(/defaults\s*:\s*\{([^}]+)\}/);
    assert.ok(defaultsMatch && /\bvariant\s*:/.test(defaultsMatch[1]!), `${name}.js must explicitly declare defaults.variant`);

    const variantNames = Array.from(variantsMatch[1]!.matchAll(/['"]([a-z0-9-]+)['"]/g)).map((m) => m[1]!);
    assert.ok(variantNames.length > 0, `${name}.js variants must contain at least one slug`);
    for (const v of variantNames) {
      assert.equal(
        posVariantRe.test(v),
        false,
        `${name}.js variant "${v}" must describe visual appearance, not screen position`,
      );
    }

    // Outer *-frame wrapper must not pin itself to flex-start/flex-end (slot placement belongs to AI/compiler)
    const frameRe = new RegExp(`\\.kf-${name}-frame[^{]*\\{([^}]+)\\}`, 'g');
    let m: RegExpExecArray | null;
    while ((m = frameRe.exec(css)) !== null) {
      const body = m[1]!;
      assert.equal(
        /\b(?:flex-start|flex-end)\b/.test(body),
        false,
        `${name}.css .kf-${name}-frame must center inside its slot instead of pinning with flex-start/flex-end`,
      );
    }

    // Prevent GSAP double-offset bug: static CSS translateY(>=100%) gets parsed by GSAP as fixed pixel `y`
    // and stays permanently off-mask when JS only tweens `yPercent: 0` without resetting `y: 0`.
    const hasStaticMaskTranslateY = /transform\s*:[^;]*translateY\(\s*-?(?:[1-9]\d{2,}|[89]\d)%/.test(css);
    if (hasStaticMaskTranslateY && /\byPercent\s*:/.test(js)) {
      const yPercentBlocks = Array.from(js.matchAll(/\{[^{}]*\byPercent\s*:\s*0\b[^{}]*\}/g));
      assert.ok(
        yPercentBlocks.length > 0 && yPercentBlocks.every((blk) => /\by\s*:\s*0\b/.test(blk[0]!)),
        `${name}.css sets static translateY(>=80%) while ${name}.js animates yPercent: 0 without resetting y: 0 (causes invisible title in GSAP preview.html)`,
      );
    }
  }
});
