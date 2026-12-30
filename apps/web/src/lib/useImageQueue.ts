import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProcessOutput } from '@oradraw/core';
import { filterImageFiles } from './handoff';

export type ItemStatus = 'idle' | 'processing' | 'done' | 'error';

export interface QueueItem {
  id: string;
  file: File;
  /** 输入预览地址（object URL） */
  url: string;
  /** 浏览器无法直接预览时（HEIC / 特殊 SVG）由引擎解码后生成的 PNG 预览地址 */
  previewUrl?: string;
  name: string;
  size: number;
  width?: number;
  height?: number;
  status: ItemStatus;
  error?: string;
  output?: ProcessOutput;
  outputUrls?: string[];
}

let counter = 0;

function nextId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // ignore
  }
  counter += 1;
  return `f-${Date.now().toString(36)}-${counter}`;
}

function revokeItem(item: QueueItem): void {
  URL.revokeObjectURL(item.url);
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  item.outputUrls?.forEach((url) => URL.revokeObjectURL(url));
}

export type QueueSortMode = 'name-asc' | 'name-desc' | 'size-asc' | 'size-desc';

export interface UseImageQueueOptions {
  initialFiles?: File[];
  enablePaste?: boolean;
}

/**
 * 图片队列：统一管理输入文件、预览地址、处理状态与输出结果。
 * 所有工具页共用，批处理只是“对队列里的每一项依次执行处理器”。
 */
export function useImageQueue(options: UseImageQueueOptions = {}) {
  const { initialFiles, enablePaste = true } = options;
  const [items, setItems] = useState<QueueItem[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const itemsRef = useRef<QueueItem[]>(items);
  itemsRef.current = items;
  const currentIdRef = useRef<string | null>(currentId);
  currentIdRef.current = currentId;

  const addFiles = useCallback((files: File[] | FileList) => {
    const list = filterImageFiles(files);
    if (list.length === 0) return;
    const created: QueueItem[] = list.map((file) => ({
      id: nextId(),
      file,
      url: URL.createObjectURL(file),
      name: file.name || 'image.png',
      size: file.size,
      status: 'idle',
    }));
    setItems((prev) => [...prev, ...created]);
    if (!currentIdRef.current && created.length > 0) setCurrentId(created[0].id);

    // 异步读取原始尺寸（HEIC / 部分 SVG 浏览器无法直接预览，尺寸留空由工具解码时补全）
    for (const item of created) {
      const img = new Image();
      img.onload = () => {
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        if (width > 0 && height > 0) {
          setItems((prev) => prev.map((it) => (it.id === item.id && it.width === undefined ? { ...it, width, height } : it)));
        }
      };
      img.src = item.url;
    }
  }, []);

  const remove = useCallback((id: string) => {
    const list = itemsRef.current;
    const index = list.findIndex((it) => it.id === id);
    if (index < 0) return;
    revokeItem(list[index]);
    const next = list.filter((it) => it.id !== id);
    setItems(next);
    if (currentIdRef.current === id) {
      const fallback = next[Math.min(index, next.length - 1)];
      setCurrentId(fallback ? fallback.id : null);
    }
  }, []);

  const clear = useCallback(() => {
    itemsRef.current.forEach(revokeItem);
    setItems([]);
    setCurrentId(null);
  }, []);

  const select = useCallback((id: string) => setCurrentId(id), []);

  /** 上移 / 下移队列条目（dir = -1 上移，1 下移）。 */
  const move = useCallback((id: string, dir: -1 | 1) => {
    const list = itemsRef.current;
    const index = list.findIndex((it) => it.id === id);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    itemsRef.current = next;
    setItems(next);
  }, []);

  /** 重新排列队列（结果与预览随条目移动，不丢失）。 */
  const sortItems = useCallback((mode: QueueSortMode) => {
    setItems((prev) => {
      const next = [...prev];
      if (mode === 'name-asc' || mode === 'name-desc') {
        const dir = mode === 'name-asc' ? 1 : -1;
        next.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' }) * dir);
      } else {
        const dir = mode === 'size-asc' ? 1 : -1;
        next.sort((a, b) => (a.size - b.size) * dir);
      }
      return next;
    });
  }, []);

  const update = useCallback((id: string, patch: Partial<QueueItem>) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (patch.outputUrls && item.outputUrls && patch.outputUrls !== item.outputUrls) {
          item.outputUrls.forEach((url) => URL.revokeObjectURL(url));
        }
        return { ...item, ...patch };
      }),
    );
  }, []);

  const resetResults = useCallback(() => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.status === 'idle' && !item.output && !item.error) return item;
        item.outputUrls?.forEach((url) => URL.revokeObjectURL(url));
        return { ...item, status: 'idle' as ItemStatus, output: undefined, outputUrls: undefined, error: undefined };
      }),
    );
  }, []);

  // 初始文件（来自首页拖入的交接区）
  const initialRef = useRef(initialFiles);
  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    if (initialRef.current && initialRef.current.length > 0) addFiles(initialRef.current);
  }, [addFiles]);

  // 全局粘贴图片
  useEffect(() => {
    if (!enablePaste) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const files = event.clipboardData?.files;
      if (!files || files.length === 0) return;
      const images = filterImageFiles(files);
      if (images.length > 0) {
        event.preventDefault();
        addFiles(images);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [enablePaste, addFiles]);

  // 卸载时释放所有 object URL
  useEffect(
    () => () => {
      itemsRef.current.forEach(revokeItem);
    },
    [],
  );

  const current = useMemo(() => items.find((item) => item.id === currentId) ?? null, [items, currentId]);

  return { items, currentId, current, addFiles, remove, clear, select, move, sortItems, update, resetResults };
}

export type ImageQueue = ReturnType<typeof useImageQueue>;
