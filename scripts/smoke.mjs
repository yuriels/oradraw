// 构建产物冒烟校验：检查必需文件、版本一致性、拆包体积与本地 HTTP 响应。
// 用法：npm run build && npm run smoke
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');
const dist = join(root, 'apps/web/dist');
const assets = join(dist, 'assets');
const failures = [];
const checks = [];

function check(name, condition, detail = '') {
  if (condition) checks.push(name);
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

function mustRead(file, label) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    failures.push(`缺少文件 ${label}`);
    return '';
  }
}

// 1. 基本文件
for (const file of ['index.html', 'sw.js', 'manifest.webmanifest', 'favicon.svg']) {
  check(`存在 ${file}`, existsSync(join(dist, file)));
}

if (!existsSync(dist) || !existsSync(assets)) {
  console.error('dist 目录不存在，请先运行 npm run build');
  process.exit(1);
}

const assetNames = readdirSync(assets);
const needPatterns = [
  ['主入口 index-*.js', /^index-.*\.js$/],
  ['核心引擎 oradraw-core-*.js', /^oradraw-core-.*\.js$/],
  ['React 运行时 react-vendor-*.js', /^react-vendor-.*\.js$/],
  ['滤镜 Worker filter.worker-*.js', /^filter\.worker-.*\.js$/],
  ['编码 Worker codec.worker-*.js', /^codec\.worker-.*\.js$/],
  ['水印边框页 WatermarkFrame-*.js', /^WatermarkFrame-.*\.js$/],
  ['社媒裁剪页 SocialCrop-*.js', /^SocialCrop-.*\.js$/],
  ['字符画页 Ascii-*.js', /^Ascii-.*\.js$/],
  ['重复图检测页 Duplicate-*.js', /^Duplicate-.*\.js$/],
  ['样式 index-*.css', /^index-.*\.css$/],
];
for (const [label, pattern] of needPatterns) {
  check(`chunk ${label}`, assetNames.some((name) => pattern.test(name)));
}

// 2. 体积警告线回归（1600 kB 警告线）
const LIMIT = 1600 * 1024;
const oversized = assetNames
  .filter((name) => /\.(js|mjs|css)$/.test(name))
  .map((name) => ({ name, size: statSync(join(assets, name)).size }))
  .filter((entry) => entry.size > LIMIT);
check('无超过 1600 kB 警告线的 JS/CSS chunk', oversized.length === 0, oversized.map((o) => `${o.name}:${o.size}`).join(', '));

// 3. 版本与模型包清单一致性
const optionalSrc = mustRead(join(root, 'apps/web/src/lib/optional.ts'), 'optional.ts');
const packMatch = optionalSrc.match(/MODEL_PACK_FILE\s*=\s*'oradraw-models-([\d.]+)\.zip'/);
check('optional.ts 声明 MODEL_PACK_FILE', Boolean(packMatch));
const manifestPath = join(dist, 'models/optional/manifest.json');
if (packMatch && existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  check('模型清单版本与 MODEL_PACK_FILE 一致', manifest.version === packMatch[1], `${manifest.version} vs ${packMatch[1]}`);
  for (const model of manifest.models ?? []) {
    for (const file of model.files ?? []) {
      const full = join(dist, 'models/optional', file.path);
      if (!existsSync(full)) {
        failures.push(`模型清单文件缺失 ${file.path}`);
        continue;
      }
      const size = statSync(full).size;
      if (size !== file.size) failures.push(`模型文件大小不一致 ${file.path}: ${size} vs ${file.size}`);
    }
  }
  check('模型清单条目存在且大小一致', !failures.some((f) => f.includes('模型文件')));
} else if (packMatch) {
  check('dist 包含 models/optional/manifest.json', false, '可先运行 npm run prepare:optional');
}

const sw = mustRead(join(dist, 'sw.js'), 'sw.js');
check('sw.js 声明缓存版本', /oradraw-shell-v\d+/.test(sw));

// 4. index.html 引用的本地资源全部存在
const html = mustRead(join(dist, 'index.html'), 'index.html');
const refs = [...html.matchAll(/(?:src|href)="(\/[^"#?]+\.(?:js|css))"/g)].map((m) => m[1]);
check('index.html 引用资源非空', refs.length > 0);
for (const ref of refs) {
  check(`index.html 资源 ${ref}`, existsSync(join(dist, ref.replace(/^\//, ''))));
}

// 5. 本地 HTTP 冒烟：入口、SW、入口 JS、Worker
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

if (failures.length === 0) {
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
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const targets = [
      '/',
      '/sw.js',
      '/manifest.webmanifest',
      ...refs.filter((ref) => /\.(js|css)$/.test(ref)),
      ...assetNames.filter((name) => /^(filter|codec)\.worker-.*\.js$/.test(name)).map((name) => `/assets/${name}`),
    ];
    for (const target of targets) {
      const res = await fetch(base + target);
      const body = await res.arrayBuffer();
      check(`HTTP 200 ${target}`, res.status === 200, `status ${res.status}`);
      check(`Content-Type ${target}`, (res.headers.get('content-type') || '').includes(target.endsWith('.webmanifest') ? 'manifest+json' : target.endsWith('.css') ? 'text/css' : target.endsWith('/') ? 'text/html' : 'javascript'));
      check(`响应体非空 ${target}`, body.byteLength > 0);
    }
  } finally {
    server.close();
  }
}

if (failures.length > 0) {
  console.error(`Smoke 失败 ${failures.length} 项：`);
  for (const item of failures) console.error(`  - ${item}`);
  process.exit(1);
}
console.log(`Smoke 通过：${checks.length} 项检查（${assetNames.length} 个资源文件）`);
