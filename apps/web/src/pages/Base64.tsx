import { useEffect, useRef, useState } from 'react';
import { formatBytes, replaceExtension } from '@oradraw/core';
import type { ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { blobToDataUrl, copyText, downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type B64Mode = 'encode' | 'decode';
type WrapMode = 'dataurl' | 'raw';

interface B64Meta {
  text?: string;
}

const PREVIEW_LIMIT = 200_000;

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/json': 'json',
};

function sniffMime(bytes: Uint8Array): string {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b.length >= 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  const head = new TextDecoder('utf-8', { fatal: false }).decode(b.slice(0, 512)).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml';
  return 'application/octet-stream';
}

interface DecodeResult {
  url: string;
  blob: Blob;
  name: string;
  width?: number;
  height?: number;
  mime: string;
}

export default function Base64Page({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [mode, setMode] = usePersistedState<B64Mode>('base64.mode', 'encode');
  const [wrap, setWrap] = usePersistedState<WrapMode>('base64.wrap', 'dataurl');
  const [rawInput, setRawInput] = useState('');
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decoded, setDecoded] = useState<DecodeResult | null>(null);
  const decodedRef = useRef(decoded);
  decodedRef.current = decoded;
  useEffect(() => () => {
    if (decodedRef.current) URL.revokeObjectURL(decodedRef.current.url);
  }, []);

  const queue = useImageQueue({ initialFiles, enablePaste: mode === 'encode' });
  const optionsRef = useRef({ mode, wrap });
  optionsRef.current = { mode, wrap };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const dataUrl = await blobToDataUrl(item.file);
    const opts = optionsRef.current;
    const text = opts.wrap === 'raw' ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
    return {
      files: [
        {
          name: replaceExtension(item.name, 'txt'),
          blob: new Blob([text], { type: 'text/plain' }),
        },
      ],
      inputSize: item.size,
      meta: { text } satisfies B64Meta,
    };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  useEffect(() => {
    if (!busyRef.current) queue.resetResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wrap]);

  const copy = async (text: string, okKey: 'toast.copied' | 'toast.copiedBase64' = 'toast.copied') => {
    const ok = await copyText(text);
    toast.push(ok ? t(okKey) : t('common.copyFailed'), ok ? 'ok' : 'error');
  };

  const decode = () => {
    setDecodeError(null);
    const source = rawInput.trim();
    if (!source) {
      setDecodeError(t('b64.needInput'));
      return;
    }
    let mimeHint = '';
    let base64 = source;
    const dataMatch = /^data:([^;,]*)(;charset=[^;,]*)?(;base64)?,/i.exec(source);
    if (dataMatch) {
      mimeHint = (dataMatch[1] || '').toLowerCase();
      if (!dataMatch[3]) {
        // 非 base64 的 data URL（如 data:text/plain,hello）
        const text = decodeURIComponent(source.slice(dataMatch[0].length));
        const blob = new Blob([text], { type: mimeHint || 'text/plain' });
        const next: DecodeResult = { url: URL.createObjectURL(blob), blob, name: `decoded.${MIME_EXT[mimeHint] ?? 'txt'}`, mime: mimeHint || 'text/plain' };
        setDecoded((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return next;
        });
        return;
      }
      base64 = source.slice(dataMatch[0].length);
    }
    const cleaned = base64.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/_-]+=*$/.test(cleaned)) {
      setDecodeError(t('b64.decodeError'));
      return;
    }
    try {
      const normalized = cleaned.replace(/-/g, '+').replace(/_/g, '/');
      const binary = atob(normalized);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      const sniffed = sniffMime(bytes);
      const mime = sniffed !== 'application/octet-stream' ? sniffed : mimeHint || 'application/octet-stream';
      const blob = new Blob([bytes], { type: mime });
      const ext = MIME_EXT[mime] ?? 'bin';
      const next: DecodeResult = { url: URL.createObjectURL(blob), blob, name: `decoded.${ext}`, mime };
      if (mime.startsWith('image/')) {
        const img = new Image();
        img.onload = () => {
          setDecoded((prev) => (prev && prev.url === next.url ? { ...prev, width: img.naturalWidth, height: img.naturalHeight } : prev));
        };
        img.src = next.url;
      }
      setDecoded((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return next;
      });
    } catch {
      setDecodeError(t('b64.decodeError'));
    }
  };

  const current = queue.current;
  const meta = (current?.output?.meta ?? {}) as B64Meta;
  const text = meta.text ?? '';
  const displayText = text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT)}\n…` : text;
  const ratio = current && current.size > 0 ? Math.round((text.length / current.size) * 100) : 0;

  const params =
    mode === 'encode' ? (
      <>
        <ParamsSection title={t('b64.mode')}>
          <Segmented<B64Mode>
            ariaLabel={t('b64.mode')}
            value={mode}
            onChange={(value) => {
              setMode(value);
              setDecodeError(null);
            }}
            options={[
              { value: 'encode', label: t('b64.encode') },
              { value: 'decode', label: t('b64.decode') },
            ]}
          />
          <Segmented<WrapMode>
            ariaLabel={t('b64.wrap')}
            value={wrap}
            onChange={setWrap}
            options={[
              { value: 'dataurl', label: t('b64.dataUrl') },
              { value: 'raw', label: t('b64.raw') },
            ]}
          />
          <Note>{t('b64.noteEncode')}</Note>
        </ParamsSection>
      </>
    ) : (
      <>
        <ParamsSection title={t('b64.mode')}>
          <Segmented<B64Mode>
            ariaLabel={t('b64.mode')}
            value={mode}
            onChange={(value) => {
              setMode(value);
              setDecodeError(null);
            }}
            options={[
              { value: 'encode', label: t('b64.encode') },
              { value: 'decode', label: t('b64.decode') },
            ]}
          />
        </ParamsSection>
        <ParamsSection title={t('b64.decodeTitle')}>
          <textarea
            className="input textarea code-input"
            rows={8}
            spellCheck={false}
            placeholder={t('b64.decodePlaceholder')}
            value={rawInput}
            onChange={(event) => setRawInput(event.target.value)}
          />
          <button type="button" className="btn btn-primary btn-block" onClick={decode}>
            <Icon name="convert" size={16} />
            {t('b64.decodeBtn')}
          </button>
          {decodeError ? <Note tone="warn">{decodeError}</Note> : null}
          <Note>{t('b64.decodeNote')}</Note>
        </ParamsSection>
      </>
    );

  const stage =
    mode === 'encode' ? (
      <div className="stage">
        {!current ? (
          <StageEmpty onFiles={queue.addFiles} />
        ) : (
          <>
            <div className="stage-frame">
              <div className="stage-single b64-source">
                <img src={current.previewUrl ?? current.url} alt={current.name} draggable={false} />
              </div>
              {current.status === 'processing' ? (
                <div className="stage-busy">
                  <span className="spinner spinner-lg" aria-hidden="true" />
                  <span>{t('common.processing')}</span>
                </div>
              ) : null}
            </div>
            {current.status === 'error' ? <StageError message={current.error ?? ''} /> : null}
            {current.status === 'done' && current.output ? (
              <div className="stage-info">
                <div className="stage-info-row">
                  <span className="mono">{t('b64.preview')}</span>
                  <span className="mono">{t('b64.stats', { chars: text.length.toLocaleString(), p: ratio })}</span>
                </div>
                {text.length > PREVIEW_LIMIT ? <Note>{t('b64.truncated')}</Note> : null}
                <textarea className="input textarea code-input b64-output" rows={8} readOnly spellCheck={false} value={displayText} />
                <div className="row-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void copy(text)}>
                    <Icon name="copy" size={14} />
                    {t('b64.copyText')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => downloadBlob(current.output!.files[0].blob, current.output!.files[0].name)}
                  >
                    <Icon name="download" size={14} />
                    {t('b64.downloadTxt')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="stage-caption mono">
                {current.name} · {formatBytes(current.size)}
              </div>
            )}
          </>
        )}
      </div>
    ) : (
      <div className="stage">
        {!decoded ? (
          <div className="collage-placeholder">
            <Icon name="base64" size={32} />
            <p>{t('b64.decodeEmpty')}</p>
            {decodeError ? <StageError message={decodeError} /> : null}
          </div>
        ) : (
          <>
            <div className="stage-frame">
              <div className="stage-single b64-decoded">
                {decoded.mime.startsWith('image/') ? (
                  <img src={decoded.url} alt={decoded.name} draggable={false} />
                ) : (
                  <div className="b64-filecard">
                    <Icon name="file" size={36} />
                    <span className="mono">{decoded.mime}</span>
                  </div>
                )}
              </div>
            </div>
            <div className="stage-info">
              <div className="stage-info-row">
                <span className="mono">{t('b64.decoded')}</span>
                <span className="mono stage-file">
                  {decoded.name} · {formatBytes(decoded.blob.size)}
                  {decoded.width && decoded.height ? ` · ${decoded.width}×${decoded.height}` : ''}
                </span>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => downloadBlob(decoded.blob, decoded.name)}>
                  <Icon name="download" size={14} />
                  {t('common.download')}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );

  return (
    <ToolPage
      tool={TOOL_MAP.base64}
      params={params}
      stage={stage}
      queue={
        mode === 'encode' ? (
          <FileQueue queue={queue} runner={runner} zipName="oradraw-base64" />
        ) : (
          <div className="queue">
            <div className="queue-head">
              <div className="queue-title">
                <span className="mono">{t('b64.resultPanel')}</span>
              </div>
            </div>
            {decoded ? (
              <div className="queue-empty">
                <p className="mono">
                  {decoded.name}
                  <br />
                  {formatBytes(decoded.blob.size)} · {decoded.mime}
                </p>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadBlob(decoded.blob, decoded.name)}>
                  <Icon name="download" size={14} />
                  {t('common.download')}
                </button>
              </div>
            ) : (
              <p className="queue-empty">{t('b64.resultEmpty')}</p>
            )}
          </div>
        )
      }
    />
  );
}
