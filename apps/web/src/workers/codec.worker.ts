/// <reference lib="webworker" />
import { encodeLossyDirect } from '@oradraw/core/codecs';
import type { LossyFormat } from '@oradraw/core';

interface EncodeRequest {
  id: number;
  format: LossyFormat;
  buffer: ArrayBuffer;
  width: number;
  height: number;
  quality: number;
}

interface EncodeResponse {
  id: number;
  ok: boolean;
  buffer?: ArrayBuffer;
  error?: string;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<EncodeRequest>) => {
  const { id, format, buffer, width, height, quality } = event.data;
  try {
    const data = new ImageData(new Uint8ClampedArray(buffer), width, height);
    const out = await encodeLossyDirect(format, data, quality);
    const response: EncodeResponse = { id, ok: true, buffer: out.buffer };
    ctx.postMessage(response, [out.buffer]);
  } catch (err) {
    const response: EncodeResponse = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
    ctx.postMessage(response);
  }
};
