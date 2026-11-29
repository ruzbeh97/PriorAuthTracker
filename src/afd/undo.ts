import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a step taken from a row waits before it happens. */
const UNDO_MS = 5000;

function without(record: Record<string, string>, id: string): Record<string, string> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
}

export interface Undoable {
  /** What each waiting step says while it waits, keyed by the item it belongs to. */
  pending: Record<string, string>;
  /** Takes a step after a short wait, unless it is taken back first. */
  start: (id: string, saying: string, run: () => void) => void;
  undo: (id: string) => void;
}

/**
 * A step taken straight from a row sends something to a payer or a patient with one click, and that
 * cannot be recalled. So it waits a few seconds first, and the row offers to take it back.
 */
export function useUndoable(): Undoable {
  const [pending, setPending] = useState<Record<string, string>>({});
  const timers = useRef(new Map<string, { handle: number; run: () => void }>());

  const start = useCallback((id: string, saying: string, run: () => void) => {
    if (timers.current.has(id)) return;
    const handle = window.setTimeout(() => {
      timers.current.delete(id);
      setPending((before) => without(before, id));
      run();
    }, UNDO_MS);
    timers.current.set(id, { handle, run });
    setPending((before) => ({ ...before, [id]: saying }));
  }, []);

  const undo = useCallback((id: string) => {
    const entry = timers.current.get(id);
    if (!entry) return;
    window.clearTimeout(entry.handle);
    timers.current.delete(id);
    setPending((before) => without(before, id));
  }, []);

  // Leaving the page takes the steps that were waiting, since nobody is left to take them back.
  useEffect(() => {
    const waiting = timers.current;
    return () => {
      for (const { handle, run } of waiting.values()) {
        window.clearTimeout(handle);
        run();
      }
      waiting.clear();
    };
  }, []);

  return { pending, start, undo };
}
