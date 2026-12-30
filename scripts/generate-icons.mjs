// 使用纯 Node（zlib）绘制 Oradraw 的 PWA PNG 图标，无第三方依赖。
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'apps/web/public/icons');
mkdirSync(outDir, { recursive: true });

const INK = [0x14, 0x21, 0x3d];
const PAPER = [0xee, 0xf0, 0xf3];
const YELLOW = [0xf0, 0xde, 0x45];
const CYAN = [0x0e, 0x8c, 0x9b];

function blend(dst, i, color, alpha = 1) {
  for (let k = 0; k < 3; k += 1) dst[i + k] = Math.round(dst[i + k] * (1 - alpha) + color[k] * alpha);
  dst[i + 3] = 255;
}

function makeCanvas(size) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = INK[0];
    data[i + 1] = INK[1];
    data[i + 2] = INK[2];
    data[i + 3] = 255;
  }
  return data;
}

function fillRect(data, size, x, y, w, h, color, alpha = 1) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(size, Math.round(x + w));
  const y1 = Math.min(size, Math.round(y + h));
  for (let py = y0; py < y1; py += 1) {
    for (let px = x0; px < x1; px += 1) blend(data, (py * size + px) * 4, color, alpha);
  }
}

function strokeRect(data, size, x, y, w, h, t, color) {
  fillRect(data, size, x, y, w, t, color);
  fillRect(data, size, x, y + h - t, w, t, color);
  fillRect(data, size, x, y, t, h, color);
  fillRect(data, size, x + w - t, y, t, h, color);
}

// 以 512 设计稿为基准绘制，再按比例映射到目标尺寸
function drawIcon(target, pad = 0) {
  const data = makeCanvas(target);
  const scale = (target - pad * 2) / 512;
  const P = (v) => pad + v * scale;
  const S = (v) => v * scale;

  // 底部色块：紫青细线与氦黄方块，构成“裁切标记 + 像素”的 Oradraw 图形
  const corner = 34;
  const m = 86;
  const arm = 74;
  // 四角裁切标记
  strokeRect(data, target, P(m), P(m), S(arm), S(corner), Math.max(2, S(10)), PAPER);
  strokeRect(data, target, P(512 - m - arm), P(m), S(arm), S(corner), Math.max(2, S(10)), PAPER);
  strokeRect(data, target, P(m), P(512 - m - corner), S(arm), S(corner), Math.max(2, S(10)), PAPER);
  strokeRect(data, target, P(512 - m - arm), P(512 - m - corner), S(arm), S(corner), Math.max(2, S(10)), PAPER);

  // 中央网格框
  const box = 220;
  const bx = (512 - box) / 2;
  strokeRect(data, target, P(bx), P(bx), S(box), S(box), Math.max(2, S(14)), PAPER);
  // 内部氦黄像素
  fillRect(data, target, P(bx + 58), P(bx + 58), S(64), S(64), YELLOW);
  // 左上角紫青点
  fillRect(data, target, P(bx + 58), P(bx + 134), S(64), S(22), CYAN);
  // 右下角延伸线
  fillRect(data, target, P(bx + 134), P(bx + 156), S(28), S(8), PAPER, 0.7);
  return data;
}

function crc32(buffer) {
  let crc = ~0;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const targets = [
  { name: 'icon-192.png', size: 192, pad: 0 },
  { name: 'icon-512.png', size: 512, pad: 0 },
  { name: 'icon-maskable-512.png', size: 512, pad: 64 },
];

for (const t of targets) {
  const data = drawIcon(t.size, t.pad);
  const png = encodePng(t.size, data);
  writeFileSync(resolve(outDir, t.name), png);
  console.log(`generated ${t.name} (${png.length} bytes)`);
}
