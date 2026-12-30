import { useRef, useState, type DragEvent } from 'react';
import { filterImageFiles } from '../lib/handoff';
import { useI18n } from '../i18n';
import { Icon } from './Icon';

const ACCEPT = 'image/*,.heic,.heif,.avif,.svg';

interface DropZoneProps {
  onFiles: (files: File[]) => void;
  title?: string;
  hint?: string;
  compact?: boolean;
  className?: string;
}

export function DropZone({ onFiles, title, hint, compact = false, className = '' }: DropZoneProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    const files = filterImageFiles(event.dataTransfer.files);
    if (files.length > 0) onFiles(files);
  };

  return (
    <div
      className={`dropzone ${dragging ? 'is-drag' : ''} ${compact ? 'is-compact' : ''} ${className}`}
      role="button"
      tabIndex={0}
      aria-label={title ?? t('common.dropHere')}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={(event) => {
        event.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        event.preventDefault();
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <span className="dropzone-icon">
        <Icon name="upload" size={compact ? 20 : 26} />
      </span>
      <span className="dropzone-title">{title ?? t('common.dropHere')}</span>
      <span className="dropzone-hint">{hint ?? t('common.dropHint')}</span>
      <span className="dropzone-corners" aria-hidden="true" />
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          const files = filterImageFiles(event.target.files);
          if (files.length > 0) onFiles(files);
          event.target.value = '';
        }}
      />
    </div>
  );
}
