import { STAGING_GEOMETRY, type AspectRatio, type Timeline } from '@studio/schema';

export interface CompiledCameraKeyframe {
  segmentId: string;
  startSec: number;
  endSec: number;
  transitionIn: string;
  cameraMove: string;
  rect: {
    x: number;
    y: number;
    w: number;
    h: number;
    radiusPx: number;
    scale: number;
    visible: boolean;
    featherLeftPct: number;
    featherRightPct: number;
    featherTopPct: number;
    featherBottomPct: number;
  };
}

export function buildCameraSchedule(timeline: Timeline): CompiledCameraKeyframe[] {
  const ratio: AspectRatio = timeline.aspectRatio;
  return timeline.aRoll.segments.map((seg) => {
    const geom = STAGING_GEOMETRY[ratio][seg.layout];
    return {
      segmentId: seg.segmentId,
      startSec: seg.startSec,
      endSec: seg.endSec,
      transitionIn: seg.transitionIn,
      cameraMove: seg.cameraMove,
      rect: {
        ...geom.aroll,
        featherLeftPct: geom.aroll.featherLeftPct ?? 0,
        featherRightPct: geom.aroll.featherRightPct ?? 0,
        featherTopPct: geom.aroll.featherTopPct ?? 0,
        featherBottomPct: geom.aroll.featherBottomPct ?? 0,
      },
    };
  });
}

/**
 * Generates deterministic JS runtime code that drives the single continuous A-roll
 * video viewport (`#aroll-camera`) purely from timeline clock `t` (backward-seek exact).
 */
export function emitARollCameraScript(): string {
  return `
  function setupARollCamera(tl, totalDur, schedule, focus) {
    var box = document.getElementById('aroll-camera');
    var video = document.getElementById('a-roll-master');
    var fgBox = document.getElementById('aroll-camera-fg');
    var fgVideo = document.getElementById('a-roll-fg-matte');
    if (!box || !video || !schedule || !schedule.length) return;

    var objPos = (focus.x * 100).toFixed(1) + '% ' + (focus.y * 100).toFixed(1) + '%';
    video.style.objectPosition = objPos;
    if (fgVideo) fgVideo.style.objectPosition = objPos;

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function easeOutCubic(t) { var u = 1 - t; return 1 - u * u * u; }
    function easeOutQuart(t) { var u = 1 - t; return 1 - u * u * u * u; }
    function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function endMoveScaleOf(seg) {
      if (seg.cameraMove === 'slow-push') return 1.06;
      if (seg.cameraMove === 'slow-pull') return 1.0;
      if (seg.cameraMove === 'slow-pan') return 1.08;
      if (seg.cameraMove === 'push-pan-left' || seg.cameraMove === 'push-pan-right') return 1.21;
      if (seg.cameraMove === 'punch-in' && seg.rect.scale <= 1.01) return 1.12;
      return 1;
    }

    function moveOffsetXOf(seg, localT, segP) {
      if (seg.cameraMove === 'slow-pan') {
        return lerp(-2.4, 2.4, segP);
      }
      if (seg.cameraMove === 'push-pan-left') {
        var easeL = easeOutCubic(clamp01(localT / 0.48));
        return (0.28 - focus.x) * 100 * easeL;
      }
      if (seg.cameraMove === 'push-pan-right') {
        var easeR = easeOutCubic(clamp01(localT / 0.48));
        return (0.72 - focus.x) * 100 * easeR;
      }
      return 0;
    }

    function endMoveOffsetXOf(seg) {
      return moveOffsetXOf(seg, Math.max(0.5, seg.endSec - seg.startSec), 1);
    }

    var REFRAME_DUR = 0.46;
    var clock = { t: 0 };

    function renderCamera() {
      var t = clock.t;
      var idx = 0;
      for (var i = 0; i < schedule.length; i += 1) {
        if (t >= schedule[i].startSec) idx = i;
      }
      var cur = schedule[idx];
      var prev = idx > 0 ? schedule[idx - 1] : cur;
      var localT = Math.max(0, t - cur.startSec);
      var segDur = Math.max(0.001, cur.endSec - cur.startSec);
      var segP = clamp01(localT / segDur);

      var blend = 1;
      if (idx > 0 && cur.transitionIn === 'reframe-slide') {
        blend = easeInOutCubic(clamp01(localT / REFRAME_DUR));
      }

      var x = lerp(prev.rect.x, cur.rect.x, blend);
      var y = lerp(prev.rect.y, cur.rect.y, blend);
      var w = lerp(prev.rect.w, cur.rect.w, blend);
      var h = lerp(prev.rect.h, cur.rect.h, blend);
      var r = lerp(prev.rect.radiusPx, cur.rect.radiusPx, blend);
      var fl = lerp(prev.rect.featherLeftPct || 0, cur.rect.featherLeftPct || 0, blend);
      var fr = lerp(prev.rect.featherRightPct || 0, cur.rect.featherRightPct || 0, blend);
      var ft = lerp(prev.rect.featherTopPct || 0, cur.rect.featherTopPct || 0, blend);
      var fb = lerp(prev.rect.featherBottomPct || 0, cur.rect.featherBottomPct || 0, blend);

      // Apply camera move modifier cleanly
      var curMoveScale = 1;
      if (cur.cameraMove === 'slow-push') {
        curMoveScale = lerp(1, 1.06, segP);
      } else if (cur.cameraMove === 'slow-pull') {
        curMoveScale = lerp(1.06, 1.0, segP);
      } else if (cur.cameraMove === 'slow-pan') {
        curMoveScale = 1.08;
      } else if (cur.cameraMove === 'push-pan-left' || cur.cameraMove === 'push-pan-right') {
        var pushEase = easeOutCubic(clamp01(localT / 0.48));
        curMoveScale = lerp(1.0, 1.18, pushEase) + lerp(0, 0.03, segP);
      } else if (cur.cameraMove === 'punch-in' && cur.rect.scale <= 1.01) {
        curMoveScale = 1.12;
      } else if (cur.cameraMove === 'punch-out') {
        curMoveScale = lerp(1.08, 1.0, easeOutCubic(clamp01(localT / 0.28)));
      }

      // Chapter-wipe reveal: speaker is immediately 100% opaque behind lifting curtain and settles smoothly
      var wipeSettleScale = 1;
      if (idx > 0 && !prev.rect.visible && cur.rect.visible && cur.transitionIn === 'chapter-wipe') {
        wipeSettleScale = lerp(1.07, 1.0, easeOutQuart(clamp01(localT / 0.48)));
      }

      var prevFinalScale = prev.rect.scale * endMoveScaleOf(prev);
      var curFinalScale = cur.rect.scale * curMoveScale * wipeSettleScale;
      var finalScale = lerp(prevFinalScale, curFinalScale, blend);

      // Auto-center speaker face inside compact PiP circle/portrait frame OR apply full-screen push-pan / slow-pan without ever revealing black edges
      var prevPip = (prev.rect.w < 45 && prev.rect.h < 45) ? 1 : 0;
      var curPip = (cur.rect.w < 45 && cur.rect.h < 45) ? 1 : 0;
      var pipBlend = lerp(prevPip, curPip, blend);
      var prevPanX = idx > 0 ? endMoveOffsetXOf(prev) : 0;
      var curPanX = moveOffsetXOf(cur, localT, segP);
      var desiredPanX = lerp(prevPanX, curPanX, blend) * (1 - pipBlend);
      var maxScaleDelta = Math.max(0, finalScale - 1);
      var txPct = clamp(
        (0.5 - focus.x) * 100 * pipBlend + desiredPanX,
        -(1 - focus.x) * maxScaleDelta * 100,
        focus.x * maxScaleDelta * 100
      );
      var tyPct = clamp(
        (0.44 - focus.y) * 100 * pipBlend,
        -(1 - focus.y) * maxScaleDelta * 100,
        focus.y * maxScaleDelta * 100
      );

      var visOpacity = cur.rect.visible ? 1 : 0;
      if (idx > 0 && prev.rect.visible !== cur.rect.visible && cur.transitionIn === 'cross-dissolve') {
        visOpacity = lerp(prev.rect.visible ? 1 : 0, cur.rect.visible ? 1 : 0, clamp01(localT / 0.3));
      }

      box.style.left = x.toFixed(3) + '%';
      box.style.top = y.toFixed(3) + '%';
      box.style.width = w.toFixed(3) + '%';
      box.style.height = h.toFixed(3) + '%';
      box.style.borderRadius = r.toFixed(1) + 'px';
      box.style.opacity = visOpacity.toFixed(3);
      box.classList.toggle('is-framed', r > 2);
      box.classList.toggle('is-circle', r > 55);

      var maskValue = '';
      if (fl > 0.2 || fr > 0.2) {
        var leftStop = fl.toFixed(2) + '%';
        var rightStop = (100 - fr).toFixed(2) + '%';
        maskValue = 'linear-gradient(90deg, ' +
          (fl > 0.2 ? 'transparent 0%, #000 ' + leftStop : '#000 0%') + ', ' +
          (fr > 0.2 ? '#000 ' + rightStop + ', transparent 100%' : '#000 100%') + ')';
      } else if (ft > 0.2 || fb > 0.2) {
        var topStop = ft.toFixed(2) + '%';
        var bottomStop = (100 - fb).toFixed(2) + '%';
        maskValue = 'linear-gradient(180deg, ' +
          (ft > 0.2 ? 'transparent 0%, #000 ' + topStop : '#000 0%') + ', ' +
          (fb > 0.2 ? '#000 ' + bottomStop + ', transparent 100%' : '#000 100%') + ')';
      }
      box.style.webkitMaskImage = maskValue;
      box.style.maskImage = maskValue;
      box.classList.toggle('is-feathered', maskValue !== '');

      video.style.transform =
        'translate(' + txPct.toFixed(3) + '%, ' + tyPct.toFixed(3) + '%) scale(' + finalScale.toFixed(4) + ')';
      video.style.transformOrigin = (focus.x * 100).toFixed(1) + '% ' + (focus.y * 100).toFixed(1) + '%';

      // Mirror identical camera rect & lens transform onto optional 2.5D Depth Sandwich matte foreground
      if (fgBox && fgVideo) {
        fgBox.style.left = box.style.left;
        fgBox.style.top = box.style.top;
        fgBox.style.width = box.style.width;
        fgBox.style.height = box.style.height;
        fgBox.style.borderRadius = box.style.borderRadius;
        fgBox.style.opacity = box.style.opacity;
        fgBox.style.webkitMaskImage = maskValue;
        fgBox.style.maskImage = maskValue;
        fgVideo.style.transform = video.style.transform;
        fgVideo.style.transformOrigin = video.style.transformOrigin;
      }
    }

    tl.fromTo(
      clock,
      { t: 0 },
      { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderCamera },
      0
    );
    renderCamera();
  }
`;
}
