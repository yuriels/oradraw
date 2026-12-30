import { useCallback, useEffect, useRef, useState } from 'react';
import { baseNameOf, decodeToCanvas, extractPalette } from '@oradraw/core';
import type { PaletteEntry } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Field, Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { DropZone } from '../components/DropZone';
import { StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { copyText, downloadBlob } from '../lib/download';
import { useI18n, type I18nKey } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

const QUALITIES: { value: number; labelKey: I18nKey }[] = [
  { value: 2, labelKey: 'palette.qHigh' },
  { value: 5, labelKey: 'palette.qStandard' },
  { value: 10, labelKey: 'palette.qFast' },
];

function paletteCss(entries: PaletteEntry[]): string {
  const lines = entries.map((entry, index) => `  --palette-${index + 1}: ${entry.hex}; /* ${Math.round(entry.ratio * 100)}% */`);
  return `:root {\n${lines.join('\n')}\n}`;
}

function paletteJson(entries: PaletteEntry[]): string {
  return JSON.stringify(
    entries.map((entry) => ({ hex: entry.hex, rgb: entry.rgb, ratio: Math.round(entry.ratio * 1000) / 1000 })),
    null,
    2,
  );
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) result = result.slice(0, -1);
  return `${result}…`;
}

/** 生成 1200×630 的配色色卡 PNG（溯风：冷纸底、墨蓝文字、细网格线）。 */
function renderPaletteCard(entries: PaletteEntry[], title: string): Promise<Blob | null> {
  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);

  ctx.fillStyle = '#eef0f3';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(20, 33, 61, 0.07)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0c8795';
  ctx.fillRect(64, 52, 14, 14);
  ctx.fillStyle = '#14213d';
  ctx.font = '700 20px "Courier New", monospace';
  ctx.fillText('ORADRAW · PALETTE', 90, 66);

  ctx.font = '700 46px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText(fitText(ctx, title, W - 128), 64, 140);

  const n = entries.length;
  const marginX = 64;
  const gap = n > 8 ? 6 : 10;
  const top = 190;
  const blockH = 270;
  const slotW = (W - marginX * 2 - gap * (n - 1)) / n;

  entries.forEach((entry, index) => {
    const x = marginX + index * (slotW + gap);
    ctx.fillStyle = entry.hex;
    ctx.fillRect(x, top, slotW, blockH);
    ctx.strokeStyle = 'rgba(20, 33, 61, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, top + 0.5, slotW - 1, blockH - 1);
    const fontSize = Math.max(12, Math.min(22, Math.floor(slotW / 5.2)));
    ctx.fillStyle = '#14213d';
    ctx.font = `700 ${fontSize}px "Courier New", monospace`;
    ctx.fillText(entry.hex.toUpperCase(), x, top + blockH + 36);
    ctx.fillStyle = '#667289';
    ctx.font = `600 ${Math.max(11, fontSize - 5)}px "Courier New", monospace`;
    ctx.fillText(`${Math.round(entry.ratio * 100)}%`, x, top + blockH + 62);
  });

  ctx.fillStyle = '#667289';
  ctx.font = '600 18px "Courier New", monospace';
  ctx.fillText('LOCAL · WASM · NO UPLOAD', 64, H - 40);
  ctx.fillStyle = '#f0de45';
  ctx.fillRect(W - 82, H - 58, 18, 18);
  ctx.strokeStyle = '#14213d';
  ctx.lineWidth = 2;
  ctx.strokeRect(W - 82, H - 58, 18, 18);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export default function PalettePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [count, setCount] = usePersistedState('palette.count', 6);
  const [quality, setQuality] = usePersistedState('palette.quality', 5);
  const [palettes, setPalettes] = useState<Record<string, PaletteEntry[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [extractingAll, setExtractingAll] = useState(false);

  const queue = useImageQueue({ initialFiles });
  const tokensRef = useRef<Record<string, number>>({});
  const current = queue.current;

  const extract = useCallback(
    async (item: QueueItem): Promise<void> => {
      const token = (tokensRef.current[item.id] ?? 0) + 1;
      tokensRef.current[item.id] = token;
      setBusyId(item.id);
      try {
        const canvas = await decodeToCanvas(item.file, item.name);
        const entries = extractPalette(canvas, count, quality);
        if (tokensRef.current[item.id] !== token) return;
        setPalettes((prev) => ({ ...prev, [item.id]: entries }));
        setErrors((prev) => {
          if (!(item.id in prev)) return prev;
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      } catch (err) {
        if (tokensRef.current[item.id] !== token) return;
        const message = err instanceof Error ? err.message : String(err);
        setErrors((prev) => ({ ...prev, [item.id]: message }));
      } finally {
        setBusyId((prev) => (prev === item.id ? null : prev));
      }
    },
    [count, quality],
  );

  // 参数变化时清空旧配色
  useEffect(() => {
    setPalettes({});
    setErrors({});
  }, [count, quality]);

  // 选中图片或参数变化后自动提取当前图片
  const currentId = current?.id;
  const currentFile = current?.file;
  useEffect(() => {
    if (!current || !currentFile) return;
    void extract(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, currentFile, extract]);

  const extractAll = async () => {
    if (extractingAll) return;
    setExtractingAll(true);
    try {
      for (const item of queue.items) {
        // eslint-disable-next-line no-await-in-loop
        await extract(item);
      }
    } finally {
      setExtractingAll(false);
    }
  };

  const copyWithToast = async (text: string, okMessage: string) => {
    const ok = await copyText(text);
    toast.push(ok ? okMessage : t('common.copyFailed'), ok ? 'ok' : 'error');
  };

  const entries = current ? palettes[current.id] : undefined;

  const downloadCard = async () => {
    if (!current || !entries || entries.length === 0) return;
    const blob = await renderPaletteCard(entries, baseNameOf(current.name));
    if (!blob) return;
    downloadBlob(blob, `${baseNameOf(current.name)}_palette.png`);
    toast.push(t('toast.cardSaved'), 'ok');
  };

  const params = (
    <ParamsSection title={t('palette.count')}>
      <SliderRow label={t('palette.count')} value={count} min={2} max={10} onChange={setCount} display={`${count}`} />
      <Field label={t('palette.quality')}>
        <Segmented<string>
          ariaLabel={t('palette.quality')}
          value={String(quality)}
          onChange={(value) => setQuality(Number(value))}
          options={QUALITIES.map((q) => ({ value: String(q.value), label: t(q.labelKey) }))}
        />
      </Field>
      <div className="btn-col">
        <button type="button" className="btn btn-primary" disabled={!current || busyId === current.id} onClick={() => current && void extract(current)}>
          <Icon name="refresh" size={15} />
          {t('palette.extract')}
        </button>
        <button type="button" className="btn btn-outline" disabled={queue.items.length === 0 || extractingAll} onClick={() => void extractAll()}>
          <Icon name="palette" size={15} />
          {extractingAll ? t('common.processing') : t('palette.extractAll', { n: queue.items.length })}
        </button>
      </div>
      <Note>{t('palette.note')}</Note>
    </ParamsSection>
  );

  const stage = (
    <div className="stage palette-stage">
      {!current ? (
        <div className="stage-empty">
          <DropZone onFiles={queue.addFiles} />
        </div>
      ) : (
        <>
          <div className="palette-source">
            <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
            <div className="palette-source-meta">
              <span className="mono">
                {current.name}
                {current.width && current.height ? ` · ${current.width}×${current.height}` : ''}
              </span>
            </div>
          </div>

          {errors[current.id] ? <StageError message={errors[current.id]} /> : null}

          {entries && entries.length > 0 ? (
            <div className="palette-result">
              <div className="palette-head">
                <span className="mono">{t('palette.swatches', { n: entries.length })}</span>
                <div className="btn-row">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void copyWithToast(paletteCss(entries), t('toast.copiedCss'))}>
                    <Icon name="copy" size={14} />
                    {t('palette.copyCss')}
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void copyWithToast(paletteJson(entries), t('toast.copiedJson'))}>
                    <Icon name="copy" size={14} />
                    {t('palette.copyJson')}
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void downloadCard()}>
                    <Icon name="download" size={14} />
                    {t('palette.downloadCard')}
                  </button>
                </div>
              </div>
              <div className="swatch-grid">
                {entries.map((entry, index) => (
                  <button
                    key={`${entry.hex}-${index}`}
                    type="button"
                    className="swatch"
                    title={`${entry.hex} · ${t('common.copy')}`}
                    onClick={() => void copyWithToast(entry.hex, t('common.copied'))}
                  >
                    <span className="swatch-color" style={{ background: entry.hex }} />
                    <span className="swatch-meta">
                      <span className="mono swatch-index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="mono swatch-hex">{entry.hex.toUpperCase()}</span>
                      <span className="mono swatch-ratio">{Math.round(entry.ratio * 100)}%</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : !errors[current.id] ? (
            <div className="stage-loading">
              <span className="spinner" aria-hidden="true" />
              <span className="mono">{t('common.processing')}</span>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return <ToolPage tool={TOOL_MAP.palette} params={params} stage={stage} queue={<FileQueue queue={queue} mode="select" />} livePreview={false} />;
}
