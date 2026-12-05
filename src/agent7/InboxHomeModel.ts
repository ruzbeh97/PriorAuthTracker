import type { AgentCase } from '../agent/types';
import { oneAgent } from '../agent/voice';
import type { Item } from './model';

/** The lists the inbox switches between. Active approvals sit with what is done. */
export type Tab = 'needs' | 'progress' | 'done';

export const TABS: Array<{ id: Tab; label: string; empty: string }> = [
  { id: 'needs', label: 'Needs you', empty: 'Nothing needs you right now.' },
  { id: 'progress', label: 'In progress', empty: 'Nothing is in progress.' },
  { id: 'done', label: 'Done', empty: 'Nothing is done yet.' },
];

export function tabOf(item: Item): Tab {
  return item.section === 'watching' ? 'done' : item.section;
}

/**
 * A tab's list as it stood when the tab was opened. Requests keep their place in it after they move on,
 * so a decision never pulls a row out from under the authorizer.
 */
export interface InboxView {
  tab: Tab;
  ids: string[];
}

export function viewOf(tab: Tab, items: Item[]): InboxView {
  return { tab, ids: items.filter((item) => tabOf(item) === tab).map((item) => item.id) };
}

/**
 * The requests a view lists: everything it held when it was opened, in that order, plus anything that has
 * joined the tab since, slotted in by urgency among the ones still there.
 */
export function listOf(view: InboxView, items: Item[]): Item[] {
  const rank = new Map(items.map((item, index) => [item.id, index]));
  const byId = new Map(items.map((item) => [item.id, item]));
  const list = view.ids.flatMap((id) => byId.get(id) ?? []);
  const held = new Set(view.ids);
  for (const item of items) {
    if (tabOf(item) !== view.tab || held.has(item.id)) continue;
    const at = list.findIndex((entry) => tabOf(entry) === view.tab && rank.get(entry.id)! > rank.get(item.id)!);
    if (at === -1) list.push(item);
    else list.splice(at, 0, item);
  }
  return list;
}

/** The next request below this one in the list that still waits on the authorizer, wrapping to the top. */
export function nextInList(list: Item[], after: string): Item | null {
  const index = list.findIndex((item) => item.id === after);
  if (index === -1) return null;
  const waiting = (item: Item) => item.section === 'needs' && item.id !== after;
  return list.slice(index + 1).find(waiting) ?? list.slice(0, index).find(waiting) ?? null;
}

/** A request with its log reworded for one agent. What the authorizer typed is left as typed. */
export function inOneVoice(agentCase: AgentCase): AgentCase {
  return {
    ...agentCase,
    events: agentCase.events.map((event) => (event.byUser ? event : { ...event, text: oneAgent(event.text) })),
  };
}
