import {
  formatCatalogListMarkdown,
  formatInspectMarkdown,
  inspectCatalogItems,
  searchCatalog,
} from '../../packages/compiler/src/index.ts';
import { STUDIO_ROOT } from './context.mjs';

export function handleInspectCommand(cmd, positional, flags) {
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
      console.log(
        '未匹配到任何资产；可运行 `npm run inspect -- --list` 查看全部 175 项（85 组件 + 17 积木 + 18 相机 + 6 匹配切 + 4 转场 + 23 卡槽出入场 + 9 推拉运镜 + 13 机位）。',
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
        '      npm run inspect -- --search <关键词> [--kind library|camera|shared|transition|slot-effect|camera-move|layout]',
        '      npm run inspect -- --list [library|camera|shared|transition|slot-effect|camera-move|layout] [--category <分类>]',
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
