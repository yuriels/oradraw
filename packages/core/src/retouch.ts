import { OradrawError } from './types';
import { clamp } from './format';
import { MAX_SIDE, cloneCanvas, createCanvas, get2d } from './canvas';

/* ============================================================
   通用像素工具
   ============================================================ */

type RGB = [number, number, number];

function boxBlurChannel(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  if (r <= 0) return src;
  const n = w * h;
  const tmp = new Uint8ClampedArray(n);
  const out = new Uint8ClampedArray(n);
  const win = r * 2 + 1;
  for (let y = 0; y < h; y += 1) {
    const off = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x += 1) sum += src[off + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x += 1) {
      tmp[off + x] = sum / win;
      sum += src[off + Math.min(w - 1, x + r + 1)] - src[off + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    for (let y = -r; y <= r; y += 1) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y += 1) {
      out[y * w + x] = sum / win;
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

function splitChannels(data: Uint8ClampedArray, n: number): { r: Uint8ClampedArray; g: Uint8ClampedArray; b: Uint8ClampedArray } {
  const r = new Uint8ClampedArray(n);
  const g = new Uint8ClampedArray(n);
  const b = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    r[i] = data[o];
    g[i] = data[o + 1];
    b[i] = data[o + 2];
  }
  return { r, g, b };
}

function sampleChannel(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, c: number): number {
  const cx = clamp(x, 0, w - 1);
  const cy = clamp(y, 0, h - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;
  const o00 = (y0 * w + x0) * 4 + c;
  const o10 = (y0 * w + x1) * 4 + c;
  const o01 = (y1 * w + x0) * 4 + c;
  const o11 = (y1 * w + x1) * 4 + c;
  return (
    data[o00] * (1 - fx) * (1 - fy) + data[o10] * fx * (1 - fy) + data[o01] * (1 - fx) * fy + data[o11] * fx * fy
  );
}

function bboxOfAlpha(data: Uint8ClampedArray, w: number, h: number, threshold = 16): { x: number; y: number; w: number; h: number } | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < x0 || y1 < y0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** 统计带透明通道画布中不透明像素的占比（0–1），用于判断抠图是否识别到主体。 */
export function alphaCoverage(canvas: HTMLCanvasElement, threshold = 20): number {
  const { width, height } = canvas;
  if (width <= 0 || height <= 0) return 0;
  const data = get2d(canvas, true).getImageData(0, 0, width, height).data;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 40000)));
  let hit = 0;
  let total = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      total += 1;
      if (data[(y * width + x) * 4 + 3] > threshold) hit += 1;
    }
  }
  return total > 0 ? hit / total : 0;
}

function drawBlurredCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  w: number,
  h: number,
  radius: number,
): void {
  ctx.save();
  ctx.filter = `blur(${Math.max(0, radius)}px)`;
  const over = Math.ceil(radius * 1.5) + 2;
  const scale = Math.max((w + over * 2) / w, (h + over * 2) / h);
  const dw = w * scale;
  const dh = h * scale;
  ctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
  ctx.restore();
}

/* ============================================================
   智能美颜
   ============================================================ */

export interface BeautyOptions {
  /** 磨皮 0–100 */
  smooth: number;
  /** 美白 0–100 */
  whiten: number;
  /** 红润 0–100 */
  rosy: number;
  /** 锐化 0–100 */
  sharpen: number;
}

export const DEFAULT_BEAUTY: BeautyOptions = { smooth: 45, whiten: 15, rosy: 10, sharpen: 15 };

/** 简化肤色判定（YCbCr 范围 + 亮度/色差）。 */
export function isSkinColor(r: number, g: number, b: number): boolean {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return y > 40 && cb >= 77 && cb <= 132 && cr >= 132 && cr <= 180 && r > g && r >= b && r - Math.min(g, b) > 6;
}

export function beautyCanvas(source: HTMLCanvasElement, options: Partial<BeautyOptions> = {}): HTMLCanvasElement {
  const opts: BeautyOptions = {
    smooth: clamp(Math.round(options.smooth ?? DEFAULT_BEAUTY.smooth), 0, 100),
    whiten: clamp(Math.round(options.whiten ?? DEFAULT_BEAUTY.whiten), 0, 100),
    rosy: clamp(Math.round(options.rosy ?? DEFAULT_BEAUTY.rosy), 0, 100),
    sharpen: clamp(Math.round(options.sharpen ?? DEFAULT_BEAUTY.sharpen), 0, 100),
  };
  const w = source.width;
  const h = source.height;
  const out = cloneCanvas(source);
  if (w < 2 || h < 2) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;

  const mask = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    if (d[o + 3] > 16 && isSkinColor(d[o], d[o + 1], d[o + 2])) mask[i] = 255;
  }
  const maskSoft = boxBlurChannel(mask, w, h, 2);
  const { r, g, b } = splitChannels(d, n);

  if (opts.smooth > 0) {
    const radius = Math.max(1, Math.round(1 + opts.smooth / 22));
    let br = boxBlurChannel(r, w, h, radius);
    let bg = boxBlurChannel(g, w, h, radius);
    let bb = boxBlurChannel(b, w, h, radius);
    if (opts.smooth > 45) {
      const r2 = Math.max(1, Math.round(radius * 0.6));
      br = boxBlurChannel(br, w, h, r2);
      bg = boxBlurChannel(bg, w, h, r2);
      bb = boxBlurChannel(bb, w, h, r2);
    }
    const s = (opts.smooth / 100) * 0.88;
    for (let i = 0; i < n; i += 1) {
      const m = (maskSoft[i] / 255) * s;
      if (m <= 0) continue;
      r[i] = r[i] + (br[i] - r[i]) * m;
      g[i] = g[i] + (bg[i] - g[i]) * m;
      b[i] = b[i] + (bb[i] - b[i]) * m;
    }
  }

  if (opts.whiten > 0 || opts.rosy > 0) {
    const wk = (opts.whiten / 100) * 0.34;
    const rk = (opts.rosy / 100) * 24;
    for (let i = 0; i < n; i += 1) {
      const m = maskSoft[i] / 255;
      if (m <= 0) continue;
      if (wk > 0) {
        r[i] += (255 - r[i]) * wk * m;
        g[i] += (255 - g[i]) * wk * m;
        b[i] += (255 - b[i]) * wk * m;
      }
      if (rk > 0) {
        r[i] += rk * m;
        g[i] += rk * 0.22 * m;
        b[i] += rk * 0.3 * m;
      }
    }
  }

  if (opts.sharpen > 0) {
    const lr = boxBlurChannel(r, w, h, 1);
    const lg = boxBlurChannel(g, w, h, 1);
    const lb = boxBlurChannel(b, w, h, 1);
    const amt = (opts.sharpen / 100) * 1.25;
    for (let i = 0; i < n; i += 1) {
      r[i] = r[i] + (r[i] - lr[i]) * amt;
      g[i] = g[i] + (g[i] - lg[i]) * amt;
      b[i] = b[i] + (b[i] - lb[i]) * amt;
    }
  }

  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    d[o] = r[i];
    d[o + 1] = g[i];
    d[o + 2] = b[i];
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   点修祛痘（局部修补）
   ============================================================ */

export interface HealPoint {
  /** 归一化 0–1 */
  x: number;
  y: number;
  /** 半径占图片短边的比例 */
  radius: number;
}

/** 按点局部修补：用圆环周边颜色做径向羽化填充，适合痘印、小斑点、小污点。 */
export function healSpots(source: HTMLCanvasElement, points: HealPoint[]): HTMLCanvasElement {
  const out = cloneCanvas(source);
  if (points.length === 0) return out;
  const w = source.width;
  const h = source.height;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const minSide = Math.min(w, h);

  for (const point of points) {
    const cx = clamp(point.x, 0, 1) * w;
    const cy = clamp(point.y, 0, 1) * h;
    const R = Math.max(2, clamp(point.radius, 0.005, 0.3) * minSide);
    const x0 = Math.max(0, Math.floor(cx - R));
    const x1 = Math.min(w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R));
    const y1 = Math.min(h - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y += 1) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x += 1) {
        const dx = x - cx;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > R) continue;
        const ang = Math.atan2(dy, dx);
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const ring = [R * 1.12, R * 1.32];
        const rgb: RGB = [0, 0, 0];
        for (const rr of ring) {
          for (let c = 0; c < 3; c += 1) {
            rgb[c] += sampleChannel(d, w, h, cx + cos * rr, cy + sin * rr, c) / ring.length;
          }
        }
        const t = dist / R;
        const alpha = t <= 0.72 ? 1 : clamp((1 - t) / 0.28, 0, 1);
        const o = (y * w + x) * 4;
        for (let c = 0; c < 3; c += 1) {
          d[o + c] = d[o + c] + (rgb[c] - d[o + c]) * alpha;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   自动增强
   ============================================================ */

export interface EnhanceOptions {
  /** 曝光 -100–100（±1 档） */
  exposure: number;
  /** 阴影提亮 0–100 */
  shadows: number;
  /** 高光恢复 0–100 */
  highlights: number;
  /** 清晰度 0–100 */
  clarity: number;
  /** 去雾 0–100 */
  dehaze: number;
  /** 鲜艳度 -100–100 */
  vibrance: number;
  /** 自动色阶与白平衡 */
  autoLevels: boolean;
}

export type EnhancePresetId = 'natural' | 'crisp' | 'vivid' | 'soft';

export const ENHANCE_PRESET_IDS: EnhancePresetId[] = ['natural', 'crisp', 'vivid', 'soft'];

export const ENHANCE_PRESETS: Record<EnhancePresetId, EnhanceOptions> = {
  natural: { exposure: 0, shadows: 18, highlights: 14, clarity: 12, dehaze: 8, vibrance: 10, autoLevels: true },
  crisp: { exposure: 2, shadows: 24, highlights: 22, clarity: 30, dehaze: 28, vibrance: 6, autoLevels: true },
  vivid: { exposure: 4, shadows: 16, highlights: 10, clarity: 18, dehaze: 10, vibrance: 38, autoLevels: true },
  soft: { exposure: 8, shadows: 28, highlights: 8, clarity: 2, dehaze: 0, vibrance: 0, autoLevels: true },
};

export function resolveEnhance(preset: EnhancePresetId, overrides: Partial<EnhanceOptions> = {}): EnhanceOptions {
  const base = ENHANCE_PRESETS[preset] ?? ENHANCE_PRESETS.natural;
  const merged = { ...base, ...overrides };
  return {
    exposure: clamp(Math.round(merged.exposure), -100, 100),
    shadows: clamp(Math.round(merged.shadows), 0, 100),
    highlights: clamp(Math.round(merged.highlights), 0, 100),
    clarity: clamp(Math.round(merged.clarity), 0, 100),
    dehaze: clamp(Math.round(merged.dehaze), 0, 100),
    vibrance: clamp(Math.round(merged.vibrance), -100, 100),
    autoLevels: Boolean(merged.autoLevels),
  };
}

/** 自动色阶 LUT：按 0.5% / 99.5% 分位拉伸每个通道。 */
export function autoLevelsLut(data: Uint8ClampedArray, n: number, channel: 0 | 1 | 2): Uint8ClampedArray {
  const hist = new Uint32Array(256);
  const step = Math.max(1, Math.floor(n / 200000));
  let total = 0;
  for (let i = 0; i < n; i += step) {
    hist[data[i * 4 + channel]] += 1;
    total += 1;
  }
  const lowTarget = total * 0.005;
  const highTarget = total * 0.995;
  let acc = 0;
  let lo = 0;
  let hi = 255;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lo = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= highTarget) {
      hi = v;
      break;
    }
  }
  if (hi - lo < 24) hi = Math.min(255, lo + 24);
  const lut = new Uint8ClampedArray(256);
  const span = Math.max(1, hi - lo);
  for (let v = 0; v < 256; v += 1) lut[v] = clamp(Math.round(((v - lo) * 255) / span), 0, 255);
  return lut;
}

export function applyEnhance(source: HTMLCanvasElement, rawOptions: Partial<EnhanceOptions> = {}): HTMLCanvasElement {
  const opts = resolveEnhance('natural', rawOptions);
  const w = source.width;
  const h = source.height;
  const out = cloneCanvas(source);
  if (w < 2 || h < 2) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;
  const { r, g, b } = splitChannels(d, n);

  if (opts.autoLevels) {
    for (let c = 0; c < 3; c += 1) {
      const plane = c === 0 ? r : c === 1 ? g : b;
      const lut = autoLevelsLut(d, n, c as 0 | 1 | 2);
      for (let i = 0; i < n; i += 1) plane[i] = lut[plane[i]];
    }
  }

  if (opts.exposure !== 0) {
    const mul = Math.pow(2, opts.exposure / 100);
    for (let i = 0; i < n; i += 1) {
      r[i] = r[i] * mul;
      g[i] = g[i] * mul;
      b[i] = b[i] * mul;
    }
  }

  if (opts.shadows !== 0 || opts.highlights !== 0) {
    const sk = (opts.shadows / 100) * 120;
    const hk = (opts.highlights / 100) * 110;
    for (let i = 0; i < n; i += 1) {
      const l = (0.2126 * r[i] + 0.7152 * g[i] + 0.0722 * b[i]) / 255;
      const sh = (1 - l) * (1 - l);
      const hi = l * l;
      const delta = sk * sh - hk * hi;
      r[i] += delta;
      g[i] += delta;
      b[i] += delta;
    }
  }

  if (opts.vibrance !== 0) {
    const vk = opts.vibrance / 100;
    for (let i = 0; i < n; i += 1) {
      const rr = r[i];
      const gg = g[i];
      const bb = b[i];
      const max = Math.max(rr, gg, bb);
      const min = Math.min(rr, gg, bb);
      const sat = max > 0 ? (max - min) / max : 0;
      const factor = 1 + vk * 0.9 * (1 - sat * 0.7);
      const l = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
      r[i] = l + (rr - l) * factor;
      g[i] = l + (gg - l) * factor;
      b[i] = l + (bb - l) * factor;
    }
  }

  if (opts.clarity !== 0) {
    const luma = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i += 1) luma[i] = 0.2126 * r[i] + 0.7152 * g[i] + 0.0722 * b[i];
    const radius = clamp(Math.round(Math.min(w, h) * 0.02), 2, 40);
    const blurred = boxBlurChannel(luma, w, h, radius);
    const amt = (opts.clarity / 100) * 1.5;
    for (let i = 0; i < n; i += 1) {
      const delta = (luma[i] - blurred[i]) * amt;
      r[i] += delta;
      g[i] += delta;
      b[i] += delta;
    }
  }

  if (opts.dehaze > 0) {
    const bw = Math.max(1, Math.ceil(w / 4));
    const bh = Math.max(1, Math.ceil(h / 4));
    const darkSmall = new Uint8ClampedArray(bw * bh);
    for (let by = 0; by < bh; by += 1) {
      for (let bx = 0; bx < bw; bx += 1) {
        let m = 255;
        for (let yy = by * 4; yy < Math.min(h, by * 4 + 4); yy += 1) {
          for (let xx = bx * 4; xx < Math.min(w, bx * 4 + 4); xx += 1) {
            const i = yy * w + xx;
            const v = Math.min(r[i], g[i], b[i]);
            if (v < m) m = v;
          }
        }
        darkSmall[by * bw + bx] = m;
      }
    }
    const darkBlur = boxBlurChannel(darkSmall, bw, bh, 2);
    // 大气光：取最亮 0.2% 像素的平均颜色
    const lumaHist = new Uint32Array(256);
    for (let i = 0; i < n; i += 1) lumaHist[Math.floor(0.2126 * r[i] + 0.7152 * g[i] + 0.0722 * b[i])] += 1;
    let acc = 0;
    let threshold = 255;
    for (let v = 255; v >= 0; v -= 1) {
      acc += lumaHist[v];
      if (acc >= n * 0.002) {
        threshold = v;
        break;
      }
    }
    let ar = 0;
    let ag = 0;
    let ab = 0;
    let ac = 0;
    const step = Math.max(1, Math.floor(n / 120000));
    for (let i = 0; i < n; i += step) {
      const l = 0.2126 * r[i] + 0.7152 * g[i] + 0.0722 * b[i];
      if (l >= threshold) {
        ar += r[i];
        ag += g[i];
        ab += b[i];
        ac += 1;
      }
    }
    if (ac === 0) ac = 1;
    const A: RGB = [ar / ac, ag / ac, ab / ac];
    const aLuma = Math.max(40, 0.2126 * A[0] + 0.7152 * A[1] + 0.0722 * A[2]);
    const omega = opts.dehaze / 100;
    // 双线性采样低分辨率暗通道
    const sampleSmall = (x: number, y: number): number => {
      const fx = clamp(x - 0.5, 0, bw - 1);
      const fy = clamp(y - 0.5, 0, bh - 1);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(bw - 1, x0 + 1);
      const y1 = Math.min(bh - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;
      return (
        darkBlur[y0 * bw + x0] * (1 - tx) * (1 - ty) +
        darkBlur[y0 * bw + x1] * tx * (1 - ty) +
        darkBlur[y1 * bw + x0] * (1 - tx) * ty +
        darkBlur[y1 * bw + x1] * tx * ty
      );
    };
    for (let y = 0; y < h; y += 1) {
      const gy = (y + 0.5) / 4;
      for (let x = 0; x < w; x += 1) {
        const gx = (x + 0.5) / 4;
        const dark = sampleSmall(gx, gy);
        const t = clamp(1 - (0.85 * omega * dark) / aLuma, 0.25, 1);
        const i = y * w + x;
        r[i] = (r[i] - A[0]) / t + A[0];
        g[i] = (g[i] - A[1]) / t + A[1];
        b[i] = (b[i] - A[2]) / t + A[2];
      }
    }
  }

  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    d[o] = r[i];
    d[o + 1] = g[i];
    d[o + 2] = b[i];
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   透视矫正 + 文档扫描
   ============================================================ */

export interface QuadPoint {
  x: number;
  y: number;
}

export type PerspectiveEffect = 'none' | 'enhance' | 'gray' | 'bw';

export interface PerspectiveOptions {
  /** 顺时针：左上、右上、右下、左下（归一化 0–1） */
  corners: [QuadPoint, QuadPoint, QuadPoint, QuadPoint];
  effect: PerspectiveEffect;
  /** 文档增白 0–100 */
  whiten: number;
  /** 对比度 0–100 */
  contrast: number;
}

export const DEFAULT_CORNERS: [QuadPoint, QuadPoint, QuadPoint, QuadPoint] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/** 求解 8 参数单应矩阵，把 (x,y) 映射到 (X,Y)。 */
export function solveHomography(from: QuadPoint[], to: QuadPoint[]): number[] | null {
  if (from.length !== 4 || to.length !== 4) return null;
  const A: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const { x, y } = from[i];
    const { x: X, y: Y } = to[i];
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y, X]);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y, Y]);
  }
  for (let col = 0; col < 8; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 8; row += 1) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    if (Math.abs(A[pivot][col]) < 1e-12) return null;
    if (pivot !== col) {
      const tmp = A[pivot];
      A[pivot] = A[col];
      A[col] = tmp;
    }
    const div = A[col][col];
    for (let k = col; k <= 8; k += 1) A[col][k] /= div;
    for (let row = 0; row < 8; row += 1) {
      if (row === col) continue;
      const f = A[row][col];
      if (f === 0) continue;
      for (let k = col; k <= 8; k += 1) A[row][k] -= f * A[col][k];
    }
  }
  return A.map((row) => row[8]);
}

/** 用单应矩阵映射一个点。 */
export function mapPoint(h: number[], x: number, y: number): [number, number] {
  const den = h[6] * x + h[7] * y + 1;
  const d = Math.abs(den) < 1e-9 ? 1e-9 : den;
  return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d];
}

/** 根据四角估算矫正后矩形尺寸（像素）。 */
export function quadSize(corners: [QuadPoint, QuadPoint, QuadPoint, QuadPoint], width: number, height: number): { width: number; height: number } {
  const pts = corners.map((p) => ({ x: clamp(p.x, 0, 1) * width, y: clamp(p.y, 0, 1) * height }));
  const dist = (a: QuadPoint, b: QuadPoint) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = Math.max(dist(pts[0], pts[1]), dist(pts[3], pts[2]));
  const h = Math.max(dist(pts[0], pts[3]), dist(pts[1], pts[2]));
  return { width: Math.max(8, Math.round(w)), height: Math.max(8, Math.round(h)) };
}

export function warpPerspective(source: HTMLCanvasElement, options: PerspectiveOptions): HTMLCanvasElement {
  const width = source.width;
  const height = source.height;
  const corners = options.corners.map((p) => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) })) as [QuadPoint, QuadPoint, QuadPoint, QuadPoint];
  const area = Math.abs(
    ((corners[1].x - corners[0].x) * (corners[2].y - corners[0].y) - (corners[2].x - corners[0].x) * (corners[1].y - corners[0].y) +
      (corners[2].x - corners[0].x) * (corners[3].y - corners[0].y) - (corners[3].x - corners[0].x) * (corners[2].y - corners[0].y)) / 2,
  );
  if (area < 0.005) throw new OradrawError('UNSUPPORTED', '选区过小或四点共线，请重新调整四角');
  const size = quadSize(corners, width, height);
  if (size.width > MAX_SIDE || size.height > MAX_SIDE) {
    throw new OradrawError('TOO_LARGE', `矫正后的尺寸 ${size.width}×${size.height} 超过 ${MAX_SIDE}px 上限`);
  }
  const W = size.width;
  const H = size.height;
  const srcPts = corners.map((p) => ({ x: p.x * width, y: p.y * height }));
  const dstPts: QuadPoint[] = [
    { x: 0, y: 0 },
    { x: W, y: 0 },
    { x: W, y: H },
    { x: 0, y: H },
  ];
  const h = solveHomography(dstPts, srcPts);
  if (!h) throw new OradrawError('UNSUPPORTED', '无法计算透视变换，请重新调整四角');

  const srcCanvas = cloneCanvas(source);
  const srcCtx = get2d(srcCanvas, true);
  const srcData = srcCtx.getImageData(0, 0, width, height).data;
  const out = createCanvas(W, H);
  const octx = get2d(out, true);
  const outImg = octx.createImageData(W, H);
  const od = outImg.data;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const [sx, sy] = mapPoint(h, x + 0.5, y + 0.5);
      const o = (y * W + x) * 4;
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) {
        od[o + 3] = 0;
        continue;
      }
      for (let c = 0; c < 4; c += 1) od[o + c] = sampleChannel(srcData, width, height, sx - 0.5, sy - 0.5, c);
      od[o + 3] = 255;
    }
  }

  if (options.effect !== 'none') {
    const n = W * H;
    const luma = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      luma[i] = 0.2126 * od[o] + 0.7152 * od[o + 1] + 0.0722 * od[o + 2];
    }
    const whiten = clamp(options.whiten ?? 60, 0, 100);
    const contrast = clamp(options.contrast ?? 50, 0, 100);
    let bgLuma: Uint8ClampedArray | null = null;
    if (whiten > 0) {
      const radius = clamp(Math.round(Math.min(W, H) / 14), 4, 80);
      bgLuma = boxBlurChannel(boxBlurChannel(luma, W, H, radius), W, H, radius);
    }
    const gainAt = (i: number): number => {
      if (!bgLuma) return 1;
      const bg = Math.max(12, bgLuma[i]);
      const ratio = clamp((luma[i] / bg) * 1.18, 0.55, 2.4);
      return 1 + (ratio - 1) * (whiten / 100);
    };
    const cFactor = 1 + (contrast / 100) * 1.3;
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      if (od[o + 3] === 0) continue;
      if (options.effect === 'enhance') {
        const gain = gainAt(i);
        for (let c = 0; c < 3; c += 1) {
          const v = od[o + c] * gain;
          od[o + c] = clamp((v - 128) * cFactor + 128 + (contrast > 0 ? 0 : 0), 0, 255);
        }
      } else if (options.effect === 'gray') {
        const gain = gainAt(i);
        const v = clamp((luma[i] * gain - 128) * cFactor + 128 + (whiten / 100) * 26, 0, 255);
        od[o] = v;
        od[o + 1] = v;
        od[o + 2] = v;
      } else {
        const gain = gainAt(i);
        const v = clamp((luma[i] * gain - 128) * cFactor + 128 + (whiten / 100) * 30, 0, 255);
        const bw = v > 150 ? 255 : 22;
        od[o] = bw;
        od[o + 1] = bw;
        od[o + 2] = bw;
      }
    }
  }
  octx.putImageData(outImg, 0, 0);
  return out;
}

/* ============================================================
   简易背景移除（纯色/干净背景）
   ============================================================ */

export function keyOutBackground(source: HTMLCanvasElement, tolerance = 28, feather = 2): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = cloneCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sc = 0;
  for (let x = 0; x < w; x += 1) {
    for (const y of [0, Math.floor(h / 2), h - 1]) {
      const o = (y * w + x) * 4;
      sr += d[o];
      sg += d[o + 1];
      sb += d[o + 2];
      sc += 1;
    }
  }
  for (let y = 0; y < h; y += 1) {
    for (const x of [0, Math.floor(w / 2), w - 1]) {
      const o = (y * w + x) * 4;
      sr += d[o];
      sg += d[o + 1];
      sb += d[o + 2];
      sc += 1;
    }
  }
  const mean: RGB = [sr / sc, sg / sc, sb / sc];
  const tol = clamp(tolerance, 1, 100);
  const threshold = 10 + tol * 2.0;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qh = 0;
  let qt = 0;
  const push = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    const o = idx * 4;
    const dist = Math.hypot(d[o] - mean[0], d[o + 1] - mean[1], d[o + 2] - mean[2]);
    if (dist > threshold) return;
    queue[qt] = idx;
    qt += 1;
  };
  for (let x = 0; x < w; x += 1) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    push(0, y);
    push(w - 1, y);
  }
  while (qh < qt) {
    const idx = queue[qh];
    qh += 1;
    d[idx * 4 + 3] = 0;
    const x = idx % w;
    const y = (idx / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  // 透明度羽化，减轻边缘锯齿
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i += 1) alpha[i] = d[i * 4 + 3];
  const soft = boxBlurChannel(alpha, w, h, Math.max(1, Math.round(feather)));
  for (let i = 0; i < w * h; i += 1) d[i * 4 + 3] = visited[i] ? Math.max(0, soft[i] - 26) : soft[i];
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   背景虚化
   ============================================================ */

export interface FocusPoint {
  x: number;
  y: number;
  /** 清晰区域半径占短边比例（0.1–0.9） */
  radius: number;
}

export function blurBackgroundRadial(source: HTMLCanvasElement, focus: FocusPoint, blurRadius: number): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = createCanvas(w, h);
  const octx = get2d(out);
  drawBlurredCover(octx, source, w, h, Math.max(1, blurRadius));
  const r = clamp(focus.radius, 0.05, 1) * Math.min(w, h);
  const cx = clamp(focus.x, 0, 1) * w;
  const cy = clamp(focus.y, 0, 1) * h;
  const sharp = cloneCanvas(source);
  const sctx = get2d(sharp);
  sctx.globalCompositeOperation = 'destination-in';
  const grad = sctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, w, h);
  octx.drawImage(sharp, 0, 0);
  return out;
}

export function blurBehindSubject(source: HTMLCanvasElement, subject: HTMLCanvasElement, blurRadius: number): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = createCanvas(w, h);
  const octx = get2d(out);
  drawBlurredCover(octx, source, w, h, Math.max(1, blurRadius));
  octx.drawImage(subject, 0, 0, subject.width, subject.height, 0, 0, w, h);
  return out;
}

/* ============================================================
   证件照 / 打印排版 / 白底图
   ============================================================ */

export interface IdPhotoOptions {
  width: number;
  height: number;
  background: string;
  /** 人物高度占画布高度百分比（40–150） */
  scale: number;
  /** 水平偏移 -100–100（% 半画布） */
  offsetX: number;
  /** 垂直偏移 -100–100（% 半画布） */
  offsetY: number;
}

export const ID_PHOTO_SPECS = [
  { id: 'one', width: 295, height: 413 },
  { id: 'two', width: 413, height: 579 },
  { id: 'small2', width: 413, height: 531 },
  { id: 'passport', width: 390, height: 567 },
] as const;

/** 把透明主体合成到纯色背景的证件照画布。 */
export function composeIdPhoto(subject: HTMLCanvasElement, options: IdPhotoOptions): HTMLCanvasElement {
  const W = Math.max(32, Math.round(options.width));
  const H = Math.max(32, Math.round(options.height));
  const out = createCanvas(W, H);
  const ctx = get2d(out);
  ctx.fillStyle = options.background || '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const sctx = get2d(subject, true);
  const sdata = sctx.getImageData(0, 0, subject.width, subject.height).data;
  const box = bboxOfAlpha(sdata, subject.width, subject.height, 20) ?? {
    x: 0,
    y: 0,
    w: subject.width,
    h: subject.height,
  };
  const scale = clamp(options.scale, 20, 200) / 100;
  const targetH = H * scale;
  const k = targetH / box.h;
  const dw = box.w * k;
  const dh = targetH;
  const dx = (W - dw) / 2 + (clamp(options.offsetX, -100, 100) / 100) * W * 0.5;
  const dy = (H - dh) / 2 + (clamp(options.offsetY, -100, 100) / 100) * H * 0.5;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(subject, box.x, box.y, box.w, box.h, dx, dy, dw, dh);
  return out;
}

export interface PrintSheetOptions {
  sheetWidth?: number;
  sheetHeight?: number;
  gap?: number;
  margin?: number;
  background?: string;
}

/** 把单张证件照在相纸上网格排版，返回画布与可放张数。 */
export function composePrintSheet(photo: HTMLCanvasElement, options: PrintSheetOptions = {}): { canvas: HTMLCanvasElement; count: number; cols: number; rows: number } {
  const W = Math.round(options.sheetWidth ?? 1800);
  const H = Math.round(options.sheetHeight ?? 1200);
  const gap = Math.round(options.gap ?? 24);
  const margin = Math.round(options.margin ?? 40);
  const pw = photo.width;
  const ph = photo.height;
  const cols = Math.max(1, Math.floor((W - margin * 2 + gap) / (pw + gap)));
  const rows = Math.max(1, Math.floor((H - margin * 2 + gap) / (ph + gap)));
  const out = createCanvas(W, H);
  const ctx = get2d(out);
  ctx.fillStyle = options.background ?? '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const gridW = cols * pw + (cols - 1) * gap;
  const gridH = rows * ph + (rows - 1) * gap;
  const sx = Math.round((W - gridW) / 2);
  const sy = Math.round((H - gridH) / 2);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.drawImage(photo, sx + c * (pw + gap), sy + r * (ph + gap));
    }
  }
  return { canvas: out, count: cols * rows, cols, rows };
}

export interface ProductShotOptions {
  /** 输出边长（0 = 按主体外框自适应） */
  size: number;
  /** 留白占边长百分比 0–40 */
  padding: number;
  background: string;
  /** 投影强度 0–100 */
  shadow: number;
}

/** 电商白底图：主体居中、四周留白、底部柔和投影。 */
export function composeProductShot(subject: HTMLCanvasElement, options: ProductShotOptions): HTMLCanvasElement {
  const sctx = get2d(subject, true);
  const sdata = sctx.getImageData(0, 0, subject.width, subject.height).data;
  const box = bboxOfAlpha(sdata, subject.width, subject.height, 16) ?? {
    x: 0,
    y: 0,
    w: subject.width,
    h: subject.height,
  };
  const padPct = clamp(options.padding, 0, 40) / 100;
  let side = Math.round(options.size);
  if (!side || side <= 0) {
    const content = Math.max(box.w, box.h);
    side = Math.round(content / Math.max(0.2, 1 - padPct * 2));
  }
  side = clamp(side, 64, MAX_SIDE);
  const W = side;
  const H = side;
  const out = createCanvas(W, H);
  const ctx = get2d(out);
  ctx.fillStyle = options.background || '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const inner = side * (1 - padPct * 2);
  const k = Math.min(inner / box.w, inner / box.h);
  const dw = box.w * k;
  const dh = box.h * k;
  const dx = (W - dw) / 2;
  const dy = (H - dh) / 2;

  const shadow = clamp(options.shadow, 0, 100) / 100;
  if (shadow > 0) {
    const sil = createCanvas(subject.width, subject.height);
    const silCtx = get2d(sil);
    silCtx.drawImage(subject, 0, 0);
    silCtx.globalCompositeOperation = 'source-in';
    silCtx.fillStyle = '#0b111e';
    silCtx.fillRect(0, 0, sil.width, sil.height);
    const blur = Math.max(4, side * 0.022);
    ctx.save();
    ctx.filter = `blur(${blur}px)`;
    ctx.globalAlpha = shadow * 0.34;
    const offY = dh * 0.055;
    ctx.drawImage(sil, box.x, box.y, box.w, box.h, dx, dy + offY, dw, dh);
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(subject, box.x, box.y, box.w, box.h, dx, dy, dw, dh);
  return out;
}

/* ============================================================
   局部调整（画笔蒙版）
   ============================================================ */

export interface MaskStroke {
  points: { x: number; y: number }[];
  /** 笔刷半径占短边比例 */
  radius: number;
  erase?: boolean;
}

export interface LocalAdjustOptions {
  brightness: number;
  contrast: number;
  saturation: number;
  /** 模糊半径（px）0–60 */
  blur: number;
  /** 羽化半径占短边比例（0–0.1） */
  feather: number;
}

export const DEFAULT_LOCAL_ADJUST: LocalAdjustOptions = {
  brightness: 18,
  contrast: 10,
  saturation: 15,
  blur: 0,
  feather: 0.02,
};

/** 把归一化笔画渲染成原尺寸蒙版（白色为作用区域）。 */
export function renderStrokeMask(width: number, height: number, strokes: MaskStroke[]): HTMLCanvasElement {
  const mask = createCanvas(width, height);
  const ctx = get2d(mask);
  const minSide = Math.min(width, height);
  for (const stroke of strokes) {
    const r = Math.max(1, clamp(stroke.radius, 0.003, 0.6) * minSide);
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const pts = stroke.points;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      const cx = clamp(p.x, 0, 1) * width;
      const cy = clamp(p.y, 0, 1) * height;
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (i > 0) {
        const prev = pts[i - 1];
        const px = clamp(prev.x, 0, 1) * width;
        const py = clamp(prev.y, 0, 1) * height;
        const dist = Math.hypot(cx - px, cy - py);
        const steps = Math.floor(dist / Math.max(1, r * 0.4));
        for (let s = 1; s < steps; s += 1) {
          const t = s / steps;
          ctx.moveTo(px + (cx - px) * t + r, py + (cy - py) * t);
          ctx.arc(px + (cx - px) * t, py + (cy - py) * t, r, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  return mask;
}

/** 只在蒙版覆盖区域内应用亮度/对比度/饱和度/模糊调整，蒙版边缘做羽化。 */
export function applyLocalAdjust(source: HTMLCanvasElement, mask: HTMLCanvasElement, options: Partial<LocalAdjustOptions> = {}): HTMLCanvasElement {
  const opts: LocalAdjustOptions = {
    brightness: clamp(Math.round(options.brightness ?? DEFAULT_LOCAL_ADJUST.brightness), -100, 100),
    contrast: clamp(Math.round(options.contrast ?? DEFAULT_LOCAL_ADJUST.contrast), -100, 100),
    saturation: clamp(Math.round(options.saturation ?? DEFAULT_LOCAL_ADJUST.saturation), -100, 100),
    blur: clamp(Math.round(options.blur ?? DEFAULT_LOCAL_ADJUST.blur), 0, 60),
    feather: clamp(options.feather ?? DEFAULT_LOCAL_ADJUST.feather, 0, 0.1),
  };
  const w = source.width;
  const h = source.height;
  const out = cloneCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;

  const mctx = get2d(mask, true);
  const mdata = mctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 1) alpha[i] = mdata[i * 4 + 3];
  const featherPx = Math.round(opts.feather * Math.min(w, h));
  const soft = featherPx > 0 ? boxBlurChannel(alpha, w, h, featherPx) : alpha;

  const { r, g, b } = splitChannels(d, n);
  let br = r;
  let bg = g;
  let bb = b;
  if (opts.blur > 0) {
    br = boxBlurChannel(r, w, h, opts.blur);
    bg = boxBlurChannel(g, w, h, opts.blur);
    bb = boxBlurChannel(b, w, h, opts.blur);
  }
  const bk = (opts.brightness / 100) * 90;
  const ck = 1 + opts.contrast / 100;
  const sk = 1 + opts.saturation / 100;
  for (let i = 0; i < n; i += 1) {
    const m = soft[i] / 255;
    if (m <= 0) continue;
    const o = i * 4;
    let rr = d[o] + bk;
    let gg = d[o + 1] + bk;
    let bvv = d[o + 2] + bk;
    rr = (rr - 128) * ck + 128;
    gg = (gg - 128) * ck + 128;
    bvv = (bvv - 128) * ck + 128;
    if (sk !== 1) {
      const l = 0.2126 * rr + 0.7152 * gg + 0.0722 * bvv;
      rr = l + (rr - l) * sk;
      gg = l + (gg - l) * sk;
      bvv = l + (bvv - l) * sk;
    }
    if (opts.blur > 0) {
      rr = rr + (br[i] - rr) * 0.85;
      gg = gg + (bg[i] - gg) * 0.85;
      bvv = bvv + (bb[i] - bvv) * 0.85;
    }
    d[o] = d[o] + (rr - d[o]) * m;
    d[o + 1] = d[o + 1] + (gg - d[o + 1]) * m;
    d[o + 2] = d[o + 2] + (bvv - d[o + 2]) * m;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}
