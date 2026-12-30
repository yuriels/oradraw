import { useEffect, useRef, useState } from 'react';
import { formatBytes, replaceExtension } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { ColorField, Field, Note, Segmented } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { StageEmpty, StageError, SavingsBadge } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { CUTOUT_MAX_SIDE, removeBackground, type AiEvent, type CutoutModel } from '../lib/ai';
import { downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type BgMode = 'transparent' | 'color';

interface CutoutMeta {
  ms?: number;
  scaled?: boolean;
  model?: string;
}

export default function AiCutoutPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [bgMode, setBgMode] = usePersistedState<BgMode>('ai-cutout.bgMode', 'transparent');
  const [bgColor, setBgColor] = usePersistedState('ai-cutout.bgColor', '#ffffff');
  const [model, setModel] = usePersistedState<CutoutModel>('ai-cutout.model', 'general', (raw) =>
    raw === 'portrait' ? 'portrait' : 'general',
  );
  const [event, setEvent] = useState<AiEvent | null>(null);

  const queue = useImageQueue({ initialFiles });
  const optionsRef = useRef({ bgMode, bgColor, model });
  optionsRef.current = { bgMode, bgColor, model };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optionsRef.current;
    setEvent(null);
    const result = await removeBackground(
      item.file,
      item.name,
      (e) => setEvent(e),
      { background: opts.bgMode === 'transparent' ? null : opts.bgColor, model: opts.model },
    );
    return {
      files: [
        { name: replaceExtension(item.name, 'cutout.png'), blob: result.cutout, width: result.width, height: result.height },
        { name: replaceExtension(item.name, 'mask.png'), blob: result.mask, width: result.width, height: result.height },
      ],
      inputSize: item.size,
      meta: {
        ms: result.ms,
        scaled: result.scaled,
        model: opts.model === 'portrait' ? 'MODNet' : 'ORMbg',
      } satisfies CutoutMeta,
    };
  };

  const runner = useToolRunner(queue, processor, { livePreview: false });
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${bgMode}|${bgColor}|${model}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as CutoutMeta;
  const outFile = current?.output?.files[0];
  const maskFile = current?.output?.files[1];

  const params = (
    <>
      <ParamsSection title={t('cutout.bg')}>
        <Segmented<BgMode>
          ariaLabel={t('cutout.bg')}
          value={bgMode}
          onChange={setBgMode}
          options={[
            { value: 'transparent', label: t('cutout.bgTransparent') },
            { value: 'color', label: t('cutout.bgColor') },
          ]}
        />
        <Field label={t('cutout.color')}>
          <ColorField value={bgColor} onChange={setBgColor} disabled={bgMode !== 'color'} />
        </Field>
        <Note>{t('cutout.privacy')}</Note>
      </ParamsSection>
      <ParamsSection title={t('cutout.model')}>
        <Segmented<CutoutModel>
          ariaLabel={t('cutout.model')}
          value={model}
          onChange={setModel}
          options={[
            { value: 'general', label: t('cutout.modelGeneral') },
            { value: 'portrait', label: t('cutout.modelPortrait') },
          ]}
        />
        <Note>{t(model === 'portrait' ? 'cutout.notePortrait' : 'cutout.noteGeneral')}</Note>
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
                    ? t('cutout.inferencing')
                    : t('cutout.loadingModel', { p: Math.round((event?.progress ?? 0) * 100) })}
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
                <span className="mono">{t('cutout.result', { w: outFile.width ?? '—', h: outFile.height ?? '—', ms: meta.ms ?? 0 })}</span>
                <span className="tag tag-ghost mono">{meta.model ?? 'ORMbg'}</span>
                {maskFile ? <span className="tag tag-ghost mono">{maskFile.name}</span> : null}
              </div>
              {meta.scaled ? <Note tone="warn">{t('cutout.scaled', { n: CUTOUT_MAX_SIDE })}</Note> : null}
              <Note>{t('cutout.maskNote')}</Note>
              <div className="row-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadBlob(outFile.blob, outFile.name)}>
                  <Icon name="download" size={14} />
                  {t('cutout.download')}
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
      tool={TOOL_MAP['ai-cutout']}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-cutout" />}
    />
  );
}
