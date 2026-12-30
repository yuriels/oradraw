import pixelmatch from 'pixelmatch';
import { OradrawError } from './types';
import { clamp } from './format';
import { createCanvas, get2d } from './canvas';

export interface DiffOptions {
  /** 匹配阈值 0–1（越小越敏感） */
  threshold?: number;
  /** 是否把抗锯齿像素也算作差异 */
  includeAA?: boolean;
  /** 差异叠加在原图上的透明度 0–1 */
  alpha?: number;
}

export interface DiffResult {
  width: number;
  height: number;
  diffPixels: number;
  totalPixels: number;
  /** 差异像素占比 0–1 */
  ratio: number;
  identical: boolean;
  /** 差异可视化图（原图淡化 + 差异像素高亮） */
  diffCanvas: HTMLCanvasElement;
}

/** 使用 pixelmatch 比较两张同尺寸图片，输出差异数量与可视化差异图。 */
export function diffCanvases(a: HTMLCanvasElement, b: HTMLCanvasElement, options: DiffOptions = {}): DiffResult {
  if (a.width !== b.width || a.height !== b.height) {
    throw new OradrawError(
      'UNSUPPORTED',
      `两张图片尺寸不一致：${a.width}×${a.height} 与 ${b.width}×${b.height}，请先用「调整大小」统一尺寸`,
    );
  }
  const width = a.width;
  const height = a.height;
  const dataA = get2d(a, true).getImageData(0, 0, width, height).data;
  const dataB = get2d(b, true).getImageData(0, 0, width, height).data;
  const output = new Uint8ClampedArray(width * height * 4);
  const diffPixels = pixelmatch(dataA, dataB, output, width, height, {
    threshold: clamp(options.threshold ?? 0.1, 0, 1),
    includeAA: options.includeAA ?? false,
    alpha: clamp(options.alpha ?? 0.28, 0, 1),
    diffColor: [220, 38, 38],
    diffColorAlt: [220, 38, 38],
    aaColor: [240, 222, 69],
  });
  const diffCanvas = createCanvas(width, height);
  const ctx = get2d(diffCanvas);
  ctx.putImageData(new ImageData(output, width, height), 0, 0);
  const totalPixels = width * height;
  return {
    width,
    height,
    diffPixels,
    totalPixels,
    ratio: totalPixels > 0 ? diffPixels / totalPixels : 0,
    identical: diffPixels === 0,
    diffCanvas,
  };
}
