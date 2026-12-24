import type {
  AudioClip,
  SfxCategory,
  SfxCue,
  SfxSize,
  SfxTier,
  Storyboard,
} from '@studio/schema';
import type { SfxIndex, SfxIndexItem } from './sfx-lib.ts';
import { mulberry32 } from './prng.ts';
import { isMediaRequiredComponent } from './media-slots.ts';

export const TIER_DB: Record<SfxTier, number> = {
  main: 0,
  support: -10,
  ambient: -18,
};

// Naturally punchy or bright categories get gentle default trim so mixes stay balanced
export const CAT_DB: Partial<Record<SfxCategory, number>> = {
  stamp: -4,
  impact: -3,
  whoosh: -3,
  typing: -6,
  suspense: -6,
  riser: -2,
  ding: -8,
  correct: -8,
  sparkle: -6,
  question: -7,
  scan: -7,
  notify: -4,
  flip: -4,
  dismiss: -4,
  pop: -4,
  wrong: -4,
  up: -3,
};

export const PEAK_ALIGN_CATEGORIES = new Set<SfxCategory>([
  'whoosh',
  'riser',
  'rewind',
  'up',
  'sparkle',
  'suspense',
]);

const JITTER: Record<SfxTier, { db: number; pitch: number }> = {
  main: { db: 1, pitch: 0.03 },
  support: { db: 2, pitch: 0.05 },
  ambient: { db: 2, pitch: 0.05 },
};

function filterBySize(items: SfxIndexItem[], size?: SfxSize): SfxIndexItem[] {
  if (!size || items.length < 3) {
    return items;
  }
  const sorted = [...items].sort((a, b) => a.d - b.d);
  const n = sorted.length;
  const bounds: Record<SfxSize, [number, number]> = {
    s: [0, Math.ceil(n / 3)],
    m: [Math.floor(n / 3), Math.ceil((2 * n) / 3)],
    l: [Math.floor((2 * n) / 3), n],
  };
  const [lo, hi] = bounds[size];
  const slice = sorted.slice(lo, hi);
  return slice.length > 0 ? slice : items;
}

/**
 * Deterministically compiles semantic SFX cues into concrete timed `AudioClip` entries:
 * - Anti-repeat variant rotation (avoids last 6 picks per category)
 * - Automatic peak pre-roll alignment (`align: 'peak'` for whoosh/riser/rewind/up/sparkle/suspense)
 * - Subtle seeded volume (±1–2 dB) & pitch (±3–5%) variation so repeated cues never sound robotic
 */
export function planSfxCues(
  cues: SfxCue[],
  index: SfxIndex,
  options?: { seed?: number; gain?: number },
): AudioClip[] {
  const seed = options?.seed ?? 7;
  const gain = options?.gain ?? 0.55;
  const rand = mulberry32(seed);
  const recent: Record<string, string[]> = {};

  const sorted = [...cues].sort((a, b) => a.at - b.at);

  return sorted.map((cue, idx) => {
    const catEntry = index.cats[cue.cat];
    if (!catEntry || catEntry.items.length === 0) {
      throw new Error(`音效库索引中缺少类别 "${cue.cat}"，请检查 SFX 库或运行 npm run sfx-init-starter`);
    }

    const tier: SfxTier = cue.tier ?? 'main';
    let item: SfxIndexItem;

    if (cue.pick !== undefined) {
      const picked = catEntry.items[cue.pick - 1];
      if (!picked) {
        throw new Error(`音效类 "${cue.cat}" 不存在第 ${cue.pick} 个变体（共 ${catEntry.items.length} 个）`);
      }
      item = picked;
    } else {
      const pool = filterBySize(catEntry.items, cue.size);
      const history = recent[cue.cat] ?? [];
      const avoid = history.slice(-Math.min(6, Math.max(0, pool.length - 1)));
      const fresh = pool.filter((candidate) => !avoid.includes(candidate.f));
      const candidates = fresh.length > 0 ? fresh : pool;
      item = candidates[Math.floor(rand() * candidates.length)]!;
    }

    recent[cue.cat] = [...(recent[cue.cat] ?? []), item.f];

    const jitter = JITTER[tier];
    const totalDb =
      TIER_DB[tier] +
      (CAT_DB[cue.cat] ?? 0) +
      (cue.db ?? 0) +
      (rand() * 2 - 1) * jitter.db;
    const pitch = Number((1 + (rand() * 2 - 1) * jitter.pitch).toFixed(4));
    const align = cue.align ?? (PEAK_ALIGN_CATEGORIES.has(cue.cat) ? 'peak' : 'start');
    const rawStart = align === 'peak' ? cue.at - item.p : cue.at;
    const startSec = Number(Math.max(0, rawStart).toFixed(3));
    const volume = Number(Math.min(2, Math.max(0.001, gain * Math.pow(10, totalDb / 20))).toFixed(4));
    const durationSec = Number((cue.len ? Math.min(item.d, cue.len) : item.d).toFixed(3));
    const cut = Boolean(cue.len && cue.len < item.d);

    return {
      id: `sfx-${String(idx + 1).padStart(3, '0')}-${cue.cat}`,
      kind: 'sfx',
      src: item.f,
      startSec,
      durationSec: Math.max(0.02, durationSec),
      volume,
      atSec: Number(cue.at.toFixed(3)),
      peakAtSec: item.p,
      cat: cue.cat,
      tier,
      pitch,
      db: Number(totalDb.toFixed(2)),
      cut,
      note: cue.note,
      segmentId: cue.segmentId,
    };
  });
}

/**
 * Derives restrained, beat-aligned structural SFX cues directly from a Storyboard.
 * Enforces generous spacing so auto-derived cues enhance pacing without ever sounding noisy.
 */
export function deriveStructuralSfxCues(storyboard: Storyboard): SfxCue[] {
  const cues: SfxCue[] = [];
  let lastMainAt = -10;

  const pushMain = (cue: SfxCue) => {
    if (cue.at - lastMainAt < 1.8) return;
    lastMainAt = cue.at;
    cues.push({ ...cue, tier: 'main' });
  };

  for (let i = 0; i < storyboard.segments.length; i += 1) {
    const seg = storyboard.segments[i]!;
    const prev = i > 0 ? storyboard.segments[i - 1] : null;

    // 1. Opening hook hit
    if (i === 0 && seg.bRoll.mode === 'library' && seg.bRoll.componentId === 'title-card') {
      pushMain({
        at: Number((seg.startSec + 0.12).toFixed(2)),
        cat: 'impact',
        tier: 'main',
        size: 'm',
        note: `${seg.id} 开场标题定调`,
        segmentId: seg.id,
      });
    }

    // 2. Physical layout transitions (chapter-wipe / reframe-slide)
    if (prev && seg.transitionIn === 'chapter-wipe') {
      pushMain({
        at: Number(seg.startSec.toFixed(2)),
        cat: 'whoosh',
        tier: 'main',
        align: 'peak',
        size: 'm',
        note: `${seg.id} 幕布揭开切回真人`,
        segmentId: seg.id,
      });
    } else if (prev && seg.transitionIn === 'reframe-slide' && prev.speakerLayout !== seg.speakerLayout) {
      pushMain({
        at: Number((seg.startSec + 0.12).toFixed(2)),
        cat: 'whoosh',
        tier: 'main',
        align: 'peak',
        size: 's',
        note: `${seg.id} 站位切换 ${prev.speakerLayout}→${seg.speakerLayout}`,
        segmentId: seg.id,
      });
    } else if (
      prev &&
      (seg.bRoll.enterEffect === 'carousel-left' ||
        seg.bRoll.enterEffect === 'carousel-right' ||
        seg.bRoll.enterEffect === 'carousel-up' ||
        seg.bRoll.enterEffect === 'carousel-down' ||
        seg.bRoll.enterEffect === 'iris-reveal' ||
        ((prev.speakerLayout === 'pip-canvas' || prev.speakerLayout === 'pip-canvas-right') &&
          (seg.speakerLayout === 'pip-canvas' || seg.speakerLayout === 'pip-canvas-right') &&
          prev.bRoll.mode !== 'none' &&
          seg.bRoll.mode !== 'none'))
    ) {
      pushMain({
        at: Number((seg.startSec + 0.12).toFixed(2)),
        cat: 'whoosh',
        tier: 'main',
        align: 'peak',
        size: 's',
        note: `${seg.id} ${seg.bRoll.enterEffect === 'iris-reveal' ? '虹膜圆扩揭幕' : '白板整页推页衔接'}`,
        segmentId: seg.id,
      });
    }

    // 2b. Crash-zoom-punch emphatic push + landing hit
    if (
      seg.cameraMove === 'crash-zoom-punch' ||
      seg.bRoll.enterEffect === 'crash-zoom-punch'
    ) {
      const crashHitAt = Number((seg.startSec + 0.20).toFixed(2));
      const crashLanding =
        (seg.bRoll.props as Record<string, unknown> | undefined)?.crashLanding === 'slam'
          ? 'slam'
          : 'rebound';
      pushMain({
        at: crashHitAt,
        cat: 'whoosh',
        tier: 'main',
        align: 'peak',
        size: 's',
        note: `${seg.id} crash-zoom-punch 急推加速`,
        segmentId: seg.id,
      });
      cues.push({
        at: crashHitAt,
        cat: 'impact',
        tier: 'support',
        size: crashLanding === 'slam' ? 'm' : 's',
        note: `${seg.id} crash-zoom-punch ${crashLanding === 'slam' ? '撞停落点' : '回弹到位'}`,
        segmentId: seg.id,
      });
    }

    // 2c. Slot choreography match-cut SFX (both single-slot cross-segment & intra-segment sequence[])
    const emitSharedSfx = (st: NonNullable<typeof seg.bRoll.sharedTransition>, atEndSec: number, labelPrefix: string) => {
      if (st.role === 'enter') return;
      const stDur = st.durSec ?? 0.48;
      if (st.mode === 'flip-to-next') {
        pushMain({
          at: Number((atEndSec + stDur * 0.46).toFixed(2)),
          cat: 'flip',
          tier: 'main',
          size: 'm',
          note: `${labelPrefix} 整卡 3D 翻面切镜`,
          segmentId: seg.id,
        });
      } else if (st.mode === 'zoom-into-target' || st.mode === 'swap' || st.mode === 'absorb') {
        pushMain({
          at: Number((atEndSec + stDur * 0.36).toFixed(2)),
          cat: 'whoosh',
          tier: 'main',
          align: 'peak',
          size: st.mode === 'zoom-into-target' ? 'm' : 's',
          note: `${labelPrefix} 卡槽编排 (${st.mode})`,
          segmentId: seg.id,
        });
      } else if (st.mode === 'extract-box') {
        pushMain({
          at: Number((atEndSec + 0.14).toFixed(2)),
          cat: 'whoosh',
          tier: 'main',
          align: 'peak',
          size: 's',
          note: `${labelPrefix} 焦点框抽离切镜`,
          segmentId: seg.id,
        });
        cues.push({
          at: Number((atEndSec + 0.06).toFixed(2)),
          cat: 'pop',
          tier: 'support',
          size: 's',
          note: `${labelPrefix} 焦点框抬起脱离`,
          segmentId: seg.id,
        });
      }
    };
    if (seg.bRoll.sharedTransition) {
      emitSharedSfx(seg.bRoll.sharedTransition, seg.endSec, seg.id);
    }
    if (Array.isArray(seg.bRoll.sequence) && seg.bRoll.sequence.length > 0) {
      const seq = seg.bRoll.sequence;
      for (let k = 0; k < seq.length; k += 1) {
        const act = seq[k]!;
        const actEnd =
          typeof act.endOffsetSec === 'number'
            ? seg.startSec + act.endOffsetSec
            : k < seq.length - 1
              ? seg.startSec + seq[k + 1]!.startOffsetSec
              : seg.endSec;
        if (act.sharedTransition) {
          emitSharedSfx(act.sharedTransition, actEnd, `${seg.id}.seq${k + 1}`);
        }
      }
    }

    // 3. Support cues for media-* components (media-crash-zoom whoosh+impact / media-stage shutter)
    const primaryCompId = seg.bRoll.componentId;
    if (primaryCompId === 'media-crash-zoom') {
      const p = (seg.bRoll.props ?? {}) as Record<string, unknown>;
      const segDur = Math.max(0.6, seg.endSec - seg.startSec);
      const defPushAt = Math.min(Math.max(0.45, segDur * 0.28), Math.max(0.45, Math.min(1.30, segDur - 0.9)));
      const pushAt =
        typeof p.pushAt === 'number' && Number.isFinite(p.pushAt)
          ? Math.max(0.18, Math.min(Math.max(0.24, segDur - 0.45), p.pushAt))
          : defPushAt;
      const pushDur =
        typeof p.pushDur === 'number' && Number.isFinite(p.pushDur)
          ? Math.max(0.12, Math.min(0.36, p.pushDur))
          : 0.20;
      const hitAt = Number((seg.startSec + pushAt + pushDur).toFixed(2));
      const isSlam = seg.bRoll.variant === 'slam';
      pushMain({
        at: hitAt,
        cat: 'whoosh',
        tier: 'main',
        align: 'peak',
        size: 'm',
        note: `${seg.id} media-crash-zoom 急推到位`,
        segmentId: seg.id,
      });
      cues.push({
        at: hitAt,
        cat: 'impact',
        tier: 'support',
        size: isSlam ? 'm' : 's',
        note: `${seg.id} media-crash-zoom ${isSlam ? '撞停震屏冲击' : '过冲回弹落位'}`,
        segmentId: seg.id,
      });
    } else if (isMediaRequiredComponent(primaryCompId)) {
      cues.push({
        at: Number((seg.startSec + 0.1).toFixed(2)),
        cat: 'camera',
        tier: 'support',
        size: 's',
        note: `${seg.id} 实拍素材 ${primaryCompId} 出现`,
        segmentId: seg.id,
      });
    }

    // 4. Support cues for multi-beat spoken lists (`props.cues`)
    if (seg.bRoll.mode === 'library' && Array.isArray(seg.bRoll.props?.cues)) {
      const rawCues = seg.bRoll.props.cues as unknown[];
      const numericCues = rawCues.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const cat: SfxCategory =
        seg.bRoll.componentId === 'checklist-pop' ? 'correct' : 'pop';
      for (const offset of numericCues.slice(0, 5)) {
        cues.push({
          at: Number((seg.startSec + offset).toFixed(2)),
          cat,
          tier: 'support',
          size: 's',
          note: `${seg.id} ${seg.bRoll.componentId} 节拍`,
          segmentId: seg.id,
        });
      }
    }

    // 5. Support cues for custom macro-scene multi-beat state transitions (`bRoll.beats`)
    if (Array.isArray(seg.bRoll.beats) && seg.bRoll.beats.length > 0) {
      for (const beat of seg.bRoll.beats.slice(0, 6)) {
        if (beat.atSec <= 0.05) continue;
        cues.push({
          at: Number((seg.startSec + beat.atSec).toFixed(2)),
          cat: 'pop',
          tier: 'support',
          size: 's',
          note: `${seg.id} 状态跃迁：${beat.label}`,
          segmentId: seg.id,
        });
      }
    }

    // 5b. Support cues for stage-level zero-code annotations (`bRoll.annotations`)
    if (seg.bRoll.annotations) {
      const annClicks = seg.bRoll.annotations.cursor?.clicks ?? [];
      for (const c of annClicks) {
        cues.push({
          at: Number((seg.startSec + c).toFixed(2)),
          cat: 'click',
          tier: 'support',
          size: 's',
          note: `${seg.id} 标注光标点击`,
          segmentId: seg.id,
        });
      }
      for (const co of seg.bRoll.annotations.callouts ?? []) {
        cues.push({
          at: Number((seg.startSec + co.at).toFixed(2)),
          cat: 'pop',
          tier: 'support',
          size: 's',
          note: `${seg.id} 标注便签弹出`,
          segmentId: seg.id,
        });
        if (typeof co.strikeAt === 'number') {
          cues.push({
            at: Number((seg.startSec + co.strikeAt).toFixed(2)),
            cat: 'whoosh',
            tier: 'support',
            size: 's',
            note: `${seg.id} 标注便签划掉`,
            segmentId: seg.id,
          });
        }
      }
    }
  }

  return cues.sort((a, b) => a.at - b.at);
}
