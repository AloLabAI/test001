/**
 * Crash-zoom-punch slot entrance (exponential punch-in + damped rebound or slam shake).
 * Standalone static JS file syntax-checked by `cli/tools/validate-project.mjs`.
 */
function attachCrashZoomPunch(ctx, startAt, hasTransformExit) {
  var tl = ctx.tl;
  var slot = ctx.slot;
  var clip = ctx.clip;
  var carouselBlur = ctx.carouselBlur;

  var landing = clip.props && clip.props.crashLanding === 'slam' ? 'slam' : 'rebound';
  var orig = (clip.props && clip.props.crashOrigin) || {};
  var ox = typeof orig.x === 'number' && isFinite(orig.x) ? orig.x : 50;
  var oy = typeof orig.y === 'number' && isFinite(orig.y) ? orig.y : 50;
  var pushDur = 0.2;
  var settleDur = landing === 'slam' ? 0.3 : 0.42;
  var totalEffDur = pushDur + settleDur;
  var czClock = { p: 0 };

  function applyCrashZoom(rawP) {
    var nowT = typeof tl.time === 'function' ? tl.time() : startAt + rawP * totalEffDur;
    if (hasTransformExit && nowT >= clip.endSec - 0.46) {
      if (carouselBlur) carouselBlur.setBlur(0, 0, slot);
      return;
    }
    var p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
    var s = p * totalEffDur;
    if (s <= 0.0001) {
      slot.style.transformOrigin = ox.toFixed(1) + '% ' + oy.toFixed(1) + '%';
      slot.style.transform = 'scale(0.56)';
      if (carouselBlur) carouselBlur.setBlur(0, 0, slot);
      return;
    }
    if (s < pushDur) {
      var u = s / pushDur;
      var e = u * u * u;
      var peakSc = landing === 'rebound' ? 1.055 : 1.0;
      var sc = Math.exp(Math.log(0.56) + (Math.log(peakSc) - Math.log(0.56)) * e);
      slot.style.transformOrigin = ox.toFixed(1) + '% ' + oy.toFixed(1) + '%';
      slot.style.transform = 'scale(' + sc.toFixed(4) + ')';
      if (carouselBlur) {
        var b = u > 0.16 ? Math.sin(Math.PI * ((u - 0.16) / 0.84)) * 4.2 * u : 0;
        carouselBlur.setBlur(b, b, slot);
      }
      return;
    }
    // Strictly zero motion blur on/after hit frame (rebound & slam shake stay razor sharp)
    if (carouselBlur) carouselBlur.setBlur(0, 0, slot);
    if (s >= totalEffDur - 0.002) {
      slot.style.transform = '';
      slot.style.transformOrigin = '';
      return;
    }
    var dtFrames = (s - pushDur) * 30;
    slot.style.transformOrigin = ox.toFixed(1) + '% ' + oy.toFixed(1) + '%';
    if (landing === 'rebound') {
      var rSc = 1.0 + 0.055 * Math.exp(-dtFrames / 2.2) * Math.cos((Math.PI * dtFrames) / 5.2);
      slot.style.transform = 'scale(' + rSc.toFixed(4) + ')';
    } else {
      var env = 9.0 * Math.exp(-dtFrames / 1.8);
      if (env < 0.12) {
        slot.style.transform = '';
      } else {
        var sx = env * 0.55 * Math.sin(dtFrames * 2.4 + 0.6);
        var sy = env * Math.cos(dtFrames * 2.9);
        var rot = env * 0.022 * Math.sin(dtFrames * 3.7 + 1.9);
        slot.style.transform =
          'translate(' + sx.toFixed(2) + 'px, ' + sy.toFixed(2) + 'px) rotate(' + rot.toFixed(3) + 'deg)';
      }
    }
  }

  tl.fromTo(
    czClock,
    { p: 0 },
    {
      p: 1,
      duration: totalEffDur,
      ease: 'none',
      immediateRender: true,
      onUpdate: function () {
        applyCrashZoom(czClock.p);
      },
    },
    startAt,
  );
}
