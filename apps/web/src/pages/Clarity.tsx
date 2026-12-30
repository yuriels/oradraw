import { useEffect, useRef, useState } from 'react';
import {
  FORMAT_INFO,
  MAX_SIDE,
  decodeToCanvas,
  formatBytes,
  resampleCanvas,
  sharpenCanvas,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { ESRGAN_MAX_SIDE, MODEL_PACK_FILE, upscaleWithRealEsrgan } from '../lib/optional';
import type { AiEvent } from '../lib/ai';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type Mode = 'simple' | 'model';
type Factor = 2 | 4;

interface ClarityMeta {
  format?: ImageFormat;
  mode?: Mode;
  scaled?: boolean;
  factor?: number;
}

export default function ClarityPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<Mode>('clarity.mode', 'simple');
  const [factor, setFactor] = usePersistedState<Factor>('clarity.factor', 2);
  const [sharpen, setSharpen] = usePersistedState('clarity.sharpen', 40);
  const [event, setEvent] = useState<AiEvent | null>(null);

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef({ mode, factor, sharpen });
  optsRef.current = { mode, factor, sharpen };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optsRef.current;
    setEvent(null);
    const canvas = await decodeToCanvas(item.file, item.name);
    if (opts.mode === 'model') {
      const result = await upscaleWithRealEsrgan(canvas, {
        onEvent: (e) => setEvent(e),
        missingMessage: t('optional.missing'),
        corruptMessage: t('optional.corrupt'),
      });
      const output = await encodeOutput(result.canvas, item, 'original', 92, '_clarity');
      return {
        ...output,
        meta: { ...output.meta, mode: 'model', scaled: result.scaled, factor: 4 } satisfies ClarityMeta,
      };
    }
    const targetW = canvas.width * opts.factor;
    const targetH = canvas.height * opts.factor;
    if (targetW > MAX_SIDE || targetH > MAX_SIDE) {
      throw new Error(t('clarity.tooLarge', { w: targetW, h: targetH, max: MAX_SIDE }));
    }
    const up = await resampleCanvas(canvas, targetW, targetH, { filter: 'lanczos3' });
    const final = opts.sharpen > 0 ? sharpenCanvas(up, (opts.sharpen / 100) * 1.4) : up;
    const output = await encodeOutput(final, item, 'original', 92, `_clarity${opts.factor}x`);
    return {
      ...output,
      meta: { ...output.meta, mode: 'simple', scaled: false, factor: opts.factor } satisfies ClarityMeta,
    };
  };

  const runner = useToolRunner(queue, processor, { livePreview: mode !== 'model' });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${factor}|${sharpen}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as ClarityMeta;
  const outFile = current?.output?.files[0];
  const srcW = current?.width ?? 0;
  const srcH = current?.height ?? 0;
  let targetText = '';
  if (srcW > 0 && srcH > 0) {
    if (mode === 'model') {
      const k = 4 * Math.min(1, ESRGAN_MAX_SIDE / Math.max(srcW, srcH));
      targetText = `${Math.round(srcW * k)}×${Math.round(srcH * k)}`;
    } else {
      targetText = `${srcW * factor}×${srcH * factor}`;
    }
  }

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
            <Segmented<string>
              ariaLabel={t('clarity.scale')}
              value={String(factor)}
              onChange={(v) => setFactor(Number(v) === 4 ? 4 : 2)}
              options={[
                { value: '2', label: '2×' },
                { value: '4', label: '4×' },
              ]}
            />
            <SliderRow label={t('clarity.sharpen')} value={sharpen} min={0} max={100} onChange={setSharpen} />
            <p className="field-hint">{t('clarity.simpleHint')}</p>
          </>
        ) : (
          <Note>{t('clarity.modelHint', { file: MODEL_PACK_FILE })}</Note>
        )}
      </ParamsSection>
      <ParamsSection title={t('clarity.noteTitle')}>
        <Note>{t('clarity.note')}</Note>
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
              {current.name} · {srcW > 0 ? `${srcW}×${srcH} · ` : ''}
              {formatBytes(current.size)}
              {targetText ? ` → ${targetText}` : ''}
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
                    {meta.mode === 'model' ? 'Real-ESRGAN 4×' : `${meta.factor ?? factor}× · ${t('mode.simpleShort')}`}
                  </span>
                }
              />
              {meta.scaled ? <Note tone="warn">{t('clarity.scaled', { n: ESRGAN_MAX_SIDE })}</Note> : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.clarity}
      params={params}
      stage={stage}
      livePreview={mode !== 'model'}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-clarity" />}
    />
  );
}
