import { zipSync } from 'fflate';
import type { OutputFile } from './types';

function uniqueName(name: string, used: Map<string, number>): string {
  const count = used.get(name) ?? 0;
  used.set(name, count + 1);
  if (count === 0) return name;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)} (${count + 1})${name.slice(dot)}` : `${name} (${count + 1})`;
}

/** 把多个输出文件打包为 ZIP（图片已经过压缩，直接存储不重复压缩）。 */
export async function zipOutputs(files: OutputFile[], zipName = 'oradraw.zip'): Promise<OutputFile> {
  const entries: Record<string, [Uint8Array, { level: 0 }]> = {};
  const used = new Map<string, number>();
  for (const file of files) {
    const data = new Uint8Array(await file.blob.arrayBuffer());
    entries[uniqueName(file.name, used)] = [data, { level: 0 }];
  }
  const zipped = zipSync(entries);
  return {
    name: zipName.endsWith('.zip') ? zipName : `${zipName}.zip`,
    blob: new Blob([zipped], { type: 'application/zip' }),
  };
}
