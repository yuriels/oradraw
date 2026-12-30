/// <reference lib="webworker" />
import { applyArtPixels, motionBlurPixels, pixelatePixels } from '@oradraw/core/creative';
import { applyCurvesPixels, applyHslPixels, applyVignetteGrainPixels, applyWhiteBalancePixels } from '@oradraw/core/grade';
import type {
  ArtOptions,
  CurvesOptions,
  HslOptions,
  MotionBlurOptions,
  PixelateOptions,
  VignetteGrainOptions,
  WhiteBalanceOptions,
} from '@oradraw/core';

type FilterRequest =
  | { id: number; kind: 'art'; buffer: ArrayBuffer; width: number; height: number; options: Partial<ArtOptions> }
  | { id: number; kind: 'motion-blur'; buffer: ArrayBuffer; width: number; height: number; options: Partial<MotionBlurOptions> }
  | { id: number; kind: 'pixelate'; buffer: ArrayBuffer; width: number; height: number; options: Partial<PixelateOptions> }
  | { id: number; kind: 'curves'; buffer: ArrayBuffer; width: number; height: number; options: Partial<CurvesOptions> }
  | { id: number; kind: 'white-balance'; buffer: ArrayBuffer; width: number; height: number; options: Partial<WhiteBalanceOptions> }
  | { id: number; kind: 'hsl'; buffer: ArrayBuffer; width: number; height: number; options: Partial<HslOptions> }
  | { id: number; kind: 'vignette'; buffer: ArrayBuffer; width: number; height: number; options: Partial<VignetteGrainOptions> };

interface FilterResponse {
  id: number;
  ok: boolean;
  buffer?: ArrayBuffer;
  error?: string;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<FilterRequest>) => {
  const { id, kind, buffer, width, height, options } = event.data;
  try {
    const data = new Uint8ClampedArray(buffer);
    if (kind === 'art') applyArtPixels(data, width, height, options);
    else if (kind === 'motion-blur') motionBlurPixels(data, width, height, options);
    else if (kind === 'pixelate') pixelatePixels(data, width, height, options);
    else if (kind === 'curves') applyCurvesPixels(data, options);
    else if (kind === 'white-balance') applyWhiteBalancePixels(data, options as WhiteBalanceOptions);
    else if (kind === 'hsl') applyHslPixels(data, options);
    else applyVignetteGrainPixels(data, width, height, options);
    const response: FilterResponse = { id, ok: true, buffer: data.buffer as ArrayBuffer };
    ctx.postMessage(response, [data.buffer as ArrayBuffer]);
  } catch (err) {
    const response: FilterResponse = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
    ctx.postMessage(response);
  }
};
