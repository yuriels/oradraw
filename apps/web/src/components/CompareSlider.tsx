import { useRef, useState } from 'react';
import { useI18n } from '../i18n';

interface CompareSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeAlt?: string;
  afterAlt?: string;
}

/** 处理前后对比滑块：左侧显示原图，右侧显示结果。 */
export function CompareSlider({ beforeUrl, afterUrl, beforeAlt, afterAlt }: CompareSliderProps) {
  const { t } = useI18n();
  const [pos, setPos] = useState(50);
  const dragging = useRef(false);
  const frameRef = useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPos(Math.min(100, Math.max(0, pct)));
  };

  return (
    <div className="compare-wrap">
      <div
        ref={frameRef}
        className="compare"
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          updateFromClientX(event.clientX);
        }}
        onPointerMove={(event) => {
          if (dragging.current) updateFromClientX(event.clientX);
        }}
        onPointerUp={(event) => {
          dragging.current = false;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        <img className="compare-base" src={afterUrl} alt={afterAlt ?? t('common.result')} draggable={false} />
        <div className="compare-overlay" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          <img src={beforeUrl} alt={beforeAlt ?? t('common.original')} draggable={false} />
        </div>
        {pos > 7 ? <span className="compare-tag compare-tag-left">{t('common.original')}</span> : null}
        {pos < 93 ? <span className="compare-tag compare-tag-right">{t('common.result')}</span> : null}
        <div className="compare-handle" style={{ left: `${pos}%` }} aria-hidden="true">
          <span />
        </div>
      </div>
      <div className="compare-controls">
        <span className="mono">{t('common.compareHint')}</span>
        <input
          type="range"
          className="range compare-range"
          min={0}
          max={100}
          step={1}
          value={Math.round(pos)}
          aria-label={t('common.compareHint')}
          onChange={(event) => setPos(Number(event.target.value))}
        />
      </div>
    </div>
  );
}
