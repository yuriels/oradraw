import { useEffect, useRef } from 'react';
import {
  DEFAULT_TEXT_CARD,
  FORMAT_INFO,
  TEXT_CARD_ASPECTS,
  WATERMARK_FRAME_PRESET_IDS,
  baseNameOf,
  buildExifCaption,
  decodeToCanvas,
  formatBytes,
  readExif,
  renderTextCard,
  resolveTextCardOptions,
  resolveWatermarkFrameOptions,
  resolveWatermarkFramePreset,
  watermarkFrameCanvas,
} from '@oradraw/core';
import type {
  ImageFormat,
  ProcessOutput,
  TextCardAlign,
  TextCardAspect,
  TextCardBackground,
  TextCardOptions,
  WatermarkFrameAlign,
  WatermarkFrameLayout,
  WatermarkFrameOptions,
  WatermarkFramePresetId,
} from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { encodeOutput, sourceFormatLabel } from '../lib/output';
import { usePersistedState } from '../lib/memory';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';

type FrameStudioMode = 'frame' | 'card';

interface WatermarkFrameMeta {
  format?: ImageFormat;
  mode?: FrameStudioMode;
  layout?: WatermarkFrameLayout;
  preset?: WatermarkFramePresetId | null;
  hasExif?: boolean;
  aspect?: TextCardAspect;
  background?: TextCardBackground;
}

const LAYOUT_OPTIONS: { value: WatermarkFrameLayout; labelKey: I18nKey }[] = [
  { value: 'frame', labelKey: 'wf.layout.frame' },
  { value: 'polaroid', labelKey: 'wf.layout.polaroid' },
  { value: 'bar', labelKey: 'wf.layout.bar' },
  { value: 'overlay', labelKey: 'wf.layout.overlay' },
];

const ALIGN_OPTIONS: { value: WatermarkFrameAlign; labelKey: I18nKey }[] = [
  { value: 'left', labelKey: 'wf.align.left' },
  { value: 'center', labelKey: 'wf.align.center' },
  { value: 'right', labelKey: 'wf.align.right' },
];

const CARD_BG_OPTIONS: { value: TextCardBackground; labelKey: I18nKey }[] = [
  { value: 'blur', labelKey: 'card.bg.blur' },
  { value: 'gradient', labelKey: 'card.bg.gradient' },
  { value: 'solid', labelKey: 'card.bg.solid' },
];

export default function WatermarkFramePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<FrameStudioMode>('wf.mode', 'frame', (raw) => (raw === 'card' ? 'card' : 'frame'));
  const [presetId, setPresetId] = usePersistedState<WatermarkFramePresetId | null>(
    'wf.preset',
    'classic',
    (raw) =>
      typeof raw === 'string' && (WATERMARK_FRAME_PRESET_IDS as string[]).includes(raw)
        ? (raw as WatermarkFramePresetId)
        : null,
  );
  const [options, setOptions] = usePersistedState<WatermarkFrameOptions>(
    'wf.options',
    () => resolveWatermarkFramePreset('classic'),
    (raw) => resolveWatermarkFrameOptions((raw ?? {}) as Partial<WatermarkFrameOptions>),
  );
  const [cardOptions, setCardOptions] = usePersistedState<TextCardOptions>(
    'wf.card',
    () => ({ ...DEFAULT_TEXT_CARD }),
    (raw) => resolveTextCardOptions((raw ?? {}) as Partial<TextCardOptions>),
  );
  const [autoExif, setAutoExif] = usePersistedState<boolean>('wf.autoExif', true);
  const [title, setTitle] = usePersistedState<string>('wf.title', '');
  const [subtitle, setSubtitle] = usePersistedState<string>('wf.subtitle', '');
  const [footer, setFooter] = usePersistedState<string>('wf.footer', '');

  const optsRef = useRef({ mode, options, cardOptions, autoExif, title, subtitle, footer, presetId });
  optsRef.current = { mode, options, cardOptions, autoExif, title, subtitle, footer, presetId };

  const queue = useImageQueue({ initialFiles });

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const opts = optsRef.current;
    const canvas = await decodeToCanvas(item.file, item.name);
    const base = baseNameOf(item.name).replace(/\.[^.]+$/, '') || item.name;
    if (opts.mode === 'card') {
      if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
      const text = {
        title: opts.title.trim() || base,
        subtitle: opts.subtitle.trim(),
        footer: opts.footer.trim(),
      };
      const result = renderTextCard(canvas, text, opts.cardOptions);
      const output = await encodeOutput(result, item, 'original', 92, '_card');
      return {
        ...output,
        meta: {
          ...output.meta,
          mode: 'card',
          aspect: opts.cardOptions.aspect,
          background: opts.cardOptions.background,
        } satisfies WatermarkFrameMeta & Record<string, unknown>,
      };
    }
    const exif = opts.autoExif ? await readExif(item.file) : null;
    const auto = buildExifCaption(exif, base);
    const text = {
      title: opts.title.trim() || (opts.autoExif ? auto.title : '') || base,
      subtitle: opts.subtitle.trim() || (opts.autoExif ? auto.subtitle : ''),
      footer: opts.footer.trim() || (opts.autoExif ? auto.footer : ''),
    };
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    const result = watermarkFrameCanvas(canvas, text, opts.options);
    const output = await encodeOutput(result, item, 'original', 92, '_wmframe');
    const hasExif = Boolean(
      exif && ['Make', 'Model', 'FocalLength', 'FNumber', 'ExposureTime', 'ISO', 'DateTimeOriginal'].some((key) => exif[key] != null),
    );
    return {
      ...output,
      meta: {
        ...output.meta,
        mode: 'frame',
        layout: opts.options.layout,
        preset: opts.presetId,
        hasExif,
      } satisfies WatermarkFrameMeta & Record<string, unknown>,
    };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = JSON.stringify({ mode, options, cardOptions, autoExif, title, subtitle, footer });
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyPreset = (id: WatermarkFramePresetId) => {
    const next = resolveWatermarkFramePreset(id);
    optsRef.current.options = next;
    setOptions(next);
    setPresetId(id);
  };

  const setOption = <K extends keyof WatermarkFrameOptions>(key: K, value: WatermarkFrameOptions[K]) => {
    const next = resolveWatermarkFrameOptions({ ...optsRef.current.options, [key]: value });
    optsRef.current.options = next;
    setOptions(next);
    setPresetId(null);
  };

  const reset = () => {
    applyPreset('classic');
    setAutoExif(true);
    setTitle('');
    setSubtitle('');
    setFooter('');
  };

  const setCardOption = <K extends keyof TextCardOptions>(key: K, value: TextCardOptions[K]) => {
    const next = resolveTextCardOptions({ ...optsRef.current.cardOptions, [key]: value });
    optsRef.current.cardOptions = next;
    setCardOptions(next);
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as WatermarkFrameMeta;
  const outFile = current?.output?.files[0];
  const isCard = mode === 'card';
  const metaMode = meta.mode ?? 'frame';

  const params = (
    <>
      <ParamsSection title={t('wf.mode')}>
        <Segmented<FrameStudioMode>
          ariaLabel={t('wf.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'frame', label: t('wf.mode.frame') },
            { value: 'card', label: t('wf.mode.card') },
          ]}
        />
      </ParamsSection>

      {isCard ? (
        <>
          <ParamsSection title={t('card.style')}>
            <Field label={t('card.aspect')}>
              <Segmented<TextCardAspect>
                ariaLabel={t('card.aspect')}
                value={cardOptions.aspect}
                onChange={(value) => setCardOption('aspect', value)}
                options={TEXT_CARD_ASPECTS.map((value) => ({ value, label: value }))}
                wrap
              />
            </Field>
            <Field label={t('card.background')}>
              <Segmented<TextCardBackground>
                ariaLabel={t('card.background')}
                value={cardOptions.background}
                onChange={(value) => setCardOption('background', value)}
                options={CARD_BG_OPTIONS.map((item) => ({ value: item.value, label: t(item.labelKey) }))}
                wrap
              />
            </Field>
            <Field label={t('wf.align')}>
              <Segmented<TextCardAlign>
                ariaLabel={t('wf.align')}
                value={cardOptions.align}
                onChange={(value) => setCardOption('align', value)}
                options={[
                  { value: 'left', label: t('wf.align.left') },
                  { value: 'center', label: t('wf.align.center') },
                ]}
              />
            </Field>
            <Field label={cardOptions.background === 'gradient' ? t('card.color1') : t('wf.background')}>
              <ColorField value={cardOptions.color1} onChange={(value) => setCardOption('color1', value)} />
            </Field>
            {cardOptions.background === 'gradient' ? (
              <>
                <Field label={t('card.color2')}>
                  <ColorField value={cardOptions.color2} onChange={(value) => setCardOption('color2', value)} />
                </Field>
                <SliderRow
                  label={t('card.angle')}
                  value={cardOptions.angle}
                  min={0}
                  max={360}
                  step={5}
                  onChange={(value) => setCardOption('angle', value)}
                  display={`${cardOptions.angle}°`}
                />
              </>
            ) : null}
            {cardOptions.background === 'blur' ? (
              <SliderRow
                label={t('card.scrim')}
                value={cardOptions.scrim}
                min={0}
                max={100}
                onChange={(value) => setCardOption('scrim', value)}
                display={`${cardOptions.scrim}%`}
              />
            ) : null}
            <Field label={t('wf.textColor')}>
              <ColorField value={cardOptions.textColor} onChange={(value) => setCardOption('textColor', value)} />
            </Field>
            <SliderRow
              label={t('wf.fontScale')}
              value={cardOptions.fontScale}
              min={70}
              max={160}
              step={5}
              onChange={(value) => setCardOption('fontScale', value)}
              display={`${cardOptions.fontScale}%`}
            />
            <div className="row-actions">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  const next = { ...DEFAULT_TEXT_CARD };
                  optsRef.current.cardOptions = next;
                  setCardOptions(next);
                }}
              >
                {t('common.reset')}
              </button>
            </div>
            <Note>{t('card.note')}</Note>
          </ParamsSection>
        </>
      ) : (
        <>
          <ParamsSection title={t('wf.preset')}>
            <div className="chip-row" role="group" aria-label={t('wf.preset')}>
              {WATERMARK_FRAME_PRESET_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${presetId === id ? 'is-active' : ''}`}
                  aria-pressed={presetId === id}
                  onClick={() => applyPreset(id)}
                >
                  {t(`wf.preset.${id}` as I18nKey)}
                </button>
              ))}
            </div>
          </ParamsSection>

          <ParamsSection title={t('wf.style')}>
            <Field label={t('wf.layout')}>
              <Segmented<WatermarkFrameLayout>
                ariaLabel={t('wf.layout')}
                value={options.layout}
                onChange={(value) => setOption('layout', value)}
                options={LAYOUT_OPTIONS.map((item) => ({ value: item.value, label: t(item.labelKey) }))}
                wrap
              />
            </Field>
            <Field label={t('wf.align')}>
              <Segmented<WatermarkFrameAlign>
                ariaLabel={t('wf.align')}
                value={options.align}
                onChange={(value) => setOption('align', value)}
                options={ALIGN_OPTIONS.map((item) => ({ value: item.value, label: t(item.labelKey) }))}
              />
            </Field>
            <Field label={t('wf.background')}>
              <ColorField value={options.background} onChange={(value) => setOption('background', value)} disabled={options.layout === 'overlay'} />
            </Field>
            <Field label={t('wf.textColor')}>
              <ColorField value={options.textColor} onChange={(value) => setOption('textColor', value)} />
            </Field>
            <Field label={t('wf.secondaryColor')}>
              <ColorField value={options.secondaryColor} onChange={(value) => setOption('secondaryColor', value)} />
            </Field>
            <SliderRow
              label={t('wf.padding')}
              value={options.padding}
              min={0}
              max={160}
              onChange={(value) => setOption('padding', value)}
              display={`${options.padding}px`}
            />
            <SliderRow
              label={t('wf.radius')}
              value={options.radius}
              min={0}
              max={80}
              onChange={(value) => setOption('radius', value)}
              display={`${options.radius}px`}
              disabled={options.layout === 'overlay'}
            />
            <SliderRow
              label={t('wf.fontScale')}
              value={options.fontScale}
              min={40}
              max={220}
              step={5}
              onChange={(value) => setOption('fontScale', value)}
              display={`${options.fontScale}%`}
            />
            {options.layout === 'overlay' ? (
              <SliderRow
                label={t('wf.scrim')}
                value={options.scrim}
                min={0}
                max={100}
                onChange={(value) => setOption('scrim', value)}
                display={`${options.scrim}%`}
              />
            ) : null}
            <p className="field-hint">{t('wf.scaleHint')}</p>
            <div className="row-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
                {t('common.reset')}
              </button>
            </div>
          </ParamsSection>
        </>
      )}

      <ParamsSection title={t('wf.text')}>
        {isCard ? null : <CheckRow checked={autoExif} onChange={setAutoExif} label={t('wf.autoExif')} />}
        <Field label={t('wf.title')} htmlFor="wf-title">
          <input
            id="wf-title"
            className="input"
            type="text"
            maxLength={80}
            value={title}
            placeholder={isCard ? t('card.titlePlaceholder') : t('wf.titlePlaceholder')}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <Field label={t('wf.subtitle')} htmlFor="wf-subtitle">
          <input
            id="wf-subtitle"
            className="input"
            type="text"
            maxLength={120}
            value={subtitle}
            placeholder={isCard ? t('card.subtitlePlaceholder') : t('wf.subtitlePlaceholder')}
            onChange={(event) => setSubtitle(event.target.value)}
          />
        </Field>
        <Field label={t('wf.footer')} htmlFor="wf-footer">
          <input
            id="wf-footer"
            className="input"
            type="text"
            maxLength={80}
            value={footer}
            placeholder={isCard ? t('card.footerPlaceholder') : t('wf.footerPlaceholder')}
            onChange={(event) => setFooter(event.target.value)}
          />
        </Field>
        {isCard ? (
          <Note>{t('card.textHint')}</Note>
        ) : (
          <>
            <Note>{t('wf.autoHint')}</Note>
            <Note>{t('wf.note')}</Note>
          </>
        )}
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
                  width: outFile.width ?? current.width,
                  height: outFile.height ?? current.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  metaMode === 'card' ? (
                    <span className="mono tag tag-ghost">
                      {t('card.tag', {
                        aspect: meta.aspect ?? cardOptions.aspect,
                        bg: t(`card.bg.${meta.background ?? cardOptions.background}` as I18nKey),
                      })}
                    </span>
                  ) : (
                    <>
                      <span className="mono tag tag-ghost">
                        {meta.preset ? t(`wf.preset.${meta.preset}` as I18nKey) : t('wf.custom')}
                      </span>
                      {meta.hasExif ? <span className="mono tag tag-ghost">EXIF</span> : null}
                    </>
                  )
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
      tool={TOOL_MAP['watermark-frame']}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-watermark-frame" />}
    />
  );
}
