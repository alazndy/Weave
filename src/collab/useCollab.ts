import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page, ProductTemplate, ProjectMetadata, ProjectModel } from '../types';
import { apply, diff, Replica, type Op } from './sync';

/** What a session shares: everything of the project but the local view (zoom, selection, open page). */
export interface Shared { pages: Page[]; parts: ProductTemplate[]; meta: ProjectMetadata; models: ProjectModel[] }
const ROOTS: (keyof Shared)[] = ['pages', 'parts', 'meta', 'models'];

export interface Peer { id: string; name: string; color: string; host: boolean }
export type CollabStatus = 'off' | 'connecting' | 'hosting' | 'joined' | 'lost';
export type CollabError = 'code' | 'locked' | 'full' | 'unreachable' | 'address' | 'busy';

interface Bridge {
  host(name: string): Promise<{ error?: string; port: number; code: string; addresses: string[] }>;
  join(address: string, code: string, name: string): Promise<{ error?: string }>;
  send(message: unknown): Promise<boolean>;
  leave(): Promise<void>;
  onEvent(cb: (message: any) => void): () => void;
}
/** Only the desktop app can host or join: the network part lives in its main process. */
export const collabBridge = () => (typeof window === 'undefined' ? undefined : (window as unknown as { electron?: { collab?: Bridge } }).electron?.collab);

interface Options {
  shared: Shared;
  set: { [K in keyof Shared]: (change: (previous: Shared[K]) => Shared[K]) => void };
  /** A guest gets the host's project as a project of its own. */
  load: (project: Shared) => void;
}

export function useCollab({ shared, set, load }: Options) {
  const [status, setStatus] = useState<CollabStatus>('off');
  const [peers, setPeers] = useState<Peer[]>([]);
  const [info, setInfo] = useState<{ addresses: string[]; port: number; code: string } | null>(null);

  const latest = useRef({ shared, set, load });
  latest.current = { shared, set, load };
  const replica = useRef<Replica | null>(null);
  const synced = useRef<Shared | null>(null);   // what every computer is known to have
  const baseline = useRef(false);                // a guest's project has been loaded and is to become the baseline
  const ready = useRef(false);
  const waiting = useRef<Op[][]>([]);            // changes of others that came before the project did
  const timer = useRef<number>(0);

  const send = useCallback((message: unknown) => { void collabBridge()?.send(message).then(ok => { if (!ok) setStatus(s => (s === 'off' ? s : 'lost')); }); }, []);

  const applyRemote = useCallback((ops: Op[]) => {
    const r = replica.current;
    if (!r || !synced.current) return;
    const edits = r.accept(ops);
    if (!edits.length) return;
    for (const key of ROOTS) {
      const mine = edits.filter(e => e.p[0] === key);
      // the root key stays in the path, so ranks of new items are looked up under their full path
      if (mine.length) (latest.current.set[key] as (f: (p: unknown) => unknown) => void)(prev => (apply({ [key]: prev } as Record<string, unknown>, mine, r.order))[key]);
    }
    synced.current = apply(synced.current, edits, r.order);
  }, []);

  const flush = useCallback(() => {
    const r = replica.current, base = synced.current;
    if (!r || !base) return;
    const current = latest.current.shared;
    const edits = diff(base, current);
    if (!edits.length) return;
    synced.current = current;
    send({ t: 'ops', ops: r.stamp(edits) });
  }, [send]);

  // after each change of the project: the first one after loading becomes the baseline, the rest go out
  useEffect(() => {
    if (baseline.current) {
      baseline.current = false;
      synced.current = shared;
      ready.current = true;
      waiting.current.splice(0).forEach(applyRemote);
      return;
    }
    if (!ready.current) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 40); // a drag makes many changes: send them together
  }, [shared, applyRemote, flush]);

  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    replica.current = null; synced.current = null; baseline.current = false; ready.current = false; waiting.current = [];
    setPeers([]); setInfo(null);
  }, []);

  useEffect(() => collabBridge()?.onEvent(m => {
    switch (m.t) {
      case 'welcome': setPeers(m.peers); break;
      case 'peer-join': setPeers(p => [...p.filter(x => x.id !== m.peer.id), m.peer]); break;
      case 'peer-leave': setPeers(p => p.filter(x => x.id !== m.id)); break;
      case 'need-state': send({ t: 'state', to: m.for, data: latest.current.shared, clock: replica.current?.clock ?? 0 }); break;
      case 'state':
        if (!replica.current || ready.current) break;
        replica.current.syncClock(m.clock);
        baseline.current = true;
        latest.current.load(m.data);
        setStatus('joined');
        break;
      case 'ops': if (ready.current) applyRemote(m.ops); else waiting.current.push(m.ops); break;
      case 'closed': case 'ended': reset(); setStatus('lost'); break;
    }
  }), [applyRemote, reset, send]);

  useEffect(() => () => { void collabBridge()?.leave(); }, []);

  const host = useCallback(async (name: string): Promise<CollabError | null> => {
    const bridge = collabBridge();
    if (!bridge) return 'unreachable';
    replica.current = new Replica(crypto.randomUUID());
    synced.current = latest.current.shared;
    ready.current = true;
    const r = await bridge.host(name);
    if (r.error) { reset(); return r.error as CollabError; }
    setInfo({ addresses: r.addresses, port: r.port, code: r.code });
    setStatus('hosting');
    return null;
  }, [reset]);

  const join = useCallback(async (address: string, code: string, name: string): Promise<CollabError | null> => {
    const bridge = collabBridge();
    if (!bridge) return 'unreachable';
    replica.current = new Replica(crypto.randomUUID());
    synced.current = null; ready.current = false; baseline.current = false; waiting.current = [];
    setStatus('connecting');
    const r = await bridge.join(address, code, name);
    if (r.error) { reset(); setStatus('off'); return r.error as CollabError; }
    return null;
  }, [reset]);

  const leave = useCallback(async () => { await collabBridge()?.leave(); reset(); setStatus('off'); }, [reset]);

  return { status, active: status === 'hosting' || status === 'joined', peers, info, host, join, leave, available: !!collabBridge() };
}
