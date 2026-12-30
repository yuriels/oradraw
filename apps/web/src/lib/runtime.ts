import type { LossyFormat, Runtime } from '@oradraw/core';

interface Pending {
  resolve: (value: Uint8Array<ArrayBuffer>) => void;
  reject: (reason: Error) => void;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, Pending>();

function failAll(message: string): void {
  for (const [, p] of pending) p.reject(new Error(message));
  pending.clear();
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/codec.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; buffer?: ArrayBuffer; error?: string }>) => {
      const { id, ok, buffer, error } = event.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (ok && buffer) p.resolve(new Uint8Array(buffer));
      else p.reject(new Error(error || 'WASM 编码失败'));
    };
    worker.onerror = (event) => {
      failAll(event.message || '编码 Worker 异常');
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

/**
 * Web 端运行时：把 MozJPEG / libwebp / libavif 的 WASM 编码放进独立 Worker，避免阻塞界面。
 * oxipng 仍在主线程执行（其多线程初始化依赖 wasm-bindgen-rayon 的脚手架）。
 */
export const webRuntime: Runtime = {
  encodeLossy(format: LossyFormat, data: ImageData, quality: number) {
    return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
      try {
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        const buffer = data.data.buffer as ArrayBuffer;
        getWorker().postMessage({ id, format, buffer, width: data.width, height: data.height, quality }, [buffer]);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  },
};
