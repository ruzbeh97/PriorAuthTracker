import { PACKET_DOCUMENTS, SETTINGS_PAYERS } from '../agent/scripts';
import type { AgentNote, DraftingAgentSettings, Interval, ResponseAgentSettings, TimeUnit } from '../agent/types';
import { turnaroundDays } from '../agent4/schedule';

// Agent 6's settings took the clinic's input in three forms, a tick grid, a described document and written
// instructions, and said nothing back. These functions stand in for the agent reading that input: what an
// instruction applies to and does, where it disagrees with a control, what a described document will match,
// and what timing a payer's own speed suggests. All of it is worked out from the text. Nothing is sent anywhere.

const PAYER_WORDS: Record<string, RegExp> = {
  Aetna: /\baetna\b/i,
  BCBS: /\b(bcbs|blue cross)\b/i,
  Cigna: /\bcigna\b/i,
  Humana: /\bhumana\b/i,
  Medicare: /\bmedicare\b/i,
  UnitedHealthcare: /\b(uhc|united ?healthcare|united)\b/i,
};

/** Payers an instruction names, in the grid's order. */
function payersIn(text: string, payers: readonly string[] = SETTINGS_PAYERS): string[] {
  return payers.filter((payer) => (PAYER_WORDS[payer] ?? new RegExp(`\\b${payer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')).test(text));
}

const SERVICE_WORDS: Array<[RegExp, string]> = [
  [/\bmris?\b/i, 'MRI requests'],
  [/\b(pt|ot|physical therapy|occupational therapy|therapy)\b/i, 'therapy requests'],
  [/\binjections?\b/i, 'injection requests'],
  [/\b(surgery|surgeries|arthroscopy)\b/i, 'surgery requests'],
  [/\b(dme|brace|braces|orthosis)\b/i, 'equipment requests'],
];

const DOCUMENT_WORDS: Record<string, RegExp> = {
  'Visit note': /\b(visit|office|clinic) notes?\b/i,
  'Signed order': /\bsigned orders?\b|\bthe order\b/i,
  'Imaging reports': /\b(x-?rays?|mri|ct|imaging|radiology)\b[^.,;]*\breports?\b|\bimaging\b/i,
  'Therapy plan of care': /\bplan of care\b/i,
  'Prior treatment history': /\b(prior|previous|conservative) treatment\b|\btreatment history\b/i,
};

interface GridDocument {
  /** What the grid stores for the document: its name, or a described document's id. */
  key: string;
  name: string;
}

function gridDocuments(drafting: DraftingAgentSettings): GridDocument[] {
  return [...PACKET_DOCUMENTS.map((name) => ({ key: name, name })), ...drafting.customDocuments.map((doc) => ({ key: doc.id, name: doc.name }))];
}

function documentIn(text: string, drafting: DraftingAgentSettings): GridDocument | null {
  return (
    gridDocuments(drafting).find(({ name }) => {
      const word = DOCUMENT_WORDS[name];
      return word ? word.test(text) : text.toLowerCase().includes(name.toLowerCase());
    }) ?? null
  );
}

function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

export interface Fix<Settings> {
  label: string;
  patch: Partial<Settings>;
}

export interface Reading<Settings> {
  /** False when the agent can't tell what the instruction applies to or asks for. */
  clear: boolean;
  /** What it applies to, worded to follow "Applies to": "Medicare requests", "every request". */
  scope: string;
  /** What the agent does because of it. */
  does: string;
  /** Where it disagrees with a control on the same page, and the ways to settle it. */
  conflict?: { text: string; fixes: Array<Fix<Settings>> };
  /** Said when a control already says the same thing, or could. */
  aside?: { text: string; fix: Fix<Settings> };
}

const UNCLEAR = {
  clear: false,
  scope: '',
  does: 'The agent can’t tell what to do with this. Name a payer or a kind of request, and what to add, leave out, or ask about.',
};

const ATTACH = /\b(attach|include|add|enclose|send along)\b/i;
const LEAVE_OUT = /\b(don'?t|do not|never|leave out|skip|exclude|without)\b/i;
const REVIEW = /\b(to me|for (my )?review|ask me|check with me|show me)\b/i;
const WRITE = /\b(list|mention|state|say|write|note that|spell out)\b/i;

/** How the drafting agent reads one written instruction, checked against the packet grid above it. */
export function readDraftingNote(note: AgentNote, drafting: DraftingAgentSettings): Reading<DraftingAgentSettings> {
  const text = note.text;
  const [main, exception = ''] = text.split(/\bexcept(?: for)?\b/i);
  const excluded = payersIn(exception);
  const named = payersIn(main).filter((payer) => !excluded.includes(payer));
  const service = SERVICE_WORDS.find(([word]) => word.test(main))?.[1];
  const doc = documentIn(main, drafting);
  const others = drafting.notes.filter((entry) => entry.id !== note.id);

  const who = named.length > 0 ? listOf(named) : '';
  const scopeText = `${who ? `${who} ` : service ? '' : 'every '}${service ?? (who ? 'requests' : 'request')}${excluded.length > 0 ? `, except ${listOf(excluded)}` : ''}`;

  if (REVIEW.test(main)) {
    return { clear: true, scope: scopeText, does: 'Brings the draft to you before anything is sent, whatever the level.' };
  }

  if (doc && (ATTACH.test(main) || LEAVE_OUT.test(main))) {
    const leaveOut = LEAVE_OUT.test(main);
    const applies = (named.length > 0 ? named : [...SETTINGS_PAYERS]).filter((payer) => !excluded.includes(payer));
    const has = (payer: string) => (drafting.packetByPayer[payer] ?? []).includes(doc.key);
    const against = applies.filter((payer) => has(payer) === leaveOut);
    const setFor = (payers: string[], on: boolean): Record<string, string[]> => ({
      ...drafting.packetByPayer,
      ...Object.fromEntries(
        payers.map((payer) => {
          const list = (drafting.packetByPayer[payer] ?? []).filter((entry) => entry !== doc.key);
          return [payer, on ? [...list, doc.key] : list];
        }),
      ),
    });
    // An instruction about one kind of request is narrower than the grid, which only knows payers. The
    // narrower one wins, and the reading says so. Only a disagreement at the grid's own level is a conflict.
    if (service) {
      return {
        clear: true,
        scope: scopeText,
        does: leaveOut
          ? `Leaves ${doc.name} out of the packet for these requests, even where the grid includes it.`
          : `Adds ${doc.name} to the packet for these requests when the chart has it, even where the grid leaves it out.`,
      };
    }
    const reading: Reading<DraftingAgentSettings> = {
      clear: true,
      scope: scopeText,
      does: leaveOut ? `Leaves ${doc.name} out of the packet.` : `Adds ${doc.name} to the packet when the chart has it.`,
    };

    if (against.length > 0) {
      reading.conflict = {
        text: `The grid ${leaveOut ? 'includes' : 'leaves out'} ${doc.name} for ${listOf(against)}. The agent stops and asks you on those requests until one of them changes.`,
        fixes: [
          {
            label: `${leaveOut ? 'Untick' : 'Tick'} it in the grid for ${listOf(against)}`,
            patch: { packetByPayer: setFor(against, !leaveOut) },
          },
          {
            label: `Keep the grid, and skip ${listOf(against)}`,
            patch: {
              notes: drafting.notes.map((entry) =>
                entry.id === note.id ? { ...entry, text: `${main.trim().replace(/[.,;]$/, '')}, except for ${listOf([...excluded, ...against])}` } : entry,
              ),
            },
          },
        ],
      };
    } else {
      // Nothing here that the grid can't say: a document, for some payers or all of them.
      reading.aside = {
        text: 'The grid already says this, so the instruction adds nothing.',
        fix: { label: 'Remove the instruction', patch: { notes: others } },
      };
    }
    return reading;
  }

  if (WRITE.test(main) || ATTACH.test(main)) {
    return { clear: true, scope: scopeText, does: 'Follows this when it writes the request. It is not a document, so the grid can’t say it.' };
  }
  if (who || service) {
    return { clear: true, scope: scopeText, does: 'Follows this when it builds the request.' };
  }
  return UNCLEAR;
}

const UNIT_DAYS: Record<TimeUnit, number> = { minutes: 1 / 1440, hours: 1 / 24, days: 1 };

export function daysOf(interval: Interval): number {
  return interval.value * UNIT_DAYS[interval.unit];
}

/** "3 days", "4 hours". */
export function intervalText(interval: Interval): string {
  return `${interval.value} ${interval.value === 1 ? interval.unit.replace(/s$/, '') : interval.unit}`;
}

/** The follow-up a payer is on: its own, or the default. */
export function followUpFor(payer: string, response: ResponseAgentSettings): Interval {
  return response.timingByPayer[payer]?.followUpAfter ?? response.followUpAfter;
}

/** How the payer response agent reads one written instruction, checked against the timing table above it. */
export function readResponseNote(note: AgentNote, response: ResponseAgentSettings, payers: readonly string[]): Reading<ResponseAgentSettings> {
  const text = note.text;
  const named = payersIn(text, payers);
  const wait = /\bafter (\d+) (day|hour)s?\b/i.exec(text);
  const person = /\bto ([A-Z][a-z]+ [A-Z][a-z]+)\b/.exec(text)?.[1];
  const about = /\bdenial/i.test(text) ? 'denial' : /\bapproval/i.test(text) ? 'approval' : null;
  const who = named.length > 0 ? listOf(named) : '';

  let scope = who ? `${who} requests` : about ? `every ${about}` : 'every request';
  if (about && who) scope = `${who} ${about}s`;
  if (/\bfewer visits\b/i.test(text)) scope = `${who ? `${who} approvals` : 'approvals'} with fewer visits than requested`;
  if (wait) scope = `${who ? `${who} requests` : 'requests'} with no decision after ${wait[1]} ${wait[2]}${wait[1] === '1' ? '' : 's'}`;

  let does = '';
  if (/\bcall\b/i.test(text)) does = `Calls ${who || 'the payer'} instead of only checking the portal.`;
  else if (person) does = `Sends it to ${person} and waits${/\bbefore\b/i.test(text) ? ' before the next step' : ''}.`;
  else if (/\b(ask|check with|show) me\b/i.test(text)) does = 'Stops and asks you first.';
  else if (who || about || wait) does = 'Follows this when it handles the answer.';
  if (!does) return UNCLEAR;

  const reading: Reading<ResponseAgentSettings> = { clear: true, scope, does };

  if (wait) {
    const asked: Interval = { value: Number(wait[1]), unit: wait[2].toLowerCase() === 'hour' ? 'hours' : 'days' };
    const targets = named.length > 0 ? named : null;
    const off = (targets ?? ['']).filter((payer) => daysOf(payer ? followUpFor(payer, response) : response.followUpAfter) !== daysOf(asked));
    if (off.length > 0) {
      const current = targets ? followUpFor(off[0], response) : response.followUpAfter;
      const whom = targets ? listOf(off) : 'payers';
      reading.conflict = {
        text: `The timing table follows up with ${whom} after ${intervalText(current)}, and this says ${intervalText(asked)}. The agent goes by the table until they match.`,
        fixes: [
          {
            label: `Set ${targets ? listOf(off) : 'the default'} to ${intervalText(asked)} in the table`,
            patch: targets
              ? {
                  timingByPayer: {
                    ...response.timingByPayer,
                    ...Object.fromEntries(off.map((payer) => [payer, { ...response.timingByPayer[payer], followUpAfter: asked }])),
                  },
                }
              : { followUpAfter: asked },
          },
          {
            label: `Keep the table: make this ${intervalText(current)}`,
            patch: {
              notes: response.notes.map((entry) =>
                entry.id === note.id ? { ...entry, text: text.replace(wait[0], `after ${intervalText(current)}`) } : entry,
              ),
            },
          },
        ],
      };
    }
  }
  if (!reading.conflict && /\bfewer visits\b|\bbefore recording\b/i.test(text) && response.onApproval === 'record') {
    reading.does = 'Stops and asks you first. Every other approval is still recorded straight away.';
  }
  return reading;
}

function seedOf(value: string): number {
  let seed = 0;
  for (const char of value) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  seed ^= seed >>> 16;
  seed = Math.imul(seed, 0x45d9f3b);
  return (seed ^ (seed >>> 16)) >>> 0;
}

export interface DocumentReading {
  /** The conditions the agent took from the description, beyond the name. */
  conditions: string[];
  /** Open charts with a document that matches. Synthetic, and the same every time for the same words. */
  found: number;
  of: number;
}

/** What the agent will look for in a chart, from the clinic's description of a document. */
export function readDocument(description: string, openCharts: number): DocumentReading {
  const conditions: string[] = [];
  const window = /\b(?:last|past|within(?: the last)?)\s+(\d+)\s+(day|week|month|year)s?\b/i.exec(description);
  if (window) conditions.push(`dated in the last ${window[1]} ${window[2].toLowerCase()}${window[1] === '1' ? '' : 's'}`);
  if (/\bmost recent|latest\b/i.test(description)) conditions.push('the most recent one only');
  if (/\bsigned\b/i.test(description)) conditions.push('signed');
  const from = /\bfrom (?:the |a |an )?([a-z][a-z ]{2,30}?)(?: in| within| over| dated|[.,;]|$)/i.exec(description)?.[1];
  if (from && !/^(the )?(last|past)\b/i.test(from)) conditions.push(`from ${from.trim()}`);
  const share = 0.12 + (seedOf(description.toLowerCase()) % 45) / 100;
  // A narrower description matches fewer charts.
  const found = Math.round((openCharts * share) / (1 + conditions.length * 0.35));
  return { conditions, found, of: openCharts };
}

export interface TimingAdvice {
  /** Business days the payer has usually taken to answer. */
  usual: number;
  /** Decisions the figure is drawn from. Synthetic. */
  decisions: number;
  suggested: Interval;
  /** False when the follow-up the payer is on already matches. */
  differs: boolean;
}

/** A follow-up time drawn from how fast the payer has answered: one business day past its usual answer. */
export function timingAdvice(payer: string, response: ResponseAgentSettings): TimingAdvice {
  const usual = turnaroundDays(payer);
  const suggested: Interval = { value: usual + 1, unit: 'days' };
  return {
    usual,
    decisions: 14 + (seedOf(payer) % 23),
    suggested,
    differs: daysOf(followUpFor(payer, response)) !== daysOf(suggested),
  };
}

/** Payers whose timing is their own rather than the default. */
export function customPayers(response: ResponseAgentSettings, payers: readonly string[]): string[] {
  return payers.filter((payer) => {
    const own = response.timingByPayer[payer];
    return !!own && (!!own.checkEvery || !!own.followUpAfter);
  });
}

/** Every suggestion applied at once. A payer whose suggestion equals the default goes back to the default. */
export function applyAllAdvice(response: ResponseAgentSettings, payers: readonly string[]): ResponseAgentSettings['timingByPayer'] {
  const next = { ...response.timingByPayer };
  for (const payer of payers) {
    const { suggested } = timingAdvice(payer, response);
    if (daysOf(suggested) === daysOf(response.followUpAfter)) {
      const { checkEvery } = next[payer] ?? {};
      if (checkEvery) next[payer] = { checkEvery };
      else delete next[payer];
    } else {
      next[payer] = { ...next[payer], followUpAfter: suggested };
    }
  }
  return next;
}
