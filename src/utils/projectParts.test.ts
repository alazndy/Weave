import { expect, test } from 'vitest';
import type { Page, ProductTemplate } from '../types';
import { missingFrom, usedParts } from './projectParts';

const part = (id: string) => ({ id, name: id, ports: [] }) as unknown as ProductTemplate;
const page = (...templateIds: string[]) => ({ instances: templateIds.map(templateId => ({ templateId })) }) as unknown as Page;

test('a file carries only the parts used on some page', () => {
  expect(usedParts([page('a'), page('c', 'a')], [part('a'), part('b'), part('c')]).map(p => p.id)).toEqual(['a', 'c']);
});

test('missingFrom keeps the owner version and returns only unknown parts', () => {
  expect(missingFrom([part('a')], [part('a'), part('b')]).map(p => p.id)).toEqual(['b']);
});
