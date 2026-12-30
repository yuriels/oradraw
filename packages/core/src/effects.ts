import { OradrawError } from './types';
import { clamp } from './format';
import { MAX_PIXELS, MAX_SIDE, cloneCanvas, createCanvas, get2d } from './canvas';
import { roundedRectPath } from './grid';

/* ============================================================
   滤镜与调色
   ============================================================ */

export type FilterPresetId = 'original' | 'vivid' | 'warm' | 'cool' | 'film' | 'fade' | 'mono' | 'noir';

export interface FilterAdjust {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
}

export interface FilterParams extends FilterAdjust {
  sepia: number;
  grayscale: number;
}

export const FILTER_PRESET_IDS: FilterPresetId[] = ['original', 'vivid', 'warm', 'cool', 'film', 'fade', 'mono', 'noir'];

const PRESET_PARAMS: Record<FilterPresetId, FilterParams> = {
  original: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, sepia: 0, grayscale: 0 },
  vivid: { brightness: 0, contrast: 12, saturation: 22, temperature: 0, sepia: 0, grayscale: 0 },
  warm: { brightness: 4, contrast: 0, saturation: 6, temperature: 35, sepia: 0, grayscale: 0 },
  cool: { brightness: 0, contrast: 6, saturation: -4, temperature: -35, sepia: 0, grayscale: 0 },
  film: { brightness: 2, contrast: 8, saturation: -12, temperature: 8, sepia: 18, grayscale: 0 },
  fade: { brightness: 8, contrast: -14, saturation: -18, temperature: 0, sepia: 0, grayscale: 0 },
  mono: { brightness: 0, contrast: 6, saturation: 0, temperature: 0, sepia: 0, grayscale: 100 },
  noir: { brightness: -4, contrast: 22, saturation: 0, temperature: 0, sepia: 0, grayscale: 100 },
};

export const DEFAULT_FILTER_ADJUST: FilterAdjust = { brightness: 0, contrast: 0, saturation: 0, temperature: 0 };

/** 预设与手动微调叠加，结果钳制在可用范围内。 */
export function resolveFilter(preset: FilterPresetId, adjust: Partial<FilterAdjust> = {}): FilterParams {
  const base = PRESET_PARAMS[preset] ?? PRESET_PARAMS.original;
  return {
    brightness: clamp(base.brightness + (adjust.brightness ?? 0), -100, 100),
    contrast: clamp(base.contrast + (adjust.contrast ?? 0), -100, 100),
    saturation: clamp(base.saturation + (adjust.saturation ?? 0), -100, 100),
    temperature: clamp(base.temperature + (adjust.temperature ?? 0), -100, 100),
    sepia: clamp(base.sepia, 0, 100),
    grayscale: clamp(base.grayscale, 0, 100),
  };
}

function fmt(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

/** 生成 CanvasRenderingContext2D.filter 可用的 CSS 滤镜字符串。 */
export function filterToCss(p: FilterParams): string {
  const parts = [
    `brightness(${fmt(1 + p.brightness / 100)})`,
    `contrast(${fmt(1 + p.contrast / 100)})`,
    `saturate(${fmt(1 + p.saturation / 100)})`,
  ];
  if (p.sepia > 0) parts.push(`sepia(${fmt(p.sepia / 100)})`);
  if (p.grayscale > 0) parts.push(`grayscale(${fmt(p.grayscale / 100)})`);
  return parts.join(' ');
}

/** 水色温的叠加颜色与不透明度；无色温偏移时返回 null。 */
export function temperatureTint(p: FilterParams): { color: string; alpha: number } | null {
  if (Math.abs(p.temperature) < 0.5) return null;
  const strength = Math.min(1, Math.abs(p.temperature) / 100);
  return p.temperature > 0
    ? { color: 'rgb(255, 148, 64)', alpha: strength * 0.26 }
    : { color: 'rgb(72, 140, 255)', alpha: strength * 0.24 };
}

export function applyFilters(source: HTMLCanvasElement, preset: FilterPresetId, adjust: Partial<FilterAdjust> = {}): HTMLCanvasElement {
  const params = resolveFilter(preset, adjust);
  const out = createCanvas(source.width, source.height);
  const ctx = get2d(out);
  ctx.filter = filterToCss(params);
  ctx.drawImage(source, 0, 0);
  ctx.filter = 'none';
  const tint = temperatureTint(params);
  if (tint) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = tint.alpha;
    ctx.fillStyle = tint.color;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.restore();
  }
  return out;
}

/* ============================================================
   马赛克 / 模糊（支持归一化选区）
   ============================================================ */

export type RedactMode = 'mosaic' | 'blur';

/** 归一化选区（0–1，相对图片宽高）。 */
export interface RegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RedactOptions {
  mode: RedactMode;
  /** 马赛克块边长（px） */
  blockSize: number;
  /** 模糊半径（px） */
  blurRadius: number;
  region: RegionRect;
}

export const FULL_REGION: RegionRect = { x: 0, y: 0, width: 1, height: 1 };

export function normalizeRegion(region: RegionRect): RegionRect {
  const x = clamp(Number.isFinite(region.x) ? region.x : 0, 0, 1);
  const y = clamp(Number.isFinite(region.y) ? region.y : 0, 0, 1);
  const maxW = 1 - x;
  const maxH = 1 - y;
  const width = clamp(Number.isFinite(region.width) ? region.width : 1, 0.01, Math.max(0.01, maxW));
  const height = clamp(Number.isFinite(region.height) ? region.height : 1, 0.01, Math.max(0.01, maxH));
  return { x, y, width, height };
}

/** 把归一化选区换算为像素矩形（至少 1×1，且不超出画面）。 */
export function regionToPixels(region: RegionRect, width: number, height: number): { x: number; y: number; width: number; height: number } {
  const r = normalizeRegion(region);
  const x = clamp(Math.round(r.x * width), 0, Math.max(0, width - 1));
  const y = clamp(Math.round(r.y * height), 0, Math.max(0, height - 1));
  const w = clamp(Math.round(r.width * width), 1, width - x);
  const h = clamp(Math.round(r.height * height), 1, height - y);
  return { x, y, width: w, height: h };
}

/** 对指定区域做马赛克或模糊，区域外保持原样。 */
export function applyRedaction(source: HTMLCanvasElement, options: RedactOptions): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const region = regionToPixels(options.region, source.width, source.height);
  const ctx = get2d(out);
  if (options.mode === 'mosaic') {
    const block = clamp(Math.round(options.blockSize), 2, 256);
    const sw = Math.max(1, Math.round(region.width / block));
    const sh = Math.max(1, Math.round(region.height / block));
    const small = createCanvas(sw, sh);
    const sctx = get2d(small);
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'medium';
    sctx.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, sw, sh);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, sw, sh, region.x, region.y, region.width, region.height);
    ctx.restore();
  } else {
    const radius = clamp(Math.round(options.blurRadius), 1, 120);
    ctx.save();
    ctx.beginPath();
    ctx.rect(region.x, region.y, region.width, region.height);
    ctx.clip();
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(source, 0, 0);
    ctx.restore();
  }
  return out;
}

/* ============================================================
   边框、圆角与描边
   ============================================================ */

export interface FrameOptions {
  padding: number;
  radius: number;
  background: string;
  transparent: boolean;
  borderWidth: number;
  borderColor: string;
}

export const DEFAULT_FRAME: FrameOptions = {
  padding: 32,
  radius: 24,
  background: '#ffffff',
  transparent: false,
  borderWidth: 0,
  borderColor: '#14213d',
};

export function clampFrameOptions(options: Partial<FrameOptions> = {}): FrameOptions {
  return {
    padding: clamp(Math.round(options.padding ?? DEFAULT_FRAME.padding), 0, 1024),
    radius: clamp(Math.round(options.radius ?? DEFAULT_FRAME.radius), 0, 1024),
    background: options.background ?? DEFAULT_FRAME.background,
    transparent: Boolean(options.transparent),
    borderWidth: clamp(Math.round(options.borderWidth ?? DEFAULT_FRAME.borderWidth), 0, 200),
    borderColor: options.borderColor ?? DEFAULT_FRAME.borderColor,
  };
}

export function computeFrameSize(width: number, height: number, options: Partial<FrameOptions> = {}): { width: number; height: number; padding: number } {
  const opts = clampFrameOptions(options);
  const w = Math.round(width) + opts.padding * 2;
  const h = Math.round(height) + opts.padding * 2;
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) {
    throw new OradrawError('TOO_LARGE', `加边框后的尺寸 ${w}×${h} 超过上限，请减小留白`);
  }
  return { width: w, height: h, padding: opts.padding };
}

/** 在图片外围加留白、圆角、背景与描边，输出新的画布。 */
export function frameImage(source: HTMLCanvasElement, options: Partial<FrameOptions> = {}): HTMLCanvasElement {
  const opts = clampFrameOptions(options);
  const size = computeFrameSize(source.width, source.height, opts);
  const out = createCanvas(size.width, size.height);
  const ctx = get2d(out);
  const p = opts.padding;
  const w = source.width;
  const h = source.height;

  if (!opts.transparent) {
    ctx.fillStyle = opts.background || '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
  }

  const radius = Math.min(opts.radius, w / 2, h / 2);
  ctx.save();
  if (radius > 0) ctx.clip(roundedRectPath(p, p, w, h, radius));
  else {
    ctx.beginPath();
    ctx.rect(p, p, w, h);
    ctx.clip();
  }
  ctx.drawImage(source, p, p);
  ctx.restore();

  const bw = Math.min(opts.borderWidth, Math.floor(Math.min(w, h) / 2));
  if (bw > 0) {
    ctx.save();
    ctx.strokeStyle = opts.borderColor || '#000000';
    ctx.lineWidth = bw;
    const half = bw / 2;
    const strokeRadius = Math.max(0, radius - half);
    ctx.stroke(roundedRectPath(p + half, p + half, w - bw, h - bw, strokeRadius));
    ctx.restore();
  }
  return out;
}

/* ============================================================
   长图切分
   ============================================================ */

export type SliceMode = 'height' | 'count';

export interface SliceOptions {
  mode: SliceMode;
  /** 每片高度（px），height 模式使用 */
  sliceHeight: number;
  /** 等分为几片，count 模式使用 */
  count: number;
  /** 相邻切片重叠高度（px），height 模式使用 */
  overlap: number;
}

export interface SliceRange {
  index: number;
  y: number;
  height: number;
}

export const MAX_SLICES = 100;

export function computeSliceRanges(height: number, options: SliceOptions): SliceRange[] {
  const total = Math.max(1, Math.round(height));
  const ranges: SliceRange[] = [];
  if (options.mode === 'count') {
    const n = clamp(Math.round(options.count), 1, Math.min(50, total));
    for (let i = 0; i < n; i += 1) {
      const y = Math.round((i * total) / n);
      const end = Math.round(((i + 1) * total) / n);
      ranges.push({ index: i, y, height: Math.max(1, end - y) });
    }
    return ranges;
  }
  const sliceH = clamp(Math.round(options.sliceHeight), 16, MAX_SIDE);
  const overlap = clamp(Math.round(options.overlap), 0, sliceH - 1);
  const step = Math.max(1, sliceH - overlap);
  let y = 0;
  while (y < total) {
    const h = Math.min(sliceH, total - y);
    ranges.push({ index: ranges.length, y, height: h });
    if (y + sliceH >= total) break;
    y += step;
    if (ranges.length > MAX_SLICES) {
      throw new OradrawError('UNSUPPORTED', `切片数量超过 ${MAX_SLICES} 张，请增大每片高度或减少重叠`);
    }
  }
  return ranges;
}

export interface SliceResult {
  index: number;
  y: number;
  height: number;
  width: number;
  canvas: HTMLCanvasElement;
}

/** 按高度或份数把图片横向切成多张。 */
export function sliceCanvas(source: HTMLCanvasElement, options: SliceOptions): SliceResult[] {
  const ranges = computeSliceRanges(source.height, options);
  return ranges.map((range) => {
    const canvas = createCanvas(source.width, range.height);
    const ctx = get2d(canvas);
    ctx.drawImage(source, 0, range.y, source.width, range.height, 0, 0, source.width, range.height);
    return { ...range, width: source.width, canvas };
  });
}

/* ============================================================
   直方图与色彩统计
   ============================================================ */

export interface HistogramData {
  width: number;
  height: number;
  totalPixels: number;
  visiblePixels: number;
  transparentRatio: number;
  semiRatio: number;
  avgR: number;
  avgG: number;
  avgB: number;
  avgLuma: number;
  minLuma: number;
  maxLuma: number;
  bins: number;
  histogram: {
    r: number[];
    g: number[];
    b: number[];
    luma: number[];
  };
}

/** 统计 RGBA 像素数据的颜色分布；完全透明的像素不参与颜色统计。 */
export function analyzePixels(data: ArrayLike<number>, width: number, height: number, bins = 64): HistogramData {
  const count = Math.max(1, Math.min(256, Math.round(bins)));
  const total = Math.max(0, Math.round(width) * Math.round(height));
  const hr = new Array<number>(count).fill(0);
  const hg = new Array<number>(count).fill(0);
  const hb = new Array<number>(count).fill(0);
  const hl = new Array<number>(count).fill(0);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumL = 0;
  let visible = 0;
  let transparent = 0;
  let semi = 0;
  let minL = 255;
  let maxL = 0;
  const n = Math.min(total, Math.floor(data.length / 4));
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const a = data[o + 3];
    if (a < 8) {
      transparent += 1;
      continue;
    }
    if (a < 248) semi += 1;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sumR += r;
    sumG += g;
    sumB += b;
    sumL += luma;
    if (luma < minL) minL = luma;
    if (luma > maxL) maxL = luma;
    visible += 1;
    const br = Math.min(count - 1, Math.floor((r * count) / 256));
    const bg = Math.min(count - 1, Math.floor((g * count) / 256));
    const bb = Math.min(count - 1, Math.floor((b * count) / 256));
    const bl = Math.min(count - 1, Math.floor((luma * count) / 256));
    hr[br] += 1;
    hg[bg] += 1;
    hb[bb] += 1;
    hl[bl] += 1;
  }
  const denom = Math.max(1, n);
  return {
    width,
    height,
    totalPixels: total,
    visiblePixels: visible,
    transparentRatio: transparent / denom,
    semiRatio: semi / denom,
    avgR: visible ? sumR / visible : 0,
    avgG: visible ? sumG / visible : 0,
    avgB: visible ? sumB / visible : 0,
    avgLuma: visible ? sumL / visible : 0,
    minLuma: visible ? minL : 0,
    maxLuma: visible ? maxL : 0,
    bins: count,
    histogram: { r: hr, g: hg, b: hb, luma: hl },
  };
}

export function analyzeCanvas(canvas: HTMLCanvasElement, bins = 64): HistogramData {
  const image = get2d(canvas, true).getImageData(0, 0, canvas.width, canvas.height);
  return analyzePixels(image.data, canvas.width, canvas.height, bins);
}

/** 把直方图数组转换为 SVG polyline 点串（0–100 × 0–100 坐标系，最高柱顶格）。 */
export function histogramPolyline(values: number[]): string {
  const max = values.reduce((m, v) => Math.max(m, v), 0) || 1;
  const n = values.length;
  if (n === 0) return '';
  if (n === 1) return `0,${100 - (values[0] / max) * 100} 100,${100 - (values[0] / max) * 100}`;
  return values
    .map((v, i) => `${((i / (n - 1)) * 100).toFixed(2)},${(100 - (v / max) * 100).toFixed(2)}`)
    .join(' ');
}
