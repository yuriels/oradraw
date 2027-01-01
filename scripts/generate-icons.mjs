// 站点图标使用 apps/web/public/icons 中的栅格素材；本脚本校验各尺寸图标存在，
// 并由 64px 图标生成内嵌 base64 的 favicon.svg。
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'apps/web/public');
const iconsDir = resolve(publicDir, 'icons');

const required = ['icon-32.png', 'icon-48.png', 'icon-64.png', 'icon-96.png', 'icon-128.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
const missing = required.filter((name) => !existsSync(resolve(iconsDir, name)));
if (missing.length > 0) {
  throw new Error(`缺少图标文件：${missing.join(', ')}`);
}

const b64 = readFileSync(resolve(iconsDir, 'icon-64.png')).toString('base64');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <image width="64" height="64" href="data:image/png;base64,${b64}"/>
</svg>
`;
writeFileSync(resolve(publicDir, 'favicon.svg'), svg, 'utf8');
console.log(`favicon.svg generated (${svg.length} bytes); ${required.length} icons present`);
