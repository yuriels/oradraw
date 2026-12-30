import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { centeredCropRect, clamp, type CropRect } from '@oradraw/core';

export interface CropView {
  /** 取景范围：1 = 尽可能大，0.15 = 很小一块 */
  zoom: number;
  /** 取景中心在源图中的归一化位置 */
  cx: number;
  cy: number;
}

export const DEFAULT_CROP_VIEW: CropView = { zoom: 1, cx: 0.5, cy: 0.5 };

interface GridCropperProps {
  src: string;
  imgWidth: number;
  imgHeight: number;
  /** 取景框宽高比（列数 / 行数） */
  aspect: number;
  rows: number;
  cols: number;
  view: CropView;
  onChange: (next: CropView) => void;
  onPreviewError?: () => void;
}

/** 宫格切图的交互式取景框：拖动移动、滚轮缩放，内部显示网格分割线。 */
export function GridCropper({ src, imgWidth, imgHeight, aspect, rows, cols, view, onChange, onPreviewError }: GridCropperProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = box.w > 0 && box.h > 0 && imgWidth > 0 && imgHeight > 0 ? Math.min(box.w / imgWidth, box.h / imgHeight) : 0;
  const dispW = imgWidth * scale;
  const dispH = imgHeight * scale;
  const offX = (box.w - dispW) / 2;
  const offY = (box.h - dispH) / 2;

  const crop: CropRect = centeredCropRect(imgWidth, imgHeight, aspect, view.zoom, view.cx, view.cy);
  const rect = {
    left: offX + crop.x * scale,
    top: offY + crop.y * scale,
    width: crop.width * scale,
    height: crop.height * scale,
  };

  const viewRef = useRef(view);
  viewRef.current = view;
  const cropRef = useRef(crop);
  cropRef.current = crop;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const drag = useRef<{ startX: number; startY: number; startCropX: number; startCropY: number } | null>(null);

  // 滚轮缩放（需要非 passive 监听才能阻止页面滚动）
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const v = viewRef.current;
      const nextZoom = clamp(v.zoom - Math.sign(event.deltaY) * 0.06, 0.15, 1);
      onChangeRef.current({ ...v, zoom: nextZoom });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (scaleRef.current <= 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const c = cropRef.current;
    drag.current = { startX: event.clientX, startY: event.clientY, startCropX: c.x, startCropY: c.y };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const s = scaleRef.current;
    if (!d || s <= 0) return;
    const c = cropRef.current;
    const nx = clamp(d.startCropX + (event.clientX - d.startX) / s, 0, Math.max(0, imgWidth - c.width));
    const ny = clamp(d.startCropY + (event.clientY - d.startY) / s, 0, Math.max(0, imgHeight - c.height));
    onChangeRef.current({
      zoom: viewRef.current.zoom,
      cx: (nx + c.width / 2) / imgWidth,
      cy: (ny + c.height / 2) / imgHeight,
    });
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div ref={boxRef} className="grid-stage">
      <img
        className="grid-stage-img"
        src={src}
        alt=""
        draggable={false}
        onError={onPreviewError}
        style={scale > 0 ? { left: offX, top: offY, width: dispW, height: dispH } : undefined}
      />
      <div
        ref={overlayRef}
        className="grid-crop"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {Array.from({ length: Math.max(0, cols - 1) }, (_, i) => (
          <span key={`v-${i}`} className="grid-line grid-line-v" style={{ left: `${((i + 1) / cols) * 100}%` }} />
        ))}
        {Array.from({ length: Math.max(0, rows - 1) }, (_, i) => (
          <span key={`h-${i}`} className="grid-line grid-line-h" style={{ top: `${((i + 1) / rows) * 100}%` }} />
        ))}
        {scale > 0 ? (
          <span className="grid-crop-size mono">
            {crop.width}×{crop.height}
          </span>
        ) : null}
      </div>
    </div>
  );
}
