import { useEffect, useRef } from 'react';
import { FORMAT_INFO, computeResizeTarget, formatBytes, resizeImage } from '@oradraw/core';
import type { ImageFormat, ProcessOutput, ResizeFilter, ResizeFormat } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { webRuntime } from '../lib/runtime';
import { sourceFormatLabel } from '../lib/output';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface ResizeMeta {
  format?: ImageFormat;
  width?: number;
  height?: number;
  srcWidth?: number;
  srcHeight?: number;
}

const FILTERS: { value: ResizeFilter; label: string }[] = [
  { value: 'lanczos3', label: 'Lanczos 3' },
  { value: 'lanczos2', label: 'Lanczos 2' },
  { value: 'mks2013', label: 'MKS 2013' },
  { value: 'hamming', label: 'Hamming' },
  { value: 'box', label: 'Box' },
];

export default function ResizePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<'pixel' | 'percent'>('resize.mode', 'pixel');
  const [width, setWidth] = usePersistedState('resize.width', '');
  const [height, setHeight] = usePersistedState('resize.height', '');
  const [percent, setPercent] = usePersistedState('resize.percent', '50');
  const [lock, setLock] = usePersistedState('resize.lock', true);
  const [format, setFormat] = usePersistedState<ResizeFormat>('resize.format', 'original');
  const [quality, setQuality] = usePersistedState('resize.quality', 85);
  const [filter, setFilter] = usePersistedState<ResizeFilter>('resize.filter', 'lanczos3');
  const [sharpen, setSharpen] = usePersistedState('resize.sharpen', false);

  const queue = useImageQueue({ initialFiles });
  const wNum = Number(width);
  const hNum = Number(height);
  const pNum = Number(percent);
  const hasSize = mode === 'percent' ? pNum > 0 : wNum > 0 || hNum > 0;

  const processor = (item: QueueItem): Promise<ProcessOutput> =>
    resizeImage(
      item.file,
      item.name,
      {
        mode,
        width: wNum > 0 ? wNum : null,
        height: hNum > 0 ? hNum : null,
        percent: pNum > 0 ? pNum : null,
        lockAspect: lock,
        format,
        quality,
        filter,
        sharpen,
      },
      webRuntime,
    );

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${width}|${height}|${percent}|${lock}|${format}|${quality}|${filter}|${sharpen}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const curW = current?.width;
  const curH = current?.height;
  let computedW: string | null = null;
  let computedH: string | null = null;
  if (mode === 'pixel' && lock && curW && curH) {
    if (wNum > 0) computedH = String(Math.max(1, Math.round((wNum * curH) / curW)));
    else if (hNum > 0) computedW = String(Math.max(1, Math.round((hNum * curW) / curH)));
  }

  // 实时目标尺寸（用于设置面板里的原图 → 目标对照）
  let target: { width: number; height: number } | null = null;
  if (curW && curH && hasSize) {
    try {
      target = computeResizeTarget(curW, curH, {
        mode,
        width: wNum > 0 ? wNum : null,
        height: hNum > 0 ? hNum : null,
        percent: pNum > 0 ? pNum : null,
        lockAspect: lock,
      });
    } catch {
      target = null;
    }
  }
  const pixelRatio = target && curW && curH ? Math.round(((target.width * target.height) / (curW * curH)) * 100) : null;

  const onWidthChange = (value: string) => {
    setWidth(value);
    if (lock) setHeight('');
  };
  const onHeightChange = (value: string) => {
    setHeight(value);
    if (lock) setWidth('');
  };
  const applyPixelPreset = (value: number) => {
    setMode('pixel');
    setLock(true);
    setWidth(String(value));
    setHeight('');
  };
  const applyOriginalSize = () => {
    if (!curW) return;
    setMode('pixel');
    setLock(true);
    setWidth(String(curW));
    setHeight('');
  };

  const meta = (current?.output?.meta ?? {}) as ResizeMeta;
  const outFile = current?.output?.files[0];
  const curFormat = current ? sourceFormatLabel(current.file) : '';
  const filterLabel = FILTERS.find((item) => item.value === filter)?.label ?? filter;
  const pngDisabled = format === 'png';

  const params = (
    <>
      {current ? (
        <div className="size-preview">
          <div className="size-preview-row">
            <span className="mono size-preview-label">{t('common.original')}</span>
            <span className="mono">
              {curW && curH ? `${curW}×${curH} · ` : ''}
              {formatBytes(current.size)}
              {curFormat ? ` · ${curFormat}` : ''}
            </span>
          </div>
          <div className="size-preview-row is-target">
            <span className="mono size-preview-label">{t('resize.target')}</span>
            <span className="mono">
              {target ? `${target.width}×${target.height}` : t('resize.needSize')}
              {target && pixelRatio !== null ? ` · ${t('resize.pixelRatio', { p: pixelRatio })}` : ''}
            </span>
          </div>
        </div>
      ) : null}
      <ParamsSection title={t('resize.mode')}>
        <Segmented<'pixel' | 'percent'>
          ariaLabel={t('resize.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'pixel', label: t('resize.modePixel') },
            { value: 'percent', label: t('resize.modePercent') },
          ]}
        />
        {mode === 'pixel' ? (
          <>
            <div className="input-pair">
              <Field label={t('resize.width')} htmlFor="resize-w">
                <input
                  id="resize-w"
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder={computedW ?? t('resize.auto')}
                  value={width}
                  disabled={lock && height !== '' && hNum > 0}
                  onChange={(event) => onWidthChange(event.target.value)}
                />
              </Field>
              <Field label={t('resize.height')} htmlFor="resize-h">
                <input
                  id="resize-h"
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder={computedH ?? t('resize.auto')}
                  value={height}
                  disabled={lock && width !== '' && wNum > 0}
                  onChange={(event) => onHeightChange(event.target.value)}
                />
              </Field>
            </div>
            <CheckRow checked={lock} onChange={setLock} label={t('resize.lock')} />
          </>
        ) : (
          <>
            <Field label={t('resize.percent')} htmlFor="resize-p">
              <input
                id="resize-p"
                className="input"
                type="number"
                inputMode="decimal"
                min={1}
                max={800}
                value={percent}
                onChange={(event) => setPercent(event.target.value)}
              />
            </Field>
            <div className="chip-row">
              {[25, 50, 75, 200].map((p) => (
                <button key={p} type="button" className={`chip ${pNum === p ? 'is-active' : ''}`} onClick={() => setPercent(String(p))}>
                  {p}%
                </button>
              ))}
            </div>
          </>
        )}
        <div className="field">
          <div className="field-label">
            <span>{t('resize.presets')}</span>
          </div>
          <div className="chip-row">
            <button type="button" className="chip" onClick={() => applyPixelPreset(1080)}>
              {t('resize.preset1080')}
            </button>
            <button type="button" className="chip" onClick={() => applyPixelPreset(1920)}>
              {t('resize.preset1920')}
            </button>
            <button type="button" className="chip" onClick={() => applyPixelPreset(800)}>
              {t('resize.preset800')}
            </button>
            {curW ? (
              <button type="button" className="chip" onClick={applyOriginalSize}>
                {t('resize.originalSize', { w: curW })}
              </button>
            ) : null}
          </div>
        </div>
      </ParamsSection>

      <ParamsSection title={t('resize.format')}>
        <Segmented<ResizeFormat>
          ariaLabel={t('resize.format')}
          value={format}
          onChange={setFormat}
          wrap
          options={[
            { value: 'original', label: t('compress.formatOriginal') },
            { value: 'jpeg', label: 'JPEG' },
            { value: 'png', label: 'PNG' },
            { value: 'webp', label: 'WebP' },
            { value: 'avif', label: 'AVIF' },
          ]}
        />
        <SliderRow label={t('resize.quality')} value={quality} min={1} max={100} onChange={setQuality} display={`q ${quality}`} disabled={pngDisabled} />
        {pngDisabled ? <p className="field-hint">{t('filters.pngHint')}</p> : null}
        <Field label={t('resize.filter')} htmlFor="resize-filter">
          <select id="resize-filter" className="input select" value={filter} onChange={(event) => setFilter(event.target.value as ResizeFilter)}>
            {FILTERS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <CheckRow checked={sharpen} onChange={setSharpen} label={t('resize.sharpen')} />
        <Note>{t('resize.note')}</Note>
      </ParamsSection>
    </>
  );

  const beforeSide = current
    ? {
        bytes: current.output?.inputSize ?? current.size,
        width: curW,
        height: curH,
        format: curFormat,
      }
    : null;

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
                <span>{t('common.processing')}</span>
              </div>
            ) : null}
          </div>

          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}

          {current.status === 'idle' ? (
            <div className="stage-caption mono">
              {current.name} · {curW && curH ? `${curW}×${curH} · ` : ''}
              {formatBytes(current.size)}
              {target ? ` → ${target.width}×${target.height}` : ''}
            </div>
          ) : null}

          {current.status === 'done' && current.output && outFile && beforeSide ? (
            <div className="stage-info">
              <ChangeSummary
                before={beforeSide}
                after={{
                  bytes: outFile.blob.size,
                  width: meta.width ?? outFile.width ?? curW,
                  height: meta.height ?? outFile.height ?? curH,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  <span className="mono tag tag-ghost">
                    {t('resize.resultDetail', { q: quality, f: filterLabel })}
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
      tool={TOOL_MAP.resize}
      params={params}
      stage={stage}
      queue={
        <FileQueue
          queue={queue}
          runner={runner}
          zipName="oradraw-resized"
          canRun={hasSize}
          disabledReason={t('resize.needSize')}
        />
      }
    />
  );
}
