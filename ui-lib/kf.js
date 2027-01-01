(function (window, document) {
  'use strict';

  var KF = window.KF || {};
  var hasOwn = Object.prototype.hasOwnProperty;
  var SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
  var TAG_RE = /^[a-z][a-z0-9-]*$/;
  var OPTION_KEYS = ['id', 'mount', 'tl', 'at', 'dur', 'clipDur', 'ratio', 'variant', 'props'];
  var RATIOS = ['16:9', '9:16'];
  var DEMO_KEYS = ['at', 'dur', 'variant', 'props'];
  var MEDIA_POLICIES = ['none', 'optional', 'required'];
  var MEDIA_CAPABILITIES = ['video-sync', 'camera-zoom', 'focal-handoff', 'crash-zoom'];
  var VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i;
  var registry = {};

  function fail(name, message) {
    throw new Error('[KF ' + name + '] ' + message);
  }

  function isPlainObject(value) {
    return Object.prototype.toString.call(value) === '[object Object]';
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function define(name, def) {
    if (typeof name !== 'string' || !SLUG_RE.test(name)) {
      fail('define', '组件名必须是小写 slug，例如 sample 或 title-card');
    }
    if (hasOwn.call(KF, name)) {
      fail(name, '组件名已存在，不能重复注册');
    }
    if (!isPlainObject(def)) {
      fail(name, '定义必须是对象');
    }
    if (typeof def.build !== 'function' || typeof def.animate !== 'function') {
      fail(name, '定义必须包含 build(ctx) 与 animate(ctx, tl, at, dur)');
    }
    if (!Array.isArray(def.variants) || def.variants.length === 0) {
      fail(name, 'variants 必须是非空字符串数组');
    }
    def.variants.forEach(function (variant) {
      if (typeof variant !== 'string' || !SLUG_RE.test(variant)) {
        fail(name, 'variant 必须是小写 slug');
      }
    });
    var defaults = def.defaults || {};
    if (!isPlainObject(defaults)) {
      fail(name, 'defaults 必须是对象');
    }
    Object.keys(defaults).forEach(function (key) {
      if (key !== 'dur' && key !== 'variant') {
        fail(name, 'defaults 只允许 dur 与 variant，不支持 ' + key);
      }
    });
    if (!isFiniteNumber(defaults.dur) || defaults.dur <= 0) {
      fail(name, 'defaults.dur 必须是大于 0 的有限数值');
    }
    var defaultVariant = hasOwn.call(defaults, 'variant') ? defaults.variant : def.variants[0];
    if (def.variants.indexOf(defaultVariant) === -1) {
      fail(name, 'defaults.variant 必须属于 variants');
    }

    if (def.doc !== undefined && typeof def.doc !== 'string') {
      fail(name, 'doc 必须是字符串');
    }
    var mediaPolicy = def.mediaPolicy === undefined ? 'none' : def.mediaPolicy;
    if (MEDIA_POLICIES.indexOf(mediaPolicy) === -1) {
      fail(name, 'mediaPolicy 只支持 ' + MEDIA_POLICIES.join(' / ') + '，收到 ' + mediaPolicy);
    }
    var capabilities = [];
    if (def.capabilities !== undefined) {
      if (!Array.isArray(def.capabilities)) {
        fail(name, 'capabilities 必须是字符串数组');
      }
      def.capabilities.forEach(function (cap) {
        if (typeof cap !== 'string' || MEDIA_CAPABILITIES.indexOf(cap) === -1) {
          fail(name, '不支持的 capability: ' + cap);
        }
        if (capabilities.indexOf(cap) === -1) capabilities.push(cap);
      });
    }
    var mediaSlots = [];
    if (def.mediaSlots !== undefined) {
      if (!Array.isArray(def.mediaSlots)) {
        fail(name, 'mediaSlots 必须是字符串数组');
      }
      def.mediaSlots.forEach(function (slotPath) {
        if (typeof slotPath !== 'string' || !slotPath.trim()) {
          fail(name, 'mediaSlots 的每项必须是非空字段路径字符串');
        }
        mediaSlots.push(slotPath.trim());
      });
    }
    validateDemo(name, def.demo, 'demo', def.variants);
    validateDemo(name, def.demoAlt, 'demoAlt', def.variants);

    var entry = {
      variants: def.variants.slice(),
      defaultDur: defaults.dur,
      defaultVariant: defaultVariant,
      doc: def.doc || '',
      mediaPolicy: mediaPolicy,
      capabilities: capabilities,
      mediaSlots: mediaSlots,
      demo: def.demo,
      demoAlt: def.demoAlt,
      build: def.build,
      animate: def.animate
    };
    registry[name] = entry;

    KF[name] = function (opts) {
      return create(name, entry, opts);
    };
  }

  function validateDemo(name, demo, field, variants) {
    if (demo === undefined) {
      return;
    }
    if (!isPlainObject(demo)) {
      fail(name, field + ' 必须是对象');
    }
    Object.keys(demo).forEach(function (key) {
      if (DEMO_KEYS.indexOf(key) === -1) {
        fail(name, field + ' 只允许 ' + DEMO_KEYS.join(' / ') + '，不支持 ' + key);
      }
    });
    if (!isPlainObject(demo.props)) {
      fail(name, field + '.props 必须是对象');
    }
    if (demo.at !== undefined && (!isFiniteNumber(demo.at) || demo.at < 0)) {
      fail(name, field + '.at 必须是大于或等于 0 的有限秒数');
    }
    if (demo.dur !== undefined && (!isFiniteNumber(demo.dur) || demo.dur <= 0)) {
      fail(name, field + '.dur 必须是大于 0 的有限秒数');
    }
    if (demo.variant !== undefined && variants.indexOf(demo.variant) === -1) {
      fail(name, field + '.variant 必须属于 variants');
    }
  }

  function cloneDemo(demo) {
    if (!demo) {
      return undefined;
    }
    var copy = { props: Object.assign({}, demo.props) };
    if (demo.at !== undefined) {
      copy.at = demo.at;
    }
    if (demo.dur !== undefined) {
      copy.dur = demo.dur;
    }
    if (demo.variant !== undefined) {
      copy.variant = demo.variant;
    }
    return copy;
  }

  function info(name) {
    if (typeof name !== 'string' || !hasOwn.call(registry, name)) {
      fail('info', '未知组件 ' + name);
    }
    var entry = registry[name];
    return {
      name: name,
      variants: entry.variants.slice(),
      defaultDur: entry.defaultDur,
      defaultVariant: entry.defaultVariant,
      doc: entry.doc,
      mediaPolicy: entry.mediaPolicy,
      capabilities: entry.capabilities.slice(),
      mediaSlots: entry.mediaSlots.slice(),
      demo: cloneDemo(entry.demo),
      demoAlt: cloneDemo(entry.demoAlt)
    };
  }

  function normalizeMediaInput(input) {
    if (typeof input === 'string') {
      var trimmed = input.trim();
      if (!trimmed) return null;
      return {
        src: trimmed,
        kind: VIDEO_EXT_RE.test(trimmed) ? 'video' : 'image',
        fit: 'cover',
        startSec: 0,
        playbackRate: 1,
        loop: false,
        alt: ''
      };
    }
    if (isPlainObject(input)) {
      var rawSrc = typeof input.src === 'string' ? input.src.trim() : '';
      if (!rawSrc) return null;
      var explicitKind = input.kind || input.mediaType;
      var kind = explicitKind === 'video' ? 'video' : explicitKind === 'image' ? 'image' : (VIDEO_EXT_RE.test(rawSrc) ? 'video' : 'image');
      var rawStart = input.startSec !== undefined ? input.startSec : (input.startOffsetSec !== undefined ? input.startOffsetSec : input.videoStartSec);
      var startSec = isFiniteNumber(rawStart) && rawStart >= 0 ? rawStart : 0;
      var playbackRate = isFiniteNumber(input.playbackRate) && input.playbackRate > 0 ? input.playbackRate : 1;
      return {
        src: rawSrc,
        kind: kind,
        fit: input.fit === 'contain' ? 'contain' : 'cover',
        startSec: startSec,
        playbackRate: playbackRate,
        loop: Boolean(input.loop),
        alt: typeof input.alt === 'string' ? input.alt : ''
      };
    }
    return null;
  }

  var mountWindowStack = [];

  function mountMedia(container, mediaInput, opts) {
    var o = isPlainObject(opts) ? opts : {};
    var spec = normalizeMediaInput(mediaInput);
    if (!spec) {
      var fbNode = typeof o.fallback === 'function' ? o.fallback(container) : null;
      return {
        el: fbNode || null,
        src: '',
        isVideo: false,
        usedFallback: true,
        surface: null,
        sync: function () {}
      };
    }
    var fit = o.fit === 'contain' ? 'contain' : (o.fit === 'cover' ? 'cover' : spec.fit);
    var className = typeof o.className === 'string' ? o.className : '';
    var alt = typeof o.alt === 'string' ? o.alt : spec.alt;
    var startSec = isFiniteNumber(o.startSec) && o.startSec >= 0 ? o.startSec : spec.startSec;
    var playbackRate = isFiniteNumber(o.playbackRate) && o.playbackRate > 0 ? o.playbackRate : spec.playbackRate;
    var loop = o.loop !== undefined ? Boolean(o.loop) : spec.loop;
    var activeWin = mountWindowStack.length ? mountWindowStack[mountWindowStack.length - 1] : null;
    var clipAt = isFiniteNumber(o.at) && o.at >= 0 ? o.at : (activeWin ? activeWin.at : 0);
    var clipDur = isFiniteNumber(o.dur) && o.dur > 0 ? o.dur : (activeWin ? activeWin.dur : 3);

    if (spec.kind === 'video') {
      if (window.KFSpritePlayer && typeof window.KFSpritePlayer.createMediaSurface === 'function') {
        var surf = window.KFSpritePlayer.createMediaSurface({
          src: spec.src,
          mediaType: 'video',
          fit: fit,
          className: className || 'kf-media-el',
          alt: alt,
          clipStartAt: clipAt,
          clipDur: clipDur,
          loop: loop,
          startOffsetSec: startSec,
          playbackRate: playbackRate
        });
        if (container && surf.el) container.appendChild(surf.el);
        return {
          el: surf.el,
          src: spec.src,
          isVideo: true,
          usedFallback: false,
          surface: surf,
          sync: function (localSec) {
            surf.syncAt(localSec, startSec, playbackRate);
          }
        };
      }
      var vid = document.createElement('video');
      if (className) vid.className = className;
      vid.src = spec.src;
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      vid.setAttribute('data-start', String(clipAt));
      vid.setAttribute('data-duration', String(clipDur));
      if (startSec > 0) {
        vid.setAttribute('data-media-start', String(startSec));
      }
      if (Math.abs(playbackRate - 1) > 0.0001) {
        vid.setAttribute('data-playback-rate', String(playbackRate));
      }
      if (loop) {
        vid.loop = true;
        vid.setAttribute('loop', '');
      }
      if (vid.style) {
        vid.style.objectFit = fit;
      }
      if (container) container.appendChild(vid);
      return {
        el: vid,
        src: spec.src,
        isVideo: true,
        usedFallback: false,
        surface: null,
        sync: function (localSec) {
          var target = startSec + Math.max(0, Number(localSec) || 0) * playbackRate;
          if (isFiniteNumber(vid.duration) && vid.duration > 0) {
            if (loop) {
              target = target % Math.max(0.05, vid.duration);
            } else {
              target = Math.min(Math.max(0, vid.duration - 0.04), target);
            }
          }
          try {
            if (vid.readyState >= 1 && Math.abs((vid.currentTime || 0) - target) > 0.016) {
              vid.currentTime = target;
            }
          } catch (_e) {}
        }
      };
    }

    var img = document.createElement('img');
    if (className) img.className = className;
    img.setAttribute('src', spec.src);
    img.setAttribute('alt', alt);
    if (img.style) {
      img.style.objectFit = fit;
    }
    if (container) container.appendChild(img);
    return {
      el: img,
      src: spec.src,
      isVideo: false,
      usedFallback: false,
      surface: null,
      sync: function () {}
    };
  }

  function create(name, entry, opts) {
    if (!isPlainObject(opts)) {
      fail(name, '调用参数必须是对象');
    }
    Object.keys(opts).forEach(function (key) {
      if (OPTION_KEYS.indexOf(key) === -1) {
        fail(name, '未知参数 ' + key + '；只接受 ' + OPTION_KEYS.join(', '));
      }
    });

    if (typeof opts.id !== 'string' || !SLUG_RE.test(opts.id)) {
      fail(name, 'id 必填，且必须是唯一的小写 slug，例如 opening');
    }
    if (opts.mount === undefined || opts.mount === null || opts.mount === '') {
      fail(name, 'mount 必填，必须是 Element 或只匹配一个节点的选择器');
    }
    if (!opts.tl || typeof opts.tl.fromTo !== 'function' || typeof opts.tl.to !== 'function' ||
        typeof opts.tl.paused !== 'function' || typeof opts.tl.eventCallback !== 'function' ||
        typeof opts.tl.duration !== 'function') {
      fail(name, 'tl 必填，必须是外部创建的 GSAP Timeline');
    }
    if (opts.tl.paused() !== true) {
      fail(name, 'tl 必须是暂停态，请用 gsap.timeline({ paused: true }) 创建');
    }

    var at = opts.at === undefined ? 0 : opts.at;
    var dur = opts.dur === undefined ? entry.defaultDur : opts.dur;
    var mediaDur = isFiniteNumber(opts.clipDur) && opts.clipDur > 0 ? opts.clipDur : dur;
    var ratio = opts.ratio === undefined ? '16:9' : opts.ratio;
    var variant = opts.variant === undefined ? entry.defaultVariant : opts.variant;
    var props = opts.props === undefined ? {} : opts.props;

    if (!isFiniteNumber(at) || at < 0) {
      fail(name, 'at 必须是大于或等于 0 的有限秒数');
    }
    if (!isFiniteNumber(dur) || dur <= 0) {
      fail(name, 'dur 必须是大于 0 的有限秒数');
    }
    if (opts.clipDur !== undefined && (!isFiniteNumber(opts.clipDur) || opts.clipDur <= 0)) {
      fail(name, 'clipDur 必须是大于 0 的有限秒数');
    }
    if (RATIOS.indexOf(ratio) === -1) {
      fail(name, 'ratio 只支持 ' + RATIOS.join(' 或 '));
    }
    if (entry.variants.indexOf(variant) === -1) {
      fail(name, 'variant 只支持 ' + entry.variants.join(' / ') + '，收到 ' + variant);
    }
    if (!isPlainObject(props)) {
      fail(name, 'props 必须是对象');
    }

    var mount = resolveMount(name, opts.mount);
    var id = opts.id;
    var rootId = 'kf-' + name + '-' + id;
    if (document.getElementById(rootId)) {
      fail(name, '同一组件名内 id 必须唯一，已存在 #' + rootId);
    }

    var root = document.createElement('div');
    root.className = 'kf-' + name;
    root.id = rootId;
    root.setAttribute('data-kf-comp', name);
    root.setAttribute('data-kf-id', id);
    root.setAttribute('data-kf-ratio', ratio);
    root.setAttribute('data-kf-variant', variant);

    var ctx = {
      name: name,
      id: id,
      at: at,
      clipDur: mediaDur,
      ratio: ratio,
      variant: variant,
      props: Object.assign({}, props),
      root: root,
      nodes: null,
      uid: function (part) {
        if (typeof part !== 'string' || !SLUG_RE.test(part)) {
          fail(name, 'uid(part) 的 part 必须是小写 slug');
        }
        return rootId + '-' + part;
      },
      q: function (selector) {
        return root.querySelector(selector);
      },
      all: function (selector) {
        return Array.prototype.slice.call(root.querySelectorAll(selector));
      },
      el: function (tag, className, text) {
        if (typeof tag !== 'string' || !TAG_RE.test(tag)) {
          fail(name, 'el() 的 tag 必须是 HTML 标签名');
        }
        var node = document.createElement(tag);
        if (className !== undefined && className !== null && className !== '') {
          if (typeof className !== 'string') {
            fail(name, 'el() 的 className 必须是后缀字符串');
          }
          node.className = className.split(/\s+/).filter(Boolean).map(function (suffix) {
            if (!SLUG_RE.test(suffix)) {
              fail(name, 'el() 的类名只接受小写 slug 后缀，收到 ' + suffix);
            }
            return 'kf-' + name + '-' + suffix;
          }).join(' ');
        }
        if (text !== undefined && text !== null) {
          node.textContent = String(text);
        }
        return node;
      }
    };

    var pushedSpriteWin = Boolean(
      typeof window !== 'undefined' &&
      window.KFSpritePlayer &&
      typeof window.KFSpritePlayer.pushMountWindow === 'function'
    );
    mountWindowStack.push({ at: at, dur: mediaDur });
    if (pushedSpriteWin) {
      window.KFSpritePlayer.pushMountWindow(at, mediaDur);
    }

    var appended = false;
    try {
      var nodes = entry.build(ctx);
      ctx.nodes = nodes || {};
      mount.appendChild(root);
      appended = true;
      entry.animate(ctx, opts.tl, at, dur);
    } catch (error) {
      if (appended) {
        root.remove();
      }
      throw error;
    } finally {
      mountWindowStack.pop();
      if (pushedSpriteWin && typeof window.KFSpritePlayer.popMountWindow === 'function') {
        window.KFSpritePlayer.popMountWindow();
      }
    }

    return root;
  }

  function resolveMount(name, mount) {
    if (typeof mount === 'string') {
      var list;
      try {
        list = document.querySelectorAll(mount);
      } catch (error) {
        fail(name, 'mount 不是有效的选择器：' + mount);
      }
      if (list.length !== 1) {
        fail(name, 'mount 选择器必须只匹配一个节点，实际匹配 ' + list.length + ' 个');
      }
      return list[0];
    }
    if (mount && mount.nodeType === 1) {
      return mount;
    }
    fail(name, 'mount 必须是 Element 或只匹配一个节点的选择器');
  }

  KF.version = '0.2.0';
  KF.define = define;
  KF.info = info;
  KF.normalizeMediaInput = normalizeMediaInput;
  KF.mountMedia = mountMedia;
  window.KF = KF;
})(window, document);
