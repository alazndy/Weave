import { describe, expect, it } from 'vitest';
import { apply, diff, Replica, type Op } from './sync';

const base = () => ({
  pages: [{ id: 'p1', name: 'One', instances: [{ id: 'a', x: 1, y: 2, cfg: { size: 3 } }, { id: 'b', x: 5, y: 6 }], note: [1, 2] }],
  meta: { title: 'T', rev: 'A' },
});
type Tree = ReturnType<typeof base>;
const edit = (t: Tree, f: (c: Tree) => void) => { const c = structuredClone(t); f(c); return c; };

describe('diff', () => {
  it('finds nothing when nothing changed, and skips untouched parts', () => {
    const t = base();
    expect(diff(t, t)).toEqual([]);
    expect(diff(t, structuredClone(t))).toEqual([]);
  });
  it('writes only the leaf that changed, addresses list items by id, and sees adds and deletes', () => {
    const t = base();
    const n = edit(t, c => { c.pages[0].instances[0].x = 9; c.pages[0].instances.pop(); c.pages[0].instances.push({ id: 'c', x: 0, y: 0 } as never); delete (c.meta as Partial<typeof c.meta>).rev; });
    expect(diff(t, n)).toEqual(expect.arrayContaining([
      { p: ['pages', 'p1', 'instances', 'a', 'x'], v: 9 },
      { p: ['pages', 'p1', 'instances', 'b'], d: true },
      { p: ['pages', 'p1', 'instances', 'c'], v: { id: 'c', x: 0, y: 0 } },
      { p: ['meta', 'rev'], d: true },
    ]));
    expect(diff(t, n)).toHaveLength(4);
  });
  it('keeps a list without ids whole', () => {
    const t = base();
    expect(diff(t, edit(t, c => { c.pages[0].note = [1, 3]; }))).toEqual([{ p: ['pages', 'p1', 'note'], v: [1, 3] }]);
  });
  it('apply(diff) gives the new tree', () => {
    const t = base();
    const n = edit(t, c => { c.pages[0].instances[0].cfg!.size = 7; c.pages[0].name = 'Two'; c.pages.push({ id: 'p2', name: 'X', instances: [], note: [] }); });
    expect(apply(t, diff(t, n))).toEqual(n);
  });
  it('ignores a write below something that is gone', () => {
    const t = base();
    expect(apply(t, [{ p: ['pages', 'zz', 'name'], v: 'x' }, { p: ['pages', 'p1', 'instances', 'nope', 'x'], v: 1 }])).toEqual(t);
  });
});

describe('merging', () => {
  it('two people changing different fields of one item both keep their change', () => {
    const t = base(), a = new Replica('A'), b = new Replica('B');
    const fromA = a.stamp(diff(t, edit(t, c => { c.pages[0].instances[0].x = 10; })));
    const fromB = b.stamp(diff(t, edit(t, c => { c.pages[0].instances[0].y = 20; })));
    const onA = apply(apply(t, diff(t, edit(t, c => { c.pages[0].instances[0].x = 10; }))), a.accept(fromB));
    const onB = apply(apply(t, diff(t, edit(t, c => { c.pages[0].instances[0].y = 20; }))), b.accept(fromA));
    expect(onA).toEqual(onB);
    expect(onA.pages[0].instances[0]).toMatchObject({ x: 10, y: 20 });
  });

  it('computers end equal whatever the order messages arrive in (random edits)', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let round = 0; round < 300; round++) {
      const start = base();
      const names = ['A', 'B', 'C'];
      const reps = names.map(n => ({ r: new Replica(n), tree: structuredClone(start) as Tree, out: [] as Op[] }));
      for (const me of reps) {
        for (let k = 0; k < 4; k++) {
          const before = me.tree;
          me.tree = edit(before, c => {
            const items = c.pages[0].instances;
            const kind = rnd(5);
            if (kind === 0 && items.length) items[rnd(items.length)].x = rnd(100);
            else if (kind === 1 && items.length) items.splice(rnd(items.length), 1);
            else if (kind === 2) items.push({ id: `n${rnd(4)}`, x: rnd(100), y: 0 } as never);
            else if (kind === 3) c.pages[0].name = `N${rnd(100)}`;
            else c.meta.title = `M${rnd(100)}`;
          });
          // an id that already exists cannot be added twice
          const ids = me.tree.pages[0].instances.map(i => i.id);
          if (new Set(ids).size !== ids.length) { me.tree = before; continue; }
          me.out.push(...me.r.stamp(diff(before, me.tree)));
        }
      }
      for (const me of reps) {
        const incoming = reps.filter(o => o !== me).flatMap(o => o.out);
        // each computer gets the others' writes in its own random order
        const shuffled = incoming.map(op => [rnd(1000), op] as const).sort((x, y) => x[0] - y[0]).map(x => x[1]);
        for (const op of shuffled) me.tree = apply(me.tree, me.r.accept([op]), me.r.order);
      }
      expect(reps[1].tree).toEqual(reps[0].tree);
      expect(reps[2].tree).toEqual(reps[0].tree);
    }
  });

  it('a late older write does not bring back a deleted item', () => {
    const t = base(), a = new Replica('A'), b = new Replica('B');
    const created = a.stamp([{ p: ['pages', 'p1', 'instances', 'n'], v: { id: 'n', x: 1, y: 1 } }]);
    b.syncClock(a.clock);
    const removed = b.stamp([{ p: ['pages', 'p1', 'instances', 'n'], d: true }]);
    const c = new Replica('C');
    let tree = apply(t, c.accept(removed));
    tree = apply(tree, c.accept(created));
    expect(tree.pages[0].instances.map(i => i.id)).toEqual(['a', 'b']);
  });
});
