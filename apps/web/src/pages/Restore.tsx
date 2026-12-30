import { useEffect, useRef } from 'react';
import { DEFAULT_OLD_PHOTO, FORMAT_INFO, decodeToCanvas, formatBytes, restoreOldPhotoCanvas } from '@oradraw/core';
import type { ImageFormat, OldPhotoOptions, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface RestoreMeta {
  format?: ImageFormat;
}

export default function RestorePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [options, setOptions] = usePersistedState<OldPhotoOptions>('restore.options', { ...DEFAULT_OLD_PHOTO });

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef(options);
  optsRef.current = options;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = restoreOldPhotoCanvas(canvas, optsRef.current);
    return encodeOutput(result, item, 'original', 92, '_restored');
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${options.autoLevels}|${options.denoise}|${options.contrast}|${options.sharpen}|${options.warm}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as RestoreMeta;
  const outFile = current?.output?.files[0];
  const patch = (key: keyof OldPhotoOptions) => (value: number) => setOptions((prev) => ({ ...prev, [key]: value }));

  const params = (
    <>
      <ParamsSection title={t('restore.adjust')}>
        <CheckRow checked={options.autoLevels} onChange={(v) => setOptions((prev) => ({ ...prev, autoLevels: v }))} label={t('restore.autoLevels')} />
        <SliderRow label={t('restore.denoise')} value={options.denoise} min={0} max={100} onChange={patch('denoise')} />
        <SliderRow label={t('restore.contrast')} value={options.contrast} min={0} max={100} onChange={patch('contrast')} />
        <SliderRow label={t('restore.sharpen')} value={options.sharpen} min={0} max={100} onChange={patch('sharpen')} />
        <SliderRow
          label={t('restore.warm')}
          value={options.warm}
          min={-100}
          max={100}
          onChange={patch('warm')}
          display={`${options.warm > 0 ? '+' : ''}${options.warm}`}
        />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOptions({ ...DEFAULT_OLD_PHOTO })}>
            {t('common.reset')}
          </button>
        </div>
        <p className="field-hint">{t('restore.hint')}</p>
        <Note>{t('restore.note')}</Note>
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
              <ResultFileRow file={outFile} extra={<span className="mono tag tag-ghost">{t('mode.simpleShort')}</span>} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.restore}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-restore" />}
    />
  );
}
