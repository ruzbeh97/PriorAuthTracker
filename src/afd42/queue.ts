import type { AuthRecord } from '../types';
import type { AgentCase, AgentLevel, AgentState } from '../agent/types';
import { bookedVisits } from '../agent4/schedule';
import type { Tone } from '../afd/ui';
import { inScope, plural, stateTone, workItems, type Lane, type Scope, type WorkItem } from '../afd/work';

/**
 * Agent 4.2's reading of the work. It is Agent 4.1's, with three things the design review asked
 * for: every count comes from one place, a denied request says so, and an item at risk names what
 * waiting does instead of saying "Now".
 */

/** The agents call something urgent when it goes wrong within this many business days. */
const NOW_WITHIN = 2;

/** Visits that already happened with no approval in place. */
function uncoveredVisits(item: WorkItem): number {
  return item.facts.coverage.approved ? 0 : item.record.visitsCompleted;
}

/**
 * An item at risk with no date of its own used to be tagged "Now", which says nothing about why.
 * It now names the consequence. Care already given with no approval ranks right behind what goes
 * wrong in the next two days, and ahead of any deadline further out.
 */
function withConsequence(item: WorkItem): WorkItem {
  if (item.lane !== 'risk' || item.due) return item;
  const uncovered = uncoveredVisits(item);
  if (uncovered === 0) return { ...item, due: { label: 'care on hold', tone: 'warning' } };
  return {
    ...item,
    due: { label: `${plural(uncovered, 'visit')} without approval`, tone: 'warning' },
    // A rank is business days times a hundred, plus the kind of item to break a tie.
    rank: (NOW_WITHIN + 0.5) * 100 + (item.rank % 100),
  };
}

const LANE_ORDER: Record<Lane, number> = { risk: 0, finish: 1, soon: 2, track: 3 };

/** Every authorization the agents hold: at risk first, and within each lane the soonest consequence first. */
export function queueOf(records: AuthRecord[], state: AgentState, level: AgentLevel): WorkItem[] {
  return workItems(records, state, level)
    .map(withConsequence)
    .sort((a, b) => {
      if (a.lane !== b.lane) return LANE_ORDER[a.lane] - LANE_ORDER[b.lane];
      // What the agents have in hand keeps the order it came in: by who holds it, then by name.
      if (a.lane === 'track') return 0;
      return a.rank - b.rank || a.since - b.since || a.facts.patient.localeCompare(b.facts.patient);
    });
}

/** True from the payer's denial until an appeal is on its way back to the payer. */
export function isDenied(agentCase: AgentCase | undefined): boolean {
  if (!agentCase) return false;
  if (agentCase.stage === 'denied') return true;
  return agentCase.round === 'appeal' && ['assembling', 'draft_ready', 'submitting', 'blocked'].includes(agentCase.stage);
}

export interface StateLabel {
  label: string;
  tone: Tone;
}

/**
 * The one status a request carries, as every screen says it: the tracker's State, and after a dot
 * the appeal or extension in flight when there is one. A denial is a state of its own.
 */
export function stateOf(item: WorkItem): StateLabel {
  const { agentCase, record } = item;
  const { stage, round } = agentCase;
  if (stage === 'denied') return { label: 'Denied', tone: 'danger' };
  if (round === 'appeal') {
    if (stage === 'assembling') return { label: 'Denied · Drafting appeal', tone: 'danger' };
    if (stage === 'draft_ready' || stage === 'blocked') return { label: 'Denied · Appeal drafted', tone: 'danger' };
    if (stage === 'submitting') return { label: 'Denied · Sending appeal', tone: 'danger' };
    if (stage === 'awaiting_payer') return { label: `${record.state} · On appeal`, tone: stateTone(record.state) };
  }
  if (round === 'extension') {
    if (stage === 'assembling') return { label: `${record.state} · Drafting extension`, tone: stateTone(record.state) };
    if (stage === 'draft_ready' || stage === 'blocked') return { label: `${record.state} · Extension drafted`, tone: stateTone(record.state) };
    if (stage === 'submitting' || stage === 'awaiting_payer') return { label: `${record.state} · Extension requested`, tone: stateTone(record.state) };
  }
  if (record.status === 'Expired' && stage === 'monitoring') return { label: 'Expired', tone: 'neutral' };
  return { label: record.state, tone: record.state === 'Denied' ? 'danger' : stateTone(record.state) };
}

/**
 * Where an authorization is counted. Each one is counted once, by whose move it is: an approval
 * about to lapse counts under what needs the authorizer, not under active approvals, and so does a
 * request that is with the payer when a booked visit has made it urgent.
 */
export type Bucket = 'risk' | 'finish' | 'soon' | 'working' | 'payer' | 'people' | 'active' | 'done' | 'expired';

export function bucketOf(item: WorkItem): Bucket {
  if (item.lane !== 'track') return item.lane;
  switch (item.group) {
    case 'working':
      return 'working';
    case 'payer':
      // An extension out for a decision is still an approval in use: its State stays Authorized, so it stays an active approval.
      return item.facts.coverage.approved ? 'active' : 'payer';
    case 'people':
      return 'people';
    case 'done':
      return 'done';
    default:
      // An approval the agents still hold after it has run out, with nothing booked against it.
      return item.record.status === 'Expired' ? 'expired' : 'active';
  }
}

export interface Counts {
  /** Waiting puts care on hold. */
  atRisk: number;
  /** The agent has done its part and only a sign-off is left. */
  readyToFinish: number;
  /** At risk plus ready to finish: everything that waits on the authorizer today. */
  needsYou: number;
  /** Will need the authorizer within days, and can wait until then. */
  comingUp: number;
  /** An agent is building or submitting it this minute. */
  workingNow: number;
  /**
   * Auth Requested and waiting for the payer's decision, first requests and appeals alike, with
   * nothing about it that needs the authorizer. A denied request is not here: it is Denied.
   */
  withPayer: number;
  /** Working now plus with the payer, which is what the table lists under Agents Working. */
  agentsWorking: number;
  /** A task is out to a provider or the front desk, or a text is out to the patient. */
  waitingOnOthers: number;
  /**
   * Authorized, not expired, and not already counted under needs you or coming up. One with an
   * extension out for a decision is still here, since the approval is still in use.
   */
  activeApprovals: number;
  /** Approved and recorded, with nothing left to do. */
  wrappedUp: number;
  /** Everything the agents are handling without the authorizer. */
  onTrack: number;
  /** Expired with nothing booked, which the agents leave alone. */
  expired: number;
}

/** The one place every count on every screen comes from. */
export function countsOf(items: WorkItem[], expiredRecords: number): Counts {
  const tally: Record<Bucket, number> = { risk: 0, finish: 0, soon: 0, working: 0, payer: 0, people: 0, active: 0, done: 0, expired: 0 };
  for (const item of items) tally[bucketOf(item)] += 1;
  const agentsWorking = tally.working + tally.payer;
  return {
    atRisk: tally.risk,
    readyToFinish: tally.finish,
    needsYou: tally.risk + tally.finish,
    comingUp: tally.soon,
    workingNow: tally.working,
    withPayer: tally.payer,
    agentsWorking,
    waitingOnOthers: tally.people,
    activeApprovals: tally.active,
    wrappedUp: tally.done,
    onTrack: agentsWorking + tally.people + tally.active + tally.done,
    expired: tally.expired + expiredRecords,
  };
}

export interface Queue {
  /** Every authorization the agents hold, whoever it is assigned to. */
  everyone: WorkItem[];
  /** The ones inside the scope the page is narrowed to. */
  items: WorkItem[];
  /** Expired authorizations in scope with nothing booked. The agents hold no request for these. */
  ended: AuthRecord[];
  counts: Counts;
}

/** The work as one page sees it. Today, Measures, and All Authorizations all read this, so their counts cannot differ. */
export function queueFor(records: AuthRecord[], state: AgentState, level: AgentLevel, scope: Scope, keep: string | null = null): Queue {
  const everyone = queueOf(records, state, level);
  // The request on screen stays listed even if it is someone else's, so it can be read where it is opened.
  // The tour follows one request that may be someone else's, so while it runs every request is listed.
  const listed = (record: AuthRecord) => state.tutorial.active || inScope(record, scope);
  const mine = everyone.filter((item) => listed(item.record));
  const items = keep ? everyone.filter((item) => item.id === keep || listed(item.record)) : mine;
  const ended = records.filter(
    (record) => record.status === 'Expired' && !state.cases[record.id] && bookedVisits(record).length === 0 && listed(record),
  );
  return {
    everyone,
    items,
    ended,
    counts: countsOf(mine, ended.length),
  };
}

export type GroupId = 'needs' | 'soon' | 'working' | 'people' | 'active' | 'done';

/** The table's groups, which are also how the Today list breaks down what is on track. Each is one or two buckets. */
export const GROUPS: Array<{ id: GroupId; label: string; note: string; buckets: Bucket[]; count: (counts: Counts) => number }> = [
  {
    id: 'needs',
    label: 'Needs Your Decision',
    note: 'What is at risk comes first, then what only needs a sign-off',
    buckets: ['risk', 'finish'],
    count: (counts) => counts.needsYou,
  },
  { id: 'soon', label: 'Coming Up', note: 'These can wait a day or two', buckets: ['soon'], count: (counts) => counts.comingUp },
  {
    id: 'working',
    label: 'Agents Working',
    note: 'Building, submitting, and watching for a payer’s answer',
    buckets: ['working', 'payer'],
    count: (counts) => counts.agentsWorking,
  },
  {
    id: 'people',
    label: 'Waiting on Others',
    note: 'Tasks out to providers, and texts out to patients',
    buckets: ['people'],
    count: (counts) => counts.waitingOnOthers,
  },
  {
    id: 'active',
    label: 'Active Approvals',
    note: 'The agents count visits and days, and raise one before it runs out',
    buckets: ['active'],
    count: (counts) => counts.activeApprovals,
  },
  { id: 'done', label: 'Wrapped Up', note: 'Approved and recorded', buckets: ['done'], count: (counts) => counts.wrappedUp },
];

/** The groups that make up "on track", in the order the list shows them. */
export const TRACK_GROUPS = GROUPS.filter((group) => group.id !== 'needs' && group.id !== 'soon');

/** Kinds the agents raised by looking ahead, as opposed to a step in a request that is the authorizer's turn. */
const NOTICED = new Set(['expiring', 'extension_pending', 'visit_before_decision', 'visit_before_docs']);
/** The agent's own log line for a request, an appeal, or an extension it put together. */
const BUILT = /^(Drafted the (request|extension request|appeal)|Rebuilt the packet)/;

/**
 * What the agents noticed and did, for the opening summary. The first three lines rest on what the
 * agents logged, so they only grow through the day. The last one is the same count the rest of the
 * page shows.
 */
export function digestOf(items: WorkItem[], state: AgentState, counts: Counts): string[] {
  const lines: string[] = [];
  const ids = new Set(items.map((item) => item.id));
  const letters = state.messages.filter(
    (message) =>
      message.direction === 'in' && !!message.recordId && ids.has(message.recordId) && !!message.agentRead && message.agentRead.decision !== 'info',
  );
  // An answer the agent found by checking the portal has no message behind it.
  const polled = items.filter((item) => !!item.agentCase.portalSourceAt);
  const answers = letters.length + polled.length;
  if (answers > 0) {
    const refused = polled.filter((item) => item.agentCase.stage === 'denied').length;
    const read = (decision: string) => letters.filter((message) => message.agentRead?.decision === decision).length;
    const parts = [
      [read('approved') + polled.length - refused, 'approved'],
      [read('denied') + refused, 'denied'],
      [read('pended'), 'asking for more'],
    ]
      .filter(([count]) => Number(count) > 0)
      .map(([count, word]) => `${count} ${word}`);
    const where = [polled.length > 0 ? 'payer portals' : '', letters.length > 0 ? 'email, fax, and voicemail' : ''].filter(Boolean).join(', ');
    lines.push(`Read ${plural(answers, 'payer answer')} from ${where}: ${parts.join(', ')}.`);
  }
  const built = items.filter((item) => item.agentCase.events.some((entry) => !entry.byUser && BUILT.test(entry.text)));
  // A problem the agent raised stays on the request as the fix a person gave for it.
  const caught = built.filter(({ agentCase }) => !!agentCase.issue || !!agentCase.memberId || (agentCase.answers?.length ?? 0) > 0).length;
  if (built.length > 0) {
    lines.push(
      `Built ${plural(built.length, 'request')} from the chart${
        caught > 0 ? `, and caught a problem with ${caught} before ${caught === 1 ? 'it was' : 'they were'} sent` : ''
      }.`,
    );
  }
  // A flag the authorizer has dealt with leaves its mark: a choice on the request, or an extension under way.
  const ahead = items.filter((item) => NOTICED.has(item.kind) || !!item.agentCase.handled || !!item.agentCase.extension).length;
  if (ahead > 0) {
    lines.push(`Looked ahead and raised ${plural(ahead, 'approval or visit', 'approvals and visits')} before anything went wrong.`);
  }
  const watching = [
    counts.withPayer > 0 ? `${plural(counts.withPayer, 'request')} with payers` : '',
    counts.activeApprovals > 0 ? plural(counts.activeApprovals, 'active approval') : '',
  ].filter(Boolean);
  if (watching.length > 0) lines.push(`Watching ${watching.join(' and ')}.`);
  return lines;
}
