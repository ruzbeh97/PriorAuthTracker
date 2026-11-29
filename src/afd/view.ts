import type { AgentId } from '../agent3/model';
import type { Lane, Scope, WorkItem } from './work';

/** What a redesigned page remembers while the authorizer works through it, kept by the tracker so Back returns to the same place. */
export interface AfdView {
  scope: Scope;
  /** The item open beside the list, or under its row. Null for the page's summary. */
  open: string | null;
  /** Items dealt with in this sitting, with the lane each was in, so they stay where they were, ticked off. */
  done: Record<string, Lane>;
  /** Whether the Today list shows everything the agents have in hand. */
  trackOpen: boolean;
  /** The status board's two views of the same work. */
  boardTab: 'agents' | 'measures';
  /** The console's groups that are folded shut. */
  closedGroups: string[];
  /** The console's table narrowed to one agent. */
  agentFilter: AgentId | 'all';
  /** How many requests the last "approve several" sent, until the notice is dismissed. */
  batchSent: number | null;
  /** Agent 4.2's three views of the same work. The other versions do not read it. */
  tab: 'today' | 'measures' | 'table';
  /**
   * Agent 4.2: the item the authorizer just acted on while it was open, and where it sat. It keeps
   * that place, ticked, until they move on, so the list does not jump under them.
   */
  spot: { id: string; lane: Lane; before: string | null } | null;
}

export const INITIAL_AFD_VIEW: AfdView = {
  scope: 'mine',
  open: null,
  done: {},
  trackOpen: false,
  boardTab: 'agents',
  // "expired" is a group only Agent 4.2's table has.
  closedGroups: ['working', 'people', 'active', 'done', 'expired'],
  agentFilter: 'all',
  batchSent: null,
  tab: 'today',
  spot: null,
};

/** One line of a list. */
export interface Shown {
  item: WorkItem;
  /** Where the line sits, which for a finished item is where it was before it was dealt with. */
  lane: Lane;
  done: boolean;
}

const LANE_ORDER: Record<Lane, number> = { risk: 0, finish: 1, soon: 2, track: 3 };

/** The list in the order it is shown. An item the authorizer dealt with stays in its lane, ticked, after the ones still open. */
export function shownRows(items: WorkItem[], done: Record<string, Lane>): Shown[] {
  return items
    .map((item): Shown => {
      const was = done[item.id];
      const finished = !!was && item.lane === 'track';
      return { item, lane: finished ? was : item.lane, done: finished };
    })
    .sort((a, b) => LANE_ORDER[a.lane] - LANE_ORDER[b.lane] || Number(a.done) - Number(b.done));
}

/** Remembers the lane an item was in as the authorizer acts on it. Items the agents already hold are left alone. */
export function markDone(view: AfdView, item: WorkItem): AfdView {
  if (item.lane === 'track' || view.done[item.id]) return view;
  return { ...view, done: { ...view.done, [item.id]: item.lane } };
}

export interface Counts {
  risk: number;
  finish: number;
  soon: number;
  /** Dealt with in this sitting. */
  done: number;
  /** With the agents all along. */
  track: number;
}

export function countRows(rows: Shown[]): Counts {
  const open = (lane: Lane) => rows.filter((row) => row.lane === lane && !row.done).length;
  return {
    risk: open('risk'),
    finish: open('finish'),
    soon: open('soon'),
    done: rows.filter((row) => row.done).length,
    track: rows.filter((row) => row.lane === 'track').length,
  };
}

/** The next item that needs the authorizer after the one on screen, wrapping to the top of the list. */
export function nextOpen(rows: Shown[], currentId: string | null): Shown | null {
  const waiting = rows.filter((row) => row.lane !== 'track');
  const open = waiting.filter((row) => !row.done && row.item.id !== currentId);
  if (open.length === 0) return null;
  const at = waiting.findIndex((row) => row.item.id === currentId);
  if (at < 0) return open[0];
  return waiting.slice(at + 1).find((row) => !row.done) ?? open[0];
}
