import type { EncodeFormat, ProcessOutput, Runtime } from './types';
import { clamp, detectFormat, extForFormat, replaceExtension } from './format';
import { decodeToCanvas } from './canvas';
import { encodeCanvas } from './encode';

export type ConvertTarget = EncodeFormat;

export const CONVERT_TARGETS: ConvertTarget[] = ['jpeg', 'png', 'webp', 'avif', 'bmp', 'ico'];

export interface ConvertOptions {
  format: ConvertTarget;
  /** 1–100，仅对有损格式生效 */
  quality: number;
}

/** 格式转换：解码任意受支持输入，再编码为目标格式。 */
export async function convertImage(
  blob: Blob,
  name: string,
  options: ConvertOptions,
  runtime: Runtime = {},
): Promise<ProcessOutput> {
  const from = detectFormat({ type: blob.type, name });
  const canvas = await decodeToCanvas(blob, name);
  const quality = clamp(Math.round(options.quality), 1, 100);
  const { blob: outBlob, width, height } = await encodeCanvas(canvas, options.format, quality, runtime);

  return {
    files: [
      {
        name: replaceExtension(name, extForFormat(options.format)),
        blob: outBlob,
        width,
        height,
      },
    ],
    inputSize: blob.size,
    meta: { from, to: options.format, quality },
  };
}
