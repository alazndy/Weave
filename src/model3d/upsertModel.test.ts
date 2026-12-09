import { describe, it, expect } from 'vitest';
import { upsertModel } from './upsertModel';

describe('upsertModel', () => {
  it('updates the model sent before and keeps its id and the user name', () => {
    const first = upsertModel([], 'braket', 'v1');
    const renamed = [{ ...first[0], name: 'Sol braket' }];
    const second = upsertModel(renamed, 'braket', 'v2');
    expect(second).toEqual([{ id: first[0].id, name: 'Sol braket', source: 'braket', step: 'v2' }]);
  });
  it('does not touch a hand-added model with the same name', () => {
    const manual = [{ id: 'm', name: 'braket', step: 'old' }];
    expect(upsertModel(manual, 'braket', 'v1')).toHaveLength(2);
  });
});

describe('upsertModel with an assembly', () => {
  it('stores which assembly and part a model belongs to, and keeps a name the user changed', () => {
    const first = upsertModel([], 'Frame~3', 'S1', { name: 'Frame / Plate', assembly: { name: 'Frame', part: 'Plate' } });
    expect(first[0]).toMatchObject({ name: 'Frame / Plate', source: 'Frame~3', assembly: { name: 'Frame', part: 'Plate' } });
    const renamed = first.map(m => ({ ...m, name: 'Base plate' }));
    const again = upsertModel(renamed, 'Frame~3', 'S2', { name: 'Frame / Plate', assembly: { name: 'Frame', part: 'Plate' } });
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ name: 'Base plate', step: 'S2' });
  });
});
