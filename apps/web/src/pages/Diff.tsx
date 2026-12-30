import { useEffect, useRef, useState } from 'react';
import { decodeToCanvas, diffCanvases } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue } from '../lib/useImageQueue';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type ViewMode = 'diff' | 'a' | 'b';

interface DiffSummary {
  url: string;
  blob: Blob;
  width: number;
  height: number;
  diffPixels: number;
  totalPixels: number;
  ratio: number;
  identical: boolean;
}

export default function DiffPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [threshold, setThreshold] = usePersistedState('diff.threshold', 10);
  const [includeAA, setIncludeAA] = usePersistedState('diff.includeAA', false);
  const [alpha, setAlpha] = usePersistedState('diff.alpha', 28);
  const [view, setView] = usePersistedState<ViewMode>('diff.view', 'diff');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiffSummary | null>(null);

  const queue = useImageQueue({ initialFiles });
  useEnsurePreview(queue);
  const resultRef = useRef(result);
  resultRef.current = result;
  useEffect(() => () => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
  }, []);

  const [first, second] = queue.items;
  const idsKey = queue.items.map((item) => item.id).join(',');
  const paramsKey = `${idsKey}|${threshold}|${includeAA}|${alpha}`;
  const firstKey = useRef(paramsKey);
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setError(null);
  }, [paramsKey]);

  const run = async () => {
    if (busy || !first || !second) return;
    setBusy(true);
    setError(null);
    try {
      const a = await decodeToCanvas(first.file, first.name);
      const b = await decodeToCanvas(second.file, second.name);
      const diff = diffCanvases(a, b, { threshold: threshold / 100, includeAA, alpha: alpha / 100 });
      const blob = await new Promise<Blob>((resolve, reject) => {
        diff.diffCanvas.toBlob((value) => (value ? resolve(value) : reject(new Error('导出失败'))), 'image/png');
      });
      const next: DiffSummary = {
        url: URL.createObjectURL(blob),
        blob,
        width: diff.width,
        height: diff.height,
        diffPixels: diff.diffPixels,
        totalPixels: diff.totalPixels,
        ratio: diff.ratio,
        identical: diff.identical,
      };
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return next;
      });
      setView('diff');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const enough = Boolean(first && second);

  const params = (
    <>
      <ParamsSection title={t('diff.settings')}>
        <SliderRow
          label={t('diff.threshold')}
          value={threshold}
          min={0}
          max={100}
          onChange={setThreshold}
          display={`${threshold}%`}
        />
        <p className="field-hint">{t('diff.thresholdHint')}</p>
        <SliderRow label={t('diff.alpha')} value={alpha} min={0} max={100} onChange={setAlpha} display={`${alpha}%`} />
        <CheckRow checked={includeAA} onChange={setIncludeAA} label={t('diff.includeAA')} />
        <Note>{t('diff.note')}</Note>
      </ParamsSection>
      <ParamsSection title={t('diff.runTitle')}>
        <button type="button" className="btn btn-primary btn-block" disabled={!enough || busy} onClick={() => void run()}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="diff" size={16} />}
          {busy ? t('common.processing') : t('diff.run')}
        </button>
        {!enough ? <Note tone="warn">{t('diff.needTwo')}</Note> : null}
        {queue.items.length > 2 ? <Note tone="warn">{t('diff.moreThanTwo')}</Note> : null}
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
                <div className="stage-single">
                  <img
                    src={view === 'diff' ? result.url : view === 'a' ? (first.previewUrl ?? first.url) : (second.previewUrl ?? second.url)}
                    alt={view}
                    draggable={false}
                  />
                </div>
                {busy ? (
                  <div className="stage-busy">
                    <span className="spinner spinner-lg" aria-hidden="true" />
                    <span>{t('common.processing')}</span>
                  </div>
                ) : null}
              </div>
              <div className="stage-info">
                <div className="stage-info-row">
                  <Segmented<ViewMode>
                    ariaLabel={t('diff.view')}
                    value={view}
                    onChange={setView}
                    options={[
                      { value: 'a', label: 'A' },
                      { value: 'diff', label: t('diff.viewDiff') },
                      { value: 'b', label: 'B' },
                    ]}
                  />
                  <span className="mono">
                    {result.width}×{result.height}
                  </span>
                </div>
                <div className="stage-info-row">
                  {result.identical ? (
                    <span className="badge badge-ok">
                      <Icon name="check" size={12} />
                      {t('diff.identical')}
                    </span>
                  ) : (
                    <span className="badge badge-warn">
                      {t('diff.stat', { diff: result.diffPixels.toLocaleString(), total: result.totalPixels.toLocaleString(), p: (result.ratio * 100).toFixed(2) })}
                    </span>
                  )}
                </div>
                <div className="row-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadBlob(result.blob, 'oradraw-diff.png')}>
                    <Icon name="download" size={14} />
                    {t('diff.download')}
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
                  <Icon name="diff" size={32} />
                  <p>{t('diff.hint')}</p>
                  <div className="diff-pair">
                    {first ? (
                      <figure className="diff-pair-item">
                        <img src={first.previewUrl ?? first.url} alt={first.name} draggable={false} />
                        <figcaption className="mono">A · {first.name}</figcaption>
                      </figure>
                    ) : null}
                    {second ? (
                      <figure className="diff-pair-item">
                        <img src={second.previewUrl ?? second.url} alt={second.name} draggable={false} />
                        <figcaption className="mono">B · {second.name}</figcaption>
                      </figure>
                    ) : (
                      <div className="diff-pair-item diff-pair-empty mono">{t('diff.slotB')}</div>
                    )}
                  </div>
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
      tool={TOOL_MAP.diff}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} mode="select" />}
    />
  );
}
