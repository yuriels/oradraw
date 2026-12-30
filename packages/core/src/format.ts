import type { ImageFormat } from './types';
import { OradrawError } from './types';

export interface FormatInfo {
  mime: string;
  ext: string;
  label: string;
}

export const FORMAT_INFO: Record<ImageFormat, FormatInfo> = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPEG' },
  png: { mime: 'image/png', ext: 'png', label: 'PNG' },
  webp: { mime: 'image/webp', ext: 'webp', label: 'WebP' },
  avif: { mime: 'image/avif', ext: 'avif', label: 'AVIF' },
  bmp: { mime: 'image/bmp', ext: 'bmp', label: 'BMP' },
  ico: { mime: 'image/x-icon', ext: 'ico', label: 'ICO' },
  gif: { mime: 'image/gif', ext: 'gif', label: 'GIF' },
  svg: { mime: 'image/svg+xml', ext: 'svg', label: 'SVG' },
  heic: { mime: 'image/heic', ext: 'heic', label: 'HEIC' },
  unknown: { mime: 'application/octet-stream', ext: 'bin', label: '未知' },
};

export const OUTPUT_FORMATS: ImageFormat[] = ['jpeg', 'png', 'webp', 'avif', 'bmp', 'ico'];
export const LOSSY_FORMATS: ImageFormat[] = ['jpeg', 'webp', 'avif'];

const EXT_TO_FORMAT: Record<string, ImageFormat> = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  jpe: 'jpeg',
  jfif: 'jpeg',
  png: 'png',
  apng: 'png',
  webp: 'webp',
  avif: 'avif',
  bmp: 'bmp',
  dib: 'bmp',
  ico: 'ico',
  cur: 'ico',
  gif: 'gif',
  svg: 'svg',
  heic: 'heic',
  heif: 'heic',
};

const MIME_TO_FORMAT: Record<string, ImageFormat> = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/pjpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/heic': 'heic',
  'image/heif': 'heic',
};

export function detectFormat(source: { type?: string; name?: string }): ImageFormat {
  const mime = (source.type ?? '').toLowerCase().split(';')[0].trim();
  if (mime && MIME_TO_FORMAT[mime]) return MIME_TO_FORMAT[mime];
  const ext = extensionOf(source.name ?? '');
  if (ext && EXT_TO_FORMAT[ext]) return EXT_TO_FORMAT[ext];
  return 'unknown';
}

export function extensionOf(name: string): string {
  const clean = name.split(/[?#]/)[0];
  const idx = clean.lastIndexOf('.');
  if (idx < 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function baseNameOf(name: string): string {
  const clean = name.split(/[\\/]/).pop() ?? name;
  const idx = clean.lastIndexOf('.');
  const base = idx > 0 ? clean.slice(0, idx) : clean;
  return base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'image';
}

export function replaceExtension(name: string, ext: string): string {
  return `${baseNameOf(name)}.${ext.replace(/^\./, '')}`;
}

export function mimeForFormat(format: ImageFormat): string {
  return FORMAT_INFO[format].mime;
}

export function extForFormat(format: ImageFormat): string {
  return FORMAT_INFO[format].ext;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const fixed = value >= 100 ? value.toFixed(0) : value.toFixed(digits);
  return `${fixed.replace(/\.0+$/, '')} ${units[unit]}`;
}

export function parseQuality(value: unknown, fallback = 80): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(Math.round(n), 1, 100);
}

export function assertFinitePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new OradrawError('UNSUPPORTED', `${label} 必须是正数`);
  }
}
