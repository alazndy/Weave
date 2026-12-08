import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { setOC } from 'replicad';
import { meshStep } from './occ';
import { importSTEP } from 'replicad';
import { drawingGeometry } from '../drawing/geometry';
import { StepError } from './stepData';

self.onmessage = async (event: MessageEvent<{ bytes: Uint8Array; want: 'mesh' | 'drawing' }>) => {
  const { bytes, want } = event.data;
  try {
    setOC(await opencascade({ locateFile: () => wasmUrl }));
    const step = new Blob([bytes as Uint8Array<ArrayBuffer>]);
    if (want === 'drawing') {
      const shape = await importSTEP(step);
      self.postMessage({ result: drawingGeometry(shape) });
      return;
    }
    const mesh = await meshStep(step);
    self.postMessage({ result: mesh }, {
      transfer: [mesh.positions.buffer, mesh.normals.buffer, mesh.indices.buffer, mesh.edges.buffer],
    });
  } catch (error) {
    console.error('STEP processing failed', error);
    self.postMessage({ error: error instanceof StepError ? error.code : 'format' });
  }
};
