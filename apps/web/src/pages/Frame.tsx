import { useEffect, useRef } from 'react';
import {
  AVATAR_SHAPES,
  AVATAR_SIZES,
  FORMAT_INFO,
  avatarCanvas,
  decodeToCanvas,
  formatBytes,
  frameImage,
  resolveAvatarOptions,
} from '@oradraw/core';
import type { AvatarOptions, AvatarShape, ImageFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { OUT_FORMAT_OPTIONS, encodeOutput, sourceFormatLabel, type OutFormat } from '../lib/output';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type FrameMode = 'frame' | 'avatar';

interface FrameMeta {
  format?: ImageFormat;
  width?: number;
  height?: number;
  padding?: number;
  mode?: FrameMode;
  shape?: AvatarShape;
  size?: number;
}

export default function FramePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [mode, setMode] = usePersistedState<FrameMode>('frame.mode', 'frame', (raw) => (raw === 'avatar' ? 'avatar' : 'frame'));
  const [padding, setPadding] = usePersistedState('frame.padding', 32);
  const [radius, setRadius] = usePersistedState('frame.radius', 24);
  const [transparent, setTransparent] = usePersistedState('frame.transparent', false);
  const [background, setBackground] = usePersistedState('frame.background', '#ffffff');
  const [borderWidth, setBorderWidth] = usePersistedState('frame.borderWidth', 0);
  const [borderColor, setBorderColor] = usePersistedState('frame.borderColor', '#14213d');
  const [format, setFormat] = usePersistedState<OutFormat>('frame.format', 'original');
  const [quality, setQuality] = usePersistedState('frame.quality', 90);

  // 头像模式（合并自头像工坊）：方圆/圆形/超椭圆，支持留白、透明底与外圈描边
  const [shape, setShape] = usePersistedState<AvatarShape>(
    'frame.avatar.shape',
    'circle',
    (raw) => ((AVATAR_SHAPES as unknown[]).includes(raw) ? (raw as AvatarShape) : 'circle'),
  );
  const [avatarSize, setAvatarSize] = usePersistedState('frame.avatar.size', 512);
  const [avatarPadding, setAvatarPadding] = usePersistedState('frame.avatar.padding', 4);
  const [avatarBorder, setAvatarBorder] = usePersistedState('frame.avatar.border', 0);
  const [avatarBg, setAvatarBg] = usePersistedState('frame.avatar.background', '#ffffff');
  const [avatarTransparent, setAvatarTransparent] = usePersistedState('frame.avatar.transparent', true);
  const [avatarBorderColor, setAvatarBorderColor] = usePersistedState('frame.avatar.borderColor', '#ffffff');

  const queue = useImageQueue({ initialFiles });

  useEffect(() => {
    if (transparent && format === 'jpeg') setFormat('png');
  }, [transparent, format]);

  const avatarOptions: AvatarOptions = resolveAvatarOptions({
    shape,
    size: avatarSize,
    padding: avatarPadding,
    borderWidth: avatarBorder,
    background: avatarBg,
    transparent: avatarTransparent,
    borderColor: avatarBorderColor,
  });

  const optionsRef = useRef({
    mode,
    padding,
    radius,
    transparent,
    background,
    borderWidth,
    borderColor,
    format,
    quality,
    avatarOptions,
  });
  optionsRef.current = {
    mode,
    padding,
    radius,
    transparent,
    background,
    borderWidth,
    borderColor,
    format,
    quality,
    avatarOptions,
  };

  const processor = async (item: QueueItem, signal?: AbortSignal): Promise<ProcessOutput> => {
    const opts = optionsRef.current;
    const canvas = await decodeToCanvas(item.file, item.name);
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    if (opts.mode === 'avatar') {
      const result = avatarCanvas(canvas, opts.avatarOptions);
      const output = await encodeOutput(result, item, 'png', 100, '_avatar');
      return {
        ...output,
        meta: {
          ...output.meta,
          mode: 'avatar',
          shape: opts.avatarOptions.shape,
          size: opts.avatarOptions.size,
        } satisfies FrameMeta & Record<string, unknown>,
      };
    }
    const result = frameImage(canvas, opts);
    const output = await encodeOutput(result, item, opts.format, opts.quality, '_frame');
    return { ...output, meta: { ...output.meta, mode: 'frame', padding: opts.padding } satisfies FrameMeta & Record<string, unknown> };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey =
    mode === 'avatar'
      ? JSON.stringify({ mode, avatarOptions })
      : JSON.stringify({ mode, padding, radius, transparent, background, borderWidth, borderColor, format, quality });
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as FrameMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('frame.mode')}>
        <Segmented<FrameMode>
          ariaLabel={t('frame.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'frame', label: t('frame.mode.frame') },
            { value: 'avatar', label: t('frame.mode.avatar') },
          ]}
        />
      </ParamsSection>

      {mode === 'avatar' ? (
        <>
          <ParamsSection title={t('avatar.shape')}>
            <Segmented<AvatarShape>
              ariaLabel={t('avatar.shape')}
              value={shape}
              onChange={setShape}
              options={AVATAR_SHAPES.map((value) => ({ value, label: t(`avatar.shape.${value}` as I18nKey) }))}
              wrap
            />
            <Field label={t('avatar.size')}>
              <div className="chip-row" role="group" aria-label={t('avatar.size')}>
                {AVATAR_SIZES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`chip ${avatarSize === value ? 'is-active' : ''}`}
                    aria-pressed={avatarSize === value}
                    onClick={() => setAvatarSize(value)}
                  >
                    {value}px
                  </button>
                ))}
              </div>
            </Field>
            <SliderRow label={t('avatar.padding')} value={avatarPadding} min={0} max={25} onChange={setAvatarPadding} display={`${avatarPadding}%`} />
            <SliderRow label={t('avatar.border')} value={avatarBorder} min={0} max={15} onChange={setAvatarBorder} display={`${avatarBorder}%`} />
            <CheckRow checked={avatarTransparent} onChange={setAvatarTransparent} label={t('frame.transparent')} />
            <Field label={t('frame.bgColor')}>
              <ColorField value={avatarBg} onChange={setAvatarBg} disabled={avatarTransparent} />
            </Field>
            <Field label={t('frame.borderColor')}>
              <ColorField value={avatarBorderColor} onChange={setAvatarBorderColor} disabled={avatarBorder === 0} />
            </Field>
            <Note>{t('avatar.note')}</Note>
          </ParamsSection>
        </>
      ) : (
        <>
          <ParamsSection title={t('frame.size')}>
            <SliderRow label={t('frame.padding')} value={padding} min={0} max={240} step={2} onChange={setPadding} display={`${padding}px`} />
            <SliderRow label={t('frame.radius')} value={radius} min={0} max={300} step={2} onChange={setRadius} display={`${radius}px`} />
            <CheckRow checked={transparent} onChange={setTransparent} label={t('frame.transparent')} />
            <Field label={t('frame.bgColor')}>
              <ColorField value={background} onChange={setBackground} disabled={transparent} />
            </Field>
            <p className="field-hint">{t('frame.paddingHint')}</p>
          </ParamsSection>

          <ParamsSection title={t('frame.border')}>
            <SliderRow label={t('frame.borderWidth')} value={borderWidth} min={0} max={40} onChange={setBorderWidth} display={`${borderWidth}px`} />
            <Field label={t('frame.borderColor')}>
              <ColorField value={borderColor} onChange={setBorderColor} disabled={borderWidth === 0} />
            </Field>
            <Note>{t('frame.note')}</Note>
          </ParamsSection>

          <ParamsSection title={t('filters.output')}>
            <Field label={t('filters.format')}>
              <Segmented<OutFormat>
                ariaLabel={t('filters.format')}
                value={format}
                onChange={setFormat}
                wrap
                options={OUT_FORMAT_OPTIONS.map((value) => ({
                  value,
                  label: value === 'original' ? t('compress.formatOriginal') : FORMAT_INFO[value].label,
                }))}
              />
            </Field>
            {transparent ? <p className="field-hint">{t('frame.transparentHint')}</p> : null}
            <SliderRow label={t('filters.quality')} value={quality} min={1} max={100} onChange={setQuality} display={`q ${quality}`} disabled={format === 'png'} />
            {format === 'png' ? <p className="field-hint">{t('filters.pngHint')}</p> : null}
          </ParamsSection>
        </>
      )}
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
                  width: meta.width ?? outFile.width ?? current.width,
                  height: meta.height ?? outFile.height ?? current.height,
                  format: meta.format ? FORMAT_INFO[meta.format].label : '',
                }}
              />
              <ResultFileRow
                file={outFile}
                extra={
                  meta.mode === 'avatar' ? (
                    <span className="mono tag tag-ghost">
                      {t(`avatar.shape.${meta.shape ?? avatarOptions.shape}` as I18nKey)} · {meta.size ?? avatarOptions.size}px
                    </span>
                  ) : (
                    <span className="mono tag tag-ghost">{t('frame.stats', { p: meta.padding ?? padding })}</span>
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
      tool={TOOL_MAP.frame}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-framed" />}
    />
  );
}
