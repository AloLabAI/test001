import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  SHARED_TRANSITION_SPECS,
  buildEpisodeBrief,
  formatEpisodeBriefMarkdown,
  formatInspectMarkdown,
  inspectCatalogItem,
  inspectCatalogItems,
  listAllCatalogEntries,
  searchCatalog,
} from '@studio/compiler';
import { TranscriptFileSchema } from '@studio/schema';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '..');

test('Batch 20-1: Catalog inspector covers all 91 unified ui-lib components (incl. 4 media-* & 9 optional hybrids) and slot choreography specs', () => {
  const all = listAllCatalogEntries(STUDIO_ROOT);
  const libraries = all.filter((e) => e.kind === 'library');
  const shared = all.filter((e) => e.kind === 'shared-transition');

  // Verify 1:1 parity with ui-lib/components/*.js (excluding sample.js)
  const uiLibFiles = fs
    .readdirSync(path.join(STUDIO_ROOT, 'ui-lib', 'components'))
    .filter((f) => f.endsWith('.js') && f !== 'sample.js');
  assert.equal(libraries.length, uiLibFiles.length, `expected ${uiLibFiles.length} ui-lib entries`);
  assert.ok(libraries.length >= 91, `expected >= 91 ui-lib components, got ${libraries.length}`);

  // Every ui-lib component must have non-empty doc, explicit 不适用 guidance, variants, defaultDur, and copyable example
  for (const lib of libraries) {
    assert.ok(lib.doc.trim().length > 40, `${lib.id} missing doc`);
    assert.match(lib.doc, /不适用|不用|别用|不宜|避免|不要用/, `${lib.id} doc missing 不适用/anti-pattern rule`);
    assert.ok(Array.isArray(lib.variants) && lib.variants.length > 0, `${lib.id} missing variants`);
    assert.ok(lib.defaultDur > 0, `${lib.id} missing positive defaultDur`);
    assert.equal(lib.example.mode, 'library', `${lib.id} example mode`);
    assert.equal(lib.example.componentId, lib.id, `${lib.id} example componentId`);
  }

  // Verify all 4 first-class media-* components carry mediaPolicy: 'required' & hybrid components carry 'optional'
  const requiredMedia = libraries.filter((l) => l.mediaPolicy === 'required');
  const optionalMedia = libraries.filter((l) => l.mediaPolicy === 'optional');
  assert.deepEqual(
    requiredMedia.map((l) => l.id).sort(),
    ['media-crash-zoom', 'media-grid-hero', 'media-live-bento', 'media-stage'],
  );
  assert.ok(optionalMedia.length >= 10, `expected >= 10 optional hybrids, got ${optionalMedia.length}`);
  assert.ok(optionalMedia.some((l) => l.id === 'drift-wall'), 'drift-wall must register as optional media hybrid');
  assert.equal(SHARED_TRANSITION_SPECS.length, 10);
  assert.equal(shared.length, 9);
});

test('Batch 20-2: Alias resolution, synonym search without notFor false positives, and typo suggestions', () => {
  // Aliases & prefixed queries
  const aliasCases: Array<[string, string]> = [
    ['crashZoom', 'media-crash-zoom'],
    ['crash-zoom-punch', 'media-crash-zoom'],
    ['tiltReveal', 'media-stage'],
    ['gridToHero', 'media-grid-hero'],
    ['liveBento', 'media-live-bento'],
    ['shared:flip-to-next', 'flip-to-next'],
    ['library:card-flip-reveal', 'card-flip-reveal'],
    ['stage-annotations', 'annotations'],
  ];
  for (const [query, expectedId] of aliasCases) {
    const res = inspectCatalogItem(STUDIO_ROOT, query);
    assert.equal(res.found, true, `alias "${query}" should resolve`);
    assert.equal(res.entry?.id, expectedId, `alias "${query}" should resolve to ${expectedId}`);
  }

  // Synonym search for 时间线 returns timeline family, NOT iteration-loop
  const timelineHits = searchCatalog(STUDIO_ROOT, { query: '时间线' });
  const timelineIds = timelineHits.map((e) => e.id);
  assert.ok(timelineIds.includes('timeline-scan'), 'should find timeline-scan');
  assert.ok(timelineIds.includes('timeline-travel'), 'should find timeline-travel');
  assert.ok(!timelineIds.includes('iteration-loop'), 'must not falsely match 不适用 clause of iteration-loop');

  // Kind filter works across shared / library
  assert.equal(searchCatalog(STUDIO_ROOT, { kind: 'shared' }).length, 9);
  assert.ok(searchCatalog(STUDIO_ROOT, { kind: 'library' }).length >= 91);

  // Unknown query returns helpful suggestions
  const miss = inspectCatalogItem(STUDIO_ROOT, 'media-crash-zom');
  assert.equal(miss.found, false);
  assert.ok(miss.suggestions && miss.suggestions.includes('media-crash-zoom'), 'typo should suggest media-crash-zoom');

  // Compact markdown formatting for 3 heterogeneous items stays lean (< 6.5 KB)
  const batch = inspectCatalogItems(STUDIO_ROOT, ['crashZoom', 'scroll-brake', 'flip-to-next']);
  const md = formatInspectMarkdown(batch);
  assert.ok(md.includes('### `media-crash-zoom` · [ui-lib 组件]'));
  assert.ok(md.includes('### `scroll-brake` · [ui-lib 组件]'));
  assert.ok(md.includes('### `flip-to-next` · [卡槽编排与标注]'));
  assert.ok(Buffer.byteLength(md, 'utf8') < 6500, `expected compact markdown (<6.5KB), got ${Buffer.byteLength(md, 'utf8')}B`);
});

test('Batch 20-3: CLI inspect & catalog commands, brief quick-inspect guidance, and Skill knowledge layer integrity', () => {
  // 1. CLI end-to-end execution
  const cliRes = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'cli/studio.mjs', 'inspect', 'crashZoom', 'scan-verify', 'flip-to-next', '--json'],
    { cwd: STUDIO_ROOT, encoding: 'utf8' },
  );
  assert.equal(cliRes.status, 0, `inspect CLI failed: ${cliRes.stderr}`);
  const parsed = JSON.parse(cliRes.stdout);
  assert.equal(parsed.length, 3);
  assert.deepEqual(
    parsed.map((r: any) => r.entry.id),
    ['media-crash-zoom', 'scan-verify', 'flip-to-next'],
  );

  // 2. Episode brief markdown guides directors to `npm run inspect -- ... --compact` and `npm run catalog`
  const transcript = TranscriptFileSchema.parse({
    projectId: 'test-ep',
    sourceSrt: 'demo.srt',
    durationSec: 12,
    cues: [
      { index: 1, startSec: 0, endSec: 4, text: '看这张网页后台截图，盯紧这个核心模块直接点名急推' },
      { index: 2, startSec: 4, endSec: 8, text: '从 20 条暴涨到 90 条，这完全是数量级压扁式的效率提升' },
      { index: 3, startSec: 8, endSec: 12, text: '大家如果喜欢记得评论区聊聊，下期见' },
    ],
  });
  const brief = buildEpisodeBrief({ projectId: 'test-ep', studioRoot: STUDIO_ROOT, transcript });
  const md = formatEpisodeBriefMarkdown(brief);
  assert.match(md, /npm run inspect --/);
  assert.match(md, /npm run catalog --/);

  // 3. Consolidated Skill knowledge docs exist and legacy redundant docs are retired
  const skillMd = fs.readFileSync(
    path.join(STUDIO_ROOT, '.agents/skills/talking-head-editor/SKILL.md'),
    'utf8',
  );
  const playbookMd = fs.readFileSync(
    path.join(STUDIO_ROOT, '.agents/skills/talking-head-editor/references/director-playbook.md'),
    'utf8',
  );
  const indexMd = fs.readFileSync(path.join(STUDIO_ROOT, 'ui-lib/INDEX.md'), 'utf8');

  for (const retired of [
    'primitives-index.md',
    'media-cameras.md',
    'composition-recipes.md',
    'rhetoric-routing.md',
    'component-selection-policy.md',
  ]) {
    assert.equal(
      fs.existsSync(path.join(STUDIO_ROOT, '.agents/skills/talking-head-editor/references', retired)),
      false,
      `${retired} must be retired`,
    );
  }
  assert.match(skillMd, /npm run brief --/);
  assert.match(skillMd, /npm run inspect --/);
  assert.match(playbookMd, /R0–R6 构图配方骨架/);
  assert.match(playbookMd, /12 类口播修辞/);
  for (const id of ['media-stage', 'media-crash-zoom', 'media-grid-hero', 'media-live-bento']) {
    assert.ok(indexMd.includes(`\`${id}\``), `ui-lib/INDEX.md missing ${id}`);
  }
});
