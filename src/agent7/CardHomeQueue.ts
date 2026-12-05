import type { Item, Section } from './model';

/** The places a request can be other than waiting on the authorizer. */
export type ListView = Exclude<Section, 'needs'>;

export const LISTS: Array<{ id: ListView; label: string; note: string }> = [
  { id: 'progress', label: 'In progress', note: 'With the agent, a payer, a provider, or the patient' },
  { id: 'done', label: 'Done', note: 'Approved and recorded' },
  { id: 'watching', label: 'Active approvals', note: 'The agent tracks visits used and end dates' },
];

/**
 * The requests waiting on the authorizer, in the order they are worked through. The order they had is
 * kept: a request that stops needing the authorizer drops out, except `keep` (the one on the card, which
 * holds its place until they move on), and one that starts needing them joins at the end. Returns the
 * same array when nothing changed.
 */
export function syncQueue(queue: string[], items: Item[], keep: string | null): string[] {
  const waiting = items.filter((item) => item.section === 'needs').map((item) => item.id);
  const held = new Set(waiting);
  if (keep && items.some((item) => item.id === keep)) held.add(keep);
  const kept = queue.filter((id) => held.has(id));
  const known = new Set(kept);
  const next = [...kept, ...waiting.filter((id) => !known.has(id))];
  return next.length === queue.length && next.every((id, index) => id === queue[index]) ? queue : next;
}

/** True when a key press belongs to something the user is typing in, or to a dialog over the page. */
export function keyIsTaken(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return true;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (target?.closest('input, textarea, select, [contenteditable="true"], [role="tablist"], [role="menu"]')) return true;
  return document.querySelector('[aria-modal="true"]') !== null;
}
