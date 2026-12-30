import { useEffect, useRef, useState } from 'react';
import {
  ID_PHOTO_SPECS,
  alphaCoverage,
  baseNameOf,
  canvasToBlob,
  composeIdPhoto,
  composePrintSheet,
  decodeToCanvas,
  formatBytes,
  keyOutBackground,
} from '@oradraw/core';
import type { OutputFile, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { extractSubject, type AiEvent } from '../lib/ai';
import { downloadBlob } from '../lib/download';
import { sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type Mode = 'simple' | 'model';
type SpecId = 'one' | 'two' | 'small2' | 'passport' | 'custom';

interface IdMeta {
  width?: number;
  height?: number;
  mode?: Mode;
  scaled?: boolean;
  count?: number;
  fallback?: boolean;
}

/** MODNet 是人物抠图模型；主体占比过低时视为未识别，回退到简易抠背景。 */
const MIN_SUBJECT_COVERAGE = 0.005;

const SPECS: { id: SpecId; labelKey: I18nKey }[] = [
  { id: 'one', labelKey: 'idPhoto.spec.one' },
  { id: 'two', labelKey: 'idPhoto.spec.two' },
  { id: 'small2', labelKey: 'idPhoto.spec.small2' },
  { id: 'passport', labelKey: 'idPhoto.spec.passport' },
  { id: 'custom', labelKey: 'idPhoto.spec.custom' },
];

const BG_PRESETS: { color: string; labelKey: I18nKey }[] = [
  { color: '#ffffff', labelKey: 'idPhoto.bg.white' },
  { color: '#438edb', labelKey: 'idPhoto.bg.blue' },
  { color: '#d63b3b', labelKey: 'idPhoto.bg.red' },
  { color: '#d9dde3', labelKey: 'idPhoto.bg.gray' },
];

export default function IdPhotoPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<Mode>('id-photo.mode', 'simple');
  const [spec, setSpec] = usePersistedState<SpecId>('id-photo.spec', 'one');
  const [customW, setCustomW] = usePersistedState('id-photo.customW', '413');
  const [customH, setCustomH] = usePersistedState('id-photo.customH', '579');
  const [background, setBackground] = usePersistedState('id-photo.background', '#ffffff');
  const [tolerance, setTolerance] = usePersistedState('id-photo.tolerance', 28);
  const [scale, setScale] = usePersistedState('id-photo.scale', 100);
  const [offsetX, setOffsetX] = usePersistedState('id-photo.offsetX', 0);
  const [offsetY, setOffsetY] = usePersistedState('id-photo.offsetY', 0);
  const [sheet, setSheet] = usePersistedState('id-photo.sheet', false);
  const [event, setEvent] = useState<AiEvent | null>(null);

  const queue = useImageQueue({ initialFiles });
  const preset = ID_PHOTO_SPECS.find((s) => s.id === spec);
  const outW = preset ? preset.width : Math.max(64, Math.min(2000, Math.round(Number(customW) || 295)));
  const outH = preset ? preset.height : Math.max(64, Math.min(2000, Math.round(Number(customH) || 413)));

  const optsRef = useRef({ mode, tolerance, background, scale, offsetX, offsetY, sheet, outW, outH, spec });
  optsRef.current = { mode, tolerance, background, scale, offsetX, offsetY, sheet, outW, outH, spec };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optsRef.current;
    setEvent(null);
    const canvas = await decodeToCanvas(item.file, item.name);
    let subject: HTMLCanvasElement;
    let scaled = false;
    let fallback = false;
    if (opts.mode === 'model') {
      const res = await extractSubject(item.file, item.name, (e) => setEvent(e));
      if (alphaCoverage(res.canvas) >= MIN_SUBJECT_COVERAGE) {
        subject = res.canvas;
        scaled = res.scaled;
      } else {
        subject = keyOutBackground(canvas, opts.tolerance, 2);
        fallback = true;
      }
    } else {
      subject = keyOutBackground(canvas, opts.tolerance, 2);
    }
    const photo = composeIdPhoto(subject, {
      width: opts.outW,
      height: opts.outH,
      background: opts.background,
      scale: opts.scale,
      offsetX: opts.offsetX,
      offsetY: opts.offsetY,
    });
    const base = baseNameOf(item.name);
    const files: OutputFile[] = [
      {
        name: `${base}_idphoto.png`,
        blob: await canvasToBlob(photo, 'image/png'),
        width: photo.width,
        height: photo.height,
      },
    ];
    let count: number | undefined;
    if (opts.sheet) {
      const layout = composePrintSheet(photo, { sheetWidth: 1800, sheetHeight: 1200, gap: 24, margin: 40 });
      count = layout.count;
      files.push({
        name: `${base}_sheet.png`,
        blob: await canvasToBlob(layout.canvas, 'image/png'),
        width: layout.canvas.width,
        height: layout.canvas.height,
      });
    }
    return {
      files,
      inputSize: item.size,
      meta: { width: photo.width, height: photo.height, mode: opts.mode, scaled, count, fallback } satisfies IdMeta,
    };
  };

  const runner = useToolRunner(queue, processor, { livePreview: mode !== 'model' });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${mode}|${spec}|${customW}|${customH}|${background}|${tolerance}|${scale}|${offsetX}|${offsetY}|${sheet}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as IdMeta;
  const outFile = current?.output?.files[0];
  const sheetFile = current?.output?.files[1];

  const params = (
    <>
      <ParamsSection title={t('aiPhoto.mode')}>
        <Segmented<Mode>
          ariaLabel={t('aiPhoto.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'simple', label: t('mode.simple') },
            { value: 'model', label: t('mode.model') },
          ]}
        />
        {mode === 'simple' ? (
          <>
            <SliderRow label={t('aiPhoto.tolerance')} value={tolerance} min={4} max={80} onChange={setTolerance} />
            <p className="field-hint">{t('aiPhoto.simpleHint')}</p>
          </>
        ) : (
          <Note>{t('aiPhoto.modelHint')}</Note>
        )}
      </ParamsSection>
      <ParamsSection title={t('idPhoto.spec')}>
        <Field label={t('idPhoto.spec')}>
          <select className="input select" value={spec} onChange={(e) => setSpec(e.target.value as SpecId)} aria-label={t('idPhoto.spec')}>
            {SPECS.map((s) => {
              const dim = ID_PHOTO_SPECS.find((x) => x.id === s.id);
              return (
                <option key={s.id} value={s.id}>
                  {t(s.labelKey)}
                  {dim ? ` · ${dim.width}×${dim.height}` : ''}
                </option>
              );
            })}
          </select>
        </Field>
        {spec === 'custom' ? (
          <div className="input-pair">
            <Field label={t('idPhoto.width')} htmlFor="idp-w">
              <input id="idp-w" className="input" type="number" min={64} max={2000} value={customW} onChange={(e) => setCustomW(e.target.value)} />
            </Field>
            <Field label={t('idPhoto.height')} htmlFor="idp-h">
              <input id="idp-h" className="input" type="number" min={64} max={2000} value={customH} onChange={(e) => setCustomH(e.target.value)} />
            </Field>
          </div>
        ) : null}
        <div className="field">
          <div className="field-label">
            <span>{t('idPhoto.background')}</span>
          </div>
          <div className="chip-row" role="group" aria-label={t('idPhoto.background')}>
            {BG_PRESETS.map((bg) => (
              <button
                key={bg.color}
                type="button"
                className={`chip bg-chip ${background.toLowerCase() === bg.color ? 'is-active' : ''}`}
                aria-pressed={background.toLowerCase() === bg.color}
                onClick={() => setBackground(bg.color)}
              >
                <i style={{ background: bg.color }} aria-hidden="true" />
                {t(bg.labelKey)}
              </button>
            ))}
          </div>
        </div>
        <Field label={t('idPhoto.customBg')}>
          <ColorField value={background} onChange={setBackground} />
        </Field>
      </ParamsSection>
      <ParamsSection title={t('idPhoto.layout')}>
        <SliderRow label={t('idPhoto.scale')} value={scale} min={50} max={140} onChange={setScale} display={`${scale}%`} />
        <SliderRow label={t('idPhoto.offsetX')} value={offsetX} min={-60} max={60} onChange={setOffsetX} display={`${offsetX}%`} />
        <SliderRow label={t('idPhoto.offsetY')} value={offsetY} min={-60} max={60} onChange={setOffsetY} display={`${offsetY}%`} />
        <CheckRow checked={sheet} onChange={setSheet} label={t('idPhoto.sheet')} />
        <p className="field-hint">{t('idPhoto.sheetHint')}</p>
        <Note>{t('idPhoto.note')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {!current ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          <div className="stage-frame stage-checker">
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
                <span>
                  {mode === 'model' && event
                    ? event.stage === 'inference'
                      ? t('cutout.inferencing')
                      : t('cutout.loadingModel', { p: Math.round((event.progress ?? 0) * 100) })
                    : t('common.processing')}
                </span>
              </div>
            ) : null}
          </div>

          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}

          {current.status === 'idle' ? (
            <div className="stage-caption mono">
              {current.name} · {current.width && current.height ? `${current.width}×${current.height} · ` : ''}
              {formatBytes(current.size)} → {outW}×{outH}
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
                after={{ bytes: outFile.blob.size, width: outFile.width, height: outFile.height, format: 'PNG' }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  <>
                    <span className="mono tag tag-ghost">
                      {meta.mode === 'model' ? (meta.fallback ? t('mode.modelFallback') : 'MODNet') : t('mode.simpleShort')}
                    </span>
                    {sheetFile ? (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadBlob(sheetFile.blob, sheetFile.name)}>
                        <Icon name="download" size={14} />
                        {t('idPhoto.sheetDownload', { n: meta.count ?? 0 })}
                      </button>
                    ) : null}
                  </>
                }
              />
              {meta.scaled ? <Note tone="warn">{t('cutout.scaled', { n: 2048 })}</Note> : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP['id-photo']}
      params={params}
      stage={stage}
      livePreview={mode !== 'model'}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-idphoto" />}
    />
  );
}
