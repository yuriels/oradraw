import type { SVGProps } from 'react';

const PATHS = {
  compress: (
    <>
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
      <path d="M9 9h6v6H9z" />
      <path d="M9.5 9.5L6 6M14.5 9.5L18 6M14.5 14.5L18 18M9.5 14.5L6 18" />
    </>
  ),
  resize: (
    <>
      <rect x="3" y="3" width="11" height="11" />
      <path d="M10 21h11V10M15 15l6-6M21 9h-4M21 9v4" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
    </>
  ),
  crop: <path d="M6 2v16h16M2 6h16v16" />,
  convert: <path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" />,
  picker: (
    <>
      <path d="M17 3l4 4-3 3-4-4 3-3z" />
      <path d="M14 6L5 15l-1 5 5-1 9-9" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3a9 9 0 100 18c1.6 0 2.2-1 2.2-2 0-1.2-1-2 0-3 .9-1 2.8-.8 4-1.8a9 9 0 00-6.2-11.2z" />
      <circle cx="8" cy="11.5" r="1" />
      <circle cx="12" cy="8" r="1" />
      <circle cx="16" cy="11.5" r="1" />
    </>
  ),
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />,
  download: <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M4 12.5l5 5L20 6.5" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" />
      <path d="M5 15V4h11" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M4 18l5-5 4 4 3-3 4 4" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  refresh: <path d="M20 11a8 8 0 10-2.3 6.3M20 4v7h-7" />,
  zip: (
    <>
      <rect x="4" y="3" width="16" height="18" />
      <path d="M10 3v4M14 7v4M10 11v4M14 15v3" />
    </>
  ),
  spark: <path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6z" />,
  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  rotateL: (
    <>
      <path d="M4 12a8 8 0 108-8H7" />
      <path d="M10 1L7 4l3 3" />
    </>
  ),
  rotateR: (
    <>
      <path d="M20 12a8 8 0 11-8-8h5" />
      <path d="M14 1l3 3-3 3" />
    </>
  ),
  flipH: <path d="M12 3v18M4 7v10l6-5-6-5zM20 7v10l-6-5 6-5z" />,
  flipV: <path d="M3 12h18M7 4h10l-5 6-5-6zM7 20h10l-5-6-5 6z" />,
  loader: <path d="M12 3a9 9 0 109 9" />,
  alert: <path d="M12 4l9 16H3L12 4zM12 10v4M12 17v.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7v.5" />
    </>
  ),
  chevronDown: <path d="M6 9l6 6 6-6" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
    </>
  ),
  center: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </>
  ),
  star: <path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3 1.3-6.2L3 9.5l6.3-.7L12 3z" />,
  watermark: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <path d="M7 8h10M12 8v9M9 17h6" />
    </>
  ),
  collage: (
    <>
      <rect x="3" y="3" width="18" height="8" />
      <rect x="3" y="13" width="8" height="8" />
      <rect x="13" y="13" width="8" height="8" />
    </>
  ),
  longImage: (
    <>
      <rect x="7" y="2" width="10" height="20" />
      <path d="M10 7h4M10 10h4M10 13h4" />
    </>
  ),
  diff: <path d="M12 3v18M7 7l-4 5 4 5M17 7l4 5-4 5" />,
  gif: (
    <>
      <rect x="2" y="4" width="20" height="16" />
      <path d="M7 9H5v6h2v-2H6M10 9v6M13 15V9h3M13 12h2" />
    </>
  ),
  svg: (
    <>
      <rect x="3" y="3" width="5" height="5" />
      <rect x="16" y="16" width="5" height="5" />
      <path d="M8 5.5h6a4 4 0 014 4V16" />
    </>
  ),
  ico: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <circle cx="12" cy="10" r="2.5" />
      <path d="M7 18c1-3 3-4 5-4s4 1 5 4" />
    </>
  ),
  base64: <path d="M8 7l-4 5 4 5M16 7l4 5-4 5M13 5l-2 14" />,
  qr: (
    <>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <path d="M14 14h3v3h-3zM18 18h3v3h-3zM18 14h3M14 20h2M20 20h1" />
    </>
  ),
  ocr: (
    <>
      <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" />
      <path d="M8 9h8M8 13h8M8 17h4" />
    </>
  ),
  pdf: (
    <>
      <path d="M6 2h8l4 4v16H6z" />
      <path d="M14 2v4h4M9 13h6M9 17h6" />
    </>
  ),
  exif: (
    <>
      <rect x="4" y="3" width="16" height="18" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  file: (
    <>
      <path d="M6 2h8l4 4v16H6z" />
      <path d="M14 2v4h4" />
    </>
  ),
  aiCutout: (
    <>
      <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" />
      <circle cx="12" cy="9.5" r="3" />
      <path d="M6.5 18.5c1-3 3-4.5 5.5-4.5s4.5 1.5 5.5 4.5" />
    </>
  ),
  aiUpscale: (
    <>
      <rect x="3" y="12" width="8" height="7" />
      <path d="M15 19h6v-7M17 14l1.5-2 1.5 2" />
      <path d="M5 8l2-2 2 2M7 6v4" />
    </>
  ),
  glass: (
    <>
      <path d="M12 3c3.4 4.1 6 7.3 6 10.6a6 6 0 11-12 0C6 10.3 8.6 7.1 12 3z" />
      <path d="M9.2 14.2a2.9 2.9 0 002.8 2.8" />
    </>
  ),
  neu: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  filters: (
    <>
      <path d="M4 6h8M16 6h4M4 12h4M12 12h8M4 18h10M18 18h2" />
      <circle cx="14" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="16" cy="18" r="2" />
    </>
  ),
  mosaic: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <rect x="6" y="6" width="5" height="5" />
      <rect x="13" y="6" width="5" height="5" />
      <rect x="6" y="13" width="5" height="5" />
      <rect x="13" y="13" width="5" height="5" />
    </>
  ),
  frame: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <rect x="7" y="7" width="10" height="10" />
      <path d="M5 5l2 2M19 5l-2 2M5 19l2-2M19 19l-2-2" />
    </>
  ),
  slice: (
    <>
      <rect x="5" y="2" width="14" height="20" />
      <path d="M3 9h3M8 9h3M13 9h3M18 9h3M3 15h4M9 15h2M13 15h4M19 15h2" />
    </>
  ),
  histogram: (
    <>
      <path d="M4 20V4M4 20h16" />
      <path d="M7 20v-5M10 20V9M13 20v-8M16 20V6M19 20v-4" />
    </>
  ),
  beauty: (
    <>
      <circle cx="12" cy="13" r="7" />
      <path d="M9 12v.5M15 12v.5M8.5 15.5c1 1.4 2.2 2.1 3.5 2.1s2.5-.7 3.5-2.1" />
      <path d="M18.5 2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
    </>
  ),
  heal: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M8 12h8M12 8v8" />
    </>
  ),
  localAdjust: (
    <>
      <path d="M4 20l5-1 10-10-4-4L5 15l-1 5z" />
      <path d="M13 7l4 4M14.5 5.5l4 4" />
    </>
  ),
  enhance: (
    <>
      <path d="M4 20L14 10" />
      <path d="M15 3l1 2.5 2.5 1-2.5 1L15 10l-1-2.5L11.5 6.5 14 5.5 15 3z" />
      <path d="M19 13l.7 1.8 1.8.7-1.8.7L19 18l-.7-1.8-1.8-.7 1.8-.7L19 13z" />
    </>
  ),
  perspective: (
    <>
      <path d="M6 5h12l3 14H3L6 5z" />
      <circle cx="6" cy="5" r="1.4" />
      <circle cx="18" cy="5" r="1.4" />
      <circle cx="3" cy="19" r="1.4" />
      <circle cx="21" cy="19" r="1.4" />
    </>
  ),
  idPhoto: (
    <>
      <rect x="3" y="5" width="18" height="14" />
      <circle cx="9" cy="11" r="2" />
      <path d="M6 16c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14 10h4M14 13h4" />
    </>
  ),
  bokeh: (
    <>
      <circle cx="10" cy="11" r="6" />
      <circle cx="17" cy="15" r="3" />
    </>
  ),
  productShot: (
    <>
      <rect x="6" y="8" width="12" height="12" />
      <path d="M9 8V5.5a3 3 0 016 0V8" />
      <path d="M3 21h18" />
    </>
  ),
  recolor: (
    <>
      <path d="M9 4c2.4 3 4.5 5.4 4.5 8a4.5 4.5 0 11-9 0C4.5 9.4 6.6 7 9 4z" />
      <path d="M14 14h6M17.5 11.5L20 14l-2.5 2.5" />
    </>
  ),
  liquify: (
    <>
      <path d="M3 7c3-2.6 6 2.6 9 0s6 2.6 9 0M3 12c3-2.6 6 2.6 9 0s6 2.6 9 0M3 17c3-2.6 6 2.6 9 0s6 2.6 9 0" />
    </>
  ),
  colorMatch: (
    <>
      <rect x="3" y="4" width="10" height="10" />
      <rect x="11" y="10" width="10" height="10" />
      <path d="M17 3v3M15.5 4.5h3" />
    </>
  ),
  redEye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3.2" />
      <path d="M10.6 12.8h2.8" />
    </>
  ),
  annotate: (
    <>
      <path d="M4 20L18 6M18 6h-5M18 6v5" />
      <rect x="13" y="13" width="7" height="7" />
    </>
  ),
  duotone: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 010 18z" fill="currentColor" stroke="none" />
    </>
  ),
  matte: (
    <>
      <path d="M4 20l5-1 10-10-3-3L6 16l-2 4z" />
      <path d="M4 4c2 2 2 4 0 6M8 2c1.6 1.6 1.6 3.4 0 5" />
    </>
  ),
  inpaint: (
    <>
      <path d="M4 15l8-8 5 5-8 8H7l-3-3z" />
      <path d="M11 9l5 5M10 20h10" />
    </>
  ),
  clarity: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
      <path d="M10.5 7.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
    </>
  ),
  colorize: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 010 17z" fill="currentColor" stroke="none" />
      <path d="M12 8v8M8.5 12h7" />
    </>
  ),
  anime: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8 10l1 1.5L10 10M14 10l1 1.5L16 10M8.5 15c1 1.3 2.2 1.8 3.5 1.8s2.5-.5 3.5-1.8" />
      <path d="M19 2.5l.6 1.6 1.6.6-1.6.6L19 6.9l-.6-1.6-1.6-.6 1.6-.6.6-1.6z" />
    </>
  ),
  restore: (
    <>
      <rect x="3" y="5" width="18" height="14" />
      <circle cx="8" cy="10" r="1.2" />
      <path d="M4 17l5-4 3.5 2.5L16 12l4 4" />
      <path d="M16 2l2 2 2-2" />
    </>
  ),
  curves: (
    <>
      <path d="M4 20V4M4 20h16" />
      <path d="M4 18c5 0 6-8 10-9s5-3 6-5" />
      <circle cx="9.5" cy="14" r="1.3" />
      <circle cx="15.5" cy="8.5" r="1.3" />
    </>
  ),
  whiteBalance: (
    <>
      <circle cx="9" cy="12" r="6" />
      <circle cx="15" cy="12" r="6" />
      <path d="M12 6.2v11.6" />
    </>
  ),
  hsl: (
    <>
      <circle cx="7" cy="8" r="2.4" />
      <circle cx="17" cy="8" r="2.4" />
      <circle cx="12" cy="17" r="2.4" />
      <path d="M9.4 8h5.2M8.4 10l2.5 4.8M15.6 10L13.1 14.8" />
    </>
  ),
  vignette: (
    <>
      <rect x="3" y="4" width="18" height="16" />
      <rect x="7" y="8" width="10" height="8" />
      <path d="M3 4l4 4M21 4l-4 4M3 20l4-4M21 20l-4-4" />
      <circle cx="5" cy="14" r=".7" fill="currentColor" stroke="none" />
      <circle cx="19" cy="11" r=".7" fill="currentColor" stroke="none" />
    </>
  ),
  glow: (
    <>
      <circle cx="12" cy="12" r="3.6" />
      <circle cx="12" cy="12" r="8.6" strokeDasharray="2.4 3.4" />
      <path d="M12 1.8v1.8M12 20.4v1.8M1.8 12h1.8M20.4 12h1.8" />
    </>
  ),
  mockup: (
    <>
      <rect x="3" y="5" width="18" height="14" />
      <path d="M3 9h18" />
      <circle cx="6" cy="7" r=".8" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="7" r=".8" fill="currentColor" stroke="none" />
      <path d="M1.5 21h21" />
    </>
  ),
  motionBlur: (
    <>
      <path d="M3 8h12M3 12h18M3 16h9" />
      <path d="M13 6l5 2-5 2M18 10l5 2-5 2M9 14l4 2-4 2" />
    </>
  ),
  art: (
    <>
      <path d="M4 20l3-9 9-9 4 4-9 9-7 5z" />
      <path d="M12 6l4 4M14 18c2.5 0 4.5-1.5 5.5-4" />
      <circle cx="7" cy="16" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  pixelate: (
    <>
      <rect x="3" y="3" width="6" height="6" fill="currentColor" stroke="none" />
      <rect x="9" y="3" width="6" height="6" />
      <rect x="15" y="3" width="6" height="6" fill="currentColor" stroke="none" />
      <rect x="3" y="9" width="6" height="6" />
      <rect x="9" y="9" width="6" height="6" fill="currentColor" stroke="none" />
      <rect x="15" y="9" width="6" height="6" />
      <rect x="3" y="15" width="6" height="6" fill="currentColor" stroke="none" />
      <rect x="9" y="15" width="6" height="6" />
      <rect x="15" y="15" width="6" height="6" fill="currentColor" stroke="none" />
    </>
  ),
  contactSheet: (
    <>
      <rect x="3" y="3" width="18" height="18" />
      <rect x="6" y="6" width="5" height="4" />
      <rect x="13" y="6" width="5" height="4" />
      <rect x="6" y="13" width="5" height="4" />
      <rect x="13" y="13" width="5" height="4" />
    </>
  ),
  watermarkFrame: (
    <>
      <rect x="3" y="4" width="18" height="16" />
      <rect x="6" y="7" width="12" height="6.5" />
      <path d="M6 17h6M14.5 17h3.5" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  arrowUp: <path d="M12 20V4M6 10l6-6 6 6" />,
  arrowDown: <path d="M12 4v16M6 14l6 6 6-6" />,
  socialCrop: (
    <>
      <rect x="4" y="5" width="16" height="14" />
      <path d="M9 3v18M15 3v18M4 10h16" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  ascii: (
    <>
      <path d="M3 18L7 6l4 12M4.4 14h5.2" />
      <path d="M15 9l3 3-3 3M19 9l3 3-3 3" />
    </>
  ),
  duplicate: (
    <>
      <rect x="8" y="8" width="12" height="12" />
      <path d="M4 16V4h12" />
      <path d="M11.5 14l1.8 1.8 3.2-3.6" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 18, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
