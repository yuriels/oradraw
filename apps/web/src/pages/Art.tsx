import { useEffect, useRef } from 'react';
import { ART_STYLE_IDS, FORMAT_INFO, decodeToCanvas, formatBytes, resolveArt } from '@oradraw/core';
import type { ArtOptions, ArtStyle, ImageFormat, ProcessOutput } from '@oradraw/core';
import { filterArtCanvas } from '../lib/pixelFilter';
import { usePersistedState } from '../lib/memory';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';

interface ArtMeta {
  format?: ImageFormat;
  style?: ArtStyle;
}

export default function ArtPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [options, setOptions] = usePersistedState<ArtOptions>(
    'art.options',
    () => resolveArt('oil'),
    (raw) => {
      const r = (raw ?? {}) as Partial<ArtOptions>;
      return resolveArt(r.style ?? 'oil', r);
    },
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = await filterArtCanvas(canvas, optionsRef.current, signal);
    const output = await encodeOutput(result, item, 'original', 92, '_art');
    return { ...output, meta: { ...output.meta, style: optionsRef.current.style } satisfies ArtMeta };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = JSON.stringify(options);
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyStyle = (style: ArtStyle) => setOptions(resolveArt(style));
  const patch = (key: 'brush' | 'paper', value: number) => setOptions((prev) => resolveArt(prev.style, { ...prev, [key]: value }));

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as ArtMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('art.style')}>
        <Segmented<ArtStyle>
          ariaLabel={t('art.style')}
          value={options.style}
          onChange={applyStyle}
          options={ART_STYLE_IDS.map((style) => ({ value: style, label: t(`art.style.${style}` as I18nKey) }))}
          wrap
        />
      </ParamsSection>
      <ParamsSection title={t('art.adjust')}>
        <SliderRow label={t('art.brush')} value={options.brush} min={1} max={8} onChange={(v) => patch('brush', v)} />
        <SliderRow label={t('art.paper')} value={options.paper} min={0} max={100} onChange={(v) => patch('paper', v)} />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => applyStyle(options.style)}>
            {t('art.reset')}
          </button>
        </div>
        <Note>{t('art.note')}</Note>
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
              <ResultFileRow
                file={outFile}
                extra={
                  <span className="mono tag tag-ghost">
                    {t(`art.style.${meta.style ?? options.style}` as I18nKey)}
                  </span>
                }
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.art}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-art" />}
    />
  );
}
