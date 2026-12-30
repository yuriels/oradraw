// 下载本地 AI 模型（Hugging Face transformers.js 兼容 ONNX）到 apps/web/public/models/<repo>/，用于自托管推理。
// 可选环境变量 HTTPS_PROXY=http://127.0.0.1:7897 走代理下载；已存在的文件默认跳过。
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = resolve(root, 'apps/web/public/models');
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || '';
const endpoint = process.env.HF_ENDPOINT || 'https://huggingface.co';

// 许可：Xenova/modnet、onnx-community/ormbg-ONNX、Xenova/swin2SR-lightweight-x2-64 均为 Apache-2.0（MODNet、ORMbg、Swin2SR），详见 THIRD_PARTY_NOTICES.md
const MODELS = [
  {
    repo: 'Xenova/modnet',
    files: ['config.json', 'preprocessor_config.json', 'onnx/model_quantized.onnx'],
  },
  {
    repo: 'onnx-community/ormbg-ONNX',
    files: ['config.json', 'preprocessor_config.json', 'onnx/model_quantized.onnx'],
  },
  {
    repo: 'Xenova/swin2SR-lightweight-x2-64',
    files: ['config.json', 'preprocessor_config.json', 'onnx/model_quantized.onnx'],
  },
];

function download(url, dest) {
  const tmp = `${dest}.download`;
  const args = ['-sSL', '--fail', '--retry', '2', '--max-time', '600', url, '-o', tmp];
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
    const dest = resolve(modelsDir, model.repo, file);
    if (existsSync(dest) && statSync(dest).size > 0) {
      console.log(`skip   ${model.repo}/${file}`);
      continue;
    }
    mkdirSync(dirname(dest), { recursive: true });
    const url = `${endpoint}/${model.repo}/resolve/main/${file}`;
    console.log(`fetch  ${model.repo}/${file}`);
    download(url, dest);
    console.log(`saved  ${model.repo}/${file} (${(statSync(dest).size / 1024 / 1024).toFixed(1)} MB)`);
  }
}
void createWriteStream;
