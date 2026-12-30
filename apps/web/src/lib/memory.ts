import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

const PREFIX = 'oradraw.memory.';

/** 工具 id → 参数记忆 key 前缀（多数与工具 id 相同，少数历史前缀在此映射）。 */
const TOOL_MEMORY_PREFIX: Record<string, string> = {
  picker: 'color-picker',
  'watermark-frame': 'wf',
  pixelate: 'pixel',
  'white-balance': 'wb',
  'motion-blur': 'motion',
};

function prefixFor(toolId: string): string {
  return TOOL_MEMORY_PREFIX[toolId] ?? toolId;
}

/** 清除某个工具页保存的全部参数记忆，返回删除的键数量。 */
export function clearToolMemory(toolId: string): number {
  const prefix = `${PREFIX}${prefixFor(toolId)}.`;
  let removed = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) keys.push(key);
    }
    keys.forEach((key) => {
      localStorage.removeItem(key);
      removed += 1;
    });
  } catch {
    // ignore
  }
  return removed;
}

export function readToolMemory<T>(key: string, fallback: T, revive?: (raw: unknown) => T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return revive ? revive(parsed) : (parsed as T);
  } catch {
    return fallback;
  }
}

/**
 * 让工具页参数在刷新 / 再次打开时保持记忆（localStorage）。
 * revive 用于把旧版本或损坏的存档收敛回合法参数范围。
 */
export function usePersistedState<T>(
  key: string,
  initial: T | (() => T),
  revive?: (raw: unknown) => T,
): [T, Dispatch<SetStateAction<T>>] {
  const fallback = typeof initial === 'function' ? (initial as () => T)() : initial;
  const [value, setValue] = useState<T>(() => readToolMemory(key, fallback, revive));
  useEffect(() => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // 隐私模式或配额不足时忽略记忆失败
    }
  }, [key, value]);
  return [value, setValue];
}
