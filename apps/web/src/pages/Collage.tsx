import { useEffect, useRef, useState } from 'react';
import { COLLAGE_ASPECTS, baseNameOf, composeCollage, composeLongImage, computeLongImageLayout, decodeToCanvas, formatBytes } from '@oradraw/core';
import type { CollageAspect, CollageOptions, LongImageOptions } from '@oradraw/core';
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

type CollageMode = 'grid' | 'long';
type FitMode = 'cover' | 'contain';

interface CollageResult {
  url: string;
  blob: Blob;
  name: string;
  width: number;
  height: number;
  count: number;
  scaled: boolean;
}

const COL_CHOICES = [1, 2, 3, 4, 5, 6];

export default function CollagePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<CollageMode>('collage.mode', 'grid');
  const [cols, setCols] = usePersistedState('collage.cols', 2);
  const [aspect, setAspect] = usePersistedState<CollageAspect>('collage.aspect', '1:1');
  const [fit, setFit] = usePersistedState<FitMode>('collage.fit', 'cover');
  const [width, setWidth] = usePersistedState('collage.width', '1200');
  const [gap, setGap] = usePersistedState('collage.gap', 8);
  const [padding, setPadding] = usePersistedState('collage.padding', 16);
  const [radius, setRadius] = usePersistedState('collage.radius', 0);
  const [bg, setBg] = usePersistedState('collage.bg', '#ffffff');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CollageResult | null>(null);

  const queue = useImageQueue({ initialFiles });
  useEnsurePreview(queue);
  const resultRef = useRef(result);
  resultRef.current = result;
  useEffect(() => () => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
  }, []);

  // 参数变化后清除旧结果
  const paramsKey = [mode, cols, aspect, fit, width, gap, padding, radius, bg].join('|');
  const firstKey = useRef(paramsKey);
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setError(null);
  }, [paramsKey]);

  const parsedWidth = Math.max(64, Math.min(4096, Math.round(Number(width) || 1200)));

  const generate = async () => {
    if (busy) return;
    const items = queue.items;
    if (items.length === 0) {
      setError(t('collage.needOne'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const sources: HTMLCanvasElement[] = [];
      for (const item of items) {
        sources.push(await decodeToCanvas(item.file, item.name));
        // 每解码一张让出主线程，更新按钮态
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      let canvas: HTMLCanvasElement;
      let scaled = false;
      if (mode === 'grid') {
        const options: CollageOptions = { cols, width: parsedWidth, gap, padding, background: bg, aspect, fit, radius };
        canvas = composeCollage(sources, options);
      } else {
        const options: LongImageOptions = { width: parsedWidth, gap, padding, background: bg };
        const layout = computeLongImageLayout(
          sources.map((s) => ({ width: s.width, height: s.height })),
          options,
        );
        scaled = layout.scale < 1;
        canvas = composeLongImage(sources, options);
      }
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('导出失败'))), 'image/png');
      });
      const base = baseNameOf(items[0].name).replace(/\.[^.]+$/, '') || 'image';
      const next: CollageResult = {
        url: URL.createObjectURL(blob),
        blob,
        name: `${base}-${mode === 'grid' ? 'collage' : 'long'}.png`,
        width: canvas.width,
        height: canvas.height,
        count: sources.length,
        scaled,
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
      <ParamsSection title={t('collage.mode')}>
        <Segmented<CollageMode>
          ariaLabel={t('collage.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'grid', label: t('collage.modeGrid') },
            { value: 'long', label: t('collage.modeLong') },
          ]}
        />
        <Field label={t('collage.width')} hint={mode === 'long' ? t('collage.longWidthHint') : undefined} htmlFor="collage-width">
          <input
            id="collage-width"
            className="input"
            type="number"
            inputMode="numeric"
            min={64}
            max={4096}
            value={width}
            onChange={(event) => setWidth(event.target.value)}
          />
        </Field>
        {mode === 'grid' ? (
          <Field label={t('collage.cols')}>
            <div className="chip-row">
              {COL_CHOICES.map((n) => (
                <button key={n} type="button" className={`chip ${cols === n ? 'is-active' : ''}`} aria-pressed={cols === n} onClick={() => setCols(n)}>
                  {n}
                </button>
              ))}
            </div>
          </Field>
        ) : null}
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={queue.items.length === 0 || busy}
          onClick={() => void generate()}
        >
          {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="spark" size={16} />}
          {busy ? t('collage.working') : t(mode === 'grid' ? 'collage.generate' : 'collage.generateLong', { n: queue.items.length })}
        </button>
      </ParamsSection>

      {mode === 'grid' ? (
        <ParamsSection title={t('collage.layout')}>
          <Field label={t('collage.aspect')}>
            <Segmented<CollageAspect>
              ariaLabel={t('collage.aspect')}
              value={aspect}
              onChange={setAspect}
              wrap
              options={COLLAGE_ASPECTS.map((value) => ({ value, label: value }))}
            />
          </Field>
          <Field label={t('collage.fit')}>
            <Segmented<FitMode>
              ariaLabel={t('collage.fit')}
              value={fit}
              onChange={setFit}
              options={[
                { value: 'cover', label: t('collage.fitCover') },
                { value: 'contain', label: t('collage.fitContain') },
              ]}
            />
          </Field>
          <SliderRow label={t('collage.radius')} value={radius} min={0} max={120} onChange={setRadius} display={`${radius} px`} />
        </ParamsSection>
      ) : null}

      <ParamsSection title={t('collage.spacing')}>
        <SliderRow label={t('collage.gap')} value={gap} min={0} max={80} onChange={setGap} display={`${gap} px`} />
        <SliderRow label={t('collage.padding')} value={padding} min={0} max={120} onChange={setPadding} display={`${padding} px`} />
        <Field label={t('collage.bg')}>
          <ColorField value={bg} onChange={setBg} />
        </Field>
        <Note>{mode === 'grid' ? t('collage.gridNote') : t('collage.longNote')}</Note>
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
                <div className={`stage-single collage-preview ${mode === 'long' ? 'is-long' : ''}`}>
                  <img src={result.url} alt={result.name} draggable={false} />
                </div>
                {busy ? (
                  <div className="stage-busy">
                    <span className="spinner spinner-lg" aria-hidden="true" />
                    <span>{t('collage.working')}</span>
                  </div>
                ) : null}
              </div>
              <div className="stage-info">
                <div className="stage-info-row">
                  <span className="mono">{t('collage.result', { w: result.width, h: result.height, n: result.count, size: formatBytes(result.blob.size) })}</span>
                </div>
                {result.scaled ? <Note tone="warn">{t('collage.scaled')}</Note> : null}
                <div className="row-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadBlob(result.blob, result.name)}>
                    <Icon name="download" size={14} />
                    {t('collage.download')}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="collage-placeholder">
              {busy ? (
                <div className="stage-busy is-inline">
                  <span className="spinner spinner-lg" aria-hidden="true" />
                  <span>{t('collage.working')}</span>
                </div>
              ) : (
                <>
                  <Icon name={mode === 'grid' ? 'collage' : 'longImage'} size={32} />
                  <p>{t('collage.hint')}</p>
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
      tool={TOOL_MAP.collage}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} mode="select" />}
    />
  );
}
