#!/usr/bin/env node
/**
 * Promotes a validated AI-authored custom component from
 * projects/<projectId>/custom-components/<name>.{css,js} into the official
 * ui-lib/components/ library, updates ui-lib/INDEX.md (+1 line) and ui-lib/preview.html.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveProjectDir } from '../../../../packages/compiler/src/fs-utils.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '../../../..');

const [projectId, compName, oneLineDesc] = process.argv.slice(2);
if (!projectId || !compName || !oneLineDesc) {
  console.error('用法: npm run promote-component -- <projectId> <component-name> "<何时用的一句话索引>"');
  process.exit(1);
}

if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(compName)) {
  console.error(`组件名必须是小写 slug，收到：${compName}`);
  process.exit(1);
}

const srcDir = path.join(resolveProjectDir(STUDIO_ROOT, projectId), 'custom-components');
const srcCss = path.join(srcDir, `${compName}.css`);
const srcJs = path.join(srcDir, `${compName}.js`);

if (!fs.existsSync(srcCss) || !fs.existsSync(srcJs)) {
  console.error(`找不到项目自绘组件：${srcCss} 与 ${srcJs}`);
  process.exit(1);
}

const dstCss = path.join(STUDIO_ROOT, 'ui-lib', 'components', `${compName}.css`);
const dstJs = path.join(STUDIO_ROOT, 'ui-lib', 'components', `${compName}.js`);
if (fs.existsSync(dstCss) || fs.existsSync(dstJs)) {
  console.error(`ui-lib 中已存在同名组件：${compName}`);
  process.exit(1);
}

// Validate first
execFileSync(
  process.execPath,
  ['--import', 'tsx', path.join(__dirname, 'validate_project.mjs'), '--project', projectId],
  { stdio: 'inherit' },
);

fs.copyFileSync(srcCss, dstCss);
fs.copyFileSync(srcJs, dstJs);

// Append 1 line to ui-lib/INDEX.md
const indexPath = path.join(STUDIO_ROOT, 'ui-lib', 'INDEX.md');
const indexContent = fs.readFileSync(indexPath, 'utf8');
const anchor = '验证桩 `sample`';
if (indexContent.includes(anchor)) {
  const updated = indexContent.replace(anchor, `- \`${compName}\` — ${oneLineDesc}\n\n${anchor}`);
  fs.writeFileSync(indexPath, updated, 'utf8');
}

// Append <link> and <script> right before sample in ui-lib/preview.html
const previewPath = path.join(STUDIO_ROOT, 'ui-lib', 'preview.html');
let previewHtml = fs.readFileSync(previewPath, 'utf8');
previewHtml = previewHtml.replace(
  '  <link rel="stylesheet" href="components/sample.css">',
  `  <link rel="stylesheet" href="components/${compName}.css">\n  <link rel="stylesheet" href="components/sample.css">`,
);
previewHtml = previewHtml.replace(
  '  <script src="components/sample.js"></script>',
  `  <script src="components/${compName}.js"></script>\n  <script src="components/sample.js"></script>`,
);
fs.writeFileSync(previewPath, previewHtml, 'utf8');

console.log(`✓ 组件 "${compName}" 已通过质检并沉淀入 ui-lib/components/，INDEX.md 与 preview.html 已同步更新！`);
