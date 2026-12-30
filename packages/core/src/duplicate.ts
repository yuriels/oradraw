import { clamp } from './format';
import { createCanvas, get2d } from './canvas';

/* ============================================================
   重复图检测：dHash 感知哈希 + 汉明距离分组
   ============================================================ */

export interface SimilarGroup {
  /** 组内条目在输入数组中的下标 */
  members: number[];
  /** 组内与代表项的最大汉明距离 */
  maxDistance: number;
}

/** 从 9×8 灰度（RGBA）像素计算 64 位 dHash，返回 16 位十六进制字符串。 */
export function dHashFromPixels(pixels: ArrayLike<number>, width: number, height: number): string {
  if (width < 2 || height < 1) return ''.padStart(16, '0');
  const bits: number[] = [];
  const luma = (x: number, y: number): number => {
    const i = (y * width + x) * 4;
    return 0.299 * (pixels[i] ?? 0) + 0.587 * (pixels[i + 1] ?? 0) + 0.114 * (pixels[i + 2] ?? 0);
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      bits.push(luma(x, y) > luma(x + 1, y) ? 1 : 0);
    }
  }
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    let nibble = 0;
    for (let j = 0; j < 4; j += 1) {
      nibble = (nibble << 1) | (bits[i + j] ?? 0);
    }
    hex += nibble.toString(16);
  }
  return hex.padStart(16, '0');
}

function popcount4(n: number): number {
  let v = n & 0xf;
  let count = 0;
  while (v > 0) {
    count += v & 1;
    v >>= 1;
  }
  return count;
}

/** 两个等长十六进制哈希的汉明距离；格式异常时返回 64（视为不相似）。 */
export function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let distance = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = Number.parseInt(a[i], 16);
    const vb = Number.parseInt(b[i], 16);
    if (Number.isNaN(va) || Number.isNaN(vb)) return 64;
    distance += popcount4(va ^ vb);
  }
  return distance;
}

/** 贪心分组：与某组首个成员距离 ≤ 阈值即归入该组；仅保留 ≥2 项的相似组。 */
export function findSimilarGroups(hashes: string[], threshold: number): SimilarGroup[] {
  const limit = clamp(Math.round(threshold), 0, 64);
  const groups: { members: number[]; maxDistance: number }[] = [];
  hashes.forEach((hash, index) => {
    for (const group of groups) {
      const distance = hammingDistanceHex(hash, hashes[group.members[0]]);
      if (distance <= limit) {
        group.members.push(index);
        group.maxDistance = Math.max(group.maxDistance, distance);
        return;
      }
    }
    groups.push({ members: [index], maxDistance: 0 });
  });
  return groups
    .filter((group) => group.members.length >= 2)
    .map((group) => ({ members: group.members, maxDistance: group.maxDistance }));
}

/** 对画布计算 dHash：缩放到 9×8 灰度后比较相邻像素。 */
export function dHashCanvas(source: HTMLCanvasElement): string {
  const canvas = createCanvas(9, 8);
  const ctx = get2d(canvas, true);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, 9, 8);
  const data = ctx.getImageData(0, 0, 9, 8).data;
  return dHashFromPixels(data, 9, 8);
}
