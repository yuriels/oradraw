import { canvasToBlob, createCanvas, decodeToCanvas, get2d } from '@oradraw/core';

/**
 * 本地 AI 推理封装：@huggingface/transformers（Transformers.js v4）+ ONNX Runtime Web。
 * 运行时 WASM 与 ONNX 模型全部自托管在站点静态目录（/ort、/models），不访问任何外部 CDN。
 * 模型：
 *  - 抠图：Xenova/modnet（Apache-2.0，q8 量化约 6.3 MB）—— 人像抠图
 *  - 超分：Xenova/swin2SR-lightweight-x2-64（Apache-2.0，q8 量化约 6.8 MB）—— 2× 超分辨率
 */

export type AiModelKind = 'cutout' | 'upscale';

export interface AiEvent {
  stage: 'model' | 'inference';
  /** 0–1 */
  progress: number;
  file?: string;
}

type Transformers = typeof import('@huggingface/transformers');
type RawImageInstance = InstanceType<Transformers['RawImage']>;

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const MODELS: Record<AiModelKind, string> = {
  cutout: 'Xenova/modnet',
  upscale: 'Xenova/swin2SR-lightweight-x2-64',
};
const MODEL_FILE = 'onnx/model_quantized.onnx';

let currentOnEvent: ((event: AiEvent) => void) | undefined;
function emit(event: AiEvent): void {
  try {
    currentOnEvent?.(event);
  } catch {
    // 进度回调异常不影响推理
  }
}

let libPromise: Promise<Transformers> | null = null;
function loadLib(): Promise<Transformers> {
  if (!libPromise) {
    libPromise = import('@huggingface/transformers').then((mod) => {
      const env = mod.env as unknown as Record<string, unknown>;
      env.allowLocalModels = true;
      env.allowRemoteModels = false;
      env.localModelPath = `${BASE}models/`;
      env.useBrowserCache = true;
      env.logLevel = 40; // ERROR
      const backends = env.backends as { onnx?: { wasm?: Record<string, unknown> } } | undefined;
      const wasm = backends?.onnx?.wasm;
      if (wasm) {
        wasm.wasmPaths = {
          mjs: `${BASE}ort/ort-wasm-simd-threaded.asyncify.mjs`,
          wasm: `${BASE}ort/ort-wasm-simd-threaded.asyncify.wasm`,
        };
        // 未开启跨源隔离（COOP/COEP）时使用单线程，避免 SharedArrayBuffer 不可用
        wasm.numThreads = 1;
        wasm.proxy = false;
      }
      return mod;
    });
    libPromise.catch(() => {
      libPromise = null;
    });
  }
  return libPromise;
}

const pipelines = new Map<AiModelKind, Promise<unknown>>();
function getPipeline(kind: AiModelKind): Promise<unknown> {
  let pending = pipelines.get(kind);
  if (!pending) {
    pending = loadLib().then((mod) =>
      (mod.pipeline as unknown as (task: string, model: string, options: Record<string, unknown>) => Promise<unknown>)(
        kind === 'cutout' ? 'background-removal' : 'image-to-image',
        MODELS[kind],
        {
          device: 'wasm',
          dtype: 'q8',
          progress_callback: (info: { status?: string; file?: string; progress?: number } | undefined) => {
            if (!info) return;
            if (info.status === 'progress' && info.file === MODEL_FILE && typeof info.progress === 'number') {
              emit({ stage: 'model', progress: Math.max(0, Math.min(1, info.progress / 100)), file: MODEL_FILE });
            } else if (info.status === 'done' && info.file === MODEL_FILE) {
              emit({ stage: 'model', progress: 1, file: MODEL_FILE });
            }
          },
        },
      ),
    );
    pipelines.set(kind, pending);
    pending.catch(() => pipelines.delete(kind));
  }
  return pending;
}

function shrinkToMaxSide(source: HTMLCanvasElement, maxSide: number): { canvas: HTMLCanvasElement; scaled: boolean } {
  const { width, height } = source;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  if (scale >= 1) return { canvas: source, scaled: false };
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = createCanvas(w, h);
  const ctx = get2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return { canvas, scaled: true };
}

export const CUTOUT_MAX_SIDE = 2048;
export const UPSCALE_MAX_SIDE = 640;

export interface CutoutOptions {
  /** 背景色；null / 'transparent' 输出透明背景 */
  background?: string | null;
}

export interface CutoutResult {
  cutout: Blob;
  mask: Blob;
  width: number;
  height: number;
  ms: number;
  scaled: boolean;
}

/** 人像抠图：MODNet 输出带透明通道的主体图与灰度蒙版。 */
export async function removeBackground(
  blob: Blob,
  name: string,
  onEvent?: (event: AiEvent) => void,
  options: CutoutOptions = {},
): Promise<CutoutResult> {
  const started = performance.now();
  currentOnEvent = onEvent;
  try {
    const source = await decodeToCanvas(blob, name);
    const { canvas, scaled } = shrinkToMaxSide(source, CUTOUT_MAX_SIDE);
    const width = canvas.width;
    const height = canvas.height;
    emit({ stage: 'model', progress: 0, file: MODEL_FILE });
    const pipe = await getPipeline('cutout');
    const mod = await loadLib();
    emit({ stage: 'model', progress: 1, file: MODEL_FILE });
    emit({ stage: 'inference', progress: 0 });
    const output = (await (pipe as (image: RawImageInstance) => Promise<RawImageInstance>)(mod.RawImage.fromCanvas(canvas))).rgba();
    const data = output.data as Uint8ClampedArray;

    const cutCanvas = createCanvas(width, height);
    get2d(cutCanvas).putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);

    const maskCanvas = createCanvas(width, height);
    const mctx = get2d(maskCanvas);
    const mimg = mctx.createImageData(width, height);
    for (let i = 0; i < width * height; i += 1) {
      const a = data[i * 4 + 3];
      mimg.data[i * 4] = a;
      mimg.data[i * 4 + 1] = a;
      mimg.data[i * 4 + 2] = a;
      mimg.data[i * 4 + 3] = 255;
    }
    mctx.putImageData(mimg, 0, 0);

    let finalCanvas = cutCanvas;
    const bg = options.background;
    if (bg && bg !== 'transparent') {
      finalCanvas = createCanvas(width, height);
      const ctx = get2d(finalCanvas);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(cutCanvas, 0, 0);
    }

    const cutout = await canvasToBlob(finalCanvas, 'image/png');
    const mask = await canvasToBlob(maskCanvas, 'image/png');
    return { cutout, mask, width, height, ms: Math.round(performance.now() - started), scaled };
  } finally {
    currentOnEvent = undefined;
  }
}

export interface SubjectResult {
  /** 透明背景的人像画布（长边不超过 CUTOUT_MAX_SIDE） */
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  scaled: boolean;
  ms: number;
}

/** 本地 MODNet 人像抠图，返回透明背景主体画布，供证件照 / 背景虚化 / 白底图复用。 */
export async function extractSubject(blob: Blob, name: string, onEvent?: (event: AiEvent) => void): Promise<SubjectResult> {
  const started = performance.now();
  currentOnEvent = onEvent;
  try {
    const source = await decodeToCanvas(blob, name);
    const { canvas, scaled } = shrinkToMaxSide(source, CUTOUT_MAX_SIDE);
    const width = canvas.width;
    const height = canvas.height;
    emit({ stage: 'model', progress: 0, file: MODEL_FILE });
    const pipe = await getPipeline('cutout');
    const mod = await loadLib();
    emit({ stage: 'model', progress: 1, file: MODEL_FILE });
    emit({ stage: 'inference', progress: 0 });
    const output = (await (pipe as (image: RawImageInstance) => Promise<RawImageInstance>)(mod.RawImage.fromCanvas(canvas))).rgba();
    const data = output.data as Uint8ClampedArray;
    const cutCanvas = createCanvas(width, height);
    get2d(cutCanvas).putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    return { canvas: cutCanvas, width, height, scaled, ms: Math.round(performance.now() - started) };
  } finally {
    currentOnEvent = undefined;
  }
}

export interface UpscaleResult {
  blob: Blob;
  width: number;
  height: number;
  srcWidth: number;
  srcHeight: number;
  ms: number;
}

/** 2× 超分辨率：Swin2SR 轻量模型，源图长边需 ≤ 640px。 */
export async function upscaleImage(
  blob: Blob,
  name: string,
  onEvent?: (event: AiEvent) => void,
): Promise<UpscaleResult> {
  const started = performance.now();
  currentOnEvent = onEvent;
  try {
    const source = await decodeToCanvas(blob, name);
    const longest = Math.max(source.width, source.height);
    if (longest > UPSCALE_MAX_SIDE) {
      throw new Error(`源图长边 ${longest}px 超过 ${UPSCALE_MAX_SIDE}px 上限，请先用「调整大小」缩小后再超分`);
    }
    emit({ stage: 'model', progress: 0, file: MODEL_FILE });
    const pipe = await getPipeline('upscale');
    const mod = await loadLib();
    emit({ stage: 'model', progress: 1, file: MODEL_FILE });
    emit({ stage: 'inference', progress: 0 });
    const output = (await (pipe as (image: RawImageInstance) => Promise<RawImageInstance>)(mod.RawImage.fromCanvas(source))).rgba();
    // 不使用 RawImage.toCanvas()：它在部分浏览器返回 OffscreenCanvas，没有 canvasToBlob 所需的 toBlob
    const canvas = createCanvas(output.width, output.height);
    get2d(canvas).putImageData(
      new ImageData(new Uint8ClampedArray(output.data as Uint8ClampedArray), output.width, output.height),
      0,
      0,
    );
    const out = await canvasToBlob(canvas, 'image/png');
    return {
      blob: out,
      width: canvas.width,
      height: canvas.height,
      srcWidth: source.width,
      srcHeight: source.height,
      ms: Math.round(performance.now() - started),
    };
  } finally {
    currentOnEvent = undefined;
  }
}
