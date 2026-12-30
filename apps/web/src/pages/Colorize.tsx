import { useEffect, useRef, useState } from 'react';
import { FORMAT_INFO, GRADIENT_PRESETS, decodeToCanvas, formatBytes, gradientMapCanvas } from '@oradraw/core';
import type { ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { MODEL_PACK_FILE, colorizeWithDdcolor } from '../lib/optional';
import type { AiEvent } from '../lib/ai';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type Mode = 'simple' | 'model';

interface ColorizeMeta {
  format?: ImageFormat;
  mode?: Mode;
  scaled?: boolean;
  preset?: string;
  ddMaxSide?: number;
}

const SIMPLE_PRESETS: { id: string; labelKey: I18nKey }[] = [
  { id: 'sepia', labelKey: 'duotone.preset.sepia' },
  { id: 'rose', labelKey: 'duotone.preset.rose' },
  { id: 'cyan', labelKey: 'duotone.preset.cyan' },
  { id: 'amber', labelKey: 'duotone.preset.amber' },
];

export default function ColorizePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<Mode>('colorize.mode', 'simple');
  const [preset, setPreset] = usePersistedState('colorize.preset', 'sepia');
  const [strength, setStrength] = usePersistedState('colorize.strength', 100);
  const [event, setEvent] = useState<AiEvent | null>(null);

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef({ mode, preset, strength });
  optsRef.current = { mode, preset, strength };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optsRef.current;
    setEvent(null);
    const canvas = await decodeToCanvas(item.file, item.name);
    if (opts.mode === 'model') {
      const result = await colorizeWithDdcolor(canvas, {
        onEvent: (e) => setEvent(e),
        missingMessage: t('optional.missing'),
        corruptMessage: t('optional.corrupt'),
        strength: opts.strength,
      });
      const output = await encodeOutput(result.canvas, item, 'original', 92, '_colorized');
      return {
        ...output,
        meta: { ...output.meta, mode: 'model', scaled: result.scaled } satisfies ColorizeMeta,
      };
    }
    const stops = GRADIENT_PRESETS.find((p) => p.id === opts.preset)?.stops ?? GRADIENT_PRESETS[0].stops;
    const result = gradientMapCanvas(canvas, { stops, mix: opts.strength });
    const output = await encodeOutput(result, item, 'original', 92, '_colorized');
    return { ...output, meta: { ...output.meta, mode: 'simple', preset: opts.preset } satisfies ColorizeMeta };
  };

  const runner = useToolRunner(queue, processor, { livePreview: mode !== 'model' });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${preset}|${strength}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as ColorizeMeta;
  const outFile = current?.output?.files[0];
  const activePreset = SIMPLE_PRESETS.find((p) => p.id === preset);

  const params = (
    <>
      <ParamsSection title={t('aiPhoto.mode')}>
        <Segmented<Mode>
          ariaLabel={t('aiPhoto.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'simple', label: t('mode.simple') },
            { value: 'model', label: t('mode.model') },
          ]}
        />
        {mode === 'simple' ? (
          <>
            <div className="preset-grid">
              {SIMPLE_PRESETS.map((p) => {
                const stops = GRADIENT_PRESETS.find((g) => g.id === p.id)?.stops ?? [];
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`preset-btn ${preset === p.id ? 'is-active' : ''}`}
                    aria-pressed={preset === p.id}
                    onClick={() => setPreset(p.id)}
                  >
                    <span className="preset-swatch" style={{ background: `linear-gradient(90deg, ${stops.join(', ')})` }} />
                    <span className="preset-name">{t(p.labelKey)}</span>
                  </button>
                );
              })}
            </div>
            <p className="field-hint">{t('colorize.simpleHint')}</p>
          </>
        ) : (
          <Note>{t('colorize.modelHint', { file: MODEL_PACK_FILE })}</Note>
        )}
        <SliderRow label={t('colorize.strength')} value={strength} min={0} max={100} onChange={setStrength} display={`${strength}%`} />
      </ParamsSection>
      <ParamsSection title={t('colorize.noteTitle')}>
        <Note>{t('colorize.note')}</Note>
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
                <span>
                  {mode === 'model' && event
                    ? event.stage === 'inference'
                      ? t('cutout.inferencing')
                      : t('cutout.loadingModel', { p: Math.round((event.progress ?? 0) * 100) })
                    : t('common.processing')}
                </span>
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
                    {meta.mode === 'model'
                      ? 'DDColor'
                      : activePreset
                        ? t(activePreset.labelKey)
                        : t('mode.simpleShort')}
                  </span>
                }
              />
              {meta.scaled ? <Note tone="warn">{t('colorize.scaled', { n: 1536 })}</Note> : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.colorize}
      params={params}
      stage={stage}
      livePreview={mode !== 'model'}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-colorized" />}
    />
  );
}
