import type { DesktopUpdateError, DesktopUpdateInfo } from './desktop';

/**
 * 网页版 / PWA 更新检测：在浏览器内直接请求 GitHub API 或 JSON 更新清单。
 * 逻辑与桌面端 main.cjs 的 checkForUpdates 保持一致，不依赖 Electron 桥接。
 */

const UPDATE_TIMEOUT = 8000;
const UPDATE_HEADERS = { Accept: 'application/json' };

export const DEFAULT_UPDATE_SOURCE = 'https://github.com/yuriels/oradraw';

/** 官方仓库的 raw 更新清单：GitHub API 不可达或限流时作为兜底。 */
const OFFICIAL_OWNER = 'yuriels';
const OFFICIAL_REPO = 'oradraw';
const OFFICIAL_UPDATE_FEED = `https://raw.githubusercontent.com/${OFFICIAL_OWNER}/${OFFICIAL_REPO}/main/apps/desktop/electron/update.json`;

type UpdateError = DesktopUpdateError;

type ParsedSource =
  | { kind: 'invalid' }
  | { kind: 'github'; owner: string; repo: string; label: string }
  | { kind: 'feed'; url: string; label: string };

type FetchOutcome = { ok: true; data: unknown } | { ok: false; error: UpdateError; status?: number };

function parseVersion(value: string): number[] {
  return String(value || '')
    .replace(/^v/i, '')
    .split(/[.\-+]/)
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0);
}

function isNewerVersion(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

/** 解析用户填写的更新源：GitHub 仓库链接 / GitHub blob·raw 链接 / 通用 JSON 更新清单。 */
export function parseUpdateSource(raw: string): ParsedSource {
  const value = String(raw || '').trim();
  if (!value) return { kind: 'invalid' };
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  const looksGithub = /^(www\.)?github\.com\//i.test(value);
  if (!hasScheme && !looksGithub) return { kind: 'invalid' };
  const withProto = hasScheme ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withProto);
  } catch {
    return { kind: 'invalid' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { kind: 'invalid' };
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let segments: string[];
  try {
    segments = url.pathname
      .split('/')
      .filter(Boolean)
      .map((part) => decodeURIComponent(part));
  } catch {
    return { kind: 'invalid' };
  }
  if (host === 'github.com') {
    if (segments.length < 2) return { kind: 'invalid' };
    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/i, '');
    if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return { kind: 'invalid' };
    const rest = segments.slice(2);
    if ((rest[0] === 'blob' || rest[0] === 'raw') && rest.length >= 3) {
      const ref = encodeURIComponent(rest[1]);
      const filePath = rest
        .slice(2)
        .map(encodeURIComponent)
        .join('/');
      return {
        kind: 'feed',
        url: `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${filePath}`,
        label: `${owner}/${repo}`,
      };
    }
    if (rest.length === 0 || rest[0] === 'releases' || rest[0] === 'tags') {
      return { kind: 'github', owner, repo, label: `${owner}/${repo}` };
    }
    return { kind: 'invalid' };
  }
  return { kind: 'feed', url: url.href, label: host };
}

function mapFetchError(res: { status?: number; error?: string }): { ok: false; error: UpdateError; status?: number } {
  if (res.status === 404) return { ok: false, error: 'not-found' };
  if (res.status === 403 || res.status === 429) return { ok: false, error: 'rate-limit' };
  if (res.status) return { ok: false, error: 'http', status: res.status };
  return { ok: false, error: 'network' };
}

async function fetchUpdateJson(url: string, headers?: Record<string, string>): Promise<FetchOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPDATE_TIMEOUT);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { ...UPDATE_HEADERS, ...(headers || {}) },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, error: 'http', status: res.status };
    const type = res.headers.get('content-type') || '';
    if (type.includes('text/html')) return { ok: false, error: 'invalid-feed' };
    const text = await res.text();
    try {
      return { ok: true, data: JSON.parse(text) as unknown };
    } catch {
      return { ok: false, error: 'invalid-feed' };
    }
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

async function checkGithubRepo(owner: string, repo: string): Promise<FetchOutcome> {
  const apiHeaders = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const release = await fetchUpdateJson(`${base}/releases/latest`, apiHeaders);
  if (release.ok) {
    const data = asRecord(release.data);
    const tag = String(data?.tag_name || data?.name || '').trim();
    if (data && tag) {
      return {
        ok: true,
        data: {
          latest: tag,
          announcement: String(data.body || '')
            .replace(/\r\n/g, '\n')
            .trim()
            .slice(0, 300),
          url: String(data.html_url || `https://github.com/${owner}/${repo}/releases`),
          publishedAt: String(data.published_at || ''),
        },
      };
    }
  }
  if (release.ok || (!release.ok && release.error === 'http' && release.status === 404)) {
    // 仓库没有 Release 时退回到最新 Tag
    const tags = await fetchUpdateJson(`${base}/tags?per_page=1`, apiHeaders);
    if (tags.ok && Array.isArray(tags.data)) {
      const first = asRecord(tags.data[0]);
      if (first && first.name) {
        return {
          ok: true,
          data: {
            latest: String(first.name),
            announcement: '',
            url: `https://github.com/${owner}/${repo}/releases`,
          },
        };
      }
    }
    if (release.ok) return { ok: false, error: 'not-found' };
  }
  return mapFetchError(release.ok ? {} : { error: release.error, status: release.status });
}

async function checkFeedUrl(url: string): Promise<FetchOutcome> {
  const res = await fetchUpdateJson(url);
  if (!res.ok) return { ok: false, error: res.error, status: res.status };
  const data = asRecord(res.data);
  const latestRaw = data && (data.version || data.latest || data.tag_name || data.tag);
  if (!data || !latestRaw) return { ok: false, error: 'invalid-feed' };
  return {
    ok: true,
    data: {
      latest: String(latestRaw),
      announcement: String(data.announcement || data.notes || data.body || '').slice(0, 300),
      url: String(data.url || data.downloadUrl || data.html_url || ''),
    },
  };
}

/** 网页版更新检测入口：返回与桌面端桥接相同结构的结果。 */
export async function checkForUpdatesWeb(rawSource: string, currentVersion: string): Promise<DesktopUpdateInfo> {
  const base: DesktopUpdateInfo = {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    announcement: '',
    url: '',
    source: '',
    checkedAt: new Date().toISOString(),
  };
  const explicit = typeof rawSource === 'string' ? rawSource.trim() : '';
  if (!explicit) return { ...base, error: 'no-source' };
  const parsed = parseUpdateSource(explicit);
  if (parsed.kind === 'invalid') return { ...base, error: 'invalid-source' };
  let outcome =
    parsed.kind === 'github' ? await checkGithubRepo(parsed.owner, parsed.repo) : await checkFeedUrl(parsed.url);
  if (
    parsed.kind === 'github' &&
    !outcome.ok &&
    parsed.owner.toLowerCase() === OFFICIAL_OWNER &&
    parsed.repo.toLowerCase() === OFFICIAL_REPO &&
    (outcome.error === 'network' || outcome.error === 'rate-limit' || outcome.error === 'not-found')
  ) {
    const feed = await checkFeedUrl(OFFICIAL_UPDATE_FEED);
    if (feed.ok) outcome = feed;
  }
  if (!outcome.ok) {
    return {
      ...base,
      source: parsed.label,
      error: outcome.error,
      ...(outcome.status ? { status: outcome.status } : {}),
    };
  }
  const data = asRecord(outcome.data) || {};
  const latestVersion = String(data.latest || '').replace(/^v/i, '') || currentVersion;
  return {
    ...base,
    latestVersion,
    hasUpdate: isNewerVersion(latestVersion, currentVersion),
    announcement: String(data.announcement || ''),
    url: String(data.url || ''),
    source: parsed.label,
    ...(data.publishedAt ? { publishedAt: String(data.publishedAt) } : {}),
  };
}
