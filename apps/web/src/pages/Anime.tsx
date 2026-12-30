import { useEffect, useRef } from 'react';
import { ANIME_PRESETS, FORMAT_INFO, animeStyleCanvas, decodeToCanvas, formatBytes } from '@oradraw/core';
import type { AnimeOptions, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type PresetId = 'fresh' | 'vivid';

interface AnimeMeta {
  format?: ImageFormat;
  preset?: PresetId | 'custom';
}

export default function AnimePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [preset, setPreset] = usePersistedState<PresetId | 'custom'>('anime.preset', 'fresh');
  const [options, setOptions] = usePersistedState<AnimeOptions>('anime.options', { ...ANIME_PRESETS.fresh });

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef(options);
  optsRef.current = options;
  const presetRef = useRef(preset);
  presetRef.current = preset;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = animeStyleCanvas(canvas, optsRef.current);
    const output = await encodeOutput(result, item, 'original', 92, '_anime');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } satisfies AnimeMeta };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${JSON.stringify(options)}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyPreset = (id: PresetId) => {
    setPreset(id);
    setOptions({ ...ANIME_PRESETS[id] });
  };
  const patch = (key: keyof AnimeOptions) => (value: number) => {
    setPreset('custom');
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as AnimeMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('anime.style')}>
        <div className="chip-row" role="group" aria-label={t('anime.style')}>
          <button type="button" className={`chip ${preset === 'fresh' ? 'is-active' : ''}`} aria-pressed={preset === 'fresh'} onClick={() => applyPreset('fresh')}>
            {t('anime.preset.fresh')}
          </button>
          <button type="button" className={`chip ${preset === 'vivid' ? 'is-active' : ''}`} aria-pressed={preset === 'vivid'} onClick={() => applyPreset('vivid')}>
            {t('anime.preset.vivid')}
          </button>
        </div>
        <SliderRow label={t('anime.smooth')} value={options.smooth} min={0} max={100} onChange={patch('smooth')} />
        <SliderRow label={t('anime.lines')} value={options.lines} min={0} max={100} onChange={patch('lines')} />
        <SliderRow
          label={t('anime.saturation')}
          value={options.saturation}
          min={60}
          max={200}
          onChange={patch('saturation')}
          display={`${options.saturation}%`}
        />
        <SliderRow label={t('anime.bands')} value={options.bands} min={3} max={8} onChange={patch('bands')} />
        <p className="field-hint">{t('anime.hint')}</p>
        <Note>{t('anime.note')}</Note>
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
                    {meta.preset === 'fresh'
                      ? t('anime.preset.fresh')
                      : meta.preset === 'vivid'
                        ? t('anime.preset.vivid')
                        : t('anime.custom')}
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
      tool={TOOL_MAP.anime}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-anime" />}
    />
  );
}
