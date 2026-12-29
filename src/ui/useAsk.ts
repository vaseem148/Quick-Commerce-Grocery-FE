import { useCallback, useEffect, useRef, useState } from 'react';
import { ask } from '../api';

interface How {
  /** Reads again when this changes. */
  again?: unknown;
  /** Seconds after which it reads again by itself. */
  every?: number;
  /** Something to send along. */
  body?: unknown;
}

/** Reads something from the server. The old answer stays until the new one is there. */
export function useAsk<T>(path: string | null, { again = 0, every = 0, body }: How = {}) {
  const sent = body === undefined ? undefined : JSON.stringify(body);
  const [state, setState] = useState<{ path: string | null; data?: T; trouble?: string; busy: boolean }>({
    path: null,
    busy: true,
  });
  const asked = useRef(0);
  const load = useCallback(() => {
    if (!path) return;
    const mine = ++asked.current;
    setState((old) => ({ ...old, busy: true }));
    ask<T>(path, sent === undefined ? undefined : JSON.parse(sent)).then(
      (data) => mine === asked.current && setState({ path, data, busy: false }),
      (trouble: Error) => mine === asked.current && setState({ path, trouble: trouble.message, busy: false }),
    );
  }, [path, sent]);
  useEffect(load, [load, again]);
  useEffect(() => {
    if (!every) return;
    const timer = setInterval(() => !document.hidden && load(), every * 1000);
    return () => clearInterval(timer);
  }, [load, every]);
  const fresh = state.path === path;
  return { data: fresh ? state.data : undefined, trouble: fresh ? state.trouble : undefined, busy: state.busy, load };
}
