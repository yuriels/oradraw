import { useEffect, useRef } from 'react';
import {
  DEFAULT_FILTER_ADJUST,
  FILTER_PRESET_IDS,
  FORMAT_INFO,
  applyFilters,
  decodeToCanvas,
  filterToCss,
  formatBytes,
  resolveFilter,
} from '@oradraw/core';
import type { FilterAdjust, FilterPresetId, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { OUT_FORMAT_OPTIONS, encodeOutput, sourceFormatLabel, type OutFormat } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface FilterMeta {
  format?: ImageFormat;
  width?: number;
  height?: number;
  preset?: FilterPresetId;
}

const PRESET_SWATCH = 'linear-gradient(135deg, #0c8795 0%, #f0de45 48%, #c85a46 100%)';

export default function FiltersPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [preset, setPreset] = usePersistedState<FilterPresetId>('filters.preset', 'original');
  const [adjust, setAdjust] = usePersistedState<FilterAdjust>('filters.adjust', { ...DEFAULT_FILTER_ADJUST });
  const [format, setFormat] = usePersistedState<OutFormat>('filters.format', 'original');
  const [quality, setQuality] = usePersistedState('filters.quality', 88);

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = applyFilters(canvas, preset, adjust);
    const output = await encodeOutput(result, item, format, quality, `_${preset}`);
    return { ...output, meta: { ...output.meta, preset } };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${preset}|${adjust.brightness}|${adjust.contrast}|${adjust.saturation}|${adjust.temperature}|${format}|${quality}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as FilterMeta;
  const outFile = current?.output?.files[0];
  const resolved = resolveFilter(preset, adjust);
  const dirty = adjust.brightness !== 0 || adjust.contrast !== 0 || adjust.saturation !== 0 || adjust.temperature !== 0;

  const setField = (key: keyof FilterAdjust) => (value: number) => setAdjust((prev) => ({ ...prev, [key]: value }));

  const params = (
    <>
      <ParamsSection title={t('filters.preset')}>
        <div className="preset-grid" role="group" aria-label={t('filters.preset')}>
          {FILTER_PRESET_IDS.map((id) => {
            const p = resolveFilter(id);
            return (
              <button
                key={id}
                type="button"
                className={`preset-btn ${preset === id ? 'is-active' : ''}`}
                aria-pressed={preset === id}
                onClick={() => setPreset(id)}
              >
                <span className="preset-swatch" style={{ backgroundImage: PRESET_SWATCH, filter: filterToCss(p) }} aria-hidden="true" />
                <span className="preset-name">{t(`filters.preset.${id}` as I18nKey)}</span>
              </button>
            );
          })}
        </div>
        <p className="field-hint">{t('filters.presetHint')}</p>
      </ParamsSection>

      <ParamsSection title={t('filters.adjust')}>
        <SliderRow label={t('filters.brightness')} value={adjust.brightness} min={-100} max={100} onChange={setField('brightness')} display={`${adjust.brightness > 0 ? '+' : ''}${adjust.brightness}`} />
        <SliderRow label={t('filters.contrast')} value={adjust.contrast} min={-100} max={100} onChange={setField('contrast')} display={`${adjust.contrast > 0 ? '+' : ''}${adjust.contrast}`} />
        <SliderRow label={t('filters.saturation')} value={adjust.saturation} min={-100} max={100} onChange={setField('saturation')} display={`${adjust.saturation > 0 ? '+' : ''}${adjust.saturation}`} />
        <SliderRow label={t('filters.temperature')} value={adjust.temperature} min={-100} max={100} onChange={setField('temperature')} display={`${adjust.temperature > 0 ? '+' : ''}${adjust.temperature}`} />
        <button type="button" className="btn btn-outline btn-sm" disabled={!dirty} onClick={() => setAdjust({ ...DEFAULT_FILTER_ADJUST })}>
          <Icon name="refresh" size={14} />
          {t('filters.reset')}
        </button>
        <Note>{t('filters.note')}</Note>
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
              {formatBytes(current.size)} · {t(`filters.preset.${preset}` as I18nKey)}
              {dirty ? ` · ${t('filters.adjusted')}` : ''}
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
                  width: meta.width ?? outFile.width ?? current.width,
                  height: meta.height ?? outFile.height ?? current.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  <span className="mono tag tag-ghost">
                    {t('filters.stats', {
                      preset: t(`filters.preset.${meta.preset ?? preset}` as I18nKey),
                      css: filterToCss(resolved),
                    })}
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
      tool={TOOL_MAP.filters}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-filtered" />}
    />
  );
}
