import type { OutputFile, ProcessOutput } from './types';
import { baseNameOf, clamp } from './format';
import { canvasToBlob, createCanvas, get2d } from './canvas';
import { normalizeCropRect } from './crop';
import type { CropRect } from './crop';

export type GridNumbering = 'none' | 'corner' | 'center';

export interface GridOptions {
  rows: number;
  cols: number;
  /** 每格四周留白（像素） */
  gap: number;
  /** 照片区域圆角（像素） */
  radius: number;
  /** 留白与圆角处的背景色，'transparent' 表示透明 */
  background: string;
  numbering: GridNumbering;
  numberColor: string;
  /** 在源图上的取景区域（源图像素坐标） */
  crop: CropRect;
}

export interface GridTile {
  row: number;
  col: number;
  index: number;
  /** 相对于 crop 左上角的偏移 */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GridLayout {
  rows: number;
  cols: number;
  tileW: number;
  tileH: number;
  offsetX: number;
  offsetY: number;
  totalW: number;
  totalH: number;
  tiles: GridTile[];
}

/** 纯几何计算：把 width×height 的区域均分为 rows×cols 个格子（多余像素居中舍弃）。 */
export function computeGridLayout(width: number, height: number, rows: number, cols: number): GridLayout {
  const r = clamp(Math.round(rows), 1, 12);
  const c = clamp(Math.round(cols), 1, 12);
  const tileW = Math.max(1, Math.floor(width / c));
  const tileH = Math.max(1, Math.floor(height / r));
  const totalW = tileW * c;
  const totalH = tileH * r;
  const offsetX = Math.floor((width - totalW) / 2);
  const offsetY = Math.floor((height - totalH) / 2);
  const tiles: GridTile[] = [];
  for (let row = 0; row < r; row += 1) {
    for (let col = 0; col < c; col += 1) {
      tiles.push({
        row,
        col,
        index: row * c + col + 1,
        x: offsetX + col * tileW,
        y: offsetY + row * tileH,
        width: tileW,
        height: tileH,
      });
    }
  }
  return { rows: r, cols: c, tileW, tileH, offsetX, offsetY, totalW, totalH, tiles };
}

/** 计算局部坐标系里的圆角矩形路径（用于 clip）。 */
export function roundedRectPath(x: number, y: number, w: number, h: number, radius: number): Path2D {
  const path = new Path2D();
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.arcTo(x + w, y, x + w, y + r, r);
  path.lineTo(x + w, y + h - r);
  path.arcTo(x + w, y + h, x + w - r, y + h, r);
  path.lineTo(x + r, y + h);
  path.arcTo(x, y + h, x, y + h - r, r);
  path.lineTo(x, y + r);
  path.arcTo(x, y, x + r, y, r);
  path.closePath();
  return path;
}

export interface GridLayoutClamped extends GridLayout {
  pad: number;
}

/** 在布局基础上计算受限制后的留白像素（不能超过格子的一半）。 */
export function resolveGridLayout(cropWidth: number, cropHeight: number, options: Pick<GridOptions, 'rows' | 'cols' | 'gap'>): GridLayoutClamped {
  const layout = computeGridLayout(cropWidth, cropHeight, options.rows, options.cols);
  const maxPad = Math.max(0, Math.floor((Math.min(layout.tileW, layout.tileH) - 1) / 2));
  const pad = clamp(Math.round(options.gap), 0, maxPad);
  return { ...layout, pad };
}

function drawNumber(ctx: CanvasRenderingContext2D, tile: { width: number; height: number }, pad: number, index: number, numbering: GridNumbering, color: string): void {
  if (numbering === 'none') return;
  const innerW = tile.width - pad * 2;
  const innerH = tile.height - pad * 2;
  const minSide = Math.min(innerW, innerH);
  ctx.save();
  if (numbering === 'center') {
    const size = Math.max(10, Math.round(minSide * 0.3));
    ctx.font = `700 ${size}px "Helvetica Neue", "PingFang SC", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = size * 0.12;
    ctx.shadowOffsetY = size * 0.03;
    ctx.fillStyle = color;
    ctx.fillText(String(index), tile.width / 2, tile.height / 2);
  } else {
    const r = Math.max(7, Math.round(minSide * 0.075));
    const cx = pad + r + Math.max(2, Math.round(minSide * 0.02));
    const cy = pad + r + Math.max(2, Math.round(minSide * 0.02));
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fill();
    const text = String(index);
    const fontSize = Math.max(8, Math.round(r * (text.length > 1 ? 0.95 : 1.25)));
    ctx.font = `700 ${fontSize}px "Helvetica Neue", "PingFang SC", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy + fontSize * 0.04);
  }
  ctx.restore();
}

/** 把源图按取景框与网格参数渲染为多张切片画布（每张为一个输出文件）。 */
export function renderGridTiles(source: HTMLCanvasElement, options: GridOptions): HTMLCanvasElement[] {
  const crop = normalizeCropRect(options.crop, source.width, source.height);
  const layout = resolveGridLayout(crop.width, crop.height, options);
  const { pad } = layout;
  const radius = Math.max(0, options.radius);
  const background = options.background && options.background !== 'transparent' ? options.background : null;

  return layout.tiles.map((tile) => {
    const out = createCanvas(tile.width, tile.height);
    const ctx = get2d(out);
    const innerW = Math.max(1, tile.width - pad * 2);
    const innerH = Math.max(1, tile.height - pad * 2);

    ctx.fillStyle = background ?? 'rgba(0, 0, 0, 0)';
    if (background) ctx.fillRect(0, 0, tile.width, tile.height);

    ctx.save();
    if (radius > 0) ctx.clip(roundedRectPath(pad, pad, innerW, innerH, radius));
    else {
      ctx.beginPath();
      ctx.rect(pad, pad, innerW, innerH);
      ctx.clip();
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      source,
      crop.x + tile.x + pad,
      crop.y + tile.y + pad,
      innerW,
      innerH,
      pad,
      pad,
      innerW,
      innerH,
    );
    ctx.restore();

    drawNumber(ctx, tile, pad, tile.index, options.numbering, options.numberColor || '#ffffff');
    return out;
  });
}

/** 切图并编码为 PNG 文件列表。 */
export async function sliceGridImage(
  blob: Blob,
  name: string,
  options: GridOptions,
  decode: (blob: Blob, name: string) => Promise<HTMLCanvasElement>,
): Promise<ProcessOutput> {
  const source = await decode(blob, name);
  const tiles = renderGridTiles(source, options);
  const base = baseNameOf(name);
  const padWidth = String(tiles.length).length;
  // 并行编码各切片，避免逐张等待
  const blobs = await Promise.all(tiles.map((tile) => canvasToBlob(tile, 'image/png')));
  const files: OutputFile[] = tiles.map((tile, i) => ({
    name: `${base}_${String(i + 1).padStart(padWidth, '0')}.png`,
    blob: blobs[i],
    width: tile.width,
    height: tile.height,
  }));
  return { files, inputSize: blob.size, meta: { rows: options.rows, cols: options.cols, count: files.length } };
}
