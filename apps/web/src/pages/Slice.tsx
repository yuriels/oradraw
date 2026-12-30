import { useEffect, useRef } from 'react';
import { FORMAT_INFO, computeSliceRanges, decodeToCanvas, formatBytes, sliceCanvas } from '@oradraw/core';
import type { ImageFormat, OutputFile, ProcessOutput, SliceMode, SliceOptions } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeFile, type OutFormat } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface SliceMeta {
  format?: ImageFormat;
  count?: number;
  width?: number;
  mode?: SliceMode;
}

const SLICE_FORMATS: Exclude<OutFormat, 'original'>[] = ['png', 'jpeg', 'webp', 'avif'];

export default function SlicePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<SliceMode>('slice.mode', 'height');
  const [sliceHeight, setSliceHeight] = usePersistedState('slice.sliceHeight', 800);
  const [count, setCount] = usePersistedState('slice.count', 3);
  const [overlap, setOverlap] = usePersistedState('slice.overlap', 0);
  const [format, setFormat] = usePersistedState<OutFormat>('slice.format', 'png');
  const [quality, setQuality] = usePersistedState('slice.quality', 90);

  const queue = useImageQueue({ initialFiles });

  const options = (): SliceOptions => ({ mode, sliceHeight, count, overlap });

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const slices = sliceCanvas(canvas, options());
    const files: OutputFile[] = [];
    let fmt: ImageFormat = 'png';
    for (const slice of slices) {
      const padded = String(slice.index + 1).padStart(2, '0');
      const { file, format: outFmt } = await encodeFile(slice.canvas, item.name, format, quality, `_${padded}`);
      files.push(file);
      fmt = outFmt;
    }
    return { files, inputSize: item.size, meta: { format: fmt, count: slices.length, width: canvas.width, mode } };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${sliceHeight}|${count}|${overlap}|${format}|${quality}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as SliceMeta;

  let preview: string | null = null;
  let previewError: string | null = null;
  if (current?.height) {
    try {
      const ranges = computeSliceRanges(current.height, options());
      preview = t('slice.preview', { n: ranges.length, h: current.height });
    } catch (err) {
      previewError = err instanceof Error ? err.message : String(err);
    }
  }

  const totalSize = current?.output?.files.reduce((sum, file) => sum + file.blob.size, 0) ?? 0;

  const params = (
    <>
      <ParamsSection title={t('slice.mode')}>
        <Segmented<SliceMode>
          ariaLabel={t('slice.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'height', label: t('slice.byHeight') },
            { value: 'count', label: t('slice.byCount') },
          ]}
        />
        {mode === 'height' ? (
          <>
            <SliderRow
              label={t('slice.height')}
              value={sliceHeight}
              min={64}
              max={4000}
              step={8}
              onChange={(value) => {
                setSliceHeight(value);
                setOverlap((prev) => Math.min(prev, value - 4));
              }}
              display={`${sliceHeight}px`}
            />
            <SliderRow label={t('slice.overlap')} value={overlap} min={0} max={sliceHeight - 4} step={4} onChange={setOverlap} display={`${overlap}px`} />
            <p className="field-hint">{t('slice.heightHint')}</p>
          </>
        ) : (
          <>
            <SliderRow label={t('slice.count')} value={count} min={2} max={20} onChange={setCount} display={`${count}`} />
            <p className="field-hint">{t('slice.countHint')}</p>
          </>
        )}
        {preview ? <Note tone="ok">{preview}</Note> : null}
        {previewError ? <Note tone="warn">{previewError}</Note> : null}
      </ParamsSection>

      <ParamsSection title={t('filters.output')}>
        <Field label={t('filters.format')}>
          <Segmented<OutFormat>
            ariaLabel={t('filters.format')}
            value={format}
            onChange={setFormat}
            wrap
            options={SLICE_FORMATS.map((value) => ({ value, label: FORMAT_INFO[value].label }))}
          />
        </Field>
        <SliderRow label={t('filters.quality')} value={quality} min={1} max={100} onChange={setQuality} display={`q ${quality}`} disabled={format === 'png'} />
        <p className="field-hint">{t('slice.note')}</p>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {!current ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          {current.status === 'done' && current.output && current.outputUrls ? (
            <>
              <div className="slice-head">
                <span className="mono">
                  {t('slice.result', { n: current.output.files.length })} · {t('slice.total', { size: formatBytes(totalSize) })}
                </span>
                {meta.format ? <span className="tag tag-ghost mono">{FORMAT_INFO[meta.format].label}</span> : null}
              </div>
              <div className="slice-grid" style={{ ['--slice-cols' as string]: String(Math.min(4, Math.max(2, current.output.files.length))) }}>
                {current.output.files.map((file, index) => (
                  <figure key={file.name} className="slice-card">
                    <span className="slice-thumb">
                      <img src={current.outputUrls?.[index]} alt={file.name} draggable={false} />
                    </span>
                    <figcaption className="mono">
                      <span>#{String(index + 1).padStart(2, '0')}</span>
                      <span>
                        {file.width ?? '—'}×{file.height ?? '—'}
                      </span>
                      <span>{formatBytes(file.blob.size)}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
              <p className="field-hint">{t('slice.downloadHint')}</p>
            </>
          ) : (
            <div className="stage-frame">
              <div className="stage-single">
                <img src={current.url} alt={current.name} draggable={false} />
              </div>
              {current.status === 'processing' ? (
                <div className="stage-busy">
                  <span className="spinner spinner-lg" aria-hidden="true" />
                  <span>{t('common.processing')}</span>
                </div>
              ) : null}
            </div>
          )}

          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}

          {current.status === 'idle' || current.status === 'processing' ? (
            <div className="stage-caption mono">
              {current.name} · {current.width && current.height ? `${current.width}×${current.height} · ` : ''}
              {formatBytes(current.size)}
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.slice}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-slices" />}
    />
  );
}
