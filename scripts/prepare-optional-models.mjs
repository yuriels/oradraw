// 下载「可选模型包」中的模型到 apps/web/public/models/optional/，并生成 manifest.json。
// 可选模型不随主站发布包分发：打包脚本会把 models/optional 放进单独的 oradraw-models-<版本>.zip。
// 支持 HTTPS_PROXY 走代理；已存在的文件默认跳过。
import { existsSync, mkdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = resolve(root, 'apps/web/public/models/optional');
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || '';
const HF = process.env.HF_ENDPOINT || 'https://huggingface.co';
const PACK_VERSION = '0.29.1';

// 许可：Real-ESRGAN（BSD-3-Clause）、LaMa（Apache-2.0）、DDColor（Apache-2.0），详见 THIRD_PARTY_NOTICES.md
const MODELS = [
  {
    id: 'realesr',
    files: [
      { path: 'realesr/realesr-general-x4v3.onnx', url: `${HF}/Heliosoph/realesrgan-onnx/resolve/main/realesr-general-x4v3.onnx` },
      { path: 'realesr/LICENSE.md', url: `${HF}/Heliosoph/realesrgan-onnx/resolve/main/LICENSE.md` },
    ],
  },
  {
    id: 'lama',
    files: [
      { path: 'lama/lama_fp32.onnx', url: `${HF}/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx` },
      { path: 'lama/README.md', url: `${HF}/Carve/LaMa-ONNX/resolve/main/README.md` },
    ],
  },
  {
    id: 'ddcolor',
    files: [
      { path: 'ddcolor/model.onnx', url: `${HF}/animateoldphotosai/ddcolor-tiny-onnx/resolve/main/model.onnx` },
      { path: 'ddcolor/LICENSE', url: `${HF}/animateoldphotosai/ddcolor-tiny-onnx/resolve/main/ddcolor/LICENSE` },
    ],
  },
];

function download(url, dest) {
  const tmp = `${dest}.download`;
  const args = ['-sSL', '--fail', '--retry', '2', '--max-time', '900', url, '-o', tmp];
  if (proxy) args.unshift('-x', proxy);
  const res = spawnSync('curl', args, { stdio: 'inherit' });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    if (existsSync(tmp)) unlinkSync(tmp);
    throw new Error(`curl exited with ${res.status} for ${url}`);
  }
  renameSync(tmp, dest);
}

for (const model of MODELS) {
  for (const file of model.files) {
    const dest = resolve(modelsDir, file.path);
    if (existsSync(dest) && statSync(dest).size > 0) {
      console.log(`skip   ${file.path}`);
      continue;
    }
    mkdirSync(dirname(dest), { recursive: true });
    console.log(`fetch  ${file.path}`);
    download(file.url, dest);
    console.log(`saved  ${file.path} (${(statSync(dest).size / 1024 / 1024).toFixed(1)} MB)`);
  }
}

const manifest = {
  version: PACK_VERSION,
  models: MODELS.map((model) => ({
    id: model.id,
    files: model.files
      .map((file) => ({ path: file.path, size: statSync(resolve(modelsDir, file.path)).size }))
      .filter((file) => existsSync(resolve(modelsDir, file.path))),
  })),
};
writeFileSync(resolve(modelsDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
const total = manifest.models.reduce((sum, m) => sum + m.files.reduce((s, f) => s + f.size, 0), 0);
console.log(`manifest written: ${manifest.models.length} models, ${(total / 1024 / 1024).toFixed(1)} MB`);
