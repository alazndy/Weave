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

  const send = (parts: number[]) => [
    ...parts.map(id => ({ file: `Frame~${id}~Plate.step`, name: `Frame~${id}~Plate`, mtime: parts.length, assembly: { name: 'Frame', part: 'Plate', id } })),
    { file: 'Frame~assembly.step', name: 'Frame~assembly', mtime: parts.length, assembly: { name: 'Frame', part: null } },
  ];

  it('drops parts that are no longer sent, keeping drawn or ported ones outside the assembly', async () => {
    let files = send([1, 2, 3, 4]);
    let changed = () => {};
    (window as unknown as { electron: unknown }).electron = {
      inbox: { list: async () => files, read: async () => new Uint8Array(), finish: async () => {}, onChange: (cb: () => void) => { changed = cb; return () => {}; } },
    };
    let models: ProjectModel[] = [];
    const set = (next: unknown) => { models = (next as (m: ProjectModel[]) => ProjectModel[])(models); };
    renderHook(() => useInbox('B', set, id => models.find(m => m.id === id)?.source === 'Frame~3'));
    await waitFor(() => expect(models).toHaveLength(5));
    models = models.map(m => m.source === 'Frame~2' ? { ...m, ports: [{ id: 'p', label: '1', p: [0, 0, 0], n: [0, 0, 1] }] } as ProjectModel : m);

    files = send([1]);
    changed();
    await waitFor(() => expect(models).toHaveLength(4)); // 4 is gone
    expect(models.filter(m => m.assembly).map(m => m.source)).toEqual(['Frame~1', 'Frame~assembly']);
    expect(models.filter(m => !m.assembly).map(m => m.source)).toEqual(['Frame~2', 'Frame~3']);
  });

  it('adds an assembly in one step, so a save never sees half of it', async () => {
    (window as unknown as { electron: unknown }).electron = {
      inbox: { list: async () => send([1, 2]), read: async () => new Uint8Array(), finish: async () => {}, onChange: () => () => {} },
    };
    const sizes: number[] = [];
    let models: ProjectModel[] = [];
    const set = (next: unknown) => { models = (next as (m: ProjectModel[]) => ProjectModel[])(models); sizes.push(models.length); };
    renderHook(() => useInbox('B', set));
    await waitFor(() => expect(models).toHaveLength(3));
    expect(sizes).toEqual([3]);
  });

  it('removes nothing when only a left-over whole assembly is in the folder', async () => {
    (window as unknown as { electron: unknown }).electron = {
      inbox: { list: async () => send([]), read: async () => new Uint8Array(), finish: async () => {}, onChange: () => () => {} },
    };
    let models: ProjectModel[] = [{ id: 'a', name: 'a', source: 'Frame~1', step: 's', assembly: { name: 'Frame', part: 'Plate' } }];
    const set = (next: unknown) => { models = (next as (m: ProjectModel[]) => ProjectModel[])(models); };
    renderHook(() => useInbox('B', set));
    await waitFor(() => expect(models).toHaveLength(2));
  });
});
