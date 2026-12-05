import type { AuthRecord, NoteEntry, TimelineEntry } from '../types';
import { AGENT_NAMES } from './scripts';
import type { RecordUpdate } from './types';

/**
 * Applies the agent's edits to tracker records. Notes and activity entries carry the update id,
 * so applying the same update twice leaves the record unchanged. `signedAs` is the one name every
 * update carries in the versions with a single agent.
 */
export function applyAgentUpdates(records: AuthRecord[], updates: RecordUpdate[], signedAs?: string): AuthRecord[] {
  if (updates.length === 0) return records;
  return records.map((record) => {
    const mine = updates.filter((update) => update.recordId === record.id);
    if (mine.length === 0) return record;
    let next: AuthRecord = record;
    for (const update of mine) {
      const moved = !!update.patch.state && update.patch.state !== next.state;
      next = { ...next, ...update.patch, ...(moved ? { stateChangedAt: update.at } : {}) };
      if (!update.note) continue;
      const noteId = `agent-n-${update.id}`;
      if (next.notes.some((note) => note.id === noteId)) continue;
      const author = signedAs ?? AGENT_NAMES[update.by ?? 'response'];
      const note: NoteEntry = { id: noteId, text: update.note, author, timestamp: update.at };
      const entry: TimelineEntry = {
        id: `agent-tl-${update.id}`,
        timestamp: update.at,
        author,
        action: { kind: 'note_added', text: update.note },
      };
      next = { ...next, notes: [...next.notes, note], timeline: [...(next.timeline ?? []), entry] };
    }
    return next;
  });
}

/** True once an update's fields are on the record, which is when it is safe to pass along. */
export function agentUpdateLanded(record: AuthRecord, update: RecordUpdate): boolean {
  const patch = update.patch as Record<string, unknown>;
  const current = record as unknown as Record<string, unknown>;
  return Object.keys(patch).every((key) => current[key] === patch[key]);
}
