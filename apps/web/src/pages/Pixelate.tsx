import { useEffect, useRef } from 'react';
import {
  FORMAT_INFO,
  PIXELATE_PRESET_IDS,
  PIXELATE_PRESETS,
  decodeToCanvas,
  formatBytes,
  normalizePixelate,
  resolvePixelate,
} from '@oradraw/core';
import type { ImageFormat, PixelPaletteMode, PixelateOptions, PixelatePresetId, ProcessOutput } from '@oradraw/core';
import { filterPixelateCanvas } from '../lib/pixelFilter';
import { usePersistedState } from '../lib/memory';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';

interface PixelMeta {
  format?: ImageFormat;
  preset?: PixelatePresetId | null;
}

const PALETTE_OPTIONS: { value: PixelPaletteMode; labelKey: I18nKey }[] = [
  { value: 'auto', labelKey: 'pixel.palette.auto' },
  { value: 'gameboy', labelKey: 'pixel.palette.gameboy' },
  { value: 'pico8', labelKey: 'pixel.palette.pico8' },
  { value: 'mono', labelKey: 'pixel.palette.mono' },
];

export default function PixelatePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<PixelatePresetId | null>(
    'pixel.preset',
    'classic',
    (raw) => (typeof raw === 'string' && raw in PIXELATE_PRESETS ? (raw as PixelatePresetId) : 'classic'),
  );
  const [options, setOptions] = usePersistedState<PixelateOptions>(
    'pixel.options',
    () => resolvePixelate('classic'),
    (raw) => normalizePixelate((raw ?? {}) as Partial<PixelateOptions>),
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const commit = (next: PixelateOptions, preset: PixelatePresetId | null) => {
    optionsRef.current = next;
    setOptions(next);
    setPresetId(preset);
  };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = await filterPixelateCanvas(canvas, optionsRef.current, signal);
    const output = await encodeOutput(result, item, 'original', 92, '_pixel');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } satisfies PixelMeta };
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

  const applyPreset = (id: PixelatePresetId) => commit(resolvePixelate(id), id);
  const patch = (key: 'block' | 'colors', value: number) => commit(normalizePixelate({ ...optionsRef.current, [key]: value }), null);
  const setPalette = (palette: PixelPaletteMode) => commit(normalizePixelate({ ...optionsRef.current, palette }), null);
  const setDither = (dither: boolean) => commit(normalizePixelate({ ...optionsRef.current, dither }), null);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as PixelMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('pixel.preset')}>
        <div className="chip-row" role="group" aria-label={t('pixel.preset')}>
          {PIXELATE_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${presetId === id ? 'is-active' : ''}`}
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
            >
              {t(`pixel.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
      </ParamsSection>
      <ParamsSection title={t('pixel.adjust')}>
        <SliderRow label={t('pixel.block')} value={options.block} min={2} max={64} onChange={(v) => patch('block', v)} display={`${options.block}px`} />
        <div className="field">
          <div className="field-label">{t('pixel.palette')}</div>
          <Segmented<PixelPaletteMode>
            ariaLabel={t('pixel.palette')}
            value={options.palette}
            onChange={setPalette}
            options={PALETTE_OPTIONS.map((item) => ({ value: item.value, label: t(item.labelKey) }))}
            wrap
          />
        </div>
        {options.palette === 'auto' ? (
          <SliderRow label={t('pixel.colors')} value={options.colors} min={2} max={64} onChange={(v) => patch('colors', v)} />
        ) : null}
        <CheckRow checked={options.dither} onChange={setDither} label={t('pixel.dither')} />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => applyPreset('classic')}>
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('pixel.note')}</Note>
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
                    {meta.preset ? t(`pixel.preset.${meta.preset}` as I18nKey) : t('pixel.custom')}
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
      tool={TOOL_MAP.pixelate}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-pixelate" />}
    />
  );
}
