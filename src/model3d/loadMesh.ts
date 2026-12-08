import type { ModelMesh } from './occ';
import { StepError, type StepErrorCode } from './stepData';

/** One worker per load, so cancelling really stops the computation and frees its memory. */
export function loadMesh(bytes: Uint8Array): { result: Promise<ModelMesh>; cancel(): void } {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let reject: (reason: unknown) => void = () => {};
  const result = new Promise<ModelMesh>((resolve, fail) => {
    reject = fail;
    worker.onmessage = (event: MessageEvent<{ mesh?: ModelMesh; error?: StepErrorCode }>) => {
      worker.terminate();
      if (event.data.mesh) resolve(event.data.mesh);
      else fail(new StepError(event.data.error ?? 'format'));
    };
    worker.onerror = () => {
      worker.terminate();
      fail(new StepError('format'));
    };
    worker.postMessage(bytes);
  });
  return {
    result,
    cancel: () => {
      worker.terminate();
      reject(new DOMException('cancelled', 'AbortError'));
    },
  };
}
