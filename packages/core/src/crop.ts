import { clamp } from './format';
import { createCanvas, get2d } from './canvas';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 把裁剪框规整到图片范围内，输出整数像素。 */
export function normalizeCropRect(rect: CropRect, maxW: number, maxH: number): CropRect {
  const width = clamp(Math.round(rect.width), 1, maxW);
  const height = clamp(Math.round(rect.height), 1, maxH);
  const x = clamp(Math.round(rect.x), 0, Math.max(0, maxW - width));
  const y = clamp(Math.round(rect.y), 0, Math.max(0, maxH - height));
  return { x, y, width, height };
}

/**
 * 在源图上取一个固定宽高比的居中裁剪框。
 * aspect 为空时返回整张图；zoom 为 1 表示占满尽可能大的区域；cx/cy 是裁剪中心在源图中的归一化位置。
 */
export function centeredCropRect(
  srcW: number,
  srcH: number,
  aspect: number | null,
  zoom = 1,
  cx = 0.5,
  cy = 0.5,
): CropRect {
  if (!aspect || !Number.isFinite(aspect) || aspect <= 0) {
    return { x: 0, y: 0, width: srcW, height: srcH };
  }
  const z = clamp(zoom, 0.05, 1);
  let width = srcW;
  let height = width / aspect;
  if (height > srcH) {
    height = srcH;
    width = height * aspect;
  }
  width = Math.max(1, Math.min(srcW, Math.round(width * z)));
  height = Math.max(1, Math.min(srcH, Math.round(height * z)));
  const x = Math.round(clamp(cx * srcW - width / 2, 0, Math.max(0, srcW - width)));
  const y = Math.round(clamp(cy * srcH - height / 2, 0, Math.max(0, srcH - height)));
  return { x, y, width, height };
}

/** 把裁剪框在源图中移动 dx/dy 像素，并限制在图片范围内。 */
export function moveCropRect(rect: CropRect, dx: number, dy: number, srcW: number, srcH: number): CropRect {
  const x = Math.round(clamp(rect.x + dx, 0, Math.max(0, srcW - rect.width)));
  const y = Math.round(clamp(rect.y + dy, 0, Math.max(0, srcH - rect.height)));
  return { x, y, width: rect.width, height: rect.height };
}

export function cropCanvas(source: HTMLCanvasElement, rect: CropRect): HTMLCanvasElement {
  const r = normalizeCropRect(rect, source.width, source.height);
  const out = createCanvas(r.width, r.height);
  get2d(out).drawImage(source, r.x, r.y, r.width, r.height, 0, 0, r.width, r.height);
  return out;
}
