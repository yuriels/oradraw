import { createWorker, OEM } from 'tesseract.js';

export type OcrLang = 'chi_sim+eng' | 'chi_sim' | 'eng';

export interface OcrResult {
  text: string;
  confidence: number;
}

type OcrWorker = Awaited<ReturnType<typeof createWorker>>;

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const workers = new Map<OcrLang, Promise<OcrWorker>>();
let progressCb: ((progress: number) => void) | undefined;

function getWorker(lang: OcrLang): Promise<OcrWorker> {
  let pending = workers.get(lang);
  if (!pending) {
    pending = createWorker(lang, OEM.LSTM_ONLY, {
      // 全部使用站点自托管资源，避免运行时访问 jsDelivr 等外部 CDN
      workerPath: `${BASE}tesseract/worker.min.js`,
      corePath: `${BASE}tesseract/tesseract-core-simd-lstm.wasm.js`,
      langPath: `${BASE}tessdata`,
      workerBlobURL: false,
      gzip: true,
      logger: (message) => {
        if (message.status === 'recognizing text' && typeof message.progress === 'number') {
          progressCb?.(message.progress);
        }
      },
      errorHandler: (err) => {
        console.warn('[oradraw/ocr]', err);
      },
    });
    pending.catch(() => {
      workers.delete(lang);
    });
    workers.set(lang, pending);
  }
  return pending;
}

/** 使用 tesseract.js 对图片做本地 OCR；Worker 按语言复用，识别过程串行。 */
export async function recognizeImage(image: Blob | File, lang: OcrLang, onProgress?: (progress: number) => void): Promise<OcrResult> {
  progressCb = onProgress;
  try {
    const worker = await getWorker(lang);
    const { data } = await worker.recognize(image);
    return {
      text: (data.text ?? '').replace(/\r\n/g, '\n').trim(),
      confidence: typeof data.confidence === 'number' ? data.confidence : 0,
    };
  } finally {
    progressCb = undefined;
  }
}
