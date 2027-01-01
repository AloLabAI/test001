import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveProjectDir } from '../../packages/compiler/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const STUDIO_ROOT = path.resolve(__dirname, '../..');
export const HF_BIN = path.join(STUDIO_ROOT, 'node_modules', '.bin', 'hyperframes');
export const CLI_TOOLS = path.join(STUDIO_ROOT, 'cli', 'tools');

const STRICT_BOOLEAN_FLAGS = new Set([
  'all',
  'strict',
  'verbose',
  'force',
  'approve',
  'unapprove',
  'legacy',
  'full-conform',
  'no-proxies',
  'no-render-cache',
  'no-audio-mix',
  'no-type-scale',
  'no-snapshot',
  'include-unused-primitives',
  'allow-disabled-layouts',
  'from-timeline',
  'from-rough-cut',
  'from-snapshots',
  'downscale-1080p',
  'include-demos',
  'record-video',
  'seam-asr',
  'apply',
  'hw',
  'fix-vfr',
  'dry',
  'compact',
  'alt',
]);

const OPTIONAL_LIST_KINDS = new Set([
  'library',
  'shared',
  'shared-transition',
  'transition',
  'slot-effect',
  'camera-move',
  'layout',
  'speaker-layout',
]);

export function parseArgs(argv) {
  const positional = [];
  const flags = {};
  let afterDoubleDash = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (afterDoubleDash) {
      positional.push(arg);
      continue;
    }
    if (arg === '--') {
      afterDoubleDash = true;
      continue;
    }
    if (arg.startsWith('--') && arg.length > 2) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx > 2) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        flags[key] = val === '' ? true : val;
        continue;
      }

      const key = arg.slice(2);
      if (STRICT_BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }

      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
        continue;
      }

      // Dual-mode flags: only consume next token when it matches expected value shape
      if (key === 'json') {
        const trimmed = next.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
        continue;
      }
      if (key === 'list') {
        if (OPTIONAL_LIST_KINDS.has(next.toLowerCase())) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
        continue;
      }
      if (key === 'post-mix') {
        if (/[/.\\]|\.(?:mp4|mov|mkv|wav|mp3|m4a)$/i.test(next)) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
        continue;
      }

      flags[key] = next;
      i += 1;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

export function projectPath(projectId) {
  if (!projectId) {
    console.error('请指定 <projectId>，例如：npm run compile -- ep01');
    process.exit(1);
  }
  return resolveProjectDir(STUDIO_ROOT, projectId);
}

export function runSubcommand(bin, args, cwd = STUDIO_ROOT) {
  const res = spawnSync(bin, args, { cwd, stdio: 'inherit' });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

export function listPromotableCustomComponents(projectDir, studioRoot = STUDIO_ROOT) {
  const customDir = path.join(projectDir, 'custom-components');
  if (!fs.existsSync(customDir)) return [];
  const uiLibCompDir = path.join(studioRoot, 'ui-lib', 'components');
  const slugs = [];
  for (const entry of fs.readdirSync(customDir)) {
    if (!entry.endsWith('.js')) continue;
    const slug = entry.slice(0, -3);
    if (!fs.existsSync(path.join(uiLibCompDir, `${slug}.js`))) {
      slugs.push(slug);
    }
  }
  return slugs.sort();
}

export function printPromotableHints(pid, projectDir, studioRoot = STUDIO_ROOT) {
  const slugs = listPromotableCustomComponents(projectDir, studioRoot);
  if (slugs.length === 0) return;
  console.log(`\n  💡 可沉淀自绘组件（需你明确确认后再执行入库）：`);
  for (const slug of slugs) {
    console.log(`     npm run promote-component -- ${pid} ${slug} "<何时用的一句话索引>"`);
  }
}
