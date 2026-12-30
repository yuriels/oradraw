import { optimize } from 'svgo/browser';
import { OradrawError } from './types';
import type { Runtime } from './types';
import { clamp } from './format';
import { createCanvas, get2d } from './canvas';
import { encodeCanvas } from './encode';

export interface SvgOptimizeResult {
  data: string;
  originalBytes: number;
  optimizedBytes: number;
}

/** 使用 SVGO 无损压缩 SVG 源码（保留 viewBox，开启 multipass）。 */
export function optimizeSvg(svgText: string, options: { multipass?: boolean } = {}): SvgOptimizeResult {
  if (!/<svg[\s>]/i.test(svgText)) throw new OradrawError('UNSUPPORTED', '不是有效的 SVG 文本');
  const result = optimize(svgText, {
    multipass: options.multipass ?? true,
    floatPrecision: 2,
  });
  const encoder = new TextEncoder();
  return {
    data: result.data,
    originalBytes: encoder.encode(svgText).length,
    optimizedBytes: encoder.encode(result.data).length,
  };
}

export interface SvgSize {
  width: number;
  height: number;
}

function parseSvgRoot(svgText: string): Element {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg') throw new OradrawError('UNSUPPORTED', 'SVG 内容无效');
  return root;
}

/** 读取 SVG 的固有尺寸（width/height 属性或 viewBox）。 */
export function parseSvgSize(svgText: string): SvgSize {
  const root = parseSvgRoot(svgText);
  const viewBox = (root.getAttribute('viewBox') ?? '')
    .split(/[\s,]+/)
    .map((v) => Number.parseFloat(v))
    .filter((v) => Number.isFinite(v));
  let width = Number.parseFloat(root.getAttribute('width') ?? '');
  let height = Number.parseFloat(root.getAttribute('height') ?? '');
  if (!Number.isFinite(width) || width <= 0) {
    width = viewBox.length === 4 ? viewBox[2] : 1024;
  }
  if (!Number.isFinite(height) || height <= 0) {
    height = viewBox.length === 4 ? (width * viewBox[3]) / viewBox[2] : width;
  }
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

export interface RasterizeSvgOptions {
  /** 输出宽度（px）；优先级高于 scale */
  width?: number | null;
  /** 相对原始尺寸的倍率（1–10），默认 1 */
  scale?: number;
  /** 背景色；为空时透明 */
  background?: string | null;
}

/**
 * 把 SVG 光栅化为 PNG：重写根节点 width/height 并保留 viewBox，让 canvg 在目标分辨率下矢量渲染。
 */
export async function rasterizeSvg(
  svgText: string,
  options: RasterizeSvgOptions = {},
  runtime: Runtime = {},
): Promise<{ blob: Blob; width: number; height: number }> {
  const base = parseSvgSize(svgText);
  let factor = options.scale && options.scale > 0 ? options.scale : 1;
  if (options.width && options.width > 0) factor = options.width / base.width;
  factor = clamp(factor, 0.05, 20);
  const width = Math.max(1, Math.round(base.width * factor));
  const height = Math.max(1, Math.round(base.height * factor));

  const root = parseSvgRoot(svgText);
  if (!root.getAttribute('viewBox')) {
    root.setAttribute('viewBox', `0 0 ${base.width} ${base.height}`);
  }
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  const scaledSvg = new XMLSerializer().serializeToString(root);

  const canvas = createCanvas(width, height);
  const ctx = get2d(canvas);
  if (options.background && options.background !== 'transparent') {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, width, height);
  }
  const { Canvg } = await import('canvg');
  const renderer = Canvg.fromString(ctx, scaledSvg, { ignoreDimensions: true, ignoreClear: true });
  await renderer.render();
  renderer.stop();
  const out = await encodeCanvas(canvas, 'png', 100, runtime);
  return { blob: out.blob, width, height };
}
