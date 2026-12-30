import { useEffect, useRef, useState } from 'react';
import { baseNameOf, buildOutputFileName, formatBytes, zipOutputs } from '@oradraw/core';
import type { ImageQueue, QueueItem, QueueSortMode } from '../lib/useImageQueue';
import type { ToolRunner } from '../lib/runner';
import { BATCH_FORMATS, setBatchSettings, useBatchSettings } from '../lib/batch';
import { filterImageFiles } from '../lib/handoff';
import { downloadBlob } from '../lib/download';
import { useI18n, type I18nKey } from '../i18n';
import { useToast } from './Toast';
import { Icon } from './Icon';

const ACCEPT = 'image/*,.heic,.heif,.avif,.svg';

const TEMPLATE_PRESETS: { key: I18nKey; value: string }[] = [
  { key: 'batch.tpl.default', value: '' },
  { key: 'batch.tpl.nameIndex', value: '{name}_{index}' },
  { key: 'batch.tpl.dateName', value: '{date}_{name}' },
  { key: 'batch.tpl.nameTool', value: '{name}_{tool}' },
];

const SORT_OPTIONS: { mode: QueueSortMode; labelKey: I18nKey }[] = [
  { mode: 'name-asc', labelKey: 'batch.sort.nameAsc' },
  { mode: 'name-desc', labelKey: 'batch.sort.nameDesc' },
  { mode: 'size-asc', labelKey: 'batch.sort.sizeAsc' },
  { mode: 'size-desc', labelKey: 'batch.sort.sizeDesc' },
];

interface FileQueueProps {
  queue: ImageQueue;
  runner?: ToolRunner;
  mode?: 'process' | 'select';
  zipName?: string;
  canRun?: boolean;
  disabledReason?: string;
  runLabel?: string;
}

async function downloadItemOutput(item: QueueItem): Promise<void> {
  const output = item.output;
  if (!output) return;
  if (output.files.length === 1) {
    downloadBlob(output.files[0].blob, output.files[0].name);
    return;
  }
  const zip = await zipOutputs(output.files, `${baseNameOf(item.name)}_oradraw.zip`);
  downloadBlob(zip.blob, zip.name);
}

export function FileQueue({ queue, runner, mode = 'process', zipName = 'oradraw', canRun = true, disabledReason, runLabel }: FileQueueProps) {
  const { t } = useI18n();
  const toast = useToast();
  const batch = useBatchSettings();
  const inputRef = useRef<HTMLInputElement>(null);
  const [zipping, setZipping] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [sortMode, setSortMode] = useState<QueueSortMode | null>(null);
  const { items, currentId } = queue;

  const doneItems = items.filter((item) => item.status === 'done' && item.output);
  const processing = runner?.busy ?? false;
  const exampleName = items[0]?.name ?? 'photo.jpg';
  const exampleExt = batch.format === 'jpeg' ? 'jpg' : batch.format === 'webp' ? 'webp' : batch.format === 'avif' ? 'avif' : 'png';
  const example = buildOutputFileName(batch.nameTemplate, {
    originalName: exampleName,
    outputName: `${baseNameOf(exampleName)}_pixel.${exampleExt}`,
    index: 1,
    date: new Date(),
  });
  const batchFormatShort = batch.format === 'keep' ? t('batch.formatShort.keep') : batch.format.toUpperCase();
  const batchSummary = `${batch.nameTemplate.trim() || t('batch.default')} · ${batchFormatShort}`;

  // 快捷键：Ctrl / ⌘ + Enter 开始处理全部
  const runnerRef = useRef(runner);
  runnerRef.current = runner;
  const canRunRef = useRef(canRun);
  canRunRef.current = canRun;
  const countRef = useRef(items.length);
  countRef.current = items.length;
  useEffect(() => {
    if (mode !== 'process') return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== 'Enter') return;
      const active = runnerRef.current;
      if (!active || active.busy || countRef.current === 0 || !canRunRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      event.preventDefault();
      active.runAll();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  const downloadAll = async () => {
    if (zipping || doneItems.length === 0) return;
    setZipping(true);
    toast.push(t('toast.zipBuilding'));
    try {
      const files = doneItems.flatMap((item) => item.output?.files ?? []);
      const zip = await zipOutputs(files, `${zipName}-oradraw.zip`);
      downloadBlob(zip.blob, zip.name);
    } finally {
      setZipping(false);
    }
  };

  const statusText = (item: QueueItem): string => {
    if (item.status === 'processing') return t('common.processing');
    if (item.status === 'error') return item.error ?? t('common.error');
    if (item.status === 'done' && item.output) {
      const output = item.output;
      if (output.files.length > 1) {
        const total = output.files.reduce((sum, file) => sum + file.blob.size, 0);
        return `${t('common.outputs', { n: output.files.length })} · ${formatBytes(total)}`;
      }
      const size = output.files[0].blob.size;
      if (output.keptOriginal) return `${formatBytes(size)} · ${t('common.keptOriginal')}`;
      return `${formatBytes(output.inputSize)} → ${formatBytes(size)}`;
    }
    return t('common.idle');
  };

  return (
    <div className="queue">
      <div className="queue-head">
        <div className="queue-title">
          <span className="mono">{t('common.queue')}</span>
          <span className="queue-count">{items.length}</span>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => inputRef.current?.click()}>
          <Icon name="plus" size={14} />
          {t('common.addImages')}
        </button>
        {items.length > 0 ? (
          <button
            type="button"
            className="icon-btn queue-clear"
            title={t('common.clear')}
            aria-label={t('common.clear')}
            disabled={processing}
            onClick={queue.clear}
          >
            <Icon name="trash" size={15} />
          </button>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(event) => {
            const files = filterImageFiles(event.target.files);
            if (files.length > 0) queue.addFiles(files);
            event.target.value = '';
          }}
        />
      </div>

      {mode === 'process' && runner ? (
        <div className="queue-batch">
          <button
            type="button"
            className="queue-batch-toggle"
            aria-expanded={batchOpen}
            onClick={() => setBatchOpen((open) => !open)}
          >
            <Icon name="sliders" size={14} />
            <span>{t('batch.title')}</span>
            <span className="mono queue-batch-summary">{batchSummary}</span>
            <Icon name="chevronDown" size={14} className={batchOpen ? 'is-open' : ''} />
          </button>
          {batchOpen ? (
            <div className="queue-batch-panel">
              <label className="queue-batch-label" htmlFor="batch-template">
                {t('batch.template')}
              </label>
              <input
                id="batch-template"
                className="input queue-batch-input"
                type="text"
                maxLength={120}
                spellCheck={false}
                value={batch.nameTemplate}
                placeholder="{name}_{index}"
                onChange={(event) => setBatchSettings({ nameTemplate: event.target.value })}
              />
              <div className="chip-row queue-batch-chips">
                {TEMPLATE_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    className={`chip ${batch.nameTemplate === preset.value ? 'is-active' : ''}`}
                    aria-pressed={batch.nameTemplate === preset.value}
                    onClick={() => setBatchSettings({ nameTemplate: preset.value })}
                  >
                    {t(preset.key)}
                  </button>
                ))}
              </div>
              <p className="field-hint queue-batch-hint">
                {t('batch.templateHint')} <span className="mono">{t('batch.example', { name: example })}</span>
              </p>
              <div className="queue-batch-label">{t('batch.format')}</div>
              <div className="chip-row queue-batch-chips" role="group" aria-label={t('batch.format')}>
                {BATCH_FORMATS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`chip ${batch.format === value ? 'is-active' : ''}`}
                    aria-pressed={batch.format === value}
                    onClick={() => setBatchSettings({ format: value })}
                  >
                    {t(`batch.format.${value}` as I18nKey)}
                  </button>
                ))}
              </div>
              {batch.format !== 'keep' && batch.format !== 'png' ? (
                <div className="queue-batch-quality">
                  <span className="queue-batch-label">{t('filters.quality')}</span>
                  <input
                    type="range"
                    className="range"
                    min={1}
                    max={100}
                    value={batch.quality}
                    aria-label={t('filters.quality')}
                    onChange={(event) => setBatchSettings({ quality: Number(event.target.value) })}
                  />
                  <span className="mono">q {batch.quality}</span>
                </div>
              ) : null}
              <div className="queue-batch-label">{t('batch.sort')}</div>
              <div className="chip-row queue-batch-chips" role="group" aria-label={t('batch.sort')}>
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    className={`chip ${sortMode === opt.mode ? 'is-active' : ''}`}
                    aria-pressed={sortMode === opt.mode}
                    disabled={processing || items.length < 2}
                    onClick={() => {
                      setSortMode(opt.mode);
                      queue.sortItems(opt.mode);
                    }}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
              <p className="field-hint queue-batch-hint">{t('batch.note')}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="queue-empty">{t('common.queueHint')}</p>
      ) : (
        <ul className="queue-list">
          {items.map((item, index) => (
            <li
              key={item.id}
              className={`queue-item ${item.id === currentId ? 'is-active' : ''} status-${item.status}`}
            >
              <button type="button" className="queue-main" onClick={() => queue.select(item.id)} title={item.name}>
                <span className="queue-thumb">
                  <img src={item.url} alt="" loading="lazy" draggable={false} />
                </span>
                <span className="queue-info">
                  <span className="queue-name">{item.name}</span>
                  <span className="queue-meta mono">
                    {item.width && item.height ? `${item.width}×${item.height}` : '—'} · {formatBytes(item.size)}
                  </span>
                  {mode === 'process' ? (
                    <span className="queue-status">
                      {item.status === 'processing' ? <span className="spinner" aria-hidden="true" /> : null}
                      {item.status === 'done' ? <Icon name="check" size={12} /> : null}
                      {item.status === 'error' ? <Icon name="alert" size={12} /> : null}
                      <span>{statusText(item)}</span>
                    </span>
                  ) : null}
                </span>
              </button>
              <div className="queue-actions">
                {items.length > 1 ? (
                  <span className="queue-move-stack">
                    <button
                      type="button"
                      className="icon-btn queue-move"
                      title={t('common.moveUp')}
                      aria-label={t('common.moveUp')}
                      disabled={processing || index === 0}
                      onClick={() => queue.move(item.id, -1)}
                    >
                      <Icon name="arrowUp" size={12} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn queue-move"
                      title={t('common.moveDown')}
                      aria-label={t('common.moveDown')}
                      disabled={processing || index === items.length - 1}
                      onClick={() => queue.move(item.id, 1)}
                    >
                      <Icon name="arrowDown" size={12} />
                    </button>
                  </span>
                ) : null}
                {item.status === 'done' && item.outputUrls ? (
                  <button
                    type="button"
                    className="icon-btn"
                    title={t('common.download')}
                    aria-label={t('common.download')}
                    onClick={() => void downloadItemOutput(item)}
                  >
                    <Icon name="download" size={16} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="icon-btn"
                  title={t('common.remove')}
                  aria-label={t('common.remove')}
                  onClick={() => queue.remove(item.id)}
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {mode === 'process' && runner ? (
        <div className="queue-foot">
          {processing ? (
            <>
              <div className="queue-progress">
                <span className="spinner" aria-hidden="true" />
                <span>{t('common.progress', { a: runner.progress.done, b: runner.progress.total })}</span>
              </div>
              <button type="button" className="btn btn-outline" onClick={runner.cancel} disabled={runner.canceling}>
                {runner.canceling ? t('common.canceling') : t('common.cancel')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={items.length === 0 || !canRun}
                onClick={runner.runAll}
                title={canRun ? `${runLabel ?? t('common.startAll', { n: items.length })} · Ctrl / ⌘ + Enter` : disabledReason}
              >
                <Icon name="spark" size={16} />
                {runLabel ?? t('common.startAll', { n: items.length })}
              </button>
              {doneItems.length > 0 ? (
                <button type="button" className="btn btn-outline" onClick={() => void downloadAll()} disabled={zipping}>
                  <Icon name="zip" size={16} />
                  {t('common.downloadAll')}
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
