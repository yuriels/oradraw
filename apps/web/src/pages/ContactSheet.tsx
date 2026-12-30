import { useEffect, useRef, useState } from 'react';
import {
  CONTACT_ASPECTS,
  MAX_PIXELS,
  MAX_SIDE,
  baseNameOf,
  composeContactSheet,
  computeContactSheetLayout,
  decodeToCanvas,
  formatBytes,
} from '@oradraw/core';
import type { ContactAspect, ContactSheetOptions } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageError, StageEmpty } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue } from '../lib/useImageQueue';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface ContactResult {
  url: string;
  blob: Blob;
  name: string;
  width: number;
  height: number;
  count: number;
}

const COL_CHOICES = [2, 3, 4, 5, 6];

export default function ContactSheetPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [cols, setCols] = usePersistedState('contact-sheet.cols', 4);
  const [aspect, setAspect] = usePersistedState<ContactAspect>('contact-sheet.aspect', '3:2');
  const [cellWidth, setCellWidth] = usePersistedState('contact-sheet.cellWidth', 220);
  const [gap, setGap] = usePersistedState('contact-sheet.gap', 12);
  const [padding, setPadding] = usePersistedState('contact-sheet.padding', 20);
  const [labelSize, setLabelSize] = usePersistedState('contact-sheet.labelSize', 13);
  const [bg, setBg] = usePersistedState('contact-sheet.bg', '#14171f');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ContactResult | null>(null);

  const queue = useImageQueue({ initialFiles });
  useEnsurePreview(queue);
  const resultRef = useRef(result);
  resultRef.current = result;
  useEffect(() => () => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
  }, []);

  const paramsKey = [cols, aspect, cellWidth, gap, padding, labelSize, bg].join('|');
  const firstKey = useRef(paramsKey);
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setError(null);
  }, [paramsKey]);

  const generate = async () => {
    if (busy) return;
    const items = queue.items;
    if (items.length === 0) {
      setError(t('contact.needOne'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const sources: HTMLCanvasElement[] = [];
      const names: string[] = [];
      for (const item of items) {
        sources.push(await decodeToCanvas(item.file, item.name));
        names.push(item.name);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const options: ContactSheetOptions = { cols, cellWidth, gap, padding, background: bg, aspect, labelSize };
      const layout = computeContactSheetLayout(sources.length, options);
      if (layout.width > MAX_SIDE || layout.height > MAX_SIDE || layout.width * layout.height > MAX_PIXELS) {
        throw new Error(t('contact.tooLarge'));
      }
      const canvas = composeContactSheet(sources, names, options);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('导出失败'))), 'image/png');
      });
      const base = baseNameOf(items[0].name).replace(/\.[^.]+$/, '') || 'image';
      const next: ContactResult = {
        url: URL.createObjectURL(blob),
        blob,
        name: `${base}-contact-sheet.png`,
        width: canvas.width,
        height: canvas.height,
        count: sources.length,
      };
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const params = (
    <>
      <ParamsSection title={t('contact.cols')}>
        <div className="chip-row" role="group" aria-label={t('contact.cols')}>
          {COL_CHOICES.map((n) => (
            <button key={n} type="button" className={`chip ${cols === n ? 'is-active' : ''}`} aria-pressed={cols === n} onClick={() => setCols(n)}>
              {n}
            </button>
          ))}
        </div>
        <Field label={t('contact.aspect')}>
          <Segmented<ContactAspect>
            ariaLabel={t('contact.aspect')}
            value={aspect}
            onChange={setAspect}
            wrap
            options={CONTACT_ASPECTS.map((value) => ({ value, label: value }))}
          />
        </Field>
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={queue.items.length === 0 || busy}
          onClick={() => void generate()}
        >
          {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="spark" size={16} />}
          {busy ? t('contact.working') : t('contact.generate', { n: queue.items.length })}
        </button>
      </ParamsSection>

      <ParamsSection title={t('contact.size')}>
        <SliderRow label={t('contact.cellWidth')} value={cellWidth} min={120} max={360} step={4} onChange={setCellWidth} display={`${cellWidth} px`} />
        <SliderRow label={t('contact.gap')} value={gap} min={0} max={48} onChange={setGap} display={`${gap} px`} />
        <SliderRow label={t('contact.padding')} value={padding} min={0} max={80} onChange={setPadding} display={`${padding} px`} />
        <SliderRow label={t('contact.labelSize')} value={labelSize} min={10} max={20} onChange={setLabelSize} display={`${labelSize} px`} />
        <Field label={t('contact.bg')}>
          <ColorField value={bg} onChange={setBg} />
        </Field>
        <Note>{t('contact.note')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {queue.items.length === 0 ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          {result ? (
            <>
              <div className="stage-frame">
                <div className="stage-single collage-preview">
                  <img src={result.url} alt={result.name} draggable={false} />
                </div>
                {busy ? (
                  <div className="stage-busy">
                    <span className="spinner spinner-lg" aria-hidden="true" />
                    <span>{t('contact.working')}</span>
                  </div>
                ) : null}
              </div>
              <div className="stage-info">
                <div className="stage-info-row">
                  <span className="mono">{t('contact.result', { w: result.width, h: result.height, n: result.count, size: formatBytes(result.blob.size) })}</span>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadBlob(result.blob, result.name)}>
                    <Icon name="download" size={14} />
                    {t('contact.download')}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="collage-placeholder">
              {busy ? (
                <div className="stage-busy is-inline">
                  <span className="spinner spinner-lg" aria-hidden="true" />
                  <span>{t('contact.working')}</span>
                </div>
              ) : (
                <>
                  <Icon name="contactSheet" size={32} />
                  <p>{t('contact.hint')}</p>
                  <div className="collage-strip">
                    {queue.items.slice(0, 12).map((item, index) => (
                      <figure key={item.id} className="collage-strip-item">
                        <img src={item.previewUrl ?? item.url} alt={item.name} draggable={false} />
                        <figcaption className="mono">{String(index + 1).padStart(2, '0')}</figcaption>
                      </figure>
                    ))}
                  </div>
                  {queue.items.length > 12 ? <span className="mono">+{queue.items.length - 12}</span> : null}
                </>
              )}
            </div>
          )}
          {error ? <StageError message={error} /> : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP['contact-sheet']}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} mode="select" />}
    />
  );
}
