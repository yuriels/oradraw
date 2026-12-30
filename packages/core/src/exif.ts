/// <reference path="./shims.d.ts" />
import { OradrawError, toOradrawError } from './types';
import { detectFormat, replaceExtension } from './format';

/** 优先展示的 EXIF 字段顺序。 */
export const EXIF_SUMMARY_KEYS = [
  'Make',
  'Model',
  'LensModel',
  'DateTimeOriginal',
  'CreateDate',
  'ModifyDate',
  'ExposureTime',
  'FNumber',
  'ISO',
  'FocalLength',
  'FocalLengthIn35mmFormat',
  'ExposureProgram',
  'MeteringMode',
  'WhiteBalance',
  'Flash',
  'Orientation',
  'Software',
  'ColorSpace',
  'ExifImageWidth',
  'ExifImageHeight',
  'ImageWidth',
  'ImageHeight',
  'GPSLatitude',
  'GPSLongitude',
  'GPSAltitude',
  'GPSDateStamp',
  'Artist',
  'Copyright',
] as const;

/** 用 exifr 读取图片元数据（支持 JPEG / HEIC / TIFF 等）。读取不到时返回 null。 */
export async function readExif(blob: Blob): Promise<Record<string, unknown> | null> {
  try {
    const { parse } = await import('exifr');
    const data = await parse(blob, {
      gps: true,
      tiff: true,
      exif: true,
      ifd0: {},
      interop: false,
      makerNote: false,
      userComment: false,
      translateValues: true,
      reviveValues: true,
      mergeOutput: true,
    });
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function formatExifValue(value: unknown): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '—';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return String(value);
    if (Number.isInteger(value)) return String(value);
    return Math.abs(value) < 1 ? value.toFixed(4) : value.toFixed(2);
  }
  if (Array.isArray(value)) return value.map((item) => formatExifValue(item)).join(', ');
  if (value instanceof Uint8Array) return `[${value.length} bytes]`;
  if (typeof value === 'object' && value !== null) {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

/** 把 EXIF 记录整理为「优先字段 + 其余字段」的有序列表。 */
export function exifRows(record: Record<string, unknown>): { key: string; label: string; value: string }[] {
  const seen = new Set<string>();
  const rows: { key: string; label: string; value: string }[] = [];
  for (const key of EXIF_SUMMARY_KEYS) {
    if (record[key] === undefined || record[key] === null) continue;
    seen.add(key);
    rows.push({ key, label: key, value: formatExifValue(record[key]) });
  }
  for (const [key, value] of Object.entries(record)) {
    if (seen.has(key) || value === undefined || value === null) continue;
    rows.push({ key, label: key, value: formatExifValue(value) });
  }
  return rows;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** 去掉 PNG 中的文本 / 时间 / EXIF 块（保留色彩与透明相关块）。 */
export function stripPngMetadata(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.length < 8 || !PNG_SIGNATURE.every((b, i) => bytes[i] === b)) {
    throw new OradrawError('UNSUPPORTED', '不是有效的 PNG 文件');
  }
  const removeTypes = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let total = 8;
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const end = offset + 12 + length;
    if (end > bytes.length) break;
    if (!removeTypes.has(type)) {
      parts.push(bytes.subarray(offset, end));
      total += end - offset;
    }
    offset = end;
    if (type === 'IEND') break;
  }
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

/** 去掉 WebP 中的 EXIF / XMP 块并清除 VP8X 对应标志位。 */
export function stripWebpMetadata(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const fourcc = (offset: number) => String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
  if (bytes.length < 12 || fourcc(0) !== 'RIFF' || fourcc(8) !== 'WEBP') {
    throw new OradrawError('UNSUPPORTED', '不是有效的 WebP 文件');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: Uint8Array[] = [];
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = fourcc(offset);
    const size = view.getUint32(offset + 4, true);
    const payloadEnd = offset + 8 + size;
    if (payloadEnd > bytes.length) break;
    const paddedEnd = Math.min(bytes.length, payloadEnd + (size % 2));
    const chunk = bytes.slice(offset, paddedEnd);
    if (id === 'VP8X') {
      // VP8X 标志位：0x08 = EXIF，0x04 = XMP
      chunk[8] &= ~0x0c;
      parts.push(chunk);
    } else if (id !== 'EXIF' && id !== 'XMP ') {
      parts.push(chunk);
    }
    offset = paddedEnd;
  }
  const payloadLength = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(12 + payloadLength);
  out.set(bytes.subarray(0, 12), 0);
  new DataView(out.buffer).setUint32(4, 4 + payloadLength, true);
  let cursor = 12;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function bytesToBinaryString(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let result = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    result += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return result;
}

function binaryStringToBytes(text: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

export interface StripResult {
  blob: Blob;
  name: string;
  format: 'jpeg' | 'png' | 'webp';
}

/** 清除元数据：JPEG 走 piexifjs，PNG / WebP 按块结构无损剥离。 */
export async function stripMetadata(blob: Blob, name = ''): Promise<StripResult> {
  const format = detectFormat({ type: blob.type, name });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (format === 'jpeg') {
    try {
      const { default: piexif } = await import('piexifjs');
      const cleaned = piexif.remove(bytesToBinaryString(bytes));
      return {
        blob: new Blob([binaryStringToBytes(cleaned)], { type: 'image/jpeg' }),
        name: replaceExtension(name || 'image.jpg', 'jpg'),
        format: 'jpeg',
      };
    } catch (err) {
      throw toOradrawError(err, 'UNSUPPORTED', '移除 JPEG 元数据失败');
    }
  }
  if (format === 'png') {
    return {
      blob: new Blob([stripPngMetadata(bytes)], { type: 'image/png' }),
      name: replaceExtension(name || 'image.png', 'png'),
      format: 'png',
    };
  }
  if (format === 'webp') {
    return {
      blob: new Blob([stripWebpMetadata(bytes)], { type: 'image/webp' }),
      name: replaceExtension(name || 'image.webp', 'webp'),
      format: 'webp',
    };
  }
  throw new OradrawError('UNSUPPORTED', '清除元数据目前支持 JPEG / PNG / WebP');
}
