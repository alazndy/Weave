import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Crop, Eraser, Image as ImageIcon, MousePointer2, Redo2, RotateCcw, RotateCw, Ruler, Trash2, Type, Undo2, CopyCheck, Check, Cable, Layers } from 'lucide-react';
import { type Rect, type Rot } from '../../utils/pdfRecipe';
import { ARROW_DIRECTION, partFrame, partOf, placePorts, rotation, svgDataUrl, togglePorts, toSvg, turnDirection, viewBoxOf, type Direction, type Part, type VectorDoc, type View, type VObject } from '../../utils/pdfVector';

interface Props {
  doc: VectorDoc;
  /** The finished picture; `widthMm` is set when the user measured a known length. */
  onDone: (done: { imageUrl: string; widthMm?: number; ports: PlacedPort[]; views: { imageUrl: string; ports: PlacedPort[] }[] }) => void;
  /** Go on with the pixel editor instead (eraser, part list scan). */
  onRaster: () => void;
}

type Pt = [number, number];
interface PlacedPort { x: number; y: number; dir: Direction }
const ANGLE: Record<Direction, number> = { top: 0, right: 90, bottom: 180, left: 270 };
const same = (a: VObject, b: VObject) => a.stroke === b.stroke && a.width === b.width && a.fill === b.fill && !!a.image === !!b.image && !!a.dash === !!b.dash;

const Shape = React.memo(function Shape({ object, index, picked }: { object: VObject; index: number; picked: boolean }) {
  const blue = '#2563eb';
  const clip = object.clip === undefined ? undefined : `url(#vpdf-${object.clip})`;
  if (object.image) {
    return (
      <g data-object={index} clipPath={clip} opacity={object.alpha}>
        <image width={object.image.width} height={object.image.height} preserveAspectRatio="none" transform={`matrix(${object.image.matrix.join(' ')})`} href={object.image.href} />
        {picked && <rect x={object.box[0]} y={object.box[1]} width={object.box[2] - object.box[0]} height={object.box[3] - object.box[1]} fill={blue} opacity={0.25} />}
      </g>
    );
  }
  return (
    <g data-object={index} data-picked={picked || undefined} data-text={object.text} clipPath={clip}>
      <path d={object.d} fill={object.fill ? (picked ? blue : object.fill) : 'none'} fillRule={object.evenOdd ? 'evenodd' : undefined}
        stroke={object.stroke ? (picked ? blue : object.stroke) : undefined} strokeWidth={object.width} strokeDasharray={object.dash?.join(' ')} strokeLinecap="round" opacity={object.alpha} />
      {/* a wide unseen stroke, so that hair lines can be clicked */}
      <path d={object.d} fill="none" stroke="transparent" strokeWidth={7} vectorEffect="non-scaling-stroke" pointerEvents="stroke" />
    </g>
  );
});

const SEGMENT = /^M\s*-?[\d.e+-]+[ ,]+-?[\d.e+-]+\s*L\s*-?[\d.e+-]+[ ,]+-?[\d.e+-]+\s*$/;

/** The two ends of what is measured on a picked object: a line's length, else the longer side of its box (view units). */
export function measureEnds(object: VObject, [l, t, r, b]: [number, number, number, number]): { a: Pt; b: Pt } {
  const [w, h] = [r - l, b - t];
  const thin = Math.min(w, h) <= Math.max(Math.max(w, h) * 0.02, 1e-6);
  if (!thin && SEGMENT.test((object.d ?? '').trim())) return { a: [l, t], b: [r, b] };
  const y = thin ? (t + b) / 2 : t, x = thin ? (l + r) / 2 : l;
  return w >= h ? { a: [l, y], b: [r, y] } : { a: [x, t], b: [x, b] };
}

/** A PDF page as lines and letters that are picked and deleted one by one. */
export function VectorPdfEditor({ doc, onDone, onRaster }: Props) {
  const { t } = useTranslation();
  const svg = useRef<SVGSVGElement>(null);
  const [history, setHistory] = useState<View[]>([{ removed: new Set(), rot: 0, crop: null }]);
  const [step, setStep] = useState(0);
  const view = history[step];
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [drag, setDrag] = useState<{ from: Pt; to: Pt; hit: number | null; add: boolean } | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [line, setLine] = useState<{ a: Pt; b: Pt } | null>(null);
  const [mm, setMm] = useState('');
  const [measured, setMeasured] = useState<{ unitMm: number } | null>(null);

  const [wanted, setWanted] = useState<Part>(0);
  // the other pictures that still have an object; part numbers (1 and up) are places in `view.views`
  const live = (view.views ?? []).flatMap((g, k) => (g.some(i => !view.removed.has(i)) ? [k + 1] : []));
  const hasPortView = live.length > 0;
  const part: Part = live.includes(wanted) ? wanted : 0;
  const shown = partFrame(doc, view, part);
  const kept = doc.objects.map((object, index) => ({ object, index })).filter(o => !view.removed.has(o.index) && partOf(view, o.index) === part);
  const mainWidth = partFrame(doc, view, 0).w;

  const change = (next: Partial<View>, keepPicked = false) => {
    setHistory(h => [...h.slice(0, step + 1), { ...view, ...next }]);
    setStep(step + 1);
    if (!keepPicked) setPicked(new Set());
  };
  const ports = placePorts(doc, view, view.ports ?? [], part);
  const isPicked = (i: number) => picked.has(i);
  // picked objects stay picked, so the arrows can turn the new ports at once
  const makePorts = () => { if (picked.size) change({ ports: togglePorts(doc, view, [...picked]) }, true); };
  const aim = (dir: Direction) => {
    if (!view.ports?.some(m => m.objects.some(isPicked) && m.dir !== dir)) return;
    change({ ports: view.ports.map(m => (m.objects.some(isPicked) ? { ...m, dir } : m)) }, true);
  };
  const remove = (indices: Iterable<number>) => {
    const removed = new Set(view.removed);
    for (const i of indices) removed.add(i);
    if (removed.size > view.removed.size) change({ removed });
  };
  /** A letter stands for its whole text run. */
  const withRun = (index: number) => {
    const run = doc.objects[index].text;
    return run === undefined ? [index] : kept.filter(o => o.object.text === run).map(o => o.index);
  };

  /** The picked objects go to the port picture, or back to the normal one. */
  const movePicked = () => {
    const groups = view.views ?? [];
    change({ views: part === 0 ? [...groups, [...picked]] : groups.map((g, k) => (k === part - 1 ? g.filter(i => !picked.has(i)) : g)) });
    setWanted(0);
  };

  const boxed = () => [...picked].map(i => viewBoxOf(doc, doc.objects[i].box, view.rot));
  const cropToPicked = () => {
    if (part !== 0) return;
    const boxes = boxed();
    if (!boxes.length) return;
    const [l, top] = [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1]))];
    const [r, bottom] = [Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))];
    change({ crop: { x: l - 2, y: top - 2, w: r - l + 4, h: bottom - top + 4 } });
  };
  const turn = (by: 90 | 270) => { setLine(null); change({ rot: ((view.rot + by) % 360) as Rot, crop: null, ports: view.ports?.map(m => ({ ...m, dir: turnDirection(m.dir, by) })) }); };

  const point = (e: React.PointerEvent): Pt => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const at = point(e);
    // a port's marker carries data-object too, so clicking it picks the port
    const hit = (e.target as Element).closest('[data-object]')?.getAttribute('data-object');
    svg.current!.setPointerCapture(e.pointerId);
    setLine(null);
    setDrag({ from: at, to: at, hit: hit == null ? null : Number(hit), add: e.shiftKey });
  };
  const move = (e: React.PointerEvent) => { if (drag) setDrag({ ...drag, to: point(e) }); };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    const { from, to, hit, add } = drag;
    const click = Math.hypot(to[0] - from[0], to[1] - from[1]) < Math.max(shown.w, shown.h) / 300;
    if (measuring) { if (!click) setLine({ a: from, b: to }); return; }
    let found: number[] = [];
    if (click) found = hit === null ? [] : view.ports?.find(m => m.objects.includes(hit) && !view.removed.has(hit))?.objects.filter(i => !view.removed.has(i)) ?? withRun(hit);
    else {
      // only what lies wholly inside the rectangle, so a long frame line is not taken along
      const rect: Rect = { x: Math.min(from[0], to[0]), y: Math.min(from[1], to[1]), w: Math.abs(to[0] - from[0]), h: Math.abs(to[1] - from[1]) };
      found = kept.filter(({ object }) => {
        const [l, top, r, bottom] = viewBoxOf(doc, object.box, view.rot);
        return l >= rect.x && top >= rect.y && r <= rect.x + rect.w && bottom <= rect.y + rect.h;
      }).map(o => o.index);
    }
    setPicked(new Set(add ? [...picked, ...found] : found));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(picked); }
      if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey) makePorts();
      if (ARROW_DIRECTION[e.key] && picked.size) { e.preventDefault(); e.stopPropagation(); aim(ARROW_DIRECTION[e.key]); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault(); e.stopPropagation();
        setStep(s => e.shiftKey ? Math.min(history.length - 1, s + 1) : Math.max(0, s - 1));
        setPicked(new Set());
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const calibrate = () => {
    const length = Number(mm);
    if (!line || !(length > 0)) return;
    setMeasured({ unitMm: length / Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]) });
    setLine(null); setMm(''); setMeasuring(false);
  };

  const button = 'flex items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-35';
  const unit = Math.max(shown.w, shown.h) / 600;
  return (
    <div data-testid="vector-pdf-editor" className="flex h-[75vh] min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border p-2">
        <button type="button" className={button} aria-pressed={!measuring} onClick={() => { setMeasuring(false); setLine(null); }}><MousePointer2 size={14} />{t('vectorPdf.pick')}</button>
        <button type="button" className={button} disabled={!picked.size} onClick={makePorts} title="P"><Cable size={14} />{t('vectorPdf.port')}</button>
        <button type="button" className={button} disabled={!picked.size} onClick={movePicked}><Layers size={14} />{t(part !== 0 ? 'portView.back' : hasPortView ? 'portView.makeAnother' : 'portView.make')}</button>
        <button type="button" className={button} disabled={!picked.size} onClick={() => remove(picked)}><Trash2 size={14} />{t('vectorPdf.delete')}</button>
        <button type="button" className={button} disabled={!picked.size}
          onClick={() => setPicked(new Set(kept.filter(o => [...picked].some(i => same(o.object, doc.objects[i]) && o.object.text === undefined && doc.objects[i].text === undefined)).map(o => o.index)))}>
          <CopyCheck size={14} />{t('vectorPdf.similar')}</button>
        <button type="button" className={button} disabled={!kept.some(o => o.object.text !== undefined)} onClick={() => remove(kept.filter(o => o.object.text !== undefined).map(o => o.index))}><Type size={14} />{t('vectorPdf.deleteText')}</button>
        <button type="button" className={button} disabled={!picked.size || part !== 0} onClick={cropToPicked}><Crop size={14} />{t('vectorPdf.crop')}</button>
        <button type="button" className={button} aria-label={t('vectorPdf.rotateLeft')} title={t('vectorPdf.rotateLeft')} onClick={() => turn(270)}><RotateCcw size={14} /></button>
        <button type="button" className={button} aria-label={t('vectorPdf.rotateRight')} title={t('vectorPdf.rotateRight')} onClick={() => turn(90)}><RotateCw size={14} /></button>
        <button type="button" className={button} aria-label={t('vectorPdf.undo')} title={t('vectorPdf.undo')} disabled={step === 0} onClick={() => { setStep(step - 1); setPicked(new Set()); }}><Undo2 size={14} /></button>
        <button type="button" className={button} aria-label={t('vectorPdf.redo')} title={t('vectorPdf.redo')} disabled={step >= history.length - 1} onClick={() => { setStep(step + 1); setPicked(new Set()); }}><Redo2 size={14} /></button>
        <button type="button" className={button} aria-pressed={measuring} disabled={part !== 0} onClick={() => { setMeasuring(true); setPicked(new Set()); }}><Ruler size={14} />{t('vectorPdf.measure')}</button>
        <button type="button" className={button} disabled={picked.size !== 1 || part !== 0}
          onClick={() => { const i = [...picked][0]; setLine(measureEnds(doc.objects[i], viewBoxOf(doc, doc.objects[i].box, view.rot))); setMm(''); }}><Ruler size={14} />{t('vectorPdf.scaleByLine')}</button>
        {line && (
          <span className="flex items-center gap-1 text-xs">
            <input autoFocus type="number" aria-label={t('vectorPdf.length')} placeholder={t('vectorPdf.length')} value={mm} onChange={e => setMm(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') calibrate(); }} className="w-28 rounded border border-input bg-background px-1 py-1" />
            <button type="button" className={button} aria-label={t('vectorPdf.apply')} onClick={calibrate}><Check size={14} /></button>
          </span>
        )}
        {measured && <span className="text-xs text-muted-foreground">{t('vectorPdf.width', { width: (mainWidth * measured.unitMm).toFixed(1) })}</span>}
        {hasPortView && [0, ...live].map((p, n) => (
          <button key={p} type="button" className={button} aria-pressed={part === p} onClick={() => { setWanted(p); setPicked(new Set()); setLine(null); setMeasuring(false); }}>
            {t(p === 0 ? 'portView.main' : n === 1 ? 'portView.port' : 'portView.numbered', { n: n + 1 })}</button>
        ))}
        <span className="flex-1" />
        <button type="button" className={button} onClick={onRaster}><Eraser size={14} />{t('vectorPdf.raster')}</button>
        <button type="button" className={`${button} bg-emerald-600 font-semibold text-white hover:bg-emerald-500`}
          disabled={!doc.objects.some((_, i) => !view.removed.has(i) && partOf(view, i) === 0)}
          onClick={() => onDone({
            imageUrl: svgDataUrl(toSvg(doc, view, 0)), widthMm: measured ? Number((mainWidth * measured.unitMm).toFixed(1)) : undefined,
            ports: placePorts(doc, view, view.ports ?? [], 0),
            views: live.map(p => ({ imageUrl: svgDataUrl(toSvg(doc, view, p)), ports: placePorts(doc, view, view.ports ?? [], p) })),
          })}>
          <ImageIcon size={14} />{t('vectorPdf.done')}</button>
      </div>
      <p className="px-3 py-1 text-xs text-muted-foreground">{t(measuring ? 'vectorPdf.measureHint' : 'vectorPdf.hint')}</p>
      {/* absolute: the picture must take the room that is left, not ask for its own */}
      <div className="relative min-h-0 flex-1 bg-black/30">
        <svg ref={svg} className="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] touch-none select-none" style={{ cursor: measuring ? 'crosshair' : 'default' }}
          viewBox={`${shown.x} ${shown.y} ${shown.w} ${shown.h}`} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
          <rect x={shown.x} y={shown.y} width={shown.w} height={shown.h} fill="#fff" />
          <g transform={rotation(doc, view.rot)}>
            <defs>
              {doc.clips?.map((c, i) => (
                <clipPath key={i} id={`vpdf-${i}`} clipPath={c.parent === undefined ? undefined : `url(#vpdf-${c.parent})`}>
                  <path d={c.d} clipRule={c.evenOdd ? 'evenodd' : undefined} />
                </clipPath>
              ))}
            </defs>
            {kept.map(({ object, index }) => <Shape key={index} object={object} index={index} picked={picked.has(index)} />)}
          </g>
          {ports.map(p => (
            <g key={p.objects[0]} data-object={p.objects[0]} data-port={p.dir}
              transform={`translate(${shown.x + (p.x / 100) * shown.w} ${shown.y + (p.y / 100) * shown.h}) scale(${unit}) rotate(${ANGLE[p.dir]})`}>
              <circle r={7} fill="#14b8a6" stroke="#fff" strokeWidth={1.5} />
              <path d="M0 -15L5 -8H-5Z" fill="#14b8a6" />
              <path d="M-3 1.500L0 -2.500L3 1.500" fill="none" stroke="#fff" strokeWidth={1.800} />
            </g>
          ))}
          {drag && !measuring && <rect x={Math.min(drag.from[0], drag.to[0])} y={Math.min(drag.from[1], drag.to[1])} width={Math.abs(drag.to[0] - drag.from[0])} height={Math.abs(drag.to[1] - drag.from[1])} fill="#2563eb22" stroke="#2563eb" strokeWidth={unit} />}
          {(measuring ? (drag ?? line) : line) && <path d={measuring && drag ? `M${drag.from}L${drag.to}` : `M${line!.a}L${line!.b}`} stroke="#f97316" strokeWidth={unit * 2} />}
        </svg>
      </div>
    </div>
  );
}
