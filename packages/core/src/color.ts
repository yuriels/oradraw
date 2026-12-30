import Color from 'colorjs.io';
import { getColorSync, getPaletteSync } from 'colorthief';
import { clamp } from './format';

export interface ColorFormats {
  hex: string;
  /** CSS 现代语法 rgb(r g b) */
  rgb: string;
  hsl: string;
  oklch: string;
  rgbArr: [number, number, number];
}

export interface PaletteEntry {
  hex: string;
  rgb: [number, number, number];
  /** 按最近色分类估算的画面占比 0–1 */
  ratio: number;
  formats: ColorFormats;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): [number, number, number] | null {
  let value = hex.trim().replace(/^#/, '');
  if (value.length === 3 || value.length === 4) {
    value = value
      .slice(0, 3)
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return null;
  return [Number.parseInt(value.slice(0, 2), 16), Number.parseInt(value.slice(2, 4), 16), Number.parseInt(value.slice(4, 6), 16)];
}

const BLACK: ColorFormats = { hex: '#000000', rgb: 'rgb(0 0 0)', hsl: 'hsl(0 0% 0%)', oklch: 'oklch(0% 0 0)', rgbArr: [0, 0, 0] };

/** 用 colorjs.io 计算 HEX / RGB / HSL / OKLCH 多种色值表示。 */
export function describeColor(input: string): ColorFormats {
  let color: Color;
  try {
    color = new Color(input);
    if (!input.trim()) return BLACK;
  } catch {
    return BLACK;
  }
  const srgb = color.to('srgb').coords;
  const rgbArr = srgb.map((v) => clamp(Math.round((v ?? 0) * 255), 0, 255)) as [number, number, number];
  const hex = rgbToHex(rgbArr[0], rgbArr[1], rgbArr[2]);

  const hsl = color.to('hsl').coords;
  const h0 = hsl[0] ?? 0;
  const h = Number.isFinite(h0) ? ((h0 % 360) + 360) % 360 : 0;
  const hslStr = `hsl(${Math.round(h)} ${Math.round(hsl[1] ?? 0)}% ${Math.round(hsl[2] ?? 0)}%)`;

  const ok = color.to('oklch').coords;
  const okL = ok[0] ?? 0;
  const okC = ok[1] ?? 0;
  const okH0 = ok[2] ?? 0;
  const okH = Number.isFinite(okH0) ? ((okH0 % 360) + 360) % 360 : 0;
  const oklchStr = `oklch(${(okL * 100).toFixed(1)}% ${Math.max(0, okC).toFixed(3)} ${okH.toFixed(1)})`;

  return { hex, rgb: `rgb(${rgbArr[0]} ${rgbArr[1]} ${rgbArr[2]})`, hsl: hslStr, oklch: oklchStr, rgbArr };
}

/** 读取画布上某个像素的颜色。 */
export function samplePixel(canvas: HTMLCanvasElement, x: number, y: number): [number, number, number, number] | null {
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const d = ctx.getImageData(px, py, 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
}

/**
 * 使用 ColorThief（MMCQ 量化）提取配色板，并额外按最近色分类估算每个颜色在画面中的占比。
 */
export function extractPalette(canvas: HTMLCanvasElement, colorCount = 6, quality = 10): PaletteEntry[] {
  const count = clamp(Math.round(colorCount), 2, 12);
  const q = clamp(Math.round(quality), 1, 10);

  type ThiefColor = NonNullable<ReturnType<typeof getPaletteSync>>[number];
  let colors: ThiefColor[] | null = null;
  try {
    colors = getPaletteSync(canvas, { colorCount: count, quality: q });
  } catch {
    colors = null;
  }
  if (!colors || colors.length === 0) {
    const dominant = getColorSync(canvas, { quality: q });
    colors = dominant ? [dominant] : [];
  }
  if (colors.length === 0) return [];

  const hexes = colors.map((c) => c.hex());
  const rgbs = hexes.map((hex) => hexToRgb(hex) ?? ([0, 0, 0] as [number, number, number]));
  const counts = new Array<number>(hexes.length).fill(0);

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx && canvas.width > 0 && canvas.height > 0) {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y += q) {
      for (let x = 0; x < canvas.width; x += q) {
        const i = (y * canvas.width + x) * 4;
        if (data[i + 3] < 16) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        let best = 0;
        let bestDist = Number.POSITIVE_INFINITY;
        for (let k = 0; k < rgbs.length; k += 1) {
          const dr = r - rgbs[k][0];
          const dg = g - rgbs[k][1];
          const db = b - rgbs[k][2];
          // 感知加权（绿色权重更高）
          const dist = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
          if (dist < bestDist) {
            bestDist = dist;
            best = k;
          }
        }
        counts[best] += 1;
      }
    }
  }

  const total = counts.reduce((sum, n) => sum + n, 0) || 1;
  const entries: PaletteEntry[] = hexes.map((hex, i) => ({
    hex,
    rgb: rgbs[i],
    ratio: counts[i] / total,
    formats: describeColor(hex),
  }));
  entries.sort((a, b) => b.ratio - a.ratio);
  return entries;
}
