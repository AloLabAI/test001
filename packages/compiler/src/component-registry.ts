/**
 * Unified Single-Source-of-Truth Component Registry (MIT).
 *
 * Extracts live component metadata (`defaultDur`, `variants`, `defaultVariant`,
 * `mediaPolicy`, `mediaSlots`, `capabilities`, `doc`, `demo`, `demoAlt`) directly from
 * `ui-lib/kf.js` + `ui-lib/components/<id>.js` via `node:vm`, parses canonical category
 * & one-line usage descriptions from `ui-lib/INDEX.md`, and merges optional promoted
 * metadata (`ui-lib/promoted-registry.json`) so:
 *  - `DEFAULT_COMPONENT_DURS` (storyboard-to-timeline)
 *  - `MEDIA_REQUIRED_COMPONENTS` / `MEDIA_OPTIONAL_COMPONENTS` (media-slots)
 *  - `component-catalog` (`npm run catalog`)
 *  - `episode-brief` (`npm run brief`)
 *  - `catalog-inspect` (`npm run inspect`)
 *  - `cli/tools/promote-component.mjs` & `cli/tools/validate-project.mjs`
 * all consume ONE live metadata layer with zero hardcoded component lists.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const DEFAULT_STUDIO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
);

export type ComponentCategory =
  | 'framing'
  | 'num'
  | 'info'
  | 'logic'
  | 'evidence'
  | 'accent'
  | 'media';

export type CatalogRenderMode = 'library';

export const CATEGORY_ORDER: readonly ComponentCategory[] = [
  'framing',
  'num',
  'info',
  'logic',
  'evidence',
  'accent',
  'media',
];

const VALID_CATEGORIES = new Set<string>(CATEGORY_ORDER);

/**
 * Unified component catalog entry live-derived from `ui-lib/components/*.js`,
 * `ui-lib/INDEX.md`, and optional `ui-lib/promoted-registry.json`.
 */
export interface ComponentSemanticEntry {
  id: string;
  mode: CatalogRenderMode;
  category: ComponentCategory;
  summary: string;
  semantics?: string[];
  energy?: 'low' | 'mid' | 'high';
  priority?: 'P0' | 'P1';
  inputs?: Array<'text' | 'numbers' | 'media' | 'steps'>;
  position?: 'opening' | 'closing' | 'any';
}

export interface ParsedUiLibIndexEntry {
  category: ComponentCategory;
  desc: string;
  order: number;
}

export interface RawUiLibInfo {
  name: string;
  variants: string[];
  defaultDur: number;
  defaultVariant: string;
  doc: string;
  mediaPolicy?: 'none' | 'optional' | 'required';
  capabilities?: string[];
  mediaSlots?: string[];
  demo?: { at?: number; dur?: number; variant?: string; props?: Record<string, unknown> };
  demoAlt?: { at?: number; dur?: number; variant?: string; props?: Record<string, unknown> };
}

export const PROMOTED_REGISTRY_REL_PATH = path.join('ui-lib', 'promoted-registry.json');

const uiLibMetaCache = new Map<string, Map<string, RawUiLibInfo>>();

export function clearUiLibRegistryCache(studioRoot?: string): void {
  if (studioRoot) {
    uiLibMetaCache.delete(path.resolve(studioRoot));
  } else {
    uiLibMetaCache.clear();
  }
}

/**
 * Parses `ui-lib/INDEX.md` to extract canonical category membership, display ordering,
 * and exact one-line usage descriptions so `INDEX.md` edits flow straight through.
 */
export function parseUiLibIndexEntries(
  studioRoot: string = DEFAULT_STUDIO_ROOT,
): Map<string, ParsedUiLibIndexEntry> {
  const out = new Map<string, ParsedUiLibIndexEntry>();
  const indexPath = path.join(path.resolve(studioRoot), 'ui-lib', 'INDEX.md');
  if (!fs.existsSync(indexPath)) return out;

  const lines = fs.readFileSync(indexPath, 'utf8').split(/\r?\n/);
  let currentCat: ComponentCategory | null = null;
  let order = 0;

  for (const line of lines) {
    const headingMatch = /^###\s+`([a-z-]+)`/.exec(line.trim());
    if (headingMatch && VALID_CATEGORIES.has(headingMatch[1]!)) {
      currentCat = headingMatch[1] as ComponentCategory;
      continue;
    }
    if (!currentCat) continue;
    const itemMatch = /^-\s+`([a-z0-9-]+)`\s+[—-]\s+(.+)$/.exec(line.trim());
    if (itemMatch) {
      const id = itemMatch[1]!;
      const desc = itemMatch[2]!.trim();
      out.set(id, { category: currentCat, desc, order });
      order += 1;
    }
  }
  return out;
}

/**
 * Loads live `KF.define` metadata for every component under `ui-lib/components/*.js`
 * (excluding the `sample.js` contract test fixture). Cached per resolved `studioRoot`.
 */
export function loadUiLibComponentMetaMap(
  studioRoot: string = DEFAULT_STUDIO_ROOT,
  options?: { refresh?: boolean },
): Map<string, RawUiLibInfo> {
  const rootKey = path.resolve(studioRoot);
  if (!options?.refresh) {
    const cached = uiLibMetaCache.get(rootKey);
    if (cached) return cached;
  }

  const kfPath = path.join(rootKey, 'ui-lib', 'kf.js');
  const compsDir = path.join(rootKey, 'ui-lib', 'components');
  const map = new Map<string, RawUiLibInfo>();
  if (!fs.existsSync(kfPath) || !fs.existsSync(compsDir)) {
    uiLibMetaCache.set(rootKey, map);
    return map;
  }

  const sandbox: Record<string, unknown> = {
    document: {},
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Date,
    RegExp,
    JSON,
    isFinite,
    isNaN,
    parseFloat,
    parseInt,
    Error,
    TypeError,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(kfPath, 'utf8'), ctx, { filename: 'kf.js' });

  const files = fs
    .readdirSync(compsDir)
    .filter((f) => f.endsWith('.js') && f !== 'sample.js')
    .sort();

  for (const file of files) {
    const id = file.slice(0, -3);
    try {
      vm.runInContext(fs.readFileSync(path.join(compsDir, file), 'utf8'), ctx, { filename: file });
      const kf = sandbox.KF as { info?: (name: string) => RawUiLibInfo } | undefined;
      if (kf && typeof kf.info === 'function') {
        map.set(id, kf.info(id));
      }
    } catch {
      // Skip broken or non-standard component files gracefully
    }
  }

  uiLibMetaCache.set(rootKey, map);
  return map;
}

/**
 * Derives `componentId -> defaultDur` directly from `ui-lib/components/*.js` `KF.define.defaults.dur`.
 */
export function buildDefaultComponentDurs(
  studioRoot: string = DEFAULT_STUDIO_ROOT,
  options?: { refresh?: boolean },
): Record<string, number> {
  const meta = loadUiLibComponentMetaMap(studioRoot, options);
  const out: Record<string, number> = {};
  for (const [id, info] of meta.entries()) {
    if (typeof info.defaultDur === 'number' && Number.isFinite(info.defaultDur) && info.defaultDur > 0) {
      out[id] = info.defaultDur;
    }
  }
  return out;
}

/**
 * Derives `mediaPolicy: 'required'` and `'optional'` component sets directly from `KF.define`.
 */
export function buildMediaComponentPolicySets(
  studioRoot: string = DEFAULT_STUDIO_ROOT,
  options?: { refresh?: boolean },
): { required: Set<string>; optional: Set<string> } {
  const meta = loadUiLibComponentMetaMap(studioRoot, options);
  const required = new Set<string>();
  const optional = new Set<string>();
  for (const [id, info] of meta.entries()) {
    if (info.mediaPolicy === 'required') required.add(id);
    else if (info.mediaPolicy === 'optional') optional.add(id);
  }
  return { required, optional };
}

/**
 * Reads optional promoted-component metadata persisted by `promote-component`.
 */
export function loadPromotedComponentEntries(
  studioRoot: string = DEFAULT_STUDIO_ROOT,
): ComponentSemanticEntry[] {
  const regPath = path.join(path.resolve(studioRoot), PROMOTED_REGISTRY_REL_PATH);
  if (!fs.existsSync(regPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(regPath, 'utf8')) as unknown;
    const list = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object' && Array.isArray((raw as { components?: unknown }).components)
        ? (raw as { components: unknown[] }).components
        : [];
    const out: ComponentSemanticEntry[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== 'string' || !r.id.trim()) continue;
      const rawCat = typeof r.category === 'string' && VALID_CATEGORIES.has(r.category)
        ? (r.category as ComponentCategory)
        : 'info';
      out.push({
        id: r.id.trim(),
        mode: 'library',
        category: rawCat,
        summary: typeof r.summary === 'string' && r.summary.trim() ? r.summary.trim() : r.id.trim(),
        ...(Array.isArray(r.semantics) && r.semantics.length > 0
          ? { semantics: r.semantics.map(String) }
          : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Persists metadata for a promoted component into `ui-lib/promoted-registry.json`
 * so `brief`, `catalog`, `inspect`, and `validate` recognize it immediately without editing TS source files.
 */
export function registerPromotedComponentMeta(
  studioRoot: string,
  entry: ComponentSemanticEntry,
): string {
  const regPath = path.join(path.resolve(studioRoot), PROMOTED_REGISTRY_REL_PATH);
  const existing = loadPromotedComponentEntries(studioRoot).filter((e) => e.id !== entry.id);
  existing.push(entry);
  existing.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(
    regPath,
    JSON.stringify({ version: '1.0', components: existing }, null, 2) + '\n',
    'utf8',
  );
  clearUiLibRegistryCache(studioRoot);
  return regPath;
}

/**
 * Returns the live unified component registry derived directly from `ui-lib/components/*.js`,
 * `ui-lib/INDEX.md`, and `ui-lib/promoted-registry.json` (zero hardcoded component array).
 */
export function getUnifiedSemanticCatalog(
  studioRoot: string = DEFAULT_STUDIO_ROOT,
  options?: { refresh?: boolean },
): ComponentSemanticEntry[] {
  const indexEntries = parseUiLibIndexEntries(studioRoot);
  const promotedById = new Map(loadPromotedComponentEntries(studioRoot).map((e) => [e.id, e]));
  const liveMeta = loadUiLibComponentMetaMap(studioRoot, options);

  const byId = new Map<string, ComponentSemanticEntry>();
  for (const [id, info] of liveMeta.entries()) {
    const idx = indexEntries.get(id);
    const promoted = promotedById.get(id);
    const isMedia = info.mediaPolicy === 'required';
    const category: ComponentCategory =
      idx?.category ?? promoted?.category ?? (isMedia ? 'media' : 'info');
    const summary =
      idx?.desc ??
      promoted?.summary ??
      info.doc.split('\n')[0]?.trim().slice(0, 80) ??
      id;

    byId.set(id, {
      id,
      mode: 'library',
      category,
      summary,
      ...(promoted?.semantics ? { semantics: promoted.semantics } : {}),
    });
  }

  for (const [id, promoted] of promotedById.entries()) {
    if (!byId.has(id)) byId.set(id, promoted);
  }

  const catRank = new Map(CATEGORY_ORDER.map((c, i) => [c, i]));
  return Array.from(byId.values()).sort((a, b) => {
    const catDiff = (catRank.get(a.category) ?? 99) - (catRank.get(b.category) ?? 99);
    if (catDiff !== 0) return catDiff;
    const ordA = indexEntries.get(a.id)?.order ?? 9999;
    const ordB = indexEntries.get(b.id)?.order ?? 9999;
    if (ordA !== ordB) return ordA - ordB;
    return a.id.localeCompare(b.id);
  });
}

export interface UiLibCatalogParityReport {
  totalComponents: number;
  missingInIndex: string[];
  missingInPreview: string[];
  missingInRegistry: string[];
  pass: boolean;
}

/**
 * Verifies 1:1 parity across `ui-lib/components/*.js`, `ui-lib/INDEX.md`, `ui-lib/preview.html`,
 * and the live component registry.
 */
export function auditUiLibCatalogParity(
  studioRoot: string = DEFAULT_STUDIO_ROOT,
): UiLibCatalogParityReport {
  const rootKey = path.resolve(studioRoot);
  const compDir = path.join(rootKey, 'ui-lib', 'components');
  const files = fs.existsSync(compDir)
    ? fs
        .readdirSync(compDir)
        .filter((f) => f.endsWith('.js') && f !== 'sample.js')
        .map((f) => f.slice(0, -3))
        .sort()
    : [];

  const indexSet = new Set(parseUiLibIndexEntries(rootKey).keys());

  const previewPath = path.join(rootKey, 'ui-lib', 'preview.html');
  const previewHtml = fs.existsSync(previewPath) ? fs.readFileSync(previewPath, 'utf8') : '';
  const previewSet = new Set(
    Array.from(previewHtml.matchAll(/components\/([a-z0-9-]+)\.js/g)).map((m) => m[1]!),
  );

  const catalogSet = new Set(
    getUnifiedSemanticCatalog(rootKey, { refresh: true }).map((e) => e.id),
  );

  const missingInIndex = files.filter((id) => !indexSet.has(id));
  const missingInPreview = files.filter((id) => !previewSet.has(id));
  const missingInRegistry = files.filter((id) => !catalogSet.has(id));

  return {
    totalComponents: files.length,
    missingInIndex,
    missingInPreview,
    missingInRegistry,
    pass:
      missingInIndex.length === 0 &&
      missingInPreview.length === 0 &&
      missingInRegistry.length === 0,
  };
}
