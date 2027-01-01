#!/usr/bin/env node
/**
 * Quality Gate: Runs Zod schema checks + token-lint (zero raw colors/fonts or
 * banned browser APIs in components) + commercial license-guard (zero Remotion,
 * zero unauthorized GSAP in default MIT output).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  ProjectConfigSchema,
  RoughCutMapSchema,
  RoughCutPlanSchema,
  StoryboardSchema,
  TimelineSchema,
  TranscriptFileSchema,
} from '../../packages/schema/src/index.ts';
import {
  formatDisplayPath,
  resolveProjectDir,
  resolveProjectsDir,
} from '../../packages/compiler/src/fs-utils.ts';
import { auditMediaFrameMaxPush } from '../../packages/compiler/src/image-probe.ts';
import { loadChannelProfile } from '../../packages/compiler/src/channel-brain.ts';
import { validateStoryboardComponents } from '../../packages/compiler/src/component-contract-check.ts';
import { auditUiLibCatalogParity } from '../../packages/compiler/src/component-registry.ts';
import { lintStoryboard } from '../../packages/compiler/src/storyboard-lint.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = path.resolve(__dirname, '../..');

const errors = [];
const warnings = [];

function checkCssTokens(filePath) {
  const rel = formatDisplayPath(STUDIO_ROOT, filePath);
  const css = fs.readFileSync(filePath, 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');

  if (/#[0-9a-fA-F]{3,8}\b/.test(stripped)) {
    errors.push(`[token-lint] ${rel}: 禁止硬编码十六进制色值，请使用 var(--kf-color-*)`);
  }
  if (/\b(?:rgba?|hsla?)\s*\(/i.test(stripped)) {
    errors.push(`[token-lint] ${rel}: 禁止硬编码 rgb()/rgba()/hsl() 色值，请使用 color-mix(in srgb, var(--kf-color-*) N%, transparent)`);
  }
  if (/@keyframes\b/i.test(stripped)) {
    errors.push(`[token-lint] ${rel}: 禁止 CSS @keyframes，动效必须由外部 tl 确定性驱动`);
  }
  const fontDecls = stripped.match(/font-family\s*:[^;]+;/gi) || [];
  for (const decl of fontDecls) {
    if (!decl.includes('var(--kf-font-')) {
      errors.push(`[token-lint] ${rel}: 禁止硬编码字体 "${decl.trim()}"，请使用 var(--kf-font-*)`);
    }
  }
}

function checkComponentJs(filePath) {
  const rel = formatDisplayPath(STUDIO_ROOT, filePath);
  const js = fs.readFileSync(filePath, 'utf8');
  const stripped = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  const banned = [
    { re: /\brequestAnimationFrame\b/, msg: '禁止 requestAnimationFrame' },
    { re: /\bsetTimeout\b|\bsetInterval\b/, msg: '禁止 setTimeout / setInterval' },
    { re: /\bMath\.random\s*\(/, msg: '禁止 Math.random()（破坏确定性）' },
    { re: /\bDate\.now\s*\(/, msg: '禁止 Date.now()（破坏确定性）' },
    { re: /\bfetch\s*\(/, msg: '禁止 fetch()（组件必须离线可用）' },
    { re: /\bgsap\.(?:timeline|set|to|from|fromTo)\b/, msg: '禁止直接调用全局 gsap.*，必须使用外部传入的 tl' },
    {
      re: /\.el\s*\(\s*['"][^'"]+['"]\s*,\s*['"][^'"]*\bkf-/,
      msg: 'ctx.el() 会自动为每个空格分隔的后缀加 kf-<name>- 前缀，第二参数严禁手写 kf- 前缀（会导致重复前缀样式失效）',
    },
  ];
  for (const rule of banned) {
    if (rule.re.test(stripped)) {
      errors.push(`[component-lint] ${rel}: ${rule.msg}`);
    }
  }
  if (!/\bKF\.define\s*\(/.test(stripped)) {
    errors.push(`[component-lint] ${rel}: 必须通过 KF.define(...) 注册组件`);
  }
}

function checkLicenseGuard() {
  const pkgPath = path.join(STUDIO_ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const allDeps = {
    ...(pkg.dependencies || {}),
    ...(pkg.devDependencies || {}),
  };
  for (const dep of Object.keys(allDeps)) {
    if (dep.includes('remotion') || dep === 'gsap' || dep.startsWith('@gsap/')) {
      errors.push(`[license-guard] package.json 禁止引入存在商业限制的依赖: ${dep}`);
    }
  }
}

const BANNED_UILIB_MEDIA_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.mp4',
  '.mov',
  '.mkv',
  '.webm',
  '.wav',
  '.mp3',
  '.m4a',
]);

function checkNoMediaInUiLib(dirPath) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      checkNoMediaInUiLib(full);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (BANNED_UILIB_MEDIA_EXTS.has(ext)) {
        errors.push(`[ui-lib-media-guard] ${formatDisplayPath(STUDIO_ROOT, full)}: ui-lib 严禁内嵌图片/视频/音频文件（组件可通过可选 *Src props 引用项目外置素材）`);
      }
    }
  }
}

function checkRuntimeScriptSyntax(filePath) {
  if (!fs.existsSync(filePath)) return;
  try {
    new vm.Script(fs.readFileSync(filePath, 'utf8'), { filename: path.basename(filePath) });
  } catch (err) {
    errors.push(`[runtime-syntax] ${formatDisplayPath(STUDIO_ROOT, filePath)}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function validateUiLib() {
  const uiLibRoot = path.join(STUDIO_ROOT, 'ui-lib');
  if (fs.existsSync(uiLibRoot)) {
    checkNoMediaInUiLib(uiLibRoot);
  }
  const compDir = path.join(uiLibRoot, 'components');
  if (!fs.existsSync(compDir)) {
    errors.push('[ui-lib] 找不到 ui-lib/components 目录');
    return;
  }
  for (const file of fs.readdirSync(compDir)) {
    if (file === '.DS_Store') continue;
    const full = path.join(compDir, file);
    if (fs.statSync(full).isDirectory()) continue;
    if (file.endsWith('.css')) checkCssTokens(full);
    if (file.endsWith('.js')) checkComponentJs(full);
  }
  const parity = auditUiLibCatalogParity(STUDIO_ROOT);
  if (parity.missingInIndex.length > 0) {
    errors.push(`[ui-lib-parity] ui-lib/INDEX.md 缺少组件条目：${parity.missingInIndex.join(', ')}`);
  }
  if (parity.missingInPreview.length > 0) {
    errors.push(`[ui-lib-parity] ui-lib/preview.html 缺少组件引用：${parity.missingInPreview.join(', ')}`);
  }
  if (parity.missingInRegistry.length > 0) {
    errors.push(`[ui-lib-parity] 组件元数据注册表缺少条目：${parity.missingInRegistry.join(', ')}`);
  }
}

function validateProject(projectId, options = {}) {
  const pDir = resolveProjectDir(STUDIO_ROOT, projectId);
  if (!fs.existsSync(pDir)) {
    errors.push(`[project] 不存在项目目录：${formatDisplayPath(STUDIO_ROOT, pDir)}`);
    return;
  }

  const checkJson = (filename, schema, required = false) => {
    const full = path.join(pDir, filename);
    if (!fs.existsSync(full)) {
      if (required) errors.push(`[project:${projectId}] 缺少必填文件 ${filename}`);
      return null;
    }
    try {
      return schema.parse(JSON.parse(fs.readFileSync(full, 'utf8')));
    } catch (err) {
      errors.push(`[schema:${projectId}/${filename}] ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  };

  const hasRoughCutPlan = fs.existsSync(path.join(pDir, 'rough-cut', 'cut-plan.json'));
  const hasProjectJson = fs.existsSync(path.join(pDir, 'project.json'));
  const proj = checkJson('project.json', ProjectConfigSchema, !hasRoughCutPlan);
  const tr = checkJson('transcript.json', TranscriptFileSchema, false);
  const sb = checkJson('storyboard.json', StoryboardSchema, false);
  const tl = checkJson('timeline.json', TimelineSchema, false);
  checkJson(path.join('rough-cut', 'cut-plan.json'), RoughCutPlanSchema, false);
  checkJson(path.join('rough-cut', 'cut-map.json'), RoughCutMapSchema, false);
  if (!hasProjectJson && hasRoughCutPlan) {
    return;
  }

  if (sb) {
    for (const pushWarn of auditMediaFrameMaxPush(pDir, sb)) {
      warnings.push(`[maxPush:${projectId}] ${pushWarn.message}`);
    }
    const sbLint = lintStoryboard(sb, {
      project: proj,
      projectDir: pDir,
      transcript: tr,
      disabledLayouts: options.disabledLayouts,
      disabledLayoutLevel: options.disabledLayoutLevel ?? 'error',
      componentTiers: options.componentTiers,
      bannedComponentLevel: options.disabledLayoutLevel ?? 'error',
    });
    for (const err of sbLint.errors) {
      errors.push(`[storyboard-lint:${projectId}:${err.kind}] ${err.message}`);
    }
    for (const warn of sbLint.warnings) {
      warnings.push(`[storyboard-lint:${projectId}:${warn.kind}] ${warn.message}`);
    }
    const compContract = validateStoryboardComponents(STUDIO_ROOT, sb);
    for (const err of compContract.errors) {
      errors.push(`[component-contract:${projectId}:${err.kind}] ${err.message}`);
    }
    for (const warn of compContract.warnings) {
      warnings.push(`[component-contract:${projectId}:${warn.kind}] ${warn.message}`);
    }
  }

  // Check custom-components if present
  const customDir = path.join(pDir, 'custom-components');
  if (fs.existsSync(customDir)) {
    for (const file of fs.readdirSync(customDir)) {
      const full = path.join(customDir, file);
      if (file.endsWith('.css')) checkCssTokens(full);
      if (file.endsWith('.js')) checkComponentJs(full);
    }
  }

  // If compiled in MIT mode, verify zero gsap.min.js leaked into dist-hf
  const distHtml = path.join(pDir, 'dist-hf', 'index.html');
  if (tl && tl.motionEngine === 'mit' && fs.existsSync(distHtml)) {
    const html = fs.readFileSync(distHtml, 'utf8');
    if (html.includes('gsap.min.js')) {
      errors.push(`[license-guard:${projectId}] MIT 模式产物 dist-hf/index.html 不应包含 gsap.min.js`);
    }
  }
}

// Parse CLI args
const argv = process.argv.slice(2);
const projectIdx = argv.indexOf('--project');
const targetProject = projectIdx >= 0 ? argv[projectIdx + 1] : null;

function validateRuntimeDir(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      validateRuntimeDir(full);
    } else if (entry.name.endsWith('.css')) {
      checkCssTokens(full);
    } else if (entry.name.endsWith('.js')) {
      checkRuntimeScriptSyntax(full);
    }
  }
}

checkLicenseGuard();
validateUiLib();
validateRuntimeDir(path.join(STUDIO_ROOT, 'packages', 'runtime'));

const channelProfile = loadChannelProfile(STUDIO_ROOT);
const disabledLayouts = channelProfile.disabledLayouts ?? [];
const componentTiers = channelProfile.componentTiers;

if (targetProject) {
  validateProject(targetProject, {
    disabledLayouts,
    disabledLayoutLevel: 'error',
    componentTiers,
  });
} else {
  const projectsRoot = resolveProjectsDir(STUDIO_ROOT);
  if (fs.existsSync(projectsRoot)) {
    for (const entry of fs.readdirSync(projectsRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.startsWith('_')) {
        validateProject(entry.name, {
          disabledLayouts,
          disabledLayoutLevel: 'warning',
          componentTiers,
        });
      }
    }
  }
}

const verboseWarnings = argv.includes('--verbose');
if (targetProject || verboseWarnings || warnings.length <= 8) {
  for (const w of warnings) {
    console.warn(w);
  }
} else {
  const byProj = new Map();
  for (const w of warnings) {
    const m = /^\[[^:\]]+:([^:\]]+)/.exec(w);
    const key = m ? m[1] : 'global';
    byProj.set(key, (byProj.get(key) ?? 0) + 1);
  }
  const summary = Array.from(byProj.entries())
    .map(([k, n]) => `${k}(${n})`)
    .join(', ');
  console.warn(
    `⚠️ 全仓共 ${warnings.length} 条非阻断告警（${summary}）；单项目排查请用 npm run validate -- <projectId>，查看明细加 --verbose`,
  );
}

const strictMode = argv.includes('--strict');
if (strictMode && warnings.length > 0) {
  errors.push(...warnings.map((w) => `[strict] ${w}`));
}

if (errors.length > 0) {
  console.error(`\n✗ 校验失败（共 ${errors.length} 项错误）：`);
  for (const e of errors) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}

console.log('✓ 全部校验通过（Zod Schema + token-lint + component-lint + license-guard）');
