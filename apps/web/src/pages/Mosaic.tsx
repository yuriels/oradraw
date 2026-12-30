import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  FULL_REGION,
  FORMAT_INFO,
  applyRedaction,
  decodeToCanvas,
  formatBytes,
  normalizeRegion,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput, RedactMode, RegionRect } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { OUT_FORMAT_OPTIONS, encodeOutput, sourceFormatLabel, type OutFormat } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface RedactMeta {
  format?: ImageFormat;
  width?: number;
  height?: number;
  mode?: RedactMode;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export default function MosaicPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<RedactMode>('mosaic.mode', 'mosaic');
  const [blockSize, setBlockSize] = usePersistedState('mosaic.blockSize', 16);
  const [blurRadius, setBlurRadius] = usePersistedState('mosaic.blurRadius', 12);
  const [region, setRegion] = useState<RegionRect>(FULL_REGION);
  const [format, setFormat] = usePersistedState<OutFormat>('mosaic.format', 'original');
  const [quality, setQuality] = usePersistedState('mosaic.quality', 88);

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = applyRedaction(canvas, { mode, blockSize, blurRadius, region: normalizeRegion(region) });
    const output = await encodeOutput(result, item, format, quality, `_${mode}`);
    return { ...output, meta: { ...output.meta, mode } };
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const rKey = [region.x, region.y, region.width, region.height].map((v) => v.toFixed(3)).join(',');
  const paramsKey = `${mode}|${blockSize}|${blurRadius}|${rKey}|${format}|${quality}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const srcW = queue.current?.width ?? 0;
  const srcH = queue.current?.height ?? 0;

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const measure = () => {
      const cw = Math.max(0, el.clientWidth - 24);
      const ch = Math.max(120, window.innerHeight * 0.6);
      if (!srcW || !srcH || cw <= 0) {
        setBox({ w: 0, h: 0 });
        return;
      }
      const scale = Math.min(cw / srcW, ch / srcH);
      setBox({ w: Math.round(srcW * scale), h: Math.round(srcH * scale) });
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [srcW, srcH]);

  const toNorm = (clientX: number, clientY: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: clamp01((clientX - rect.left) / rect.width),
      y: clamp01((clientY - rect.top) / rect.height),
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 合成事件或部分浏览器不支持指针捕获时忽略
    }
    const point = toNorm(event.clientX, event.clientY);
    dragRef.current = point;
    setDragging(true);
    setRegion({ x: point.x, y: point.y, width: 0.01, height: 0.01 });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    if (!start) return;
    const point = toNorm(event.clientX, event.clientY);
    setRegion({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.max(0.01, Math.abs(point.x - start.x)),
      height: Math.max(0.01, Math.abs(point.y - start.y)),
    });
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // ignore
    }
    setRegion((prev) => normalizeRegion(prev));
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as RedactMeta;
  const outFile = current?.output?.files[0];
  const norm = normalizeRegion(region);
  const fullRegion = norm.x < 0.002 && norm.y < 0.002 && norm.width > 0.995 && norm.height > 0.995;
  const regionPct = `${Math.round(norm.x * 100)},${Math.round(norm.y * 100)} · ${Math.round(norm.width * 100)}×${Math.round(norm.height * 100)}%`;
  const showSelector = current !== null && current.status !== 'done';

  const params = (
    <>
      <ParamsSection title={t('mosaic.mode')}>
        <Segmented<RedactMode>
          ariaLabel={t('mosaic.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'mosaic', label: t('mosaic.mosaic') },
            { value: 'blur', label: t('mosaic.blur') },
          ]}
        />
        {mode === 'mosaic' ? (
          <SliderRow label={t('mosaic.blockSize')} value={blockSize} min={4} max={96} step={2} onChange={setBlockSize} display={`${blockSize}px`} />
        ) : (
          <SliderRow label={t('mosaic.blurRadius')} value={blurRadius} min={2} max={60} onChange={setBlurRadius} display={`${blurRadius}px`} />
        )}
        <Note>{t('mosaic.note')}</Note>
      </ParamsSection>

      <ParamsSection title={t('mosaic.region')}>
        <div className="region-meta">
          <span className="mono">{fullRegion ? t('mosaic.regionFull') : regionPct}</span>
          <button type="button" className="btn btn-outline btn-sm" disabled={fullRegion && !dragging} onClick={() => setRegion(FULL_REGION)}>
            <Icon name="refresh" size={14} />
            {t('mosaic.regionReset')}
          </button>
        </div>
        <p className="field-hint">{t('mosaic.regionHint')}</p>
      </ParamsSection>

      <ParamsSection title={t('filters.output')}>
        <Field label={t('filters.format')}>
          <Segmented<OutFormat>
            ariaLabel={t('filters.format')}
            value={format}
            onChange={setFormat}
            wrap
            options={OUT_FORMAT_OPTIONS.map((value) => ({
              value,
              label: value === 'original' ? t('compress.formatOriginal') : FORMAT_INFO[value].label,
            }))}
          />
        </Field>
        <SliderRow label={t('filters.quality')} value={quality} min={1} max={100} onChange={setQuality} display={`q ${quality}`} disabled={format === 'png'} />
        {format === 'png' ? <p className="field-hint">{t('filters.pngHint')}</p> : null}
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
              <CompareSlider beforeUrl={current.previewUrl ?? current.url} afterUrl={current.outputUrls[0]} />
            ) : (
              <div className="region-stage" ref={stageBoxRef}>
                <div
                  className="region-wrap"
                  ref={wrapRef}
                  data-dragging={dragging ? 'true' : 'false'}
                  style={box.w > 0 ? { width: `${box.w}px`, height: `${box.h}px` } : undefined}
                >
                  <img className={box.w > 0 ? 'is-sized' : undefined} src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
                  {showSelector ? (
                    <div
                      className="region-overlay"
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      role="presentation"
                    >
                      <div
                        className="region-box"
                        style={{
                          left: `${norm.x * 100}%`,
                          top: `${norm.y * 100}%`,
                          width: `${norm.width * 100}%`,
                          height: `${norm.height * 100}%`,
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
                <span>{t('common.processing')}</span>
              </div>
            ) : null}
          </div>

          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}

          {current.status === 'idle' ? (
            <div className="stage-caption mono">
              {current.name} · {current.width && current.height ? `${current.width}×${current.height} · ` : ''}
              {formatBytes(current.size)} · {fullRegion ? t('mosaic.regionFull') : regionPct}
            </div>
          ) : null}

          {current.status === 'idle' && !fullRegion ? <p className="field-hint">{t('mosaic.reselectIdle')}</p> : null}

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
                  width: meta.width ?? outFile.width ?? current.width,
                  height: meta.height ?? outFile.height ?? current.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  <>
                    <span className="mono tag tag-ghost">{t('mosaic.stats', { mode: meta.mode === 'blur' ? t('mosaic.blur') : t('mosaic.mosaic') })}</span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={resetResults}>
                      <Icon name="crop" size={14} />
                      {t('mosaic.reselect')}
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
      tool={TOOL_MAP.mosaic}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-redacted" />}
    />
  );
}
