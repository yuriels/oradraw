import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createCanvas, encodeCanvas, extForFormat, replaceExtension } from '@oradraw/core';
import type { ProcessOutput, Runtime } from '@oradraw/core';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfImageFormat = 'png' | 'jpeg' | 'webp';

export interface PdfToImagesOptions {
  /** 渲染倍率（1 = 72dpi，2 = 144dpi） */
  scale: number;
  format: PdfImageFormat;
  quality: number;
  /** 页码范围，如 "1-3,5"；留空表示全部 */
  pages: string;
}

/** 解析页码范围字符串为升序去重的页码列表（自动裁剪到 1..total）。 */
export function parsePageRange(input: string, total: number): number[] {
  const text = input.trim().toLowerCase();
  if (total <= 0) return [];
  if (!text || text === '*' || text === 'all') {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const set = new Set<number>();
  for (const part of text.split(/[,，\s]+/).filter(Boolean)) {
    const match = /^(\d+)(?:\s*[-~–]\s*(\d+))?$/.exec(part);
    if (!match) continue;
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    const from = Math.max(1, Math.min(start, end));
    const to = Math.min(total, Math.max(start, end));
    for (let page = from; page <= to; page += 1) set.add(page);
  }
  return [...set].sort((a, b) => a - b);
}

/** 使用 pdf.js（pdfjs-dist）把 PDF 的指定页渲染为图片。 */
export async function pdfToImages(file: Blob, name: string, options: PdfToImagesOptions, runtime: Runtime = {}): Promise<ProcessOutput> {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  try {
    const total = doc.numPages;
    const pages = parsePageRange(options.pages, total);
    if (pages.length === 0) throw new Error('没有可渲染的页码，请检查页码范围');
    const scale = Math.max(0.5, Math.min(4, options.scale));
    const files = [];
    for (const pageNo of pages) {
      const page = await doc.getPage(pageNo);
      const viewport = page.getViewport({ scale });
      const width = Math.max(1, Math.ceil(viewport.width));
      const height = Math.max(1, Math.ceil(viewport.height));
      const canvas = createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法创建画布');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      const task = page.render({ canvas, viewport, canvasContext: ctx });
      await task.promise;
      const { blob } = await encodeCanvas(canvas, options.format, options.quality, runtime);
      const base = replaceExtension(name || 'document.pdf', '').replace(/\.$/, '') || 'document';
      files.push({
        name: `${base}-p${String(pageNo).padStart(2, '0')}.${extForFormat(options.format)}`,
        blob,
        width,
        height,
      });
      page.cleanup();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return { files, inputSize: file.size, meta: { pageCount: total, pages } };
  } finally {
    const destroy = (doc as unknown as { destroy?: () => Promise<void> }).destroy;
    if (typeof destroy === 'function') await destroy.call(doc);
  }
}
