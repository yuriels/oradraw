// 把 tesseract.js 的 Worker、WASM 内核与精简语言模型复制到站点静态目录，实现 OCR 完全自托管。
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modules = resolve(root, 'node_modules');
const pub = resolve(root, 'apps/web/public');

const items = [
  ['tesseract.js/dist/worker.min.js', 'tesseract/worker.min.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract/tesseract-core-simd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'tessdata/eng.traineddata.gz'],
  ['@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz', 'tessdata/chi_sim.traineddata.gz'],
];

for (const [from, to] of items) {
  const src = resolve(modules, from);
  const dest = resolve(pub, to);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  console.log(`copied ${to} (${Math.round(statSync(dest).size / 1024)} KB)`);
}
