import { clamp } from './format';
import { createCanvas, get2d } from './canvas';

/* ============================================================
   文字卡片：适合社媒封面的标题海报（模糊照片/渐变/纯色背景 + 标题排版）
   ============================================================ */

export type TextCardAspect = '1:1' | '4:5' | '3:4' | '9:16';
export type TextCardBackground = 'blur' | 'gradient' | 'solid';
export type TextCardAlign = 'left' | 'center';

export const TEXT_CARD_ASPECTS: TextCardAspect[] = ['1:1', '4:5', '3:4', '9:16'];

const ASPECT_RATIO: Record<TextCardAspect, number> = {
  '1:1': 1,
  '4:5': 5 / 4,
  '3:4': 4 / 3,
  '9:16': 16 / 9,
};

export interface TextCardOptions {
  aspect: TextCardAspect;
  background: TextCardBackground;
  /** 纯色或渐变起始色 */
  color1: string;
  /** 渐变结束色 */
  color2: string;
  /** 渐变角度 0–360 */
  angle: number;
  /** 模糊背景的压暗浓度 0–100 */
  scrim: number;
  textColor: string;
  align: TextCardAlign;
  /** 字号缩放 70–160（%） */
  fontScale: number;
}

export const DEFAULT_TEXT_CARD: TextCardOptions = {
  aspect: '4:5',
  background: 'blur',
  color1: '#0f172a',
  color2: '#475569',
  angle: 135,
  scrim: 44,
  textColor: '#ffffff',
  align: 'left',
  fontScale: 100,
};

export function resolveTextCardOptions(raw: Partial<TextCardOptions> = {}): TextCardOptions {
  const merged = { ...DEFAULT_TEXT_CARD, ...raw };
  return {
    aspect: (TEXT_CARD_ASPECTS as string[]).includes(merged.aspect) ? merged.aspect : DEFAULT_TEXT_CARD.aspect,
    background:
      merged.background === 'gradient' || merged.background === 'solid' ? merged.background : 'blur',
    color1: merged.color1 || DEFAULT_TEXT_CARD.color1,
    color2: merged.color2 || DEFAULT_TEXT_CARD.color2,
    angle: clamp(Math.round(merged.angle), 0, 360),
    scrim: clamp(Math.round(merged.scrim), 0, 100),
    textColor: merged.textColor || DEFAULT_TEXT_CARD.textColor,
    align: merged.align === 'center' ? 'center' : 'left',
    fontScale: clamp(Math.round(merged.fontScale), 70, 160),
  };
}

export interface TextCardText {
  title: string;
  subtitle: string;
  footer: string;
}

export interface TextCardLayout {
  width: number;
  height: number;
  padding: number;
  titleSize: number;
  subtitleSize: number;
  footerSize: number;
  gap: number;
  centerY: number;
  align: TextCardAlign;
}

export const TEXT_CARD_WIDTH = 1080;

export function computeTextCardLayout(raw: Partial<TextCardOptions> = {}): TextCardLayout {
  const opts = resolveTextCardOptions(raw);
  const width = TEXT_CARD_WIDTH;
  const height = Math.round(width * ASPECT_RATIO[opts.aspect]);
  const scale = opts.fontScale / 100;
  const padding = Math.round(width * 0.085);
  const titleSize = clamp(Math.round(width * 0.088 * scale), 44, 180);
  const subtitleSize = Math.max(22, Math.round(titleSize * 0.44));
  const footerSize = Math.max(18, Math.round(titleSize * 0.28));
  return {
    width,
    height,
    padding,
    titleSize,
    subtitleSize,
    footerSize,
    gap: Math.round(titleSize * 0.42),
    centerY: Math.round(height * 0.45),
    align: opts.align,
  };
}

const FONT_STACK = '"Arial", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';

/** 逐字/按词折行，超过 maxLines 时截断并加省略号。 */
export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return [];
  const paragraphs = clean.split('\n');
  const lines: string[] = [];
  let line = '';
  const pushLine = () => {
    if (line.trim()) lines.push(line.trimEnd());
    line = '';
  };
  for (const paragraph of paragraphs) {
    if (lines.length > 0 || line) pushLine();
    const tokens = paragraph.match(/[A-Za-z0-9'’\-_.]+|\s+|[\s\S]/g) ?? [];
    for (const token of tokens) {
    if (!line && !token.trim()) continue;
    if (line && ctx.measureText(line + token).width > maxWidth) pushLine();
    if (!line && !token.trim()) continue;
    if (ctx.measureText(token).width > maxWidth) {
      let chunk = '';
      for (const ch of token) {
        if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    } else {
      line += line ? token : token.trimStart();
    }
    if (lines.length > maxLines) break;
    }
    if (lines.length > maxLines) break;
  }
  pushLine();
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1] ?? '';
  while (last.length > 0 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = last.slice(0, -1);
  }
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

function drawCoverBackground(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  width: number,
  height: number,
): void {
  const scale = Math.max(width / source.width, height / source.height) * 1.12;
  const dw = source.width * scale;
  const dh = source.height * scale;
  ctx.drawImage(source, (width - dw) / 2, (height - dh) / 2, dw, dh);
}

export function renderTextCard(
  source: HTMLCanvasElement,
  text: TextCardText,
  raw: Partial<TextCardOptions> = {},
): HTMLCanvasElement {
  const opts = resolveTextCardOptions(raw);
  const layout = computeTextCardLayout(opts);
  const { width, height, padding, align } = layout;
  const out = createCanvas(width, height);
  const ctx = get2d(out);

  if (opts.background === 'solid') {
    ctx.fillStyle = opts.color1;
    ctx.fillRect(0, 0, width, height);
  } else if (opts.background === 'gradient') {
    const rad = ((opts.angle - 90) * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const reach = Math.max(width, height) / 2;
    const dx = Math.cos(rad) * reach;
    const dy = Math.sin(rad) * reach;
    const gradient = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    gradient.addColorStop(0, opts.color1);
    gradient.addColorStop(1, opts.color2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.save();
    ctx.filter = 'blur(34px)';
    drawCoverBackground(ctx, source, width, height);
    ctx.restore();
    const shade = opts.scrim / 100;
    if (shade > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${shade.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
      gradient.addColorStop(1, `rgba(0, 0, 0, ${Math.min(0.6, shade * 0.8).toFixed(3)})`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }
  }

  const textX = align === 'center' ? width / 2 : padding;
  const textAlign: CanvasTextAlign = align === 'center' ? 'center' : 'left';
  ctx.textAlign = textAlign;
  ctx.textBaseline = 'top';
  const maxWidth = width - padding * 2;

  ctx.font = `700 ${layout.titleSize}px ${FONT_STACK}`;
  const titleLines = wrapTextLines(ctx, text.title, maxWidth, 4);
  ctx.font = `400 ${layout.subtitleSize}px ${FONT_STACK}`;
  const subtitleLines = wrapTextLines(ctx, text.subtitle, maxWidth, 3);

  const titleLineHeight = Math.round(layout.titleSize * 1.18);
  const subtitleLineHeight = Math.round(layout.subtitleSize * 1.48);
  const titleHeight = titleLines.length * titleLineHeight;
  const subtitleHeight = subtitleLines.length > 0 ? layout.gap + subtitleLines.length * subtitleLineHeight : 0;
  const total = titleHeight + subtitleHeight;
  let y = Math.max(padding, Math.round(layout.centerY - total / 2));

  ctx.fillStyle = opts.textColor;
  ctx.font = `700 ${layout.titleSize}px ${FONT_STACK}`;
  for (const line of titleLines) {
    ctx.fillText(line, textX, y);
    y += titleLineHeight;
  }
  if (subtitleLines.length > 0) {
    y += layout.gap;
    ctx.globalAlpha = 0.78;
    ctx.font = `400 ${layout.subtitleSize}px ${FONT_STACK}`;
    for (const line of subtitleLines) {
      ctx.fillText(line, textX, y);
      y += subtitleLineHeight;
    }
    ctx.globalAlpha = 1;
  }

  if (text.footer.trim()) {
    ctx.font = `600 ${layout.footerSize}px ${FONT_STACK}`;
    ctx.globalAlpha = 0.7;
    const footerText = wrapTextLines(ctx, text.footer.trim(), maxWidth, 1)[0] ?? '';
    const footerY = height - padding - layout.footerSize;
    ctx.fillText(footerText, textX, footerY);
    ctx.globalAlpha = 1;
    // 小装饰线
    ctx.fillStyle = opts.textColor;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(align === 'center' ? width / 2 - 26 : padding, footerY - Math.round(layout.footerSize * 0.7), 52, 2);
    ctx.globalAlpha = 1;
  }

  return out;
}
