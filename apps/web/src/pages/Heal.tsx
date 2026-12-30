import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { FORMAT_INFO, decodeToCanvas, formatBytes, healSpots } from '@oradraw/core';
import type { HealPoint, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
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

interface HealMeta {
  format?: ImageFormat;
}

export default function HealPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [brush, setBrush] = usePersistedState('heal.brush', 4);
  const [pointsByItem, setPointsByItem] = useState<Record<string, HealPoint[]>>({});

  const queue = useImageQueue({ initialFiles });
  const pointsRef = useRef(pointsByItem);
  pointsRef.current = pointsByItem;
  const brushRef = useRef(brush);
  brushRef.current = brush;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const points = pointsRef.current[item.id] ?? [];
    const healed = healSpots(canvas, points);
    return encodeOutput(healed, item, 'original', 92, '_healed');
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const current = queue.current;
  const srcW = current?.width ?? 0;
  const srcH = current?.height ?? 0;
  const { ref: stageRef, box } = useFitBox(srcW, srcH);

  const paramsKey = `${JSON.stringify(pointsByItem)}|${brush}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const points = current ? pointsByItem[current.id] ?? [] : [];
  const showOverlay = Boolean(current) && current?.status !== 'done';

  const addPoint = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!current || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const point: HealPoint = { x, y, radius: brush / 100 };
    setPointsByItem((prev) => ({ ...prev, [current.id]: [...(prev[current.id] ?? []), point] }));
  };

  const undo = () => {
    if (!current) return;
    setPointsByItem((prev) => ({ ...prev, [current.id]: (prev[current.id] ?? []).slice(0, -1) }));
  };
  const clearPoints = () => {
    if (!current) return;
    setPointsByItem((prev) => ({ ...prev, [current.id]: [] }));
  };

  const meta = (current?.output?.meta ?? {}) as HealMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('heal.brush')}>
        <SliderRow label={t('heal.brushSize')} value={brush} min={1.5} max={12} step={0.5} onChange={setBrush} display={`${brush}%`} />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" disabled={points.length === 0} onClick={undo}>
            <Icon name="refresh" size={14} />
            {t('heal.undo')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={points.length === 0} onClick={clearPoints}>
            <Icon name="trash" size={14} />
            {t('heal.clear')}
          </button>
        </div>
        <Note>{t('heal.note')}</Note>
      </ParamsSection>
      <ParamsSection title={t('heal.tipTitle')}>
        <p className="field-hint">{t('heal.tip')}</p>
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
                <div
                  className="region-wrap"
                  style={box.w > 0 ? { width: `${box.w}px`, height: `${box.h}px` } : undefined}
                >
                  <img
                    className={box.w > 0 ? 'is-sized' : undefined}
                    src={current.previewUrl ?? current.url}
                    alt={current.name}
                    draggable={false}
                  />
                  {showOverlay ? (
                    <div className="region-overlay heal-overlay" onPointerDown={addPoint} role="presentation">
                      {points.map((p, index) => (
                        <span
                          key={`${p.x}-${p.y}-${index}`}
                          className="heal-dot"
                          style={{
                            left: `${p.x * 100}%`,
                            top: `${p.y * 100}%`,
                            width: `${((p.radius * 2 * Math.min(srcW || 1, srcH || 1)) / (srcW || 1)) * 100}%`,
                            height: `${((p.radius * 2 * Math.min(srcW || 1, srcH || 1)) / (srcH || 1)) * 100}%`,
                          }}
                        />
                      ))}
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
              {formatBytes(current.size)} · {t('heal.points', { n: points.length })}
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
                    <span className="mono tag tag-ghost">{t('heal.points', { n: points.length })}</span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={resetResults}>
                      <Icon name="crop" size={14} />
                      {t('heal.continue')}
                    </button>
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
      tool={TOOL_MAP.heal}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-healed" />}
    />
  );
}
