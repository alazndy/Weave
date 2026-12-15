import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fillTokens, parseCsv, readTable, rowOf } from './dataTable';

const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe('csv', () => {
  it('reads quotes, line breaks inside quotes and a ; delimiter', () => {
    expect(parseCsv('﻿Kod;Ad\r\n1;"Kamera; ""IP"""\r\n2;"a\nb"\r\n')).toEqual([['Kod', 'Ad'], ['1', 'Kamera; "IP"'], ['2', 'a\nb']]);
  });
  it('makes a table: first row names the columns, empty and repeated names are made unique', async () => {
    const t = await readTable('parçalar.csv', bytes('Kod,,Kod\n1,x,y\n\n2,z\n'));
    expect(t).toMatchObject({ name: 'parçalar', columns: ['Kod', 'Col 2', 'Kod 2'], rows: [['1', 'x', 'y'], ['2', 'z', '']], keyColumn: 0 });
  });
  it('reads Windows-1254 when the file is not UTF-8', async () => {
    const latin = new Uint8Array([0x41, 0x64, 0x0d, 0x0a, 0xde, 0x61, 0x72, 0x6a]); // "Ad" / "Şarj"
    expect((await readTable('a.csv', latin.buffer as ArrayBuffer)).rows).toEqual([['Şarj']]);
  });
  it('refuses a file without data', async () => { await expect(readTable('a.csv', bytes('Kod\n'))).rejects.toThrow(); });
});

describe('xlsx', () => {
  it('reads the first sheet of the workbook, shared and inline strings, gaps', async () => {
    const buf = readFileSync('tests/fixtures/table.xlsx');
    const t = await readTable('table.xlsx', buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
    expect(t.columns).toEqual(['Kod', 'Ad', 'Güç']);
    expect(t.rows).toEqual([['101', 'Kamera', '12.5'], ['102', '', '24']]);
  });
  it('refuses something that is not a zip', async () => { await expect(readTable('x.xlsx', bytes('hello'))).rejects.toThrow(); });
});

describe('binding', () => {
  const table = { id: 't', name: 'T', columns: ['Kod', 'Ad'], rows: [['1', 'Kamera'], ['2', 'Monitör']], keyColumn: 0 };
  it('finds the row by key and fills tokens, leaving unknown ones', () => {
    const row = rowOf([table], { data: { table: 't', key: '2' } });
    expect(row).toEqual({ Kod: '2', Ad: 'Monitör' });
    expect(fillTokens('{Kod}: {Ad} {Yok}', row)).toBe('2: Monitör {Yok}');
    expect(fillTokens('{Ad}', undefined)).toBe('{Ad}');
    expect(rowOf([table], { data: { table: 't', key: '9' } })).toBeUndefined();
    expect(rowOf([table], {})).toBeUndefined();
  });
});
