/// <reference path="./shims.d.ts" />
import { parseGIF, decompressFrames } from 'gifuct-js';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import type { ProcessOutput } from './types';
import { OradrawError, toOradrawError } from './types';
import { clamp, replaceExtension } from './format';
import { cloneCanvas, createCanvas, get2d } from './canvas';

export interface GifFrame {
  canvas: HTMLCanvasElement;
  /** 帧停留毫秒数 */
  delay: number;
}

export interface DecodedGif {
  width: number;
  height: number;
  frames: GifFrame[];
}

/** 用 gifuct-js 解码 GIF 的全部帧并按 disposal 规则合成完整画面。 */
export function decodeGifFrames(buffer: ArrayBuffer): DecodedGif {
  interface RawFrame {
    dims: { width: number; height: number; top: number; left: number };
    patch?: Uint8ClampedArray;
    delay: number;
    disposalType: number;
  }
  let parsed: ReturnType<typeof parseGIF>;
  let frames: RawFrame[];
  try {
    parsed = parseGIF(buffer);
    frames = decompressFrames(parsed, true) as unknown as RawFrame[];
  } catch (err) {
    throw toOradrawError(err, 'DECODE_FAILED', 'GIF 解码失败');
  }
  const width = parsed.lsd.width;
  const height = parsed.lsd.height;
  if (!frames.length) throw new OradrawError('DECODE_FAILED', 'GIF 中没有可用的帧');

  const stage = createCanvas(width, height);
  const ctx = get2d(stage);
  const result: GifFrame[] = [];

  for (const frame of frames) {
    const { top, left, width: fw, height: fh } = frame.dims;
    const dispose = frame.disposalType;
    const previous = dispose === 3 ? ctx.getImageData(0, 0, width, height) : null;

    const patch = frame.patch;
    if (patch && patch.length === fw * fh * 4 && fw > 0 && fh > 0) {
      const patchCanvas = createCanvas(fw, fh);
      get2d(patchCanvas).putImageData(new ImageData(new Uint8ClampedArray(patch), fw, fh), 0, 0);
      ctx.drawImage(patchCanvas, left, top);
    }
    result.push({ canvas: cloneCanvas(stage), delay: Math.max(20, frame.delay || 100) });

    if (dispose === 2) {
      ctx.clearRect(left, top, fw, fh);
    } else if (dispose === 3 && previous) {
      ctx.putImageData(previous, 0, 0);
    }
  }
  return { width, height, frames: result };
}

export interface EncodeGifOptions {
  /** 每帧停留毫秒数；传 0 或省略时使用各帧自身延迟 */
  delay?: number;
  /** 0 = 无限循环，-1 = 不循环 */
  repeat?: number;
  /** 调色板颜色数 2–256 */
  maxColors?: number;
}

/** 用 gifenc 把一组画布编码为 GIF（逐帧中位切分量化）。 */
export function encodeGifFromCanvases(
  canvases: HTMLCanvasElement[],
  delays: number[] | number = 100,
  options: EncodeGifOptions = {},
): Blob {
  if (canvases.length === 0) throw new OradrawError('UNSUPPORTED', '至少需要一帧');
  const width = canvases[0].width;
  const height = canvases[0].height;
  const maxColors = clamp(Math.round(options.maxColors ?? 256), 2, 256);
  const repeat = options.repeat ?? 0;
  const encoder = GIFEncoder();
  canvases.forEach((canvas, frameIndex) => {
    let frame = canvas;
    if (canvas.width !== width || canvas.height !== height) {
      frame = createCanvas(width, height);
      const fctx = get2d(frame);
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(0, 0, width, height);
      fctx.drawImage(canvas, 0, 0, width, height);
    }
    const rgba = get2d(frame, true).getImageData(0, 0, width, height).data;
    const palette = quantize(rgba, maxColors, { format: 'rgb565' });
    const indices = applyPalette(rgba, palette, 'rgb565');
    const delay = typeof delays === 'number' ? delays : delays[frameIndex] ?? 100;
    encoder.writeFrame(indices, width, height, {
      palette,
      delay: Math.max(20, Math.round(options.delay || delay)),
      repeat,
    });
  });
  encoder.finish();
  const output = new Uint8Array(encoder.bytes().length);
  output.set(encoder.bytes());
  return new Blob([output], { type: 'image/gif' });
}

export interface GifCompressOptions {
  /** 目标帧率（fps）；0 表示保留原始帧间隔 */
  fps: number;
  /** 目标宽度（px）；0 表示保持原尺寸 */
  width: number;
  maxColors: number;
}

/** GIF 压缩：按目标帧率抽帧并可选缩小宽度后重新编码。 */
export async function compressGif(
  blob: Blob,
  name: string,
  options: GifCompressOptions,
): Promise<ProcessOutput> {
  const decoded = decodeGifFrames(await blob.arrayBuffer());
  const targetWidth = options.width > 0 ? clamp(Math.round(options.width), 16, 4096) : decoded.width;
  const scale = targetWidth / decoded.width;
  const targetHeight = Math.max(1, Math.round(decoded.height * scale));

  // 累加时间轴，按目标帧率决定保留哪些帧
  let elapsed = 0;
  let nextEmit = 0;
  const kept: HTMLCanvasElement[] = [];
  const delays: number[] = [];
  const fps = options.fps > 0 ? options.fps : 0;
  const baseInterval = fps > 0 ? 1000 / fps : 0;
  for (const frame of decoded.frames) {
    const keep = fps <= 0 || elapsed >= nextEmit - 1;
    if (keep) {
      kept.push(scale === 1 ? frame.canvas : scaleCanvas(frame.canvas, targetWidth, targetHeight));
      delays.push(fps > 0 ? Math.round(baseInterval) : frame.delay);
      if (fps > 0) nextEmit = elapsed + baseInterval;
    } else if (delays.length > 0 && fps > 0) {
      // 被抽掉的帧把时间并入上一保留帧，保持总时长
      delays[delays.length - 1] += frame.delay;
    }
    elapsed += frame.delay;
  }
  if (kept.length === 0) {
    kept.push(scale === 1 ? decoded.frames[0].canvas : scaleCanvas(decoded.frames[0].canvas, targetWidth, targetHeight));
    delays.push(decoded.frames[0].delay);
  }

  const outBlob = encodeGifFromCanvases(kept, delays, { maxColors: options.maxColors, repeat: 0 });
  return {
    files: [{ name: replaceExtension(name, 'min.gif'), blob: outBlob, width: targetWidth, height: targetHeight }],
    inputSize: blob.size,
    meta: { frames: kept.length, sourceFrames: decoded.frames.length, width: targetWidth, height: targetHeight },
  };
}

function scaleCanvas(source: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  const ctx = get2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, source.width, source.height, 0, 0, width, height);
  return canvas;
}

/** 把一组静态画布/图片合成为动画 GIF（每张一帧）。 */
export function imagesToGif(canvases: HTMLCanvasElement[], frameDelayMs: number, options: EncodeGifOptions = {}): Blob {
  return encodeGifFromCanvases(canvases, frameDelayMs, options);
}
