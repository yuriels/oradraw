import { useEffect, useRef } from 'react';
import { ENHANCE_PRESETS, ENHANCE_PRESET_IDS, FORMAT_INFO, applyEnhance, decodeToCanvas, formatBytes, resolveEnhance } from '@oradraw/core';
import type { EnhanceOptions, EnhancePresetId, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface EnhanceMeta {
  format?: ImageFormat;
  preset?: EnhancePresetId;
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

export default function EnhancePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [preset, setPreset] = usePersistedState<EnhancePresetId>('enhance.preset', 'natural');
  const [options, setOptions] = usePersistedState<EnhanceOptions>('enhance.options', ENHANCE_PRESETS.natural);

  const queue = useImageQueue({ initialFiles });
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(preset);
  presetRef.current = preset;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = applyEnhance(canvas, optionsRef.current);
    const output = await encodeOutput(result, item, 'original', 92, '_enhanced');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = [options.exposure, options.shadows, options.highlights, options.clarity, options.dehaze, options.vibrance, options.autoLevels].join('|');
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyPreset = (id: EnhancePresetId) => {
    setPreset(id);
    setOptions(resolveEnhance(id));
  };
  const patch = (key: keyof EnhanceOptions) => (value: number | boolean) =>
    setOptions((prev) => resolveEnhance('natural', { ...prev, [key]: value }));

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as EnhanceMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('enhance.preset')}>
        <div className="chip-row" role="group" aria-label={t('enhance.preset')}>
          {ENHANCE_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${preset === id ? 'is-active' : ''}`}
              aria-pressed={preset === id}
              onClick={() => applyPreset(id)}
            >
              {t(`enhance.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
        <CheckRow checked={options.autoLevels} onChange={(v) => patch('autoLevels')(v)} label={t('enhance.autoLevels')} />
        <p className="field-hint">{t('enhance.presetHint')}</p>
      </ParamsSection>
      <ParamsSection title={t('enhance.adjust')}>
        <SliderRow label={t('enhance.exposure')} value={options.exposure} min={-100} max={100} onChange={patch('exposure')} display={signed(options.exposure)} />
        <SliderRow label={t('enhance.shadows')} value={options.shadows} min={0} max={100} onChange={patch('shadows')} />
        <SliderRow label={t('enhance.highlights')} value={options.highlights} min={0} max={100} onChange={patch('highlights')} />
        <SliderRow label={t('enhance.clarity')} value={options.clarity} min={0} max={100} onChange={patch('clarity')} />
        <SliderRow label={t('enhance.dehaze')} value={options.dehaze} min={0} max={100} onChange={patch('dehaze')} />
        <SliderRow label={t('enhance.vibrance')} value={options.vibrance} min={-100} max={100} onChange={patch('vibrance')} display={signed(options.vibrance)} />
        <Note>{t('enhance.note')}</Note>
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
                extra={<span className="mono tag tag-ghost">{t(`enhance.preset.${meta.preset ?? preset}` as I18nKey)}</span>}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.enhance}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-enhanced" />}
    />
  );
}
