import { Fragment, useState, type FormEvent } from 'react';
import { useI18n, type I18nKey } from '../i18n';
import { Icon, type IconName } from '../components/Icon';
import { CATEGORIES, TOOLS } from '../tools';
import {
  getDesktopBridge,
  getUpdateSource,
  isDesktopApp,
  setUpdateSource,
  type DesktopUpdateInfo,
} from '../lib/desktop';
import { DEFAULT_UPDATE_SOURCE, checkForUpdatesWeb } from '../lib/update';

const FEATURES: { icon: IconName; title: I18nKey; desc: I18nKey }[] = [
  { icon: 'lock', title: 'aboutApp.featureLocalTitle', desc: 'aboutApp.featureLocalDesc' },
  { icon: 'grid', title: 'aboutApp.featureToolsTitle', desc: 'aboutApp.featureToolsDesc' },
  { icon: 'eye', title: 'aboutApp.featurePreviewTitle', desc: 'aboutApp.featurePreviewDesc' },
  { icon: 'spark', title: 'aboutApp.featureOpenTitle', desc: 'aboutApp.featureOpenDesc' },
];

const STACK: { label: I18nKey; desc: I18nKey }[] = [
  { label: 'aboutApp.stackWeb', desc: 'aboutApp.stackWebDesc' },
  { label: 'aboutApp.stackEngine', desc: 'aboutApp.stackEngineDesc' },
  { label: 'aboutApp.stackDesktop', desc: 'aboutApp.stackDesktopDesc' },
  { label: 'aboutApp.stackLicense', desc: 'aboutApp.stackLicenseDesc' },
];

const ERROR_KEYS: Record<string, I18nKey> = {
  'no-source': 'aboutApp.errNoSource',
  'invalid-source': 'aboutApp.errInvalidSource',
  'not-found': 'aboutApp.errNotFound',
  'rate-limit': 'aboutApp.errRateLimit',
  network: 'aboutApp.errNetwork',
  'invalid-feed': 'aboutApp.errInvalidFeed',
  http: 'aboutApp.errHttp',
};

const APP_VERSION_FALLBACK = '0.29.3';
// 关于页只展示代表项目，完整列表见「开源许可」页面（License.tsx）
const OSS_PROJECTS = ['jSquash', 'pica', 'Cropper.js', 'fflate', 'Tesseract.js', 'pdf-lib', 'Transformers.js', 'ONNX Runtime'];

type UpdateStatus = 'idle' | 'checking' | 'done' | 'error';

export default function AboutUpdate({ navigate }: { navigate: (path: string) => void }) {
  const { t } = useI18n();
  const desktop = isDesktopApp();
  const bridge = getDesktopBridge();
  const version = bridge?.version || APP_VERSION_FALLBACK;

  const [source, setSource] = useState(() => getUpdateSource() || (desktop ? '' : DEFAULT_UPDATE_SOURCE));
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [result, setResult] = useState<DesktopUpdateInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkUpdates = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (checking) return;
    const trimmed = source.trim();
    setUpdateSource(trimmed);
    if (!trimmed) {
      setResult(null);
      setError('no-source');
      setStatus('error');
      return;
    }
    if (!bridge?.checkUpdate && desktop) {
      setResult(null);
      setError('network');
      setStatus('error');
      return;
    }
    setChecking(true);
    setStatus('checking');
    setError(null);
    try {
      const info = bridge?.checkUpdate ? await bridge.checkUpdate({ source: trimmed }) : await checkForUpdatesWeb(trimmed, version);
      if (!info) {
        setResult(null);
        setError('network');
        setStatus('error');
      } else if (info.error) {
        setResult(info);
        setError(info.error);
        setStatus('error');
      } else {
        setResult(info);
        setError(null);
        setStatus('done');
      }
    } catch {
      setResult(null);
      setError('network');
      setStatus('error');
    } finally {
      setChecking(false);
    }
  };

  const errorKey = error ? ERROR_KEYS[error] || 'aboutApp.errNetwork' : null;
  const shortVersion = version.replace(/\.0$/, '');

  return (
    <div className="home about-page about-update-page">
      <header className="about-head">
        <p className="home-kicker">
          <i aria-hidden="true" />
          {t('aboutApp.kicker')}
        </p>
        <h1 className="about-title">{t('aboutApp.title')}</h1>
        {desktop ? null : <p className="about-desc">{t('aboutApp.desc')}</p>}
      </header>

      {desktop ? null : (
        <div className="about-summary">
          <div>
            <b>{TOOLS.length}</b>
            <span>{t('aboutApp.statTools')}</span>
          </div>
          <div>
            <b>{CATEGORIES.length}</b>
            <span>{t('aboutApp.statCategories')}</span>
          </div>
          <div>
            <b>100%</b>
            <span>{t('aboutApp.statLocal')}</span>
          </div>
          <div>
            <b>PWA</b>
            <span>{t('aboutApp.statOffline')}</span>
          </div>
        </div>
      )}

      {desktop ? null : (
        <section className="about-section">
          <div className="about-section-head">
            <span className="mono">01</span>
            <h2>{t('aboutApp.introTitle')}</h2>
          </div>
          <div className="about-intro-card">
            <div className="about-intro-copy">
              <p>{t('aboutApp.introP1')}</p>
              <p>{t('aboutApp.introP2')}</p>
            </div>
            <div className="about-intro-mark" aria-hidden="true">
              <span className="about-intro-mark-ico">
                <Icon name="grid" size={26} />
              </span>
              <span className="mono">ORADRAW</span>
              <strong>v{version}</strong>
            </div>
            <div className="about-intro-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/')}>
                <Icon name="grid" size={15} />
                {t('aboutApp.actionHome')}
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/license')}>
                <Icon name="file" size={15} />
                {t('aboutApp.actionLicense')}
              </button>
            </div>
          </div>
        </section>
      )}

      {desktop ? null : (
        <section className="about-section">
          <div className="about-section-head">
            <span className="mono">02</span>
            <h2>{t('aboutApp.featuresTitle')}</h2>
            <p>{t('aboutApp.featuresSub')}</p>
          </div>
          <div className="about-feature-grid">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="about-feature">
                <span className="about-feature-ico">
                  <Icon name={feature.icon} size={18} />
                </span>
                <h3>{t(feature.title)}</h3>
                <p>{t(feature.desc)}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="about-section">
        <div className="about-section-head">
          <span className="mono">{desktop ? '01' : '03'}</span>
          <h2>{t('aboutApp.stackTitle')}</h2>
          <p>{t('aboutApp.stackSub')}</p>
        </div>
        <ul className="about-list about-stack-list">
          {STACK.map((item) => (
            <li key={item.label} className="about-item about-stack-item">
              <div className="about-item-main">
                <span className="about-item-name">{t(item.label)}</span>
              </div>
              <p className="about-item-use">{t(item.desc)}</p>
            </li>
          ))}
        </ul>
      </section>

      {desktop ? null : (
        <section className="home-oss-section about-oss-section" aria-label={t('home.licenseLink')}>
          <div className="home-oss-head">
            <p className="home-oss-sub">{t('home.stackSub')}</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/license')}>
              <Icon name="file" size={14} />
              {t('home.licenseLink')}
            </button>
          </div>
          <p className="oss-line mono">
            {OSS_PROJECTS.map((name) => (
              <Fragment key={name}>
                <span className="oss-item">{name}</span>{' '}
              </Fragment>
            ))}
          </p>
          <p className="home-oss-thanks mono">
            <i aria-hidden="true" />
            {t('home.stackThanks')}
            <em>THANK YOU</em>
          </p>
        </section>
      )}

      <section className="about-section about-update-section" id="update">
          <div className="about-section-head">
            <span className="mono">{desktop ? '02' : '04'}</span>
            <h2>{t('aboutApp.updateTitle')}</h2>
            <p>{t('aboutApp.updateSub')}</p>
          </div>
          <div className="about-update">
            <div className="about-update-head">
              <span className="about-update-current mono">
                <Icon name="info" size={13} />
                {t('aboutApp.currentVersion', { v: `v${version}` })}
              </span>
              <span className="about-update-platform mono">
                {desktop ? t('aboutApp.platform') : t('aboutApp.platformWeb')}
              </span>
            </div>
            <form className="about-update-form" onSubmit={(event) => void checkUpdates(event)} noValidate>
              <label className="about-update-label mono" htmlFor="update-source">
                {t('aboutApp.sourceLabel')}
              </label>
              <div className="about-update-row">
                <input
                  id="update-source"
                  className="input about-update-input"
                  type="url"
                  inputMode="url"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={t('aboutApp.sourcePlaceholder')}
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                  aria-describedby="update-source-hint"
                />
                <button type="submit" className="btn btn-primary about-update-check" disabled={checking}>
                  <Icon name="refresh" size={15} {...(checking ? { className: 'about-spin' } : {})} />
                  {checking ? t('aboutApp.checking') : t('aboutApp.check')}
                </button>
              </div>
              <p id="update-source-hint" className="about-update-hint">
                {t('aboutApp.updateHint')}
              </p>
            </form>

            {status === 'error' && errorKey ? (
              <div className="about-update-result is-error" data-state="error" role="status" aria-live="polite">
                <span className="about-update-result-icon">
                  <Icon name="alert" size={18} />
                </span>
                <div className="about-update-result-body">
                  <strong>{t(errorKey, { status: result?.status ?? '—' })}</strong>
                </div>
              </div>
            ) : null}

            {status === 'done' && result ? (
              result.hasUpdate ? (
                <div className="about-update-result is-found" data-state="found" role="status" aria-live="polite">
                  <span className="about-update-result-icon">
                    <Icon name="spark" size={18} />
                  </span>
                  <div className="about-update-result-body">
                    <strong>{t('aboutApp.updateFound', { v: `v${result.latestVersion}` })}</strong>
                    <span>
                      {t('aboutApp.updateFoundSub', {
                        current: `v${result.currentVersion}`,
                        latest: `v${result.latestVersion}`,
                      })}
                    </span>
                    {result.announcement ? <p className="about-update-announcement">{result.announcement}</p> : null}
                    {result.source ? (
                      <em className="about-update-source mono">{t('aboutApp.updateSourceTag', { source: result.source })}</em>
                    ) : null}
                  </div>
                  {result.url ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm about-update-action"
                      onClick={() => window.open(result.url, '_blank', 'noopener')}
                    >
                      <Icon name="download" size={14} />
                      {t('aboutApp.updateAction')}
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="about-update-result is-latest" data-state="latest" role="status" aria-live="polite">
                  <span className="about-update-result-icon">
                    <Icon name="check" size={18} />
                  </span>
                  <div className="about-update-result-body">
                    <strong>
                      {t('aboutApp.updateLatest', { v: `v${result.latestVersion || result.currentVersion}` })}
                    </strong>
                    <span>{t('aboutApp.updateLatestSub')}</span>
                    {result.source ? (
                      <em className="about-update-source mono">{t('aboutApp.updateSourceTag', { source: result.source })}</em>
                    ) : null}
                  </div>
                </div>
              )
            ) : null}
          </div>
        </section>

      {desktop ? (
        <footer className="about-desktop-foot">
          <div className="about-desktop-foot-top">
            <span className="mono">
              ORADRAW · v{shortVersion} · {t('common.localBadgeDesktop')}
            </span>
            <nav className="about-desktop-foot-links" aria-label={t('aboutApp.title')}>
              <a className="mono about-desktop-foot-link is-current" href="#/about" aria-current="page">
                {t('nav.about')}
              </a>
              <a
                className="mono about-desktop-foot-link"
                href="#/license"
                onClick={(event) => {
                  event.preventDefault();
                  navigate('/license');
                }}
              >
                {t('nav.license')}
              </a>
            </nav>
          </div>
          <span className="mono about-desktop-foot-oss">
            jSquash · pica · Cropper.js · fflate · Tesseract.js · ONNX Runtime
          </span>
        </footer>
      ) : null}

      {desktop ? <p className="about-note mono">{t('aboutApp.note')}</p> : null}
    </div>
  );
}
