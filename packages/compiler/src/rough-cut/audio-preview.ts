/**
 * Clean-room MIT Sample-Accurate Audio Preview & Offline Review Workbench Generator.
 * - Assembles edited audio at 48kHz stereo using Float32Array sample slicing
 *   (NEVER uses ffmpeg `aselect`, preventing 40ms next-word onset bleed)
 * - Applies smooth linear fade-in/out ONLY at discontinuous cut seams (never at contiguous joints)
 * - Exports 2-minute MP3 chunks (`ed_00.mp3`, `ed_01.mp3`, ...) for sequential listening
 * - Generates a zero-build offline `review.html` with one-click +/-2.5s jump-cut auditioning
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { decodeFfmpegStereoFloat32 } from '../ffmpeg-pcm.ts';
import type {
  RoughCutMap,
  RoughCutPlan,
  TranscriptCue,
} from '@studio/schema';
import { writeWav16Stereo } from '../sfx-lib.ts';
import type { RoughCutAuditReport } from './acoustic-guard.ts';
import { formatSecToClock, quantizeSegmentDurationToFps } from './time-mapper.ts';

export const PREVIEW_AUDIO_SR = 48000;

export interface AssembledAudioResult {
  wavPath: string;
  durationSec: number;
  seamFadeCount: number;
}

export interface AudioPreviewPackageResult {
  wavPath: string;
  fullMp3Path: string;
  chunkPaths: string[];
  reviewHtmlPath: string;
  durationSec: number;
  seamFadeCount: number;
}

function decodeStereo48k(mediaPath: string, range?: { startSec: number; endSec: number }): {
  left: Float32Array;
  right: Float32Array;
} {
  const args: string[] = ['-v', 'error'];
  if (range) {
    args.push('-ss', Math.max(0, range.startSec).toFixed(4));
  }
  args.push('-i', mediaPath);
  if (range) {
    args.push('-t', Math.max(0.02, range.endSec - range.startSec).toFixed(4));
  }
  args.push('-vn', '-ac', '2', '-ar', String(PREVIEW_AUDIO_SR), '-f', 'f32le');

  return decodeFfmpegStereoFloat32(args);
}

/**
 * Pure sample-level stereo assembly with seam-only linear fades (testable offline without ffmpeg).
 */
export function spliceStereoPcmByPlan(params: {
  sourceLeft: Float32Array;
  sourceRight: Float32Array;
  plan: RoughCutPlan;
  sampleRate?: number;
  videoFps?: number;
  insertAudioBySegmentId?: Map<string, { left: Float32Array; right: Float32Array }>;
}): { left: Float32Array; right: Float32Array; seamFadeCount: number; durationSec: number } {
  const sr = params.sampleRate ?? PREVIEW_AUDIO_SR;
  const videoFps = params.videoFps;
  const { sourceLeft, sourceRight, plan } = params;
  const defaultFadeMs = plan.pacingPolicy.seamFadeMs;

  const chunksL: Float32Array[] = [];
  const chunksR: Float32Array[] = [];
  let totalFrames = 0;
  let seamFadeCount = 0;

  for (let i = 0; i < plan.segments.length; i += 1) {
    const seg = plan.segments[i]!;
    const prev = i > 0 ? plan.segments[i - 1]! : null;
    const next = i + 1 < plan.segments.length ? plan.segments[i + 1]! : null;

    if (seg.kind === 'gap') {
      const gapDur = quantizeSegmentDurationToFps(seg.gapDurationSec ?? 0, videoFps).durationSec;
      const frames = Math.max(1, Math.round(gapDur * sr));
      chunksL.push(new Float32Array(frames));
      chunksR.push(new Float32Array(frames));
      totalFrames += frames;
      continue;
    }

    if (seg.kind === 'insert') {
      const insDur = quantizeSegmentDurationToFps(seg.srcEndSec - seg.srcStartSec, videoFps).durationSec;
      const targetFrames = Math.max(1, Math.round(insDur * sr));
      const inserted = seg.insertHasAudio ? params.insertAudioBySegmentId?.get(seg.id) : undefined;
      const outL = new Float32Array(targetFrames);
      const outR = new Float32Array(targetFrames);
      if (inserted) {
        const copyLen = Math.min(targetFrames, inserted.left.length);
        outL.set(inserted.left.subarray(0, copyLen));
        outR.set(inserted.right.subarray(0, copyLen));
        const fadeFrames = Math.min(Math.floor(copyLen / 2), Math.round((defaultFadeMs / 1000) * sr));
        for (let f = 0; f < fadeFrames; f += 1) {
          const g = f / fadeFrames;
          outL[f] = outL[f]! * g;
          outR[f] = outR[f]! * g;
          outL[copyLen - 1 - f] = outL[copyLen - 1 - f]! * g;
          outR[copyLen - 1 - f] = outR[copyLen - 1 - f]! * g;
        }
        seamFadeCount += 2;
      }
      chunksL.push(outL);
      chunksR.push(outR);
      totalFrames += targetFrames;
      continue;
    }

    // kind === 'keep'
    const sFrame = Math.max(0, Math.min(sourceLeft.length, Math.round(seg.srcStartSec * sr)));
    const eFrame = Math.max(sFrame, Math.min(sourceLeft.length, Math.round(seg.srcEndSec * sr)));
    const keepDur = quantizeSegmentDurationToFps(seg.srcEndSec - seg.srcStartSec, videoFps).durationSec;
    const expectedFrames = Math.max(1, Math.round(keepDur * sr));
    const sliceLen = eFrame - sFrame;
    const activeFrames = Math.min(expectedFrames, sliceLen);

    const segL = new Float32Array(expectedFrames);
    const segR = new Float32Array(expectedFrames);
    if (activeFrames > 0) {
      segL.set(sourceLeft.subarray(sFrame, sFrame + activeFrames));
      segR.set(sourceRight.subarray(sFrame, sFrame + activeFrames));
    }

    const contiguousFromPrev =
      prev !== null && prev.kind === 'keep' && Math.abs(prev.srcEndSec - seg.srcStartSec) < 0.002;
    const contiguousToNext =
      next !== null && next.kind === 'keep' && Math.abs(next.srcStartSec - seg.srcEndSec) < 0.002;

    if (!contiguousFromPrev) {
      const fadeInMs = seg.fadeInMs ?? defaultFadeMs;
      const nFade = Math.min(Math.floor(activeFrames / 2), Math.round((fadeInMs / 1000) * sr));
      if (nFade > 0) {
        for (let k = 0; k < nFade; k += 1) {
          const g = k / nFade;
          segL[k] = segL[k]! * g;
          segR[k] = segR[k]! * g;
        }
        seamFadeCount += 1;
      }
    }

    if (!contiguousToNext) {
      const fadeOutMs = seg.fadeOutMs ?? defaultFadeMs;
      const nFade = Math.min(Math.floor(activeFrames / 2), Math.round((fadeOutMs / 1000) * sr));
      if (nFade > 0) {
        for (let k = 0; k < nFade; k += 1) {
          const g = k / nFade;
          const idx = activeFrames - 1 - k;
          segL[idx] = segL[idx]! * g;
          segR[idx] = segR[idx]! * g;
        }
        seamFadeCount += 1;
      }
    }

    chunksL.push(segL);
    chunksR.push(segR);
    totalFrames += expectedFrames;
  }

  const outL = new Float32Array(totalFrames);
  const outR = new Float32Array(totalFrames);
  let offset = 0;
  for (let i = 0; i < chunksL.length; i += 1) {
    outL.set(chunksL[i]!, offset);
    outR.set(chunksR[i]!, offset);
    offset += chunksL[i]!.length;
  }

  return {
    left: outL,
    right: outR,
    seamFadeCount,
    durationSec: Number((totalFrames / sr).toFixed(3)),
  };
}

/**
 * Decodes source audio once and writes a single-pass, drift-free 48kHz stereo WAV
 * strictly following `plan.segments`.
 */
export function assembleEditedAudioTrack(options: {
  sourceAudioOrVideoPath: string;
  plan: RoughCutPlan;
  projectDir: string;
  outWavPath: string;
  videoFps?: number;
}): AssembledAudioResult {
  const { sourceAudioOrVideoPath, plan, projectDir, outWavPath, videoFps } = options;
  if (!fs.existsSync(sourceAudioOrVideoPath)) {
    throw new Error(`找不到源音频/视频文件：${sourceAudioOrVideoPath}`);
  }

  const src = decodeStereo48k(sourceAudioOrVideoPath);
  const insertMap = new Map<string, { left: Float32Array; right: Float32Array }>();
  for (const seg of plan.segments) {
    if (seg.kind === 'insert' && seg.insertHasAudio && seg.insertSrc) {
      const absInsert = path.isAbsolute(seg.insertSrc)
        ? seg.insertSrc
        : path.resolve(projectDir, seg.insertSrc);
      if (fs.existsSync(absInsert)) {
        insertMap.set(seg.id, decodeStereo48k(absInsert, { startSec: seg.srcStartSec, endSec: seg.srcEndSec }));
      }
    }
  }

  const spliced = spliceStereoPcmByPlan({
    sourceLeft: src.left,
    sourceRight: src.right,
    plan,
    sampleRate: PREVIEW_AUDIO_SR,
    videoFps,
    insertAudioBySegmentId: insertMap,
  });

  fs.mkdirSync(path.dirname(outWavPath), { recursive: true });
  writeWav16Stereo(outWavPath, spliced.left, spliced.right, PREVIEW_AUDIO_SR);
  return {
    wavPath: outWavPath,
    durationSec: spliced.durationSec,
    seamFadeCount: spliced.seamFadeCount,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a self-contained offline HTML rough-cut audio review workbench:
 * - Full player + 2-minute chunk jumps
 * - One-click +/-2.5s jump-cut seam audition buttons
 * - Synchronized clickable edited subtitles
 * - Acoustic warnings, dropped items, and script diffs
 */
export function generateRoughCutReviewHtml(params: {
  plan: RoughCutPlan;
  cutMap: RoughCutMap;
  editedCues: TranscriptCue[];
  chunkFilenames: string[];
  auditReport?: RoughCutAuditReport | null;
}): string {
  const { plan, cutMap, editedCues, chunkFilenames, auditReport } = params;
  const payload = {
    projectId: plan.projectId,
    sourceDurationSec: cutMap.sourceDurationSec,
    editedDurationSec: cutMap.editedDurationSec,
    removedDurationSec: cutMap.removedDurationSec,
    chunks: chunkFilenames,
    jumpCuts: cutMap.jumpCuts,
    cues: editedCues,
    droppedItems: plan.droppedItems,
    scriptDiffs: plan.scriptDiffs,
    issues: auditReport?.issues ?? [],
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>门禁 0 粗剪纯音频听审台 · ${escapeHtml(plan.projectId)}</title>
  <style>
    :root { --bg:#121316; --panel:#1a1c21; --card:#22252c; --text:#eceef2; --muted:#9aa0ad; --accent:#eb8c4a; --danger:#e5484d; --warn:#e8b34a; --ok:#5fb257; --border:#2e323c; }
    * { box-sizing: border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif; background:var(--bg); color:var(--text); line-height:1.5; }
    header { position:sticky; top:0; z-index:10; background:rgba(18,19,22,0.95); backdrop-filter:blur(8px); border-bottom:1px solid var(--border); padding:14px 24px; }
    .top-row { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; }
    h1 { margin:0; font-size:18px; font-weight:700; }
    .stats { display:flex; gap:12px; font-size:13px; color:var(--muted); }
    .stats strong { color:var(--accent); }
    .player-bar { margin-top:10px; display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
    audio { flex:1; min-width:280px; height:36px; }
    .btn { background:var(--card); color:var(--text); border:1px solid var(--border); border-radius:8px; padding:6px 12px; font-size:12px; cursor:pointer; }
    .btn:hover { border-color:var(--accent); color:var(--accent); }
    .btn-primary { background:var(--accent); color:#121316; border-color:var(--accent); font-weight:600; }
    main { display:grid; grid-template-columns: 1.15fr 1fr; gap:16px; padding:18px 24px; max-width:1440px; margin:0 auto; }
    @media (max-width: 960px) { main { grid-template-columns: 1fr; } }
    section { background:var(--panel); border:1px solid var(--border); border-radius:12px; padding:16px; }
    h2 { margin:0 0 12px; font-size:15px; display:flex; align-items:center; justify-content:space-between; }
    .badge { font-size:11px; padding:2px 8px; border-radius:999px; background:var(--card); color:var(--muted); }
    .badge-high, .badge-error { background:rgba(229,72,77,0.18); color:#ff7b80; }
    .badge-mid, .badge-warning { background:rgba(232,179,74,0.18); color:var(--warn); }
    .badge-low, .badge-ok { background:rgba(95,178,87,0.18); color:var(--ok); }
    .list { display:flex; flex-direction:column; gap:8px; max-height:62vh; overflow-y:auto; padding-right:4px; }
    .item { background:var(--card); border:1px solid var(--border); border-radius:8px; padding:10px 12px; font-size:13px; }
    .item.active { border-color:var(--accent); background:rgba(235,140,74,0.12); }
    .item-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px; }
    .ts { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px; color:var(--accent); }
    .muted { color:var(--muted); font-size:12px; }
    .cue-row { cursor:pointer; display:flex; gap:10px; align-items:flex-start; }
    .chunk-strip { display:flex; gap:8px; flex-wrap:wrap; margin-top:8px; }
    .toast { position:fixed; bottom:18px; right:24px; background:var(--accent); color:#121316; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; display:none; }
  </style>
</head>
<body>
  <header>
    <div class="top-row">
      <h1>门禁 0 粗剪纯音频听审台 · ${escapeHtml(plan.projectId)}</h1>
      <div class="stats">
        <span>原片 <strong>${formatSecToClock(cutMap.sourceDurationSec)}</strong></span>
        <span>粗剪后 <strong>${formatSecToClock(cutMap.editedDurationSec)}</strong></span>
        <span>净删 <strong>${cutMap.removedDurationSec.toFixed(1)}s</strong></span>
        <span>跳接点 <strong>${cutMap.jumpCuts.length}</strong> 处</span>
      </div>
    </div>
    <div class="player-bar">
      <audio id="player" src="voice-edited.mp3" controls preload="metadata"></audio>
      <button class="btn btn-primary" id="btnCopyMap">复制当前时刻反查命令</button>
    </div>
    <div class="chunk-strip" id="chunkStrip"></div>
  </header>
  <main>
    <section>
      <h2>跳接点一键试听 (±2.5s) <span class="badge">${cutMap.jumpCuts.length} 处</span></h2>
      <div class="list" id="jumpList"></div>
      <h2 style="margin-top:16px">声学体检告警 <span class="badge">${(auditReport?.issues ?? []).length} 条</span></h2>
      <div class="list" id="issueList" style="max-height:28vh"></div>
    </section>
    <section>
      <h2>字级重映射字幕（点击跳播） <span class="badge">${editedCues.length} 句</span></h2>
      <div class="list" id="cueList"></div>
      <h2 style="margin-top:16px">删除清单 &amp; 脱稿差异 <span class="badge">${plan.droppedItems.length + plan.scriptDiffs.length} 条</span></h2>
      <div class="list" id="dropList" style="max-height:28vh"></div>
    </section>
  </main>
  <div class="toast" id="toast">已复制到剪贴板</div>
  <script>
    const DATA = ${JSON.stringify(payload)};
    const player = document.getElementById('player');
    const toast = document.getElementById('toast');
    let stopAtSec = null;

    function fmt(s) {
      const m = Math.floor(s / 60);
      const r = (s - m * 60).toFixed(2).padStart(5, '0');
      return String(m).padStart(2, '0') + ':' + r;
    }
    function showToast(msg) {
      toast.textContent = msg;
      toast.style.display = 'block';
      setTimeout(() => { toast.style.display = 'none'; }, 1800);
    }
    function playWindow(startSec, endSec) {
      stopAtSec = endSec ?? null;
      player.currentTime = Math.max(0, startSec);
      player.play();
    }
    player.addEventListener('timeupdate', () => {
      const t = player.currentTime;
      if (stopAtSec !== null && t >= stopAtSec) {
        player.pause();
        stopAtSec = null;
      }
      document.querySelectorAll('.cue-row').forEach((el) => {
        const s = Number(el.dataset.s), e = Number(el.dataset.e);
        el.classList.toggle('active', t >= s && t <= e);
      });
    });

    document.getElementById('btnCopyMap').addEventListener('click', () => {
      const cmd = 'npm run rough-cut -- map ' + DATA.projectId + ' ' + fmt(player.currentTime);
      navigator.clipboard?.writeText(cmd);
      showToast('已复制: ' + cmd);
    });

    const chunkStrip = document.getElementById('chunkStrip');
    DATA.chunks.forEach((file, idx) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = '分段 ' + file + ' (' + fmt(idx * 120) + ')';
      b.onclick = () => playWindow(idx * 120, null);
      chunkStrip.appendChild(b);
    });

    const jumpList = document.getElementById('jumpList');
    if (DATA.jumpCuts.length === 0) {
      jumpList.innerHTML = '<div class="muted">本片无跳接点（连续保留）。</div>';
    } else {
      DATA.jumpCuts.forEach((jc) => {
        const div = document.createElement('div');
        div.className = 'item';
        div.innerHTML =
          '<div class="item-head"><span class="ts">@' + fmt(jc.atSec) + ' (' + jc.prevSegmentId + ' → ' + jc.nextSegmentId + ')</span>' +
          '<span class="badge badge-' + jc.visualJumpRisk + '">删 ' + jc.removedSec.toFixed(2) + 's · ' + jc.visualJumpRisk + '</span></div>' +
          '<div class="item-head"><span class="muted">原片 ' + jc.prevSrcEndSec.toFixed(2) + 's → ' + jc.nextSrcStartSec.toFixed(2) + 's' +
          (jc.measuredPauseSec !== undefined ? ' · 实测气口 ' + jc.measuredPauseSec.toFixed(2) + 's' : '') + '</span>' +
          '<button class="btn">▶ 试听接缝 (±2.5s)</button></div>';
        div.querySelector('button').onclick = () => playWindow(Math.max(0, jc.atSec - 2.5), jc.atSec + 2.5);
        jumpList.appendChild(div);
      });
    }

    const issueList = document.getElementById('issueList');
    if (DATA.issues.length === 0) {
      issueList.innerHTML = '<div class="badge badge-ok" style="align-self:flex-start">声学与接缝体检零告警</div>';
    } else {
      DATA.issues.forEach((it) => {
        const div = document.createElement('div');
        div.className = 'item';
        const btnHtml = it.atEditedSec !== undefined ? '<button class="btn">▶ 定位听</button>' : '';
        div.innerHTML =
          '<div class="item-head"><span class="badge badge-' + it.level + '">' + it.kind + '</span>' + btnHtml + '</div>' +
          '<div>' + it.message + '</div>';
        if (it.atEditedSec !== undefined) {
          div.querySelector('button').onclick = () => playWindow(Math.max(0, it.atEditedSec - 1.5), it.atEditedSec + 2.0);
        }
        issueList.appendChild(div);
      });
    }

    const cueList = document.getElementById('cueList');
    DATA.cues.forEach((c) => {
      const div = document.createElement('div');
      div.className = 'item cue-row';
      div.dataset.s = c.startSec;
      div.dataset.e = c.endSec;
      div.innerHTML = '<span class="ts">' + fmt(c.startSec) + '</span><span>' + c.text + '</span>';
      div.onclick = () => playWindow(c.startSec, null);
      cueList.appendChild(div);
    });

    const dropList = document.getElementById('dropList');
    DATA.scriptDiffs.forEach((d) => {
      const div = document.createElement('div');
      div.className = 'item';
      div.innerHTML = '<div class="item-head"><span class="badge badge-warning">脱稿差异</span><span class="ts">' + d.srcStartSec.toFixed(2) + '-' + d.srcEndSec.toFixed(2) + 's</span></div>' +
        '<div>原稿：' + d.scriptText + '<br>实说：' + d.spokenText + '</div><div class="muted">' + d.note + '</div>';
      dropList.appendChild(div);
    });
    DATA.droppedItems.forEach((d) => {
      const div = document.createElement('div');
      div.className = 'item';
      div.innerHTML = '<div class="item-head"><span class="badge">' + d.category + '</span><span class="ts">' + d.srcStartSec.toFixed(2) + '-' + d.srcEndSec.toFixed(2) + 's</span></div>' +
        '<div><s>' + (d.text || '(静音/气口)') + '</s></div><div class="muted">' + d.rationale + '</div>';
      dropList.appendChild(div);
    });
  </script>
</body>
</html>
`;
}

/**
 * Generates the complete Gate 0 audio-first preview bundle in seconds:
 * - `rough-cut/preview/voice-edited.wav`
 * - `rough-cut/preview/voice-edited.mp3`
 * - 2-minute sequential listening chunks `ed_00.mp3`, `ed_01.mp3`, ...
 * - Offline interactive `rough-cut/preview/review.html`
 */
export function buildAudioPreviewPackage(options: {
  sourceAudioOrVideoPath: string;
  plan: RoughCutPlan;
  cutMap: RoughCutMap;
  editedCues: TranscriptCue[];
  projectDir: string;
  auditReport?: RoughCutAuditReport | null;
  chunkSec?: number;
}): AudioPreviewPackageResult {
  const previewDir = path.join(options.projectDir, 'rough-cut', 'preview');
  fs.mkdirSync(previewDir, { recursive: true });

  const wavPath = path.join(previewDir, 'voice-edited.wav');
  const assembled = assembleEditedAudioTrack({
    sourceAudioOrVideoPath: options.sourceAudioOrVideoPath,
    plan: options.plan,
    projectDir: options.projectDir,
    outWavPath: wavPath,
  });

  // Encode single preview MP3 for HTML player
  const fullMp3Path = path.join(previewDir, 'voice-edited.mp3');
  const fullEnc = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-i', wavPath, '-c:a', 'libmp3lame', '-b:a', '192k', fullMp3Path],
    { encoding: 'utf8' },
  );
  if (fullEnc.status !== 0) {
    throw new Error(`导出纯音频预览 MP3 失败：${fullEnc.stderr || `exit ${fullEnc.status}`}`);
  }

  // Clean previous chunk MP3 files and export 2-minute sequential blocks (`ed_00.mp3`, ...)
  for (const existing of fs.readdirSync(previewDir)) {
    if (/^ed_\d{2,}\.mp3$/.test(existing)) {
      fs.rmSync(path.join(previewDir, existing), { force: true });
    }
  }
  const chunkSec = Math.max(15, options.chunkSec ?? 120);
  const chunkCount = Math.max(1, Math.ceil(assembled.durationSec / chunkSec));
  const chunkPaths: string[] = [];
  const chunkFilenames: string[] = [];

  for (let i = 0; i < chunkCount; i += 1) {
    const startSec = i * chunkSec;
    const dur = Math.min(chunkSec, Math.max(0.1, assembled.durationSec - startSec));
    const fname = `ed_${String(i).padStart(2, '0')}.mp3`;
    const outChunk = path.join(previewDir, fname);
    const enc = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-ss',
        startSec.toFixed(3),
        '-t',
        dur.toFixed(3),
        '-i',
        wavPath,
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        outChunk,
      ],
      { encoding: 'utf8' },
    );
    if (enc.status !== 0) {
      throw new Error(`导出音频分块 ${fname} 失败：${enc.stderr || `exit ${enc.status}`}`);
    }
    chunkPaths.push(outChunk);
    chunkFilenames.push(fname);
  }

  const reviewHtmlPath = path.join(previewDir, 'review.html');
  const html = generateRoughCutReviewHtml({
    plan: options.plan,
    cutMap: options.cutMap,
    editedCues: options.editedCues,
    chunkFilenames,
    auditReport: options.auditReport,
  });
  fs.writeFileSync(reviewHtmlPath, html, 'utf8');

  return {
    wavPath,
    fullMp3Path,
    chunkPaths,
    reviewHtmlPath,
    durationSec: assembled.durationSec,
    seamFadeCount: assembled.seamFadeCount,
  };
}
