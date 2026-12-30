import { useEffect, useRef } from 'react';
import { compressGif, detectFormat, formatBytes } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { StageEmpty, StageError, SavingsBadge } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

const FPS_CHOICES = [0, 6, 8, 10, 12, 15, 20, 24];

interface GifMeta {
  frames?: number;
  sourceFrames?: number;
  width?: number;
  height?: number;
}

export default function GifPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [fps, setFps] = usePersistedState('gif.fps', 12);
  const [width, setWidth] = usePersistedState('gif.width', '0');
  const [colors, setColors] = usePersistedState('gif.colors', 256);

  const queue = useImageQueue({ initialFiles });
  const optionsRef = useRef({ fps, width, colors });
  optionsRef.current = { fps, width, colors };

  const processor = (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optionsRef.current;
    return compressGif(item.file, item.name, {
      fps: opts.fps,
      width: Math.max(0, Math.round(Number(opts.width) || 0)),
      maxColors: opts.colors,
    });
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${fps}|${width}|${colors}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as GifMeta;
  const outFile = current?.output?.files[0];
  const isGif = current ? detectFormat({ type: current.file.type, name: current.name }) === 'gif' : false;

  const params = (
    <>
      <ParamsSection title={t('gif.speed')}>
        <Field label={t('gif.fps')} hint={t('gif.fpsHint')}>
          <div className="chip-row">
            {FPS_CHOICES.map((value) => (
              <button
                key={value}
                type="button"
                className={`chip ${fps === value ? 'is-active' : ''}`}
                aria-pressed={fps === value}
                onClick={() => setFps(value)}
              >
                {value === 0 ? t('gif.fpsOriginal') : `${value} fps`}
              </button>
            ))}
          </div>
        </Field>
        <Field label={t('gif.width')} hint={t('gif.widthHint')} htmlFor="gif-width">
          <input
            id="gif-width"
            className="input"
            type="number"
            inputMode="numeric"
            min={0}
            max={4096}
            value={width}
            onChange={(event) => setWidth(event.target.value)}
          />
        </Field>
        <SliderRow label={t('gif.colors')} value={colors} min={16} max={256} step={16} onChange={setColors} display={`${colors}`} />
        <p className="field-hint">{t('gif.colorsHint')}</p>
        <Note>{t('gif.note')}</Note>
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
              <div className="stage-single gif-preview">
                <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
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
          {current.status === 'idle' && !isGif ? <Note tone="warn">{t('gif.notGif')}</Note> : null}
          {current.status === 'idle' ? (
            <div className="stage-caption mono">
              {current.name} · {current.width && current.height ? `${current.width}×${current.height} · ` : ''}
              {formatBytes(current.size)}
            </div>
          ) : null}
          {current.status === 'done' && current.output && outFile ? (
            <div className="stage-info">
              <div className="stage-info-row">
                <span className="mono">{t('common.result')}</span>
                <span className="mono stage-file">
                  {outFile.name} · {formatBytes(outFile.blob.size)}
                </span>
                <SavingsBadge from={current.output.inputSize} to={outFile.blob.size} />
              </div>
              <div className="stage-info-row">
                <span className="mono">
                  {t('gif.stats', {
                    w: meta.width ?? outFile.width ?? '—',
                    h: meta.height ?? outFile.height ?? '—',
                    frames: meta.frames ?? '—',
                    source: meta.sourceFrames ?? '—',
                  })}
                </span>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.gif}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-gif" />}
    />
  );
}
