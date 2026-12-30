import { useEffect, useRef } from 'react';
import { FORMAT_INFO, compressImage, formatBytes } from '@oradraw/core';
import type { CompressFormat, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { webRuntime } from '../lib/runtime';
import { sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface CompressMeta {
  format?: ImageFormat;
  quality?: number;
  targetMet?: boolean | null;
}

const TARGET_PRESETS = [100, 300, 500, 1024];

export default function CompressPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [format, setFormat] = usePersistedState<CompressFormat>('compress.format', 'original');
  const [quality, setQuality] = usePersistedState('compress.quality', 80);
  const [target, setTarget] = usePersistedState('compress.target', '');

  const queue = useImageQueue({ initialFiles });
  const parsedTarget = target.trim() === '' ? null : Number(target);
  const validTarget = parsedTarget !== null && Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : null;

  const processor = (item: QueueItem): Promise<ProcessOutput> =>
    compressImage(item.file, item.name, { format, quality, targetKB: validTarget }, webRuntime);

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${format}|${quality}|${target}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as CompressMeta;
  const outFile = current?.output?.files[0];
  const curFormat = current ? sourceFormatLabel(current.file) : '';
  const pngDisabled = format === 'png';

  const params = (
    <>
      {current ? (
        <div className="size-preview">
          <div className="size-preview-row">
            <span className="mono size-preview-label">{t('common.original')}</span>
            <span className="mono">
              {formatBytes(current.size)}
              {current.width && current.height ? ` · ${current.width}×${current.height}` : ''}
              {curFormat ? ` · ${curFormat}` : ''}
            </span>
          </div>
          <div className="size-preview-row is-target">
            <span className="mono size-preview-label">{t('compress.targetShort')}</span>
            <span className="mono">{validTarget ? `≤ ${formatBytes(validTarget * 1024)}` : t('compress.noTarget')}</span>
          </div>
        </div>
      ) : null}
      <ParamsSection title={t('compress.format')}>
        <Field hint={t('compress.formatHint')}>
          <Segmented<CompressFormat>
            ariaLabel={t('compress.format')}
            value={format}
            onChange={setFormat}
            wrap
            options={[
              { value: 'original', label: t('compress.formatOriginal') },
              { value: 'jpeg', label: 'JPEG' },
              { value: 'png', label: 'PNG' },
              { value: 'webp', label: 'WebP' },
              { value: 'avif', label: 'AVIF' },
            ]}
          />
        </Field>
      </ParamsSection>
      <ParamsSection title={t('compress.quality')}>
        <SliderRow
          label={t('compress.qualityLabel')}
          value={quality}
          min={1}
          max={100}
          onChange={setQuality}
          display={`q ${quality}`}
          disabled={pngDisabled}
        />
        <p className="field-hint">{t('compress.qualityHint')}</p>
        {pngDisabled ? <Note tone="warn">{t('compress.pngNote')}</Note> : null}
        <Field label={t('compress.target')} hint={t('compress.targetHint')} htmlFor="compress-target">
          <input
            id="compress-target"
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            placeholder={t('compress.targetPlaceholder')}
            value={target}
            disabled={pngDisabled}
            onChange={(event) => setTarget(event.target.value)}
          />
        </Field>
        <div className="chip-row" role="group" aria-label={t('compress.targetShort')}>
          {TARGET_PRESETS.map((kb) => {
            const active = validTarget === kb;
            return (
              <button
                key={kb}
                type="button"
                className={`chip ${active ? 'is-active' : ''}`}
                aria-pressed={active}
                disabled={pngDisabled}
                onClick={() => setTarget(active ? '' : String(kb))}
              >
                {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
              </button>
            );
          })}
          {target ? (
            <button type="button" className="chip" disabled={pngDisabled} onClick={() => setTarget('')}>
              {t('compress.noTarget')}
            </button>
          ) : null}
        </div>
        <Note>{t('compress.localNote')}</Note>
      </ParamsSection>
    </>
  );

  const beforeSide = current
    ? {
        bytes: current.output?.inputSize ?? current.size,
        width: current.width,
        height: current.height,
        format: curFormat,
      }
    : null;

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
              {curFormat ? ` · ${curFormat}` : ''}
              {validTarget ? ` · ${t('compress.targetCaption', { size: formatBytes(validTarget * 1024) })}` : ''}
            </div>
          ) : null}

          {current.status === 'done' && current.output && outFile && beforeSide ? (
            <div className="stage-info">
              <ChangeSummary
                before={beforeSide}
                after={{
                  bytes: outFile.blob.size,
                  width: outFile.width ?? current.width,
                  height: outFile.height ?? current.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  <span className="mono">
                    {t('compress.stats', {
                      w: outFile.width ?? current.width ?? '—',
                      h: outFile.height ?? current.height ?? '—',
                      q: meta.quality ?? quality,
                    })}
                  </span>
                }
              />
              {current.output.keptOriginal ? <Note tone="info">{t('common.keptOriginal')}</Note> : null}
              {meta.targetMet === true ? <Note tone="ok">{t('compress.targetMet')}</Note> : null}
              {meta.targetMet === false ? <Note tone="warn">{t('compress.targetMiss')}</Note> : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.compress}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-compressed" />}
    />
  );
}
