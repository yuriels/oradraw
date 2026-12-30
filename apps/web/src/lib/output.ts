import { FORMAT_INFO, baseNameOf, detectFormat, encodeCanvas } from '@oradraw/core';
import type { EncodeFormat, OutputFile, ProcessOutput } from '@oradraw/core';
import { webRuntime } from './runtime';

export type OutFormat = 'original' | 'png' | 'jpeg' | 'webp' | 'avif';

export const OUT_FORMAT_OPTIONS: OutFormat[] = ['original', 'png', 'jpeg', 'webp', 'avif'];

/** 把界面上的输出格式选项解析为实际编码格式；original 保留 jpeg/webp/avif，其余回退 PNG。 */
export function resolveOutFormat(format: OutFormat, sourceName: string): EncodeFormat {
  if (format !== 'original') return format;
  const detected = detectFormat({ type: '', name: sourceName });
  if (detected === 'jpeg' || detected === 'webp' || detected === 'avif') return detected;
  return 'png';
}

/** 识别原文件格式并返回展示用标签（无法识别时返回空串）。 */
export function sourceFormatLabel(file: { type?: string; name: string }): string {
  const detected = detectFormat({ type: file.type ?? '', name: file.name });
  return detected === 'unknown' ? '' : FORMAT_INFO[detected].label;
}

/** 把画布编码为单个输出文件（名称 = 原文件名 + 后缀）。 */
export async function encodeFile(
  canvas: HTMLCanvasElement,
  sourceName: string,
  format: OutFormat,
  quality: number,
  suffix = '',
): Promise<{ file: OutputFile; format: EncodeFormat }> {
  const fmt = resolveOutFormat(format, sourceName);
  const outcome = await encodeCanvas(canvas, fmt, quality, webRuntime);
  const ext = fmt === 'png' ? 'png' : fmt === 'jpeg' ? 'jpg' : fmt;
  return {
    format: fmt,
    file: {
      name: `${baseNameOf(sourceName)}${suffix}.${ext}`,
      blob: outcome.blob,
      width: outcome.width,
      height: outcome.height,
    },
  };
}

/** 单图处理器通用封装：编码并返回 ProcessOutput。 */
export async function encodeOutput(
  canvas: HTMLCanvasElement,
  source: { name: string; size: number },
  format: OutFormat,
  quality: number,
  suffix = '',
): Promise<ProcessOutput> {
  const { file, format: fmt } = await encodeFile(canvas, source.name, format, quality, suffix);
  return {
    files: [file],
    inputSize: source.size,
    meta: { format: fmt, width: file.width, height: file.height },
  };
}
