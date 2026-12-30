import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  CURVE_CHANNELS,
  CURVES_PRESET_IDS,
  FORMAT_INFO,
  buildCurveLut,
  clamp,
  decodeToCanvas,
  formatBytes,
  resolveCurves,
  resolveCurvesOptions,
} from '@oradraw/core';
import type { CurveChannel, CurvePoint, CurvesOptions, CurvesPresetId, ImageFormat, ProcessOutput } from '@oradraw/core';
import { filterCurvesCanvas } from '../lib/pixelFilter';
import { usePersistedState } from '../lib/memory';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';

interface CurvesMeta {
  format?: ImageFormat;
  preset?: CurvesPresetId | null;
}

const CHANNEL_LABEL: Record<CurveChannel, string> = { rgb: 'RGB', r: 'R', g: 'G', b: 'B' };
const CHANNEL_OPTIONS: { value: CurveChannel; label: string }[] = CURVE_CHANNELS.map((c) => ({ value: c, label: CHANNEL_LABEL[c] }));
const curveKey = (channel: CurveChannel): 'curve' | 'r' | 'g' | 'b' => (channel === 'rgb' ? 'curve' : channel);

function identityPoints(): CurvePoint[] {
  return [
    { x: 0, y: 0 },
    { x: 255, y: 255 },
  ];
}

export default function CurvesPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<CurvesPresetId | null>(
    'curves.preset',
    'linear',
    (raw) => (typeof raw === 'string' && (CURVES_PRESET_IDS as string[]).includes(raw) ? (raw as CurvesPresetId) : 'linear'),
  );
  const [options, setOptions] = usePersistedState<CurvesOptions>(
    'curves.options',
    () => resolveCurves('linear'),
    (raw) => resolveCurvesOptions((raw ?? {}) as Partial<CurvesOptions>),
  );
  const [channel, setChannel] = usePersistedState<CurveChannel>(
    'curves.channel',
    'rgb',
    (raw) => (typeof raw === 'string' && (CURVE_CHANNELS as string[]).includes(raw) ? (raw as CurveChannel) : 'rgb'),
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<number | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const commitOptions = (next: CurvesOptions, preset: CurvesPresetId | null) => {
    optionsRef.current = next;
    setOptions(next);
    setPresetId(preset);
  };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = await filterCurvesCanvas(canvas, optionsRef.current, signal);
    const output = await encodeOutput(result, item, 'original', 92, '_curves');
    return { ...output, meta: { ...output.meta, preset: presetRef.current } satisfies CurvesMeta };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = JSON.stringify(options);
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyPreset = (id: CurvesPresetId) => {
    commitOptions(resolveCurves(id), id);
  };

  const resetAll = () => {
    commitOptions(resolveCurves('linear'), 'linear');
    setChannel('rgb');
  };

  const resetChannel = () => {
    const cur = optionsRef.current;
    commitOptions({ ...cur, [curveKey(channel)]: identityPoints() }, null);
  };

  const patch = (key: 'black' | 'white' | 'gamma', value: number) => {
    commitOptions({ ...optionsRef.current, [key]: value }, null);
  };

  const eventToPoint = (clientX: number, clientY: number): CurvePoint => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 255, 0, 255);
    const y = clamp(255 - ((clientY - rect.top) / Math.max(1, rect.height)) * 255, 0, 255);
    return { x: Math.round(x), y: Math.round(y) };
  };

  const startDrag = (index: number, pointerId: number) => {
    dragRef.current = index;
    setDragIndex(index);
    try {
      svgRef.current?.setPointerCapture(pointerId);
    } catch {
      // ignore
    }
  };

  const handleBackgroundDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const pt = eventToPoint(event.clientX, event.clientY);
    const current = optionsRef.current[curveKey(channel)];
    const x = clamp(pt.x, 2, 253);
    const existing = current.findIndex((p) => Math.abs(p.x - x) <= 5 && Math.abs(p.y - pt.y) <= 5);
    if (existing >= 0) {
      startDrag(existing, event.pointerId);
      return;
    }
    const newPoint: CurvePoint = { x, y: pt.y };
    const next = [...current, newPoint].sort((a, b) => a.x - b.x);
    const idx = next.indexOf(newPoint);
    commitOptions({ ...optionsRef.current, [curveKey(channel)]: next }, null);
    startDrag(idx, event.pointerId);
  };

  const handleMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const idx = dragRef.current;
    if (idx === null) return;
    const cur = optionsRef.current[curveKey(channel)];
    if (idx < 0 || idx >= cur.length) return;
    const last = cur.length - 1;
    const pt = eventToPoint(event.clientX, event.clientY);
    let x = pt.x;
    if (idx === 0) x = 0;
    else if (idx === last) x = 255;
    else x = clamp(pt.x, cur[idx - 1].x + 2, cur[idx + 1].x - 2);
    const next = cur.map((p, i) => (i === idx ? { x, y: pt.y } : p));
    commitOptions({ ...optionsRef.current, [curveKey(channel)]: next }, null);
  };

  const handleEnd = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (dragRef.current === null) return;
    dragRef.current = null;
    setDragIndex(null);
    try {
      svgRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const removePoint = (index: number) => {
    const cur = optionsRef.current[curveKey(channel)];
    if (index <= 0 || index >= cur.length - 1) return;
    commitOptions({ ...optionsRef.current, [curveKey(channel)]: cur.filter((_, i) => i !== index) }, null);
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as CurvesMeta;
  const outFile = current?.output?.files[0];

  const points = options[curveKey(channel)];
  const lut = buildCurveLut(points);
  const pathParts: string[] = [];
  for (let i = 0; i < 256; i += 2) pathParts.push(`${i === 0 ? 'M' : 'L'}${i} ${255 - lut[i]}`);
  pathParts.push(`L255 ${255 - lut[255]}`);
  const pathD = pathParts.join(' ');

  const params = (
    <>
      <ParamsSection title={t('curves.preset')}>
        <div className="chip-row" role="group" aria-label={t('curves.preset')}>
          {CURVES_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${presetId === id ? 'is-active' : ''}`}
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
            >
              {t(`curves.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
      </ParamsSection>
      <ParamsSection title={t('curves.curve')}>
        <Segmented value={channel} options={CHANNEL_OPTIONS} onChange={setChannel} ariaLabel={t('curves.channel')} />
        <div className="curve-editor">
          <svg
            ref={svgRef}
            className={`curve-svg is-${channel}`}
            viewBox="0 0 256 256"
            role="application"
            aria-label={t('curves.editor')}
            onPointerDown={handleBackgroundDown}
            onPointerMove={handleMove}
            onPointerUp={handleEnd}
            onPointerCancel={handleEnd}
          >
            <rect x="0" y="0" width="256" height="256" className="curve-bg" />
            {[0, 64, 128, 192, 255].map((v) => (
              <g key={v}>
                <line x1={v} y1="0" x2={v} y2="256" className="curve-grid" />
                <line x1="0" y1={v} x2="256" y2={v} className="curve-grid" />
              </g>
            ))}
            <line x1="0" y1="256" x2="256" y2="0" className="curve-diag" />
            <path d={pathD} className={`curve-path is-${channel}`} />
            {points.map((p, i) => (
              <g key={`${i}-${p.x}`}>
                <circle
                  cx={p.x}
                  cy={255 - p.y}
                  r="13"
                  className="curve-pt-hit"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    if (event.button === 0) startDrag(i, event.pointerId);
                  }}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    removePoint(i);
                  }}
                />
                <circle
                  cx={p.x}
                  cy={255 - p.y}
                  r={dragIndex === i ? 6.5 : 5}
                  className={`curve-point is-${channel} ${dragIndex === i ? 'is-dragging' : ''}`}
                />
              </g>
            ))}
          </svg>
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={resetChannel}>
            {t('curves.resetChannel')}
          </button>
          <span className="field-hint mono">
            {CHANNEL_LABEL[channel]} · {points.length}
          </span>
        </div>
      </ParamsSection>
      <ParamsSection title={t('curves.levels')}>
        <SliderRow label={t('curves.black')} value={options.black} min={0} max={80} onChange={(v) => patch('black', v)} />
        <SliderRow label={t('curves.white')} value={options.white} min={160} max={255} onChange={(v) => patch('white', v)} />
        <SliderRow
          label={t('curves.gamma')}
          value={options.gamma}
          min={0.3}
          max={2.5}
          step={0.01}
          onChange={(v) => patch('gamma', v)}
          display={options.gamma.toFixed(2)}
        />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={resetAll}>
            {t('curves.resetAll')}
          </button>
        </div>
        <Note>{t('curves.note')}</Note>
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
                  <span className="mono tag tag-ghost">
                    {meta.preset ? t(`curves.preset.${meta.preset}` as I18nKey) : t('curves.custom')}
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
      tool={TOOL_MAP.curves}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-curves" />}
    />
  );
}
