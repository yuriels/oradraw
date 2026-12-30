export type MarqueeTone = 'dark' | 'light';

export const MARQUEE_STORAGE_KEY = 'oradraw.marquee';

/** 读取首页跑马灯 / 通知栏底色偏好：默认深色。 */
export function getMarqueeTone(): MarqueeTone {
  try {
    return localStorage.getItem(MARQUEE_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyMarqueeTone(tone: MarqueeTone): void {
  document.documentElement.classList.toggle('is-marquee-light', tone === 'light');
}

export function setMarqueeTone(tone: MarqueeTone): void {
  try {
    localStorage.setItem(MARQUEE_STORAGE_KEY, tone);
  } catch {
    // ignore
  }
  applyMarqueeTone(tone);
}
