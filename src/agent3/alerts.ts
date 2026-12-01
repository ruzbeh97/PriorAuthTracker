import type { AuthRecord } from '../types';
import { parseAuthDate } from '../utils';
import {
  addBusinessDays,
  businessDaysUntil,
  calendarDaysUntil,
  coverageFor,
  dayPhrase,
  startOfToday,
  turnaroundDays,
} from '../agent4/schedule';
import { INBOXES_STEP, PAYER_RULES_STEP, PORTALS, connectionBroken, minutesAgo } from '../agent/scripts';
import type { AgentCase, AgentSetup, AgentStage, CommMessage } from '../agent/types';
import { needsYou, waitingOnOthers, type AgentId } from './model';

// Agent 6's Activity panel. Most of what it shows comes from the agents' own state: stops that repeat across
// requests, deadlines in payer letters, booked visits, and approval end dates. A single request that already
// sits in a dashboard queue stays out of Activity.
// The prototype has no retried uploads or criteria changes, so a few of those are made up here, hung on the
// seeded requests they would touch. The broken eviCore sign-in and fax inbox are `BROKEN_CONNECTIONS` in the
// agent setup, which Agent settings shows and clears on reconnect. All of it is synthetic.

/** Where a fix button goes. */
export type AlertAction =
  | { kind: 'record'; recordId: string }
  | { kind: 'setup'; step: number; agent?: AgentId }
  | { kind: 'list'; agent: AgentId; stages: AgentStage[] };

export interface Fix {
  label: string;
  action: AlertAction;
}

/** Something that went off script, or that changes how the day goes. */
export interface Alert {
  id: string;
  kind: 'day' | 'surprise';
  agent: AgentId;
  headline: string;
  /** The request or the part of the work it touches: a patient, or "4 Cigna requests". */
  scope: string;
  /** Set when the scope is one request, so its name can open it. */
  recordId?: string;
  at: string;
  fix: Fix;
  /** A second, quieter link, such as the requests behind a pattern. */
  more?: Fix;
  sourceId?: string;
}

const PORTAL_SHORT: Record<string, string> = {
  availity: 'Availity',
  uhc: 'the UnitedHealthcare portal',
  evicore: 'eviCore',
  medicare: 'the Medicare portal',
};

function portalName(id: string): string {
  return PORTAL_SHORT[id] ?? PORTALS.find((portal) => portal.id === id)?.name ?? 'the portal';
}

function capital(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Requests that still have to go in through a portal. */
const NOT_SENT: AgentStage[] = ['assembling', 'needs_info', 'draft_ready', 'submitting', 'blocked'];
const SUBMITTED_EVENT = /^(Appeal submitted|Extension request submitted|Submitted) to /;

/**
 * Stops the demo's history adds to what is on the board, keyed like a stop pattern: Felix Navarro's LEFS
 * question is the third UnitedHealthcare therapy request this month to stop on it.
 */
const STOPS_EARLIER_THIS_MONTH: Record<string, number> = { 'clinical_question:uhc:LEFS score': 2 };

/** The payers on the given requests, each once. */
function payersOf(cases: AgentCase[]): string[] {
  return [...new Set(cases.map((agentCase) => agentCase.snapshot.payerName))];
}

/** Agent 6's payer rules list UnitedHealthcare under both of its names, so a rule under either counts. */
function ruleNames(payer: string): string[] {
  return payer === 'UnitedHealthcare' || payer === 'UHC' ? ['UnitedHealthcare', 'UHC'] : [payer];
}

/** True once every payer has a rule matching the pattern. */
function hasRule(setup: AgentSetup, payers: string[], pattern: RegExp): boolean {
  return payers.every((payer) =>
    ruleNames(payer).some((name) => (setup.payerRules[name] ?? []).some((rule) => pattern.test(rule))),
  );
}

/** "BCBS and Aetna", "Aetna, BCBS, and Humana". */
function andList(names: string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}

/**
 * Submissions a portal stopped for the same reason, as one item with a rule that keeps it from happening again.
 * Each stopped request is already in "Needs your decision", so a single stop is left to that queue.
 */
function stopPatterns(cases: AgentCase[], setup: AgentSetup): Alert[] {
  const groups = new Map<string, AgentCase[]>();
  for (const agentCase of cases) {
    const { issue } = agentCase;
    if (agentCase.stage !== 'blocked' || !issue) continue;
    const key = `${issue.kind}:${agentCase.portalId}${issue.kind === 'clinical_question' ? `:${issue.measure}` : ''}`;
    groups.set(key, [...(groups.get(key) ?? []), agentCase]);
  }
  const alerts: Alert[] = [];
  for (const [key, stopped] of groups) {
    const earlier = STOPS_EARLIER_THIS_MONTH[key] ?? 0;
    const total = stopped.length + earlier;
    if (total < 2) continue;
    const { issue, portalId } = stopped[0];
    const payers = payersOf(stopped);
    const portal = capital(portalName(portalId));
    const when = earlier > 0 ? 'this month' : 'this week';
    const memberId = issue?.kind === 'member_not_found';
    // A rule naming the fix is taken to cover it: "member ID" for a renewed plan, "LEFS" for a LEFS score.
    const covered =
      issue?.kind === 'clinical_question'
        ? new RegExp(issue.measure.split(' ')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
        : /member ID|insurance card/i;
    if (hasRule(setup, payers, covered)) continue;
    const kind = stopped.every((agentCase) => /therapy/i.test(agentCase.snapshot.service)) ? 'therapy requests' : 'requests';
    const shortName = portalId === 'uhc' ? 'UHC' : portal.replace(/^The /, '');
    const latest = stopped.reduce((last, agentCase) => (Date.parse(agentCase.updatedAt) > Date.parse(last) ? agentCase.updatedAt : last), stopped[0].updatedAt);
    alerts.push({
      id: `pattern:${key}`,
      kind: 'surprise',
      agent: 'drafting',
      headline:
        issue?.kind === 'clinical_question'
          ? `${stopped[0].snapshot.payerName} asked for a ${issue.measure} on ${total} ${kind} ${when}. The chart didn't have one`
          : memberId
            ? `${portal} stopped ${total} submissions ${when}: the member ID on file had changed with a new plan`
            : `${portal} stopped ${total} submissions ${when} for the same reason`,
      scope: `${andList(payers)} requests`,
      at: latest,
      fix: { label: `Add ${/^[AEIO]/.test(shortName) ? 'an' : 'a'} ${shortName} rule`, action: { kind: 'setup', step: PAYER_RULES_STEP } },
      more:
        stopped.length === 1
          ? { label: 'See the open request', action: { kind: 'record', recordId: stopped[0].recordId } }
          : { label: `See the ${stopped.length} requests`, action: { kind: 'list', agent: 'drafting', stages: ['blocked'] } },
    });
  }
  return alerts;
}

/** "Clinical notes supporting CPT 75956" reads as "clinical notes supporting CPT 75956" mid-sentence. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

/** Connection problems and the unexpected, connections first, newest first within each. */
export function activityAlerts(cases: AgentCase[], setup: AgentSetup, messages: CommMessage[]): Alert[] {
  const alerts: Alert[] = [];
  const unsent = cases.filter((agentCase) => NOT_SENT.includes(agentCase.stage));

  // Connections. A portal without a saved sign-in, and an inbox that isn't connected, are real setup state.
  for (const portal of PORTALS) {
    if (setup.portals.includes(portal.id)) continue;
    const waiting = unsent.filter((agentCase) => agentCase.portalId === portal.id);
    if (waiting.length === 0) continue;
    alerts.push({
      id: `portal-off:${portal.id}`,
      kind: 'day',
      agent: 'drafting',
      headline: `No sign-in saved for ${portalName(portal.id)}, so ${plural(waiting.length, 'request')} can't be sent`,
      scope: `${portal.covers} requests`,
      at: minutesAgo(5),
      fix: { label: `Sign in to ${portal.name}`, action: { kind: 'setup', step: 1 } },
    });
  }
  if (!setup.emailConnected) {
    alerts.push({
      id: 'inbox-off:email',
      kind: 'day',
      agent: 'response',
      headline: "The clinic email isn't connected, so payer replies there aren't being read",
      scope: 'Clinic email',
      at: minutesAgo(5),
      fix: { label: 'Connect email', action: { kind: 'setup', step: INBOXES_STEP } },
    });
  }

  // Seeded: an eviCore sign-in that stopped working, for the Cigna requests still to be sent.
  if (setup.portals.includes('evicore') && connectionBroken(setup, 'evicore')) {
    const cigna = unsent.filter((agentCase) => agentCase.portalId === 'evicore');
    alerts.push({
      id: 'seed:evicore-sign-in',
      kind: 'day',
      agent: 'drafting',
      headline:
        cigna.length > 0
          ? `Sign-in to eviCore is failing, so ${plural(cigna.length, 'Cigna request')} can't be sent`
          : "Sign-in to eviCore is failing, so Cigna requests can't be sent",
      scope: 'Cigna requests',
      at: minutesAgo(18),
      fix: { label: 'Reconnect eviCore', action: { kind: 'setup', step: 1 } },
    });
  }
  // Seeded: the fax line stopped syncing, so faxed replies wait unread.
  if (setup.agents.response.channels.includes('fax') && connectionBroken(setup, 'fax')) {
    alerts.push({
      id: 'seed:fax-inbox',
      kind: 'day',
      agent: 'response',
      headline: "The fax inbox is disconnected, so payer replies there aren't being read",
      scope: 'Fax inbox',
      at: minutesAgo(41),
      fix: { label: 'Reconnect fax inbox', action: { kind: 'setup', step: INBOXES_STEP } },
    });
  }

  alerts.push(...stopPatterns(cases, setup));

  // The BCBS bulletin in the seeded fax inbox is a real message. Once the clinic adds the rule, it is handled.
  const bulletin = messages.find((message) => message.id === 'msg-fax-bulletin');
  if (bulletin && !(setup.payerRules.BCBS ?? []).some((rule) => /fitting/i.test(rule))) {
    alerts.push({
      id: 'bulletin:bcbs-dme',
      kind: 'surprise',
      agent: 'response',
      headline: 'BCBS changed its rules: knee brace requests now need the fitting note and signed order',
      scope: 'BCBS requests',
      at: bulletin.receivedAt,
      fix: { label: 'Add it to BCBS rules', action: { kind: 'setup', step: PAYER_RULES_STEP } },
      sourceId: bulletin.id,
    });
  }

  // Seeded: Cigna tightening its criteria for the service most of its drafts on the board are for.
  const cignaDrafts = cases.filter((agentCase) => agentCase.snapshot.payerName === 'Cigna' && agentCase.stage === 'draft_ready');
  const services = new Map<string, AgentCase[]>();
  for (const agentCase of cignaDrafts) {
    services.set(agentCase.snapshot.service, [...(services.get(agentCase.snapshot.service) ?? []), agentCase]);
  }
  const touched = [...services.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  if (touched.length > 0 && !(setup.payerRules.Cigna ?? []).some((rule) => /progress note/i.test(rule))) {
    const only = touched.length === 1 ? touched[0] : null;
    alerts.push({
      id: 'seed:cigna-criteria',
      kind: 'surprise',
      agent: 'drafting',
      headline: `Cigna changed its criteria for ${lowerFirst(touched[0].snapshot.service)}: ${
        only ? 'a draft now needs' : `${touched.length} drafts now need`
      } a progress note from the last 30 days`,
      scope: only ? only.snapshot.patientName : `${touched.length} Cigna drafts`,
      recordId: only?.recordId,
      at: minutesAgo(64),
      fix: only
        ? { label: 'Review the draft', action: { kind: 'record', recordId: only.recordId } }
        : { label: `Review ${touched.length} drafts`, action: { kind: 'list', agent: 'drafting', stages: ['draft_ready'] } },
    });
  }

  // Seeded: an upload that timed out on Availity and went through on the third try, on the latest one sent there.
  const lastSent = (agentCase: AgentCase) => agentCase.events.findLast((event) => SUBMITTED_EVENT.test(event.text));
  const retried = cases
    .filter((agentCase) => agentCase.stage === 'awaiting_payer' && agentCase.portalId === 'availity' && lastSent(agentCase))
    .sort((a, b) => Date.parse(lastSent(b)!.at) - Date.parse(lastSent(a)!.at))[0];
  if (retried) {
    const sent = lastSent(retried);
    alerts.push({
      id: `seed:retry:${retried.recordId}`,
      kind: 'surprise',
      agent: 'drafting',
      headline: 'Availity timed out on the upload twice. The third try went through',
      scope: retried.snapshot.patientName,
      recordId: retried.recordId,
      at: sent?.at ?? retried.updatedAt,
      fix: { label: 'Check what was sent', action: { kind: 'record', recordId: retried.recordId } },
    });
  }

  // One request whose only fix is acting on it is already a row in "Needs your decision" or "Waiting on others".
  const queued = new Set([...needsYou(cases), ...waitingOnOthers(cases)].map((agentCase) => agentCase.recordId));
  return alerts
    .filter((alert) => !(alert.fix.action.kind === 'record' && queued.has(alert.fix.action.recordId)))
    .sort((a, b) => (a.kind === b.kind ? Date.parse(b.at) - Date.parse(a.at) : a.kind === 'day' ? -1 : 1));
}

/** Something with a date on it that goes wrong if nobody moves. */
export interface DueItem {
  id: string;
  recordId: string;
  agent: AgentId;
  headline: string;
  patient: string;
  payer: string;
  due: Date;
  fix: Fix;
}

export type Urgency = 'late' | 'day' | 'soon' | 'later';

/** Red inside a day or once late, amber inside three days. */
export function urgencyOf(due: Date): Urgency {
  const days = calendarDaysUntil(due);
  if (days < 0) return 'late';
  if (days <= 1) return 'day';
  if (days <= 3) return 'soon';
  return 'later';
}

/** "Today", "Tomorrow", "In 3 days", or "Dec 9". Past dates read "Yesterday" or say how late. */
export function dueLabel(due: Date): string {
  const days = calendarDaysUntil(due);
  if (days < -1) return `${-days} days late`;
  if (days === -1) return 'Yesterday';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return `In ${days} days`;
  return due.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** "today", "tomorrow", "yesterday", or "Mon, Nov 30", counted from the same today as `dueLabel`. */
function dayWord(date: Date): string {
  return calendarDaysUntil(date) === -1 ? 'yesterday' : dayPhrase(date);
}

function isPast(date: Date): boolean {
  return calendarDaysUntil(date) < 0;
}

/** Deadlines worth a row. Visits without an approval count only inside two business days. */
const DEADLINE_WITHIN_DAYS = 14;
const VISIT_WITHIN_BUSINESS_DAYS = 2;

/** Requests the payer has not approved yet, where a booked visit has nothing behind it. */
const UNAPPROVED: AgentStage[] = ['assembling', 'needs_info', 'draft_ready', 'submitting', 'blocked', 'awaiting_payer', 'denied', 'p2p_requested'];

const VISIT_FIX: Partial<Record<AgentStage, string>> = {
  draft_ready: 'Approve the draft',
  blocked: 'Unblock it',
  denied: 'Decide on the denial',
  p2p_requested: 'Check on the review',
  needs_info: 'Chase the missing info',
};

/** The date in a payer letter that the next move has to beat: an appeal, a peer-to-peer, or a reply. */
function letterDeadline(agentCase: AgentCase, messages: CommMessage[]): { label: string; date: Date } | null {
  const letter = agentCase.sourceId ? messages.find((message) => message.id === agentCase.sourceId) : undefined;
  for (const field of letter?.agentRead?.fields ?? []) {
    if (!/ by$/i.test(field.label)) continue;
    const date = parseAuthDate(field.value);
    if (date) return { label: field.label, date };
  }
  return null;
}

function itemsFor(agentCase: AgentCase, record: AuthRecord, messages: CommMessage[]): DueItem[] {
  const { snapshot, stage, recordId } = agentCase;
  const base = { recordId, patient: snapshot.patientName, payer: snapshot.payerName };
  const open = (label: string): Fix => ({ label, action: { kind: 'record', recordId } });
  const items: DueItem[] = [];
  const coverage = coverageFor(record);

  if (UNAPPROVED.includes(stage)) {
    const visit = coverage.booked[0];
    if (visit && businessDaysUntil(visit) <= VISIT_WITHIN_BUSINESS_DAYS) {
      items.push({
        ...base,
        id: `visit:${recordId}`,
        agent: stage === 'awaiting_payer' || stage === 'denied' || stage === 'p2p_requested' ? 'response' : 'drafting',
        headline: `Visit ${dayWord(visit)} with no approval yet`,
        due: visit,
        fix: open(stage === 'awaiting_payer' ? `Ask ${snapshot.payerName} for a decision` : VISIT_FIX[stage] ?? 'Open request'),
      });
    }
  }

  if (stage === 'extension_due') {
    const uncovered = coverage.uncovered[0];
    const end = coverage.end;
    // The approval running out comes first when it ends before the visit it leaves uncovered.
    const endsFirst = end && (!uncovered || end.getTime() <= uncovered.getTime());
    const due = endsFirst ? end : uncovered ?? coverage.lastCovered;
    if (due) {
      items.push({
        ...base,
        id: `extension:${recordId}`,
        agent: 'drafting',
        headline: endsFirst
          ? `Approval ${isPast(end) ? 'ended' : 'ends'} ${dayWord(end)}${uncovered ? `, before the visit ${dayWord(uncovered)}` : ''}`
          : uncovered
            ? `Visit ${dayWord(uncovered)} isn't covered by the approval`
            : `Last approved visit is ${dayWord(due)}`,
        due,
        fix: open('Request extension'),
      });
    }
  }

  if (stage === 'awaiting_payer' && !agentCase.slowPayer) {
    const sent = agentCase.events.findLast((event) => SUBMITTED_EVENT.test(event.text));
    if (sent) {
      const expected = addBusinessDays(new Date(sent.at), turnaroundDays(snapshot.payerName));
      if (expected.getTime() < startOfToday().getTime()) {
        items.push({
          ...base,
          id: `overdue:${recordId}`,
          agent: 'response',
          headline: `${snapshot.payerName}'s decision is past its usual turnaround`,
          due: expected,
          fix: open(`Call ${snapshot.payerName}`),
        });
      }
    }
  }

  // A peer-to-peer the authorizer chose has to be booked by the date on the provider's task.
  const bookBy = stage === 'p2p_requested' ? parseAuthDate(/by (\d{2}\/\d{2}\/\d{4})/.exec(agentCase.task?.name ?? '')?.[1] ?? '') : null;
  if (bookBy && calendarDaysUntil(bookBy) <= DEADLINE_WITHIN_DAYS) {
    items.push({
      ...base,
      id: `p2p:${recordId}`,
      agent: 'response',
      headline: isPast(bookBy)
        ? `Peer-to-peer was due to be booked ${dayWord(bookBy)}`
        : `Peer-to-peer has to be booked ${calendarDaysUntil(bookBy) === 0 ? 'today' : `by ${dayWord(bookBy)}`}`,
      due: bookBy,
      fix: open(agentCase.task ? 'Nudge the provider' : 'Check on the review'),
    });
  }

  if (stage === 'denied' || stage === 'needs_info') {
    const deadline = letterDeadline(agentCase, messages);
    if (deadline && calendarDaysUntil(deadline.date) <= DEADLINE_WITHIN_DAYS) {
      const what = deadline.label.replace(/ by$/i, '').toLowerCase();
      items.push({
        ...base,
        id: `deadline:${recordId}`,
        agent: stage === 'needs_info' ? 'drafting' : 'response',
        headline:
          stage === 'needs_info'
            ? `${snapshot.payerName} ${isPast(deadline.date) ? 'closed' : 'closes'} the request without a reply ${dayWord(deadline.date)}`
            : `${capital(what)} window ${isPast(deadline.date) ? 'closed' : 'closes'} ${dayWord(deadline.date)}`,
        due: deadline.date,
        fix: open(stage === 'needs_info' ? `Answer ${snapshot.payerName}` : what === 'appeal' ? 'Start the appeal' : 'Decide on the denial'),
      });
    }
  }
  return items;
}

/** What has a date coming up, soonest first, one row per request: the row whose date comes first. */
export function comingUp(cases: AgentCase[], records: AuthRecord[], messages: CommMessage[]): DueItem[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  return cases
    .flatMap((agentCase) => {
      const record = byId.get(agentCase.recordId);
      if (!record) return [];
      const items = itemsFor(agentCase, record, messages).sort((a, b) => a.due.getTime() - b.due.getTime());
      return items.slice(0, 1);
    })
    .sort((a, b) => a.due.getTime() - b.due.getTime() || a.patient.localeCompare(b.patient));
}
