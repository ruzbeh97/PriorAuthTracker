import { firstName, formatWhen, portalById } from '../agent/scripts';
import type { AgentLevel, AgentSetup, CommMessage } from '../agent/types';
import { oneAgent } from '../agent/voice';
import { comingUp, dueLabel, urgencyOf, type Urgency } from '../agent3/alerts';
import { buildFeed, dayLabel, draftName } from '../agent3/model';
import { plural } from '../agent5/model';
import type { AuthRecord } from '../types';
import { KIND_INFO, headlineOf, inSection, needsPhrase, nextNeeding, nextOf, ofKind, statusOf, type Item, type Kind } from './model';

// There is no language model behind 7.5. What the authorizer types is matched to one of a few things the
// agent can answer from the requests it holds, and anything else gets an honest "I did not follow that".

/** Everything a reply is written from. */
export interface World {
  items: Item[];
  records: AuthRecord[];
  messages: CommMessage[];
  setup: AgentSetup;
  level: AgentLevel;
}

/** What the authorizer asked for, however they asked. */
export type Intent =
  | { kind: 'next' }
  | { kind: 'card'; id: string }
  | { kind: 'list'; of: Kind }
  | { kind: 'matches'; ids: string[] }
  | { kind: 'elsewhere'; name: string }
  | { kind: 'payer'; name: string }
  | { kind: 'summary' | 'activity' | 'risk' | 'progress' | 'table' | 'settings' | 'hello' | 'thanks' | 'no' | 'act' | 'help' | 'unknown' };

export interface LogLine {
  id: string;
  day: string;
  text: string;
  who: string;
  when: string;
  /** Set when the line is about one request, so it can be opened from the line. */
  recordId: string | null;
}

export interface DueLine {
  id: string;
  recordId: string;
  when: string;
  urgency: Urgency;
  headline: string;
  patient: string;
}

/** A piece of an agent message. Requests are held by id, so a card or a row always shows the request as it is now. */
export type Part =
  | { type: 'text'; text: string }
  | { type: 'card'; id: string }
  | { type: 'rows'; ids: string[] }
  | { type: 'log'; lines: LogLine[] }
  | { type: 'due'; lines: DueLine[] }
  | { type: 'button'; label: string; run: 'activity' | 'table' | 'settings' }
  | { type: 'connections' }
  | { type: 'caughtUp' };

/** A suggestion under the agent's latest message. Without a label it is the way on to the next request, named when shown. */
export interface Suggestion {
  intent: Intent;
  label?: string;
  /** Sits under a card whose decision is still open, so moving on leaves it undecided. */
  skips?: boolean;
}

/**
 * The request a message is about and the decision it had open when the message was written. The agent
 * speaks again when that changes, and each follow-up records what it spoke about so it says it once.
 */
export interface Focus {
  id: string;
  kind: Kind | null;
}

export interface Reply {
  parts: Part[];
  chips: Suggestion[];
  focus?: Focus;
  /** The request a card was posted for. */
  open?: string;
  run?: 'table' | 'settings';
}

export type Message = { id: number; from: 'user'; text: string } | ({ id: number; from: 'agent' } & Reply);

export const THINK_MS = 450;

const NEXT: Suggestion = { intent: { kind: 'next' } };
const ACTIVITY: Suggestion = { intent: { kind: 'activity' }, label: 'What did you do overnight?' };
const RISK: Suggestion = { intent: { kind: 'risk' }, label: 'Anything at risk?' };
const PROGRESS: Suggestion = { intent: { kind: 'progress' }, label: 'What is in progress?' };
const LEFT: Suggestion = { intent: { kind: 'summary' }, label: 'What is left?' };

const CAN_DO = 'I can show you what needs you, what I have done, or anything at risk. You can also name a patient.';

const LOG_LINES = 7;
const DUE_LINES = 6;

function text(value: string): Part {
  return { type: 'text', text: value };
}

/** Some of the store's one-liners end without a full stop, which reads wrong in the middle of a message. */
function sentence(value: string): string {
  return /[.?!]$/.test(value) ? value : `${value}.`;
}

function nameOf(item: Item): string {
  return item.record.patient.name;
}

export function append(thread: Message[], reply: Reply): Message[] {
  return [...thread, { ...reply, id: thread.length, from: 'agent' }];
}

export function appendUser(thread: Message[], said: string): Message[] {
  return [...thread, { id: thread.length, from: 'user', text: said }];
}

/** The request in the most recent card, which "next" moves on from. */
export function latestCard(thread: Message[]): { messageId: number; id: string } | null {
  for (let index = thread.length - 1; index >= 0; index -= 1) {
    const message = thread[index];
    if (message.from !== 'agent') continue;
    const card = message.parts.find((part) => part.type === 'card');
    if (card?.type === 'card') return { messageId: message.id, id: card.id };
  }
  return null;
}

/**
 * The request to bring up next: the most pressing one that has not been brought up yet. Once every one has
 * been, the ones that were skipped come round again in order.
 */
function nextUp(items: Item[], thread: Message[]): Item | null {
  const seen = new Set(
    thread.flatMap((message) => (message.from === 'agent' ? message.parts.flatMap((part) => (part.type === 'card' ? [part.id] : [])) : [])),
  );
  return inSection(items, 'needs').find((item) => !seen.has(item.id)) ?? nextNeeding(items, latestCard(thread)?.id ?? null);
}

/** The request the agent's last words were about, while nothing else has been said since. */
export function focusOf(thread: Message[]): Focus | null {
  const last = thread.at(-1);
  return last?.from === 'agent' ? (last.focus ?? null) : null;
}

/** Whether the request in focus has moved on since the agent last spoke about it: decided, or back with a new decision. */
export function followUpDue(focus: Focus | null, items: Item[]): 'done' | 'more' | null {
  if (!focus) return null;
  const item = items.find((entry) => entry.id === focus.id);
  if (!item || item.kind === focus.kind) return null;
  return item.kind === null ? 'done' : 'more';
}

/** What a suggestion reads as right now, or null when it has nothing to offer. */
export function suggestionLabel(suggestion: Suggestion, items: Item[], thread: Message[]): string | null {
  if (suggestion.label) return suggestion.label;
  const shown = latestCard(thread);
  const next = nextUp(items, thread);
  if (!next) return null;
  if (!shown) return 'Show what needs me';
  const current = items.find((item) => item.id === shown.id);
  if (suggestion.skips && current?.section === 'needs') return 'Skip for now';
  return `Next: ${nameOf(next)}`;
}

function myStatus(items: Item[]): string {
  const status = statusOf(items);
  if (status === 'Caught up.') return 'Nothing else is in progress.';
  const rest = status.replace(/^Caught up\. /, '').replace(/(waiting on payers for \d+), waiting on others/i, '$1 and on others');
  return `I am ${rest.charAt(0).toLowerCase()}${rest.slice(1)}`;
}

function summaryOf(items: Item[]): string {
  const needs = inSection(items, 'needs');
  if (needs.length === 0) return `Nothing needs you right now. ${myStatus(items)}`;
  return `${plural(needs.length, 'request needs', 'requests need')} you: ${needsPhrase(needs)}. ${myStatus(items)}`;
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
}

function starters(items: Item[]): Suggestion[] {
  return inSection(items, 'needs').length > 0 ? [NEXT, ACTIVITY, RISK] : [PROGRESS, ACTIVITY, RISK];
}

function cardReply(item: Item, lead: string): Reply {
  const needs = item.section === 'needs';
  return {
    parts: [text(`${lead} ${sentence(headlineOf(item))}`), { type: 'card', id: item.id }],
    chips: needs ? [{ ...NEXT, skips: true }] : [NEXT, RISK],
    focus: { id: item.id, kind: item.kind },
    open: item.id,
  };
}

/** The thread a visit starts with: the day in a sentence, and the request the authorizer was on if they are coming back to one. */
export function openingThread(world: World, open: string | null): Message[] {
  const { items } = world;
  const needs = inSection(items, 'needs').length > 0;
  const hello: Reply = {
    parts: [text(`${greeting()} ${summaryOf(items)}${needs ? ' Want to start with the most urgent?' : ''}`), { type: 'connections' }],
    chips: starters(items),
  };
  const thread = append([], hello);
  const item = open ? items.find((entry) => entry.id === open) : undefined;
  return item ? append(thread, cardReply(item, `You were on ${nameOf(item)}.`)) : thread;
}

/** The card for a request opened from outside the conversation, such as from a notification. */
export function openedReply(item: Item): Reply {
  return cardReply(item, `Here is ${nameOf(item)}.`);
}

function inFirstPerson(value: string): string {
  return value
    .replace(/\b[Tt]he agent is\b/g, 'I am')
    .replace(/\b[Tt]he agent (\w+?)(?:(?<=ch|sh|ss|x)es|s)\b/g, 'I $1')
    .replace(/^No action required from you\. /, '');
}

function doneText(item: Item, world: World): string {
  const { agentCase } = item;
  const { snapshot, round } = agentCase;
  const portal = portalById(agentCase.portalId).name;
  const first = firstName(snapshot.patientName);
  switch (agentCase.stage) {
    case 'submitting': {
      const doing = round === 'appeal' ? 'sending the appeal' : 'submitting it';
      return `Done. I am ${doing} in ${portal} now, and I will tell you when ${snapshot.payerName} answers.`;
    }
    case 'assembling': {
      const doing = round === 'appeal' ? 'writing the appeal' : round === 'extension' ? 'drafting the extension request' : 'reworking the draft';
      return `Done. I am ${doing} now. It comes back to you for review.`;
    }
    case 'draft_ready':
      return `Every criterion is met, so I am submitting it in ${portal} on Autopilot.`;
    case 'awaiting_payer':
      return `Done. It is with ${snapshot.payerName}. I am watching for the answer and will tell you when it is in.`;
    case 'approved':
      return agentCase.patientNotice === 'sent'
        ? `Done. The text is sent. I will tell you when ${first} replies.`
        : `Done. Nothing is left to do on ${first}'s request.`;
    default:
      return `Done. ${inFirstPerson(nextOf(item, world.setup, world.level))}`;
  }
}

function moreText(item: Item, before: Kind | null): string {
  const { agentCase } = item;
  const first = firstName(agentCase.snapshot.patientName);
  if (item.kind === 'patient') {
    if (agentCase.patientNotice === 'replied') return `${first} replied and is ready to schedule. The next step is on the card above.`;
    return `${before === 'confirm' ? 'Recorded. ' : ''}The scheduling text to ${first} is ready for you to send, on the card above.`;
  }
  if (item.kind === 'draft') return `${first}'s ${draftName(agentCase)} is drafted and ready for your review, on the card above.`;
  return `${first}'s request needs you again, on the card above. ${sentence(headlineOf(item))}`;
}

/** What the agent says when the request in focus moves: an acknowledgement once it is decided, or a nudge when it comes back. */
export function followUp(focus: Focus, world: World): Reply | null {
  const item = world.items.find((entry) => entry.id === focus.id);
  const due = followUpDue(focus, world.items);
  if (!item || !due) return null;
  const left = inSection(world.items, 'needs').length;
  if (due === 'more') {
    return { parts: [text(moreText(item, focus.kind))], chips: [{ ...NEXT, skips: true }], focus: { id: item.id, kind: item.kind } };
  }
  return {
    parts: [text(left === 0 ? `${doneText(item, world)} That was the last one. Nothing else needs you.` : doneText(item, world))],
    chips: left === 0 ? [ACTIVITY, RISK] : [NEXT, LEFT],
    focus: { id: item.id, kind: null },
  };
}

const AGENT_ACTORS = new Set(['drafting', 'response']);

function logLines(items: Item[]): LogLine[] {
  return buildFeed(items.map((item) => item.agentCase))
    .filter((entry) => AGENT_ACTORS.has(entry.actor))
    .slice(0, LOG_LINES)
    .map((entry) => {
      const only = entry.cases.length === 1 ? entry.cases[0] : null;
      return {
        id: entry.id,
        day: dayLabel(entry.at),
        text: oneAgent(entry.text),
        who: only ? only.snapshot.patientName : `${entry.cases.length} requests`,
        when: formatWhen(entry.at),
        recordId: only?.recordId ?? null,
      };
    });
}

function dueLines(world: World): { lines: DueLine[]; pressing: number; total: number } {
  const { items, records, messages } = world;
  const held = new Map(items.map((item) => [item.id, item]));
  const dated: DueLine[] = comingUp(
    items.map((item) => item.agentCase),
    records,
    messages,
  )
    .filter((due) => held.has(due.recordId))
    .map((due) => ({
      id: due.id,
      recordId: due.recordId,
      when: dueLabel(due.due),
      urgency: urgencyOf(due.due),
      headline: due.headline,
      patient: due.patient,
    }));
  const seen = new Set(dated.map((line) => line.recordId));
  // An extension that is due or a denial is at risk whether or not a date could be read for it.
  const undated: DueLine[] = items
    .filter((item) => (item.kind === 'extension' || item.kind === 'denied') && !seen.has(item.id))
    .map((item) => ({
      id: `kind:${item.id}`,
      recordId: item.id,
      when: KIND_INFO[item.kind ?? 'denied'].chip,
      urgency: 'later',
      headline: headlineOf(item),
      patient: nameOf(item),
    }));
  const all = [...dated, ...undated];
  return {
    lines: all.slice(0, DUE_LINES),
    pressing: dated.filter((line) => line.urgency === 'late' || line.urgency === 'day').length,
    total: all.length,
  };
}

function riskReply(world: World): Reply {
  const { lines, pressing, total } = dueLines(world);
  const chips = [NEXT, ACTIVITY];
  if (total === 0) return { parts: [text('Nothing is close to a deadline right now. I will tell you when something is.')], chips };
  const lead =
    pressing > 0
      ? `${plural(pressing, 'request is', 'requests are')} due by tomorrow or already late.`
      : `Nothing is due by tomorrow. ${plural(total, 'request has', 'requests have')} a date coming up.`;
  const scope =
    total > lines.length
      ? ` Here are the ${lines.length} closest of ${total}.`
      : pressing > 0 && total > pressing
        ? ' Here is everything with a date coming up.'
        : '';
  return { parts: [text(`${lead}${scope} Pick one to open it.`), { type: 'due', lines }], chips };
}

/** The agent's answer to what was asked, written from the requests as they are now. */
export function replyTo(intent: Intent, world: World, thread: Message[]): Reply {
  const { items } = world;
  const needs = inSection(items, 'needs');
  switch (intent.kind) {
    case 'next': {
      const shown = latestCard(thread);
      const item = nextUp(items, thread);
      if (item) return cardReply(item, `${shown ? 'Next' : 'First'}, ${nameOf(item)}.`);
      const current = shown ? needs.find((entry) => entry.id === shown.id) : undefined;
      if (current)
        return { parts: [text(`${nameOf(current)} is the only request that still needs you. It is on the card above.`)], chips: [ACTIVITY, RISK] };
      return { parts: [{ type: 'caughtUp' }], chips: [PROGRESS, ACTIVITY, RISK] };
    }
    case 'card': {
      const item = items.find((entry) => entry.id === intent.id);
      if (!item)
        return { parts: [text('I am not handling that request any more. You can find it in the authorization table.')], chips: starters(items) };
      return cardReply(item, `Here is ${nameOf(item)}.`);
    }
    case 'matches':
      return {
        parts: [
          text(`${plural(intent.ids.length, 'request matches', 'requests match')} that name. Which one do you mean?`),
          { type: 'rows', ids: intent.ids },
        ],
        chips: [NEXT, RISK],
      };
    case 'elsewhere':
      return {
        parts: [
          text(`I am not handling a request for ${intent.name}. You can find them in the authorization table.`),
          { type: 'button', label: 'Open all authorizations', run: 'table' },
        ],
        chips: starters(items),
      };
    case 'payer': {
      const list = items.filter((item) => item.agentCase.snapshot.payerName === intent.name);
      const waiting = list.filter((item) => item.section === 'needs').length;
      return {
        parts: [
          text(
            `I hold ${plural(list.length, 'request')} with ${intent.name}. ${waiting > 0 ? `${plural(waiting, 'needs', 'need')} you.` : 'None of them needs you.'} Pick one to open it.`,
          ),
          { type: 'rows', ids: list.map((item) => item.id) },
        ],
        chips: [NEXT, RISK],
      };
    }
    case 'list': {
      const list = ofKind(items, intent.of);
      const info = KIND_INFO[intent.of];
      if (list.length === 0) return { parts: [text(`There are no ${info.many} right now. ${summaryOf(items)}`)], chips: starters(items) };
      return {
        parts: [
          text(`${list.length === 1 ? `There is 1 ${info.one}` : `There are ${list.length} ${info.many}`}. Pick one to open it.`),
          { type: 'rows', ids: list.map((item) => item.id) },
        ],
        chips: [NEXT, RISK],
      };
    }
    case 'summary':
      return { parts: [text(summaryOf(items))], chips: starters(items) };
    case 'activity': {
      const lines = logLines(items);
      if (lines.length === 0) return { parts: [text('I have not done anything yet today.')], chips: [NEXT, RISK] };
      return {
        parts: [
          text('Here are the latest things I did.'),
          { type: 'log', lines },
          { type: 'button', label: 'Open the full activity log', run: 'activity' },
        ],
        chips: [NEXT, RISK],
      };
    }
    case 'risk':
      return riskReply(world);
    case 'progress': {
      const list = inSection(items, 'progress');
      if (list.length === 0) return { parts: [text(`Nothing is in progress. ${summaryOf(items)}`)], chips: starters(items) };
      return {
        parts: [text(`${myStatus(items)} Pick one to see where it stands.`), { type: 'rows', ids: list.map((item) => item.id) }],
        chips: [NEXT, RISK],
      };
    }
    case 'table':
      return { parts: [text('Opening the authorization table.')], chips: starters(items), run: 'table' };
    case 'settings':
      return {
        parts: [
          text('I opened my settings. That is where you choose how much I do on my own.'),
          { type: 'button', label: 'Open settings', run: 'settings' },
        ],
        chips: starters(items),
        run: 'settings',
      };
    case 'hello':
      return { parts: [text(`Hello. ${summaryOf(items)}`)], chips: starters(items) };
    case 'thanks':
      return {
        parts: [
          text(
            needs.length > 0
              ? `You are welcome. ${plural(needs.length, 'request still needs', 'requests still need')} you.`
              : 'You are welcome. Nothing needs you right now.',
          ),
        ],
        chips: starters(items),
      };
    case 'no':
      return {
        parts: [text('All right. I will keep working, and nothing goes out without you. Tell me when you want to start.')],
        chips: starters(items),
      };
    case 'act': {
      const shown = latestCard(thread);
      const item = shown ? items.find((entry) => entry.id === shown.id) : undefined;
      if (item?.section === 'needs') {
        return {
          parts: [text(`That decision is yours to make. Use the buttons on ${nameOf(item)}'s card above and I will take it from there.`)],
          chips: [{ ...NEXT, skips: true }],
        };
      }
      return {
        parts: [
          text(
            'I do not act on a typed message. Tell me which request you mean, or ask what needs you, and I will bring up its card with the buttons.',
          ),
        ],
        chips: starters(items),
      };
    }
    case 'help':
      return { parts: [text(CAN_DO)], chips: starters(items) };
    default:
      return { parts: [text(`I did not follow that. ${CAN_DO}`)], chips: starters(items) };
  }
}

function plain(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function saysName(said: string, words: Set<string>, name: string): 'full' | 'part' | null {
  const full = plain(name);
  if (` ${said} `.includes(` ${full} `)) return 'full';
  return full.split(' ').some((part) => part.length > 2 && words.has(part)) ? 'part' : null;
}

const RULES: Array<[RegExp, Intent]> = [
  [
    /\b(approve|submit|send|confirm|record|appeal|answer|sign|deny|extend) (it|this|that|them|one|all)\b|^(approve|submit|deny|send)$/,
    { kind: 'act' },
  ],
  [/\b(table|spreadsheet|all (the )?(auth\w*|requests))\b/, { kind: 'table' }],
  [/\b(settings?|levels?|set ?up|autopilot|preferences)\b/, { kind: 'settings' }],
  [/\b(stopped|stuck|blocked|paused)\b/, { kind: 'list', of: 'stopped' }],
  [/\b(denials?|denied|appeals?)\b/, { kind: 'list', of: 'denied' }],
  [/\bexten(sions?|d)\b/, { kind: 'list', of: 'extension' }],
  [/\bdrafts?\b|\bto review\b/, { kind: 'list', of: 'draft' }],
  [/\b(texts?|sms)\b|\bpatient (messages?|repl\w+)\b/, { kind: 'list', of: 'patient' }],
  [/\b(approvals?|approved|confirm)\b/, { kind: 'list', of: 'confirm' }],
  [/\b(thanks|thank you|cheers)\b/, { kind: 'thanks' }],
  [/\b(how many|summary|summarize|overview|what is left|what left|left to do|remaining)\b/, { kind: 'summary' }],
  [/\b(next|start|begin|go|continue|skip|needs? me|needs? my|most urgent|first|yes|yep|ok|okay|sure)\b/, { kind: 'next' }],
  [/\b(overnight|activity|log|history|been doing|been up to|you done|did you do|have you done)\b/, { kind: 'activity' }],
  [/\b(risk|deadlines?|due|urgent|late|overdue|expir\w+|running out|worry|worried)\b/, { kind: 'risk' }],
  [/\b(in progress|waiting|status|working on|pending|with (the )?payers?)\b/, { kind: 'progress' }],
  [/^(hi|hello|hey|good (morning|afternoon|evening))\b/, { kind: 'hello' }],
  [/^(no|nope|not now|later|stop)\b/, { kind: 'no' }],
  [/\b(help|what can you|how do you|how does this)\b/, { kind: 'help' }],
];

/** Reads a typed message loosely: a patient's name first, then the words for each thing the agent can answer. */
export function intentOf(typed: string, world: World): Intent {
  const said = plain(typed);
  const words = new Set(said.split(' '));
  const named = world.items.flatMap((item) => {
    const match = saysName(said, words, item.agentCase.snapshot.patientName);
    return match ? [{ item, match }] : [];
  });
  const exact = named.filter((entry) => entry.match === 'full');
  const matched = (exact.length > 0 ? exact : named).map((entry) => entry.item.id);
  if (matched.length === 1) return { kind: 'card', id: matched[0] };
  if (matched.length > 1) return { kind: 'matches', ids: matched };
  const elsewhere = world.records.find((record) => saysName(said, words, record.patient.name) === 'full');
  if (elsewhere) return { kind: 'elsewhere', name: elsewhere.patient.name };
  const payer = world.items.map((item) => item.agentCase.snapshot.payerName).find((name) => ` ${said} `.includes(` ${plain(name)} `));
  if (payer) return { kind: 'payer', name: payer };
  return RULES.find(([pattern]) => pattern.test(said))?.[1] ?? { kind: 'unknown' };
}
