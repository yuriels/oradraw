import { useEffect, useRef, useState } from 'react';
import { formatBytes, replaceExtension } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { recognizeImage, type OcrLang } from '../lib/ocr';
import { copyText, downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface OcrMeta {
  text?: string;
  confidence?: number;
  lang?: OcrLang;
}

export default function OcrPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [lang, setLang] = usePersistedState<OcrLang>('ocr.lang', 'chi_sim+eng');
  const [progress, setProgress] = useState(0);
  const langRef = useRef(lang);
  langRef.current = lang;

  const queue = useImageQueue({ initialFiles });
  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    setProgress(0);
    const result = await recognizeImage(item.file, langRef.current, (value) => setProgress(value));
    const text = result.text || '';
    return {
      files: [
        {
          name: replaceExtension(item.name, 'txt'),
          blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
        },
      ],
      inputSize: item.size,
      meta: { text, confidence: result.confidence, lang: langRef.current } satisfies OcrMeta,
    };
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const firstKey = useRef(lang);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === lang) return;
    firstKey.current = lang;
    if (!busyRef.current) resetResults();
  }, [lang, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as OcrMeta;
  const text = meta.text ?? '';

  const copy = async () => {
    const ok = await copyText(text);
    toast.push(ok ? t('common.copied') : t('common.copyFailed'), ok ? 'ok' : 'error');
  };

  const params = (
    <>
      <ParamsSection title={t('ocr.lang')}>
        <Segmented<OcrLang>
          ariaLabel={t('ocr.lang')}
          value={lang}
          onChange={setLang}
          options={[
            { value: 'chi_sim+eng', label: t('ocr.langBoth') },
            { value: 'chi_sim', label: t('ocr.langZh') },
            { value: 'eng', label: 'English' },
          ]}
        />
        <Note>{t('ocr.note')}</Note>
        <Note tone="warn">{t('ocr.firstNote')}</Note>
      </ParamsSection>
      <ParamsSection title={t('ocr.tips')}>
        <ul className="plain-list">
          <li>{t('ocr.tip1')}</li>
          <li>{t('ocr.tip2')}</li>
          <li>{t('ocr.tip3')}</li>
        </ul>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {!current ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          <div className="stage-frame">
            <div className="stage-single ocr-preview">
              <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
            </div>
            {current.status === 'processing' ? (
              <div className="stage-busy">
                <span className="spinner spinner-lg" aria-hidden="true" />
                <span>{t('ocr.progress', { p: Math.round(progress * 100) })}</span>
              </div>
            ) : null}
          </div>
          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}
          {current.status === 'idle' ? (
            <div className="stage-caption mono">
              {current.name} · {current.width && current.height ? `${current.width}×${current.height} · ` : ''}
              {formatBytes(current.size)}
            </div>
          ) : null}
          {current.status === 'done' && current.output ? (
            <div className="stage-info">
              <div className="stage-info-row">
                <span className="mono">{t('ocr.result')}</span>
                <span className="badge badge-ok">
                  <Icon name="check" size={12} />
                  {t('ocr.confidence', { c: Math.round(meta.confidence ?? 0) })}
                </span>
                <span className="mono">{t('ocr.chars', { n: text.length })}</span>
              </div>
              {text ? (
                <textarea className="input textarea code-input ocr-output" rows={10} readOnly value={text} />
              ) : (
                <Note tone="warn">{t('ocr.empty')}</Note>
              )}
              <div className="row-actions">
                <button type="button" className="btn btn-outline btn-sm" disabled={!text} onClick={() => void copy()}>
                  <Icon name="copy" size={14} />
                  {t('common.copy')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => downloadBlob(current.output!.files[0].blob, current.output!.files[0].name)}
                >
                  <Icon name="download" size={14} />
                  {t('ocr.downloadTxt')}
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.ocr}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-ocr" />}
    />
  );
}
