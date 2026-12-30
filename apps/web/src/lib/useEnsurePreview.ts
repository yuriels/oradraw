import { useCallback, useRef } from 'react';
import { canvasToBlob, decodeToCanvas, toOradrawError } from '@oradraw/core';
import type { ImageQueue, QueueItem } from './useImageQueue';

/**
 * 返回一个函数：当 <img> 无法直接预览某个输入（HEIC、含外部资源的 SVG 等）时，
 * 用引擎解码出 PNG 预览地址并补全宽高，供 Cropper / 宫格取景使用。
 */
export function useEnsurePreview(queue: ImageQueue): (item: QueueItem) => Promise<void> {
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const busyRef = useRef<string | null>(null);
  const failedRef = useRef<Set<string>>(new Set());

  return useCallback(async (item: QueueItem) => {
    if (item.previewUrl || failedRef.current.has(item.id) || busyRef.current === item.id) return;
    busyRef.current = item.id;
    try {
      const canvas = await decodeToCanvas(item.file, item.name);
      const blob = await canvasToBlob(canvas, 'image/png');
      const previewUrl = URL.createObjectURL(blob);
      queueRef.current.update(item.id, { width: canvas.width, height: canvas.height, previewUrl });
    } catch (err) {
      failedRef.current.add(item.id);
      const message = toOradrawError(err, 'DECODE_FAILED', '无法预览该图片').message;
      queueRef.current.update(item.id, { status: 'error', error: message });
    } finally {
      busyRef.current = null;
    }
  }, []);
}
