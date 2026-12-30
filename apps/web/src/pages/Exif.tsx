import { useEffect, useRef, useState } from 'react';
import { detectFormat, exifRows, formatBytes, readExif, stripMetadata } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue } from '../lib/useImageQueue';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';

interface StripOutcome {
  url: string;
  blob: Blob;
  name: string;
  before: number;
  after: number;
}

export default function ExifPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const queue = useImageQueue({ initialFiles });
  useEnsurePreview(queue);
  const current = queue.current;

  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<{ key: string; label: string; value: string }[]>([]);
  const [stripping, setStripping] = useState(false);
  const [stripError, setStripError] = useState<string | null>(null);
  const [stripped, setStripped] = useState<StripOutcome | null>(null);
  const strippedRef = useRef(stripped);
  strippedRef.current = stripped;

  useEffect(
    () => () => {
      if (strippedRef.current) URL.revokeObjectURL(strippedRef.current.url);
    },
    [],
  );

  const currentId = current?.id;
  const currentFile = current?.file;
  useEffect(() => {
    let alive = true;
    setRows([]);
    setStripError(null);
    setStripped((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    if (!currentFile) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void readExif(currentFile).then((data) => {
      if (!alive) return;
      setRows(data ? exifRows(data) : []);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [currentId, currentFile]);

  const strip = async () => {
    if (!current || stripping) return;
    setStripping(true);
    setStripError(null);
    try {
      const out = await stripMetadata(current.file, current.name);
      const next: StripOutcome = {
        url: URL.createObjectURL(out.blob),
        blob: out.blob,
        name: out.name,
        before: current.size,
        after: out.blob.size,
      };
      setStripped((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return next;
      });
    } catch (err) {
      setStripError(err instanceof Error ? err.message : String(err));
    } finally {
      setStripping(false);
    }
  };

  const params = (
    <>
      <ParamsSection title={t('exif.strip')}>
        <button type="button" className="btn btn-primary btn-block" disabled={!current || stripping} onClick={() => void strip()}>
          {stripping ? <span className="spinner" aria-hidden="true" /> : <Icon name="trash" size={16} />}
          {stripping ? t('exif.stripping') : t('exif.strip')}
        </button>
        <Note>{t('exif.stripNote')}</Note>
        {stripError ? <Note tone="warn">{stripError}</Note> : null}
        {stripped ? (
          <>
            <Note tone="ok">{t('exif.stripped')}</Note>
            <div className="stage-info">
              <div className="stage-info-row">
                <span className="mono stage-file">{stripped.name}</span>
                <span className="mono">{t('exif.saved', { from: formatBytes(stripped.before), to: formatBytes(stripped.after) })}</span>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadBlob(stripped.blob, stripped.name)}>
                  <Icon name="download" size={14} />
                  {t('exif.download')}
                </button>
              </div>
            </div>
          </>
        ) : null}
      </ParamsSection>
      <ParamsSection title={t('exif.about')}>
        <Note>{t('exif.note')}</Note>
      </ParamsSection>
    </>
  );

  const format = current ? detectFormat({ type: current.file.type, name: current.name }) : 'unknown';

  const stage = (
    <div className="stage">
      {!current ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          <div className="stage-frame">
            <div className="stage-single exif-preview">
              <img src={stripped?.url ?? current.previewUrl ?? current.url} alt={current.name} draggable={false} />
            </div>
          </div>
          <div className="stage-info exif-info">
            <div className="exif-section">
              <h3 className="mono">{t('exif.basic')}</h3>
              <table className="exif-table">
                <tbody>
                  <tr>
                    <th>{t('exif.fieldFileName')}</th>
                    <td>{current.name}</td>
                  </tr>
                  <tr>
                    <th>{t('exif.fieldType')}</th>
                    <td className="mono">{format.toUpperCase()}</td>
                  </tr>
                  <tr>
                    <th>{t('exif.fieldSize')}</th>
                    <td className="mono">
                      {formatBytes(current.size)}
                      {stripped ? ` → ${formatBytes(stripped.after)}` : ''}
                    </td>
                  </tr>
                  <tr>
                    <th>{t('exif.fieldDims')}</th>
                    <td className="mono">{current.width && current.height ? `${current.width} × ${current.height}` : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="exif-section">
              <h3 className="mono">{loading ? t('exif.reading') : t('exif.meta', { n: rows.length })}</h3>
              {loading ? (
                <div className="exif-loading">
                  <span className="spinner" aria-hidden="true" />
                </div>
              ) : rows.length === 0 ? (
                <Note>{t('exif.none')}</Note>
              ) : (
                <table className="exif-table">
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.key}>
                        <th title={row.key}>{row.label}</th>
                        <td>{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.exif}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} mode="select" />}
    />
  );
}
