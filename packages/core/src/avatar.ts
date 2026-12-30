import { clamp } from './format';
import { createCanvas, get2d } from './canvas';
import { roundedRectPath } from './grid';

/* ============================================================
   形状头像：圆形 / 圆角方形 / 超椭圆（squircle），支持留白、描边与透明底
   ============================================================ */

export type AvatarShape = 'circle' | 'rounded' | 'squircle';

export const AVATAR_SHAPES: AvatarShape[] = ['circle', 'rounded', 'squircle'];

export const AVATAR_SIZES = [256, 512, 768, 1024];

export interface AvatarOptions {
  shape: AvatarShape;
  /** 输出边长 px */
  size: number;
  /** 图片四周留白（占画布 %）0–25 */
  padding: number;
  /** 外圈描边（占画布 %）0–15 */
  borderWidth: number;
  background: string;
  transparent: boolean;
  borderColor: string;
}

export const DEFAULT_AVATAR: AvatarOptions = {
  shape: 'circle',
  size: 512,
  padding: 0,
  borderWidth: 0,
  background: '#ffffff',
  transparent: true,
  borderColor: '#ffffff',
};

export function resolveAvatarOptions(raw: Partial<AvatarOptions> = {}): AvatarOptions {
  const merged = { ...DEFAULT_AVATAR, ...raw };
  const padding = clamp(Math.round(merged.padding), 0, 25);
  const borderWidth = clamp(Math.round(merged.borderWidth), 0, 15);
  const total = padding + borderWidth;
  return {
    shape: (AVATAR_SHAPES as string[]).includes(merged.shape) ? merged.shape : DEFAULT_AVATAR.shape,
    size: clamp(Math.round(merged.size), 64, 2048),
    padding: total > 35 ? Math.max(0, 35 - borderWidth) : padding,
    borderWidth,
    background: merged.background || DEFAULT_AVATAR.background,
    transparent: Boolean(merged.transparent),
    borderColor: merged.borderColor || DEFAULT_AVATAR.borderColor,
  };
}

/** 超椭圆（n=4）路径，视觉上接近 iOS 图标轮廓。 */
function squirclePath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const exponent = 2 / 4;
  const steps = 180;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const px = cx + Math.sign(cos) * Math.pow(Math.abs(cos), exponent) * rx;
    const py = cy + Math.sign(sin) * Math.pow(Math.abs(sin), exponent) * ry;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export interface AvatarLayout {
  size: number;
  padding: number;
  border: number;
  inner: { x: number; y: number; size: number };
  crop: { sx: number; sy: number; sw: number; sh: number };
}

/** 计算头像布局与源图居中裁剪矩形（供测试与渲染共用）。 */
export function computeAvatarLayout(
  sourceW: number,
  sourceH: number,
  raw: Partial<AvatarOptions> = {},
): AvatarLayout {
  const opts = resolveAvatarOptions(raw);
  const padding = Math.round((opts.size * opts.padding) / 100);
  const border = Math.round((opts.size * opts.borderWidth) / 100);
  const inset = padding + border;
  const innerSize = Math.max(1, opts.size - inset * 2);
  const w = Math.max(1, Math.round(sourceW));
  const h = Math.max(1, Math.round(sourceH));
  const side = Math.min(w, h);
  const crop = {
    sx: (w - side) / 2,
    sy: (h - side) / 2,
    sw: side,
    sh: side,
  };
  return { size: opts.size, padding, border, inner: { x: inset, y: inset, size: innerSize }, crop };
}

export function avatarCanvas(source: HTMLCanvasElement, raw: Partial<AvatarOptions> = {}): HTMLCanvasElement {
  const opts = resolveAvatarOptions(raw);
  const layout = computeAvatarLayout(source.width, source.height, opts);
  const out = createCanvas(layout.size, layout.size);
  const ctx = get2d(out);
  const { size, border, inner, crop } = layout;

  // 1. 形状底色（透明或背景色）
  if (!opts.transparent) {
    ctx.save();
    clipToShape(ctx, 0, 0, size, opts.shape);
    ctx.fillStyle = opts.background;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();
  }

  // 2. 外圈描边（沿形状内缘）
  if (border > 0) {
    ctx.save();
    clipToShape(ctx, 0, 0, size, opts.shape);
    ctx.strokeStyle = opts.borderColor;
    ctx.lineWidth = border;
    ctx.strokeRect(border / 2, border / 2, size - border, size - border);
    ctx.restore();
  }

  // 3. 图片（内形状裁剪 + 居中 cover）
  ctx.save();
  clipToShape(ctx, inner.x, inner.y, inner.size, opts.shape);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, inner.x, inner.y, inner.size, inner.size);
  ctx.restore();

  return out;
}

/** 构造并裁剪到指定形状的路径（不依赖 clip 返回值差异）。 */
function clipToShape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, shape: AvatarShape): void {
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + w / 2, w / 2, w / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    return;
  }
  if (shape === 'rounded') {
    ctx.beginPath();
    ctx.clip(roundedRectPath(x, y, w, w, w * 0.22));
    return;
  }
  squirclePath(ctx, x, y, w, w);
  ctx.clip();
}
