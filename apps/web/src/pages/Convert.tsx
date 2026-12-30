import { useEffect, useRef } from 'react';
import { CONVERT_TARGETS, FORMAT_INFO, convertImage, detectFormat, formatBytes } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { StageEmpty, StageError, SavingsBadge } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { webRuntime } from '../lib/runtime';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import type { ConvertTarget } from '@oradraw/core';
import { usePersistedState } from '../lib/memory';

const TARGET_NOTES: Record<ConvertTarget, I18nKey> = {
  jpeg: 'convert.fJpeg',
  png: 'convert.fPng',
  webp: 'convert.fWebp',
  avif: 'convert.fAvif',
  bmp: 'convert.fBmp',
  ico: 'convert.fIco',
};

export default function ConvertPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [format, setFormat] = usePersistedState<ConvertTarget>('convert.format', 'jpeg');
  const [quality, setQuality] = usePersistedState('convert.quality', 85);

  const queue = useImageQueue({ initialFiles });
  const lossy = format === 'jpeg' || format === 'webp' || format === 'avif';

  const processor = (item: QueueItem): Promise<ProcessOutput> =>
    convertImage(item.file, item.name, { format, quality }, webRuntime);

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${format}|${quality}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const outFile = current?.output?.files[0];
  const fromFormat = current ? detectFormat({ type: current.file.type, name: current.name }) : 'unknown';

  const params = (
    <>
      <ParamsSection title={t('convert.format')}>
        <div className="format-grid" role="group" aria-label={t('convert.format')}>
          {CONVERT_TARGETS.map((target) => (
            <button
              key={target}
              type="button"
              className={`format-card ${format === target ? 'is-active' : ''}`}
              aria-pressed={format === target}
              onClick={() => setFormat(target)}
            >
              <span className="format-card-name mono">{FORMAT_INFO[target].label}</span>
              <span className="format-card-note">{t(TARGET_NOTES[target])}</span>
            </button>
          ))}
        </div>
        <SliderRow
          label={t('convert.quality')}
          value={quality}
          min={1}
          max={100}
          onChange={setQuality}
          display={`q ${quality}`}
          disabled={!lossy}
        />
        {!lossy ? <Note>{t('convert.losslessNote')}</Note> : null}
        <Note>{t('convert.inputNote')}</Note>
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
              {FORMAT_INFO[fromFormat].label} · {current.width && current.height ? `${current.width}×${current.height} · ` : ''}
              {formatBytes(current.size)}
            </div>
          ) : null}

          {current.status === 'done' && current.output && outFile ? (
            <div className="stage-info">
              <div className="stage-info-row">
                <span className="mono">{t('common.result')}</span>
                <span className="mono stage-file">
                  {outFile.name} · {formatBytes(outFile.blob.size)}
                </span>
                <SavingsBadge from={current.output.inputSize} to={outFile.blob.size} />
              </div>
              <div className="stage-info-row">
                <span className="mono">
                  {t('convert.fromTo', { from: FORMAT_INFO[fromFormat].label, to: FORMAT_INFO[format].label })}
                  {outFile.width && outFile.height ? ` · ${outFile.width}×${outFile.height}` : ''}
                </span>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.convert}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-converted" />}
    />
  );
}
