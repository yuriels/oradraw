import { useEffect, useRef } from 'react';
import { formatBytes, optimizeSvg, rasterizeSvg, replaceExtension } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { StageEmpty, StageError, SavingsBadge } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { webRuntime } from '../lib/runtime';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type SvgMode = 'optimize' | 'png';

interface SvgMeta {
  originalBytes?: number;
  optimizedBytes?: number;
  width?: number;
  height?: number;
  scale?: number;
}

export default function SvgPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<SvgMode>('svg.mode', 'optimize');
  const [multipass, setMultipass] = usePersistedState('svg.multipass', true);
  const [scale, setScale] = usePersistedState('svg.scale', 2);
  const [transparent, setTransparent] = usePersistedState('svg.transparent', true);
  const [bg, setBg] = usePersistedState('svg.bg', '#ffffff');

  const queue = useImageQueue({ initialFiles });
  const optionsRef = useRef({ mode, multipass, scale, transparent, bg });
  optionsRef.current = { mode, multipass, scale, transparent, bg };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optionsRef.current;
    const text = await item.file.text();
    if (opts.mode === 'optimize') {
      const result = optimizeSvg(text, { multipass: opts.multipass });
      const bytes = new TextEncoder().encode(result.data);
      return {
        files: [{ name: replaceExtension(item.name, 'min.svg'), blob: new Blob([bytes], { type: 'image/svg+xml' }), width: item.width, height: item.height }],
        inputSize: item.size,
        meta: { originalBytes: result.originalBytes, optimizedBytes: result.optimizedBytes } satisfies SvgMeta,
      };
    }
    const out = await rasterizeSvg(
      text,
      { scale: opts.scale, background: opts.transparent ? null : opts.bg },
      webRuntime,
    );
    return {
      files: [{ name: replaceExtension(item.name, 'png'), blob: out.blob, width: out.width, height: out.height }],
      inputSize: item.size,
      meta: { width: out.width, height: out.height, scale: opts.scale } satisfies SvgMeta,
    };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${multipass}|${scale}|${transparent}|${bg}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as SvgMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('svg.mode')}>
        <Segmented<SvgMode>
          ariaLabel={t('svg.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'optimize', label: t('svg.modeOptimize') },
            { value: 'png', label: t('svg.modePng') },
          ]}
        />
        {mode === 'optimize' ? (
          <>
            <CheckRow checked={multipass} onChange={setMultipass} label={t('svg.multipass')} />
            <p className="field-hint">{t('svg.multipassHint')}</p>
          </>
        ) : (
          <>
            <SliderRow label={t('svg.scale')} value={scale} min={0.5} max={8} step={0.5} onChange={setScale} display={`${scale}×`} />
            <CheckRow checked={transparent} onChange={setTransparent} label={t('svg.transparent')} />
            <Field label={t('svg.bg')}>
              <ColorField value={bg} onChange={setBg} disabled={transparent} />
            </Field>
          </>
        )}
        <Note>{mode === 'optimize' ? t('svg.optimizeNote') : t('svg.rasterNote')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {!current ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          <div className={`stage-frame ${mode === 'optimize' && current.status === 'done' ? 'is-checker' : ''}`}>
            {current.status === 'done' && current.outputUrls?.[0] && mode === 'png' ? (
              <CompareSlider beforeUrl={current.url} afterUrl={current.outputUrls[0]} />
            ) : (
              <div className="stage-single svg-preview">
                <img
                  src={current.status === 'done' && mode === 'optimize' && current.outputUrls?.[0] ? current.outputUrls[0] : (current.previewUrl ?? current.url)}
                  alt={current.name}
                  draggable={false}
                />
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
              {current.name} · {formatBytes(current.size)}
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
              {mode === 'optimize' ? (
                <div className="stage-info-row">
                  <span className="mono">
                    {t('svg.stats', {
                      from: formatBytes(meta.originalBytes ?? current.size),
                      to: formatBytes(meta.optimizedBytes ?? outFile.blob.size),
                    })}
                  </span>
                </div>
              ) : (
                <div className="stage-info-row">
                  <span className="mono">{t('svg.pngStats', { w: meta.width ?? outFile.width ?? '—', h: meta.height ?? outFile.height ?? '—', scale: meta.scale ?? scale })}</span>
                </div>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.svg}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-svg" />}
    />
  );
}
