import type { ImageFormat, LossyFormat, ProcessOutput, Runtime } from './types';

export type CompressEncodeFormat = LossyFormat | 'png';
import { clamp } from './format';
import { detectFormat, extForFormat, replaceExtension } from './format';
import { decodeToCanvas } from './canvas';
import { encodeCanvas } from './encode';
import type { EncodeOutcome } from './encode';

export const COMPRESS_FORMATS = ['original', 'jpeg', 'png', 'webp', 'avif'] as const;
export type CompressFormat = (typeof COMPRESS_FORMATS)[number];

export interface CompressOptions {
  format: CompressFormat;
  /** 1–100，数值越高质量越好 */
  quality: number;
  /** 目标体积（KB），仅对 JPEG / WebP / AVIF 生效 */
  targetKB?: number | null;
  /** oxipng 优化等级 0–6 */
  pngLevel?: number;
}

/** “保持原格式”时决定真正输出的编码格式；无法原样输出的格式（GIF / BMP / HEIC / SVG 等）转为 PNG 以保留透明度。 */
export function resolveCompressFormat(input: ImageFormat, option: CompressFormat): CompressEncodeFormat {
  if (option !== 'original') return option;
  switch (input) {
    case 'jpeg':
    case 'png':
    case 'webp':
    case 'avif':
      return input;
    default:
      return 'png';
  }
}

async function encodeLossyToTarget(
  canvas: HTMLCanvasElement,
  format: LossyFormat,
  quality: number,
  targetBytes: number,
  runtime: Runtime,
): Promise<{ outcome: EncodeOutcome; quality: number; met: boolean }> {
  const first = await encodeCanvas(canvas, format, quality, runtime);
  if (first.blob.size <= targetBytes) return { outcome: first, quality, met: true };

  const lowest = await encodeCanvas(canvas, format, 1, runtime);
  if (lowest.blob.size > targetBytes) return { outcome: lowest, quality: 1, met: false };

  let lo = 1;
  let hi = quality;
  let best = lowest;
  let bestQuality = 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const out = await encodeCanvas(canvas, format, mid, runtime);
    if (out.blob.size <= targetBytes) {
      lo = mid;
      best = out;
      bestQuality = mid;
    } else {
      hi = mid;
    }
  }
  return { outcome: best, quality: bestQuality, met: true };
}

/**
 * 压缩单张图片：支持保持原格式或转成 JPEG / PNG / WebP / AVIF，并可指定目标体积。
 * 若输出格式与原格式相同且结果没有更小，会自动保留原文件。
 */
export async function compressImage(
  blob: Blob,
  name: string,
  options: CompressOptions,
  runtime: Runtime = {},
): Promise<ProcessOutput> {
  const inputFormat = detectFormat({ type: blob.type, name });
  const target = resolveCompressFormat(inputFormat, options.format);
  const canvas = await decodeToCanvas(blob, name);
  const quality = clamp(Math.round(options.quality), 1, 100);
  const pngLevel = options.pngLevel ?? 2;
  const targetBytes = options.targetKB && options.targetKB > 0 ? Math.round(options.targetKB * 1024) : null;

  let outBlob: Blob;
  let usedQuality = quality;
  let targetMet: boolean | null = null;

  if (target === 'png') {
    outBlob = (await encodeCanvas(canvas, 'png', 100, runtime, pngLevel)).blob;
    if (targetBytes) targetMet = outBlob.size <= targetBytes;
  } else if (targetBytes) {
    const res = await encodeLossyToTarget(canvas, target, quality, targetBytes, runtime);
    outBlob = res.outcome.blob;
    usedQuality = res.quality;
    targetMet = res.met;
  } else {
    outBlob = (await encodeCanvas(canvas, target, quality, runtime, pngLevel)).blob;
  }

  let keptOriginal = false;
  if (inputFormat === target && outBlob.size >= blob.size) {
    keptOriginal = true;
    outBlob = blob;
  }
  if (targetBytes) targetMet = outBlob.size <= targetBytes;

  return {
    files: [
      {
        name: replaceExtension(name, extForFormat(target)),
        blob: outBlob,
        width: canvas.width,
        height: canvas.height,
      },
    ],
    inputSize: blob.size,
    keptOriginal,
    meta: { format: target, quality: usedQuality, targetMet, originalFormat: inputFormat },
  };
}
