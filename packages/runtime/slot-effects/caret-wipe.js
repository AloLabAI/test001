/**
 * Caret-wipe slot transition effect (sweeping vertical editorial cursor bar).
 * Standalone static JS file syntax-checked by `cli/tools/validate-project.mjs`.
 */
function attachCaretWipe(ctx, startAt, durSec, isExit, hasOtherClipExit) {
  var tl = ctx.tl;
  var slot = ctx.slot;
  var clip = ctx.clip;
  var STAGE_DATA = ctx.STAGE_DATA;

  var transLayer = document.getElementById('layer-transitions');
  var barEl = null;
  var stageW = STAGE_DATA.width || 1920;
  var stageH = STAGE_DATA.height || 1080;
  var sx = (clip.rect.x / 100) * stageW;
  var sy = (clip.rect.y / 100) * stageH;
  var sw = (clip.rect.w / 100) * stageW;
  var sh = (clip.rect.h / 100) * stageH;
  if (transLayer) {
    barEl = document.createElement('div');
    barEl.className = 'studio-caret-bar';
    barEl.setAttribute('aria-hidden', 'true');
    barEl.setAttribute('data-layout-allow-overlap', 'true');
    barEl.style.top = sy.toFixed(1) + 'px';
    barEl.style.height = sh.toFixed(1) + 'px';
    transLayer.appendChild(barEl);
  }
  var cwClock = { p: 0 };
  function applyCaret(rawP) {
    var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
    var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    if (!isExit) {
      if (p >= 0.995) {
        if (!hasOtherClipExit) slot.style.clipPath = 'none';
        slot.style.transform = '';
      } else {
        slot.style.clipPath = 'inset(0% ' + ((1 - ep) * 100).toFixed(2) + '% 0% 0%)';
        slot.style.transform = 'translateY(' + ((1 - ep) * 6).toFixed(2) + 'px)';
      }
    } else if (p > 0.005) {
      slot.style.clipPath = 'inset(0% 0% 0% ' + (ep * 100).toFixed(2) + '%)';
      slot.style.transform = 'translateY(' + (-ep * 6).toFixed(2) + 'px)';
    }
    if (barEl) {
      var vis = p > 0.01 && p < 0.99 ? Math.sin(Math.PI * p) * 1.4 : 0;
      barEl.style.opacity = Math.min(1, vis).toFixed(3);
      barEl.style.left = (sx + ep * sw).toFixed(1) + 'px';
    }
  }
  tl.fromTo(
    cwClock,
    { p: 0 },
    {
      p: 1,
      duration: durSec,
      ease: 'none',
      immediateRender: !isExit,
      onUpdate: function () {
        applyCaret(cwClock.p);
      },
    },
    startAt,
  );
}
