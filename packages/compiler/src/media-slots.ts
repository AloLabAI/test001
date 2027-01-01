/**
 * Single-source-of-truth Media Component Policy & Slot Extractor (MIT).
 *
 * Replaces all legacy `mode === 'media-frame'` hardcoding across compile, lint,
 * video-proxy, image-probe, sfx-plan, and channel-brain with unified component metadata.
 */

import { buildMediaComponentPolicySets } from './component-registry.ts';

export type MediaPolicy = 'none' | 'optional' | 'required';

const _liveMediaPolicies = buildMediaComponentPolicySets();

/** Derived directly from `ui-lib/components/*.js` `KF.define.mediaPolicy === 'required'`. */
export const MEDIA_REQUIRED_COMPONENTS: Set<string> = _liveMediaPolicies.required;

/** Derived directly from `ui-lib/components/*.js` `KF.define.mediaPolicy === 'optional'`. */
export const MEDIA_OPTIONAL_COMPONENTS: Set<string> = _liveMediaPolicies.optional;

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i;

export interface ExtractedMediaRef {
  fieldPath: string;
  src: string;
  kind: 'image' | 'video';
  role: 'broll' | 'wall-tile';
  optional: boolean;
}

export function getComponentMediaPolicy(componentId?: string): MediaPolicy {
  if (!componentId) return 'none';
  if (MEDIA_REQUIRED_COMPONENTS.has(componentId)) return 'required';
  if (MEDIA_OPTIONAL_COMPONENTS.has(componentId)) return 'optional';
  return 'none';
}

export function isMediaRequiredComponent(componentId?: string): boolean {
  return Boolean(componentId && MEDIA_REQUIRED_COMPONENTS.has(componentId));
}

export function isLikelyVideoMediaPath(src: string): boolean {
  return VIDEO_EXT_RE.test(src.trim());
}

function parseMediaValue(
  raw: unknown,
  explicitMediaType?: unknown,
): { src: string; kind: 'image' | 'video' } | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const kind =
      explicitMediaType === 'video'
        ? 'video'
        : explicitMediaType === 'image'
          ? 'image'
          : isLikelyVideoMediaPath(trimmed)
            ? 'video'
            : 'image';
    return { src: trimmed, kind };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const trimmed = typeof rec.src === 'string' ? rec.src.trim() : '';
    if (!trimmed) return null;
    const k = rec.kind ?? rec.mediaType ?? explicitMediaType;
    const kind =
      k === 'video'
        ? 'video'
        : k === 'image'
          ? 'image'
          : isLikelyVideoMediaPath(trimmed)
            ? 'video'
            : 'image';
    return { src: trimmed, kind };
  }
  return null;
}

/**
 * Extracts every media asset reference declared in a B-roll clip's `props`,
 * uniformly supporting both `required` media components (`media-*`) and `optional`
 * hybrid components (`card-stack`, `multi-phone-showcase`, `entity-card`, etc.)
 * as well as custom components.
 */
export function extractClipMediaRefs(
  componentId: string | undefined,
  props: Record<string, unknown> | undefined,
): ExtractedMediaRef[] {
  if (!props || typeof props !== 'object') return [];
  const refs: ExtractedMediaRef[] = [];
  const policy = getComponentMediaPolicy(componentId);
  const optional = policy !== 'required';

  const pushIfValid = (
    fieldPath: string,
    raw: unknown,
    role: 'broll' | 'wall-tile' = 'broll',
    explicitType?: unknown,
    isOpt = optional,
  ) => {
    const parsed = parseMediaValue(raw, explicitType);
    if (!parsed) return;
    refs.push({
      fieldPath,
      src: parsed.src,
      kind: parsed.kind,
      role,
      optional: isOpt,
    });
  };

  // Top-level single-media fields (media-stage, media-crash-zoom, entity-card, social-card, creator-follow-card, logo-reveal, custom)
  pushIfValid('media', props.media, 'broll', props.mediaType);
  if (props.media === undefined) {
    pushIfValid('mediaSrc', props.mediaSrc, 'broll', props.mediaType);
    if (props.mediaSrc === undefined) {
      pushIfValid('imageSrc', props.imageSrc, 'broll', props.mediaType);
    }
    pushIfValid('coverSrc', props.coverSrc, 'broll');
    pushIfValid('avatarSrc', props.avatarSrc, 'broll');
    pushIfValid('logoSrc', props.logoSrc, 'broll');
  }
  pushIfValid('hiresSrc', props.hiresSrc, 'broll', 'image', true);
  pushIfValid('previewSrc', props.previewSrc, 'broll', props.previewMediaType, true);

  // Array slots: items[], steps[], outputs[], rows[], flyers[]
  const scanArray = (
    key: string,
    keys: string[],
    role: 'broll' | 'wall-tile',
  ) => {
    const arr = props[key];
    if (!Array.isArray(arr)) return;
    arr.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const rec = entry as Record<string, unknown>;
      for (const k of keys) {
        if (rec[k] !== undefined) {
          pushIfValid(`${key}[${idx}].${k}`, rec[k], role, rec.mediaType);
          break;
        }
      }
      if (rec.previewSrc !== undefined) {
        pushIfValid(`${key}[${idx}].previewSrc`, rec.previewSrc, 'broll', rec.previewMediaType, true);
      }
    });
  };

  scanArray('items', ['media', 'src', 'imageSrc', 'imgSrc', 'iconSrc'], 'broll');
  scanArray('steps', ['media', 'imgSrc', 'src'], 'broll');
  scanArray('outputs', ['media', 'imgSrc', 'src'], 'broll');
  scanArray('rows', ['media', 'logoSrc', 'src'], 'broll');
  scanArray('flyers', ['media', 'src'], 'wall-tile');

  return refs;
}
