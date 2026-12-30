import { useEffect, useRef, useState } from 'react';
import { DEFAULT_WATERMARK, FORMAT_INFO, decodeToCanvas, formatBytes, watermarkImage } from '@oradraw/core';
import type { ImageFormat, ProcessOutput, WatermarkAnchor, WatermarkOptions, WatermarkType } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { StageEmpty, StageError, SavingsBadge } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { webRuntime } from '../lib/runtime';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface LogoState {
  canvas: HTMLCanvasElement;
  url: string;
  width: number;
  height: number;
  name: string;
}

const ANCHORS: { value: WatermarkAnchor; glyph: string; key: I18nKey; col: number; row: number }[] = [
  { value: 'tl', glyph: '↖', key: 'wm.pos.tl', col: 0, row: 0 },
  { value: 'tc', glyph: '↑', key: 'wm.pos.tc', col: 1, row: 0 },
  { value: 'tr', glyph: '↗', key: 'wm.pos.tr', col: 2, row: 0 },
  { value: 'ml', glyph: '←', key: 'wm.pos.ml', col: 0, row: 1 },
  { value: 'mc', glyph: '•', key: 'wm.pos.mc', col: 1, row: 1 },
  { value: 'mr', glyph: '→', key: 'wm.pos.mr', col: 2, row: 1 },
  { value: 'bl', glyph: '↙', key: 'wm.pos.bl', col: 0, row: 2 },
  { value: 'bc', glyph: '↓', key: 'wm.pos.bc', col: 1, row: 2 },
  { value: 'br', glyph: '↘', key: 'wm.pos.br', col: 2, row: 2 },
];

interface WatermarkMeta {
  format?: ImageFormat;
}

export default function WatermarkPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [type, setType] = usePersistedState<WatermarkType>('watermark.type', DEFAULT_WATERMARK.type);
  const [text, setText] = usePersistedState('watermark.text', DEFAULT_WATERMARK.text);
  const [fontSizePct, setFontSizePct] = usePersistedState('watermark.fontSizePct', DEFAULT_WATERMARK.fontSizePct);
  const [color, setColor] = usePersistedState('watermark.color', DEFAULT_WATERMARK.color);
  const [opacity, setOpacity] = usePersistedState('watermark.opacity', DEFAULT_WATERMARK.opacity);
  const [rotation, setRotation] = usePersistedState('watermark.rotation', DEFAULT_WATERMARK.rotation);
  const [anchor, setAnchor] = usePersistedState<WatermarkAnchor>('watermark.anchor', DEFAULT_WATERMARK.anchor);
  const [marginPct, setMarginPct] = usePersistedState('watermark.marginPct', DEFAULT_WATERMARK.marginPct);
  const [tileGapPct, setTileGapPct] = usePersistedState('watermark.tileGapPct', DEFAULT_WATERMARK.tileGapPct);
  const [logoScalePct, setLogoScalePct] = usePersistedState('watermark.logoScalePct', DEFAULT_WATERMARK.logoScalePct);
  const [shadow, setShadow] = usePersistedState('watermark.shadow', DEFAULT_WATERMARK.shadow);
  const [logo, setLogo] = useState<LogoState | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (logo) URL.revokeObjectURL(logo.url);
  }, [logo]);

  const queue = useImageQueue({ initialFiles });

  const options: WatermarkOptions = {
    type,
    text,
    fontSizePct,
    color,
    opacity,
    rotation,
    anchor,
    marginPct,
    tileGapPct,
    logoScalePct,
    shadow,
    logo: logo?.canvas ?? null,
    logoWidth: logo?.width ?? 0,
    logoHeight: logo?.height ?? 0,
  };
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const processor = (item: QueueItem): Promise<ProcessOutput> => watermarkImage(item.file, item.name, optionsRef.current, webRuntime);
  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = [type, text, fontSizePct, color, opacity, rotation, anchor, marginPct, tileGapPct, logoScalePct, shadow, logo?.url ?? ''].join('|');
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      const canvas = await decodeToCanvas(file, file.name);
      setLogo({ canvas, url: URL.createObjectURL(file), width: canvas.width, height: canvas.height, name: file.name });
    } catch {
      setLogo(null);
    }
  };

  const missing = type === 'text' ? text.trim() === '' : !logo;
  const disabledReason = t(type === 'text' ? 'wm.needText' : 'wm.needLogo');

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as WatermarkMeta;
  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('wm.type')}>
        <Segmented<WatermarkType>
          ariaLabel={t('wm.type')}
          value={type}
          onChange={setType}
          options={[
            { value: 'text', label: t('wm.typeText') },
            { value: 'image', label: t('wm.typeImage') },
          ]}
        />
        {type === 'text' ? (
          <Field label={t('wm.text')} htmlFor="wm-text">
            <textarea
              id="wm-text"
              className="input textarea"
              rows={2}
              value={text}
              placeholder={t('wm.textPlaceholder')}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
        ) : (
          <Field label={t('wm.logo')} hint={t('wm.logoHint')}>
            <div className="logo-pick">
              {logo ? <img className="logo-pick-thumb" src={logo.url} alt={logo.name} /> : null}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => logoInputRef.current?.click()}>
                <Icon name="image" size={14} />
                {logo ? t('wm.changeLogo') : t('wm.pickLogo')}
              </button>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*,.svg,.heic,.avif"
                hidden
                onChange={(event) => {
                  void pickLogo(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </div>
          </Field>
        )}
      </ParamsSection>

      <ParamsSection title={t('wm.style')}>
        {type === 'text' ? (
          <>
            <SliderRow label={t('wm.fontSize')} value={fontSizePct} min={1} max={30} onChange={setFontSizePct} display={`${fontSizePct}%`} />
            <Field label={t('wm.color')}>
              <ColorField value={color} onChange={setColor} />
            </Field>
          </>
        ) : (
          <SliderRow label={t('wm.logoScale')} value={logoScalePct} min={2} max={80} onChange={setLogoScalePct} display={`${logoScalePct}%`} />
        )}
        <SliderRow label={t('wm.opacity')} value={opacity} min={5} max={100} onChange={setOpacity} display={`${opacity}%`} />
        <SliderRow label={t('wm.rotation')} value={rotation} min={-180} max={180} onChange={setRotation} display={`${rotation}°`} />
        <CheckRow checked={shadow} onChange={setShadow} label={t('wm.shadow')} />
      </ParamsSection>

      <ParamsSection title={t('wm.position')}>
        <div className="anchor-wrap">
          <div className="anchor-grid" role="group" aria-label={t('wm.position')}>
            {ANCHORS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`anchor-btn ${anchor === item.value ? 'is-active' : ''}`}
                title={t(item.key)}
                aria-label={t(item.key)}
                aria-pressed={anchor === item.value}
                style={{ gridColumn: item.col + 1, gridRow: item.row + 1 }}
                onClick={() => setAnchor(item.value)}
              >
                {item.glyph}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`anchor-tile ${anchor === 'tile' ? 'is-active' : ''}`}
            aria-pressed={anchor === 'tile'}
            onClick={() => setAnchor('tile')}
          >
            <Icon name="grid" size={14} />
            {t('wm.tile')}
          </button>
        </div>
        {anchor === 'tile' ? (
          <SliderRow label={t('wm.tileGap')} value={tileGapPct} min={0} max={200} onChange={setTileGapPct} display={`${tileGapPct}%`} />
        ) : (
          <SliderRow label={t('wm.margin')} value={marginPct} min={0} max={30} onChange={setMarginPct} display={`${marginPct}%`} />
        )}
        <Note>{t('wm.note')}</Note>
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
                <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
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
              <div className="stage-info-row">
                <span className="mono">{t('common.result')}</span>
                <span className="mono stage-file">
                  {outFile.name} · {formatBytes(outFile.blob.size)}
                </span>
                <SavingsBadge from={current.output.inputSize} to={outFile.blob.size} />
              </div>
              <div className="stage-info-row">
                <span className="mono">
                  {outFile.width ?? '—'}×{outFile.height ?? '—'}
                </span>
                {meta.format ? <span className="tag tag-ghost mono">{FORMAT_INFO[meta.format].label}</span> : null}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.watermark}
      params={params}
      stage={stage}
      queue={
        <FileQueue
          queue={queue}
          runner={runner}
          zipName="oradraw-watermark"
          canRun={!missing}
          disabledReason={missing ? disabledReason : undefined}
        />
      }
    />
  );
}
