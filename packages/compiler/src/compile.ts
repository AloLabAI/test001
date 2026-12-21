import fs from 'node:fs';
import path from 'node:path';
import { TimelineSchema, type Timeline } from '@studio/schema';
import { buildCameraSchedule, emitARollCameraScript } from './aroll-camera.ts';
import { emitMediaFrameScript } from './media-frame.ts';
import { emitPreviewToolbarScript } from './preview-toolbar.ts';
import { copyFileFast } from './fs-utils.ts';
import { emitStageCss } from './stage-css.ts';
import { resolveSlotRect } from './slot-layout.ts';
import { emitSlotMountChoreographyScript } from './slot-effects.ts';
import { emitFilmTextureScript, emitSubtitleRuntimeScript } from './runtime-scripts.ts';

export interface CompileOptions {
  studioRoot: string;
  projectDir: string;
  timeline: Timeline;
  motionEngineOverride?: 'mit' | 'gsap';
  themeOverride?: Timeline['themeId'];
  /** When true, skips bundling kf-primitives.{js,css} if neither custom nor media-frame clips exist */
  omitUnusedPrimitives?: boolean;
}

export interface CompileResult {
  outDir: string;
  indexHtmlPath: string;
  motionEngine: 'mit' | 'gsap';
  themeId: string;
  componentIds: string[];
  customComponentIds: string[];
}

const HEAVY_MEDIA_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.wav', '.mp3', '.m4a']);

function copyRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyRecursive(s, d);
    } else {
      copyFileFast(s, d);
    }
  }
}

function collectAssetReferenceCorpus(timeline: Timeline, projectDir: string): string {
  const chunks: string[] = [JSON.stringify(timeline)];
  const customIds = new Set(
    timeline.bRollTrack.filter((c) => c.mode === 'custom').map((c) => c.componentId),
  );
  for (const compId of customIds) {
    for (const ext of ['.js', '.css']) {
      const p = path.join(projectDir, 'custom-components', `${compId}${ext}`);
      if (fs.existsSync(p)) {
        chunks.push(fs.readFileSync(p, 'utf8'));
      }
    }
  }
  return chunks.join('\n');
}

function copyProjectAssetsFiltered(
  srcDir: string,
  destDir: string,
  aRollSourceResolved: string,
  referenceCorpus: string,
  relPrefix = '',
): boolean {
  let copiedAny = false;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const src = path.join(srcDir, entry.name);
    const dst = path.join(destDir, entry.name);
    const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      if (copyProjectAssetsFiltered(src, dst, aRollSourceResolved, referenceCorpus, relPosix)) {
        copiedAny = true;
      }
      continue;
    }

    if (relPrefix === '' && entry.name === 'a-roll.mp4') continue;
    if (path.resolve(src) === aRollSourceResolved) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (ext === '.srt') continue;
    if (
      HEAVY_MEDIA_EXTS.has(ext) &&
      !referenceCorpus.includes(relPosix) &&
      !referenceCorpus.includes(`assets/${relPosix}`) &&
      !referenceCorpus.includes(entry.name)
    ) {
      continue;
    }

    fs.mkdirSync(destDir, { recursive: true });
    copyFileFast(src, dst);
    copiedAny = true;
  }
  return copiedAny;
}

export function compileTimelineToHyperFrames(options: CompileOptions): CompileResult {
  const parsed = TimelineSchema.parse(options.timeline);
  const motionEngine = options.motionEngineOverride ?? parsed.motionEngine;
  const themeId = options.themeOverride ?? parsed.themeId;

  const outDir = path.join(options.projectDir, 'dist-hf');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'runtime'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'themes'), { recursive: true });

  // 1. Copy A-roll video into dist-hf/assets/a-roll.mp4
  const aRollCandidates = [
    path.resolve(options.projectDir, parsed.aRoll.src),
    path.join(options.projectDir, 'assets', 'a-roll.mp4'),
  ];
  const aRollSource = aRollCandidates.find((p) => fs.existsSync(p));
  if (!aRollSource) {
    throw new Error(`找不到 A-roll 视频文件，请检查路径：${aRollCandidates.join(' 或 ')}`);
  }
  copyFileFast(aRollSource, path.join(outDir, 'assets', 'a-roll.mp4'));

  // 1b. Copy optional 2.5D Depth Sandwich A-roll alpha matte video if configured
  let resolvedMatteRel: string | null = null;
  if (parsed.aRoll.matteSrc) {
    const cleanMatte = parsed.aRoll.matteSrc.replace(/^\/+/, '');
    const matteCandidates = [
      path.resolve(options.projectDir, cleanMatte),
      path.join(options.projectDir, 'assets', path.basename(cleanMatte)),
    ];
    const matteSrcAbs = matteCandidates.find((p) => fs.existsSync(p));
    if (matteSrcAbs) {
      const matteExt = path.extname(matteSrcAbs) || '.webm';
      const matteOutName = `a-roll-matte${matteExt}`;
      copyFileFast(matteSrcAbs, path.join(outDir, 'assets', matteOutName));
      resolvedMatteRel = `assets/${matteOutName}`;
    } else {
      resolvedMatteRel = cleanMatte.startsWith('assets/') ? cleanMatte : `assets/${path.basename(cleanMatte)}`;
    }
  }

  // Copy additional project assets (images/SVGs/pages + referenced media only; skip raw .srt & unreferenced heavy video/audio backups)
  const projectAssetsDir = path.join(options.projectDir, 'assets');
  if (fs.existsSync(projectAssetsDir)) {
    const referenceCorpus = collectAssetReferenceCorpus(parsed, options.projectDir);
    copyProjectAssetsFiltered(
      projectAssetsDir,
      path.join(outDir, 'assets'),
      path.resolve(aRollSource),
      referenceCorpus,
    );
  }

  // 2. Copy ui-lib core (skin/, assets/ fonts, kf.js, and used library components)
  const uiLibSrc = path.join(options.studioRoot, 'ui-lib');
  const uiLibDst = path.join(outDir, 'ui-lib');
  fs.mkdirSync(path.join(uiLibDst, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(uiLibDst, 'components'), { recursive: true });
  copyRecursive(path.join(uiLibSrc, 'skin'), path.join(uiLibDst, 'skin'));
  fs.copyFileSync(path.join(uiLibSrc, 'kf.js'), path.join(uiLibDst, 'kf.js'));

  // Copy ONLY OFL fonts (never copy gsap.min.js unless motionEngine === 'gsap'!)
  for (const file of fs.readdirSync(path.join(uiLibSrc, 'assets'))) {
    if (file === '.DS_Store') continue;
    if (file === 'gsap.min.js' && motionEngine !== 'gsap') continue;
    copyFileFast(path.join(uiLibSrc, 'assets', file), path.join(uiLibDst, 'assets', file));
  }

  // 3. Copy MIT MiniTimeline runtime, reusable MIT visual primitives (optional tree-shaking), and extra theme tokens
  const needsPrimitives =
    !options.omitUnusedPrimitives ||
    parsed.bRollTrack.some((c) => c.mode === 'custom' || c.mode === 'media-frame');
  if (motionEngine === 'mit') {
    fs.copyFileSync(
      path.join(options.studioRoot, 'packages', 'runtime', 'kf-timeline.js'),
      path.join(outDir, 'runtime', 'kf-timeline.js'),
    );
  }
  if (needsPrimitives) {
    fs.copyFileSync(
      path.join(options.studioRoot, 'packages', 'runtime', 'kf-primitives.js'),
      path.join(outDir, 'runtime', 'kf-primitives.js'),
    );
    fs.copyFileSync(
      path.join(options.studioRoot, 'packages', 'runtime', 'kf-primitives.css'),
      path.join(outDir, 'runtime', 'kf-primitives.css'),
    );
  }
  fs.copyFileSync(
    path.join(options.studioRoot, 'packages', 'themes', 'extra-themes.css'),
    path.join(outDir, 'themes', 'extra-themes.css'),
  );

  // 4. Resolve and copy used library components & project custom components
  const libraryCompSet = new Set<string>();
  const customCompSet = new Set<string>();

  for (const clip of parsed.bRollTrack) {
    if (clip.mode === 'library') {
      libraryCompSet.add(clip.componentId);
    } else if (clip.mode === 'custom') {
      customCompSet.add(clip.componentId);
    }
  }

  const componentIds = Array.from(libraryCompSet);
  for (const compId of componentIds) {
    const cssSrc = path.join(uiLibSrc, 'components', `${compId}.css`);
    const jsSrc = path.join(uiLibSrc, 'components', `${compId}.js`);
    if (!fs.existsSync(cssSrc) || !fs.existsSync(jsSrc)) {
      throw new Error(`ui-lib 中未找到组件 "${compId}"（需要 ${compId}.css 与 ${compId}.js）`);
    }
    fs.copyFileSync(cssSrc, path.join(uiLibDst, 'components', `${compId}.css`));
    fs.copyFileSync(jsSrc, path.join(uiLibDst, 'components', `${compId}.js`));
  }

  const customComponentIds = Array.from(customCompSet);
  if (customComponentIds.length > 0) {
    fs.mkdirSync(path.join(outDir, 'custom-components'), { recursive: true });
    for (const compId of customComponentIds) {
      const cssSrc = path.join(options.projectDir, 'custom-components', `${compId}.css`);
      const jsSrc = path.join(options.projectDir, 'custom-components', `${compId}.js`);
      if (!fs.existsSync(cssSrc) || !fs.existsSync(jsSrc)) {
        throw new Error(`项目 custom-components 中未找到自绘组件 "${compId}"`);
      }
      fs.copyFileSync(cssSrc, path.join(outDir, 'custom-components', `${compId}.css`));
      fs.copyFileSync(jsSrc, path.join(outDir, 'custom-components', `${compId}.js`));
    }
  }

  // 5. Write styles.css
  fs.writeFileSync(path.join(outDir, 'styles.css'), emitStageCss(parsed), 'utf8');

  // 6. Build DOM slots & stage.js
  const cameraSchedule = buildCameraSchedule(parsed);
  const isFullScreenLayout = (layout?: string) =>
    layout === 'full-center' || layout === 'full-punch-in';
  const isPipLayout = (layout?: string) =>
    layout === 'pip-corner' || layout === 'pip-canvas' || layout === 'pip-canvas-right';
  const OVERLAY_PIP_EXPAND_DELAY_SEC = 0.36;

  const compiledClips = parsed.bRollTrack.map((clip) => {
    const rect = resolveSlotRect(parsed, clip);
    const segIdx = parsed.aRoll.segments.findIndex((s) => s.segmentId === clip.segmentId);
    const prevSeg = segIdx > 0 ? parsed.aRoll.segments[segIdx - 1] : null;
    const currSeg = segIdx >= 0 ? parsed.aRoll.segments[segIdx] : null;
    const afterSeg = parsed.aRoll.segments.find((s) => s.startSec >= clip.endSec - 0.05) ?? null;
    const holdBehindExpand =
      rect.layer === 'back' &&
      afterSeg?.transitionIn === 'reframe-slide' &&
      isFullScreenLayout(afterSeg.layout);
    const isCurtainExit = clip.exitEffect === 'curtain-up';
    const isCarouselExit =
      clip.exitEffect === 'carousel-left' ||
      clip.exitEffect === 'carousel-right' ||
      clip.exitEffect === 'carousel-up' ||
      clip.exitEffect === 'carousel-down';
    const endsAtStageEnd = clip.endSec >= parsed.durationSec - 0.01;
    const sharedEnd = clip.sharedTransition
      ? Math.max(
          clip.endSec + clip.sharedTransition.durSec,
          clip.sharedTransition.keepVisibleUntilSec ?? clip.endSec + clip.sharedTransition.durSec,
        )
      : clip.endSec;
    const effectiveEndSec = clip.sharedTransition
      ? Math.min(parsed.durationSec, Number(sharedEnd.toFixed(3)))
      : isCurtainExit || holdBehindExpand || (isCarouselExit && !endsAtStageEnd)
        ? Math.min(parsed.durationSec, Number((clip.endSec + 0.46).toFixed(3)))
        : clip.endSec;

    const rawCues = Array.isArray(clip.props?.cues)
      ? (clip.props.cues as unknown[]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      : [];
    const maxCue = rawCues.length > 0 ? Math.max(...rawCues) : -1;
    const remainingIfDelayed = clip.endSec - (clip.startSec + OVERLAY_PIP_EXPAND_DELAY_SEC);
    const delayOverlayAfterPipExpand =
      clip.slotPlacement.startsWith('overlay-') &&
      isPipLayout(prevSeg?.layout) &&
      currSeg?.transitionIn === 'reframe-slide' &&
      isFullScreenLayout(currSeg.layout) &&
      remainingIfDelayed >= 1.2 &&
      (maxCue < 0 || maxCue + 0.2 < remainingIfDelayed);

    const effectiveStartSec = delayOverlayAfterPipExpand
      ? Number((clip.startSec + OVERLAY_PIP_EXPAND_DELAY_SEC).toFixed(3))
      : clip.startSec;
    const effectiveAnimateDurSec = delayOverlayAfterPipExpand
      ? Number(
          Math.max(
            maxCue >= 0 ? maxCue + 0.15 : 0.4,
            Math.min(clip.animateDurSec, Math.max(0.4, remainingIfDelayed - 0.12)),
          ).toFixed(3),
        )
      : clip.animateDurSec;

    return {
      ...clip,
      rect,
      holdBehindExpand,
      effectiveStartSec,
      effectiveAnimateDurSec,
      effectiveEndSec,
    };
  });

  const slotClass = (c: (typeof compiledClips)[number]) => {
    const classes = ['clip', 'studio-broll-slot'];
    if (c.slotPlacement.startsWith('overlay-')) classes.push('is-overlay');
    if (c.slotPlacement === 'fullscreen') classes.push('is-curtain');
    return classes.join(' ');
  };

  const backSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'back')
    .map(
      (c) =>
        `      <div id="slot-${c.id}" class="${slotClass(c)}" data-start="${c.effectiveStartSec}" data-duration="${(c.effectiveEndSec - c.effectiveStartSec).toFixed(3)}" data-track-index="1" style="left:${c.rect.x}%;top:${c.rect.y}%;width:${c.rect.w}%;height:${c.rect.h}%;"></div>`,
    )
    .join('\n');

  const behindSpeakerSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'behind-speaker')
    .map(
      (c) =>
        `      <div id="slot-${c.id}" class="${slotClass(c)}" data-start="${c.effectiveStartSec}" data-duration="${(c.effectiveEndSec - c.effectiveStartSec).toFixed(3)}" data-track-index="1" style="left:${c.rect.x}%;top:${c.rect.y}%;width:${c.rect.w}%;height:${c.rect.h}%;"></div>`,
    )
    .join('\n');

  const frontSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'front')
    .map(
      (c) =>
        `      <div id="slot-${c.id}" class="${slotClass(c)}" data-start="${c.effectiveStartSec}" data-duration="${(c.effectiveEndSec - c.effectiveStartSec).toFixed(3)}" data-track-index="2" style="left:${c.rect.x}%;top:${c.rect.y}%;width:${c.rect.w}%;height:${c.rect.h}%;"></div>`,
    )
    .join('\n');

  const engineInitCode =
    motionEngine === 'mit'
      ? `var tl = window.KFTimeline.timeline({ paused: true });`
      : `var tl = window.gsap.timeline({ paused: true });`;

  const easeTokens =
    motionEngine === 'mit'
      ? {
          cameraInOut: 'cameraInOut',
          snapSettle: 'snapSettle',
          softLand: 'softLand',
          accelExit: 'accelExit',
        }
      : {
          cameraInOut: 'power2.inOut',
          snapSettle: 'expo.out',
          softLand: 'power3.out',
          accelExit: 'power3.in',
        };

  const filmTextureEnabled = parsed.filmTexture !== false;
  const hasStageChrome =
    Boolean(parsed.stageChrome?.enabled) || parsed.aRoll.segments.some((s) => Boolean(s.subTabs));

  const subtitleStyle = parsed.subtitleStyle ?? 'dark-pill';
  let resolvedMascotSrc: string | null = null;
  if (parsed.mascotSrc) {
    const cleanRel = parsed.mascotSrc.replace(/^\/+/, '');
    const candidateInProject = path.resolve(options.projectDir, cleanRel);
    const destInDist = path.join(outDir, cleanRel.startsWith('assets/') ? cleanRel : path.join('assets', path.basename(cleanRel)));
    if (fs.existsSync(candidateInProject) && !fs.existsSync(destInDist)) {
      fs.mkdirSync(path.dirname(destInDist), { recursive: true });
      copyFileFast(candidateInProject, destInDist);
    }
    resolvedMascotSrc = cleanRel.startsWith('assets/') ? cleanRel : `assets/${path.basename(cleanRel)}`;
  }

  const stageJs = `(function () {
  'use strict';

  var STAGE_DATA = ${JSON.stringify(
    {
      title: parsed.title,
      width: parsed.width,
      height: parsed.height,
      durationSec: parsed.durationSec,
      themeId,
      subtitleStyle,
      mascotSrc: resolvedMascotSrc,
      aspectRatio: parsed.aspectRatio,
      filmTexture: filmTextureEnabled,
      stageChrome: parsed.stageChrome ?? null,
      speakerFocus: parsed.aRoll.speakerFocus,
      aRollSegments: parsed.aRoll.segments,
      cameraSchedule,
      clips: compiledClips,
      subtitles: parsed.subtitleTrack,
    },
    null,
    2,
  )};

  var rootEl = document.getElementById('root');
  window.__STUDIO_MASCOT_SRC__ = STAGE_DATA.mascotSrc || '';

  // Apply HyperFrames composition variables override if provided (e.g. render --variables '{"theme":"tech-dark"}')
  var resolvedTheme = STAGE_DATA.themeId;
  if (window.__hyperframes && typeof window.__hyperframes.getVariables === 'function') {
    var vars = window.__hyperframes.getVariables() || {};
    if (vars.theme) resolvedTheme = String(vars.theme);
  }
  rootEl.setAttribute('data-kf-theme', resolvedTheme);

  ${engineInitCode}
  tl.duration(STAGE_DATA.durationSec);

  ${emitARollCameraScript()}
  ${emitMediaFrameScript()}
  ${emitSubtitleRuntimeScript()}
  ${emitFilmTextureScript()}
  ${emitPreviewToolbarScript(parsed.aspectRatio, themeId)}

  function setupARollScrim(tl, totalDur, segments, clips) {
    var scrimEl = document.getElementById('aroll-scrim');
    if (!scrimEl || !segments || !segments.length) return;
    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    var clock = { t: 0 };

    function renderScrim() {
      var t = clock.t;
      var seg = null;
      for (var i = 0; i < segments.length; i += 1) {
        if (t >= segments[i].startSec && t < segments[i].endSec) {
          seg = segments[i];
          break;
        }
      }
      if (!seg || (seg.layout !== 'full-center' && seg.layout !== 'full-punch-in') || seg.scrim === 'none') {
        scrimEl.style.opacity = '0';
        scrimEl.classList.remove('is-left', 'is-right');
        return;
      }

      var side = null;
      var op = 0;

      if (seg.scrim === 'left' || seg.scrim === 'right') {
        side = seg.scrim;
        var inP = clamp01((t - seg.startSec) / 0.30);
        var outP = seg.endSec >= totalDur - 0.02 ? 1 : clamp01((seg.endSec - t) / 0.24);
        op = Math.min(inP, outP);
      } else {
        for (var j = 0; j < clips.length; j += 1) {
          var c = clips[j];
          if (c.slotPlacement !== 'overlay-left' && c.slotPlacement !== 'overlay-right') continue;
          var cs = c.effectiveStartSec != null ? c.effectiveStartSec : c.startSec;
          var ce = c.endSec;
          if (t >= cs && t <= ce) {
            side = c.slotPlacement === 'overlay-left' ? 'left' : 'right';
            var cin = clamp01((t - cs) / 0.30);
            var cout = ce >= totalDur - 0.02 ? 1 : clamp01((ce - t) / 0.24);
            op = Math.max(op, Math.min(cin, cout));
          }
        }
      }

      scrimEl.classList.toggle('is-left', side === 'left');
      scrimEl.classList.toggle('is-right', side === 'right');
      scrimEl.style.opacity = side ? op.toFixed(3) : '0';
    }

    tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderScrim }, 0);
    renderScrim();
  }

  function setupStageChrome(tl, totalDur, chromeCfg, segments, fallbackTitle) {
    var barEl = document.getElementById('studio-chrome-bar');
    var chapterEl = document.getElementById('studio-chrome-chapter');
    var subTabsEl = document.getElementById('studio-subtabs');
    if (!segments || !segments.length || (!barEl && !subTabsEl)) return;

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function isChromeVisibleLayout(layout) {
      return layout === 'pip-canvas' || layout === 'pip-canvas-right' || layout === 'pip-corner' || layout === 'cutaway-full-broll' || layout === 'split-primary' || layout === 'split-secondary' || layout === 'center-wings';
    }

    var showBar = Boolean(chromeCfg && chromeCfg.enabled !== false);
    var showChapters = chromeCfg ? chromeCfg.showChapters !== false : true;
    var lastSubKey = '';
    var clock = { t: 0 };

    function renderChrome() {
      var t = clock.t;
      var idx = 0;
      for (var i = 0; i < segments.length; i += 1) {
        if (t >= segments[i].startSec) idx = i;
      }
      var seg = segments[idx];
      var prev = idx > 0 ? segments[idx - 1] : null;
      var visNow = isChromeVisibleLayout(seg.layout);
      var visPrev = prev ? isChromeVisibleLayout(prev.layout) : visNow;

      var visOpacity = visNow ? 1 : 0;
      if (prev && visNow !== visPrev) {
        var blend = clamp01((t - seg.startSec) / 0.24);
        visOpacity = visNow ? blend : 1 - blend;
      }

      if (barEl) {
        barEl.style.opacity = showBar ? visOpacity.toFixed(3) : '0';
        if (chapterEl) {
          chapterEl.textContent = showChapters && seg.chapter ? seg.chapter : '';
        }
      }

      if (subTabsEl) {
        var tabs = visNow && seg.subTabs && Array.isArray(seg.subTabs.items) ? seg.subTabs : null;
        if (!tabs) {
          subTabsEl.style.opacity = '0';
        } else {
          var key = tabs.items.join('|') + '::' + tabs.activeIndex;
          if (key !== lastSubKey) {
            lastSubKey = key;
            subTabsEl.innerHTML = tabs.items
              .map(function (label, itemIdx) {
                var cls = 'studio-subtab-pill' + (itemIdx === tabs.activeIndex ? ' is-active' : '');
                return '<span class="' + cls + '">' + escapeHtml(label) + '</span>';
              })
              .join('');
          }
          subTabsEl.style.opacity = visOpacity.toFixed(3);
        }
      }
    }

    tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderChrome }, 0);
    renderChrome();
  }

  setupARollCamera(tl, STAGE_DATA.durationSec, STAGE_DATA.cameraSchedule, STAGE_DATA.speakerFocus);
  setupARollScrim(tl, STAGE_DATA.durationSec, STAGE_DATA.aRollSegments, STAGE_DATA.clips);
  setupStageChrome(tl, STAGE_DATA.durationSec, STAGE_DATA.stageChrome, STAGE_DATA.aRollSegments, STAGE_DATA.title);
${emitSlotMountChoreographyScript(easeTokens)}
  setupFilmTexture(tl, STAGE_DATA.durationSec, STAGE_DATA.filmTexture);
  setupSubtitles(tl, STAGE_DATA.durationSec, STAGE_DATA.subtitles);

  // Ensure total duration matches video length cleanly
  tl.set({}, {}, STAGE_DATA.durationSec);
  tl.seek(0, false);

  // Register on HyperFrames canonical timeline map
  window.__timelines = window.__timelines || {};
  window.__timelines['root'] = tl;

  mountPreviewToolbar(rootEl);
})();
`;

  fs.writeFileSync(path.join(outDir, 'stage.js'), stageJs, 'utf8');

  // 7. Write index.html
  const componentCssLinks = [
    ...componentIds.map((id) => `  <link rel="stylesheet" href="ui-lib/components/${id}.css">`),
    ...customComponentIds.map((id) => `  <link rel="stylesheet" href="custom-components/${id}.css">`),
  ].join('\n');

  const engineScriptTag =
    motionEngine === 'mit'
      ? `  <script src="runtime/kf-timeline.js"></script>`
      : `  <script src="ui-lib/assets/gsap.min.js"></script>`;

  const componentScriptTags = [
    ...componentIds.map((id) => `  <script src="ui-lib/components/${id}.js"></script>`),
    ...customComponentIds.map((id) => `  <script src="custom-components/${id}.js"></script>`),
  ].join('\n');

  const compVarsJson = JSON.stringify([
    {
      id: 'theme',
      type: 'string',
      label: 'Global Skin Theme (light / dark / tech-dark / creator-warm / tech-light / warm-cream / espresso-amber)',
      default: themeId,
    },
  ]);

  const escapeAttrHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const chromeBrand = parsed.stageChrome?.brandLabel?.trim() || '';
  const chromeTopic = parsed.stageChrome?.topicLabel?.trim() || parsed.title;
  const stageChromeHtml = hasStageChrome
    ? `
    <div id="layer-stage-chrome" aria-hidden="true">
      <div id="studio-chrome-bar" class="studio-chrome-bar">
        <div class="studio-chrome-left">
          ${chromeBrand ? `<span class="studio-chrome-brand">${escapeAttrHtml(chromeBrand)}</span><span class="studio-chrome-sep">|</span>` : ''}
          <span class="studio-chrome-topic">${escapeAttrHtml(chromeTopic)}</span>
        </div>
        <div id="studio-chrome-chapter" class="studio-chrome-chapter"></div>
      </div>
      <div id="studio-subtabs" class="studio-subtabs"></div>
    </div>`
    : '';

  const primitivesCssTag = needsPrimitives ? `  <link rel="stylesheet" href="runtime/kf-primitives.css">\n` : '';
  const primitivesScriptTag = needsPrimitives ? `  <script src="runtime/kf-primitives.js"></script>\n` : '';
  const aRollFgMatteHtml = resolvedMatteRel
    ? `
    <div id="layer-aroll-fg" aria-hidden="true">
      <div id="aroll-camera-fg">
        <video id="a-roll-fg-matte" src="${escapeAttrHtml(resolvedMatteRel)}" data-start="0" data-duration="${parsed.durationSec}" data-track-index="0" muted playsinline></video>
      </div>
    </div>`
    : '';

  const indexHtml = `<!doctype html>
<html lang="zh-CN" data-composition-variables='${compVarsJson}'>
<head>
  <meta charset="utf-8">
  <title>${escapeAttrHtml(parsed.title)}</title>
  <link rel="stylesheet" href="ui-lib/skin/tokens.css">
  <link rel="stylesheet" href="ui-lib/skin/base.css">
  <link rel="stylesheet" href="themes/extra-themes.css">
${primitivesCssTag}${componentCssLinks}
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <div id="root" data-composition-id="root" data-width="${parsed.width}" data-height="${parsed.height}" data-duration="${parsed.durationSec}" data-kf-theme="${themeId}">
    <div class="studio-bg-pattern" aria-hidden="true"></div>

    <div id="layer-broll-back">
${backSlotHtml}
    </div>

    <div id="layer-aroll">
      <div id="aroll-camera">
        <video id="a-roll-master" src="assets/a-roll.mp4" data-start="0" data-duration="${parsed.durationSec}" data-track-index="0" data-has-audio="true" playsinline></video>
      </div>
      <div id="aroll-scrim" class="studio-aroll-scrim" aria-hidden="true"></div>
    </div>

    <div id="layer-broll-behind-speaker">
${behindSpeakerSlotHtml}
    </div>${aRollFgMatteHtml}

    <div id="layer-broll-front">
${frontSlotHtml}
    </div>
${stageChromeHtml}
    <div id="layer-transitions" aria-hidden="true" data-layout-allow-overlap="true"></div>
${
  filmTextureEnabled
    ? `
    <div id="layer-film-texture" aria-hidden="true">
      <div id="studio-grain" class="studio-grain"></div>
      <div class="studio-vignette"></div>
    </div>`
    : ''
}

    <div id="layer-subtitles" data-subtitle-style="${subtitleStyle}">
      <div id="studio-sub-anchor" class="studio-sub-anchor">
        <div id="studio-sub-pill" class="studio-sub-pill"></div>
      </div>
    </div>
  </div>

${engineScriptTag}
${primitivesScriptTag}  <script src="ui-lib/kf.js"></script>
${componentScriptTags}
  <script src="stage.js"></script>
</body>
</html>
`;

  const indexHtmlPath = path.join(outDir, 'index.html');
  fs.writeFileSync(indexHtmlPath, indexHtml, 'utf8');

  return {
    outDir,
    indexHtmlPath,
    motionEngine,
    themeId,
    componentIds,
    customComponentIds,
  };
}
