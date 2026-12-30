import { useEffect, useRef } from 'react';
import {
  FORMAT_INFO,
  SOFT_GLOW_PRESET_IDS,
  SOFT_GLOW_PRESETS,
  decodeToCanvas,
  formatBytes,
  normalizeSoftGlowOptions,
  resolveSoftGlow,
  softGlowCanvas,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput, SoftGlowOptions, SoftGlowPresetId } from '@oradraw/core';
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

interface GlowMeta {
  format?: ImageFormat;
  preset?: SoftGlowPresetId | null;
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

export default function GlowPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<SoftGlowPresetId | null>(
    'glow.preset',
    'soft',
    (raw) => (typeof raw === 'string' && raw in SOFT_GLOW_PRESETS ? (raw as SoftGlowPresetId) : 'soft'),
  );
  const [options, setOptions] = usePersistedState<SoftGlowOptions>(
    'glow.options',
    () => resolveSoftGlow('soft'),
    (raw) => normalizeSoftGlowOptions((raw ?? {}) as Partial<SoftGlowOptions>),
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const commit = (next: SoftGlowOptions, preset: SoftGlowPresetId | null) => {
    optionsRef.current = next;
    setOptions(next);
    setPresetId(preset);
  };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = softGlowCanvas(canvas, optionsRef.current);
    const output = await encodeOutput(result, item, 'original', 92, '_glow');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } satisfies GlowMeta };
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

  const applyPreset = (id: SoftGlowPresetId) => commit(resolveSoftGlow(id), id);
  const patch = (key: keyof SoftGlowOptions, value: number) => commit(normalizeSoftGlowOptions({ ...optionsRef.current, [key]: value }), null);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as GlowMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('glow.preset')}>
        <div className="chip-row" role="group" aria-label={t('glow.preset')}>
          {SOFT_GLOW_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${presetId === id ? 'is-active' : ''}`}
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
            >
              {t(`glow.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
      </ParamsSection>
      <ParamsSection title={t('glow.adjust')}>
        <SliderRow label={t('glow.glow')} value={options.glow} min={0} max={100} onChange={(v) => patch('glow', v)} />
        <SliderRow label={t('glow.softFocus')} value={options.softFocus} min={0} max={100} onChange={(v) => patch('softFocus', v)} />
        <SliderRow label={t('glow.radius')} value={options.radius} min={0} max={100} onChange={(v) => patch('radius', v)} />
        <SliderRow label={t('glow.threshold')} value={options.threshold} min={0} max={100} onChange={(v) => patch('threshold', v)} />
        <SliderRow label={t('glow.tint')} value={options.tint} min={-100} max={100} onChange={(v) => patch('tint', v)} display={signed(options.tint)} />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => applyPreset('soft')}>
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('glow.note')}</Note>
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
                    {meta.preset ? t(`glow.preset.${meta.preset}` as I18nKey) : t('glow.custom')}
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
      tool={TOOL_MAP.glow}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-glow" />}
    />
  );
}
