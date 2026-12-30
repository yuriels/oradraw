import { clamp } from './format';
import { createCanvas, get2d } from './canvas';

/* ============================================================
   字符画：把图片映射为 ASCII / 方块字符画并渲染为 PNG
   ============================================================ */

export type AsciiCharsetId = 'classic' | 'detailed' | 'blocks';

export const ASCII_CHARSETS: Record<AsciiCharsetId, string> = {
  classic: ' .:-=+*#%@',
  detailed: ' .,:;irsXA253hMHGS#9B&@',
  blocks: ' ░▒▓█',
};

export const ASCII_CHARSET_IDS: AsciiCharsetId[] = ['classic', 'detailed', 'blocks'];

export interface AsciiOptions {
  /** 横向字符列数 30–220 */
  cols: number;
  charset: AsciiCharsetId;
  invert: boolean;
  color: boolean;
  background: string;
  /** 渲染字号 8–24 */
  fontSize: number;
}

export const DEFAULT_ASCII: AsciiOptions = {
  cols: 100,
  charset: 'classic',
  invert: false,
  color: false,
  background: '#0b0f17',
  fontSize: 12,
};

export function resolveAsciiOptions(raw: Partial<AsciiOptions> = {}): AsciiOptions {
  const merged = { ...DEFAULT_ASCII, ...raw };
  return {
    cols: clamp(Math.round(merged.cols), 30, 220),
    charset: (ASCII_CHARSET_IDS as string[]).includes(merged.charset) ? merged.charset : DEFAULT_ASCII.charset,
    invert: Boolean(merged.invert),
    color: Boolean(merged.color),
    background: merged.background || DEFAULT_ASCII.background,
    fontSize: clamp(Math.round(merged.fontSize), 8, 24),
  };
}

/** 根据源图宽高与字符列数计算字符网格行数（补偿等宽字符约 0.58 的宽高比）。 */
export function computeAsciiGrid(sourceW: number, sourceH: number, cols: number): { cols: number; rows: number } {
  const w = Math.max(1, sourceW);
  const h = Math.max(1, sourceH);
  const c = clamp(Math.round(cols), 10, 300);
  const rows = clamp(Math.round((c * h * 0.58) / w), 1, 1600);
  return { cols: c, rows };
}

/** 把降采样后的 RGBA 像素映射为字符行；纯函数，便于测试。 */
export function pixelToAscii(
  pixels: ArrayLike<number>,
  cols: number,
  rows: number,
  options: Partial<Pick<AsciiOptions, 'charset' | 'invert'>> = {},
): { lines: string[]; luminance: number[] } {
  const charset = ASCII_CHARSETS[options.charset ?? 'classic'] ?? ASCII_CHARSETS.classic;
  const invert = Boolean(options.invert);
  const lines: string[] = [];
  const luminance: number[] = [];
  for (let y = 0; y < rows; y += 1) {
    let line = '';
    for (let x = 0; x < cols; x += 1) {
      const i = (y * cols + x) * 4;
      const r = pixels[i] ?? 0;
      const g = pixels[i + 1] ?? 0;
      const b = pixels[i + 2] ?? 0;
      const lum = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      luminance.push(lum);
      const normalized = invert ? 1 - lum / 255 : lum / 255;
      const index = clamp(Math.round(normalized * (charset.length - 1)), 0, charset.length - 1);
      line += charset[index];
    }
    lines.push(line);
  }
  return { lines, luminance };
}

const MONO_FONT = '"SFMono-Regular", "Cascadia Mono", Consolas, "Courier New", monospace';

export function renderAsciiArt(source: HTMLCanvasElement, raw: Partial<AsciiOptions> = {}): HTMLCanvasElement {
  const opts = resolveAsciiOptions(raw);
  const grid = computeAsciiGrid(source.width, source.height, opts.cols);
  const cellW = Math.max(4, Math.round(opts.fontSize * 0.62));
  const cellH = Math.max(6, Math.round(opts.fontSize * 1.08));
  const margin = Math.round(opts.fontSize * 1.25);
  const width = grid.cols * cellW + margin * 2;
  const height = grid.rows * cellH + margin * 2;
  const out = createCanvas(width, height);
  const ctx = get2d(out);
  ctx.fillStyle = opts.background;
  ctx.fillRect(0, 0, width, height);

  const sampler = createCanvas(grid.cols, grid.rows);
  const sctx = get2d(sampler, true);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(source, 0, 0, grid.cols, grid.rows);
  const data = sctx.getImageData(0, 0, grid.cols, grid.rows).data;
  const { lines } = pixelToAscii(data, grid.cols, grid.rows, opts);

  ctx.font = `700 ${opts.fontSize}px ${MONO_FONT}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  for (let y = 0; y < grid.rows; y += 1) {
    const row = lines[y] ?? '';
    const drawY = margin + y * cellH + Math.round((cellH - opts.fontSize) / 2);
    for (let x = 0; x < grid.cols; x += 1) {
      const ch = row[x];
      if (!ch || ch === ' ') continue;
      if (opts.color) {
        const i = (y * grid.cols + x) * 4;
        const r = clamp(Math.round(((data[i] ?? 0) * 0.72 + 64)), 0, 255);
        const g = clamp(Math.round(((data[i + 1] ?? 0) * 0.72 + 64)), 0, 255);
        const b = clamp(Math.round(((data[i + 2] ?? 0) * 0.72 + 64)), 0, 255);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      } else {
        ctx.fillStyle = '#e8eef8';
      }
      ctx.fillText(ch, margin + x * cellW, drawY);
    }
  }
  return out;
}
