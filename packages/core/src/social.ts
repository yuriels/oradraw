import { clamp } from './format';
import { createCanvas, get2d } from './canvas';

/* ============================================================
   社媒尺寸裁剪：按平台预设比例与分辨率居中/偏移构图
   ============================================================ */

export type SocialPresetId = 'xhs34' | 'xhs11' | 'douyin' | 'ig45' | 'wechat' | 'x169';

export interface SocialPresetSize {
  width: number;
  height: number;
}

export const SOCIAL_PRESET_IDS: SocialPresetId[] = ['xhs34', 'xhs11', 'douyin', 'ig45', 'wechat', 'x169'];

export const SOCIAL_PRESETS: Record<SocialPresetId, SocialPresetSize> = {
  xhs34: { width: 1242, height: 1660 },
  xhs11: { width: 1080, height: 1080 },
  douyin: { width: 1080, height: 1920 },
  ig45: { width: 1080, height: 1350 },
  wechat: { width: 900, height: 383 },
  x169: { width: 1920, height: 1080 },
};

export interface SocialCropOptions {
  preset: SocialPresetId;
  /** 水平焦点 0–100（0 靠左、50 居中、100 靠右） */
  focusX: number;
  /** 垂直焦点 0–100 */
  focusY: number;
  /** 缩放 100–250（%），越大裁得越紧 */
  zoom: number;
}

export const DEFAULT_SOCIAL_CROP: SocialCropOptions = {
  preset: 'xhs34',
  focusX: 50,
  focusY: 50,
  zoom: 100,
};

export function resolveSocialCropOptions(raw: Partial<SocialCropOptions> = {}): SocialCropOptions {
  const merged = { ...DEFAULT_SOCIAL_CROP, ...raw };
  return {
    preset: (SOCIAL_PRESET_IDS as string[]).includes(merged.preset) ? merged.preset : DEFAULT_SOCIAL_CROP.preset,
    focusX: clamp(Math.round(merged.focusX), 0, 100),
    focusY: clamp(Math.round(merged.focusY), 0, 100),
    zoom: clamp(Math.round(merged.zoom), 100, 250),
  };
}

export interface SocialCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** 计算取景框在源图上的矩形（cover 逻辑 + 焦点偏移 + 缩放）。 */
export function computeSocialCrop(
  sourceW: number,
  sourceH: number,
  raw: Partial<SocialCropOptions> = {},
): SocialCropRect {
  const w = Math.max(1, Math.round(sourceW));
  const h = Math.max(1, Math.round(sourceH));
  const opts = resolveSocialCropOptions(raw);
  const target = SOCIAL_PRESETS[opts.preset];
  const targetAspect = target.width / target.height;
  const sourceAspect = w / h;
  let sw: number;
  let sh: number;
  if (sourceAspect > targetAspect) {
    sh = h;
    sw = h * targetAspect;
  } else {
    sw = w;
    sh = w / targetAspect;
  }
  const zoom = opts.zoom / 100;
  sw /= zoom;
  sh /= zoom;
  sw = Math.min(w, Math.max(1, sw));
  sh = Math.min(h, Math.max(1, sh));
  const maxX = Math.max(0, w - sw);
  const maxY = Math.max(0, h - sh);
  const sx = clamp((maxX * opts.focusX) / 100, 0, maxX);
  const sy = clamp((maxY * opts.focusY) / 100, 0, maxY);
  return { sx, sy, sw, sh };
}

export function socialCropCanvas(source: HTMLCanvasElement, raw: Partial<SocialCropOptions> = {}): HTMLCanvasElement {
  const opts = resolveSocialCropOptions(raw);
  const target = SOCIAL_PRESETS[opts.preset];
  const rect = computeSocialCrop(source.width, source.height, opts);
  const out = createCanvas(target.width, target.height);
  const ctx = get2d(out);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, target.width, target.height);
  return out;
}
