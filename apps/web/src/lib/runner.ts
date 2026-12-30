import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProcessOutput } from '@oradraw/core';
import type { ImageQueue, QueueItem } from './useImageQueue';
import { applyBatchOutput, getBatchSettings } from './batch';
import { getParamTick, isLiveEnabled, onParamChange, setLiveBusy, useLiveEnabled } from './livePreview';

export interface ToolRunner {
  busy: boolean;
  canceling: boolean;
  progress: { done: number; total: number };
  runAll: () => void;
  runCurrent: () => void;
  cancel: () => void;
}

function isAbortError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');
}

/** 顺序执行队列处理器：更新状态 → 调用处理器 → 套用批处理设置 → 生成输出预览地址。 */
export function useToolRunner(
  queue: ImageQueue,
  processor: (item: QueueItem, signal?: AbortSignal) => Promise<ProcessOutput>,
  options: { onDone?: () => void; livePreview?: boolean } = {},
): ToolRunner {
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const processorRef = useRef(processor);
  processorRef.current = processor;
  const onDoneRef = useRef(options.onDone);
  onDoneRef.current = options.onDone;
  const liveAllowed = options.livePreview !== false;
  const liveAllowedRef = useRef(liveAllowed);
  liveAllowedRef.current = liveAllowed;
  const cancelRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const liveEnabled = useLiveEnabled();
  const [busy, setBusy] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const liveTimerRef = useRef<number | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);
  const liveTokenRef = useRef(0);
  const liveDoneRef = useRef<Map<string, number>>(new Map());

  const clearLiveTimer = useCallback(() => {
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
  }, []);

  const runLive = useCallback(async () => {
    const currentQueue = queueRef.current;
    const cur = currentQueue.current;
    if (!cur || busyRef.current || !isLiveEnabled() || !liveAllowedRef.current) return;
    const tickNow = getParamTick();
    if ((cur.status === 'done' || cur.status === 'error') && liveDoneRef.current.get(cur.id) === tickNow) return;
    liveAbortRef.current?.abort();
    const controller = new AbortController();
    liveAbortRef.current = controller;
    const token = ++liveTokenRef.current;
    setLiveBusy(true);
    try {
      const raw = await processorRef.current(cur, controller.signal);
      if (controller.signal.aborted || token !== liveTokenRef.current) return;
      const queueIndex = Math.max(0, queueRef.current.items.findIndex((entry) => entry.id === cur.id)) + 1;
      const output = await applyBatchOutput(raw, cur, queueIndex, getBatchSettings(), new Set(), controller.signal);
      if (controller.signal.aborted || token !== liveTokenRef.current) return;
      if (!queueRef.current.items.some((entry) => entry.id === cur.id)) return;
      const urls = output.files.map((file) => URL.createObjectURL(file.blob));
      liveDoneRef.current.set(cur.id, tickNow);
      queueRef.current.update(cur.id, { status: 'done', output, outputUrls: urls, error: undefined });
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err) || token !== liveTokenRef.current) return;
      if (!queueRef.current.items.some((entry) => entry.id === cur.id)) return;
      liveDoneRef.current.set(cur.id, tickNow);
      queueRef.current.update(cur.id, {
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (liveAbortRef.current === controller) liveAbortRef.current = null;
      if (token === liveTokenRef.current) setLiveBusy(false);
    }
  }, []);

  const scheduleLive = useCallback(() => {
    clearLiveTimer();
    liveTimerRef.current = window.setTimeout(() => {
      liveTimerRef.current = null;
      void runLive();
    }, 320);
  }, [clearLiveTimer, runLive]);

  useEffect(() => {
    if (!liveEnabled || !liveAllowed) {
      clearLiveTimer();
      setLiveBusy(false);
      return;
    }
    return onParamChange(() => scheduleLive());
  }, [liveEnabled, liveAllowed, clearLiveTimer, scheduleLive]);

  useEffect(() => {
    if (!liveEnabled || !liveAllowed) return;
    scheduleLive();
  }, [liveEnabled, liveAllowed, queue.currentId, scheduleLive]);

  useEffect(
    () => () => {
      if (liveTimerRef.current !== null) window.clearTimeout(liveTimerRef.current);
      liveAbortRef.current?.abort();
      liveTokenRef.current += 1;
      setLiveBusy(false);
    },
    [],
  );

  const run = useCallback(async (list: QueueItem[]) => {
    if (busyRef.current || list.length === 0) return;
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    liveTokenRef.current += 1;
    liveAbortRef.current?.abort();
    liveAbortRef.current = null;
    setLiveBusy(false);
    busyRef.current = true;
    cancelRef.current = false;
    const controller = new AbortController();
    abortRef.current = controller;
    setCanceling(false);
    setBusy(true);
    setProgress({ done: 0, total: list.length });
    const usedNames = new Set<string>();
    const runTick = getParamTick();
    let done = 0;
    for (const item of list) {
      if (controller.signal.aborted) break;
      queueRef.current.update(item.id, { status: 'processing', error: undefined });
      try {
        const raw = await processorRef.current(item, controller.signal);
        if (controller.signal.aborted) {
          queueRef.current.update(item.id, { status: 'idle', error: undefined });
          break;
        }
        const queueIndex = Math.max(0, queueRef.current.items.findIndex((entry) => entry.id === item.id)) + 1;
        const output = await applyBatchOutput(raw, item, queueIndex, getBatchSettings(), usedNames, controller.signal);
        if (controller.signal.aborted) {
          queueRef.current.update(item.id, { status: 'idle', error: undefined });
          break;
        }
        const urls = output.files.map((file) => URL.createObjectURL(file.blob));
        liveDoneRef.current.set(item.id, runTick);
        queueRef.current.update(item.id, { status: 'done', output, outputUrls: urls });
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) {
          queueRef.current.update(item.id, { status: 'idle', error: undefined });
          break;
        }
        queueRef.current.update(item.id, {
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
      done += 1;
      setProgress({ done, total: list.length });
    }
    if (abortRef.current === controller) abortRef.current = null;
    busyRef.current = false;
    setBusy(false);
    setCanceling(false);
    onDoneRef.current?.();
  }, []);

  const runAll = useCallback(() => {
    void run([...queueRef.current.items]);
  }, [run]);

  const runCurrent = useCallback(() => {
    const cur = queueRef.current.current;
    if (cur) void run([cur]);
  }, [run]);

  const cancel = useCallback(() => {
    cancelRef.current = true;
    setCanceling(true);
    abortRef.current?.abort();
  }, []);

  return { busy, canceling, progress, runAll, runCurrent, cancel };
}
