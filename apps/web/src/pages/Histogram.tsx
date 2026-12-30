import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeCanvas, baseNameOf, decodeToCanvas, histogramPolyline } from '@oradraw/core';
import type { HistogramData } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, Segmented } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { DropZone } from '../components/DropZone';
import { StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type Channel = 'rgb' | 'luma';

const BINS = 64;

function rgbHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function lumaAreaPoints(values: number[]): string {
  const line = histogramPolyline(values);
  return line ? `0,100 ${line} 100,100` : '';
}

export default function HistogramPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [channel, setChannel] = usePersistedState<Channel>('histogram.channel', 'rgb');
  const [data, setData] = useState<Record<string, HistogramData>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const queue = useImageQueue({ initialFiles });
  const tokensRef = useRef<Record<string, number>>({});
  const current = queue.current;

  const analyze = useCallback(async (item: QueueItem): Promise<void> => {
    const token = (tokensRef.current[item.id] ?? 0) + 1;
    tokensRef.current[item.id] = token;
    setBusyId(item.id);
    try {
      const canvas = await decodeToCanvas(item.file, item.name);
      const result = analyzeCanvas(canvas, BINS);
      if (tokensRef.current[item.id] !== token) return;
      setData((prev) => ({ ...prev, [item.id]: result }));
      setErrors((prev) => {
        if (!(item.id in prev)) return prev;
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    } catch (err) {
      if (tokensRef.current[item.id] !== token) return;
      const message = err instanceof Error ? err.message : String(err);
      setErrors((prev) => ({ ...prev, [item.id]: message }));
    } finally {
      setBusyId((prev) => (prev === item.id ? null : prev));
    }
  }, []);

  const currentId = current?.id;
  const currentFile = current?.file;
  useEffect(() => {
    if (!current || !currentFile) return;
    void analyze(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, currentFile, analyze]);

  const info = current ? data[current.id] : undefined;
  const error = current ? errors[current.id] : undefined;
  const loading = Boolean(current) && !info && !error;

  const exportJson = () => {
    if (!current || !info) return;
    const report = {
      file: current.name,
      width: info.width,
      height: info.height,
      totalPixels: info.totalPixels,
      visiblePixels: info.visiblePixels,
      transparentRatio: Math.round(info.transparentRatio * 10000) / 10000,
      semiRatio: Math.round(info.semiRatio * 10000) / 10000,
      average: {
        r: Math.round(info.avgR),
        g: Math.round(info.avgG),
        b: Math.round(info.avgB),
        luma: Math.round(info.avgLuma),
        hex: rgbHex(info.avgR, info.avgG, info.avgB),
      },
      lumaRange: [Math.round(info.minLuma), Math.round(info.maxLuma)],
      bins: info.bins,
      histogram: info.histogram,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${baseNameOf(current.name)}_histogram.json`);
    toast.push(t('histo.exported'), 'ok');
  };

  const params = (
    <ParamsSection title={t('histo.channel')}>
      <Field label={t('histo.channel')}>
        <Segmented<Channel>
          ariaLabel={t('histo.channel')}
          value={channel}
          onChange={setChannel}
          options={[
            { value: 'rgb', label: t('histo.rgb') },
            { value: 'luma', label: t('histo.luma') },
          ]}
        />
      </Field>
      <button type="button" className="btn btn-primary" disabled={!info} onClick={exportJson}>
        <Icon name="download" size={15} />
        {t('histo.exportJson')}
      </button>
      <Note>{t('histo.note')}</Note>
    </ParamsSection>
  );

  const avgHex = info ? rgbHex(info.avgR, info.avgG, info.avgB) : '#000000';

  const stage = (
    <div className="stage palette-stage histo-stage">
      {!current ? (
        <div className="stage-empty">
          <DropZone onFiles={queue.addFiles} />
        </div>
      ) : (
        <>
          <div className="palette-source">
            <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
            <div className="palette-source-meta">
              <span className="mono">
                {current.name}
                {current.width && current.height ? ` · ${current.width}×${current.height}` : ''}
              </span>
            </div>
          </div>

          {error ? <StageError message={error} /> : null}

          {info ? (
            <>
              <div className="histo-chart-card">
                <div className="histo-chart-head">
                  <span className="mono">{t('histo.chart', { n: info.bins })}</span>
                  <span className="histo-legend mono">
                    {channel === 'rgb' ? (
                      <>
                        <i style={{ background: '#c23a2b' }} />R
                        <i style={{ background: '#1f9d55' }} />G
                        <i style={{ background: '#2c6fd1' }} />B
                      </>
                    ) : (
                      <>
                        <i style={{ background: 'var(--text)' }} />
                        {t('histo.luma')}
                      </>
                    )}
                  </span>
                </div>
                <div className="histo-chart">
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={t('histo.chart', { n: info.bins })}>
                    {[25, 50, 75].map((v) => (
                      <line key={v} x1="0" y1={v} x2="100" y2={v} className="histo-grid" vectorEffect="non-scaling-stroke" />
                    ))}
                    {channel === 'rgb' ? (
                      <>
                        <polyline points={histogramPolyline(info.histogram.r)} className="histo-line is-r" vectorEffect="non-scaling-stroke" />
                        <polyline points={histogramPolyline(info.histogram.g)} className="histo-line is-g" vectorEffect="non-scaling-stroke" />
                        <polyline points={histogramPolyline(info.histogram.b)} className="histo-line is-b" vectorEffect="non-scaling-stroke" />
                      </>
                    ) : (
                      <>
                        <polygon points={lumaAreaPoints(info.histogram.luma)} className="histo-area" />
                        <polyline points={histogramPolyline(info.histogram.luma)} className="histo-line is-luma" vectorEffect="non-scaling-stroke" />
                      </>
                    )}
                  </svg>
                  <div className="histo-axis mono" aria-hidden="true">
                    <span>0</span>
                    <span>64</span>
                    <span>128</span>
                    <span>192</span>
                    <span>255</span>
                  </div>
                </div>
              </div>

              <div className="histo-stats">
                <div className="histo-stat">
                  <span className="mono histo-stat-label">{t('histo.size')}</span>
                  <span className="mono histo-stat-value">
                    {info.width}×{info.height}
                  </span>
                </div>
                <div className="histo-stat">
                  <span className="mono histo-stat-label">{t('histo.avgColor')}</span>
                  <span className="mono histo-stat-value histo-color-value">
                    <i style={{ background: avgHex }} aria-hidden="true" />
                    {avgHex.toUpperCase()}
                  </span>
                </div>
                <div className="histo-stat">
                  <span className="mono histo-stat-label">{t('histo.avgRgb')}</span>
                  <span className="mono histo-stat-value">
                    {Math.round(info.avgR)} · {Math.round(info.avgG)} · {Math.round(info.avgB)}
                  </span>
                </div>
                <div className="histo-stat">
                  <span className="mono histo-stat-label">{t('histo.avgLuma')}</span>
                  <span className="mono histo-stat-value">{Math.round(info.avgLuma)}</span>
                </div>
                <div className="histo-stat">
                  <span className="mono histo-stat-label">{t('histo.lumaRange')}</span>
                  <span className="mono histo-stat-value">
                    {Math.round(info.minLuma)} – {Math.round(info.maxLuma)}
                  </span>
                </div>
                <div className="histo-stat">
                  <span className="mono histo-stat-label">{t('histo.transparency')}</span>
                  <span className="mono histo-stat-value">{t('histo.transparentPct', { p: Math.round(info.transparentRatio * 100) })}</span>
                </div>
              </div>
            </>
          ) : loading || busyId === current.id ? (
            <div className="stage-loading">
              <span className="spinner" aria-hidden="true" />
              <span className="mono">{t('histo.waiting')}</span>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return <ToolPage tool={TOOL_MAP.histogram} params={params} stage={stage} queue={<FileQueue queue={queue} mode="select" />} livePreview={false} />;
}
