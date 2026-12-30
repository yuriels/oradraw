import { useEffect, useRef, useState } from 'react';
import {
  FORMAT_INFO,
  alphaCoverage,
  composeProductShot,
  decodeToCanvas,
  formatBytes,
  keyOutBackground,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { extractSubject, type AiEvent } from '../lib/ai';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type Mode = 'simple' | 'model';

interface ShotMeta {
  format?: ImageFormat;
  mode?: Mode;
  fallback?: boolean;
}

/** MODNet 是人物抠图模型；主体占比过低时视为未识别，回退到简易抠背景。 */
const MIN_SUBJECT_COVERAGE = 0.005;

const SIZES = [800, 1000, 1200, 0];

export default function ProductShotPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<Mode>('product-shot.mode', 'simple');
  const [size, setSize] = usePersistedState('product-shot.size', 1000);
  const [padding, setPadding] = usePersistedState('product-shot.padding', 8);
  const [background, setBackground] = usePersistedState('product-shot.background', '#ffffff');
  const [shadow, setShadow] = usePersistedState('product-shot.shadow', 40);
  const [tolerance, setTolerance] = usePersistedState('product-shot.tolerance', 28);
  const [event, setEvent] = useState<AiEvent | null>(null);

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef({ mode, size, padding, background, shadow, tolerance });
  optsRef.current = { mode, size, padding, background, shadow, tolerance };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optsRef.current;
    setEvent(null);
    const canvas = await decodeToCanvas(item.file, item.name);
    let subject: HTMLCanvasElement;
    let fallback = false;
    if (opts.mode === 'model') {
      const res = await extractSubject(item.file, item.name, (e) => setEvent(e));
      if (alphaCoverage(res.canvas) >= MIN_SUBJECT_COVERAGE) {
        subject = res.canvas;
      } else {
        subject = keyOutBackground(canvas, opts.tolerance, 2);
        fallback = true;
      }
    } else {
      subject = keyOutBackground(canvas, opts.tolerance, 2);
    }
    const shot = composeProductShot(subject, {
      size: opts.size,
      padding: opts.padding,
      background: opts.background,
      shadow: opts.shadow,
    });
    const output = await encodeOutput(shot, item, 'png', 100, '_shot');
    return { ...output, meta: { ...output.meta, mode: opts.mode, fallback } };
  };

  const runner = useToolRunner(queue, processor, { livePreview: mode !== 'model' });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${size}|${padding}|${background}|${shadow}|${tolerance}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as ShotMeta;
  const outFile = current?.output?.files[0];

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
            <SliderRow label={t('aiPhoto.tolerance')} value={tolerance} min={4} max={80} onChange={setTolerance} />
            <p className="field-hint">{t('product.simpleHint')}</p>
          </>
        ) : (
          <Note>{t('product.modelHint')}</Note>
        )}
      </ParamsSection>
      <ParamsSection title={t('product.canvas')}>
        <div className="field">
          <div className="field-label">
            <span>{t('product.size')}</span>
          </div>
          <div className="chip-row" role="group" aria-label={t('product.size')}>
            {SIZES.map((s) => (
              <button
                key={s}
                type="button"
                className={`chip ${size === s ? 'is-active' : ''}`}
                aria-pressed={size === s}
                onClick={() => setSize(s)}
              >
                {s === 0 ? t('product.sizeAuto') : `${s}×${s}`}
              </button>
            ))}
          </div>
        </div>
        <SliderRow label={t('product.padding')} value={padding} min={0} max={30} onChange={setPadding} display={`${padding}%`} />
        <Field label={t('product.background')}>
          <ColorField value={background} onChange={setBackground} />
        </Field>
        <SliderRow label={t('product.shadow')} value={shadow} min={0} max={100} onChange={setShadow} />
        <Note>{t('product.note')}</Note>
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
                    {meta.mode === 'model' ? (meta.fallback ? t('mode.modelFallback') : 'MODNet') : t('mode.simpleShort')}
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
      tool={TOOL_MAP['product-shot']}
      params={params}
      stage={stage}
      livePreview={mode !== 'model'}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-product" />}
    />
  );
}
