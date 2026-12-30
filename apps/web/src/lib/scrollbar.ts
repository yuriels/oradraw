export type ScrollbarMode = 'hidden' | 'visible';

export const SCROLLBAR_STORAGE_KEY = 'oradraw.scrollbar';

/** 读取桌面端滚动条显示偏好：默认隐藏（滚动或靠近右缘时淡入）。 */
export function getScrollbarMode(): ScrollbarMode {
  try {
    return localStorage.getItem(SCROLLBAR_STORAGE_KEY) === 'visible' ? 'visible' : 'hidden';
  } catch {
    return 'hidden';
  }
}

export function applyScrollbarMode(mode: ScrollbarMode): void {
  document.documentElement.classList.toggle('is-scrollbar-visible', mode === 'visible');
}

export function setScrollbarMode(mode: ScrollbarMode): void {
  try {
    localStorage.setItem(SCROLLBAR_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  applyScrollbarMode(mode);
}
