/**
 * Slot gallery (clean-room MIT): builds a throwaway verification project that mounts every
 * ui-lib component demo into a real stage slot, so the slot-aware type scale can be eyeballed
 * for overflow / bad wraps across all components in one contact sheet.
 */
import {
  ProjectConfigSchema,
  StoryboardSchema,
  TranscriptFileSchema,
  type ProjectConfig,
  type SpeakerLayoutPreset,
  type Storyboard,
  type TranscriptFile,
} from '@studio/schema';
import { listAllCatalogEntries } from './catalog-inspect.ts';

export const SLOT_GALLERY_PROJECT_ID = '_slot-gallery';

/** Components that only make sense as side overlays are tested on a full-screen speaker. */
const OVERLAY_FIRST = new Set([
  'beat-stack', 'clean-heading', 'alert-banner', 'annotation-cue', 'icon-pop', 'countdown-cue',
  'danmu-praise', 'word-slot-cycle', 'kinetic-phrase', 'slider-pill', 'audio-wave-overlay',
  'archive-stamp', 'metric-sparkline', 'platform-cta', 'creator-follow-card', 'logo-reveal',
  'brace-expand', 'avatar-slot-cycle', 'keyword-callout', 'lower-third', 'chat-thread', 'social-card',
]);

const SKIP = new Set(['sample']);

export interface SlotGalleryShot {
  segmentId: string;
  componentId: string;
  layout: SpeakerLayoutPreset;
  snapshotSec: number;
}

export interface SlotGalleryPlan {
  project: ProjectConfig;
  transcript: TranscriptFile;
  storyboard: Storyboard;
  shots: SlotGalleryShot[];
  durationSec: number;
}

export function buildSlotGalleryPlan(options: {
  studioRoot: string;
  /** Layouts every structural component is mounted into (default: split-primary). */
  layouts?: SpeakerLayoutPreset[];
  /** Restrict to these component ids. */
  only?: string[];
  themeId?: Storyboard['themeId'];
}): SlotGalleryPlan {
  const layouts: SpeakerLayoutPreset[] = options.layouts?.length ? options.layouts : ['split-primary'];
  const onlySet = options.only?.length ? new Set(options.only) : null;
  const entries = listAllCatalogEntries(options.studioRoot)
    .filter((e) => e.kind === 'library' && !SKIP.has(e.id) && (!onlySet || onlySet.has(e.id)))
    .sort((a, b) => a.id.localeCompare(b.id));

  const segments: Storyboard['segments'] = [];
  const cues: TranscriptFile['cues'] = [];
  const shots: SlotGalleryShot[] = [];
  let t = 0;
  let n = 0;
  for (const entry of entries) {
    const example = (entry.example ?? {}) as Record<string, unknown>;
    const durSec = Math.max(1.2, Number(example.durSec) || entry.defaultDur || 3);
    const segDur = Number((durSec + 0.8).toFixed(2));
    const entryLayouts: SpeakerLayoutPreset[] = OVERLAY_FIRST.has(entry.id) ? ['full-center'] : layouts;
    for (const layout of entryLayouts) {
      n += 1;
      const id = `seg-${String(n).padStart(3, '0')}`;
      const startSec = Number(t.toFixed(2));
      const endSec = Number((t + segDur).toFixed(2));
      segments.push({
        id,
        startSec,
        endSec,
        transcriptExcerpt: entry.id,
        visualSubject: `${entry.id} @ ${layout}`,
        speakerLayout: layout,
        layoutRationale: 'slot-gallery 字阶验收',
        cameraMove: 'static',
        transitionIn: 'hard-cut',
        bRoll: {
          mode: 'library',
          componentId: entry.id,
          ...(typeof example.variant === 'string' ? { variant: example.variant } : {}),
          durSec,
          enterEffect: 'none',
          exitEffect: 'none',
          props: (example.props as Record<string, unknown>) ?? {},
          motionRationale: 'slot-gallery 字阶验收',
        },
        subtitleEmphasisWords: [],
        requiredUserInputs: [],
      });
      cues.push({ index: n, startSec, endSec: Number((endSec - 0.05).toFixed(2)), text: entry.id });
      shots.push({ segmentId: id, componentId: entry.id, layout, snapshotSec: Number((endSec - 0.3).toFixed(2)) });
      t = endSec;
    }
  }
  const durationSec = Number(Math.max(1, t).toFixed(2));
  const themeId = options.themeId ?? 'matte-charcoal';

  const project = ProjectConfigSchema.parse({
    projectId: 'slot-gallery',
    title: 'Slot gallery · 字阶验收',
    aspectRatio: '16:9',
    themeId,
    aRollPath: 'assets/a-roll.mp4',
    srtPath: 'assets/subtitles.srt',
    durationSec,
    sourceWidth: 1920,
    sourceHeight: 1080,
    filmTexture: false,
  });
  const transcript = TranscriptFileSchema.parse({
    projectId: project.projectId,
    sourceSrt: 'assets/subtitles.srt',
    durationSec,
    cues,
  });
  const storyboard = StoryboardSchema.parse({
    version: '1.0',
    projectId: project.projectId,
    title: project.title,
    aspectRatio: '16:9',
    themeId,
    durationSec,
    approvedByUser: true,
    directorNotes: ['自动生成：逐个组件 demo 挂入真实槽位，用于槽位感知字阶目检。'],
    segments,
  });
  return { project, transcript, storyboard, shots, durationSec };
}
