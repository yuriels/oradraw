import { OradrawError } from './types';
import { baseNameOf, clamp } from './format';
import { MAX_PIXELS, MAX_SIDE, createCanvas, get2d } from './canvas';
import { roundedRectPath } from './grid';

/* ============================================================
   水印边框：边框 / 拍立得 / 底部字幕条 / 画面叠加，支持 EXIF 自动文案
   ============================================================ */

export type WatermarkFrameLayout = 'frame' | 'polaroid' | 'bar' | 'overlay';
export type WatermarkFrameAlign = 'left' | 'center' | 'right';

export interface WatermarkFrameText {
  title: string;
  subtitle: string;
  footer: string;
}

export interface WatermarkFrameOptions {
  layout: WatermarkFrameLayout;
  /** 基准留白 px（以短边 1000px 为基准，按图片比例缩放）0–200 */
  padding: number;
  /** 图片圆角 0–80（随比例缩放） */
  radius: number;
  background: string;
  textColor: string;
  secondaryColor: string;
  /** 字号缩放 40–220（%） */
  fontScale: number;
  align: WatermarkFrameAlign;
  /** 画面叠加模式的底部渐变遮罩浓度 0–100 */
  scrim: number;
}

export const DEFAULT_WATERMARK_FRAME: WatermarkFrameOptions = {
  layout: 'frame',
  padding: 44,
  radius: 0,
  background: '#ffffff',
  textColor: '#14213d',
  secondaryColor: '#667289',
  fontScale: 100,
  align: 'left',
  scrim: 64,
};

export type WatermarkFramePresetId = 'classic' | 'dark' | 'polaroid' | 'cinema' | 'bar';

export const WATERMARK_FRAME_PRESET_IDS: WatermarkFramePresetId[] = ['classic', 'dark', 'polaroid', 'cinema', 'bar'];

export const WATERMARK_FRAME_PRESETS: Record<WatermarkFramePresetId, WatermarkFrameOptions> = {
  classic: { ...DEFAULT_WATERMARK_FRAME },
  dark: {
    layout: 'frame',
    padding: 44,
    radius: 0,
    background: '#0f172a',
    textColor: '#f5f7fa',
    secondaryColor: '#94a3b8',
    fontScale: 100,
    align: 'left',
    scrim: 64,
  },
  polaroid: {
    layout: 'polaroid',
    padding: 46,
    radius: 0,
    background: '#fafaf7',
    textColor: '#242424',
    secondaryColor: '#6b7280',
    fontScale: 110,
    align: 'center',
    scrim: 64,
  },
  cinema: {
    layout: 'overlay',
    padding: 44,
    radius: 0,
    background: '#000000',
    textColor: '#ffffff',
    secondaryColor: '#e2e8f0',
    fontScale: 100,
    align: 'left',
    scrim: 72,
  },
  bar: {
    layout: 'bar',
    padding: 36,
    radius: 0,
    background: '#f4f2ec',
    textColor: '#14213d',
    secondaryColor: '#667289',
    fontScale: 108,
    align: 'left',
    scrim: 64,
  },
};

export function resolveWatermarkFrameOptions(raw: Partial<WatermarkFrameOptions> = {}): WatermarkFrameOptions {
  const merged = { ...DEFAULT_WATERMARK_FRAME, ...raw };
  return {
    layout: merged.layout === 'polaroid' || merged.layout === 'bar' || merged.layout === 'overlay' ? merged.layout : 'frame',
    padding: clamp(Math.round(merged.padding), 0, 200),
    radius: clamp(Math.round(merged.radius), 0, 80),
    background: merged.background || DEFAULT_WATERMARK_FRAME.background,
    textColor: merged.textColor || DEFAULT_WATERMARK_FRAME.textColor,
    secondaryColor: merged.secondaryColor || DEFAULT_WATERMARK_FRAME.secondaryColor,
    fontScale: clamp(Math.round(merged.fontScale), 40, 220),
    align: merged.align === 'center' || merged.align === 'right' ? merged.align : 'left',
    scrim: clamp(Math.round(merged.scrim), 0, 100),
  };
}

export function resolveWatermarkFramePreset(
  presetId: WatermarkFramePresetId,
  overrides: Partial<WatermarkFrameOptions> = {},
): WatermarkFrameOptions {
  const base = WATERMARK_FRAME_PRESETS[presetId] ?? DEFAULT_WATERMARK_FRAME;
  return resolveWatermarkFrameOptions({ ...base, ...overrides });
}

export interface WatermarkFrameLine {
  kind: 'title' | 'subtitle' | 'footer';
  text: string;
  size: number;
  lineHeight: number;
}

export interface WatermarkFrameLayoutInfo {
  width: number;
  height: number;
  scale: number;
  padding: number;
  radius: number;
  imageX: number;
  imageY: number;
  imageW: number;
  imageH: number;
  titleSize: number;
  subtitleSize: number;
  footerSize: number;
  lineGap: number;
  textBlockHeight: number;
  textTop: number;
  textXLeft: number;
  textXCenter: number;
  textXRight: number;
  overlayScrimTop: number;
  overlayScrimHeight: number;
  lines: WatermarkFrameLine[];
  options: WatermarkFrameOptions;
}

export function computeWatermarkFrameLayout(
  sourceW: number,
  sourceH: number,
  text: Partial<WatermarkFrameText>,
  rawOptions: Partial<WatermarkFrameOptions> = {},
): WatermarkFrameLayoutInfo {
  const options = resolveWatermarkFrameOptions(rawOptions);
  const w = Math.max(1, Math.round(sourceW));
  const h = Math.max(1, Math.round(sourceH));
  const minSide = Math.min(w, h);
  const scale = clamp(minSide / 1000, 0.45, 2.5);
  const padding = Math.round(options.padding * scale);
  const radius = Math.round(options.radius * scale);
  const titleSize = clamp(Math.round(minSide * 0.032 * (options.fontScale / 100)), 12, 240);
  const subtitleSize = Math.max(10, Math.round(titleSize * 0.58));
  const footerSize = Math.max(9, Math.round(titleSize * 0.46));
  const lineGap = Math.max(2, Math.round(titleSize * 0.3));

  const spec: { kind: WatermarkFrameLine['kind']; text: string; size: number }[] = [];
  const title = (text.title ?? '').trim();
  const subtitle = (text.subtitle ?? '').trim();
  const footer = (text.footer ?? '').trim();
  if (title) spec.push({ kind: 'title', text: title, size: titleSize });
  if (subtitle) spec.push({ kind: 'subtitle', text: subtitle, size: subtitleSize });
  if (footer) spec.push({ kind: 'footer', text: footer, size: footerSize });
  const lines: WatermarkFrameLine[] = spec.map((line) => ({ ...line, lineHeight: Math.round(line.size * 1.25) }));
  const textBlockHeight =
    lines.reduce((sum, line) => sum + line.lineHeight, 0) + (lines.length > 1 ? lineGap * (lines.length - 1) : 0);
  const hasText = lines.length > 0;

  let width = w;
  let height = h;
  let imageX = 0;
  let imageY = 0;
  let textTop = 0;
  let overlayScrimTop = 0;
  let overlayScrimHeight = 0;

  if (options.layout === 'overlay') {
    width = w;
    height = h;
    imageX = 0;
    imageY = 0;
    if (hasText) {
      textTop = h - padding - textBlockHeight;
      overlayScrimHeight = clamp(Math.round(textBlockHeight + padding * 2.2), 1, h);
      overlayScrimTop = h - overlayScrimHeight;
    }
  } else if (options.layout === 'bar') {
    width = w;
    height = h;
    imageX = 0;
    imageY = 0;
    const gap = hasText ? Math.round(titleSize * 0.55 + padding * 0.25) : 0;
    const bottomPad = hasText ? Math.round(padding * 0.85) : 0;
    height = h + (hasText ? gap + textBlockHeight + bottomPad : 0);
    textTop = h + gap;
  } else if (options.layout === 'polaroid') {
    const gap = hasText ? Math.round(titleSize * 0.8) : 0;
    const bottomPad = Math.round(padding * 1.5);
    width = w + padding * 2;
    height = padding + h + (hasText ? gap + textBlockHeight : 0) + bottomPad;
    imageX = padding;
    imageY = padding;
    textTop = padding + h + gap;
  } else {
    const gap = hasText ? Math.round(titleSize * 0.5 + padding * 0.2) : 0;
    width = w + padding * 2;
    height = padding + h + (hasText ? gap + textBlockHeight : 0) + padding;
    imageX = padding;
    imageY = padding;
    textTop = padding + h + gap;
  }

  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new OradrawError('TOO_LARGE', `水印边框输出尺寸 ${width}×${height} 超过上限，请减小留白或字号`);
  }

  return {
    width,
    height,
    scale,
    padding,
    radius,
    imageX,
    imageY,
    imageW: w,
    imageH: h,
    titleSize,
    subtitleSize,
    footerSize,
    lineGap,
    textBlockHeight,
    textTop,
    textXLeft: padding,
    textXCenter: Math.round(width / 2),
    textXRight: width - padding,
    overlayScrimTop,
    overlayScrimHeight,
    lines,
    options,
  };
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function trimNumber(value: number, digits = 1): string {
  const fixed = value.toFixed(digits);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 从 EXIF 记录生成水印边框文案：相机型号 / 拍摄参数 / 拍摄时间。 */
export function buildExifCaption(record: Record<string, unknown> | null | undefined, fallbackName = ''): WatermarkFrameText {
  const base = fallbackName ? baseNameOf(fallbackName).replace(/\.[^.]+$/, '') || fallbackName : 'Oradraw';
  if (!record) return { title: base, subtitle: '', footer: '' };
  const make = typeof record.Make === 'string' ? record.Make.trim() : '';
  const model = typeof record.Model === 'string' ? record.Model.trim() : '';
  let title: string;
  if (make && model) {
    title = model.toLowerCase().includes(make.toLowerCase()) ? model : `${make} ${model}`;
  } else {
    title = model || make || base;
  }

  const parts: string[] = [];
  const focal = toNumber(record.FocalLength) ?? toNumber(record.FocalLengthIn35mmFormat);
  if (focal && focal > 0) parts.push(`${trimNumber(focal, 1)}mm`);
  const fnum = toNumber(record.FNumber);
  if (fnum && fnum > 0) parts.push(`f/${trimNumber(fnum, 1)}`);
  const exposure = toNumber(record.ExposureTime);
  if (exposure && exposure > 0) {
    if (exposure >= 1) parts.push(`${trimNumber(exposure, 1)}s`);
    else {
      const denom = Math.round(1 / exposure);
      parts.push(denom > 0 ? `1/${denom}s` : `${trimNumber(exposure, 3)}s`);
    }
  }
  const isoRaw = record.ISO ?? record.ISOSpeedRatings;
  const iso = toNumber(isoRaw) ?? (Array.isArray(isoRaw) ? toNumber(isoRaw[0]) : undefined);
  if (iso && iso > 0) parts.push(`ISO ${Math.round(iso)}`);

  const dateVal = record.DateTimeOriginal ?? record.CreateDate ?? record.ModifyDate;
  let footer = '';
  if (dateVal instanceof Date && !Number.isNaN(dateVal.getTime())) {
    footer = `${dateVal.getFullYear()}.${pad2(dateVal.getMonth() + 1)}.${pad2(dateVal.getDate())} ${pad2(dateVal.getHours())}:${pad2(dateVal.getMinutes())}`;
  } else if (typeof dateVal === 'string') {
    const match = dateVal.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})/);
    if (match) footer = `${match[1]}.${match[2]}.${match[3]} ${match[4]}:${match[5]}`;
  }

  return { title, subtitle: parts.join(' · '), footer };
}

const WF_SANS = '"Inter", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';

function fitTextWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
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

/** 在画布上绘制水印边框，返回新画布。 */
export function watermarkFrameCanvas(
  source: HTMLCanvasElement,
  text: Partial<WatermarkFrameText>,
  rawOptions: Partial<WatermarkFrameOptions> = {},
): HTMLCanvasElement {
  const layout = computeWatermarkFrameLayout(source.width, source.height, text, rawOptions);
  const o = layout.options;
  const out = createCanvas(layout.width, layout.height);
  const ctx = get2d(out);

  if (o.layout !== 'overlay') {
    ctx.fillStyle = o.background;
    ctx.fillRect(0, 0, layout.width, layout.height);
  }

  ctx.save();
  if (layout.radius > 0 && o.layout !== 'overlay') {
    ctx.clip(roundedRectPath(layout.imageX, layout.imageY, layout.imageW, layout.imageH, layout.radius));
  } else {
    ctx.beginPath();
    ctx.rect(layout.imageX, layout.imageY, layout.imageW, layout.imageH);
    ctx.clip();
  }
  ctx.drawImage(source, layout.imageX, layout.imageY, layout.imageW, layout.imageH);
  ctx.restore();

  if (o.layout === 'overlay' && layout.overlayScrimHeight > 0) {
    const alpha = clamp(o.scrim, 0, 100) / 100;
    const grad = ctx.createLinearGradient(0, layout.overlayScrimTop, 0, layout.height);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.45, `rgba(0, 0, 0, ${(alpha * 0.55).toFixed(3)})`);
    grad.addColorStop(1, `rgba(0, 0, 0, ${alpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, layout.overlayScrimTop, layout.width, layout.overlayScrimHeight);
  }

  if (layout.lines.length > 0) {
    const maxWidth = Math.max(10, layout.width - layout.padding * 2);
    const align = o.align;
    const x = align === 'center' ? layout.textXCenter : align === 'right' ? layout.textXRight : layout.textXLeft;
    let y = layout.textTop;
    for (const line of layout.lines) {
      const weight = line.kind === 'title' ? 700 : line.kind === 'subtitle' ? 500 : 400;
      ctx.font = `${weight} ${line.size}px ${WF_SANS}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
      ctx.fillStyle = line.kind === 'title' ? o.textColor : o.secondaryColor;
      ctx.fillText(fitTextWidth(ctx, line.text, maxWidth), x, y + line.lineHeight / 2);
      y += line.lineHeight + layout.lineGap;
    }
  }

  return out;
}
