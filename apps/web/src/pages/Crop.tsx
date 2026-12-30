import { useEffect, useRef, useState } from 'react';
import Cropper from 'cropperjs';
import 'cropperjs/dist/cropper.css';
import {
  centeredCropRect,
  cropCanvas,
  decodeToCanvas,
  detectFormat,
  encodeCanvas,
  extForFormat,
  formatBytes,
  replaceExtension,
} from '@oradraw/core';
import type { EncodeFormat, ProcessOutput } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, Segmented, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageEmpty, StageError, SavingsBadge } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue, type QueueItem } from '../lib/useImageQueue';
import { useToolRunner } from '../lib/runner';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { webRuntime } from '../lib/runtime';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

type RatioKey = 'free' | 'original' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16';
type CropFormat = 'original' | 'jpeg' | 'png' | 'webp';

function ratioNumber(key: RatioKey, width?: number, height?: number): number | null {
  if (key === 'free') return null;
  if (key === 'original') return width && height ? width / height : null;
  const [w, h] = key.split(':').map(Number);
  return w / h;
}

export default function CropPage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [ratioKey, setRatioKey] = usePersistedState<RatioKey>('crop.ratioKey', 'free');
  const [format, setFormat] = usePersistedState<CropFormat>('crop.format', 'original');
  const [quality, setQuality] = usePersistedState('crop.quality', 88);
  const [scale, setScale] = useState({ x: 1, y: 1 });

  const queue = useImageQueue({ initialFiles });
  const ensurePreview = useEnsurePreview(queue);
  const current = queue.current;
  const src = current ? (current.previewUrl ?? current.url) : '';

  const hostRef = useRef<HTMLDivElement>(null);
  const cropperRef = useRef<Cropper | null>(null);
  const ratioRef = useRef(ratioKey);
  ratioRef.current = ratioKey;
  const currentRef = useRef(current);
  currentRef.current = current;
  const queueRef = useRef(queue);
  queueRef.current = queue;

  // 为没有尺寸信息 / 无法直接预览的输入（HEIC 等）生成 PNG 预览
  useEffect(() => {
    if (current && (!current.width || !current.height)) void ensurePreview(current);
  }, [current, current?.width, current?.height, ensurePreview]);

  // 创建 / 销毁 Cropper 实例（DOM 由 Cropper 接管，React 不渲染其内部节点）
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !src) return;
    let disposed = false;
    let cropper: Cropper | null = null;
    const img = document.createElement('img');
    img.src = src;
    img.alt = currentRef.current?.name ?? '';
    img.draggable = false;

    const init = () => {
      if (disposed || !img.naturalWidth) return;
      const cur = currentRef.current;
      const ratio = ratioNumber(ratioRef.current, cur?.width ?? img.naturalWidth, cur?.height ?? img.naturalHeight);
      host.replaceChildren(img);
      cropper = new Cropper(img, {
        viewMode: 1,
        dragMode: 'move',
        autoCropArea: 0.85,
        background: false,
        responsive: true,
        checkOrientation: true,
        guides: true,
        center: true,
        highlight: false,
        toggleDragModeOnDblclick: false,
        aspectRatio: ratio ?? NaN,
        ready: () => {
          if (disposed) return;
          cropperRef.current = cropper;
          setScale({ x: 1, y: 1 });
        },
      });
    };

    img.onload = init;
    img.onerror = () => {
      if (disposed) return;
      const cur = currentRef.current;
      if (cur) void ensurePreview(cur);
    };
    if (img.complete) init();

    return () => {
      disposed = true;
      if (cropper) cropper.destroy();
      cropperRef.current = null;
      host.replaceChildren();
    };
  }, [src, ensurePreview]);

  // 比例变化时同步给 Cropper
  useEffect(() => {
    const cropper = cropperRef.current;
    if (!cropper) return;
    const num = ratioNumber(ratioKey, current?.width, current?.height);
    try {
      cropper.setAspectRatio(num ?? NaN);
    } catch {
      // ignore
    }
  }, [ratioKey, current?.width, current?.height, src]);

  const flip = (axis: 'h' | 'v') => {
    const cropper = cropperRef.current;
    if (!cropper) return;
    const next = axis === 'h' ? { x: -scale.x, y: scale.y } : { x: scale.x, y: -scale.y };
    setScale(next);
    cropper.scale(next.x, next.y);
  };

  const rotate = (degree: number) => {
    cropperRef.current?.rotate(degree);
  };

  const processor = async (item: QueueItem): Promise<ProcessOutput> => {
    const inputFormat = detectFormat({ type: item.file.type, name: item.name });
    const outFormat: EncodeFormat =
      format === 'original'
        ? inputFormat === 'jpeg' || inputFormat === 'png' || inputFormat === 'webp'
          ? inputFormat
          : 'png'
        : format;

    let canvas: HTMLCanvasElement;
    const cropper = cropperRef.current;
    if (item.id === queueRef.current.currentId && cropper) {
      canvas = cropper.getCroppedCanvas({
        maxWidth: 16384,
        maxHeight: 16384,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        fillColor: outFormat === 'jpeg' ? '#ffffff' : 'transparent',
      });
      if (!canvas) throw new Error('无法生成裁剪结果');
    } else {
      const source = await decodeToCanvas(item.file, item.name);
      const cur = queueRef.current.current;
      const aspect = ratioNumber(ratioKey, cur?.width, cur?.height);
      const rect = centeredCropRect(source.width, source.height, aspect, 1);
      canvas = cropCanvas(source, rect);
    }

    const encoded = await encodeCanvas(canvas, outFormat, quality, webRuntime);
    return {
      files: [
        {
          name: replaceExtension(item.name, extForFormat(outFormat)),
          blob: encoded.blob,
          width: encoded.width,
          height: encoded.height,
        },
      ],
      inputSize: item.size,
      meta: { format: outFormat },
    };
  };

  const runner = useToolRunner(queue, processor);
  const busyRef = useRef(runner.busy);
  busyRef.current = runner.busy;

  const paramsKey = `${ratioKey}|${format}|${quality}`;
  const firstKey = useRef(paramsKey);
  const resetResults = queue.resetResults;
  useEffect(() => {
    if (firstKey.current === paramsKey) return;
    if (!busyRef.current) resetResults();
  }, [paramsKey, resetResults]);

  const ratioOptions: { value: RatioKey; label: string }[] = [
    { value: 'free', label: t('crop.free') },
    { value: 'original', label: t('crop.original') },
    { value: '1:1', label: '1:1' },
    { value: '4:3', label: '4:3' },
    { value: '3:4', label: '3:4' },
    { value: '16:9', label: '16:9' },
    { value: '9:16', label: '9:16' },
  ];

  const outFile = current?.output?.files[0];

  const params = (
    <>
      <ParamsSection title={t('crop.ratio')}>
        <Segmented<RatioKey>
          ariaLabel={t('crop.ratio')}
          value={ratioKey}
          onChange={setRatioKey}
          wrap
          options={ratioOptions}
        />
      </ParamsSection>

      <ParamsSection title={t('crop.transform')}>
        <div className="btn-grid">
          <button type="button" className="btn btn-outline btn-sm" disabled={!current} onClick={() => rotate(-90)}>
            <Icon name="rotateL" size={15} />
            {t('crop.rotateL')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={!current} onClick={() => rotate(90)}>
            <Icon name="rotateR" size={15} />
            {t('crop.rotateR')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={!current} onClick={() => flip('h')}>
            <Icon name="flipH" size={15} />
            {t('crop.flipH')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={!current} onClick={() => flip('v')}>
            <Icon name="flipV" size={15} />
            {t('crop.flipV')}
          </button>
        </div>
      </ParamsSection>

      <ParamsSection title={t('crop.format')}>
        <Segmented<CropFormat>
          ariaLabel={t('crop.format')}
          value={format}
          onChange={setFormat}
          wrap
          options={[
            { value: 'original', label: t('crop.keepOriginal') },
            { value: 'jpeg', label: 'JPEG' },
            { value: 'png', label: 'PNG' },
            { value: 'webp', label: 'WebP' },
          ]}
        />
        <SliderRow
          label={t('crop.quality')}
          value={quality}
          min={1}
          max={100}
          onChange={setQuality}
          display={`q ${quality}`}
          disabled={format === 'png'}
        />
        <Note>{t('crop.note')}</Note>
      </ParamsSection>
    </>
  );

  const stage = (
    <div className="stage crop-stage">
      {!current ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          <div className="cropper-frame">
            <div className="cropper-host" ref={hostRef} key={current.id} />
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
          {current.status === 'done' && current.output && outFile && current.outputUrls?.[0] ? (
            <div className="stage-info">
              <div className="stage-info-row">
                <span className="mono">{t('common.result')}</span>
                <span className="mono stage-file">
                  {outFile.name} · {outFile.width}×{outFile.height} · {formatBytes(outFile.blob.size)}
                </span>
                <SavingsBadge from={current.output.inputSize} to={outFile.blob.size} />
              </div>
              <div className="crop-result">
                <img src={current.outputUrls[0]} alt={t('common.result')} draggable={false} />
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.crop}
      params={params}
      stage={stage}
      queue={<FileQueue queue={queue} runner={runner} zipName="oradraw-cropped" />}
    />
  );
}
