import { useEffect, useRef, useState } from 'react';
import { formatBytes, imagesToPdf, pdfOutputName, zipOutputs } from '@oradraw/core';
import type { PdfPageSize } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue } from '../lib/useImageQueue';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { pdfToImages, type PdfImageFormat } from '../lib/pdf';
import { webRuntime } from '../lib/runtime';
import { downloadBlob } from '../lib/download';
import { usePersistedState } from '../lib/memory';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';

type PdfMode = 'images' | 'pdf';

interface PdfDocResult {
  url: string;
  blob: Blob;
  name: string;
  pages: number;
  count: number;
}

interface PdfImagesResult {
  files: { name: string; blob: Blob; url: string; width?: number; height?: number }[];
  pageCount: number;
}

function modeSection(mode: PdfMode, onMode: (mode: PdfMode) => void, t: (key: 'pdf.mode' | 'pdf.modeImages' | 'pdf.modePdf') => string) {
  return (
    <ParamsSection title={t('pdf.mode')}>
      <Segmented<PdfMode>
        ariaLabel={t('pdf.mode')}
        value={mode}
        onChange={onMode}
        options={[
          { value: 'images', label: t('pdf.modeImages') },
          { value: 'pdf', label: t('pdf.modePdf') },
        ]}
      />
    </ParamsSection>
  );
}

function PdfToImagesPanel({ mode, onMode }: { mode: PdfMode; onMode: (mode: PdfMode) => void }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [scale, setScale] = usePersistedState<number>('pdf.scale', 2);
  const [format, setFormat] = usePersistedState<PdfImageFormat>('pdf.format', 'png');
  const [quality, setQuality] = usePersistedState<number>('pdf.quality', 85);
  const [pages, setPages] = usePersistedState<string>('pdf.pages', '');
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfImagesResult | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;
  useEffect(
    () => () => {
      resultRef.current?.files.forEach((item) => URL.revokeObjectURL(item.url));
    },
    [],
  );

  const pick = (next: File | null) => {
    setFile(next);
    setError(null);
    setResult((prev) => {
      prev?.files.forEach((item) => URL.revokeObjectURL(item.url));
      return null;
    });
  };

  const run = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const output = await pdfToImages(file, file.name, { scale, format, quality, pages }, webRuntime);
      const next: PdfImagesResult = {
        files: output.files.map((item) => ({ name: item.name, blob: item.blob, url: URL.createObjectURL(item.blob), width: item.width, height: item.height })),
        pageCount: Number(output.meta?.pageCount ?? output.files.length),
      };
      setResult((prev) => {
        prev?.files.forEach((item) => URL.revokeObjectURL(item.url));
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const downloadAll = async () => {
    if (!result || result.files.length === 0 || zipping) return;
    if (result.files.length === 1) {
      downloadBlob(result.files[0].blob, result.files[0].name);
      return;
    }
    setZipping(true);
    try {
      const zip = await zipOutputs(result.files.map((item) => ({ name: item.name, blob: item.blob })), 'oradraw-pdf-pages');
      downloadBlob(zip.blob, zip.name);
    } finally {
      setZipping(false);
    }
  };

  const params = (
    <>
      <ParamsSection title={t('pdf.pickPdf')}>
        <button type="button" className="btn btn-outline btn-block" onClick={() => inputRef.current?.click()}>
          <Icon name="file" size={16} />
          {file ? t('pdf.changePdf') : t('pdf.choosePdf')}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(event) => {
            pick(event.target.files?.[0] ?? null);
            event.target.value = '';
          }}
        />
        {file ? (
          <p className="field-hint mono">
            {file.name} · {formatBytes(file.size)}
          </p>
        ) : null}
        <Field label={t('pdf.pages')} hint={t('pdf.pagesHint')} htmlFor="pdf-pages">
          <input
            id="pdf-pages"
            className="input mono"
            placeholder={t('pdf.pagesPlaceholder')}
            value={pages}
            onChange={(event) => setPages(event.target.value)}
          />
        </Field>
      </ParamsSection>
      <ParamsSection title={t('pdf.render')}>
        <Field label={t('pdf.scale')} hint={t('pdf.scaleHint')}>
          <Segmented<string>
            ariaLabel={t('pdf.scale')}
            value={String(scale)}
            onChange={(value) => setScale(Number(value))}
            options={[
              { value: '1', label: '1× (72dpi)' },
              { value: '1.5', label: '1.5× (108dpi)' },
              { value: '2', label: '2× (144dpi)' },
              { value: '3', label: '3× (216dpi)' },
            ]}
          />
        </Field>
        <Field label={t('pdf.format')}>
          <Segmented<PdfImageFormat>
            ariaLabel={t('pdf.format')}
            value={format}
            onChange={setFormat}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpeg', label: 'JPEG' },
              { value: 'webp', label: 'WebP' },
            ]}
          />
        </Field>
        <SliderRow label={t('pdf.quality')} value={quality} min={30} max={100} onChange={setQuality} display={`q ${quality}`} disabled={format === 'png'} />
        <button type="button" className="btn btn-primary btn-block" disabled={!file || busy} onClick={() => void run()}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="convert" size={16} />}
          {busy ? t('common.processing') : t('pdf.runToImages')}
        </button>
        {error ? <Note tone="warn">{error}</Note> : null}
        <Note>{t('pdf.toImagesNote')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {!result ? (
        <div className="collage-placeholder">
          {busy ? (
            <div className="stage-busy is-inline">
              <span className="spinner spinner-lg" aria-hidden="true" />
              <span>{t('common.processing')}</span>
            </div>
          ) : (
            <>
              <Icon name="pdf" size={32} />
              <p>{t('pdf.toImagesEmpty')}</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="grid-results-head">
            <span className="mono">{t('pdf.resultPages', { n: result.files.length, total: result.pageCount })}</span>
            <span className="mono">{formatBytes(result.files.reduce((sum, item) => sum + item.blob.size, 0))}</span>
          </div>
          <div className="pdf-pages">
            {result.files.map((item) => (
              <figure className="pdf-page" key={item.name}>
                <img src={item.url} alt={item.name} draggable={false} />
                <figcaption>
                  <span className="mono">{item.name}</span>
                  <span className="mono">
                    {item.width ?? '—'}×{item.height ?? '—'} · {formatBytes(item.blob.size)}
                  </span>
                  <button type="button" className="icon-btn" aria-label={t('common.download')} title={t('common.download')} onClick={() => downloadBlob(item.blob, item.name)}>
                    <Icon name="download" size={14} />
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const queuePanel = (
    <div className="queue">
      <div className="queue-head">
        <div className="queue-title">
          <span className="mono">{t('pdf.outputPanel')}</span>
          <span className="queue-count">{result?.files.length ?? 0}</span>
        </div>
      </div>
      {result ? (
        <div className="queue-empty">
          <p className="mono">
            {t('pdf.resultPages', { n: result.files.length, total: result.pageCount })}
          </p>
          <button type="button" className="btn btn-primary btn-block" disabled={zipping} onClick={() => void downloadAll()}>
            <Icon name="zip" size={16} />
            {result.files.length > 1 ? t('common.downloadAll') : t('common.download')}
          </button>
        </div>
      ) : (
        <p className="queue-empty">{t('pdf.outputEmpty')}</p>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.pdf}
      params={
        <>
          {modeSection(mode, onMode, t)}
          {params}
        </>
      }
      stage={stage}
      livePreview={false}
      queue={queuePanel}
    />
  );
}

function ImagesToPdfPanel({
  initialFiles,
  mode,
  onMode,
}: {
  initialFiles?: File[];
  mode: PdfMode;
  onMode: (mode: PdfMode) => void;
}) {
  const { t } = useI18n();
  const [pageSize, setPageSize] = usePersistedState<PdfPageSize>('pdf.pageSize', 'fit');
  const [margin, setMargin] = usePersistedState<number>('pdf.margin', 24);
  const [quality, setQuality] = usePersistedState<number>('pdf.docQuality', 85);
  const [autoOrientation, setAutoOrientation] = usePersistedState<boolean>('pdf.autoOrientation', true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfDocResult | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;
  useEffect(
    () => () => {
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    },
    [],
  );

  const queue = useImageQueue({ initialFiles });
  useEnsurePreview(queue);

  const paramsKey = `${pageSize}|${margin}|${quality}|${autoOrientation}|${queue.items.map((item) => item.id).join(',')}`;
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
    if (busy || queue.items.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await imagesToPdf(
        queue.items.map((item) => ({ blob: item.file, name: item.name })),
        { pageSize, margin, quality, autoOrientation },
        webRuntime,
      );
      const next: PdfDocResult = {
        url: URL.createObjectURL(blob),
        blob,
        name: pdfOutputName(queue.items[0]?.name ?? 'album'),
        pages: queue.items.length,
        count: queue.items.length,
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
      <ParamsSection title={t('pdf.pageSize')}>
        <Segmented<PdfPageSize>
          ariaLabel={t('pdf.pageSize')}
          value={pageSize}
          onChange={setPageSize}
          options={[
            { value: 'fit', label: t('pdf.sizeFit') },
            { value: 'a4', label: 'A4' },
          ]}
        />
        {pageSize === 'a4' ? (
          <>
            <SliderRow label={t('pdf.margin')} value={margin} min={0} max={72} onChange={setMargin} display={`${margin} pt`} />
            <CheckRow checked={autoOrientation} onChange={setAutoOrientation} label={t('pdf.autoOrientation')} />
          </>
        ) : (
          <p className="field-hint">{t('pdf.fitHint')}</p>
        )}
        <SliderRow label={t('pdf.quality')} value={quality} min={30} max={100} onChange={setQuality} display={`q ${quality}`} />
      </ParamsSection>
      <ParamsSection title={t('pdf.generate')}>
        <button type="button" className="btn btn-primary btn-block" disabled={queue.items.length === 0 || busy} onClick={() => void generate()}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="pdf" size={16} />}
          {busy ? t('common.processing') : t('pdf.generateBtn', { n: queue.items.length })}
        </button>
        {error ? <Note tone="warn">{error}</Note> : null}
        <Note>{t('pdf.toPdfNote')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage">
      {queue.items.length === 0 ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : result ? (
        <>
          <div className="stage-frame pdf-preview-frame">
            <iframe className="pdf-frame" src={`${result.url}#toolbar=1&view=FitH`} title={result.name} />
            {busy ? (
              <div className="stage-busy">
                <span className="spinner spinner-lg" aria-hidden="true" />
                <span>{t('common.processing')}</span>
              </div>
            ) : null}
          </div>
          <div className="stage-info">
            <div className="stage-info-row">
              <span className="mono stage-file">
                {result.name} · {result.pages} {t('pdf.pagesUnit')} · {formatBytes(result.blob.size)}
              </span>
            </div>
            <div className="row-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadBlob(result.blob, result.name)}>
                <Icon name="download" size={14} />
                {t('pdf.download')}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="collage-placeholder">
          {busy ? (
            <div className="stage-busy is-inline">
              <span className="spinner spinner-lg" aria-hidden="true" />
              <span>{t('common.processing')}</span>
            </div>
          ) : (
            <>
              <Icon name="pdf" size={32} />
              <p>{t('pdf.toPdfEmpty', { n: queue.items.length })}</p>
              <div className="collage-strip">
                {queue.items.slice(0, 12).map((item, index) => (
                  <figure key={item.id} className="collage-strip-item">
                    <img src={item.previewUrl ?? item.url} alt={item.name} draggable={false} />
                    <figcaption className="mono">{String(index + 1).padStart(2, '0')}</figcaption>
                  </figure>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.pdf}
      params={
        <>
          {modeSection(mode, onMode, t)}
          {params}
        </>
      }
      stage={stage}
      queue={<FileQueue queue={queue} mode="select" />}
    />
  );
}

export default function PdfPage({ initialFiles }: { initialFiles?: File[] }) {
  const [mode, setMode] = usePersistedState<PdfMode>('pdf.mode', 'images');
  return mode === 'images' ? (
    <ImagesToPdfPanel initialFiles={initialFiles} mode={mode} onMode={setMode} />
  ) : (
    <PdfToImagesPanel mode={mode} onMode={setMode} />
  );
}
