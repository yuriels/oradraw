import { useEffect, useRef } from 'react';
import {
  FORMAT_INFO,
  MOTION_BLUR_PRESET_IDS,
  MOTION_BLUR_PRESETS,
  decodeToCanvas,
  formatBytes,
  normalizeMotionBlur,
  resolveMotionBlur,
} from '@oradraw/core';
import type { ImageFormat, MotionBlurMode, MotionBlurOptions, MotionBlurPresetId, ProcessOutput } from '@oradraw/core';
import { filterMotionBlurCanvas } from '../lib/pixelFilter';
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

interface MotionMeta {
  format?: ImageFormat;
  preset?: MotionBlurPresetId | null;
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

const MODE_OPTIONS: { value: MotionBlurMode; labelKey: I18nKey }[] = [
  { value: 'linear', labelKey: 'motion.mode.linear' },
  { value: 'radial', labelKey: 'motion.mode.radial' },
  { value: 'spin', labelKey: 'motion.mode.spin' },
];

export default function MotionBlurPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<MotionBlurPresetId | null>(
    'motion.preset',
    'speed',
    (raw) => (typeof raw === 'string' && raw in MOTION_BLUR_PRESETS ? (raw as MotionBlurPresetId) : 'speed'),
  );
  const [options, setOptions] = usePersistedState<MotionBlurOptions>(
    'motion.options',
    () => resolveMotionBlur('speed'),
    (raw) => normalizeMotionBlur((raw ?? {}) as Partial<MotionBlurOptions>),
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const commit = (next: MotionBlurOptions, preset: MotionBlurPresetId | null) => {
    optionsRef.current = next;
    setOptions(next);
    setPresetId(preset);
  };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = await filterMotionBlurCanvas(canvas, optionsRef.current, signal);
    const output = await encodeOutput(result, item, 'original', 92, '_motion');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } satisfies MotionMeta };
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

  const applyPreset = (id: MotionBlurPresetId) => commit(resolveMotionBlur(id), id);
  const patch = (key: 'length' | 'angle' | 'centerX' | 'centerY', value: number) => commit(normalizeMotionBlur({ ...optionsRef.current, [key]: value }), null);
  const setMode = (mode: MotionBlurMode) => commit(normalizeMotionBlur({ ...optionsRef.current, mode }), null);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as MotionMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('motion.preset')}>
        <div className="chip-row" role="group" aria-label={t('motion.preset')}>
          {MOTION_BLUR_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${presetId === id ? 'is-active' : ''}`}
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
            >
              {t(`motion.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
      </ParamsSection>
      <ParamsSection title={t('motion.adjust')}>
        <div className="field">
          <div className="field-label">{t('motion.mode')}</div>
          <Segmented<MotionBlurMode>
            ariaLabel={t('motion.mode')}
            value={options.mode}
            onChange={setMode}
            options={MODE_OPTIONS.map((item) => ({ value: item.value, label: t(item.labelKey) }))}
          />
        </div>
        <SliderRow label={t('motion.length')} value={options.length} min={1} max={100} onChange={(v) => patch('length', v)} />
        {options.mode === 'linear' ? (
          <SliderRow label={t('motion.angle')} value={options.angle} min={-180} max={180} onChange={(v) => patch('angle', v)} display={`${signed(options.angle)}°`} />
        ) : (
          <>
            <SliderRow label={t('motion.centerX')} value={options.centerX} min={0} max={100} onChange={(v) => patch('centerX', v)} display={`${options.centerX}%`} />
            <SliderRow label={t('motion.centerY')} value={options.centerY} min={0} max={100} onChange={(v) => patch('centerY', v)} display={`${options.centerY}%`} />
          </>
        )}
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => applyPreset('speed')}>
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('motion.note')}</Note>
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
                    {meta.preset ? t(`motion.preset.${meta.preset}` as I18nKey) : t('motion.custom')}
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
      tool={TOOL_MAP['motion-blur']}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-motion-blur" />}
    />
  );
}
