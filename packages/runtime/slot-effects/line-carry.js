/**
 * Line-carry slot transition effect (SVG perimeter trace + masked reveal).
 * Standalone static JS file syntax-checked by `cli/tools/validate-project.mjs`.
 */
function attachLineCarry(ctx, startAt, durSec, isExit, hasOtherClipExit) {
  var tl = ctx.tl;
  var slot = ctx.slot;
  var clip = ctx.clip;
  var STAGE_DATA = ctx.STAGE_DATA;

  var transLayer = document.getElementById('layer-transitions');
  var SVG_NS_LC = 'http://www.w3.org/2000/svg';
  var lcSvg = null;
  var lcPath = null;
  var stageW = STAGE_DATA.width || 1920;
  var stageH = STAGE_DATA.height || 1080;
  var sx = (clip.rect.x / 100) * stageW;
  var sy = (clip.rect.y / 100) * stageH;
  var sw = (clip.rect.w / 100) * stageW;
  var sh = (clip.rect.h / 100) * stageH;
  if (transLayer) {
    lcSvg = document.createElementNS(SVG_NS_LC, 'svg');
    lcSvg.setAttribute('class', 'studio-line-carry-svg');
    lcSvg.setAttribute('viewBox', '0 0 ' + sw.toFixed(0) + ' ' + sh.toFixed(0));
    lcSvg.setAttribute('aria-hidden', 'true');
    lcSvg.style.left = sx.toFixed(1) + 'px';
    lcSvg.style.top = sy.toFixed(1) + 'px';
    lcSvg.style.width = sw.toFixed(1) + 'px';
    lcSvg.style.height = sh.toFixed(1) + 'px';
    lcPath = document.createElementNS(SVG_NS_LC, 'path');
    lcPath.setAttribute('class', 'studio-line-carry-path');
    lcPath.setAttribute(
      'd',
      'M 2 ' + (sh - 2).toFixed(1) + ' L ' + (sw - 2).toFixed(1) + ' ' + (sh - 2).toFixed(1) + ' L ' + (sw - 2).toFixed(1) + ' 2 L 2 2 Z',
    );
    lcPath.setAttribute('pathLength', '100');
    lcPath.setAttribute('stroke-dasharray', '100');
    lcPath.setAttribute('stroke-dashoffset', '100');
    lcSvg.appendChild(lcPath);
    transLayer.appendChild(lcSvg);
  }
  var lcClock = { p: 0 };
  function applyLineCarry(rawP) {
    var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
    var ep = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    if (!isExit) {
      var revealP = p < 0.35 ? 0 : (p - 0.35) / 0.65;
      var revE = 1 - Math.pow(1 - revealP, 3);
      if (p >= 0.995) {
        if (!hasOtherClipExit) slot.style.clipPath = 'none';
      } else {
        slot.style.clipPath = 'inset(' + ((1 - revE) * 100).toFixed(2) + '% 0% 0% 0%)';
      }
      if (lcSvg && lcPath) {
        var drawP = Math.min(1, p / 0.68);
        var fadeOut = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
        lcSvg.style.opacity = (p > 0.01 && p < 0.99 ? fadeOut : 0).toFixed(3);
        lcPath.setAttribute('stroke-dashoffset', ((1 - drawP) * 100).toFixed(2));
      }
    } else if (p > 0.005) {
      slot.style.clipPath = 'inset(0% ' + (ep * 100).toFixed(2) + '% 0% 0%)';
      if (lcSvg && lcPath) {
        lcSvg.style.opacity = (p < 0.95 ? 1 - p : 0).toFixed(3);
        lcPath.setAttribute('stroke-dashoffset', (ep * 100).toFixed(2));
      }
    }
  }
  tl.fromTo(
    lcClock,
    { p: 0 },
    {
      p: 1,
      duration: durSec,
      ease: 'none',
      immediateRender: !isExit,
      onUpdate: function () {
        applyLineCarry(lcClock.p);
      },
    },
    startAt,
  );
}
