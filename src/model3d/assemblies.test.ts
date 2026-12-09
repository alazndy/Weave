import { describe, it, expect } from 'vitest';
import { groupModels } from './assemblies';
import type { ProjectModel } from '../types';

const model = (id: string, name: string, assembly?: ProjectModel['assembly']): ProjectModel => ({ id, name, step: 's', assembly });

describe('groupModels', () => {
  const list = [
    model('1', 'single'),
    model('2', 'Frame / Plate', { name: 'Frame', part: 'Plate' }),
    model('3', 'Frame / Plate', { name: 'Frame', part: 'Plate' }),
    model('4', 'Frame / Bolt', { name: 'Frame', part: 'Bolt' }),
    model('5', 'Frame (assembly)', { name: 'Frame', part: null }),
  ];
  it('keeps loose models apart from assemblies', () => {
    const { loose, assemblies } = groupModels(list);
    expect(loose.map(m => m.id)).toEqual(['1']);
    expect(assemblies.map(a => a.name)).toEqual(['Frame']);
  });
  it('counts equal parts as one row and gives the whole assembly separately', () => {
    const [frame] = groupModels(list).assemblies;
    expect(frame.rows).toEqual([
      { part: 'Plate', count: 2, models: [list[1], list[2]] },
      { part: 'Bolt', count: 1, models: [list[3]] },
    ]);
    expect(frame.whole).toBe(list[4]);
  });
});
