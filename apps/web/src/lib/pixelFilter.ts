import {
  applyArtPixels,
  applyCurvesPixels,
  applyHslPixels,
  applyVignetteGrainPixels,
  applyWhiteBalancePixels,
  motionBlurPixels,
  pixelatePixels,
} from '@oradraw/core';
import type {
  ArtOptions,
  CurvesOptions,
  HslOptions,
  MotionBlurOptions,
  PixelateOptions,
  VignetteGrainOptions,
  WhiteBalanceOptions,
} from '@oradraw/core';

/**
 * 重型逐像素滤镜（艺术画 / 动感模糊 / 像素画 / 曲线 / 白平衡 / HSL / 暗角颗粒）的 Worker 调度：
 * 主线程只做一次 getImageData / putImageData，像素数组以 Transferable 传入 Worker 计算；
 * Worker 不可用或执行失败时自动回退主线程计算；AbortSignal 可中途终止 Worker 任务。
 */

type FilterJob =
  | { kind: 'art'; options: ArtOptions }
  | { kind: 'motion-blur'; options: MotionBlurOptions }
  | { kind: 'pixelate'; options: PixelateOptions }
  | { kind: 'curves'; options: CurvesOptions }
  | { kind: 'white-balance'; options: WhiteBalanceOptions }
  | { kind: 'hsl'; options: HslOptions }
  | { kind: 'vignette'; options: VignetteGrainOptions };

type WorkerRequest = FilterJob & {
  id: number;
  buffer: ArrayBuffer;
  width: number;
  height: number;
};

interface WorkerResponse {
  id: number;
  ok: boolean;
  buffer?: ArrayBuffer;
  error?: string;
}

interface PendingEntry {
  resolve: (buffer: ArrayBuffer) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
}

let worker: Worker | null = null;
let seq = 1;
const pending = new Map<number, PendingEntry>();

function abortError(): Error {
  try {
    return new DOMException('已取消', 'AbortError');
  } catch {
    const err = new Error('已取消');
    err.name = 'AbortError';
    return err;
  }
}

function isAbortError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');
}

function failAll(error: Error) {
  const entries = Array.from(pending.values());
  pending.clear();
  entries.forEach((entry) => {
    entry.cleanup();
    entry.reject(error);
  });
  if (worker) {
    worker.terminate();
    worker = null;
  }
}

function getWorker(): Worker {
  if (!worker) {
    const created = new Worker(new URL('../workers/filter.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const { id, ok, buffer, error } = event.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      entry.cleanup();
      if (ok && buffer) entry.resolve(buffer);
      else entry.reject(new Error(error || 'filter worker failed'));
    };
    created.onerror = (event) => {
      failAll(new Error(event.message || 'filter worker error'));
    };
    created.onmessageerror = () => {
      failAll(new Error('filter worker message error'));
    };
    worker = created;
  }
  return worker;
}

function runInWorker(
  job: FilterJob,
  buffer: ArrayBuffer,
  width: number,
  height: number,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  if (signal?.aborted) return Promise.reject(abortError());
  if (typeof Worker === 'undefined') return Promise.reject(new Error('Worker unavailable'));
  return new Promise<ArrayBuffer>((resolve, reject) => {
    let target: Worker;
    try {
      target = getWorker();
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }
    const id = seq;
    seq += 1;
    const onAbort = () => {
      if (!pending.has(id)) return;
      pending.delete(id);
      cleanup();
      failAll(abortError());
      reject(abortError());
    };
    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    pending.set(id, { resolve, reject, cleanup });
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    const request: WorkerRequest = { id, buffer, width, height, ...job };
    try {
      target.postMessage(request, [buffer]);
    } catch (err) {
      pending.delete(id);
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function runFallback(data: Uint8ClampedArray, width: number, height: number, job: FilterJob): void {
  if (job.kind === 'art') applyArtPixels(data, width, height, job.options);
  else if (job.kind === 'motion-blur') motionBlurPixels(data, width, height, job.options);
  else if (job.kind === 'pixelate') pixelatePixels(data, width, height, job.options);
  else if (job.kind === 'curves') applyCurvesPixels(data, job.options);
  else if (job.kind === 'white-balance') applyWhiteBalancePixels(data, job.options);
  else if (job.kind === 'hsl') applyHslPixels(data, job.options);
  else applyVignetteGrainPixels(data, width, height, job.options);
}

async function runPixelFilter(canvas: HTMLCanvasElement, job: FilterJob, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  if (signal?.aborted) throw abortError();
  const width = canvas.width;
  const height = canvas.height;
  if (width < 1 || height < 1) return canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  const image = ctx.getImageData(0, 0, width, height);
  try {
    const buffer = await runInWorker(job, image.data.buffer as ArrayBuffer, width, height, signal);
    if (signal?.aborted) throw abortError();
    ctx.putImageData(new ImageData(new Uint8ClampedArray(buffer), width, height), 0, 0);
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) throw abortError();
    // 原画布在 putImageData 之前未被修改，可安全地重新读取像素回退主线程计算
    const fallback = ctx.getImageData(0, 0, width, height);
    runFallback(fallback.data, width, height, job);
    if (signal?.aborted) throw abortError();
    ctx.putImageData(fallback, 0, 0);
  }
  return canvas;
}

export function filterArtCanvas(canvas: HTMLCanvasElement, options: ArtOptions, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  return runPixelFilter(canvas, { kind: 'art', options }, signal);
}

export function filterMotionBlurCanvas(
  canvas: HTMLCanvasElement,
  options: MotionBlurOptions,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  return runPixelFilter(canvas, { kind: 'motion-blur', options }, signal);
}

export function filterPixelateCanvas(
  canvas: HTMLCanvasElement,
  options: PixelateOptions,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  return runPixelFilter(canvas, { kind: 'pixelate', options }, signal);
}

export function filterCurvesCanvas(canvas: HTMLCanvasElement, options: CurvesOptions, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  return runPixelFilter(canvas, { kind: 'curves', options }, signal);
}

export function filterWhiteBalanceCanvas(
  canvas: HTMLCanvasElement,
  options: WhiteBalanceOptions,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  return runPixelFilter(canvas, { kind: 'white-balance', options }, signal);
}

export function filterHslCanvas(canvas: HTMLCanvasElement, options: HslOptions, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  return runPixelFilter(canvas, { kind: 'hsl', options }, signal);
}

export function filterVignetteCanvas(
  canvas: HTMLCanvasElement,
  options: VignetteGrainOptions,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  return runPixelFilter(canvas, { kind: 'vignette', options }, signal);
}
