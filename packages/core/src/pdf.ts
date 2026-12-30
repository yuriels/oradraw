import { PDFDocument } from 'pdf-lib';
import type { Runtime } from './types';
import { OradrawError, toOradrawError } from './types';
import { clamp, detectFormat, baseNameOf } from './format';
import { decodeToCanvas } from './canvas';
import { encodeCanvas } from './encode';

export type PdfPageSize = 'fit' | 'a4';

export interface ImagesToPdfOptions {
  pageSize: PdfPageSize;
  /** a4 模式下的页边距（pt） */
  margin: number;
  /** 重新编码时的 JPEG 质量 1–100 */
  quality: number;
  /** 是否按图片宽高自动横竖屏（a4 模式） */
  autoOrientation: boolean;
}

const A4_SHORT = 595.28;
const A4_LONG = 841.89;
const FIT_MAX = 14400; // PDF 页面边长上限（pt）

/** 把多张图片逐页写入一个 PDF（pdf-lib）。JPEG 原样嵌入，其余格式转 JPEG。 */
export async function imagesToPdf(
  items: { blob: Blob; name: string }[],
  options: ImagesToPdfOptions,
  runtime: Runtime = {},
): Promise<Blob> {
  if (items.length === 0) throw new OradrawError('UNSUPPORTED', '至少需要一张图片');
  try {
    const pdf = await PDFDocument.create();
    pdf.setProducer('Oradraw');
    pdf.setCreator('Oradraw');
    const margin = options.pageSize === 'a4' ? clamp(options.margin, 0, 72) : 0;
    const quality = clamp(Math.round(options.quality), 1, 100);

    for (const item of items) {
      const canvas = await decodeToCanvas(item.blob, item.name);
      const format = detectFormat({ type: item.blob.type, name: item.name });
      let jpegBytes: Uint8Array;
      if (format === 'jpeg') {
        jpegBytes = new Uint8Array(await item.blob.arrayBuffer());
      } else {
        const encoded = await encodeCanvas(canvas, 'jpeg', quality, runtime, 0);
        jpegBytes = new Uint8Array(await encoded.blob.arrayBuffer());
      }
      const image = await pdf.embedJpg(jpegBytes);
      const iw = canvas.width;
      const ih = canvas.height;

      if (options.pageSize === 'a4') {
        const landscape = options.autoOrientation ? iw >= ih : false;
        const pageW = landscape ? A4_LONG : A4_SHORT;
        const pageH = landscape ? A4_SHORT : A4_LONG;
        const page = pdf.addPage([pageW, pageH]);
        const availW = pageW - margin * 2;
        const availH = pageH - margin * 2;
        const scale = Math.min(availW / iw, availH / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        page.drawImage(image, { x: (pageW - dw) / 2, y: (pageH - dh) / 2, width: dw, height: dh });
      } else {
        // 以 96dpi 换算为 pt（×0.75），超长边按上限等比收敛
        const ptW = iw * 0.75;
        const ptH = ih * 0.75;
        const shrink = Math.min(1, FIT_MAX / Math.max(ptW, ptH));
        const pageW = ptW * shrink;
        const pageH = ptH * shrink;
        const page = pdf.addPage([pageW, pageH]);
        page.drawImage(image, { x: 0, y: 0, width: pageW, height: pageH });
      }
    }
    const bytes = await pdf.save();
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
  } catch (err) {
    throw toOradrawError(err, 'ENCODE_FAILED', '生成 PDF 失败');
  }
}

/** 将多张图片合并为一个 PDF 的默认输出名。 */
export function pdfOutputName(firstName: string): string {
  const base = baseNameOf(firstName).replace(/\.(jpe?g|png|webp|avif|bmp|gif|tiff?|heic)$/i, '');
  return `${base || 'album'}.pdf`;
}
