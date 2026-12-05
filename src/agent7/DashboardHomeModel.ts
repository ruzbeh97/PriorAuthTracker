import { plural } from '../agent5/model';
import { KINDS, inSection, ofKind, type Item, type Kind, type Section } from './model';

export const TILES: Array<{ id: Section; label: string }> = [
  { id: 'needs', label: 'Needs you' },
  { id: 'progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'watching', label: 'Active approvals' },
];

export const EMPTY_LIST: Record<Exclude<Section, 'needs'>, string> = {
  progress: 'Nothing is in progress right now.',
  done: 'Nothing has been approved and recorded yet.',
  watching: 'No active approvals are being watched yet.',
};

const SHORT_KIND: Record<Kind, { one: string; many: string }> = {
  stopped: { one: 'stopped', many: 'stopped' },
  denied: { one: 'denial', many: 'denials' },
  confirm: { one: 'to confirm', many: 'to confirm' },
  extension: { one: 'extension', many: 'extensions' },
  draft: { one: 'draft', many: 'drafts' },
  patient: { one: 'patient text', many: 'patient texts' },
};

/** The one line under a tile's number. */
export function tileDetail(section: Section, items: Item[]): string {
  if (section === 'needs') {
    const needs = inSection(items, 'needs');
    const top = KINDS.map((kind) => ({ kind, count: ofKind(needs, kind).length }))
      .filter((entry) => entry.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 2);
    if (top.length === 0) return 'Nothing is waiting on you';
    return top.map((entry) => plural(entry.count, SHORT_KIND[entry.kind].one, SHORT_KIND[entry.kind].many)).join(', ');
  }
  if (section === 'progress') {
    const held = (holders: Array<Item['holder']>) => items.filter((item) => holders.includes(item.holder)).length;
    const parts = [
      { count: held(['agent']), who: 'the agent' },
      { count: held(['payer']), who: 'payers' },
      { count: held(['others', 'patient']), who: 'others' },
    ].filter((part) => part.count > 0);
    if (parts.length === 0) return 'Nothing is in motion';
    return parts.map((part) => `${part.count} with ${part.who}`).join(', ');
  }
  return section === 'done' ? 'Approved and recorded' : 'Being watched for visits and dates';
}

/**
 * A request stays where it was opened, so deciding it does not move it out from under the authorizer:
 * the same list, the same group, under the same neighbour.
 */
export interface Pin {
  id: string;
  section: Section;
  kind: Kind | null;
  /** The requests listed above it in its group when it was opened, top first. */
  above: string[];
}

export function pinFor(items: Item[], id: string | null): Pin | null {
  const item = id ? items.find((entry) => entry.id === id) : undefined;
  if (!item) return null;
  const group = items.filter((entry) => entry.section === item.section && entry.kind === item.kind);
  return { id: item.id, section: item.section, kind: item.kind, above: group.slice(0, group.indexOf(item)).map((entry) => entry.id) };
}

/** The requests a tile lists, with the pinned one held in its place. */
export function listFor(items: Item[], section: Section, pin: Pin | null): Item[] {
  const held = pin ? items.find((item) => item.id === pin.id) : undefined;
  const list = items.filter((item) => item.section === section && item !== held);
  if (!held || pin?.section !== section) return list;
  const inGroup = (item: Item) => item.kind === pin.kind;
  // The list reorders as the agent works, so the place is found from the nearest neighbour still there.
  const neighbour = pin.above.findLast((id) => list.some((item) => item.id === id && inGroup(item)));
  const first = list.findIndex(inGroup);
  const at = neighbour ? list.findIndex((item) => item.id === neighbour) + 1 : first === -1 ? list.length : first;
  list.splice(at, 0, held);
  return list;
}

export interface KindGroup {
  kind: Kind;
  list: Item[];
  /** How many in the group still wait on the authorizer. */
  waiting: number;
}

/** What needs the authorizer, by kind of decision, most pressing first. */
export function groupByKind(needs: Item[], pin: Pin | null): KindGroup[] {
  const kindIn = (item: Item) => (pin?.id === item.id ? pin.kind : item.kind);
  return KINDS.flatMap((kind) => {
    const list = needs.filter((item) => kindIn(item) === kind);
    return list.length > 0 ? [{ kind, list, waiting: list.filter((item) => item.section === 'needs').length }] : [];
  });
}

/** The next request down the list that still waits on the authorizer, wrapping to the top once the end is reached. */
export function nextAfter(list: Item[], id: string): Item | null {
  const index = list.findIndex((item) => item.id === id);
  const waiting = (item: Item) => item.section === 'needs' && item.id !== id;
  return list.slice(index + 1).find(waiting) ?? list.find(waiting) ?? null;
}
