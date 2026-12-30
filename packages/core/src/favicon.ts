import type { OutputFile } from './types';
import { OradrawError } from './types';
import { canvasToBlob, createCanvas, get2d } from './canvas';
import { centeredCropRect } from './crop';
import { encodeIcoFromPngs } from './encode-extra';

const ICO_SIZES = [16, 32, 48];

function renderSquare(source: HTMLCanvasElement, size: number, background?: string | null): HTMLCanvasElement {
  const crop = centeredCropRect(source.width, source.height, 1);
  const canvas = createCanvas(size, size);
  const ctx = get2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (background && background !== 'transparent') {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, size, size);
  return canvas;
}

export interface FaviconSetOptions {
  /** 透明背景或指定颜色（如 '#ffffff'），用于 16/32/48/192/512 图标 */
  background?: string | null;
  /** apple-touch-icon 的背景色（iOS 不支持透明，默认白色） */
  appleBackground?: string;
}

export interface FaviconSet {
  files: OutputFile[];
  icoBlob: Blob;
  icoSizes: number[];
}

/**
 * 从任意图片生成完整的 Favicon 套件：
 * favicon.ico（16/32/48 多尺寸）、6 个 PNG 图标、site.webmanifest 与 HTML 引用片段。
 */
export async function buildFaviconSet(source: HTMLCanvasElement, options: FaviconSetOptions = {}): Promise<FaviconSet> {
  if (source.width < 1 || source.height < 1) throw new OradrawError('UNSUPPORTED', '图片无效');
  const background = options.background ?? null;
  const appleBackground = options.appleBackground ?? '#ffffff';

  const pngSpecs: { name: string; size: number; background: string | null }[] = [
    { name: 'favicon-16x16.png', size: 16, background },
    { name: 'favicon-32x32.png', size: 32, background },
    { name: 'favicon-48x48.png', size: 48, background },
    { name: 'apple-touch-icon.png', size: 180, background: appleBackground },
    { name: 'android-chrome-192x192.png', size: 192, background },
    { name: 'android-chrome-512x512.png', size: 512, background },
  ];
  const icoSpecs = ICO_SIZES.map((size) => ({ name: `_ico_${size}`, size, background }));

  const encodePng = async (spec: { size: number; background: string | null }) => {
    const blob = await canvasToBlob(renderSquare(source, spec.size, spec.background), 'image/png');
    return new Uint8Array(await blob.arrayBuffer());
  };

  // 并行编码所有尺寸（16/32/48 同时用于 ICO）
  const pngBytes = await Promise.all(pngSpecs.map(encodePng));
  const icoBytes = await Promise.all(icoSpecs.map(encodePng));
  const ico = encodeIcoFromPngs(icoBytes.map((png, index) => ({ png, width: ICO_SIZES[index], height: ICO_SIZES[index] })));
  const icoBlob = new Blob([ico], { type: 'image/x-icon' });

  const manifest = {
    name: 'My Site',
    short_name: 'Site',
    icons: [
      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    theme_color: '#ffffff',
    background_color: '#ffffff',
    display: 'standalone',
  };
  const snippet = [
    '<link rel="icon" href="/favicon.ico" sizes="any">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
    '',
  ].join('\n');

  const files: OutputFile[] = [
    { name: 'favicon.ico', blob: icoBlob, width: 48, height: 48 },
    ...pngSpecs.map((spec, index) => ({
      name: spec.name,
      blob: new Blob([pngBytes[index]], { type: 'image/png' }),
      width: spec.size,
      height: spec.size,
    })),
    { name: 'site.webmanifest', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/manifest+json' }) },
    { name: 'favicon-snippet.html', blob: new Blob([snippet], { type: 'text/html' }) },
  ];
  return { files, icoBlob, icoSizes: ICO_SIZES };
}
