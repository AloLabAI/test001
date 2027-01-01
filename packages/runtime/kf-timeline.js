/*
  kf-timeline.js — 100% MIT, zero-dependency deterministic pure-JS Timeline runtime.
  Drop-in compatible with window.KF's external `tl` contract (fromTo / to / set /
  time / seek / duration / totalDuration / paused / progress / play / pause /
  restart / kill / eventCallback) so every koubo-ui-lib component runs with ZERO
  edits and ZERO GSAP licensing restrictions.

  Deterministic guarantee:
  Seeking to any timestamp `t` (forward, random jump, or backward) recomputes
  every target's exact state purely from `t` in chronological tween order.
*/
(function (root) {
  'use strict';

  var TRANSFORM_PROPS = {
    x: true,
    y: true,
    xPercent: true,
    yPercent: true,
    scale: true,
    scaleX: true,
    scaleY: true,
    rotation: true,
  };

  var META_KEYS = {
    duration: true,
    ease: true,
    delay: true,
    onUpdate: true,
    onComplete: true,
    immediateRender: true,
    stagger: true,
    alwaysUpdate: true,
  };

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  // Deterministic analytical CSS cubic-bezier solver (Newton-Raphson + bisection fallback)
  function cubicBezier(x1, y1, x2, y2) {
    var cx = 3 * x1;
    var bx = 3 * (x2 - x1) - cx;
    var ax = 1 - cx - bx;
    var cy = 3 * y1;
    var by = 3 * (y2 - y1) - cy;
    var ay = 1 - cy - by;

    function sampleX(u) { return ((ax * u + bx) * u + cx) * u; }
    function sampleY(u) { return ((ay * u + by) * u + cy) * u; }
    function sampleDerivX(u) { return (3 * ax * u + 2 * bx) * u + cx; }

    return function (t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      var u = t;
      for (var i = 0; i < 6; i += 1) {
        var dx = sampleX(u) - t;
        if (Math.abs(dx) < 1e-6) return sampleY(u);
        var d = sampleDerivX(u);
        if (Math.abs(d) < 1e-6) break;
        u -= dx / d;
        if (u < 0 || u > 1) break;
      }
      var lo = 0;
      var hi = 1;
      u = t;
      for (var j = 0; j < 20; j += 1) {
        var sx = sampleX(u);
        if (Math.abs(sx - t) < 1e-6) return sampleY(u);
        if (sx < t) lo = u;
        else hi = u;
        u = (lo + hi) * 0.5;
      }
      return sampleY(u);
    };
  }

  // Measured editorial motion curves (role-specific: hero snap, calm land, fast accelerated exit)
  var MOTION_CURVES = {
    snapSettle: cubicBezier(0.05, 0.9, 0.2, 1),   // Hero entrance: fast arrival, long silky settle
    softLand: cubicBezier(0.2, 0.7, 0.3, 1),      // Default calm landing without cheap bounce
    glide: cubicBezier(0.25, 0.8, 0.35, 1),       // Crisp subtle glide
    accelExit: cubicBezier(0.55, 0, 0.9, 0.45),   // Accelerated exit: leaves fastest at cut edge
    gentleIn: cubicBezier(0.4, 0, 0.8, 0.4),      // Gentle accelerate-in
    cameraInOut: cubicBezier(0.45, 0, 0.55, 1),   // Smooth camera push/pull
    popOver: null,
  };

  // Late, restrained causal overshoot (peaks at 1.08 at 72% progress, then settles cleanly to 1.0)
  MOTION_CURVES.popOver = function (t) {
    var u = clamp01(t);
    if (u < 0.72) {
      return 1.08 * MOTION_CURVES.softLand(u / 0.72);
    }
    return 1.08 - 0.08 * MOTION_CURVES.cameraInOut((u - 0.72) / 0.28);
  };

  function resolveEase(ease) {
    if (typeof ease === 'function') {
      return ease;
    }
    var name = typeof ease === 'string' ? ease.trim() : 'power1.out';
    if (name === 'none' || name === 'linear') {
      return function (t) { return t; };
    }

    var cbMatch = /^cubic-bezier\(\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*\)$/.exec(name);
    if (cbMatch) {
      return cubicBezier(
        Number(cbMatch[1]),
        Number(cbMatch[2]),
        Number(cbMatch[3]),
        Number(cbMatch[4])
      );
    }

    var backMatch = /^back\.(in|out|inOut)(?:\(([0-9.]+)\))?$/.exec(name);
    if (backMatch) {
      var mode = backMatch[1];
      var s = backMatch[2] ? Number(backMatch[2]) : 1.70158;
      if (mode === 'out') {
        return function (t) {
          var u = t - 1;
          return 1 + (s + 1) * u * u * u + s * u * u;
        };
      }
      if (mode === 'in') {
        return function (t) {
          return (s + 1) * t * t * t - s * t * t;
        };
      }
      var s2 = s * 1.525;
      return function (t) {
        return t < 0.5
          ? (Math.pow(2 * t, 2) * ((s2 + 1) * 2 * t - s2)) / 2
          : (Math.pow(2 * t - 2, 2) * ((s2 + 1) * (t * 2 - 2) + s2) + 2) / 2;
      };
    }

    switch (name) {
      case 'snapSettle':
      case 'snap-settle':
        return MOTION_CURVES.snapSettle;
      case 'softLand':
      case 'soft-land':
        return MOTION_CURVES.softLand;
      case 'glide':
        return MOTION_CURVES.glide;
      case 'accelExit':
      case 'accel-exit':
        return MOTION_CURVES.accelExit;
      case 'gentleIn':
      case 'gentle-in':
        return MOTION_CURVES.gentleIn;
      case 'cameraInOut':
      case 'camera-in-out':
        return MOTION_CURVES.cameraInOut;
      case 'popOver':
      case 'pop-over':
        return MOTION_CURVES.popOver;
      case 'power1.in':
      case 'quad.in':
        return function (t) { return t * t; };
      case 'power1.out':
      case 'quad.out':
        return function (t) { return 1 - (1 - t) * (1 - t); };
      case 'power1.inOut':
      case 'quad.inOut':
        return function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };

      case 'power2.in':
      case 'cubic.in':
        return function (t) { return t * t * t; };
      case 'power2.out':
      case 'cubic.out':
        return function (t) { var u = 1 - t; return 1 - u * u * u; };
      case 'power2.inOut':
      case 'cubic.inOut':
        return function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

      case 'power3.in':
      case 'quart.in':
        return function (t) { return t * t * t * t; };
      case 'power3.out':
      case 'quart.out':
        return function (t) { return 1 - Math.pow(1 - t, 4); };
      case 'power3.inOut':
      case 'quart.inOut':
        return function (t) { return t < 0.5 ? 8 * Math.pow(t, 4) : 1 - Math.pow(-2 * t + 2, 4) / 2; };

      case 'power4.in':
        return function (t) { return Math.pow(t, 5); };
      case 'power4.out':
        return function (t) { return 1 - Math.pow(1 - t, 5); };
      case 'power4.inOut':
        return function (t) { return t < 0.5 ? 16 * Math.pow(t, 5) : 1 - Math.pow(-2 * t + 2, 5) / 2; };

      case 'sine.in':
        return function (t) { return 1 - Math.cos((t * Math.PI) / 2); };
      case 'sine.out':
        return function (t) { return Math.sin((t * Math.PI) / 2); };
      case 'sine.inOut':
        return function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; };

      case 'expo.in':
        return function (t) { return t <= 0 ? 0 : Math.pow(2, 10 * t - 10); };
      case 'expo.out':
        return function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); };
      case 'expo.inOut':
        return function (t) {
          if (t <= 0) return 0;
          if (t >= 1) return 1;
          return t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2;
        };

      default:
        return function (t) { var u = 1 - t; return 1 - u * u * u; };
    }
  }

  function isDomElement(target) {
    return !!(target && typeof target === 'object' && target.nodeType === 1 && target.style);
  }

  function normalizeTargets(target) {
    if (Array.isArray(target)) {
      return target.filter(Boolean);
    }
    return target ? [target] : [];
  }

  // Interpolates numbers OR numeric tokens embedded in identical CSS strings
  // (e.g., "blur(1.6px)" -> "blur(0px)" or "inset(0% 0% 0% 0% round 0px)" -> "inset(6% 58% 14% 2.5% round 22px)")
  var NUM_RE = /-?\d*\.?\d+/g;

  function interpolateValue(fromVal, toVal, eased) {
    if (typeof fromVal === 'number' && typeof toVal === 'number') {
      return fromVal + (toVal - fromVal) * eased;
    }
    if (typeof fromVal === 'string' && typeof toVal === 'string') {
      var fromNums = fromVal.match(NUM_RE);
      var toNums = toVal.match(NUM_RE);
      var fromTpl = fromVal.replace(NUM_RE, '#');
      var toTpl = toVal.replace(NUM_RE, '#');
      if (fromNums && toNums && fromNums.length === toNums.length && fromTpl === toTpl) {
        var idx = 0;
        return toVal.replace(NUM_RE, function () {
          var a = Number(fromNums[idx]);
          var b = Number(toNums[idx]);
          idx += 1;
          var val = a + (b - a) * eased;
          return Math.abs(val) < 1e-6 ? '0' : Number(val.toFixed(4)).toString();
        });
      }
    }
    return eased >= 1 ? toVal : fromVal;
  }

  function defaultValueForDomProp(prop) {
    if (prop === 'opacity') return 1;
    if (prop === 'scale' || prop === 'scaleX' || prop === 'scaleY') return 1;
    if (
      prop === 'x' ||
      prop === 'y' ||
      prop === 'z' ||
      prop === 'xPercent' ||
      prop === 'yPercent' ||
      prop === 'rotation' ||
      prop === 'rotateX' ||
      prop === 'rotationX' ||
      prop === 'rotateY' ||
      prop === 'rotationY' ||
      prop === 'rotateZ'
    ) {
      return 0;
    }
    if (prop === 'perspective') return 1200;
    if (prop === 'filter') return 'none';
    if (prop === 'clipPath') return 'inset(0% 0% 0% 0% round 0px)';
    return '';
  }

  function setStyleIfChanged(el, prev, key, nextVal) {
    var cur = el.style[key];
    var normalizedCur = cur === undefined || cur === null ? '' : String(cur);
    var normKey = key + '_norm';
    if (prev[key] === nextVal && prev[normKey] === normalizedCur) {
      return false;
    }
    el.style[key] = nextVal;
    var after = el.style[key];
    var normalizedAfter = after === undefined || after === null ? '' : String(after);
    prev[key] = nextVal;
    prev[normKey] = normalizedAfter;
    return normalizedCur !== normalizedAfter;
  }

  function applyDomState(el, state, prevApplied) {
    var prev = prevApplied || {};
    var changed = false;
    if (state.opacity !== undefined) {
      var opVal = state.opacity === null ? '' : String(Number(state.opacity).toFixed(4));
      if (setStyleIfChanged(el, prev, 'opacity', opVal)) changed = true;
    }
    if (state.visibility !== undefined) {
      var visVal = state.visibility === null ? '' : String(state.visibility);
      if (setStyleIfChanged(el, prev, 'visibility', visVal)) changed = true;
    }
    if (state.filter !== undefined) {
      var fltVal = state.filter === null ? '' : String(state.filter);
      if (setStyleIfChanged(el, prev, 'filter', fltVal)) changed = true;
    }
    if (state.clipPath !== undefined) {
      var cpVal = state.clipPath === null ? '' : String(state.clipPath);
      if (setStyleIfChanged(el, prev, 'clipPath', cpVal)) changed = true;
    }
    if (state.borderRadius !== undefined) {
      var brVal = state.borderRadius === null
        ? ''
        : typeof state.borderRadius === 'number' ? state.borderRadius + 'px' : String(state.borderRadius);
      if (setStyleIfChanged(el, prev, 'borderRadius', brVal)) changed = true;
    }
    if (state.objectPosition !== undefined) {
      var objVal = state.objectPosition === null ? '' : String(state.objectPosition);
      if (setStyleIfChanged(el, prev, 'objectPosition', objVal)) changed = true;
    }
    if (state.zIndex !== undefined) {
      var zVal = state.zIndex === null ? '' : String(Math.round(Number(state.zIndex)));
      if (setStyleIfChanged(el, prev, 'zIndex', zVal)) changed = true;
    }

    var rotX = state.rotateX !== undefined ? state.rotateX : state.rotationX;
    var rotY = state.rotateY !== undefined ? state.rotateY : state.rotationY;
    var rotZ = state.rotateZ !== undefined ? state.rotateZ : state.rotation;

    var hasTransform =
      state.perspective !== undefined ||
      state.x !== undefined ||
      state.y !== undefined ||
      state.z !== undefined ||
      state.xPercent !== undefined ||
      state.yPercent !== undefined ||
      state.scale !== undefined ||
      state.scaleX !== undefined ||
      state.scaleY !== undefined ||
      rotX !== undefined ||
      rotY !== undefined ||
      rotZ !== undefined;

    if (hasTransform) {
      var parts = [];
      if (state.perspective !== undefined && state.perspective !== null) {
        var pv = typeof state.perspective === 'number' ? state.perspective.toFixed(1) + 'px' : String(state.perspective);
        parts.push('perspective(' + pv + ')');
      }
      if (state.xPercent !== undefined || state.yPercent !== undefined) {
        var xp = state.xPercent === undefined || state.xPercent === null ? 0 : Number(state.xPercent);
        var yp = state.yPercent === undefined || state.yPercent === null ? 0 : Number(state.yPercent);
        parts.push('translate(' + xp.toFixed(3) + '%, ' + yp.toFixed(3) + '%)');
      }
      if (state.x !== undefined || state.y !== undefined || state.z !== undefined) {
        var xv = state.x === undefined || state.x === null ? 0 : state.x;
        var yv = state.y === undefined || state.y === null ? 0 : state.y;
        var zv = state.z === undefined || state.z === null ? 0 : state.z;
        var xs = typeof xv === 'number' ? xv.toFixed(3) + 'px' : String(xv);
        var ys = typeof yv === 'number' ? yv.toFixed(3) + 'px' : String(yv);
        var zs = typeof zv === 'number' ? zv.toFixed(3) + 'px' : String(zv);
        parts.push('translate3d(' + xs + ', ' + ys + ', ' + zs + ')');
      }
      if (rotX !== undefined && rotX !== null) {
        parts.push('rotateX(' + Number(rotX).toFixed(3) + 'deg)');
      }
      if (rotY !== undefined && rotY !== null) {
        parts.push('rotateY(' + Number(rotY).toFixed(3) + 'deg)');
      }
      if (rotZ !== undefined && rotZ !== null) {
        parts.push('rotate(' + Number(rotZ).toFixed(3) + 'deg)');
      }
      var sx = state.scaleX !== undefined && state.scaleX !== null
        ? Number(state.scaleX)
        : state.scale !== undefined && state.scale !== null ? Number(state.scale) : 1;
      var sy = state.scaleY !== undefined && state.scaleY !== null
        ? Number(state.scaleY)
        : state.scale !== undefined && state.scale !== null ? Number(state.scale) : 1;
      if (sx !== 1 || sy !== 1 || state.scale !== undefined || state.scaleX !== undefined || state.scaleY !== undefined) {
        parts.push('scale(' + sx.toFixed(5) + ', ' + sy.toFixed(5) + ')');
      }
      var tfVal = parts.length ? parts.join(' ') : '';
      if (setStyleIfChanged(el, prev, 'transform', tfVal)) changed = true;
    }
    return changed;
  }

  function createTimeline(config) {
    var opts = config || {};
    var tweens = [];
    var orderedTweens = [];
    var tweensDirty = false;
    var domTargets = [];
    var domTargetIndexMap = typeof Map === 'function' ? new Map() : null;
    var domAppliedCaches = [];
    var callbacks = {
      onUpdate: typeof opts.onUpdate === 'function' ? opts.onUpdate : null,
      onComplete: typeof opts.onComplete === 'function' ? opts.onComplete : null,
    };

    var currentTime = 0;
    var isPaused = opts.paused !== undefined ? Boolean(opts.paused) : true;
    var totalDur = 0;
    var killed = false;
    var lastDomChanged = true;
    var lastActiveObjectCallbacks = 0;

    function registerDomTarget(el) {
      if (!isDomElement(el)) return -1;
      if (domTargetIndexMap) {
        var existing = domTargetIndexMap.get(el);
        if (existing !== undefined) return existing;
        var idx = domTargets.length;
        domTargetIndexMap.set(el, idx);
        domTargets.push(el);
        domAppliedCaches.push({});
        return idx;
      }
      var pos = domTargets.indexOf(el);
      if (pos !== -1) return pos;
      domTargets.push(el);
      domAppliedCaches.push({});
      return domTargets.length - 1;
    }

    function extractProps(vars) {
      var out = {};
      if (!vars) return out;
      Object.keys(vars).forEach(function (k) {
        if (!META_KEYS[k]) {
          out[k] = vars[k];
        }
      });
      return out;
    }

    function resolveStart(position) {
      if (typeof position === 'number' && Number.isFinite(position)) {
        return Math.max(0, position);
      }
      return totalDur;
    }

    function addTween(kind, target, fromVars, toVars, position) {
      var targets = normalizeTargets(target);
      var baseStart = resolveStart(position);
      var dur = kind === 'set' ? 0 : (toVars && typeof toVars.duration === 'number' ? Math.max(0, toVars.duration) : 0.5);
      var delay = toVars && typeof toVars.delay === 'number' ? toVars.delay : 0;
      var stagger = toVars && typeof toVars.stagger === 'number' ? toVars.stagger : 0;
      var easeFn = resolveEase(toVars && toVars.ease);
      var immediateRender = kind === 'fromTo'
        ? !(toVars && toVars.immediateRender === false)
        : false;

      var fromProps = extractProps(fromVars);
      var toProps = extractProps(toVars);
      var propKeys = Object.keys(toProps);
      var alwaysUpdate = Boolean(toVars && toVars.alwaysUpdate);

      targets.forEach(function (t, index) {
        var domIdx = registerDomTarget(t);
        var start = Math.max(0, baseStart + delay + index * stagger);
        var end = start + dur;
        if (end > totalDur) {
          totalDur = end;
        }
        tweens.push({
          kind: kind,
          target: t,
          isDom: domIdx >= 0,
          domIdx: domIdx,
          fromProps: fromProps,
          toProps: toProps,
          propKeys: propKeys,
          start: start,
          dur: dur,
          end: end,
          ease: easeFn,
          immediateRender: immediateRender,
          alwaysUpdate: alwaysUpdate,
          onUpdate: toVars && typeof toVars.onUpdate === 'function' ? toVars.onUpdate : null,
          hasRenderedOnce: false,
          lastRawP: NaN,
          lastValues: {},
          order: tweens.length,
        });
      });
      tweensDirty = true;

      return api;
    }

    function renderAt(t, suppressEvents) {
      if (killed) return;
      var clamped = Math.max(0, Math.min(totalDur, t));
      currentTime = clamped;

      if (tweensDirty) {
        orderedTweens = tweens.slice().sort(function (a, b) {
          return a.start !== b.start ? a.start - b.start : a.order - b.order;
        });
        tweensDirty = false;
      }

      // Reset tracked DOM states cleanly so backward seeks leave zero stale properties
      var domCount = domTargets.length;
      var domStates = new Array(domCount);
      for (var d = 0; d < domCount; d += 1) {
        domStates[d] = {};
      }

      var objectCallbacks = [];
      var tweenLen = orderedTweens.length;

      for (var i = 0; i < tweenLen; i += 1) {
        var tw = orderedTweens[i];
        var propKeys = tw.propKeys;
        var keyLen = propKeys.length;

        if (tw.isDom) {
          var state = domStates[tw.domIdx];
          if (!state) continue;

          if (tw.kind === 'set') {
            if (clamped >= tw.start) {
              for (var sk = 0; sk < keyLen; sk += 1) {
                state[propKeys[sk]] = tw.toProps[propKeys[sk]];
              }
            } else {
              // Ensure inline style is cleared if no prior tween wrote this property
              for (var sk2 = 0; sk2 < keyLen; sk2 += 1) {
                if (state[propKeys[sk2]] === undefined) {
                  state[propKeys[sk2]] = null;
                }
              }
            }
            continue;
          }

          if (clamped < tw.start) {
            if (tw.immediateRender) {
              for (var fk = 0; fk < keyLen; fk += 1) {
                var fKey = propKeys[fk];
                if (state[fKey] === undefined && tw.fromProps[fKey] !== undefined) {
                  state[fKey] = tw.fromProps[fKey];
                }
              }
            } else {
              for (var fk2 = 0; fk2 < keyLen; fk2 += 1) {
                var fKey2 = propKeys[fk2];
                if (state[fKey2] === undefined) {
                  state[fKey2] = null;
                }
              }
            }
            continue;
          }

          var rawP = tw.dur <= 0 ? 1 : clamp01((clamped - tw.start) / tw.dur);
          var eased = tw.ease(rawP);
          for (var pk = 0; pk < keyLen; pk += 1) {
            var pKey = propKeys[pk];
            var fromVal;
            if (tw.kind === 'fromTo' && tw.fromProps[pKey] !== undefined) {
              fromVal = tw.fromProps[pKey];
            } else if (state[pKey] !== undefined && state[pKey] !== null) {
              fromVal = state[pKey];
            } else {
              fromVal = defaultValueForDomProp(pKey);
            }
            state[pKey] = interpolateValue(fromVal, tw.toProps[pKey], eased);
          }
        } else {
          // Plain JS object clock / proxy tween (used by split-flap, stack-count, skeleton-fill, world-canvas, number-roll, line-swap)
          var rawObjP = tw.dur <= 0
            ? (clamped >= tw.start ? 1 : 0)
            : clamp01((clamped - tw.start) / tw.dur);
          var objEased = tw.ease(rawObjP);
          var objValChanged = false;
          for (var ok = 0; ok < keyLen; ok += 1) {
            var oKey = propKeys[ok];
            var oFrom = tw.kind === 'fromTo' && tw.fromProps[oKey] !== undefined
              ? tw.fromProps[oKey]
              : (typeof tw.target[oKey] === 'number' ? tw.target[oKey] : 0);
            var nextObjVal = interpolateValue(oFrom, tw.toProps[oKey], objEased);
            tw.target[oKey] = nextObjVal;
            if (tw.lastValues[oKey] !== nextObjVal) {
              tw.lastValues[oKey] = nextObjVal;
              objValChanged = true;
            }
          }
          var shouldRunCb =
            tw.alwaysUpdate ||
            !tw.hasRenderedOnce ||
            rawObjP !== tw.lastRawP ||
            objValChanged;
          tw.hasRenderedOnce = true;
          tw.lastRawP = rawObjP;
          if (tw.onUpdate && shouldRunCb) {
            objectCallbacks.push(tw.onUpdate);
          }
        }
      }

      var anyDomChanged = false;
      for (var m = 0; m < domCount; m += 1) {
        if (applyDomState(domTargets[m], domStates[m], domAppliedCaches[m])) {
          anyDomChanged = true;
        }
      }

      for (var c = 0; c < objectCallbacks.length; c += 1) {
        objectCallbacks[c]();
      }

      lastDomChanged = anyDomChanged;
      lastActiveObjectCallbacks = objectCallbacks.length;

      if (!suppressEvents) {
        if (callbacks.onUpdate) {
          callbacks.onUpdate();
        }
        if (totalDur > 0 && clamped >= totalDur && callbacks.onComplete) {
          callbacks.onComplete();
        }
      }
    }

    var api = {
      fromTo: function (target, fromVars, toVars, position) {
        return addTween('fromTo', target, fromVars, toVars, position);
      },
      to: function (target, toVars, position) {
        return addTween('to', target, null, toVars, position);
      },
      set: function (target, vars, position) {
        return addTween('set', target, null, vars, position);
      },
      time: function (value, suppressEvents) {
        if (arguments.length === 0) {
          return currentTime;
        }
        renderAt(Number(value), Boolean(suppressEvents));
        return api;
      },
      seek: function (value, suppressEvents) {
        renderAt(Number(value), Boolean(suppressEvents));
        return api;
      },
      duration: function (value) {
        if (arguments.length > 0 && typeof value === 'number' && value > totalDur) {
          totalDur = value;
          return api;
        }
        return totalDur;
      },
      totalDuration: function () {
        return totalDur;
      },
      totalTime: function (value, suppressEvents) {
        if (arguments.length === 0) {
          return currentTime;
        }
        renderAt(Number(value), Boolean(suppressEvents));
        return api;
      },
      globalTime: function (value) {
        return typeof value === 'number' ? value : currentTime;
      },
      startTime: function () {
        return 0;
      },
      timeScale: function () {
        return 1;
      },
      getChildren: function () {
        return tweens.map(function (tw) {
          return {
            vars: tw.toProps,
            targets: function () { return [tw.target]; },
            startTime: function () { return tw.start; },
            duration: function () { return tw.dur; },
            totalDuration: function () { return tw.dur; },
            paused: function () { return isPaused; },
            timeScale: function () { return 1; },
            globalTime: function (v) { return typeof v === 'number' ? v + tw.start : tw.start; },
          };
        });
      },
      progress: function (value, suppressEvents) {
        if (arguments.length === 0) {
          return totalDur > 0 ? currentTime / totalDur : 0;
        }
        renderAt(clamp01(Number(value)) * totalDur, Boolean(suppressEvents));
        return api;
      },
      paused: function (value) {
        if (arguments.length === 0) {
          return isPaused;
        }
        isPaused = Boolean(value);
        return api;
      },
      pause: function (atTime) {
        isPaused = true;
        if (typeof atTime === 'number') {
          renderAt(atTime, false);
        }
        return api;
      },
      play: function (from) {
        if (typeof from === 'number') {
          renderAt(from, false);
        }
        isPaused = false;
        return api;
      },
      restart: function () {
        renderAt(0, false);
        isPaused = false;
        return api;
      },
      kill: function () {
        killed = true;
        isPaused = true;
        tweens.length = 0;
        orderedTweens.length = 0;
        tweensDirty = false;
        return api;
      },
      lastRenderDirty: function () {
        return lastDomChanged || lastActiveObjectCallbacks > 0;
      },
      lastRenderStats: function () {
        return {
          domChanged: lastDomChanged,
          activeObjectCallbacks: lastActiveObjectCallbacks,
        };
      },
      eventCallback: function (type, fn) {
        if (arguments.length === 1) {
          return callbacks[type] || null;
        }
        callbacks[type] = typeof fn === 'function' ? fn : null;
        return api;
      },
    };

    return api;
  }

  // Pure-math deterministic micro-motion helpers (100% backward-seek exact)
  var DEFAULT_UNEVEN_GAPS_SEC = [0.1, 0.067, 0.067, 0.1, 0.067, 0.067, 0.1];

  function staggerAt(index, startSec, gapsSec) {
    var start = typeof startSec === 'number' ? startSec : 0;
    var gaps = Array.isArray(gapsSec) && gapsSec.length > 0 ? gapsSec : DEFAULT_UNEVEN_GAPS_SEC;
    var t = start;
    for (var k = 0; k < index; k += 1) {
      t += gaps[k % gaps.length];
    }
    return Number(t.toFixed(4));
  }

  function accelStaggerAt(index, startSec, firstGapSec, ratio) {
    var start = typeof startSec === 'number' ? startSec : 0;
    var g = typeof firstGapSec === 'number' && firstGapSec > 0 ? firstGapSec : 0.2;
    var r = typeof ratio === 'number' && ratio > 0 && ratio < 1 ? ratio : 0.78;
    var minGap = 1 / 30;
    var t = start;
    for (var k = 0; k < index; k += 1) {
      t += Math.max(minGap, g);
      g *= r;
    }
    return Number(t.toFixed(4));
  }

  // Asynchronous subtle float after landing (<= 4px / <= 0.35deg, fades in smoothly over 0.65s)
  function aliveOffset(localSec, seed) {
    var dt = Math.max(0, Number(localSec) || 0);
    var idx = Number(seed) || 0;
    var amp = clamp01(dt / 0.65);
    var period = 1.73 + ((idx * 13) % 23) / 30;
    return {
      x: Number((amp * 2 * Math.sin((dt / (period * 1.6)) * Math.PI + idx * 2.3)).toFixed(3)),
      y: Number((amp * 4 * Math.sin((dt / period) * Math.PI + idx * 1.7)).toFixed(3)),
      rot: Number((amp * 0.35 * Math.sin((dt / (period * 1.3)) * Math.PI + idx)).toFixed(3)),
      scale: Number((1 + amp * Math.min(0.012, dt * 0.0036)).toFixed(5)),
    };
  }

  // UI click squash: 2f press to depth -> 2f hold -> 8f smooth recover at 30fps (no overshoot)
  function hitScale(localSec, clickSec, depth) {
    var d = typeof depth === 'number' ? depth : 0.82;
    var k = (Number(localSec) - Number(clickSec)) * 30;
    if (k < 0) return 1;
    if (k <= 2) return 1 + (d - 1) * MOTION_CURVES.glide(k / 2);
    if (k <= 4) return d;
    return d + (1 - d) * MOTION_CURVES.softLand(clamp01((k - 4) / 8));
  }

  // Event-driven glow envelope: ramps in 3f (~0.1s), decays exponentially (~0.3s)
  function glowAt(localSec, eventSec) {
    var k = (Number(localSec) - Number(eventSec)) * 30;
    if (k < 0) return 0;
    return k < 3 ? k / 3 : Math.exp(-(k - 3) / 6);
  }

  // Multi-beat scene state-machine helper (100% deterministic, backward-seek exact)
  function beats(localSec, timestamps) {
    var t = Math.max(0, Number(localSec) || 0);
    var ts = Array.isArray(timestamps) && timestamps.length > 0
      ? timestamps.map(function (v) { return Math.max(0, Number(v) || 0); })
      : [0];
    var activeIdx = -1;
    for (var i = 0; i < ts.length; i += 1) {
      if (t >= ts[i]) activeIdx = i;
    }
    return {
      time: t,
      timestamps: ts,
      index: activeIdx,
      local: activeIdx >= 0 ? t - ts[activeIdx] : 0,
      reached: function (i) {
        return i >= 0 && i < ts.length && t >= ts[i];
      },
      active: function (i) {
        return activeIdx === i;
      },
      progress: function (i, durSec, easeName) {
        if (i < 0 || i >= ts.length) return 0;
        var d = typeof durSec === 'number' && durSec > 0 ? durSec : 0.45;
        var raw = clamp01((t - ts[i]) / d);
        return resolveEase(easeName || 'softLand')(raw);
      },
      between: function (i, j, easeName) {
        if (i < 0 || j < 0 || i >= ts.length || j >= ts.length) return 0;
        var span = Math.max(0.001, ts[j] - ts[i]);
        var raw = clamp01((t - ts[i]) / span);
        return resolveEase(easeName || 'cameraInOut')(raw);
      },
      window: function (startSec, durSec, easeName) {
        var d = typeof durSec === 'number' && durSec > 0 ? durSec : 0.45;
        var raw = clamp01((t - Number(startSec || 0)) / d);
        return resolveEase(easeName || 'softLand')(raw);
      },
    };
  }

  // Declarative shared-element layout morphing across N chronological states (2D + 3D)
  var MORPH_NUMERIC_KEYS = [
    'x', 'y', 'w', 'h', 'scale', 'scaleX', 'scaleY',
    'rot', 'rotX', 'rotY', 'rotZ', 'z', 'perspective',
    'opacity', 'radius', 'tx', 'ty',
  ];

  function morphRect(keyframes, localSec) {
    var list = Array.isArray(keyframes) ? keyframes.slice() : [];
    if (list.length === 0) {
      return {
        x: 0, y: 0, w: 0, h: 0, scale: 1, scaleX: 1, scaleY: 1,
        rot: 0, rotX: 0, rotY: 0, rotZ: 0, z: 0, perspective: 1200,
        opacity: 1, radius: 0, tx: 0, ty: 0, _has: {},
      };
    }
    var indexed = list.map(function (kf, idx) {
      return { kf: kf || {}, at: Number((kf && kf.at) || 0), idx: idx };
    });
    indexed.sort(function (a, b) {
      return a.at !== b.at ? a.at - b.at : a.idx - b.idx;
    });

    var t = Number(localSec) || 0;
    var state = {
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      rot: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      z: 0,
      perspective: 1200,
      opacity: 1,
      radius: 0,
      tx: 0,
      ty: 0,
      _has: {},
    };

    var first = indexed[0].kf;
    for (var f = 0; f < MORPH_NUMERIC_KEYS.length; f += 1) {
      var fk = MORPH_NUMERIC_KEYS[f];
      if (typeof first[fk] === 'number' && Number.isFinite(first[fk])) {
        state[fk] = first[fk];
        state._has[fk] = true;
      }
    }

    for (var i = 1; i < indexed.length; i += 1) {
      var entry = indexed[i];
      var kf = entry.kf;
      if (t < entry.at) {
        break;
      }
      var dur = typeof kf.dur === 'number' && Number.isFinite(kf.dur) ? Math.max(0, kf.dur) : 0.48;
      var rawP = dur <= 0 ? 1 : clamp01((t - entry.at) / dur);
      var eased = resolveEase(kf.ease || 'cameraInOut')(rawP);
      for (var k = 0; k < MORPH_NUMERIC_KEYS.length; k += 1) {
        var key = MORPH_NUMERIC_KEYS[k];
        if (typeof kf[key] === 'number' && Number.isFinite(kf[key])) {
          var defaultVal =
            key === 'scale' || key === 'scaleX' || key === 'scaleY' || key === 'opacity'
              ? 1
              : key === 'perspective'
                ? 1200
                : 0;
          var fromV = state._has[key] ? state[key] : defaultVal;
          state[key] = fromV + (kf[key] - fromV) * eased;
          state._has[key] = true;
        }
      }
    }

    return state;
  }

  function applyMorphRect(el, rect, opts) {
    if (!el || !el.style || !rect) return;
    var o = opts || {};
    var unit = o.unit || '%';
    var radiusUnit = o.radiusUnit || 'px';
    var has = rect._has || {};
    if (has.x) el.style.left = rect.x.toFixed(3) + unit;
    if (has.y) el.style.top = rect.y.toFixed(3) + unit;
    if (has.w) el.style.width = rect.w.toFixed(3) + unit;
    if (has.h) el.style.height = rect.h.toFixed(3) + unit;
    if (has.opacity) el.style.opacity = clamp01(rect.opacity).toFixed(4);
    if (has.radius) el.style.borderRadius = Math.max(0, rect.radius).toFixed(2) + radiusUnit;

    if (
      has.perspective ||
      has.tx ||
      has.ty ||
      has.z ||
      has.rot ||
      has.rotX ||
      has.rotY ||
      has.rotZ ||
      has.scale ||
      has.scaleX ||
      has.scaleY
    ) {
      var parts = [];
      if (has.perspective) {
        parts.push('perspective(' + Math.max(120, rect.perspective).toFixed(1) + 'px)');
      }
      if (has.tx || has.ty || has.z) {
        var txStr = (has.tx ? rect.tx : 0).toFixed(3) + '%';
        var tyStr = (has.ty ? rect.ty : 0).toFixed(3) + '%';
        if (has.z) {
          parts.push('translate3d(' + txStr + ', ' + tyStr + ', ' + rect.z.toFixed(2) + 'px)');
        } else {
          parts.push('translate(' + txStr + ', ' + tyStr + ')');
        }
      }
      if (has.rotX) {
        parts.push('rotateX(' + rect.rotX.toFixed(3) + 'deg)');
      }
      if (has.rotY) {
        parts.push('rotateY(' + rect.rotY.toFixed(3) + 'deg)');
      }
      if (has.rotZ || has.rot) {
        var rz = has.rotZ ? rect.rotZ : rect.rot;
        parts.push('rotate(' + rz.toFixed(3) + 'deg)');
      }
      if (has.scale || has.scaleX || has.scaleY) {
        var sx = has.scaleX ? rect.scaleX : (has.scale ? rect.scale : 1);
        var sy = has.scaleY ? rect.scaleY : (has.scale ? rect.scale : 1);
        parts.push('scale(' + sx.toFixed(5) + ', ' + sy.toFixed(5) + ')');
      }
      el.style.transform = parts.join(' ');
    }
  }

  // Deterministic Unicode-safe typewriter slicer
  function typeText(fullText, progress, opts) {
    var chars = Array.from(String(fullText == null ? '' : fullText));
    var p = clamp01(Number(progress) || 0);
    var count = p >= 1 ? chars.length : Math.floor(chars.length * p);
    var blink = (Math.floor(p * Math.max(8, chars.length * 1.4)) % 2) === 0;
    var caretVisible = p > 0.001 && (p < 0.999 ? true : Boolean(opts && opts.keepCaret && blink));
    return {
      text: chars.slice(0, count).join(''),
      count: count,
      total: chars.length,
      caretVisible: caretVisible,
    };
  }

  // Deterministic SVG stroke-dashoffset drawing helper
  function strokeProgress(pathEl, progress, pathLength) {
    var len = typeof pathLength === 'number' && pathLength > 0
      ? pathLength
      : (pathEl && typeof pathEl.getTotalLength === 'function' ? pathEl.getTotalLength() : 100);
    var p = clamp01(Number(progress) || 0);
    var offset = len * (1 - p);
    if (pathEl && typeof pathEl.setAttribute === 'function') {
      pathEl.setAttribute('stroke-dasharray', String(len));
      pathEl.setAttribute('stroke-dashoffset', offset.toFixed(3));
    }
    return { dashArray: len, dashOffset: offset };
  }

  // Deterministic curve/polyline point + tangent angle sampler (2pt line, 3pt quad, 4pt cubic, Npt polyline)
  function pathPointAt(points, progress) {
    var pts = Array.isArray(points) ? points : [];
    if (pts.length === 0) return { x: 0, y: 0, angleDeg: 0 };
    if (pts.length === 1) return { x: Number(pts[0].x || 0), y: Number(pts[0].y || 0), angleDeg: 0 };
    var t = clamp01(Number(progress) || 0);
    var x = 0;
    var y = 0;
    var dx = 1;
    var dy = 0;

    if (pts.length === 2) {
      var a = pts[0];
      var b = pts[1];
      x = a.x + (b.x - a.x) * t;
      y = a.y + (b.y - a.y) * t;
      dx = b.x - a.x;
      dy = b.y - a.y;
    } else if (pts.length === 3) {
      var p0 = pts[0];
      var p1 = pts[1];
      var p2 = pts[2];
      var u = 1 - t;
      x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
      y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
      dx = 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
      dy = 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
    } else if (pts.length === 4) {
      var c0 = pts[0];
      var c1 = pts[1];
      var c2 = pts[2];
      var c3 = pts[3];
      var v = 1 - t;
      x = v * v * v * c0.x + 3 * v * v * t * c1.x + 3 * v * t * t * c2.x + t * t * t * c3.x;
      y = v * v * v * c0.y + 3 * v * v * t * c1.y + 3 * v * t * t * c2.y + t * t * t * c3.y;
      dx = 3 * v * v * (c1.x - c0.x) + 6 * v * t * (c2.x - c1.x) + 3 * t * t * (c3.x - c2.x);
      dy = 3 * v * v * (c1.y - c0.y) + 6 * v * t * (c2.y - c1.y) + 3 * t * t * (c3.y - c2.y);
    } else {
      var segs = [];
      var totalLen = 0;
      for (var i = 0; i < pts.length - 1; i += 1) {
        var sdx = pts[i + 1].x - pts[i].x;
        var sdy = pts[i + 1].y - pts[i].y;
        var sl = Math.hypot(sdx, sdy);
        segs.push({ a: pts[i], b: pts[i + 1], len: sl });
        totalLen += sl;
      }
      var target = t * totalLen;
      var acc = 0;
      var chosen = segs[segs.length - 1];
      var segU = 1;
      for (var j = 0; j < segs.length; j += 1) {
        if (target <= acc + segs[j].len || j === segs.length - 1) {
          chosen = segs[j];
          segU = chosen.len > 1e-6 ? clamp01((target - acc) / chosen.len) : 1;
          break;
        }
        acc += segs[j].len;
      }
      x = chosen.a.x + (chosen.b.x - chosen.a.x) * segU;
      y = chosen.a.y + (chosen.b.y - chosen.a.y) * segU;
      dx = chosen.b.x - chosen.a.x;
      dy = chosen.b.y - chosen.a.y;
    }

    return {
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      angleDeg: Number(((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(2)),
    };
  }

  // Deterministic numeric interpolation formatter
  function countValue(from, to, progress, opts) {
    var o = opts || {};
    var p = clamp01(Number(progress) || 0);
    var val = Number(from) + (Number(to) - Number(from)) * p;
    var decimals = typeof o.decimals === 'number' && o.decimals >= 0 ? o.decimals : 0;
    var fixed = val.toFixed(decimals);
    if (o.separator) {
      var parts = fixed.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, String(o.separator));
      fixed = parts.join('.');
    }
    return (o.prefix || '') + fixed + (o.suffix || '');
  }

  // Analytical damped-harmonic-oscillator spring progress (0 -> 1, bit-exact at any timestamp)
  function spring(elapsedSec, opts) {
    var t = Number(elapsedSec);
    if (!Number.isFinite(t) || t <= 0) return 0;
    var o = opts || {};
    var mass = typeof o.mass === 'number' && o.mass > 0 ? o.mass : 1;
    var stiffness = typeof o.stiffness === 'number' && o.stiffness > 0 ? o.stiffness : 160;
    var damping = typeof o.damping === 'number' && o.damping > 0 ? o.damping : 12;
    var dur = typeof o.durationSec === 'number' && o.durationSec > 0 ? o.durationSec : null;
    if (dur !== null && t >= dur) return 1;

    var w0 = Math.sqrt(stiffness / mass);
    var zeta = damping / (2 * Math.sqrt(stiffness * mass));
    var val;
    if (zeta < 0.9999) {
      var sq = Math.sqrt(1 - zeta * zeta);
      var wd = w0 * sq;
      val = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + (zeta / sq) * Math.sin(wd * t));
    } else if (zeta > 1.0001) {
      var sqO = Math.sqrt(zeta * zeta - 1);
      var r1 = -w0 * (zeta - sqO);
      var r2 = -w0 * (zeta + sqO);
      val = 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
    } else {
      val = 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    }
    if (dur !== null && t > dur * 0.85) {
      var tail = clamp01((t - dur * 0.85) / (dur * 0.15));
      val = val + (1 - val) * (tail * tail * (3 - 2 * tail));
    }
    return val;
  }

  // Deterministic velocity-driven directional motion blur calculator (zero blur at rest)
  function velocityBlur(vx, vy, opts) {
    var o = opts || {};
    var scale = typeof o.scale === 'number' && Number.isFinite(o.scale) ? o.scale : 0.018;
    var maxBlur = typeof o.maxBlur === 'number' && Number.isFinite(o.maxBlur) ? Math.max(0, o.maxBlur) : 7.5;
    var threshold = typeof o.threshold === 'number' && Number.isFinite(o.threshold) ? Math.max(0, o.threshold) : 0.35;

    var rawX = Math.abs(Number(vx) || 0) * scale;
    var rawY = Math.abs(Number(vy) || 0) * scale;
    var dx = rawX < threshold ? 0 : Math.min(maxBlur, rawX - threshold * 0.5);
    var dy = rawY < threshold ? 0 : Math.min(maxBlur, rawY - threshold * 0.5);
    var magnitude = Math.hypot(dx, dy);
    return {
      dx: Number(dx.toFixed(3)),
      dy: Number(dy.toFixed(3)),
      magnitude: Number(magnitude.toFixed(3)),
      active: magnitude >= 0.08,
    };
  }

  // Idempotent inline SVG <feGaussianBlur stdDeviation="dx dy"> filter manager for crisp directional motion blur
  function ensureDirectionalBlurSvg(filterId) {
    var id = String(filterId || 'kf-dir-blur').replace(/[^a-zA-Z0-9_-]/g, '-');
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var fe = null;
    if (typeof document !== 'undefined' && document.body) {
      var host = document.getElementById('kf-motion-blur-defs-svg');
      if (!host) {
        host = document.createElementNS(SVG_NS, 'svg');
        host.setAttribute('id', 'kf-motion-blur-defs-svg');
        host.setAttribute('width', '0');
        host.setAttribute('height', '0');
        host.setAttribute('aria-hidden', 'true');
        host.setAttribute('data-layout-ignore', 'true');
        host.style.position = 'fixed';
        host.style.left = '-9999px';
        host.style.top = '-9999px';
        host.style.pointerEvents = 'none';
        var defsEl = document.createElementNS(SVG_NS, 'defs');
        host.appendChild(defsEl);
        document.body.appendChild(host);
      }
      var defs = host.querySelector('defs') || host;
      var existing = document.getElementById(id);
      if (existing) {
        fe = existing.querySelector('feGaussianBlur');
      } else {
        var flt = document.createElementNS(SVG_NS, 'filter');
        flt.setAttribute('id', id);
        flt.setAttribute('x', '-15%');
        flt.setAttribute('y', '-15%');
        flt.setAttribute('width', '130%');
        flt.setAttribute('height', '130%');
        fe = document.createElementNS(SVG_NS, 'feGaussianBlur');
        fe.setAttribute('in', 'SourceGraphic');
        fe.setAttribute('stdDeviation', '0 0');
        flt.appendChild(fe);
        defs.appendChild(flt);
      }
    }

    return {
      id: id,
      filterUrl: 'url(#' + id + ')',
      setBlur: function (dx, dy, targetEl, extraFilter) {
        var bx = Math.max(0, Number(dx) || 0);
        var by = Math.max(0, Number(dy) || 0);
        var active = bx >= 0.08 || by >= 0.08;
        if (fe) {
          fe.setAttribute('stdDeviation', active ? bx.toFixed(2) + ' ' + by.toFixed(2) : '0 0');
        }
        if (targetEl && targetEl.style) {
          if (active) {
            targetEl.style.filter = (extraFilter ? extraFilter + ' ' : '') + 'url(#' + id + ')';
          } else {
            targetEl.style.filter = extraFilter ? String(extraFilter) : '';
          }
        }
      },
    };
  }

  // Logarithmic zoom interpolation for uniform perceptual push/pull speed
  function lnLerp(a, b, t) {
    var u = clamp01(Number(t) || 0);
    var v0 = Number(a);
    var v1 = Number(b);
    if (Number.isFinite(v0) && Number.isFinite(v1) && v0 > 0 && v1 > 0) {
      return v0 * Math.pow(v1 / v0, u);
    }
    return v0 + (v1 - v0) * u;
  }

  // 240Hz RK2 (midpoint) pre-baked multi-dimensional spring track solver (100% deterministic random-access seek)
  function springTrack(opts) {
    var o = opts || {};
    var durationSec = Math.max(0.05, Number(o.durationSec) || 4);
    var stepHz = Math.max(60, Math.min(480, Math.round(Number(o.stepHz) || 240)));
    var defaultStiffness = typeof o.stiffness === 'number' && o.stiffness > 0 ? o.stiffness : 180;
    var defaultDamping = typeof o.damping === 'number' && o.damping >= 0 ? o.damping : 19;
    var targetAt = typeof o.targetAt === 'function' ? o.targetAt : function () { return { x: 0, y: 0, z: 0 }; };

    var initRaw = o.initial;
    var isScalar = typeof initRaw === 'number';
    var x = isScalar ? initRaw : Number((initRaw && initRaw.x) || 0);
    var y = isScalar ? 0 : Number((initRaw && initRaw.y) || 0);
    var z = isScalar ? 0 : Number((initRaw && initRaw.z) || 0);
    var vx = 0;
    var vy = 0;
    var vz = 0;

    var dt = 1 / stepHz;
    var totalSteps = Math.min(120000, Math.ceil(durationSec * stepHz) + 4);
    var xs = new Float64Array(totalSteps);
    var ys = new Float64Array(totalSteps);
    var zs = new Float64Array(totalSteps);
    var vxs = new Float64Array(totalSteps);
    var vys = new Float64Array(totalSteps);
    var vzs = new Float64Array(totalSteps);

    function readTarget(t) {
      var raw = targetAt(t);
      if (typeof raw === 'number') {
        return { x: raw, y: 0, z: 0, k: defaultStiffness, c: defaultDamping };
      }
      var r = raw || {};
      var tx = typeof r.value === 'number' ? r.value : Number(r.x || 0);
      var ty = Number(r.y || 0);
      var tz = Number(r.z || 0);
      var k = typeof r.stiffness === 'number' && r.stiffness > 0 ? r.stiffness : defaultStiffness;
      var c = typeof r.damping === 'number' && r.damping >= 0 ? r.damping : defaultDamping;
      return { x: tx, y: ty, z: tz, k: k, c: c };
    }

    for (var i = 0; i < totalSteps; i += 1) {
      var t = i * dt;
      xs[i] = x;
      ys[i] = y;
      zs[i] = z;
      vxs[i] = vx;
      vys[i] = vy;
      vzs[i] = vz;

      var tgt = readTarget(t);
      var ax1 = tgt.k * (tgt.x - x) - tgt.c * vx;
      var ay1 = tgt.k * (tgt.y - y) - tgt.c * vy;
      var az1 = tgt.k * (tgt.z - z) - tgt.c * vz;

      var xm = x + vx * dt * 0.5;
      var ym = y + vy * dt * 0.5;
      var zm = z + vz * dt * 0.5;
      var vxm = vx + ax1 * dt * 0.5;
      var vym = vy + ay1 * dt * 0.5;
      var vzm = vz + az1 * dt * 0.5;

      var tgtMid = readTarget(t + dt * 0.5);
      var ax2 = tgtMid.k * (tgtMid.x - xm) - tgtMid.c * vxm;
      var ay2 = tgtMid.k * (tgtMid.y - ym) - tgtMid.c * vym;
      var az2 = tgtMid.k * (tgtMid.z - zm) - tgtMid.c * vzm;

      x += vxm * dt;
      y += vym * dt;
      z += vzm * dt;
      vx += ax2 * dt;
      vy += ay2 * dt;
      vz += az2 * dt;
    }

    function sample(tSec) {
      var f = Math.max(0, Math.min(totalSteps - 1.0001, (Number(tSec) || 0) * stepHz));
      var i0 = Math.floor(f);
      var i1 = i0 + 1;
      var a = f - i0;
      var sx = xs[i0] + (xs[i1] - xs[i0]) * a;
      var sy = ys[i0] + (ys[i1] - ys[i0]) * a;
      var sz = zs[i0] + (zs[i1] - zs[i0]) * a;
      return {
        value: sx,
        x: sx,
        y: sy,
        z: sz,
        vx: vxs[i0] + (vxs[i1] - vxs[i0]) * a,
        vy: vys[i0] + (vys[i1] - vys[i0]) * a,
        vz: vzs[i0] + (vzs[i1] - vzs[i0]) * a,
      };
    }

    return { sample: sample, durationSec: durationSec, stepHz: stepHz };
  }

  // MIT cursor gesture curves, adaptive tilt, click compression, spline routing & 240Hz drag pendulum
  // (Cursor route & dragSwing math adapted from Shouzhuo-Video-Projects/05-cursor-video/video/shared/cursor, MIT License)
  var CURSOR_GESTURE_CURVES = {
    approach: cubicBezier(0.18, 0.88, 0.28, 1),
    strike: cubicBezier(0.45, 0, 0.22, 1),
    exit: cubicBezier(0.42, 0, 1, 0.6),
    softLand: MOTION_CURVES.softLand,
  };

  function adaptiveTiltDeg(opts) {
    var o = opts || {};
    var vx = Number(o.vx) || 0;
    var vy = Number(o.vy) || 0;
    var refSpeed = Number(o.refSpeed) || 60;
    var maxTilt = typeof o.maxTiltDeg === 'number' && Number.isFinite(o.maxTiltDeg) ? Math.max(0, o.maxTiltDeg) : 26;
    var exp = typeof o.speedExponent === 'number' && Number.isFinite(o.speedExponent) ? o.speedExponent : 0.85;
    var speed = Math.hypot(vx, vy);
    if (speed < 1e-5 || refSpeed <= 1e-5 || maxTilt <= 0) return 0;
    var speedNorm = clamp01(speed / refSpeed);
    var dirX = Math.tanh(vx / (0.35 * refSpeed));
    var dirFallback = (1 - Math.abs(dirX)) * Math.tanh(vy / (1.2 * refSpeed)) * 0.25;
    var dirFactor = Math.max(-1, Math.min(1, dirX + dirFallback));
    return maxTilt * Math.pow(speedNorm, exp) * dirFactor;
  }

  function clickScale(elapsedSec, clickDurSec) {
    var dur = typeof clickDurSec === 'number' && clickDurSec > 0 ? clickDurSec : 4 / 30;
    var dt = Number(elapsedSec);
    if (!Number.isFinite(dt) || dt <= 0 || dt >= dur) return 1;
    var u = clamp01(dt / dur);
    return 1 - 0.18 * Math.sin(Math.PI * Math.pow(u, 0.75));
  }

  // Natural cubic spline + arc-length parameterized cursor route (2pt quad arc or Npt spline)
  function cursorRoute(opts) {
    var o = opts || {};
    var rawPts = Array.isArray(o.points) ? o.points : [];
    var pts = rawPts.map(function (p) {
      return { x: Number(p && p.x || 0), y: Number(p && p.y || 0) };
    });
    var start = Number(o.start) || 0;
    var duration = Math.max(0.05, Number(o.duration) || 0.8);
    var arc = typeof o.arc === 'number' && Number.isFinite(o.arc) ? o.arc : 0.12;
    var maxTiltDeg = typeof o.maxTiltDeg === 'number' && Number.isFinite(o.maxTiltDeg) ? o.maxTiltDeg : 26;
    var curveFn = typeof o.curve === 'function'
      ? o.curve
      : (CURSOR_GESTURE_CURVES[o.curve] || resolveEase(o.curve || 'approach'));

    if (pts.length === 0) {
      return {
        start: start,
        end: start + duration,
        totalLength: 0,
        sample: function () { return { x: 0, y: 0, vx: 0, vy: 0, progress: 0, tiltDeg: 0, headingDeg: 0 }; },
      };
    }
    if (pts.length === 1) {
      return {
        start: start,
        end: start + duration,
        totalLength: 0,
        sample: function () { return { x: pts[0].x, y: pts[0].y, vx: 0, vy: 0, progress: 1, tiltDeg: 0, headingDeg: 0 }; },
      };
    }

    // Deduplicate near-identical consecutive points safely
    var clean = [pts[0]];
    for (var di = 1; di < pts.length; di += 1) {
      var prevP = clean[clean.length - 1];
      if (Math.hypot(pts[di].x - prevP.x, pts[di].y - prevP.y) > 1e-4) {
        clean.push(pts[di]);
      }
    }
    if (clean.length === 1) {
      return {
        start: start,
        end: start + duration,
        totalLength: 0,
        sample: function () { return { x: clean[0].x, y: clean[0].y, vx: 0, vy: 0, progress: 1, tiltDeg: 0, headingDeg: 0 }; },
      };
    }

    var evalRaw;
    var segCount;
    if (clean.length === 2) {
      var p0 = clean[0];
      var p1 = clean[1];
      var ddx = p1.x - p0.x;
      var ddy = p1.y - p0.y;
      var dist01 = Math.hypot(ddx, ddy) || 1;
      var ctrlX = (p0.x + p1.x) * 0.5 + (-ddy / dist01) * dist01 * arc;
      var ctrlY = (p0.y + p1.y) * 0.5 + (ddx / dist01) * dist01 * arc;
      segCount = 1;
      evalRaw = function (_seg, u) {
        var inv = 1 - u;
        var x = inv * inv * p0.x + 2 * inv * u * ctrlX + u * u * p1.x;
        var y = inv * inv * p0.y + 2 * inv * u * ctrlY + u * u * p1.y;
        var tx = 2 * inv * (ctrlX - p0.x) + 2 * u * (p1.x - ctrlX);
        var ty = 2 * inv * (ctrlY - p0.y) + 2 * u * (p1.y - ctrlY);
        return { x: x, y: y, tx: tx, ty: ty };
      };
    } else {
      // Natural cubic spline parameterized by chord length
      var n = clean.length - 1;
      var h = [];
      for (var si = 0; si < n; si += 1) {
        h.push(Math.max(1e-4, Math.hypot(clean[si + 1].x - clean[si].x, clean[si + 1].y - clean[si].y)));
      }
      function solveAxis(key) {
        var vals = clean.map(function (pt) { return pt[key]; });
        var slopes = [];
        for (var k = 0; k < n; k += 1) slopes.push((vals[k + 1] - vals[k]) / h[k]);
        var upper = new Float64Array(n + 1);
        var second = new Float64Array(n + 1);
        for (var k2 = 1; k2 < n; k2 += 1) {
          var left = h[k2 - 1];
          var right = h[k2];
          var delta = slopes[k2] - slopes[k2 - 1];
          var pivot = 2 * (left + right) - left * upper[k2 - 1];
          upper[k2] = right / pivot;
          second[k2] = (6 * delta - left * second[k2 - 1]) / pivot;
        }
        for (var k3 = n - 1; k3 >= 0; k3 -= 1) {
          second[k3] -= upper[k3] * second[k3 + 1];
        }
        return function (seg, u) {
          var v = 1 - u;
          var d = h[seg];
          var a = second[seg];
          var b = second[seg + 1];
          return [
            v * vals[seg] + u * vals[seg + 1] + ((d * d) / 6) * ((v * v * v - v) * a + (u * u * u - u) * b),
            slopes[seg] + (d / 6) * ((1 - 3 * v * v) * a + (3 * u * u - 1) * b),
          ];
        };
      }
      var axisX = solveAxis('x');
      var axisY = solveAxis('y');
      segCount = n;
      evalRaw = function (seg, u) {
        var rx = axisX(seg, u);
        var ry = axisY(seg, u);
        return { x: rx[0], y: ry[0], tx: rx[1], ty: ry[1] };
      };
    }

    var STEPS = 96;
    var totalSamples = segCount * STEPS;
    var lengths = new Float64Array(totalSamples + 1);
    var totalLen = 0;
    var prevSample = evalRaw(0, 0);
    for (var sIdx = 0; sIdx < segCount; sIdx += 1) {
      for (var step = 1; step <= STEPS; step += 1) {
        var curSample = evalRaw(sIdx, step / STEPS);
        totalLen += Math.hypot(curSample.x - prevSample.x, curSample.y - prevSample.y);
        lengths[sIdx * STEPS + step] = totalLen;
        prevSample = curSample;
      }
    }

    function poseAtArc(arcS) {
      if (arcS <= 0 || totalLen < 1e-6) {
        var pStart = evalRaw(0, 0);
        return { x: pStart.x, y: pStart.y, headingDeg: (Math.atan2(pStart.ty, pStart.tx) * 180) / Math.PI };
      }
      if (arcS >= totalLen) {
        var pEnd = evalRaw(segCount - 1, 1);
        return { x: pEnd.x, y: pEnd.y, headingDeg: (Math.atan2(pEnd.ty, pEnd.tx) * 180) / Math.PI };
      }
      var lo = 0;
      var hi = totalSamples;
      while (hi - lo > 1) {
        var mid = (lo + hi) >> 1;
        if (lengths[mid] < arcS) lo = mid;
        else hi = mid;
      }
      var span = Math.max(1e-9, lengths[hi] - lengths[lo]);
      var frac = (arcS - lengths[lo]) / span;
      var seg = Math.min(segCount - 1, Math.floor(lo / STEPS));
      var localU = ((lo % STEPS) + frac) / STEPS;
      var res = evalRaw(seg, clamp01(localU));
      return { x: res.x, y: res.y, headingDeg: (Math.atan2(res.ty, res.tx) * 180) / Math.PI };
    }

    var refSpeed = Math.max(10, (totalLen / duration) * 1.45);
    function sample(tSec) {
      var rawU = clamp01(((Number(tSec) || 0) - start) / duration);
      var prog = curveFn(rawU);
      var pose = poseAtArc(prog * totalLen);
      var eps = 0.004;
      var u0 = clamp01(rawU - eps);
      var u1 = clamp01(rawU + eps);
      var vx = 0;
      var vy = 0;
      if (u1 > u0 && rawU > 0.001 && rawU < 0.999) {
        var pA = poseAtArc(curveFn(u0) * totalLen);
        var pB = poseAtArc(curveFn(u1) * totalLen);
        var dtSec = (u1 - u0) * duration;
        vx = (pB.x - pA.x) / dtSec;
        vy = (pB.y - pA.y) / dtSec;
      }
      var tiltDeg = adaptiveTiltDeg({ vx: vx, vy: vy, refSpeed: refSpeed, maxTiltDeg: maxTiltDeg });
      return {
        x: pose.x,
        y: pose.y,
        vx: vx,
        vy: vy,
        progress: prog,
        tiltDeg: tiltDeg,
        headingDeg: pose.headingDeg,
      };
    }

    return { start: start, end: start + duration, totalLength: totalLen, sample: sample };
  }

  // 240Hz analytical damped pendulum drag-swing solver (MIT port from 05-cursor-video/video/shared/cursor/drag-swing.js)
  function dragSwing(opts) {
    var o = opts || {};
    var from = o.from || { x: 0, y: 0 };
    var to = o.to || { x: 0, y: 0 };
    var via = Array.isArray(o.via) ? o.via : [];
    var at = typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : 0;
    var duration = typeof o.duration === 'number' && o.duration > 0 ? o.duration : 1.52;
    var arc = typeof o.arc === 'number' && Number.isFinite(o.arc) ? o.arc : -0.09;
    var pin = o.pin || { x: 0, y: -82 };
    var tilt = typeof o.tilt === 'number' && o.tilt >= 0 ? o.tilt : 30;
    var swing = typeof o.swing === 'number' && o.swing >= 0 ? o.swing : 0.33;
    var settle = typeof o.settle === 'number' && o.settle >= 0 ? o.settle : 0.075;

    function bx(t) { return 3 * (1 - t) * t * (0.58 * (1 - t) + 0.22 * t) + t * t * t; }
    function dragCurve(u) {
      if (u <= 0 || u >= 1) return [clamp01(u), 0];
      var lo = 0;
      var hi = 1;
      for (var i = 0; i < 28; i += 1) {
        var m = (lo + hi) * 0.5;
        if (bx(m) < u) lo = m;
        else hi = m;
      }
      var t = (lo + hi) * 0.5;
      var q = 1 - t;
      return [t * t * (3 - 2 * t), (2 * q * t) / (0.58 * q * q - 0.72 * q * t + 0.78 * t * t)];
    }
    var peakU = bx(Math.sqrt(0.58) / (Math.sqrt(0.58) + Math.sqrt(0.78)));
    function smooth(v) { var c = clamp01(v); return c * c * (3 - 2 * c); }

    function legPosition(leg, t) {
      var dx = leg.to.x - leg.from.x;
      var dy = leg.to.y - leg.from.y;
      var dur = leg.end - leg.start;
      var cv = dragCurve((t - leg.start) / dur);
      var v = cv[0];
      var d = cv[1];
      var bow = 2 * leg.arc * v * (1 - v);
      var bend = 2 * leg.arc * (1 - 2 * v);
      return {
        x: leg.from.x + dx * v - dy * bow,
        y: leg.from.y + dy * v + dx * bow,
        vx: ((dx - dy * bend) * d) / dur,
        vy: ((dy + dx * bend) * d) / dur,
        progress: v,
      };
    }

    var px = Number(pin.x || 0);
    var py = Number(pin.y || 0);
    var arm = Math.max(48, Math.hypot(px, py));
    var curStart = at;
    var origin = { x: Number(from.x || 0), y: Number(from.y || 0) };
    var waypoints = via.concat([to]);
    var legs = waypoints.map(function (pt, idx) {
      var hold = idx < via.length && typeof pt.hold === 'number' && pt.hold > 0 ? pt.hold : 0;
      var legEnd = curStart + duration;
      var target = { x: Number(pt.x || 0), y: Number(pt.y || 0) };
      var leg = { from: origin, to: target, start: curStart, end: legEnd, peak: curStart + peakU * duration, arc: arc };
      origin = target;
      curStart = legEnd + hold;
      return leg;
    });
    var totalEnd = legs[legs.length - 1].end;

    // Bake 240Hz exact damped harmonic pendulum + wrist tilt
    var wrist = 0;
    var angle = 0;
    var rate = 0;
    var body = 0;
    var prevV = 0;
    var tracks = [];
    for (var li = 0; li < legs.length; li += 1) {
      var leg = legs[li];
      var finish = li + 1 < legs.length ? legs[li + 1].start : leg.end;
      var dir = Math.sign(leg.to.x - leg.from.x);
      var rest = finish - leg.end >= 0.5 - 1e-9;
      var place = li === legs.length - 1;

      function bakeSegment(a, b, moving) {
        var n = Math.min(16384, Math.max(4, Math.ceil((b - a) * 240 - 1e-8)));
        var dt = (b - a) / n;
        var handArr = new Float64Array(n + 1);
        var angleArr = new Float64Array(n + 1);
        var decay = 6.35;
        var freq = 6.8;
        var fall = Math.exp(-decay * dt);
        var cosF = fall * Math.cos(freq * dt);
        var sinF = (fall * Math.sin(freq * dt)) / freq;
        var wristFollow = 1 - Math.exp(-dt / 0.032);
        var bodyFollow = 1 - Math.exp(-dt / 0.084);
        angleArr[0] = body;
        for (var j = 1; j <= n; j += 1) {
          var t = j === n ? b : a + j * dt;
          var v = moving && dir ? legPosition(leg, t).vx : 0;
          wrist += (v - wrist) * wristFollow;
          var closing = smooth((leg.end - t) / Math.min(0.26, (leg.end - leg.start) * 0.24));
          handArr[j] = tilt * Math.tanh((wrist * 0.042) / arm) * closing;
          rate += (v - prevV) / (0.55 * arm);
          prevV = v;
          var nextAngle = (cosF + decay * sinF) * angle + sinF * rate;
          rate = (cosF - decay * sinF) * rate - (freq * freq + decay * decay) * sinF * angle;
          angle = nextAngle;
          var limit = dir * angle >= 0 ? swing : Math.min(swing, settle);
          var target = limit ? limit * Math.tanh((swing * angle) / limit) : 0;
          body += (target - body) * bodyFollow;
          var levelAt = dir ? finish : Math.min(leg.start + 0.55, leg.end);
          var level = !dir || place || rest ? smooth((levelAt - t) / Math.min(0.16, (leg.end - leg.start) * 0.2)) : 1;
          angleArr[j] = body * level;
        }
        return function (t) {
          var f = clamp01((t - a) / Math.max(1e-6, b - a)) * n;
          var idx = Math.min(n - 1, Math.floor(f));
          var frac = f - idx;
          return [
            handArr[idx] + (handArr[idx + 1] - handArr[idx]) * frac,
            angleArr[idx] + (angleArr[idx + 1] - angleArr[idx]) * frac,
          ];
        };
      }

      var moveFn = bakeSegment(leg.start, leg.end, true);
      wrist = 0;
      if (!dir) { angle = 0; rate = 0; body = 0; }
      var holdFn = finish > leg.end ? bakeSegment(leg.end, finish, false) : null;
      if (rest) { angle = 0; rate = 0; body = 0; }
      tracks.push({ move: moveFn, hold: holdFn, end: leg.end });
    }

    function sample(tSec) {
      var t = Number(tSec) || 0;
      var i = 0;
      for (var k = legs.length - 1; k >= 0; k -= 1) {
        if (legs[k].start <= t) { i = k; break; }
      }
      var pos = legPosition(legs[i], t);
      var tr = tracks[i];
      var swingPair = t <= at || t >= totalEnd ? [0, 0] : (tr.hold && t >= tr.end ? tr.hold(t) : tr.move(t));
      var tiltDeg = swingPair[0];
      var bodyAngle = swingPair[1];
      var co = Math.cos(bodyAngle);
      var si = Math.sin(bodyAngle);
      return {
        x: pos.x,
        y: pos.y,
        vx: pos.vx,
        vy: pos.vy,
        progress: (i + pos.progress) / legs.length,
        tiltDeg: tiltDeg,
        body: {
          x: pos.x - px * co + py * si,
          y: pos.y - px * si - py * co,
          angle: bodyAngle,
          angleDeg: (bodyAngle * 180) / Math.PI,
        },
        released: t >= totalEnd,
      };
    }

    return { sample: sample, peak: legs[0].peak, end: totalEnd, legs: legs };
  }

  var KFTimeline = {
    version: '1.4.0',
    license: 'MIT',
    timeline: createTimeline,
    resolveEase: resolveEase,
    cubicBezier: cubicBezier,
    motion: {
      cubicBezier: cubicBezier,
      curves: MOTION_CURVES,
      cursorCurves: CURSOR_GESTURE_CURVES,
      lnLerp: lnLerp,
      staggerAt: staggerAt,
      accelStaggerAt: accelStaggerAt,
      aliveOffset: aliveOffset,
      hitScale: hitScale,
      clickScale: clickScale,
      glowAt: glowAt,
      beats: beats,
      morphRect: morphRect,
      applyMorphRect: applyMorphRect,
      typeText: typeText,
      strokeProgress: strokeProgress,
      pathPointAt: pathPointAt,
      countValue: countValue,
      spring: spring,
      springTrack: springTrack,
      adaptiveTiltDeg: adaptiveTiltDeg,
      cursorRoute: cursorRoute,
      dragSwing: dragSwing,
      velocityBlur: velocityBlur,
      ensureDirectionalBlurSvg: ensureDirectionalBlurSvg,
    },
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = KFTimeline;
  }
  if (root) {
    root.KFTimeline = KFTimeline;
  }
})(typeof window !== 'undefined' ? window : globalThis);
