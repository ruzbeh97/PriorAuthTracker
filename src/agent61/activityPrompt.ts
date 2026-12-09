import type { AgentCase } from '../agent/types';
import type { FeedItem } from '../agent3/model';

// Reads a plain request to the activity log, like "find me all the agent's actions for Diana Morales", and
// turns it into a filter. It runs in the page and knows only the names in the log: who acted, which patient
// or payer, which day, and any other words, which have to appear in the line.

export type Who = 'agent' | 'you' | 'others';

export interface LogQuery {
  who?: Who;
  patients: string[];
  payers: string[];
  day?: 'today' | 'yesterday';
  /** Words left over, each of which has to appear in the line. */
  words: string[];
}

const FILLER = new Set(
  'find show list give get see me all every any the a an of for on to in about with from by what which who when did do does done has have had was were is are been that this those these taken take made make happened happen activity activities action actions log logs entry entries step steps thing things anything everything please can could you'.split(
    ' ',
  ),
);

const AGENT = /\b(agent'?s?|agents'?|ai|auth agent|bot)\b/;
const YOU = /\b(i did|i have|i've|i made|i took|by me|my|mine|myself|i)\b/;
const OTHERS = /\b(providers?|doctors?|front desk)\b/;

function stem(word: string): string {
  return word.replace(/'s$/, '').replace(/(ing|ed|es|s)$/, '');
}

/** What a word can look like in the log. The log says "not approved" where a reader asks for denials. */
function variants(word: string): string[] {
  if (/^(deny|denied|denies|denial|denials)$/.test(word)) return ['denied', 'denial', 'not approved', "didn't approve", 'did not approve'];
  if (/^(approve|approved|approves|approval|approvals)$/.test(word)) return ['approved', 'approval'];
  if (/^(text|texts|texted|sms|message|messages)$/.test(word)) return ['text', 'sms', 'message'];
  return [stem(word)];
}

/** Turns what was typed into a filter, using the patients and payers of the requests in the queue. */
export function readPrompt(prompt: string, cases: AgentCase[]): LogQuery {
  let text = ` ${prompt.toLowerCase().replace(/[“”"?.!,]/g, ' ')} `;
  const query: LogQuery = { patients: [], payers: [], words: [] };

  const patients = new Set<string>();
  const payers = new Set<string>();
  for (const agentCase of cases) {
    patients.add(agentCase.snapshot.patientName);
    payers.add(agentCase.snapshot.payerName);
  }

  // Full names first, then a first or last name on its own, which takes in every patient who has it.
  for (const name of patients) {
    const lower = name.toLowerCase();
    if (text.includes(` ${lower}`)) {
      query.patients.push(name);
      text = text.replace(lower, ' ');
    }
  }
  for (const part of text.split(/\s+/).filter((word) => word.length > 2)) {
    const owners = [...patients].filter((name) => name.toLowerCase().split(' ').includes(part.replace(/'s$/, '')));
    if (owners.length > 0) {
      query.patients.push(...owners.filter((name) => !query.patients.includes(name)));
      text = text.replace(new RegExp(`\\b${part}\\b`), ' ');
    }
  }
  for (const name of payers) {
    const lower = name.toLowerCase();
    if (text.includes(lower)) {
      query.payers.push(name);
      text = text.replace(lower, ' ');
    }
  }

  if (/\btoday\b/.test(text)) query.day = 'today';
  else if (/\byesterday\b/.test(text)) query.day = 'yesterday';
  text = text.replace(/\b(today|yesterday)\b/g, ' ');

  if (AGENT.test(text)) query.who = 'agent';
  else if (OTHERS.test(text)) query.who = 'others';
  else if (YOU.test(text)) query.who = 'you';
  text = text.replace(AGENT, ' ').replace(OTHERS, ' ').replace(YOU, ' ');

  query.words = text
    .split(/\s+/)
    .map((word) => word.replace(/'s$/, ''))
    .filter((word) => word.length > 1 && !FILLER.has(word));
  return query;
}

function sameDay(at: string, offset: number): boolean {
  const day = new Date();
  day.setDate(day.getDate() - offset);
  return new Date(at).toDateString() === day.toDateString();
}

export function matchesQuery(item: FeedItem, query: LogQuery): boolean {
  if (query.who === 'agent' && item.actor !== 'drafting' && item.actor !== 'response') return false;
  if (query.who === 'you' && item.actor !== 'you') return false;
  if (query.who === 'others' && item.actor !== 'others') return false;
  if (query.patients.length > 0 && !item.cases.some((agentCase) => query.patients.includes(agentCase.snapshot.patientName))) return false;
  if (query.payers.length > 0 && !item.cases.some((agentCase) => query.payers.includes(agentCase.snapshot.payerName))) return false;
  if (query.day && !sameDay(item.at, query.day === 'today' ? 0 : 1)) return false;
  if (query.words.length > 0) {
    const haystack = `${item.text} ${item.cases.map((agentCase) => agentCase.snapshot.payerName).join(' ')}`.toLowerCase();
    if (!query.words.every((word) => variants(word).some((form) => haystack.includes(form)))) return false;
  }
  return true;
}

/** The filter said back in a sentence, so the reader can see how the request was read. */
export function describeQuery(query: LogQuery, count: number): string {
  const who = query.who === 'agent' ? 'by the agent' : query.who === 'you' ? 'by you' : query.who === 'others' ? 'by a provider or patient' : '';
  const parts = [
    `${count} ${count === 1 ? 'entry' : 'entries'}`,
    who,
    query.patients.length > 0 ? `for ${query.patients.join(' or ')}` : '',
    query.payers.length > 0 ? `with ${query.payers.join(' or ')}` : '',
    query.words.length > 0 ? `mentioning “${query.words.join(' ')}”` : '',
    query.day ?? '',
  ];
  return parts.filter(Boolean).join(' ');
}

export function isEmpty(query: LogQuery): boolean {
  return !query.who && !query.day && query.patients.length === 0 && query.payers.length === 0 && query.words.length === 0;
}
