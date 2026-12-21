/**
 * Clean-room MIT media health & speaker face-zone probing utilities:
 * 1. VFR (r_frame_rate vs avg_frame_rate) detection
 * 2. Periodic duplicate-frame signature detection (catches 25->30fps stutter baked into source)
 * 3. Multi-sample native macOS Vision face detection -> speakerFocus + union faceSafeZone
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import type { FaceSafeZone } from '@studio/schema';

export interface FrameRateHealth {
  rFps: number;
  avgFps: number;
  isVfr: boolean;
  nearestStdFps: number;
  warning?: string;
}

export interface DuplicateFrameSignature {
  found: boolean;
  period: number | null;
  impliedRealFps: number | null;
  hitRatio: number;
}

export interface VideoHealthReport {
  frameRate: FrameRateHealth;
  duplicateFrames: {
    detected: boolean;
    windowsChecked: number;
    windowsHit: number;
    period: number | null;
    impliedRealFps: number | null;
    warning?: string;
  };
}

export interface NormalizedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FaceProbeResult {
  speakerFocus: { x: number; y: number };
  faceSafeZone: FaceSafeZone;
  sampleBoxes: Array<NormalizedBox & { atSec: number }>;
  detector: 'macos-vision';
}

const STANDARD_FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];

export function parseRationalFps(raw?: string | null): number {
  if (!raw || typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (trimmed.includes('/')) {
    const [numStr, denStr] = trimmed.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
      return num / den;
    }
    return 0;
  }
  const val = Number(trimmed);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export function nearestStandardFps(fps: number): number {
  if (!Number.isFinite(fps) || fps <= 0) return 30;
  let best = STANDARD_FPS[0]!;
  let bestDist = Math.abs(fps - best);
  for (const cand of STANDARD_FPS) {
    const d = Math.abs(fps - cand);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

/**
 * Checks whether r_frame_rate diverges from avg_frame_rate by > 0.5% (VFR / dropped frames).
 */
export function analyzeFrameRateHealth(
  rFrameRateRaw?: string | null,
  avgFrameRateRaw?: string | null,
): FrameRateHealth {
  const rFps = parseRationalFps(rFrameRateRaw);
  const avgFps = parseRationalFps(avgFrameRateRaw);
  const refFps = avgFps > 0 ? avgFps : rFps > 0 ? rFps : 30;
  const nearest = nearestStandardFps(refFps);

  const isVfr =
    rFps > 0 && avgFps > 0 && Math.abs(rFps - avgFps) / Math.max(rFps, avgFps) > 0.005;

  const warning = isVfr
    ? `⚠️ 检测到变帧率 (VFR / 丢帧)：r_frame_rate=${rFps.toFixed(3)} ≠ avg_frame_rate=${avgFps.toFixed(3)}。建议先转为恒定帧率 CFR（ffmpeg -i <in> -fps_mode cfr -r ${nearest} -c:v libx264 -crf 18 -c:a copy <out>）以防口型漂移。`
    : undefined;

  return {
    rFps: Number(rFps.toFixed(3)),
    avgFps: Number(avgFps.toFixed(3)),
    isVfr,
    nearestStdFps: nearest,
    warning,
  };
}

/**
 * Pure detector for periodic near-zero consecutive frame diffs (e.g., 25fps repeated into 30fps = period 6).
 */
export function detectDuplicateFrameSignature(
  diffs: number[],
  reportedFps: number,
): DuplicateFrameSignature {
  if (diffs.length < 18) {
    return { found: false, period: null, impliedRealFps: null, hitRatio: 0 };
  }

  const sorted = [...diffs].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length * 0.5)]!;
  // If the entire window is completely static, this is a frozen clip rather than dup-frame cadence
  if (median < 0.6) {
    return { found: false, period: null, impliedRealFps: null, hitRatio: 0 };
  }

  const zeroThr = Math.max(0.25, median * 0.14);
  const isNearZero = diffs.map((d) => d <= zeroThr);
  const totalZeros = isNearZero.filter(Boolean).length;
  // Require at least 3 near-zero frames and ensure not everything is zero
  if (totalZeros < 3 || totalZeros > diffs.length * 0.6) {
    return { found: false, period: null, impliedRealFps: null, hitRatio: 0 };
  }

  let bestPeriod: number | null = null;
  let bestScore = 0;

  for (let period = 2; period <= 15; period += 1) {
    for (let phase = 0; phase < period; phase += 1) {
      let slotCount = 0;
      let slotHits = 0;
      let offCount = 0;
      let offHits = 0;
      for (let i = 0; i < diffs.length; i += 1) {
        if (i % period === phase) {
          slotCount += 1;
          if (isNearZero[i]) slotHits += 1;
        } else {
          offCount += 1;
          if (isNearZero[i]) offHits += 1;
        }
      }
      if (slotCount < 3) continue;
      const slotRate = slotHits / slotCount;
      const offRate = offCount > 0 ? offHits / offCount : 0;
      // Strong periodic drop: >=70% of periodic slots drop near zero while off-slots stay active
      if (slotRate >= 0.7 && offRate <= 0.18 && slotRate - offRate > bestScore) {
        bestScore = slotRate - offRate;
        bestPeriod = period;
      }
    }
  }

  if (bestPeriod === null) {
    return { found: false, period: null, impliedRealFps: null, hitRatio: 0 };
  }

  const impliedRealFps = Number(((reportedFps * (bestPeriod - 1)) / bestPeriod).toFixed(2));
  return {
    found: true,
    period: bestPeriod,
    impliedRealFps,
    hitRatio: Number(bestScore.toFixed(3)),
  };
}

function sampleGrayFrameDiffs(videoPath: string, startSec: number, frameCount = 48): number[] | null {
  const w = 160;
  const h = 90;
  try {
    const raw = execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-ss',
        startSec.toFixed(2),
        '-i',
        videoPath,
        '-frames:v',
        String(frameCount),
        '-vf',
        `scale=${w}:${h},format=gray`,
        '-fps_mode',
        'passthrough',
        '-f',
        'rawvideo',
        '-',
      ],
      { maxBuffer: 32 * 1024 * 1024 },
    );
    const frameSize = w * h;
    const count = Math.floor(raw.length / frameSize);
    if (count < 16) return null;
    const diffs: number[] = [];
    for (let f = 0; f < count - 1; f += 1) {
      const offA = f * frameSize;
      const offB = (f + 1) * frameSize;
      let sum = 0;
      for (let i = 0; i < frameSize; i += 1) {
        sum += Math.abs(raw[offB + i]! - raw[offA + i]!);
      }
      diffs.push(sum / frameSize);
    }
    return diffs;
  } catch {
    return null;
  }
}

/**
 * Probes an A-roll video for both VFR instability and baked-in duplicate-frame cadence.
 */
export function probeVideoHealth(options: {
  videoPath: string;
  rFrameRate?: string | null;
  avgFrameRate?: string | null;
  durationSec: number;
}): VideoHealthReport {
  const frameRate = analyzeFrameRateHealth(options.rFrameRate, options.avgFrameRate);
  const reportedFps = frameRate.rFps > 0 ? frameRate.rFps : 30;
  const dur = options.durationSec;

  const candidates =
    dur >= 6
      ? [1.5, dur * 0.5, Math.max(2.0, dur - 3.5)]
      : dur >= 3.2
        ? [0.5]
        : [];

  let windowsChecked = 0;
  const hits: DuplicateFrameSignature[] = [];

  for (const t of candidates) {
    if (t < 0 || t >= dur - 1.5) continue;
    const diffs = sampleGrayFrameDiffs(options.videoPath, t, 48);
    if (!diffs) continue;
    windowsChecked += 1;
    const sig = detectDuplicateFrameSignature(diffs, reportedFps);
    if (sig.found) hits.push(sig);
  }

  const requiredHits = windowsChecked >= 2 ? 2 : 1;
  const detected = windowsChecked > 0 && hits.length >= requiredHits;
  const firstHit = hits[0] ?? null;

  const warning = detected && firstHit
    ? `⚠️ 检测到源片含周期性重复帧（周期 ${firstHit.period}，${hits.length}/${windowsChecked} 窗命中，推算真实帧率约 ${firstHit.impliedRealFps}fps，容器标注 ${reportedFps}fps）。建议以真实帧率重新导出或用 ffmpeg -vf mpdecimate 还原，避免成片人像规律性卡顿。`
    : undefined;

  return {
    frameRate,
    duplicateFrames: {
      detected,
      windowsChecked,
      windowsHit: hits.length,
      period: detected && firstHit ? firstHit.period : null,
      impliedRealFps: detected && firstHit ? firstHit.impliedRealFps : null,
      warning,
    },
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function medianOf(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Pure computation: aggregates normalized face bounding boxes [0..1] into
 * a stable median `speakerFocus` and an expanded union `faceSafeZone`.
 */
export function computeFaceFocusAndSafeZone(
  boxes: NormalizedBox[],
  totalSamples: number,
): { speakerFocus: { x: number; y: number }; faceSafeZone: FaceSafeZone } | null {
  if (boxes.length === 0) return null;

  const centersX = boxes.map((b) => clamp01(b.x + b.w * 0.5));
  // Eye/upper-face anchor lies ~42% down from top of face bbox
  const centersY = boxes.map((b) => clamp01(b.y + b.h * 0.42));

  const speakerFocus = {
    x: Number(medianOf(centersX).toFixed(3)),
    y: Number(medianOf(centersY).toFixed(3)),
  };

  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const b of boxes) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }

  const unionW = Math.max(0.02, maxX - minX);
  const unionH = Math.max(0.02, maxY - minY);
  // Expand head clearance: +55% upward for hair, ±20% horizontal, +2% outer margin
  const padX = unionW * 0.2 + 0.02;
  const padUp = unionH * 0.55 + 0.02;
  const padDown = unionH * 0.15 + 0.02;

  const sx0 = clamp01(minX - padX);
  const sy0 = clamp01(minY - padUp);
  const sx1 = clamp01(maxX + padX);
  const sy1 = clamp01(maxY + padDown);

  const safeCount = Math.max(boxes.length, totalSamples);
  const faceSafeZone: FaceSafeZone = {
    x: Number(sx0.toFixed(3)),
    y: Number(sy0.toFixed(3)),
    w: Number(Math.max(0, sx1 - sx0).toFixed(3)),
    h: Number(Math.max(0, sy1 - sy0).toFixed(3)),
    detectRate: Number((boxes.length / safeCount).toFixed(3)),
    sampleCount: safeCount,
  };

  return { speakerFocus, faceSafeZone };
}

const MACOS_VISION_SWIFT_SCRIPT = `
import Foundation
import Vision
import ImageIO

let paths = Array(CommandLine.arguments.dropFirst())
var output: [[String: Any]] = []

for imgPath in paths {
  let url = URL(fileURLWithPath: imgPath)
  guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
        let cgImage = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
    continue
  }
  let req = VNDetectFaceRectanglesRequest()
  let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
  do {
    try handler.perform([req])
    if let faces = req.results, !faces.isEmpty {
      let best = faces.max(by: { ($0.boundingBox.width * $0.boundingBox.height) < ($1.boundingBox.width * $1.boundingBox.height) })!
      let bb = best.boundingBox
      let topY = 1.0 - (bb.origin.y + bb.size.height)
      output.append([
        "path": imgPath,
        "x": Double(bb.origin.x),
        "y": Double(topY),
        "w": Double(bb.size.width),
        "h": Double(bb.size.height),
        "confidence": Double(best.confidence)
      ])
    }
  } catch {
    continue
  }
}

if let data = try? JSONSerialization.data(withJSONObject: output, options: []),
   let str = String(data: data, encoding: .utf8) {
  print(str)
}
`;

/**
 * Samples evenly spaced frames from A-roll video and uses macOS built-in Vision
 * framework (zero external downloads, 100% OS-native) to detect speaker face position
 * and compute union safe zone. Gracefully returns null if unsupported or no face found.
 */
export function probeSpeakerFaceZone(options: {
  videoPath: string;
  durationSec: number;
  sampleCount?: number;
}): FaceProbeResult | null {
  if (process.platform !== 'darwin') return null;
  if (!fs.existsSync(options.videoPath)) return null;

  const sampleCount = Math.max(1, Math.min(10, options.sampleCount ?? 6));
  const dur = Math.max(0.2, options.durationSec);
  const times: number[] = [];
  for (let i = 0; i < sampleCount; i += 1) {
    const frac = sampleCount === 1 ? 0.25 : (i + 0.5) / sampleCount;
    times.push(Number(Math.min(Math.max(0.1, dur * frac), Math.max(0.1, dur - 0.15)).toFixed(2)));
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-face-probe-'));
  try {
    const frameFiles: Array<{ file: string; atSec: number }> = [];
    for (let i = 0; i < times.length; i += 1) {
      const atSec = times[i]!;
      const outJpg = path.join(tmpDir, `f_${i}.jpg`);
      const res = spawnSync(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-ss',
          String(atSec),
          '-i',
          options.videoPath,
          '-frames:v',
          '1',
          '-vf',
          'scale=640:-1',
          '-q:v',
          '4',
          outJpg,
        ],
        { stdio: 'pipe' },
      );
      if (res.status === 0 && fs.existsSync(outJpg)) {
        frameFiles.push({ file: outJpg, atSec });
      }
    }

    if (frameFiles.length === 0) return null;

    const swiftFile = path.join(tmpDir, 'detect_faces.swift');
    fs.writeFileSync(swiftFile, MACOS_VISION_SWIFT_SCRIPT, 'utf8');

    const run = spawnSync('swift', [swiftFile, ...frameFiles.map((f) => f.file)], {
      encoding: 'utf8',
      timeout: 25000,
    });
    if (run.status !== 0 || !run.stdout.trim()) return null;

    const raw = JSON.parse(run.stdout.trim()) as Array<{
      path: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }>;
    if (!Array.isArray(raw) || raw.length === 0) return null;

    const secByFile = new Map(frameFiles.map((f) => [f.file, f.atSec]));
    const sampleBoxes = raw
      .filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y) && r.w > 0 && r.h > 0)
      .map((r) => ({
        atSec: secByFile.get(r.path) ?? 0,
        x: clamp01(r.x),
        y: clamp01(r.y),
        w: clamp01(r.w),
        h: clamp01(r.h),
      }));

    const computed = computeFaceFocusAndSafeZone(sampleBoxes, frameFiles.length);
    if (!computed) return null;

    return {
      speakerFocus: computed.speakerFocus,
      faceSafeZone: computed.faceSafeZone,
      sampleBoxes,
      detector: 'macos-vision',
    };
  } catch {
    return null;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
