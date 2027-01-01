/**
 * Streamed temp-file FFmpeg PCM decoders (`f32le`) without `execFileSync` `maxBuffer` limits.
 * Prevents `ENOBUFS` crashes on >16–22 minute talking-head recordings while halving peak RAM
 * compared to buffering an interleaved stdout `Buffer` plus de-interleaved `Float32Array`s.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const READ_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB (multiple of 8 bytes = stereo f32 frame)

function makeTempPcmPath(prefix: string): string {
  return path.join(
    os.tmpdir(),
    `studio-${prefix}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.f32`,
  );
}

function runFfmpegToTempPcm(ffmpegArgsWithoutOutput: string[], tmpPath: string): void {
  const res = spawnSync('ffmpeg', [...ffmpegArgsWithoutOutput, '-y', tmpPath], {
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  });
  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    throw new Error(
      `ffmpeg PCM 解码失败 (exit ${res.status}): ${(res.stderr || '').trim() || 'unknown error'}`,
    );
  }
}

/**
 * Decodes mono `f32le` PCM via FFmpeg into a `Float32Array` with no `maxBuffer` cap.
 * `ffmpegArgsWithoutOutput` must end with `-f f32le` (no trailing `-` / output path).
 */
export function decodeFfmpegMonoFloat32(ffmpegArgsWithoutOutput: string[]): Float32Array {
  const tmpPath = makeTempPcmPath('pcm-mono');
  try {
    runFfmpegToTempPcm(ffmpegArgsWithoutOutput, tmpPath);
    const totalBytes = fs.statSync(tmpPath).size;
    const totalSamples = Math.floor(totalBytes / 4);
    const out = new Float32Array(totalSamples);
    if (totalSamples === 0) return out;

    const fd = fs.openSync(tmpPath, 'r');
    try {
      const chunk = Buffer.allocUnsafe(READ_CHUNK_BYTES);
      let carryLen = 0;
      let sampleOffset = 0;
      while (sampleOffset < totalSamples) {
        const bytesRead = fs.readSync(fd, chunk, carryLen, chunk.length - carryLen, null);
        if (bytesRead <= 0) break;
        const avail = carryLen + bytesRead;
        const completeBytes = avail - (avail % 4);
        const count = Math.min(completeBytes / 4, totalSamples - sampleOffset);
        for (let i = 0; i < count; i += 1) {
          out[sampleOffset + i] = chunk.readFloatLE(i * 4);
        }
        sampleOffset += count;
        carryLen = avail - completeBytes;
        if (carryLen > 0) {
          chunk.copy(chunk, 0, completeBytes, avail);
        }
      }
    } finally {
      fs.closeSync(fd);
    }
    return out;
  } finally {
    if (fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
    }
  }
}

/**
 * Decodes stereo interleaved `f32le` PCM via FFmpeg directly into separate L/R `Float32Array`s
 * in 4 MiB chunks (no `maxBuffer` cap and avoids holding the full interleaved `Buffer` in RAM).
 * `ffmpegArgsWithoutOutput` must end with `-f f32le` (no trailing `-` / output path).
 */
export function decodeFfmpegStereoFloat32(ffmpegArgsWithoutOutput: string[]): {
  left: Float32Array;
  right: Float32Array;
} {
  const tmpPath = makeTempPcmPath('pcm-stereo');
  try {
    runFfmpegToTempPcm(ffmpegArgsWithoutOutput, tmpPath);
    const totalBytes = fs.statSync(tmpPath).size;
    const totalFrames = Math.floor(totalBytes / 8);
    const left = new Float32Array(totalFrames);
    const right = new Float32Array(totalFrames);
    if (totalFrames === 0) return { left, right };

    const fd = fs.openSync(tmpPath, 'r');
    try {
      const chunk = Buffer.allocUnsafe(READ_CHUNK_BYTES);
      let carryLen = 0;
      let frameOffset = 0;
      while (frameOffset < totalFrames) {
        const bytesRead = fs.readSync(fd, chunk, carryLen, chunk.length - carryLen, null);
        if (bytesRead <= 0) break;
        const avail = carryLen + bytesRead;
        const completeBytes = avail - (avail % 8);
        const count = Math.min(completeBytes / 8, totalFrames - frameOffset);
        for (let i = 0; i < count; i += 1) {
          const bytePos = i * 8;
          left[frameOffset + i] = chunk.readFloatLE(bytePos);
          right[frameOffset + i] = chunk.readFloatLE(bytePos + 4);
        }
        frameOffset += count;
        carryLen = avail - completeBytes;
        if (carryLen > 0) {
          chunk.copy(chunk, 0, completeBytes, avail);
        }
      }
    } finally {
      fs.closeSync(fd);
    }
    return { left, right };
  } finally {
    if (fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
    }
  }
}
