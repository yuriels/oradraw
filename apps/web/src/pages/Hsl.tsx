import { useEffect, useRef } from 'react';
import {
  FORMAT_INFO,
  HSL_PRESET_IDS,
  HSL_RANGE_COLORS,
  HSL_RANGE_IDS,
  decodeToCanvas,
  formatBytes,
  resolveHsl,
  resolveHslPreset,
} from '@oradraw/core';
import type { HslOptions, HslPresetId, HslRangeId, ImageFormat, ProcessOutput } from '@oradraw/core';
import { filterHslCanvas } from '../lib/pixelFilter';
import { usePersistedState } from '../lib/memory';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';

interface HslMeta {
  format?: ImageFormat;
  preset?: HslPresetId | null;
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

export default function HslPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<HslPresetId | null>(
    'hsl.preset',
    'vivid',
    (raw) => (typeof raw === 'string' && (HSL_PRESET_IDS as string[]).includes(raw) ? (raw as HslPresetId) : 'vivid'),
  );
  const [options, setOptions] = usePersistedState<HslOptions>(
    'hsl.options',
    () => resolveHslPreset('vivid'),
    (raw) => resolveHsl((raw ?? {}) as Partial<HslOptions>),
  );
  const [range, setRange] = usePersistedState<HslRangeId>(
    'hsl.range',
    'orange',
    (raw) => (typeof raw === 'string' && (HSL_RANGE_IDS as string[]).includes(raw) ? (raw as HslRangeId) : 'orange'),
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const commit = (next: HslOptions, preset: HslPresetId | null) => {
    optionsRef.current = next;
    setOptions(next);
    setPresetId(preset);
  };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = await filterHslCanvas(canvas, optionsRef.current, signal);
    const output = await encodeOutput(result, item, 'original', 92, '_hsl');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } satisfies HslMeta };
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

  const applyPreset = (id: HslPresetId) => {
    commit(resolveHslPreset(id), id);
  };

  const patch = (key: 'h' | 's' | 'l', value: number) => {
    const cur = optionsRef.current;
    const next: HslOptions = { ...cur, [range]: { ...cur[range], [key]: value } };
    commit(next, null);
  };

  const resetRange = () => {
    const cur = optionsRef.current;
    commit({ ...cur, [range]: { h: 0, s: 0, l: 0 } }, null);
  };

  const resetAll = () => {
    commit(resolveHsl({}), null);
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as HslMeta;
  const outFile = current?.output?.files[0];
  const adjust = options[range];

  const params = (
    <>
      <ParamsSection title={t('hsl.preset')}>
        <div className="chip-row" role="group" aria-label={t('hsl.preset')}>
          {HSL_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${presetId === id ? 'is-active' : ''}`}
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
            >
              {t(`hsl.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
      </ParamsSection>
      <ParamsSection title={t('hsl.rangeTitle')}>
        <div className="hsl-range-grid" role="group" aria-label={t('hsl.rangeTitle')}>
          {HSL_RANGE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`hsl-range-btn ${range === id ? 'is-active' : ''}`}
              aria-pressed={range === id}
              onClick={() => setRange(id)}
            >
              <i className="hsl-swatch" style={{ background: HSL_RANGE_COLORS[id] }} aria-hidden="true" />
              <span>{t(`hsl.range.${id}` as I18nKey)}</span>
            </button>
          ))}
        </div>
      </ParamsSection>
      <ParamsSection title={t('hsl.adjust')}>
        <p className="field-hint">
          {t('hsl.rangeTitle')} · <strong>{t(`hsl.range.${range}` as I18nKey)}</strong>
        </p>
        <SliderRow label={t('hsl.hue')} value={adjust.h} min={-100} max={100} onChange={(v) => patch('h', v)} display={signed(adjust.h)} />
        <SliderRow
          label={t('hsl.saturation')}
          value={adjust.s}
          min={-100}
          max={100}
          onChange={(v) => patch('s', v)}
          display={signed(adjust.s)}
        />
        <SliderRow
          label={t('hsl.lightness')}
          value={adjust.l}
          min={-100}
          max={100}
          onChange={(v) => patch('l', v)}
          display={signed(adjust.l)}
        />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={resetRange}>
            {t('hsl.resetRange')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={resetAll}>
            {t('hsl.resetAll')}
          </button>
        </div>
        <Note>{t('hsl.note')}</Note>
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
                    {meta.preset ? t(`hsl.preset.${meta.preset}` as I18nKey) : t('hsl.custom')}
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
      tool={TOOL_MAP.hsl}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-hsl" />}
    />
  );
}
