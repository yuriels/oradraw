import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  DEFAULT_RECOLOR,
  FORMAT_INFO,
  decodeToCanvas,
  formatBytes,
  recolorCanvas,
  sampleCanvasColor,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput, RGBColor } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useFitBox } from '../lib/useFitBox';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface RecolorMeta {
  format?: ImageFormat;
}

const cssRgb = (c: RGBColor) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;

export default function RecolorPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [target, setTarget] = usePersistedState<RGBColor>('recolor.target', { ...DEFAULT_RECOLOR.target });
  const [picked, setPicked] = useState(false);
  const [pickPos, setPickPos] = useState<{ x: number; y: number } | null>(null);
  const [tolerance, setTolerance] = usePersistedState('recolor.tolerance', DEFAULT_RECOLOR.tolerance);
  const [hue, setHue] = usePersistedState('recolor.hue', DEFAULT_RECOLOR.hue);
  const [saturation, setSaturation] = usePersistedState('recolor.saturation', DEFAULT_RECOLOR.saturation);
  const [lightness, setLightness] = usePersistedState('recolor.lightness', DEFAULT_RECOLOR.lightness);

  const queue = useImageQueue({ initialFiles });
  const optsRef = useRef({ target, tolerance, hue, saturation, lightness });
  optsRef.current = { target, tolerance, hue, saturation, lightness };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = recolorCanvas(canvas, optsRef.current);
    return encodeOutput(result, item, 'original', 92, '_recolor');
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${target.r},${target.g},${target.b}|${tolerance}|${hue}|${saturation}|${lightness}`;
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
  const cacheRef = useRef<{ id: string; canvas: HTMLCanvasElement } | null>(null);

  const pickColor = async (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!current || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setPickPos({ x, y });
    let entry = cacheRef.current;
    if (!entry || entry.id !== current.id) {
      const canvas = await decodeToCanvas(current.file, current.name);
      entry = { id: current.id, canvas };
      cacheRef.current = entry;
    }
    const color = sampleCanvasColor(entry.canvas, x, y, 4);
    setTarget(color);
    setPicked(true);
  };

  const reset = () => {
    setTarget({ ...DEFAULT_RECOLOR.target });
    setTolerance(DEFAULT_RECOLOR.tolerance);
    setHue(DEFAULT_RECOLOR.hue);
    setSaturation(DEFAULT_RECOLOR.saturation);
    setLightness(DEFAULT_RECOLOR.lightness);
    setPicked(false);
    setPickPos(null);
  };

  const meta = (current?.output?.meta ?? {}) as RecolorMeta;
  const outFile = current?.output?.files[0];
  const showOverlay = Boolean(current) && current?.status !== 'done';

  const params = (
    <>
      <ParamsSection title={t('recolor.pick')}>
        <div className="row-actions">
          <span className="bg-chip mono">
            <i style={{ background: cssRgb(target) }} />
            {cssRgb(target).toUpperCase()}
          </span>
          <span className="field-hint">{picked ? t('recolor.selected') : t('recolor.noPick')}</span>
        </div>
        <p className="field-hint">{t('recolor.pickHint')}</p>
        <SliderRow label={t('recolor.tolerance')} value={tolerance} min={4} max={80} onChange={setTolerance} />
      </ParamsSection>
      <ParamsSection title={t('recolor.hue')}>
        <SliderRow label={t('recolor.hue')} value={hue} min={-180} max={180} onChange={setHue} display={`${hue > 0 ? '+' : ''}${hue}°`} />
        <SliderRow
          label={t('recolor.saturation')}
          value={saturation}
          min={-100}
          max={100}
          onChange={setSaturation}
          display={`${saturation > 0 ? '+' : ''}${saturation}`}
        />
        <SliderRow
          label={t('recolor.lightness')}
          value={lightness}
          min={-100}
          max={100}
          onChange={setLightness}
          display={`${lightness > 0 ? '+' : ''}${lightness}`}
        />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('recolor.note')}</Note>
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
                    <div className="region-overlay recolor-overlay" onPointerDown={(event) => void pickColor(event)} role="presentation">
                      {pickPos ? (
                        <span className="pick-dot" style={{ left: `${pickPos.x * 100}%`, top: `${pickPos.y * 100}%`, background: cssRgb(target) }} />
                      ) : null}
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
                  <span className="bg-chip mono">
                    <i style={{ background: cssRgb(target) }} />
                    {t('recolor.hueShort')} {hue > 0 ? '+' : ''}
                    {hue}°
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
      tool={TOOL_MAP.recolor}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-recolor" />}
      livePreview={false}
    />
  );
}
