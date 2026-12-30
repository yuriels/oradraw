import { OradrawError, toOradrawError } from './types';

/** 安全像素上限：约 8000 万像素（RGBA 约 320 MB），超过后提示用户先缩小。 */
export const MAX_PIXELS = 80_000_000;
export const MAX_SIDE = 16_384;

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w > MAX_SIDE || h > MAX_SIDE) {
    throw new OradrawError('TOO_LARGE', `尺寸超过 ${MAX_SIDE}px 上限（${w}×${h}）`);
  }
  if (w * h > MAX_PIXELS) {
    throw new OradrawError('TOO_LARGE', `像素数超过 ${Math.round(MAX_PIXELS / 1_000_000)}MP 上限（${w}×${h}）`);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

export function get2d(canvas: HTMLCanvasElement, willReadFrequently = false): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently });
  if (!ctx) throw new OradrawError('UNKNOWN', '当前浏览器不支持 Canvas 2D');
  return ctx;
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new OradrawError('ENCODE_FAILED', `无法导出 ${mime}`));
      },
      mime,
      quality,
    );
  });
}

export function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const out = createCanvas(source.width, source.height);
  get2d(out).drawImage(source, 0, 0);
  return out;
}

/** 将画布透明区域合成到指定底色（JPEG / BMP 等不支持透明度的格式需要）。 */
export function flattenOnColor(source: HTMLCanvasElement, color = '#ffffff'): HTMLCanvasElement {
  const out = createCanvas(source.width, source.height);
  const ctx = get2d(out);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(source, 0, 0);
  return out;
}

export function drawToCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  get2d(canvas).drawImage(source, 0, 0, width, height);
  return canvas;
}

export function isSvgSource(blob: Blob, name = ''): boolean {
  return blob.type.split(';')[0].trim().toLowerCase() === 'image/svg+xml' || /\.svg$/i.test(name);
}

export function isHeicSource(blob: Blob, name = ''): boolean {
  const type = blob.type.toLowerCase();
  return type === 'image/heic' || type === 'image/heif' || /\.(heic|heif)$/i.test(name);
}

async function decodeWithImageElement(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new OradrawError('DECODE_FAILED', '浏览器无法解码该图片格式'));
      img.src = url;
    });
    return img;
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function decodeSvg(text: string): Promise<HTMLCanvasElement> {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg') {
    throw new OradrawError('DECODE_FAILED', 'SVG 文件内容无效');
  }
  const viewBox = (root.getAttribute('viewBox') ?? '')
    .split(/[\s,]+/)
    .map((v) => Number.parseFloat(v))
    .filter((v) => Number.isFinite(v));
  let width = Number.parseFloat(root.getAttribute('width') ?? '');
  let height = Number.parseFloat(root.getAttribute('height') ?? '');
  if (!Number.isFinite(width) || width <= 0) width = viewBox.length === 4 ? viewBox[2] : 1024;
  if (!Number.isFinite(height) || height <= 0) height = viewBox.length === 4 ? viewBox[3] : 1024;
  const ratio = height / width;
  width = Math.min(Math.round(width), MAX_SIDE);
  height = Math.min(Math.max(1, Math.round(width * ratio)), MAX_SIDE);

  const canvas = createCanvas(width, height);
  const ctx = get2d(canvas);
  const { Canvg } = await import('canvg');
  const renderer = Canvg.fromString(ctx, text, { ignoreDimensions: true, ignoreClear: true });
  await renderer.render();
  renderer.stop();
  return canvas;
}

/**
 * 把任意受支持的图片（JPEG/PNG/WebP/AVIF/GIF/BMP/SVG/HEIC）解码为画布。
 * 自动依据 EXIF 方向摆正（createImageBitmap 的 from-image 行为）。
 */
export async function decodeToCanvas(blob: Blob, name = ''): Promise<HTMLCanvasElement> {
  if (blob.size === 0) throw new OradrawError('DECODE_FAILED', '文件为空');

  if (isSvgSource(blob, name)) {
    try {
      return await decodeSvg(await blob.text());
    } catch (err) {
      throw toOradrawError(err, 'DECODE_FAILED', 'SVG 解码失败');
    }
  }

  if (isHeicSource(blob, name)) {
    let converted: Blob;
    try {
      const { default: heic2any } = await import('heic2any');
      const out = await heic2any({ blob, toType: 'image/png' });
      converted = Array.isArray(out) ? out[0] : out;
    } catch (err) {
      throw toOradrawError(err, 'DECODE_FAILED', 'HEIC 解码失败');
    }
    return decodeToCanvas(converted, 'converted.png');
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    bitmap = null;
  }

  if (bitmap) {
    try {
      return drawToCanvas(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  }

  // 回退：HTMLImageElement（部分浏览器不支持 createImageBitmap 的某些格式）
  const img = await decodeWithImageElement(blob);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) {
    URL.revokeObjectURL(img.src);
    throw new OradrawError('DECODE_FAILED', '无法读取图片尺寸');
  }
  try {
    return drawToCanvas(img, width, height);
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
