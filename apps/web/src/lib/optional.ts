import { clamp, createCanvas, get2d, labToSrgb, srgbToLab } from '@oradraw/core';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import type { AiEvent } from './ai';

/**
 * 可选模型包（不随主站构建分发，部署在 /models/optional/）：
 *  - realesr：Real-ESRGAN realesr-general-x4v3（BSD-3-Clause）4× 超分，约 4.6 MB
 *  - lama：LaMa big-lama（Apache-2.0）智能消除 / 补全，约 198 MB
 *  - ddcolor：DDColor tiny（Apache-2.0）黑白上色，约 129 MB
 * 推理使用与主站共用 WASM 运行时的 onnxruntime-web，全部从本站静态目录加载。
 */

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');

export type OptionalModelId = 'realesr' | 'lama' | 'ddcolor';

export interface OptionalModelDef {
  id: OptionalModelId;
  dir: string;
  file: string;
  zh: string;
  en: string;
  license: string;
  source: string;
  /** 大致体积（字节），用于未安装 manifest 时的显示 */
  approxBytes: number;
  /** 模型用途（中文 / 英文） */
  useZh: string;
  useEn: string;
}

export const OPTIONAL_MODELS: OptionalModelDef[] = [
  {
    id: 'realesr',
    dir: 'realesr',
    file: 'realesr-general-x4v3.onnx',
    zh: 'Real-ESRGAN 通用 4× 超分',
    en: 'Real-ESRGAN 4× Upscale',
    license: 'BSD-3-Clause',
    source: 'https://huggingface.co/Heliosoph/realesrgan-onnx',
    approxBytes: 4_874_000,
    useZh: '变清晰 · AI 模型版：4× 超分辨率与细节修复',
    useEn: 'Clarity AI model: 4× super-resolution and detail restoration',
  },
  {
    id: 'lama',
    dir: 'lama',
    file: 'lama_fp32.onnx',
    zh: 'LaMa 智能消除',
    en: 'LaMa Inpainting',
    license: 'Apache-2.0',
    source: 'https://huggingface.co/Carve/LaMa-ONNX',
    approxBytes: 208_046_000,
    useZh: '消除笔 · AI 模型版：大物体、路人、文字水印的智能补全',
    useEn: 'Magic Eraser AI model: removes larger objects, passers-by and text watermarks',
  },
  {
    id: 'ddcolor',
    dir: 'ddcolor',
    file: 'model.onnx',
    zh: 'DDColor 黑白上色',
    en: 'DDColor Colorization',
    license: 'Apache-2.0',
    source: 'https://huggingface.co/animateoldphotosai/ddcolor-tiny-onnx',
    approxBytes: 135_598_000,
    useZh: '黑白上色 · AI 模型版：给黑白照片自动上色',
    useEn: 'Colorize AI model: automatic colorization for black-and-white photos',
  },
];

export const MODEL_PACK_FILE = 'oradraw-models-0.29.3.zip';
export const OPTIONAL_MANIFEST_URL = `${BASE}models/optional/manifest.json`;

export interface ManifestFile {
  path: string;
  size: number;
}

export interface ManifestModel {
  id: OptionalModelId;
  files: ManifestFile[];
}

export interface OptionalManifest {
  version: string;
  models: ManifestModel[];
}

export const DEFAULT_MISSING_MESSAGE =
  `可选模型包未安装：请把 ${MODEL_PACK_FILE} 解压到站点根目录（models/optional/），或切换回简易版。`;
export const DEFAULT_CORRUPT_MESSAGE =
  `可选模型文件不完整或已损坏：请重新解压 ${MODEL_PACK_FILE} 到站点根目录（models/optional/），或切换回简易版。`;

let manifestPromise: Promise<OptionalManifest | null> | null = null;

export async function fetchOptionalManifest(force = false): Promise<OptionalManifest | null> {
  if (!manifestPromise || force) {
    const url = force ? `${OPTIONAL_MANIFEST_URL}?t=${Date.now()}` : OPTIONAL_MANIFEST_URL;
    manifestPromise = fetch(url, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        const type = res.headers.get('content-type') || '';
        if (type.includes('text/html')) return null;
        return (await res.json()) as OptionalManifest;
      })
      .catch(() => null);
    manifestPromise.catch(() => {
      manifestPromise = null;
    });
  }
  return manifestPromise;
}

export function modelById(id: OptionalModelId): OptionalModelDef {
  const def = OPTIONAL_MODELS.find((m) => m.id === id);
  if (!def) throw new Error(`unknown optional model: ${id}`);
  return def;
}

export function optionalModelUrl(def: OptionalModelDef, path?: string): string {
  return `${BASE}models/optional/${path ?? `${def.dir}/${def.file}`}`;
}

export function manifestModel(manifest: OptionalManifest | null, id: OptionalModelId): ManifestModel | null {
  return manifest?.models?.find((m) => m.id === id) ?? null;
}

/** 已安装的可选模型列表（manifest 缺失时为 null）。 */
export async function isManifestInstalled(): Promise<boolean> {
  return (await fetchOptionalManifest()) !== null;
}

async function assertInstalled(def: OptionalModelDef, missingMessage: string): Promise<number | null> {
  const manifest = await fetchOptionalManifest();
  const entry = manifestModel(manifest, def.id);
  const main = entry?.files?.find((f) => f.path === `${def.dir}/${def.file}`);
  if (!manifest || !main) throw new Error(missingMessage);
  return typeof main.size === 'number' && main.size > 0 ? main.size : null;
}

/** 检查某个可选模型是否已进入浏览器缓存（可离线复用）。 */
export async function isOptionalModelCached(id: OptionalModelId): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  const def = modelById(id);
  const target = new URL(optionalModelUrl(def), window.location.href).href;
  const keys = await caches.keys();
  for (const key of keys) {
    const cache = await caches.open(key);
    const hit = await cache.match(target);
    if (hit) return true;
  }
  return false;
}

/** 清除可选模型的本地缓存（站点服务器上的模型文件不受影响）。 */
export async function clearOptionalModelCache(id?: OptionalModelId): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  const defs = id ? [modelById(id)] : OPTIONAL_MODELS;
  let removed = 0;
  const keys = await caches.keys();
  for (const key of keys) {
    const cache = await caches.open(key);
    for (const def of defs) {
      const target = new URL(optionalModelUrl(def), window.location.href).href;
      const hit = await cache.match(target);
      if (hit) {
        await cache.delete(target);
        removed += 1;
      }
    }
  }
  for (const def of defs) releaseSession(def.id);
  return removed;
}

export type BuiltinModelId = 'ormbg' | 'modnet' | 'swin';

const BUILTIN_CACHE_PATHS: Record<BuiltinModelId, string> = {
  ormbg: '/models/onnx-community/ormbg-ONNX/',
  modnet: '/models/Xenova/modnet/',
  swin: '/models/Xenova/swin2SR-lightweight-x2-64/',
};

/** 检查随主包分发的 Transformers.js 模型是否已被浏览器缓存。 */
export async function isBuiltinModelCached(id: BuiltinModelId): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  const pattern = BUILTIN_CACHE_PATHS[id];
  for (const key of await caches.keys()) {
    const cache = await caches.open(key);
    for (const request of await cache.keys()) {
      if (request.url.includes(pattern)) return true;
    }
  }
  return false;
}

/** 清除所有模型（内置与可选）的本地缓存并释放已加载的可选模型会话。 */
export async function clearModelCaches(): Promise<number> {
  let removed = 0;
  if (typeof caches !== 'undefined') {
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      for (const request of await cache.keys()) {
        if (request.url.includes('/models/') && (await cache.delete(request))) removed += 1;
      }
    }
  }
  releaseSession();
  return removed;
}

/* ============================================================
   ONNX Runtime 会话与带进度的模型下载
   ============================================================ */

type OrtModule = typeof import('onnxruntime-web/wasm');
type OrtSession = Awaited<ReturnType<OrtModule['InferenceSession']['create']>>;

let ortPromise: Promise<OrtModule> | null = null;
function loadOrt(): Promise<OrtModule> {
  if (!ortPromise) {
    ortPromise = import('onnxruntime-web/wasm').then((mod) => {
      const ort = mod as unknown as OrtModule;
      ort.env.wasm.wasmPaths = {
        mjs: ortMjsUrl,
        wasm: ortWasmUrl,
      };
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      return ort;
    });
    ortPromise.catch(() => {
      ortPromise = null;
    });
  }
  return ortPromise;
}

const sessions = new Map<OptionalModelId, Promise<{ ort: OrtModule; session: OrtSession }>>();

export function releaseSession(id?: OptionalModelId): void {
  const ids = id ? [id] : Array.from(sessions.keys());
  for (const key of ids) {
    const pending = sessions.get(key);
    sessions.delete(key);
    if (pending) {
      pending
        .then(({ session }) => session.release?.())
        .catch(() => {
          // ignore
        });
    }
  }
}

function getSession(
  def: OptionalModelDef,
  onEvent: ((event: AiEvent) => void) | undefined,
  missingMessage: string,
  corruptMessage: string,
): Promise<{ ort: OrtModule; session: OrtSession }> {
  let pending = sessions.get(def.id);
  if (!pending) {
    pending = (async () => {
      onEvent?.({ stage: 'model', progress: 0, file: def.file });
      const expectedSize = await assertInstalled(def, missingMessage);
      const ort = await loadOrt();
      const bytes = await fetchModelBytes(def, onEvent, missingMessage, corruptMessage, expectedSize);
      const session = await ort.InferenceSession.create(bytes, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      return { ort, session };
    })();
    sessions.set(def.id, pending);
    pending.catch(() => sessions.delete(def.id));
  }
  return pending;
}

async function fetchModelBytes(
  def: OptionalModelDef,
  onEvent: ((event: AiEvent) => void) | undefined,
  missingMessage: string,
  corruptMessage: string,
  expectedSize: number | null,
): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetch(optionalModelUrl(def));
  } catch {
    throw new Error(missingMessage);
  }
  if (!res.ok) throw new Error(missingMessage);
  const type = res.headers.get('content-type') || '';
  if (type.includes('text/html')) throw new Error(missingMessage);
  const contentLength = Number(res.headers.get('content-length')) || 0;
  if (expectedSize && contentLength > 0 && contentLength !== expectedSize) throw new Error(corruptMessage);
  const total = expectedSize || contentLength || def.approxBytes;
  if (!res.body) {
    const buffer = new Uint8Array(await res.arrayBuffer());
    if (expectedSize && buffer.byteLength !== expectedSize) throw new Error(corruptMessage);
    onEvent?.({ stage: 'model', progress: 1, file: def.file });
    return buffer;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.length > 0) {
      chunks.push(value);
      loaded += value.length;
      if (expectedSize && loaded > expectedSize) {
        await reader.cancel().catch(() => undefined);
        throw new Error(corruptMessage);
      }
      if (!last || loaded - last >= total * 0.02 || loaded >= total) {
        last = loaded;
        onEvent?.({ stage: 'model', progress: Math.min(1, loaded / total), file: def.file });
      }
    }
  }
  if (expectedSize && loaded !== expectedSize) throw new Error(corruptMessage);
  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  onEvent?.({ stage: 'model', progress: 1, file: def.file });
  return out;
}

function copyCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const out = createCanvas(source.width, source.height);
  get2d(out).drawImage(source, 0, 0);
  return out;
}

/* ============================================================
   Real-ESRGAN 4× 超分（分块推理）
   ============================================================ */

export const ESRGAN_MAX_SIDE = 1024;
const ESRGAN_TILE = 160;
const ESRGAN_OVERLAP = 16;

export interface RealEsrganResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  scaled: boolean;
  ms: number;
}

export async function upscaleWithRealEsrgan(
  source: HTMLCanvasElement,
  options: { onEvent?: (event: AiEvent) => void; missingMessage?: string; corruptMessage?: string } = {},
): Promise<RealEsrganResult> {
  const started = performance.now();
  const missingMessage = options.missingMessage ?? DEFAULT_MISSING_MESSAGE;
  const corruptMessage = options.corruptMessage ?? DEFAULT_CORRUPT_MESSAGE;
  const onEvent = options.onEvent;
  const def = modelById('realesr');
  const { ort, session } = await getSession(def, onEvent, missingMessage, corruptMessage);

  let input = source;
  let scaled = false;
  const longest = Math.max(source.width, source.height);
  if (longest > ESRGAN_MAX_SIDE) {
    const k = ESRGAN_MAX_SIDE / longest;
    const cw = Math.max(1, Math.round(source.width * k));
    const ch = Math.max(1, Math.round(source.height * k));
    const small = createCanvas(cw, ch);
    const sctx = get2d(small);
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(source, 0, 0, cw, ch);
    input = small;
    scaled = true;
  }

  const w = input.width;
  const h = input.height;
  const outW = w * 4;
  const outH = h * 4;
  const out = createCanvas(outW, outH);
  const octx = get2d(out);
  const src = get2d(input, true).getImageData(0, 0, w, h).data;
  const step = ESRGAN_TILE - ESRGAN_OVERLAP;
  const tilesX = Math.max(1, Math.ceil(w / step));
  const tilesY = Math.max(1, Math.ceil(h / step));
  const total = tilesX * tilesY;
  let done = 0;
  onEvent?.({ stage: 'inference', progress: 0 });
  for (let ty = 0; ty < tilesY; ty += 1) {
    for (let tx = 0; tx < tilesX; tx += 1) {
      const sx = tx * step;
      const sy = ty * step;
      const sw = Math.min(ESRGAN_TILE, w - sx);
      const sh = Math.min(ESRGAN_TILE, h - sy);
      const plane = sw * sh;
      const data = new Float32Array(plane * 3);
      for (let y = 0; y < sh; y += 1) {
        for (let x = 0; x < sw; x += 1) {
          const o = ((sy + y) * w + (sx + x)) * 4;
          const i = y * sw + x;
          data[i] = src[o] / 255;
          data[plane + i] = src[o + 1] / 255;
          data[2 * plane + i] = src[o + 2] / 255;
        }
      }
      const result = await session.run({ input: new ort.Tensor('float32', data, [1, 3, sh, sw]) });
      const tensor = result.output as unknown as { data: Float32Array; dims: readonly number[] };
      const od = tensor.data;
      const oh = tensor.dims[2];
      const ow = tensor.dims[3];
      const tilePixels = ow * oh;
      const tileImg = new ImageData(ow, oh);
      const td = tileImg.data;
      for (let i = 0; i < tilePixels; i += 1) {
        td[i * 4] = clamp(tensor.data[i] * 255, 0, 255);
        td[i * 4 + 1] = clamp(od[tilePixels + i] * 255, 0, 255);
        td[i * 4 + 2] = clamp(od[2 * tilePixels + i] * 255, 0, 255);
        td[i * 4 + 3] = 255;
      }
      octx.putImageData(tileImg, sx * 4, sy * 4);
      done += 1;
      onEvent?.({ stage: 'inference', progress: done / total });
    }
  }
  return { canvas: out, width: outW, height: outH, scaled, ms: Math.round(performance.now() - started) };
}

/* ============================================================
   LaMa 智能消除（512×512 局部裁剪推理）
   ============================================================ */

export interface LamaResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  ms: number;
}

export async function inpaintWithLama(
  source: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  options: { onEvent?: (event: AiEvent) => void; missingMessage?: string; corruptMessage?: string } = {},
): Promise<LamaResult> {
  const started = performance.now();
  const missingMessage = options.missingMessage ?? DEFAULT_MISSING_MESSAGE;
  const corruptMessage = options.corruptMessage ?? DEFAULT_CORRUPT_MESSAGE;
  const onEvent = options.onEvent;
  const def = modelById('lama');
  const w = source.width;
  const h = source.height;
  const mdata = get2d(mask, true).getImageData(0, 0, w, h).data;
  let bx0 = w;
  let by0 = h;
  let bx1 = -1;
  let by1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (mdata[(y * w + x) * 4 + 3] <= 24) continue;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  }
  if (bx1 < bx0 || by1 < by0) {
    return { canvas: copyCanvas(source), width: w, height: h, ms: 0 };
  }

  const { ort, session } = await getSession(def, onEvent, missingMessage, corruptMessage);
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  const margin = Math.max(40, Math.round(Math.max(bw, bh) * 0.6));
  const cw = Math.min(w, bw + margin * 2);
  const ch = Math.min(h, bh + margin * 2);
  const cx = (bx0 + bx1 + 1) / 2;
  const cy = (by0 + by1 + 1) / 2;
  const x0 = clamp(Math.round(cx - cw / 2), 0, w - cw);
  const y0 = clamp(Math.round(cy - ch / 2), 0, h - ch);

  const SIZE = 512;
  const imgCrop = createCanvas(SIZE, SIZE);
  const ictx = get2d(imgCrop, true);
  ictx.imageSmoothingEnabled = true;
  ictx.imageSmoothingQuality = 'high';
  ictx.drawImage(source, x0, y0, cw, ch, 0, 0, SIZE, SIZE);
  const maskCrop = createCanvas(SIZE, SIZE);
  const mctx = get2d(maskCrop, true);
  mctx.imageSmoothingEnabled = true;
  mctx.drawImage(mask, x0, y0, cw, ch, 0, 0, SIZE, SIZE);
  const idata = ictx.getImageData(0, 0, SIZE, SIZE).data;
  const mkdata = mctx.getImageData(0, 0, SIZE, SIZE).data;
  const pixels = SIZE * SIZE;
  const image = new Float32Array(pixels * 3);
  const m = new Float32Array(pixels);
  for (let i = 0; i < pixels; i += 1) {
    image[i] = idata[i * 4] / 255;
    image[pixels + i] = idata[i * 4 + 1] / 255;
    image[2 * pixels + i] = idata[i * 4 + 2] / 255;
    m[i] = mkdata[i * 4 + 3] > 24 ? 1 : 0;
  }
  onEvent?.({ stage: 'inference', progress: 0 });
  const result = await session.run({
    image: new ort.Tensor('float32', image, [1, 3, SIZE, SIZE]),
    mask: new ort.Tensor('float32', m, [1, 1, SIZE, SIZE]),
  });
  const tensor = result.output as unknown as { data: Float32Array; dims: readonly number[] };
  const od = tensor.data;
  const outImg = new ImageData(SIZE, SIZE);
  const outData = outImg.data;
  for (let i = 0; i < pixels; i += 1) {
    // LaMa 输出为 0–255 浮点
    outData[i * 4] = clamp(od[i], 0, 255);
    outData[i * 4 + 1] = clamp(od[pixels + i], 0, 255);
    outData[i * 4 + 2] = clamp(od[2 * pixels + i], 0, 255);
    outData[i * 4 + 3] = 255;
  }
  const outCrop = createCanvas(SIZE, SIZE);
  get2d(outCrop).putImageData(outImg, 0, 0);
  const restored = createCanvas(cw, ch);
  const rctx2 = get2d(restored, true);
  rctx2.imageSmoothingEnabled = true;
  rctx2.imageSmoothingQuality = 'high';
  rctx2.drawImage(outCrop, 0, 0, SIZE, SIZE, 0, 0, cw, ch);
  const restoredData = rctx2.getImageData(0, 0, cw, ch).data;

  const finalCanvas = copyCanvas(source);
  const fctx = get2d(finalCanvas, true);
  const region = fctx.getImageData(x0, y0, cw, ch);
  const rd = region.data;
  for (let y = 0; y < ch; y += 1) {
    for (let x = 0; x < cw; x += 1) {
      const mi = (y * cw + x) * 4;
      const alpha = mdata[((y0 + y) * w + (x0 + x)) * 4 + 3];
      if (alpha <= 0) continue;
      const weight = clamp((alpha / 255) * 1.4, 0, 1);
      rd[mi] = rd[mi] + (restoredData[mi] - rd[mi]) * weight;
      rd[mi + 1] = rd[mi + 1] + (restoredData[mi + 1] - rd[mi + 1]) * weight;
      rd[mi + 2] = rd[mi + 2] + (restoredData[mi + 2] - rd[mi + 2]) * weight;
    }
  }
  fctx.putImageData(region, x0, y0);
  onEvent?.({ stage: 'inference', progress: 1 });
  return { canvas: finalCanvas, width: w, height: h, ms: Math.round(performance.now() - started) };
}

/* ============================================================
   DDColor 黑白上色
   ============================================================ */

export const DDCOLOR_MAX_SIDE = 1536;

export interface ColorizeResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  scaled: boolean;
  ms: number;
}

export async function colorizeWithDdcolor(
  source: HTMLCanvasElement,
  options: { onEvent?: (event: AiEvent) => void; missingMessage?: string; corruptMessage?: string; strength?: number } = {},
): Promise<ColorizeResult> {
  const started = performance.now();
  const missingMessage = options.missingMessage ?? DEFAULT_MISSING_MESSAGE;
  const corruptMessage = options.corruptMessage ?? DEFAULT_CORRUPT_MESSAGE;
  const onEvent = options.onEvent;
  const strength = clamp((options.strength ?? 100) / 100, 0, 1);
  const def = modelById('ddcolor');
  const { ort, session } = await getSession(def, onEvent, missingMessage, corruptMessage);

  let input = source;
  let scaled = false;
  const longest = Math.max(source.width, source.height);
  if (longest > DDCOLOR_MAX_SIDE) {
    const k = DDCOLOR_MAX_SIDE / longest;
    const cw = Math.max(1, Math.round(source.width * k));
    const ch = Math.max(1, Math.round(source.height * k));
    const small = createCanvas(cw, ch);
    const sctx = get2d(small);
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(source, 0, 0, cw, ch);
    input = small;
    scaled = true;
  }
  const w = input.width;
  const h = input.height;
  const SIZE = 512;
  const small = createCanvas(SIZE, SIZE);
  const sctx = get2d(small, true);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(input, 0, 0, w, h, 0, 0, SIZE, SIZE);
  const sdata = sctx.getImageData(0, 0, SIZE, SIZE).data;
  const pixels = SIZE * SIZE;
  const gray = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i += 1) {
    const lab = srgbToLab(sdata[i * 4], sdata[i * 4 + 1], sdata[i * 4 + 2]);
    const [r, g, b] = labToSrgb(lab.l, 0, 0);
    gray[i] = clamp(r, 0, 255) / 255;
    gray[pixels + i] = clamp(g, 0, 255) / 255;
    gray[2 * pixels + i] = clamp(b, 0, 255) / 255;
  }
  onEvent?.({ stage: 'inference', progress: 0 });
  const result = await session.run({ gray_rgb: new ort.Tensor('float32', gray, [1, 3, SIZE, SIZE]) });
  const tensor = result.ab as unknown as { data: Float32Array; dims: readonly number[] };
  const ab = tensor.data;
  const half = pixels;
  const aPlane = ab.subarray(0, half);
  const bPlane = ab.subarray(half, half * 2);

  const out = copyCanvas(input);
  const octx = get2d(out, true);
  const img = octx.getImageData(0, 0, w, h);
  const d = img.data;
  const scaleX = SIZE / w;
  const scaleY = SIZE / h;
  for (let y = 0; y < h; y += 1) {
    const fy = clamp((y + 0.5) * scaleY - 0.5, 0, SIZE - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(SIZE - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < w; x += 1) {
      const o = (y * w + x) * 4;
      if (d[o + 3] === 0) continue;
      const fx = clamp((x + 0.5) * scaleX - 0.5, 0, SIZE - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(SIZE - 1, x0 + 1);
      const wx = fx - x0;
      const i00 = y0 * SIZE + x0;
      const i10 = y0 * SIZE + x1;
      const i01 = y1 * SIZE + x0;
      const i11 = y1 * SIZE + x1;
      const a = (aPlane[i00] * (1 - wx) + aPlane[i10] * wx) * (1 - wy) + (aPlane[i01] * (1 - wx) + aPlane[i11] * wx) * wy;
      const b = (bPlane[i00] * (1 - wx) + bPlane[i10] * wx) * (1 - wy) + (bPlane[i01] * (1 - wx) + bPlane[i11] * wx) * wy;
      const l = srgbToLab(d[o], d[o + 1], d[o + 2]).l;
      const [nr, ng, nb] = labToSrgb(l, a, b);
      const r0 = d[o];
      const g0 = d[o + 1];
      const b0 = d[o + 2];
      d[o] = r0 + (clamp(nr, 0, 255) - r0) * strength;
      d[o + 1] = g0 + (clamp(ng, 0, 255) - g0) * strength;
      d[o + 2] = b0 + (clamp(nb, 0, 255) - b0) * strength;
    }
  }
  octx.putImageData(img, 0, 0);
  onEvent?.({ stage: 'inference', progress: 1 });
  return { canvas: out, width: w, height: h, scaled, ms: Math.round(performance.now() - started) };
}
