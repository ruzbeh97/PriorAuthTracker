import type { AuthRecord } from '../types';
import type { AgentCase, AgentLevel, AgentState } from '../agent/types';
import { attentionItems, type AttentionItem, type Certainty, type Tone as DueTone } from '../agent4/attention';
import { stageInfo, type AgentId } from '../agent3/model';
import { parseAssigneeNames } from '../tasks';
import type { Tone } from './ui';

/**
 * What the three redesigned versions share: one reading of every authorization the agents hold,
 * sorted by what happens if it waits. Each version lays the same items out its own way.
 */

/** Who is signed in. The demo's authorizations belong to Jaime, Emma, and Jake, so "you" is one of them. */
export const ME = 'Jaime Mandela';
/** The people whose work "My Team" covers. */
export const MY_TEAM = [ME, 'Emma Smith'];

export type Scope = 'mine' | 'team' | 'all';

export const SCOPES: Array<{ id: Scope; label: string }> = [
  { id: 'mine', label: 'Mine' },
  { id: 'team', label: 'My Team' },
  { id: 'all', label: 'All' },
];

export function inScope(record: AuthRecord, scope: Scope): boolean {
  if (scope === 'all') return true;
  const names = parseAssigneeNames(record.assignedTo);
  const people = scope === 'mine' ? [ME] : MY_TEAM;
  return names.some((name) => people.includes(name));
}

/**
 * Where an item sits on the page. Something is at risk when waiting costs care or payment. It is
 * ready to finish when the agent has done its part and only a sign-off is left.
 */
export type Lane = 'risk' | 'finish' | 'soon' | 'track';

export const LANES: Record<Lane, { title: string; note: string }> = {
  risk: { title: 'At Risk', note: 'Waiting costs care or payment' },
  finish: { title: 'Ready to Finish', note: 'Only your sign-off is left' },
  soon: { title: 'Coming Up', note: 'Can wait a day or two' },
  track: { title: 'On Track', note: 'With the agents' },
};

/** The agents' names as a heading or a label says them. */
export const AGENT_TITLE: Record<AgentId, string> = { drafting: 'Drafting Agent', response: 'Payer Response Agent' };

export interface WorkItem extends AttentionItem {
  lane: Lane;
  /** The agent holding the request. */
  agent: AgentId;
  /** Short enough to say in a line, with one button: the agent is sure and nothing has to be filled in. */
  routine: boolean;
  /** A routine item whose one step can be taken from its row, and along with others like it. */
  batchable: boolean;
  /** Names on the tracker's Assignee field. Empty when nobody has it. */
  assignees: string[];
}

function unmetCount(item: AttentionItem): number {
  return item.facts.criteria.length - item.facts.met;
}

function laneOf(item: AttentionItem): Lane {
  if (item.section === 'track') return 'track';
  if (item.section === 'soon') return 'soon';
  switch (item.kind) {
    case 'review':
      // A clean draft is routine unless a booked visit is days away.
      return item.agentCase.issue || unmetCount(item) > 0 || item.due?.tone === 'danger' ? 'risk' : 'finish';
    case 'confirm':
    case 'patient_text':
    case 'patient_replied':
      return 'finish';
    default:
      return 'risk';
  }
}

/** Whether a routine item's one step needs nothing but a click. */
function oneStep(item: AttentionItem, level: AgentLevel, state: AgentState): boolean {
  switch (item.kind) {
    case 'review':
      // On Assist the authorizer files the request, and an appeal or an extension is never routine.
      return item.agentCase.round === 'initial' && level !== 1 && state.setup.portals.includes(item.agentCase.portalId);
    case 'patient_text':
      return !!state.smsDrafts[item.facts.patient];
    case 'confirm':
    case 'patient_replied':
      return true;
    default:
      return false;
  }
}

function toWork(item: AttentionItem, level: AgentLevel, state: AgentState): WorkItem {
  const lane = laneOf(item);
  // An appeal or an extension is a judgment call however sure the agent is, so it is always told in full.
  const judgment = item.kind === 'review' && item.agentCase.round !== 'initial';
  const routine = lane === 'finish' && item.confidence?.level === 'sure' && !judgment;
  return {
    ...item,
    lane,
    agent: stageInfo(item.agentCase.stage).agent,
    routine,
    batchable: routine && oneStep(item, level, state),
    assignees: parseAssigneeNames(item.record.assignedTo),
  };
}

const LANE_ORDER: Record<Lane, number> = { risk: 0, finish: 1, soon: 2, track: 3 };

/** Every authorization the agents hold, at risk first and most pressing first within each lane. */
export function workItems(records: AuthRecord[], state: AgentState, level: AgentLevel): WorkItem[] {
  // The agents in these versions always look ahead, which is what finds a lapsing approval or a draft that would bounce.
  return attentionItems(records, state, level, true)
    .map((item) => toWork(item, level, state))
    .sort((a, b) => LANE_ORDER[a.lane] - LANE_ORDER[b.lane]);
}

export function needsYou(items: WorkItem[]): WorkItem[] {
  return items.filter((item) => item.lane === 'risk' || item.lane === 'finish');
}

/** The label for signing off several routine items: all of them, or the ones that are ticked. */
export function signOffLabel(all: number, ticked: number): string {
  return ticked > 0 ? `Sign Off ${ticked} Selected` : `Sign Off All ${all}`;
}

/** One scale for how far the agent would vouch for what it says, worded and coloured the same everywhere. */
export const CONFIDENCE: Record<Certainty, { label: string; tone: Tone; icon: string; means: string }> = {
  sure: { label: 'High Confidence', tone: 'success', icon: 'verified_user', means: 'The agent found what it needs in typed, dated sources.' },
  check: { label: 'Medium Confidence', tone: 'warning', icon: 'shield', means: 'Something rests on a source worth a second look.' },
  unsure: { label: 'Low Confidence', tone: 'danger', icon: 'gpp_maybe', means: 'The agent is missing something it cannot work out itself.' },
};

export const DUE_TONE: Record<DueTone, Tone> = {
  danger: 'danger',
  warning: 'warning',
  primary: 'accent',
  success: 'success',
  neutral: 'neutral',
};

/** "Ends today" as the tag says it, in title case: "Ends Today". */
export function titleCase(text: string): string {
  return text.replace(/\b([a-z])([a-z]*)/g, (word, first: string, rest: string) =>
    ['a', 'an', 'and', 'by', 'of', 'the', 'to', 'in', 'on', 'for'].includes(word) ? word : first.toUpperCase() + rest,
  );
}

/** The tracker's State is the one status a request carries. This gives it the system's status colours. */
export function stateTone(state: string): Tone {
  switch (state) {
    case 'Auth Requested':
      return 'info';
    case 'Authorized':
    case 'Ready To Schedule':
    case 'Scheduled':
      return 'success';
    case 'Schedule Attempt 1':
    case 'Schedule Attempt 2':
    case 'Schedule Attempt 3':
      return 'warning';
    default:
      return 'neutral';
  }
}

/** One payer, one name: the demo's records say both "UHC" and "UnitedHealthcare". */
export function payerName(name: string): string {
  return name === 'UHC' ? 'UnitedHealthcare' : name;
}

/** Every name a payer's records go by, so a clinic rule saved for the payer reaches all of them. */
export function payerAliases(name: string): string[] {
  return payerName(name) === 'UnitedHealthcare' ? ['UnitedHealthcare', 'UHC'] : [name];
}

/**
 * Visits used against visits approved, said in words. Visits done without an approval are spelled
 * out, since each one is money the clinic may not see.
 */
export function usageLine(item: WorkItem): string {
  const { record, facts } = item;
  const { coverage } = facts;
  if (coverage.tracksVisits) {
    const over = record.visitsCompleted - record.visitsAuthorized;
    if (over > 0) return `${plural(record.visitsCompleted, 'visit')} done, ${over} more than the ${record.visitsAuthorized} approved`;
    return `${record.visitsCompleted} of ${plural(record.visitsAuthorized, 'visit')} used`;
  }
  if (!coverage.approved && record.visitsCompleted > 0) {
    return `${plural(record.visitsCompleted, 'visit')} done with no approval yet`;
  }
  if (coverage.booked.length > 0) return `${plural(coverage.booked.length, 'visit')} booked`;
  return coverage.approved ? 'Approved' : 'No visits yet';
}

/** What an item puts at risk, in one line for a row. Care comes first, since it is the patient's. */
export function riskLine(item: WorkItem): string {
  return item.stake.care ?? item.stake.timing ?? item.stake.payment ?? '';
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count}\u00a0${count === 1 ? one : many}`;
}

/**
 * Tidies a sentence the agents wrote for the screen: curly quotes and apostrophes, a real ellipsis,
 * and "an" before "email". The agents' wording is shared with the other versions, so it is tidied
 * where it is shown and left as it is where it is stored.
 */
export function polish(text: string): string {
  return text
    .replace(new RegExp(`\\b${ME} (wrote|asked)\\b`, 'g'), 'You $1')
    .replace(/(\w)'(\w)/g, '$1’$2')
    .replace(/(\w)'(?=\s|$|[.,;:!?])/g, '$1’')
    .replace(/"([^"]*)"/g, '“$1”')
    .replace(/\.\.\./g, '…')
    .replace(/ · /g, ', ')
    .replace(/\b([Aa]) email\b/g, '$1n email');
}

export interface Exposure {
  visits: number;
  amount: number;
  patients: string[];
  /** How many of those the agents or someone else is already chasing. */
  inHand: number;
}

/** Booked visits nothing covers yet. A visit stays at risk until the payer says yes, whoever is chasing it. */
export function exposure(items: WorkItem[]): Exposure {
  const open = items.filter((item) => item.uncovered.visits > 0);
  return {
    visits: open.reduce((sum, item) => sum + item.uncovered.visits, 0),
    amount: open.reduce((sum, item) => sum + item.uncovered.amount, 0),
    patients: open.map((item) => item.facts.first),
    inHand: open.filter((item) => item.lane === 'track').length,
  };
}

/** Where the dollar figures come from, said wherever one is shown. */
export const AMOUNT_SOURCE =
  'Estimated from the clinic’s fee schedule: the contracted rate for the visit type or service, times the visits not covered. It is not a claim amount.';

const DOLLARS = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function money(amount: number): string {
  return DOLLARS.format(Math.round(amount));
}

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** "Nov 28, 2026", in the reader's own date order. */
export function fullDay(date: Date): string {
  return DAY.format(date);
}

const PICKED_UP = /^Picked up |^Matched /;
const SUBMITTED = /^(Submitted|Appeal submitted|Extension request submitted) to |^You submitted the /;
const DECISION = /^(Read an? |Transcribed |Checked )[^.]*: (.+)$/;
const SENT_BACK = /^You sent it back/;
const APPROVED_DRAFT = /^You (approved|confirmed member ID|submitted)/;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export interface Measures {
  /** Minutes from the agent picking up a signed order to the request being submitted, at the median. */
  timeToSubmit: number | null;
  submitted: number;
  /** Requests a payer has answered, and how many it approved the first time. */
  answered: number;
  firstPass: number;
  /** Drafts a person decided on, and how many they sent back to be changed. */
  decided: number;
  sentBack: number;
}

/** The measures the problem statement asks for, counted from what the agents logged. */
export function measuresOf(cases: AgentCase[]): Measures {
  const waits: number[] = [];
  let answered = 0;
  let firstPass = 0;
  let decided = 0;
  let sentBack = 0;
  for (const agentCase of cases) {
    const started = agentCase.events.find((entry) => PICKED_UP.test(entry.text));
    const sent = agentCase.events.find((entry) => SUBMITTED.test(entry.text));
    if (started && sent) {
      const minutes = (Date.parse(sent.at) - Date.parse(started.at)) / 60_000;
      if (minutes >= 0) waits.push(minutes);
    }
    const first = agentCase.events.map((entry) => DECISION.exec(entry.text)).find((match) => !!match);
    if (first) {
      answered += 1;
      if (/^approved/i.test(first[2])) firstPass += 1;
    }
    for (const entry of agentCase.events) {
      if (SENT_BACK.test(entry.text)) {
        decided += 1;
        sentBack += 1;
      } else if (APPROVED_DRAFT.test(entry.text)) {
        decided += 1;
      }
    }
  }
  return { timeToSubmit: median(waits), submitted: waits.length, answered, firstPass, decided, sentBack };
}

/** "38" and "min", or "2.5" and "hr": a duration as a figure and its unit, for a score card. */
export function duration(minutes: number): { value: string; unit: string } {
  if (minutes < 90) return { value: String(Math.max(1, Math.round(minutes))), unit: 'min' };
  const hours = minutes / 60;
  if (hours < 48) return { value: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(hours), unit: 'hr' };
  return { value: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(hours / 24), unit: 'days' };
}

export function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}` : '0';
}
