import type { EncodeFormat, ProcessOutput, Runtime } from './types';
import { clamp, detectFormat, extForFormat, replaceExtension } from './format';
import { cloneCanvas, createCanvas, decodeToCanvas, get2d } from './canvas';
import { encodeCanvas } from './encode';

export type WatermarkAnchor = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br' | 'tile';
export type WatermarkType = 'text' | 'image';

export interface WatermarkOptions {
  type: WatermarkType;
  text: string;
  /** 字号：占图片最小边长的百分比 1–60 */
  fontSizePct: number;
  color: string;
  /** 不透明度 0–100 */
  opacity: number;
  /** 旋转角度（度） */
  rotation: number;
  anchor: WatermarkAnchor;
  /** 距边缘：占最小边长的百分比 0–40 */
  marginPct: number;
  /** 平铺间距：占水印块尺寸的百分比 0–300 */
  tileGapPct: number;
  /** 图片水印宽度：占输出宽度的百分比 1–100 */
  logoScalePct: number;
  shadow: boolean;
  /** 图片水印图源 */
  logo?: CanvasImageSource | null;
  logoWidth?: number;
  logoHeight?: number;
}

export const DEFAULT_WATERMARK: WatermarkOptions = {
  type: 'text',
  text: 'Oradraw',
  fontSizePct: 6,
  color: '#ffffff',
  opacity: 70,
  rotation: 0,
  anchor: 'br',
  marginPct: 4,
  tileGapPct: 40,
  logoScalePct: 20,
  shadow: true,
  logo: null,
  logoWidth: 0,
  logoHeight: 0,
};

const WATERMARK_FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Helvetica Neue", Arial, sans-serif';

function buildStamp(width: number, height: number, options: WatermarkOptions): HTMLCanvasElement | null {
  const minSide = Math.min(width, height);
  if (options.type === 'image') {
    if (!options.logo || !options.logoWidth || !options.logoHeight) return null;
    const lw = Math.max(8, Math.round((width * clamp(options.logoScalePct, 1, 100)) / 100));
    const lh = Math.max(1, Math.round((lw * options.logoHeight) / options.logoWidth));
    const stamp = createCanvas(lw, lh);
    get2d(stamp).drawImage(options.logo, 0, 0, lw, lh);
    return stamp;
  }

  const text = options.text.replace(/\r/g, '').trim();
  if (!text) return null;
  const size = Math.max(8, (minSide * clamp(options.fontSizePct, 0.5, 60)) / 100);
  const font = `700 ${size}px ${WATERMARK_FONT}`;
  const measure = createCanvas(8, 8).getContext('2d');
  if (!measure) return null;
  measure.font = font;
  const lines = text.split('\n');
  const lineHeight = size * 1.25;
  const textWidth = Math.max(1, ...lines.map((line) => measure.measureText(line).width));
  const pad = Math.ceil(size * 0.2);
  const stamp = createCanvas(Math.ceil(textWidth + pad * 2), Math.ceil(lineHeight * lines.length + pad * 2));
  const ctx = get2d(stamp);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = options.color;
  lines.forEach((line, index) => ctx.fillText(line, stamp.width / 2, pad + lineHeight * (index + 0.5)));
  return stamp;
}

/** 在画布上绘制水印（文字 / 图片，九宫格定位或平铺，支持旋转、透明度与投影）。 */
export function drawWatermark(ctx: CanvasRenderingContext2D, width: number, height: number, options: WatermarkOptions): void {
  const stamp = buildStamp(width, height, options);
  if (!stamp) return;
  const sw = stamp.width;
  const sh = stamp.height;
  const minSide = Math.min(width, height);
  const opacity = clamp(options.opacity, 0, 100) / 100;
  const rotation = (options.rotation * Math.PI) / 180;

  ctx.save();
  ctx.globalAlpha = opacity;
  if (options.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = Math.min(sw, sh) * 0.08;
    ctx.shadowOffsetY = Math.min(sw, sh) * 0.02;
  }

  if (options.anchor === 'tile') {
    const gap = clamp(options.tileGapPct, 0, 300) / 100;
    const stepX = Math.max(4, sw * (1 + gap));
    const stepY = Math.max(4, sh * (1 + gap));
    const diag = Math.hypot(width, height);
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rotation);
    let row = 0;
    for (let y = -diag / 2; y < diag / 2; y += stepY) {
      const offset = row % 2 === 0 ? 0 : stepX / 2;
      for (let x = -diag / 2 - stepX + offset; x < diag / 2 + stepX; x += stepX) {
        ctx.drawImage(stamp, Math.round(x), Math.round(y));
      }
      row += 1;
    }
  } else {
    const margin = (minSide * clamp(options.marginPct, 0, 40)) / 100;
    const rowChar = options.anchor[0];
    const colChar = options.anchor[1];
    const cx = colChar === 'l' ? margin + sw / 2 : colChar === 'r' ? width - margin - sw / 2 : width / 2;
    const cy = rowChar === 't' ? margin + sh / 2 : rowChar === 'b' ? height - margin - sh / 2 : height / 2;
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.drawImage(stamp, -sw / 2, -sh / 2);
  }
  ctx.restore();
}

export function watermarkCanvas(source: HTMLCanvasElement, options: WatermarkOptions): HTMLCanvasElement {
  const out = cloneCanvas(source);
  drawWatermark(get2d(out), out.width, out.height, options);
  return out;
}

/** 给单张图片加上水印并按原格式（无法原样输出时转 PNG）导出。 */
export async function watermarkImage(
  blob: Blob,
  name: string,
  options: WatermarkOptions,
  runtime: Runtime = {},
): Promise<ProcessOutput> {
  const inputFormat = detectFormat({ type: blob.type, name });
  const source = await decodeToCanvas(blob, name);
  const out = watermarkCanvas(source, options);
  const format: EncodeFormat =
    inputFormat === 'jpeg' || inputFormat === 'png' || inputFormat === 'webp' || inputFormat === 'avif' ? inputFormat : 'png';
  const { blob: outBlob } = await encodeCanvas(out, format, 90, runtime);
  return {
    files: [
      {
        name: replaceExtension(name, `wm.${extForFormat(format)}`),
        blob: outBlob,
        width: out.width,
        height: out.height,
      },
    ],
    inputSize: blob.size,
    meta: { format },
  };
}
