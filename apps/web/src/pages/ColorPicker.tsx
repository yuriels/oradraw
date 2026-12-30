import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import Pickr from '@simonwep/pickr';
import '@simonwep/pickr/dist/themes/monolith.min.css';
import { decodeToCanvas, describeColor, rgbToHex, samplePixel } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { FileQueue } from '../components/FileQueue';
import { DropZone } from '../components/DropZone';
import { StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { Note } from '../components/Fields';
import { useToast } from '../components/Toast';
import { useImageQueue } from '../lib/useImageQueue';
import { copyText } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

const MAX_DISP_W = 960;
const MAX_DISP_H = 600;
const MAG_PIXELS = 15;
const MAG_SIZE = 150;
const INITIAL_COLOR = '#14213d';

interface Source {
  canvas: HTMLCanvasElement;
  dispW: number;
  dispH: number;
}

interface Hover {
  sx: number;
  sy: number;
  hex: string;
  left: number;
  top: number;
}

interface PickrLikeColor {
  toHEXA(): { toString(): string };
}

function pickrHex(color: PickrLikeColor): string | null {
  try {
    const text = color.toHEXA().toString();
    const match = text.match(/([0-9a-fA-F]{6})/);
    return match ? `#${match[1].toLowerCase()}` : null;
  } catch {
    return null;
  }
}

function readableText(hex: string): string {
  const c = describeColor(hex).rgbArr;
  const lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return lum > 150 ? '#14213d' : '#ffffff';
}

export default function ColorPickerPage() {
  const { t } = useI18n();
  const toast = useToast();
  const queue = useImageQueue();

  const [color, setColor] = usePersistedState('color-picker.color', INITIAL_COLOR);
  const [history, setHistory] = usePersistedState<string[]>('color-picker.history', []);
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  const displayRef = useRef<HTMLCanvasElement>(null);
  const magRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pickrHostRef = useRef<HTMLDivElement>(null);
  const pickrRef = useRef<Pickr | null>(null);
  const colorRef = useRef(color);
  colorRef.current = color;
  const historyRef = useRef(history);
  historyRef.current = history;

  const current = queue.current;

  // 解码当前图片
  useEffect(() => {
    setSource(null);
    setHover(null);
    setLoadError(null);
    if (!current) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    decodeToCanvas(current.file, current.name)
      .then((canvas) => {
        if (cancelled) return;
        const scale = Math.min(3, MAX_DISP_W / canvas.width, MAX_DISP_H / canvas.height);
        const dispW = Math.max(1, Math.round(canvas.width * scale));
        const dispH = Math.max(1, Math.round(canvas.height * scale));
        setSource({ canvas, dispW, dispH });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [current]);

  // 把图片绘制到展示画布
  useEffect(() => {
    if (!source) return;
    const cv = displayRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(source.canvas, 0, 0, cv.width, cv.height);
  }, [source]);

  // 放大镜逐像素绘制
  useEffect(() => {
    if (!source || !hover) return;
    const mag = magRef.current;
    const ctx = mag?.getContext('2d');
    if (!mag || !ctx) return;
    const cell = mag.width / MAG_PIXELS;
    ctx.fillStyle = '#0b111e';
    ctx.fillRect(0, 0, mag.width, mag.height);
    const sctx = source.canvas.getContext('2d', { willReadFrequently: true });
    if (!sctx) return;
    const half = Math.floor(MAG_PIXELS / 2);
    const sx0 = hover.sx - half;
    const sy0 = hover.sy - half;
    const x0 = Math.max(0, sx0);
    const y0 = Math.max(0, sy0);
    const x1 = Math.min(source.canvas.width, sx0 + MAG_PIXELS);
    const y1 = Math.min(source.canvas.height, sy0 + MAG_PIXELS);
    if (x1 <= x0 || y1 <= y0) return;
    const img = sctx.getImageData(x0, y0, x1 - x0, y1 - y0);
    for (let y = 0; y < img.height; y += 1) {
      for (let x = 0; x < img.width; x += 1) {
        const i = (y * img.width + x) * 4;
        const a = img.data[i + 3] / 255;
        const r = Math.round(img.data[i] * a + 11 * (1 - a));
        const g = Math.round(img.data[i + 1] * a + 17 * (1 - a));
        const b = Math.round(img.data[i + 2] * a + 30 * (1 - a));
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect((x0 - sx0 + x) * cell, (y0 - sy0 + y) * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }, [hover, source]);

  const record = useCallback((hex: string) => {
    const value = hex.toLowerCase();
    setHistory((prev) => [value, ...prev.filter((c) => c !== value)].slice(0, 24));
  }, []);

  const commit = useCallback(
    (hex: string) => {
      const value = hex.toLowerCase();
      setColor(value);
      record(value);
      try {
        pickrRef.current?.addSwatch(value);
      } catch {
        // ignore
      }
    },
    [record],
  );

  // 初始化 Pickr 调色面板
  useEffect(() => {
    const host = pickrHostRef.current;
    if (!host) return;
    const pickr = Pickr.create({
      el: host,
      theme: 'monolith',
      default: colorRef.current,
      swatches: historyRef.current.slice(0, 8),
      components: {
        preview: true,
        opacity: false,
        hue: true,
        interaction: { hex: true, input: true, save: false, clear: false, rgba: false, hsla: false, hsva: false, cmyk: false },
      },
    });
    pickr.on('change', (c: unknown) => {
      const hex = pickrHex(c as PickrLikeColor);
      if (hex && hex !== colorRef.current) setColor(hex);
    });
    pickr.on('changestop', (c: unknown) => {
      const hex = pickrHex(c as PickrLikeColor);
      if (hex) record(hex);
    });
    pickrRef.current = pickr;
    return () => {
      try {
        pickr.destroy();
      } catch {
        // ignore
      }
      pickrRef.current = null;
    };
  }, [record]);

  // 外部改色（取色 / 历史 / 屏幕取色）时同步 Pickr
  useEffect(() => {
    const pickr = pickrRef.current;
    if (!pickr) return;
    const selected = pickrHex(pickr.getSelectedColor() as unknown as PickrLikeColor);
    if (selected !== color) {
      try {
        pickr.setColor(color, true);
      } catch {
        // ignore
      }
    }
  }, [color]);

  const handlePointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!source) return;
    const cv = displayRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const rect = cv.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * source.canvas.width);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * source.canvas.height);
    if (x < 0 || y < 0 || x >= source.canvas.width || y >= source.canvas.height) {
      setHover(null);
      return;
    }
    const px = samplePixel(source.canvas, x, y);
    if (!px) return;
    const hex = rgbToHex(px[0], px[1], px[2]);
    const stageRect = stage.getBoundingClientRect();
    const magH = MAG_SIZE + 34;
    let left = event.clientX - stageRect.left + 18;
    let top = event.clientY - stageRect.top - magH - 12;
    left = Math.max(6, Math.min(left, stageRect.width - MAG_SIZE - 6));
    if (top < 6) top = event.clientY - stageRect.top + 18;
    top = Math.max(6, Math.min(top, Math.max(6, stageRect.height - magH - 6)));
    setHover({ sx: x, sy: y, hex, left, top });
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!source) return;
    const cv = displayRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * source.canvas.width);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * source.canvas.height);
    const px = samplePixel(source.canvas, x, y);
    if (px) commit(rgbToHex(px[0], px[1], px[2]));
  };

  const screenSupported = typeof window !== 'undefined' && 'EyeDropper' in window;
  const pickScreen = async () => {
    const Ctor = (window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (!Ctor) return;
    try {
      const result = await new Ctor().open();
      commit(result.sRGBHex);
    } catch {
      toast.push(t('toast.eyedropperFail'));
    }
  };

  const formats = useMemo(() => describeColor(color), [color]);
  const copyValue = async (value: string) => {
    const ok = await copyText(value);
    toast.push(ok ? t('common.copied') : t('common.copyFailed'), ok ? 'ok' : 'error');
  };

  const rows: [string, string][] = [
    ['HEX', formats.hex],
    ['RGB', formats.rgb],
    ['HSL', formats.hsl],
    ['OKLCH', formats.oklch],
  ];

  const params = (
    <>
      <ParamsSection title={t('picker.current')}>
        <div className="color-current" style={{ background: color }} />
        <div className="copy-list">
          {rows.map(([label, value]) => (
            <button key={label} type="button" className="copy-row" onClick={() => void copyValue(value)} title={t('common.copy')}>
              <span className="mono copy-label">{label}</span>
              <span className="mono copy-value">{value}</span>
              <Icon name="copy" size={14} />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={!screenSupported}
          title={screenSupported ? undefined : t('picker.screenUnsupported')}
          onClick={() => void pickScreen()}
        >
          <Icon name="eye" size={15} />
          {t('picker.screen')}
        </button>
        {!screenSupported ? <p className="field-hint">{t('picker.screenUnsupported')}</p> : null}
      </ParamsSection>

      <ParamsSection title={t('picker.adjust')}>
        <div ref={pickrHostRef} className="pickr-host" />
      </ParamsSection>

      <ParamsSection title={t('picker.history')}>
        {history.length === 0 ? (
          <p className="field-hint">{t('picker.historyEmpty')}</p>
        ) : (
          <div className="history-grid">
            {history.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`history-swatch ${hex === color ? 'is-active' : ''}`}
                style={{ background: hex }}
                title={hex}
                aria-label={hex}
                onClick={() => commit(hex)}
              />
            ))}
          </div>
        )}
        {history.length > 0 ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistory([])}>
            <Icon name="trash" size={14} />
            {t('picker.clearHistory')}
          </button>
        ) : null}
        <Note>{t('picker.note')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage picker-stage" ref={stageRef}>
      {!current ? (
        <div className="stage-empty">
          <DropZone onFiles={queue.addFiles} />
        </div>
      ) : loading ? (
        <div className="stage-loading">
          <span className="spinner" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <StageError message={loadError} />
      ) : source ? (
        <div className="picker-canvas-wrap">
          <canvas
            ref={displayRef}
            width={source.dispW}
            height={source.dispH}
            className="picker-canvas"
            onPointerMove={handlePointer}
            onPointerDown={handlePointer}
            onPointerLeave={() => setHover(null)}
            onClick={handleCanvasClick}
          />
          <p className="mono picker-hint">{t('picker.hover')}</p>
        </div>
      ) : null}

      {source && hover ? (
        <div className="magnifier" style={{ left: hover.left, top: hover.top }} aria-hidden="true">
          <canvas ref={magRef} width={MAG_SIZE} height={MAG_SIZE} />
          <span className="magnifier-cross" />
          <div className="magnifier-hex mono" style={{ background: hover.hex, color: readableText(hover.hex) }}>
            <span>{hover.hex.toUpperCase()}</span>
            <span>
              {hover.sx},{hover.sy}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );

  return <ToolPage tool={TOOL_MAP.picker} params={params} stage={stage} queue={<FileQueue queue={queue} mode="select" />} livePreview={false} />;
}
