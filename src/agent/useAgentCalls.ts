import { useEffect, useRef } from 'react';

/** Runs tool calls from agents (desktop app only) with the newest state of the window. */
export function useAgentCalls(run: (name: string, args: Record<string, unknown>) => Promise<unknown>) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const bridge = (window as any).electron?.agent;
    if (!bridge) return;
    let queue = Promise.resolve(); // one call at a time, each sees the result of the one before
    return bridge.onCall((id: string, name: string, args: Record<string, unknown>) => {
      queue = queue.then(() => latest.current(name, args))
        .then(value => bridge.reply(id, true, value), error => bridge.reply(id, false, (error as Error).message));
    });
  }, []);
}
