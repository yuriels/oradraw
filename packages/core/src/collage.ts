import { OradrawError } from './types';
import { clamp } from './format';
import { MAX_SIDE, createCanvas, get2d } from './canvas';
import { roundedRectPath } from './grid';

export type CollageAspect = '1:1' | '4:3' | '3:4' | '16:9' | '9:16';
export const COLLAGE_ASPECTS: CollageAspect[] = ['1:1', '4:3', '3:4', '16:9', '9:16'];

export function aspectValue(aspect: CollageAspect): number {
  const [w, h] = aspect.split(':').map(Number);
  return w / h;
}

export interface CollageOptions {
  cols: number;
  /** 目标输出宽度（px） */
  width: number;
  gap: number;
  padding: number;
  background: string;
  aspect: CollageAspect;
  fit: 'cover' | 'contain';
  radius: number;
}

export interface CollageCell {
  index: number;
  row: number;
  col: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollageLayout {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  cells: CollageCell[];
}

/** 纯几何计算：按列数排布 n 张图片，每格固定宽高比。 */
export function computeCollageLayout(count: number, options: CollageOptions): CollageLayout {
  const cols = clamp(Math.round(options.cols), 1, 8);
  const n = Math.max(1, count);
  const rows = Math.ceil(n / cols);
  const gap = Math.max(0, Math.round(options.gap));
  const padding = Math.max(0, Math.round(options.padding));
  const targetWidth = clamp(Math.round(options.width), 64, 4096);
  const innerW = targetWidth - padding * 2 - gap * (cols - 1);
  const cellW = Math.max(1, Math.floor(innerW / cols));
  const cellH = Math.max(1, Math.round(cellW * aspectValue(options.aspect)));
  const width = padding * 2 + cellW * cols + gap * (cols - 1);
  const height = padding * 2 + cellH * rows + gap * (rows - 1);
  if (height > MAX_SIDE || width > MAX_SIDE) {
    throw new OradrawError('TOO_LARGE', `拼图画布超过 ${MAX_SIDE}px 上限，请减少图片、行数或输出宽度`);
  }
  const cells: CollageCell[] = [];
  for (let i = 0; i < n; i += 1) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    cells.push({
      index: i,
      row,
      col,
      x: padding + col * (cellW + gap),
      y: padding + row * (cellH + gap),
      width: cellW,
      height: cellH,
    });
  }
  return { width, height, cols, rows, cellW, cellH, cells };
}

function drawCollageCell(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  cell: CollageCell,
  options: CollageOptions,
): void {
  ctx.save();
  if (options.radius > 0) ctx.clip(roundedRectPath(cell.x, cell.y, cell.width, cell.height, options.radius));
  else {
    ctx.beginPath();
    ctx.rect(cell.x, cell.y, cell.width, cell.height);
    ctx.clip();
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const iw = source.width;
  const ih = source.height;
  if (options.fit === 'cover') {
    const scale = Math.max(cell.width / iw, cell.height / ih);
    const sw = cell.width / scale;
    const sh = cell.height / scale;
    ctx.drawImage(source, (iw - sw) / 2, (ih - sh) / 2, sw, sh, cell.x, cell.y, cell.width, cell.height);
  } else {
    const scale = Math.min(cell.width / iw, cell.height / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(source, cell.x + (cell.width - dw) / 2, cell.y + (cell.height - dh) / 2, dw, dh);
  }
  ctx.restore();
}

/** 网格拼图：把多张图片排进固定宽高比的格子中，输出一张画布。 */
export function composeCollage(sources: HTMLCanvasElement[], options: CollageOptions): HTMLCanvasElement {
  if (sources.length === 0) throw new OradrawError('UNSUPPORTED', '至少需要一张图片');
  const layout = computeCollageLayout(sources.length, options);
  const canvas = createCanvas(layout.width, layout.height);
  const ctx = get2d(canvas);
  ctx.fillStyle = options.background || '#ffffff';
  ctx.fillRect(0, 0, layout.width, layout.height);
  layout.cells.forEach((cell, index) => {
    const source = sources[index];
    if (source) drawCollageCell(ctx, source, cell, options);
  });
  return canvas;
}

export interface LongImageOptions {
  /** 每张图片的统一宽度（px） */
  width: number;
  gap: number;
  padding: number;
  background: string;
}

export interface LongImageItem {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LongImageLayout {
  width: number;
  height: number;
  /** 为适应高度上限而缩小的比例（1 表示未缩小） */
  scale: number;
  items: LongImageItem[];
}

/** 纯几何计算：纵向长图布局；超过 16384px 高度上限时整体等比缩小。 */
export function computeLongImageLayout(
  dims: { width: number; height: number }[],
  options: LongImageOptions,
): LongImageLayout {
  if (dims.length === 0) throw new OradrawError('UNSUPPORTED', '至少需要一张图片');
  const targetW = clamp(Math.round(options.width), 64, 4096);
  const gap = Math.max(0, Math.round(options.gap));
  const padding = Math.max(0, Math.round(options.padding));
  const rawHeights = dims.map((d) => Math.max(1, Math.round((targetW * d.height) / Math.max(1, d.width))));
  const rawTotal = padding * 2 + rawHeights.reduce((sum, h) => sum + h, 0) + gap * (dims.length - 1);
  const scale = rawTotal > MAX_SIDE ? MAX_SIDE / rawTotal : 1;

  const imgW = Math.max(1, Math.floor(targetW * scale));
  const padS = Math.floor(padding * scale);
  const gapS = Math.floor(gap * scale);
  const width = Math.min(MAX_SIDE, imgW + padS * 2);
  let y = padS;
  const items: LongImageItem[] = rawHeights.map((h) => {
    const item: LongImageItem = { x: padS, y: Math.round(y), width: imgW, height: Math.max(1, Math.floor(h * scale)) };
    y += item.height + gapS;
    return item;
  });
  const height = Math.max(1, Math.min(MAX_SIDE, Math.round(y - gapS + padS)));
  return { width, height, scale, items };
}

/** 纵向长图拼接：把多张图片统一到同一宽度后依次向下排列。 */
export function composeLongImage(sources: HTMLCanvasElement[], options: LongImageOptions): HTMLCanvasElement {
  const layout = computeLongImageLayout(
    sources.map((s) => ({ width: s.width, height: s.height })),
    options,
  );
  const canvas = createCanvas(layout.width, layout.height);
  const ctx = get2d(canvas);
  ctx.fillStyle = options.background || '#ffffff';
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  layout.items.forEach((item, index) => {
    const src = sources[index];
    if (src) ctx.drawImage(src, 0, 0, src.width, src.height, item.x, item.y, item.width, item.height);
  });
  return canvas;
}
