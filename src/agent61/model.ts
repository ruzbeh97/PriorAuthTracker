import { useMemo } from 'react';
import { useAgent } from '../agent/agentStore';
import { caseSummary, firstName, portalById } from '../agent/scripts';
import { AUTH_AGENT_NAME, oneAgent } from '../agent/voice';
import type { AgentCase, AgentStage } from '../agent/types';
import { activityAlerts, comingUp, urgencyOf, type Alert, type DueItem, type Urgency } from '../agent3/alerts';
import { minutesSaved, plural } from '../agent5/model';
import { itemFor, type Item, type Kind } from '../agent7/model';
import type { AuthRecord } from '../types';

// Agent 6.1 has one agent, the Auth Agent, and two screens that read the same requests. The dashboard says
// what the authorizer needs to know and how far the agent has got. The queue is where the work is done:
// Agent 6 spread the same requests over a dashboard's step counts, its "Needs your decision" panel, its
// Activity panel, the agent list and each agent's page, and here every request is one entry, the step
// counts choose which entries are listed, and a date at risk rides on the entry it belongs to.

/** Which requests the queue is listing: everything that waits on the authorizer, or one step of the pipeline. */
export type StepId = 'needs' | 'build' | 'ready' | 'stopped' | 'payer' | 'back' | 'approved';

/** What the home is showing. Kept by the tracker, so coming back from a request's page lands in the same place. */
export interface QueueView {
  /** The dashboard is the overview. The queue is where the requests are worked. */
  screen: 'dashboard' | 'queue';
  /** The queue as a table whose rows open in place, or as a list with the request open beside it. */
  layout: 'list' | 'split';
  step: StepId;
  /** The request open in the queue. In the split view, with none chosen, the first one listed is shown. */
  open: string | null;
  /** A part of the queue's list to bring into view on arriving. */
  reveal?: 'notices';
}

export const INITIAL_QUEUE_VIEW: QueueView = { screen: 'dashboard', layout: 'list', step: 'needs', open: null };

export interface Entry extends Item {
  /** The step of the pipeline the request is on. */
  step: Exclude<StepId, 'needs'>;
  /** The date that goes wrong if nobody moves, when there is one. */
  due: DueItem | null;
  urgency: Urgency | null;
}

export interface StepInfo {
  id: Exclude<StepId, 'needs'>;
  title: string;
  /** Whose move a request on the step is: the authorizer's, or nobody's at the clinic's desk. */
  owner: 'you' | 'agent';
  /** What the step holds, under its name. */
  sub: string;
  /** Said when the step holds nothing. */
  empty: string;
}

/** The steps the queue can be narrowed to: the authorizer's three first, then the ones that need nothing from them. */
export const STEPS: StepInfo[] = [
  { id: 'ready', title: 'Ready for you', owner: 'you', sub: 'Drafts and extensions to approve', empty: 'No drafts are waiting for you.' },
  { id: 'stopped', title: 'Stopped sending', owner: 'you', sub: 'Submissions the agent could not finish', empty: 'No submission is stopped.' },
  { id: 'back', title: 'Back from the payer', owner: 'you', sub: 'Denials, approvals to confirm, and texts to send', empty: 'No payer answer is waiting for you.' },
  { id: 'build', title: 'Being prepared', owner: 'agent', sub: 'With the agent or a provider. Nothing here needs you', empty: 'Nothing is being prepared right now.' },
  { id: 'payer', title: 'With the payer', owner: 'agent', sub: 'Sent, and watched for the answer. Nothing here needs you', empty: 'Nothing is out with a payer.' },
  { id: 'approved', title: 'Approved', owner: 'agent', sub: 'Approved, and watched for visits and end dates', empty: 'Nothing is approved yet.' },
];

export function stepInfo(id: Exclude<StepId, 'needs'>): StepInfo {
  return STEPS.find((step) => step.id === id) ?? STEPS[0];
}

function stepOf(item: Item): Exclude<StepId, 'needs'> {
  switch (item.agentCase.stage) {
    case 'assembling':
    case 'needs_info':
    case 'submitting':
      return 'build';
    // A draft Autopilot is about to send is the drafting agent's own work.
    case 'draft_ready':
      return item.kind ? 'ready' : 'build';
    case 'extension_due':
      return 'ready';
    case 'blocked':
      return 'stopped';
    case 'confirm_update':
    case 'denied':
      return 'back';
    // An approval stays the authorizer's while its scheduling text waits to be sent or answered.
    case 'approved':
      return item.kind ? 'back' : 'approved';
    case 'monitoring':
      return 'approved';
    default:
      return 'payer';
  }
}

const KIND_ORDER: Record<Kind, number> = { stopped: 0, denied: 1, confirm: 2, extension: 3, draft: 4, patient: 5 };
const URGENT: Urgency[] = ['late', 'day'];

function pressing(entry: Entry): boolean {
  return entry.urgency !== null && URGENT.includes(entry.urgency);
}

/**
 * What waits on the authorizer, in the order to work it: anything with a date inside a day first, soonest
 * first, then by how much a request is held up (a stopped submission before a draft), newest first.
 */
function byPriority(a: Entry, b: Entry): number {
  const urgentA = pressing(a);
  const urgentB = pressing(b);
  if (urgentA !== urgentB) return urgentA ? -1 : 1;
  if (urgentA && urgentB) return a.due!.due.getTime() - b.due!.due.getTime();
  const kind = (a.kind ? KIND_ORDER[a.kind] : 9) - (b.kind ? KIND_ORDER[b.kind] : 9);
  if (kind !== 0) return kind;
  if (a.due && b.due) return a.due.due.getTime() - b.due.due.getTime();
  if (a.due || b.due) return a.due ? -1 : 1;
  return Date.parse(b.agentCase.updatedAt) - Date.parse(a.agentCase.updatedAt);
}

export interface Queue {
  entries: Entry[];
  /** Everything that waits on the authorizer, in the order to work it. */
  needs: Entry[];
  /** Requests with someone else that have a date inside three days. Not the authorizer's move, but worth a nudge. */
  atRisk: Entry[];
  /** Connections that are down, which hold up every request behind them. */
  connections: Alert[];
  /** Patterns and changes the agent noticed across requests. */
  notices: Alert[];
  counts: Record<StepId, number>;
  cases: AgentCase[];
}

/** Every request the agent holds, read the way the dashboard and the queue list them. */
export function useQueue(records: AuthRecord[], clock = 0): Queue {
  const { state, level } = useAgent();
  return useMemo(() => {
    const items = records.flatMap((record) => {
      const stored = state.cases[record.id];
      return stored ? [itemFor(record, stored, level, state.setup)] : [];
    });
    const cases = items.map((item) => item.agentCase);
    const dueById = new Map(comingUp(cases, records, state.messages).map((due) => [due.recordId, due]));
    const entries: Entry[] = items.map((item) => {
      const due = dueById.get(item.id) ?? null;
      return { ...item, step: stepOf(item), due, urgency: due ? urgencyOf(due.due) : null };
    });
    const needs = entries.filter((entry) => entry.section === 'needs').sort(byPriority);
    const atRisk = entries
      .filter((entry) => entry.section !== 'needs' && entry.urgency !== null && entry.urgency !== 'later')
      .sort((a, b) => a.due!.due.getTime() - b.due!.due.getTime());
    const alerts = activityAlerts(cases, state.setup, state.messages);
    const counts: Record<StepId, number> = { needs: needs.length, build: 0, ready: 0, stopped: 0, payer: 0, back: 0, approved: 0 };
    for (const entry of entries) counts[entry.step] += 1;
    return {
      entries,
      needs,
      atRisk,
      connections: alerts.filter((alert) => alert.kind === 'day'),
      notices: alerts.filter((alert) => alert.kind === 'surprise'),
      counts,
      cases,
    };
    // The clock changes when the demo's connections break, which nothing in the store records.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, state.cases, state.setup, state.messages, level, clock]);
}

/** The entries one view of the queue lists, in order. */
export function entriesFor(queue: Queue, step: StepId): Entry[] {
  if (step === 'needs') return queue.needs;
  const own = queue.entries.filter((entry) => entry.step === step);
  if (stepInfo(step).owner === 'you') return own.sort(byPriority);
  // Nothing here waits on the authorizer, so a date that is close is the only reason to look at one first.
  const close = (entry: Entry) => entry.urgency !== null && entry.urgency !== 'later';
  return own.sort((a, b) => {
    if (close(a) !== close(b)) return close(a) ? -1 : 1;
    if (close(a) && close(b)) return a.due!.due.getTime() - b.due!.due.getTime();
    return Date.parse(b.agentCase.updatedAt) - Date.parse(a.agentCase.updatedAt);
  });
}

/** The step a list of stages belongs to, for a notice that points at "the stopped submissions" or "the drafts". */
export function stepForStages(stages: AgentStage[]): StepId {
  if (stages.includes('blocked')) return 'stopped';
  if (stages.includes('draft_ready') || stages.includes('extension_due')) return 'ready';
  if (stages.includes('denied') || stages.includes('confirm_update')) return 'back';
  if (stages.includes('assembling') || stages.includes('needs_info') || stages.includes('submitting')) return 'build';
  if (stages.includes('approved') || stages.includes('monitoring')) return 'approved';
  return 'payer';
}

/** One stretch of the road a request travels, for the dashboard's progress card. */
export interface Stage {
  id: 'build' | 'needs' | 'payer' | 'approved';
  label: string;
  count: number;
  /** What the count is made of, in a few words. */
  detail: string;
  /** The view of the queue that lists these requests. */
  step: StepId;
}

function parts(...list: Array<string | false>): string {
  return list.filter(Boolean).join(', ');
}

/** Where every open request is, in the order it moves: prepared, with the authorizer, with the payer, approved. */
export function stagesOf(queue: Queue): Stage[] {
  const { counts, entries } = queue;
  const onProvider = entries.filter((entry) => entry.step === 'build' && entry.holder === 'others').length;
  const working = counts.build - onProvider;
  const close = queue.atRisk.filter((entry) => entry.step === 'payer').length;
  const watched = entries.filter((entry) => entry.section === 'watching').length;
  return [
    {
      id: 'build',
      label: 'Being prepared',
      count: counts.build,
      detail: parts(working > 0 && `${working} with the agent`, onProvider > 0 && `${onProvider} waiting on a provider`) || 'Nothing in preparation',
      step: 'build',
    },
    {
      id: 'needs',
      label: 'Waiting on you',
      count: counts.needs,
      detail:
        parts(counts.ready > 0 && `${counts.ready} to approve`, counts.stopped > 0 && `${counts.stopped} stopped`, counts.back > 0 && `${counts.back} back from the payer`) ||
        'You are caught up',
      step: 'needs',
    },
    {
      id: 'payer',
      label: 'With the payer',
      count: counts.payer,
      detail: close > 0 ? `${plural(close, 'has', 'have')} a visit or deadline close` : counts.payer > 0 ? 'The agent is watching for the answers' : 'Nothing is out with a payer',
      step: 'payer',
    },
    {
      id: 'approved',
      label: 'Approved',
      count: counts.approved,
      detail: watched > 0 ? `${watched} watched for visits and end dates` : counts.approved > 0 ? 'Recorded on the tracker' : 'None yet',
      step: 'approved',
    },
  ];
}

/** What the agent is doing, in a sentence, from the same counts the progress card shows. */
export function statusOf(queue: Queue): string {
  const { counts } = queue;
  const doing = [
    counts.build > 0 && `preparing ${plural(counts.build, 'request')}`,
    counts.payer > 0 && `waiting on payers for ${counts.payer}`,
    counts.approved > 0 && `watching ${plural(counts.approved, 'approval')}`,
  ].filter((part): part is string => !!part);
  if (doing.length === 0) return 'The agent has nothing in progress.';
  if (doing.length <= 2) return `The agent is ${doing.join(' and ')}.`;
  return `The agent is ${doing.slice(0, -1).join(', ')}, and ${doing.at(-1)}.`;
}

const DRAFTED_EVENT = /^Drafted the (request|appeal|extension)/;
const SUBMITTED_EVENT = /^(Appeal submitted|Submitted) to /;
/** A reply the agent read, which the log writes as the source, a colon, and the answer. */
const ANSWER_EVENT = /^(Read an? |Transcribed |Checked )[^.]*: /;

/** What the agent got done since midnight, counted from its log. */
export interface DayWork {
  drafted: number;
  submitted: number;
  answers: number;
  /** Minutes the same steps would have taken by hand. An estimate. */
  minutes: number;
}

export function dayWorkOf(cases: AgentCase[]): DayWork {
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const today = cases.map((agentCase) => ({ ...agentCase, events: agentCase.events.filter((event) => Date.parse(event.at) >= since) }));
  const count = (pattern: RegExp) =>
    today.reduce((sum, agentCase) => sum + agentCase.events.filter((event) => !event.byUser && pattern.test(event.text)).length, 0);
  return { drafted: count(DRAFTED_EVENT), submitted: count(SUBMITTED_EVENT), answers: count(ANSWER_EVENT), minutes: minutesSaved(today) };
}

/** What the request is asking of the authorizer, or where it stands, in one sentence. */
export function headlineOf(entry: Entry): string {
  const { agentCase, criteria } = entry;
  const { snapshot } = agentCase;
  const portal = portalById(agentCase.portalId).name;
  const first = firstName(snapshot.patientName);
  switch (entry.kind) {
    case 'stopped':
      return agentCase.issue?.kind === 'clinical_question'
        ? `${snapshot.payerName} asks for a ${agentCase.issue.measure} the chart doesn't have.`
        : `${portal} can't find the member ID on file.`;
    case 'denied':
      return `${snapshot.payerName} did not approve it: ${lowerFirst(agentCase.denialReason ?? 'no reason given')}.`.replace(/\.\.$/, '.');
    case 'confirm':
      return `${snapshot.payerName} approved it. Check what the agent read before it goes on the tracker.`;
    case 'extension':
      return `Ask ${snapshot.payerName} for more visits before this approval runs out?`;
    case 'draft': {
      if (agentCase.round === 'appeal') return 'The appeal is drafted and ready for your review.';
      if (agentCase.round === 'extension') return 'The extension request is drafted and ready for your review.';
      const met = criteria.filter((row) => row.met).length;
      return met === criteria.length
        ? `All ${criteria.length} ${snapshot.payerName} criteria are met. Ready to send to ${portal}.`
        : `${met} of ${criteria.length} ${snapshot.payerName} criteria are met. Check the gap before it goes to ${portal}.`;
    }
    case 'patient':
      return agentCase.patientNotice === 'replied'
        ? `${first} replied and is ready to schedule.`
        : `Approved. The text telling ${first} is ready to send.`;
    default: {
      const summary = oneAgent(caseSummary(agentCase, criteria, { plain: true }), AUTH_AGENT_NAME);
      return /[.!?]$/.test(summary) ? summary : `${summary}.`;
    }
  }
}

function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

/** The request to move to after a decision: the next one in the list that still waits on the authorizer. */
export function nextAfter(list: Entry[], id: string | null): Entry | null {
  const waiting = list.filter((entry) => entry.section === 'needs' && entry.id !== id);
  if (waiting.length === 0) return null;
  const index = list.findIndex((entry) => entry.id === id);
  return list.slice(index + 1).find((entry) => entry.section === 'needs') ?? waiting[0];
}
