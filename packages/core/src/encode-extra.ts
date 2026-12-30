/**
 * 轻量自研编码器：BMP 与 ICO 容器。均为纯函数，便于在任意端（Web / 桌面 / Node）复用与测试。
 */

/** 将 RGBA 像素编码为 24 位 BMP（透明区域与白色混合）。 */
export function encodeBmp(image: Pick<ImageData, 'data' | 'width' | 'height'>, background: [number, number, number] = [255, 255, 255]): Uint8Array<ArrayBuffer> {
  const { data, width, height } = image;
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelSize = rowSize * height;
  const fileSize = 54 + pixelSize;
  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // BITMAPFILEHEADER
  bytes[0] = 0x42; // 'B'
  bytes[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // 正数代表自下而上
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelSize, true);
  view.setUint32(38, 2835, true);
  view.setUint32(42, 2835, true);

  for (let y = 0; y < height; y += 1) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowSize;
    for (let x = 0; x < width; x += 1) {
      const s = srcRow + x * 4;
      const alpha = data[s + 3] / 255;
      const o = dstRow + x * 3;
      bytes[o] = Math.round(data[s + 2] * alpha + background[2] * (1 - alpha));
      bytes[o + 1] = Math.round(data[s + 1] * alpha + background[1] * (1 - alpha));
      bytes[o + 2] = Math.round(data[s] * alpha + background[0] * (1 - alpha));
    }
  }
  return bytes;
}

/** 解析 BMP 尺寸（用于单元测试与校验）。 */
export function readBmpSize(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getInt32(18, true), height: Math.abs(view.getInt32(22, true)) };
}

/**
 * 将多张 PNG 封装为一个多尺寸 ICO 文件（PNG-compressed icon，Vista+ 支持，每张尺寸需 ≤ 256）。
 */
export function encodeIcoFromPngs(entries: { png: Uint8Array; width: number; height: number }[]): Uint8Array<ArrayBuffer> {
  if (entries.length === 0) throw new RangeError('ICO 至少需要一张图像');
  if (entries.length > 255) throw new RangeError('ICO 图像数量过多');
  for (const entry of entries) {
    if (entry.width < 1 || entry.height < 1 || entry.width > 256 || entry.height > 256) {
      throw new RangeError('ICO 内嵌 PNG 尺寸必须在 1–256 之间');
    }
  }
  const headerSize = 6 + 16 * entries.length;
  const totalSize = headerSize + entries.reduce((sum, entry) => sum + entry.png.byteLength, 0);
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // ICONDIR
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true); // 1 = ICO
  view.setUint16(4, entries.length, true);

  let offset = headerSize;
  entries.forEach((entry, index) => {
    const dir = 6 + index * 16;
    bytes[dir] = entry.width === 256 ? 0 : entry.width;
    bytes[dir + 1] = entry.height === 256 ? 0 : entry.height;
    bytes[dir + 2] = 0; // 调色板颜色数
    bytes[dir + 3] = 0;
    view.setUint16(dir + 4, 1, true); // planes
    view.setUint16(dir + 6, 32, true); // bpp
    view.setUint32(dir + 8, entry.png.byteLength, true);
    view.setUint32(dir + 12, offset, true);
    bytes.set(entry.png, offset);
    offset += entry.png.byteLength;
  });
  return bytes;
}

/** 将单张 PNG 封装为 ICO 文件（尺寸需 ≤ 256）。 */
export function encodeIcoFromPng(png: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  return encodeIcoFromPngs([{ png, width, height }]);
}
