import type { EncodeFormat, ProcessOutput, Runtime } from './types';
import { OradrawError } from './types';
import { clamp, detectFormat, extForFormat, replaceExtension } from './format';
import { MAX_SIDE, decodeToCanvas } from './canvas';
import { encodeCanvas } from './encode';

export const RESIZE_FILTERS = ['lanczos3', 'lanczos2', 'mks2013', 'hamming', 'box'] as const;
export type ResizeFilter = (typeof RESIZE_FILTERS)[number];
export type ResizeFormat = 'original' | 'jpeg' | 'png' | 'webp' | 'avif';

export interface ResizeOptions {
  mode: 'pixel' | 'percent';
  width?: number | null;
  height?: number | null;
  percent?: number | null;
  lockAspect: boolean;
  format: ResizeFormat;
  quality: number;
  filter?: ResizeFilter;
  sharpen?: boolean;
}

export type ResizeTargetInput = Pick<ResizeOptions, 'mode' | 'width' | 'height' | 'percent' | 'lockAspect'>;

/** 计算目标尺寸（纯函数）。 */
export function computeResizeTarget(srcW: number, srcH: number, options: ResizeTargetInput): { width: number; height: number } {
  let width = srcW;
  let height = srcH;

  if (options.mode === 'percent') {
    const pct = Number.isFinite(options.percent) && (options.percent as number) > 0 ? (options.percent as number) : 100;
    width = Math.round((srcW * pct) / 100);
    height = Math.round((srcH * pct) / 100);
  } else {
    const hasW = Number.isFinite(options.width) && (options.width as number) > 0;
    const hasH = Number.isFinite(options.height) && (options.height as number) > 0;
    if (options.lockAspect) {
      if (hasW) {
        width = Math.round(options.width as number);
        height = Math.round((width * srcH) / srcW);
      } else if (hasH) {
        height = Math.round(options.height as number);
        width = Math.round((height * srcW) / srcH);
      }
    } else {
      if (hasW) width = Math.round(options.width as number);
      if (hasH) height = Math.round(options.height as number);
    }
  }

  width = Math.max(1, width);
  height = Math.max(1, height);
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new OradrawError('TOO_LARGE', `目标尺寸超过 ${MAX_SIDE}px 上限（${width}×${height}）`);
  }
  return { width, height };
}

type PicaFactory = typeof import('pica')['default'];
let picaFactory: PicaFactory | null = null;
let picaInstance: ReturnType<PicaFactory> | null = null;

async function getPica(): Promise<ReturnType<PicaFactory>> {
  if (!picaInstance) {
    if (!picaFactory) {
      const mod = await import('pica');
      picaFactory = mod.default;
    }
    picaInstance = picaFactory({ features: ['ww', 'wasm', 'js'] });
    // pica v10 的能力探测（canvas / worker / wasm）在 init() 后才可用
    await picaInstance.init();
  }
  return picaInstance;
}

function resolveResizeFormat(inputFormat: ReturnType<typeof detectFormat>, option: ResizeFormat): EncodeFormat {
  if (option !== 'original') return option;
  if (inputFormat === 'jpeg' || inputFormat === 'png' || inputFormat === 'webp' || inputFormat === 'avif') return inputFormat;
  return 'png';
}

/** 使用 pica 进行高质量重采样缩放。 */
export async function resizeImage(
  blob: Blob,
  name: string,
  options: ResizeOptions,
  runtime: Runtime = {},
): Promise<ProcessOutput> {
  const inputFormat = detectFormat({ type: blob.type, name });
  const canvas = await decodeToCanvas(blob, name);
  const { width, height } = computeResizeTarget(canvas.width, canvas.height, options);

  let resized: HTMLCanvasElement;
  if (width === canvas.width && height === canvas.height) {
    resized = canvas;
  } else {
    const p = await getPica();
    const target = p.createCanvas(width, height) as HTMLCanvasElement;
    await p.resize(canvas, target, {
      filter: options.filter ?? 'lanczos3',
      unsharpAmount: options.sharpen ? 80 : 0,
      unsharpRadius: 0.6,
      unsharpThreshold: 2,
    });
    resized = target;
  }

  const format = resolveResizeFormat(inputFormat, options.format);
  const quality = clamp(Math.round(options.quality), 1, 100);
  const { blob: outBlob } = await encodeCanvas(resized, format, quality, runtime);

  return {
    files: [
      {
        name: replaceExtension(name, extForFormat(format)),
        blob: outBlob,
        width,
        height,
      },
    ],
    inputSize: blob.size,
    meta: { format, width, height, srcWidth: canvas.width, srcHeight: canvas.height },
  };
}

/** 使用 pica 提供的高质量重采样把画布缩放到指定尺寸（供超分简易版等复用）。 */
export async function resampleCanvas(
  source: HTMLCanvasElement,
  width: number,
  height: number,
  options: { filter?: ResizeFilter; unsharpAmount?: number; unsharpRadius?: number; unsharpThreshold?: number } = {},
): Promise<HTMLCanvasElement> {
  if (width === source.width && height === source.height) return source;
  const p = await getPica();
  const target = p.createCanvas(width, height) as HTMLCanvasElement;
  await p.resize(source, target, {
    filter: options.filter ?? 'lanczos3',
    unsharpAmount: options.unsharpAmount ?? 0,
    unsharpRadius: options.unsharpRadius ?? 0.6,
    unsharpThreshold: options.unsharpThreshold ?? 2,
  });
  return target;
}

/** 仅计算缩放后的目标尺寸，供界面做“压缩预估”展示。 */
export function describeResize(srcW: number, srcH: number, options: ResizeTargetInput): string {
  const { width, height } = computeResizeTarget(srcW, srcH, options);
  return `${srcW}×${srcH} → ${width}×${height}`;
}
