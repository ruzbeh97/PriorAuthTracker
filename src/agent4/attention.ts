import type { AuthRecord, NoteEntry } from '../types';
import { criteriaWithRules, sendsUnreviewed, watchPhrase } from '../agent/agentStore';
import { AGENT_NAME, authDate, firstName, formatWhen, portalById, sourceLabel } from '../agent/scripts';
import type { AgentCase, AgentLevel, AgentState, CommMessage, Criterion, ExtensionRequest } from '../agent/types';
import { formatAuthDate, formatAuthDateFromDate } from '../utils';
import {
  EXTENSION_DAYS,
  EXTENSION_VISITS,
  businessDaysUntil,
  calendarDaysSince,
  coverageFor,
  dayChip,
  dayPhrase,
  dollars,
  onDay,
  shortDate,
  startOfToday,
  turnaroundDays,
  worthOf,
  type Coverage,
  type Worth,
} from './schedule';

/**
 * The Today page asks one question of every authorization: does it need the authorizer, and if so
 * how soon. This file answers it, and writes down what happened, what it means, and how sure the
 * agent is, so every item reads the same way.
 */

/** Needs the authorizer now, can wait but has a date, or is on track with the agents. */
export type Section = 'now' | 'soon' | 'track';

export type ItemKind =
  /** A draft waits for approval: a first request, an appeal, or an extension. */
  | 'review'
  /** The agent stopped partway through a submission. */
  | 'stopped'
  | 'denied'
  /** An approval the agent read, held until the authorizer checks it. */
  | 'confirm'
  | 'patient_text'
  | 'patient_replied'
  /** An approval that is running out of visits or days. */
  | 'expiring'
  /** An extension the team asked for by hand, with no answer. */
  | 'extension_pending'
  | 'visit_before_decision'
  | 'visit_before_docs'
  | 'working'
  | 'with_payer'
  | 'with_provider'
  | 'with_patient'
  | 'watching'
  | 'done';

/** Who holds a request that is on track. */
export type TrackGroup = 'working' | 'payer' | 'people' | 'active' | 'done';

export type Tone = 'danger' | 'warning' | 'primary' | 'success' | 'neutral';

export interface Due {
  label: string;
  tone: Tone;
}

/** How far the agent would vouch for what it is saying. */
export type Certainty = 'sure' | 'check' | 'unsure';

export interface Confidence {
  level: Certainty;
  text: string;
}

/** What is at risk if the item waits. */
export interface Stake {
  care?: string;
  payment?: string;
  timing?: string;
}

/** Plain facts about a request that the wording and the actions both draw on. */
export interface Facts {
  first: string;
  patient: string;
  payer: string;
  portal: string;
  provider: string;
  /** The service as the order or the tracker names it. */
  service: string;
  /** The same, ready for the middle of a sentence. */
  serviceText: string;
  coverage: Coverage;
  nextVisit: Date | null;
  worth: Worth;
  /** Business days the payer usually takes. */
  turnaround: number;
  criteria: Criterion[];
  met: number;
  /** The message the agent's latest reading rests on. */
  source?: CommMessage;
  /** What the patient has sent about this authorization, oldest first. */
  fromPatient: CommMessage[];
  /** True when the patient's last text has had no reply. */
  unanswered: boolean;
  /** The latest team note about extending this approval. */
  extensionNote?: NoteEntry;
  /** A team note saying an extension was already sent by hand. */
  sentNote?: NoteEntry;
  lastNote?: NoteEntry;
}

export interface AttentionItem {
  id: string;
  record: AuthRecord;
  agentCase: AgentCase;
  kind: ItemKind;
  section: Section;
  group: TrackGroup;
  /** Lower comes first within a section. */
  rank: number;
  /** When the item last moved, to break ties: the one that has waited longest comes first. */
  since: number;
  /** Why it is on the list, as its row says it. */
  headline: string;
  /** Where it stands in a few words, for rows that are on track or already dealt with. */
  status: string;
  due?: Due;
  happened: string;
  /** What it means, in a sentence. */
  why?: string;
  stake: Stake;
  confidence?: Confidence;
  /** What happens next without the authorizer, for items that are on track. */
  next?: string;
  /** Messages the item rests on, most relevant first. */
  sourceIds: string[];
  /** Booked visits nothing covers yet, and about what they are worth. */
  uncovered: { visits: number; amount: number };
  /** What to ask the payer for, on an approval that is running out. */
  extension?: ExtensionRequest;
  facts: Facts;
}

/** Something that goes wrong within this many business days needs the authorizer now. */
const NOW_WITHIN = 2;
/** Past this many business days, a booked visit is not worth a flag yet. */
const SOON_WITHIN = 10;
/** A request has to be with the payer this long before a booked visit makes it worth chasing. */
const CHASE_AFTER_HOURS = 4;
/** A task has to be out this long before a booked visit makes it worth a nudge. */
const NUDGE_AFTER_MINUTES = 60;

const EXTENSION_NOTE = /extension|renew|more visits/i;
const EXTENSION_SENT = /extension( request)? (was )?(submitted|sent|filed)|(submitted|sent|filed)[^.]{0,30}extension/i;
const SUBMITTED_EVENT = /^(Appeal submitted|Extension request submitted|Submitted) to |^You submitted the /;
const ABOUT_VISITS = /visit|approv|extension/i;

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function times(count: number): string {
  return count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`;
}

/** "Physical therapy visits" reads as "physical therapy visits" mid-sentence. "MRI of the knee" is left alone. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

function withoutPeriod(text: string): string {
  return text.trim().replace(/[.!]+$/, '');
}

function capital(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/** A handled flag's note is written as a status, "Asked Medicare for a decision". In a paragraph it needs its subject back. */
function noteSentence(note: string): string {
  return /^(Asked|Reminded|Noted|Sent)\b/.test(note) ? `The agent ${lowerFirst(note)}.` : `${note}.`;
}

/** "Availity" stands alone in a sentence. "Medicare Advantage portal" needs an article. */
export function thePortal(name: string): string {
  return /portal$/i.test(name) ? `the ${name}` : name;
}

/** Notes the team wrote, newest first. The agent's own notes are its record of what it did, not news to it. */
export function teamNotes(record: AuthRecord): NoteEntry[] {
  return (record.notes ?? [])
    .filter((note) => note.author !== AGENT_NAME)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

function eventAt(agentCase: AgentCase, pattern: RegExp): string | null {
  return agentCase.events.findLast((entry) => pattern.test(entry.text))?.at ?? null;
}

function lastMove(agentCase: AgentCase): number {
  const time = Date.parse(agentCase.events.at(-1)?.at ?? agentCase.updatedAt);
  return Number.isNaN(time) ? Date.now() : time;
}

/** "today", "yesterday", or "on Tue", for when something was sent. */
function sentWhen(iso: string | null): string {
  if (!iso) return 'earlier';
  const days = calendarDaysSince(iso);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `on ${new Date(iso).toLocaleDateString([], { weekday: 'long' })}`;
  return `on ${shortDate(iso)}`;
}

function buildFacts(record: AuthRecord, agentCase: AgentCase, state: AgentState): Facts {
  const { snapshot } = agentCase;
  const coverage = coverageFor(record);
  const criteria = criteriaWithRules(agentCase, state.setup.payerRules);
  const thread = state.messages
    .filter((message) => message.channel === 'sms' && message.threadId === snapshot.patientName)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const fromPatient = state.messages
    .filter(
      (message) =>
        message.direction === 'in' &&
        message.recordId === record.id &&
        message.from === snapshot.patientName &&
        ABOUT_VISITS.test(`${message.preview} ${message.body.join(' ')}`),
    )
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const notes = teamNotes(record);
  return {
    first: firstName(snapshot.patientName),
    patient: snapshot.patientName,
    payer: snapshot.payerName,
    portal: thePortal(portalById(agentCase.portalId).name),
    provider: snapshot.provider,
    service: snapshot.service,
    serviceText: lowerFirst(snapshot.service),
    coverage,
    nextVisit: coverage.booked[0] ?? null,
    worth: worthOf(record),
    turnaround: turnaroundDays(snapshot.payerName),
    criteria,
    met: criteria.filter((row) => row.met).length,
    source: agentCase.sourceId ? state.messages.find((message) => message.id === agentCase.sourceId) : undefined,
    fromPatient,
    unanswered: thread.at(-1)?.direction === 'in',
    extensionNote: notes.find((note) => EXTENSION_NOTE.test(note.text)),
    sentNote: notes.find((note) => EXTENSION_SENT.test(note.text)),
    lastNote: notes[0],
  };
}

function visitDue(date: Date): Due {
  const chip = dayChip(date);
  const label = chip === 'Today' || chip === 'Tomorrow' ? chip.toLowerCase() : chip;
  return { label: `Visit ${label}`, tone: businessDaysUntil(date) <= NOW_WITHIN ? 'danger' : 'warning' };
}

function paymentLine(facts: Facts): string {
  return facts.worth.perVisit
    ? `About ${dollars(facts.worth.amount)} a visit.`
    : `About ${dollars(facts.worth.amount)} for this service.`;
}

function turnaroundLine(facts: Facts): string {
  return `${facts.payer} usually answers in about ${plural(facts.turnaround, 'business day')}.`;
}

/** How a source reads back: a voicemail is a transcript and a fax is an image, so both are worth a second look. */
function sourceConfidence(facts: Facts, agentCase: AgentCase, what: string): Confidence {
  const channel = facts.source?.channel;
  if (channel === 'voicemail') {
    return { level: 'check', text: `${capital(what)} comes from a voicemail the agent transcribed. Play the original before you decide.` };
  }
  if (channel === 'fax') {
    return { level: 'check', text: `${capital(what)} comes from a fax, which the agent read from an image. Compare it with the original.` };
  }
  if (channel === 'email') {
    return { level: 'sure', text: `${capital(what)} comes from the text of ${facts.payer}'s email. The original is one click away.` };
  }
  return {
    level: 'sure',
    text: `${capital(what)} comes from the request's status in ${facts.portal}${agentCase.reference ? `, reference ${agentCase.reference}` : ''}.`,
  };
}

/** The date a denial has to be answered by, as the payer's notice gave it. */
function answerBy(facts: Facts): string {
  const field = facts.source?.agentRead?.fields.find((entry) => /\bby$/i.test(entry.label));
  return field?.value ?? authDate(14);
}

/** What to ask the payer for when an approval is running out. */
function extensionFor(record: AuthRecord, facts: Facts): ExtensionRequest {
  const asked = facts.sentNote ? Number(/(\d+)\s+(?:more\s+|additional\s+)?visits/i.exec(facts.sentNote.text)?.[1]) : NaN;
  const from = facts.coverage.end && facts.coverage.end.getTime() > startOfToday().getTime() ? facts.coverage.end : startOfToday();
  const end = new Date(from);
  end.setDate(end.getDate() + EXTENSION_DAYS);
  return {
    visits: Number.isFinite(asked) && asked > 0 ? asked : EXTENSION_VISITS,
    visitsAuthorized: record.visitsAuthorized,
    visitsUsed: record.visitsCompleted,
    endDate: formatAuthDateFromDate(end),
  };
}

interface Context {
  state: AgentState;
  level: AgentLevel;
  proactive: boolean;
}

function classify(record: AuthRecord, agentCase: AgentCase, facts: Facts, context: Context): ItemKind {
  const { state, level, proactive } = context;
  const handled = agentCase.handled?.stage === agentCase.stage;
  const firstUncovered = facts.coverage.uncovered[0];
  const visitNear = !!firstUncovered && businessDaysUntil(firstUncovered) <= SOON_WITHIN;

  switch (agentCase.stage) {
    case 'blocked':
      return 'stopped';
    case 'denied':
      return 'denied';
    case 'confirm_update':
      return 'confirm';
    case 'draft_ready':
      return sendsUnreviewed(agentCase, level, state.setup, proactive) ? 'working' : 'review';
    case 'assembling':
    case 'submitting':
      return 'working';
    case 'awaiting_payer': {
      if (handled || !visitNear) return 'with_payer';
      const sent = eventAt(agentCase, SUBMITTED_EVENT);
      const hours = sent ? (Date.now() - Date.parse(sent)) / 3_600_000 : 0;
      return hours >= CHASE_AFTER_HOURS ? 'visit_before_decision' : 'with_payer';
    }
    case 'needs_info': {
      if (handled || !visitNear) return 'with_provider';
      return (Date.now() - lastMove(agentCase)) / 60_000 >= NUDGE_AFTER_MINUTES ? 'visit_before_docs' : 'with_provider';
    }
    case 'p2p_requested':
      return 'with_provider';
    case 'approved':
      if (agentCase.patientNotice === 'drafted') return 'patient_text';
      if (agentCase.patientNotice === 'replied') return 'patient_replied';
      if (agentCase.patientNotice === 'sent') return 'with_patient';
      return 'done';
    default: {
      // A reply the agent drafted for a patient who asked about more visits.
      if (state.smsDrafts[facts.patient]?.recordId === record.id) return 'patient_text';
      if (handled || agentCase.extension?.approvedAt) return 'watching';
      if (record.status === 'Expiring Soon' || facts.coverage.uncovered.length > 0) {
        return facts.sentNote ? 'extension_pending' : 'expiring';
      }
      return 'watching';
    }
  }
}

/** Business days until the first thing goes wrong, or null when nothing is dated. */
function daysToConsequence(kind: ItemKind, facts: Facts): number | null {
  const { coverage } = facts;
  const firstUncovered = coverage.uncovered[0];
  switch (kind) {
    case 'review':
    case 'stopped':
    case 'visit_before_decision':
    case 'visit_before_docs':
      return firstUncovered ? businessDaysUntil(firstUncovered) : null;
    case 'denied':
      return 10;
    case 'expiring':
    case 'extension_pending': {
      const dates = [firstUncovered, coverage.end, coverage.booked.length >= coverage.visitsLeft ? coverage.lastCovered : null].filter(
        (date): date is Date => !!date,
      );
      return dates.length ? Math.min(...dates.map(businessDaysUntil)) : null;
    }
    default:
      return null;
  }
}

const KIND_ORDER: Record<ItemKind, number> = {
  stopped: 0,
  denied: 1,
  confirm: 2,
  review: 3,
  visit_before_decision: 4,
  visit_before_docs: 5,
  expiring: 6,
  extension_pending: 7,
  patient_replied: 8,
  patient_text: 9,
  working: 20,
  with_payer: 21,
  with_provider: 22,
  with_patient: 23,
  watching: 24,
  done: 25,
};

const GROUP: Partial<Record<ItemKind, TrackGroup>> = {
  working: 'working',
  with_payer: 'payer',
  with_provider: 'people',
  with_patient: 'people',
  watching: 'active',
  done: 'done',
};

function sectionFor(kind: ItemKind, days: number | null): Section {
  switch (kind) {
    case 'review':
    case 'stopped':
    case 'denied':
    case 'confirm':
    case 'patient_text':
    case 'patient_replied':
      return 'now';
    case 'expiring':
    case 'extension_pending':
    case 'visit_before_decision':
    case 'visit_before_docs':
      return days !== null && days <= NOW_WITHIN ? 'now' : 'soon';
    default:
      return 'track';
  }
}

type Described = Pick<AttentionItem, 'headline' | 'status' | 'happened' | 'stake'> &
  Partial<Pick<AttentionItem, 'due' | 'why' | 'confidence' | 'next' | 'sourceIds'>>;

function careWhileWaiting(facts: Facts): string {
  if (facts.nextVisit) {
    return `${facts.first}'s next visit is ${dayPhrase(facts.nextVisit)}. It isn't covered until ${facts.payer} approves.`;
  }
  return `${facts.first} can't be scheduled until ${facts.payer} approves.`;
}

/** Visits that already happened before any approval, which is money the clinic may not see. */
function unpaidSoFar(record: AuthRecord, facts: Facts): string {
  if (facts.coverage.approved || record.visitsCompleted <= 0 || !facts.worth.perVisit) return '';
  const total = dollars(record.visitsCompleted * facts.worth.amount);
  return ` ${capital(plural(record.visitsCompleted, 'visit'))} already happened without an approval, about ${total}.`;
}

function describeReview(record: AuthRecord, agentCase: AgentCase, facts: Facts, context: Context): Described {
  const { level } = context;
  const { first, payer, portal, provider } = facts;
  const verb = level === 1 ? 'submit' : 'approve';
  const due = facts.nextVisit ? visitDue(facts.nextVisit) : undefined;
  const issue = agentCase.issue;

  if (agentCase.round === 'extension' && agentCase.extension) {
    const { visits, endDate } = agentCase.extension;
    const left = facts.coverage.visitsLeft;
    const [firstUncovered] = facts.coverage.uncovered;
    return {
      headline: `Extension request ready to ${verb}. ${plural(visits, 'more visit')}`,
      status: 'Extension request drafted',
      // The reason it was raised still holds until the payer answers.
      due: firstUncovered
        ? visitDue(firstUncovered)
        : facts.coverage.tracksVisits && left <= 3
          ? { label: `${plural(left, 'visit')} left`, tone: 'warning' }
          : undefined,
      happened: `You asked the agent to extend ${first}'s ${payer} approval. It drafted a request for ${plural(visits, 'more visit')} through ${endDate}, built from the plan of care and the latest progress note. Nothing has been sent.`,
      why: `Payers extend on progress. The request leans on ${provider}'s latest progress note to show the goals that are left still need skilled care.`,
      stake: {
        care: `${first} has ${plural(left, 'approved visit')} left${facts.coverage.booked.length ? `, with ${facts.coverage.booked.length} on the schedule` : ''}.`,
        payment: `About ${dollars(facts.worth.amount)} for each visit past the approval.`,
        timing: turnaroundLine(facts),
      },
      confidence: {
        level: 'check',
        text: `Whether more visits are medically needed is ${provider}'s judgment. Read the progress note before this goes out.`,
      },
    };
  }

  if (agentCase.round === 'appeal') {
    return {
      headline: `Appeal ready to ${verb}`,
      status: 'Appeal drafted',
      due: { label: `Answer by ${shortAuthDate(answerBy(facts))}`, tone: 'neutral' },
      happened: `You chose to appeal ${payer}'s denial of ${first}'s ${facts.serviceText}. The agent wrote the appeal letter and rebuilt the packet with the note the reviewer didn't have. Nothing has been sent.`,
      why: agentCase.denialReason
        ? `The letter answers the reviewer's reason directly: ${lowerFirst(withoutPeriod(agentCase.denialReason))}.`
        : undefined,
      stake: {
        care: `${first}'s ${facts.serviceText} can't be scheduled until this is overturned.`,
        payment: paymentLine(facts),
        timing: `The appeal has to reach ${payer} by ${answerBy(facts)}.`,
      },
      confidence: {
        level: 'sure',
        text: "The appeal quotes the reviewer's reason and points to a dated note in the chart. Both are in the packet below.",
      },
    };
  }

  if (issue?.kind === 'member_not_found') {
    return {
      headline: `Ready to send, but ${payer} has no coverage under the member ID on file`,
      status: 'Draft ready',
      due,
      happened: `The agent built ${first}'s ${payer} request and checked coverage in ${portal} before asking you. ${capital(portal)} has no active coverage for the member ID on file, ${issue.triedId}. A search by name and date of birth found ${first} under ${issue.foundId}: ${issue.foundPlan}, active from ${issue.coverageStart}.`,
      why: 'A new member ID usually means the plan renewed and the card in the chart is the old one. A request filed under the old ID gets rejected, so the agent stopped to ask.',
      stake: {
        care: careWhileWaiting(facts),
        payment: `${paymentLine(facts)}${unpaidSoFar(record, facts)}`,
        timing: turnaroundLine(facts),
      },
      confidence: {
        level: 'check',
        text: `The new ID was matched on name and date of birth only. Compare it with ${first}'s current card if you have it.`,
      },
    };
  }

  if (issue?.kind === 'clinical_question') {
    const answered = issue.answered.length;
    return {
      headline: `Ready to send, but ${payer} asks for a ${issue.measure} the chart doesn't have`,
      status: 'Draft ready',
      due,
      happened: `The agent built ${first}'s ${payer} request and went through ${payer}'s clinical questions in ${portal} before asking you. It answered ${answered} of ${answered + 1} from the chart. The last one asks for a ${issue.measure}, and none is recorded.`,
      why: `The agent doesn't estimate clinical answers. Each one is an attestation ${payer} can audit against the chart.`,
      stake: {
        care: careWhileWaiting(facts),
        payment: `${paymentLine(facts)}${unpaidSoFar(record, facts)}`,
        timing: `With the score, ${payer} can decide the same day. Without it, the request goes to clinical review, which can take up to 14 days.`,
      },
      confidence: {
        level: 'unsure',
        text: `Only ${provider} can give the score. The agent looked in the ${listOf(issue.checked)} and found none.`,
      },
    };
  }

  const unmet = facts.criteria.filter((row) => !row.met);
  const scanned = facts.criteria.some((row) => row.met && /scanned/i.test(row.evidence ?? ''));
  const ordered = (record.orderCpts ?? []).length > 0 || !!record.customOrder;
  return {
    headline:
      unmet.length === 0
        ? `Request ready to ${verb}. ${facts.met} of ${facts.criteria.length} criteria met`
        : `Request ready to review. ${plural(unmet.length, 'criterion', 'criteria')} not met`,
    status: 'Draft ready',
    due,
    happened: `${
      ordered ? `${first}'s ${facts.serviceText} was ordered by ${provider}.` : `${first} needs ${payer} to approve ${facts.serviceText}.`
    } The agent matched ${payer}'s criteria to the chart and built the request with ${plural(agentCase.packet.length, 'document')}. Nothing has been sent.`,
    why:
      unmet.length === 0
        ? `Every ${payer} criterion is documented in the chart, so it can go out as it stands.`
        : `“${unmet[0].label}” isn't documented${unmet.length > 1 ? `, along with ${unmet.length - 1} more` : ''}. ${payer} is likely to ask for it or deny the request.`,
    stake: {
      care: careWhileWaiting(facts),
      payment: `${paymentLine(facts)}${unpaidSoFar(record, facts)}`,
      timing: turnaroundLine(facts),
    },
    confidence:
      unmet.length > 0
        ? { level: 'unsure', text: `The agent found nothing in the chart for ${plural(unmet.length, 'criterion', 'criteria')}.` }
        : scanned
          ? {
              level: 'check',
              text: 'One criterion rests on a scanned document, which the agent read from an image. The others come from typed notes.',
            }
          : { level: 'sure', text: 'Each criterion is matched to a dated document in the chart. The matches are listed below.' },
  };
}

function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

function describeStopped(agentCase: AgentCase, facts: Facts): Described {
  const { first, payer, portal } = facts;
  const issue = agentCase.issue;
  const question = issue?.kind === 'clinical_question';
  return {
    headline: question
      ? `Submission paused. ${payer} asks for a ${issue.measure} the chart doesn't have`
      : `Submission stopped. ${capital(portal)} can't find the member ID on file`,
    status: 'Submission stopped',
    due: facts.nextVisit ? visitDue(facts.nextVisit) : undefined,
    happened: question
      ? `The agent started filing ${first}'s request in ${portal} and paused at a required question it can't answer from the chart. The request is saved there as a draft. Nothing was submitted.`
      : `The agent started filing ${first}'s request in ${portal} and stopped at the member search. ${capital(portal)} has no active coverage for the member ID it tried. Nothing was submitted.`,
    why: question
      ? `The agent doesn't estimate clinical answers. Each one is an attestation ${payer} can audit against the chart.`
      : "The agent doesn't change insurance details on its own, because a request filed under the wrong member gets denied.",
    stake: { care: careWhileWaiting(facts), payment: paymentLine(facts), timing: turnaroundLine(facts) },
    confidence: question
      ? { level: 'unsure', text: `Only ${facts.provider} can give the answer. The agent checked the chart and found none.` }
      : { level: 'check', text: 'The agent found a different member ID by name and date of birth. Check it against the current card.' },
  };
}

function describeDenied(agentCase: AgentCase, facts: Facts): Described {
  const { first, payer } = facts;
  const reason = withoutPeriod(agentCase.denialReason ?? 'No reason given');
  return {
    headline: agentCase.recommendation
      ? `Denied by ${payer}. The agent found what the reviewer was missing`
      : `Denied by ${payer}. Appeal or ask for a peer-to-peer review`,
    status: `Denied by ${payer}`,
    due: { label: `Answer by ${shortAuthDate(answerBy(facts))}`, tone: 'neutral' },
    happened: `${payer} did not approve ${first}'s ${facts.serviceText}. The reason given: ${lowerFirst(reason)}.`,
    why: agentCase.recommendation,
    stake: {
      care: `${first}'s ${facts.serviceText} can't be scheduled until this is overturned.`,
      payment: paymentLine(facts),
      timing: `An appeal or a peer-to-peer review has to be asked for by ${answerBy(facts)}.`,
    },
    confidence: sourceConfidence(facts, agentCase, 'the reason'),
    sourceIds: facts.source ? [facts.source.id] : [],
  };
}

/** "12/11/2026" as "Dec 11". */
function shortAuthDate(value: string): string {
  const [month, day, year] = value.split('/').map(Number);
  if (!month || !day) return value;
  return new Date(year || new Date().getFullYear(), month - 1, day).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function describeConfirm(agentCase: AgentCase, facts: Facts, context: Context): Described {
  const { first, payer } = facts;
  const extension = agentCase.round === 'extension' && agentCase.extension;
  const from = facts.source ? (facts.source.channel === 'email' ? 'an email' : `a ${sourceLabel(facts.source.channel)}`) : facts.portal;
  return {
    headline: extension
      ? `${payer} approved ${plural(extension.visits, 'more visit')}. Check the details before they're recorded`
      : `${payer} approved. Check the details before they're recorded`,
    status: 'Approved, waiting for you to confirm',
    happened: extension
      ? `${payer} approved ${plural(extension.visits, 'more visit')} for ${first}. The agent read the approval from ${from} and drafted the tracker update.`
      : `${payer} approved ${first}'s ${facts.serviceText}. The agent read the approval from ${from} and drafted the tracker update.`,
    why:
      context.level === 1
        ? 'On Assist, nothing is written to the tracker until you have checked what the agent read.'
        : 'Your settings ask the agent to check with you before it records an approval.',
    stake: {
      care: facts.nextVisit
        ? `${first}'s visit ${onDay(facts.nextVisit)} is covered once this is recorded.`
        : `${first} can be scheduled once this is recorded.`,
      payment: paymentLine(facts),
    },
    confidence: sourceConfidence(facts, agentCase, 'the approval'),
    sourceIds: facts.source ? [facts.source.id] : [],
  };
}

function describePatientText(record: AuthRecord, agentCase: AgentCase, facts: Facts, context: Context): Described {
  const { first, payer } = facts;
  const extension = agentCase.extension?.approvedAt ? agentCase.extension : null;
  const sourceIds = facts.source ? [facts.source.id] : [];
  if (extension) {
    return {
      headline: `${payer} approved ${plural(extension.visits, 'more visit')}. Reply to ${first} is ready`,
      status: `${plural(extension.visits, 'more visit')} approved`,
      happened: `${payer} approved ${plural(extension.visits, 'more visit')} for ${first}, through ${extension.endDate}. The agent recorded them on the tracker and drafted a reply to ${first}'s question about more visits.`,
      why: `${first} asked and hasn't had an answer. The reply says the visits are approved and nothing else.`,
      stake: {
        care: `${first} can keep the visits on the schedule.`,
        payment: `The tracker now shows ${extension.visitsAuthorized + extension.visits} approved visits.`,
      },
      confidence: { level: 'sure', text: 'The reply has no clinical detail. Read it before it goes.' },
      sourceIds: [...sourceIds, ...facts.fromPatient.map((message) => message.id).reverse()],
    };
  }
  return {
    headline: `Approved by ${payer}. Text to ${first} is ready to send`,
    status: `Approved by ${payer}`,
    happened: `${payer} approved ${first}'s ${facts.serviceText}. The agent recorded authorization ${record.authNumber || 'details'} on the tracker and drafted a text asking ${first} about scheduling.`,
    why: `${first} doesn't know yet, and nothing can be booked until ${first} replies.`,
    stake: {
      care: record.endDate ? `Approved through ${formatAuthDate(record.endDate)}.` : undefined,
      payment: facts.worth.perVisit
        ? `About ${dollars(facts.worth.amount)} a visit, now covered.`
        : `About ${dollars(facts.worth.amount)}, now covered.`,
    },
    confidence: {
      level: 'sure',
      text:
        context.proactive && context.level >= 2
          ? `The text has no clinical detail. When ${first} replies YES, the agent moves the request to Ready To Schedule.`
          : 'The text has no clinical detail. Read it before it goes.',
    },
    sourceIds,
  };
}

function describeExpiring(record: AuthRecord, facts: Facts): Described {
  const { first, payer, provider, coverage } = facts;
  const { visitsLeft: left, booked, uncovered, end, tracksVisits, lastCovered } = coverage;
  const endsIn = coverage.daysLeft ?? Infinity;
  const endSoon = endsIn <= 2;
  const allBooked = tracksVisits && left > 0 && booked.length >= left;
  const endWord = end ? (endsIn <= 0 ? 'today' : onDay(end)) : '';
  const asked = facts.fromPatient.length;

  let headline: string;
  let happened: string;
  let due: Due;
  if (endSoon && end) {
    headline = uncovered.length
      ? `Approval ends ${endWord}, and the next visit is ${dayPhrase(uncovered[0])}`
      : `Approval ends ${endWord}`;
    happened = `${first}'s ${payer} approval ends ${endWord}${tracksVisits ? `, with ${left} of ${record.visitsAuthorized} visits left` : ''}.${
      uncovered.length ? ` The visit booked for ${dayPhrase(uncovered[0])} falls after it ends.` : ''
    }`;
    due = { label: endsIn <= 0 ? 'Ends today' : `Ends ${dayChip(end)}`, tone: 'danger' };
  } else if (tracksVisits && left <= 3) {
    headline = allBooked
      ? left === 1
        ? '1 visit left, and it is booked'
        : `${left} visits left, and ${left === 2 ? 'both' : `all ${left}`} are booked`
      : `${plural(left, 'visit')} left of ${record.visitsAuthorized}`;
    happened = `${first} has used ${record.visitsCompleted} of ${record.visitsAuthorized} approved ${facts.serviceText}${
      allBooked ? `, and the last ${left === 1 ? 'one is' : `${left} are`} booked` : ''
    }.${end ? ` The approval ends ${onDay(end)}.` : ''}`;
    due = { label: `${plural(left, 'visit')} left`, tone: 'warning' };
  } else {
    headline = `Approval ends in ${plural(Math.max(0, endsIn), 'day')}`;
    happened = `${first}'s ${payer} approval ends ${endWord}${tracksVisits ? `, with ${left} of ${record.visitsAuthorized} visits unused` : ''}.`;
    due = { label: end ? `Ends ${dayChip(end)}` : 'Ending', tone: 'warning' };
  }
  if (asked > 0) {
    happened += ` ${first} has asked about more visits ${times(asked)}${facts.unanswered ? ', and no one has answered yet' : ''}.`;
    if (!endSoon && allBooked) headline += `. ${first} asked about more`;
  }

  const note = facts.extensionNote;
  const why = note
    ? `${note.author} wrote on ${shortDate(note.timestamp)}: “${withoutPeriod(note.text)}”. Nothing has been sent to ${payer} yet.`
    : `No one has asked ${payer} for more yet.`;

  const care = uncovered.length
    ? `The visit ${onDay(uncovered[0])} isn't covered.`
    : allBooked && lastCovered
      ? `After the visit ${onDay(lastCovered)}, nothing more is covered.`
      : tracksVisits
        ? `${capital(plural(left, 'visit'))} can still be booked before care has to pause.`
        : `Care after ${endWord} isn't covered.`;

  return {
    headline,
    status: tracksVisits ? `${plural(left, 'visit')} left` : `Ends ${endWord}`,
    due,
    happened,
    why,
    stake: {
      care,
      payment: `About ${dollars(facts.worth.amount)} for each visit past the approval.`,
      timing: `${payer} usually answers an extension request in about ${plural(facts.turnaround, 'business day')}.`,
    },
    confidence: {
      level: 'check',
      text: `The counts and dates come from the tracker and the schedule. Whether ${first} needs more visits is ${provider}'s call.`,
    },
    sourceIds: facts.fromPatient.map((message) => message.id).reverse(),
  };
}

function describeExtensionPending(record: AuthRecord, facts: Facts): Described {
  const { first, payer, portal, coverage } = facts;
  const sent = facts.sentNote!;
  const last = facts.lastNote ?? sent;
  const waited = calendarDaysSince(last.timestamp);
  const sentDays = calendarDaysSince(sent.timestamp);
  const left = coverage.visitsLeft;
  const allBooked = left > 0 && coverage.booked.length >= left;
  return {
    headline: `Extension sent ${plural(sentDays, 'day')} ago with no answer. ${capital(plural(left, 'visit'))} left`,
    status: `${plural(left, 'visit')} left`,
    due: { label: `${plural(left, 'visit')} left`, tone: 'warning' },
    happened: `${sent.author} asked ${payer} for more visits on ${shortDate(sent.timestamp)}.${
      last.id !== sent.id
        ? ` The latest note, from ${last.author} on ${shortDate(last.timestamp)}, says “${withoutPeriod(last.text)}”.`
        : ''
    } There has been no answer in ${plural(waited, 'day')}.`,
    why: `This request was sent by hand, so the agent only knows what the team notes say. It can pick the request up in ${portal} and watch it from here on.`,
    stake: {
      care:
        allBooked && coverage.lastCovered
          ? `${first} has ${plural(left, 'visit')} left, all booked. After the visit ${onDay(coverage.lastCovered)}, nothing more is covered.`
          : `${first} has ${plural(left, 'visit')} left of ${record.visitsAuthorized}.`,
      payment: `About ${dollars(facts.worth.amount)} for each visit past the approval.`,
      timing: `${payer} usually answers in about ${plural(facts.turnaround, 'business day')} once it has what it asked for.`,
    },
    confidence: {
      level: 'unsure',
      text: `The agent hasn't seen ${payer}'s side of this request. The dates above come from team notes.`,
    },
  };
}

function describeVisitBeforeDecision(agentCase: AgentCase, facts: Facts): Described {
  const { first, payer, portal } = facts;
  const visit = facts.coverage.uncovered[0];
  const sent = eventAt(agentCase, SUBMITTED_EVENT);
  const checked = eventAt(agentCase, /^Checked /);
  const tight = businessDaysUntil(visit) <= facts.turnaround;
  return {
    headline: `Visit ${dayPhrase(visit)}, and ${payer} hasn't answered`,
    status: `With ${payer}`,
    due: visitDue(visit),
    happened: `${first}'s request for ${facts.serviceText} went to ${payer} ${sentWhen(sent)}. There's no decision yet, and the next visit is booked for ${dayPhrase(visit)}.`,
    why: tight
      ? `${payer} usually takes about ${plural(facts.turnaround, 'business day')}, so the answer may not come before the visit.`
      : `${payer} usually takes about ${plural(facts.turnaround, 'business day')}, so the answer should come first. It is worth making sure.`,
    stake: {
      care: `${first} may have to be moved if ${payer} hasn't answered by ${dayPhrase(visit)}.`,
      payment: `About ${dollars(facts.worth.amount)} if the visit goes ahead without an approval.`,
      timing: checked ? `The agent last checked ${portal} at ${formatWhen(checked)}.` : undefined,
    },
    confidence: {
      level: 'sure',
      text: `The status comes from ${portal}, where the request is still in review. The visit date comes from the schedule.`,
    },
  };
}

function describeVisitBeforeDocs(agentCase: AgentCase, facts: Facts): Described {
  const { first, payer } = facts;
  const visit = facts.coverage.uncovered[0];
  const who = agentCase.task?.assignedTo ?? facts.provider;
  const booked = facts.coverage.uncovered.length;
  const asked = agentCase.events.at(-1)?.at;
  return {
    headline: `Visit ${dayPhrase(visit)}, and the request is still waiting on ${who}`,
    status: `Waiting on ${who}`,
    due: visitDue(visit),
    happened: `${first}'s ${payer} request can't go out yet. One thing isn't documented: “${agentCase.missing ?? 'supporting documentation'}”. The agent sent ${who} a task${asked ? ` ${ago(asked)}` : ''}. ${first}'s next visit is booked for ${dayPhrase(visit)}.`,
    why: `${payer} usually takes about ${plural(facts.turnaround, 'business day')} once the request is in, so every day the task waits leaves less room before the visit.`,
    stake: {
      care: `The visit ${onDay(visit)} isn't covered until ${payer} approves.`,
      payment: `About ${dollars(booked * facts.worth.amount)} for the ${plural(booked, 'booked visit')}.`,
      timing: `To be answered in time, the request should go out by ${dayPhrase(sendBy(visit, facts.turnaround))}.`,
    },
    confidence: {
      level: 'sure',
      text: 'The agent looked for the document in the chart and found nothing. The visit date comes from the schedule.',
    },
    sourceIds: facts.source ? [facts.source.id] : [],
  };
}

/** The last day a request can go out and still be answered before the visit. Never earlier than today. */
function sendBy(visit: Date, turnaround: number): Date {
  const date = new Date(visit);
  let left = turnaround;
  const today = startOfToday().getTime();
  while (left > 0 && date.getTime() > today) {
    date.setDate(date.getDate() - 1);
    const day = date.getDay();
    if (day !== 0 && day !== 6) left -= 1;
  }
  return date.getTime() < today ? startOfToday() : date;
}

/** "40 minutes ago", "3 hours ago", or the day. */
function ago(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  if (minutes < 60 * 24) return `${plural(Math.round(minutes / 60), 'hour')} ago`;
  return sentWhen(iso);
}

function describeOnTrack(
  kind: ItemKind,
  record: AuthRecord,
  agentCase: AgentCase,
  facts: Facts,
  context: Context,
): Described {
  const { first, payer, portal, coverage } = facts;
  const { setup } = context.state;
  const handled = agentCase.handled?.stage === agentCase.stage ? agentCase.handled : undefined;
  const what = agentCase.round === 'appeal' ? 'appeal' : agentCase.round === 'extension' ? 'extension request' : 'request';
  const sourceIds = facts.source ? [facts.source.id] : [];

  switch (kind) {
    case 'working': {
      if (agentCase.stage === 'submitting') {
        return {
          headline: `Submitting to ${portal}`,
          status: `Submitting to ${portal}`,
          happened: `The agent is filing ${first}'s ${what} in ${portal} now.`,
          next: `When it is in, the agent watches ${watchPhrase(setup, portal)} for ${payer}'s answer and tells you when it comes.`,
          stake: {},
        };
      }
      if (agentCase.stage === 'draft_ready') {
        return {
          headline: 'Every criterion met. Submitting on Autopilot',
          status: 'Submitting on Autopilot',
          happened: `Every ${payer} criterion is documented for ${first}'s request, so on Autopilot the agent is sending it without waiting for a review.`,
          next: `It files the request in ${portal}, then watches for ${payer}'s answer.`,
          stake: {},
        };
      }
      const doing =
        agentCase.round === 'appeal'
          ? 'Writing the appeal'
          : agentCase.round === 'extension'
            ? 'Drafting the extension request'
            : 'Building the request from the chart';
      return {
        headline: doing,
        status: doing,
        happened:
          agentCase.round === 'appeal'
            ? `The agent is writing the appeal for ${first} and attaching the note the reviewer didn't have.`
            : agentCase.round === 'extension'
              ? `The agent is drafting ${first}'s extension request from the plan of care and the latest progress note.`
              : `The agent is reading ${first}'s chart and matching it to ${payer}'s criteria.`,
        next: 'The draft comes back to you before anything is sent.',
        stake: {},
      };
    }

    case 'with_payer': {
      const sent = eventAt(agentCase, SUBMITTED_EVENT);
      const every = context.level === 2 ? setup.agents.response.checkEveryHours : 4;
      const followUp = context.level === 2 ? setup.agents.response.followUpDays : 5;
      const cadence = every === 1 ? 'every hour' : every === 24 ? 'once a day' : `every ${every} hours`;
      const extension = agentCase.round === 'extension' ? agentCase.extension : undefined;
      const reference = agentCase.reference ? `, reference ${agentCase.reference}` : '';
      // An extension with no submission of the agent's own is one the team sent, which the agent picked up.
      const pickedUp = !!extension && !sent;
      const happened = pickedUp
        ? `You asked the agent to follow up on the extension request the team sent for ${first}. It found the request in ${portal}${reference}, asked ${payer} for a decision, and is watching for the answer.`
        : `${first}'s ${what}${extension ? ` for ${plural(extension.visits, 'more visit')}` : ''} went to ${payer} ${sentWhen(sent)}${reference}. There's no decision yet.${handled ? ` ${noteSentence(handled.note)}` : ''}`;
      const care = coverage.uncovered[0]
        ? `${first}'s next visit is ${dayPhrase(coverage.uncovered[0])}. It isn't covered until ${payer} answers.`
        : coverage.lastCovered
          ? `${first}'s booked visits are covered through ${dayPhrase(coverage.lastCovered)}.`
          : `Nothing is booked for ${first} yet, so nothing is at risk while ${payer} decides.`;
      const title = extension
        ? `Extension request with ${payer}`
        : `With ${payer} since ${sentWhen(sent).replace(/^on /, '')}`;
      return {
        headline: handled?.note ?? title,
        status: handled?.note ?? (extension ? `Extension with ${payer}` : `With ${payer}`),
        due: handled && coverage.uncovered[0] ? visitDue(coverage.uncovered[0]) : undefined,
        happened,
        next: `The agent checks ${portal} ${cadence} and reads email, fax, and voicemail as they arrive. It follows up with ${payer} after ${followUp} business days, and tells you the moment there is an answer.`,
        stake: { care, timing: turnaroundLine(facts) },
      };
    }

    case 'with_provider': {
      const who = agentCase.task?.assignedTo ?? facts.provider;
      if (agentCase.stage === 'p2p_requested') {
        return {
          headline: `Peer-to-peer review with ${payer}. ${who} has the call`,
          status: `Peer-to-peer with ${who}`,
          happened: `You asked for a peer-to-peer review of ${payer}'s denial. The agent requested it and sent ${who} a task to pick a time.`,
          next: `After the call, ${payer} sends its decision and the agent reads it and updates the tracker.`,
          stake: { timing: `The call has to happen by ${answerBy(facts)}.` },
          sourceIds,
        };
      }
      const askedByPayer = !!facts.source;
      const respondBy = facts.source?.agentRead?.fields.find((entry) => /\bby$/i.test(entry.label))?.value;
      const thenWhat = agentCase.issue
        ? `As soon as ${who} adds it, the agent submits the request.`
        : `When ${who} adds it, the agent rebuilds the packet and brings it back to you.`;
      return {
        headline: handled?.note ?? `Waiting on ${who}`,
        status: handled?.note ?? `Waiting on ${who}`,
        due: handled && coverage.uncovered[0] ? visitDue(coverage.uncovered[0]) : undefined,
        happened: `${
          askedByPayer
            ? `${payer} asked for more before deciding on ${first}'s request: ${lowerFirst(agentCase.missing ?? 'more documentation')}.`
            : `${first}'s request can't go out yet. One thing isn't documented: “${agentCase.missing ?? 'supporting documentation'}”.`
        } The agent sent ${who} a task.${handled ? ` ${noteSentence(handled.note)}` : ''}`,
        next: thenWhat,
        stake: {
          care: coverage.uncovered[0]
            ? `${first}'s next visit is ${dayPhrase(coverage.uncovered[0])}.`
            : `Nothing is booked for ${first} yet, so this can wait on ${who}.`,
          timing: respondBy ? `${payer} closes the request if it has no answer by ${respondBy}.` : undefined,
        },
        sourceIds,
      };
    }

    case 'with_patient':
      return {
        headline: `Texted ${first}. Waiting for a reply`,
        status: `Texted ${first}`,
        happened: `${payer} approved ${first}'s ${facts.serviceText}, and the text about scheduling has gone out.`,
        next:
          context.proactive && context.level >= 2
            ? `When ${first} replies YES, the agent moves the request to Ready To Schedule and tells you.`
            : `When ${first} replies, you get a prompt to move the request to Ready To Schedule.`,
        stake: {},
        sourceIds,
      };

    case 'done': {
      const scheduled = agentCase.patientNotice === 'scheduled';
      const covered = agentCase.bookedVisit;
      return {
        headline: scheduled ? 'Approved and ready to schedule' : covered ? `Approved. The visit ${covered} is covered` : `Approved by ${payer}`,
        status: scheduled ? 'Ready to schedule' : 'Approved',
        happened: `${payer} approved ${first}'s ${facts.serviceText}. Authorization ${record.authNumber || 'details'} ${
          record.endDate ? `runs through ${formatAuthDate(record.endDate)} and ` : ''
        }is on the tracker.${
          scheduled
            ? ` ${first} replied YES by text, and the request is in Ready To Schedule.`
            : covered
              ? ` ${first} already has a visit ${covered}, so no scheduling text was needed.`
              : ''
        }`,
        next: 'Nothing is left to do on this request.',
        stake: {},
        sourceIds,
      };
    }

    default: {
      const extended = agentCase.extension?.approvedAt ? agentCase.extension : null;
      const used = coverage.tracksVisits ? `${record.visitsCompleted} of ${record.visitsAuthorized} visits used` : 'Approved';
      const through = coverage.end ? `through ${shortAuthDate(formatAuthDateFromDate(coverage.end))}` : '';
      const quiet = `${used}${through ? `, ${through}` : ''}`;
      // The list has room for less than the heading does.
      const short = `${coverage.tracksVisits ? `${record.visitsCompleted} of ${record.visitsAuthorized} used` : 'Approved'}${
        through ? `, ${through}` : ''
      }`;
      // An approval the authorizer asked the provider about waits on that answer.
      const asked = handled && agentCase.sideTask ? agentCase.sideTask.assignedTo : null;
      return {
        headline: handled?.note ?? (extended ? `${plural(extended.visits, 'more visit')} approved. ${quiet}` : quiet),
        status: handled?.note ?? (extended ? `${plural(extended.visits, 'more visit')} approved` : short),
        happened: extended
          ? `${payer} approved ${plural(extended.visits, 'more visit')} for ${first}, through ${extended.endDate}. The agent recorded them on the tracker.`
          : `${first}'s ${payer} approval is active${coverage.tracksVisits ? `: ${record.visitsCompleted} of ${record.visitsAuthorized} visits used` : ''}${
              coverage.end ? `, through ${formatAuthDate(formatAuthDateFromDate(coverage.end))}` : ''
            }.${handled ? ` ${noteSentence(handled.note)}` : ''}`,
        next: asked
          ? `If ${asked} says yes, the agent drafts the extension and brings it to you. Until then it keeps count as visits are completed.`
          : 'The agent keeps count as visits are completed, and flags the approval here before its visits or days run out.',
        stake: {},
        sourceIds,
      };
    }
  }
}

function describe(kind: ItemKind, record: AuthRecord, agentCase: AgentCase, facts: Facts, context: Context): Described {
  switch (kind) {
    case 'review':
      return describeReview(record, agentCase, facts, context);
    case 'stopped':
      return describeStopped(agentCase, facts);
    case 'denied':
      return describeDenied(agentCase, facts);
    case 'confirm':
      return describeConfirm(agentCase, facts, context);
    case 'patient_text':
      return describePatientText(record, agentCase, facts, context);
    case 'patient_replied':
      return {
        headline: `${facts.first} replied: ready to schedule`,
        status: `${facts.first} replied`,
        happened: `${facts.first} replied YES to the scheduling text. Mornings work best.`,
        why: 'On Assist, the tracker changes only when you move it.',
        stake: { care: `${facts.first} is waiting on a call with times.` },
        confidence: { level: 'sure', text: `The reply is in ${facts.first}'s messages, one click away.` },
      };
    case 'expiring':
      return describeExpiring(record, facts);
    case 'extension_pending':
      return describeExtensionPending(record, facts);
    case 'visit_before_decision':
      return describeVisitBeforeDecision(agentCase, facts);
    case 'visit_before_docs':
      return describeVisitBeforeDocs(agentCase, facts);
    default:
      return describeOnTrack(kind, record, agentCase, facts, context);
  }
}

/** One authorization as the Today page sees it. */
export function attentionFor(
  record: AuthRecord,
  agentCase: AgentCase,
  state: AgentState,
  level: AgentLevel,
  proactive: boolean,
): AttentionItem {
  const context: Context = { state, level, proactive };
  const facts = buildFacts(record, agentCase, state);
  const kind = classify(record, agentCase, facts, context);
  const days = daysToConsequence(kind, facts);
  const section = sectionFor(kind, days);
  const described = describe(kind, record, agentCase, facts, context);
  const uncoveredVisits = facts.coverage.uncovered.length;
  // An approval the authorizer asked someone about sits with that person, not with the quiet ones.
  const asked = kind === 'watching' && agentCase.handled?.stage === agentCase.stage && !!agentCase.sideTask;
  return {
    id: record.id,
    record,
    agentCase,
    kind,
    section,
    group: asked ? 'people' : GROUP[kind] ?? 'active',
    rank: (days ?? 60) * 100 + KIND_ORDER[kind],
    since: lastMove(agentCase),
    sourceIds: [],
    ...described,
    uncovered: {
      visits: uncoveredVisits,
      amount: facts.worth.perVisit ? uncoveredVisits * facts.worth.amount : 0,
    },
    extension: kind === 'expiring' || kind === 'extension_pending' ? extensionFor(record, facts) : undefined,
    facts,
  };
}

const GROUP_ORDER: TrackGroup[] = ['working', 'payer', 'people', 'active', 'done'];

/** Every authorization the agents hold, most pressing first. */
export function attentionItems(
  records: AuthRecord[],
  state: AgentState,
  level: AgentLevel,
  proactive: boolean,
): AttentionItem[] {
  return records
    .flatMap((record) => {
      const agentCase = state.cases[record.id];
      return agentCase ? [attentionFor(record, agentCase, state, level, proactive)] : [];
    })
    .sort(compareItems);
}

const SECTION_ORDER: Record<Section, number> = { now: 0, soon: 1, track: 2 };

export function compareItems(a: AttentionItem, b: AttentionItem): number {
  if (a.section !== b.section) return SECTION_ORDER[a.section] - SECTION_ORDER[b.section];
  if (a.section === 'track') {
    return (
      GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.facts.patient.localeCompare(b.facts.patient)
    );
  }
  return a.rank - b.rank || a.since - b.since || a.facts.patient.localeCompare(b.facts.patient);
}

export const TRACK_GROUPS: Array<{ id: TrackGroup; label: string }> = [
  { id: 'working', label: 'Agents working now' },
  { id: 'payer', label: 'With payers' },
  { id: 'people', label: 'With providers and patients' },
  { id: 'active', label: 'Active approvals' },
  { id: 'done', label: 'Wrapped up' },
];

/** Kinds the agents raised by looking ahead, as opposed to a step in a request that is the authorizer's turn. */
const NOTICED: ItemKind[] = ['expiring', 'extension_pending', 'visit_before_decision', 'visit_before_docs'];

/** The agent's own log line for a request, an appeal, or an extension it put together. */
const BUILT = /^(Drafted the (request|extension request|appeal)|Rebuilt the packet)/;

/**
 * What the agents noticed and did, as the opening summary tells it. Each count rests on something
 * that stays true once the authorizer has acted, so the numbers only grow through the day.
 */
export function digest(items: AttentionItem[], state: AgentState): string[] {
  const lines: string[] = [];
  const ids = new Set(items.map((item) => item.id));
  const letters = state.messages.filter(
    (message) => message.direction === 'in' && !!message.recordId && ids.has(message.recordId) && !!message.agentRead && message.agentRead.decision !== 'info',
  );
  // An answer the agent found by checking the portal has no message behind it.
  const polled = items.filter((item) => !!item.agentCase.portalSourceAt);
  const answers = letters.length + polled.length;
  if (answers > 0) {
    const refused = polled.filter((item) => item.agentCase.stage === 'denied').length;
    const read = (decision: string) => letters.filter((message) => message.agentRead?.decision === decision).length;
    const approved = read('approved') + polled.length - refused;
    const denied = read('denied') + refused;
    const pended = read('pended');
    const parts = [
      approved ? `${approved} approved` : '',
      denied ? `${denied} denied` : '',
      pended ? `${pended} asking for more` : '',
    ].filter(Boolean);
    const where = [polled.length > 0 ? 'payer portals' : '', letters.length > 0 ? 'email, fax, and voicemail' : '']
      .filter(Boolean)
      .join(', ');
    lines.push(`Read ${plural(answers, 'payer answer')} from ${where}: ${parts.join(', ')}.`);
  }
  const built = items.filter((item) => item.agentCase.events.some((entry) => !entry.byUser && BUILT.test(entry.text)));
  // A problem the agent raised stays on the request as the fix a person gave for it.
  const caught = built.filter(
    ({ agentCase }) => !!agentCase.issue || !!agentCase.memberId || (agentCase.answers?.length ?? 0) > 0,
  ).length;
  if (built.length > 0) {
    lines.push(
      `Built ${plural(built.length, 'request')} from the chart${
        caught > 0 ? `, and caught a problem with ${caught} before ${caught === 1 ? 'it was' : 'they were'} sent` : ''
      }.`,
    );
  }
  // A flag the authorizer has dealt with leaves its mark: a choice on the request, or an extension under way.
  const ahead = items.filter(
    (item) => NOTICED.includes(item.kind) || !!item.agentCase.handled || !!item.agentCase.extension,
  ).length;
  if (ahead > 0) {
    lines.push(`Flagged ${plural(ahead, 'visit or approval', 'visits and approvals')} at risk before anything went wrong.`);
  }
  const waiting = items.filter((item) => item.kind === 'with_payer' || item.kind === 'visit_before_decision').length;
  const active = items.filter((item) => item.kind === 'watching').length;
  if (waiting > 0 || active > 0) {
    lines.push(
      `Watching ${[
        waiting > 0 ? `${plural(waiting, 'request')} with payers` : '',
        active > 0 ? `${plural(active, 'active approval')}` : '',
      ]
        .filter(Boolean)
        .join(' and ')}.`,
    );
  }
  return lines;
}
