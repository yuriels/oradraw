import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  DEFAULT_CORNERS,
  FORMAT_INFO,
  decodeToCanvas,
  formatBytes,
  warpPerspective,
} from '@oradraw/core';
import type { ImageFormat, PerspectiveEffect, PerspectiveOptions, ProcessOutput, QuadPoint } from '@oradraw/core';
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

interface ScanMeta {
  format?: ImageFormat;
}

type Corners = [QuadPoint, QuadPoint, QuadPoint, QuadPoint];

const cloneCorners = (c: Corners): Corners => c.map((p) => ({ ...p })) as Corners;

export default function PerspectivePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [corners, setCorners] = useState<Corners>(() => cloneCorners(DEFAULT_CORNERS));
  const [effect, setEffect] = usePersistedState<PerspectiveEffect>('perspective.effect', 'enhance');
  const [whiten, setWhiten] = usePersistedState('perspective.whiten', 60);
  const [contrast, setContrast] = usePersistedState('perspective.contrast', 50);

  const queue = useImageQueue({ initialFiles });
  const optionsRef = useRef<PerspectiveOptions>({ corners, effect, whiten, contrast });
  optionsRef.current = { corners, effect, whiten, contrast };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optionsRef.current;
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = warpPerspective(canvas, opts);
    return encodeOutput(result, item, 'original', 92, '_scan');
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const cornersKey = corners.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join('|');
  const paramsKey = `${cornersKey}|${effect}|${whiten}|${contrast}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const srcW = current?.width ?? 0;
  const srcH = current?.height ?? 0;
  const { ref: stageRef, box } = useFitBox(srcW, srcH, 0.66);
  const dragRef = useRef<number | null>(null);

  const updateCorner = (event: ReactPointerEvent<HTMLDivElement>) => {
    const idx = dragRef.current;
    if (idx === null) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setCorners((prev) => {
      const next = cloneCorners(prev);
      next[idx] = { x, y };
      return next;
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest('[data-corner]') as HTMLElement | null;
    if (!target) return;
    event.preventDefault();
    const idx = Number(target.dataset.corner);
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) return;
    dragRef.current = idx;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    updateCorner(event);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current !== null) updateCorner(event);
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current === null) return;
    dragRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const meta = (current?.output?.meta ?? {}) as ScanMeta;
  const outFile = current?.output?.files[0];
  const showOverlay = Boolean(current) && current?.status !== 'done';
  const polygon = corners.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');
  const cornerLabels = ['↖', '↗', '↘', '↙'];

  const params = (
    <>
      <ParamsSection title={t('perspective.corners')}>
        <p className="field-hint">{t('perspective.cornersHint')}</p>
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setCorners(cloneCorners(DEFAULT_CORNERS))}>
            <Icon name="refresh" size={14} />
            {t('perspective.resetCorners')}
          </button>
        </div>
      </ParamsSection>
      <ParamsSection title={t('perspective.effect')}>
        <Segmented<PerspectiveEffect>
          ariaLabel={t('perspective.effect')}
          value={effect}
          onChange={setEffect}
          wrap
          options={[
            { value: 'enhance', label: t('perspective.effect.enhance') },
            { value: 'gray', label: t('perspective.effect.gray') },
            { value: 'bw', label: t('perspective.effect.bw') },
            { value: 'none', label: t('perspective.effect.none') },
          ]}
        />
        <SliderRow label={t('perspective.whiten')} value={whiten} min={0} max={100} onChange={setWhiten} disabled={effect === 'none'} />
        <SliderRow label={t('perspective.contrast')} value={contrast} min={0} max={100} onChange={setContrast} disabled={effect === 'none'} />
        <Note>{t('perspective.note')}</Note>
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
                  className="region-wrap perspective-wrap"
                  style={box.w > 0 ? { width: `${box.w}px`, height: `${box.h}px` } : undefined}
                >
                  <img
                    className={box.w > 0 ? 'is-sized' : undefined}
                    src={current.previewUrl ?? current.url}
                    alt={current.name}
                    draggable={false}
                  />
                  {showOverlay ? (
                    <div
                      className="region-overlay perspective-overlay"
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      role="presentation"
                    >
                      <svg className="perspective-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <polygon points={polygon} />
                      </svg>
                      {corners.map((p, index) => (
                        <button
                          key={index}
                          type="button"
                          className="perspective-handle"
                          data-corner={index}
                          aria-label={t('perspective.cornerAria', { n: index + 1 })}
                          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                        >
                          {cornerLabels[index]}
                        </button>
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
                  <button type="button" className="btn btn-outline btn-sm" onClick={resetResults}>
                    <Icon name="crop" size={14} />
                    {t('perspective.readjust')}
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
      tool={TOOL_MAP.perspective}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-scans" />}
    />
  );
}
