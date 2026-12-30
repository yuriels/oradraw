import { useEffect, useRef } from 'react';
import { buildFaviconSet, decodeToCanvas, formatBytes } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

export default function IcoPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [transparent, setTransparent] = usePersistedState('ico.transparent', true);
  const [bg, setBg] = usePersistedState('ico.bg', '#ffffff');
  const [appleBg, setAppleBg] = usePersistedState('ico.appleBg', '#ffffff');

  const queue = useImageQueue({ initialFiles });
  useEnsurePreview(queue);
  const optionsRef = useRef({ transparent, bg, appleBg });
  optionsRef.current = { transparent, bg, appleBg };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const { transparent: useTransparent, bg: bgColor, appleBg: appleColor } = optionsRef.current;
    const source = await decodeToCanvas(item.file, item.name);
    const set = await buildFaviconSet(source, {
      background: useTransparent ? null : bgColor,
      appleBackground: appleColor,
    });
    return {
      files: set.files,
      inputSize: item.size,
      meta: { icoSizes: set.icoSizes },
    };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${transparent}|${bg}|${appleBg}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const outFiles = current?.output?.files ?? [];
  const outUrls = current?.outputUrls ?? [];
  const totalOut = outFiles.reduce((sum, file) => sum + file.blob.size, 0);

  const params = (
    <>
      <ParamsSection title={t('ico.style')}>
        <CheckRow checked={transparent} onChange={setTransparent} label={t('ico.transparent')} />
        <Field label={t('ico.bg')}>
          <ColorField value={bg} onChange={setBg} disabled={transparent} />
        </Field>
        <Field label={t('ico.appleBg')} hint={t('ico.appleHint')}>
          <ColorField value={appleBg} onChange={setAppleBg} />
        </Field>
        <Note>{t('ico.note')}</Note>
      </ParamsSection>
      <ParamsSection title={t('ico.pack')}>
        <ul className="plain-list mono">
          <li>favicon.ico · 16 / 32 / 48</li>
          <li>favicon-16x16 / 32x32 / 48x48.png</li>
          <li>apple-touch-icon.png · 180</li>
          <li>android-chrome-192x192 / 512x512.png</li>
          <li>site.webmanifest</li>
          <li>favicon-snippet.html</li>
        </ul>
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
            <div className="stage-single ico-source">
              <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
            </div>
            {current.status === 'processing' ? (
              <div className="stage-busy">
                <span className="spinner spinner-lg" aria-hidden="true" />
                <span>{t('common.processing')}</span>
              </div>
            ) : null}
          </div>
          {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}
          {current.status === 'done' && current.output ? (
            <div className="stage-info">
              <div className="stage-info-row">
                <span className="mono">{t('ico.result', { n: outFiles.length, size: formatBytes(totalOut) })}</span>
              </div>
              <div className="icon-grid">
                {outFiles.map((file, index) =>
                  /\.(png|ico)$/i.test(file.name) ? (
                    <figure className="icon-card" key={file.name}>
                      <span className="icon-card-img">
                        <img src={outUrls[index]} alt={file.name} draggable={false} />
                      </span>
                      <figcaption>
                        <span className="mono">{file.name}</span>
                        <span className="mono icon-card-meta">
                          {file.width ?? '—'}×{file.height ?? '—'} · {formatBytes(file.blob.size)}
                        </span>
                      </figcaption>
                    </figure>
                  ) : (
                    <figure className="icon-card icon-card-file" key={file.name}>
                      <span className="icon-card-ext mono">{file.name.split('.').pop()?.toUpperCase()}</span>
                      <figcaption>
                        <span className="mono">{file.name}</span>
                        <span className="mono icon-card-meta">{formatBytes(file.blob.size)}</span>
                      </figcaption>
                    </figure>
                  ),
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.ico}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-favicon" />}
    />
  );
}
