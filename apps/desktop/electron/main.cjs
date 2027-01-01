// Oradraw 桌面端主进程：在 127.0.0.1 随机端口托管本地 Web 构建，提供原生另存为对话框。
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme, desktopCapturer, net } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { URL } = require('node:url');

const isSmoke = process.argv.includes('--smoke-test');
// 固定端口让 localStorage / Cache Storage 的 origin 在多次启动间保持一致；
// 端口被占用时回退到随机端口，保证仍可启动。
const DEFAULT_PORT = Number(process.env.ORADRAW_PORT) || 47821;
app.setName('Oradraw');
// 冒烟测试使用独立临时用户目录，避免与正在运行的正式版争抢单实例锁或污染其本地数据
if (isSmoke) {
  const smokeProfile = process.env.ORADRAW_SMOKE_USERDATA || fs.mkdtempSync(path.join(os.tmpdir(), 'oradraw-smoke-'));
  app.setPath('userData', smokeProfile);
}
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

let mainWindow = null;
let server = null;
let serverOrigin = '';
let menuState = { theme: 'glass', lang: 'zh', scrollbar: 'hidden', marquee: 'dark', nav: [] };
let saveDir = '';

const MENU_TEXT = {
  zh: {
    file: '文件(F)', edit: '编辑(E)', nav: '导航(N)', view: '视图(V)', theme: '主题(T)', lang: '语言(L)', settings: '设置(S)', help: '帮助(H)',
    addImages: '添加图片…', home: '返回工具台', homeNav: '工具台', quit: '退出',
    undo: '撤销', redo: '重做', cut: '剪切', copy: '复制', paste: '粘贴', selectAll: '全选',
    reload: '重新加载', actualSize: '实际大小', zoomIn: '放大', zoomOut: '缩小', fullscreen: '全屏',
    light: '浅色', dark: '深色', glass: '液态', neumorphism: '拟态',
    zh: '简体中文', en: 'English',
    scrollbar: '滚动条', scrollbarHidden: '隐藏（默认）', scrollbarVisible: '显示',
    marquee: '跑马灯底色', marqueeDark: '深色（默认）', marqueeLight: '白色底色',
    saveLocation: '文件保存位置', other: '其他', saveAsk: '每次询问（默认）', saveChoose: '选择文件夹…', saveChange: '更换文件夹…',
    saveCurrent: '当前：', saveOpen: '打开保存文件夹', saveDialogTitle: '选择文件保存位置', saveDirFailed: '无法写入已设置的保存位置，已切换为另存为对话框。',
    license: '开源许可', about: '关于',
  },
  en: {
    file: 'File(F)', edit: 'Edit(E)', nav: 'Navigate(N)', view: 'View(V)', theme: 'Theme(T)', lang: 'Language(L)', settings: 'Settings(S)', help: 'Help(H)',
    addImages: 'Add images…', home: 'Home', homeNav: 'Workbench', quit: 'Quit',
    undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select All',
    reload: 'Reload', actualSize: 'Actual Size', zoomIn: 'Zoom In', zoomOut: 'Zoom Out', fullscreen: 'Full Screen',
    light: 'Light', dark: 'Dark', glass: 'Liquid', neumorphism: 'Neumorphism',
    zh: '简体中文', en: 'English',
    scrollbar: 'Scrollbar', scrollbarHidden: 'Hidden (default)', scrollbarVisible: 'Show',
    marquee: 'Marquee background', marqueeDark: 'Dark (default)', marqueeLight: 'White',
    saveLocation: 'Save location', other: 'Other', saveAsk: 'Ask every time (default)', saveChoose: 'Choose folder…', saveChange: 'Change folder…',
    saveCurrent: 'Current: ', saveOpen: 'Open save folder', saveDialogTitle: 'Choose save location', saveDirFailed: 'Cannot write to the configured save location; using Save As dialog instead.',
    license: 'Licenses', about: 'About',
  },
};

function sendMenuAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('oradraw:menu-action', action);
  }
}

function applyNativeTheme(theme) {
  nativeTheme.themeSource = theme === 'dark' ? 'dark' : 'light';
}

function buildAppMenu() {
  const text = MENU_TEXT[menuState.lang] || MENU_TEXT.zh;
  const navItems = [{ label: text.homeNav, click: () => sendMenuAction('home') }];
  if (Array.isArray(menuState.nav) && menuState.nav.length > 0) {
    navItems.push({ type: 'separator' });
    for (const group of menuState.nav) {
      navItems.push({
        label: group.label,
        submenu: group.tools.map((tool) => ({
          label: tool.label,
          click: () => sendMenuAction(`open:${tool.id}`),
        })),
      });
    }
  }
  const template = [
    {
      label: text.file,
      submenu: [
        { label: text.addImages, accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('add-images') },
        { label: text.home, accelerator: 'CmdOrCtrl+1', click: () => sendMenuAction('home') },
        { type: 'separator' },
        { label: text.quit, role: 'quit' },
      ],
    },
    {
      label: text.edit,
      submenu: [
        { label: text.undo, role: 'undo' },
        { label: text.redo, role: 'redo' },
        { type: 'separator' },
        { label: text.cut, role: 'cut' },
        { label: text.copy, role: 'copy' },
        { label: text.paste, role: 'paste' },
        { label: text.selectAll, role: 'selectAll' },
      ],
    },
    { label: text.nav, submenu: navItems },
    {
      label: text.view,
      submenu: [
        { label: text.reload, role: 'reload' },
        { type: 'separator' },
        { label: text.actualSize, role: 'resetZoom' },
        { label: text.zoomIn, role: 'zoomIn' },
        { label: text.zoomOut, role: 'zoomOut' },
        { type: 'separator' },
        { label: text.fullscreen, role: 'togglefullscreen' },
      ],
    },
    {
      label: text.theme,
      submenu: [
        {
          label: text.light,
          type: 'radio',
          checked: menuState.theme === 'light',
          click: () => sendMenuAction('theme:light'),
        },
        {
          label: text.dark,
          type: 'radio',
          checked: menuState.theme === 'dark',
          click: () => sendMenuAction('theme:dark'),
        },
        {
          label: text.glass,
          type: 'radio',
          checked: menuState.theme === 'glass',
          click: () => sendMenuAction('theme:glass'),
        },
        {
          label: text.neumorphism,
          type: 'radio',
          checked: menuState.theme === 'neumorphism',
          click: () => sendMenuAction('theme:neumorphism'),
        },
      ],
    },
    {
      label: text.lang,
      submenu: [
        {
          label: text.zh,
          type: 'radio',
          checked: menuState.lang === 'zh',
          click: () => sendMenuAction('lang:zh'),
        },
        {
          label: text.en,
          type: 'radio',
          checked: menuState.lang === 'en',
          click: () => sendMenuAction('lang:en'),
        },
      ],
    },
    {
      label: text.settings,
      submenu: [
        {
          label: text.saveLocation,
          submenu: [
            {
              label: text.saveAsk,
              type: 'radio',
              checked: !saveDir,
              click: () => setSaveDir(''),
            },
            { type: 'separator' },
            {
              label: saveDir ? text.saveChange : text.saveChoose,
              click: () => void chooseSaveDir(),
            },
            ...(saveDir
              ? [
                  { label: `${text.saveCurrent}${compactPath(saveDir)}`, enabled: false },
                  { label: text.saveOpen, click: () => void shell.openPath(saveDir) },
                ]
              : []),
          ],
        },
        {
          label: text.other,
          submenu: [
            {
              label: text.scrollbar,
              submenu: [
                {
                  label: text.scrollbarHidden,
                  type: 'radio',
                  checked: menuState.scrollbar !== 'visible',
                  click: () => sendMenuAction('scrollbar:hidden'),
                },
                {
                  label: text.scrollbarVisible,
                  type: 'radio',
                  checked: menuState.scrollbar === 'visible',
                  click: () => sendMenuAction('scrollbar:visible'),
                },
              ],
            },
            {
              label: text.marquee,
              submenu: [
                {
                  label: text.marqueeDark,
                  type: 'radio',
                  checked: menuState.marquee !== 'light',
                  click: () => sendMenuAction('marquee:dark'),
                },
                {
                  label: text.marqueeLight,
                  type: 'radio',
                  checked: menuState.marquee === 'light',
                  click: () => sendMenuAction('marquee:light'),
                },
              ],
            },
          ],
        },
      ],
    },
    {
      label: text.help,
      submenu: [
        { label: text.about, click: () => sendMenuAction('about') },
        { label: text.license, click: () => sendMenuAction('license') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function readUpdateManifest() {
  const fallback = { feedUrl: '', latest: '', announcement: '', url: '' };
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'update.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      feedUrl: typeof parsed.feedUrl === 'string' ? parsed.feedUrl : '',
      latest: typeof parsed.latest === 'string' ? parsed.latest : '',
      announcement: typeof parsed.announcement === 'string' ? parsed.announcement : '',
      url: typeof parsed.url === 'string' ? parsed.url : '',
    };
  } catch {
    return fallback;
  }
}

function parseVersion(value) {
  return String(value || '')
    .replace(/^v/i, '')
    .split(/[.\-+]/)
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0);
}

function isNewerVersion(candidate, current) {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

const UPDATE_TIMEOUT = 5500;
const UPDATE_HEADERS = { Accept: 'application/json', 'User-Agent': 'Oradraw-Update-Checker' };

async function fetchUpdateJson(url, headers) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPDATE_TIMEOUT);
  try {
    const res = await net.fetch(url, {
      signal: controller.signal,
      headers: { ...UPDATE_HEADERS, ...(headers || {}) },
    });
    if (!res.ok) return { ok: false, status: res.status };
    const type = res.headers.get('content-type') || '';
    if (type.includes('text/html')) return { ok: false, error: 'invalid-feed' };
    const text = await res.text();
    try {
      return { ok: true, data: JSON.parse(text) };
    } catch {
      return { ok: false, error: 'invalid-feed' };
    }
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

function mapFetchError(res) {
  if (res.status === 404) return { ok: false, error: 'not-found' };
  if (res.status === 403 || res.status === 429) return { ok: false, error: 'rate-limit' };
  if (res.status) return { ok: false, error: 'http', status: res.status };
  return { ok: false, error: res.error || 'network' };
}

/** 解析用户填写的更新源：GitHub 仓库链接 / GitHub blob·raw 链接 / 通用 JSON 更新清单。 */
function parseUpdateSource(raw) {
  const value = String(raw || '').trim();
  if (!value) return { kind: 'invalid' };
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  const looksGithub = /^(www\.)?github\.com\//i.test(value);
  if (!hasScheme && !looksGithub) return { kind: 'invalid' };
  const withProto = hasScheme ? value : `https://${value}`;
  let url;
  try {
    url = new URL(withProto);
  } catch {
    return { kind: 'invalid' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { kind: 'invalid' };
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let segments;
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

async function checkGithubRepo(owner, repo) {
  const apiHeaders = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const release = await fetchUpdateJson(`${base}/releases/latest`, apiHeaders);
  if (release.ok && release.data && typeof release.data === 'object') {
    const tag = String(release.data.tag_name || release.data.name || '').trim();
    if (tag) {
      return {
        ok: true,
        latest: tag,
        announcement: String(release.data.body || '')
          .replace(/\r\n/g, '\n')
          .trim()
          .slice(0, 300),
        url: String(release.data.html_url || `https://github.com/${owner}/${repo}/releases`),
        publishedAt: String(release.data.published_at || ''),
      };
    }
  }
  if (release.ok || release.status === 404) {
    // 仓库没有 Release 时退回到最新 Tag
    const tags = await fetchUpdateJson(`${base}/tags?per_page=1`, apiHeaders);
    if (tags.ok && Array.isArray(tags.data) && tags.data[0] && tags.data[0].name) {
      return {
        ok: true,
        latest: String(tags.data[0].name),
        announcement: '',
        url: `https://github.com/${owner}/${repo}/releases`,
      };
    }
    if (release.ok || release.status === 404) return { ok: false, error: 'not-found' };
  }
  return mapFetchError(release);
}

async function checkFeedUrl(url) {
  const res = await fetchUpdateJson(url);
  if (!res.ok) return mapFetchError(res);
  const data = res.data && typeof res.data === 'object' ? res.data : null;
  const latestRaw = data && (data.version || data.latest || data.tag_name || data.tag);
  if (!data || !latestRaw) return { ok: false, error: 'invalid-feed' };
  return {
    ok: true,
    latest: String(latestRaw),
    announcement: String(data.announcement || data.notes || data.body || '').slice(0, 300),
    url: String(data.url || data.downloadUrl || data.html_url || ''),
  };
}

function finalizeUpdate(base, outcome, source) {
  if (!outcome || !outcome.ok) {
    return {
      ...base,
      source: source || '',
      error: (outcome && outcome.error) || 'network',
      ...(outcome && outcome.status ? { status: outcome.status } : {}),
    };
  }
  const latestVersion = String(outcome.latest || '').replace(/^v/i, '') || base.currentVersion;
  return {
    ...base,
    latestVersion,
    hasUpdate: isNewerVersion(latestVersion, base.currentVersion),
    announcement: String(outcome.announcement || ''),
    url: String(outcome.url || ''),
    source: source || '',
    ...(outcome.publishedAt ? { publishedAt: String(outcome.publishedAt) } : {}),
  };
}

async function checkForUpdates(rawSource) {
  const currentVersion = app.getVersion();
  const manifest = readUpdateManifest();
  const base = {
    currentVersion,
    latestVersion: currentVersion,
    hasUpdate: false,
    announcement: '',
    url: '',
    source: '',
    checkedAt: new Date().toISOString(),
  };
  if (process.env.ORADRAW_UPDATE_JSON) {
    let outcome = null;
    try {
      const d = JSON.parse(process.env.ORADRAW_UPDATE_JSON);
      outcome = {
        ok: true,
        latest: d.version || d.latest || manifest.latest || currentVersion,
        announcement: d.announcement || d.notes || manifest.announcement || '',
        url: d.url || d.downloadUrl || manifest.url || '',
      };
    } catch {
      outcome = { ok: false, error: 'invalid-feed' };
    }
    return finalizeUpdate(base, outcome, 'env');
  }
  const explicit = typeof rawSource === 'string' ? rawSource.trim() : '';
  if (explicit) {
    const parsed = parseUpdateSource(explicit);
    if (!parsed || parsed.kind === 'invalid') return { ...base, error: 'invalid-source' };
    const outcome =
      parsed.kind === 'github' ? await checkGithubRepo(parsed.owner, parsed.repo) : await checkFeedUrl(parsed.url);
    return finalizeUpdate(base, outcome, parsed.label);
  }
  const feedUrl = process.env.ORADRAW_UPDATE_URL || manifest.feedUrl;
  if (feedUrl) {
    const outcome = await checkFeedUrl(feedUrl);
    return finalizeUpdate(base, outcome, feedUrl);
  }
  if (manifest.latest) {
    const latestVersion = String(manifest.latest).replace(/^v/i, '') || currentVersion;
    return {
      ...base,
      latestVersion,
      hasUpdate: isNewerVersion(latestVersion, currentVersion),
      announcement: manifest.announcement || '',
      url: manifest.url || '',
      error: 'no-source',
    };
  }
  return { ...base, error: 'no-source' };
}

function webRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '../../web/dist');
}

function sanitizeName(name) {
  const cleaned = path.basename(String(name || 'oradraw-output')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
  return cleaned || 'oradraw-output';
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'oradraw-settings.json');
}

function loadSettings() {
  try {
    const parsed = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    saveDir = typeof parsed.saveDir === 'string' ? parsed.saveDir : '';
  } catch {
    saveDir = '';
  }
}

function persistSettings() {
  try {
    const file = settingsPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ saveDir }, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function setSaveDir(next) {
  saveDir = typeof next === 'string' ? next : '';
  persistSettings();
  buildAppMenu();
}

function compactPath(value) {
  const text = String(value || '');
  if (text.length <= 46) return text;
  return `${text.slice(0, 18)}…${text.slice(-24)}`;
}

async function chooseSaveDir() {
  const text = MENU_TEXT[menuState.lang === 'en' ? 'en' : 'zh'];
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const result = await dialog.showOpenDialog(win, {
    title: text.saveDialogTitle,
    defaultPath: saveDir || app.getPath('downloads'),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (!result.canceled && result.filePaths && result.filePaths[0]) {
    setSaveDir(result.filePaths[0]);
  }
}

async function uniqueTargetPath(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length) || 'oradraw-output';
  let candidate = path.join(dir, name);
  for (let index = 1; index < 1000; index += 1) {
    const exists = await fsp
      .access(candidate)
      .then(() => true)
      .catch(() => false);
    if (!exists) return candidate;
    candidate = path.join(dir, `${base} (${index})${ext}`);
  }
  return path.join(dir, `${base}-${Date.now()}${ext}`);
}

function createHandler(root) {
  return async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/') pathname = '/index.html';
      const file = path.resolve(path.join(root, pathname));
      if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('forbidden');
        return;
      }
      const stat = await fsp.stat(file).catch(() => null);
      if (!stat || !stat.isFile()) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'content-type': MIME[ext] || 'application/octet-stream',
        'content-length': stat.size,
        'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(file).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(err instanceof Error ? err.message : 'error');
    }
  };
}

function listenHttp(handler, port) {
  return new Promise((resolve, reject) => {
    const instance = http.createServer(handler);
    const onError = (err) => {
      instance.close();
      reject(err);
    };
    instance.once('error', onError);
    instance.listen(port, '127.0.0.1', () => {
      instance.off('error', onError);
      resolve(instance);
    });
  });
}

async function startServer() {
  const root = path.resolve(webRoot());
  const handler = createHandler(root);
  try {
    server = await listenHttp(handler, DEFAULT_PORT);
  } catch (err) {
    if (!err || err.code !== 'EADDRINUSE') throw err;
    server = await listenHttp(handler, 0);
  }
  return server.address().port;
}

function registerIpc() {
  ipcMain.on('oradraw:menu-state', (_event, rawState) => {
    if (!rawState || typeof rawState !== 'object') return;
    const theme =
      rawState.theme === 'light' ||
      rawState.theme === 'dark' ||
      rawState.theme === 'glass' ||
      rawState.theme === 'neumorphism'
        ? rawState.theme
        : menuState.theme;
    const lang = rawState.lang === 'en' ? 'en' : 'zh';
    const scrollbar = rawState.scrollbar === 'visible' ? 'visible' : rawState.scrollbar === 'hidden' ? 'hidden' : menuState.scrollbar;
    const marquee = rawState.marquee === 'light' ? 'light' : rawState.marquee === 'dark' ? 'dark' : menuState.marquee;
    const nav = Array.isArray(rawState.nav)
      ? rawState.nav
          .slice(0, 20)
          .map((group) => ({
            label: String((group && group.label) || '').slice(0, 80),
            tools: Array.isArray(group && group.tools)
              ? group.tools
                  .slice(0, 100)
                  .map((tool) => ({
                    id: String((tool && tool.id) || '').slice(0, 64),
                    label: String((tool && tool.label) || '').slice(0, 120),
                  }))
                  .filter((tool) => tool.id && tool.label)
              : [],
          }))
          .filter((group) => group.label && group.tools.length > 0)
      : menuState.nav;
    const next = { theme, lang, scrollbar, marquee, nav };
    if (JSON.stringify(next) === JSON.stringify(menuState)) return;
    const themeChanged = theme !== menuState.theme;
    menuState = next;
    if (themeChanged) applyNativeTheme(theme);
    buildAppMenu();
  });

  ipcMain.handle('oradraw:check-update', (_event, rawSource) => {
    const source =
      typeof rawSource === 'string'
        ? rawSource.slice(0, 500)
        : rawSource && typeof rawSource === 'object' && typeof rawSource.source === 'string'
          ? rawSource.source.slice(0, 500)
          : '';
    return checkForUpdates(source);
  });

  ipcMain.handle('oradraw:save-file', async (event, rawName, data) => {
    const name = sanitizeName(rawName);
    try {
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data instanceof Uint8Array ? data : new Uint8Array(data));
      if (isSmoke && process.env.ORADRAW_SMOKE_SAVE_DIR) {
        const smokePath = path.join(process.env.ORADRAW_SMOKE_SAVE_DIR, name);
        await fsp.mkdir(path.dirname(smokePath), { recursive: true });
        await fsp.writeFile(smokePath, bytes);
        return { ok: true, path: smokePath };
      }
      if (saveDir) {
        try {
          await fsp.mkdir(saveDir, { recursive: true });
          const target = await uniqueTargetPath(saveDir, name);
          await fsp.writeFile(target, bytes);
          return { ok: true, path: target };
        } catch {
          // 配置的保存位置不可写时，退回另存为对话框
        }
      }
      const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
      const result = await dialog.showSaveDialog(win, {
        title: '保存文件',
        defaultPath: path.join(saveDir || app.getPath('downloads'), name),
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      await fsp.writeFile(result.filePath, bytes);
      return { ok: true, path: result.filePath };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!isSmoke) dialog.showErrorBox('保存失败', message);
      return { ok: false, error: message };
    }
  });
}

function createWindow(origin) {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    backgroundColor: '#e7edf8',
    title: 'Oradraw',
    autoHideMenuBar: false,
    icon: path.join(app.getAppPath(), 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // 冒烟测试窗口不显示，关闭后台节流以保证滚动与定时器行为与可见窗口一致
      backgroundThrottling: !isSmoke,
      additionalArguments: [`--oradraw-version=${app.getVersion()}`],
    },
  });
  win.once('ready-to-show', () => {
    if (!isSmoke || process.env.ORADRAW_SMOKE_SCREENSHOT) win.show();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 960,
          height: 720,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: { contextIsolation: true, nodeIntegration: false },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(origin)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  return win;
}

async function runSmoke(win, origin) {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('页面加载超时')), 25000);
    win.webContents.once('did-finish-load', () => {
      clearTimeout(timer);
      resolve();
    });
    win.webContents.once('did-fail-load', (_event, code, desc) => {
      clearTimeout(timer);
      reject(new Error(`页面加载失败 ${code} ${desc}`));
    });
    win.loadURL(`${origin}/#/`);
  });
  await new Promise((resolve) => setTimeout(resolve, 900));
  const capture = async (name) => {
    if (!process.env.ORADRAW_SMOKE_SCREENSHOT) return;
    await fsp.mkdir(process.env.ORADRAW_SMOKE_SCREENSHOT, { recursive: true });
    const image = await win.webContents.capturePage();
    await fsp.writeFile(path.join(process.env.ORADRAW_SMOKE_SCREENSHOT, name), image.toPNG());
  };
  const captureWindow = async (name) => {
    if (!process.env.ORADRAW_SMOKE_SCREENSHOT) return;
    try {
      const mediaId = win.getMediaSourceId();
      const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1440, height: 920 } });
      const source = sources.find((item) => item.id === mediaId) || sources.find((item) => item.name.includes('Oradraw'));
      if (!source || source.thumbnail.isEmpty()) return;
      await fsp.writeFile(path.join(process.env.ORADRAW_SMOKE_SCREENSHOT, name), source.thumbnail.toPNG());
    } catch {
      // 抓取整窗失败不影响冒烟结果
    }
  };
  const info = await win.webContents.executeJavaScript(`(async () => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const firstTitle = document.querySelector('h1')?.textContent?.trim() || '';
    const tiles = document.querySelectorAll('.b-edit .bench-tile').length;
    const bridge = Boolean(window.oradrawDesktop?.isDesktop);
    const version = window.oradrawDesktop?.version || '';
    const desktopClass = document.documentElement.classList.contains('is-desktop');
    const hidden = (selector) => {
      const el = document.querySelector(selector);
      return !el || getComputedStyle(el).display === 'none';
    };
    const kickerHidden = hidden('.home-kicker');
    const benchEnHidden = hidden('.bench-en');
    const metaIndexHidden = hidden('.bench-meta > span:first-child');
    const tileIndexHidden = hidden('.bench-tile-idx');
    const topbarHidden = hidden('.topbar');
    const benchHeadHidden = hidden('.bench-head');
    const sidebarHidden = hidden('.sidebar');
    const noticeEl = document.querySelector('.desktop-notice');
    const noticeKind = noticeEl?.getAttribute('data-kind') || '';
    const noticeText = noticeEl?.querySelector('.desktop-notice-text')?.textContent?.trim() || '';
    const noticeAction = noticeEl?.querySelector('.desktop-notice-action')?.textContent?.trim() || '';
    const marqueeTrack = Boolean(document.querySelector('.bench-marquee-track'));
    const modelsEl = document.querySelector('.desktop-models');
    const modelsTitle = modelsEl?.querySelector('h2')?.textContent?.trim() || '';
    const modelRows = modelsEl ? modelsEl.querySelectorAll('.desktop-model-row').length : 0;
    const modelsReady = modelsEl?.querySelector('.desktop-models-ready')?.textContent?.trim() || '';
    const footer = document.querySelector('.app-footer-left .mono')?.textContent?.trim() || '';
    const footerShown = Boolean(document.querySelector('.app-footer'));
    const homeWebCopy = /TOOL INDEX|浏览器|PWA/.test(document.body.innerText);
    const homeOssShown = Boolean(document.querySelector('.home-oss-section'));
    const canScroll = document.documentElement.scrollHeight > window.innerHeight + 80;
    // 隐藏窗口不会产生真实的滚动事件，直接派发 scroll 验证「滚动显示 → 静止自动隐藏」逻辑
    document.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => setTimeout(resolve, 80));
    const scrollingOn = document.documentElement.classList.contains('is-scrolling');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const scrollingOff = !document.documentElement.classList.contains('is-scrolling');
    let saved = null;
    if (window.oradrawDesktop?.saveFile) {
      const bytes = new TextEncoder().encode('oradraw-desktop-smoke');
      saved = await window.oradrawDesktop.saveFile('smoke-test.txt', bytes);
    }
    return {
      title: document.title,
      firstTitle,
      tiles,
      bridge,
      version,
      saved,
      desktopClass,
      kickerHidden,
      benchEnHidden,
      metaIndexHidden,
      tileIndexHidden,
      topbarHidden,
      benchHeadHidden,
      sidebarHidden,
      noticeKind,
      noticeText,
      noticeAction,
      marqueeTrack,
      modelsTitle,
      modelRows,
      modelsReady,
      footer,
      footerShown,
      homeWebCopy,
      homeOssShown,
      canScroll,
      scrollingOn,
      scrollingOff,
    };
  })()`);
  await capture('desktop-home.png');
  await captureWindow('desktop-window.png');
  if (process.env.ORADRAW_SMOKE_SCREENSHOT) {
    await win.webContents.executeJavaScript(
      `(async () => { window.scrollTo(0, document.documentElement.scrollHeight); document.dispatchEvent(new Event('scroll')); await new Promise((r) => setTimeout(r, 150)); })()`,
    );
    await capture('desktop-home-bottom.png');
    await win.webContents.executeJavaScript(`window.scrollTo(0, 0)`);
    await new Promise((resolve) => setTimeout(resolve, 1100));
  }
  // 验证公告栏的开源许可链接跳转到 #/license，再通过原生菜单进入「关于」页
  const expectUpdate = Boolean(process.env.ORADRAW_UPDATE_JSON);
  let noticeNavigation = null;
  if (!expectUpdate) {
    await win.webContents.executeJavaScript(`document.querySelector('.desktop-notice-action')?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 450));
    noticeNavigation = await win.webContents.executeJavaScript(`location.hash`);
  }
  sendMenuAction('about');
  await new Promise((resolve) => setTimeout(resolve, 650));
  const aboutInfo = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const expectUpdate = ${expectUpdate ? 'true' : 'false'};
    const title = document.querySelector('.about-page h1')?.textContent?.trim() || '';
    const descShown = Boolean(document.querySelector('.about-desc'));
    const statsShown = Boolean(document.querySelector('.about-summary'));
    const introShown = Boolean(document.querySelector('.about-intro-card'));
    const featureCount = document.querySelectorAll('.about-feature').length;
    const stackCount = document.querySelectorAll('.about-stack-item').length;
    const desktopFoot = document.querySelector('.about-desktop-foot')?.textContent?.replace(/\\s+/g, ' ').trim() || '';
    const updatePanel = document.querySelector('.about-update-section');
    const input = document.querySelector('.about-update-input');
    const checkBtn = document.querySelector('.about-update-check');
    let emptyError = '';
    let invalidError = '';
    let savedSource = '';
    if (checkBtn && !expectUpdate) {
      checkBtn.click();
      await sleep(220);
      emptyError = document.querySelector('.about-update-result[data-state="error"]')?.textContent?.trim() || '';
    }
    if (input && checkBtn && !expectUpdate) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'ftp://example.com/update.json');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(80);
      checkBtn.click();
      await sleep(500);
      invalidError = document.querySelector('.about-update-result[data-state="error"]')?.textContent?.trim() || '';
      savedSource = localStorage.getItem('oradraw.updateSource') || '';
      // 清理测试写入的无效更新源，避免影响后续首页通知栏
      localStorage.removeItem('oradraw.updateSource');
    }
    return {
      hash: location.hash,
      title,
      descShown,
      statsShown,
      introShown,
      featureCount,
      stackCount,
      desktopFoot,
      updatePanel: Boolean(updatePanel),
      hasInput: Boolean(input),
      checkLabel: checkBtn?.textContent?.trim() || '',
      emptyError,
      invalidError,
      savedSource,
    };
  })()`);
  await capture('desktop-about.png');
  sendMenuAction('home');
  await new Promise((resolve) => setTimeout(resolve, 500));
  // 隐藏窗口下 CSS 过渡可能被 Chromium 节流，主题断言前关闭过渡保证读取到最终样式
  await win.webContents.insertCSS('*, *::before, *::after { transition: none !important; animation: none !important; }');
  // 验证原生菜单动作能驱动渲染层主题切换并回报状态
  sendMenuAction('theme:light');
  await new Promise((resolve) => setTimeout(resolve, 320));
  await capture('desktop-home-light.png');
  sendMenuAction('theme:dark');
  await new Promise((resolve) => setTimeout(resolve, 320));
  await capture('desktop-home-dark.png');
  const themeAfterMenu = await win.webContents.executeJavaScript(`document.documentElement.dataset.theme || ''`);
  // 拟态：浅冷灰蓝浮雕，左上亮光 + 右下柔影
  sendMenuAction('theme:neumorphism');
  await new Promise((resolve) => setTimeout(resolve, 700));
  const themeNeumorphism = await win.webContents.executeJavaScript(`(() => {
    const root = document.documentElement;
    const cs = getComputedStyle(root);
    const card = document.querySelector('.bench-card.b-drop');
    const cardStyle = card ? getComputedStyle(card) : null;
    return {
      theme: root.dataset.theme || '',
      primary: cs.getPropertyValue('--primary').trim(),
      purple: cs.getPropertyValue('--purple').trim(),
      muted: cs.getPropertyValue('--muted').trim(),
      radius: cardStyle ? cardStyle.borderRadius : '',
      cardBg: cardStyle ? cardStyle.backgroundColor : '',
      cardShadow: cardStyle ? cardStyle.boxShadow : '',
      bodyBg: getComputedStyle(document.body).backgroundImage,
      bodyBgColor: getComputedStyle(document.body).backgroundColor,
      ambient: Boolean(document.querySelector('.glass-ambient')),
      saved: localStorage.getItem('oradraw.theme') || '',
    };
  })()`);
  await capture('desktop-home-neumorphism.png');
  await captureWindow('desktop-window-neumorphism.png');
  sendMenuAction('theme:glass');
  await new Promise((resolve) => setTimeout(resolve, 320));
  const themeRestored = await win.webContents.executeJavaScript(`document.documentElement.dataset.theme || ''`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  const themeFinal = await win.webContents.executeJavaScript(`document.documentElement.dataset.theme || ''`);
  const appMenu = Menu.getApplicationMenu();
  const menuLabels = appMenu ? appMenu.items.map((item) => item.label) : [];
  const themeMenu = appMenu?.items.find((item) => item.label === '主题(T)');
  const themeMenuLabels = (themeMenu?.submenu?.items || []).map((item) => item.label);
  const helpMenu = appMenu?.items.find((item) => item.label === '帮助(H)');
  const helpMenuLabels = (helpMenu?.submenu?.items || []).map((item) => item.label);
  // 设置 → 滚动条：默认隐藏，可切换显示并持久化到 localStorage
  const settingsMenu = appMenu?.items.find((item) => item.label === '设置(S)');
  const settingsMenuLabels = (settingsMenu?.submenu?.items || []).map((item) => item.label);
  const findSaveLocationSubmenu = () => {
    const current = Menu.getApplicationMenu()?.items.find((item) => item.label === '设置(S)');
    return current?.submenu?.items.find((item) => item.label === '文件保存位置');
  };
  const saveLocationItems = (findSaveLocationSubmenu()?.submenu?.items || []).filter(
    (item) => item.type !== 'separator',
  );
  const saveLocationMenuLabels = saveLocationItems.map((item) => item.label);
  const saveLocationMenuTypes = saveLocationItems.map((item) => item.type);
  const saveLocationMenuChecked = saveLocationItems.map((item) => Boolean(item.checked));
  const findOtherSubmenu = () => {
    const current = Menu.getApplicationMenu()?.items.find((item) => item.label === '设置(S)');
    return current?.submenu?.items.find((item) => item.label === '其他');
  };
  const otherMenuLabels = (findOtherSubmenu()?.submenu?.items || []).map((item) => item.label);
  const findScrollbarSubmenu = () => {
    return findOtherSubmenu()?.submenu?.items.find((item) => item.label === '滚动条');
  };
  const scrollbarMenu = findScrollbarSubmenu();
  const scrollbarMenuLabels = (scrollbarMenu?.submenu?.items || []).map((item) => item.label);
  const scrollbarMenuTypes = (scrollbarMenu?.submenu?.items || []).map((item) => item.type);
  const scrollbarMenuCheckedInitial = (scrollbarMenu?.submenu?.items || []).map((item) => Boolean(item.checked));
  const readScrollbarState = () =>
    win.webContents.executeJavaScript(
      `(() => ({ visibleClass: document.documentElement.classList.contains('is-scrollbar-visible'), saved: localStorage.getItem('oradraw.scrollbar') }))()`,
    );
  const initialScrollbarState = await readScrollbarState();
  const clickScrollbarItem = (index) => findScrollbarSubmenu()?.submenu?.items[index]?.click();
  const waitForScrollbar = () => new Promise((resolve) => setTimeout(resolve, 360));
  clickScrollbarItem(0);
  await waitForScrollbar();
  const scrollbarHiddenState = await readScrollbarState();
  const scrollbarHiddenChecked = (findScrollbarSubmenu()?.submenu?.items || []).map((item) => Boolean(item.checked));
  clickScrollbarItem(1);
  await waitForScrollbar();
  const scrollbarVisibleState = await readScrollbarState();
  const scrollbarVisibleChecked = (findScrollbarSubmenu()?.submenu?.items || []).map((item) => Boolean(item.checked));
  clickScrollbarItem(0);
  await waitForScrollbar();
  const scrollbarRestoreState = await readScrollbarState();
  const scrollbarRestoreChecked = (findScrollbarSubmenu()?.submenu?.items || []).map((item) => Boolean(item.checked));
  // 设置 → 跑马灯底色：默认深色，可切换白色底色并持久化
  const findMarqueeSubmenu = () => {
    return findOtherSubmenu()?.submenu?.items.find((item) => item.label === '跑马灯底色');
  };
  const marqueeMenu = findMarqueeSubmenu();
  const marqueeMenuLabels = (marqueeMenu?.submenu?.items || []).map((item) => item.label);
  const marqueeMenuTypes = (marqueeMenu?.submenu?.items || []).map((item) => item.type);
  const marqueeMenuCheckedInitial = (marqueeMenu?.submenu?.items || []).map((item) => Boolean(item.checked));
  const readMarqueeState = () =>
    win.webContents.executeJavaScript(
      `(() => ({ lightClass: document.documentElement.classList.contains('is-marquee-light'), saved: localStorage.getItem('oradraw.marquee') }))()`,
    );
  const initialMarqueeState = await readMarqueeState();
  const clickMarqueeItem = (index) => findMarqueeSubmenu()?.submenu?.items[index]?.click();
  clickMarqueeItem(1);
  await waitForScrollbar();
  const marqueeLightState = await readMarqueeState();
  const marqueeLightChecked = (findMarqueeSubmenu()?.submenu?.items || []).map((item) => Boolean(item.checked));
  clickMarqueeItem(0);
  await waitForScrollbar();
  const marqueeDarkState = await readMarqueeState();
  const marqueeDarkChecked = (findMarqueeSubmenu()?.submenu?.items || []).map((item) => Boolean(item.checked));
  const navMenu = appMenu?.items.find((item) => item.label === '导航(N)');
  const navEntries = (navMenu?.submenu?.items || []).filter((item) => item.type !== 'separator');
  const navGroupCount = Math.max(0, navEntries.length - 1);
  const navToolCount = navEntries.slice(1).reduce((sum, item) => sum + (item.submenu?.items.length || 0), 0);
  sendMenuAction('open:compress');
  await new Promise((resolve) => setTimeout(resolve, 900));
  const toolInfo = await win.webContents.executeJavaScript(`(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const toolTitle = document.querySelector('h1')?.textContent?.trim() || '';
    const live = Boolean(document.querySelector('.tool-live-toggle'));
    const server = Boolean(document.querySelector('.tool-page'));
    const topbar = document.querySelector('.topbar-title .mono')?.textContent?.trim() || '';
    const localBadge = document.querySelector('.tool-badges .tag:not(.tag-ghost)')?.textContent?.trim() || '';
    const kicker = document.querySelector('.tool-kicker')?.textContent?.trim() || '';
    const stackShown = Boolean(document.querySelector('.tool-stack'));
    const ghostTag = document.querySelector('.tool-badges .tag-ghost');
    const ghostHidden = !ghostTag || getComputedStyle(ghostTag).display === 'none';
    const toolWebCopy = /浏览器|PWA/.test(document.body.innerText);
    const noteText = document.querySelector('.note, .panel-note, .info-note')?.textContent?.trim() || '';
    const homeBtn = document.querySelector('.tool-home-btn');
    const homeBtnLabel = homeBtn?.getAttribute('aria-label') || '';
    return { toolTitle, live, server, topbar, localBadge, kicker, stackShown, ghostHidden, toolWebCopy, noteText, homeBtn: Boolean(homeBtn), homeBtnLabel };
  })()`);
  await capture('desktop-compress.png');
  await win.webContents.executeJavaScript(`document.querySelector('.tool-home-btn')?.click()`);
  await new Promise((resolve) => setTimeout(resolve, 550));
  const backHomeHash = await win.webContents.executeJavaScript(`location.hash`);
  Object.assign(info, toolInfo, {
    themeAfterMenu,
    themeNeumorphism,
    themeRestored,
    themeFinal,
    themeMenuLabels,
    helpMenuLabels,
    settingsMenuLabels,
    saveLocationMenuLabels,
    saveLocationMenuTypes,
    saveLocationMenuChecked,
    otherMenuLabels,
    scrollbarMenuLabels,
    scrollbarMenuTypes,
    scrollbarMenuCheckedInitial,
    scrollbarInitial: initialScrollbarState,
    scrollbarHiddenState,
    scrollbarHiddenChecked,
    scrollbarVisibleState,
    scrollbarVisibleChecked,
    scrollbarRestoreState,
    scrollbarRestoreChecked,
    marqueeMenuLabels,
    marqueeMenuTypes,
    marqueeMenuCheckedInitial,
    marqueeInitial: initialMarqueeState,
    marqueeLightState,
    marqueeLightChecked,
    marqueeDarkState,
    marqueeDarkChecked,
    aboutInfo,
    backHomeHash,
    menuLabels,
    navGroupCount,
    navToolCount,
    noticeNavigation,
  });
  let savedContent = null;
  if (info.saved && info.saved.path) {
    savedContent = await fsp.readFile(info.saved.path, 'utf8').catch(() => null);
  }
  const noticeOk = expectUpdate
    ? info.noticeKind === 'update' && info.noticeText.includes('0.30.0') && info.noticeAction === '查看更新'
    : info.noticeKind === 'fallback' &&
      info.noticeText === 'Oradraw 基于开源项目构建，感谢所有作者与贡献者；完整列表与许可证见「开源许可」页面。' &&
      info.noticeAction === '查看开源许可' &&
      info.noticeNavigation === '#/license';
  const modelsOk =
    info.modelsTitle === '本地模型管理' && info.modelRows === 6 && /^[3-6]\/6 就绪$/.test(info.modelsReady);
  const themeOk =
    info.themeAfterMenu === 'dark' &&
    info.themeNeumorphism &&
    info.themeNeumorphism.theme === 'neumorphism' &&
    info.themeNeumorphism.primary === '#3563e9' &&
    info.themeNeumorphism.purple === '#3563e9' &&
    info.themeNeumorphism.muted === '#65748b' &&
    info.themeNeumorphism.radius === '16px' &&
    info.themeNeumorphism.cardBg === 'rgb(237, 242, 248)' &&
    info.themeNeumorphism.cardShadow.includes('rgba(163, 177, 198') &&
    info.themeNeumorphism.cardShadow.includes('inset') === false &&
    info.themeNeumorphism.cardShadow !== 'none' &&
    info.themeNeumorphism.bodyBg === 'none' &&
    info.themeNeumorphism.bodyBgColor === 'rgb(232, 238, 246)' &&
    !info.themeNeumorphism.ambient &&
    info.themeNeumorphism.saved === 'neumorphism' &&
    info.themeRestored === 'glass' &&
    info.themeFinal === 'glass' &&
    ['浅色', '深色', '液态', '拟态'].every((label) => info.themeMenuLabels.includes(label)) &&
    info.themeMenuLabels.length === 4;
  const aboutOk =
    info.aboutInfo &&
    info.aboutInfo.hash === '#/about' &&
    info.aboutInfo.title === '关于' &&
    !info.aboutInfo.descShown &&
    !info.aboutInfo.statsShown &&
    !info.aboutInfo.introShown &&
    info.aboutInfo.featureCount === 0 &&
    info.aboutInfo.stackCount === 4 &&
    info.aboutInfo.updatePanel &&
    info.aboutInfo.hasInput &&
    info.aboutInfo.checkLabel === '检测更新' &&
    info.aboutInfo.desktopFoot.includes('ORADRAW · v0.29.3 · 本机离线处理') &&
    info.aboutInfo.desktopFoot.includes('开源许可') &&
    info.aboutInfo.desktopFoot.includes('jSquash · pica · Cropper.js') &&
    (expectUpdate ||
      (info.aboutInfo.emptyError.includes('请填写 GitHub 仓库链接') &&
        info.aboutInfo.invalidError.includes('链接格式不正确') &&
        info.aboutInfo.savedSource === 'ftp://example.com/update.json'));
  const ok =
    info.tiles === 15 &&
    info.bridge &&
    info.desktopClass &&
    info.kickerHidden &&
    info.benchEnHidden &&
    info.metaIndexHidden &&
    info.tileIndexHidden &&
    info.topbarHidden &&
    info.benchHeadHidden &&
    info.sidebarHidden &&
    !info.homeOssShown &&
    !info.marqueeTrack &&
    !info.footerShown &&
    noticeOk &&
    modelsOk &&
    aboutOk &&
    info.helpMenuLabels &&
    info.helpMenuLabels.length === 2 &&
    info.helpMenuLabels.includes('关于') &&
    info.helpMenuLabels.includes('开源许可') &&
    info.settingsMenuLabels &&
    info.settingsMenuLabels.join(',') === '文件保存位置,其他' &&
    info.otherMenuLabels.join(',') === '滚动条,跑马灯底色' &&
    info.saveLocationMenuLabels.join(',') === '每次询问（默认）,选择文件夹…' &&
    info.saveLocationMenuTypes.join(',') === 'radio,normal' &&
    info.saveLocationMenuChecked.join(',') === 'true,false' &&
    info.scrollbarMenuLabels.join(',') === '隐藏（默认）,显示' &&
    info.scrollbarMenuTypes.join(',') === 'radio,radio' &&
    (info.scrollbarInitial.saved === 'visible'
      ? info.scrollbarMenuCheckedInitial.join(',') === 'false,true' && info.scrollbarInitial.visibleClass
      : info.scrollbarMenuCheckedInitial.join(',') === 'true,false' && !info.scrollbarInitial.visibleClass) &&
    info.scrollbarHiddenState.saved === 'hidden' &&
    !info.scrollbarHiddenState.visibleClass &&
    info.scrollbarHiddenChecked.join(',') === 'true,false' &&
    info.scrollbarVisibleState.saved === 'visible' &&
    info.scrollbarVisibleState.visibleClass &&
    info.scrollbarVisibleChecked.join(',') === 'false,true' &&
    info.scrollbarRestoreState.saved === 'hidden' &&
    !info.scrollbarRestoreState.visibleClass &&
    info.scrollbarRestoreChecked.join(',') === 'true,false' &&
    info.settingsMenuLabels &&
    info.marqueeMenuLabels.join(',') === '深色（默认）,白色底色' &&
    info.marqueeMenuTypes.join(',') === 'radio,radio' &&
    (info.marqueeInitial.saved === 'light'
      ? info.marqueeMenuCheckedInitial.join(',') === 'false,true' && info.marqueeInitial.lightClass
      : info.marqueeMenuCheckedInitial.join(',') === 'true,false' && !info.marqueeInitial.lightClass) &&
    info.marqueeLightState.saved === 'light' &&
    info.marqueeLightState.lightClass &&
    info.marqueeLightChecked.join(',') === 'false,true' &&
    info.marqueeDarkState.saved === 'dark' &&
    !info.marqueeDarkState.lightClass &&
    info.marqueeDarkChecked.join(',') === 'true,false' &&
    !info.homeWebCopy &&
    themeOk &&
    ['文件(F)', '编辑(E)', '导航(N)', '视图(V)', '主题(T)', '语言(L)', '设置(S)', '帮助(H)'].every((label) => info.menuLabels.includes(label)) &&
    info.navGroupCount === 8 &&
    info.navToolCount === 59 &&
    info.saved &&
    info.saved.ok &&
    savedContent === 'oradraw-desktop-smoke' &&
    info.toolTitle === '图片压缩' &&
    info.live &&
    info.server &&
    info.localBadge === '本机离线处理' &&
    info.kicker === '压缩' &&
    info.homeBtn &&
    info.homeBtnLabel === '返回工具台' &&
    info.backHomeHash === '#/' &&
    !info.stackShown &&
    info.ghostHidden &&
    !info.toolWebCopy &&
    (!info.canScroll || (info.scrollingOn && info.scrollingOff));
  const payload = { ...info, savedContent, ok, origin, port: new URL(origin).port };
  if (process.env.ORADRAW_SMOKE_SAVE_DIR) {
    await fsp
      .writeFile(path.join(process.env.ORADRAW_SMOKE_SAVE_DIR, 'smoke-result.json'), JSON.stringify(payload, null, 2))
      .catch(() => undefined);
  }
  console.log(`[desktop-smoke] ${JSON.stringify(payload)}`);
  app.exit(ok ? 0 : 1);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('app.oradraw.desktop');
    loadSettings();
    applyNativeTheme(menuState.theme);
    buildAppMenu();
    registerIpc();
    try {
      const port = await startServer();
      serverOrigin = `http://127.0.0.1:${port}`;
      mainWindow = createWindow(serverOrigin);
      if (isSmoke) {
        await runSmoke(mainWindow, serverOrigin);
      } else {
        mainWindow.loadURL(`${serverOrigin}/#/`);
      }
    } catch (err) {
      dialog.showErrorBox('Oradraw 启动失败', err instanceof Error ? err.message : String(err));
      app.exit(1);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverOrigin) {
      mainWindow = createWindow(serverOrigin);
      mainWindow.loadURL(`${serverOrigin}/#/`);
    }
  });

  app.on('window-all-closed', () => {
    if (server) server.close();
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (server) server.close();
  });
}
