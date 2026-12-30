import { useState } from 'react';
import { formatBytes, replaceExtension } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { StageEmpty, StageError, SavingsBadge } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { UPSCALE_MAX_SIDE, upscaleImage, type AiEvent } from '../lib/ai';
import { downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';

interface UpscaleMeta {
  ms?: number;
  srcWidth?: number;
  srcHeight?: number;
}

export default function AiUpscalePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [event, setEvent] = useState<AiEvent | null>(null);

  const queue = useImageQueue({ initialFiles });
  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    setEvent(null);
    const result = await upscaleImage(item.file, item.name, (e) => setEvent(e));
    return {
      files: [{ name: replaceExtension(item.name, '2x.png'), blob: result.blob, width: result.width, height: result.height }],
      inputSize: item.size,
      meta: { ms: result.ms, srcWidth: result.srcWidth, srcHeight: result.srcHeight } satisfies UpscaleMeta,
    };
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as UpscaleMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('upscale.model')}>
        <ul className="plain-list mono">
          <li>Swin2SR-lightweight-x2 · 2× · q8</li>
          <li>PNG · {t('upscale.outputNote')}</li>
        </ul>
        <Note>{t('upscale.limit', { n: UPSCALE_MAX_SIDE })}</Note>
        <Note>{t('upscale.note')}</Note>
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
              <CompareSlider beforeUrl={current.previewUrl ?? current.url} afterUrl={current.outputUrls[0]} />
            ) : (
              <div className="stage-single ai-preview">
                <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
              </div>
            )}
            {current.status === 'processing' ? (
              <div className="stage-busy">
                <span className="spinner spinner-lg" aria-hidden="true" />
                <span>
                  {event?.stage === 'inference'
                    ? t('upscale.inferencing')
                    : t('upscale.loadingModel', { p: Math.round((event?.progress ?? 0) * 100) })}
                </span>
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
              <div className="stage-info-row">
                <span className="mono">{t('common.result')}</span>
                <span className="mono stage-file">
                  {outFile.name} · {formatBytes(outFile.blob.size)}
                </span>
                <SavingsBadge from={current.output.inputSize} to={outFile.blob.size} />
              </div>
              <div className="stage-info-row">
                <span className="mono">
                  {t('upscale.result', {
                    sw: meta.srcWidth ?? current.width ?? '—',
                    sh: meta.srcHeight ?? current.height ?? '—',
                    w: outFile.width ?? '—',
                    h: outFile.height ?? '—',
                    ms: meta.ms ?? 0,
                  })}
                </span>
                <span className="tag tag-ghost mono">Swin2SR ×2</span>
              </div>
              <Note>{t('upscale.note2')}</Note>
              <div className="row-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadBlob(outFile.blob, outFile.name)}>
                  <Icon name="download" size={14} />
                  {t('upscale.download')}
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP['ai-upscale']}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-upscale" />}
    />
  );
}
