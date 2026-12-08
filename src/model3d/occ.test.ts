// @vitest-environment node
import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opencascade from 'replicad-opencascadejs';
import { setOC } from 'replicad';
import { meshStep } from './occ';

const badCode = { code: expect.stringMatching(/^(format|empty)$/) };

describe('meshStep', () => {
  beforeAll(async () => {
    const wasmBinary = readFileSync(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
    setOC(await opencascade({ wasmBinary }));
  }, 60_000);

  it('meshes the plate', async () => {
    const m = await meshStep(new Blob([readFileSync('tests/fixtures/plate.step')]));
    expect(m.size.map(Math.round)).toEqual([60, 40, 10]);
    expect(m.indices.length).toBeGreaterThan(0);
    expect(m.positions.length).toBe(m.normals.length);
    expect(m.edges.length).toBeGreaterThan(0);
    expect(m.edges.length % 6).toBe(0);
  });
  it('rejects a broken file', async () =>
    await expect(meshStep(new Blob(['ISO-10303-21;\ngarbage']))).rejects.toMatchObject(badCode));
  it('rejects a file with no geometry', async () =>
    await expect(meshStep(new Blob(['ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;']))).rejects.toMatchObject(badCode));
});
