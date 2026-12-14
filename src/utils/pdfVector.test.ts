import { describe, it, expect } from 'vitest';
import { Recorder, groupText, toSvg, type VectorDoc, placePorts, togglePorts, turnDirection } from './pdfVector';

const record = (draw: (ctx: any) => void) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = new Recorder(100, 80);
  draw(r);
  return r.objects;
};

describe('Recorder', () => {
  it('turns each stroked piece into its own object, in page coordinates', () => {
    const objects = record(ctx => {
      ctx.save(); ctx.transform(2, 0, 0, 2, 10, 0); ctx.lineWidth = 1; ctx.strokeStyle = '#ff0000';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(10, 0); ctx.moveTo(0, 5); ctx.lineTo(10, 5); ctx.stroke(); ctx.restore();
    });
    expect(objects.map(o => o.d)).toEqual(['M10 0L30 0', 'M10 10L30 10']);
    expect(objects[0]).toMatchObject({ stroke: '#ff0000', width: 2, box: [10, 0, 30, 0] });
  });
  it('keeps a filled shape whole, holes included, and restores colours', () => {
    const objects = record(ctx => {
      ctx.fillStyle = '#000000'; ctx.save(); ctx.fillStyle = '#00ff00'; ctx.restore();
      ctx.beginPath(); ctx.rect(0, 0, 10, 10); ctx.rect(2, 2, 6, 6); ctx.fill('evenodd');
    });
    expect(objects).toHaveLength(1);
    expect(objects[0]).toMatchObject({ fill: '#000000', evenOdd: true });
    expect(objects[0].d!.match(/M/g)).toHaveLength(2);
  });
  it('leaves out the white page background and colours it cannot write safely', () => {
    const objects = record(ctx => {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 100, 80);
      ctx.fillStyle = 'url("javascript:x")'; ctx.fillRect(1, 1, 2, 2);
    });
    expect(objects.map(o => o.fill)).toEqual(['#808080']);
  });
});

describe('text and export', () => {
  const doc: VectorDoc = { width: 100, height: 80, objects: [
    { d: 'M10 70L12 70', fill: '#000000', box: [10, 62, 14, 70] },
    { d: 'M15 70L17 70', fill: '#000000', box: [15, 62, 19, 70] },
    { d: 'M0 75L100 75', stroke: '#000000', width: 1, box: [0, 75, 100, 75] },
  ] };
  it('marks the glyphs of one text run, never the lines crossing it', () => {
    groupText(doc.objects, [[9, 60, 30, 72]]);
    expect(doc.objects.map(o => o.text)).toEqual([0, 0, undefined]);
  });
  it('writes only what is kept and inside the crop', () => {
    const svg = toSvg(doc, { removed: new Set([0]), rot: 0, crop: { x: 0, y: 0, w: 50, h: 72 } });
    expect(svg).toContain('viewBox="0 0 50 72"');
    expect(svg).toContain('M15 70');
    expect(svg).not.toContain('M10 70');
    expect(svg).not.toContain('M0 75');
  });
  it('turns the drawing with the page', () => {
    const svg = toSvg(doc, { removed: new Set(), rot: 90, crop: null });
    expect(svg).toContain('viewBox="0 0 80 100"');
    expect(svg).toContain('matrix(0 1 -1 0 80 0)');
  });
});

describe('clipping and transparency', () => {
  it('keeps the clip of an object and drops what the clip hides completely', () => {
    const r = new Recorder(100, 80) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    r.save(); r.beginPath(); r.rect(0, 0, 20, 20); r.clip();
    r.beginPath(); r.rect(10, 10, 40, 40); r.fill();
    r.beginPath(); r.rect(60, 60, 5, 5); r.fill();
    r.restore(); r.beginPath(); r.rect(60, 60, 5, 5); r.fill();
    expect(r.objects).toHaveLength(2);
    expect(r.objects[0]).toMatchObject({ clip: 0, box: [10, 10, 20, 20] });
    expect(r.objects[1].clip).toBeUndefined();
    const svg = toSvg({ width: 100, height: 80, objects: r.objects, clips: r.clips }, { removed: new Set(), rot: 0, crop: null });
    expect(svg).toContain('<clipPath id="c0"');
    expect(svg).toContain('clip-path="url(#c0)"');
  });
  it('ignores a clip as large as the page', () => {
    const r = new Recorder(100, 80) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    r.beginPath(); r.rect(0, 0, 100, 80); r.clip(); r.beginPath(); r.rect(1, 1, 2, 2); r.fill();
    expect(r.clips).toHaveLength(0);
  });
});

describe('ports from drawn objects', () => {
  const object = (x: number, y: number, w: number, h: number) => ({ d: '', box: [x, y, x + w, y + h] as [number, number, number, number] });
  // two lines that meet, and one circle far to the right
  const doc = { width: 100, height: 100, objects: [object(5, 50, 10, 0), object(15, 50, 0, 10), object(85, 45, 10, 10)] };
  const view = { removed: new Set<number>(), rot: 0 as const, crop: null };
  it('joins what touches, points to the nearest edge and toggles back', () => {
    const ports = togglePorts(doc, view, [0, 1, 2]);
    expect(ports).toEqual([{ objects: [0, 1], dir: 'left' }, { objects: [2], dir: 'right' }]);
    expect(togglePorts(doc, { ...view, ports }, [2])).toEqual([ports[0]]);
  });
  it('places marks in percent of the crop and leaves out what is gone', () => {
    const marks = togglePorts(doc, view, [0, 2]);
    const cropped = { removed: new Set([0]), rot: 0 as const, crop: { x: 80, y: 40, w: 20, h: 20 } };
    expect(placePorts(doc, cropped, marks)).toEqual([{ objects: [2], x: 50, y: 50, dir: 'right' }]);
  });
  it('turns directions with the page', () => {
    expect([turnDirection('left', 90), turnDirection('top', 270)]).toEqual(['top', 'left']);
  });
});
