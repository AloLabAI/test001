/**
 * Deterministic film grain & optical/screen-capture post-processing runtime (`#studio-grain`, `#studio-optical`).
 * Supports global & per-segment `opticalLens` presets (`off` | `subtle-glass` | `macro-screen` | `crt-soft`)
 * with zero WebGL overhead and bit-exact deterministic seeking.
 * Standalone static JS file checked by `cli/tools/validate-project.mjs`.
 */
function setupFilmTexture(tl, totalDur, enabled, opticalLensConfig, aRollSegments) {
  var grainEl = enabled ? document.getElementById('studio-grain') : null;
  var opticalEl = document.getElementById('studio-optical');
  var screenEl = document.getElementById('studio-optical-screen');

  var OPTICAL_DEFAULTS = {
    'subtle-glass': { strength: 1.0, vignette: 0.24, chroma: 0.18, scanlines: 0.0, reflection: 0.18 },
    'macro-screen': { strength: 1.0, vignette: 0.34, chroma: 0.24, scanlines: 0.36, reflection: 0.22 },
    'crt-soft': { strength: 1.0, vignette: 0.42, chroma: 0.30, scanlines: 0.52, reflection: 0.26 },
  };

  function normalizeOptical(raw) {
    if (!raw || raw === 'off') return null;
    if (typeof raw === 'string') {
      var base = OPTICAL_DEFAULTS[raw];
      return base ? Object.assign({ preset: raw }, base) : null;
    }
    if (typeof raw === 'object') {
      var preset = raw.preset || 'subtle-glass';
      if (preset === 'off') return null;
      var def = OPTICAL_DEFAULTS[preset] || OPTICAL_DEFAULTS['subtle-glass'];
      return {
        preset: preset,
        strength: typeof raw.strength === 'number' ? raw.strength : def.strength,
        vignette: typeof raw.vignette === 'number' ? raw.vignette : def.vignette,
        chroma: typeof raw.chroma === 'number' ? raw.chroma : def.chroma,
        scanlines: typeof raw.scanlines === 'number' ? raw.scanlines : def.scanlines,
        reflection: typeof raw.reflection === 'number' ? raw.reflection : def.reflection,
      };
    }
    return null;
  }

  var globalOptical = normalizeOptical(opticalLensConfig);
  var segList = Array.isArray(aRollSegments) ? aRollSegments : [];
  var hasAnyOptical = Boolean(globalOptical) || segList.some(function (s) { return Boolean(s && normalizeOptical(s.opticalLens)); });

  if (!grainEl && !(opticalEl && hasAnyOptical)) return;

  var SIZE = 128;
  var tiles = [];
  if (grainEl) {
    var canvas = document.createElement('canvas');
    if (canvas && typeof canvas.getContext === 'function') {
      canvas.width = SIZE;
      canvas.height = SIZE;
      var ctx = canvas.getContext('2d');
      if (ctx) {
        // Deterministic mulberry32 PRNG — generates 8 zero-mean noise tiles (equal bright & dark specks, zero black lift)
        var seed = 0x51a7f11e;
        function nextRand() {
          seed = (seed + 0x6d2b79f5) >>> 0;
          var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        }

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
      }
    }
  }

  // Deterministic RGB phosphor subpixel + scanline micro-pattern tiles for macro-screen / crt-soft
  var screenTiles = {};
  function buildScreenTile(mode) {
    if (screenTiles[mode]) return screenTiles[mode];
    var c = document.createElement('canvas');
    if (!c || typeof c.getContext !== 'function') return '';
    var W = 96;
    var H = 96;
    c.width = W;
    c.height = H;
    var g = c.getContext('2d');
    if (!g) return '';
    var img = g.createImageData(W, H);
    var d = img.data;
    var rowPitch = mode === 'crt-soft' ? 4 : 3;
    var subPitch = 3;
    var twoPi = Math.PI * 2;
    for (var y = 0; y < H; y += 1) {
      var rowWave = Math.cos((twoPi * y) / rowPitch);
      for (var x = 0; x < W; x += 1) {
        var idx = (y * W + x) * 4;
        var colMod = x % subPitch;
        // Subtle silk moire harmonic envelope across 96px tile
        var silk = 0.5 + 0.5 * Math.sin(twoPi * ((x * 2) / W + (y * 1) / H));
        var baseR = colMod === 0 ? 158 : 112;
        var baseG = colMod === 1 ? 158 : 112;
        var baseB = colMod === 2 ? 158 : 112;
        var scanMod = mode === 'crt-soft' ? (rowWave * 28) : (rowWave * 16 + (silk - 0.5) * 14);
        d[idx] = Math.max(0, Math.min(255, Math.round(baseR + scanMod)));
        d[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG + scanMod)));
        d[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB + scanMod)));
        d[idx + 3] = mode === 'crt-soft' ? 118 : 88;
      }
    }
    g.putImageData(img, 0, 0);
    screenTiles[mode] = 'url("' + c.toDataURL('image/png') + '")';
    return screenTiles[mode];
  }

  function resolveOpticalAt(t) {
    for (var i = 0; i < segList.length; i += 1) {
      var s = segList[i];
      if (!s) continue;
      if (t >= Number(s.startSec || 0) - 0.001 && t < Number(s.endSec || totalDur) - 0.0005) {
        if (s.opticalLens !== undefined) return normalizeOptical(s.opticalLens);
        break;
      }
    }
    return globalOptical;
  }

  var clock = { t: 0 };
  var lastStep = -1;
  var lastBypassed = false;
  var lastOpticalKey = '';

  function isGrainBypassed() {
    if (window.__STUDIO_RENDER_LAYER__ === 'overlay') return true;
    var rootNode = document.getElementById('root');
    return Boolean(rootNode && rootNode.getAttribute('data-preview-lite') === 'true');
  }

  function renderFilmAndOptical() {
    var bypassed = isGrainBypassed();
    if (bypassed) {
      if (!lastBypassed) {
        if (grainEl) {
          grainEl.style.backgroundImage = '';
          grainEl.style.opacity = '0';
        }
        if (opticalEl) {
          opticalEl.removeAttribute('data-optical-lens');
          opticalEl.style.opacity = '0';
        }
        lastBypassed = true;
        lastStep = -1;
        lastOpticalKey = '';
      }
      return;
    }
    if (lastBypassed) {
      if (grainEl) grainEl.style.opacity = '';
      if (opticalEl) opticalEl.style.opacity = '';
      lastBypassed = false;
    }

    var step = Math.floor(Math.max(0, clock.t) * 15); // 2-frame cadence at 30fps
    if (grainEl && tiles.length > 0 && step !== lastStep) {
      grainEl.style.backgroundImage = tiles[step % tiles.length];
      grainEl.style.backgroundPosition = ((step * 137) % SIZE) + 'px ' + ((step * 59) % SIZE) + 'px';
    }

    if (opticalEl && hasAnyOptical) {
      var opt = resolveOpticalAt(clock.t);
      var key = opt
        ? [opt.preset, opt.strength.toFixed(2), opt.vignette.toFixed(2), opt.chroma.toFixed(2), opt.scanlines.toFixed(2), opt.reflection.toFixed(2)].join('|')
        : 'off';
      if (key !== lastOpticalKey) {
        lastOpticalKey = key;
        if (!opt) {
          opticalEl.removeAttribute('data-optical-lens');
          opticalEl.style.opacity = '0';
        } else {
          opticalEl.style.opacity = '';
          opticalEl.setAttribute('data-optical-lens', opt.preset);
          opticalEl.style.setProperty('--kf-optical-strength', String(opt.strength));
          opticalEl.style.setProperty('--kf-optical-vignette', String(opt.vignette));
          opticalEl.style.setProperty('--kf-optical-chroma', String(opt.chroma));
          opticalEl.style.setProperty('--kf-optical-scanlines', String(opt.scanlines));
          opticalEl.style.setProperty('--kf-optical-reflection', String(opt.reflection));
          if (screenEl) {
            screenEl.style.backgroundImage =
              opt.preset === 'macro-screen' || opt.preset === 'crt-soft'
                ? buildScreenTile(opt.preset)
                : '';
          }
        }
      }
      if (screenEl && opt && (opt.preset === 'macro-screen' || opt.preset === 'crt-soft') && step !== lastStep) {
        // Subtle deterministic scanline crawl (1px drift every 4 steps)
        var driftY = (Math.floor(step / 2) % 3);
        screenEl.style.backgroundPosition = '0px ' + driftY + 'px';
      }
    }

    lastStep = step;
  }

  window.__STUDIO_ON_PREVIEW_LITE_TOGGLE__ = function () {
    renderFilmAndOptical();
  };

  tl.fromTo(
    clock,
    { t: 0 },
    { t: totalDur, duration: totalDur, ease: 'none', onUpdate: renderFilmAndOptical },
    0,
  );
  renderFilmAndOptical();
}
