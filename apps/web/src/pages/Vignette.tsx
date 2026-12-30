import { useEffect, useRef } from 'react';
import {
  FORMAT_INFO,
  VIGNETTE_GRAIN_PRESET_IDS,
  VIGNETTE_GRAIN_PRESETS,
  decodeToCanvas,
  formatBytes,
  resolveVignetteGrain,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput, VignetteGrainOptions, VignetteGrainPresetId } from '@oradraw/core';
import { filterVignetteCanvas } from '../lib/pixelFilter';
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

interface VignetteMeta {
  format?: ImageFormat;
  preset?: VignetteGrainPresetId | null;
}

type SizeValue = '1' | '2' | '3';

const SIZE_OPTIONS: { value: SizeValue; label: I18nKey }[] = [
  { value: '1', label: 'vignette.size.1' },
  { value: '2', label: 'vignette.size.2' },
  { value: '3', label: 'vignette.size.3' },
];

export default function VignettePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<VignetteGrainPresetId | null>(
    'vignette.preset',
    'light',
    (raw) => (typeof raw === 'string' && raw in VIGNETTE_GRAIN_PRESETS ? (raw as VignetteGrainPresetId) : 'light'),
  );
  const [options, setOptions] = usePersistedState<VignetteGrainOptions>(
    'vignette.options',
    () => resolveVignetteGrain('light'),
    (raw) => resolveVignetteGrain('light', (raw ?? {}) as Partial<VignetteGrainOptions>),
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const commit = (next: VignetteGrainOptions, preset: VignetteGrainPresetId | null) => {
    optionsRef.current = next;
    setOptions(next);
    setPresetId(preset);
  };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = await filterVignetteCanvas(canvas, optionsRef.current, signal);
    const output = await encodeOutput(result, item, 'original', 92, '_vignette');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } satisfies VignetteMeta };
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

  const applyPreset = (id: VignetteGrainPresetId) => commit(resolveVignetteGrain(id), id);
  const patch = (key: 'amount' | 'mid' | 'grain' | 'grainSize', value: number) => commit({ ...optionsRef.current, [key]: value }, null);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as VignetteMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('vignette.preset')}>
        <div className="chip-row" role="group" aria-label={t('vignette.preset')}>
          {VIGNETTE_GRAIN_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${presetId === id ? 'is-active' : ''}`}
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
            >
              {t(`vignette.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
      </ParamsSection>
      <ParamsSection title={t('vignette.adjust')}>
        <SliderRow label={t('vignette.amount')} value={options.amount} min={0} max={100} onChange={(v) => patch('amount', v)} />
        <SliderRow label={t('vignette.mid')} value={options.mid} min={0} max={100} onChange={(v) => patch('mid', v)} />
        <SliderRow label={t('vignette.grain')} value={options.grain} min={0} max={100} onChange={(v) => patch('grain', v)} />
        <div className="field">
          <div className="field-label">{t('vignette.grainSize')}</div>
          <Segmented
            value={String(options.grainSize) as SizeValue}
            options={SIZE_OPTIONS.map((opt) => ({ value: opt.value, label: t(opt.label) }))}
            onChange={(v) => patch('grainSize', Number(v))}
            ariaLabel={t('vignette.grainSize')}
          />
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => applyPreset('light')}>
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('vignette.note')}</Note>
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
                    {meta.preset ? t(`vignette.preset.${meta.preset}` as I18nKey) : t('vignette.custom')}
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
      tool={TOOL_MAP.vignette}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-vignette" />}
    />
  );
}
