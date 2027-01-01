import fs from 'node:fs';
import path from 'node:path';
import {
  buildComponentCatalogEntries,
  filterComponentCatalog,
  formatCatalogListMarkdown,
  formatComponentCatalogMarkdown,
  formatInspectMarkdown,
  getCrossEpisodeCooldownComponents,
  inspectCatalogItems,
  listAllCatalogEntries,
  loadChannelProfile,
  searchCatalog,
} from '../../packages/compiler/src/index.ts';
import { STUDIO_ROOT } from './context.mjs';

export function handleInspectCommand(cmd, positional, flags) {
  if (cmd === 'catalog') {
    const channelProfile = loadChannelProfile(STUDIO_ROOT);
    const cooldown = getCrossEpisodeCooldownComponents(channelProfile);
    const allEntries = buildComponentCatalogEntries({
      studioRoot: STUDIO_ROOT,
      componentTiers: channelProfile.componentTiers,
      crossEpisodeCooldown: cooldown,
    });
    const rawTier = typeof flags.tier === 'string' ? flags.tier.trim().toLowerCase() : 'core';
    const validTiers = new Set(['core', 'all', 'signature', 'preferred', 'unset', 'caution', 'banned']);
    const tierFilter = validTiers.has(rawTier) ? rawTier : 'core';
    const category = typeof flags.category === 'string' ? flags.category : undefined;
    const rawSlot = typeof flags.slot === 'string' ? flags.slot.trim().toLowerCase() : undefined;
    const slot = rawSlot === 'narrow' || rawSlot === 'standard' || rawSlot === 'wide' ? rawSlot : undefined;
    const rawMedia = typeof flags.media === 'string' ? flags.media.trim().toLowerCase() : undefined;
    const media = rawMedia === 'none' || rawMedia === 'optional' || rawMedia === 'required' ? rawMedia : undefined;
    const query =
      typeof flags.search === 'string'
        ? flags.search
        : typeof flags.q === 'string'
          ? flags.q
          : positional[1] && !String(positional[1]).startsWith('--')
            ? String(positional[1])
            : undefined;

    // When filtering by category/slot/media/search without explicit --tier, search across all non-banned entries
    const effectiveTier =
      flags.tier === undefined && (category || slot || media || query) ? 'all' : tierFilter;

    const filtered = filterComponentCatalog(allEntries, {
      tier: effectiveTier,
      category,
      slot,
      media,
      query,
    });
    const totalNonBanned = allEntries.filter((e) => e.tier !== 'banned').length;
    const output = flags.json
      ? JSON.stringify(filtered, null, 2) + '\n'
      : formatComponentCatalogMarkdown(filtered, {
          totalCount: totalNonBanned,
          tierFilter: effectiveTier,
        });

    if (typeof flags.out === 'string' && flags.out.trim()) {
      const outPath = path.resolve(flags.out.trim());
      fs.writeFileSync(outPath, output, 'utf8');
      console.log(`✓ 单源组件目录已写出 -> ${outPath}（${filtered.length}/${totalNonBanned} 个组件）`);
    } else {
      process.stdout.write(output);
    }
    return true;
  }

  if (cmd !== 'inspect') return false;

  const ids = positional.slice(1).filter(Boolean);
  if (typeof flags.alt === 'string') ids.push(flags.alt);
  if (typeof flags.json === 'string') ids.push(flags.json);
  if (typeof flags.compact === 'string') ids.push(flags.compact);
  const searchQuery = typeof flags.search === 'string' ? flags.search : typeof flags.q === 'string' ? flags.q : '';
  const listKind = flags.list;
  const kindFlag = typeof flags.kind === 'string' ? flags.kind : typeof listKind === 'string' ? listKind : undefined;
  const categoryFlag = typeof flags.category === 'string' ? flags.category : undefined;
  const asJson = Boolean(flags.json);
  const includeAlt = Boolean(flags.alt);
  const compact = Boolean(flags.compact);

  if (searchQuery || listKind !== undefined || (ids.length === 0 && (kindFlag || categoryFlag))) {
    const entries = searchCatalog(STUDIO_ROOT, {
      query: searchQuery || undefined,
      kind: kindFlag,
      category: categoryFlag,
      limit: flags.limit ? Number(flags.limit) : undefined,
    });
    if (asJson) {
      console.log(JSON.stringify(entries, null, 2));
    } else if (entries.length === 0) {
      const all = listAllCatalogEntries(STUDIO_ROOT);
      const countBy = (k) => all.filter((e) => e.kind === k).length;
      console.log(
        `未匹配到任何资产；可运行 \`npm run inspect -- --list\` 查看全部 ${all.length} 项（${countBy('library')} 组件 + ${countBy('shared-transition')} 卡槽编排 + ${countBy('transition')} 转场 + ${countBy('slot-effect')} 卡槽出入场 + ${countBy('camera-move')} 推拉运镜 + ${countBy('speaker-layout')} 机位）。`,
      );
    } else {
      process.stdout.write(formatCatalogListMarkdown(entries));
    }
    return true;
  }

  if (ids.length === 0) {
    console.log(
      [
        '用法：npm run inspect -- <id1> [id2 ...] [--compact] [--alt] [--json]',
        '      npm run inspect -- --search <关键词> [--kind library|shared|transition|slot-effect|camera-move|layout]',
        '      npm run inspect -- --list [library|shared|transition|slot-effect|camera-move|layout] [--category <分类>]',
        '',
        '示例：',
        '  npm run inspect -- zoom-into-target flip-to-next extract-box demote-backdrop annotations',
        '  npm run inspect -- crashZoom scroll-brake swap',
        '  npm run inspect -- camera-move:crash-zoom-punch slot-effect:crash-zoom-punch',
        '  npm run inspect -- --search 匹配切',
        '  npm run inspect -- --list shared',
      ].join('\n'),
    );
    return true;
  }

  const results = inspectCatalogItems(STUDIO_ROOT, ids);
  if (asJson) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    process.stdout.write(formatInspectMarkdown(results, { includeAlt, compact }));
  }

  if (results.every((r) => !r.found)) {
    process.exit(1);
  }
  return true;
}
