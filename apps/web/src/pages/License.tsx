import { useCallback, useEffect, useState } from 'react';
import { formatBytes } from '@oradraw/core';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import {
  MODEL_PACK_FILE,
  OPTIONAL_MODELS,
  clearOptionalModelCache,
  fetchOptionalManifest,
  isOptionalModelCached,
  manifestModel,
  type OptionalManifest,
  type OptionalModelId,
} from '../lib/optional';

type Text = { zh: string; en: string };
type Lic = 'MIT' | 'Apache-2.0' | 'BSD' | 'ISC' | 'OFL-1.1' | 'LGPL-3.0';

interface Lib {
  name: string;
  url: string;
  license: Lic;
  extra?: string;
  use: Text;
}

const LIBS: Lib[] = [
  {
    name: 'jSquash',
    url: 'https://github.com/jamsinclair/jSquash',
    license: 'Apache-2.0',
    use: { zh: 'JPEG / WebP / AVIF 编码、PNG 无损优化（内含 MozJPEG、libwebp、libavif、oxipng）', en: 'JPEG / WebP / AVIF encoding and lossless PNG optimization (wraps MozJPEG, libwebp, libavif, oxipng)' },
  },
  { name: 'pica', url: 'https://github.com/nodeca/pica', license: 'MIT', use: { zh: '高质量重采样缩放', en: 'High-quality resampling and resizing' } },
  { name: 'ColorThief', url: 'https://github.com/lokesh/color-thief', license: 'MIT', use: { zh: 'MMCQ 主色与配色板提取', en: 'MMCQ dominant color and palette extraction' } },
  { name: 'color.js', url: 'https://github.com/color-js/color.js', license: 'MIT', use: { zh: 'HEX / RGB / HSL / OKLCH 色彩换算', en: 'HEX / RGB / HSL / OKLCH color conversion' } },
  { name: 'Cropper.js', url: 'https://github.com/fengyuanchen/cropperjs', license: 'MIT', use: { zh: '裁剪、旋转与翻转', en: 'Cropping, rotation and flipping' } },
  { name: 'Pickr', url: 'https://github.com/simonwep/pickr', license: 'MIT', use: { zh: '调色面板', en: 'Color adjustment panel' } },
  { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT', use: { zh: 'ZIP 打包', en: 'ZIP packaging' } },
  {
    name: 'heic2any',
    url: 'https://github.com/alexcorvi/heic2any',
    license: 'MIT',
    extra: 'libheif · LGPL-3.0',
    use: { zh: 'HEIC / HEIF 解码（包内 libheif WASM 采用 LGPL-3.0）', en: 'HEIC / HEIF decoding (bundled libheif WASM is LGPL-3.0)' },
  },
  { name: 'canvg', url: 'https://github.com/canvg/canvg', license: 'MIT', use: { zh: 'SVG 光栅化', en: 'SVG rasterization' } },
  { name: 'SVGO', url: 'https://github.com/svg/svgo', license: 'MIT', use: { zh: 'SVG 无损优化', en: 'Lossless SVG optimization' } },
  { name: 'exifr', url: 'https://github.com/MikeKovarik/exifr', license: 'MIT', use: { zh: 'EXIF / GPS 元数据读取', en: 'EXIF / GPS metadata reading' } },
  { name: 'piexifjs', url: 'https://github.com/hMatoba/piexifjs', license: 'MIT', use: { zh: 'JPEG 元数据移除', en: 'JPEG metadata removal' } },
  { name: 'gifuct-js', url: 'https://github.com/matt-way/gifuct-js', license: 'MIT', use: { zh: 'GIF 逐帧解码', en: 'Frame-by-frame GIF decoding' } },
  { name: 'gifenc', url: 'https://github.com/mattdesl/gifenc', license: 'MIT', use: { zh: 'GIF 量化与编码', en: 'GIF quantization and encoding' } },
  { name: 'pixelmatch', url: 'https://github.com/mapbox/pixelmatch', license: 'ISC', use: { zh: '逐像素图片对比', en: 'Pixel-by-pixel image comparison' } },
  { name: 'qr-code-styling', url: 'https://github.com/kozakdenys/qr-code-styling', license: 'MIT', use: { zh: '二维码生成与样式', en: 'QR code generation and styling' } },
  { name: 'jsQR', url: 'https://github.com/cozmo/jsQR', license: 'Apache-2.0', use: { zh: '二维码识别', en: 'QR code scanning' } },
  { name: 'pdf-lib', url: 'https://github.com/Hopding/pdf-lib', license: 'MIT', use: { zh: '图片生成 PDF', en: 'Building PDFs from images' } },
  { name: 'PDF.js', url: 'https://github.com/mozilla/pdf.js', license: 'Apache-2.0', use: { zh: 'PDF 页面渲染', en: 'PDF page rendering' } },
  { name: 'Tesseract.js', url: 'https://github.com/naptha/tesseract.js', license: 'Apache-2.0', use: { zh: 'OCR 文字识别（含 eng / chi_sim 语言包）', en: 'OCR text recognition (with eng / chi_sim language data)' } },
  { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0', use: { zh: 'AI 推理管线（背景移除、图像到图像）', en: 'AI inference pipelines (background removal, image-to-image)' } },
  { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT', use: { zh: '浏览器 WASM 推理运行时', en: 'In-browser WASM inference runtime' } },
  { name: 'ORMbg', url: 'https://github.com/schirrmacher/ormbg', license: 'Apache-2.0', use: { zh: '通用主体抠图模型权重（onnx-community/ormbg-ONNX，q8）', en: 'General subject cutout model weights (onnx-community/ormbg-ONNX, q8)' } },
  { name: 'MODNet', url: 'https://github.com/ZHKKKe/MODNet', license: 'Apache-2.0', use: { zh: '人像抠图模型权重（Xenova/modnet，q8）', en: 'Portrait matting model weights (Xenova/modnet, q8)' } },
  { name: 'Swin2SR', url: 'https://github.com/mv-lab/swin2sr', license: 'Apache-2.0', use: { zh: '2× 超分模型权重（lightweight，q8）', en: '2× super-resolution model weights (lightweight, q8)' } },
  { name: 'React', url: 'https://github.com/facebook/react', license: 'MIT', use: { zh: '界面框架', en: 'UI framework' } },
  { name: 'wasm-feature-detect', url: 'https://github.com/GoogleChromeLabs/wasm-feature-detect', license: 'Apache-2.0', use: { zh: 'WASM 特性检测（jSquash 传递依赖）', en: 'WASM feature detection (transitive dependency of jSquash)' } },
];

const DEV_LIBS: { name: string; license: string }[] = [
  { name: 'Vite', license: 'MIT' },
  { name: '@vitejs/plugin-react', license: 'MIT' },
  { name: 'TypeScript', license: 'Apache-2.0' },
  { name: 'Vitest', license: 'MIT' },
];

const LICENSE_GUIDE: { id: Lic | 'BSD'; title: string; summary: Text }[] = [
  {
    id: 'MIT',
    title: 'MIT',
    summary: { zh: '允许商用、修改与再分发，需保留版权声明与许可声明。', en: 'Allows commercial use, modification and redistribution; keep the copyright and license notice.' },
  },
  {
    id: 'Apache-2.0',
    title: 'Apache-2.0',
    summary: { zh: '允许商用与再分发，需保留声明与 NOTICE 文件，并包含专利授权条款。', en: 'Allows commercial use and redistribution; keep notices and NOTICE files; includes a patent grant.' },
  },
  {
    id: 'BSD',
    title: 'BSD-2 / BSD-3',
    summary: { zh: '允许商用与再分发，需保留版权声明；3-Clause 不得用作者名义背书。', en: 'Allows commercial use and redistribution; keep the copyright notice; 3-Clause forbids author endorsement.' },
  },
  {
    id: 'ISC',
    title: 'ISC',
    summary: { zh: '与 MIT 类似，允许商用与再分发，需保留版权与许可声明。', en: 'Similar to MIT: commercial use and redistribution allowed; keep the copyright and license notice.' },
  },
  {
    id: 'OFL-1.1',
    title: 'SIL OFL 1.1',
    summary: { zh: '字体可免费使用、修改并随软件分发，需保留许可与保留字体名，字体本身不得单独出售。', en: 'Fonts may be used, modified and bundled freely; keep the license and Reserved Font Names; fonts may not be sold by themselves.' },
  },
  {
    id: 'LGPL-3.0',
    title: 'LGPL-3.0',
    summary: { zh: 'heic2any 内嵌的 libheif 采用 LGPL-3.0：可随软件分发，需保留声明并提供对应源码获取途径。', en: 'libheif bundled inside heic2any is LGPL-3.0: redistributable with notices and a way to obtain corresponding source.' },
  },
];

function licTone(license: Lic): string {
  if (license === 'Apache-2.0') return 'is-apache';
  if (license === 'LGPL-3.0') return 'is-lgpl';
  if (license === 'OFL-1.1') return 'is-ofl';
  return 'is-permissive';
}

export default function About() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const pick = (text: Text) => (lang === 'zh' ? text.zh : text.en);
  const groupCount = LICENSE_GUIDE.length;
  const [manifest, setManifest] = useState<OptionalManifest | null>(null);
  const [cached, setCached] = useState<Partial<Record<OptionalModelId, boolean>>>({});
  const [clearing, setClearing] = useState(false);

  const refreshModels = useCallback(async (force = false) => {
    const next = await fetchOptionalManifest(force);
    setManifest(next);
    const entries = await Promise.all(
      OPTIONAL_MODELS.map(async (def) => [def.id, await isOptionalModelCached(def.id)] as const),
    );
    setCached(Object.fromEntries(entries) as Partial<Record<OptionalModelId, boolean>>);
  }, []);

  useEffect(() => {
    void refreshModels(false);
  }, [refreshModels]);

  const anyCached = OPTIONAL_MODELS.some((def) => cached[def.id]);
  const installed = manifest !== null;

  const clearCache = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      const removed = await clearOptionalModelCache();
      toast.push(removed > 0 ? t('about.modelsCleared') : t('about.modelsNothing'), removed > 0 ? 'ok' : 'info');
      await refreshModels(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="home about-page">
      <header className="about-head">
        <p className="home-kicker">
          <i aria-hidden="true" />
          {t('about.kicker')}
        </p>
        <h1 className="about-title">{t('about.title')}</h1>
        <p className="about-desc">{t('about.desc')}</p>
      </header>

      <div className="about-summary">
        <div>
          <b>{LIBS.length}</b>
          <span>{t('about.statLibs')}</span>
        </div>
        <div>
          <b>1</b>
          <span>{t('about.statFonts')}</span>
        </div>
        <div>
          <b>{groupCount}</b>
          <span>{t('about.statLicenses')}</span>
        </div>
      </div>

      <section className="about-section">
        <div className="about-section-head">
          <span className="mono">01</span>
          <h2>{t('about.runtimeTitle')}</h2>
          <p>{t('about.runtimeSub')}</p>
        </div>
        <ul className="about-list">
          {LIBS.map((lib) => (
            <li key={lib.name} className="about-item">
              <div className="about-item-main">
                <span className="about-item-name">{lib.name}</span>
                <span className={`about-lic mono ${licTone(lib.license)}`}>{lib.license}</span>
                {lib.extra ? <span className="about-lic-extra mono">{lib.extra}</span> : null}
              </div>
              <p className="about-item-use">{pick(lib.use)}</p>
              <a className="about-item-link" href={lib.url} target="_blank" rel="noreferrer noopener" aria-label={lib.name}>
                <Icon name="arrowRight" size={14} />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="about-section">
        <div className="about-section-head">
          <span className="mono">02</span>
          <h2>{t('about.fontsTitle')}</h2>
          <p>{t('about.fontsSub')}</p>
        </div>
        <div className="about-font">
          <div className="about-font-main">
            <div className="about-font-head">
              <strong className="about-font-name">{t('about.fontName')}</strong>
              <span className="about-lic mono is-ofl">OFL-1.1</span>
            </div>
            <p className="about-font-use">{t('about.fontUse')}</p>
            <p className="about-font-desc">{t('about.fontDesc')}</p>
          </div>
          <a className="btn btn-outline btn-sm" href="/fonts/OFL-SmileySans.txt" target="_blank" rel="noreferrer noopener">
            <Icon name="file" size={14} />
            {t('about.fontLink')}
          </a>
        </div>
        <p className="about-fallback">{t('about.fontFallback')}</p>
      </section>

      <section className="about-section">
        <div className="about-section-head">
          <span className="mono">03</span>
          <h2>{t('about.licensesTitle')}</h2>
          <p>{t('about.licensesSub')}</p>
        </div>
        <div className="about-lic-grid">
          {LICENSE_GUIDE.map((item) => (
            <article key={item.title} className="about-lic-card">
              <div className="about-lic-card-head">
                <h3 className="mono">{item.title}</h3>
                {item.id !== 'BSD' ? (
                  <span className="about-lic-count mono">
                    {item.id === 'OFL-1.1' || item.id === 'LGPL-3.0' ? 1 : LIBS.filter((lib) => lib.license === item.id).length}
                  </span>
                ) : null}
              </div>
              <p>{pick(item.summary)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="about-section">
        <div className="about-section-head">
          <span className="mono">04</span>
          <h2>{t('about.devTitle')}</h2>
          <p>{t('about.devSub')}</p>
        </div>
        <div className="about-dev">
          {DEV_LIBS.map((item) => (
            <span key={item.name} className="about-dev-item">
              <b>{item.name}</b>
              <em className="mono">{item.license}</em>
            </span>
          ))}
        </div>
      </section>

      <section className="about-section">
        <div className="about-section-head">
          <span className="mono">05</span>
          <h2>{t('about.modelsTitle')}</h2>
          <p>{t('about.modelsSub', { file: MODEL_PACK_FILE })}</p>
        </div>
        <div className="about-models-bar">
          <span className={`about-model-state mono ${installed ? 'is-on' : 'is-off'}`}>
            {installed ? t('about.modelsInstalled') : t('about.modelsMissing')}
          </span>
          <div className="row-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void refreshModels(true)}>
              <Icon name="refresh" size={14} />
              {t('about.modelsRefresh')}
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={clearing || !anyCached} onClick={() => void clearCache()}>
              <Icon name="trash" size={14} />
              {t('about.modelsClear')}
            </button>
          </div>
        </div>
        <p className="about-model-hint">{t('about.modelsPackHint', { file: MODEL_PACK_FILE })}</p>
        <ul className="about-list">
          {OPTIONAL_MODELS.map((def) => {
            const entry = manifestModel(manifest, def.id);
            const onServer = Boolean(entry?.files?.some((file) => file.path === `${def.dir}/${def.file}`));
            const bytes = entry ? entry.files.reduce((sum, file) => sum + file.size, 0) : def.approxBytes;
            return (
              <li key={def.id} className="about-item about-model-item">
                <div className="about-item-main">
                  <span className="about-item-name">{lang === 'zh' ? def.zh : def.en}</span>
                  <span className={`about-lic mono ${def.license.startsWith('BSD') ? 'is-permissive' : 'is-apache'}`}>{def.license}</span>
                  <span className={`about-model-tag mono ${onServer ? 'is-on' : 'is-off'}`}>
                    {onServer ? t('about.modelsInstalled') : t('about.modelsMissing')}
                  </span>
                  {onServer && cached[def.id] ? (
                    <span className="about-model-tag mono is-cache">{t('about.modelsCached')}</span>
                  ) : null}
                  <span className="about-lic-extra mono">{formatBytes(bytes)}</span>
                </div>
                <p className="about-item-use">{lang === 'zh' ? def.useZh : def.useEn}</p>
                <a className="about-item-link" href={def.source} target="_blank" rel="noreferrer noopener" aria-label={def.id}>
                  <Icon name="arrowRight" size={14} />
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <p className="about-note mono">{t('about.note')}</p>
    </div>
  );
}
