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
