import type { ReactNode } from 'react';
import { formatBytes } from '@oradraw/core';
import type { OutputFile } from '@oradraw/core';
import { useI18n } from '../i18n';
import { downloadBlob } from '../lib/download';
import { DropZone } from './DropZone';
import { Icon } from './Icon';

export function StageEmpty({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { t } = useI18n();
  return (
    <div className="stage-empty">
      <DropZone onFiles={onFiles} title={t('common.dropHere')} hint={t('common.dropHint')} />
    </div>
  );
}

export function StageError({ message }: { message: string }) {
  const { t } = useI18n();
  return (
    <div className="stage-error" role="alert">
      <Icon name="alert" size={20} />
      <div>
        <strong>{t('common.error')}</strong>
        <p>{message}</p>
      </div>
    </div>
  );
}

export function SavingsBadge({ from, to }: { from: number; to: number }) {
  const { t } = useI18n();
  if (from <= 0 || to === from) return null;
  const pct = Math.round((1 - to / from) * 100);
  if (pct >= 0) return <span className="badge badge-ok">{t('compress.save', { p: pct })}</span>;
  return <span className="badge badge-warn">{t('compress.grew', { p: -pct })}</span>;
}

export interface ChangeSide {
  bytes: number;
  width?: number | null;
  height?: number | null;
  /** 格式标签，例如 PNG / JPEG */
  format?: string;
}

function sideMeta(side: ChangeSide): string {
  const dims = side.width && side.height ? `${side.width}×${side.height}` : '';
  return [dims, side.format].filter(Boolean).join(' · ');
}

/** 处理前后体积与尺寸对照：原图（大小/尺寸/格式）→ 结果（大小/尺寸/格式）+ 增减比例。 */
export function ChangeSummary({ before, after }: { before: ChangeSide; after: ChangeSide }) {
  const { t } = useI18n();
  const pct = before.bytes > 0 && after.bytes !== before.bytes ? Math.round((1 - after.bytes / before.bytes) * 100) : null;
  return (
    <div className="change-summary">
      <div className="change-cell">
        <span className="mono change-label">{t('common.original')}</span>
        <strong className="mono change-bytes">{formatBytes(before.bytes)}</strong>
        <span className="mono change-sub">{sideMeta(before) || '—'}</span>
      </div>
      <span className="change-arrow" aria-hidden="true">
        <Icon name="arrowRight" size={16} />
      </span>
      <div className="change-cell is-after">
        <span className="mono change-label">{t('common.result')}</span>
        <strong className="mono change-bytes">{formatBytes(after.bytes)}</strong>
        <span className="mono change-sub">{sideMeta(after) || '—'}</span>
      </div>
      {pct !== null ? (
        <span className={`change-pct ${pct >= 0 ? 'is-ok' : 'is-warn'}`}>
          {pct >= 0 ? t('compress.save', { p: pct }) : t('compress.grew', { p: -pct })}
        </span>
      ) : null}
    </div>
  );
}

/** 结果文件行：文件名 + 可选附加信息 + 直接下载按钮。 */
export function ResultFileRow({ file, extra }: { file: OutputFile; extra?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="stage-info-row">
      <span className="mono stage-file">{file.name}</span>
      {extra}
      <button type="button" className="btn btn-outline btn-sm stage-download" onClick={() => downloadBlob(file.blob, file.name)}>
        <Icon name="download" size={14} />
        {t('common.download')}
      </button>
    </div>
  );
}
