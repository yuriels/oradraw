import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'oradraw.livePreview';

let enabled = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
})();

let tick = 0;
let busy = false;
const enabledListeners = new Set<() => void>();
const busyListeners = new Set<() => void>();
const paramListeners = new Set<(value: number) => void>();

function emitEnabled(): void {
  enabledListeners.forEach((listener) => listener());
}

function subscribeEnabled(listener: () => void): () => void {
  enabledListeners.add(listener);
  return () => enabledListeners.delete(listener);
}

function emitBusy(): void {
  busyListeners.forEach((listener) => listener());
}

function subscribeBusy(listener: () => void): () => void {
  busyListeners.add(listener);
  return () => busyListeners.delete(listener);
}

/** 供运行器更新实时预览运行状态，工具页头部据此显示呼吸指示。 */
export function setLiveBusy(next: boolean): void {
  if (busy === next) return;
  busy = next;
  emitBusy();
}

export function useLiveBusy(): boolean {
  return useSyncExternalStore(subscribeBusy, () => busy, () => false);
}

/** 参数面板发生交互时调用：递增版本号并通知正在监听的运行器。 */
export function notifyParamChange(): void {
  tick += 1;
  paramListeners.forEach((listener) => listener(tick));
}

export function onParamChange(listener: (value: number) => void): () => void {
  paramListeners.add(listener);
  return () => paramListeners.delete(listener);
}

export function getParamTick(): number {
  return tick;
}

export function isLiveEnabled(): boolean {
  return enabled;
}

export function setLiveEnabled(next: boolean): void {
  if (enabled === next) return;
  enabled = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  } catch {
    // 忽略隐私模式下的存储异常
  }
  emitEnabled();
  if (next) notifyParamChange();
}

export function useLiveEnabled(): boolean {
  return useSyncExternalStore(subscribeEnabled, isLiveEnabled, () => true);
}
