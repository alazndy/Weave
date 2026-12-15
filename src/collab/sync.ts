/**
 * Merges edits of the same project made on several computers.
 * The project is a JSON tree. A change is a write (or delete) at a path; lists of objects with an `id`
 * are addressed by that id, so two people changing different things never collide. Each write carries a
 * Lamport time and the writer's id; for one path the later write wins on every computer, so all end up equal.
 */
export type Path = string[];
export interface Edit { p: Path; v?: unknown; d?: true }
export interface Op extends Edit { t: number; c: string }

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const hasId = (x: unknown): x is { id: string } => isObject(x) && typeof x.id === 'string';
const keyed = (a: unknown[]) => a.every(hasId);

/** What turns `prev` into `next`. Untouched parts (same object) are skipped without a look. */
export function diff(prev: unknown, next: unknown, path: Path = [], out: Edit[] = []): Edit[] {
  if (prev === next) return out;
  if (isObject(prev) && isObject(next)) {
    for (const k of Object.keys(prev)) if (prev[k] !== undefined && next[k] === undefined) out.push({ p: [...path, k], d: true });
    for (const k of Object.keys(next)) {
      if (next[k] === undefined) continue;
      if (prev[k] === undefined) out.push({ p: [...path, k], v: next[k] });
      else diff(prev[k], next[k], [...path, k], out);
    }
  } else if (Array.isArray(prev) && Array.isArray(next) && keyed(prev) && keyed(next)) {
    const before = new Map((prev as { id: string }[]).map(e => [e.id, e]));
    const after = new Set((next as { id: string }[]).map(e => e.id));
    for (const id of before.keys()) if (!after.has(id)) out.push({ p: [...path, id], d: true });
    for (const e of next as { id: string }[]) {
      const old = before.get(e.id);
      if (old === undefined) out.push({ p: [...path, e.id], v: e });
      else diff(old, e, [...path, e.id], out);
    }
  } else if (JSON.stringify(prev) !== JSON.stringify(next)) out.push({ p: path, v: next });
  return out;
}

type Stamp = [number, string];
const later = (a: Stamp | undefined, b: Stamp) => !!a && (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]));

/** Lets a new list item land where creation time puts it, the same on every computer. */
export interface Order { rank: (path: Path) => Stamp | undefined }

/** The tree with one edit made; a path that leads nowhere (its parent is gone) changes nothing. */
export function put(node: unknown, edit: Edit | Op, i = 0, order?: Order): unknown {
  const { p, v, d } = edit;
  const key = p[i], last = i === p.length - 1;
  if (Array.isArray(node)) {
    const at = node.findIndex(e => hasId(e) && e.id === key);
    if (last) {
      if (d) return at < 0 ? node : node.filter((_, j) => j !== at);
      if (at >= 0) return node.map((e, j) => (j === at ? v : e));
      // new item: before the first one created later; items without a stamp are older than any
      const mine: Stamp | undefined = 't' in edit ? [edit.t, edit.c] : undefined;
      const before = order && mine ? node.findIndex(e => hasId(e) && later(order.rank([...p.slice(0, i), e.id]), mine)) : -1;
      return before < 0 ? [...node, v] : [...node.slice(0, before), v, ...node.slice(before)];
    }
    return at < 0 ? node : node.map((e, j) => (j === at ? put(e, edit, i + 1, order) : e));
  }
  if (isObject(node)) {
    if (last) {
      if (!d) return { ...node, [key]: v };
      const { [key]: _gone, ...rest } = node;
      return rest;
    }
    return key in node ? { ...node, [key]: put(node[key], edit, i + 1, order) } : node;
  }
  return node;
}

export const apply = <T>(tree: T, edits: (Edit | Op)[], order?: Order): T => edits.reduce<unknown>((t, e) => put(t, e, 0, order), tree) as T;

/** One computer's clock and what it knows of the latest write to each path. */
export class Replica {
  private time = 0;
  private seen = new Map<string, Op>();
  constructor(readonly id: string) {}

  /** For `apply`: where the item an op creates belongs among the others. */
  readonly order: Order = { rank: path => { const o = this.seen.get(JSON.stringify(path)); return o && [o.t, o.c]; } };

  /** The clock to hand over to a computer that joins, so its writes are later than all of ours. */
  get clock() { return this.time; }
  syncClock(time: number) { this.time = Math.max(this.time, time); }

  /** Stamps the changes made here. */
  stamp(edits: Edit[]): Op[] {
    const t = ++this.time;
    return edits.map(e => { const op = { ...e, t, c: this.id }; this.seen.set(JSON.stringify(e.p), op); return op; });
  }

  /**
   * The writes of others that are newer than what is known for their path. A write of a whole item brings
   * with it the newer writes below it that came earlier, since writing the item over would lose them.
   */
  accept(ops: Op[]): Op[] {
    const out: Op[] = [];
    for (const op of ops) {
      this.time = Math.max(this.time, op.t);
      const known = this.seen.get(JSON.stringify(op.p)), mine: Stamp = [op.t, op.c];
      if (known && !later(mine, [known.t, known.c])) continue;
      // a write below an item that was written whole (or deleted) later than this one is out of date
      let stale = false;
      for (let k = 1; k < op.p.length && !stale; k++) {
        const above = this.seen.get(JSON.stringify(op.p.slice(0, k)));
        stale = !!above && later([above.t, above.c], mine);
      }
      if (stale) continue;
      this.seen.set(JSON.stringify(op.p), op);
      out.push(op);
      if (op.d || (typeof op.v === 'object' && op.v !== null)) {
        for (const below of this.seen.values()) {
          if (below.p.length > op.p.length && op.p.every((x, j) => below.p[j] === x) && later([below.t, below.c], mine)) out.push(below);
        }
      }
    }
    return out;
  }
}
