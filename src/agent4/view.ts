import { Sun } from 'lucide-react';
import { TRACK_GROUPS, type AttentionItem, type Section } from './attention';

/** The home tab of the Agent 4 main page. */
export const TODAY_HOME = { label: 'Today', Icon: Sun };

/** Where an item sat when the authorizer dealt with it, so it can stay there, ticked off. */
export interface DoneMark {
  section: 'now' | 'soon';
  rank: number;
  /** Acting on an item moves it, which would otherwise reorder it among items of the same rank. */
  since: number;
}

/** What the Today page remembers while the authorizer works through it. */
export interface TodayView {
  /** The item open on the right, or null for the day's summary. */
  selected: string | null;
  done: Record<string, DoneMark>;
  /** Whether the on-track list is expanded. */
  trackOpen: boolean;
}

export const INITIAL_TODAY: TodayView = { selected: null, done: {}, trackOpen: false };

/** Remembers where an item sat as the authorizer acts on it. Items the agents already hold are left alone. */
export function markDone(view: TodayView, item: AttentionItem): TodayView {
  if (item.section === 'track' || view.done[item.id]) return view;
  const mark: DoneMark = { section: item.section, rank: item.rank, since: item.since };
  return { ...view, done: { ...view.done, [item.id]: mark } };
}

/** One line of the list. */
export interface Row {
  item: AttentionItem;
  section: Section;
  rank: number;
  since: number;
  /** Dealt with in this sitting and back with the agents. It keeps its place so the list does not jump. */
  checked: boolean;
}

const SECTION_ORDER: Record<Section, number> = { now: 0, soon: 1, track: 2 };

function groupOrder(item: AttentionItem): number {
  return TRACK_GROUPS.findIndex((group) => group.id === item.group);
}

/**
 * The list in the order it is shown. An item the authorizer acted on keeps the place it had,
 * whether it is back with the agents or has come back for another decision.
 */
export function rowsFor(items: AttentionItem[], done: Record<string, DoneMark>): Row[] {
  return items
    .map((item): Row => {
      const mark = done[item.id];
      if (!mark) return { item, section: item.section, rank: item.rank, since: item.since, checked: false };
      return { item, section: mark.section, rank: mark.rank, since: mark.since, checked: item.section === 'track' };
    })
    .sort((a, b) => {
      if (a.section !== b.section) return SECTION_ORDER[a.section] - SECTION_ORDER[b.section];
      if (a.section === 'track') {
        return groupOrder(a.item) - groupOrder(b.item) || a.item.facts.patient.localeCompare(b.item.facts.patient);
      }
      return a.rank - b.rank || a.since - b.since || a.item.facts.patient.localeCompare(b.item.facts.patient);
    });
}

/** Rows that still wait on the authorizer, most pressing first. */
export function openRows(rows: Row[]): Row[] {
  return rows.filter((row) => row.section !== 'track' && !row.checked);
}

/** The next item that needs the authorizer after the one on screen, wrapping to the top of the list. */
export function nextOpen(rows: Row[], currentId: string | null): Row | null {
  const open = openRows(rows).filter((row) => row.item.id !== currentId);
  if (open.length === 0) return null;
  const order = rows.filter((row) => row.section !== 'track');
  const at = order.findIndex((row) => row.item.id === currentId);
  if (at < 0) return open[0];
  return order.slice(at + 1).find((row) => !row.checked) ?? open[0];
}

export interface Counts {
  /** Still waiting on the authorizer. */
  now: number;
  soon: number;
  /** Dealt with in this sitting. */
  done: number;
  /** With the agents all along. */
  track: number;
}

export function countRows(rows: Row[]): Counts {
  const open = openRows(rows);
  return {
    now: open.filter((row) => row.section === 'now').length,
    soon: open.filter((row) => row.section === 'soon').length,
    done: rows.filter((row) => row.checked).length,
    track: rows.filter((row) => row.section === 'track').length,
  };
}
