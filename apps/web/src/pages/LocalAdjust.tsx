import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  DEFAULT_LOCAL_ADJUST,
  FORMAT_INFO,
  applyLocalAdjust,
  decodeToCanvas,
  formatBytes,
  renderStrokeMask,
} from '@oradraw/core';
import type { ImageFormat, LocalAdjustOptions, MaskStroke, ProcessOutput } from '@oradraw/core';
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

interface LocalMeta {
  format?: ImageFormat;
}

type PaintMode = 'paint' | 'erase';

function drawStrokes(ctx: CanvasRenderingContext2D, w: number, h: number, strokes: MaskStroke[], brush: number, mode: PaintMode) {
  ctx.clearRect(0, 0, w, h);
  const minSide = Math.min(w, h);
  const all: MaskStroke[] = strokes.map((s) => ({ ...s }));
  if (painting) all.push({ points: livePoints, radius: brush / 100, erase: mode === 'erase' });
  for (const stroke of all) {
    const r = Math.max(1, stroke.radius * minSide);
    ctx.fillStyle = stroke.erase ? 'rgba(240, 222, 69, 0.62)' : 'rgba(12, 135, 149, 0.5)';
    ctx.beginPath();
    const pts = stroke.points;
    for (let i = 0; i < pts.length; i += 1) {
      const cx = pts[i].x * w;
      const cy = pts[i].y * h;
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (i > 0) {
        const px = pts[i - 1].x * w;
        const py = pts[i - 1].y * h;
        const steps = Math.floor(Math.hypot(cx - px, cy - py) / Math.max(1, r * 0.5));
        for (let s = 1; s < steps; s += 1) {
          const tx = px + ((cx - px) * s) / steps;
          const ty = py + ((cy - py) * s) / steps;
          ctx.moveTo(tx + r, ty);
          ctx.arc(tx, ty, r, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();
  }
}

let painting = false;
let livePoints: { x: number; y: number }[] = [];

export default function LocalAdjustPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [brush, setBrush] = usePersistedState('local-adjust.brush', 8);
  const [paintMode, setPaintMode] = usePersistedState<PaintMode>('local-adjust.paintMode', 'paint');
  const [adjust, setAdjust] = usePersistedState<LocalAdjustOptions>('local-adjust.adjust', { ...DEFAULT_LOCAL_ADJUST });
  const [strokesByItem, setStrokesByItem] = useState<Record<string, MaskStroke[]>>({});

  const queue = useImageQueue({ initialFiles });
  const strokesRef = useRef(strokesByItem);
  strokesRef.current = strokesByItem;
  const adjustRef = useRef(adjust);
  adjustRef.current = adjust;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const strokes = strokesRef.current[item.id] ?? [];
    const mask = renderStrokeMask(canvas.width, canvas.height, strokes);
    const result = applyLocalAdjust(canvas, mask, adjustRef.current);
    return encodeOutput(result, item, 'original', 92, '_local');
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${JSON.stringify(strokesByItem)}|${brush}|${paintMode}|${adjust.brightness}|${adjust.contrast}|${adjust.saturation}|${adjust.blur}|${adjust.feather}`;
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
    drawStrokes(ctx, box.w, box.h, strokes, brush, paintMode);
  }, [box.w, box.h, current, strokesByItem, brush, paintMode]);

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
    livePoints.push(pointFromEvent(event));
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
    if (livePoints.length > 0) {
      const stroke: MaskStroke = { points: [...livePoints], radius: brush / 100, erase: paintMode === 'erase' };
      setStrokesByItem((prev) => ({ ...prev, [current.id]: [...(prev[current.id] ?? []), stroke] }));
    }
    livePoints = [];
  };

  const strokes = current ? strokesByItem[current.id] ?? [] : [];
  const clearStrokes = () => {
    if (!current) return;
    setStrokesByItem((prev) => ({ ...prev, [current.id]: [] }));
  };
  const patch = (key: keyof LocalAdjustOptions) => (value: number) => setAdjust((prev) => ({ ...prev, [key]: value }));

  const meta = (current?.output?.meta ?? {}) as LocalMeta;
  const outFile = current?.output?.files[0];
  const showOverlay = Boolean(current) && current?.status !== 'done';

  const params = (
    <>
      <ParamsSection title={t('localAdjust.brush')}>
        <SliderRow label={t('localAdjust.brushSize')} value={brush} min={2} max={25} onChange={setBrush} display={`${brush}%`} />
        <Segmented<PaintMode>
          ariaLabel={t('localAdjust.mode')}
          value={paintMode}
          onChange={setPaintMode}
          options={[
            { value: 'paint', label: t('localAdjust.paint') },
            { value: 'erase', label: t('localAdjust.erase') },
          ]}
        />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" disabled={strokes.length === 0} onClick={clearStrokes}>
            <Icon name="trash" size={14} />
            {t('localAdjust.clear')}
          </button>
        </div>
        <p className="field-hint">{t('localAdjust.brushHint')}</p>
      </ParamsSection>
      <ParamsSection title={t('localAdjust.adjust')}>
        <SliderRow label={t('localAdjust.brightness')} value={adjust.brightness} min={-100} max={100} onChange={patch('brightness')} display={`${adjust.brightness > 0 ? '+' : ''}${adjust.brightness}`} />
        <SliderRow label={t('localAdjust.contrast')} value={adjust.contrast} min={-100} max={100} onChange={patch('contrast')} display={`${adjust.contrast > 0 ? '+' : ''}${adjust.contrast}`} />
        <SliderRow label={t('localAdjust.saturation')} value={adjust.saturation} min={-100} max={100} onChange={patch('saturation')} display={`${adjust.saturation > 0 ? '+' : ''}${adjust.saturation}`} />
        <SliderRow label={t('localAdjust.blur')} value={adjust.blur} min={0} max={40} onChange={patch('blur')} display={`${adjust.blur}px`} />
        <SliderRow label={t('localAdjust.feather')} value={Math.round(adjust.feather * 1000) / 10} min={0} max={6} step={0.5} onChange={(v) => patch('feather')(v / 100)} display={`${adjust.feather * 100}%`} />
        <Note>{t('localAdjust.note')}</Note>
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
                      className="region-overlay local-overlay"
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
              {formatBytes(current.size)} · {t('localAdjust.strokes', { n: strokes.length })}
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
                    <Icon name="crop" size={14} />
                    {t('localAdjust.continue')}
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
      tool={TOOL_MAP['local-adjust']}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-local" />}
    />
  );
}
