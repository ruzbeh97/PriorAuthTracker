import { useMemo } from 'react';
import type { Entry, Queue, StepId } from '../agent61/model';

// What Agent 6.2's dashboards share: which side a request is on, and what each side lists.
// An authorizer carries two lists in mind: the requests already sent, which they are waiting to hear
// back on, and the new requests still to send. Each dashboard version draws the two sides its own way.

export type Side = 'sent' | 'fresh';

/** How many requests a group names before the rest become a count. */
export const SHOWN = 4;

/**
 * Which side a request is on. A request is new until it has gone to the payer. A submission that stopped
 * part-way counts as sent, since it left the authorizer's hands, and an appeal follows a request that was sent.
 * An extension is a new request for more visits, so it is new until it goes out.
 */
export function sideOf(entry: Entry): Side {
  const { stage, round } = entry.agentCase;
  if (round === 'appeal') return 'sent';
  return stage === 'assembling' || stage === 'needs_info' || stage === 'draft_ready' || stage === 'extension_due' ? 'fresh' : 'sent';
}

export interface Group {
  id: string;
  title: string;
  /** The title cut to a word or two, for the breakdown at the top of the side. */
  short: string;
  sub: string;
  /** A Material Symbols glyph. */
  icon: string;
  tone: 'alert' | 'you' | 'others';
  entries: Entry[];
  /** The view of the queue that lists these and more like them, when there is one. */
  step?: StepId;
}

/** What is on a side and needs nobody at the clinic, as a count. */
export interface Quiet {
  id: string;
  label: string;
  tone: 'payer' | 'done' | 'agent';
  count: number;
  step: StepId;
}

export interface SideData {
  /** How many requests on this side wait on the authorizer. */
  needs: number;
  groups: Group[];
  quiet: Quiet[];
}

/** A group's first few requests. The tour follows one request, so while it runs that one is always among them. */
export function firstFew(entries: Entry[], keep: string | null, limit = SHOWN): Entry[] {
  const first = entries.slice(0, limit);
  const kept = keep ? entries.find((entry) => entry.id === keep) : undefined;
  if (!kept || first.includes(kept)) return first;
  return [...first.slice(0, limit - 1), kept];
}

/** Requests with someone else, the ones with a close date first. */
function byDate(a: Entry, b: Entry): number {
  if (a.due && b.due) return a.due.due.getTime() - b.due.due.getTime();
  if (a.due || b.due) return a.due ? -1 : 1;
  return Date.parse(b.agentCase.updatedAt) - Date.parse(a.agentCase.updatedAt);
}

/** The two sides of the queue: on each, what waits on the authorizer, what waits on others, and the rest as counts. */
export function useSides(queue: Queue): Record<Side, SideData> {
  const { needs, entries } = queue;
  return useMemo(() => {
    const on = (side: Side, list: Entry[]) => list.filter((entry) => sideOf(entry) === side);
    const waiting = entries.filter((entry) => entry.holder === 'others' || entry.holder === 'patient').sort(byDate);
    const sentNeeds = on('sent', needs);
    const freshNeeds = on('fresh', needs);
    const count = (side: Side, test: (entry: Entry) => boolean) => on(side, entries).filter(test).length;
    return {
      sent: {
        needs: sentNeeds.length,
        groups: [
          {
            id: 'stopped',
            title: 'Stopped or had an error',
            short: 'Stopped',
            icon: 'error',
            sub: 'The agent could not finish sending these',
            tone: 'alert',
            entries: sentNeeds.filter((entry) => entry.kind === 'stopped'),
            step: 'stopped',
          },
          {
            id: 'back',
            title: 'The payer answered',
            short: 'Payer answered',
            icon: 'reply',
            sub: 'Denials, approvals to check, and texts to send',
            tone: 'you',
            entries: sentNeeds.filter((entry) => entry.kind !== 'stopped'),
            step: 'back',
          },
          {
            id: 'sent-others',
            title: 'Waiting on others',
            short: 'On others',
            icon: 'hourglass_top',
            sub: 'A provider or the patient has the next step',
            tone: 'others',
            entries: on('sent', waiting),
            // The queue keeps a sent request that waits on a provider or the patient with the payer's.
            step: 'payer',
          },
        ],
        quiet: [
          { id: 'payer', label: 'With the payer', tone: 'payer', count: count('sent', (entry) => entry.holder === 'payer' || entry.agentCase.stage === 'submitting'), step: 'payer' },
          { id: 'approved', label: 'Approved', tone: 'done', count: count('sent', (entry) => entry.step === 'approved'), step: 'approved' },
        ],
      },
      fresh: {
        needs: freshNeeds.length,
        groups: [
          {
            id: 'ready',
            title: 'Ready to send',
            short: 'Ready to send',
            icon: 'task',
            sub: 'Drafted by the agent, waiting for your approval',
            tone: 'you',
            entries: freshNeeds,
            step: 'ready',
          },
          {
            id: 'fresh-others',
            title: 'Waiting on others',
            short: 'On others',
            icon: 'hourglass_top',
            sub: 'A provider has to sign or add something first',
            tone: 'others',
            entries: on('fresh', waiting),
            step: 'build',
          },
        ],
        quiet: [{ id: 'build', label: 'Being prepared', tone: 'agent', count: count('fresh', (entry) => entry.holder === 'agent'), step: 'build' }],
      },
    } satisfies Record<Side, SideData>;
  }, [entries, needs]);
}
