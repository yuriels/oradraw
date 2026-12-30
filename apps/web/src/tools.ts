import type { I18nKey } from './i18n';
import type { IconName } from './components/Icon';

export type ToolId =
  | 'compress'
  | 'resize'
  | 'grid'
  | 'crop'
  | 'watermark'
  | 'collage'
  | 'diff'
  | 'convert'
  | 'gif'
  | 'svg'
  | 'ico'
  | 'base64'
  | 'qr'
  | 'picker'
  | 'palette'
  | 'ocr'
  | 'pdf'
  | 'exif'
  | 'ai-cutout'
  | 'ai-upscale'
  | 'filters'
  | 'mosaic'
  | 'frame'
  | 'slice'
  | 'histogram'
  | 'beautify'
  | 'heal'
  | 'local-adjust'
  | 'enhance'
  | 'perspective'
  | 'id-photo'
  | 'bokeh'
  | 'product-shot'
  | 'recolor'
  | 'liquify'
  | 'color-match'
  | 'red-eye'
  | 'annotate'
  | 'duotone'
  | 'matte'
  | 'inpaint'
  | 'clarity'
  | 'colorize'
  | 'anime'
  | 'restore'
  | 'curves'
  | 'white-balance'
  | 'hsl'
  | 'vignette'
  | 'glow'
  | 'mockup'
  | 'motion-blur'
  | 'art'
  | 'pixelate'
  | 'contact-sheet'
  | 'watermark-frame'
  | 'social-crop'
  | 'ascii'
  | 'duplicate';
export type CategoryId = 'compress' | 'size' | 'edit' | 'format' | 'color' | 'docs' | 'ai' | 'retouch';

export interface ToolMeta {
  id: ToolId;
  index: string;
  icon: IconName;
  category: CategoryId;
  nameKey: I18nKey;
  descKey: I18nKey;
  /** 开源栈标签 */
  stack: string;
}

export const TOOLS: ToolMeta[] = [
  {
    id: 'compress',
    index: '01',
    icon: 'compress',
    category: 'compress',
    nameKey: 'tool.compress.name',
    descKey: 'tool.compress.desc',
    stack: 'MozJPEG · OxiPNG · libwebp · libavif',
  },
  {
    id: 'resize',
    index: '02',
    icon: 'resize',
    category: 'size',
    nameKey: 'tool.resize.name',
    descKey: 'tool.resize.desc',
    stack: 'pica',
  },
  {
    id: 'grid',
    index: '03',
    icon: 'grid',
    category: 'size',
    nameKey: 'tool.grid.name',
    descKey: 'tool.grid.desc',
    stack: 'Canvas · fflate',
  },
  {
    id: 'crop',
    index: '04',
    icon: 'crop',
    category: 'size',
    nameKey: 'tool.crop.name',
    descKey: 'tool.crop.desc',
    stack: 'Cropper.js',
  },
  {
    id: 'watermark',
    index: '05',
    icon: 'watermark',
    category: 'edit',
    nameKey: 'tool.watermark.name',
    descKey: 'tool.watermark.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'collage',
    index: '06',
    icon: 'collage',
    category: 'edit',
    nameKey: 'tool.collage.name',
    descKey: 'tool.collage.desc',
    stack: 'Canvas 2D · fflate',
  },
  {
    id: 'diff',
    index: '07',
    icon: 'diff',
    category: 'edit',
    nameKey: 'tool.diff.name',
    descKey: 'tool.diff.desc',
    stack: 'pixelmatch',
  },
  {
    id: 'convert',
    index: '08',
    icon: 'convert',
    category: 'format',
    nameKey: 'tool.convert.name',
    descKey: 'tool.convert.desc',
    stack: 'jSquash · heic2any · canvg',
  },
  {
    id: 'gif',
    index: '09',
    icon: 'gif',
    category: 'format',
    nameKey: 'tool.gif.name',
    descKey: 'tool.gif.desc',
    stack: 'gifuct-js · gifenc',
  },
  {
    id: 'svg',
    index: '10',
    icon: 'svg',
    category: 'format',
    nameKey: 'tool.svg.name',
    descKey: 'tool.svg.desc',
    stack: 'SVGO · canvg',
  },
  {
    id: 'ico',
    index: '11',
    icon: 'ico',
    category: 'format',
    nameKey: 'tool.ico.name',
    descKey: 'tool.ico.desc',
    stack: 'Canvas · ICO',
  },
  {
    id: 'base64',
    index: '12',
    icon: 'base64',
    category: 'format',
    nameKey: 'tool.base64.name',
    descKey: 'tool.base64.desc',
    stack: 'FileReader · Canvas',
  },
  {
    id: 'qr',
    index: '13',
    icon: 'qr',
    category: 'format',
    nameKey: 'tool.qr.name',
    descKey: 'tool.qr.desc',
    stack: 'qr-code-styling · jsQR',
  },
  {
    id: 'picker',
    index: '14',
    icon: 'picker',
    category: 'color',
    nameKey: 'tool.picker.name',
    descKey: 'tool.picker.desc',
    stack: 'Pickr · color.js',
  },
  {
    id: 'palette',
    index: '15',
    icon: 'palette',
    category: 'color',
    nameKey: 'tool.palette.name',
    descKey: 'tool.palette.desc',
    stack: 'ColorThief · color.js',
  },
  {
    id: 'ocr',
    index: '16',
    icon: 'ocr',
    category: 'docs',
    nameKey: 'tool.ocr.name',
    descKey: 'tool.ocr.desc',
    stack: 'Tesseract.js',
  },
  {
    id: 'pdf',
    index: '17',
    icon: 'pdf',
    category: 'docs',
    nameKey: 'tool.pdf.name',
    descKey: 'tool.pdf.desc',
    stack: 'pdf-lib · PDF.js',
  },
  {
    id: 'exif',
    index: '18',
    icon: 'exif',
    category: 'docs',
    nameKey: 'tool.exif.name',
    descKey: 'tool.exif.desc',
    stack: 'exifr · piexifjs',
  },
  {
    id: 'ai-cutout',
    index: '19',
    icon: 'aiCutout',
    category: 'ai',
    nameKey: 'tool.aiCutout.name',
    descKey: 'tool.aiCutout.desc',
    stack: 'Transformers.js · ORMBg · MODNet',
  },
  {
    id: 'ai-upscale',
    index: '20',
    icon: 'aiUpscale',
    category: 'ai',
    nameKey: 'tool.aiUpscale.name',
    descKey: 'tool.aiUpscale.desc',
    stack: 'Transformers.js · Swin2SR',
  },
  {
    id: 'filters',
    index: '21',
    icon: 'filters',
    category: 'edit',
    nameKey: 'tool.filters.name',
    descKey: 'tool.filters.desc',
    stack: 'Canvas 2D · CSS Filters',
  },
  {
    id: 'mosaic',
    index: '22',
    icon: 'mosaic',
    category: 'edit',
    nameKey: 'tool.mosaic.name',
    descKey: 'tool.mosaic.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'frame',
    index: '23',
    icon: 'frame',
    category: 'edit',
    nameKey: 'tool.frame.name',
    descKey: 'tool.frame.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'slice',
    index: '24',
    icon: 'slice',
    category: 'size',
    nameKey: 'tool.slice.name',
    descKey: 'tool.slice.desc',
    stack: 'Canvas 2D · fflate',
  },
  {
    id: 'histogram',
    index: '25',
    icon: 'histogram',
    category: 'color',
    nameKey: 'tool.histogram.name',
    descKey: 'tool.histogram.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'beautify',
    index: '26',
    icon: 'beauty',
    category: 'retouch',
    nameKey: 'tool.beautify.name',
    descKey: 'tool.beautify.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'heal',
    index: '27',
    icon: 'heal',
    category: 'retouch',
    nameKey: 'tool.heal.name',
    descKey: 'tool.heal.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'local-adjust',
    index: '28',
    icon: 'localAdjust',
    category: 'retouch',
    nameKey: 'tool.localAdjust.name',
    descKey: 'tool.localAdjust.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'enhance',
    index: '29',
    icon: 'enhance',
    category: 'retouch',
    nameKey: 'tool.enhance.name',
    descKey: 'tool.enhance.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'perspective',
    index: '30',
    icon: 'perspective',
    category: 'retouch',
    nameKey: 'tool.perspective.name',
    descKey: 'tool.perspective.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'id-photo',
    index: '31',
    icon: 'idPhoto',
    category: 'retouch',
    nameKey: 'tool.idPhoto.name',
    descKey: 'tool.idPhoto.desc',
    stack: 'MODNet · Canvas 2D',
  },
  {
    id: 'bokeh',
    index: '32',
    icon: 'bokeh',
    category: 'retouch',
    nameKey: 'tool.bokeh.name',
    descKey: 'tool.bokeh.desc',
    stack: 'MODNet · Canvas 2D',
  },
  {
    id: 'product-shot',
    index: '33',
    icon: 'productShot',
    category: 'retouch',
    nameKey: 'tool.productShot.name',
    descKey: 'tool.productShot.desc',
    stack: 'MODNet · Canvas 2D',
  },
  {
    id: 'recolor',
    index: '34',
    icon: 'recolor',
    category: 'retouch',
    nameKey: 'tool.recolor.name',
    descKey: 'tool.recolor.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'liquify',
    index: '35',
    icon: 'liquify',
    category: 'retouch',
    nameKey: 'tool.liquify.name',
    descKey: 'tool.liquify.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'color-match',
    index: '36',
    icon: 'colorMatch',
    category: 'retouch',
    nameKey: 'tool.colorMatch.name',
    descKey: 'tool.colorMatch.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'red-eye',
    index: '37',
    icon: 'redEye',
    category: 'retouch',
    nameKey: 'tool.redEye.name',
    descKey: 'tool.redEye.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'annotate',
    index: '38',
    icon: 'annotate',
    category: 'retouch',
    nameKey: 'tool.annotate.name',
    descKey: 'tool.annotate.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'duotone',
    index: '39',
    icon: 'duotone',
    category: 'retouch',
    nameKey: 'tool.duotone.name',
    descKey: 'tool.duotone.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'matte',
    index: '40',
    icon: 'matte',
    category: 'retouch',
    nameKey: 'tool.matte.name',
    descKey: 'tool.matte.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'inpaint',
    index: '41',
    icon: 'inpaint',
    category: 'retouch',
    nameKey: 'tool.inpaint.name',
    descKey: 'tool.inpaint.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'clarity',
    index: '42',
    icon: 'clarity',
    category: 'retouch',
    nameKey: 'tool.clarity.name',
    descKey: 'tool.clarity.desc',
    stack: 'Real-ESRGAN · pica',
  },
  {
    id: 'colorize',
    index: '43',
    icon: 'colorize',
    category: 'retouch',
    nameKey: 'tool.colorize.name',
    descKey: 'tool.colorize.desc',
    stack: 'DDColor · Canvas 2D',
  },
  {
    id: 'anime',
    index: '44',
    icon: 'anime',
    category: 'retouch',
    nameKey: 'tool.anime.name',
    descKey: 'tool.anime.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'restore',
    index: '45',
    icon: 'restore',
    category: 'retouch',
    nameKey: 'tool.restore.name',
    descKey: 'tool.restore.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'curves',
    index: '46',
    icon: 'curves',
    category: 'retouch',
    nameKey: 'tool.curves.name',
    descKey: 'tool.curves.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'white-balance',
    index: '47',
    icon: 'whiteBalance',
    category: 'retouch',
    nameKey: 'tool.whiteBalance.name',
    descKey: 'tool.whiteBalance.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'hsl',
    index: '48',
    icon: 'hsl',
    category: 'retouch',
    nameKey: 'tool.hsl.name',
    descKey: 'tool.hsl.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'vignette',
    index: '49',
    icon: 'vignette',
    category: 'retouch',
    nameKey: 'tool.vignette.name',
    descKey: 'tool.vignette.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'glow',
    index: '50',
    icon: 'glow',
    category: 'retouch',
    nameKey: 'tool.glow.name',
    descKey: 'tool.glow.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'mockup',
    index: '51',
    icon: 'mockup',
    category: 'edit',
    nameKey: 'tool.mockup.name',
    descKey: 'tool.mockup.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'motion-blur',
    index: '52',
    icon: 'motionBlur',
    category: 'edit',
    nameKey: 'tool.motionBlur.name',
    descKey: 'tool.motionBlur.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'art',
    index: '53',
    icon: 'art',
    category: 'edit',
    nameKey: 'tool.art.name',
    descKey: 'tool.art.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'pixelate',
    index: '54',
    icon: 'pixelate',
    category: 'edit',
    nameKey: 'tool.pixelate.name',
    descKey: 'tool.pixelate.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'contact-sheet',
    index: '55',
    icon: 'contactSheet',
    category: 'edit',
    nameKey: 'tool.contactSheet.name',
    descKey: 'tool.contactSheet.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'watermark-frame',
    index: '56',
    icon: 'watermarkFrame',
    category: 'edit',
    nameKey: 'tool.watermarkFrame.name',
    descKey: 'tool.watermarkFrame.desc',
    stack: 'Canvas 2D · exifr',
  },
  {
    id: 'social-crop',
    index: '57',
    icon: 'socialCrop',
    category: 'edit',
    nameKey: 'tool.socialCrop.name',
    descKey: 'tool.socialCrop.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'ascii',
    index: '58',
    icon: 'ascii',
    category: 'edit',
    nameKey: 'tool.ascii.name',
    descKey: 'tool.ascii.desc',
    stack: 'Canvas 2D',
  },
  {
    id: 'duplicate',
    index: '59',
    icon: 'duplicate',
    category: 'edit',
    nameKey: 'tool.duplicate.name',
    descKey: 'tool.duplicate.desc',
    stack: 'dHash · Canvas 2D',
  },
];

export const CATEGORIES: { id: CategoryId; labelKey: I18nKey }[] = [
  { id: 'compress', labelKey: 'nav.category.compress' },
  { id: 'size', labelKey: 'nav.category.size' },
  { id: 'edit', labelKey: 'nav.category.edit' },
  { id: 'format', labelKey: 'nav.category.format' },
  { id: 'color', labelKey: 'nav.category.color' },
  { id: 'docs', labelKey: 'nav.category.docs' },
  { id: 'ai', labelKey: 'nav.category.ai' },
  { id: 'retouch', labelKey: 'nav.category.retouch' },
];

export const TOOL_MAP: Record<ToolId, ToolMeta> = TOOLS.reduce(
  (acc, tool) => {
    acc[tool.id] = tool;
    return acc;
  },
  {} as Record<ToolId, ToolMeta>,
);

export function isToolId(value: string): value is ToolId {
  return value in TOOL_MAP;
}
