import { describe, expect, it } from 'vitest';
import type { ProductTemplate } from '../types';
import { group, matches, parseTags, valuesOf } from './libraryInfo';

const part = (name: string, extra: Partial<ProductTemplate> = {}): ProductTemplate => ({ id: name, name, imageUrl: '', width: 1, height: 1, ports: [], ...extra });
const list = [part('Motor', { category: 'Sürücü', manufacturer: 'Siemens', tags: ['24V'] }), part('PLC', { category: 'Kontrol', manufacturer: 'Siemens', tags: ['24V', 'DIN'] }), part('Kablo')];

describe('library info', () => {
  it('reads tags', () => expect(parseTags(' a, b ;A,, c\n')).toEqual(['a', 'b', 'c']));
  it('finds by text in any field and by tags together', () => {
    expect(list.filter(t => matches(t, 'siemens', [])).map(t => t.name)).toEqual(['Motor', 'PLC']);
    expect(list.filter(t => matches(t, '', ['24v', 'din'])).map(t => t.name)).toEqual(['PLC']);
    expect(list.filter(t => matches(t, '', [])).length).toBe(3);
  });
  it('groups by a field, parts without a value last', () => {
    expect(group(list, 'category').map(g => g.name)).toEqual(['Kontrol', 'Sürücü', '']);
    expect(group(list, 'manufacturer').map(g => [g.name, g.parts.length])).toEqual([['Siemens', 2], ['', 1]]);
    expect(group(list, 'none')).toHaveLength(1);
  });
  it('lists the values in use', () => {
    expect(valuesOf(list, 'tags')).toEqual(['24V', 'DIN']);
    expect(valuesOf(list, 'manufacturer')).toEqual(['Siemens']);
  });
});
