// 浏览器端到端冒烟：通过系统 Chrome / Edge 的 headless CDP 驱动构建产物。
// 覆盖：批处理排序/手动移动/命名模板/格式统一、参数记忆与清除、Worker 滤镜、实时预览与交互工具保护、中途取消、移动端无溢出。
// 用法：npm run build && npm run e2e（找不到可用浏览器时自动跳过并退出 0）
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');
const dist = join(root, 'apps/web/dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((file) => existsSync(file)) || null;
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Set();
    this.ready = new Promise((resolveReady, rejectReady) => {
      this.ws.addEventListener('open', () => resolveReady());
      this.ws.addEventListener('error', () => rejectReady(new Error('CDP WebSocket 连接失败')));
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message || 'CDP error'));
        else pending.resolve(message.result);
        return;
      }
      for (const listener of this.listeners) listener(message);
    });
  }

  async send(method, params = {}, sessionId) {
    await this.ready;
    const id = ++this.seq;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolveSend, rejectSend) => {
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(listener) {
    this.listeners.add(listener);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchBrowser(exe) {
  const userDir = mkdtempSync(join(tmpdir(), 'oradraw-e2e-'));
  const child = spawn(
    exe,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--mute-audio',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const wsUrl = await new Promise((resolveUrl, rejectUrl) => {
    let buffer = '';
    const timer = setTimeout(() => rejectUrl(new Error(`浏览器启动超时: ${buffer.slice(-300)}`)), 20000);
    child.stderr.on('data', (chunk) => {
      buffer += chunk.toString();
      const match = buffer.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolveUrl(match[1]);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      rejectUrl(new Error(`浏览器提前退出 code=${code}: ${buffer.slice(-300)}`));
    });
  });
  return { child, userDir, wsUrl };
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist 不存在，请先运行 npm run build');
  process.exit(1);
}

const exe = findBrowser();
if (!exe) {
  console.log('E2E 跳过：未找到 Chrome / Edge（可设置 CHROME_PATH 指定浏览器路径）');
  process.exit(0);
}

const passed = [];
const failures = [];
function assert(condition, message, detail = '') {
  if (condition) passed.push(message);
  else failures.push(`${message}${detail ? ` — ${detail}` : ''}`);
}

const server = createServer((req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = join(dist, rel);
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let browser = null;
let cdp = null;
let child = null;

try {
  browser = await launchBrowser(exe);
  child = browser.child;
  cdp = new CDP(browser.wsUrl);
  await cdp.ready;
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

  const pageErrors = [];
  cdp.on((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Runtime.exceptionThrown') {
      const text = message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text || 'exception';
      pageErrors.push(text);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      pageErrors.push(message.params.args?.map((a) => a.value ?? a.description ?? '').join(' ') || 'console.error');
    }
  });

  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);

  async function evaluate(expression) {
    const result = await cdp.send(
      'Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true },
      sessionId,
    );
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'evaluate failed');
    }
    return result.result.value;
  }

  async function waitFor(expression, label, timeout = 20000) {
    const started = Date.now();
    for (;;) {
      try {
        if (await evaluate(`Boolean(${expression})`)) return;
      } catch {
        // 页面重建上下文时重试
      }
      if (Date.now() - started > timeout) throw new Error(`等待超时: ${label}`);
      await sleep(150);
    }
  }

  async function gotoHash(hash, title, reload = false) {
    if (reload) await evaluate(`location.hash = ${JSON.stringify(hash)}; location.reload(); true`);
    else await evaluate(`location.hash = ${JSON.stringify(hash)}; true`);
    await waitFor(`document.querySelector('h1') && document.querySelector('h1').textContent === ${JSON.stringify(title)}`, title);
    await sleep(350);
  }

  async function addFiles(files) {
    const items = files.map((file) => `dt.items.add(await make(${file.w}, ${file.h}, ${JSON.stringify(file.name)}));`).join('\n');
    return evaluate(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const make = async (w, h, name) => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2563eb'); g.addColorStop(1, '#f97316');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.45, Math.min(w, h) * 0.25, 0, Math.PI * 2); ctx.fill();
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
        return new File([blob], name, { type: 'image/png' });
      };
      const input = document.querySelector('input[type=file]');
      const dt = new DataTransfer();
      ${items}
      Object.defineProperty(input, 'files', { value: dt.files, configurable: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(450);
      return [...document.querySelectorAll('.queue-name')].map((e) => e.textContent.trim());
    })()`);
  }

  async function clickButton(text, scope = 'document') {
    return evaluate(`(() => {
      const root = ${scope};
      const btn = [...root.querySelectorAll('button')].find((b) => b.textContent.replace(/\\s+/g, ' ').trim().includes(${JSON.stringify(text)}));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
  }

  async function waitDone() {
    await waitFor(`document.querySelector('.stage-info') && !document.querySelector('.stage-busy')`, '处理完成', 30000);
    await sleep(250);
  }

  // ---------- 1. 批处理：排序 / 手动移动 / 命名模板 / 统一格式 ----------
  await cdp.send('Page.navigate', { url: `${base}/#/pixelate` }, sessionId);
  await waitFor(`document.querySelector('h1') && document.querySelector('h1').textContent === '像素画'`, '像素画');
  await sleep(400);
  const initial = await addFiles([
    { w: 320, h: 240, name: 'photo-b.png' },
    { w: 200, h: 100, name: 'photo-a.png' },
  ]);
  assert(initial.join(',') === 'photo-b.png,photo-a.png', '队列初始顺序正确', initial.join(','));

  await clickButton('批处理设置');
  await waitFor(`document.querySelector('.queue-batch-panel')`, '批处理面板');
  await clickButton('名称 A→Z', `document.querySelector('.queue-batch-panel')`);
  await sleep(250);
  let names = await evaluate(`[...document.querySelectorAll('.queue-name')].map((e) => e.textContent.trim())`);
  assert(names.join(',') === 'photo-a.png,photo-b.png', '按名称排序队列', names.join(','));

  await evaluate(`document.querySelector('.queue-item .queue-move[title="下移"]').click(); true`);
  await sleep(200);
  names = await evaluate(`[...document.querySelectorAll('.queue-name')].map((e) => e.textContent.trim())`);
  assert(names.join(',') === 'photo-b.png,photo-a.png', '队列单条下移', names.join(','));
  await evaluate(`document.querySelectorAll('.queue-item')[1].querySelector('.queue-move[title="上移"]').click(); true`);
  await sleep(200);
  names = await evaluate(`[...document.querySelectorAll('.queue-name')].map((e) => e.textContent.trim())`);
  assert(names.join(',') === 'photo-a.png,photo-b.png', '队列单条上移', names.join(','));

  await clickButton('原名_序号', `document.querySelector('.queue-batch-panel')`);
  await clickButton('JPEG', `document.querySelector('.queue-batch-panel')`);
  await sleep(250);
  const summary = await evaluate(`document.querySelector('.queue-batch-summary')?.textContent.trim()`);
  assert(summary.includes('{name}_{index}') && summary.includes('JPEG'), '批处理摘要显示模板与格式', summary || '');

  await clickButton('处理全部');
  await waitDone();
  await evaluate(`document.querySelectorAll('.queue-main')[0].click(); true`);
  await sleep(350);
  const info1 = await evaluate(`document.querySelector('.stage-info').textContent.replace(/\\s+/g, ' ').trim()`);
  assert(info1.includes('photo-a_01.jpg') && info1.includes('JPEG'), '首图套用命名模板与 JPEG', info1.slice(0, 140));

  await evaluate(`document.querySelectorAll('.queue-main')[1].click(); true`);
  await sleep(350);
  const info2 = await evaluate(`document.querySelector('.stage-info')?.textContent.replace(/\\s+/g, ' ').trim() || ''`);
  assert(info2.includes('photo-b_02.jpg') && info2.includes('JPEG'), '次图序号与格式正确', info2.slice(0, 140));

  // ---------- 2. 参数记忆与清除本页记忆 ----------
  await evaluate(`(() => { const chip = [...document.querySelectorAll('.chip')].find((c) => c.textContent.includes('PICO-8')); chip?.click(); return Boolean(chip); })()`);
  await sleep(300);
  await gotoHash('#/pixelate', '像素画', true);
  const restoredChip = await evaluate(`[...document.querySelectorAll('.chip.is-active')].map((c) => c.textContent.trim())`);
  const summaryAfterReload = await evaluate(`document.querySelector('.queue-batch-summary')?.textContent.trim() || ''`);
  assert(restoredChip.some((text) => text.includes('PICO-8')), '刷新后恢复像素画预设记忆', restoredChip.join(','));
  assert(summaryAfterReload.includes('JPEG'), '刷新后保留批处理设置', summaryAfterReload);
  const clearClicked = await clickButton('清除本页记忆');
  await sleep(250);
  const remaining = await evaluate(`Object.keys(localStorage).filter((k) => k.startsWith('oradraw.memory.pixel.')).length`);
  const clearedText = await evaluate(`document.querySelector('.tool-memory-clear')?.textContent.trim() || ''`);
  assert(clearClicked && remaining === 0, '清除本页记忆删除存储键', `remaining=${remaining}`);
  assert(clearedText.includes('已清除'), '清除按钮反馈已清除', clearedText);

  // 清空批处理设置并刷新，回到默认命名 / 格式
  await evaluate(`localStorage.removeItem('oradraw.batch'); location.hash = '#/pixelate'; location.reload(); true`);
  await waitFor(`document.querySelector('h1') && document.querySelector('h1').textContent === '像素画'`, '像素画重载');
  await sleep(350);

  // ---------- 3. Worker 滤镜 ----------
  await gotoHash('#/art', '艺术画');
  await addFiles([{ w: 240, h: 180, name: 'e2e-art.png' }]);
  await clickButton('处理全部');
  await waitDone();
  const artInfo = await evaluate(`document.querySelector('.stage-info').textContent.replace(/\\s+/g, ' ').trim()`);
  const workerLoaded = await evaluate(`performance.getEntriesByType('resource').some((e) => e.name.includes('filter.worker'))`);
  assert(artInfo.includes('e2e-art_art.png') && artInfo.includes('PNG'), 'Worker 艺术画输出默认命名与格式', artInfo.slice(0, 140));
  assert(workerLoaded, 'filter.worker 已加载');

  // ---------- 4. 中途取消 ----------
  await evaluate(`document.querySelector('.queue-clear')?.click(); true`);
  await sleep(250);
  const bigAdded = await addFiles([{ w: 1800, h: 1350, name: 'e2e-big.png' }]);
  assert(bigAdded.length === 1, '大图加入队列');
  await clickButton('处理全部');
  await sleep(60);
  const busyDuring = await evaluate(`Boolean(document.querySelector('.queue-foot .spinner'))`);
  const cancelClicked = await clickButton('取消', `document.querySelector('.queue-foot')`);
  let backToIdle = false;
  for (let i = 0; i < 60; i += 1) {
    await sleep(100);
    backToIdle = await evaluate(`!document.querySelector('.queue-foot .spinner') && document.querySelector('.queue-item')?.className.includes('status-idle')`);
    if (backToIdle) break;
  }
  assert(busyDuring && cancelClicked, '处理中可点击取消', `busy=${busyDuring} cancel=${cancelClicked}`);
  assert(backToIdle, '取消后当前单图任务中止并回到待处理');
  const hasInfoAfterCancel = await evaluate(`Boolean(document.querySelector('.stage-info'))`);
  assert(!hasInfoAfterCancel, '取消后不写入结果');

  // ---------- 5. 实时预览：自动预览当前图片、调参刷新与开关 ----------
  await evaluate(`document.querySelector('.queue-clear')?.click(); true`);
  await sleep(250);
  await gotoHash('#/vignette', '暗角与颗粒');
  await addFiles([{ w: 240, h: 180, name: 'e2e-live.png' }]);
  await waitDone();
  const liveInfo = await evaluate(`document.querySelector('.stage-info').textContent.replace(/\\s+/g, ' ').trim()`);
  assert(liveInfo.includes('e2e-live_vignette.png'), '未点击处理即自动实时预览', liveInfo.slice(0, 140));
  const liveToggleOn = await evaluate(`document.querySelector('.tool-live-toggle')?.getAttribute('aria-pressed')`);
  assert(liveToggleOn === 'true', '实时预览开关默认开启', String(liveToggleOn));

  // 调整滑块：结果先被清空，随后由实时预览自动补回
  const setRange = (value) => evaluate(`(() => {
    const input = document.querySelector('.tool-col-params input[type=range]');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(String(value))});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await setRange(70);
  await waitFor(`!document.querySelector('.stage-info')`, '调参后清空旧结果', 5000);
  await waitFor(`document.querySelector('.stage-info') && !document.querySelector('.stage-busy')`, '实时预览重新生成', 15000);
  assert(true, '调整参数后自动刷新实时预览');

  // 关闭实时预览：调参只清空结果，不自动处理；重新开启后自动补回
  await evaluate(`document.querySelector('.tool-live-toggle').click(); true`);
  await sleep(200);
  const liveToggleOff = await evaluate(`({ pressed: document.querySelector('.tool-live-toggle')?.getAttribute('aria-pressed'), stored: localStorage.getItem('oradraw.livePreview') })`);
  assert(liveToggleOff.pressed === 'false' && liveToggleOff.stored === '0', '实时预览可关闭并记忆', JSON.stringify(liveToggleOff));
  await setRange(55);
  await waitFor(`!document.querySelector('.stage-info')`, '关闭后调参清空结果', 5000);
  await sleep(900);
  const stayedEmpty = await evaluate(`!document.querySelector('.stage-info') && !document.querySelector('.stage-busy')`);
  assert(stayedEmpty, '关闭实时预览后调参不自动处理');
  await evaluate(`document.querySelector('.tool-live-toggle').click(); true`);
  await waitFor(`document.querySelector('.stage-info') && !document.querySelector('.stage-busy')`, '重新开启实时预览', 15000);
  assert(true, '重新开启实时预览后自动补回结果');

  // ---------- 6. 画布交互工具：禁用自动实时预览，编辑层保持可用 ----------
  await evaluate(`document.querySelector('.queue-clear')?.click(); true`);
  await sleep(250);
  await gotoHash('#/heal', '点修祛痘');
  const healToggle = await evaluate(`(() => {
    const btn = document.querySelector('.tool-live-toggle');
    return { disabled: Boolean(btn?.disabled), unavailable: Boolean(btn?.classList.contains('is-unavailable')), pressed: btn?.getAttribute('aria-pressed'), text: btn?.textContent.replace(/\\s+/g, ' ').trim() || '' };
  })()`);
  assert(healToggle.disabled && healToggle.unavailable && healToggle.pressed === null, '交互工具实时预览开关标记为不可用', JSON.stringify(healToggle));
  await addFiles([{ w: 240, h: 180, name: 'e2e-heal.png' }]);
  await sleep(900);
  const healState = await evaluate(`({ overlay: Boolean(document.querySelector('.heal-overlay')), info: Boolean(document.querySelector('.stage-info')), idle: Boolean(document.querySelector('.queue-item.status-idle')) })`);
  assert(healState.overlay && !healState.info && healState.idle, '交互工具添加图片后不自动处理，编辑层保持可用', JSON.stringify(healState));

  // ---------- 7. 移动端 375px 无横向溢出 ----------
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true }, sessionId);
  await gotoHash('#/watermark-frame', '水印边框');
  const mobile = await evaluate(`({ overflow: document.documentElement.scrollWidth > window.innerWidth + 1, sw: document.documentElement.scrollWidth, iw: window.innerWidth, clearBtn: Boolean(document.querySelector('.tool-memory-clear')), liveBtn: Boolean(document.querySelector('.tool-live-toggle')) })`);
  assert(!mobile.overflow, '移动端水印边框页无横向溢出', JSON.stringify(mobile));
  assert(mobile.clearBtn, '工具页显示清除本页记忆按钮');
  assert(mobile.liveBtn, '工具页显示实时预览开关');
  await gotoHash('#/heal', '点修祛痘');
  const mobileHeal = await evaluate(`({ overflow: document.documentElement.scrollWidth > window.innerWidth + 1, disabled: Boolean(document.querySelector('.tool-live-toggle')?.disabled) })`);
  assert(!mobileHeal.overflow && mobileHeal.disabled, '移动端交互工具页无溢出且开关禁用', JSON.stringify(mobileHeal));
  await cdp.send('Emulation.clearDeviceMetricsOverride', {}, sessionId);

  // ---------- 8. 关于页 / 开源许可路由 / 拟态主题 ----------
  await gotoHash('#/about', '关于');
  const aboutPage = await evaluate(`({
    hash: location.hash,
    title: document.querySelector('h1')?.textContent?.trim() || '',
    descShown: Boolean(document.querySelector('.about-desc')),
    statCount: document.querySelectorAll('.about-summary > div').length,
    introShown: Boolean(document.querySelector('.about-intro-card')),
    updatePanel: Boolean(document.querySelector('.about-update-section')),
    updatePlatform: document.querySelector('.about-update-platform')?.textContent?.trim() || '',
    updateSource: document.querySelector('#update-source')?.value || '',
    updateCheck: Boolean(document.querySelector('.about-update-check')),
    desktopFoot: Boolean(document.querySelector('.about-desktop-foot')),
    features: document.querySelectorAll('.about-feature').length,
    stack: document.querySelectorAll('.about-stack-item').length,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    footerAbout: Boolean(document.querySelector('.app-footer-link[href="#/about"]')),
    footerLicense: Boolean(document.querySelector('.app-footer-link[href="#/license"]')),
  })`);
  assert(
    aboutPage.hash === '#/about' && aboutPage.title === '关于' && aboutPage.descShown && aboutPage.statCount === 4 && aboutPage.introShown && aboutPage.features === 4 && aboutPage.stack === 4 && aboutPage.footerAbout && aboutPage.footerLicense,
    '关于页展示项目介绍与导航入口',
    JSON.stringify(aboutPage),
  );
  assert(
    aboutPage.updatePanel &&
      aboutPage.updateCheck &&
      aboutPage.updatePlatform === 'Web / PWA' &&
      aboutPage.updateSource === 'https://github.com/yuriels/oradraw' &&
      !aboutPage.desktopFoot &&
      !aboutPage.overflow,
    '网页版关于页提供更新检测且不显示桌面端页脚信息、无横向溢出',
    JSON.stringify(aboutPage),
  );
  await gotoHash('#/license', '开源许可');
  const licensePage = await evaluate(`({ hash: location.hash, title: document.querySelector('h1')?.textContent?.trim() || '', items: document.querySelectorAll('.about-item').length })`);
  assert(licensePage.hash === '#/license' && licensePage.title === '开源许可' && licensePage.items > 20, '开源许可页位于 #/license', JSON.stringify(licensePage));
  const themeSwitch = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const root = document.documentElement;
    const openMenu = async () => { document.querySelector('.theme-menu-wrap .icon-btn')?.click(); await sleep(100); };
    const click = async (name) => { const el = [...document.querySelectorAll('.theme-item')].find((e) => e.textContent.includes(name)); el?.click(); await sleep(160); };
    await openMenu();
    const labels = [...document.querySelectorAll('.theme-item')].map((el) => el.textContent.trim());
    await click('拟态');
    const cs1 = getComputedStyle(root);
    const neu = {
      theme: root.dataset.theme,
      primary: cs1.getPropertyValue('--primary').trim(),
      purple: cs1.getPropertyValue('--purple').trim(),
      muted: cs1.getPropertyValue('--muted').trim(),
      label: document.querySelector('.theme-menu-wrap .icon-btn')?.getAttribute('aria-label') || '',
      saved: localStorage.getItem('oradraw.theme'),
    };
    await openMenu();
    await click('液态');
    return { labels, neu, restored: root.dataset.theme, savedRestored: localStorage.getItem('oradraw.theme') };
  })()`);
  assert(
    themeSwitch.labels.join(',') === '浅色,深色,液态,拟态' &&
      themeSwitch.neu.theme === 'neumorphism' &&
      themeSwitch.neu.primary === '#2b4470' &&
      themeSwitch.neu.purple === '#5146c4' &&
      themeSwitch.neu.muted === '#65748b' &&
      themeSwitch.neu.label.includes('拟态') &&
      themeSwitch.neu.saved === 'neumorphism' &&
      themeSwitch.restored === 'glass' &&
      themeSwitch.savedRestored === 'glass',
    '主题菜单提供液态与拟态主题并持久化切换',
    JSON.stringify(themeSwitch),
  );

  assert(pageErrors.length === 0, '全程无页面异常 / console.error', pageErrors.slice(0, 3).join(' | '));
} catch (err) {
  failures.push(`执行异常：${err instanceof Error ? err.message : String(err)}`);
} finally {
  try {
    await cdp?.send('Browser.close');
  } catch {
    // ignore
  }
  cdp?.close();
  if (child && !child.killed) {
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
  if (browser?.userDir) {
    try {
      rmSync(browser.userDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
  server.close();
}

if (failures.length > 0) {
  console.error(`E2E 失败 ${failures.length} 项：`);
  for (const item of failures) console.error(`  - ${item}`);
  process.exit(1);
}
console.log(`E2E 通过：${passed.length} 项检查（${exe.split(/[\\/]/).pop()} headless）`);
