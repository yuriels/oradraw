import { clamp } from './format';
import { cloneCanvas, createCanvas, get2d } from './canvas';
import { hslToRgb, rgbToHsl } from './hsl';
import type { RGBColor } from './studio';

/* ============================================================
   曲线与色阶
   ============================================================ */

export interface CurvePoint {
  x: number;
  y: number;
}

export type CurveChannel = 'rgb' | 'r' | 'g' | 'b';

export const CURVE_CHANNELS: CurveChannel[] = ['rgb', 'r', 'g', 'b'];

export interface CurvesOptions {
  /** 主 RGB 曲线 */
  curve: CurvePoint[];
  /** 单通道曲线 */
  r: CurvePoint[];
  g: CurvePoint[];
  b: CurvePoint[];
  /** 输入黑场 0–200 */
  black: number;
  /** 输入白场（必须大于黑场） */
  white: number;
  /** 伽马 0.1–3，1 为不变 */
  gamma: number;
}

const LINEAR_POINTS: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 255, y: 255 },
];

function linearPoints(): CurvePoint[] {
  return LINEAR_POINTS.map((p) => ({ ...p }));
}

export const DEFAULT_CURVES: CurvesOptions = {
  curve: linearPoints(),
  r: linearPoints(),
  g: linearPoints(),
  b: linearPoints(),
  black: 0,
  white: 255,
  gamma: 1,
};

/** 按 x 排序、去重并补齐 0 / 255 端点。 */
export function sanitizeCurve(points: CurvePoint[]): CurvePoint[] {
  const sorted = points
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .map((p) => ({ x: clamp(p.x, 0, 255), y: clamp(p.y, 0, 255) }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const cleaned: CurvePoint[] = [];
  for (const p of sorted) {
    const last = cleaned[cleaned.length - 1];
    if (last && p.x <= last.x) {
      if (p.x === last.x) cleaned[cleaned.length - 1] = p;
      continue;
    }
    cleaned.push(p);
  }
  if (cleaned.length === 0) return linearPoints();
  if (cleaned.length === 1) {
    return [
      { x: 0, y: cleaned[0].y },
      { x: 255, y: cleaned[0].y },
    ];
  }
  if (cleaned[0].x !== 0) cleaned.unshift({ x: 0, y: cleaned[0].y });
  if (cleaned[cleaned.length - 1].x !== 255) cleaned.push({ x: 255, y: cleaned[cleaned.length - 1].y });
  return cleaned;
}

/** 使用单调三次 Hermite 插值（PCHIP）把控制点展开为 256 级 LUT，避免过冲。 */
export function buildCurveLut(points: CurvePoint[], size = 256): Uint8ClampedArray {
  const n = Math.max(2, Math.round(size));
  const pts = sanitizeCurve(points);
  const count = pts.length;
  const h: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < count - 1; i += 1) {
    const dx = pts[i + 1].x - pts[i].x;
    h.push(dx);
    slope.push((pts[i + 1].y - pts[i].y) / dx);
  }
  const m = new Array<number>(count).fill(0);
  m[0] = slope[0];
  m[count - 1] = slope[count - 2];
  for (let i = 1; i < count - 1; i += 1) {
    const s0 = slope[i - 1];
    const s1 = slope[i];
    if (s0 * s1 <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / s0 + w2 / s1);
    }
  }

  const lut = new Uint8ClampedArray(n);
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    const x = (i * 255) / (n - 1);
    while (k < count - 2 && x > pts[k + 1].x) k += 1;
    const x0 = pts[k].x;
    const x1 = pts[k + 1].x;
    const y0 = pts[k].y;
    const y1 = pts[k + 1].y;
    const dx = Math.max(1, x1 - x0);
    const t = clamp((x - x0) / dx, 0, 1);
    const t2 = t * t;
    const t3 = t2 * t;
    const y =
      (2 * t3 - 3 * t2 + 1) * y0 +
      (t3 - 2 * t2 + t) * dx * m[k] +
      (-2 * t3 + 3 * t2) * y1 +
      (t3 - t2) * dx * m[k + 1];
    lut[i] = clamp(Math.round(y), 0, 255);
  }
  return lut;
}

export function resolveCurvesOptions(options: Partial<CurvesOptions> = {}): CurvesOptions {
  const black = clamp(Math.round(options.black ?? 0), 0, 200);
  const white = clamp(Math.round(options.white ?? 255), Math.min(255, black + 16), 255);
  return {
    curve: sanitizeCurve(options.curve ?? LINEAR_POINTS),
    r: sanitizeCurve(options.r ?? LINEAR_POINTS),
    g: sanitizeCurve(options.g ?? LINEAR_POINTS),
    b: sanitizeCurve(options.b ?? LINEAR_POINTS),
    black,
    white,
    gamma: clamp(Number.isFinite(options.gamma) ? (options.gamma as number) : 1, 0.1, 3),
  };
}

/** 按「色阶 → 主曲线 → 单通道曲线」顺序合成 R / G / B 三条 LUT。 */
export function buildCurvesLuts(rawOptions: Partial<CurvesOptions> = {}): [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] {
  const o = resolveCurvesOptions(rawOptions);
  const master = buildCurveLut(o.curve);
  const channels = [buildCurveLut(o.r), buildCurveLut(o.g), buildCurveLut(o.b)];
  const span = Math.max(1, o.white - o.black);
  const invGamma = 1 / o.gamma;
  const luts = channels.map((channelLut) => {
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v += 1) {
      let x = clamp((v - o.black) / span, 0, 1);
      if (o.gamma !== 1) x = Math.pow(x, invGamma);
      const v1 = master[clamp(Math.round(x * 255), 0, 255)];
      lut[v] = channelLut[v1];
    }
    return lut;
  });
  return [luts[0], luts[1], luts[2]];
}

export type CurvesPresetId = 'linear' | 'contrast' | 'brighten' | 'fade' | 'film';

export const CURVES_PRESET_IDS: CurvesPresetId[] = ['linear', 'contrast', 'brighten', 'fade', 'film'];

export const CURVES_PRESETS: Record<CurvesPresetId, Partial<CurvesOptions>> = {
  linear: {},
  contrast: {
    curve: [
      { x: 0, y: 0 },
      { x: 64, y: 44 },
      { x: 192, y: 216 },
      { x: 255, y: 255 },
    ],
  },
  brighten: {
    curve: [
      { x: 0, y: 0 },
      { x: 56, y: 72 },
      { x: 180, y: 208 },
      { x: 255, y: 255 },
    ],
    gamma: 1.06,
  },
  fade: {
    curve: [
      { x: 0, y: 28 },
      { x: 64, y: 84 },
      { x: 190, y: 202 },
      { x: 255, y: 232 },
    ],
  },
  film: {
    curve: [
      { x: 0, y: 10 },
      { x: 48, y: 40 },
      { x: 128, y: 142 },
      { x: 204, y: 218 },
      { x: 255, y: 248 },
    ],
    r: [
      { x: 0, y: 0 },
      { x: 128, y: 136 },
      { x: 255, y: 255 },
    ],
    b: [
      { x: 0, y: 12 },
      { x: 128, y: 118 },
      { x: 255, y: 244 },
    ],
  },
};

export function resolveCurves(presetId: CurvesPresetId, overrides: Partial<CurvesOptions> = {}): CurvesOptions {
  const base = CURVES_PRESETS[presetId] ?? {};
  return resolveCurvesOptions({ ...base, ...overrides });
}

export function applyCurvesPixels(data: Uint8ClampedArray, options: Partial<CurvesOptions> = {}): void {
  const [lr, lg, lb] = buildCurvesLuts(options);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lr[data[i]];
    data[i + 1] = lg[data[i + 1]];
    data[i + 2] = lb[data[i + 2]];
  }
}

export function curvesCanvas(source: HTMLCanvasElement, options: Partial<CurvesOptions> = {}): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 1 || h < 1) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  applyCurvesPixels(img.data, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   白平衡
   ============================================================ */

export interface WhiteBalanceGains {
  r: number;
  g: number;
  b: number;
}

export interface WhiteBalanceOptions {
  /** 色温 -100（冷）– 100（暖） */
  temperature: number;
  /** 色调 -100（绿）– 100（洋红） */
  tint: number;
  auto: boolean;
  /** 中性色吸管取到的颜色；优先于自动 / 手动 */
  picked: RGBColor | null;
}

export const DEFAULT_WHITE_BALANCE: WhiteBalanceOptions = {
  temperature: 0,
  tint: 0,
  auto: false,
  picked: null,
};

/** 限制增益范围并按亮度加权归一化，保持画面整体明度基本不变。 */
function normalizeGains(r: number, g: number, b: number): WhiteBalanceGains {
  const cr = clamp(r, 0.25, 3);
  const cg = clamp(g, 0.25, 3);
  const cb = clamp(b, 0.25, 3);
  const lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
  if (!(lum > 0)) return { r: 1, g: 1, b: 1 };
  return {
    r: clamp(cr / lum, 0.25, 3),
    g: clamp(cg / lum, 0.25, 3),
    b: clamp(cb / lum, 0.25, 3),
  };
}

export function manualWhiteBalanceGains(temperature: number, tint: number): WhiteBalanceGains {
  const t = clamp(temperature, -100, 100) / 100;
  const g = clamp(tint, -100, 100) / 100;
  return normalizeGains(1 + t * 0.35, 1 - g * 0.28, 1 - t * 0.35);
}

/** 灰世界自动白平衡：在采样像素上让 R / G / B 均值趋于一致。 */
export function autoWhiteBalanceGains(data: Uint8ClampedArray, alphaThreshold = 16): WhiteBalanceGains {
  const total = Math.floor(data.length / 4);
  const step = Math.max(1, Math.floor(total / 200000));
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let count = 0;
  for (let i = 0; i < total; i += step) {
    const o = i * 4;
    if (data[o + 3] < alphaThreshold) continue;
    if (data[o] + data[o + 1] + data[o + 2] < 24) continue;
    sr += data[o];
    sg += data[o + 1];
    sb += data[o + 2];
    count += 1;
  }
  if (count === 0) return { r: 1, g: 1, b: 1 };
  const mr = Math.max(1, sr / count);
  const mg = Math.max(1, sg / count);
  const mb = Math.max(1, sb / count);
  const gray = (mr + mg + mb) / 3;
  return normalizeGains(gray / mr, gray / mg, gray / mb);
}

/** 以取到的中性色为基准求增益，使该颜色输出为灰。 */
export function pickedWhiteBalanceGains(color: RGBColor): WhiteBalanceGains {
  const r = clamp(color.r, 0, 255);
  const g = clamp(color.g, 0, 255);
  const b = clamp(color.b, 0, 255);
  if (r + g + b < 6) return { r: 1, g: 1, b: 1 };
  const gray = (r + g + b) / 3;
  return normalizeGains(gray / Math.max(1, r), gray / Math.max(1, g), gray / Math.max(1, b));
}

export function resolveWhiteBalanceGains(data: Uint8ClampedArray, options: WhiteBalanceOptions): WhiteBalanceGains {
  if (options.picked) return pickedWhiteBalanceGains(options.picked);
  if (options.auto) return autoWhiteBalanceGains(data);
  return manualWhiteBalanceGains(options.temperature, options.tint);
}

export function applyWhiteBalancePixels(data: Uint8ClampedArray, options: WhiteBalanceOptions): void {
  const gains = resolveWhiteBalanceGains(data, options);
  if (gains.r === 1 && gains.g === 1 && gains.b === 1) return;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    data[i] = data[i] * gains.r;
    data[i + 1] = data[i + 1] * gains.g;
    data[i + 2] = data[i + 2] * gains.b;
  }
}

export function whiteBalanceCanvas(source: HTMLCanvasElement, options: WhiteBalanceOptions): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 1 || h < 1) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  applyWhiteBalancePixels(img.data, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

export type WhiteBalancePresetId = 'auto' | 'daylight' | 'cloudy' | 'tungsten' | 'fluorescent' | 'flash';

export const WHITE_BALANCE_PRESET_IDS: WhiteBalancePresetId[] = ['auto', 'daylight', 'cloudy', 'tungsten', 'fluorescent', 'flash'];

export const WHITE_BALANCE_PRESETS: Record<WhiteBalancePresetId, { temperature: number; tint: number; auto: boolean }> = {
  auto: { temperature: 0, tint: 0, auto: true },
  daylight: { temperature: 12, tint: 0, auto: false },
  cloudy: { temperature: 32, tint: 4, auto: false },
  tungsten: { temperature: -42, tint: 6, auto: false },
  fluorescent: { temperature: -18, tint: 26, auto: false },
  flash: { temperature: 10, tint: -6, auto: false },
};

export function resolveWhiteBalance(presetId: WhiteBalancePresetId): WhiteBalanceOptions {
  const p = WHITE_BALANCE_PRESETS[presetId] ?? WHITE_BALANCE_PRESETS.daylight;
  return { temperature: p.temperature, tint: p.tint, auto: p.auto, picked: null };
}

/* ============================================================
   HSL 分色调整
   ============================================================ */

export type HslRangeId = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta';

export const HSL_RANGE_IDS: HslRangeId[] = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];

export const HSL_RANGE_COLORS: Record<HslRangeId, string> = {
  red: '#c23a2b',
  orange: '#e08a32',
  yellow: '#e2c53a',
  green: '#4c9a5a',
  aqua: '#2aa8a8',
  blue: '#3b6fd4',
  purple: '#7b5bd6',
  magenta: '#c34aa0',
};

export interface HslRangeAdjust {
  /** 色相 -100–100（约 ±33°） */
  h: number;
  /** 饱和度 -100–100 */
  s: number;
  /** 明度 -100–100（约 ±0.3） */
  l: number;
}

export type HslOptions = Record<HslRangeId, HslRangeAdjust>;

const HSL_CENTERS = [0, 30, 60, 120, 180, 225, 275, 320];

function hslFrom(patch: Partial<Record<HslRangeId, Partial<HslRangeAdjust>>>): HslOptions {
  const out = {} as HslOptions;
  for (const id of HSL_RANGE_IDS) {
    const p = patch[id];
    out[id] = {
      h: clamp(Math.round(p?.h ?? 0), -100, 100),
      s: clamp(Math.round(p?.s ?? 0), -100, 100),
      l: clamp(Math.round(p?.l ?? 0), -100, 100),
    };
  }
  return out;
}

export const DEFAULT_HSL: HslOptions = hslFrom({});

/** 返回 8 个色域的线性权重（相邻色域之间线性过渡，权重之和为 1）。 */
export function hslRangeWeights(hue: number): Float32Array {
  const h = ((hue % 360) + 360) % 360;
  const w = new Float32Array(8);
  if (h >= HSL_CENTERS[7]) {
    const t = (h - HSL_CENTERS[7]) / (360 - HSL_CENTERS[7]);
    w[7] = 1 - t;
    w[0] = t;
    return w;
  }
  for (let i = 0; i < 7; i += 1) {
    if (h >= HSL_CENTERS[i] && h < HSL_CENTERS[i + 1]) {
      const t = (h - HSL_CENTERS[i]) / (HSL_CENTERS[i + 1] - HSL_CENTERS[i]);
      w[i] = 1 - t;
      w[i + 1] = t;
      return w;
    }
  }
  w[0] = 1;
  return w;
}

export function resolveHsl(raw: Partial<HslOptions> = {}): HslOptions {
  return hslFrom(raw);
}

export function applyHslPixels(data: Uint8ClampedArray, rawOptions: Partial<HslOptions> = {}): void {
  const options = resolveHsl(rawOptions);
  const adjust = HSL_RANGE_IDS.map((id) => options[id]);
  if (!adjust.some((a) => a.h !== 0 || a.s !== 0 || a.l !== 0)) return;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (s < 0.015 || l <= 0.01 || l >= 0.99) continue;
    const w = hslRangeWeights(h);
    let dh = 0;
    let ds = 0;
    let dl = 0;
    for (let k = 0; k < 8; k += 1) {
      const a = adjust[k];
      if (a.h === 0 && a.s === 0 && a.l === 0) continue;
      const wk = w[k];
      if (wk <= 0) continue;
      dh += a.h * wk;
      ds += a.s * wk;
      dl += a.l * wk;
    }
    if (dh === 0 && ds === 0 && dl === 0) continue;
    const nh = h + dh * 0.33;
    const ns = clamp(s * (1 + ds / 100), 0, 1);
    const nl = clamp(l + (dl / 100) * 0.3, 0, 1);
    const [nr, ng, nb] = hslToRgb(nh, ns, nl);
    data[i] = nr;
    data[i + 1] = ng;
    data[i + 2] = nb;
  }
}

export function hslCanvas(source: HTMLCanvasElement, options: Partial<HslOptions> = {}): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 1 || h < 1) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  applyHslPixels(img.data, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

export type HslPresetId = 'vivid' | 'skin' | 'tealOrange' | 'forest';

export const HSL_PRESET_IDS: HslPresetId[] = ['vivid', 'skin', 'tealOrange', 'forest'];

export const HSL_PRESETS: Record<HslPresetId, HslOptions> = {
  vivid: hslFrom({
    red: { s: 8 },
    orange: { s: 8, l: 4 },
    green: { h: 6, s: 14, l: 2 },
    aqua: { s: 10 },
    blue: { s: 12 },
  }),
  skin: hslFrom({
    red: { s: -6, l: 6 },
    orange: { s: -8, l: 10 },
    yellow: { s: -4, l: 4 },
  }),
  tealOrange: hslFrom({
    red: { s: 6 },
    orange: { h: -4, s: 10, l: 4 },
    green: { h: -4, s: 4 },
    aqua: { h: -10, s: 18, l: -4 },
    blue: { h: -8, s: 16, l: -5 },
  }),
  forest: hslFrom({
    orange: { l: 2 },
    yellow: { h: 10, s: -10, l: 6 },
    green: { h: 14, s: -12, l: 8 },
    aqua: { h: 4, s: -8 },
  }),
};

export function resolveHslPreset(presetId: HslPresetId): HslOptions {
  return hslFrom(HSL_PRESETS[presetId] ?? DEFAULT_HSL);
}

/* ============================================================
   暗角与颗粒
   ============================================================ */

export interface VignetteGrainOptions {
  /** 暗角强度 0–100 */
  amount: number;
  /** 暗角范围（中点）0–100，越大中心越亮、暗角越靠外 */
  mid: number;
  /** 颗粒强度 0–100 */
  grain: number;
  /** 颗粒粗细 1–4（像素） */
  grainSize: number;
}

export const DEFAULT_VIGNETTE_GRAIN: VignetteGrainOptions = {
  amount: 28,
  mid: 48,
  grain: 18,
  grainSize: 1,
};

export type VignetteGrainPresetId = 'light' | 'film' | 'heavy' | 'night';

export const VIGNETTE_GRAIN_PRESET_IDS: VignetteGrainPresetId[] = ['light', 'film', 'heavy', 'night'];

export const VIGNETTE_GRAIN_PRESETS: Record<VignetteGrainPresetId, VignetteGrainOptions> = {
  light: { amount: 28, mid: 48, grain: 18, grainSize: 1 },
  film: { amount: 50, mid: 42, grain: 42, grainSize: 2 },
  heavy: { amount: 78, mid: 30, grain: 0, grainSize: 1 },
  night: { amount: 58, mid: 52, grain: 56, grainSize: 3 },
};

export function resolveVignetteGrain(presetId: VignetteGrainPresetId, overrides: Partial<VignetteGrainOptions> = {}): VignetteGrainOptions {
  const base = VIGNETTE_GRAIN_PRESETS[presetId] ?? DEFAULT_VIGNETTE_GRAIN;
  return normalizeVignetteGrain({ ...base, ...overrides });
}

function normalizeVignetteGrain(raw: Partial<VignetteGrainOptions>): VignetteGrainOptions {
  return {
    amount: clamp(Math.round(raw.amount ?? 0), 0, 100),
    mid: clamp(Math.round(raw.mid ?? 50), 0, 100),
    grain: clamp(Math.round(raw.grain ?? 0), 0, 100),
    grainSize: clamp(Math.round(raw.grainSize ?? 1), 1, 4),
  };
}

/** 暗角亮度系数：中心 1，越靠近四角越低。 */
export function vignetteFactorAt(x: number, y: number, w: number, h: number, amount: number, mid: number): number {
  if (amount <= 0 || w <= 0 || h <= 0) return 1;
  const dx = ((x + 0.5) / w) * 2 - 1;
  const dy = ((y + 0.5) / h) * 2 - 1;
  const dist = Math.min(1, Math.hypot(dx, dy) / Math.SQRT2);
  const start = (clamp(mid, 0, 100) / 100) * 0.85;
  const t = clamp((dist - start) / Math.max(0.05, 1 - start), 0, 1);
  const smooth = t * t * (3 - 2 * t);
  return 1 - (clamp(amount, 0, 100) / 100) * 0.82 * smooth;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function applyVignetteGrainPixels(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  rawOptions: Partial<VignetteGrainOptions> = {},
  seed = 1337,
): void {
  if (w < 1 || h < 1) return;
  const opts = normalizeVignetteGrain(rawOptions);
  if (opts.amount > 0) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const f = vignetteFactorAt(x, y, w, h, opts.amount, opts.mid);
        if (f === 1) continue;
        const o = (y * w + x) * 4;
        data[o] = data[o] * f;
        data[o + 1] = data[o + 1] * f;
        data[o + 2] = data[o + 2] * f;
      }
    }
  }
  if (opts.grain > 0) {
    const amp = (opts.grain / 100) * 64;
    const rng = mulberry32(seed);
    const size = opts.grainSize;
    if (size <= 1) {
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        const d = (rng() * 2 - 1) * amp;
        data[i] = data[i] + d;
        data[i + 1] = data[i + 1] + d;
        data[i + 2] = data[i + 2] + d;
      }
      return;
    }
    const gw = Math.ceil(w / size) + 2;
    const gh = Math.ceil(h / size) + 2;
    const grid = new Float32Array(gw * gh);
    for (let i = 0; i < grid.length; i += 1) grid[i] = rng() * 2 - 1;
    for (let y = 0; y < h; y += 1) {
      const gy = (y + 0.5) / size;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      for (let x = 0; x < w; x += 1) {
        const o = (y * w + x) * 4;
        if (data[o + 3] === 0) continue;
        const gx = (x + 0.5) / size;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const n00 = grid[y0 * gw + x0];
        const n10 = grid[y0 * gw + x0 + 1];
        const n01 = grid[(y0 + 1) * gw + x0];
        const n11 = grid[(y0 + 1) * gw + x0 + 1];
        const noise = (n00 * (1 - fx) + n10 * fx) * (1 - fy) + (n01 * (1 - fx) + n11 * fx) * fy;
        const d = noise * amp;
        data[o] = data[o] + d;
        data[o + 1] = data[o + 1] + d;
        data[o + 2] = data[o + 2] + d;
      }
    }
  }
}

export function vignetteGrainCanvas(
  source: HTMLCanvasElement,
  options: Partial<VignetteGrainOptions> = {},
  seed = 1337,
): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 1 || h < 1) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  applyVignetteGrainPixels(img.data, w, h, options, seed);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   柔焦与光晕
   ============================================================ */

export interface SoftGlowOptions {
  /** 高光光晕强度 0–100 */
  glow: number;
  /** 整体柔焦强度 0–100 */
  softFocus: number;
  /** 模糊半径 0–100（相对图片短边） */
  radius: number;
  /** 高光阈值 0–100 */
  threshold: number;
  /** 光晕色调 -100（冷）– 100（暖） */
  tint: number;
}

export const DEFAULT_SOFT_GLOW: SoftGlowOptions = {
  glow: 35,
  softFocus: 20,
  radius: 28,
  threshold: 55,
  tint: 15,
};

export type SoftGlowPresetId = 'soft' | 'dream' | 'warm' | 'clear';

export const SOFT_GLOW_PRESET_IDS: SoftGlowPresetId[] = ['soft', 'dream', 'warm', 'clear'];

export const SOFT_GLOW_PRESETS: Record<SoftGlowPresetId, SoftGlowOptions> = {
  soft: { glow: 35, softFocus: 20, radius: 28, threshold: 55, tint: 12 },
  dream: { glow: 55, softFocus: 35, radius: 42, threshold: 50, tint: 8 },
  warm: { glow: 68, softFocus: 12, radius: 48, threshold: 62, tint: 48 },
  clear: { glow: 18, softFocus: 8, radius: 18, threshold: 70, tint: 0 },
};

function normalizeSoftGlow(raw: Partial<SoftGlowOptions>): SoftGlowOptions {
  return {
    glow: clamp(Math.round(raw.glow ?? DEFAULT_SOFT_GLOW.glow), 0, 100),
    softFocus: clamp(Math.round(raw.softFocus ?? DEFAULT_SOFT_GLOW.softFocus), 0, 100),
    radius: clamp(Math.round(raw.radius ?? DEFAULT_SOFT_GLOW.radius), 0, 100),
    threshold: clamp(Math.round(raw.threshold ?? DEFAULT_SOFT_GLOW.threshold), 0, 100),
    tint: clamp(Math.round(raw.tint ?? DEFAULT_SOFT_GLOW.tint), -100, 100),
  };
}

export function resolveSoftGlow(presetId: SoftGlowPresetId, overrides: Partial<SoftGlowOptions> = {}): SoftGlowOptions {
  const base = SOFT_GLOW_PRESETS[presetId] ?? DEFAULT_SOFT_GLOW;
  return normalizeSoftGlow({ ...base, ...overrides });
}

/** 柔焦画布使用的纯像素参数归一化（供页面状态使用）。 */
export function normalizeSoftGlowOptions(raw: Partial<SoftGlowOptions> = {}): SoftGlowOptions {
  return normalizeSoftGlow(raw);
}

/** 计算某个像素在高光阈值下的光晕权重 0–1（平滑过渡）。 */
export function glowHighlightWeight(r: number, g: number, b: number, threshold: number): number {
  const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const thr = clamp(threshold, 0, 100) / 100;
  if (luma <= thr || thr >= 1) return 0;
  const t = clamp((luma - thr) / (1 - thr), 0, 1);
  return t * t * (3 - 2 * t);
}

export function glowTintGains(tint: number): { r: number; g: number; b: number } {
  const t = clamp(tint, -100, 100) / 100;
  return { r: 1 + t * 0.28, g: 1 + t * 0.04, b: 1 - t * 0.28 };
}

export function softGlowCanvas(source: HTMLCanvasElement, rawOptions: Partial<SoftGlowOptions> = {}): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 2 || h < 2) return out;
  const opts = normalizeSoftGlow(rawOptions);
  if (opts.glow === 0 && opts.softFocus === 0) return out;
  const blurPx = clamp((opts.radius / 100) * Math.min(w, h) * 0.08, 0.5, 140);
  const ctx = get2d(out);

  if (opts.softFocus > 0) {
    const layer = createCanvas(w, h);
    const lctx = get2d(layer);
    lctx.filter = `blur(${blurPx}px)`;
    lctx.drawImage(source, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = clamp((opts.softFocus / 100) * 0.65, 0, 1);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  if (opts.glow > 0) {
    const pass = createCanvas(w, h);
    const pctx = get2d(pass, true);
    const srcData = get2d(source, true).getImageData(0, 0, w, h).data;
    const img = pctx.createImageData(w, h);
    const pd = img.data;
    const gains = glowTintGains(opts.tint);
    for (let i = 0; i < srcData.length; i += 4) {
      const weight = glowHighlightWeight(srcData[i], srcData[i + 1], srcData[i + 2], opts.threshold);
      pd[i] = srcData[i] * weight * gains.r;
      pd[i + 1] = srcData[i + 1] * weight * gains.g;
      pd[i + 2] = srcData[i + 2] * weight * gains.b;
      pd[i + 3] = 255;
    }
    pctx.putImageData(img, 0, 0);
    const layer = createCanvas(w, h);
    const lctx = get2d(layer);
    lctx.filter = `blur(${blurPx}px)`;
    lctx.drawImage(pass, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = clamp((opts.glow / 100) * 0.9, 0, 1);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  return out;
}
