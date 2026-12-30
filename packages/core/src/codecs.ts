import type { LossyFormat } from './types';
import { clamp } from './format';

/** 直接在调用线程使用 jSquash（WASM）编码有损格式。UI 线程使用时建议由宿主放进 Worker。 */
export async function encodeLossyDirect(
  format: LossyFormat,
  data: ImageData,
  quality: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const q = clamp(Math.round(quality), 1, 100);
  switch (format) {
    case 'jpeg': {
      const { default: encode } = await import('@jsquash/jpeg/encode.js');
      const out = await encode(data, { quality: q });
      return new Uint8Array(out);
    }
    case 'webp': {
      const { default: encode } = await import('@jsquash/webp/encode.js');
      const out = await encode(data, { quality: q, method: 4 });
      return new Uint8Array(out);
    }
    case 'avif': {
      const { default: encode } = await import('@jsquash/avif/encode.js');
      const out = await encode(data, { quality: q, speed: 6 });
      return new Uint8Array(out);
    }
  }
}

/** 直接在调用线程使用 jSquash oxipng 无损优化 PNG。 */
export async function runOxipngDirect(png: ArrayBuffer, level = 2): Promise<ArrayBuffer> {
  const { optimise } = await import('@jsquash/oxipng');
  return optimise(png, { level: clamp(Math.round(level), 0, 6), optimiseAlpha: true });
}
