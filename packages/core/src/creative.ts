import { clamp } from './format';
import { createCanvas, cloneCanvas, get2d } from './canvas';

/* ============================================================
   通用辅助
   ============================================================ */

function localRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 本地解析 #RGB / #RRGGBB（不依赖 color.js / ColorThief，保证可安全运行在 Web Worker）。 */
function parseColor(input: string, fallback: [number, number, number]): [number, number, number] {
  let value = (input || '').trim().replace(/^#/, '');
  if (value.length === 3) {
    value = value
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return fallback;
  return [Number.parseInt(value.slice(0, 2), 16), Number.parseInt(value.slice(2, 4), 16), Number.parseInt(value.slice(4, 6), 16)];
}

/* ============================================================
   截图美化
   ============================================================ */

export type MockupBgMode = 'solid' | 'gradient' | 'transparent';

export interface MockupOptions {
  /** 外边距 0–240 */
  padding: number;
  /** 圆角 0–160 */
  radius: number;
  /** 阴影强度 0–100 */
  shadow: number;
  bgMode: MockupBgMode;
  background: string;
  background2: string;
  /** 渐变方向（度）：0 左→右，90 上→下 */
  gradientAngle: number;
  windowBar: boolean;
  windowBarHeight: number;
}

export const DEFAULT_MOCKUP: MockupOptions = {
  padding: 64,
  radius: 28,
  shadow: 35,
  bgMode: 'gradient',
  background: '#dbe7f5',
  background2: '#f7f9fc',
  gradientAngle: 135,
  windowBar: false,
  windowBarHeight: 40,
};

export const MOCKUP_BG_PRESET_IDS = ['mist', 'dusk', 'warm', 'ink', 'mint'] as const;
export type MockupBgPresetId = (typeof MOCKUP_BG_PRESET_IDS)[number];

export const MOCKUP_BG_PRESETS: Record<MockupBgPresetId, { from: string; to: string; angle: number }> = {
  mist: { from: '#dbe7f5', to: '#f7f9fc', angle: 135 },
  dusk: { from: '#2e356f', to: '#c58fd8', angle: 135 },
  warm: { from: '#ffd7a8', to: '#ff9a8b', angle: 135 },
  ink: { from: '#0f172a', to: '#334155', angle: 135 },
  mint: { from: '#d7f5e8', to: '#a7d8f0', angle: 135 },
};

export function resolveMockupOptions(raw: Partial<MockupOptions> = {}): MockupOptions {
  const merged = { ...DEFAULT_MOCKUP, ...raw };
  return {
    padding: clamp(Math.round(merged.padding), 0, 240),
    radius: clamp(Math.round(merged.radius), 0, 160),
    shadow: clamp(Math.round(merged.shadow), 0, 100),
    bgMode: merged.bgMode === 'solid' || merged.bgMode === 'transparent' ? merged.bgMode : 'gradient',
    background: merged.background || DEFAULT_MOCKUP.background,
    background2: merged.background2 || DEFAULT_MOCKUP.background2,
    gradientAngle: ((Math.round(merged.gradientAngle) % 360) + 360) % 360,
    windowBar: Boolean(merged.windowBar),
    windowBarHeight: clamp(Math.round(merged.windowBarHeight), 16, 96),
  };
}

export interface MockupLayout {
  width: number;
  height: number;
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
  barHeight: number;
  shadowPad: number;
  imageX: number;
  imageY: number;
  imageW: number;
  imageH: number;
  options: MockupOptions;
}

export function computeMockupLayout(sourceW: number, sourceH: number, rawOptions: Partial<MockupOptions> = {}): MockupLayout {
  const options = resolveMockupOptions(rawOptions);
  const shadowPad = options.shadow > 0 ? Math.ceil(options.shadow * 0.45 + 6) : 0;
  const margin = options.padding + shadowPad;
  const barHeight = options.windowBar ? options.windowBarHeight : 0;
  const width = sourceW + margin * 2;
  const cardH = sourceH + barHeight;
  return {
    width,
    height: cardH + margin * 2,
    cardX: margin,
    cardY: margin,
    cardW: sourceW,
    cardH,
    barHeight,
    shadowPad,
    imageX: margin,
    imageY: margin + barHeight,
    imageW: sourceW,
    imageH: sourceH,
    options,
  };
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = clamp(r, 0, Math.min(w, h) / 2);
  ctx.beginPath();
  if (radius <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function gradientLine(x1: number, y1: number, x2: number, y2: number, angle: number): [number, number, number, number] {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  const half = (Math.abs(dx) * (x2 - x1) + Math.abs(dy) * (y2 - y1)) / 2;
  return [cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half];
}

export function composeMockup(source: HTMLCanvasElement, rawOptions: Partial<MockupOptions> = {}): HTMLCanvasElement {
  const layout = computeMockupLayout(source.width, source.height, rawOptions);
  const o = layout.options;
  const out = createCanvas(layout.width, layout.height);
  const ctx = get2d(out);

  if (o.bgMode === 'solid') {
    ctx.fillStyle = o.background;
    ctx.fillRect(0, 0, layout.width, layout.height);
  } else if (o.bgMode === 'gradient') {
    const [x0, y0, x1, y1] = gradientLine(0, 0, layout.width, layout.height, o.gradientAngle);
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, o.background);
    grad.addColorStop(1, o.background2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, layout.width, layout.height);
  }

  if (o.shadow > 0) {
    ctx.save();
    ctx.shadowColor = `rgba(8, 12, 24, ${(0.18 + (o.shadow / 100) * 0.25).toFixed(3)})`;
    ctx.shadowBlur = o.shadow * 0.55;
    ctx.shadowOffsetY = o.shadow * 0.16;
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, layout.cardX, layout.cardY, layout.cardW, layout.cardH, o.radius);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  roundRectPath(ctx, layout.cardX, layout.cardY, layout.cardW, layout.cardH, o.radius);
  ctx.clip();
  ctx.fillStyle = o.windowBar ? '#e9ecf1' : '#ffffff';
  ctx.fillRect(layout.cardX, layout.cardY, layout.cardW, layout.cardH);
  if (o.windowBar) {
    const barH = layout.barHeight;
    ctx.fillStyle = '#e9ecf1';
    ctx.fillRect(layout.cardX, layout.cardY, layout.cardW, barH);
    ctx.fillStyle = 'rgba(20, 33, 61, 0.12)';
    ctx.fillRect(layout.cardX, layout.cardY + barH - 1, layout.cardW, 1);
    const r = clamp(barH * 0.16, 3, 7);
    const cy = layout.cardY + barH / 2;
    const start = layout.cardX + barH * 0.5;
    const gap = r * 3.1;
    const dots = ['#ff5f57', '#febc2e', '#28c840'];
    dots.forEach((color, i) => {
      ctx.beginPath();
      ctx.arc(start + i * gap, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    });
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(layout.imageX, layout.imageY, layout.imageW, layout.imageH);
  ctx.drawImage(source, layout.imageX, layout.imageY, layout.imageW, layout.imageH);
  ctx.restore();
  return out;
}

/* ============================================================
   动感模糊
   ============================================================ */

export type MotionBlurMode = 'linear' | 'radial' | 'spin';

export interface MotionBlurOptions {
  mode: MotionBlurMode;
  /** 强度 1–100 */
  length: number;
  /** 线性方向 -180–180 度 */
  angle: number;
  /** 径向 / 旋转中心 0–100% */
  centerX: number;
  centerY: number;
}

export const DEFAULT_MOTION_BLUR: MotionBlurOptions = {
  mode: 'linear',
  length: 40,
  angle: 0,
  centerX: 50,
  centerY: 50,
};

export type MotionBlurPresetId = 'light' | 'speed' | 'zoom' | 'swirl' | 'pan';

export const MOTION_BLUR_PRESET_IDS: MotionBlurPresetId[] = ['light', 'speed', 'zoom', 'swirl', 'pan'];

export const MOTION_BLUR_PRESETS: Record<MotionBlurPresetId, MotionBlurOptions> = {
  light: { mode: 'linear', length: 18, angle: 20, centerX: 50, centerY: 50 },
  speed: { mode: 'linear', length: 55, angle: 0, centerX: 50, centerY: 50 },
  zoom: { mode: 'radial', length: 55, angle: 0, centerX: 50, centerY: 50 },
  swirl: { mode: 'spin', length: 60, angle: 0, centerX: 50, centerY: 50 },
  pan: { mode: 'linear', length: 80, angle: 0, centerX: 50, centerY: 50 },
};

export function normalizeMotionBlur(raw: Partial<MotionBlurOptions> = {}): MotionBlurOptions {
  const merged = { ...DEFAULT_MOTION_BLUR, ...raw };
  return {
    mode: merged.mode === 'radial' || merged.mode === 'spin' ? merged.mode : 'linear',
    length: clamp(Math.round(merged.length), 1, 100),
    angle: Math.round(clamp(merged.angle, -180, 180)),
    centerX: clamp(Math.round(merged.centerX), 0, 100),
    centerY: clamp(Math.round(merged.centerY), 0, 100),
  };
}

export function resolveMotionBlur(presetId: MotionBlurPresetId, overrides: Partial<MotionBlurOptions> = {}): MotionBlurOptions {
  const base = MOTION_BLUR_PRESETS[presetId] ?? DEFAULT_MOTION_BLUR;
  return normalizeMotionBlur({ ...base, ...overrides });
}

function sampleBilinear(data: Uint8ClampedArray, w: number, h: number, x: number, y: number, c: number): number {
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
    data[o00] * (1 - fx) * (1 - fy) +
    data[o10] * fx * (1 - fy) +
    data[o01] * (1 - fx) * fy +
    data[o11] * fx * fy
  );
}

export function motionBlurPixels(data: Uint8ClampedArray, w: number, h: number, rawOptions: Partial<MotionBlurOptions> = {}): void {
  if (w < 2 || h < 2) return;
  const o = normalizeMotionBlur(rawOptions);
  if (o.length <= 0) return;
  const src = new Uint8ClampedArray(data);
  const minSide = Math.min(w, h);
  const cx = (o.centerX / 100) * w;
  const cy = (o.centerY / 100) * h;

  if (o.mode === 'linear') {
    const rad = (o.angle * Math.PI) / 180;
    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);
    const maxDist = Math.max(1, (o.length / 100) * minSide * 0.16);
    const n = clamp(Math.ceil(maxDist * 1.5), 3, 28);
    const offX: number[] = [];
    const offY: number[] = [];
    for (let k = 0; k < n; k += 1) {
      const t = (k / (n - 1) - 0.5) * 2 * maxDist;
      offX.push(dirX * t);
      offY.push(dirY * t);
    }
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        for (let k = 0; k < n; k += 1) {
          const px = x + offX[k];
          const py = y + offY[k];
          sr += sampleBilinear(src, w, h, px, py, 0);
          sg += sampleBilinear(src, w, h, px, py, 1);
          sb += sampleBilinear(src, w, h, px, py, 2);
        }
        const oi = (y * w + x) * 4;
        data[oi] = sr / n;
        data[oi + 1] = sg / n;
        data[oi + 2] = sb / n;
      }
    }
    return;
  }

  if (o.mode === 'radial') {
    const zoom = (o.length / 100) * 0.42;
    const n = clamp(Math.ceil(o.length * 0.5), 3, 28);
    const factors: number[] = [];
    for (let k = 0; k < n; k += 1) factors.push(1 + zoom * (k / (n - 1) - 0.5));
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const ox = x + 0.5 - cx;
        const oy = y + 0.5 - cy;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        for (let k = 0; k < n; k += 1) {
          const f = factors[k];
          const px = cx + ox * f - 0.5;
          const py = cy + oy * f - 0.5;
          sr += sampleBilinear(src, w, h, px, py, 0);
          sg += sampleBilinear(src, w, h, px, py, 1);
          sb += sampleBilinear(src, w, h, px, py, 2);
        }
        const oi = (y * w + x) * 4;
        data[oi] = sr / n;
        data[oi + 1] = sg / n;
        data[oi + 2] = sb / n;
      }
    }
    return;
  }

  // spin
  const span = (o.length / 100) * Math.PI * 0.9;
  const n = clamp(Math.ceil(o.length * 0.45), 3, 30);
  const cosA: number[] = [];
  const sinA: number[] = [];
  for (let k = 0; k < n; k += 1) {
    const a = span * (k / (n - 1) - 0.5);
    cosA.push(Math.cos(a));
    sinA.push(Math.sin(a));
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const ox = x + 0.5 - cx;
      const oy = y + 0.5 - cy;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let k = 0; k < n; k += 1) {
        const ca = cosA[k];
        const sa = sinA[k];
        const px = cx + ox * ca - oy * sa - 0.5;
        const py = cy + ox * sa + oy * ca - 0.5;
        sr += sampleBilinear(src, w, h, px, py, 0);
        sg += sampleBilinear(src, w, h, px, py, 1);
        sb += sampleBilinear(src, w, h, px, py, 2);
      }
      const oi = (y * w + x) * 4;
      data[oi] = sr / n;
      data[oi + 1] = sg / n;
      data[oi + 2] = sb / n;
    }
  }
}

export function motionBlurCanvas(source: HTMLCanvasElement, options: Partial<MotionBlurOptions> = {}): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 2 || h < 2) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  motionBlurPixels(img.data, w, h, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   艺术画：油画（Kuwahara）/ 水彩 / 素描
   ============================================================ */

export type ArtStyle = 'oil' | 'watercolor' | 'sketch';

export interface ArtOptions {
  style: ArtStyle;
  /** 笔触 / 线条粗细 1–8 */
  brush: number;
  /** 纸张纹理 0–100 */
  paper: number;
}

export const DEFAULT_ART: ArtOptions = { style: 'oil', brush: 3, paper: 35 };

export const ART_STYLE_IDS: ArtStyle[] = ['oil', 'watercolor', 'sketch'];

export const ART_PRESETS: Record<ArtStyle, ArtOptions> = {
  oil: { style: 'oil', brush: 3, paper: 30 },
  watercolor: { style: 'watercolor', brush: 4, paper: 45 },
  sketch: { style: 'sketch', brush: 2, paper: 35 },
};

export function resolveArt(style: ArtStyle, overrides: Partial<ArtOptions> = {}): ArtOptions {
  const base = ART_PRESETS[style] ?? DEFAULT_ART;
  const merged = { ...base, ...overrides, style };
  return {
    style: merged.style === 'watercolor' || merged.style === 'sketch' ? merged.style : 'oil',
    brush: clamp(Math.round(merged.brush), 1, 8),
    paper: clamp(Math.round(merged.paper), 0, 100),
  };
}

function boxBlurPlane(src: Float32Array, w: number, h: number, r: number): Float32Array {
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

function buildIntegral(plane: Float32Array, w: number, h: number): Float64Array {
  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let rowSum = 0;
    const rowOff = y * w;
    const prevOff = y * stride;
    const curOff = (y + 1) * stride;
    for (let x = 0; x < w; x += 1) {
      rowSum += plane[rowOff + x];
      integral[curOff + x + 1] = integral[prevOff + x + 1] + rowSum;
    }
  }
  return integral;
}

function rectSum(integral: Float64Array, stride: number, x0: number, y0: number, x1: number, y1: number): number {
  return integral[y1 * stride + x1] - integral[y0 * stride + x1] - integral[y1 * stride + x0] + integral[y0 * stride + x0];
}

export function oilPaintPixels(data: Uint8ClampedArray, w: number, h: number, rawRadius = 3): void {
  if (w < 1 || h < 1) return;
  const radius = clamp(Math.round(rawRadius), 1, 10);
  const n = w * h;
  const pr = new Float32Array(n);
  const pg = new Float32Array(n);
  const pb = new Float32Array(n);
  const pl = new Float32Array(n);
  const pl2 = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    pr[i] = r;
    pg[i] = g;
    pb[i] = b;
    pl[i] = l;
    pl2[i] = l * l;
  }
  const stride = w + 1;
  const ir = buildIntegral(pr, w, h);
  const ig = buildIntegral(pg, w, h);
  const ib = buildIntegral(pb, w, h);
  const il = buildIntegral(pl, w, h);
  const il2 = buildIntegral(pl2, w, h);
  const out = new Uint8ClampedArray(data);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let bestVar = Number.POSITIVE_INFINITY;
      let br = 0;
      let bg = 0;
      let bb = 0;
      for (let q = 0; q < 4; q += 1) {
        const xa = q === 0 || q === 2 ? Math.max(0, x - radius) : x;
        const xb = q === 0 || q === 2 ? x + 1 : Math.min(w, x + radius + 1);
        const ya = q < 2 ? Math.max(0, y - radius) : y;
        const yb = q < 2 ? y + 1 : Math.min(h, y + radius + 1);
        const count = (xb - xa) * (yb - ya);
        if (count <= 0) continue;
        const ml = rectSum(il, stride, xa, ya, xb, yb) / count;
        const ml2 = rectSum(il2, stride, xa, ya, xb, yb) / count;
        const variance = ml2 - ml * ml;
        if (variance < bestVar) {
          bestVar = variance;
          br = rectSum(ir, stride, xa, ya, xb, yb) / count;
          bg = rectSum(ig, stride, xa, ya, xb, yb) / count;
          bb = rectSum(ib, stride, xa, ya, xb, yb) / count;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = br;
      out[o + 1] = bg;
      out[o + 2] = bb;
      out[o + 3] = data[o + 3];
    }
  }
  data.set(out);
}

export function pencilSketchPixels(data: Uint8ClampedArray, w: number, h: number, radius = 2, paper = 35, seed = 1337): void {
  if (w < 1 || h < 1) return;
  const r = clamp(Math.round(radius), 1, 5);
  const n = w * h;
  const gray = new Float32Array(n);
  const inv = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const g = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    gray[i] = g;
    inv[i] = 255 - g;
  }
  const blur = boxBlurPlane(inv, w, h, r);
  const rng = localRng(seed ^ 0x51f15e);
  const paperAmt = clamp(paper, 0, 100) / 100;
  for (let i = 0; i < n; i += 1) {
    const dodge = (gray[i] * 255) / Math.max(12, 255 - blur[i]);
    const grain = (rng() * 2 - 1) * paperAmt * 16 - paperAmt * 4;
    const v = clamp(Math.round(dodge + grain), 0, 255);
    const o = i * 4;
    data[o] = v;
    data[o + 1] = v;
    data[o + 2] = v;
  }
}

export function watercolorPixels(data: Uint8ClampedArray, w: number, h: number, radius = 4, paper = 45, seed = 1337): void {
  if (w < 1 || h < 1) return;
  const r = clamp(Math.round(radius), 1, 8);
  const n = w * h;
  const pr = new Float32Array(n);
  const pg = new Float32Array(n);
  const pb = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    pr[i] = data[o];
    pg[i] = data[o + 1];
    pb[i] = data[o + 2];
  }
  const sr = boxBlurPlane(boxBlurPlane(pr, w, h, r), w, h, r);
  const sg = boxBlurPlane(boxBlurPlane(pg, w, h, r), w, h, r);
  const sb = boxBlurPlane(boxBlurPlane(pb, w, h, r), w, h, r);
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i += 1) lum[i] = 0.299 * sr[i] + 0.587 * sg[i] + 0.114 * sb[i];
  const rng = localRng(seed ^ 0x2f9a17);
  const paperAmt = clamp(paper, 0, 100) / 100;
  const at = (x: number, y: number) => lum[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      const edge = clamp(Math.sqrt(gx * gx + gy * gy) / 150, 0, 1);
      const darken = 1 - edge * 0.55;
      const r0 = sr[i];
      const g0 = sg[i];
      const b0 = sb[i];
      const l0 = lum[i];
      const lift = (v: number, l: number) => {
        const sat = l + (v - l) * 1.22;
        const airy = sat + (255 - sat) * 0.05;
        return airy * darken;
      };
      const grain = (rng() * 2 - 1) * paperAmt * 13 - paperAmt * 2;
      const o = i * 4;
      data[o] = clamp(Math.round(lift(r0, l0) + grain), 0, 255);
      data[o + 1] = clamp(Math.round(lift(g0, l0) + grain), 0, 255);
      data[o + 2] = clamp(Math.round(lift(b0, l0) + grain), 0, 255);
    }
  }
}

export function applyArtPixels(data: Uint8ClampedArray, w: number, h: number, rawOptions: Partial<ArtOptions> = {}): void {
  const o = resolveArt(rawOptions.style ?? 'oil', rawOptions);
  if (o.style === 'oil') oilPaintPixels(data, w, h, o.brush);
  else if (o.style === 'sketch') pencilSketchPixels(data, w, h, Math.min(4, o.brush), o.paper);
  else watercolorPixels(data, w, h, o.brush, o.paper);
}

export function artCanvas(source: HTMLCanvasElement, options: Partial<ArtOptions> = {}): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 1 || h < 1) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  applyArtPixels(img.data, w, h, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   像素画
   ============================================================ */

export type PixelPaletteMode = 'auto' | 'gameboy' | 'pico8' | 'mono';

export interface PixelateOptions {
  /** 像素块大小 2–64 px */
  block: number;
  palette: PixelPaletteMode;
  /** 自动调色板的颜色数 2–64 */
  colors: number;
  dither: boolean;
}

export const DEFAULT_PIXELATE: PixelateOptions = {
  block: 8,
  palette: 'auto',
  colors: 24,
  dither: false,
};

type PaletteColor = [number, number, number];

function parsePalette(hexes: string[]): PaletteColor[] {
  return hexes.map((hex) => parseColor(hex, [0, 0, 0]));
}

export const PIXEL_PALETTES: Record<'gameboy' | 'pico8' | 'mono', PaletteColor[]> = {
  gameboy: parsePalette(['#0f380f', '#306230', '#8bac0f', '#9bbc0f']),
  pico8: parsePalette([
    '#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
    '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa',
  ]),
  mono: parsePalette(['#101010', '#f4f4f4']),
};

export type PixelatePresetId = 'classic' | 'pico8' | 'gameboy' | 'news' | 'poster';

export const PIXELATE_PRESET_IDS: PixelatePresetId[] = ['classic', 'pico8', 'gameboy', 'news', 'poster'];

export const PIXELATE_PRESETS: Record<PixelatePresetId, PixelateOptions> = {
  classic: { block: 10, palette: 'auto', colors: 32, dither: false },
  pico8: { block: 8, palette: 'pico8', colors: 16, dither: false },
  gameboy: { block: 8, palette: 'gameboy', colors: 4, dither: false },
  news: { block: 4, palette: 'mono', colors: 2, dither: true },
  poster: { block: 8, palette: 'auto', colors: 12, dither: true },
};

export function normalizePixelate(raw: Partial<PixelateOptions> = {}): PixelateOptions {
  const merged = { ...DEFAULT_PIXELATE, ...raw };
  const palette: PixelPaletteMode =
    merged.palette === 'gameboy' || merged.palette === 'pico8' || merged.palette === 'mono' ? merged.palette : 'auto';
  return {
    block: clamp(Math.round(merged.block), 2, 64),
    palette,
    colors: clamp(Math.round(merged.colors), 2, 64),
    dither: Boolean(merged.dither),
  };
}

export function resolvePixelate(presetId: PixelatePresetId, overrides: Partial<PixelateOptions> = {}): PixelateOptions {
  const base = PIXELATE_PRESETS[presetId] ?? DEFAULT_PIXELATE;
  return normalizePixelate({ ...base, ...overrides });
}

function medianCutPalette(grid: Float32Array, cellCount: number, requestK: number): PaletteColor[] {
  const k = clamp(Math.round(requestK), 1, 64);
  const maxSamples = 12000;
  const step = Math.max(1, Math.ceil(cellCount / maxSamples));
  const indices: number[] = [];
  for (let i = 0; i < cellCount; i += step) indices.push(i);
  if (indices.length === 0) return [[0, 0, 0]];

  let boxes: number[][] = [indices];
  while (boxes.length < k) {
    let bestBox = -1;
    let bestRange = 0;
    let bestChannel = 0;
    for (let b = 0; b < boxes.length; b += 1) {
      const box = boxes[b];
      if (box.length < 2) continue;
      let minR = 255;
      let maxR = 0;
      let minG = 255;
      let maxG = 0;
      let minB = 255;
      let maxB = 0;
      for (const idx of box) {
        const r = grid[idx * 3];
        const g = grid[idx * 3 + 1];
        const bl = grid[idx * 3 + 2];
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (g < minG) minG = g;
        if (g > maxG) maxG = g;
        if (bl < minB) minB = bl;
        if (bl > maxB) maxB = bl;
      }
      const rr = maxR - minR;
      const gr = maxG - minG;
      const br = maxB - minB;
      const range = Math.max(rr, gr, br);
      if (range > bestRange) {
        bestRange = range;
        bestBox = b;
        bestChannel = range === rr ? 0 : range === gr ? 1 : 2;
      }
    }
    if (bestBox < 0 || bestRange <= 0) break;
    const box = boxes[bestBox];
    box.sort((a, b) => grid[a * 3 + bestChannel] - grid[b * 3 + bestChannel]);
    const mid = Math.floor(box.length / 2);
    boxes = [...boxes.slice(0, bestBox), box.slice(0, mid), box.slice(mid), ...boxes.slice(bestBox + 1)];
  }

  return boxes.map((box) => {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (const idx of box) {
      sr += grid[idx * 3];
      sg += grid[idx * 3 + 1];
      sb += grid[idx * 3 + 2];
    }
    const len = Math.max(1, box.length);
    return [Math.round(sr / len), Math.round(sg / len), Math.round(sb / len)] as PaletteColor;
  });
}

function nearestPaletteIndex(r: number, g: number, b: number, palette: PaletteColor[]): number {
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < palette.length; i += 1) {
    const dr = r - palette[i][0];
    const dg = g - palette[i][1];
    const db = b - palette[i][2];
    const dist = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

function quantizeGrid(grid: Float32Array, gw: number, gh: number, palette: PaletteColor[], dither: boolean): Float32Array {
  const out = new Float32Array(grid.length);
  if (!dither) {
    for (let i = 0; i < gw * gh; i += 1) {
      const p = palette[nearestPaletteIndex(grid[i * 3], grid[i * 3 + 1], grid[i * 3 + 2], palette)];
      out[i * 3] = p[0];
      out[i * 3 + 1] = p[1];
      out[i * 3 + 2] = p[2];
    }
    return out;
  }
  const err = new Float32Array(grid.length);
  const spread = (idx: number, er: number, eg: number, eb: number, w: number) => {
    err[idx * 3] += er * w;
    err[idx * 3 + 1] += eg * w;
    err[idx * 3 + 2] += eb * w;
  };
  for (let y = 0; y < gh; y += 1) {
    for (let x = 0; x < gw; x += 1) {
      const i = y * gw + x;
      const r = clamp(grid[i * 3] + err[i * 3], 0, 255);
      const g = clamp(grid[i * 3 + 1] + err[i * 3 + 1], 0, 255);
      const b = clamp(grid[i * 3 + 2] + err[i * 3 + 2], 0, 255);
      const p = palette[nearestPaletteIndex(r, g, b, palette)];
      out[i * 3] = p[0];
      out[i * 3 + 1] = p[1];
      out[i * 3 + 2] = p[2];
      const er = r - p[0];
      const eg = g - p[1];
      const eb = b - p[2];
      if (x + 1 < gw) spread(i + 1, er, eg, eb, 7 / 16);
      if (y + 1 < gh) {
        if (x > 0) spread(i + gw - 1, er, eg, eb, 3 / 16);
        spread(i + gw, er, eg, eb, 5 / 16);
        if (x + 1 < gw) spread(i + gw + 1, er, eg, eb, 1 / 16);
      }
    }
  }
  return out;
}

export function pixelatePixels(data: Uint8ClampedArray, w: number, h: number, rawOptions: Partial<PixelateOptions> = {}): void {
  if (w < 1 || h < 1) return;
  const o = normalizePixelate(rawOptions);
  const block = o.block;
  const gw = Math.ceil(w / block);
  const gh = Math.ceil(h / block);
  const cells = gw * gh;
  const grid = new Float32Array(cells * 3);
  const alpha = new Uint8ClampedArray(cells);
  for (let cy = 0; cy < gh; cy += 1) {
    const y0 = cy * block;
    const y1 = Math.min(h, y0 + block);
    for (let cx = 0; cx < gw; cx += 1) {
      const x0 = cx * block;
      const x1 = Math.min(w, x0 + block);
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      let count = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const i = (y * w + x) * 4;
          sr += data[i];
          sg += data[i + 1];
          sb += data[i + 2];
          sa += data[i + 3];
          count += 1;
        }
      }
      const ci = cy * gw + cx;
      const denom = Math.max(1, count);
      grid[ci * 3] = sr / denom;
      grid[ci * 3 + 1] = sg / denom;
      grid[ci * 3 + 2] = sb / denom;
      alpha[ci] = sa / denom;
    }
  }
  const palette = o.palette === 'auto' ? medianCutPalette(grid, cells, o.colors) : PIXEL_PALETTES[o.palette];
  const quantized = quantizeGrid(grid, gw, gh, palette, o.dither);
  for (let y = 0; y < h; y += 1) {
    const cy = Math.floor(y / block);
    for (let x = 0; x < w; x += 1) {
      const cx = Math.floor(x / block);
      const ci = cy * gw + cx;
      const i = (y * w + x) * 4;
      data[i] = quantized[ci * 3];
      data[i + 1] = quantized[ci * 3 + 1];
      data[i + 2] = quantized[ci * 3 + 2];
      data[i + 3] = alpha[ci];
    }
  }
}

export function pixelateCanvas(source: HTMLCanvasElement, options: Partial<PixelateOptions> = {}): HTMLCanvasElement {
  const out = cloneCanvas(source);
  const w = out.width;
  const h = out.height;
  if (w < 1 || h < 1) return out;
  const ctx = get2d(out, true);
  const img = ctx.getImageData(0, 0, w, h);
  pixelatePixels(img.data, w, h, options);
  ctx.putImageData(img, 0, 0);
  return out;
}

/* ============================================================
   联系表
   ============================================================ */

export type ContactAspect = '3:2' | '4:3' | '1:1' | '16:9';

export const CONTACT_ASPECTS: ContactAspect[] = ['3:2', '4:3', '1:1', '16:9'];

export interface ContactSheetOptions {
  cols: number;
  cellWidth: number;
  gap: number;
  padding: number;
  background: string;
  aspect: ContactAspect;
  labelSize: number;
}

export const DEFAULT_CONTACT_SHEET: ContactSheetOptions = {
  cols: 4,
  cellWidth: 220,
  gap: 12,
  padding: 20,
  background: '#14171f',
  aspect: '3:2',
  labelSize: 13,
};

export interface ContactSheetCell {
  x: number;
  y: number;
  w: number;
  h: number;
  index: number;
}

export interface ContactSheetLayout {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cellWidth: number;
  thumbHeight: number;
  labelHeight: number;
  cells: ContactSheetCell[];
  options: ContactSheetOptions;
}

function contactAspectRatio(aspect: ContactAspect): number {
  if (aspect === '4:3') return 4 / 3;
  if (aspect === '1:1') return 1;
  if (aspect === '16:9') return 16 / 9;
  return 3 / 2;
}

export function resolveContactSheet(raw: Partial<ContactSheetOptions> = {}): ContactSheetOptions {
  const merged = { ...DEFAULT_CONTACT_SHEET, ...raw };
  const aspect: ContactAspect = merged.aspect === '4:3' || merged.aspect === '1:1' || merged.aspect === '16:9' ? merged.aspect : '3:2';
  return {
    cols: clamp(Math.round(merged.cols), 1, 8),
    cellWidth: clamp(Math.round(merged.cellWidth), 80, 480),
    gap: clamp(Math.round(merged.gap), 0, 64),
    padding: clamp(Math.round(merged.padding), 0, 120),
    background: merged.background || DEFAULT_CONTACT_SHEET.background,
    aspect,
    labelSize: clamp(Math.round(merged.labelSize), 10, 24),
  };
}

export function computeContactSheetLayout(count: number, rawOptions: Partial<ContactSheetOptions> = {}): ContactSheetLayout {
  const options = resolveContactSheet(rawOptions);
  const n = Math.max(1, Math.round(count));
  const cols = Math.max(1, Math.min(options.cols, n));
  const rows = Math.ceil(n / cols);
  const thumbHeight = Math.max(1, Math.round(options.cellWidth / contactAspectRatio(options.aspect)));
  const labelHeight = Math.round(options.labelSize * 1.9);
  const width = options.padding * 2 + cols * options.cellWidth + (cols - 1) * options.gap;
  const height = options.padding * 2 + rows * (thumbHeight + labelHeight) + (rows - 1) * options.gap;
  const cells: ContactSheetCell[] = [];
  for (let i = 0; i < n; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    cells.push({
      x: options.padding + col * (options.cellWidth + options.gap),
      y: options.padding + row * (thumbHeight + labelHeight + options.gap),
      w: options.cellWidth,
      h: thumbHeight,
      index: i,
    });
  }
  return { width, height, cols, rows, cellWidth: options.cellWidth, thumbHeight, labelHeight, cells, options };
}

export function contrastTextColor(background: string): string {
  const [r, g, b] = parseColor(background, [20, 23, 31]);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.55 ? '#f5f7fa' : '#14213d';
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, Math.max(0, lo)).trimEnd()}…`;
}

export function composeContactSheet(sources: HTMLCanvasElement[], names: string[], rawOptions: Partial<ContactSheetOptions> = {}): HTMLCanvasElement {
  const layout = computeContactSheetLayout(sources.length, rawOptions);
  const o = layout.options;
  const out = createCanvas(layout.width, layout.height);
  const ctx = get2d(out);
  ctx.fillStyle = o.background;
  ctx.fillRect(0, 0, layout.width, layout.height);
  const lightText = contrastTextColor(o.background) === '#f5f7fa';
  const cellBg = lightText ? 'rgba(255, 255, 255, 0.06)' : 'rgba(10, 16, 30, 0.05)';
  const cellBorder = lightText ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 16, 30, 0.12)';
  const textColor = contrastTextColor(o.background);

  for (const cell of layout.cells) {
    ctx.fillStyle = cellBg;
    ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
    const src = sources[cell.index];
    if (src && src.width > 0 && src.height > 0) {
      const scale = Math.min(cell.w / src.width, cell.h / src.height);
      const dw = src.width * scale;
      const dh = src.height * scale;
      ctx.drawImage(src, cell.x + (cell.w - dw) / 2, cell.y + (cell.h - dh) / 2, dw, dh);
    }
    ctx.strokeStyle = cellBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(cell.x + 0.5, cell.y + 0.5, Math.max(0, cell.w - 1), Math.max(0, cell.h - 1));

    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.font = `500 ${o.labelSize}px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const label = `${String(cell.index + 1).padStart(2, '0')}  ${names[cell.index] ?? ''}`;
    ctx.fillText(fitText(ctx, label, Math.max(10, cell.w - 4)), cell.x + 2, cell.y + cell.h + layout.labelHeight / 2);
    ctx.restore();
  }
  return out;
}
