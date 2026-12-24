export function emitSubtitleRuntimeScript(): string {
  return `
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
      0
    );
    renderSub();
  }
`;
}

export function emitFilmTextureScript(): string {
  return `
  function setupFilmTexture(tl, totalDur, enabled) {
    if (!enabled) return;
    var grainEl = document.getElementById('studio-grain');
    if (!grainEl) return;

    var canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') return;
    var SIZE = 128;
    canvas.width = SIZE;
    canvas.height = SIZE;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Deterministic mulberry32 PRNG — generates 8 zero-mean noise tiles (equal bright & dark specks, zero black lift)
    var seed = 0x51a7f11e;
    function nextRand() {
      seed = (seed + 0x6d2b79f5) >>> 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    var tiles = [];
    for (var n = 0; n < 8; n += 1) {
      var img = ctx.createImageData(SIZE, SIZE);
      var data = img.data;
      for (var p = 0; p < data.length; p += 4) {
        var r = nextRand();
        if (r < 0.36) {
          data[p] = 255;
          data[p + 1] = 255;
          data[p + 2] = 255;
          data[p + 3] = 26;
        } else if (r < 0.72) {
          data[p] = 0;
          data[p + 1] = 0;
          data[p + 2] = 0;
          data[p + 3] = 26;
        } else {
          data[p + 3] = 0;
        }
      }
      ctx.putImageData(img, 0, 0);
      tiles.push('url("' + canvas.toDataURL('image/png') + '")');
    }

    var clock = { t: 0 };
    var lastStep = -1;
    var lastBypassed = false;

    function isGrainBypassed() {
      if (window.__STUDIO_RENDER_LAYER__ === 'overlay') return true;
      var rootNode = document.getElementById('root');
      return Boolean(rootNode && rootNode.getAttribute('data-preview-lite') === 'true');
    }

    function renderGrain() {
      if (isGrainBypassed()) {
        if (!lastBypassed) {
          grainEl.style.backgroundImage = '';
          grainEl.style.opacity = '0';
          lastBypassed = true;
          lastStep = -1;
        }
        return;
      }
      if (lastBypassed) {
        grainEl.style.opacity = '';
        lastBypassed = false;
      }
      var step = Math.floor(Math.max(0, clock.t) * 15); // 2-frame cadence at 30fps
      if (step === lastStep) return;
      lastStep = step;
      grainEl.style.backgroundImage = tiles[step % tiles.length];
      grainEl.style.backgroundPosition = ((step * 137) % SIZE) + 'px ' + ((step * 59) % SIZE) + 'px';
    }

    window.__STUDIO_ON_PREVIEW_LITE_TOGGLE__ = function () {
      renderGrain();
    };

    tl.fromTo(
      clock,
      { t: 0 },
      { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderGrain },
      0
    );
    renderGrain();
  }
`;
}
