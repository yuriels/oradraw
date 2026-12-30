import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { FORMAT_INFO, annotateCanvas, decodeToCanvas, drawAnnotations, formatBytes, normalizeRect } from '@oradraw/core';
import type { Annotation, AnnotationType, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { ColorField, Field, Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useFitBox } from '../lib/useFitBox';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface AnnotateMeta {
  format?: ImageFormat;
}

const TOOLS: { id: AnnotationType; labelKey: I18nKey }[] = [
  { id: 'arrow', labelKey: 'annotate.tool.arrow' },
  { id: 'rect', labelKey: 'annotate.tool.rect' },
  { id: 'ellipse', labelKey: 'annotate.tool.ellipse' },
  { id: 'step', labelKey: 'annotate.tool.step' },
  { id: 'text', labelKey: 'annotate.tool.text' },
  { id: 'highlight', labelKey: 'annotate.tool.highlight' },
  { id: 'blur', labelKey: 'annotate.tool.blur' },
  { id: 'mosaic', labelKey: 'annotate.tool.mosaic' },
];

const COLORS = ['#ff4d4f', '#ffd60a', '#3b82f6', '#22c55e', '#ffffff', '#111827'];

export default function AnnotatePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [tool, setTool] = usePersistedState<AnnotationType>('annotate.tool', 'arrow');
  const [color, setColor] = usePersistedState('annotate.color', COLORS[0]);
  const [sizePct, setSizePct] = usePersistedState('annotate.sizePct', 1.2);
  const [text, setText] = usePersistedState('annotate.text', '');
  const [annotationsByItem, setAnnotationsByItem] = useState<Record<string, Annotation[]>>({});
  const [live, setLive] = useState<Annotation | null>(null);

  const queue = useImageQueue({ initialFiles });
  const annotationsRef = useRef(annotationsByItem);
  annotationsRef.current = annotationsByItem;
  const liveRef = useRef<Annotation | null>(null);
  liveRef.current = live;
  const drawingRef = useRef(false);

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const list = annotationsRef.current[item.id] ?? [];
    const result = annotateCanvas(canvas, list);
    return encodeOutput(result, item, 'original', 92, '_annotated');
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${JSON.stringify(annotationsByItem)}|${tool}|${color}|${sizePct}|${text}`;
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
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const annotations = current ? annotationsByItem[current.id] ?? [] : [];
  const showOverlay = Boolean(current) && current?.status !== 'done';

  const redraw = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas || box.w <= 0 || box.h <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(box.w * dpr);
    canvas.height = Math.round(box.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.w, box.h);
    const list = live ? [...annotations, live] : annotations;
    drawAnnotations(ctx, list, box.w, box.h, undefined, true);
  }, [box.w, box.h, annotations, live]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  const pointFromEvent = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  };

  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!current || event.button !== 0) return;
    if (tool === 'text' && !text.trim()) {
      toast.push(t('annotate.needText'));
      return;
    }
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const pt = pointFromEvent(event);
    drawingRef.current = true;
    setLive({
      type: tool,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      color,
      size: sizePct / 100,
      text: tool === 'text' ? text.trim() : undefined,
    });
  };
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current) return;
    const pt = pointFromEvent(event);
    setLive((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : prev));
  };
  const onUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current || !current) return;
    drawingRef.current = false;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const a = liveRef.current;
    setLive(null);
    if (!a) return;
    let committed: Annotation | null = a;
    if (a.type === 'step' || a.type === 'text') {
      committed = { ...a, x2: a.x1, y2: a.y1 };
    } else {
      const r = normalizeRect(a.x1, a.y1, a.x2, a.y2);
      if (r.w < 0.008 && r.h < 0.008) committed = null;
    }
    if (committed) {
      const item = committed;
      setAnnotationsByItem((prev) => ({ ...prev, [current.id]: [...(prev[current.id] ?? []), item] }));
    }
  };

  const undo = () => {
    if (!current) return;
    setAnnotationsByItem((prev) => ({ ...prev, [current.id]: (prev[current.id] ?? []).slice(0, -1) }));
  };
  const clearAll = () => {
    if (!current) return;
    setAnnotationsByItem((prev) => ({ ...prev, [current.id]: [] }));
  };

  const meta = (current?.output?.meta ?? {}) as AnnotateMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('annotate.tool')}>
        <div className="chip-row" role="group" aria-label={t('annotate.tool')}>
          {TOOLS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`chip ${tool === item.id ? 'is-active' : ''}`}
              aria-pressed={tool === item.id}
              onClick={() => setTool(item.id)}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
        <Field label={t('annotate.color')}>
          <div className="swatch-row">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`swatch-dot ${color.toLowerCase() === c.toLowerCase() ? 'is-active' : ''}`}
                style={{ background: c }}
                aria-label={c}
                aria-pressed={color.toLowerCase() === c.toLowerCase()}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
          <ColorField value={color} onChange={setColor} />
        </Field>
        <SliderRow
          label={t('annotate.size')}
          value={sizePct}
          min={0.5}
          max={4}
          step={0.1}
          onChange={setSizePct}
          display={`${sizePct.toFixed(1)}%`}
        />
        {tool === 'text' ? (
          <Field label={t('annotate.text')}>
            <input
              type="text"
              className="text-input"
              value={text}
              maxLength={60}
              placeholder={t('annotate.textPlaceholder')}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
        ) : null}
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" disabled={annotations.length === 0} onClick={undo}>
            <Icon name="refresh" size={14} />
            {t('annotate.undo')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={annotations.length === 0} onClick={clearAll}>
            <Icon name="trash" size={14} />
            {t('annotate.clear')}
          </button>
        </div>
        <p className="field-hint">{t('annotate.hint')}</p>
        <Note>{t('annotate.note')}</Note>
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
                    <div
                      className="region-overlay annotate-overlay"
                      onPointerDown={onDown}
                      onPointerMove={onMove}
                      onPointerUp={onUp}
                      onPointerCancel={onUp}
                      role="presentation"
                    >
                      <canvas ref={overlayRef} className="annotate-canvas" />
                    </div>
                  ) : null}
                </div>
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
              {formatBytes(current.size)} · {t('annotate.count', { n: annotations.length })}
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
                  <button type="button" className="btn btn-outline btn-sm" onClick={resetResults}>
                    <Icon name="refresh" size={14} />
                    {t('annotate.continue')}
                  </button>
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
      tool={TOOL_MAP.annotate}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-annotated" />}
    />
  );
}
