// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { MAX_STEP_BYTES, checkStepFile, packStep, unpackStep } from './stepData';

const ok = new TextEncoder().encode('ISO-10303-21;\nHEADER;');
const withCode = (code: string) => expect.objectContaining({ code });

describe('step data', () => {
  it('round trips', async () => expect(await unpackStep(await packStep(ok))).toEqual(ok));
  it('accepts a STEP file', () => expect(() => checkStepFile('a.STP', ok)).not.toThrow());
  it('rejects a wrong extension', () => expect(() => checkStepFile('a.stl', ok)).toThrow(withCode('type')));
  it('rejects non-STEP content', () => expect(() => checkStepFile('a.step', new TextEncoder().encode('hello'))).toThrow(withCode('format')));
  it('rejects a big file', () => expect(() => checkStepFile('a.step', new Uint8Array(MAX_STEP_BYTES + 1))).toThrow(withCode('size')));
  it('stops decompression at the limit', async () =>
    await expect(unpackStep(await packStep(new Uint8Array(2000)), 1000)).rejects.toMatchObject({ code: 'size' }));
  it('stops feeding the decompressor once past the limit, so a bomb is never inflated', async () => {
    const packed = await packStep(new Uint8Array(200 * 1024 * 1024)); // about 200 KB compressed, well past the stream buffers
    const Real = DecompressionStream;
    let fed = 0;
    vi.stubGlobal('DecompressionStream', class {
      readable: ReadableStream; writable: WritableStream;
      constructor(format: CompressionFormat) {
        const real = new Real(format);
        const tap = new TransformStream({ transform(chunk, out) { fed += chunk.length; out.enqueue(chunk); } });
        tap.readable.pipeTo(real.writable).catch(() => {});
        this.writable = tap.writable;
        this.readable = real.readable;
      }
    });
    await expect(unpackStep(packed, 1024 * 1024)).rejects.toMatchObject({ code: 'size' });
    vi.unstubAllGlobals();
    expect(fed).toBeLessThan(atob(packed).length);
  }, 60_000); // packing 200 MB is slow on Windows runners
  it('rejects broken base64', async () => await expect(unpackStep('%%%')).rejects.toMatchObject({ code: 'format' }));
  it('rejects data that is not gzip', async () => await expect(unpackStep(btoa('plain'))).rejects.toMatchObject({ code: 'format' }));
});
