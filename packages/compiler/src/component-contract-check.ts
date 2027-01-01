/**
 * Pre-Compile Component Contract & Headless Dry-Run Validator (MIT).
 *
 * Catches component errors BEFORE wasting tokens on `compile` -> `snapshot` -> image review:
 *  1. Missing `ui-lib/components/<componentId>.{js,css}` files
 *  2. Unknown `variant` not declared in the component's `KF.define` `variants`
 *  3. Runtime exceptions or silent blank renders (zero text AND zero SVG/media/canvas nodes)
 *     when mounted with the storyboard's actual `props` & `variant` in a deterministic `node:vm` sandbox
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import type { Storyboard } from '@studio/schema';

export interface ComponentContractIssue {
  level: 'error' | 'warning';
  segmentId: string;
  slotLabel: string;
  componentId: string;
  kind: 'missing-component' | 'invalid-variant' | 'mount-error' | 'empty-render';
  message: string;
}

export interface ComponentContractReport {
  errors: ComponentContractIssue[];
  warnings: ComponentContractIssue[];
  checkedCount: number;
  pass: boolean;
}

class MockClassList {
  private readonly el: MockEl;
  constructor(el: MockEl) {
    this.el = el;
  }
  private tokens(): string[] {
    return this.el.className.split(/\s+/).filter(Boolean);
  }
  contains(cls: string): boolean {
    return this.tokens().includes(cls);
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
  add(...classes: string[]): void {
    for (const cls of classes) this.toggle(cls, true);
  }
  remove(...classes: string[]): void {
    for (const cls of classes) this.toggle(cls, false);
  }
}

class MockEl {
  nodeType = 1;
  tagName: string;
  private _id = '';
  className = '';
  hidden = false;
  textContent = '';
  innerHTML = '';
  attrs: Record<string, string> = {};
  dataset: Record<string, string> = {};
  style: Record<string, any> = {
    setProperty(k: string, v: string) {
      this[k] = v;
    },
    removeProperty(k: string) {
      delete this[k];
    },
  };
  children: MockEl[] = [];
  parentElement: MockEl | null = null;
  parentNode: MockEl | null = null;
  classList: MockClassList;
  private readonly byId: Map<string, MockEl>;

  constructor(tag: string, byId: Map<string, MockEl>) {
    this.tagName = tag.toUpperCase();
    this.byId = byId;
    this.classList = new MockClassList(this);
  }
  get id(): string {
    return this._id;
  }
  set id(val: string) {
    if (this._id && this.byId.get(this._id) === this) this.byId.delete(this._id);
    this._id = String(val ?? '');
    if (this._id) this.byId.set(this._id, this);
  }
  get firstChild(): MockEl | null {
    return this.children[0] ?? null;
  }
  get lastChild(): MockEl | null {
    return this.children[this.children.length - 1] ?? null;
  }
  appendChild(child: MockEl): MockEl {
    if (!child) return child;
    child.parentElement = this;
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild(child: MockEl): MockEl {
    this.children = this.children.filter((c) => c !== child);
    if (child) {
      child.parentElement = null;
      child.parentNode = null;
    }
    return child;
  }
  remove(): void {
    if (this._id && this.byId.get(this._id) === this) this.byId.delete(this._id);
    if (this.parentElement) {
      this.parentElement.removeChild(this);
    }
  }
  setAttribute(k: string, v: string): void {
    const str = String(v);
    if (k === 'class') this.className = str;
    else if (k === 'id') this.id = str;
    else if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[camel] = str;
      this.attrs[k] = str;
    } else {
      this.attrs[k] = str;
    }
  }
  getAttribute(k: string): string | null {
    if (k === 'class') return this.className;
    if (k === 'id') return this.id;
    return this.attrs[k] ?? null;
  }
  removeAttribute(k: string): void {
    if (k === 'class') this.className = '';
    else if (k === 'id') this.id = '';
    else delete this.attrs[k];
  }
  addEventListener(): void {
    // noop in dry-run
  }
  removeEventListener(): void {
    // noop in dry-run
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080, x: 0, y: 0 };
  }
  getContext() {
    return {
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      drawImage() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      fill() {},
      arc() {},
      fillText() {},
      measureText: () => ({ width: 40 }),
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
    };
  }
  querySelectorAll(selector: string): MockEl[] {
    const out: MockEl[] = [];
    const clsMatch = /^\.([a-zA-Z0-9_-]+)$/.exec(selector.trim());
    const tagMatch = /^[a-zA-Z0-9]+$/.exec(selector.trim());
    const walk = (node: MockEl) => {
      for (const ch of node.children) {
        if (clsMatch && ch.classList.contains(clsMatch[1]!)) out.push(ch);
        else if (tagMatch && ch.tagName === selector.trim().toUpperCase()) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector: string): MockEl | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

interface SandboxEnv {
  sandbox: Record<string, any>;
  loadedComponents: Set<string>;
  byId: Map<string, MockEl>;
}

const sandboxCache = new Map<string, SandboxEnv>();

function getOrBootSandbox(studioRoot: string): SandboxEnv {
  const key = path.resolve(studioRoot);
  const cached = sandboxCache.get(key);
  if (cached) return cached;

  const byId = new Map<string, MockEl>();
  const document = {
    createElement: (tag: string) => new MockEl(tag, byId),
    createElementNS: (_ns: string, tag: string) => new MockEl(tag, byId),
    createTextNode: (text: string) => {
      const node = new MockEl('#text', byId);
      node.textContent = String(text);
      return node;
    },
    getElementById: (id: string) => byId.get(id) ?? null,
    querySelectorAll: () => [],
    querySelector: () => null,
    documentElement: new MockEl('html', byId),
    body: new MockEl('body', byId),
  };

  const sandbox: Record<string, any> = {
    document,
    console: { log() {}, warn() {}, error() {}, info() {} },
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
    parseFloat,
    parseInt,
    isFinite,
    isNaN,
    performance: { now: () => 0 },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const loadScript = (absPath: string, label: string) => {
    const code = fs.readFileSync(absPath, 'utf8');
    vm.runInContext(code, sandbox, { filename: label });
  };
  loadScript(path.join(key, 'packages', 'runtime', 'kf-timeline.js'), 'packages/runtime/kf-timeline.js');
  loadScript(path.join(key, 'ui-lib', 'kf.js'), 'ui-lib/kf.js');

  const env: SandboxEnv = { sandbox, loadedComponents: new Set(), byId };
  sandboxCache.set(key, env);
  return env;
}

function measureRenderedSubstance(root: MockEl): {
  textChars: number;
  visualNodes: number;
  totalNodes: number;
} {
  let textChars = 0;
  let visualNodes = 0;
  let totalNodes = 0;
  const VISUAL_TAGS = new Set(['SVG', 'IMG', 'VIDEO', 'CANVAS', 'PATH', 'RECT', 'CIRCLE', 'LINE']);
  const walk = (node: MockEl) => {
    totalNodes += 1;
    if (node.textContent && node.textContent.trim().length > 0) {
      textChars += node.textContent.trim().length;
    }
    if (node.innerHTML && node.innerHTML.trim().length > 0) {
      textChars += node.innerHTML.replace(/<[^>]+>/g, '').trim().length;
      if (/<(?:svg|img|video|canvas|path|rect|circle)\b/i.test(node.innerHTML)) {
        visualNodes += 1;
      }
    }
    if (VISUAL_TAGS.has(node.tagName)) {
      visualNodes += 1;
    }
    for (const ch of node.children) walk(ch);
  };
  for (const ch of root.children) walk(ch);
  return { textChars, visualNodes, totalNodes };
}

interface ClipToValidate {
  segmentId: string;
  slotLabel: string;
  componentId: string;
  variant?: string;
  durSec: number;
  props: Record<string, unknown>;
}

function collectLibraryClips(storyboard: Storyboard): ClipToValidate[] {
  const out: ClipToValidate[] = [];
  for (const seg of storyboard.segments) {
    const segDur = Math.max(0.5, seg.endSec - seg.startSec);
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      seg.bRoll.sequence.forEach((act, idx) => {
        if (act.mode === 'library' && act.componentId) {
          const actDur =
            act.durSec ??
            (typeof act.endOffsetSec === 'number'
              ? Math.max(0.5, act.endOffsetSec - act.startOffsetSec)
              : segDur);
          out.push({
            segmentId: seg.id,
            slotLabel: `${seg.id}.sequence[${idx}]`,
            componentId: act.componentId,
            variant: act.variant,
            durSec: actDur,
            props: (act.props ?? {}) as Record<string, unknown>,
          });
        }
      });
    } else if (seg.bRoll.mode === 'library' && seg.bRoll.componentId) {
      out.push({
        segmentId: seg.id,
        slotLabel: seg.id,
        componentId: seg.bRoll.componentId,
        variant: seg.bRoll.variant,
        durSec: seg.bRoll.durSec ?? segDur,
        props: (seg.bRoll.props ?? {}) as Record<string, unknown>,
      });
    }

    if (Array.isArray(seg.bRoll.overlays)) {
      seg.bRoll.overlays.forEach((ov, idx) => {
        if (ov.mode === 'library' && ov.componentId) {
          out.push({
            segmentId: seg.id,
            slotLabel: `${seg.id}.overlays[${idx}]`,
            componentId: ov.componentId,
            variant: ov.variant,
            durSec: ov.durSec ?? segDur,
            props: (ov.props ?? {}) as Record<string, unknown>,
          });
        }
      });
    }
  }
  return out;
}

/**
 * Validates every `mode: "library"` component reference in a Storyboard:
 * checks existence, variant whitelist, and executes a lightweight headless `node:vm`
 * mount + 3-point seek (`0`, `0.5*dur`, `dur`) to catch runtime crashes & silent empty renders.
 */
export function validateStoryboardComponents(
  studioRoot: string,
  storyboard: Storyboard,
): ComponentContractReport {
  const errors: ComponentContractIssue[] = [];
  const warnings: ComponentContractIssue[] = [];
  const clips = collectLibraryClips(storyboard);
  if (clips.length === 0) {
    return { errors, warnings, checkedCount: 0, pass: true };
  }

  const env = getOrBootSandbox(studioRoot);
  const compDir = path.join(studioRoot, 'ui-lib', 'components');
  const KF = env.sandbox.KF as Record<string, any> & {
    info?: (id: string) => any;
  };
  const KFTimeline = env.sandbox.KFTimeline as {
    timeline?: (opts?: { paused?: boolean }) => {
      seek: (t: number, suppress?: boolean) => void;
      duration: (d?: number) => number;
    };
  };
  if (typeof KFTimeline?.timeline !== 'function') {
    throw new Error('component-contract-check: KFTimeline.timeline 不可用');
  }

  let dryRunSeq = 0;
  for (const clip of clips) {
    const jsPath = path.join(compDir, `${clip.componentId}.js`);
    const cssPath = path.join(compDir, `${clip.componentId}.css`);
    if (!fs.existsSync(jsPath) || !fs.existsSync(cssPath)) {
      errors.push({
        level: 'error',
        segmentId: clip.segmentId,
        slotLabel: clip.slotLabel,
        componentId: clip.componentId,
        kind: 'missing-component',
        message: `${clip.slotLabel}: ui-lib 中不存在组件 "${clip.componentId}"（缺少 .js 或 .css），请运行 npm run inspect -- --search <关键词> 查找合法组件 ID`,
      });
      continue;
    }

    if (!env.loadedComponents.has(clip.componentId)) {
      try {
        vm.runInContext(fs.readFileSync(jsPath, 'utf8'), env.sandbox, {
          filename: `ui-lib/components/${clip.componentId}.js`,
        });
        env.loadedComponents.add(clip.componentId);
      } catch (err) {
        errors.push({
          level: 'error',
          segmentId: clip.segmentId,
          slotLabel: clip.slotLabel,
          componentId: clip.componentId,
          kind: 'mount-error',
          message: `${clip.slotLabel}: 加载组件 "${clip.componentId}" 失败：${err instanceof Error ? err.message : String(err)}`,
        });
        continue;
      }
    }

    const def = typeof KF?.info === 'function' ? KF.info(clip.componentId) : null;
    const mountFn = KF?.[clip.componentId];
    if (!def || typeof mountFn !== 'function') {
      errors.push({
        level: 'error',
        segmentId: clip.segmentId,
        slotLabel: clip.slotLabel,
        componentId: clip.componentId,
        kind: 'missing-component',
        message: `${clip.slotLabel}: 组件 "${clip.componentId}" 未通过 KF.define 注册`,
      });
      continue;
    }

    const allowedVariants: string[] = Array.isArray(def.variants) ? def.variants.map(String) : [];
    if (clip.variant && allowedVariants.length > 0 && !allowedVariants.includes(clip.variant)) {
      errors.push({
        level: 'error',
        segmentId: clip.segmentId,
        slotLabel: clip.slotLabel,
        componentId: clip.componentId,
        kind: 'invalid-variant',
        message: `${clip.slotLabel}: 组件 "${clip.componentId}" 不支持 variant="${clip.variant}"（合法变体：${allowedVariants.join(' / ')}）`,
      });
      continue;
    }

    try {
      env.byId.clear();
      const host = new MockEl('div', env.byId);
      const tl = KFTimeline.timeline({ paused: true });
      const dur = Math.max(0.5, clip.durSec);
      const clonedProps = JSON.parse(JSON.stringify(clip.props ?? {}));
      dryRunSeq += 1;
      mountFn({
        id: `dryrun-${dryRunSeq}`,
        mount: host,
        tl,
        at: 0,
        dur,
        ratio: storyboard.aspectRatio,
        variant: clip.variant ?? def.defaults?.variant ?? allowedVariants[0] ?? 'default',
        props: clonedProps,
      });
      tl.seek(0, false);
      tl.seek(dur * 0.5, false);
      tl.seek(dur, false);

      const substance = measureRenderedSubstance(host);
      if (substance.totalNodes === 0 || (substance.textChars === 0 && substance.visualNodes === 0)) {
        warnings.push({
          level: 'warning',
          segmentId: clip.segmentId,
          slotLabel: clip.slotLabel,
          componentId: clip.componentId,
          kind: 'empty-render',
          message: `${clip.slotLabel}: 组件 "${clip.componentId}" 使用当前 props 预渲染为空壳（无文字也无图形/媒体节点），请运行 npm run inspect -- ${clip.componentId} --compact 核对 props 字段名`,
        });
      }
    } catch (err) {
      errors.push({
        level: 'error',
        segmentId: clip.segmentId,
        slotLabel: clip.slotLabel,
        componentId: clip.componentId,
        kind: 'mount-error',
        message: `${clip.slotLabel}: 组件 "${clip.componentId}" 预渲染异常（props 契约可能不匹配）：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  return {
    errors,
    warnings,
    checkedCount: clips.length,
    pass: errors.length === 0,
  };
}
