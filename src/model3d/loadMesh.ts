import type { FlatPattern } from '../drawing/unfold';
import type { ModelMesh } from './occ';
import type { DrawingGeometry, SectionGeometry } from '../drawing/geometry';
import type { Axis, Steps } from '../drawing/extraViews';
import { StepError, type StepErrorCode } from './stepData';

/** One worker per load, so cancelling really stops the computation and frees its memory. */
export const loadMesh = (bytes: Uint8Array) => run<ModelMesh>(bytes, 'mesh');
export const loadDrawing = (bytes: Uint8Array) => run<DrawingGeometry>(bytes, 'drawing');
export const loadExploded = (parts: { bytes: Uint8Array; offset: [number, number, number] }[]) =>
  run<[number, number][][]>(new Uint8Array(), 'exploded', undefined, parts);
export const loadFlat = (bytes: Uint8Array, k: number) => run<FlatPattern | null>(bytes, 'flat', undefined, undefined, k);
export const loadSection = (bytes: Uint8Array, axis: Axis, at: number, half?: boolean, steps?: Steps) => run<SectionGeometry>(bytes, 'section', { axis, at, half, steps });

function run<T>(
  bytes: Uint8Array, want: 'mesh' | 'drawing' | 'section' | 'exploded' | 'flat', cut?: { axis: Axis; at: number; half?: boolean; steps?: Steps },
  parts?: { bytes: Uint8Array; offset: [number, number, number] }[],
  k?: number,
): { result: Promise<T>; cancel(): void } {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let reject: (reason: unknown) => void = () => {};
  const result = new Promise<T>((resolve, fail) => {
    reject = fail;
    worker.onmessage = (event: MessageEvent<{ result?: T; error?: StepErrorCode }>) => {
      worker.terminate();
      if (event.data.result) resolve(event.data.result);
      else fail(new StepError(event.data.error ?? 'format'));
    };
    worker.onerror = () => {
      worker.terminate();
      fail(new StepError('format'));
    };
    worker.postMessage({ bytes, want, cut, parts, k });
  });
  return {
    result,
    cancel: () => {
      worker.terminate();
      reject(new DOMException('cancelled', 'AbortError'));
    },
  };
}
