// 把 onnxruntime-web 的 WASM 运行时（asyncify 版，transformers.js v4 默认使用）复制到站点静态目录，实现本地 AI 推理自托管。
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modules = resolve(root, 'node_modules');
const pub = resolve(root, 'apps/web/public');

const items = [
  ['onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs', 'ort/ort-wasm-simd-threaded.asyncify.mjs'],
  ['onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm', 'ort/ort-wasm-simd-threaded.asyncify.wasm'],
];

for (const [from, to] of items) {
  const src = resolve(modules, from);
  const dest = resolve(pub, to);
  if (!existsSync(src)) {
    console.error(`missing ${from} — run npm install first`);
    process.exitCode = 1;
    continue;
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  console.log(`copied ${to} (${(statSync(dest).size / 1024 / 1024).toFixed(1)} MB)`);
}
