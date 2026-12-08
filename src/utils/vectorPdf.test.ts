// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { printSheetToPdf } from './vectorPdf';

describe('printSheetToPdf', () => {
  it('points the copy at its own patterns and clips, not at the hidden original', async () => {
    document.body.innerHTML = `<div id="src"><svg><pattern id="hatch"></pattern><clipPath id="clip"></clipPath>
      <path fill="url(#hatch)"/><g clip-path="url(#clip)"></g></svg></div>`;
    let printed: Element | null = null;
    (window as any).electron = { printToPDF: vi.fn(async () => {
      printed = document.getElementById('pdf-print-root')!.cloneNode(true) as Element;
      return new Uint8Array();
    }) };
    await printSheetToPdf(document.getElementById('src')!, { widthMm: 10, heightMm: 10, pixelScale: 1 });
    const root = printed as unknown as Element;
    const pattern = root.querySelector('pattern')!.id, clip = root.querySelector('clipPath')!.id;
    expect(pattern).not.toBe('hatch');
    expect(root.querySelector('path')!.getAttribute('fill')).toBe(`url(#${pattern})`);
    expect(root.querySelector('g')!.getAttribute('clip-path')).toBe(`url(#${clip})`);
  });
});
