/**
 * Deterministic subtitle DOM renderer (`#studio-sub-anchor` / `#studio-sub-pill`).
 * Standalone static JS file checked by `cli/tools/validate-project.mjs`.
 */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatSubLine(line, emphasisWords) {
  var html = escapeHtml(line);
  if (!emphasisWords || !emphasisWords.length) return html;
  for (var i = 0; i < emphasisWords.length; i += 1) {
    var word = escapeHtml(emphasisWords[i]);
    if (!word) continue;
    html = html.split(word).join('<span class="studio-sub-em">' + word + '</span>');
  }
  return html;
}

function setupSubtitles(tl, totalDur, cues) {
  var anchor = document.getElementById('studio-sub-anchor');
  var pill = document.getElementById('studio-sub-pill');
  if (!anchor || !pill || !cues) return;

  var clock = { t: 0 };
  var lastIdx = -2;

  function renderSub() {
    var t = clock.t;
    var active = null;
    var activeIdx = -1;
    for (var i = 0; i < cues.length; i += 1) {
      if (t >= cues[i].startSec && t < cues[i].endSec) {
        active = cues[i];
        activeIdx = i;
        break;
      }
    }
    if (activeIdx === lastIdx) return;
    lastIdx = activeIdx;

    if (!active) {
      pill.classList.remove('is-visible');
      pill.innerHTML = '';
      anchor.classList.remove('is-avoid');
      return;
    }

    anchor.classList.toggle('is-avoid', Boolean(active.avoidCollision));
    pill.innerHTML = active.lines
      .map(function (line) {
        return '<span class="studio-sub-line">' + formatSubLine(line, active.emphasisWords) + '</span>';
      })
      .join('');
    pill.classList.add('is-visible');
  }

  tl.fromTo(
    clock,
    { t: 0 },
    { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderSub },
    0,
  );
  renderSub();
}
