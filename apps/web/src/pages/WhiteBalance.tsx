import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  FORMAT_INFO,
  WHITE_BALANCE_PRESET_IDS,
  clamp,
  decodeToCanvas,
  formatBytes,
  resolveWhiteBalance,
  sampleCanvasColor,
} from '@oradraw/core';
import type { ImageFormat, ProcessOutput, RGBColor, WhiteBalanceOptions, WhiteBalancePresetId } from '@oradraw/core';
import { filterWhiteBalanceCanvas } from '../lib/pixelFilter';
import { usePersistedState } from '../lib/memory';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useFitBox } from '../lib/useFitBox';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';

interface WhiteBalanceMeta {
  format?: ImageFormat;
  preset?: WhiteBalancePresetId | null;
  picked?: boolean;
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
const cssRgb = (c: RGBColor) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;

function reviveWhiteBalance(raw: unknown): WhiteBalanceOptions {
  const r = (raw ?? {}) as Partial<WhiteBalanceOptions>;
  const p = r.picked;
  const picked: RGBColor | null =
    p && typeof p === 'object' && Number.isFinite(p.r) && Number.isFinite(p.g) && Number.isFinite(p.b)
      ? { r: clamp(Math.round(p.r), 0, 255), g: clamp(Math.round(p.g), 0, 255), b: clamp(Math.round(p.b), 0, 255) }
      : null;
  return {
    temperature: clamp(Math.round(Number(r.temperature) || 0), -100, 100),
    tint: clamp(Math.round(Number(r.tint) || 0), -100, 100),
    auto: Boolean(r.auto),
    picked,
  };
}

export default function WhiteBalancePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<WhiteBalancePresetId | null>(
    'wb.preset',
    'auto',
    (raw) =>
      typeof raw === 'string' && (WHITE_BALANCE_PRESET_IDS as string[]).includes(raw) ? (raw as WhiteBalancePresetId) : 'auto',
  );
  const [options, setOptions] = usePersistedState<WhiteBalanceOptions>(
    'wb.options',
    () => resolveWhiteBalance('auto'),
    reviveWhiteBalance,
  );
  const [pickPos, setPickPos] = useState<{ x: number; y: number } | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const commit = (next: WhiteBalanceOptions, preset: WhiteBalancePresetId | null) => {
    optionsRef.current = next;
    setOptions(next);
    setPresetId(preset);
  };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = await filterWhiteBalanceCanvas(canvas, optionsRef.current, signal);
    const output = await encodeOutput(result, item, 'original', 92, '_wb');
    return {
      ...output,
      meta: { ...output.meta, preset: presetRef.current, picked: Boolean(optionsRef.current.picked) } satisfies WhiteBalanceMeta,
    };
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${presetId}|${JSON.stringify(options)}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyPreset = (id: WhiteBalancePresetId) => {
    setPickPos(null);
    commit(resolveWhiteBalance(id), id);
  };

  const patch = (key: 'temperature' | 'tint', value: number) => {
    setPickPos(null);
    commit({ temperature: optionsRef.current.temperature, tint: optionsRef.current.tint, auto: false, picked: null, [key]: value }, null);
  };

  const current = queue.current;
  const srcW = current?.width ?? 0;
  const srcH = current?.height ?? 0;
  const { ref: stageRef, box } = useFitBox(srcW, srcH);
  const cacheRef = useRef<{ id: string; canvas: HTMLCanvasElement } | null>(null);

  const pickNeutral = async (event: ReactPointerEvent<HTMLDivElement>) => {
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
    const color = sampleCanvasColor(entry.canvas, x, y, 6);
    commit({ temperature: optionsRef.current.temperature, tint: optionsRef.current.tint, auto: false, picked: color }, null);
  };

  const repick = () => {
    setPickPos(null);
    resetResults();
  };

  const reset = () => {
    setPickPos(null);
    applyPreset('daylight');
  };

  const meta = (current?.output?.meta ?? {}) as WhiteBalanceMeta;
  const outFile = current?.output?.files[0];
  const showOverlay = Boolean(current) && current?.status !== 'done';

  const params = (
    <>
      <ParamsSection title={t('wb.preset')}>
        <div className="chip-row" role="group" aria-label={t('wb.preset')}>
          {WHITE_BALANCE_PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${presetId === id ? 'is-active' : ''}`}
              aria-pressed={presetId === id}
              onClick={() => applyPreset(id)}
            >
              {t(`wb.preset.${id}` as I18nKey)}
            </button>
          ))}
        </div>
        <Note>{t('wb.note')}</Note>
      </ParamsSection>
      <ParamsSection title={t('wb.adjust')}>
        <SliderRow
          label={t('wb.temperature')}
          value={options.temperature}
          min={-100}
          max={100}
          onChange={(v) => patch('temperature', v)}
          display={signed(options.temperature)}
        />
        <SliderRow
          label={t('wb.tint')}
          value={options.tint}
          min={-100}
          max={100}
          onChange={(v) => patch('tint', v)}
          display={signed(options.tint)}
        />
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
            {t('common.reset')}
          </button>
        </div>
      </ParamsSection>
      <ParamsSection title={t('wb.pick')}>
        <div className="row-actions">
          {options.picked ? (
            <span className="bg-chip mono">
              <i style={{ background: cssRgb(options.picked) }} />
              {cssRgb(options.picked).toUpperCase()}
            </span>
          ) : null}
          <span className="field-hint">{options.picked ? t('wb.picked') : t('wb.notPicked')}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={repick} disabled={!current}>
            {t('wb.repick')}
          </button>
        </div>
        <p className="field-hint">{t('wb.pickHint')}</p>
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
                    <div className="region-overlay recolor-overlay wb-overlay" onPointerDown={(event) => void pickNeutral(event)} role="presentation">
                      {pickPos ? (
                        <span
                          className="pick-dot"
                          style={{ left: `${pickPos.x * 100}%`, top: `${pickPos.y * 100}%`, background: options.picked ? cssRgb(options.picked) : undefined }}
                        />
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
                  <span className="mono tag tag-ghost">
                    {meta.picked ? t('wb.tagPicked') : meta.preset ? t(`wb.preset.${meta.preset}` as I18nKey) : t('wb.custom')}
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
      tool={TOOL_MAP['white-balance']}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-white-balance" />}
      livePreview={false}
    />
  );
}
