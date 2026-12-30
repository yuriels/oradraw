import { useEffect, useRef } from 'react';
import { DEFAULT_BEAUTY, FORMAT_INFO, beautyCanvas, decodeToCanvas, formatBytes } from '@oradraw/core';
import type { BeautyOptions, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface BeautyMeta {
  format?: ImageFormat;
}

export default function BeautifyPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [smooth, setSmooth] = usePersistedState('beautify.smooth', DEFAULT_BEAUTY.smooth);
  const [whiten, setWhiten] = usePersistedState('beautify.whiten', DEFAULT_BEAUTY.whiten);
  const [rosy, setRosy] = usePersistedState('beautify.rosy', DEFAULT_BEAUTY.rosy);
  const [sharpen, setSharpen] = usePersistedState('beautify.sharpen', DEFAULT_BEAUTY.sharpen);

  const queue = useImageQueue({ initialFiles });
  const options: BeautyOptions = { smooth, whiten, rosy, sharpen };
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    return encodeOutput(beautyCanvas(canvas, optionsRef.current), item, 'original', 92, '_beauty');
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${smooth}|${whiten}|${rosy}|${sharpen}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as BeautyMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('beauty.title')}>
        <div className="chip-row">
          <button
            type="button"
            className="chip is-active"
            onClick={() => {
              setSmooth(DEFAULT_BEAUTY.smooth);
              setWhiten(DEFAULT_BEAUTY.whiten);
              setRosy(DEFAULT_BEAUTY.rosy);
              setSharpen(DEFAULT_BEAUTY.sharpen);
            }}
          >
            {t('beauty.natural')}
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => {
              setSmooth(70);
              setWhiten(28);
              setRosy(18);
              setSharpen(20);
            }}
          >
            {t('beauty.strong')}
          </button>
        </div>
        <SliderRow label={t('beauty.smooth')} value={smooth} min={0} max={100} onChange={setSmooth} />
        <SliderRow label={t('beauty.whiten')} value={whiten} min={0} max={100} onChange={setWhiten} />
        <SliderRow label={t('beauty.rosy')} value={rosy} min={0} max={100} onChange={setRosy} />
        <SliderRow label={t('beauty.sharpen')} value={sharpen} min={0} max={100} onChange={setSharpen} />
        <Note>{t('beauty.note')}</Note>
      </ParamsSection>
      <ParamsSection title={t('beauty.tipTitle')}>
        <p className="field-hint">{t('beauty.tip')}</p>
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSmooth(0)}>
            <Icon name="refresh" size={14} />
            {t('beauty.resetSmooth')}
          </button>
        </div>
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
            {current.status === 'done' && current.outputUrls?.[0] ? (
              <CompareSlider beforeUrl={current.url} afterUrl={current.outputUrls[0]} />
            ) : (
              <div className="stage-single">
                <img src={current.url} alt={current.name} draggable={false} />
              </div>
            )}
            {current.status === 'processing' ? (
              <div className="stage-busy">
                <span className="spinner spinner-lg" aria-hidden="true" />
                <span>{t('common.processing')}</span>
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
          {current.status === 'done' && current.output && outFile ? (
            <div className="stage-info">
              <ChangeSummary
                before={{
                  bytes: current.output.inputSize,
                  width: current.width,
                  height: current.height,
                  format: sourceFormatLabel(current.file),
                }}
                after={{
                  bytes: outFile.blob.size,
                  width: outFile.width ?? current.width,
                  height: outFile.height ?? current.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow file={outFile} extra={<span className="mono tag tag-ghost">{t('beauty.stats', { s: smooth, w: whiten })}</span>} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.beautify}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-beauty" />}
    />
  );
}
