import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { setOC } from 'replicad';
import { meshStep } from './occ';
import { StepError } from './stepData';

self.onmessage = async (event: MessageEvent<Uint8Array>) => {
  try {
    setOC(await opencascade({ locateFile: () => wasmUrl }));
    const mesh = await meshStep(new Blob([event.data as Uint8Array<ArrayBuffer>]));
    self.postMessage({ mesh }, {
      transfer: [mesh.positions.buffer, mesh.normals.buffer, mesh.indices.buffer, mesh.edges.buffer],
    });
  } catch (error) {
    console.error('STEP meshing failed', error);
    self.postMessage({ error: error instanceof StepError ? error.code : 'format' });
  }
};
