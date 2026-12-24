/**
 * Emits deterministic browser JS that renders stage-level zero-code annotations
 * (`bRoll.annotations`: cursor, curved arrows & tilted sticky-note callouts)
 * over ANY component or media-frame on `#layer-annotations`.
 * Reuses internal `window.KFPrimitives` helpers (`createCursor`, `createCurvedArrow`, `createStickyTag`).
 */
export function emitStageAnnotationsScript(): string {
  return `
  function setupStageAnnotations(tl, totalDur, annotationClips, aspectRatio) {
    var layer = document.getElementById('layer-annotations');
    if (!layer || !Array.isArray(annotationClips) || annotationClips.length === 0) return;
    var P = window.KFPrimitives;
    if (!P) return;

    var isVertical = aspectRatio === '9:16';
    var arrowViewBox = isVertical ? [562.5, 1000] : [1000, 562.5];

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function easeOutCubic(t) { var u = 1 - t; return 1 - u * u * u; }

    annotationClips.forEach(function (clip) {
      var clipStart = Number(clip.startSec || 0);
      var clipEnd = Number(clip.endSec || totalDur);
      var clipDur = Math.max(0.1, clipEnd - clipStart);

      var host = document.createElement('div');
      host.id = 'ann-' + clip.id;
      host.className = 'studio-ann-clip';
      host.setAttribute('aria-hidden', 'true');
      host.setAttribute('data-layout-ignore', 'true');
      host.style.opacity = '0';
      layer.appendChild(host);

      var cursorCtrl = null;
      if (clip.cursor && typeof P.createCursor === 'function') {
        cursorCtrl = P.createCursor(host, clip.cursor);
      }

      var calloutEntries = [];
      if (Array.isArray(clip.callouts) && clip.callouts.length > 0) {
        clip.callouts.forEach(function (co) {
          var anchor = document.createElement('div');
          anchor.className = 'studio-ann-anchor';
          anchor.style.left = Number(co.x || 50).toFixed(2) + '%';
          anchor.style.top = Number(co.y || 50).toFixed(2) + '%';

          var hasStrike = typeof co.strikeAt === 'number' && Number.isFinite(co.strikeAt);
          var tagCtrl = typeof P.createStickyTag === 'function'
            ? P.createStickyTag({
                text: co.text || '',
                subText: co.subText,
                tone: co.tone || 'accent',
                tiltDeg: typeof co.tiltDeg === 'number' ? co.tiltDeg : -2.2,
                strike: hasStrike,
                strikeTone: 'danger',
              })
            : null;
          if (tagCtrl) {
            anchor.appendChild(tagCtrl.el);
            host.appendChild(anchor);
          }

          var arrowCtrl = null;
          if (co.arrowTo && typeof P.createCurvedArrow === 'function') {
            arrowCtrl = P.createCurvedArrow({
              from: { x: Number(co.x || 50), y: Number(co.y || 50) },
              to: { x: Number(co.arrowTo.x || 50), y: Number(co.arrowTo.y || 50) },
              bend: typeof co.bend === 'number' ? co.bend : -0.22,
              tone: co.tone || 'accent',
              strokeWidth: 4.2,
              viewBox: arrowViewBox,
            });
            host.appendChild(arrowCtrl.el);
          }

          calloutEntries.push({
            at: Number(co.at || 0),
            endAt: typeof co.endAt === 'number' ? Number(co.endAt) : clipDur,
            strikeAt: hasStrike ? Number(co.strikeAt) : null,
            anchor: anchor,
            tag: tagCtrl,
            arrow: arrowCtrl,
          });
        });
      }

      var clock = { t: 0 };
      function renderAnn() {
        var now = clock.t;
        var inWindow = now >= clipStart - 0.001 && (clipEnd >= totalDur - 0.01 ? now <= clipEnd + 0.001 : now < clipEnd - 0.0005);
        if (!inWindow) {
          host.style.opacity = '0';
          if (cursorCtrl && cursorCtrl.el) cursorCtrl.el.style.opacity = '0';
          return;
        }
        var localSec = Math.max(0, now - clipStart);
        var exitFade = clipEnd >= totalDur - 0.01 ? 1 : clamp01((clipEnd - now) / 0.16);
        host.style.opacity = exitFade.toFixed(3);

        if (cursorCtrl) {
          cursorCtrl.update(localSec, 1);
        }

        for (var i = 0; i < calloutEntries.length; i += 1) {
          var ce = calloutEntries[i];
          var alive = localSec >= ce.at && localSec <= ce.endAt;
          if (!alive) {
            if (ce.tag) ce.tag.update(0, 0);
            if (ce.arrow) ce.arrow.update(0);
            ce.anchor.style.opacity = '0';
            continue;
          }
          var enterP = clamp01((localSec - ce.at) / 0.34);
          var outFade = ce.endAt < clipDur - 0.02 ? clamp01((ce.endAt - localSec) / 0.18) : 1;
          var strikeP = ce.strikeAt !== null ? easeOutCubic(clamp01((localSec - ce.strikeAt) / 0.30)) : 0;
          ce.anchor.style.opacity = outFade.toFixed(3);
          if (ce.tag) ce.tag.update(enterP, strikeP);
          if (ce.arrow) {
            var arrowP = easeOutCubic(clamp01((localSec - ce.at - 0.08) / 0.36));
            ce.arrow.update(arrowP * outFade);
          }
        }
      }

      tl.fromTo(clock, { t: 0 }, { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderAnn }, 0);
      renderAnn();
    });
  }
`;
}
