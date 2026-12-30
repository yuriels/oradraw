import { clamp } from './format';
import { createCanvas, get2d } from './canvas';
import { hexToRgb } from './color';
import { renderStrokeMask } from './retouch';
import type { MaskStroke } from './retouch';
import { hslToRgb, rgbToHsl } from './hsl';

/* ============================================================
   通用工具
   ============================================================ */

function parseHex(hex: string, fallback: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const rgb = hexToRgb(hex);
  return rgb ? rgb : fallback;
}

function copyCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const out = createCanvas(source.width, source.height);
  get2d(out).drawImage(source, 0, 0);
  return out;
}

/* ============================================================
   改色换色
   ============================================================ */

export interface RGBColor {
  r: number;
  g: number;
  b: number;
}

export interface RecolorOptions {
  target: RGBColor;
  /** 颜色容差 1–100 */
  tolerance: number;
  /** 色相偏移 -180–180 */
  hue: number;
  /** 饱和度偏移 -100–100 */
  saturation: number;
  /** 明度偏移 -100–100 */
  lightness: number;
}

export const DEFAULT_RECOLOR: RecolorOptions = {
  target: { r: 200, g: 60, b: 60 },
  tolerance: 30,
  hue: 120,
  saturation: 0,
  lightness: 0,
};

/** 取画布上归一化坐标附近（默认 7×7）不透明像素的平均色。 */
export function sampleCanvasColor(source: HTMLCanvasElement, nx: number, ny: number, radius = 3): RGBColor {
  const w = source.width;
  const h = source.height;
  if (w <= 0 || h <= 0) return { r: 128, g: 128, b: 128 };
  const cx = clamp(Math.round(nx * (w - 1)), 0, w - 1);
  const cy = clamp(Math.round(ny * (h - 1)), 0, h - 1);
  const data = get2d(source, true).getImageData(0, 0, w, h).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = cy - radius; y <= cy + radius; y += 1) {
    if (y < 0 || y >= h) continue;
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      if (x < 0 || x >= w) continue;
      const o = (y * w + x) * 4;
      if (data[o + 3] < 16) continue;
      r += data[o];
      g += data[o + 1];
      b += data[o + 2];
      n += 1;
    }
  }
  if (n === 0) return { r: 128, g: 128, b: 128 };
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}

/** 在像素数组上就地执行改色：与目标色距离在容差内的像素按权重平移 HSL。 */
export function recolorPixels(data: Uint8ClampedArray, options: RecolorOptions): void {
  const target = options.target;
  const tol = clamp(options.tolerance, 1, 100);
  const soft = Math.max(4, tol * 0.45);
  const reach = tol + soft;
  const hueShift = clamp(options.hue, -180, 180);
  const satMul = 1 + clamp(options.saturation, -100, 100) / 100;
  const lightShift = (clamp(options.lightness, -100, 100) / 100) * 0.5;
  for (let o = 0; o < data.length; o += 4) {
    const a = data[o + 3];
    if (a === 0) continue;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const dr = r - target.r;
    const dg = g - target.g;
    const db = b - target.b;
    const dPct = (Math.sqrt((dr * dr + dg * dg + db * db) / 3) / 255) * 100;
    if (dPct >= reach) continue;
    const weight = dPct <= tol ? 1 : (reach - dPct) / soft;
    const [h, s, l] = rgbToHsl(r, g, b);
    const [nr, ng, nb] = hslToRgb(h + hueShift, clamp(s * satMul, 0, 1), clamp(l + lightShift, 0, 1));
    data[o] = r + (nr - r) * weight;
    data[o + 1] = g + (ng - g) * weight;
    data[o + 2] = b + (nb - b) * weight;
  }
}

export function recolorCanvas(source: HTMLCanvasElement, options: RecolorOptions): HTMLCanvasElement {
  const out = copyCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  recolorPixels(img.data, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   红眼修复
   ============================================================ */

/** 点坐标归一化；radius 为短边占比。 */
export interface RedEyePoint {
  x: number;
  y: number;
  radius: number;
}

export function isRedEyePixel(r: number, g: number, b: number): boolean {
  return r > 70 && r > g * 1.35 + 8 && r > b * 1.35 + 8;
}

/** 纠正指定圆点内的红色瞳孔像素（保留透明度）。 */
export function correctRedEyePixels(data: Uint8ClampedArray, w: number, h: number, points: RedEyePoint[]): void {
  if (w <= 0 || h <= 0 || points.length === 0) return;
  const minSide = Math.min(w, h);
  for (const point of points) {
    const cx = point.x * w;
    const cy = point.y * h;
    const R = Math.max(2, point.radius * minSide);
    const x0 = Math.max(0, Math.floor(cx - R));
    const x1 = Math.min(w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R));
    const y1 = Math.min(h - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d >= R) continue;
        const o = (y * w + x) * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        if (!isRedEyePixel(r, g, b)) continue;
        const weight = clamp((1 - d / R) * 1.6, 0, 1);
        const target = (g + b) / 2;
        const nr = target * 0.92 + r * 0.08;
        const ng = g * 0.94 + target * 0.06;
        const nb = b * 0.94 + target * 0.06;
        data[o] = r + (nr - r) * weight;
        data[o + 1] = g + (ng - g) * weight;
        data[o + 2] = b + (nb - b) * weight;
      }
    }
  }
}

export function redEyeCanvas(source: HTMLCanvasElement, points: RedEyePoint[]): HTMLCanvasElement {
  const out = copyCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  correctRedEyePixels(img.data, out.width, out.height, points);
  ctx.putImageData(img, 0, 0);
  return out;
}

/** 扫描画布中的偏红连通区域，返回可能是红眼的中心点（最多 max 个）。 */
export function detectRedEyes(source: HTMLCanvasElement, max = 4): RedEyePoint[] {
  const w0 = source.width;
  const h0 = source.height;
  if (w0 <= 0 || h0 <= 0) return [];
  const scale = Math.min(1, 480 / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const small = createCanvas(w, h);
  const sctx = get2d(small, true);
  sctx.drawImage(source, 0, 0, w, h);
  const data = sctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const seen = new Uint8Array(n);
  const red = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    if (data[o + 3] > 32 && isRedEyePixel(data[o], data[o + 1], data[o + 2])) red[i] = 1;
  }
  const total = n;
  const minArea = Math.max(3, Math.round(total * 0.00002));
  const maxArea = Math.round(total * 0.04);
  const found: { area: number; x: number; y: number; r: number }[] = [];
  const queue = new Int32Array(n);
  for (let start = 0; start < n; start += 1) {
    if (!red[start] || seen[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    let area = 0;
    let sx = 0;
    let sy = 0;
    while (head < tail) {
      const i = queue[head++];
      const x = i % w;
      const y = (i - x) / w;
      area += 1;
      sx += x;
      sy += y;
      if (x > 0 && red[i - 1] && !seen[i - 1]) {
        seen[i - 1] = 1;
        queue[tail++] = i - 1;
      }
      if (x < w - 1 && red[i + 1] && !seen[i + 1]) {
        seen[i + 1] = 1;
        queue[tail++] = i + 1;
      }
      if (y > 0 && red[i - w] && !seen[i - w]) {
        seen[i - w] = 1;
        queue[tail++] = i - w;
      }
      if (y < h - 1 && red[i + w] && !seen[i + w]) {
        seen[i + w] = 1;
        queue[tail++] = i + w;
      }
    }
    if (area >= minArea && area <= maxArea) {
      const cx = sx / area;
      const cy = sy / area;
      found.push({ area, x: cx / w, y: cy / h, r: (Math.sqrt(area / Math.PI) / Math.min(w, h)) * 1.9 });
    }
  }
  found.sort((a, b) => b.area - a.area);
  return found.slice(0, Math.max(0, max)).map((f) => ({ x: f.x, y: f.y, radius: clamp(f.r, 0.012, 0.09) }));
}

/* ============================================================
   双色调 / 渐变映射
   ============================================================ */

export interface GradientPreset {
  id: string;
  stops: string[];
}

export const GRADIENT_PRESETS: GradientPreset[] = [
  { id: 'ink', stops: ['#0b1224', '#0c8795', '#f0de45'] },
  { id: 'mono', stops: ['#0a0a0a', '#808080', '#ffffff'] },
  { id: 'sunset', stops: ['#1b1035', '#c2410c', '#fde68a'] },
  { id: 'cyan', stops: ['#04121f', '#0e7490', '#a5f3fc'] },
  { id: 'sepia', stops: ['#1c120a', '#8b5e34', '#f5e6c8'] },
  { id: 'neon', stops: ['#140a2e', '#7c3aed', '#22d3ee'] },
  { id: 'rose', stops: ['#2a0a18', '#be185d', '#fbcfe8'] },
  { id: 'amber', stops: ['#1a1206', '#b45309', '#fef3c7'] },
];

/** 根据色标生成 256 级 RGB 映射表（768 字节）。 */
export function buildGradientLut(stops: string[], size = 256): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(size * 3);
  const colors = (stops.length >= 2 ? stops : [stops[0] ?? '#000000', '#ffffff']).map((s) => parseHex(s));
  if (colors.length < 2) colors.push([255, 255, 255]);
  for (let i = 0; i < size; i += 1) {
    const t = size === 1 ? 0 : i / (size - 1);
    const p = t * (colors.length - 1);
    const seg = Math.min(colors.length - 2, Math.floor(p));
    const f = p - seg;
    const c0 = colors[seg];
    const c1 = colors[seg + 1];
    lut[i * 3] = c0[0] + (c1[0] - c0[0]) * f;
    lut[i * 3 + 1] = c0[1] + (c1[1] - c0[1]) * f;
    lut[i * 3 + 2] = c0[2] + (c1[2] - c0[2]) * f;
  }
  return lut;
}

export interface GradientMapOptions {
  stops: string[];
  /** 反相：把亮部映射到渐变的暗端 */
  invert?: boolean;
  /** 与原图混合比例 0–100 */
  mix?: number;
}

/** 把灰阶亮度通过 LUT 映射为渐变颜色（就地修改）。 */
export function gradientMapPixels(
  data: Uint8ClampedArray,
  lut: Uint8ClampedArray,
  invert = false,
  mix = 1,
): void {
  const k = clamp(mix, 0, 1);
  const levels = lut.length / 3;
  for (let o = 0; o < data.length; o += 4) {
    if (data[o + 3] === 0) continue;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    let luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (invert) luma = 255 - luma;
    const idx = clamp(Math.round((luma / 255) * (levels - 1)), 0, levels - 1);
    data[o] = r + (lut[idx * 3] - r) * k;
    data[o + 1] = g + (lut[idx * 3 + 1] - g) * k;
    data[o + 2] = b + (lut[idx * 3 + 2] - b) * k;
  }
}

export function gradientMapCanvas(source: HTMLCanvasElement, options: GradientMapOptions): HTMLCanvasElement {
  const out = copyCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const lut = buildGradientLut(options.stops);
  gradientMapPixels(img.data, lut, Boolean(options.invert), clamp((options.mix ?? 100) / 100, 0, 1));
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   仿色（参考图调色）
   ============================================================ */

export interface ColorStats {
  mean: [number, number, number];
  std: [number, number, number];
  lumaMean: number;
  lumaStd: number;
  count: number;
}

export function computeColorStatsFromPixels(data: Uint8ClampedArray, alphaThreshold = 16): ColorStats {
  let n = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sl = 0;
  let sr2 = 0;
  let sg2 = 0;
  let sb2 = 0;
  let sl2 = 0;
  const step = Math.max(1, Math.floor(data.length / 4 / 120000));
  for (let p = 0; p < data.length / 4; p += step) {
    const o = p * 4;
    if (data[o + 3] < alphaThreshold) continue;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    n += 1;
    sr += r;
    sg += g;
    sb += b;
    sl += l;
    sr2 += r * r;
    sg2 += g * g;
    sb2 += b * b;
    sl2 += l * l;
  }
  if (n === 0) {
    return { mean: [128, 128, 128], std: [1, 1, 1], lumaMean: 128, lumaStd: 1, count: 0 };
  }
  const mean: [number, number, number] = [sr / n, sg / n, sb / n];
  const lumaMean = sl / n;
  const std: [number, number, number] = [
    Math.sqrt(Math.max(0, sr2 / n - mean[0] * mean[0])),
    Math.sqrt(Math.max(0, sg2 / n - mean[1] * mean[1])),
    Math.sqrt(Math.max(0, sb2 / n - mean[2] * mean[2])),
  ];
  const lumaStd = Math.sqrt(Math.max(0, sl2 / n - lumaMean * lumaMean));
  return { mean, std, lumaMean, lumaStd, count: n };
}

export function computeColorStats(source: HTMLCanvasElement): ColorStats {
  if (source.width <= 0 || source.height <= 0) {
    return { mean: [128, 128, 128], std: [1, 1, 1], lumaMean: 128, lumaStd: 1, count: 0 };
  }
  const data = get2d(source, true).getImageData(0, 0, source.width, source.height).data;
  return computeColorStatsFromPixels(data);
}

/** Reinhard 颜色迁移：把目标图的 RGB 均值与标准差对齐到参考图（就地修改）。 */
export function matchColorPixels(
  data: Uint8ClampedArray,
  target: ColorStats,
  reference: ColorStats,
  strength = 0.8,
): void {
  const k = clamp(strength, 0, 1);
  if (k <= 0) return;
  const gain: [number, number, number] = [0, 1, 2].map((c) => {
    const sx = Math.max(4, target.std[c]);
    return Math.min(2.6, Math.max(0.35, reference.std[c] / sx));
  }) as [number, number, number];
  for (let o = 0; o < data.length; o += 4) {
    if (data[o + 3] === 0) continue;
    for (let c = 0; c < 3; c += 1) {
      const v = data[o + c];
      const full = (v - target.mean[c]) * gain[c] + reference.mean[c];
      data[o + c] = v + (full - v) * k;
    }
  }
}

export function matchColorCanvas(source: HTMLCanvasElement, reference: HTMLCanvasElement, strength = 0.8): HTMLCanvasElement {
  const out = copyCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const targetStats = computeColorStatsFromPixels(img.data);
  const refStats = computeColorStats(reference);
  matchColorPixels(img.data, targetStats, refStats, strength);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   抠图边缘精修
   ============================================================ */

export interface MatteOptions {
  /** 收缩（正）或扩张（负），单位像素 -20–20 */
  shrink: number;
  /** 羽化半径（像素）0–20 */
  feather: number;
  /** 去白边 / 色边强度 0–100 */
  decontaminate: number;
}

export const DEFAULT_MATTE: MatteOptions = { shrink: 0, feather: 2, decontaminate: 60 };

function slideMinMax(src: Float32Array, w: number, h: number, r: number, horizontal: boolean, isMin: boolean): Float32Array {
  const n = w * h;
  const out = new Float32Array(n);
  const len = horizontal ? w : h;
  const lines = horizontal ? h : w;
  const deque = new Int32Array(len);
  for (let line = 0; line < lines; line += 1) {
    let head = 0;
    let tail = 0;
    const idx = (k: number) => (horizontal ? line * w + k : k * w + line);
    for (let k = 0; k < len + r; k += 1) {
      if (k < len) {
        const v = src[idx(k)];
        while (tail > head) {
          const back = src[idx(deque[tail - 1])];
          if (isMin ? v <= back : v >= back) tail -= 1;
          else break;
        }
        deque[tail++] = k;
      }
      const center = k - r;
      if (center >= 0) {
        while (deque[head] < center - r) head += 1;
        out[idx(center)] = src[idx(deque[head])];
      }
      if (head === tail) head = tail = 0;
    }
  }
  return out;
}

function boxBlurFloat(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r <= 0) return src;
  const n = w * h;
  const tmp = new Float32Array(n);
  const out = new Float32Array(n);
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

/** 就地精修透明图的 alpha 边缘并去除边缘残留的背景色。 */
export function refineMattePixels(data: Uint8ClampedArray, w: number, h: number, options: MatteOptions): void {
  const n = w * h;
  if (n <= 0) return;
  let alpha: Float32Array = new Float32Array(n);
  for (let i = 0; i < n; i += 1) alpha[i] = data[i * 4 + 3];

  const shrink = clamp(Math.round(options.shrink), -20, 20);
  if (shrink !== 0) {
    const r = Math.abs(shrink);
    const isMin = shrink > 0;
    const passH = slideMinMax(alpha, w, h, r, true, isMin);
    alpha = slideMinMax(passH, w, h, r, false, isMin);
  }
  const feather = clamp(Math.round(options.feather), 0, 20);
  if (feather > 0) {
    alpha = boxBlurFloat(alpha, w, h, feather);
    if (feather >= 2) alpha = boxBlurFloat(alpha, w, h, Math.max(1, Math.round(feather / 2)));
  }

  const strength = clamp(options.decontaminate, 0, 100) / 100;
  if (strength > 0) {
    const srcR = new Float32Array(n);
    const srcG = new Float32Array(n);
    const srcB = new Float32Array(n);
    // 已知区域：精修后仍不透明（alpha ≥ 235）的像素；其余为待扩散区域。
    const state = new Uint8Array(n); // 1 = 已知，2 = 已入队，0 = 未处理
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      srcR[i] = data[o];
      srcG[i] = data[o + 1];
      srcB[i] = data[o + 2];
      if (alpha[i] >= 235) state[i] = 1;
    }
    let frontier: number[] = [];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (state[i] !== 0) continue;
        const touch =
          (x > 0 && state[i - 1] === 1) ||
          (x < w - 1 && state[i + 1] === 1) ||
          (y > 0 && state[i - w] === 1) ||
          (y < h - 1 && state[i + w] === 1);
        if (touch) {
          state[i] = 2;
          frontier.push(i);
        }
      }
    }
    for (let depth = 0; depth < 20 && frontier.length > 0; depth += 1) {
      const updated = new Float32Array(frontier.length * 3);
      for (let k = 0; k < frontier.length; k += 1) {
        const i = frontier[k];
        const x = i % w;
        const y = (i - x) / w;
        let r = 0;
        let g = 0;
        let b = 0;
        let c = 0;
        if (x > 0 && state[i - 1] === 1) {
          r += srcR[i - 1];
          g += srcG[i - 1];
          b += srcB[i - 1];
          c += 1;
        }
        if (x < w - 1 && state[i + 1] === 1) {
          r += srcR[i + 1];
          g += srcG[i + 1];
          b += srcB[i + 1];
          c += 1;
        }
        if (y > 0 && state[i - w] === 1) {
          r += srcR[i - w];
          g += srcG[i - w];
          b += srcB[i - w];
          c += 1;
        }
        if (y < h - 1 && state[i + w] === 1) {
          r += srcR[i + w];
          g += srcG[i + w];
          b += srcB[i + w];
          c += 1;
        }
        if (c > 0) {
          updated[k * 3] = r / c;
          updated[k * 3 + 1] = g / c;
          updated[k * 3 + 2] = b / c;
        }
      }
      for (let k = 0; k < frontier.length; k += 1) {
        const i = frontier[k];
        srcR[i] = updated[k * 3];
        srcG[i] = updated[k * 3 + 1];
        srcB[i] = updated[k * 3 + 2];
      }
      for (let k = 0; k < frontier.length; k += 1) {
        const i = frontier[k];
        state[i] = 1;
      }
      const next: number[] = [];
      for (let k = 0; k < frontier.length; k += 1) {
        const i = frontier[k];
        const x = i % w;
        const y = (i - x) / w;
        if (x > 0 && state[i - 1] === 0) {
          state[i - 1] = 2;
          next.push(i - 1);
        }
        if (x < w - 1 && state[i + 1] === 0) {
          state[i + 1] = 2;
          next.push(i + 1);
        }
        if (y > 0 && state[i - w] === 0) {
          state[i - w] = 2;
          next.push(i - w);
        }
        if (y < h - 1 && state[i + w] === 0) {
          state[i + w] = 2;
          next.push(i + w);
        }
      }
      frontier = next;
    }
    for (let i = 0; i < n; i += 1) {
      const o = i * 4;
      if (alpha[i] >= 234.5) continue;
      data[o] = data[o] + (srcR[i] - data[o]) * strength;
      data[o + 1] = data[o + 1] + (srcG[i] - data[o + 1]) * strength;
      data[o + 2] = data[o + 2] + (srcB[i] - data[o + 2]) * strength;
    }
  }

  for (let i = 0; i < n; i += 1) data[i * 4 + 3] = clamp(Math.round(alpha[i]), 0, 255);
}

export function refineMatteCanvas(source: HTMLCanvasElement, options: MatteOptions): HTMLCanvasElement {
  const out = copyCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  refineMattePixels(img.data, out.width, out.height, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   截图标注
   ============================================================ */

export type AnnotationType = 'arrow' | 'rect' | 'ellipse' | 'step' | 'text' | 'highlight' | 'blur' | 'mosaic';

export interface Annotation {
  type: AnnotationType;
  /** 归一化坐标 0–1 */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  /** 线宽 / 字号相对短边的比例（约 0.004–0.06） */
  size: number;
  text?: string;
}

export function normalizeRect(x1: number, y1: number, x2: number, y2: number): { x: number; y: number; w: number; h: number } {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

function luminanceOf(hex: string): number {
  const [r, g, b] = parseHex(hex, [255, 255, 255]);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** 在 ctx 上绘制标注；标注坐标按 w×h 归一化。传入 base 时模糊/马赛克从原图取样。 */
export function drawAnnotations(
  ctx: CanvasRenderingContext2D,
  annotations: Annotation[],
  w: number,
  h: number,
  base?: HTMLCanvasElement,
  preview = false,
): void {
  const minSide = Math.min(w, h);
  let stepIndex = 0;
  for (const a of annotations) {
    const lw = Math.max(1, a.size * minSide);
    const x1 = a.x1 * w;
    const y1 = a.y1 * h;
    const x2 = a.x2 * w;
    const y2 = a.y2 * h;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = a.color;
    ctx.fillStyle = a.color;
    ctx.lineWidth = lw;
    switch (a.type) {
      case 'arrow': {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len < 2) break;
        const headLen = Math.min(len * 0.45, Math.max(lw * 4.5, len * 0.22));
        const ang = Math.atan2(dy, dx);
        const spread = 0.52;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2 - Math.cos(ang) * lw * 0.4, y2 - Math.sin(ang) * lw * 0.4);
        ctx.moveTo(x2 - Math.cos(ang - spread) * headLen, y2 - Math.sin(ang - spread) * headLen);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2 - Math.cos(ang + spread) * headLen, y2 - Math.sin(ang + spread) * headLen);
        ctx.stroke();
        break;
      }
      case 'rect': {
        const r = normalizeRect(x1, y1, x2, y2);
        if (r.w < 2 || r.h < 2) break;
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        break;
      }
      case 'ellipse': {
        const r = normalizeRect(x1, y1, x2, y2);
        if (r.w < 2 || r.h < 2) break;
        ctx.beginPath();
        ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'highlight': {
        ctx.globalAlpha = 0.36;
        ctx.lineWidth = lw * 4.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        break;
      }
      case 'text': {
        const content = (a.text ?? '').trim();
        if (!content) break;
        const fs = Math.max(10, a.size * minSide * 4);
        ctx.font = `700 ${fs}px "Smiley Sans", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
        ctx.textBaseline = 'top';
        ctx.lineWidth = Math.max(2, fs * 0.14);
        ctx.strokeStyle = 'rgba(8, 12, 22, 0.55)';
        ctx.strokeText(content, x1, y1);
        ctx.fillStyle = a.color;
        ctx.fillText(content, x1, y1);
        break;
      }
      case 'step': {
        stepIndex += 1;
        const radius = Math.max(9, lw * 3.4);
        const cx = x1;
        const cy = y1;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = luminanceOf(a.color) > 150 ? '#0b1224' : '#ffffff';
        ctx.font = `700 ${Math.round(radius * 1.25)}px "Smiley Sans", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(stepIndex), cx, cy + radius * 0.04);
        break;
      }
      case 'blur':
      case 'mosaic': {
        const r = normalizeRect(x1, y1, x2, y2);
        if (r.w < 4 || r.h < 4) break;
        if (!base || preview) {
          ctx.setLineDash([Math.max(4, lw * 3), Math.max(3, lw * 2)]);
          ctx.lineWidth = Math.max(1.5, lw);
          ctx.strokeStyle = 'rgba(240, 222, 69, 0.95)';
          ctx.fillStyle = 'rgba(240, 222, 69, 0.12)';
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeRect(r.x, r.y, r.w, r.h);
          break;
        }
        ctx.beginPath();
        ctx.rect(r.x, r.y, r.w, r.h);
        ctx.clip();
        if (a.type === 'blur') {
          const blurPx = clamp(Math.min(r.w, r.h) * 0.07, 5, 36);
          ctx.filter = `blur(${blurPx}px)`;
          ctx.drawImage(base, 0, 0, w, h);
        } else {
          const cell = Math.max(5, Math.min(r.w, r.h) / 14);
          const tw = Math.max(1, Math.ceil(r.w / cell));
          const th = Math.max(1, Math.ceil(r.h / cell));
          const tiny = createCanvas(tw, th);
          const tctx = get2d(tiny);
          tctx.imageSmoothingEnabled = true;
          tctx.drawImage(base, r.x, r.y, r.w, r.h, 0, 0, tw, th);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(tiny, 0, 0, tw, th, r.x, r.y, r.w, r.h);
        }
        break;
      }
    }
    ctx.restore();
  }
}

export function annotateCanvas(source: HTMLCanvasElement, annotations: Annotation[]): HTMLCanvasElement {
  const out = copyCanvas(source);
  const ctx = get2d(out);
  drawAnnotations(ctx, annotations, out.width, out.height, source, false);
  return out;
}

/* ============================================================
   消除笔（简易版：局部纹理合成 + 扩散填充）
   ============================================================ */

function diffuseFill(
  w: number,
  h: number,
  mask: Uint8Array,
  rr: Float32Array,
  gg: Float32Array,
  bb: Float32Array,
  hole: number[],
  data: Uint8ClampedArray,
): void {
  const n = w * h;
  const state = new Uint8Array(n); // 1 = 已填充/已知，0 = 洞内未填
  for (let i = 0; i < n; i += 1) {
    if (!mask[i]) state[i] = 1;
  }
  let frontier: number[] = [];
  for (const i of hole) {
    const x = i % w;
    const y = (i - x) / w;
    const touch =
      (x > 0 && state[i - 1] === 1) ||
      (x < w - 1 && state[i + 1] === 1) ||
      (y > 0 && state[i - w] === 1) ||
      (y < h - 1 && state[i + w] === 1);
    if (touch) {
      state[i] = 2;
      frontier.push(i);
    }
  }
  while (frontier.length > 0) {
    const vals = new Float32Array(frontier.length * 3);
    for (let k = 0; k < frontier.length; k += 1) {
      const i = frontier[k];
      const x = i % w;
      const y = (i - x) / w;
      let r = 0;
      let g = 0;
      let b = 0;
      let c = 0;
      if (x > 0 && state[i - 1] === 1) {
        r += rr[i - 1];
        g += gg[i - 1];
        b += bb[i - 1];
        c += 1;
      }
      if (x < w - 1 && state[i + 1] === 1) {
        r += rr[i + 1];
        g += gg[i + 1];
        b += bb[i + 1];
        c += 1;
      }
      if (y > 0 && state[i - w] === 1) {
        r += rr[i - w];
        g += gg[i - w];
        b += bb[i - w];
        c += 1;
      }
      if (y < h - 1 && state[i + w] === 1) {
        r += rr[i + w];
        g += gg[i + w];
        b += bb[i + w];
        c += 1;
      }
      if (c === 0) {
        r = data[i * 4];
        g = data[i * 4 + 1];
        b = data[i * 4 + 2];
        c = 1;
      }
      vals[k * 3] = r / c;
      vals[k * 3 + 1] = g / c;
      vals[k * 3 + 2] = b / c;
    }
    for (let k = 0; k < frontier.length; k += 1) {
      const i = frontier[k];
      rr[i] = vals[k * 3];
      gg[i] = vals[k * 3 + 1];
      bb[i] = vals[k * 3 + 2];
      state[i] = 1;
    }
    const next: number[] = [];
    for (let k = 0; k < frontier.length; k += 1) {
      const i = frontier[k];
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0 && state[i - 1] === 0) {
        state[i - 1] = 2;
        next.push(i - 1);
      }
      if (x < w - 1 && state[i + 1] === 0) {
        state[i + 1] = 2;
        next.push(i + 1);
      }
      if (y > 0 && state[i - w] === 0) {
        state[i - w] = 2;
        next.push(i - w);
      }
      if (y < h - 1 && state[i + w] === 0) {
        state[i + w] = 2;
        next.push(i + w);
      }
    }
    frontier = next;
  }
}

/** 用周围纹理合成或扩散填充 mask 为 1 的像素（就地修改）。 */
export function inpaintPixels(data: Uint8ClampedArray, w: number, h: number, mask: Uint8Array): void {
  const n = w * h;
  if (n <= 0) return;
  const hole: number[] = [];
  let bx0 = w;
  let by0 = h;
  let bx1 = -1;
  let by1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (mask[i] !== 1) continue;
      hole.push(i);
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  }
  if (hole.length === 0) return;

  const rr = new Float32Array(n);
  const gg = new Float32Array(n);
  const bb = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    rr[i] = data[i * 4];
    gg[i] = data[i * 4 + 1];
    bb[i] = data[i * 4 + 2];
  }

  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  const pad = 10;
  const ex0 = Math.max(0, bx0 - pad);
  const ey0 = Math.max(0, by0 - pad);
  const ex1 = Math.min(w - 1, bx1 + pad);
  const ey1 = Math.min(h - 1, by1 + pad);
  const ring: number[] = [];
  for (let y = ey0; y <= ey1; y += 1) {
    for (let x = ex0; x <= ex1; x += 1) {
      const i = y * w + x;
      if (mask[i] !== 1) ring.push(i);
    }
  }
  const ringStep = Math.max(1, Math.floor(ring.length / 420));
  const samples: number[] = [];
  for (let k = 0; k < ring.length; k += ringStep) samples.push(ring[k]);

  const candidates: { dx: number; dy: number; score: number }[] = [];
  const tooBig = hole.length > n * 0.35;
  if (!tooBig && samples.length > 0) {
    const base = Math.max(bw, bh);
    const radii = [
      Math.max(8, Math.round(base * 0.75)),
      Math.max(12, base),
      Math.round(base * 1.5) + 14,
      Math.round(base * 2.2) + 22,
      Math.round(base * 3.2) + 32,
    ];
    const dirs = 16;
    const holeSampleStep = Math.max(1, Math.floor(hole.length / 600));
    const checkPixels: number[] = [];
    for (let k = 0; k < hole.length; k += holeSampleStep) checkPixels.push(hole[k]);
    for (let d = 0; d < dirs; d += 1) {
      const ang = (d / dirs) * Math.PI * 2 + 0.196;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      for (let ri = 0; ri < radii.length; ri += 1) {
        const dx = Math.round(ux * radii[ri]);
        const dy = Math.round(uy * radii[ri]);
        if (dx === 0 && dy === 0) continue;
        let valid = true;
        for (const i of checkPixels) {
          const x = (i % w) + dx;
          const y = Math.floor(i / w) + dy;
          if (x < 0 || y < 0 || x >= w || y >= h || mask[y * w + x] === 1) {
            valid = false;
            break;
          }
        }
        if (!valid) continue;
        let sum = 0;
        let cnt = 0;
        for (const i of samples) {
          const x = (i % w) + dx;
          const y = Math.floor(i / w) + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const j = y * w + x;
          if (mask[j] === 1) continue;
          const dr = rr[i] - rr[j];
          const dg = gg[i] - gg[j];
          const db = bb[i] - bb[j];
          sum += dr * dr + dg * dg + db * db;
          cnt += 1;
        }
        if (cnt < Math.max(4, samples.length * 0.3)) continue;
        const score = sum / cnt + (Math.abs(dx) + Math.abs(dy)) * 0.02;
        candidates.push({ dx, dy, score });
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  let best: { dx: number; dy: number; score: number } | null = null;
  for (const cand of candidates.slice(0, 12)) {
    let valid = true;
    for (const i of hole) {
      const x = (i % w) + cand.dx;
      const y = Math.floor(i / w) + cand.dy;
      if (x < 0 || y < 0 || x >= w || y >= h || mask[y * w + x] === 1) {
        valid = false;
        break;
      }
    }
    if (valid) {
      best = cand;
      break;
    }
  }

  if (best) {
    const { dx, dy } = best;
    for (const i of hole) {
      const x = i % w;
      const y = (i - x) / w;
      const j = (y + dy) * w + (x + dx);
      rr[i] = rr[j];
      gg[i] = gg[j];
      bb[i] = bb[j];
    }
    // 在洞边缘 2px 范围内做几轮松弛，柔化纹理拼接痕迹。
    const band: number[] = [];
    for (const i of hole) {
      const x = i % w;
      const y = (i - x) / w;
      let near = false;
      for (let oy = -2; oy <= 2 && !near; oy += 1) {
        for (let ox = -2; ox <= 2; ox += 1) {
          const xx = x + ox;
          const yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (mask[yy * w + xx] !== 1) {
            near = true;
            break;
          }
        }
      }
      if (near) band.push(i);
    }
    const tmp = new Float32Array(band.length * 3);
    for (let it = 0; it < 5; it += 1) {
      for (let k = 0; k < band.length; k += 1) {
        const i = band[k];
        const x = i % w;
        const y = (i - x) / w;
        let r = 0;
        let g = 0;
        let b = 0;
        let c = 0;
        if (x > 0) {
          r += rr[i - 1];
          g += gg[i - 1];
          b += bb[i - 1];
          c += 1;
        }
        if (x < w - 1) {
          r += rr[i + 1];
          g += gg[i + 1];
          b += bb[i + 1];
          c += 1;
        }
        if (y > 0) {
          r += rr[i - w];
          g += gg[i - w];
          b += bb[i - w];
          c += 1;
        }
        if (y < h - 1) {
          r += rr[i + w];
          g += gg[i + w];
          b += bb[i + w];
          c += 1;
        }
        tmp[k * 3] = rr[i] * 0.5 + (r / c) * 0.5;
        tmp[k * 3 + 1] = gg[i] * 0.5 + (g / c) * 0.5;
        tmp[k * 3 + 2] = bb[i] * 0.5 + (b / c) * 0.5;
      }
      for (let k = 0; k < band.length; k += 1) {
        const i = band[k];
        rr[i] = tmp[k * 3];
        gg[i] = tmp[k * 3 + 1];
        bb[i] = tmp[k * 3 + 2];
      }
    }
  } else {
    diffuseFill(w, h, mask, rr, gg, bb, hole, data);
  }

  for (const i of hole) {
    data[i * 4] = rr[i];
    data[i * 4 + 1] = gg[i];
    data[i * 4 + 2] = bb[i];
  }
}

export function inpaintCanvas(source: HTMLCanvasElement, strokes: MaskStroke[]): HTMLCanvasElement {
  const out = copyCanvas(source);
  if (strokes.length === 0) return out;
  const w = out.width;
  const h = out.height;
  const maskCanvas = renderStrokeMask(w, h, strokes);
  const mdata = get2d(maskCanvas, true).getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  let any = false;
  for (let i = 0; i < mask.length; i += 1) {
    if (mdata[i * 4 + 3] > 24) {
      mask[i] = 1;
      any = true;
    }
  }
  if (!any) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  inpaintPixels(img.data, w, h, mask);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   自由液化
   ============================================================ */

export type LiquifyMode = 'push' | 'bulge' | 'pinch';

export interface LiquifyStroke {
  mode: LiquifyMode;
  /** 归一化路径点 */
  points: { x: number; y: number }[];
  /** 笔刷半径占短边比例 */
  radius: number;
  /** 力度 0–1 */
  strength: number;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1);
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/** 把液化笔画累积为每个输出像素的取样偏移（dx, dy）。 */
export function computeLiquifyField(
  w: number,
  h: number,
  strokes: LiquifyStroke[],
): { dx: Float32Array; dy: Float32Array } {
  const dx = new Float32Array(w * h);
  const dy = new Float32Array(w * h);
  if (w <= 0 || h <= 0) return { dx, dy };
  const minSide = Math.min(w, h);
  const limit = 0.5 * minSide;
  for (const stroke of strokes) {
    const R = Math.max(2, clamp(stroke.radius, 0.003, 0.6) * minSide);
    const s = clamp(stroke.strength, 0, 1);
    if (s <= 0 || stroke.points.length === 0) continue;
    if (stroke.mode === 'push') {
      for (let k = 1; k < stroke.points.length; k += 1) {
        const ax = stroke.points[k - 1].x * w;
        const ay = stroke.points[k - 1].y * h;
        const bx = stroke.points[k].x * w;
        const by = stroke.points[k].y * h;
        const vx = (bx - ax) * s * 0.85;
        const vy = (by - ay) * s * 0.85;
        if (Math.abs(vx) < 0.01 && Math.abs(vy) < 0.01) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R));
        const x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + R));
        const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R));
        const y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + R));
        for (let y = y0; y <= y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            const d = distToSegment(x + 0.5, y + 0.5, ax, ay, bx, by);
            if (d >= R) continue;
            const t = 1 - d / R;
            const weight = t * t * (3 - 2 * t);
            const i = y * w + x;
            dx[i] -= vx * weight;
            dy[i] -= vy * weight;
          }
        }
      }
    } else {
      const sign = stroke.mode === 'bulge' ? -1 : 1;
      const perPoint = s / Math.max(1, Math.min(stroke.points.length, 24));
      for (let k = 0; k < stroke.points.length; k += 1) {
        const cx = stroke.points[k].x * w;
        const cy = stroke.points[k].y * h;
        const x0 = Math.max(0, Math.floor(cx - R));
        const x1 = Math.min(w - 1, Math.ceil(cx + R));
        const y0 = Math.max(0, Math.floor(cy - R));
        const y1 = Math.min(h - 1, Math.ceil(cy + R));
        for (let y = y0; y <= y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            const ox = x + 0.5 - cx;
            const oy = y + 0.5 - cy;
            const d = Math.hypot(ox, oy);
            if (d >= R || d < 0.35) continue;
            const t = 1 - d / R;
            const weight = t * t * (3 - 2 * t);
            const k2 = sign * 0.42 * perPoint * weight;
            const i = y * w + x;
            dx[i] += ox * k2;
            dy[i] += oy * k2;
          }
        }
      }
    }
  }
  for (let i = 0; i < dx.length; i += 1) {
    dx[i] = clamp(dx[i], -limit, limit);
    dy[i] = clamp(dy[i], -limit, limit);
  }
  return { dx, dy };
}

export function liquifyCanvas(source: HTMLCanvasElement, strokes: LiquifyStroke[]): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = copyCanvas(source);
  if (strokes.length === 0 || w <= 0 || h <= 0) return out;
  const { dx, dy } = computeLiquifyField(w, h, strokes);
  const src = get2d(source, true).getImageData(0, 0, w, h).data;
  const octx = get2d(out, true);
  const img = octx.createImageData(w, h);
  const dst = img.data;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const off = i * 4;
      const sx = x + dx[i];
      const sy = y + dy[i];
      if (sx === x && sy === y) {
        dst[off] = src[off];
        dst[off + 1] = src[off + 1];
        dst[off + 2] = src[off + 2];
        dst[off + 3] = src[off + 3];
        continue;
      }
      const cx = clamp(sx, 0, w - 1);
      const cy = clamp(sy, 0, h - 1);
      const x0 = Math.floor(cx);
      const y0 = Math.floor(cy);
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(h - 1, y0 + 1);
      const fx = cx - x0;
      const fy = cy - y0;
      const o00 = (y0 * w + x0) * 4;
      const o10 = (y0 * w + x1) * 4;
      const o01 = (y1 * w + x0) * 4;
      const o11 = (y1 * w + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      for (let c = 0; c < 4; c += 1) {
        dst[off + c] =
          src[o00 + c] * w00 + src[o10 + c] * w10 + src[o01 + c] * w01 + src[o11 + c] * w11;
      }
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   色彩空间、锐化、动漫化、老照片修复
   ============================================================ */

export interface LabColor {
  l: number;
  a: number;
  b: number;
}

function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(v: number): number {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return c * 255;
}

const LAB_XN = 0.95047;
const LAB_ZN = 1.08883;

function labF(t: number): number {
  return t > 0.008856451679 ? Math.cbrt(t) : 7.787037037 * t + 16 / 116;
}

function labFInv(t: number): number {
  const t3 = t * t * t;
  return t3 > 0.008856451679 ? t3 : (t - 16 / 116) / 7.787037037;
}

/** sRGB（0–255）转 CIELAB（D65，L 0–100）。 */
export function srgbToLab(r: number, g: number, b: number): LabColor {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);
  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / LAB_XN;
  const y = 0.2126729 * rl + 0.7151522 * gl + 0.072175 * bl;
  const z = (0.0193339 * rl + 0.119192 * gl + 0.9503041 * bl) / LAB_ZN;
  const fx = labF(x);
  const fy = labF(y);
  const fz = labF(z);
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** CIELAB（D65）转 sRGB（0–255，未钳制）。 */
export function labToSrgb(l: number, a: number, b: number): [number, number, number] {
  const fy = (l + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const x = labFInv(fx) * LAB_XN;
  const y = labFInv(fy);
  const z = labFInv(fz) * LAB_ZN;
  const rl = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const gl = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const bl = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  return [linearToSrgb(rl), linearToSrgb(gl), linearToSrgb(bl)];
}

/** 对画布做 RGB 通道反锐化掩模（amount 约 0–2）。 */
export function sharpenCanvas(source: HTMLCanvasElement, amount = 0.8): HTMLCanvasElement {
  const out = copyCanvas(source);
  const k = clamp(amount, 0, 3);
  if (k <= 0 || out.width < 2 || out.height < 2) return out;
  const w = out.width;
  const h = out.height;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;
  const planes = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    planes[0][i] = d[o];
    planes[1][i] = d[o + 1];
    planes[2][i] = d[o + 2];
  }
  for (let c = 0; c < 3; c += 1) {
    const p = planes[c];
    const blurred = boxBlurFloat(p, w, h, 1);
    for (let i = 0; i < n; i += 1) d[i * 4 + c] = p[i] + (p[i] - blurred[i]) * k;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ---------- 动漫化 / 风格化（简易版） ---------- */

export interface AnimeOptions {
  /** 表面平滑 0–100 */
  smooth: number;
  /** 描线强度 0–100 */
  lines: number;
  /** 饱和度倍率 0–200（100 = 不变） */
  saturation: number;
  /** 明度色阶数 3–8 */
  bands: number;
}

export const ANIME_PRESETS: Record<'fresh' | 'vivid', AnimeOptions> = {
  fresh: { smooth: 55, lines: 55, saturation: 118, bands: 6 },
  vivid: { smooth: 60, lines: 78, saturation: 145, bands: 5 },
};

/** 把单个颜色量化为赛璐璐风格色块（明度分阶 + 饱和度增强）。 */
export function celQuantizeRgb(r: number, g: number, b: number, bands = 5, saturation = 1): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);
  const n = Math.max(2, Math.round(bands));
  const bin = Math.min(n - 1, Math.floor(l * n));
  const lq = clamp((bin + 0.5) / n, 0, 1);
  return hslToRgb(h, clamp(s * saturation, 0, 1), lq);
}

/** 动漫化简易版：表面平滑 + 赛璐璐明度分阶 + Sobel 描线。 */
export function animeStyleCanvas(source: HTMLCanvasElement, options: Partial<AnimeOptions> = {}): HTMLCanvasElement {
  const opts: AnimeOptions = { ...ANIME_PRESETS.fresh, ...options };
  const w = source.width;
  const h = source.height;
  const out = copyCanvas(source);
  if (w < 2 || h < 2) return out;

  const smoothPx = (clamp(opts.smooth, 0, 100) / 100) * clamp(Math.min(w, h) / 260, 0.6, 3.2);
  let work: HTMLCanvasElement = source;
  if (smoothPx > 0.25) {
    work = createCanvas(w, h);
    const wctx = get2d(work);
    wctx.filter = `blur(${smoothPx.toFixed(2)}px)`;
    wctx.drawImage(source, 0, 0);
    wctx.filter = 'none';
  }
  const srcData = get2d(work, true).getImageData(0, 0, w, h).data;
  const n = w * h;
  const luma = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    luma[i] = 0.299 * srcData[o] + 0.587 * srcData[o + 1] + 0.114 * srcData[o + 2];
  }

  const linesK = clamp(opts.lines, 0, 100) / 100;
  const satK = clamp(opts.saturation, 0, 200) / 100;
  const bands = clamp(Math.round(opts.bands), 3, 8);
  const thr = 320 - linesK * 250;
  const octx = get2d(out, true);
  const img = octx.getImageData(0, 0, w, h);
  const d = img.data;
  const ink = [20, 22, 36];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const o = i * 4;
      const a = srcData[o + 3];
      if (a === 0) continue;
      let r = srcData[o];
      let g = srcData[o + 1];
      let b = srcData[o + 2];
      if (linesK > 0) {
        const x0 = Math.max(0, x - 1);
        const x1 = Math.min(w - 1, x + 1);
        const y0 = Math.max(0, y - 1);
        const y1 = Math.min(h - 1, y + 1);
        const tl = luma[y0 * w + x0];
        const tc = luma[y0 * w + x];
        const tr = luma[y0 * w + x1];
        const ml = luma[y * w + x0];
        const mr = luma[y * w + x1];
        const bl = luma[y1 * w + x0];
        const bc = luma[y1 * w + x];
        const br = luma[y1 * w + x1];
        const gx = tr + 2 * mr + br - (tl + 2 * ml + bl);
        const gy = bl + 2 * bc + br - (tl + 2 * tc + tr);
        const mag = Math.hypot(gx, gy);
        if (mag > thr) {
          const wInk = clamp((mag - thr) / (thr * 0.75), 0, 1) * linesK * 0.85;
          r = r + (ink[0] - r) * wInk;
          g = g + (ink[1] - g) * wInk;
          b = b + (ink[2] - b) * wInk;
        }
      }
      const [qr, qg, qb] = celQuantizeRgb(r, g, b, bands, satK);
      d[o] = qr;
      d[o + 1] = qg;
      d[o + 2] = qb;
      d[o + 3] = a;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/* ---------- 老照片修复（简易版） ---------- */

export interface OldPhotoOptions {
  /** 自动白平衡去偏色 + 自动色阶 */
  autoLevels: boolean;
  /** 去噪强度 0–100 */
  denoise: number;
  /** 对比度 0–100 */
  contrast: number;
  /** 锐化 0–100 */
  sharpen: number;
  /** 暖色偏移 -100–100（负值偏冷，正值偏暖） */
  warm: number;
}

export const DEFAULT_OLD_PHOTO: OldPhotoOptions = {
  autoLevels: true,
  denoise: 35,
  contrast: 45,
  sharpen: 35,
  warm: 15,
};

function medianPlane(plane: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const buf = new Float32Array(9);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      let k = 0;
      for (let yy = y0; yy <= y1; yy += 1) {
        for (let xx = x0; xx <= x1; xx += 1) buf[k++] = plane[yy * w + xx];
      }
      while (k < 9) buf[k++] = plane[y * w + x];
      // 插入排序取中位数
      for (let i = 1; i < 9; i += 1) {
        const v = buf[i];
        let j = i - 1;
        while (j >= 0 && buf[j] > v) {
          buf[j + 1] = buf[j];
          j -= 1;
        }
        buf[j + 1] = v;
      }
      out[y * w + x] = buf[4];
    }
  }
  return out;
}

function stretchPlane(plane: Float32Array, n: number): void {
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i += 1) hist[clamp(Math.round(plane[i]), 0, 255)] += 1;
  const lowTarget = n * 0.005;
  const highTarget = n * 0.995;
  let acc = 0;
  let lo = 0;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lo = v;
      break;
    }
  }
  acc = 0;
  let hi = 255;
  for (let v = 255; v >= 0; v -= 1) {
    acc += hist[v];
    if (acc >= n - highTarget) {
      hi = v;
      break;
    }
  }
  if (hi - lo < 8) return;
  const scale = 255 / (hi - lo);
  for (let i = 0; i < n; i += 1) plane[i] = clamp((plane[i] - lo) * scale, 0, 255);
}

/** 老照片基础修复：去偏色、自动色阶、对比度、去噪、锐化与冷暖调整（就地修改）。 */
export function restoreOldPhotoPixels(data: Uint8ClampedArray, w: number, h: number, options: Partial<OldPhotoOptions> = {}): void {
  const opts: OldPhotoOptions = { ...DEFAULT_OLD_PHOTO, ...options };
  const n = w * h;
  if (n <= 0) return;
  const planes = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    planes[0][i] = data[o];
    planes[1][i] = data[o + 1];
    planes[2][i] = data[o + 2];
  }

  if (opts.autoLevels) {
    const step = Math.max(1, Math.floor(n / 150000));
    const means = [0, 0, 0];
    let cnt = 0;
    for (let i = 0; i < n; i += step) {
      if (data[i * 4 + 3] < 16) continue;
      means[0] += planes[0][i];
      means[1] += planes[1][i];
      means[2] += planes[2][i];
      cnt += 1;
    }
    if (cnt > 0) {
      const mr = means[0] / cnt;
      const mg = means[1] / cnt;
      const mb = means[2] / cnt;
      const target = (mr + mg + mb) / 3;
      const gains = [mr, mg, mb].map((m) => clamp(target / Math.max(12, m), 0.65, 1.45));
      for (let c = 0; c < 3; c += 1) {
        const p = planes[c];
        const g = gains[c];
        for (let i = 0; i < n; i += 1) p[i] *= g;
        stretchPlane(p, n);
      }
    }
  }

  if (opts.contrast > 0) {
    const k = 1 + (clamp(opts.contrast, 0, 100) / 100) * 0.9;
    for (let c = 0; c < 3; c += 1) {
      const p = planes[c];
      for (let i = 0; i < n; i += 1) p[i] = (p[i] - 128) * k + 128;
    }
  }

  if (opts.warm !== 0) {
    const k = clamp(opts.warm, -100, 100) / 100;
    for (let i = 0; i < n; i += 1) {
      planes[0][i] += k * 16;
      planes[1][i] += k * 4;
      planes[2][i] -= k * 16;
    }
  }

  if (opts.denoise > 0) {
    const k = clamp(opts.denoise, 0, 100) / 100;
    for (let c = 0; c < 3; c += 1) {
      const med = medianPlane(planes[c], w, h);
      const p = planes[c];
      for (let i = 0; i < n; i += 1) p[i] = p[i] + (med[i] - p[i]) * k * 0.85;
    }
  }

  if (opts.sharpen > 0) {
    const k = (clamp(opts.sharpen, 0, 100) / 100) * 1.15;
    for (let c = 0; c < 3; c += 1) {
      const p = planes[c];
      const blurred = boxBlurFloat(p, w, h, 1);
      for (let i = 0; i < n; i += 1) p[i] += (p[i] - blurred[i]) * k;
    }
  }

  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    if (data[o + 3] === 0) continue;
    data[o] = planes[0][i];
    data[o + 1] = planes[1][i];
    data[o + 2] = planes[2][i];
  }
}

export function restoreOldPhotoCanvas(source: HTMLCanvasElement, options: Partial<OldPhotoOptions> = {}): HTMLCanvasElement {
  const out = copyCanvas(source);
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  restoreOldPhotoPixels(img.data, out.width, out.height, options);
  ctx.putImageData(img, 0, 0);
  return out;
}
