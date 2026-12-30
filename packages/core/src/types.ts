export type LossyFormat = 'jpeg' | 'webp' | 'avif';
export type EncodeFormat = LossyFormat | 'png' | 'bmp' | 'ico';
export type ImageFormat = EncodeFormat | 'gif' | 'svg' | 'heic' | 'unknown';

export interface OutputFile {
  name: string;
  blob: Blob;
  width?: number;
  height?: number;
}

export interface ProcessOutput {
  files: OutputFile[];
  /** 原文件大小（字节） */
  inputSize: number;
  /** 压缩结果不比原文件小、直接保留原文件时为 true */
  keptOriginal?: boolean;
  meta?: Record<string, unknown>;
}

/** 可由宿主注入的运行时能力（例如把 WASM 编码放进 Web Worker） */
export interface Runtime {
  encodeLossy?: (format: LossyFormat, data: ImageData, quality: number) => Promise<Uint8Array<ArrayBuffer>>;
  runOxipng?: (png: ArrayBuffer, level: number) => Promise<ArrayBuffer>;
}

export type OradrawErrorCode =
  | 'DECODE_FAILED'
  | 'ENCODE_FAILED'
  | 'TOO_LARGE'
  | 'UNSUPPORTED'
  | 'TARGET_UNREACHABLE'
  | 'UNKNOWN';

export class OradrawError extends Error {
  code: OradrawErrorCode;

  constructor(code: OradrawErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'OradrawError';
    this.code = code;
  }
}

export function toOradrawError(err: unknown, code: OradrawErrorCode, fallback: string): OradrawError {
  if (err instanceof OradrawError) return err;
  const message = err instanceof Error && err.message ? `${fallback}：${err.message}` : fallback;
  return new OradrawError(code, message, { cause: err });
}
