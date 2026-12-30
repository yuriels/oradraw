import { useEffect, useRef } from 'react';
import { DEFAULT_MATTE, FORMAT_INFO, decodeToCanvas, formatBytes, refineMatteCanvas } from '@oradraw/core';
import type { ImageFormat, MatteOptions, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface MatteMeta {
  format?: ImageFormat;
}

export default function MattePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [options, setOptions] = usePersistedState<MatteOptions>('matte.options', { ...DEFAULT_MATTE });

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef(options);
  optsRef.current = options;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = refineMatteCanvas(canvas, optsRef.current);
    return encodeOutput(result, item, 'png', 100, '_matte');
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${options.shrink}|${options.feather}|${options.decontaminate}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as MatteMeta;
  const outFile = current?.output?.files[0];

  const patch = (key: keyof MatteOptions) => (value: number) => setOptions((prev) => ({ ...prev, [key]: value }));

  const params = (
    <>
      <ParamsSection title={t('matte.shrink')}>
        <SliderRow
          label={t('matte.shrink')}
          value={options.shrink}
          min={-20}
          max={20}
          onChange={patch('shrink')}
          display={`${options.shrink > 0 ? '+' : ''}${options.shrink}px`}
        />
        <SliderRow
          label={t('matte.feather')}
          value={options.feather}
          min={0}
          max={20}
          onChange={patch('feather')}
          display={`${options.feather}px`}
        />
        <SliderRow
          label={t('matte.decontaminate')}
          value={options.decontaminate}
          min={0}
          max={100}
          onChange={patch('decontaminate')}
          display={`${options.decontaminate}%`}
        />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOptions({ ...DEFAULT_MATTE })}>
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('matte.note')}</Note>
      </ParamsSection>
      <ParamsSection title={t('matte.hint')}>
        <p className="field-hint">{t('matte.hint')}</p>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {!current ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          <div className="stage-frame stage-checker">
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
                  format: meta.format ? FORMAT_INFO[meta.format].label : 'PNG',
                }}
              />
              <ResultFileRow file={outFile} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.matte}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-matte" />}
    />
  );
}
