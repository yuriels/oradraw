import { useEffect, useRef } from 'react';
import {
  ASCII_CHARSET_IDS,
  FORMAT_INFO,
  computeAsciiGrid,
  decodeToCanvas,
  formatBytes,
  renderAsciiArt,
  resolveAsciiOptions,
} from '@oradraw/core';
import type { AsciiCharsetId, AsciiOptions, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface AsciiMeta {
  format?: ImageFormat;
  cols?: number;
  rows?: number;
}

export default function AsciiPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [cols, setCols] = usePersistedState('ascii.cols', 100);
  const [charset, setCharset] = usePersistedState<AsciiCharsetId>(
    'ascii.charset',
    'classic',
    (raw) => ((ASCII_CHARSET_IDS as string[]).includes(String(raw)) ? (raw as AsciiCharsetId) : 'classic'),
  );
  const [invert, setInvert] = usePersistedState('ascii.invert', false);
  const [color, setColor] = usePersistedState('ascii.color', false);
  const [background, setBackground] = usePersistedState('ascii.background', '#0b0f17');
  const [fontSize, setFontSize] = usePersistedState('ascii.fontSize', 12);

  const queue = useImageQueue({ initialFiles });
  const options: AsciiOptions = resolveAsciiOptions({ cols, charset, invert, color, background, fontSize });
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const opts = optionsRef.current;
    const canvas = await decodeToCanvas(item.file, item.name);
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    const result = renderAsciiArt(canvas, opts);
    const output = await encodeOutput(result, item, 'png', 100, '_ascii');
    const grid = computeAsciiGrid(canvas.width, canvas.height, opts.cols);
    return {
      ...output,
      meta: { ...output.meta, cols: grid.cols, rows: grid.rows } satisfies AsciiMeta & Record<string, unknown>,
    };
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

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as AsciiMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('ascii.style')}>
        <Field label={t('ascii.charset')}>
          <Segmented<AsciiCharsetId>
            ariaLabel={t('ascii.charset')}
            value={charset}
            onChange={setCharset}
            options={ASCII_CHARSET_IDS.map((value) => ({ value, label: t(`ascii.charset.${value}` as I18nKey) }))}
            wrap
          />
        </Field>
        <SliderRow label={t('ascii.cols')} value={cols} min={40} max={180} step={2} onChange={setCols} display={`${cols}`} />
        <SliderRow label={t('ascii.fontSize')} value={fontSize} min={8} max={22} onChange={setFontSize} display={`${fontSize}px`} />
        <CheckRow checked={invert} onChange={setInvert} label={t('ascii.invert')} />
        <CheckRow checked={color} onChange={setColor} label={t('ascii.color')} />
        <Field label={t('ascii.background')}>
          <ColorField value={background} onChange={setBackground} />
        </Field>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setCols(100);
              setCharset('classic');
              setInvert(false);
              setColor(false);
              setBackground('#0b0f17');
              setFontSize(12);
            }}
          >
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('ascii.note')}</Note>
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
                  width: outFile.width,
                  height: outFile.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  <span className="mono tag tag-ghost">
                    {meta.cols ?? cols} × {meta.rows ?? '—'}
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
      tool={TOOL_MAP.ascii}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-ascii" />}
    />
  );
}
