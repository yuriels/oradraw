import { useEffect, useRef, useState } from 'react';

/** 量取舞台容器可用宽度，按图片比例算出预览框尺寸（用于在预览图上叠加交互层）。 */
export function useFitBox(srcW: number, srcH: number, maxHeightVh = 0.6) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const cw = Math.max(0, el.clientWidth - 24);
      const ch = Math.max(120, window.innerHeight * maxHeightVh);
      if (!srcW || !srcH || cw <= 0) {
        setBox({ w: 0, h: 0 });
        return;
      }
      const scale = Math.min(cw / srcW, ch / srcH);
      setBox({ w: Math.round(srcW * scale), h: Math.round(srcH * scale) });
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [srcW, srcH, maxHeightVh]);
  return { ref, box };
}
