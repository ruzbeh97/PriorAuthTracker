import { formatWhen } from '../agent/scripts';
import { oneAgent } from '../agent/voice';
import { dueLabel, urgencyOf, type DueItem, type Urgency } from '../agent3/alerts';
import { buildFeed, patientList } from '../agent3/model';
import { plural } from '../agent5/model';
import { KINDS, KIND_INFO, headlineOf, inSection, nextNeeding, ofKind, statusOf, subtitleOf, type Item, type Kind } from './model';

/** One line of a reply. With a `recordId` it is a button that opens that request in the list. */
export interface ReplyLine {
  id: string;
  title?: string;
  text: string;
  recordId?: string;
  tag?: string;
  tone?: Urgency;
}

/** What the agent says back to a message about the day. */
export interface Reply {
  say: string[];
  lines?: ReplyLine[];
  /** A button that opens one request in the list. */
  open?: { recordId: string; label: string };
  /** True when the reply offers the full activity log. */
  activity?: boolean;
  /** A request to open in the list as the reply arrives. */
  openNow?: string;
}

export interface Day {
  items: Item[];
  due: DueItem[];
  /** The request open in the list, if any. */
  open: string | null;
}

export const SUGGESTIONS = ['What should I do first?', 'What did you do overnight?', 'Anything at risk?'];

const FALLBACK = 'I can tell you what to do first, what I have done, or what is at risk. You can also name a patient.';

/** The words that name each kind of decision, as someone would type them. */
const KIND_WORDS: Record<Kind, RegExp> = {
  stopped: /\b(stopped|stuck|blocked)\b/,
  denied: /\b(denials?|denied)\b/,
  confirm: /\b(approvals?|approved|confirm)\b/,
  extension: /\bextensions?\b/,
  draft: /\bdrafts?\b/,
  patient: /\b(texts?|messages?)\b/,
};

const FIRST = /\b(first|next|start|begin)\b/;
const RISK = /\b(risks?|due|deadlines?|urgent|late|overdue)\b/;
const DONE = /\b(overnight|activity|done|did|log)\b/;
const WAITING = /\b(progress|waiting|payers?|working)\b/;

/** How many dated things and denials an answer about risk lists. */
const RISK_DATED = 4;
const RISK_DENIALS = 3;
const FEED_LINES = 6;

export function todayLabel(): string {
  return new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}

/** What the agent has in hand, as the end of a sentence that starts "I am". */
function holding(items: Item[]): string {
  const held = (holder: Item['holder']) => items.filter((item) => item.holder === holder).length;
  const working = held('agent');
  const payer = held('payer');
  const others = held('others') + held('patient');
  const parts: string[] = [];
  if (working > 0) parts.push(`working on ${working}`);
  if (payer > 0) parts.push(`waiting on payers for ${payer}`);
  if (others > 0) parts.push(`waiting on others for ${others}`);
  if (parts.length <= 2) return parts.join(' and ');
  return `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
}

/** The agent's opening message for the day, built from what it holds right now. */
export function greeting(items: Item[]): string {
  const needs = inSection(items, 'needs');
  const mine = holding(items);
  if (needs.length === 0) return mine ? `Nothing needs you right now. I am ${mine}.` : 'Nothing needs you right now. I will tell you when a decision is yours.';
  const lead = KINDS.find((kind) => ofKind(needs, kind).length > 0);
  const count = lead ? ofKind(needs, lead).length : 0;
  const start =
    lead && count < needs.length ? ` I would start with the ${count === 1 ? KIND_INFO[lead].one : `${count} ${KIND_INFO[lead].many}`}.` : '';
  return `${plural(needs.length, 'request needs', 'requests need')} you today.${start}${mine ? ` I am ${mine}.` : ''}`;
}

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
}

/** The requests whose patient the message names: by full name, else by last name, else by first name. */
function named(text: string, items: Item[]): Item[] {
  const said = text.toLowerCase();
  const full = items.filter((item) => said.includes(item.record.patient.name.toLowerCase()));
  if (full.length > 0) return full;
  const typed = new Set(words(text).filter((word) => word.length >= 3));
  const byLast = items.filter((item) => typed.has(words(item.record.patient.name).at(-1) ?? ''));
  if (byLast.length > 0) return byLast;
  return items.filter((item) => typed.has(words(item.record.patient.name)[0] ?? ''));
}

/** A request's one-line summary as a full sentence. Some of the store's summaries have no full stop. */
function summary(item: Item): string {
  const line = headlineOf(item);
  return /[.?!]$/.test(line) ? line : `${line}.`;
}

function open(item: Item): Reply['open'] {
  return { recordId: item.id, label: `Open ${item.record.patient.name}` };
}

function aboutPatient(found: Item[]): Reply {
  if (found.length === 1) {
    const [item] = found;
    return { say: [`I opened ${item.record.patient.name} on the left.`, summary(item)], openNow: item.id };
  }
  return {
    say: [`I hold ${found.length} requests that match. Which one?`],
    lines: found.slice(0, 6).map((item) => ({ id: item.id, recordId: item.id, title: item.record.patient.name, text: subtitleOf(item) })),
  };
}

function aboutKind(kind: Kind, needs: Item[]): Reply {
  const list = ofKind(needs, kind);
  const info = KIND_INFO[kind];
  if (list.length === 0) return { say: [`No ${info.many} are waiting on you right now.`] };
  const [first] = list;
  return {
    say: [
      list.length === 1 ? `There is 1 ${info.one}: ${first.record.patient.name}.` : `There are ${list.length} ${info.many}. The first is ${first.record.patient.name}.`,
      summary(first),
    ],
    open: open(first),
  };
}

function whatFirst(text: string, day: Day): Reply {
  const needs = inSection(day.items, 'needs');
  const isOpen = day.open !== null && day.items.some((item) => item.id === day.open);
  const after = /\bnext\b/.test(text) && isOpen;
  const item = after ? nextNeeding(day.items, day.open) : needs[0];
  if (!item) return { say: [`Nothing needs you right now. ${statusOf(day.items)}`] };
  const rest = needs.length - 1;
  return {
    say: [
      `I would ${after ? 'go to' : 'start with'} ${item.record.patient.name} (${subtitleOf(item)}).`,
      summary(item),
      ...(rest > 0 && !after ? [`${plural(rest, 'more request needs', 'more requests need')} you after that.`] : []),
    ],
    open: open(item),
  };
}

function whatIsAtRisk(day: Day): Reply {
  const dated = day.due.slice(0, RISK_DATED);
  const listed = new Set(dated.map((entry) => entry.recordId));
  const denials = ofKind(day.items, 'denied')
    .filter((item) => !listed.has(item.id))
    .slice(0, RISK_DENIALS);
  if (dated.length === 0 && denials.length === 0) return { say: ['Nothing has a date coming up, and no denials are waiting on you.'] };
  const say =
    dated.length === 0
      ? 'Nothing has a date coming up. These denials are waiting on your decision.'
      : denials.length === 0
        ? 'These have the closest dates.'
        : 'These have the closest dates. The denials after them are waiting on your decision.';
  return {
    say: [say],
    lines: [
      ...dated.map((entry) => ({
        id: entry.id,
        recordId: entry.recordId,
        title: entry.patient,
        text: entry.headline,
        tag: dueLabel(entry.due),
        tone: urgencyOf(entry.due),
      })),
      ...denials.map((item) => ({ id: `denied:${item.id}`, recordId: item.id, title: item.record.patient.name, text: headlineOf(item), tag: 'Denied' })),
    ],
  };
}

function whatIDid(day: Day): Reply {
  const mine = buildFeed(day.items.map((item) => item.agentCase))
    .filter((entry) => entry.actor === 'drafting' || entry.actor === 'response')
    .slice(0, FEED_LINES);
  if (mine.length === 0) return { say: ['I have not logged anything yet.'], activity: true };
  return {
    say: [mine.length === 1 ? 'This is the last thing I did.' : `These are the last ${mine.length} things I did, newest first.`],
    lines: mine.map((entry) => ({ id: entry.id, text: oneAgent(entry.text), tag: `${patientList(entry.cases)} · ${formatWhen(entry.at)}` })),
    activity: true,
  };
}

/** The scripted answer to a message about the day. There is no language model behind it. */
export function replyTo(text: string, day: Day): Reply {
  const said = text.toLowerCase();
  const found = named(text, day.items);
  if (found.length > 0) return aboutPatient(found);
  const kind = KINDS.find((entry) => KIND_WORDS[entry].test(said));
  if (kind) return aboutKind(kind, inSection(day.items, 'needs'));
  if (FIRST.test(said)) return whatFirst(said, day);
  if (RISK.test(said)) return whatIsAtRisk(day);
  if (DONE.test(said)) return whatIDid(day);
  if (WAITING.test(said)) {
    const moving = inSection(day.items, 'progress').length > 0;
    return { say: moving ? [statusOf(day.items), 'They are under In progress on the left.'] : [statusOf(day.items)] };
  }
  return { say: [FALLBACK] };
}
