import { useState, type ReactNode } from 'react';
import type { ToolMeta } from '../tools';
import { useI18n, type I18nKey } from '../i18n';
import { clearToolMemory } from '../lib/memory';
import { notifyParamChange, setLiveEnabled, useLiveBusy, useLiveEnabled } from '../lib/livePreview';
import { isDesktopApp } from '../lib/desktop';
import { Icon } from './Icon';

const CATEGORY_LABEL: Record<ToolMeta['category'], I18nKey> = {
  compress: 'nav.category.compress',
  size: 'nav.category.size',
  edit: 'nav.category.edit',
  format: 'nav.category.format',
  color: 'nav.category.color',
  docs: 'nav.category.docs',
  ai: 'nav.category.ai',
  retouch: 'nav.category.retouch',
};

export function ToolPage({
  tool,
  params,
  stage,
  queue,
  livePreview = true,
}: {
  tool: ToolMeta;
  params: ReactNode;
  stage: ReactNode;
  queue: ReactNode;
  /** 该工具是否支持自动实时预览（AI / OCR / 画布交互类工具为 false） */
  livePreview?: boolean;
}) {
  const { t } = useI18n();
  const desktop = isDesktopApp();
  const [cleared, setCleared] = useState(false);
  const live = useLiveEnabled();
  const liveBusy = useLiveBusy();
  return (
    <div className="tool-page">
      <header className="tool-head">
        <div className="tool-head-main">
          {desktop ? (
            <a className="tool-home-btn" href="#/" aria-label={t('common.backHome')} title={t('common.backHome')}>
              <Icon name="arrowLeft" size={18} />
            </a>
          ) : null}
          <div className="mono tool-kicker">
            {desktop ? (
              <span>{t(CATEGORY_LABEL[tool.category])}</span>
            ) : (
              <>
                <span>{tool.index}</span>
                <span className="tool-kicker-sep">/</span>
                <span>{t(CATEGORY_LABEL[tool.category])}</span>
                <span className="tool-kicker-sep">/</span>
                <span className="tool-stack">{tool.stack}</span>
              </>
            )}
          </div>
          <h1>{t(tool.nameKey)}</h1>
          <p className="tool-desc">{t(tool.descKey)}</p>
        </div>
        <div className="tool-badges">
          <span className="tag">
            <Icon name="info" size={13} />
            {t(desktop ? 'common.localBadgeDesktop' : 'common.localBadge')}
          </span>
          <span className="tag tag-ghost mono">{tool.id}.wasm</span>
          <button
            type="button"
            className={`btn btn-sm tool-live-toggle ${livePreview ? (live ? 'is-on' : '') : 'is-unavailable'} ${livePreview && live && liveBusy ? 'is-running' : ''}`}
            aria-pressed={livePreview ? live : undefined}
            aria-busy={livePreview && live ? liveBusy : undefined}
            disabled={!livePreview}
            title={livePreview ? t('common.livePreviewHint') : t('common.livePreviewUnavailable')}
            onClick={() => {
              if (livePreview) setLiveEnabled(!live);
            }}
          >
            <span className="live-dot" aria-hidden="true" />
            {livePreview ? (live && liveBusy ? t('common.livePreviewBusy') : t('common.livePreview')) : t('common.livePreviewOff')}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm tool-memory-clear"
            title={t('common.clearMemoryHint')}
            onClick={() => {
              const removed = clearToolMemory(tool.id);
              setCleared(removed > 0);
              window.setTimeout(() => setCleared(false), 1800);
            }}
          >
            <Icon name="refresh" size={13} />
            {cleared ? t('common.memoryCleared') : t('common.clearMemory')}
          </button>
        </div>
      </header>
      <div className="tool-layout">
        <section
          className="tool-col tool-col-params panel"
          aria-label="parameters"
          onClick={(event) => {
            if ((event.target as HTMLElement | null)?.closest('button')) notifyParamChange();
          }}
          onChange={() => notifyParamChange()}
          onInput={() => notifyParamChange()}
          onPointerMove={(event) => {
            const target = event.target as HTMLElement | null;
            if (event.buttons > 0 && (!target || target.tagName !== 'BUTTON')) notifyParamChange();
          }}
        >
          {params}
        </section>
        <section className="tool-col tool-col-stage panel" aria-label="preview">
          {stage}
        </section>
        <aside className="tool-col tool-col-queue panel" aria-label="queue">
          {queue}
        </aside>
      </div>
    </div>
  );
}

export function ParamsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="params-section">
      <h2 className="params-title mono">{title}</h2>
      <div className="params-body">{children}</div>
    </div>
  );
}
