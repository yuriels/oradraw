import { useEffect, useRef } from 'react';
import {
  FORMAT_INFO,
  SOCIAL_PRESETS,
  SOCIAL_PRESET_IDS,
  decodeToCanvas,
  formatBytes,
  resolveSocialCropOptions,
  socialCropCanvas,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput, SocialPresetId } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { OUT_FORMAT_OPTIONS, encodeOutput, sourceFormatLabel, type OutFormat } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface SocialMeta {
  format?: ImageFormat;
  preset?: SocialPresetId;
}

export default function SocialCropPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [preset, setPreset] = usePersistedState<SocialPresetId>(
    'social-crop.preset',
    'xhs34',
    (raw) => ((SOCIAL_PRESET_IDS as string[]).includes(String(raw)) ? (raw as SocialPresetId) : 'xhs34'),
  );
  const [focusX, setFocusX] = usePersistedState('social-crop.focusX', 50);
  const [focusY, setFocusY] = usePersistedState('social-crop.focusY', 50);
  const [zoom, setZoom] = usePersistedState('social-crop.zoom', 100);
  const [format, setFormat] = usePersistedState<OutFormat>('social-crop.format', 'jpeg');
  const [quality, setQuality] = usePersistedState('social-crop.quality', 92);

  const queue = useImageQueue({ initialFiles });
  const options = resolveSocialCropOptions({ preset, focusX, focusY, zoom });
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const opts = optionsRef.current;
    const canvas = await decodeToCanvas(item.file, item.name);
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    const result = socialCropCanvas(canvas, opts);
    const output = await encodeOutput(result, item, format, quality, '_social');
    return {
      ...output,
      meta: { ...output.meta, preset: opts.preset, focusX: opts.focusX, focusY: opts.focusY, zoom: opts.zoom } satisfies SocialMeta & Record<string, unknown>,
    };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = JSON.stringify({ options, format, quality });
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as SocialMeta;
  const outFile = current?.output?.files[0];
  const size = SOCIAL_PRESETS[options.preset];

  const params = (
    <>
      <ParamsSection title={t('social.preset')}>
        <div className="chip-row" role="group" aria-label={t('social.preset')}>
          {SOCIAL_PRESET_IDS.map((id) => {
            const dims = SOCIAL_PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                className={`chip ${preset === id ? 'is-active' : ''}`}
                aria-pressed={preset === id}
                title={`${dims.width}×${dims.height}`}
                onClick={() => setPreset(id)}
              >
                {t(`social.preset.${id}` as I18nKey)}
              </button>
            );
          })}
        </div>
        <p className="field-hint">{t('social.sizeHint', { w: size.width, h: size.height })}</p>
      </ParamsSection>

      <ParamsSection title={t('social.compose')}>
        <SliderRow label={t('social.focusX')} value={focusX} min={0} max={100} onChange={setFocusX} display={`${focusX}%`} />
        <SliderRow label={t('social.focusY')} value={focusY} min={0} max={100} onChange={setFocusY} display={`${focusY}%`} />
        <SliderRow label={t('social.zoom')} value={zoom} min={100} max={250} step={5} onChange={setZoom} display={`${zoom}%`} />
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setFocusX(50);
              setFocusY(50);
              setZoom(100);
            }}
          >
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('social.note')}</Note>
      </ParamsSection>

      <ParamsSection title={t('filters.output')}>
        <Field label={t('filters.format')}>
          <Segmented<OutFormat>
            ariaLabel={t('filters.format')}
            value={format}
            onChange={setFormat}
            wrap
            options={OUT_FORMAT_OPTIONS.map((value) => ({
              value,
              label: value === 'original' ? t('compress.formatOriginal') : FORMAT_INFO[value].label,
            }))}
          />
        </Field>
        <SliderRow label={t('filters.quality')} value={quality} min={1} max={100} onChange={setQuality} display={`q ${quality}`} disabled={format === 'png'} />
        {format === 'png' ? <p className="field-hint">{t('filters.pngHint')}</p> : null}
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
                  width: outFile.width ?? size.width,
                  height: outFile.height ?? size.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  <span className="mono tag tag-ghost">
                    {meta.preset ? t(`social.preset.${meta.preset}` as I18nKey) : ''} · {size.width}×{size.height}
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
      tool={TOOL_MAP['social-crop']}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-social" />}
    />
  );
}
