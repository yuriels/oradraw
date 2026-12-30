import type { EncodeFormat, LossyFormat, Runtime } from './types';
import { OradrawError, toOradrawError } from './types';
import { FORMAT_INFO, clamp } from './format';
import { canvasToBlob, createCanvas, flattenOnColor, get2d } from './canvas';
import { encodeLossyDirect, runOxipngDirect } from './codecs';
import { encodeBmp, encodeIcoFromPng } from './encode-extra';

export interface EncodeOutcome {
  blob: Blob;
  format: EncodeFormat;
  width: number;
  height: number;
}

async function encodeLossy(
  format: LossyFormat,
  canvas: HTMLCanvasElement,
  quality: number,
  runtime: Runtime,
): Promise<Blob> {
  const source = format === 'jpeg' ? flattenOnColor(canvas, '#ffffff') : canvas;
  const data = get2d(source, true).getImageData(0, 0, source.width, source.height);
  const encoder = runtime.encodeLossy ?? encodeLossyDirect;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await encoder(format, data, clamp(Math.round(quality), 1, 100));
  } catch (err) {
    throw toOradrawError(err, 'ENCODE_FAILED', `${FORMAT_INFO[format].label} 编码失败`);
  }
  return new Blob([bytes], { type: FORMAT_INFO[format].mime });
}

async function encodePng(canvas: HTMLCanvasElement, level: number, runtime: Runtime): Promise<Blob> {
  const raw = await canvasToBlob(canvas, 'image/png');
  if (level <= 0) return raw;
  try {
    const input = await raw.arrayBuffer();
    const optimiser = runtime.runOxipng ?? runOxipngDirect;
    const optimised = await optimiser(input, level);
    if (optimised.byteLength > 0 && optimised.byteLength < input.byteLength) {
      return new Blob([optimised], { type: 'image/png' });
    }
  } catch {
    // 优化失败不影响导出，退回原始 PNG
  }
  return raw;
}

async function encodeIco(canvas: HTMLCanvasElement): Promise<Blob> {
  // ICO 内嵌 PNG 最大 256×256，超出则等比缩小
  const scale = Math.min(1, 256 / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));
  let source = canvas;
  if (w !== canvas.width || h !== canvas.height) {
    source = createCanvas(w, h);
    const ctx = get2d(source);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, w, h);
  }
  const png = new Uint8Array(await (await canvasToBlob(source, 'image/png')).arrayBuffer());
  return new Blob([encodeIcoFromPng(png, w, h)], { type: 'image/x-icon' });
}

/** 把画布编码为指定格式。PNG 会使用 oxipng 进一步无损优化。 */
export async function encodeCanvas(
  canvas: HTMLCanvasElement,
  format: EncodeFormat,
  quality: number,
  runtime: Runtime = {},
  pngLevel = 2,
): Promise<EncodeOutcome> {
  const { width, height } = canvas;
  switch (format) {
    case 'jpeg':
    case 'webp':
    case 'avif': {
      const blob = await encodeLossy(format, canvas, quality, runtime);
      return { blob, format, width, height };
    }
    case 'png': {
      const blob = await encodePng(canvas, pngLevel, runtime);
      return { blob, format, width, height };
    }
    case 'bmp': {
      const flat = flattenOnColor(canvas, '#ffffff');
      const data = get2d(flat, true).getImageData(0, 0, flat.width, flat.height);
      const bytes = encodeBmp(data);
      return { blob: new Blob([bytes], { type: 'image/bmp' }), format, width, height };
    }
    case 'ico': {
      const blob = await encodeIco(canvas);
      return { blob, format, width, height };
    }
    default:
      throw new OradrawError('UNSUPPORTED', '不支持的输出格式');
  }
}
