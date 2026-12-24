import fs from 'node:fs';
import path from 'node:path';
import {
  isLightThemeId,
  LIGHT_THEME_IDS,
  THEME_CATALOG,
  TimelineSchema,
  type Timeline,
} from '@studio/schema';
import { buildCameraSchedule, emitARollCameraScript } from './aroll-camera.ts';
import { extractClipMediaRefs, isMediaRequiredComponent } from './media-slots.ts';
import { emitPreviewToolbarScript } from './preview-toolbar.ts';
import { copyFileFast } from './fs-utils.ts';
import { emitStageCss } from './stage-css.ts';
import { fitTightMediaRect, isStageDimEnabled, resolveSlotRect } from './slot-layout.ts';
import { probeImageDimensions } from './image-probe.ts';
import { emitSlotMountChoreographyScript } from './slot-effects.ts';
import { emitStageAnnotationsScript } from './stage-annotations.ts';
import { emitFilmTextureScript, emitSubtitleRuntimeScript } from './runtime-scripts.ts';
import { emitPrimitivesCss, emitPrimitivesJs } from './runtime-bundles.ts';
import { loadTranscriptWords } from './srt-parser.ts';
import {
  buildAudioPreviewProxy,
  collectTimelineVideoSources,
  isLikelyVideoPath,
  normalizeAssetRelKey,
  type AudioPreviewProxyManifest,
  type VideoSpriteProxyManifest,
} from './video-proxy.ts';
import { loadChannelProfile } from './channel-brain.ts';
import {
  capComponentTypeScale,
  computePxScale,
  computeSlotTypeScale,
  computeTypeCapPx,
  scaleComponentCss,
  slotTypeScaleStyle,
  type TypeScaleConfig,
} from './type-scale.ts';

export interface CompileOptions {
  studioRoot: string;
  projectDir: string;
  timeline: Timeline;
  motionEngineOverride?: 'mit' | 'gsap';
  themeOverride?: Timeline['themeId'];
  /** When true (default), skips bundling kf-primitives.{js,css} unless custom or annotations clips exist */
  omitUnusedPrimitives?: boolean;
  /** Generates cached chunked JPEG sprite sheets for A-roll & B-roll preview scrubbing (default: true) */
  buildProxies?: boolean;
  /** Optional override fps for sprite sheet proxy generation */
  proxyFps?: number;
  /** Default conform strategy embedded into composition variables ('smart' | 'full') */
  renderConform?: 'smart' | 'full';
  /** Slot-aware type scale config (defaults to channel-profile.json `typography`) */
  typography?: Partial<TypeScaleConfig>;
}

export interface CompileResult {
  outDir: string;
  indexHtmlPath: string;
  motionEngine: 'mit' | 'gsap';
  themeId: string;
  componentIds: string[];
  customComponentIds: string[];
  proxyCount: number;
  proxies: Record<string, VideoSpriteProxyManifest>;
  audioProxy: AudioPreviewProxyManifest | null;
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
    if (relPosix === 'words.json' || relPosix === 'prosody.json') continue;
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

  // 3. Copy MIT MiniTimeline runtime, conditional internal primitives (for annotations/custom), extra theme tokens, and conditional sprite player
  const hasVideoBroll = parsed.bRollTrack.some((c) =>
    extractClipMediaRefs(c.componentId, c.props as Record<string, unknown> | undefined).some((r) => r.kind === 'video'),
  );
  const hasCustom = parsed.bRollTrack.some((c) => c.mode === 'custom');
  const hasAnnotations = Boolean(parsed.annotationTrack && parsed.annotationTrack.length > 0);
  const omitUnused = options.omitUnusedPrimitives ?? true;
  const needsPrimitives = !omitUnused || hasCustom || hasAnnotations;
  if (motionEngine === 'mit') {
    fs.copyFileSync(
      path.join(options.studioRoot, 'packages', 'runtime', 'kf-timeline.js'),
      path.join(outDir, 'runtime', 'kf-timeline.js'),
    );
  }
  fs.copyFileSync(
    path.join(options.studioRoot, 'packages', 'runtime', 'stage-runtime.js'),
    path.join(outDir, 'runtime', 'stage-runtime.js'),
  );
  if (needsPrimitives) {
    fs.writeFileSync(path.join(outDir, 'runtime', 'kf-primitives.js'), emitPrimitivesJs(), 'utf8');
    fs.writeFileSync(path.join(outDir, 'runtime', 'kf-primitives.css'), scaleComponentCss(emitPrimitivesCss()), 'utf8');
  }
  fs.copyFileSync(
    path.join(options.studioRoot, 'packages', 'themes', 'extra-themes.css'),
    path.join(outDir, 'themes', 'extra-themes.css'),
  );

  // 3b. Generate / reuse cached chunked JPEG sprite sheets & lightweight AAC audio proxy for zero-decoder preview
  const proxies: Record<string, VideoSpriteProxyManifest> =
    options.buildProxies === false
      ? {}
      : collectTimelineVideoSources({
          timeline: parsed,
          projectDir: options.projectDir,
          distDir: outDir,
          aRollSourceAbs: aRollSource,
          fpsOverride: options.proxyFps,
        });

  const audioProxy: AudioPreviewProxyManifest | null =
    options.buildProxies === false
      ? null
      : buildAudioPreviewProxy({
          projectDir: options.projectDir,
          distDir: outDir,
          sourceAbsPath: aRollSource,
          sourceRel: parsed.aRoll.src,
        });

  const hasVideoBackdrop = parsed.aRoll.segments.some(
    (s) =>
      Boolean(s.backdropMedia?.src) &&
      (s.backdropMedia!.mediaType === 'video' || isLikelyVideoPath(s.backdropMedia!.src)),
  );
  const needsSpritePlayer =
    Object.keys(proxies).length > 0 ||
    (options.buildProxies !== false && (hasVideoBroll || hasCustom || hasVideoBackdrop));
  if (needsSpritePlayer) {
    fs.copyFileSync(
      path.join(options.studioRoot, 'packages', 'runtime', 'kf-sprite-player.js'),
      path.join(outDir, 'runtime', 'kf-sprite-player.js'),
    );
  }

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
    fs.writeFileSync(
      path.join(uiLibDst, 'components', `${compId}.css`),
      scaleComponentCss(fs.readFileSync(cssSrc, 'utf8')),
      'utf8',
    );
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
      fs.writeFileSync(
        path.join(outDir, 'custom-components', `${compId}.css`),
        scaleComponentCss(fs.readFileSync(cssSrc, 'utf8')),
        'utf8',
      );
      fs.copyFileSync(jsSrc, path.join(outDir, 'custom-components', `${compId}.js`));
    }
  }

  // 5. Write styles.css
  fs.writeFileSync(path.join(outDir, 'styles.css'), emitStageCss(parsed), 'utf8');

  // 6. Build DOM slots & stage.js
  const stageSize = { width: parsed.width, height: parsed.height };
  const typographyConfig: Partial<TypeScaleConfig> =
    options.typography ?? loadChannelProfile(options.studioRoot).typography;
  const pxScale = computePxScale(stageSize, typographyConfig);
  const typeCapPx = computeTypeCapPx(stageSize, typographyConfig);
  const cameraSchedule = buildCameraSchedule(parsed);
  const isFullScreenLayout = (layout?: string) =>
    layout === 'full-center' || layout === 'full-punch-in';
  const isPipLayout = (layout?: string) =>
    layout === 'pip-corner' ||
    layout === 'pip-canvas' ||
    layout === 'pip-canvas-right' ||
    layout === 'pip-rect-right' ||
    layout === 'pip-rect-left';
  const OVERLAY_PIP_EXPAND_DELAY_SEC = 0.36;

  const inferFocalStageRect = (
    clip: Timeline['bRollTrack'][number],
    slotRect: { x: number; y: number; w: number; h: number },
  ): { x: number; y: number; w: number; h: number } => {
    const projectBox = (raw: unknown): { x: number; y: number; w: number; h: number } | null => {
      if (!raw || typeof raw !== 'object') return null;
      const b = raw as Record<string, unknown>;
      const bx = Number(b.x);
      const by = Number(b.y);
      const bw = Number(b.w);
      const bh = Number(b.h);
      if (![bx, by, bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) return null;
      return {
        x: Number((slotRect.x + (bx / 100) * slotRect.w).toFixed(2)),
        y: Number((slotRect.y + (by / 100) * slotRect.h).toFixed(2)),
        w: Number(((bw / 100) * slotRect.w).toFixed(2)),
        h: Number(((bh / 100) * slotRect.h).toFixed(2)),
      };
    };
    if (clip.props && (clip.componentId === 'media-crash-zoom' || clip.componentId === 'media-stage')) {
      const p = clip.props as Record<string, unknown>;
      const rawFocus = p.focus;
      const focusList = Array.isArray(rawFocus) ? rawFocus : rawFocus && typeof rawFocus === 'object' ? [rawFocus] : [];
      const inferred =
        projectBox(p.target) ??
        projectBox(focusList[focusList.length - 1]);
      if (inferred) return inferred;
    }
    return {
      x: Number((slotRect.x + slotRect.w * 0.26).toFixed(2)),
      y: Number((slotRect.y + slotRect.h * 0.26).toFixed(2)),
      w: Number((slotRect.w * 0.48).toFixed(2)),
      h: Number((slotRect.h * 0.48).toFixed(2)),
    };
  };

  const compiledClips = parsed.bRollTrack.map((clip) => {
    const safeRect = resolveSlotRect(parsed, clip);
    let rect = safeRect;
    let effectiveProps = clip.props;
    const isSingleTightMedia =
      clip.componentId === 'media-stage' &&
      clip.variant !== 'phone' &&
      Boolean(clip.props?.tightFrame);
    if (isSingleTightMedia) {
      const refs = extractClipMediaRefs(clip.componentId, clip.props as Record<string, unknown> | undefined);
      const rawSrc = refs[0]?.src ?? '';
      if (rawSrc) {
        const cleanRel = rawSrc.replace(/^\/+/, '');
        const candA = path.isAbsolute(rawSrc) ? rawSrc : path.resolve(options.projectDir, cleanRel);
        const candB = path.join(options.projectDir, 'assets', path.basename(cleanRel));
        const probePath = fs.existsSync(candA) ? candA : fs.existsSync(candB) ? candB : null;
        const dims = probePath ? probeImageDimensions(probePath) : null;
        if (dims && dims.width > 0 && dims.height > 0) {
          const tightAlign =
            clip.props?.tightAlign === 'left' || clip.props?.tightAlign === 'right'
              ? clip.props.tightAlign
              : 'center';
          const tightValign =
            clip.props?.tightValign === 'top' || clip.props?.tightValign === 'bottom'
              ? clip.props.tightValign
              : 'center';
          rect = fitTightMediaRect({
            safeRect,
            stageWidth: stageSize.width,
            stageHeight: stageSize.height,
            mediaWidth: dims.width,
            mediaHeight: dims.height,
            frameStyle: 'frameless',
            hasDefaultChrome: false,
            hasCaption: Boolean(clip.props?.caption),
            align: tightAlign,
            valign: tightValign,
          });
          effectiveProps = {
            ...clip.props,
            _mediaAspect: Number((dims.width / dims.height).toFixed(5)),
          };
        }
      }
    }
    if (
      isMediaRequiredComponent(clip.componentId) &&
      (clip.slotPlacement === 'fullscreen' || clip.slotPlacement === 'world-backdrop') &&
      effectiveProps?.frame === undefined
    ) {
      effectiveProps = {
        ...(effectiveProps ?? {}),
        frame: 'bleed',
      };
    }
    const typeScale = capComponentTypeScale(
      clip.componentId,
      computeSlotTypeScale(safeRect, stageSize, typographyConfig, clip.typeScale),
      typeof clip.typeScale === 'number',
    );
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
    const resolvedSharedOut =
      clip.sharedTransition &&
      (clip.sharedTransition.mode === 'zoom-into-target' || clip.sharedTransition.mode === 'extract-box') &&
      !clip.sharedTransition.targetRect
        ? { ...clip.sharedTransition, targetRect: inferFocalStageRect(clip, rect) }
        : clip.sharedTransition;
    const isExitShared = Boolean(
      resolvedSharedOut && resolvedSharedOut.mode !== 'expand-from' && resolvedSharedOut.role !== 'enter',
    );
    const keepThroughSegment =
      isExitShared &&
      resolvedSharedOut &&
      (resolvedSharedOut.mode === 'demote-backdrop' ||
        resolvedSharedOut.mode === 'dock' ||
        (resolvedSharedOut.mode === 'absorb' && resolvedSharedOut.keepSource === true)) &&
      currSeg &&
      clip.endSec < currSeg.endSec - 0.05;
    const defaultKeepEnd =
      keepThroughSegment && currSeg ? currSeg.endSec : clip.endSec + (resolvedSharedOut?.durSec ?? 0.48);
    const sharedEnd =
      isExitShared && resolvedSharedOut
        ? Math.max(
            clip.endSec + resolvedSharedOut.durSec,
            resolvedSharedOut.keepVisibleUntilSec ?? defaultKeepEnd,
          )
        : clip.endSec;
    const effectiveEndSec = isExitShared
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
      !clip.sharedTransitionIn &&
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
      props: effectiveProps,
      ...(resolvedSharedOut ? { sharedTransition: resolvedSharedOut } : {}),
      rect,
      typeScale,
      holdBehindExpand,
      effectiveStartSec,
      effectiveAnimateDurSec,
      effectiveEndSec,
    };
  });

  // Universal slot geometry propagation for intra-segment sequences, cross-segment cuts & overlay -> primary absorb
  const toStageRect = (r: { x: number; y: number; w: number; h: number }) => ({
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
  });
  for (let i = 0; i < compiledClips.length; i += 1) {
    const outClip = compiledClips[i]!;
    const outSt = outClip.sharedTransition;

    // 1. Overlay absorbing into active primary slot of the same segment
    if (outClip.absorbToPrimary && outSt && outSt.mode === 'absorb' && !outSt.targetRect) {
      const targetPrimary = compiledClips.find(
        (c) =>
          c.id !== outClip.id &&
          c.segmentId === outClip.segmentId &&
          c.role !== 'overlay' &&
          c.startSec <= outClip.endSec + 0.08 &&
          c.endSec >= outClip.startSec - 0.08,
      );
      if (targetPrimary) {
        outClip.sharedTransition = { ...outSt, targetRect: toStageRect(targetPrimary.rect) };
      }
    }

    const effOutSt = outClip.sharedTransition;
    if (!effOutSt || effOutSt.role === 'enter' || effOutSt.mode === 'expand-from') {
      continue;
    }

    // 2. Find matching incoming clip (either intra-segment sequence successor or next segment primary)
    for (let j = i + 1; j < compiledClips.length; j += 1) {
      const inClip = compiledClips[j]!;
      if (Math.abs(inClip.startSec - outClip.endSec) >= 0.08) continue;

      if (inClip.sharedTransitionIn && inClip.sharedTransitionIn.mode === effOutSt.mode) {
        if (
          (effOutSt.mode === 'zoom-into-target' || effOutSt.mode === 'extract-box') &&
          effOutSt.targetRect &&
          !inClip.sharedTransitionIn.targetRect
        ) {
          inClip.sharedTransitionIn = {
            ...inClip.sharedTransitionIn,
            targetRect: effOutSt.targetRect,
          };
        }
        if (effOutSt.mode === 'flip-to-next' || effOutSt.mode === 'swap') {
          outClip.sharedTransition = {
            ...effOutSt,
            partnerRect: effOutSt.partnerRect ?? toStageRect(inClip.rect),
          };
          inClip.sharedTransitionIn = {
            ...inClip.sharedTransitionIn,
            partnerRect: inClip.sharedTransitionIn.partnerRect ?? toStageRect(outClip.rect),
          };
        }
        break;
      }

      if (effOutSt.mode === 'absorb' && inClip.role !== 'overlay') {
        if (!effOutSt.targetRect) {
          outClip.sharedTransition = { ...effOutSt, targetRect: toStageRect(inClip.rect) };
        }
        if (
          inClip.sharedTransition?.mode === 'expand-from' &&
          !inClip.sharedTransition.originRect &&
          !inClip.sharedTransition.targetRect
        ) {
          inClip.sharedTransition = { ...inClip.sharedTransition, originRect: toStageRect(outClip.rect) };
        }
        break;
      }
    }
  }

  // Fallback originRect for standalone expand-from clips that omit originRect
  for (let i = 1; i < compiledClips.length; i += 1) {
    const inClip = compiledClips[i]!;
    if (
      inClip.sharedTransition?.mode === 'expand-from' &&
      !inClip.sharedTransition.originRect &&
      !inClip.sharedTransition.targetRect
    ) {
      const prevClip = compiledClips.find(
        (c, idx) => idx < i && c.role !== 'overlay' && Math.abs(c.endSec - inClip.startSec) < 0.08,
      );
      if (prevClip) {
        inClip.sharedTransition = { ...inClip.sharedTransition, originRect: toStageRect(prevClip.rect) };
      }
    }
  }

  const slotClass = (c: (typeof compiledClips)[number]) => {
    const classes = ['clip', 'studio-broll-slot'];
    if (c.slotPlacement === 'world-backdrop') classes.push('is-world-backdrop');
    if (c.slotPlacement.startsWith('overlay-')) classes.push('is-overlay');
    if (c.slotPlacement === 'fullscreen' && !isStageDimEnabled(c.stageDim)) classes.push('is-curtain');
    return classes.join(' ');
  };

  const slotDivHtml = (
    c: (typeof compiledClips)[number],
    trackIndex: number,
    extraAttrs = '',
  ): string =>
    `      <div id="slot-${c.id}" class="${slotClass(c)}" data-start="${c.effectiveStartSec}" data-duration="${(c.effectiveEndSec - c.effectiveStartSec).toFixed(3)}" data-track-index="${trackIndex}"${extraAttrs} data-type-scale="${c.typeScale}" style="left:${c.rect.x}%;top:${c.rect.y}%;width:${c.rect.w}%;height:${c.rect.h}%;${slotTypeScaleStyle(c.typeScale, pxScale, typeCapPx)}"></div>`;

  const worldBackdropSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'world-backdrop')
    .map((c) =>
      slotDivHtml(
        c,
        1,
        ' data-layout-allow-overflow="true" data-layout-allow-overlap="true" data-layout-allow-occlusion="true"',
      ),
    )
    .join('\n');

  const backSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'back')
    .map((c) => slotDivHtml(c, 1))
    .join('\n');

  const behindSpeakerSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'behind-speaker')
    .map((c) => slotDivHtml(c, 1))
    .join('\n');

  const frontSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'front')
    .map((c) => slotDivHtml(c, 2))
    .join('\n');

  const hasStageDim = compiledClips.some((c) => isStageDimEnabled(c.stageDim));
  const focusSlotHtml = compiledClips
    .filter((c) => c.rect.layer === 'focus')
    .map((c) => slotDivHtml(c, 3))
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

  const resolveAndCopyOptionalAsset = (rawSrc?: string): string | null => {
    if (!rawSrc || !rawSrc.trim()) return null;
    const cleanRel = rawSrc.trim().replace(/^\/+/, '');
    const candidateInProject = path.isAbsolute(rawSrc.trim())
      ? rawSrc.trim()
      : path.resolve(options.projectDir, cleanRel);
    const outRel = cleanRel.startsWith('assets/') && !path.isAbsolute(rawSrc.trim())
      ? cleanRel
      : `assets/${path.basename(cleanRel)}`;
    const destInDist = path.join(outDir, outRel);
    if (fs.existsSync(candidateInProject) && !fs.existsSync(destInDist)) {
      fs.mkdirSync(path.dirname(destInDist), { recursive: true });
      copyFileFast(candidateInProject, destInDist);
    }
    return outRel;
  };

  const filmTextureEnabled = parsed.filmTexture !== false;
  const isStepperStyle = parsed.stageChrome?.style === 'stepper';
  const showTopBar = Boolean(parsed.stageChrome?.enabled !== false && parsed.stageChrome && !isStepperStyle);
  const resolvedBrandLogoSrc = resolveAndCopyOptionalAsset(parsed.stageChrome?.brandLogoSrc);
  const resolvedBrandLogoDarkSrc = resolveAndCopyOptionalAsset(parsed.stageChrome?.brandLogoDarkSrc);
  const hasStageChrome =
    Boolean(parsed.stageChrome?.enabled) ||
    parsed.aRoll.segments.some((s) => Boolean(s.subTabs || s.sectionHeader || (s.chromeCues && s.chromeCues.length > 0))) ||
    Boolean(resolvedBrandLogoSrc || resolvedBrandLogoDarkSrc);

  const resolvedBackdropItems = parsed.aRoll.segments
    .filter((s) => Boolean(s.backdropMedia?.src))
    .map((s) => {
      const bm = s.backdropMedia!;
      const resolvedSrc = resolveAndCopyOptionalAsset(bm.src) ?? bm.src;
      const isVideo =
        bm.mediaType === 'video' ||
        (bm.mediaType !== 'image' && /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(resolvedSrc));
      return {
        segmentId: s.segmentId,
        startSec: s.startSec,
        endSec: s.endSec,
        src: resolvedSrc,
        isVideo,
        blurPx: bm.blurPx ?? 14,
        dimOpacity: bm.dimOpacity ?? 0.68,
        kenBurns: bm.kenBurns !== false,
      };
    });

  const subtitleStyle = parsed.subtitleStyle ?? 'dark-pill';
  const resolvedMascotSrc = resolveAndCopyOptionalAsset(parsed.mascotSrc);
  const stageWords =
    parsed.words && parsed.words.length > 0
      ? parsed.words
      : loadTranscriptWords(options.projectDir, parsed.wordsPath);

  const usedSlotEffects = new Set<string>();
  for (const c of compiledClips) {
    if (c.enterEffect) usedSlotEffects.add(c.enterEffect);
    if (c.exitEffect) usedSlotEffects.add(c.exitEffect);
    if (c.sharedTransition) {
      usedSlotEffects.add('shared:any');
      usedSlotEffects.add(`shared:${c.sharedTransition.mode}`);
    }
    if (c.sharedTransitionIn) {
      usedSlotEffects.add('shared:any');
      usedSlotEffects.add(`shared:${c.sharedTransitionIn.mode}`);
    }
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
      backdropItems: resolvedBackdropItems,
      proxies,
      cameraSchedule,
      clips: compiledClips,
      annotations: parsed.annotationTrack ?? [],
      subtitles: parsed.subtitleTrack,
      words: stageWords,
    },
    null,
    2,
  )};

  var rootEl = document.getElementById('root');
  window.__STUDIO_MASCOT_SRC__ = STAGE_DATA.mascotSrc || '';
  window.__STUDIO_WORDS__ = STAGE_DATA.words || [];
  window.__STUDIO_PROXIES__ = STAGE_DATA.proxies || {};

  // Apply HyperFrames composition variables override if provided (e.g. render --variables '{"theme":"tech-dark"}')
  var resolvedTheme = STAGE_DATA.themeId;
  if (window.__hyperframes && typeof window.__hyperframes.getVariables === 'function') {
    var vars = window.__hyperframes.getVariables() || {};
    if (vars.theme) resolvedTheme = String(vars.theme);
  }
  rootEl.setAttribute('data-kf-theme', resolvedTheme);
  var LIGHT_THEMES = ${JSON.stringify(LIGHT_THEME_IDS)};
  function isLightThemeId(id) {
    return LIGHT_THEMES.indexOf(id) >= 0;
  }
  rootEl.setAttribute('data-kf-polarity', isLightThemeId(resolvedTheme) ? 'light' : 'dark');

  ${engineInitCode}
  tl.duration(STAGE_DATA.durationSec);

  ${emitARollCameraScript()}
  ${hasAnnotations ? emitStageAnnotationsScript() : ''}
  ${emitSubtitleRuntimeScript()}
  ${emitFilmTextureScript()}
  ${emitPreviewToolbarScript(parsed.aspectRatio, themeId)}

  setupARollCamera(tl, STAGE_DATA.durationSec, STAGE_DATA.cameraSchedule, STAGE_DATA.speakerFocus);
  setupARollScrim(tl, STAGE_DATA.durationSec, STAGE_DATA.aRollSegments, STAGE_DATA.clips);
  setupStageDim(tl, STAGE_DATA.durationSec, STAGE_DATA.aRollSegments, STAGE_DATA.clips);
  setupStageChrome(tl, STAGE_DATA.durationSec, STAGE_DATA.stageChrome, STAGE_DATA.aRollSegments, STAGE_DATA.title);
  setupSegmentTheme(tl, STAGE_DATA.durationSec, STAGE_DATA.aRollSegments, resolvedTheme);
  setupBackdropMedia(tl, STAGE_DATA.durationSec, STAGE_DATA.backdropItems);
  setupSegmentAccent(tl, STAGE_DATA.durationSec, STAGE_DATA.aRollSegments);
${emitSlotMountChoreographyScript(easeTokens, { usedEffects: usedSlotEffects })}
  ${hasAnnotations ? 'setupStageAnnotations(tl, STAGE_DATA.durationSec, STAGE_DATA.annotations, STAGE_DATA.aspectRatio);' : ''}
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

  const defaultConform = options.renderConform ?? 'smart';
  const compVarsJson = JSON.stringify([
    {
      id: 'theme',
      type: 'string',
      label: `Global Skin Theme (${THEME_CATALOG.map((t) => t.id).join(' / ')})`,
      default: themeId,
    },
    {
      id: 'conform',
      type: 'string',
      label: 'Video Conform Mode (smart / full)',
      default: defaultConform,
    },
  ]);

  const escapeAttrHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const chromeBrand = parsed.stageChrome?.brandLabel?.trim() || '';
  const chromeTopic = parsed.stageChrome?.topicLabel?.trim() || parsed.title;
  const isMacosBar = parsed.stageChrome?.style === 'macos-bar';
  const brandBugHtml =
    resolvedBrandLogoSrc || resolvedBrandLogoDarkSrc
      ? `<div id="studio-brand-bug" class="studio-brand-bug">${
          resolvedBrandLogoDarkSrc
            ? `<img class="is-for-dark" src="${escapeAttrHtml(resolvedBrandLogoDarkSrc)}" alt="">`
            : resolvedBrandLogoSrc
              ? `<img class="is-for-dark" src="${escapeAttrHtml(resolvedBrandLogoSrc)}" alt="">`
              : ''
        }${
          resolvedBrandLogoSrc
            ? `<img class="is-for-light" src="${escapeAttrHtml(resolvedBrandLogoSrc)}" alt="">`
            : resolvedBrandLogoDarkSrc
              ? `<img class="is-for-light" src="${escapeAttrHtml(resolvedBrandLogoDarkSrc)}" alt="">`
              : ''
        }</div>`
      : '';
  const hasBackdropProxy = (src: string): boolean => {
    const key = normalizeAssetRelKey(src);
    if (proxies[key]) return true;
    const base = path.basename(key);
    return Boolean(
      proxies[`assets/${base}`] || Object.keys(proxies).some((k) => path.basename(k) === base),
    );
  };
  const backdropLayerHtml =
    resolvedBackdropItems.length > 0
      ? `
    <div id="layer-backdrop-media" aria-hidden="true">
${resolvedBackdropItems
  .map((it) => {
    const dur = Math.max(0.1, it.endSec - it.startSec).toFixed(3);
    const liteBlurPx = Math.min(it.blurPx, 5);
    const blurStyle = `filter:blur(${it.blurPx}px);--studio-backdrop-lite-blur:${liteBlurPx}px`;
    const mediaTag = it.isVideo
      ? hasBackdropProxy(it.src)
        ? `<video id="studio-backdrop-vid-${escapeAttrHtml(it.segmentId)}" class="studio-backdrop-media" data-src="${escapeAttrHtml(it.src)}" data-duration="${dur}" muted playsinline style="${blurStyle}"></video><canvas id="studio-backdrop-proxy-${escapeAttrHtml(it.segmentId)}" class="studio-backdrop-media studio-backdrop-proxy" aria-hidden="true" data-layout-ignore="true" style="${blurStyle}"></canvas>`
        : `<video id="studio-backdrop-vid-${escapeAttrHtml(it.segmentId)}" class="studio-backdrop-media" src="${escapeAttrHtml(it.src)}" data-src="${escapeAttrHtml(it.src)}" data-start="${it.startSec}" data-duration="${dur}" muted playsinline style="${blurStyle}"></video>`
      : `<img class="studio-backdrop-media" src="${escapeAttrHtml(it.src)}" alt="" style="${blurStyle}">`;
    return `      <div id="studio-backdrop-${escapeAttrHtml(it.segmentId)}" class="studio-backdrop-item">${mediaTag}<div class="studio-backdrop-dim" style="opacity:${it.dimOpacity}"></div></div>`;
  })
  .join('\n')}
    </div>`
      : '';
  const stageChromeHtml = hasStageChrome
    ? `
    <div id="layer-stage-chrome" aria-hidden="true">
      ${
        showTopBar
          ? `<div id="studio-chrome-bar" class="studio-chrome-bar${isMacosBar ? ' is-macos-bar' : ''}">
        <div class="studio-chrome-left">
          ${chromeBrand ? `<span class="studio-chrome-brand">${escapeAttrHtml(chromeBrand)}</span>${isMacosBar ? '<span class="studio-chrome-menus"><span>文件</span><span>编辑</span><span>显示</span><span>窗口</span></span>' : '<span class="studio-chrome-sep">|</span>'}` : ''}
          ${isMacosBar && chromeBrand ? '' : `<span class="studio-chrome-topic">${escapeAttrHtml(chromeTopic)}</span>`}
        </div>
        <div id="studio-chrome-chapter" class="studio-chrome-chapter"></div>
      </div>`
          : ''
      }
      <div id="studio-subtabs" class="studio-subtabs${isStepperStyle ? ' is-stepper' : ''}"></div>
      <div id="studio-section-header" class="studio-section-header${showTopBar ? ' has-top-bar' : ''}"><span id="studio-sec-idx" class="studio-sec-idx"></span><span id="studio-sec-title" class="studio-sec-title"></span></div>
      ${brandBugHtml}
    </div>`
    : '';

  const primitivesCssTag = needsPrimitives ? `  <link rel="stylesheet" href="runtime/kf-primitives.css">\n` : '';
  const primitivesScriptTag = needsPrimitives ? `  <script src="runtime/kf-primitives.js"></script>\n` : '';
  const spritePlayerScriptTag = needsSpritePlayer ? `  <script src="runtime/kf-sprite-player.js"></script>\n` : '';
  const aRollFgMatteHtml = resolvedMatteRel
    ? `
    <div id="layer-aroll-fg" aria-hidden="true">
      <div id="aroll-camera-fg">
        <video id="a-roll-fg-matte" src="${escapeAttrHtml(resolvedMatteRel)}" data-start="0" data-duration="${parsed.durationSec}" data-track-index="0" muted playsinline></video>
      </div>
    </div>`
    : '';

  const aRollMediaHtml = audioProxy
    ? `        <video id="a-roll-master" data-src="assets/a-roll.mp4" data-duration="${parsed.durationSec}" data-track-index="0" playsinline></video>
        <audio id="a-roll-audio" src="${escapeAttrHtml(audioProxy.audioRel)}" data-start="0" data-duration="${parsed.durationSec}" data-track-index="0" data-has-audio="true" preload="auto"></audio>
        <canvas id="a-roll-proxy-canvas" class="studio-aroll-proxy" aria-hidden="true" data-layout-ignore="true"></canvas>`
    : `        <video id="a-roll-master" src="assets/a-roll.mp4" data-src="assets/a-roll.mp4" data-start="0" data-duration="${parsed.durationSec}" data-track-index="0" data-has-audio="true" playsinline></video>
        <canvas id="a-roll-proxy-canvas" class="studio-aroll-proxy" aria-hidden="true" data-layout-ignore="true"></canvas>`;

  const aRollHoleSvgHtml = `    <svg id="studio-aroll-hole-svg" width="0" height="0" aria-hidden="true" data-layout-ignore="true" style="position:absolute;width:0;height:0;pointer-events:none;overflow:hidden">
      <defs>
        <linearGradient id="studio-aroll-hole-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#000000"/>
          <stop offset="100%" stop-color="#ffffff"/>
        </linearGradient>
        <mask id="studio-aroll-hole-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${parsed.width}" height="${parsed.height}">
          <rect x="0" y="0" width="${parsed.width}" height="${parsed.height}" fill="#ffffff"/>
          <rect id="studio-aroll-hole-rect" x="0" y="0" width="0" height="0" rx="0" ry="0" fill="#000000" fill-opacity="0"/>
        </mask>
      </defs>
    </svg>`;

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
  <div id="root" data-composition-id="root" data-width="${parsed.width}" data-height="${parsed.height}" data-duration="${parsed.durationSec}" data-kf-theme="${themeId}" data-kf-polarity="${isLightThemeId(themeId) ? 'light' : 'dark'}">
${aRollHoleSvgHtml}
    <div id="layer-under-aroll">
      <div class="studio-bg-pattern" aria-hidden="true"></div>${backdropLayerHtml}

      <div id="layer-world-backdrop" data-layout-allow-overflow="true" data-layout-allow-overlap="true" data-layout-allow-occlusion="true">
${worldBackdropSlotHtml}
      </div>

      <div id="layer-broll-back">
${backSlotHtml}
      </div>
    </div>

    <div id="layer-aroll">
      <div id="aroll-camera">
${aRollMediaHtml}
      </div>
      <div id="aroll-scrim" class="studio-aroll-scrim" aria-hidden="true"></div>
    </div>

    <div id="layer-broll-behind-speaker">
${behindSpeakerSlotHtml}
    </div>${aRollFgMatteHtml}

    <div id="layer-broll-front">
${frontSlotHtml}
    </div>${
      hasStageDim
        ? `
    <div id="layer-stage-dim" aria-hidden="true" data-layout-ignore="true"></div>
    <div id="layer-broll-focus">
${focusSlotHtml}
    </div>`
        : ''
    }
    <div id="layer-annotations" aria-hidden="true" data-layout-ignore="true"></div>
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
  <script src="runtime/stage-runtime.js"></script>
${spritePlayerScriptTag}${primitivesScriptTag}  <script src="ui-lib/kf.js"></script>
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
    proxyCount: Object.keys(proxies).length,
    proxies,
    audioProxy,
  };
}
