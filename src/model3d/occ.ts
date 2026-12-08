import { importSTEP } from 'replicad';
import { StepError } from './stepData';

export interface ModelMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Line segment pairs: x1 y1 z1 x2 y2 z2 ... */
  edges: Float32Array;
  /** Overall size in mm along X, Y, Z. */
  size: [number, number, number];
}

/** The caller must have called replicad's `setOC` first. */
export async function meshStep(step: Blob): Promise<ModelMesh> {
  let shape: Awaited<ReturnType<typeof importSTEP>>;
  try {
    shape = await importSTEP(step);
  } catch {
    throw new StepError('format');
  }
  try {
    const mesh = shape.mesh();
    if (mesh.triangles.length === 0) throw new StepError('empty');
    const { width, height, depth } = shape.boundingBox;
    return {
      positions: new Float32Array(mesh.vertices),
      normals: new Float32Array(mesh.normals),
      indices: new Uint32Array(mesh.triangles),
      edges: new Float32Array(shape.meshEdges().lines),
      size: [width, height, depth],
    };
  } catch (error) {
    throw error instanceof StepError ? error : new StepError('empty');
  } finally {
    shape.delete();
  }
}
