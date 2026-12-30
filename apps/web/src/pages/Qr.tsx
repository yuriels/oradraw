import { useEffect, useRef, useState } from 'react';
import QRCodeStyling from 'qr-code-styling';
import type { DotType, ErrorCorrectionLevel } from 'qr-code-styling';
import jsQR from 'jsqr';
import { decodeToCanvas } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { ColorField, Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useImageQueue } from '../lib/useImageQueue';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { copyText, downloadBlob } from '../lib/download';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type QrMode = 'generate' | 'scan';
type QrSize = '256' | '512' | '1024';

const SIZES: QrSize[] = ['256', '512', '1024'];
const LEVELS: ErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
const DOTS: DotType[] = ['square', 'rounded', 'dots', 'classy', 'classy-rounded', 'extra-rounded'];

function cornerSquareType(dot: DotType): 'square' | 'dot' | 'extra-rounded' {
  if (dot === 'dots') return 'dot';
  if (dot === 'rounded' || dot === 'classy-rounded' || dot === 'extra-rounded') return 'extra-rounded';
  return 'square';
}

function cornerDotType(dot: DotType): 'square' | 'dot' {
  return dot === 'dots' || dot === 'classy' || dot === 'classy-rounded' ? 'dot' : 'square';
}

interface ScanResult {
  id: string;
  text: string | null;
  error?: string;
  width?: number;
  height?: number;
}

export default function QrPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [mode, setMode] = usePersistedState<QrMode>('qr.mode', 'generate');
  const [data, setData] = usePersistedState('qr.data', 'https://github.com/oradraw');
  const [size, setSize] = usePersistedState<QrSize>('qr.size', '512');
  const [level, setLevel] = usePersistedState<ErrorCorrectionLevel>('qr.level', 'M');
  const [dark, setDark] = usePersistedState('qr.dark', '#14213d');
  const [light, setLight] = usePersistedState('qr.light', '#ffffff');
  const [dotType, setDotType] = usePersistedState<DotType>('qr.dotType', 'square');
  const [margin, setMargin] = usePersistedState('qr.margin', 2);
  const [logo, setLogo] = useState<string | null>(null);
  const qrRef = useRef<QRCodeStyling | null>(null);
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // 生成模式：随参数更新二维码
  useEffect(() => {
    if (mode !== 'generate') return;
    const container = previewRef.current;
    if (!container) return;
    const trimmed = data.trim();
    if (!trimmed) {
      container.innerHTML = '';
      qrRef.current = null;
      qrContainerRef.current = null;
      return;
    }
    const px = Number(size);
    const options = {
      width: px,
      height: px,
      type: 'canvas' as const,
      data: trimmed,
      margin,
      image: logo ?? undefined,
      qrOptions: { errorCorrectionLevel: level },
      imageOptions: { hideBackgroundDots: true, imageSize: 0.4, margin: 4 },
      dotsOptions: { type: dotType, color: dark },
      backgroundOptions: { color: light },
      cornersSquareOptions: { type: cornerSquareType(dotType), color: dark },
      cornersDotOptions: { type: cornerDotType(dotType), color: dark },
    };
    if (!qrRef.current || qrContainerRef.current !== container) {
      container.innerHTML = '';
      qrRef.current = new QRCodeStyling(options);
      qrRef.current.append(container);
      qrContainerRef.current = container;
    } else {
      qrRef.current.update(options);
    }
  }, [mode, data, size, level, dark, light, dotType, margin, logo]);

  // 识别模式：选中图片后自动识别
  const queue = useImageQueue({ initialFiles, enablePaste: mode === 'scan' });
  useEnsurePreview(queue);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const current = queue.current;
  const currentId = current?.id;
  const currentFile = current?.file;
  const currentName = current?.name;

  useEffect(() => {
    if (mode !== 'scan' || !currentId || !currentFile) return;
    let alive = true;
    setScanning(true);
    setScan(null);
    void (async () => {
      try {
        const canvas = await decodeToCanvas(currentFile, currentName ?? '');
        if (!alive) return;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('无法读取像素');
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(image.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
        if (!alive) return;
        setScan({ id: currentId, text: found ? found.data : null, width: canvas.width, height: canvas.height });
      } catch (err) {
        if (!alive) return;
        setScan({ id: currentId, text: null, error: err instanceof Error ? err.message : String(err) });
      } finally {
        if (alive) setScanning(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [mode, currentId, currentFile, currentName]);

  const downloadQr = async (ext: 'png' | 'svg') => {
    if (!qrRef.current) return;
    const raw = await qrRef.current.getRawData(ext);
    if (raw instanceof Blob) downloadBlob(raw, `qrcode.${ext}`);
  };

  const copy = async (text: string) => {
    const ok = await copyText(text);
    toast.push(ok ? t('common.copied') : t('common.copyFailed'), ok ? 'ok' : 'error');
  };

  const params = (
    <>
      <ParamsSection title={t('qr.mode')}>
        <Segmented<QrMode>
          ariaLabel={t('qr.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'generate', label: t('qr.modeGenerate') },
            { value: 'scan', label: t('qr.modeScan') },
          ]}
        />
      </ParamsSection>
      {mode === 'generate' ? (
        <>
          <ParamsSection title={t('qr.content')}>
            <Field label={t('qr.data')} htmlFor="qr-data">
              <textarea
                id="qr-data"
                className="input textarea"
                rows={3}
                placeholder={t('qr.dataPlaceholder')}
                value={data}
                onChange={(event) => setData(event.target.value)}
              />
            </Field>
            {!data.trim() ? <Note tone="warn">{t('qr.needData')}</Note> : null}
          </ParamsSection>
          <ParamsSection title={t('qr.style')}>
            <Field label={t('qr.size')}>
              <Segmented<QrSize> ariaLabel={t('qr.size')} value={size} onChange={setSize} options={SIZES.map((value) => ({ value, label: `${value}px` }))} />
            </Field>
            <Field label={t('qr.level')} hint={t('qr.levelHint')}>
              <Segmented<ErrorCorrectionLevel>
                ariaLabel={t('qr.level')}
                value={level}
                onChange={setLevel}
                options={LEVELS.map((value) => ({ value, label: value }))}
              />
            </Field>
            <Field label={t('qr.dot')}>
              <Segmented<DotType>
                ariaLabel={t('qr.dot')}
                value={dotType}
                onChange={setDotType}
                wrap
                options={DOTS.map((value) => ({ value, label: t(`qr.dot.${value}` as I18nKey) }))}
              />
            </Field>
            <div className="color-pair">
              <Field label={t('qr.dark')}>
                <ColorField value={dark} onChange={setDark} />
              </Field>
              <Field label={t('qr.light')}>
                <ColorField value={light} onChange={setLight} />
              </Field>
            </div>
            <SliderRow label={t('qr.margin')} value={margin} min={0} max={8} onChange={setMargin} display={`${margin}`} />
            <Field label={t('qr.logo')} hint={t('qr.logoHint')}>
              <div className="logo-pick">
                {logo ? <img className="logo-pick-thumb" src={logo} alt="logo" /> : null}
                <button type="button" className="btn btn-outline btn-sm" onClick={() => logoInputRef.current?.click()}>
                  <Icon name="image" size={14} />
                  {logo ? t('wm.changeLogo') : t('qr.pickLogo')}
                </button>
                {logo ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLogo(null)}>
                    {t('common.remove')}
                  </button>
                ) : null}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = () => setLogo(String(reader.result));
                      reader.readAsDataURL(file);
                    }
                    event.target.value = '';
                  }}
                />
              </div>
            </Field>
            <Note>{t('qr.note')}</Note>
          </ParamsSection>
        </>
      ) : (
        <ParamsSection title={t('qr.scanTip')}>
          <Note>{t('qr.scanNote')}</Note>
        </ParamsSection>
      )}
    </>
  );

  const stage =
    mode === 'generate' ? (
      <div className="stage">
        <div className="stage-frame qr-stage">
          {data.trim() ? (
            <div className="qr-canvas" ref={previewRef} />
          ) : (
            <div className="collage-placeholder">
              <Icon name="qr" size={32} />
              <p>{t('qr.needData')}</p>
            </div>
          )}
        </div>
        {data.trim() ? (
          <div className="stage-info">
            <div className="stage-info-row">
              <span className="mono">
                {t('qr.previewInfo', { size: Number(size), level })}
              </span>
            </div>
          </div>
        ) : null}
      </div>
    ) : (
      <div className="stage">
        {!current ? (
          <StageEmpty onFiles={queue.addFiles} />
        ) : (
          <>
            <div className="stage-frame">
              <div className="stage-single qr-scan-img">
                <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
              </div>
              {scanning ? (
                <div className="stage-busy">
                  <span className="spinner spinner-lg" aria-hidden="true" />
                  <span>{t('qr.scanning')}</span>
                </div>
              ) : null}
            </div>
            {scan?.error ? <StageError message={scan.error} /> : null}
            {scan && !scanning ? (
              <div className="stage-info">
                {scan.text ? (
                  <>
                    <div className="stage-info-row">
                      <span className="mono">{t('qr.scanResult')}</span>
                      <span className="badge badge-ok">
                        <Icon name="check" size={12} />
                        {t('qr.found')}
                      </span>
                    </div>
                    <textarea className="input textarea code-input qr-output" rows={4} readOnly value={scan.text} />
                    <div className="row-actions">
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => void copy(scan.text ?? '')}>
                        <Icon name="copy" size={14} />
                        {t('common.copy')}
                      </button>
                    </div>
                  </>
                ) : (
                  <Note tone="warn">{t('qr.notFound')}</Note>
                )}
              </div>
            ) : null}
          </>
        )}
      </div>
    );

  const queuePanel =
    mode === 'generate' ? (
      <div className="queue">
        <div className="queue-head">
          <div className="queue-title">
            <span className="mono">{t('qr.export')}</span>
          </div>
        </div>
        <div className="queue-empty qr-export">
          <button type="button" className="btn btn-primary btn-block" disabled={!data.trim()} onClick={() => void downloadQr('png')}>
            <Icon name="download" size={16} />
            {t('qr.downloadPng')}
          </button>
          <button type="button" className="btn btn-outline btn-block" disabled={!data.trim()} onClick={() => void downloadQr('svg')}>
            <Icon name="download" size={16} />
            {t('qr.downloadSvg')}
          </button>
          <p className="queue-empty-text">{t('qr.exportHint')}</p>
        </div>
      </div>
    ) : (
      <FileQueue queue={queue} mode="select" />
    );

  return <ToolPage tool={TOOL_MAP.qr} params={params} stage={stage} queue={queuePanel} livePreview={false} />;
}
