import { useEffect, useRef, useState } from 'react';
import { FORMAT_INFO, decodeToCanvas, formatBytes, matchColorCanvas } from '@oradraw/core';
import type { ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useToast } from '../components/Toast';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { filterImageFiles } from '../lib/handoff';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface MatchMeta {
  format?: ImageFormat;
}

interface RefImage {
  canvas: HTMLCanvasElement;
  name: string;
  url: string;
}

export default function ColorMatchPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [ref, setRef] = useState<RefImage | null>(null);
  const [strength, setStrength] = usePersistedState('color-match.strength', 80);
  const inputRef = useRef<HTMLInputElement>(null);

  const queue = useImageQueue({ initialFiles });
  const refRef = useRef<RefImage | null>(ref);
  refRef.current = ref;
  const strengthRef = useRef(strength);
  strengthRef.current = strength;

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const reference = refRef.current;
    if (!reference) throw new Error(t('match.needRef'));
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = matchColorCanvas(canvas, reference.canvas, strengthRef.current / 100);
    return encodeOutput(result, item, 'original', 92, '_matched');
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const refKey = ref ? `${ref.name}|${ref.url}` : 'none';
  const paramsKey = `${refKey}|${strength}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  useEffect(() => {
    return () => {
      if (refRef.current) URL.revokeObjectURL(refRef.current.url);
    };
  }, []);

  const loadRef = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const canvas = await decodeToCanvas(file, file.name);
      const url = URL.createObjectURL(file);
      setRef((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { canvas, name: file.name, url };
      });
    } catch (error) {
      toast.push(error instanceof Error ? error.message : t('common.error'), 'error');
    }
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as MatchMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('match.ref')}>
        <div
          className={`ref-box ${ref ? 'has-ref' : ''}`}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = filterImageFiles(event.dataTransfer.files)[0];
            void loadRef(file);
          }}
        >
          {ref ? (
            <>
              <img className="ref-thumb" src={ref.url} alt={ref.name} draggable={false} />
              <div className="ref-meta">
                <span className="mono ref-name" title={ref.name}>
                  {ref.name}
                </span>
                <div className="row-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => inputRef.current?.click()}>
                    {t('match.change')}
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setRef(null)}>
                    {t('match.remove')}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <button type="button" className="ref-empty" onClick={() => inputRef.current?.click()}>
              {t('match.dropHint')}
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/*,.heic,.heif,.avif,.svg"
            hidden
            onChange={(event) => {
              void loadRef(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        <SliderRow label={t('match.strength')} value={strength} min={0} max={100} onChange={setStrength} display={`${strength}%`} />
        <Note>{t('match.note')}</Note>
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
              {ref ? ` · ${t('match.refReady', { name: ref.name })}` : ''}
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
                    {t('match.strength')} {strength}%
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
      tool={TOOL_MAP['color-match']}
      params={params}
      stage={stage}
      queue={
        <FileQueue
          queue={queue}
          runner={runner}
          zipName="oradraw-matched"
          canRun={Boolean(ref)}
          disabledReason={t('match.needRef')}
        />
      }
    />
  );
}
