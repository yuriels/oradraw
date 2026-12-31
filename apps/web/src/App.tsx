import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRoute } from './router';
import { useI18n } from './i18n';
import { useTheme, type Theme } from './theme';
import { CATEGORIES, TOOLS, TOOL_MAP, isToolId, type ToolId } from './tools';
import { Icon } from './components/Icon';
import { takeHandoff } from './lib/handoff';
import { getDesktopBridge, isDesktopApp } from './lib/desktop';
import { getScrollbarMode, setScrollbarMode, type ScrollbarMode } from './lib/scrollbar';
import { getMarqueeTone, setMarqueeTone, type MarqueeTone } from './lib/marquee';
import Home from './pages/Home';
import License from './pages/License';
import AboutUpdate from './pages/AboutUpdate';

const CompressPage = lazy(() => import('./pages/Compress'));
const ResizePage = lazy(() => import('./pages/Resize'));
const GridPage = lazy(() => import('./pages/Grid'));
const CropPage = lazy(() => import('./pages/Crop'));
const WatermarkPage = lazy(() => import('./pages/Watermark'));
const CollagePage = lazy(() => import('./pages/Collage'));
const DiffPage = lazy(() => import('./pages/Diff'));
const ConvertPage = lazy(() => import('./pages/Convert'));
const GifPage = lazy(() => import('./pages/Gif'));
const SvgPage = lazy(() => import('./pages/Svg'));
const IcoPage = lazy(() => import('./pages/Ico'));
const Base64Page = lazy(() => import('./pages/Base64'));
const QrPage = lazy(() => import('./pages/Qr'));
const PickerPage = lazy(() => import('./pages/ColorPicker'));
const PalettePage = lazy(() => import('./pages/Palette'));
const OcrPage = lazy(() => import('./pages/Ocr'));
const PdfPage = lazy(() => import('./pages/Pdf'));
const ExifPage = lazy(() => import('./pages/Exif'));
const AiCutoutPage = lazy(() => import('./pages/AiCutout'));
const AiUpscalePage = lazy(() => import('./pages/AiUpscale'));
const FiltersPage = lazy(() => import('./pages/Filters'));
const MosaicPage = lazy(() => import('./pages/Mosaic'));
const FramePage = lazy(() => import('./pages/Frame'));
const SlicePage = lazy(() => import('./pages/Slice'));
const HistogramPage = lazy(() => import('./pages/Histogram'));
const BeautifyPage = lazy(() => import('./pages/Beautify'));
const HealPage = lazy(() => import('./pages/Heal'));
const LocalAdjustPage = lazy(() => import('./pages/LocalAdjust'));
const EnhancePage = lazy(() => import('./pages/Enhance'));
const PerspectivePage = lazy(() => import('./pages/Perspective'));
const IdPhotoPage = lazy(() => import('./pages/IdPhoto'));
const BokehPage = lazy(() => import('./pages/Bokeh'));
const ProductShotPage = lazy(() => import('./pages/ProductShot'));
const RecolorPage = lazy(() => import('./pages/Recolor'));
const LiquifyPage = lazy(() => import('./pages/Liquify'));
const ColorMatchPage = lazy(() => import('./pages/ColorMatch'));
const RedEyePage = lazy(() => import('./pages/RedEye'));
const AnnotatePage = lazy(() => import('./pages/Annotate'));
const DuotonePage = lazy(() => import('./pages/Duotone'));
const MattePage = lazy(() => import('./pages/Matte'));
const InpaintPage = lazy(() => import('./pages/Inpaint'));
const ClarityPage = lazy(() => import('./pages/Clarity'));
const ColorizePage = lazy(() => import('./pages/Colorize'));
const AnimePage = lazy(() => import('./pages/Anime'));
const RestorePage = lazy(() => import('./pages/Restore'));
const CurvesPage = lazy(() => import('./pages/Curves'));
const WhiteBalancePage = lazy(() => import('./pages/WhiteBalance'));
const HslPage = lazy(() => import('./pages/Hsl'));
const VignettePage = lazy(() => import('./pages/Vignette'));
const GlowPage = lazy(() => import('./pages/Glow'));
const MockupPage = lazy(() => import('./pages/Mockup'));
const MotionBlurPage = lazy(() => import('./pages/MotionBlur'));
const ArtPage = lazy(() => import('./pages/Art'));
const PixelatePage = lazy(() => import('./pages/Pixelate'));
const ContactSheetPage = lazy(() => import('./pages/ContactSheet'));
const WatermarkFramePage = lazy(() => import('./pages/WatermarkFrame'));
const SocialCropPage = lazy(() => import('./pages/SocialCrop'));
const AsciiPage = lazy(() => import('./pages/Ascii'));
const DuplicatePage = lazy(() => import('./pages/Duplicate'));

function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" fill="var(--primary)" />
      <path d="M12 20V12h8M44 12h8v8M52 44v8h-8M20 52h-8v-8" fill="none" stroke="var(--primary-fg)" strokeWidth="3" />
      <rect x="20" y="20" width="24" height="24" fill="none" stroke="var(--primary-fg)" strokeWidth="3" />
      <rect x="26" y="26" width="12" height="12" fill="var(--yellow)" />
    </svg>
  );
}

function ToolView({ id, files }: { id: ToolId; files: File[] }) {
  switch (id) {
    case 'compress':
      return <CompressPage initialFiles={files} />;
    case 'resize':
      return <ResizePage initialFiles={files} />;
    case 'grid':
      return <GridPage initialFiles={files} />;
    case 'crop':
      return <CropPage initialFiles={files} />;
    case 'watermark':
      return <WatermarkPage initialFiles={files} />;
    case 'collage':
      return <CollagePage initialFiles={files} />;
    case 'diff':
      return <DiffPage initialFiles={files} />;
    case 'convert':
      return <ConvertPage initialFiles={files} />;
    case 'gif':
      return <GifPage initialFiles={files} />;
    case 'svg':
      return <SvgPage initialFiles={files} />;
    case 'ico':
      return <IcoPage initialFiles={files} />;
    case 'base64':
      return <Base64Page initialFiles={files} />;
    case 'qr':
      return <QrPage initialFiles={files} />;
    case 'picker':
      return <PickerPage />;
    case 'palette':
      return <PalettePage initialFiles={files} />;
    case 'ocr':
      return <OcrPage initialFiles={files} />;
    case 'pdf':
      return <PdfPage initialFiles={files} />;
    case 'exif':
      return <ExifPage initialFiles={files} />;
    case 'ai-cutout':
      return <AiCutoutPage initialFiles={files} />;
    case 'ai-upscale':
      return <AiUpscalePage initialFiles={files} />;
    case 'filters':
      return <FiltersPage initialFiles={files} />;
    case 'mosaic':
      return <MosaicPage initialFiles={files} />;
    case 'frame':
      return <FramePage initialFiles={files} />;
    case 'slice':
      return <SlicePage initialFiles={files} />;
    case 'histogram':
      return <HistogramPage initialFiles={files} />;
    case 'beautify':
      return <BeautifyPage initialFiles={files} />;
    case 'heal':
      return <HealPage initialFiles={files} />;
    case 'local-adjust':
      return <LocalAdjustPage initialFiles={files} />;
    case 'enhance':
      return <EnhancePage initialFiles={files} />;
    case 'perspective':
      return <PerspectivePage initialFiles={files} />;
    case 'id-photo':
      return <IdPhotoPage initialFiles={files} />;
    case 'bokeh':
      return <BokehPage initialFiles={files} />;
    case 'product-shot':
      return <ProductShotPage initialFiles={files} />;
    case 'recolor':
      return <RecolorPage initialFiles={files} />;
    case 'liquify':
      return <LiquifyPage initialFiles={files} />;
    case 'color-match':
      return <ColorMatchPage initialFiles={files} />;
    case 'red-eye':
      return <RedEyePage initialFiles={files} />;
    case 'annotate':
      return <AnnotatePage initialFiles={files} />;
    case 'duotone':
      return <DuotonePage initialFiles={files} />;
    case 'matte':
      return <MattePage initialFiles={files} />;
    case 'inpaint':
      return <InpaintPage initialFiles={files} />;
    case 'clarity':
      return <ClarityPage initialFiles={files} />;
    case 'colorize':
      return <ColorizePage initialFiles={files} />;
    case 'anime':
      return <AnimePage initialFiles={files} />;
    case 'restore':
      return <RestorePage initialFiles={files} />;
    case 'curves':
      return <CurvesPage initialFiles={files} />;
    case 'white-balance':
      return <WhiteBalancePage initialFiles={files} />;
    case 'hsl':
      return <HslPage initialFiles={files} />;
    case 'vignette':
      return <VignettePage initialFiles={files} />;
    case 'glow':
      return <GlowPage initialFiles={files} />;
    case 'mockup':
      return <MockupPage initialFiles={files} />;
    case 'motion-blur':
      return <MotionBlurPage initialFiles={files} />;
    case 'art':
      return <ArtPage initialFiles={files} />;
    case 'pixelate':
      return <PixelatePage initialFiles={files} />;
    case 'contact-sheet':
      return <ContactSheetPage initialFiles={files} />;
    case 'watermark-frame':
      return <WatermarkFramePage initialFiles={files} />;
    case 'social-crop':
      return <SocialCropPage initialFiles={files} />;
    case 'ascii':
      return <AsciiPage initialFiles={files} />;
    case 'duplicate':
      return <DuplicatePage initialFiles={files} />;
  }
}

const THEME_OPTIONS: {
  id: Theme;
  icon: 'sun' | 'moon' | 'glass' | 'neu';
  labelKey: 'theme.light' | 'theme.dark' | 'theme.glass' | 'theme.neumorphism';
}[] = [
  { id: 'light', icon: 'sun', labelKey: 'theme.light' },
  { id: 'dark', icon: 'moon', labelKey: 'theme.dark' },
  { id: 'glass', icon: 'glass', labelKey: 'theme.glass' },
  { id: 'neumorphism', icon: 'neu', labelKey: 'theme.neumorphism' },
];

export default function App() {
  const { t, lang, setLang, toggleLang } = useI18n();
  const desktop = isDesktopApp();
  const { theme, setTheme } = useTheme();
  const [route, rawNavigate] = useRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [scrollbarMode, setScrollbarModeState] = useState<ScrollbarMode>(() => (desktop ? getScrollbarMode() : 'hidden'));
  const [marqueeTone, setMarqueeToneState] = useState<MarqueeTone>(() => getMarqueeTone());
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<File[]>([]);

  const navigate = useCallback(
    (next: string) => {
      pendingRef.current = takeHandoff();
      setMenuOpen(false);
      rawNavigate(next);
    },
    [rawNavigate],
  );

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }, [route]);

  // 桌面原生菜单栏联动：导航、添加图片、主题与语言切换
  useEffect(() => {
    if (!desktop) return;
    const bridge = getDesktopBridge();
    if (!bridge?.onMenuAction) return;
    const off = bridge.onMenuAction((action) => {
      if (action === 'home') {
        navigate('/');
      } else if (action === 'about') {
        navigate('/about');
      } else if (action === 'license') {
        navigate('/license');
      } else if (action === 'add-images') {
        navigate('/');
        window.setTimeout(() => document.querySelector<HTMLElement>('.b-drop .dropzone')?.click(), 240);
      } else if (action.startsWith('open:')) {
        const id = action.slice('open:'.length);
        if (isToolId(id)) navigate(`/${id}`);
      } else if (action.startsWith('theme:')) {
        const next = action.slice('theme:'.length);
        if (next === 'light' || next === 'dark' || next === 'glass' || next === 'neumorphism') {
          setTheme(next);
        }
      } else if (action.startsWith('lang:')) {
        const next = action.slice('lang:'.length);
        if (next === 'zh' || next === 'en') setLang(next);
      } else if (action === 'scrollbar:hidden' || action === 'scrollbar:visible') {
        const next: ScrollbarMode = action === 'scrollbar:visible' ? 'visible' : 'hidden';
        setScrollbarMode(next);
        setScrollbarModeState(next);
      } else if (action === 'marquee:dark' || action === 'marquee:light') {
        const next: MarqueeTone = action === 'marquee:light' ? 'light' : 'dark';
        setMarqueeTone(next);
        setMarqueeToneState(next);
      }
    });
    return typeof off === 'function' ? off : undefined;
  }, [desktop, navigate, setTheme, setLang]);

  useEffect(() => {
    if (!desktop) return;
    const nav = CATEGORIES.map((category) => ({
      label: t(category.labelKey),
      tools: TOOLS.filter((tool) => tool.category === category.id).map((tool) => ({
        id: tool.id,
        label: t(tool.nameKey),
      })),
    }));
    getDesktopBridge()?.reportMenuState?.({ theme, lang, scrollbar: scrollbarMode, marquee: marqueeTone, nav });
  }, [desktop, theme, lang, scrollbarMode, marqueeTone, t]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setThemeMenuOpen(false);
    };
    const onDown = (event: MouseEvent) => {
      if (!themeMenuRef.current?.contains(event.target as Node)) setThemeMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [themeMenuOpen]);

  const toolId = route.length > 1 ? route.slice(1) : '';
  const tool = isToolId(toolId) ? TOOL_MAP[toolId] : null;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'is-open' : ''}`} aria-label={t('nav.tools')} aria-hidden={!menuOpen}>
        <a
          className="brand"
          href="#/"
          onClick={(event) => {
            event.preventDefault();
            navigate('/');
          }}
        >
          <BrandMark />
          <span className="brand-text">
            <span className="brand-name">Oradraw</span>
            <span className="mono brand-sub">{t('app.tagline')}</span>
          </span>
        </a>

        <nav className="nav">
          <a
            className={`nav-item nav-home ${route === '/' ? 'is-active' : ''}`}
            href="#/"
            onClick={(event) => {
              event.preventDefault();
              navigate('/');
            }}
          >
            <Icon name="grid" size={16} />
            <span>{t('nav.home')}</span>
            <span className="nav-index mono">00</span>
          </a>
          {CATEGORIES.map((category) => (
            <div className="nav-group" key={category.id}>
              <div className="nav-group-label mono">{t(category.labelKey)}</div>
              {TOOLS.filter((item) => item.category === category.id).map((item) => (
                <a
                  key={item.id}
                  className={`nav-item ${route === `/${item.id}` ? 'is-active' : ''}`}
                  href={`#/${item.id}`}
                  onClick={(event) => {
                    event.preventDefault();
                    navigate(`/${item.id}`);
                  }}
                >
                  <Icon name={item.icon} size={16} />
                  <span>{t(item.nameKey)}</span>
                  <span className="nav-index mono">{item.index}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <p className="sidebar-note">
            <Icon name="info" size={13} />
            <span>{t(desktop ? 'nav.footerDesktop' : 'nav.footer')}</span>
          </p>
          <a
            className={`nav-item sidebar-license ${route === '/about' ? 'is-active' : ''}`}
            href="#/about"
            onClick={(event) => {
              event.preventDefault();
              navigate('/about');
            }}
          >
            <Icon name="info" size={14} />
            <span>{t('nav.about')}</span>
            <span className="nav-index mono">i</span>
          </a>
          <a
            className={`nav-item sidebar-license ${route === '/license' ? 'is-active' : ''}`}
            href="#/license"
            onClick={(event) => {
              event.preventDefault();
              navigate('/license');
            }}
          >
            <Icon name="file" size={14} />
            <span>{t('nav.license')}</span>
            <span className="nav-index mono">§</span>
          </a>
          <span className="mono">{t(desktop ? 'nav.versionDesktop' : 'nav.version')}</span>
        </div>
      </aside>

      {menuOpen ? <button type="button" className="sidebar-backdrop" aria-label={t('nav.close')} onClick={() => setMenuOpen(false)} /> : null}

      <div className="app-main">
        <header className="topbar">
          <button type="button" className="icon-btn topbar-menu" onClick={() => setMenuOpen(true)} aria-label={t('nav.menu')}>
            <Icon name="menu" size={20} />
          </button>
          <a
            className="topbar-brand"
            href="#/"
            onClick={(event) => {
              event.preventDefault();
              navigate('/');
            }}
          >
            <BrandMark size={24} />
            <span>Oradraw</span>
          </a>
          <div className="topbar-title">
            <span className="mono">
              {desktop ? '' : 'ORADRAW / '}
              {tool ? `${tool.index} ${t(tool.nameKey)}` : route === '/' ? t('nav.home') : route === '/about' ? t('nav.about') : route === '/license' ? t('nav.license') : '404'}
            </span>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={toggleLang} aria-label={t('nav.language')}>
              <Icon name="globe" size={16} />
              <span className="mono">{lang === 'zh' ? 'EN' : '中'}</span>
            </button>
            <div className="theme-menu-wrap" ref={themeMenuRef}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setThemeMenuOpen((open) => !open)}
                aria-label={t('nav.themeNow', { name: t(THEME_OPTIONS.find((item) => item.id === theme)?.labelKey ?? 'theme.light') })}
                aria-haspopup="menu"
                aria-expanded={themeMenuOpen}
              >
                <Icon
                  name={
                    theme === 'dark'
                      ? 'moon'
                      : theme === 'glass'
                        ? 'glass'
                        : theme === 'neumorphism'
                          ? 'neu'
                          : 'sun'
                  }
                  size={18}
                />
              </button>
              {themeMenuOpen ? (
                <div className="theme-menu" role="menu" aria-label={t('theme.menu')}>
                  <span className="theme-menu-label mono">{t('theme.menu')}</span>
                  {THEME_OPTIONS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={theme === item.id}
                      className={`theme-item ${theme === item.id ? 'is-active' : ''}`}
                      onClick={() => {
                        setTheme(item.id);
                        setThemeMenuOpen(false);
                      }}
                    >
                      <Icon name={item.icon} size={15} />
                      <span>{t(item.labelKey)}</span>
                      {theme === item.id ? <Icon name="check" size={14} /> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="app-content">
          {route === '/' ? (
            <Home navigate={navigate} />
          ) : route === '/about' ? (
            <AboutUpdate navigate={navigate} />
          ) : route === '/license' ? (
            <License />
          ) : tool ? (
            <Suspense
              fallback={
                <div className="route-loading">
                  <span className="spinner spinner-lg" aria-hidden="true" />
                </div>
              }
            >
              <ToolView id={tool.id} files={pendingRef.current} />
            </Suspense>
          ) : (
            <div className="not-found panel">
              <span className="mono">404</span>
              <h1>页面不存在</h1>
              <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
                <Icon name="arrowRight" size={16} />
                {t('nav.home')}
              </button>
            </div>
          )}
        </main>

        {desktop ? null : (
          <footer className="app-footer">
            <div className="app-footer-left">
              <span className="mono">ORADRAW · v0.29.2 · {t('common.localBadge')}</span>
              <a
                className="mono app-footer-link"
                href="#/about"
                onClick={(event) => {
                  event.preventDefault();
                  navigate('/about');
                }}
              >
                {t('nav.about')}
              </a>
              <a
                className="mono app-footer-link"
                href="#/license"
                onClick={(event) => {
                  event.preventDefault();
                  navigate('/license');
                }}
              >
                {t('nav.license')}
              </a>
            </div>
            <span className="home-oss-thanks app-footer-thanks mono">
              <i aria-hidden="true" />
              {t('home.stackThanks')}
              <em>THANK YOU</em>
            </span>
          </footer>
        )}
      </div>
    </div>
  );
}
