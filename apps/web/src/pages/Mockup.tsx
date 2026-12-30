import { useEffect, useRef } from 'react';
import {
  FORMAT_INFO,
  MOCKUP_BG_PRESETS,
  MOCKUP_BG_PRESET_IDS,
  composeMockup,
  decodeToCanvas,
  formatBytes,
} from '@oradraw/core';
import type { ImageFormat, MockupBgMode, MockupBgPresetId, MockupOptions, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { CheckRow, ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { CompareSlider } from '../components/CompareSlider';
import { ChangeSummary, ResultFileRow, StageEmpty, StageError } from '../components/Stage';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { OUT_FORMAT_OPTIONS, encodeOutput, sourceFormatLabel, type OutFormat } from '../lib/output';
import { usePersistedState } from '../lib/memory';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';

interface MockupMeta {
  format?: ImageFormat;
  mode?: MockupBgMode;
  width?: number;
  height?: number;
}

const BG_MODES: { value: MockupBgMode; labelKey: I18nKey }[] = [
  { value: 'gradient', labelKey: 'mockup.bgGradient' },
  { value: 'solid', labelKey: 'mockup.bgSolid' },
  { value: 'transparent', labelKey: 'mockup.bgTransparent' },
];

export default function MockupPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [presetId, setPresetId] = usePersistedState<MockupBgPresetId | null>('mockup.preset', 'mist');
  const [bgMode, setBgMode] = usePersistedState<MockupBgMode>('mockup.bgMode', 'gradient');
  const [background, setBackground] = usePersistedState<string>('mockup.background', MOCKUP_BG_PRESETS.mist.from);
  const [background2, setBackground2] = usePersistedState<string>('mockup.background2', MOCKUP_BG_PRESETS.mist.to);
  const [angle, setAngle] = usePersistedState<number>('mockup.angle', MOCKUP_BG_PRESETS.mist.angle);
  const [padding, setPadding] = usePersistedState<number>('mockup.padding', 64);
  const [radius, setRadius] = usePersistedState<number>('mockup.radius', 28);
  const [shadow, setShadow] = usePersistedState<number>('mockup.shadow', 35);
  const [windowBar, setWindowBar] = usePersistedState<boolean>('mockup.windowBar', false);
  const [barHeight, setBarHeight] = usePersistedState<number>('mockup.barHeight', 40);
  const [format, setFormat] = usePersistedState<OutFormat>('mockup.format', 'original');
  const [quality, setQuality] = usePersistedState<number>('mockup.quality', 90);

  useEffect(() => {
    if (bgMode === 'transparent' && (format === 'jpeg' || format === 'original')) setFormat('png');
  }, [bgMode, format]);

  const queue = useImageQueue({ initialFiles });
  const options: MockupOptions = {
    padding,
    radius,
    shadow,
    bgMode,
    background,
    background2,
    gradientAngle: angle,
    windowBar,
    windowBarHeight: barHeight,
  };
  const optsRef = useRef({ options, format, quality });
  optsRef.current = { options, format, quality };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const opts = optsRef.current;
    const canvas = await decodeToCanvas(item.file, item.name);
    const result = composeMockup(canvas, opts.options);
    const output = await encodeOutput(result, item, opts.format, opts.quality, '_mockup');
    return { ...output, meta: { ...output.meta, mode: opts.options.bgMode } satisfies MockupMeta };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${JSON.stringify(options)}|${format}|${quality}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const applyPreset = (id: MockupBgPresetId) => {
    const p = MOCKUP_BG_PRESETS[id];
    setPresetId(id);
    setBgMode('gradient');
    setBackground(p.from);
    setBackground2(p.to);
    setAngle(p.angle);
  };

  const reset = () => {
    applyPreset('mist');
    setPadding(64);
    setRadius(28);
    setShadow(35);
    setWindowBar(false);
    setBarHeight(40);
    setFormat('original');
    setQuality(90);
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as MockupMeta;
  const outFile = current?.output?.files[0];
  const modeLabel = meta.mode === 'solid' ? t('mockup.bgSolid') : meta.mode === 'transparent' ? t('mockup.bgTransparent') : t('mockup.bgGradient');

  const params = (
    <>
      <ParamsSection title={t('mockup.bg')}>
        <Segmented<MockupBgMode>
          ariaLabel={t('mockup.bg')}
          value={bgMode}
          onChange={setBgMode}
          options={BG_MODES.map((item) => ({ value: item.value, label: t(item.labelKey) }))}
          wrap
        />
        {bgMode === 'gradient' ? (
          <div className="chip-row" role="group" aria-label={t('mockup.preset')}>
            {MOCKUP_BG_PRESET_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`chip ${presetId === id ? 'is-active' : ''}`}
                aria-pressed={presetId === id}
                onClick={() => applyPreset(id)}
              >
                {t(`mockup.bgPreset.${id}` as I18nKey)}
              </button>
            ))}
          </div>
        ) : null}
        <Field label={t('mockup.color')}>
          <ColorField
            value={background}
            onChange={(v) => {
              setBackground(v);
              if (bgMode === 'gradient') setPresetId(null);
            }}
            disabled={bgMode === 'transparent'}
          />
        </Field>
        {bgMode === 'gradient' ? (
          <>
            <Field label={t('mockup.color2')}>
              <ColorField
                value={background2}
                onChange={(v) => {
                  setBackground2(v);
                  setPresetId(null);
                }}
              />
            </Field>
            <SliderRow
              label={t('mockup.angle')}
              value={angle}
              min={0}
              max={360}
              onChange={(v) => {
                setAngle(v);
                setPresetId(null);
              }}
              display={`${angle}°`}
            />
          </>
        ) : null}
        {bgMode === 'transparent' ? <p className="field-hint">{t('mockup.transparentHint')}</p> : null}
      </ParamsSection>

      <ParamsSection title={t('mockup.layout')}>
        <SliderRow label={t('mockup.padding')} value={padding} min={0} max={240} step={2} onChange={setPadding} display={`${padding}px`} />
        <SliderRow label={t('mockup.radius')} value={radius} min={0} max={160} step={2} onChange={setRadius} display={`${radius}px`} />
        <SliderRow label={t('mockup.shadow')} value={shadow} min={0} max={100} onChange={setShadow} />
        <CheckRow checked={windowBar} onChange={setWindowBar} label={t('mockup.windowBar')} />
        {windowBar ? (
          <SliderRow label={t('mockup.barHeight')} value={barHeight} min={24} max={72} step={2} onChange={setBarHeight} display={`${barHeight}px`} />
        ) : null}
        <div className="row-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
            {t('common.reset')}
          </button>
        </div>
        <Note>{t('mockup.note')}</Note>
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
        <SliderRow label={t('filters.quality')} value={quality} min={1} max={100} onChange={setQuality} display={`q ${quality}`} disabled={format === 'png'} />
        {format === 'png' ? <p className="field-hint">{t('filters.pngHint')}</p> : null}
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
              <ResultFileRow file={outFile} extra={<span className="mono tag tag-ghost">{modeLabel}</span>} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.mockup}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-mockup" />}
    />
  );
}
