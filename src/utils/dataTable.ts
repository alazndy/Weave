import type { DataTable, ProductInstance } from '../types';

const MAX_ROWS = 20000;
const MAX_BYTES = 30 * 1024 * 1024; // what one unpacked file of an .xlsx may grow to (zip bombs)

/** CSV as Excel writes it: quotes, doubled quotes, and `;` or tab instead of `,` in some languages. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const head = src.split(/\r?\n/, 1)[0];
  const delimiter = [';', '\t', ','].map(d => [d, head.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** UTF-8, or Windows-1254 when the bytes are not valid UTF-8 (Turkish Excel on Windows). */
export function decodeText(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1254').decode(bytes); }
}

async function inflate(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // not awaited: the writer waits until the reader below has taken the output
  writer.write(raw as BufferSource).then(() => writer.close()).catch(() => undefined);
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error('file too large'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** The files of a zip whose names `want` accepts. */
async function unzip(buffer: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('broken zip');
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extra + comment;
    if (!want(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    out.set(name, method === 0 ? data : method === 8 ? await inflate(data) : (() => { throw new Error('unsupported zip'); })());
  }
  return out;
}

const xml = (bytes: Uint8Array | undefined) => {
  if (!bytes) return null;
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  return doc.getElementsByTagName('parsererror').length ? null : doc;
};
const all = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS('*', name));
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** The first sheet of an .xlsx as text cells. Dates stay as the serial numbers Excel stores. */
export async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buffer, n => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/[^/]+\.xml$/.test(n));
  const first = xml(files.get('xl/workbook.xml')) && all(xml(files.get('xl/workbook.xml'))!, 'sheet')[0];
  const rid = first && (first.getAttributeNS(REL, 'id') || first.getAttribute('r:id'));
  const target = rid && all(xml(files.get('xl/_rels/workbook.xml.rels'))!, 'Relationship').find(r => r.getAttribute('Id') === rid)?.getAttribute('Target');
  const path = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml';
  const sheet = xml(files.get(path));
  if (!sheet) throw new Error('no sheet');
  const shared = xml(files.get('xl/sharedStrings.xml'));
  const strings = shared ? all(shared, 'si').map(si => all(si, 't').filter(t => t.parentElement?.localName !== 'rPh').map(t => t.textContent ?? '').join('')) : [];
  const grid: string[][] = [];
  all(sheet, 'c').forEach(c => {
    const [, letters, rowNo] = /^([A-Z]+)(\d+)$/.exec(c.getAttribute('r') ?? '') ?? [];
    if (!letters) return;
    const col = [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1, row = Number(rowNo) - 1;
    if (row >= MAX_ROWS + 1 || col > 255) return;
    const v = all(c, 'v')[0]?.textContent ?? '', type = c.getAttribute('t');
    const text = type === 's' ? strings[Number(v)] ?? '' : type === 'inlineStr' ? all(c, 't').map(t => t.textContent ?? '').join('') : type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
    (grid[row] ??= [])[col] = text;
  });
  return Array.from(grid, r => Array.from(r ?? [], x => x ?? ''));
}

/** A table from a file's bytes: `.csv` or `.xlsx`; the first row names the columns. */
export async function readTable(fileName: string, buffer: ArrayBuffer, id: string = crypto.randomUUID()): Promise<DataTable> {
  const isXlsx = /\.xlsx$/i.test(fileName);
  const grid = (isXlsx ? await parseXlsx(buffer) : parseCsv(decodeText(new Uint8Array(buffer)))).filter(r => r.some(c => c.trim() !== ''));
  if (grid.length < 2) throw new Error('no data');
  const width = Math.max(...grid.map(r => r.length));
  const seen = new Map<string, number>();
  const columns = Array.from({ length: width }, (_, i) => {
    const base = (grid[0][i] ?? '').trim() || `Col ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base} ${n}` : base;
  });
  const rows = grid.slice(1, MAX_ROWS + 1).map(r => Array.from({ length: width }, (_, i) => (r[i] ?? '').trim()));
  return { id, name: fileName.replace(/\.[^.]+$/, ''), columns, rows, keyColumn: 0 };
}

/** The row an instance is bound to, by column name. */
export function rowOf(tables: DataTable[] | undefined, inst: Pick<ProductInstance, 'data'>): Record<string, string> | undefined {
  const table = tables?.find(t => t.id === inst.data?.table);
  const row = table?.rows.find(r => r[table.keyColumn] === inst.data?.key);
  return table && row ? Object.fromEntries(table.columns.map((c, i) => [c, row[i]])) : undefined;
}

/** `{Column}` becomes the value of the bound row; unknown names stay as typed. */
export const fillTokens = (text: string, row?: Record<string, string>) =>
  row ? text.replace(/\{([^{}]+)\}/g, (all, name: string) => (Object.hasOwn(row, name) ? row[name] : all)) : text;
