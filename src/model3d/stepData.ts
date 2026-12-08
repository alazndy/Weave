export const MAX_STEP_BYTES = 50 * 1024 * 1024;

export type StepErrorCode = 'type' | 'size' | 'format' | 'empty';

export class StepError extends Error {
  constructor(public code: StepErrorCode) {
    super(code);
    this.name = 'StepError';
  }
}

export function checkStepFile(name: string, bytes: Uint8Array): void {
  if (!/\.(step|stp)$/i.test(name)) throw new StepError('type');
  if (bytes.length > MAX_STEP_BYTES) throw new StepError('size');
  if (!new TextDecoder().decode(bytes.subarray(0, 64)).trimStart().startsWith('ISO-10303-21')) throw new StepError('format');
}

/** Pipes bytes through a (de)compression stream and stops as soon as the output passes `limit`. */
async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // Small slices, each waiting for the reader: one big write would inflate everything before the limit is checked.
  const feed = async () => {
    for (let i = 0; i < bytes.length; i += 4096) await writer.write(bytes.subarray(i, i + 4096) as Uint8Array<ArrayBuffer>);
    await writer.close();
  };
  // Errors show up on the readable side; this promise only needs to not go unhandled.
  feed().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      writer.abort().catch(() => {});
      throw new StepError('size');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export async function packStep(bytes: Uint8Array): Promise<string> {
  const gz = await pipe(bytes, new CompressionStream('gzip'), Infinity);
  let binary = '';
  for (let i = 0; i < gz.length; i += 0x8000) binary += String.fromCharCode(...gz.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function unpackStep(step: string, limit = MAX_STEP_BYTES): Promise<Uint8Array> {
  try {
    const gz = Uint8Array.from(atob(step), c => c.charCodeAt(0));
    return await pipe(gz, new DecompressionStream('gzip'), limit);
  } catch (error) {
    throw error instanceof StepError ? error : new StepError('format');
  }
}
