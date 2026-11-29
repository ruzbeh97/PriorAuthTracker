import type { AfdView, Shown } from '../afd/view';
import type { Lane, WorkItem } from '../afd/work';

const LANE_ORDER: Record<Lane, number> = { risk: 0, finish: 1, soon: 2, track: 3 };

/**
 * The list in the order it is shown. Every item sits in the lane it is really in, so the rows
 * under a heading are the ones its count counts. The one exception is the item the authorizer just
 * acted on while it was open: it stays where it was, ticked, until they move on, so the list does
 * not jump under them and Next still means "the one after this".
 */
export function placedRows(items: WorkItem[], view: AfdView): Shown[] {
  const spot = view.spot && view.spot.id === view.open ? view.spot : null;
  const rows: Shown[] = [];
  let held: Shown | null = null;
  for (const item of items) {
    if (spot && item.id === spot.id && item.lane === 'track') held = { item, lane: spot.lane, done: true };
    else rows.push({ item, lane: item.lane, done: false });
  }
  if (!held || !spot) return rows;
  const kept = held;
  // Back where it was: ahead of the row that used to follow it, or at the end of its lane.
  const before = spot.before ? rows.findIndex((row) => row.item.id === spot.before && row.lane === kept.lane) : -1;
  const at = before >= 0 ? before : rows.findLastIndex((row) => LANE_ORDER[row.lane] <= LANE_ORDER[kept.lane]) + 1;
  rows.splice(at, 0, kept);
  return rows;
}

/** Where an item sits in the list, remembered as it is acted on. Nothing for an item the agents already hold. */
export function spotOf(rows: Shown[], id: string): AfdView['spot'] {
  const at = rows.findIndex((row) => row.item.id === id);
  if (at < 0 || rows[at].lane === 'track') return null;
  const { lane } = rows[at];
  const after = rows[at + 1];
  return { id, lane, before: after && after.lane === lane ? after.item.id : null };
}
