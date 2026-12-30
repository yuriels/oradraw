export interface DesktopSaveResult {
  ok: boolean;
  canceled?: boolean;
  path?: string;
  error?: string;
}

export interface DesktopNavGroup {
  label: string;
  tools: { id: string; label: string }[];
}

export type DesktopUpdateError =
  | 'no-source'
  | 'invalid-source'
  | 'not-found'
  | 'rate-limit'
  | 'network'
  | 'invalid-feed'
  | 'http';

export interface DesktopUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  announcement?: string;
  url?: string;
  source?: string;
  publishedAt?: string;
  checkedAt?: string;
  error?: DesktopUpdateError | string;
  status?: number;
}

export interface DesktopUpdateQuery {
  source?: string;
}

export interface DesktopMenuState {
  theme: string;
  lang: string;
  scrollbar?: string;
  marquee?: string;
  nav?: DesktopNavGroup[];
}

export interface DesktopBridge {
  isDesktop?: boolean;
  platform?: string;
  version?: string;
  saveFile?: (name: string, data: Uint8Array) => Promise<DesktopSaveResult>;
  onMenuAction?: (callback: (action: string) => void) => (() => void) | void;
  reportMenuState?: (state: DesktopMenuState) => void;
  checkUpdate?: (query?: DesktopUpdateQuery | string) => Promise<DesktopUpdateInfo | null>;
}

export function getDesktopBridge(): DesktopBridge | undefined {
  return (window as unknown as { oradrawDesktop?: DesktopBridge }).oradrawDesktop;
}

/** 当前是否运行在 Electron 桌面壳内（桌面版使用更克制的界面细节）。 */
export function isDesktopApp(): boolean {
  return Boolean(getDesktopBridge()?.isDesktop);
}

const UPDATE_SOURCE_KEY = 'oradraw.updateSource';

/** 读取用户在「关于」页保存的 GitHub 更新源链接。 */
export function getUpdateSource(): string {
  try {
    return localStorage.getItem(UPDATE_SOURCE_KEY) || '';
  } catch {
    return '';
  }
}

/** 保存 GitHub 更新源链接；传空字符串表示清除。 */
export function setUpdateSource(value: string): void {
  try {
    const next = value.trim();
    if (next) localStorage.setItem(UPDATE_SOURCE_KEY, next);
    else localStorage.removeItem(UPDATE_SOURCE_KEY);
  } catch {
    // ignore
  }
}
