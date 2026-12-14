import opencascade from 'replicad-opencascadejs';
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import { setOC } from 'replicad';
import { meshStep } from './occ';
import { importSTEP, type Shape3D } from 'replicad';
import { unfold } from '../drawing/unfold';
import { drawingGeometry, explodedLines, sectionGeometry } from '../drawing/geometry';
import type { Axis, Steps } from '../drawing/extraViews';
import { StepError } from './stepData';

self.onmessage = async (event: MessageEvent<{ bytes: Uint8Array; want: 'mesh' | 'drawing' | 'section' | 'exploded' | 'flat'; k?: number; cut?: { axis: Axis; at: number; half?: boolean; steps?: Steps }; parts?: { bytes: Uint8Array; offset: [number, number, number] }[] }>) => {
  const { bytes, want, cut, parts, k } = event.data;
  try {
    setOC(await opencascade({ locateFile: () => wasmUrl }));
    if (want === 'exploded' && parts) {
      const shapes = [];
      for (const p of parts) shapes.push({ shape: await importSTEP(new Blob([p.bytes as Uint8Array<ArrayBuffer>])), offset: p.offset });
      self.postMessage({ result: explodedLines(shapes) });
      return;
    }
    const step = new Blob([bytes as Uint8Array<ArrayBuffer>]);
    if (want === 'drawing') {
      const shape = await importSTEP(step);
      self.postMessage({ result: drawingGeometry(shape) });
      return;
    }
    if (want === 'flat') {
      self.postMessage({ result: unfold(await importSTEP(step) as Shape3D, k ?? 0.44) });
      return;
    }
    if (want === 'section' && cut) {
      self.postMessage({ result: sectionGeometry(await importSTEP(step), cut.axis, cut.at, cut.half, cut.steps) });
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
