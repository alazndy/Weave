import type { ModelMesh } from './occ';
import type { DrawingGeometry } from '../drawing/geometry';
import { StepError, type StepErrorCode } from './stepData';

/** One worker per load, so cancelling really stops the computation and frees its memory. */
export const loadMesh = (bytes: Uint8Array) => run<ModelMesh>(bytes, 'mesh');
export const loadDrawing = (bytes: Uint8Array) => run<DrawingGeometry>(bytes, 'drawing');

function run<T>(bytes: Uint8Array, want: 'mesh' | 'drawing'): { result: Promise<T>; cancel(): void } {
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
    worker.postMessage({ bytes, want });
  });
  return {
    result,
    cancel: () => {
      worker.terminate();
      reject(new DOMException('cancelled', 'AbortError'));
    },
  };
}
