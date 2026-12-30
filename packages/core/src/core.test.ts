import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import {
  zipOutputs,
  baseNameOf,
  centeredCropRect,
  computeGridLayout,
  computeResizeTarget,
  detectFormat,
  encodeBmp,
  encodeIcoFromPng,
  encodeIcoFromPngs,
  formatBytes,
  hexToRgb,
  normalizeCropRect,
  readBmpSize,
  replaceExtension,
  resolveCompressFormat,
  resolveGridLayout,
  rgbToHex,
  aspectValue,
  computeCollageLayout,
  computeLongImageLayout,
  formatExifValue,
  exifRows,
  optimizeSvg,
  pdfOutputName,
  stripPngMetadata,
  stripWebpMetadata,
  resolveFilter,
  filterToCss,
  temperatureTint,
  normalizeRegion,
  regionToPixels,
  clampFrameOptions,
  computeFrameSize,
  computeSliceRanges,
  analyzePixels,
  histogramPolyline,
  isSkinColor,
  resolveEnhance,
  autoLevelsLut,
  solveHomography,
  mapPoint,
  quadSize,
  DEFAULT_CORNERS,
  ID_PHOTO_SPECS,
  recolorPixels,
  isRedEyePixel,
  correctRedEyePixels,
  buildGradientLut,
  gradientMapPixels,
  GRADIENT_PRESETS,
  computeColorStatsFromPixels,
  matchColorPixels,
  normalizeRect,
  refineMattePixels,
  computeLiquifyField,
  inpaintPixels,
  srgbToLab,
  labToSrgb,
  celQuantizeRgb,
  restoreOldPhotoPixels,
  buildCurveLut,
  applyCurvesPixels,
  resolveCurves,
  manualWhiteBalanceGains,
  autoWhiteBalanceGains,
  pickedWhiteBalanceGains,
  applyWhiteBalancePixels,
  hslRangeWeights,
  applyHslPixels,
  resolveHslPreset,
  vignetteFactorAt,
  applyVignetteGrainPixels,
  resolveVignetteGrain,
  glowHighlightWeight,
  resolveSoftGlow,
  computeMockupLayout,
  resolveMockupOptions,
  motionBlurPixels,
  resolveMotionBlur,
  oilPaintPixels,
  pencilSketchPixels,
  watercolorPixels,
  resolveArt,
  pixelatePixels,
  PIXEL_PALETTES,
  resolvePixelate,
  computeContactSheetLayout,
  resolveContactSheet,
  contrastTextColor,
  buildExifCaption,
  computeWatermarkFrameLayout,
  resolveWatermarkFrameOptions,
  resolveWatermarkFramePreset,
  WATERMARK_FRAME_PRESETS,
  buildOutputFileName,
  sanitizeFileBase,
  formatBatchDate,
  uniqueOutputName,
  computeSocialCrop,
  resolveSocialCropOptions,
  SOCIAL_PRESETS,
  computeAvatarLayout,
  resolveAvatarOptions,
  computeTextCardLayout,
  resolveTextCardOptions,
  wrapTextLines,
  computeAsciiGrid,
  pixelToAscii,
  dHashFromPixels,
  hammingDistanceHex,
  findSimilarGroups,
} from './index';

describe('format', () => {
  it('依据 MIME 或扩展名识别格式', () => {
    expect(detectFormat({ type: 'image/jpeg', name: 'a.bin' })).toBe('jpeg');
    expect(detectFormat({ type: 'image/png; charset=binary', name: 'a' })).toBe('png');
    expect(detectFormat({ type: '', name: 'photo.HEIC' })).toBe('heic');
    expect(detectFormat({ type: '', name: 'vector.svg' })).toBe('svg');
    expect(detectFormat({ type: '', name: 'noext' })).toBe('unknown');
  });

  it('处理文件名与字节格式化', () => {
    expect(replaceExtension('假期/照片.JPG', 'webp')).toBe('照片.webp');
    expect(baseNameOf('a:b?.png')).toBe('a_b_');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB');
  });

  it('保留透明度：非主流格式保持原格式时转 PNG', () => {
    expect(resolveCompressFormat('webp', 'original')).toBe('webp');
    expect(resolveCompressFormat('gif', 'original')).toBe('png');
    expect(resolveCompressFormat('heic', 'original')).toBe('png');
    expect(resolveCompressFormat('png', 'jpeg')).toBe('jpeg');
  });
});

describe('resize geometry', () => {
  it('按像素等比缩放', () => {
    expect(computeResizeTarget(4000, 3000, { mode: 'pixel', width: 1920, height: null, lockAspect: true })).toEqual({ width: 1920, height: 1440 });
    expect(computeResizeTarget(4000, 3000, { mode: 'pixel', width: null, height: 600, lockAspect: true })).toEqual({ width: 800, height: 600 });
  });

  it('非等比与百分比缩放', () => {
    expect(computeResizeTarget(4000, 3000, { mode: 'pixel', width: 800, height: 800, lockAspect: false })).toEqual({ width: 800, height: 800 });
    expect(computeResizeTarget(4000, 3000, { mode: 'percent', percent: 25, lockAspect: true })).toEqual({ width: 1000, height: 750 });
  });
});

describe('crop geometry', () => {
  it('规整裁剪框到图内', () => {
    expect(normalizeCropRect({ x: -10, y: 5, width: 500, height: 500 }, 300, 200)).toEqual({ x: 0, y: 0, width: 300, height: 200 });
    expect(normalizeCropRect({ x: 250, y: 150, width: 100, height: 100 }, 300, 200)).toEqual({ x: 200, y: 100, width: 100, height: 100 });
  });

  it('居中正方形裁剪与缩放', () => {
    expect(centeredCropRect(4000, 3000, 1)).toEqual({ x: 500, y: 0, width: 3000, height: 3000 });
    const zoomed = centeredCropRect(4000, 3000, 1, 0.5);
    expect(zoomed).toEqual({ x: 1250, y: 750, width: 1500, height: 1500 });
    expect(centeredCropRect(400, 300, null)).toEqual({ x: 0, y: 0, width: 400, height: 300 });
  });
});

describe('grid layout', () => {
  it('九宫格均分并处理余数', () => {
    const layout = computeGridLayout(1000, 1000, 3, 3);
    expect(layout.tileW).toBe(333);
    expect(layout.tileH).toBe(333);
    expect(layout.tiles).toHaveLength(9);
    expect(layout.tiles[0]).toMatchObject({ x: 0, y: 0, index: 1 });
    expect(layout.tiles[8]).toMatchObject({ x: 666, y: 666, index: 9 });
  });

  it('4 列 2 行编号按行递增', () => {
    const layout = computeGridLayout(801, 600, 2, 4);
    expect(layout.tileW).toBe(200);
    expect(layout.tileH).toBe(300);
    expect(layout.tiles.map((t) => t.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(layout.tiles[5]).toMatchObject({ row: 1, col: 1, x: 200, y: 300 });
  });

  it('留白像素不超过格子一半', () => {
    const layout = resolveGridLayout(900, 900, { rows: 3, cols: 3, gap: 500 });
    expect(layout.tileW).toBe(300);
    expect(layout.pad).toBe(149);
  });
});

describe('自定义编码器', () => {
  it('BMP 文件头与像素数据正确', () => {
    const image = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 0, 255, 0, 255, // 第一行：红、绿
        0, 0, 255, 255, 255, 255, 255, 0, // 第二行：蓝、透明
      ]),
    };
    const bmp = encodeBmp(image);
    expect(bmp[0]).toBe(0x42);
    expect(bmp[1]).toBe(0x4d);
    expect(readBmpSize(bmp)).toEqual({ width: 2, height: 2 });
    // 行宽 2*3=6 补齐到 8 字节，文件总长 54 + 16
    expect(bmp.byteLength).toBe(54 + 16);
    const view = new DataView(bmp.buffer);
    expect(view.getUint32(2, true)).toBe(70);
    // 自下而上存储：第一行数据是“蓝、白（透明混合白）”，BGR 顺序
    expect(Array.from(bmp.slice(54, 60))).toEqual([255, 0, 0, 255, 255, 255]);
  });

  it('ICO 容器封装 PNG', () => {
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const ico = encodeIcoFromPng(png, 256, 128);
    const view = new DataView(ico.buffer);
    expect(view.getUint16(2, true)).toBe(1);
    expect(view.getUint16(4, true)).toBe(1);
    expect(ico[6]).toBe(0); // 256 记为 0
    expect(ico[7]).toBe(128);
    expect(view.getUint32(14, true)).toBe(png.byteLength);
    expect(view.getUint32(18, true)).toBe(22);
    expect(Array.from(ico.slice(22))).toEqual(Array.from(png));
    expect(() => encodeIcoFromPng(png, 300, 100)).toThrow();
  });

  it('多尺寸 ICO 容器', () => {
    const a = new Uint8Array([1, 1, 1]);
    const b = new Uint8Array([2, 2]);
    const ico = encodeIcoFromPngs([
      { png: a, width: 16, height: 16 },
      { png: b, width: 32, height: 32 },
      { png: a, width: 48, height: 48 },
    ]);
    const view = new DataView(ico.buffer);
    expect(view.getUint16(4, true)).toBe(3);
    expect(ico[6]).toBe(16);
    expect(ico[22]).toBe(32);
    expect(ico[38]).toBe(48);
    expect(view.getUint32(6 + 8, true)).toBe(3);
    expect(view.getUint32(6 + 12, true)).toBe(6 + 48);
    expect(view.getUint32(22 + 12, true)).toBe(6 + 48 + 3);
    expect(view.getUint32(38 + 12, true)).toBe(6 + 48 + 3 + 2);
    expect(Array.from(ico.slice(57, 59))).toEqual([2, 2]);
    expect(() => encodeIcoFromPngs([])).toThrow();
  });
});

function pngChunk(type: string, payload: number[]): number[] {
  const len = payload.length;
  return [(len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...[...type].map((c) => c.charCodeAt(0)), ...payload, 0, 0, 0, 0];
}

describe('元数据剥离', () => {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  it('PNG 去除 tEXt / eXIf / tIME 并保留 IHDR / IDAT / IEND', () => {
    const input = new Uint8Array([
      ...sig,
      ...pngChunk('IHDR', [1, 2]),
      ...pngChunk('tEXt', [65, 0, 66]),
      ...pngChunk('eXIf', [9, 9]),
      ...pngChunk('IDAT', [7, 7, 7]),
      ...pngChunk('iTXt', [1]),
      ...pngChunk('tIME', [2]),
      ...pngChunk('IEND', []),
    ]);
    const out = stripPngMetadata(input);
    const text = Array.from(out).map((b) => String.fromCharCode(b)).join('');
    expect(text).toContain('IHDR');
    expect(text).toContain('IDAT');
    expect(text).toContain('IEND');
    expect(text).not.toContain('tEXt');
    expect(text).not.toContain('eXIf');
    expect(text).not.toContain('iTXt');
    expect(text).not.toContain('tIME');
    expect(out.length).toBe(input.length - (12 + 3) - (12 + 2) - (12 + 1) - (12 + 1));
    expect(() => stripPngMetadata(new Uint8Array([1, 2, 3]))).toThrow();
  });

  it('WebP 去除 EXIF / XMP 并清除 VP8X 标志位', () => {
    const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
    const chunk = (id: string, payload: number[]) => [...ascii(id), payload.length, 0, 0, 0, ...payload, ...(payload.length % 2 ? [0] : [])];
    const vp8x = [...ascii('VP8X'), 10, 0, 0, 0, 0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]; // 标志 0x0C = EXIF|XMP
    const body = [...ascii('WEBP'), ...vp8x, ...chunk('VP8 ', [1, 2, 3, 4]), ...chunk('EXIF', [5, 6]), ...chunk('XMP ', [7])];
    const riff = [...ascii('RIFF'), 0, 0, 0, 0, ...body];
    const input = new Uint8Array(riff);
    new DataView(input.buffer).setUint32(4, riff.length - 8, true);
    const out = stripWebpMetadata(input);
    const view = new DataView(out.buffer);
    expect(view.getUint32(4, true)).toBe(out.length - 8);
    expect(view.getUint32(16, true)).toBe(10);
    expect(out[20]).toBe(0); // VP8X flags 清掉 EXIF/XMP 位
    const text = Array.from(out).map((b) => String.fromCharCode(b)).join('');
    expect(text).toContain('VP8 ');
    expect(text).not.toContain('EXIF');
    expect(text).not.toContain('XMP ');
    expect(out.length).toBe(input.length - 10 - 10);
    expect(() => stripWebpMetadata(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toThrow();
  });
});

describe('EXIF 展示', () => {
  it('格式化各种字段值', () => {
    expect(formatExifValue(new Date(2024, 0, 2, 3, 4, 5))).toBe('2024-01-02 03:04:05');
    expect(formatExifValue(0.005)).toBe('0.0050');
    expect(formatExifValue(35)).toBe('35');
    expect(formatExifValue(1.4142135)).toBe('1.41');
    expect(formatExifValue(['a', 1])).toBe('a, 1');
    expect(formatExifValue(new Uint8Array(4))).toBe('[4 bytes]');
  });

  it('优先字段排在前面并跳过空值', () => {
    const rows = exifRows({ Make: 'Apple', Foo: 1, ISO: 100, Model: null, DateTimeOriginal: new Date(2024, 5, 1, 8, 0, 0) });
    expect(rows.map((r) => r.key)).toEqual(['Make', 'DateTimeOriginal', 'ISO', 'Foo']);
    expect(rows[1].value).toBe('2024-06-01 08:00:00');
  });
});

describe('拼图与长图布局', () => {
  const collage = { cols: 3, width: 1200, gap: 12, padding: 24, background: '#fff', aspect: '1:1' as const, fit: 'cover' as const, radius: 0 };
  it('网格拼图：列数、行列与坐标', () => {
    expect(aspectValue('16:9')).toBeCloseTo(16 / 9);
    const layout = computeCollageLayout(5, collage);
    expect(layout.rows).toBe(2);
    expect(layout.cellW).toBe((1200 - 48 - 24) / 3 | 0);
    expect(layout.cellH).toBe(layout.cellW);
    expect(layout.width).toBe(24 * 2 + layout.cellW * 3 + 12 * 2);
    expect(layout.height).toBe(24 * 2 + layout.cellH * 2 + 12);
    expect(layout.cells).toHaveLength(5);
    expect(layout.cells[4]).toMatchObject({ row: 1, col: 1 });
  });

  it('长图：统一宽度并纵向累加', () => {
    const layout = computeLongImageLayout(
      [
        { width: 800, height: 600 },
        { width: 400, height: 1000 },
      ],
      { width: 400, gap: 10, padding: 8, background: '#fff' },
    );
    expect(layout.scale).toBe(1);
    expect(layout.width).toBe(416);
    expect(layout.items[0]).toEqual({ x: 8, y: 8, width: 400, height: 300 });
    expect(layout.items[1]).toEqual({ x: 8, y: 318, width: 400, height: 1000 });
    expect(layout.height).toBe(8 + 300 + 10 + 1000 + 8);
  });

  it('长图：超过高度上限时整体等比缩小', () => {
    const dims = Array.from({ length: 4 }, () => ({ width: 1000, height: 6000 }));
    const layout = computeLongImageLayout(dims, { width: 1000, gap: 0, padding: 0, background: '#fff' });
    expect(layout.height).toBeLessThanOrEqual(16384);
    expect(layout.scale).toBeLessThan(1);
    expect(layout.items[0].width).toBe(Math.floor(1000 * layout.scale));
  });
});

describe('SVG 优化', () => {
  it('压缩 SVG 并保留 viewBox', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
      <!-- comment -->
      <rect x="0" y="0" width="200.00000" height="100.00000" fill="#ff0000"/>
      <circle cx="100" cy="50" r="20.123456" fill="#00ff00"/>
    </svg>`;
    const result = optimizeSvg(svg);
    expect(result.optimizedBytes).toBeLessThan(result.originalBytes);
    expect(result.data).toContain('viewBox');
    expect(result.data).not.toContain('comment');
    expect(result.data.length).toBeLessThan(svg.length);
    expect(() => optimizeSvg('not svg')).toThrow();
  });

  it('PDF 输出名', () => {
    expect(pdfOutputName('假期 照片.PNG')).toBe('假期 照片.pdf');
    expect(pdfOutputName('')).toBe('image.pdf');
    expect(pdfOutputName('.png')).toBe('album.pdf');
  });
});

describe('zip packaging', () => {
  it('打包多个输出并处理重名', async () => {
    const files = [
      { name: 'a.png', blob: new Blob([new Uint8Array([1, 2, 3])]) },
      { name: 'a.png', blob: new Blob([new Uint8Array([4, 5])]) },
      { name: 'b.txt', blob: new Blob(['hi']) },
    ];
    const zip = await zipOutputs(files, 'demo');
    expect(zip.name).toBe('demo.zip');
    expect(zip.blob.type).toBe('application/zip');
    const unzipped = unzipSync(new Uint8Array(await zip.blob.arrayBuffer()));
    expect(Object.keys(unzipped).sort()).toEqual(['a (2).png', 'a.png', 'b.txt']);
    expect(Array.from(unzipped['a.png'])).toEqual([1, 2, 3]);
    expect(Array.from(unzipped['a (2).png'])).toEqual([4, 5]);
    expect(strFromU8(unzipped['b.txt'])).toBe('hi');
  });
});

describe('color basics', () => {
  it('HEX 与 RGB 互转', () => {
    expect(rgbToHex(255, 128, 0)).toBe('#ff8000');
    expect(hexToRgb('#ff8000')).toEqual([255, 128, 0]);
    expect(hexToRgb('#abc')).toEqual([170, 187, 204]);
    expect(hexToRgb('nope')).toBeNull();
  });
});

describe('effects', () => {
  it('滤镜预设与微调叠加并钳制范围', () => {
    const original = resolveFilter('original');
    expect(filterToCss(original)).toBe('brightness(1) contrast(1) saturate(1)');
    const noir = resolveFilter('noir', { brightness: 200, contrast: -30 });
    expect(noir.brightness).toBe(100);
    expect(noir.contrast).toBe(-8);
    expect(noir.grayscale).toBe(100);
    expect(filterToCss(noir)).toBe('brightness(2) contrast(0.92) saturate(1) grayscale(1)');
    expect(temperatureTint(resolveFilter('cool'))?.color).toContain('72, 140, 255');
    expect(temperatureTint(original)).toBeNull();
  });

  it('归一化选区换算成像素矩形且不越界', () => {
    expect(normalizeRegion({ x: -1, y: 2, width: 5, height: -3 })).toEqual({ x: 0, y: 1, width: 1, height: 0.01 });
    const px = regionToPixels({ x: 0.25, y: 0.5, width: 0.5, height: 0.5 }, 400, 200);
    expect(px).toEqual({ x: 100, y: 100, width: 200, height: 100 });
    const edge = regionToPixels({ x: 0.99, y: 0.99, width: 0.5, height: 0.5 }, 100, 100);
    expect(edge.x + edge.width).toBeLessThanOrEqual(100);
    expect(edge.width).toBeGreaterThanOrEqual(1);
  });

  it('边框尺寸包含留白并拒绝超限', () => {
    expect(clampFrameOptions({ padding: 9999, radius: -5 }).padding).toBe(1024);
    expect(clampFrameOptions({ radius: -5 }).radius).toBe(0);
    expect(computeFrameSize(800, 600, { padding: 32 })).toEqual({ width: 864, height: 664, padding: 32 });
    expect(() => computeFrameSize(16000, 100, { padding: 500 })).toThrow(/上限/);
  });

  it('长图切分按高度与份数生成不重叠或重叠的区间', () => {
    const byCount = computeSliceRanges(1001, { mode: 'count', count: 4, sliceHeight: 0, overlap: 0 });
    expect(byCount).toEqual([
      { index: 0, y: 0, height: 250 },
      { index: 1, y: 250, height: 251 },
      { index: 2, y: 501, height: 250 },
      { index: 3, y: 751, height: 250 },
    ]);
    const byHeight = computeSliceRanges(1000, { mode: 'height', count: 1, sliceHeight: 400, overlap: 50 });
    expect(byHeight).toEqual([
      { index: 0, y: 0, height: 400 },
      { index: 1, y: 350, height: 400 },
      { index: 2, y: 700, height: 300 },
    ]);
    const single = computeSliceRanges(200, { mode: 'height', count: 1, sliceHeight: 400, overlap: 0 });
    expect(single).toEqual([{ index: 0, y: 0, height: 200 }]);
  });

  it('统计颜色直方图并忽略透明像素', () => {
    const px = new Uint8Array([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 0, 0,
      0, 0, 255, 128,
    ]);
    const data = analyzePixels(px, 4, 1, 4);
    expect(data.totalPixels).toBe(4);
    expect(data.visiblePixels).toBe(3);
    expect(data.transparentRatio).toBe(0.25);
    expect(data.avgR).toBe(85);
    expect(data.avgG).toBe(85);
    expect(data.avgB).toBe(85);
    expect(data.histogram.r[3]).toBe(1);
    expect(data.histogram.g[3]).toBe(1);
    expect(data.histogram.b[0]).toBe(2);
    expect(data.histogram.b[3]).toBe(1);
    const empty = analyzePixels(new Uint8Array([0, 0, 0, 0]), 1, 1, 8);
    expect(empty.visiblePixels).toBe(0);
    expect(empty.avgLuma).toBe(0);
  });

  it('直方图折线点串落在 0–100 范围内', () => {
    expect(histogramPolyline([0, 5, 10])).toBe('0.00,100.00 50.00,50.00 100.00,0.00');
    expect(histogramPolyline([])).toBe('');
    expect(histogramPolyline([0, 0])).toBe('0.00,100.00 100.00,100.00');
  });
});

describe('retouch', () => {
  it('肤色判定覆盖常见肤色并排除高饱和非肤色', () => {
    expect(isSkinColor(224, 172, 140)).toBe(true);
    expect(isSkinColor(120, 80, 60)).toBe(true);
    expect(isSkinColor(20, 180, 60)).toBe(false);
    expect(isSkinColor(240, 240, 240)).toBe(false);
    expect(isSkinColor(60, 80, 200)).toBe(false);
  });

  it('增强预设合并参数并钳制范围', () => {
    const p = resolveEnhance('vivid', { exposure: 300, vibrance: -200, autoLevels: false });
    expect(p.exposure).toBe(100);
    expect(p.vibrance).toBe(-100);
    expect(p.autoLevels).toBe(false);
    expect(p.dehaze).toBe(10);
  });

  it('自动色阶 LUT 拉伸低对比通道', () => {
    const n = 100;
    const data = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i += 1) {
      const v = 80 + Math.round((i / (n - 1)) * 100);
      data[i * 4] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v;
      data[i * 4 + 3] = 255;
    }
    const lut = autoLevelsLut(data, n, 0);
    expect(lut[80]).toBeLessThanOrEqual(30);
    expect(lut[180]).toBeGreaterThanOrEqual(225);
    expect(lut[0]).toBe(0);
    expect(lut[255]).toBe(255);
  });

  it('单应矩阵把目标矩形正确映射回源四边形', () => {
    const dst = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
      { x: 0, y: 100 },
    ];
    const src = [
      { x: 10, y: 20 },
      { x: 210, y: 10 },
      { x: 230, y: 130 },
      { x: 5, y: 140 },
    ];
    const h = solveHomography(dst, src);
    expect(h).not.toBeNull();
    if (!h) return;
    for (let i = 0; i < 4; i += 1) {
      const [x, y] = mapPoint(h, dst[i].x, dst[i].y);
      expect(x).toBeCloseTo(src[i].x, 5);
      expect(y).toBeCloseTo(src[i].y, 5);
    }
    const [mx, my] = mapPoint(h, 100, 50);
    expect(mx).toBeGreaterThan(90);
    expect(mx).toBeLessThan(140);
    expect(my).toBeGreaterThan(60);
    expect(my).toBeLessThan(90);
    expect(solveHomography(dst.slice(0, 3), src.slice(0, 3))).toBeNull();
  });

  it('四角估算矫正尺寸并包含证件照规格', () => {
    expect(quadSize(DEFAULT_CORNERS, 800, 600)).toEqual({ width: 800, height: 600 });
    const skewed = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ] as typeof DEFAULT_CORNERS;
    expect(quadSize(skewed, 1000, 1000)).toEqual({ width: 800, height: 800 });
    expect(ID_PHOTO_SPECS.some((s) => s.width === 295 && s.height === 413)).toBe(true);
  });
});

describe('studio', () => {
  it('改色按容差平移色相并保留其他颜色', () => {
    const data = new Uint8ClampedArray([
      200, 40, 40, 255,
      40, 40, 200, 255,
    ]);
    recolorPixels(data, {
      target: { r: 200, g: 60, b: 40 },
      tolerance: 30,
      hue: 120,
      saturation: 0,
      lightness: 0,
    });
    expect(data[0]).toBeLessThan(80);
    expect(data[1]).toBeGreaterThan(170);
    expect(data[2]).toBeLessThan(80);
    expect([data[4], data[5], data[6]]).toEqual([40, 40, 200]);
  });

  it('红眼修复只处理圆点内的偏红像素', () => {
    expect(isRedEyePixel(210, 50, 50)).toBe(true);
    expect(isRedEyePixel(200, 200, 200)).toBe(false);
    const w = 9;
    const h = 9;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      data[i * 4] = 210;
      data[i * 4 + 1] = 50;
      data[i * 4 + 2] = 50;
      data[i * 4 + 3] = 255;
    }
    correctRedEyePixels(data, w, h, [{ x: 0.5, y: 0.5, radius: 0.3 }]);
    const center = (4 * w + 4) * 4;
    expect(data[center]).toBeLessThan(85);
    expect(data[0]).toBe(210);
  });

  it('渐变映射 LUT 与反相', () => {
    const lut = buildGradientLut(['#000000', '#ffffff']);
    expect(lut.length).toBe(768);
    expect(lut[0]).toBe(0);
    expect(lut[255 * 3]).toBe(255);
    const ink = buildGradientLut(GRADIENT_PRESETS[0].stops);
    expect(ink[255 * 3]).toBe(240);
    const data = new Uint8ClampedArray([100, 100, 100, 255]);
    gradientMapPixels(data, lut, false, 1);
    expect(Math.abs(data[0] - 100)).toBeLessThanOrEqual(2);
    gradientMapPixels(data, lut, true, 1);
    expect(Math.abs(data[0] - 155)).toBeLessThanOrEqual(3);
  });

  it('仿色把 RGB 均值与标准差对齐到参考图', () => {
    const data = new Uint8ClampedArray([
      50, 100, 150, 255,
      150, 200, 250, 255,
    ]);
    const target = computeColorStatsFromPixels(data);
    expect(target.mean.map(Math.round)).toEqual([100, 150, 200]);
    expect(Math.round(target.std[0])).toBe(50);
    const reference = { mean: [150, 150, 150] as [number, number, number], std: [50, 50, 50] as [number, number, number], lumaMean: 150, lumaStd: 50, count: 2 };
    matchColorPixels(data, target, reference, 1);
    const after = computeColorStatsFromPixels(data);
    expect(Math.round(after.mean[0])).toBe(150);
    expect(Math.round(after.mean[1])).toBe(150);
    expect(Math.round(after.mean[2])).toBe(150);
  });

  it('标注矩形归一化', () => {
    const r = normalizeRect(0.8, 0.9, 0.2, 0.1);
    expect(r.x).toBeCloseTo(0.2);
    expect(r.y).toBeCloseTo(0.1);
    expect(r.w).toBeCloseTo(0.6);
    expect(r.h).toBeCloseTo(0.8);
  });

  it('抠图边缘精修：收缩、羽化与去白边', () => {
    // 去白边：左侧不透明红色，中间半透明白边，右侧全透明
    const w = 5;
    const h = 5;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const o = (y * w + x) * 4;
        if (x <= 2) {
          data[o] = 255;
          data[o + 1] = 0;
          data[o + 2] = 0;
          data[o + 3] = 255;
        } else if (x === 3) {
          data[o] = 255;
          data[o + 1] = 255;
          data[o + 2] = 255;
          data[o + 3] = 128;
        } else {
          data[o] = 255;
          data[o + 1] = 255;
          data[o + 2] = 255;
          data[o + 3] = 0;
        }
      }
    }
    refineMattePixels(data, w, h, { shrink: 0, feather: 0, decontaminate: 100 });
    const edge = (2 * w + 3) * 4;
    expect(data[edge]).toBeGreaterThan(200);
    expect(data[edge + 1]).toBeLessThan(40);
    expect(data[edge + 2]).toBeLessThan(40);
    expect(data[edge + 3]).toBe(128);

    // 收缩：内层 3×3 不透明，外圈透明，收缩 1px 后内层角点被腐蚀
    const shrinkData = new Uint8ClampedArray(25 * 4);
    for (let y = 1; y <= 3; y += 1) {
      for (let x = 1; x <= 3; x += 1) {
        const o = (y * 5 + x) * 4;
        shrinkData[o] = 80;
        shrinkData[o + 1] = 160;
        shrinkData[o + 2] = 220;
        shrinkData[o + 3] = 255;
      }
    }
    refineMattePixels(shrinkData, 5, 5, { shrink: 1, feather: 0, decontaminate: 0 });
    expect(shrinkData[(2 * 5 + 2) * 4 + 3]).toBe(255);
    expect(shrinkData[(1 * 5 + 1) * 4 + 3]).toBe(0);
  });

  it('液化位移场在笔刷内产生取样偏移', () => {
    const bulge = computeLiquifyField(100, 100, [
      { mode: 'bulge', points: [{ x: 0.5, y: 0.5 }], radius: 0.2, strength: 1 },
    ]);
    const idx = 50 * 100 + 55;
    expect(bulge.dx[idx]).toBeLessThan(-0.5);
    expect(bulge.dx[0]).toBe(0);

    const push = computeLiquifyField(100, 100, [
      { mode: 'push', points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }], radius: 0.2, strength: 1 },
    ]);
    expect(push.dx[idx]).toBeLessThan(-0.5);

    const pinch = computeLiquifyField(100, 100, [
      { mode: 'pinch', points: [{ x: 0.5, y: 0.5 }], radius: 0.2, strength: 1 },
    ]);
    expect(pinch.dx[idx]).toBeGreaterThan(0.5);
  });

  it('消除笔用周围纹理填充小洞', () => {
    const w = 24;
    const h = 24;
    const data = new Uint8ClampedArray(w * h * 4);
    const mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        const o = i * 4;
        const hole = x >= 9 && x <= 14 && y >= 9 && y <= 14;
        mask[i] = hole ? 1 : 0;
        data[o] = hole ? 0 : 200;
        data[o + 1] = hole ? 255 : 40;
        data[o + 2] = hole ? 0 : 40;
        data[o + 3] = 255;
      }
    }
    inpaintPixels(data, w, h, mask);
    const center = (12 * w + 12) * 4;
    expect(data[center]).toBeGreaterThan(170);
    expect(data[center + 1]).toBeLessThan(80);
    expect(data[center + 2]).toBeLessThan(80);
  });
});

describe('studio extra', () => {
  it('sRGB 与 CIELAB 往返一致', () => {
    const [r, g, b] = labToSrgb(srgbToLab(200, 80, 40).l, srgbToLab(200, 80, 40).a, srgbToLab(200, 80, 40).b);
    expect(Math.abs(r - 200)).toBeLessThan(1.5);
    expect(Math.abs(g - 80)).toBeLessThan(1.5);
    expect(Math.abs(b - 40)).toBeLessThan(1.5);
    const gray = srgbToLab(128, 128, 128);
    expect(Math.abs(gray.a)).toBeLessThan(0.05);
    expect(Math.abs(gray.b)).toBeLessThan(0.05);
    expect(gray.l).toBeGreaterThan(50);
    expect(gray.l).toBeLessThan(56);
  });

  it('动漫化赛璐璐量化分阶并增强饱和度', () => {
    const a = celQuantizeRgb(180, 120, 100, 5, 1.4);
    const b = celQuantizeRgb(182, 122, 101, 5, 1.4);
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThanOrEqual(3);
    const plain = celQuantizeRgb(180, 120, 100, 5, 1);
    const maxA = Math.max(...a);
    const minA = Math.min(...a);
    const maxP = Math.max(...plain);
    const minP = Math.min(...plain);
    expect(maxA - minA).toBeGreaterThan(maxP - minP);
  });

  it('老照片修复去除偏色并拉伸对比', () => {
    const data = new Uint8ClampedArray(4 * 4);
    const px = [
      [120, 60, 60],
      [140, 70, 70],
      [180, 100, 100],
      [220, 130, 130],
    ];
    px.forEach((c, i) => {
      data[i * 4] = c[0];
      data[i * 4 + 1] = c[1];
      data[i * 4 + 2] = c[2];
      data[i * 4 + 3] = 255;
    });
    restoreOldPhotoPixels(data, 2, 2, {
      autoLevels: true,
      denoise: 0,
      contrast: 0,
      sharpen: 0,
      warm: 0,
    });
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let i = 0; i < 4; i += 1) {
      sr += data[i * 4];
      sg += data[i * 4 + 1];
      sb += data[i * 4 + 2];
    }
    expect(Math.abs(sr - sg) / 4).toBeLessThan(12);
    expect(Math.abs(sr - sb) / 4).toBeLessThan(12);
    expect(Math.max(data[0], data[4], data[8], data[12]) - Math.min(data[0], data[4], data[8], data[12])).toBeGreaterThan(100);
  });
});

describe('grade', () => {
  it('单调曲线 LUT：线性保持原值，对比曲线压低暗部抬高亮部', () => {
    const identity = buildCurveLut([
      { x: 0, y: 0 },
      { x: 255, y: 255 },
    ]);
    expect(identity[0]).toBe(0);
    expect(identity[128]).toBe(128);
    expect(identity[255]).toBe(255);

    const contrast = buildCurveLut([
      { x: 0, y: 0 },
      { x: 64, y: 44 },
      { x: 192, y: 216 },
      { x: 255, y: 255 },
    ]);
    expect(contrast[64]).toBeLessThan(54);
    expect(contrast[192]).toBeGreaterThan(206);
    // 曲线单调递增
    for (let i = 1; i < 256; i += 1) expect(contrast[i]).toBeGreaterThanOrEqual(contrast[i - 1]);
  });

  it('曲线与色阶应用到像素：色阶提亮并保留单通道曲线效果', () => {
    const data = new Uint8ClampedArray([60, 60, 60, 255, 200, 200, 200, 255]);
    const opts = resolveCurves('linear', {
      black: 20,
      white: 235,
      gamma: 1.2,
      r: [
        { x: 0, y: 0 },
        { x: 128, y: 168 },
        { x: 255, y: 255 },
      ],
    });
    applyCurvesPixels(data, opts);
    expect(data[0]).toBeGreaterThan(60);
    expect(data[0]).toBeGreaterThan(data[1]);
    expect(data[4]).toBeGreaterThan(200);
    expect(data[7]).toBe(255);
  });

  it('白平衡：取色与自动校正消除偏色，手动色温增暖', () => {
    const picked = pickedWhiteBalanceGains({ r: 150, g: 120, b: 90 });
    const pickedData = new Uint8ClampedArray([150, 120, 90, 255]);
    applyWhiteBalancePixels(pickedData, { temperature: 0, tint: 0, auto: false, picked: { r: 150, g: 120, b: 90 } });
    expect(Math.abs(pickedData[0] - pickedData[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(pickedData[1] - pickedData[2])).toBeLessThanOrEqual(1);
    expect(picked.b).toBeGreaterThan(picked.r);

    const cast = new Uint8ClampedArray(8 * 4);
    for (let i = 0; i < 8; i += 1) {
      cast[i * 4] = 150;
      cast[i * 4 + 1] = 110;
      cast[i * 4 + 2] = 80;
      cast[i * 4 + 3] = 255;
    }
    const auto = autoWhiteBalanceGains(cast);
    expect(auto.b).toBeGreaterThan(auto.r);
    applyWhiteBalancePixels(cast, { temperature: 0, tint: 0, auto: true, picked: null });
    expect(Math.abs(cast[0] - cast[1])).toBeLessThanOrEqual(4);
    expect(Math.abs(cast[1] - cast[2])).toBeLessThanOrEqual(4);

    const warm = manualWhiteBalanceGains(60, 0);
    expect(warm.r).toBeGreaterThan(warm.b);
  });

  it('HSL 分色权重连续归一，饱和度调整只影响目标色域', () => {
    const atRed = hslRangeWeights(0);
    expect(atRed[0]).toBeCloseTo(1, 5);
    const between = hslRangeWeights(15);
    expect(between[0]).toBeCloseTo(0.5, 5);
    expect(between[1]).toBeCloseTo(0.5, 5);
    expect(Array.from(hslRangeWeights(100)).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);

    const red = new Uint8ClampedArray([200, 40, 40, 255]);
    applyHslPixels(red, { red: { h: 0, s: -100, l: 0 } });
    expect(Math.abs(red[0] - red[1])).toBeLessThan(8);
    expect(Math.abs(red[1] - red[2])).toBeLessThan(4);

    const blue = new Uint8ClampedArray([40, 60, 200, 255]);
    applyHslPixels(blue, { red: { h: 0, s: -100, l: 0 } });
    expect(blue[2]).toBe(200);

    const preset = resolveHslPreset('tealOrange');
    expect(preset.orange.s).toBeGreaterThan(0);
  });

  it('暗角与颗粒：中心不变、四角变暗，颗粒可复现且关闭时不变', () => {
    expect(vignetteFactorAt(50, 50, 100, 100, 60, 45)).toBeCloseTo(1, 5);
    expect(vignetteFactorAt(0, 0, 100, 100, 60, 45)).toBeLessThan(0.8);
    expect(vignetteFactorAt(0, 0, 100, 100, 0, 45)).toBe(1);

    const make = () => {
      const d = new Uint8ClampedArray(8 * 8 * 4);
      for (let i = 0; i < d.length; i += 4) {
        d[i] = 128;
        d[i + 1] = 128;
        d[i + 2] = 128;
        d[i + 3] = 255;
      }
      return d;
    };
    const a = make();
    const b = make();
    const c = make();
    applyVignetteGrainPixels(a, 8, 8, { amount: 0, mid: 50, grain: 50, grainSize: 1 }, 7);
    applyVignetteGrainPixels(b, 8, 8, { amount: 0, mid: 50, grain: 50, grainSize: 1 }, 7);
    applyVignetteGrainPixels(c, 8, 8, { amount: 0, mid: 50, grain: 50, grainSize: 1 }, 8);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
    expect(a[0]).not.toBe(128);

    const plain = make();
    applyVignetteGrainPixels(plain, 8, 8, { amount: 0, mid: 50, grain: 0, grainSize: 1 });
    expect(plain[0]).toBe(128);

    const preset = resolveVignetteGrain('film');
    expect(preset.grain).toBeGreaterThan(0);
  });

  it('柔焦光晕：高光权重随亮度升高，阈值封顶为 0', () => {
    expect(glowHighlightWeight(20, 20, 20, 50)).toBe(0);
    expect(glowHighlightWeight(250, 250, 250, 100)).toBe(0);
    const bright = glowHighlightWeight(240, 230, 220, 50);
    const mid = glowHighlightWeight(190, 180, 170, 50);
    expect(bright).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(0);
    expect(bright).toBeLessThanOrEqual(1);
    const preset = resolveSoftGlow('dream');
    expect(preset.glow).toBeGreaterThan(preset.softFocus);
  });
});

describe('creative', () => {
  it('截图美化布局：内边距、窗口栏与阴影占位计算正确', () => {
    const base = computeMockupLayout(300, 200, { padding: 20, shadow: 0, windowBar: false, radius: 10 });
    expect(base.width).toBe(340);
    expect(base.height).toBe(240);
    expect(base.cardX).toBe(20);
    expect(base.imageX).toBe(20);
    expect(base.imageY).toBe(20);

    const withBar = computeMockupLayout(300, 200, { padding: 20, shadow: 0, windowBar: true, windowBarHeight: 40 });
    expect(withBar.height).toBe(280);
    expect(withBar.barHeight).toBe(40);
    expect(withBar.imageY).toBe(60);
    expect(withBar.cardH).toBe(240);

    const shadowed = computeMockupLayout(300, 200, { padding: 20, shadow: 50, windowBar: false });
    expect(shadowed.shadowPad).toBe(29);
    expect(shadowed.width).toBe(300 + (20 + 29) * 2);
    expect(resolveMockupOptions({ padding: -10, radius: 999, windowBarHeight: 999 }).radius).toBe(160);
    expect(resolveMockupOptions({ windowBarHeight: 999 }).windowBarHeight).toBe(96);
  });

  it('动感模糊：线性沿方向扩散、径向朝中心扩散、旋转沿圆弧扩散', () => {
    const make = (w: number, h: number, pts: [number, number][]) => {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i += 1) d[i * 4 + 3] = 255;
      for (const [x, y] of pts) {
        const o = (y * w + x) * 4;
        d[o] = 255;
        d[o + 1] = 255;
        d[o + 2] = 255;
      }
      return d;
    };
    const lin = make(21, 21, [[10, 10]]);
    motionBlurPixels(lin, 21, 21, { mode: 'linear', length: 60, angle: 0 });
    const at = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4];
    expect(at(lin, 21, 10, 10)).toBeLessThan(230);
    expect(at(lin, 21, 11, 10)).toBeGreaterThan(5);
    expect(at(lin, 21, 10, 13)).toBe(0);
    expect(lin[3]).toBe(255);

    const radial = make(21, 21, [[15, 10]]);
    motionBlurPixels(radial, 21, 21, { mode: 'radial', length: 100, angle: 0, centerX: 50, centerY: 50 });
    expect(at(radial, 21, 14, 10)).toBeGreaterThan(8);
    expect(at(radial, 21, 10, 15)).toBe(0);

    const spin = make(21, 21, [[15, 10]]);
    motionBlurPixels(spin, 21, 21, { mode: 'spin', length: 100, angle: 0, centerX: 50, centerY: 50 });
    const arced = at(spin, 21, 13, 14);
    const perp = at(spin, 21, 10, 15);
    expect(arced).toBeGreaterThan(5);
    expect(perp).toBeLessThan(arced / 2);
    expect(resolveMotionBlur('swirl').mode).toBe('spin');
  });

  it('艺术画：油画抑制孤立噪点、素描压暗线条、水彩保留平坦区域并加深边界', () => {
    const oil = new Uint8ClampedArray(12 * 12 * 4);
    for (let i = 0; i < 12 * 12; i += 1) {
      oil[i * 4] = 200;
      oil[i * 4 + 1] = 30;
      oil[i * 4 + 2] = 30;
      oil[i * 4 + 3] = 255;
    }
    const noise = (6 * 12 + 6) * 4;
    oil[noise] = 30;
    oil[noise + 1] = 200;
    oil[noise + 2] = 30;
    oilPaintPixels(oil, 12, 12, 2);
    expect(oil[noise]).toBeGreaterThan(140);
    expect(oil[noise + 1]).toBeLessThan(110);

    const sketch = new Uint8ClampedArray(16 * 16 * 4);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const o = (y * 16 + x) * 4;
        const v = x === 8 ? 30 : 240;
        sketch[o] = v;
        sketch[o + 1] = v;
        sketch[o + 2] = v;
        sketch[o + 3] = 255;
      }
    }
    pencilSketchPixels(sketch, 16, 16, 2, 0);
    expect(sketch[(8 * 16 + 8) * 4]).toBeLessThan(130);
    expect(sketch[(2 * 16 + 2) * 4]).toBeGreaterThan(235);

    const wc = new Uint8ClampedArray(24 * 24 * 4);
    for (let y = 0; y < 24; y += 1) {
      for (let x = 0; x < 24; x += 1) {
        const o = (y * 24 + x) * 4;
        const v = x < 12 ? 235 : 25;
        wc[o] = v;
        wc[o + 1] = v;
        wc[o + 2] = v;
        wc[o + 3] = 255;
      }
    }
    watercolorPixels(wc, 24, 24, 3, 0);
    expect(wc[(12 * 24 + 3) * 4]).toBeGreaterThan(220);
    expect(wc[(12 * 24 + 11) * 4]).toBeLessThan(150);
    expect(wc[3]).toBe(255);
    expect(resolveArt('oil', { brush: 99 }).brush).toBe(8);
  });

  it('像素画：分块均匀、固定调色板受限、自动调色板与抖动生效', () => {
    const w = 8;
    const h = 8;
    const mono = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const v = x < 4 ? 230 : 20;
        const o = (y * w + x) * 4;
        mono[o] = v;
        mono[o + 1] = v;
        mono[o + 2] = v;
        mono[o + 3] = 255;
      }
    }
    pixelatePixels(mono, w, h, { block: 4, palette: 'mono', dither: false });
    expect(mono[0]).toBe(mono[(3 * w + 3) * 4]);
    expect(mono[(0 * w + 4) * 4]).toBe(mono[(3 * w + 7) * 4]);
    const rightPixel = mono[(0 * w + 4) * 4];
    expect(mono[0]).not.toBe(rightPixel);
    const monoSet = PIXEL_PALETTES.mono.map((c) => c[0]);
    expect(monoSet).toContain(mono[0]);
    expect(monoSet).toContain(rightPixel);

    const auto = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const left = x < 4;
        const o = (y * w + x) * 4;
        auto[o] = left ? 200 : 40;
        auto[o + 1] = 40;
        auto[o + 2] = left ? 40 : 200;
        auto[o + 3] = 255;
      }
    }
    pixelatePixels(auto, w, h, { block: 4, palette: 'auto', colors: 4, dither: false });
    expect(Math.abs(auto[0] - 200)).toBeLessThan(30);
    expect(Math.abs(auto[(0 * w + 4) * 4 + 2] - 200)).toBeLessThan(30);

    const gradient = new Uint8ClampedArray(16 * 16 * 4);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const v = Math.round((x / 15) * 255);
        const o = (y * 16 + x) * 4;
        gradient[o] = v;
        gradient[o + 1] = v;
        gradient[o + 2] = v;
        gradient[o + 3] = 255;
      }
    }
    const plain = new Uint8ClampedArray(gradient);
    const dithered = new Uint8ClampedArray(gradient);
    pixelatePixels(plain, 16, 16, { block: 2, palette: 'mono', dither: false });
    pixelatePixels(dithered, 16, 16, { block: 2, palette: 'mono', dither: true });
    expect(Array.from(plain)).not.toEqual(Array.from(dithered));
    for (let i = 0; i < dithered.length; i += 4) {
      expect([16, 244]).toContain(dithered[i]);
    }
    expect(resolvePixelate('news').dither).toBe(true);
  });

  it('联系表布局：列数与行数、单元格坐标与文字对比色', () => {
    const layout = computeContactSheetLayout(5, {
      cols: 3,
      cellWidth: 200,
      gap: 10,
      padding: 20,
      aspect: '4:3',
      labelSize: 14,
    });
    expect(layout.cols).toBe(3);
    expect(layout.rows).toBe(2);
    expect(layout.thumbHeight).toBe(150);
    expect(layout.labelHeight).toBe(27);
    expect(layout.width).toBe(40 + 600 + 20);
    expect(layout.height).toBe(40 + 2 * (150 + 27) + 10);
    expect(layout.cells).toHaveLength(5);
    expect(layout.cells[0]).toMatchObject({ x: 20, y: 20, w: 200, h: 150 });
    expect(layout.cells[1]).toMatchObject({ x: 230, y: 20 });
    expect(layout.cells[3]).toMatchObject({ x: 20, y: 207 });
    expect(layout.cells[4]).toMatchObject({ x: 230, y: 207 });

    const two = computeContactSheetLayout(2, { cols: 4, cellWidth: 200, gap: 10, padding: 20, aspect: '1:1' });
    expect(two.cols).toBe(2);
    expect(two.width).toBe(40 + 400 + 10);
    expect(two.thumbHeight).toBe(200);
    expect(contrastTextColor('#14171f')).toBe('#f5f7fa');
    expect(contrastTextColor('#ffffff')).toBe('#14213d');
    expect(resolveContactSheet({ cols: 99, cellWidth: 9999 }).cols).toBe(8);
  });
});

describe('watermark frame', () => {
  it('EXIF 文案：相机去重、参数格式化、日期与无 EXIF 回退', () => {
    const caption = buildExifCaption(
      {
        Make: 'SONY',
        Model: 'ILCE-7M4',
        FocalLength: 50,
        FNumber: 1.8,
        ExposureTime: 0.005,
        ISO: 100,
        DateTimeOriginal: new Date(2026, 11, 29, 10, 30),
      },
      'DSC0001.ARW',
    );
    expect(caption).toEqual({
      title: 'SONY ILCE-7M4',
      subtitle: '50mm · f/1.8 · 1/200s · ISO 100',
      footer: '2026.12.29 10:30',
    });

    const canon = buildExifCaption(
      {
        Make: 'Canon',
        Model: 'Canon EOS R5',
        FocalLengthIn35mmFormat: 35,
        FNumber: 2,
        ExposureTime: 2,
        ISOSpeedRatings: [400],
        DateTimeOriginal: '2025-01-02 03:04:05',
      },
      'IMG_0001.JPG',
    );
    expect(canon.title).toBe('Canon EOS R5');
    expect(canon.subtitle).toBe('35mm · f/2 · 2s · ISO 400');
    expect(canon.footer).toBe('2025.01.02 03:04');

    expect(buildExifCaption(null, 'photo.jpg')).toEqual({ title: 'photo', subtitle: '', footer: '' });
    expect(buildExifCaption({}, 'cat.png').title).toBe('cat');
  });

  it('水印边框布局：四种版式尺寸、留白缩放与空文案', () => {
    const text = { title: 'Title', subtitle: 'Subtitle', footer: '' };
    const frame = computeWatermarkFrameLayout(1000, 1000, text, { layout: 'frame', padding: 40, fontScale: 100 });
    expect(frame.padding).toBe(40);
    expect(frame.titleSize).toBe(32);
    expect(frame.subtitleSize).toBe(19);
    expect(frame.lineGap).toBe(10);
    expect(frame.textBlockHeight).toBe(40 + 10 + 24);
    expect(frame.width).toBe(1080);
    expect(frame.height).toBe(40 + 1000 + 24 + 74 + 40);
    expect(frame.imageX).toBe(40);
    expect(frame.imageY).toBe(40);
    expect(frame.textTop).toBe(1064);
    expect(frame.lines.map((l) => l.kind)).toEqual(['title', 'subtitle']);

    const polaroid = computeWatermarkFrameLayout(1000, 1000, text, { layout: 'polaroid', padding: 40 });
    expect(polaroid.width).toBe(1080);
    expect(polaroid.height).toBe(40 + 1000 + 26 + 74 + 60);
    expect(polaroid.textTop).toBe(1066);

    const bar = computeWatermarkFrameLayout(1000, 1000, text, { layout: 'bar', padding: 40 });
    expect(bar.width).toBe(1000);
    expect(bar.height).toBe(1000 + 28 + 74 + 34);
    expect(bar.imageY).toBe(0);
    expect(bar.textTop).toBe(1028);

    const overlay = computeWatermarkFrameLayout(1000, 1000, text, { layout: 'overlay', padding: 40 });
    expect(overlay.width).toBe(1000);
    expect(overlay.height).toBe(1000);
    expect(overlay.textTop).toBe(1000 - 40 - 74);
    expect(overlay.overlayScrimHeight).toBe(Math.round(74 + 88));
    expect(overlay.overlayScrimTop).toBe(1000 - overlay.overlayScrimHeight);

    const empty = computeWatermarkFrameLayout(1000, 1000, { title: '  ' }, { layout: 'frame', padding: 40 });
    expect(empty.lines).toHaveLength(0);
    expect(empty.textBlockHeight).toBe(0);
    expect(empty.height).toBe(1080);

    const small = computeWatermarkFrameLayout(320, 240, { title: 'Hi' }, { padding: 44 });
    expect(small.scale).toBeCloseTo(0.45);
    expect(small.padding).toBe(20);
    expect(small.titleSize).toBe(12);
    expect(small.width).toBe(360);
  });

  it('水印边框预设与参数夹取', () => {
    expect(WATERMARK_FRAME_PRESETS.polaroid.layout).toBe('polaroid');
    expect(resolveWatermarkFramePreset('cinema').layout).toBe('overlay');
    expect(resolveWatermarkFramePreset('cinema', { scrim: 120 }).scrim).toBe(100);
    const clamped = resolveWatermarkFrameOptions({ padding: 999, radius: -5, fontScale: 1, align: 'bogus' as never });
    expect(clamped.padding).toBe(200);
    expect(clamped.radius).toBe(0);
    expect(clamped.fontScale).toBe(40);
    expect(clamped.align).toBe('left');
  });
});

describe('output naming', () => {
  const date = new Date(2026, 11, 29, 8, 5, 0);

  it('模板变量：name / index / date / tool / suffix 与默认保留', () => {
    const tokens = { originalName: 'DSC_0001.ARW', outputName: 'DSC_0001_pixel.png', index: 3, date };
    expect(buildOutputFileName('', tokens)).toBe('DSC_0001_pixel.png');
    expect(buildOutputFileName('   ', tokens)).toBe('DSC_0001_pixel.png');
    expect(buildOutputFileName('{name}_{index}', tokens)).toBe('DSC_0001_03.png');
    expect(buildOutputFileName('{date}_{name}_{tool}', { ...tokens, outputName: 'DSC_0001_compress.jpg' })).toBe(
      '20261229_DSC_0001_compress.jpg',
    );
    expect(buildOutputFileName('out-{suffix}-{index}', tokens)).toBe('out-_pixel-03.png');
    expect(formatBatchDate(date)).toBe('20261229');
    expect(buildOutputFileName('{NAME}-{INDEX}', { ...tokens, index: 123 })).toBe('DSC_0001-123.png');
  });

  it('多文件分片自动追加或按 {part} 替换，非法字符被清理', () => {
    const base = { originalName: 'long.png', outputName: 'long_1.png', index: 1, date };
    expect(buildOutputFileName('{name}_{index}', { ...base, part: 1, totalParts: 3 })).toBe('long_01_01.png');
    expect(buildOutputFileName('{name}_part{part}', { ...base, part: 2, totalParts: 3 })).toBe('long_part02.png');
    expect(buildOutputFileName('{name}', { ...base, part: 1, totalParts: 1 })).toBe('long.png');
    expect(buildOutputFileName('{name}/out:*?', base)).toBe('longout.png');
    expect(buildOutputFileName('///', base)).toBe('image.png');
    expect(sanitizeFileBase('  bad<>name...  ')).toBe('badname');
  });

  it('边界回归：超长名称截断、水印边框超限与 EXIF 异常值', () => {
    expect(sanitizeFileBase('a'.repeat(200))).toHaveLength(120);
    expect(() => computeWatermarkFrameLayout(16384, 1000, { title: 'Overflow' }, { layout: 'frame', padding: 200 })).toThrow();
    const caption = buildExifCaption(
      { Make: 'Nikon', Model: 'Z 6II', FNumber: 0, ExposureTime: -1, ISO: Number.NaN, DateTimeOriginal: 'bad-date' },
      'photo.raw',
    );
    expect(caption.title).toBe('Nikon Z 6II');
    expect(caption.subtitle).toBe('');
    expect(caption.footer).toBe('');
    const tiny = buildOutputFileName('{name}_{index}', { originalName: '.hidden', outputName: 'output.png', index: 0, date });
    expect(tiny).toBe('image_01.png');
  });

  it('防重名：大小写不敏感追加 -2 / -3，多扩展名保留完整后缀', () => {
    const used = new Set<string>();
    expect(uniqueOutputName('photo.jpg', used)).toBe('photo.jpg');
    expect(uniqueOutputName('PHOTO.JPG', used)).toBe('PHOTO-2.JPG');
    expect(uniqueOutputName('photo.jpg', used)).toBe('photo-3.jpg');
    expect(uniqueOutputName('photo.jpg', used)).toBe('photo-4.jpg');
    expect(uniqueOutputName('archive.tar.gz', used)).toBe('archive.tar.gz');
    expect(uniqueOutputName('archive.tar.gz', used)).toBe('archive.tar-2.gz');
    expect(uniqueOutputName('noext', used)).toBe('noext');
    expect(uniqueOutputName('noext', used)).toBe('noext-2');
  });
});

describe('v0.28 tools', () => {
  it('社媒裁剪：平台预设夹取与焦点/缩放取景矩形', () => {
    const opts = resolveSocialCropOptions({ preset: 'bad' as never, focusX: 999, focusY: -5, zoom: 10 });
    expect(opts).toEqual({ preset: 'xhs34', focusX: 100, focusY: 0, zoom: 100 });
    expect(SOCIAL_PRESETS.xhs34).toEqual({ width: 1242, height: 1660 });
    expect(SOCIAL_PRESETS.wechat.height).toBe(383);

    // 2:1 横图裁 3:4 竖图：取景宽度 = 高度 × 0.748
    const left = computeSocialCrop(1000, 500, { preset: 'xhs34', focusX: 0, focusY: 50 });
    expect(left.sy).toBe(0);
    expect(left.sh).toBe(500);
    expect(left.sw).toBeCloseTo(500 * (1242 / 1660), 4);
    expect(left.sx).toBe(0);
    const right = computeSocialCrop(1000, 500, { preset: 'xhs34', focusX: 100, focusY: 50 });
    expect(right.sx).toBeCloseTo(1000 - 500 * (1242 / 1660), 4);

    // 放大 2× 时取景减半，且焦点 100% 贴边
    const zoomed = computeSocialCrop(1000, 500, { preset: 'xhs34', focusX: 100, focusY: 100, zoom: 200 });
    expect(zoomed.sh).toBeCloseTo(250, 4);
    expect(zoomed.sw).toBeCloseTo((500 * (1242 / 1660)) / 2, 4);
    expect(zoomed.sy).toBeCloseTo(250, 4);
    expect(zoomed.sx).toBeCloseTo(1000 - (500 * (1242 / 1660)) / 2, 4);
    // 居中裁切
    const centered = computeSocialCrop(1000, 500, { preset: 'xhs34', focusX: 50, focusY: 50 });
    expect(centered.sx).toBeCloseTo((1000 - 500 * (1242 / 1660)) / 2, 4);
  });

  it('形状头像：透明/描边/留白几何与居中正方形裁剪', () => {
    const clamped = resolveAvatarOptions({ shape: 'star' as never, size: 9999, padding: 30, borderWidth: 20 });
    expect(clamped.shape).toBe('circle');
    expect(clamped.size).toBe(2048);
    expect(clamped.padding + clamped.borderWidth).toBeLessThanOrEqual(35);

    const layout = computeAvatarLayout(1200, 800, { shape: 'squircle', size: 512, padding: 5, borderWidth: 3 });
    expect(layout.padding).toBe(26);
    expect(layout.border).toBe(15);
    expect(layout.inner).toEqual({ x: 41, y: 41, size: 430 });
    expect(layout.crop).toEqual({ sx: 200, sy: 0, sw: 800, sh: 800 });

    const square = computeAvatarLayout(500, 500, { size: 256, padding: 0, borderWidth: 0 });
    expect(square.inner).toEqual({ x: 0, y: 0, size: 256 });
    expect(square.crop).toEqual({ sx: 0, sy: 0, sw: 500, sh: 500 });
  });

  it('文字卡片：画幅高度、字号缩放与折行/截断', () => {
    expect(computeTextCardLayout({ aspect: '1:1' }).height).toBe(1080);
    expect(computeTextCardLayout({ aspect: '4:5' }).height).toBe(1350);
    expect(computeTextCardLayout({ aspect: '3:4' }).height).toBe(1440);
    expect(computeTextCardLayout({ aspect: '9:16' }).height).toBe(1920);
    const layout = computeTextCardLayout({ aspect: '4:5', fontScale: 100 });
    expect(layout).toMatchObject({ width: 1080, titleSize: 95, subtitleSize: 42, footerSize: 27, padding: 92, gap: 40, centerY: 608 });
    expect(resolveTextCardOptions({ fontScale: 999, background: 'weird' as never }).fontScale).toBe(160);
    expect(resolveTextCardOptions({ background: 'weird' as never }).background).toBe('blur');

    const fakeCtx = { measureText: (text: string) => ({ width: text.length * 10 }) } as unknown as CanvasRenderingContext2D;
    expect(wrapTextLines(fakeCtx, 'abcdefghij', 50, 4)).toEqual(['abcde', 'fghij']);
    expect(wrapTextLines(fakeCtx, '第一行\n第二行', 100, 4)).toEqual(['第一行', '第二行']);
    const truncated = wrapTextLines(fakeCtx, 'abcdefghijklmnopqrstuvwxyz', 50, 2);
    expect(truncated).toHaveLength(2);
    expect(truncated[1].endsWith('…')).toBe(true);
    expect(wrapTextLines(fakeCtx, '   ', 50, 2)).toEqual([]);
  });

  it('字符画：网格比例、灰阶映射与反相', () => {
    expect(computeAsciiGrid(1000, 500, 100)).toEqual({ cols: 100, rows: 29 });
    expect(computeAsciiGrid(100, 10000, 999).rows).toBe(1600);
    expect(computeAsciiGrid(100, 100, 1).cols).toBe(10);

    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255,
      255, 255, 255, 255,
      128, 128, 128, 255,
      255, 0, 0, 255,
    ]);
    const normal = pixelToAscii(pixels, 4, 1, { charset: 'classic' });
    expect(normal.lines[0][0]).toBe(' ');
    expect(normal.lines[0][1]).toBe('@');
    expect(normal.lines[0][2]).toBe('+');
    expect(normal.luminance).toEqual([0, 255, 128, 54]);
    const inverted = pixelToAscii(pixels, 4, 1, { charset: 'classic', invert: true });
    expect(inverted.lines[0][0]).toBe('@');
    expect(inverted.lines[0][1]).toBe(' ');
    const blocks = pixelToAscii(pixels, 4, 1, { charset: 'blocks' });
    expect(blocks.lines[0][0]).toBe(' ');
    expect(blocks.lines[0][1]).toBe('█');
  });

  it('重复图检测：dHash 位方向、汉明距离与阈值分组', () => {
    const width = 9;
    const height = 8;
    const make = (fn: (x: number) => number) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const v = fn(x);
          const i = (y * width + x) * 4;
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
          data[i + 3] = 255;
        }
      }
      return data;
    };
    expect(dHashFromPixels(make((x) => x * 20), width, height)).toBe('0000000000000000');
    expect(dHashFromPixels(make((x) => (8 - x) * 20), width, height)).toBe('ffffffffffffffff');

    expect(hammingDistanceHex('ffffffffffffffff', 'fffffffffffffff0')).toBe(4);
    expect(hammingDistanceHex('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(hammingDistanceHex('0000', 'ffff')).toBe(16);
    expect(hammingDistanceHex('zzzz', '0000')).toBe(64);

    const hashes = ['ffffffffffffffff', 'fffffffffffffff0', '0000000000000000', 'ffffffffffffff0f'];
    expect(findSimilarGroups(hashes, 4)).toEqual([{ members: [0, 1, 3], maxDistance: 4 }]);
    expect(findSimilarGroups(hashes, 3)).toEqual([]);
    expect(findSimilarGroups(['ffffffffffffffff', 'ffffffffffffffff', '0000000000000000'], 0)).toEqual([
      { members: [0, 1], maxDistance: 0 },
    ]);
  });
});

