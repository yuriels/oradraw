import { useEffect, useRef, useState } from 'react';
import { centeredCropRect, decodeToCanvas, formatBytes, sliceGridImage } from '@oradraw/core';
import type { GridNumbering, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { DropZone } from '../components/DropZone';
import { GridCropper, DEFAULT_CROP_VIEW, type CropView } from '../components/GridCropper';
import { StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

const PRESETS: { rows: number; cols: number; key: 'grid.preset22' | 'grid.preset33' | 'grid.preset12' | 'grid.preset23' | 'grid.preset34' }[] = [
  { rows: 2, cols: 2, key: 'grid.preset22' },
  { rows: 3, cols: 3, key: 'grid.preset33' },
  { rows: 1, cols: 2, key: 'grid.preset12' },
  { rows: 2, cols: 3, key: 'grid.preset23' },
  { rows: 3, cols: 4, key: 'grid.preset34' },
];

const COUNTS = [1, 2, 3, 4, 5, 6];

export default function GridPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [rows, setRows] = usePersistedState('grid.rows', 3);
  const [cols, setCols] = usePersistedState('grid.cols', 3);
  const [gap, setGap] = usePersistedState('grid.gap', 0);
  const [radius, setRadius] = usePersistedState('grid.radius', 0);
  const [bg, setBg] = usePersistedState('grid.bg', '#ffffff');
  const [transparent, setTransparent] = usePersistedState('grid.transparent', false);
  const [numbering, setNumbering] = usePersistedState<GridNumbering>('grid.numbering', 'none');
  const [numberColor, setNumberColor] = usePersistedState('grid.numberColor', '#ffffff');
  const [crops, setCrops] = useState<Record<string, CropView>>({});

  const queue = useImageQueue({ initialFiles });
  const ensurePreview = useEnsurePreview(queue);
  const cropsRef = useRef(crops);
  cropsRef.current = crops;
  const currentIdRef = useRef(queue.currentId);
  currentIdRef.current = queue.currentId;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    let width = item.width;
    let height = item.height;
    if (!width || !height) {
      const decoded = await decodeToCanvas(item.file, item.name);
      width = decoded.width;
      height = decoded.height;
      queue.update(item.id, { width, height });
    }
    const view = cropsRef.current[item.id] ?? DEFAULT_CROP_VIEW;
    const crop = centeredCropRect(width, height, cols / rows, view.zoom, view.cx, view.cy);
    return sliceGridImage(
      item.file,
      item.name,
      {
        rows,
        cols,
        gap,
        radius,
        background: transparent ? 'transparent' : bg,
        numbering,
        numberColor,
        crop,
      },
      decodeToCanvas,
    );
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = [rows, cols, gap, radius, bg, transparent, numbering, numberColor, JSON.stringify(crops)].join('|');
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const currentWidth = current?.width;
  const currentHeight = current?.height;
  useEffect(() => {
    if (current && (!current.width || !current.height)) void ensurePreview(current);
  }, [current, current?.width, current?.height, ensurePreview]);

  const view = (current && crops[current.id]) || DEFAULT_CROP_VIEW;
  const setView = (id: string, next: CropView) => setCrops((prev) => ({ ...prev, [id]: next }));
  const aspect = cols / rows;

  const params = (
    <>
      <ParamsSection title={t('grid.rowsCols')}>
        <div className="chip-row">
          {PRESETS.map((preset) => {
            const active = rows === preset.rows && cols === preset.cols;
            return (
              <button
                key={preset.key}
                type="button"
                className={`chip ${active ? 'is-active' : ''}`}
                aria-pressed={active}
                onClick={() => {
                  setRows(preset.rows);
                  setCols(preset.cols);
                }}
              >
                {t(preset.key)}
              </button>
            );
          })}
        </div>
        <div className="input-pair">
          <Field label={t('grid.rows')} htmlFor="grid-rows">
            <select id="grid-rows" className="input select" value={rows} onChange={(event) => setRows(Number(event.target.value))}>
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('grid.cols')} htmlFor="grid-cols">
            <select id="grid-cols" className="input select" value={cols} onChange={(event) => setCols(Number(event.target.value))}>
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="field-hint">{t('grid.squareHint')}</p>
      </ParamsSection>

      <ParamsSection title={t('grid.bg')}>
        <SliderRow label={t('grid.gap')} value={gap} min={0} max={80} onChange={setGap} display={`${gap} px`} />
        <p className="field-hint">{t('grid.gapHint')}</p>
        <SliderRow label={t('grid.radius')} value={radius} min={0} max={200} onChange={setRadius} display={`${radius} px`} />
        <Field label={t('grid.bg')}>
          <ColorField value={bg} onChange={setBg} disabled={transparent} />
        </Field>
        <CheckRow checked={transparent} onChange={setTransparent} label={t('grid.transparent')} />
      </ParamsSection>

      <ParamsSection title={t('grid.numbering')}>
        <Segmented<GridNumbering>
          ariaLabel={t('grid.numbering')}
          value={numbering}
          onChange={setNumbering}
          options={[
            { value: 'none', label: t('grid.numNone') },
            { value: 'corner', label: t('grid.numCorner') },
            { value: 'center', label: t('grid.numCenter') },
          ]}
        />
        <Field label={t('grid.numColor')}>
          <ColorField value={numberColor} onChange={setNumberColor} disabled={numbering === 'none'} />
        </Field>
      </ParamsSection>

      <ParamsSection title={t('grid.zoom')}>
        <SliderRow
          label={t('grid.zoom')}
          value={Math.round(view.zoom * 100)}
          min={15}
          max={100}
          onChange={(value) => {
            if (current) setView(current.id, { ...view, zoom: value / 100 });
          }}
          display={`${Math.round(view.zoom * 100)}%`}
          disabled={!current}
        />
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={!current}
          onClick={() => {
            if (current) setView(current.id, { ...view, zoom: 1, cx: 0.5, cy: 0.5 });
          }}
        >
          <Icon name="center" size={14} />
          {t('grid.center')}
        </button>
        <Note>{t('grid.note')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage grid-stage-wrap">
      {!current ? (
        <div className="stage-empty">
          <DropZone onFiles={queue.addFiles} />
        </div>
      ) : (
        <>
          {currentWidth && currentHeight ? (
            <GridCropper
              key={current.id}
              src={current.previewUrl ?? current.url}
              imgWidth={currentWidth}
              imgHeight={currentHeight}
              aspect={aspect}
              rows={rows}
              cols={cols}
              view={view}
              onChange={(next) => setView(current.id, next)}
              onPreviewError={() => void ensurePreview(current)}
            />
          ) : (
            <div className="grid-stage grid-stage-loading">
              <span className="spinner" aria-hidden="true" />
            </div>
          )}
          {current.status === 'processing' ? (
            <div className="stage-busy">
              <span className="spinner spinner-lg" aria-hidden="true" />
              <span>{t('common.processing')}</span>
            </div>
          ) : null}
          <div className="grid-bar">
            <span className="mono">{t('grid.stageHint')}</span>
          </div>
          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}
          {current.status === 'done' && current.outputUrls && current.output ? (
            <div className="grid-results">
              <div className="grid-results-head">
                <span className="mono">{t('grid.tiles', { n: current.output.files.length })}</span>
                <span className="mono">
                  {formatBytes(current.output.files.reduce((sum, file) => sum + file.blob.size, 0))}
                </span>
              </div>
              <div className="grid-tiles" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                {current.outputUrls.map((url, index) => (
                  <figure className="grid-tile" key={url}>
                    <img src={url} alt={`tile ${index + 1}`} draggable={false} />
                    <figcaption className="mono">{String(index + 1).padStart(2, '0')}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.grid}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-grid" />}
    />
  );
}
