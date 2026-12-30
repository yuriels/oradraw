import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { FORMAT_INFO, decodeToCanvas, formatBytes, liquifyCanvas } from '@oradraw/core';
import type { ImageFormat, LiquifyMode, LiquifyStroke, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useFitBox } from '../lib/useFitBox';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface LiquifyMeta {
  format?: ImageFormat;
}

const MODE_COLOR: Record<LiquifyMode, string> = {
  push: 'rgba(12, 135, 149, 0.42)',
  bulge: 'rgba(85, 70, 200, 0.38)',
  pinch: 'rgba(240, 222, 69, 0.42)',
};

let painting = false;
let livePoints: { x: number; y: number }[] = [];

function drawStrokes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  strokes: LiquifyStroke[],
  brush: number,
  mode: LiquifyMode,
) {
  ctx.clearRect(0, 0, w, h);
  const minSide = Math.min(w, h);
  const all: LiquifyStroke[] = strokes.map((s) => ({ ...s }));
  if (painting && livePoints.length > 0) {
    all.push({ mode, points: livePoints, radius: brush / 100, strength: 1 });
  }
  for (const stroke of all) {
    const r = Math.max(1, stroke.radius * minSide);
    const pts = stroke.mode === 'push' ? stroke.points : [stroke.points[0]];
    if (!pts || pts.length === 0 || !pts[0]) continue;
    ctx.fillStyle = MODE_COLOR[stroke.mode];
    if (stroke.mode === 'push' && pts.length > 1) {
      ctx.strokeStyle = MODE_COLOR[stroke.mode];
      ctx.lineWidth = r * 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x * w, pts[0].y * h);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x * w, pts[i].y * h);
      ctx.stroke();
    }
    for (const pt of pts) {
      const cx = pt.x * w;
      const cy = pt.y * h;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10, 16, 30, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

export default function LiquifyPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<LiquifyMode>('liquify.mode', 'push');
  const [brush, setBrush] = usePersistedState('liquify.brush', 10);
  const [strength, setStrength] = usePersistedState('liquify.strength', 60);
  const [strokesByItem, setStrokesByItem] = useState<Record<string, LiquifyStroke[]>>({});

  const queue = useImageQueue({ initialFiles });
  const strokesRef = useRef(strokesByItem);
  strokesRef.current = strokesByItem;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const brushRef = useRef(brush);
  brushRef.current = brush;
  const strengthRef = useRef(strength);
  strengthRef.current = strength;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const strokes = strokesRef.current[item.id] ?? [];
    const result = liquifyCanvas(canvas, strokes);
    return encodeOutput(result, item, 'original', 92, '_liquify');
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${JSON.stringify(strokesByItem)}|${mode}|${brush}|${strength}`;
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
  const paintingRef = useRef(false);

  const redraw = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas || box.w <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = box.w;
    canvas.height = box.h;
    const strokes = current ? strokesByItem[current.id] ?? [] : [];
    drawStrokes(ctx, box.w, box.h, strokes, brush, mode);
  }, [box.w, box.h, current, strokesByItem, brush, mode]);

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
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    paintingRef.current = true;
    painting = true;
    livePoints = [pointFromEvent(event)];
    redraw();
  };
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!paintingRef.current || !current) return;
    const pt = pointFromEvent(event);
    if (mode === 'push') livePoints.push(pt);
    else livePoints = [pt];
    redraw();
  };
  const onUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!paintingRef.current || !current) return;
    paintingRef.current = false;
    painting = false;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const pts = [...livePoints];
    livePoints = [];
    if (pts.length === 0) {
      redraw();
      return;
    }
    const activeMode = mode;
    let points = pts;
    if (activeMode === 'push') {
      if (pts.length < 2) {
        redraw();
        return;
      }
    } else {
      points = [pts[pts.length - 1]];
    }
    const stroke: LiquifyStroke = {
      mode: activeMode,
      points,
      radius: brush / 100,
      strength: strength / 100,
    };
    setStrokesByItem((prev) => ({ ...prev, [current.id]: [...(prev[current.id] ?? []), stroke] }));
  };

  const strokes = current ? strokesByItem[current.id] ?? [] : [];
  const undo = () => {
    if (!current) return;
    setStrokesByItem((prev) => ({ ...prev, [current.id]: (prev[current.id] ?? []).slice(0, -1) }));
  };
  const clearStrokes = () => {
    if (!current) return;
    setStrokesByItem((prev) => ({ ...prev, [current.id]: [] }));
  };

  const meta = (current?.output?.meta ?? {}) as LiquifyMeta;
  const outFile = current?.output?.files[0];
  const showOverlay = Boolean(current) && current?.status !== 'done';

  const params = (
    <>
      <ParamsSection title={t('liquify.brush')}>
        <Segmented<LiquifyMode>
          ariaLabel={t('liquify.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'push', label: t('liquify.push') },
            { value: 'bulge', label: t('liquify.bulge') },
            { value: 'pinch', label: t('liquify.pinch') },
          ]}
        />
        <SliderRow label={t('liquify.brushSize')} value={brush} min={2} max={30} onChange={setBrush} display={`${brush}%`} />
        <SliderRow label={t('liquify.strength')} value={strength} min={10} max={100} onChange={setStrength} display={`${strength}%`} />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" disabled={strokes.length === 0} onClick={undo}>
            <Icon name="refresh" size={14} />
            {t('liquify.undo')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={strokes.length === 0} onClick={clearStrokes}>
            <Icon name="trash" size={14} />
            {t('liquify.clear')}
          </button>
        </div>
        <p className="field-hint">{t('liquify.hint')}</p>
        <Note>{t('liquify.note')}</Note>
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
                      className="region-overlay liquify-overlay"
                      onPointerDown={onDown}
                      onPointerMove={onMove}
                      onPointerUp={onUp}
                      onPointerCancel={onUp}
                      role="presentation"
                    >
                      <canvas ref={overlayRef} className="local-mask-canvas" />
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
              {formatBytes(current.size)} · {t('liquify.strokes', { n: strokes.length })}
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
                    {t('liquify.continue')}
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
      tool={TOOL_MAP.liquify}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-liquify" />}
    />
  );
}
