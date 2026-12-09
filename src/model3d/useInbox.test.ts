import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ProjectModel } from '../types';
import { useInbox } from './useInbox';

vi.mock('./loadMesh', () => ({ loadMesh: () => ({ result: Promise.resolve({}), cancel() {} }) }));
vi.mock('./stepData', () => ({ checkStepFile() {}, packStep: async () => 'same-bytes' }));

describe('useInbox', () => {
  it('removes the file only when the project that took it is saved', async () => {
    const finish = vi.fn(async () => {});
    (window as unknown as { electron: unknown }).electron = {
      inbox: {
        list: async () => [{ file: 'a.step', name: 'a', mtime: 1 }],
        read: async () => new Uint8Array(),
        finish,
        onChange: () => () => {},
      },
    };
    let models: ProjectModel[] = [];
    const set = (next: unknown) => { models = (next as (m: ProjectModel[]) => ProjectModel[])(models); };
    const { result } = renderHook(() => useInbox('B', set));
    await waitFor(() => expect(models).toHaveLength(1));

    result.current.saved('A', models); // a late save of the project that was open before
    expect(finish).not.toHaveBeenCalled();
    result.current.saved('B', models);
    expect(finish).toHaveBeenCalledWith('a.step', true, 1);
  });

  it('takes an assembly as one model per part plus the whole, grouped under its name', async () => {
    (window as unknown as { electron: unknown }).electron = {
      inbox: {
        list: async () => [
          { file: 'Frame~3~Plate.step', name: 'Frame~3~Plate', mtime: 1, assembly: { name: 'Frame', part: 'Plate', id: 3 } },
          { file: 'Frame~assembly.step', name: 'Frame~assembly', mtime: 1, assembly: { name: 'Frame', part: null } },
        ],
        read: async () => new Uint8Array(),
        finish: async () => {},
        onChange: () => () => {},
      },
    };
    let models: ProjectModel[] = [];
    const set = (next: unknown) => { models = (next as (m: ProjectModel[]) => ProjectModel[])(models); };
    renderHook(() => useInbox('B', set));
    await waitFor(() => expect(models).toHaveLength(2));
    expect(models.map(m => m.assembly)).toEqual([{ name: 'Frame', part: 'Plate' }, { name: 'Frame', part: null }]);
    expect(models.map(m => m.source)).toEqual(['Frame~3', 'Frame~assembly']);
    expect(models[0].name).toContain('Frame / Plate');
  });
});
