import { useSyncExternalStore } from 'react';
import { buildOutputFileName, decodeToCanvas, detectFormat, encodeCanvas, replaceExtension, uniqueOutputName } from '@oradraw/core';
import type { OutputFile, ProcessOutput } from '@oradraw/core';
import { webRuntime } from './runtime';

export type BatchFormat = 'keep' | 'png' | 'jpeg' | 'webp' | 'avif';

export interface BatchSettings {
  /** 空字符串 = 保持工具默认命名 */
  nameTemplate: string;
  /** keep = 保持各工具自身输出格式 */
  format: BatchFormat;
  /** JPEG / WebP / AVIF 统一导出质量 1–100 */
  quality: number;
}

export const BATCH_FORMATS: BatchFormat[] = ['keep', 'png', 'jpeg', 'webp', 'avif'];

export const DEFAULT_BATCH_SETTINGS: BatchSettings = {
  nameTemplate: '',
  format: 'keep',
  quality: 92,
};

const STORAGE_KEY = 'oradraw.batch';
const listeners = new Set<() => void>();

function normalize(raw: Partial<BatchSettings> | null | undefined): BatchSettings {
  const format =
    raw?.format === 'png' || raw?.format === 'jpeg' || raw?.format === 'webp' || raw?.format === 'avif' ? raw.format : 'keep';
  const qualityRaw = typeof raw?.quality === 'number' && Number.isFinite(raw.quality) ? raw.quality : DEFAULT_BATCH_SETTINGS.quality;
  return {
    nameTemplate: typeof raw?.nameTemplate === 'string' ? raw.nameTemplate.slice(0, 120) : '',
    format,
    quality: Math.min(100, Math.max(1, Math.round(qualityRaw))),
  };
}

function load(): BatchSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BATCH_SETTINGS;
    return normalize(JSON.parse(raw) as Partial<BatchSettings>);
  } catch {
    return DEFAULT_BATCH_SETTINGS;
  }
}

let settings: BatchSettings = load();

function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBatchSettings(): BatchSettings {
  return settings;
}

export function setBatchSettings(patch: Partial<BatchSettings>): void {
  const next = normalize({ ...settings, ...patch });
  if (next.nameTemplate === settings.nameTemplate && next.format === settings.format && next.quality === settings.quality) return;
  settings = next;
  persist();
  listeners.forEach((listener) => listener());
}

export function useBatchSettings(): BatchSettings {
  return useSyncExternalStore(subscribe, getBatchSettings, getBatchSettings);
}

const EXT_BY_FORMAT: Record<Exclude<BatchFormat, 'keep'>, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  avif: 'avif',
};

function abortError(): Error {
  try {
    return new DOMException('已取消', 'AbortError');
  } catch {
    const err = new Error('已取消');
    err.name = 'AbortError';
    return err;
  }
}

/**
 * 在运行器拿到工具输出之后统一套用批处理设置：
 * 1) 统一导出格式（按需重新编码，JPEG 自动合成白底）
 * 2) 文件名模板（扩展名跟随实际格式；多文件输出自动追加分片序号）
 * 3) 批处理防重名（同一批输出自动追加 -2、-3…）
 */
export async function applyBatchOutput(
  output: ProcessOutput,
  item: { name: string },
  queueIndex: number,
  batch: BatchSettings,
  usedNames?: Set<string>,
  signal?: AbortSignal,
): Promise<ProcessOutput> {
  const template = batch.nameTemplate.trim();
  const target = batch.format === 'keep' ? null : batch.format;
  if (signal?.aborted) throw abortError();
  if (!template && !target && !usedNames) return output;
  const multi = output.files.length > 1;
  const files: OutputFile[] = [];
  for (let i = 0; i < output.files.length; i += 1) {
    if (signal?.aborted) throw abortError();
    const file = output.files[i];
    let blob = file.blob;
    let width = file.width;
    let height = file.height;
    let name = file.name;
    if (target) {
      const current = detectFormat({ type: blob.type, name });
      if (current !== target) {
        const canvas = await decodeToCanvas(new File([blob], name, { type: blob.type || 'image/png' }), name);
        if (signal?.aborted) throw abortError();
        const encoded = await encodeCanvas(canvas, target, batch.quality, webRuntime);
        blob = encoded.blob;
        width = encoded.width;
        height = encoded.height;
        name = replaceExtension(name, EXT_BY_FORMAT[target]);
      }
    }
    if (template) {
      name = buildOutputFileName(template, {
        originalName: item.name,
        outputName: name,
        index: queueIndex,
        part: multi ? i + 1 : undefined,
        totalParts: multi ? output.files.length : undefined,
      });
    }
    if (usedNames) name = uniqueOutputName(name, usedNames);
    files.push({ ...file, name, blob, width, height });
  }
  const meta = target ? { ...output.meta, format: target } : output.meta;
  return { ...output, files, meta };
}
