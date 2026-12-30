import { useEffect, useRef, useState } from 'react';
import { formatBytes } from '@oradraw/core';
import { useI18n, type I18nKey } from '../i18n';
import { CATEGORIES, TOOLS, TOOL_MAP, type CategoryId, type ToolId } from '../tools';
import { Icon } from '../components/Icon';
import { DropZone } from '../components/DropZone';
import DesktopNotice from '../components/DesktopNotice';
import DesktopModelManager from '../components/DesktopModelManager';
import { peekHandoff, setHandoff } from '../lib/handoff';
import { isDesktopApp } from '../lib/desktop';

const CATEGORY_LABEL: Record<CategoryId, (typeof CATEGORIES)[number]['labelKey']> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item.labelKey;
    return acc;
  },
  {} as Record<CategoryId, (typeof CATEGORIES)[number]['labelKey']>,
);

const MARQUEE_KEYS: I18nKey[] = ['home.mq1', 'home.mq2', 'home.mq3', 'home.mq4', 'home.mq5', 'home.mq6'];
const SWATCHES = ['#14213d', '#5546c8', '#0c8795', '#f0de45', '#c23a2b'];
const INPUT_FORMATS = ['JPG', 'PNG', 'WebP', 'AVIF', 'GIF', 'BMP', 'SVG', 'HEIC'];
const inputFormatCount = String(INPUT_FORMATS.length).padStart(2, '0');

const toolOf = (id: ToolId) => TOOL_MAP[id];

function ToolRow({ id, onOpen }: { id: ToolId; onOpen: (id: ToolId) => void }) {
  const { t } = useI18n();
  const tool = toolOf(id);
  return (
    <button type="button" className="bench-row" onClick={() => onOpen(id)}>
      <span className="bench-row-ico">
        <Icon name={tool.icon} size={15} />
      </span>
      <span className="bench-row-name">{t(tool.nameKey)}</span>
      <span className="bench-row-meta mono">{tool.stack.split(' · ')[0]}</span>
      <Icon name="arrowRight" size={14} />
    </button>
  );
}

export default function Home({ navigate }: { navigate: (path: string) => void }) {
  const { t } = useI18n();
  const desktop = isDesktopApp();
  const [ready, setReady] = useState<File[]>(() => peekHandoff() ?? []);
  const [localSlide, setLocalSlide] = useState<'models' | 'stats'>('models');
  const [localHover, setLocalHover] = useState(false);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const justSwipedRef = useRef(false);

  // 网页版 09 / LOCAL：模型管理与统计卡片自动滑动切换（悬停时暂停）
  useEffect(() => {
    if (desktop || localHover) return;
    const timer = window.setInterval(() => {
      setLocalSlide((prev) => (prev === 'models' ? 'stats' : 'models'));
    }, 4800);
    return () => window.clearInterval(timer);
  }, [desktop, localHover]);

  const addReady = (files: File[]) => {
    const merged = [...ready];
    for (const file of files) {
      if (!merged.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
        merged.push(file);
      }
    }
    setReady(merged);
    setHandoff(merged);
  };

  const clearReady = () => {
    setReady([]);
    setHandoff([]);
  };

  const openTool = (id: ToolId) => {
    if (ready.length > 0) setHandoff(ready);
    navigate(`/${id}`);
  };

  const pickFiles = () => {
    document.querySelector<HTMLElement>('.b-drop .dropzone')?.click();
  };

  const countOf = (category: CategoryId) => TOOLS.filter((tool) => tool.category === category).length;
  const toolsOf = (category: CategoryId) => TOOLS.filter((tool) => tool.category === category);

  return (
    <div className="home bench-home">
      {desktop ? null : (
        <header className="bench-head">
          <div>
            <p className="home-kicker">
              <i aria-hidden="true" />
              {t('home.indexLabel')}
            </p>
            <h1 className="home-title">
              {t('home.titleA')}
              <mark>{t('home.titleMark')}</mark>
              {t('home.titleB')}
            </h1>
          </div>
          <p className="bench-head-side">{t('home.toolsIntro')}</p>
        </header>
      )}

      {ready.length > 0 ? (
        <div className="handoff panel">
          <div className="handoff-head">
            <div>
              <strong>{t('home.handoffTitle', { n: ready.length })}</strong>
              <span className="mono"> · {t('home.handoffHint')}</span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearReady}>
              <Icon name="x" size={14} />
              {t('common.clear')}
            </button>
          </div>
          <ul className="handoff-files">
            {ready.slice(0, 8).map((file, index) => (
              <li key={`${file.name}-${index}`} className="mono">
                {file.name} · {formatBytes(file.size)}
              </li>
            ))}
            {ready.length > 8 ? <li className="mono">+{ready.length - 8}</li> : null}
          </ul>
          <div className="handoff-tools">
            {TOOLS.map((tool) => (
              <button key={tool.id} type="button" className="handoff-tool" onClick={() => openTool(tool.id)}>
                <Icon name={tool.icon} size={16} />
                {t(tool.nameKey)}
                <Icon name="arrowRight" size={14} />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="bench">
        {/* 01 / 拖放入口 */}
        <section className="bench-card b-drop">
          <div className="bench-meta">
            <span>01 / DROP</span>
            <span>{t('home.metaDrop')}</span>
          </div>
          <div className="bench-drop-body">
            <DropZone className="home-drop bench-dropzone" onFiles={addReady} title={t('home.dropTitle')} hint={t('home.dropHint')} />
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t('home.dropCardTitle')}</span>
              <span className="bench-en mono">DROP &amp; START</span>
            </div>
            <button type="button" className="bench-go" aria-label={t('home.dropCardTitle')} onClick={pickFiles}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 跑马灯 / 桌面端版本公告 */}
        {desktop ? (
          <DesktopNotice onOpenLicense={() => navigate('/license')} />
        ) : (
          <div className="b-marquee bench-marquee" aria-hidden="true">
            <div className="bench-marquee-track">
              {[0, 1].map((copy) => (
                <div className="bench-marquee-group" key={copy}>
                  {MARQUEE_KEYS.map((key, index) => (
                    <span className={`bench-marquee-item mq-${index % 3}`} key={key}>
                      {t(key)}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 02 / 压缩（单工具大卡） */}
        <button type="button" className="bench-card bench-card-btn b-compress" onClick={() => openTool('compress')}>
          <span className="bench-meta">
            <span>02 / COMPRESS</span>
            <span>{t('home.coreTool')}</span>
          </span>
          <span className="viz-compress">
            <span className="viz-row">
              <span className="viz-label mono">PNG · 2.4 MB</span>
              <span className="viz-bar is-before">
                <i style={{ width: '100%' }} />
              </span>
            </span>
            <span className="viz-row">
              <span className="viz-label mono">WebP · 186 KB</span>
              <span className="viz-bar is-after">
                <i style={{ width: '22%' }} />
              </span>
            </span>
            <span className="viz-badge mono">-92%</span>
            <span className="viz-stack mono">MozJPEG · OxiPNG · libwebp · libavif</span>
          </span>
          <span className="bench-foot">
            <span className="bench-titles">
              <span className="bench-title">{t('tool.compress.name')}</span>
              <span className="bench-en mono">COMPRESS</span>
            </span>
            <span className="bench-go">
              <Icon name="arrowRight" size={18} />
            </span>
          </span>
        </button>

        {/* 03 / AI 处理 */}
        <section className="bench-card b-ai">
          <div className="bench-meta">
            <span>03 / AI</span>
            <span>{t('home.countTools', { n: countOf('ai') })}</span>
          </div>
          <div className="bench-body">
            <div className="bench-rows">
              {toolsOf('ai').map((tool) => (
                <ToolRow key={tool.id} id={tool.id} onOpen={openTool} />
              ))}
            </div>
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t(CATEGORY_LABEL.ai)}</span>
              <span className="bench-en mono">AI TOOLS</span>
            </div>
            <button type="button" className="bench-go" aria-label={t(CATEGORY_LABEL.ai)} onClick={() => openTool('ai-cutout')}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 04 / 尺寸与裁剪 */}
        <section className="bench-card b-size">
          <div className="bench-meta">
            <span>04 / SIZE</span>
            <span>{t('home.countTools', { n: countOf('size') })}</span>
          </div>
          <div className="bench-body">
            <div className="bench-rows">
              {toolsOf('size').map((tool) => (
                <ToolRow key={tool.id} id={tool.id} onOpen={openTool} />
              ))}
            </div>
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t(CATEGORY_LABEL.size)}</span>
              <span className="bench-en mono">SIZE &amp; CROP</span>
            </div>
            <button type="button" className="bench-go" aria-label={t(CATEGORY_LABEL.size)} onClick={() => openTool('resize')}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 05 / 编辑与美化（拼贴小舞台） */}
        <section className="bench-card b-edit">
          <div className="bench-meta">
            <span>05 / EDIT</span>
            <span>{t('home.countTools', { n: countOf('edit') })}</span>
          </div>
          <div className="bench-body">
            <div className="bench-tiles">
              {toolsOf('edit').map((tool, index) => (
                <button
                  type="button"
                  key={tool.id}
                  className={`bench-tile tile-${['ink', 'violet', 'cyan'][index % 3]}`}
                  onClick={() => openTool(tool.id)}
                >
                  <span className="bench-tile-grid" aria-hidden="true" />
                  <span className="bench-tile-idx mono" aria-hidden="true">
                    {tool.index}
                  </span>
                  <span className="bench-tile-ico">
                    <Icon name={tool.icon} size={26} />
                  </span>
                  <span className="bench-tile-name">{t(tool.nameKey)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t(CATEGORY_LABEL.edit)}</span>
              <span className="bench-en mono">EDIT &amp; ENHANCE</span>
            </div>
            <button type="button" className="bench-go" aria-label={t(CATEGORY_LABEL.edit)} onClick={() => openTool('watermark')}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 06 / 格式（标签云） */}
        <section className="bench-card b-format">
          <div className="bench-meta">
            <span>06 / FORMAT</span>
            <span>{t('home.countTools', { n: countOf('format') })}</span>
          </div>
          <div className="bench-body">
            <div className="bench-chips">
              {toolsOf('format').map((tool) => (
                <button type="button" key={tool.id} className="bench-chip" onClick={() => openTool(tool.id)}>
                  <Icon name={tool.icon} size={14} />
                  <span>{t(tool.nameKey)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t(CATEGORY_LABEL.format)}</span>
              <span className="bench-en mono">FORMAT</span>
            </div>
            <button type="button" className="bench-go" aria-label={t(CATEGORY_LABEL.format)} onClick={() => openTool('convert')}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 07 / 颜色 */}
        <section className="bench-card b-color">
          <div className="bench-meta">
            <span>07 / COLOR</span>
            <span>{t('home.countTools', { n: countOf('color') })}</span>
          </div>
          <div className="bench-body">
            <div className="bench-swatches" aria-hidden="true">
              {SWATCHES.map((color) => (
                <i key={color} style={{ background: color }} />
              ))}
            </div>
            <div className="bench-rows">
              {toolsOf('color').map((tool) => (
                <ToolRow key={tool.id} id={tool.id} onOpen={openTool} />
              ))}
            </div>
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t(CATEGORY_LABEL.color)}</span>
              <span className="bench-en mono">COLOR</span>
            </div>
            <button type="button" className="bench-go" aria-label={t(CATEGORY_LABEL.color)} onClick={() => openTool('picker')}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 08 / 识别与文档 */}
        <section className="bench-card b-docs">
          <div className="bench-meta">
            <span>08 / DOCS</span>
            <span>{t('home.countTools', { n: countOf('docs') })}</span>
          </div>
          <div className="bench-body">
            <div className="bench-rows">
              {toolsOf('docs').map((tool) => (
                <ToolRow key={tool.id} id={tool.id} onOpen={openTool} />
              ))}
            </div>
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t(CATEGORY_LABEL.docs)}</span>
              <span className="bench-en mono">OCR &amp; DOCS</span>
            </div>
            <button type="button" className="bench-go" aria-label={t(CATEGORY_LABEL.docs)} onClick={() => openTool('ocr')}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 10 / 修图美化 */}
        <section className="bench-card b-retouch">
          <div className="bench-meta">
            <span>10 / RETOUCH</span>
            <span>{t('home.countTools', { n: countOf('retouch') })}</span>
          </div>
          <div className="bench-body">
            <div className="bench-rows bench-rows-2col">
              {toolsOf('retouch').map((tool) => (
                <ToolRow key={tool.id} id={tool.id} onOpen={openTool} />
              ))}
            </div>
          </div>
          <div className="bench-foot">
            <div className="bench-titles">
              <span className="bench-title">{t(CATEGORY_LABEL.retouch)}</span>
              <span className="bench-en mono">RETOUCH</span>
            </div>
            <button type="button" className="bench-go" aria-label={t(CATEGORY_LABEL.retouch)} onClick={() => openTool('beautify')}>
              <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </section>

        {/* 09 / 本地模型管理（桌面端）/ 模型管理与统计滑动卡片（Web） */}
        {desktop ? (
          <DesktopModelManager onManage={() => navigate('/license')} />
        ) : (
          <div className="local-deck">
            <div
              className="local-deck-viewport"
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') setLocalHover(true);
              }}
              onPointerLeave={() => setLocalHover(false)}
              onTouchStart={() => setLocalHover(true)}
              onTouchEnd={() => setLocalHover(false)}
              onTouchCancel={() => setLocalHover(false)}
              onPointerDown={(event) => {
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                swipeRef.current = { x: event.clientX, y: event.clientY };
                justSwipedRef.current = false;
              }}
              onPointerUp={(event) => {
                const start = swipeRef.current;
                swipeRef.current = null;
                if (!start) return;
                const dx = event.clientX - start.x;
                const dy = event.clientY - start.y;
                if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                  justSwipedRef.current = true;
                  setLocalSlide(dx < 0 ? 'stats' : 'models');
                }
              }}
              onPointerCancel={() => {
                swipeRef.current = null;
              }}
              onClickCapture={(event) => {
                if (justSwipedRef.current) {
                  event.preventDefault();
                  event.stopPropagation();
                  justSwipedRef.current = false;
                }
              }}
            >
              <div
                className="local-deck-track"
                style={{ transform: localSlide === 'stats' ? 'translateX(-100%)' : 'translateX(0)' }}
              >
                <div className="local-slide" aria-hidden={localSlide !== 'models'}>
                  <DesktopModelManager onManage={() => navigate('/license')} />
                </div>
                <div className="local-slide" aria-hidden={localSlide !== 'stats'}>
                  <button type="button" className="bench-card bench-dark b-local" onClick={pickFiles} tabIndex={localSlide === 'stats' ? 0 : -1}>
                    <span className="bench-meta">
                      <span>09 / LOCAL</span>
                      <span>{t('home.metaLocal')}</span>
                    </span>
                    <span className="bench-dark-stats">
                      <span className="bench-dark-stat">
                        <span className="bench-dark-num">
                          {TOOLS.length}
                          <i className="c-violet">+</i>
                        </span>
                        <b>{t('home.stat1l')}</b>
                        <em className="mono">TOOLS</em>
                      </span>
                      <span className="bench-dark-stat">
                        <span className="bench-dark-num">
                          0{CATEGORIES.length}
                          <i className="c-cyan">+</i>
                        </span>
                        <b>{t('home.catCountLabel')}</b>
                        <em className="mono">CATEGORIES</em>
                      </span>
                      <span className="bench-dark-stat">
                        <span className="bench-dark-num">
                          {inputFormatCount}
                          <i className="c-sun">+</i>
                        </span>
                        <b>{t('home.stat2l')}</b>
                        <em className="mono">FORMATS</em>
                      </span>
                    </span>
                    <span className="bench-dark-line">
                      {t('home.darkLineA')}
                      <mark>{t('home.darkLineMark')}</mark>
                      {t('home.darkLineB')}
                    </span>
                    <span className="bench-dark-foot">
                      <span className="mono">ORADRAW · WASM · PWA</span>
                      <span className="bench-go is-light">
                        <Icon name="arrowRight" size={18} />
                      </span>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
