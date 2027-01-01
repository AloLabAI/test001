(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    var t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
    return t * t * (3 - 2 * t);
  }

  function seededRandom(seed) {
    var s = (Number(seed) >>> 0) || 20261203;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Analytical cubic-bezier(0.16, 1, 0.3, 1) snappy pop curve
  function snapPop(u) {
    var x = clamp01(u);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var x1 = 0.16, y1 = 1.0, x2 = 0.30, y2 = 1.0;
    var ax = 1 - 3 * x2 + 3 * x1;
    var bx = 3 * x2 - 6 * x1;
    var cx = 3 * x1;
    var ay = 1 - 3 * y2 + 3 * y1;
    var by = 3 * y2 - 6 * y1;
    var cy = 3 * y1;
    var t = x;
    for (var i = 0; i < 6; i += 1) {
      var err = ((ax * t + bx) * t + cx) * t - x;
      if (Math.abs(err) < 1e-6) break;
      var dx = (3 * ax * t + 2 * bx) * t + cx;
      if (Math.abs(dx) < 1e-6) break;
      t = clamp01(t - err / dx);
    }
    return ((ay * t + by) * t + cy) * t;
  }

  // Uses studio KFTimeline.motion.springTrack when available; falls back to identical 240Hz RK2 solver offline
  function createSpringTrack(opts) {
    if (
      typeof window !== 'undefined' &&
      window.KFTimeline &&
      window.KFTimeline.motion &&
      typeof window.KFTimeline.motion.springTrack === 'function'
    ) {
      return window.KFTimeline.motion.springTrack(opts);
    }
    var dur = Math.max(0.1, Number(opts.durationSec) || 4);
    var stepHz = Math.round(Number(opts.stepHz) || 240);
    var defK = Number(opts.stiffness) || 140;
    var defC = Number(opts.damping) || 16;
    var init = opts.initial || { x: 0, y: 0, z: 1 };
    var targetAt = opts.targetAt;
    var dt = 1 / stepHz;
    var totalSteps = Math.min(60000, Math.ceil(dur * stepHz) + 4);
    var xs = new Float64Array(totalSteps);
    var ys = new Float64Array(totalSteps);
    var zs = new Float64Array(totalSteps);
    var vxs = new Float64Array(totalSteps);
    var x = Number(init.x || 0), y = Number(init.y || 0), z = Number(init.z || 1);
    var vx = 0, vy = 0, vz = 0;

    for (var i = 0; i < totalSteps; i += 1) {
      var t = i * dt;
      xs[i] = x; ys[i] = y; zs[i] = z; vxs[i] = vx;
      var tgt = targetAt(t);
      var k = tgt.stiffness || defK;
      var c = tgt.damping || defC;
      var ax1 = k * (tgt.x - x) - c * vx;
      var ay1 = k * (tgt.y - y) - c * vy;
      var az1 = k * (tgt.z - z) - c * vz;
      var xm = x + vx * dt * 0.5, ym = y + vy * dt * 0.5, zm = z + vz * dt * 0.5;
      var vxm = vx + ax1 * dt * 0.5, vym = vy + ay1 * dt * 0.5, vzm = vz + az1 * dt * 0.5;
      var mid = targetAt(t + dt * 0.5);
      var km = mid.stiffness || defK;
      var cm = mid.damping || defC;
      var ax2 = km * (mid.x - xm) - cm * vxm;
      var ay2 = km * (mid.y - ym) - cm * vym;
      var az2 = km * (mid.z - zm) - cm * vzm;
      x += vxm * dt; y += vym * dt; z += vzm * dt;
      vx += ax2 * dt; vy += ay2 * dt; vz += az2 * dt;
    }

    return {
      sample: function (tSec) {
        var f = clamp(tSec * stepHz, 0, totalSteps - 1.0001);
        var i0 = Math.floor(f), i1 = i0 + 1, a = f - i0;
        return {
          x: xs[i0] + (xs[i1] - xs[i0]) * a,
          y: ys[i0] + (ys[i1] - ys[i0]) * a,
          z: zs[i0] + (zs[i1] - zs[i0]) * a,
          vx: vxs[i0] + (vxs[i1] - vxs[i0]) * a,
        };
      },
    };
  }

  function makeIconSvg(kind) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'kf-comment-storm-ico');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(SVG_NS, 'path');
    if (kind === 'reply') {
      p.setAttribute('d', 'M20 11.5a8 8 0 0 1-11.5 7.2L4 20l1.3-4.2A8 8 0 1 1 20 11.5Z');
    } else if (kind === 'share') {
      p.setAttribute('d', 'M4 17c1.2-5 4.8-7.5 10-7.5V6l6 5.5-6 5.5v-3.5c-4 0-7.2 1.2-10 3.5Z');
    } else if (kind === 'heart') {
      p.setAttribute('d', 'M12 20s-7.5-4.7-7.5-10a4.4 4.4 0 0 1 7.5-3 4.4 4.4 0 0 1 7.5 3c0 5.3-7.5 10-7.5 10Z');
    } else {
      p.setAttribute('d', 'M12 20s-7.5-4.7-7.5-10a4.4 4.4 0 0 1 7.5-3 4.4 4.4 0 0 1 7.5 3c0 5.3-7.5 10-7.5 10ZM12 7l-1.4 3.4 2.1 2-1 3.6');
    }
    svg.appendChild(p);
    return svg;
  }

  // Deterministic 120Hz 2D rigid-body card storm simulator (push impulse + elastic separation + optional gravity drop)
  function simulateCardWall(specs, halfW, halfH, totalDur, packEndSec, releaseSec, dropExit) {
    var simHz = 120;
    var dt = 1 / simHz;
    var count = specs.length;
    var totalSteps = Math.ceil(totalDur * simHz) + 4;
    var releaseStep = dropExit ? Math.min(totalSteps - 2, Math.round(releaseSec * simHz)) : totalSteps - 1;

    var posX = new Float32Array(totalSteps * count);
    var posY = new Float32Array(totalSteps * count);
    var rotZ = new Float32Array(totalSteps * count);
    var activeMask = new Uint8Array(totalSteps * count);

    var bodies = new Array(count);
    for (var bi = 0; bi < count; bi += 1) bodies[bi] = null;

    for (var step = 0; step <= releaseStep; step += 1) {
      var t = step * dt;

      // Spawn newly appearing cards and apply radial push impulse + torque to nearby cards
      for (var i = 0; i < count; i += 1) {
        if (bodies[i] || t < specs[i].appearSec) continue;
        var sp = specs[i];
        var body = {
          x: sp.x,
          y: sp.y,
          vx: 0,
          vy: 0,
          rot: sp.rot,
          omega: 0,
          hw: sp.w * 0.36,
          hh: sp.h * 0.35,
          isAccent: Boolean(sp.isAccent),
        };
        var reachX = sp.w * 0.86;
        var reachY = sp.h * 1.12;
        for (var j = 0; j < count; j += 1) {
          var other = bodies[j];
          if (!other) continue;
          var dx = other.x - body.x;
          var dy = other.y - body.y;
          var eDist = Math.hypot(dx / Math.max(1, reachX), dy / Math.max(1, reachY));
          if (eDist < 1.28) {
            var prox = 1 - eDist / 1.28;
            var dist = Math.hypot(dx, dy);
            var dirX = dist > 0.5 ? dx / dist : (i % 2 === 0 ? 0.38 : -0.38);
            var dirY = dist > 0.5 ? dy / dist : (j % 2 === 0 ? -0.92 : 0.92);
            var impulse = (26 + prox * 42) * (i < 6 ? 0.62 : 1.0) * (other.isAccent ? 0.38 : 1.0);
            other.vx += dirX * impulse * 0.75;
            other.vy += dirY * impulse * 0.95;
            var lever = clamp((dx * dirY - dy * dirX) / 360, -1, 1);
            other.omega += lever * 1.08 * prox * (other.isAccent ? 0.35 : 1.0);
          }
        }
        bodies[i] = body;
      }

      var airDamp = t > packEndSec + 0.08 ? Math.exp(-9.8 * dt) : Math.exp(-6.2 * dt);
      var angDamp = t > packEndSec + 0.08 ? Math.exp(-10.8 * dt) : Math.exp(-6.6 * dt);

      for (var k = 0; k < count; k += 1) {
        var b = bodies[k];
        if (!b) continue;
        b.vx *= airDamp;
        b.vy *= airDamp;
        b.omega *= angDamp;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot = clamp(b.rot + b.omega * dt, -0.44, 0.44);
      }

      // 4 positional/velocity separation iterations allowing rich full-bleed edge overlap & tight layering
      for (var iter = 0; iter < 4; iter += 1) {
        for (var aIdx = 0; aIdx < count; aIdx += 1) {
          var ba = bodies[aIdx];
          if (!ba) continue;
          // Edge-bleed bounds for normal cards; safe inner frame for the hero accent card
          var maxX = ba.isAccent ? (halfW - ba.hw * 1.25) : (halfW - ba.hw * 0.28);
          var maxY = ba.isAccent ? (halfH - ba.hh * 1.32) : (halfH - ba.hh * 0.22);
          if (ba.x < -maxX) { ba.x = -maxX; if (ba.vx < 0) ba.vx = -ba.vx * 0.38; }
          if (ba.x > maxX) { ba.x = maxX; if (ba.vx > 0) ba.vx = -ba.vx * 0.38; }
          if (ba.y < -maxY) { ba.y = -maxY; if (ba.vy < 0) ba.vy = -ba.vy * 0.38; }
          if (ba.y > maxY) { ba.y = maxY; if (ba.vy > 0) ba.vy = -ba.vy * 0.38; }

          for (var bIdx = aIdx + 1; bIdx < count; bIdx += 1) {
            var bb = bodies[bIdx];
            if (!bb) continue;
            var ddx = bb.x - ba.x;
            var ddy = bb.y - ba.y;
            var ox = (ba.hw + bb.hw) * 0.78 - Math.abs(ddx);
            var oy = (ba.hh + bb.hh) * 0.78 - Math.abs(ddy);
            if (ox > 0 && oy > 0) {
              var nx = 0, ny = 0, pen = 0;
              if (ox < oy) {
                nx = ddx >= 0 ? 1 : -1;
                pen = ox;
              } else {
                ny = ddy >= 0 ? 1 : -1;
                pen = oy;
              }
              var push = pen * 0.34;
              var wa = ba.isAccent ? 0.22 : (bb.isAccent ? 0.78 : 0.5);
              var wb = 1 - wa;
              ba.x -= nx * push * wa * 2;
              ba.y -= ny * push * wa * 2;
              bb.x += nx * push * wb * 2;
              bb.y += ny * push * wb * 2;
              if (iter === 0) {
                var rvx = bb.vx - ba.vx;
                var rvy = bb.vy - ba.vy;
                var velAlong = rvx * nx + rvy * ny;
                if (velAlong < 0) {
                  var imp = -(1 + 0.44) * velAlong * 0.5;
                  ba.vx -= imp * nx * wa * 2;
                  ba.vy -= imp * ny * wa * 2;
                  bb.vx += imp * nx * wb * 2;
                  bb.vy += imp * ny * wb * 2;
                  var spinKick = clamp((ddx * ny - ddy * nx) * 0.0026, -0.32, 0.32);
                  ba.omega -= spinKick * wa * 2;
                  bb.omega += spinKick * wb * 2;
                }
              }
            }
          }
        }
      }

      var base = step * count;
      for (var m = 0; m < count; m += 1) {
        var bm = bodies[m];
        if (!bm) continue;
        activeMask[base + m] = 1;
        posX[base + m] = bm.x;
        posY[base + m] = bm.y;
        rotZ[base + m] = bm.rot;
      }
    }

    // Optional gravity release cascade out of bottom of frame
    if (dropExit && releaseStep < totalSteps - 1) {
      var snapBase = releaseStep * count;
      var snapX = new Float32Array(count);
      var snapY = new Float32Array(count);
      var snapRot = new Float32Array(count);
      for (var si = 0; si < count; si += 1) {
        snapX[si] = posX[snapBase + si];
        snapY[si] = posY[snapBase + si];
        snapRot[si] = rotZ[snapBase + si];
      }
      for (var step2 = releaseStep + 1; step2 < totalSteps; step2 += 1) {
        var t2 = step2 * dt;
        var base2 = step2 * count;
        for (var ci = 0; ci < count; ci += 1) {
          var s = specs[ci];
          activeMask[base2 + ci] = 1;
          var tau = Math.max(0, t2 - (releaseSec + s.releaseDelay));
          if (tau <= 0) {
            posX[base2 + ci] = snapX[ci];
            posY[base2 + ci] = snapY[ci];
            rotZ[base2 + ci] = snapRot[ci];
          } else {
            var driftEase = smoothstep(0, 0.38, tau);
            posX[base2 + ci] = snapX[ci] + s.fallDriftX * tau * driftEase;
            posY[base2 + ci] = snapY[ci] + 0.5 * s.fallGravity * tau * tau;
            rotZ[base2 + ci] = snapRot[ci] + 0.5 * s.fallSpinAccel * tau * tau;
          }
        }
      }
    }

    return {
      sample: function (i, tSec) {
        var f = clamp(tSec * simHz, 0, totalSteps - 1.0001);
        var s0 = Math.floor(f), s1 = s0 + 1, a = f - s0;
        var idx0 = s0 * count + i;
        var idx1 = s1 * count + i;
        if (!activeMask[idx0]) return null;
        if (!activeMask[idx1]) return { x: posX[idx0], y: posY[idx0], rot: rotZ[idx0] };
        return {
          x: lerp(posX[idx0], posX[idx1], a),
          y: lerp(posY[idx0], posY[idx1], a),
          rot: lerp(rotZ[idx0], rotZ[idx1], a),
        };
      },
    };
  }

  KF.define('comment-storm', {
    variants: ['drop-clear', 'hold-wall', 'transparent'],
    defaults: { dur: 4.0, variant: 'drop-clear' },
    doc: [
      '适用：高频评论轰炸/弹幕追问/社区共鸣爆发开场钩子（源自「音效视频」0–4s 动效）。前 3–4 条核心评论微距弹出并由 240Hz 弹簧镜头甩焦跟拍，随后镜头弹性拉远全景、其余评论加速爆发并产生 120Hz 确定性 2D 刚体碰撞互相推挤铺满全屏，最后按变体选择重力集体坠落清场（drop-clear）或全景定格（hold-wall）。',
      '不适用：仅展示 1 条权威摘录（用 social-card / quote-card）或只需 3–5 条轻飘气泡（用 danmu-praise）；且不宜挤入极窄侧栏。',
      'props：{ items: 必填 6–24 条数组（字符串或 { user?, text, likes?, avatarChar?, highlight? }，少条目时自动放大保证满屏充斥感）, heroCount?: 可选微距逐条追焦的前 N 条核心评论(2–5，默认 4), header?: 可选顶部轻量主题胶囊, dropExit?: 可选是否片尾重力坠落清场(drop-clear 默认 true，hold-wall/transparent 默认 false), releaseAt?: 可选重力清场起始比例(0.66–0.88，默认 0.78), seed?: 可选确定性随机种子 }。',
      '留空隐藏：header / user / likes 留空自动简化；最多保留 1 条 highlight 强调卡遵守单强调色克制铁律。',
      '默认 dur：4.0s（建议 3.4–5.5s）。',
      '节奏：0–56% 微距弹簧逐卡追焦 -> 56–74% 全景拉远+加速碰撞铺屏 -> 74–78% 短停呼吸 -> 78–100% 重力翻转清场或定格。'
    ].join('\n'),
    demo: {
      at: 0.1,
      dur: 4.0,
      variant: 'drop-clear',
      props: {
        items: [
          { user: '橘子汽水不加冰', text: '老师，您本地的音效包，可以给一份吗', likes: 128, highlight: true },
          { user: '晚风吹过剪辑台', text: '每次看你视频都在听音效，太丝滑了', likes: 84 },
          { user: '半夜还在导出', text: '求问这些干脆的点击和转场音效哪找的？', likes: 63 },
          { user: '一帧不差', text: '蹲一个开源合集，自己配总像廉价素材', likes: 51 },
          { user: '小林剪片中', text: '这个声画同步和镜头阻尼感怎么做到的？', likes: 47 },
          { user: '黑咖啡续命', text: '求工作流和音效库，直接抄作业！', likes: 39 },
          { user: '野生动效师', text: '为什么你的点击声听起来这么高级', likes: 32 },
          { user: '时间轴对齐狂魔', text: '太跟手了，求分享模板仓库链接', likes: 29 },
          { user: '渲染进度99%', text: '同求！！找了好久没这种微距质感', likes: 24 },
          { user: '七月海风', text: '能不能出一期拆解教程讲讲物理弹簧', likes: 19 },
          { user: '阿哲不熬夜', text: '已三连，坐等开源地址！', likes: 16 },
          { user: '北冥有剪辑', text: '8G 内存能跑这个预览吗？太香了', likes: 14 },
          { user: '关键帧日记', text: '前面这四秒镜头跟拍直接把我留住了', likes: 22 },
          { user: '像素工坊', text: '连碰撞弹开都这么真实，绝了', likes: 18 },
          { user: '凌晨三点交片', text: '求同款打字和滑动音效，找疯了', likes: 31 },
          { user: '不知名后期', text: '能不能开源一下你的音效库啊老师', likes: 27 },
          { user: '缓动曲线受害者', text: '同样用免费包，怎么配不出你这味儿', likes: 21 },
          { user: '白噪音爱好者', text: '那个切镜扫风太准了，直接撞在切点上', likes: 17 },
          { user: '睡得着才怪', text: '看上你的整套剪辑工作流了！', likes: 15 },
          { user: '大橘为重', text: '插眼蹲一个完整工具箱和预设包', likes: 13 },
        ],
      },
    },
    demoAlt: {
      at: 0.1,
      dur: 4.2,
      variant: 'hold-wall',
      props: {
        header: 'COMMENTS · 评论区高频追问',
        heroCount: 4,
        items: [
          { user: '产品老王', text: '这套本地剪辑流能直接商用吗？', likes: 96, highlight: true },
          { user: '独立开发者阿明', text: '不需要 Remotion 和商业字体太关键了', likes: 74 },
          { user: '剪辑新手小陆', text: '改一句台词是不是不用重拉全片时间轴？', likes: 58 },
          { user: 'AI 工具测评君', text: '希望加上更丝滑的鼠标和物理弹簧动效', likes: 42 },
          { user: '林同学', text: '8G 内存 MacBook Air 实测能跑吗？', likes: 35 },
          { user: '设计大鱼', text: '暗调炭黑配陶土橙太克制好看了', likes: 28 },
          { user: '效率控', text: '分镜门禁审完再渲染省了一大半返工', likes: 21 },
          { user: '程序员Leo', text: '全部纯 HTML/JS 零构建，维护成本极低', likes: 19 },
          { user: '口播新人', text: '求一份开箱即用的高频组件清单！', likes: 15 },
          { user: '帧率战士', text: '支持倒拖进度条不穿帮真的很稳', likes: 12 },
          { user: '视听实验室', text: '240Hz 弹簧镜头甩焦一下就有高级感了', likes: 33 },
          { user: '周末剪片党', text: '能不能支持直接从粗剪一键进精剪？', likes: 26 },
          { user: '独立播客主', text: '字幕和高亮词自动对齐省了好多小时', likes: 18 },
          { user: '前端老张', text: '零硬编码颜色换皮肤居然全套跟着变', likes: 16 },
          { user: '开源爱好者', text: '刚体碰撞不靠外部物理引擎太轻量了', likes: 14 },
          { user: '像素漫游', text: '已经收藏准备下期视频直接用起来', likes: 11 },
        ],
      },
    },
    build: function (ctx) {
      var p = ctx.props || {};
      if (!Array.isArray(p.items) || p.items.length < 6 || p.items.length > 24) {
        throw new Error('[KF comment-storm] props.items 必须是 6–24 条评论数组');
      }

      var seenAccent = false;
      var items = p.items.map(function (raw, idx) {
        if (typeof raw === 'string') {
          var s = raw.trim();
          if (!s) throw new Error('[KF comment-storm] props.items[' + idx + '] 不能为空');
          return { user: '观众 ' + (idx + 1), text: s, likes: 10 + ((idx * 7) % 35), avatarChar: '', highlight: false };
        }
        if (!raw || typeof raw !== 'object' || typeof raw.text !== 'string' || !raw.text.trim()) {
          throw new Error('[KF comment-storm] props.items[' + idx + '].text 必须是非空字符串');
        }
        var hl = Boolean(raw.highlight);
        if (hl) {
          if (seenAccent) hl = false;
          else seenAccent = true;
        }
        var user = typeof raw.user === 'string' && raw.user.trim() ? raw.user.trim() : '';
        var avChar = typeof raw.avatarChar === 'string' && raw.avatarChar.trim()
          ? Array.from(raw.avatarChar.trim())[0]
          : (user ? Array.from(user)[0] : String(idx + 1));
        var likes = typeof raw.likes === 'number' && Number.isFinite(raw.likes) && raw.likes >= 0
          ? Math.round(raw.likes)
          : null;
        return {
          user: user,
          text: raw.text.trim(),
          likes: likes,
          avatarChar: avChar,
          highlight: hl,
        };
      });

      var heroCount = clamp(
        Math.round(typeof p.heroCount === 'number' && Number.isFinite(p.heroCount) ? p.heroCount : 4),
        2,
        Math.min(5, items.length - 2),
      );
      var dropExit = typeof p.dropExit === 'boolean'
        ? p.dropExit
        : ctx.variant === 'drop-clear';
      var releaseRatio = clamp(
        typeof p.releaseAt === 'number' && Number.isFinite(p.releaseAt) ? p.releaseAt : 0.78,
        0.66,
        0.88,
      );
      var seed = typeof p.seed === 'number' && Number.isFinite(p.seed) ? p.seed : 20261203;

      var isVertical = ctx.ratio === '9:16';
      var densityScale = isVertical
        ? clamp(Math.sqrt(14 / items.length), 0.92, 1.14)
        : clamp(Math.sqrt(18 / items.length), 0.96, 1.28);

      var frame = ctx.el('div', 'frame');
      frame.setAttribute('data-layout-allow-overflow', 'true');
      frame.style.setProperty('--kf-cs-scale', densityScale.toFixed(4));
      var camEl = ctx.el('div', 'camera');
      camEl.setAttribute('data-layout-allow-overflow', 'true');
      var worldEl = ctx.el('div', 'world');
      worldEl.setAttribute('data-layout-allow-overflow', 'true');

      var cardEls = items.map(function (it, idx) {
        var cls = 'card' + (idx < heroCount ? ' is-hero' : '') + (it.highlight ? ' is-accent' : '');
        var card = ctx.el('div', cls);
        card.setAttribute('data-av', String(idx % 4));
        card.style.zIndex = String(it.highlight ? 60 : 10 + idx);

        card.appendChild(ctx.el('div', 'avatar', it.avatarChar));
        var body = ctx.el('div', 'body');
        if (it.user) {
          body.appendChild(ctx.el('div', 'user', it.user));
        }
        body.appendChild(ctx.el('div', 'text', it.text));

        var actions = ctx.el('div', 'actions');
        var actReply = ctx.el('span', 'act');
        actReply.appendChild(makeIconSvg('reply'));
        actReply.appendChild(ctx.el('span', 'act-lbl', '回复'));
        actions.appendChild(actReply);

        var actShare = ctx.el('span', 'act');
        actShare.appendChild(makeIconSvg('share'));
        actShare.appendChild(ctx.el('span', 'act-lbl', '分享'));
        actions.appendChild(actShare);

        var actLike = ctx.el('span', 'act is-like');
        actLike.appendChild(makeIconSvg('heart'));
        if (it.likes !== null) {
          actLike.appendChild(ctx.el('span', 'count', String(it.likes)));
        }
        actions.appendChild(actLike);

        var actDown = ctx.el('span', 'act');
        actDown.appendChild(makeIconSvg('dislike'));
        actions.appendChild(actDown);

        body.appendChild(actions);
        card.appendChild(body);
        worldEl.appendChild(card);
        return card;
      });

      camEl.appendChild(worldEl);
      frame.appendChild(camEl);

      var headerEl = null;
      if (typeof p.header === 'string' && p.header.trim()) {
        headerEl = ctx.el('div', 'header', p.header.trim());
        frame.appendChild(headerEl);
      }

      ctx.root.appendChild(frame);

      return {
        camEl: camEl,
        cardEls: cardEls,
        headerEl: headerEl,
        items: items,
        heroCount: heroCount,
        dropExit: dropExit,
        releaseRatio: releaseRatio,
        seed: seed,
        isVertical: isVertical,
        densityScale: densityScale,
      };
    },
    animate: function (ctx, tl, at, dur) {
      var n = ctx.nodes;
      var count = n.cardEls.length;
      var heroCount = n.heroCount;
      var isVert = n.isVertical;
      var ds = n.densityScale || 1;
      var halfW = isVert ? 45 : 80;
      var halfH = isVert ? 80 : 45;
      var rand = seededRandom(n.seed);

      // Opposing hero anchor coordinates matching 04-sfx-video's diagonal macro whip-pan rhythm
      var heroSlots = isVert
        ? [
            { nx: -0.22, ny: -0.44, rot: -0.025 },
            { nx: 0.24, ny: -0.08, rot: 0.028 },
            { nx: -0.22, ny: 0.34, rot: -0.024 },
            { nx: 0.20, ny: -0.32, rot: 0.022 },
            { nx: -0.18, ny: 0.14, rot: -0.08 },
          ]
        : [
            { nx: -0.34, ny: -0.30, rot: -0.024 },
            { nx: 0.36, ny: 0.14, rot: 0.026 },
            { nx: -0.34, ny: 0.36, rot: -0.028 },
            { nx: 0.32, ny: -0.26, rot: 0.020 },
            { nx: 0.16, ny: -0.08, rot: -0.11 },
          ];

      // Full-bleed 20-point staggered carpet covering corners, edges, mid-bands & center seam
      var stormPoints = [
        { nx: 0.00, ny: 0.02 },   { nx: -0.78, ny: 0.04 },  { nx: 0.78, ny: 0.48 },   { nx: 0.04, ny: -0.76 },
        { nx: -0.02, ny: 0.76 },  { nx: 0.78, ny: -0.72 },  { nx: -0.78, ny: -0.72 }, { nx: 0.80, ny: -0.08 },
        { nx: -0.78, ny: 0.68 },  { nx: -0.36, ny: -0.24 }, { nx: 0.36, ny: 0.28 },   { nx: -0.44, ny: 0.24 },
        { nx: 0.42, ny: -0.32 },  { nx: -0.42, ny: -0.76 }, { nx: 0.42, ny: -0.76 },  { nx: -0.42, ny: 0.76 },
        { nx: 0.42, ny: 0.76 },   { nx: 0.00, ny: -0.36 },  { nx: 0.02, ny: 0.38 },   { nx: -0.76, ny: -0.36 },
      ];

      // Proportional timeline scaled cleanly to component duration `dur`
      var releaseSec = n.dropExit ? dur * n.releaseRatio : dur + 1;
      var holdDur = n.dropExit ? Math.min(0.46, dur * 0.115) : dur * 0.16;
      var packEndTarget = Math.max(dur * 0.52, (n.dropExit ? releaseSec : dur * 0.86) - holdDur);
      var heroEnd = Math.min(packEndTarget * 0.70, dur * 0.48);
      var heroStart = dur * 0.02;

      var heroTimes = [];
      for (var hi = 0; hi < heroCount; hi += 1) {
        var frac = heroCount <= 1 ? 0 : hi / (heroCount - 1);
        var curved = Math.pow(frac, 0.86);
        heroTimes.push(lerp(heroStart, heroEnd, curved));
      }
      var recenterSec = heroTimes[heroCount - 1] + Math.min(0.24, (packEndTarget - heroEnd) * 0.22);

      var remainCount = Math.max(0, count - heroCount);
      var stormTimes = [];
      if (remainCount > 0) {
        var stormSpan = Math.max(0.25, packEndTarget - heroEnd);
        var weights = [];
        var wSum = 0;
        var gStep = 1.0;
        for (var k = 0; k < remainCount; k += 1) {
          weights.push(gStep);
          wSum += gStep;
          gStep = Math.max(0.28, gStep * 0.83);
        }
        var acc = heroEnd;
        for (var k2 = 0; k2 < remainCount; k2 += 1) {
          acc += (weights[k2] / wSum) * stormSpan;
          stormTimes.push(acc);
        }
      }

      var maxTiltRad = (22 * Math.PI) / 180;
      var maxFallSpinRad = (34 * Math.PI) / 180;
      var cardWBase = (isVert ? 58 : 64.8) * ds;
      var cardHBase = (isVert ? 21 : 22.8) * ds;

      var specs = [];
      for (var i = 0; i < count; i += 1) {
        var sx, sy, srot, appearSec;
        if (i < heroCount) {
          var hs = heroSlots[i % heroSlots.length];
          sx = hs.nx * halfW;
          sy = hs.ny * halfH;
          srot = hs.rot;
          appearSec = heroTimes[i];
        } else {
          var si = i - heroCount;
          appearSec = stormTimes[si];
          var pt = stormPoints[si % stormPoints.length];
          sx = (pt.nx + (rand() - 0.5) * 0.12) * halfW * (isVert ? 0.78 : 1);
          sy = (pt.ny + (rand() - 0.5) * 0.10) * halfH;
          srot = (rand() > 0.5 ? 1 : -1) * lerp(0.22, 1.0, rand()) * maxTiltRad;
        }
        var textLen = Array.from(n.items[i].text).length;
        var extraH = textLen > 16 ? 4.2 * ds : 0;
        specs.push({
          x: sx,
          y: sy,
          rot: srot,
          w: cardWBase * (i < heroCount ? 1.05 : 0.99),
          h: cardHBase + extraH,
          isAccent: Boolean(n.items[i].highlight),
          appearSec: appearSec,
          popDur: i < heroCount ? Math.min(0.16, dur * 0.045) : Math.min(0.11, dur * 0.03),
          releaseDelay: rand() * Math.min(0.12, dur * 0.03),
          fallGravity: halfH * (4.8 + rand() * 1.4),
          fallSpinAccel: (rand() > 0.5 ? 1 : -1) * lerp(0.45, 1.0, rand()) * maxFallSpinRad * 2.2,
          fallDriftX: (rand() - 0.5) * halfW * 0.28,
        });
      }

      var packEndSec = specs[specs.length - 1].appearSec;
      var physics = simulateCardWall(specs, halfW, halfH, dur + 0.2, packEndSec, releaseSec, n.dropExit);

      // 240Hz spring macro camera track: whips between hero cards then pulls out smoothly to dense full-bleed wall
      var macroZoom = isVert ? 1.38 : 1.56;
      var fullZoom = isVert ? 1.02 : 1.04;
      var camSpring = createSpringTrack({
        durationSec: dur + 0.2,
        stepHz: 240,
        stiffness: 145,
        damping: 16.2,
        initial: { x: specs[0].x, y: specs[0].y, z: macroZoom },
        targetAt: function (t) {
          if (t >= recenterSec) {
            return { x: 0, y: 0, z: fullZoom, stiffness: 88, damping: 16.8 };
          }
          var activeHero = 0;
          for (var hIdx = 1; hIdx < heroCount; hIdx += 1) {
            if (t >= heroTimes[hIdx]) activeHero = hIdx;
          }
          return {
            x: specs[activeHero].x,
            y: specs[activeHero].y,
            z: macroZoom,
            stiffness: 138 + activeHero * 12,
            damping: 16.0 + activeHero * 0.5,
          };
        },
      });

      var clock = { s: 0 };

      function render() {
        var t = clock.s;
        var cs = camSpring.sample(t);
        var packBreath = smoothstep(packEndSec - 0.4, n.dropExit ? releaseSec : dur, t) * (n.dropExit ? 0.025 : 0.035);
        var zoom = Math.max(0.85, cs.z + packBreath);
        var swayScale = 1 / Math.max(0.9, zoom);
        var swayX = (Math.sin(t * 1.22) * 0.72 + Math.sin(t * 2.13 + 1.2) * 0.30) * swayScale;
        var swayY = (Math.cos(t * 0.96 + 0.4) * 0.55 + Math.sin(t * 1.78 + 2.0) * 0.24) * swayScale;
        var swayRollDeg = (Math.sin(t * 0.88 + 0.7) * 0.42 + Math.cos(t * 1.56) * 0.18);
        var followRollDeg = clamp(-cs.vx * 0.018, -2.6, 2.6);

        var txPct = -((cs.x + swayX) / (2 * halfW)) * 100;
        var tyPct = -((cs.y + swayY) / (2 * halfH)) * 100;
        n.camEl.style.transform =
          'rotate(' + (swayRollDeg + followRollDeg).toFixed(3) + 'deg) ' +
          'scale(' + zoom.toFixed(4) + ') ' +
          'translate(' + txPct.toFixed(3) + '%, ' + tyPct.toFixed(3) + '%)';

        for (var i = 0; i < count; i += 1) {
          var cardEl = n.cardEls[i];
          var sp = specs[i];
          var st = physics.sample(i, t);
          if (!st || t < sp.appearSec) {
            cardEl.style.opacity = '0';
            cardEl.style.visibility = 'hidden';
            cardEl.style.left = '';
            cardEl.style.top = '';
            cardEl.style.transform = '';
            continue;
          }
          var popRaw = clamp01((t - sp.appearSec) / Math.max(0.03, sp.popDur));
          var popE = snapPop(popRaw);
          var popScale = lerp(0.56, 1.0, popE) + 0.06 * Math.sin(Math.PI * popRaw);
          var opacity = clamp01(popRaw * 2.6);

          // Fade cleanly once card clears well below bottom edge during gravity drop
          if (n.dropExit && st.y > halfH * 1.45) {
            opacity *= 1 - clamp01((st.y - halfH * 1.45) / (halfH * 0.45));
          }

          var leftPct = 50 + (st.x / (2 * halfW)) * 100;
          var topPct = 50 + (st.y / (2 * halfH)) * 100;
          var deg = (st.rot * 180) / Math.PI;

          cardEl.style.visibility = opacity > 0.005 ? 'visible' : 'hidden';
          cardEl.style.opacity = opacity.toFixed(3);
          cardEl.style.left = leftPct.toFixed(3) + '%';
          cardEl.style.top = topPct.toFixed(3) + '%';
          cardEl.style.transform =
            'translate(-50%, -50%) rotate(' + deg.toFixed(2) + 'deg) scale(' + popScale.toFixed(4) + ')';
        }

        if (n.headerEl) {
          var hIn = snapPop(clamp01((t - recenterSec) / 0.36));
          var hOut = n.dropExit ? (1 - smoothstep(releaseSec, releaseSec + 0.25, t)) : 1;
          var hOp = hIn * hOut;
          n.headerEl.style.opacity = hOp.toFixed(3);
          n.headerEl.style.transform =
            'translateX(-50%) translateY(' + ((1 - hIn) * -14).toFixed(2) + 'px)';
        }
      }

      render();
      tl.fromTo(clock, { s: 0 }, { s: dur, duration: dur, ease: 'none', onUpdate: render }, at);
    },
  });
})();
