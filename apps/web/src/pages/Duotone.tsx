import { useEffect, useRef } from 'react';
import { FORMAT_INFO, GRADIENT_PRESETS, decodeToCanvas, formatBytes, gradientMapCanvas } from '@oradraw/core';
import type { GradientPreset, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface DuotoneMeta {
  format?: ImageFormat;
}

const PRESET_LABEL: Record<string, I18nKey> = {
  ink: 'duotone.preset.ink',
  mono: 'duotone.preset.mono',
  sunset: 'duotone.preset.sunset',
  cyan: 'duotone.preset.cyan',
  sepia: 'duotone.preset.sepia',
  neon: 'duotone.preset.neon',
  rose: 'duotone.preset.rose',
  amber: 'duotone.preset.amber',
};

export default function DuotonePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<string | null>('duotone.presetId', 'ink');
  const initial = GRADIENT_PRESETS[0].stops;
  const [start, setStart] = usePersistedState('duotone.start', initial[0]);
  const [mid, setMid] = usePersistedState('duotone.mid', initial[1] ?? '#808080');
  const [end, setEnd] = usePersistedState('duotone.end', initial[2] ?? '#ffffff');
  const [midOn, setMidOn] = usePersistedState('duotone.midOn', true);
  const [invert, setInvert] = usePersistedState('duotone.invert', false);
  const [mix, setMix] = usePersistedState('duotone.mix', 100);

  const stops = midOn ? [start, mid, end] : [start, end];

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef({ stops, invert, mix });
  optsRef.current = { stops, invert, mix };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = gradientMapCanvas(canvas, optsRef.current);
    return encodeOutput(result, item, 'original', 92, '_duotone');
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${stops.join(',')}|${invert}|${mix}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyPreset = (preset: GradientPreset) => {
    setPresetId(preset.id);
    setStart(preset.stops[0]);
    if (preset.stops.length >= 3) {
      setMid(preset.stops[1]);
      setEnd(preset.stops[2]);
      setMidOn(true);
    } else {
      setEnd(preset.stops[1]);
    }
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as DuotoneMeta;
  const outFile = current?.output?.files[0];
  const activePreset = GRADIENT_PRESETS.find((p) => p.id === presetId);
  const gradientCss = `linear-gradient(90deg, ${stops.join(', ')})`;

  const params = (
    <>
      <ParamsSection title={t('duotone.preset')}>
        <div className="preset-grid">
          {GRADIENT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`preset-btn ${presetId === preset.id ? 'is-active' : ''}`}
              aria-pressed={presetId === preset.id}
              onClick={() => applyPreset(preset)}
            >
              <span className="preset-swatch" style={{ background: `linear-gradient(90deg, ${preset.stops.join(', ')})` }} />
              <span className="preset-name">{t(PRESET_LABEL[preset.id] ?? 'duotone.preset')}</span>
            </button>
          ))}
        </div>
        {!activePreset ? (
          <p className="field-hint">
            {t('duotone.preset')} · <span className="mono">{gradientCss}</span>
          </p>
        ) : null}
      </ParamsSection>
      <ParamsSection title={t('duotone.stops')}>
        <Field label={t('duotone.start')}>
          <ColorField
            value={start}
            onChange={(v) => {
              setStart(v);
              setPresetId(null);
            }}
          />
        </Field>
        <CheckRow
          checked={midOn}
          onChange={(v) => {
            setMidOn(v);
            setPresetId(null);
          }}
          label={t('duotone.midOn')}
        />
        {midOn ? (
          <Field label={t('duotone.mid')}>
            <ColorField
              value={mid}
              onChange={(v) => {
                setMid(v);
                setPresetId(null);
              }}
            />
          </Field>
        ) : null}
        <Field label={t('duotone.end')}>
          <ColorField
            value={end}
            onChange={(v) => {
              setEnd(v);
              setPresetId(null);
            }}
          />
        </Field>
        <CheckRow checked={invert} onChange={setInvert} label={t('duotone.invert')} />
        <SliderRow label={t('duotone.mix')} value={mix} min={0} max={100} onChange={setMix} display={`${mix}%`} />
        <Note>{t('duotone.note')}</Note>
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
                    {activePreset ? t(PRESET_LABEL[activePreset.id] ?? 'duotone.preset') : t('duotone.custom')}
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
      tool={TOOL_MAP.duotone}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-duotone" />}
    />
  );
}
