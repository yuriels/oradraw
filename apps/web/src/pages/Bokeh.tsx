import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  FORMAT_INFO,
  alphaCoverage,
  blurBackgroundRadial,
  blurBehindSubject,
  decodeToCanvas,
  formatBytes,
} from '@oradraw/core';
import type { FocusPoint, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { extractSubject, type AiEvent } from '../lib/ai';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useFitBox } from '../lib/useFitBox';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type Mode = 'simple' | 'model';

interface BokehMeta {
  format?: ImageFormat;
  mode?: Mode;
  fallback?: boolean;
}

/** MODNet 是人物抠图模型；主体占比过低时视为未识别，回退到简易焦点虚化。 */
const MIN_SUBJECT_COVERAGE = 0.005;

export default function BokehPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<Mode>('bokeh.mode', 'simple');
  const [blur, setBlur] = usePersistedState('bokeh.blur', 18);
  const [focus, setFocus] = usePersistedState<FocusPoint>('bokeh.focus', { x: 0.5, y: 0.5, radius: 0.45 });
  const [event, setEvent] = useState<AiEvent | null>(null);

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef({ mode, blur, focus });
  optsRef.current = { mode, blur, focus };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optsRef.current;
    setEvent(null);
    const canvas = await decodeToCanvas(item.file, item.name);
    let result: HTMLCanvasElement;
    let fallback = false;
    if (opts.mode === 'model') {
      const subject = await extractSubject(item.file, item.name, (e) => setEvent(e));
      if (alphaCoverage(subject.canvas) >= MIN_SUBJECT_COVERAGE) {
        result = blurBehindSubject(canvas, subject.canvas, opts.blur);
      } else {
        result = blurBackgroundRadial(canvas, opts.focus, opts.blur);
        fallback = true;
      }
    } else {
      result = blurBackgroundRadial(canvas, opts.focus, opts.blur);
    }
    const output = await encodeOutput(result, item, 'original', 92, '_bokeh');
    return { ...output, meta: { ...output.meta, mode: opts.mode, fallback } };
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${blur}|${focus.x.toFixed(3)}|${focus.y.toFixed(3)}|${focus.radius.toFixed(3)}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const srcW = current?.width ?? 0;
  const srcH = current?.height ?? 0;
  const { ref: stageRef, box } = useFitBox(srcW, srcH);
  const meta = (current?.output?.meta ?? {}) as BokehMeta;
  const outFile = current?.output?.files[0];
  const showOverlay = Boolean(current) && current?.status !== 'done' && mode === 'simple';
  const minSide = Math.min(srcW || 1, srcH || 1);

  const setFocusAt = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!current || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setFocus((prev) => ({ ...prev, x, y }));
  };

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
        {mode === 'simple' ? <p className="field-hint">{t('bokeh.simpleHint')}</p> : <Note>{t('bokeh.modelHint')}</Note>}
      </ParamsSection>
      <ParamsSection title={t('bokeh.blur')}>
        <SliderRow label={t('bokeh.radius')} value={blur} min={2} max={60} onChange={setBlur} display={`${blur}px`} />
        {mode === 'simple' ? (
          <SliderRow
            label={t('bokeh.focusSize')}
            value={Math.round(focus.radius * 100)}
            min={15}
            max={85}
            onChange={(v) => setFocus((prev) => ({ ...prev, radius: v / 100 }))}
            display={`${Math.round(focus.radius * 100)}%`}
          />
        ) : null}
        <Note>{t('bokeh.note')}</Note>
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
              <div className="region-stage" ref={stageRef}>
                <div className="region-wrap" style={box.w > 0 ? { width: `${box.w}px`, height: `${box.h}px` } : undefined}>
                  <img
                    className={box.w > 0 ? 'is-sized' : undefined}
                    src={current.previewUrl ?? current.url}
                    alt={current.name}
                    draggable={false}
                  />
                  {showOverlay ? (
                    <div className="region-overlay bokeh-overlay" onPointerDown={setFocusAt} role="presentation">
                      <span
                        className="focus-ring"
                        style={{
                          left: `${focus.x * 100}%`,
                          top: `${focus.y * 100}%`,
                          width: `${((focus.radius * 2 * minSide) / (srcW || 1)) * 100}%`,
                          height: `${((focus.radius * 2 * minSide) / (srcH || 1)) * 100}%`,
                        }}
                      />
                    </div>
                  ) : null}
                </div>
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
              {mode === 'simple' ? ` · ${t('bokeh.focusPos', { x: Math.round(focus.x * 100), y: Math.round(focus.y * 100) })}` : ''}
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
                  <>
                    <span className="mono tag tag-ghost">
                      {meta.mode === 'model' ? (meta.fallback ? t('mode.modelFallback') : 'MODNet') : t('mode.simpleShort')}
                    </span>
                    {mode === 'simple' ? (
                      <button type="button" className="btn btn-outline btn-sm" onClick={resetResults}>
                        <Icon name="center" size={14} />
                        {t('bokeh.reselect')}
                      </button>
                    ) : null}
                  </>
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
      tool={TOOL_MAP.bokeh}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-bokeh" />}
    />
  );
}
