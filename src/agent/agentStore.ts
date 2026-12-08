import { createContext, useContext } from 'react';
import type { AuthRecord } from '../types';
import type { UploadedFile } from '../cart/documents';
import {
  AGENT_NAMES,
  CLINIC,
  DEFAULT_AGENTS,
  PACKET_DOCUMENTS,
  SETTINGS_PAYERS,
  SUBMIT_STEPS,
  WATCH_CHANNELS,
  approvalMessage,
  authDate,
  authNumberFor,
  extensionCriteria,
  extensionMessage,
  extensionPacket,
  extensionText,
  firstName,
  initialCaseFor,
  patientText,
  portalById,
  referenceFor,
  seedAgentData,
  sourceLabel,
} from './scripts';
import type {
  AgentBucket,
  AgentCase,
  AgentEvent,
  AgentLevel,
  AgentRun,
  AgentNote,
  AgentRead,
  AgentSetup,
  CustomDocument,
  CustomPortal,
  Interval,
  PayerTiming,
  TimeUnit,
  AgentState,
  AgentTeam,
  AgentToast,
  Channel,
  CommMessage,
  Criterion,
  ExtensionRequest,
  PortalIssue,
  QuestionIssue,
  RecordPatch,
  RecordUpdate,
  SourceChannel,
} from './types';
import { busyDaySeed, isBusyRecord } from './busyDay';
import { QUICK_STEP_MS, issueStopsAt, runPhases } from './portalRun';

const SETUP_KEY = 'prior-auth:agent-setup';

/** Carries a task the agent created to the app shell, which owns the Tasks list. */
export const AGENT_TASK_EVENT = 'prior-auth:agent-task';

const DEFAULT_SETUP: AgentSetup = {
  emailAddress: CLINIC.email,
  emailConnected: false,
  portals: [],
  portalUrls: {},
  customPortals: [],
  reconnected: [],
  complete: false,
  tutorialSeen: false,
  payerRules: {},
  level: 2,
  agents: DEFAULT_AGENTS,
  showCharacter: true,
};

function parseLevel(value: unknown): AgentLevel {
  return value === 1 || value === 2 || value === 3 ? value : DEFAULT_SETUP.level;
}

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function parseAgents(value: unknown): AgentTeam {
  const raw = (value && typeof value === 'object' ? value : {}) as { response?: Record<string, unknown>; drafting?: Record<string, unknown> };
  const response = raw.response ?? {};
  const drafting = raw.drafting ?? {};
  const base = DEFAULT_AGENTS;
  const channels = Array.isArray(response.channels)
    ? response.channels.filter((entry): entry is SourceChannel => WATCH_CHANNELS.includes(entry as SourceChannel))
    : base.response.channels;
  const customDocuments = parseCustomDocuments(drafting.customDocuments);
  const customNames = customDocuments.map((doc) => doc.name);
  const known = [...PACKET_DOCUMENTS, ...customDocuments.map((doc) => doc.id)];
  const include = Array.isArray(drafting.alwaysInclude)
    ? drafting.alwaysInclude.filter(
        (entry): entry is string => PACKET_DOCUMENTS.includes(entry as string) || customNames.includes(entry as string),
      )
    : base.drafting.alwaysInclude;
  return {
    response: {
      channels,
      checkEveryHours: pick(response.checkEveryHours, [1, 4, 24] as const, base.response.checkEveryHours),
      followUpDays: pick(response.followUpDays, [3, 5, 7] as const, base.response.followUpDays),
      onApproval: pick(response.onApproval, ['record', 'confirm'] as const, base.response.onApproval),
      instructions: typeof response.instructions === 'string' ? response.instructions : '',
      checkEvery: parseInterval(response.checkEvery, base.response.checkEvery),
      followUpAfter: parseInterval(response.followUpAfter, base.response.followUpAfter),
      timingByPayer: parseTimingByPayer(response.timingByPayer),
      notes: parseNotes(response.notes, response.instructions),
    },
    drafting: {
      startWhen: pick(drafting.startWhen, ['order_signed', 'needs_auth'] as const, base.drafting.startWhen),
      alwaysInclude: include,
      onMissing: pick(drafting.onMissing, ['task_provider', 'ask_me'] as const, base.drafting.onMissing),
      instructions: typeof drafting.instructions === 'string' ? drafting.instructions : '',
      packetByPayer: Object.fromEntries(
        SETTINGS_PAYERS.map((payer) => {
          const saved = (drafting.packetByPayer as Record<string, unknown> | undefined)?.[payer];
          const list = Array.isArray(saved)
            ? saved.filter((doc): doc is string => known.includes(doc as string))
            : include.filter((doc) => PACKET_DOCUMENTS.includes(doc));
          return [payer, list];
        }),
      ),
      customDocuments,
      notes: parseNotes(drafting.notes, drafting.instructions),
    },
  };
}

const TIME_UNITS: TimeUnit[] = ['minutes', 'hours', 'days'];

function parseInterval(value: unknown, fallback: Interval): Interval {
  const raw = (value && typeof value === 'object' ? value : {}) as { value?: unknown; unit?: unknown };
  const amount = typeof raw.value === 'number' && Number.isFinite(raw.value) && raw.value > 0 ? raw.value : null;
  return amount === null ? fallback : { value: amount, unit: pick(raw.unit, TIME_UNITS, fallback.unit) };
}

function parseTimingByPayer(value: unknown): Record<string, PayerTiming> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const timing: Record<string, PayerTiming> = {};
  for (const [payer, entry] of Object.entries(value as Record<string, { checkEvery?: unknown; followUpAfter?: unknown }>)) {
    if (!entry || typeof entry !== 'object') continue;
    const kept: PayerTiming = {};
    if (entry.checkEvery) kept.checkEvery = parseInterval(entry.checkEvery, { value: 4, unit: 'hours' });
    if (entry.followUpAfter) kept.followUpAfter = parseInterval(entry.followUpAfter, { value: 5, unit: 'days' });
    if (kept.checkEvery || kept.followUpAfter) timing[payer] = kept;
  }
  return timing;
}

function parseCustomDocuments(value: unknown): CustomDocument[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (doc): doc is CustomDocument =>
      !!doc && typeof doc.id === 'string' && typeof doc.name === 'string' && typeof doc.description === 'string' && doc.name.trim() !== '',
  );
}

/** Saved notes, or the older free-text instructions split into one note per line. */
function parseNotes(value: unknown, instructions: unknown): AgentNote[] {
  if (Array.isArray(value)) {
    return value.filter(
      (note): note is AgentNote => !!note && typeof note.id === 'string' && typeof note.text === 'string' && note.text.trim() !== '',
    );
  }
  if (typeof instructions !== 'string') return [];
  return instructions
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((text, index) => ({ id: `note-${index}`, text }));
}

function parsePayerRules(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const rules: Record<string, string[]> = {};
  for (const [payer, list] of Object.entries(value)) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter((rule): rule is string => typeof rule === 'string' && rule.trim().length > 0);
    if (kept.length > 0) rules[payer] = kept;
  }
  return rules;
}

/** "Availity, email, and fax": where the payer response agent looks, by the clinic's settings on Level 2. */
export function watchPhrase(setup: AgentSetup, portal: string): string {
  const channels = setup.level === 2 ? setup.agents.response.channels : WATCH_CHANNELS;
  const names = WATCH_CHANNELS.filter((channel) => channels.includes(channel)).map((channel) =>
    channel === 'portal' ? portal : channel,
  );
  if (names.length === 0) return 'nothing';
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}

function parsePortalUrls(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

function parseCustomPortals(value: unknown): CustomPortal[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is CustomPortal =>
      !!entry &&
      typeof entry.id === 'string' &&
      typeof entry.name === 'string' &&
      typeof entry.url === 'string' &&
      typeof entry.covers === 'string',
  );
}

function loadSetup(): AgentSetup {
  try {
    const raw = window.localStorage.getItem(SETUP_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_SETUP;
    return {
      emailAddress: typeof parsed.emailAddress === 'string' ? parsed.emailAddress : DEFAULT_SETUP.emailAddress,
      emailConnected: parsed.emailConnected === true,
      portals: Array.isArray(parsed.portals) ? parsed.portals.filter((id: unknown) => typeof id === 'string') : [],
      portalUrls: parsePortalUrls(parsed.portalUrls),
      customPortals: parseCustomPortals(parsed.customPortals),
      reconnected: Array.isArray(parsed.reconnected) ? parsed.reconnected.filter((id: unknown) => typeof id === 'string') : [],
      complete: parsed.complete === true,
      tutorialSeen: parsed.tutorialSeen === true,
      payerRules: parsePayerRules(parsed.payerRules),
      level: parseLevel(parsed.level),
      agents: parseAgents(parsed.agents),
      showCharacter: parsed.showCharacter !== false,
    };
  } catch {
    return DEFAULT_SETUP;
  }
}

/** Only connection flags and preferences are kept. Sign-in details are never stored. */
export function saveSetup(setup: AgentSetup) {
  try {
    window.localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
  } catch {
    // Storage can be unavailable in private browsing; setup still holds for this session.
  }
}

export function initialAgentState(): AgentState {
  return {
    setup: loadSetup(),
    ...seedAgentData(),
    smsPending: {},
    toasts: [],
    comm: { open: false, channel: 'email', messageId: null, threadId: null },
    setupModal: { open: false, step: 0 },
    tutorial: { active: false, step: 0 },
    focus: null,
    openRecordId: null,
    filter: null,
    epoch: 0,
    busyDay: false,
    busyFull: false,
  };
}

export type AgentAction =
  | { type: 'setup/patch'; patch: Partial<AgentSetup> }
  | { type: 'setup/open'; step: number; agent?: keyof AgentTeam }
  | { type: 'setup/step'; step: number }
  | { type: 'setup/close' }
  | { type: 'tutorial/start' }
  | { type: 'tutorial/step'; step: number }
  | { type: 'tutorial/end' }
  | { type: 'demo/busy-day'; on: boolean; full?: boolean }
  | { type: 'cases/ensure'; records: AuthRecord[]; now: string }
  | { type: 'cases/observe'; visits: Record<string, string | null> }
  | {
      type: 'case/approve';
      recordId: string;
      paced: boolean;
      /** A member ID or questionnaire answer settled before the request goes out. */
      memberId?: string;
      answer?: string;
      now: string;
      uid: string;
    }
  | { type: 'case/extend'; recordId: string; request: ExtensionRequest; pending: boolean; said: string; now: string; uid: string }
  | {
      type: 'case/delegate';
      recordId: string;
      said: string;
      did: string[];
      note: string;
      recordNote?: string;
      task?: { name: string; assignedTo: string };
      live: boolean;
      now: string;
      uid: string;
    }
  | { type: 'case/fix-member'; recordId: string; memberId: string; now: string; uid: string }
  | { type: 'case/ask-front-desk'; recordId: string; now: string; uid: string }
  | { type: 'case/answer-question'; recordId: string; answer: string; now: string; uid: string }
  | { type: 'case/not-collected'; recordId: string; now: string; uid: string }
  | { type: 'case/ask-provider'; recordId: string; now: string; uid: string }
  | { type: 'case/mark-submitted'; recordId: string; reference: string; now: string; uid: string }
  | { type: 'case/confirm-update'; recordId: string; now: string; uid: string }
  | { type: 'case/payer-reply'; recordId: string; level: AgentLevel; now: string; uid: string }
  | { type: 'case/send-back'; recordId: string; note: string; now: string; uid: string }
  | { type: 'case/edit-draft'; recordId: string; edits: Record<string, string>; now: string; uid: string }
  | { type: 'case/reorder-packet'; recordId: string; packet: string[]; now: string; uid: string }
  | {
      type: 'read/correct';
      recordId?: string;
      messageId?: string;
      fields: Array<{ label: string; value: string }>;
      now: string;
      uid: string;
    }
  | { type: 'case/chat'; recordId: string; text: string; files: UploadedFile[]; now: string; uid: string }
  | {
      type: 'case/tick';
      recordId: string;
      key: string;
      level: AgentLevel;
      paced: boolean;
      now: string;
      uid: string;
    }
  | { type: 'case/task-done'; recordId: string; now: string; uid: string }
  | { type: 'case/denial-choice'; recordId: string; choice: 'appeal' | 'p2p'; now: string; uid: string }
  | { type: 'case/ready-to-schedule'; recordId: string; now: string; uid: string }
  | { type: 'comm/open'; channel: Channel; messageId?: string | null; threadId?: string | null }
  | { type: 'comm/open-source'; messageId: string }
  | { type: 'comm/close' }
  | { type: 'comm/select'; messageId: string | null }
  | { type: 'comm/thread'; threadId: string | null }
  | { type: 'sms/send'; threadId: string; text: string; now: string; uid: string }
  | { type: 'sms/reply'; threadId: string; key: string; auto?: boolean; now: string; uid: string }
  | { type: 'focus/record'; recordId: string }
  | { type: 'focus/consume' }
  | { type: 'record/open'; recordId: string | null }
  | { type: 'filter/set'; bucket: AgentBucket | null }
  | { type: 'toast/dismiss'; id: string };

/**
 * Autopilot only skips review for a first request where every payer criterion and clinic rule is met.
 * Appeals and drafts with a gap still wait for a person.
 */
export function autoSubmits(agentCase: AgentCase, level: AgentLevel, setup: AgentSetup): boolean {
  return (
    level === 3 &&
    agentCase.stage === 'draft_ready' &&
    agentCase.round === 'initial' &&
    setup.portals.includes(agentCase.portalId) &&
    criteriaWithRules(agentCase, setup.payerRules).every((row) => row.met)
  );
}

/**
 * Whether Autopilot really sends this draft unreviewed. Where the agents check ahead, a draft with a
 * coverage or questionnaire problem they already found waits for a person, since submitting it would only bounce.
 */
export function sendsUnreviewed(agentCase: AgentCase, level: AgentLevel, setup: AgentSetup, proactive: boolean): boolean {
  return autoSubmits(agentCase, level, setup) && !(proactive && !!agentCase.issue);
}

/** Identifies the wait a case is in, so a timer that fires late cannot advance the wrong step. */
export function caseTimerKey(agentCase: AgentCase, autopilot = false): string | null {
  switch (agentCase.stage) {
    case 'draft_ready':
      return autopilot ? `${agentCase.recordId}:auto:${agentCase.updatedAt}` : null;
    case 'assembling':
      return `${agentCase.recordId}:assembling:${agentCase.updatedAt}`;
    case 'submitting':
      return `${agentCase.recordId}:submitting:${agentCase.submitStep}`;
    case 'awaiting_payer':
      return agentCase.live ? `${agentCase.recordId}:awaiting:${agentCase.updatedAt}` : null;
    default:
      return null;
  }
}

export function caseTimerDelay(agentCase: AgentCase): number {
  if (agentCase.stage === 'assembling') return 2400;
  if (agentCase.stage === 'draft_ready') return 1800;
  if (agentCase.stage === 'submitting') {
    const run = agentCase.run;
    if (!run?.paced) return QUICK_STEP_MS;
    if (run.issue && agentCase.submitStep === run.issue.step) return issueStopsAt(run.issue);
    return runPhases(run)[agentCase.submitStep] ?? QUICK_STEP_MS;
  }
  return 7000;
}

/** Opens a portal session for a submission. The session is what the recording replays. */
function startRun(current: AgentCase, uid: string, now: string, paced: boolean): AgentRun {
  return {
    id: `run-${uid}`,
    attempt: (current.recordings?.length ?? 0) + 1,
    startedAt: now,
    paced,
    memberId: current.memberId ?? (current.issue?.kind === 'member_not_found' ? current.issue.triedId : undefined),
    packet: [...current.packet],
    reference: referenceFor(current.recordId, current.snapshot.payerName, `${current.round}-${uid}`),
    issue: current.issue,
    answers: current.answers,
  };
}

function endRun(current: AgentCase, now: string, result: AgentRun['result']): AgentRun[] {
  const recordings = current.recordings ?? [];
  return current.run ? [...recordings, { ...current.run, endedAt: now, result }] : recordings;
}

function stopSubmitting(state: AgentState, current: AgentCase, issue: PortalIssue, now: string, uid: string): AgentState {
  const portal = portalById(current.portalId).name;
  const { patientName, payerName } = current.snapshot;
  if (issue.kind === 'clinical_question') {
    const total = issue.answered.length + 1;
    const paused: AgentCase = {
      ...current,
      stage: 'blocked',
      run: undefined,
      recordings: endRun(current, now, 'stopped'),
      updatedAt: now,
      events: [
        ...current.events,
        event(uid, 'answered', now, `Answered ${issue.answered.length} of ${total} ${payerName} clinical questions from the chart`),
        event(uid, 'no-answer', now, `${payerName} requires a ${issue.measure}. None in the chart, so I didn't answer it`),
        event(uid, 'stopped', now, `Saved the request as a draft in ${portal}. Nothing was submitted`),
      ],
    };
    const noted = pushUpdate(withCase(state, paused), {
      id: `agent-${uid}-stopped`,
      by: 'drafting',
      recordId: current.recordId,
      patch: {},
      note: `Submission to ${portal} paused: ${payerName} requires a ${issue.measure} at the initial evaluation and the chart has none. Saved as a draft in ${portal}. Nothing was submitted. Waiting for the score.`,
      at: now,
    });
    return pushToast(noted, {
      id: `toast-${uid}`,
      title: `${patientName}'s request needs an answer`,
      detail: `${payerName} asks for a ${issue.measure} the chart doesn't have. Nothing was submitted.`,
      recordId: current.recordId,
    });
  }
  const next: AgentCase = {
    ...current,
    stage: 'blocked',
    run: undefined,
    recordings: endRun(current, now, 'stopped'),
    updatedAt: now,
    events: [
      ...current.events,
      event(uid, 'no-member', now, `${portal} found no active coverage for member ID ${issue.triedId}`),
      event(uid, 'by-name', now, `Searched by name and date of birth. Found member ID ${issue.foundId}`),
      event(uid, 'stopped', now, 'Stopped before submitting. Nothing was sent'),
    ],
  };
  const withNote = pushUpdate(withCase(state, next), {
    id: `agent-${uid}-stopped`,
      by: 'drafting',
    recordId: current.recordId,
    patch: {},
    note: `Submission to ${portal} stopped: no active coverage for member ID ${issue.triedId}. A name and date of birth search found ${issue.foundId} (${issue.foundPlan}, from ${issue.coverageStart}). Nothing was submitted. Waiting for someone to confirm the member ID.`,
    at: now,
  });
  return pushToast(withNote, {
    id: `toast-${uid}`,
    title: `Couldn't submit ${patientName}'s request`,
    detail: `${portal} can't find the member ID on file. Nothing was submitted.`,
    recordId: current.recordId,
  });
}

/** Saves a corrected member ID to the case and the record, and starts the submission again. */
function resubmitWithMember(
  state: AgentState,
  current: AgentCase,
  memberId: string,
  now: string,
  uid: string,
  confirmed: AgentEvent,
): AgentState {
  const issue = current.issue?.kind === 'member_not_found' ? current.issue : undefined;
  const id = memberId.trim().toUpperCase();
  const portal = portalById(current.portalId).name;
  // The portal only knows the ID it found. Anything else fails the same search again.
  const stillWrong = issue && id !== issue.foundId ? { ...issue, triedId: id } : undefined;
  const updated: AgentCase = { ...current, memberId: id, issue: stillWrong };
  // When the problem was caught before the first attempt, this is the first submission, not a retry.
  const again = (current.recordings?.length ?? 0) > 0;
  const next: AgentCase = {
    ...updated,
    stage: 'submitting',
    submitStep: 0,
    run: startRun(updated, uid, now, current.recordings?.at(-1)?.paced ?? false),
    updatedAt: now,
    events: [
      ...current.events,
      confirmed,
      event(uid, 'retry', now, again ? 'Started the submission again' : `Started the submission in ${portal}`),
    ],
  };
  return pushUpdate(withCase(state, next), {
    id: `agent-${uid}-member`,
      by: 'drafting',
    recordId: current.recordId,
    patch: { memberId: id },
    note: `Member ID changed from ${issue?.triedId ?? 'the ID on file'} to ${id}. ${again ? 'Resubmitting' : 'Submitting'} to ${portal}.`,
    at: now,
  });
}

/** Fills the questionnaire answer the chart couldn't, and reopens the saved portal draft to finish. */
function resubmitWithAnswer(
  state: AgentState,
  current: AgentCase,
  issue: QuestionIssue,
  answer: string,
  source: string,
  now: string,
  uid: string,
  told: AgentEvent[],
): AgentState {
  const portal = portalById(current.portalId).name;
  const updated: AgentCase = {
    ...current,
    issue: undefined,
    answers: [...issue.answered, { question: issue.question, answer, source }],
  };
  // A draft only exists in the portal when an earlier attempt stopped at the question.
  const again = (current.recordings?.length ?? 0) > 0;
  const next: AgentCase = {
    ...updated,
    stage: 'submitting',
    submitStep: 0,
    run: startRun(updated, uid, now, current.recordings?.at(-1)?.paced ?? false),
    updatedAt: now,
    events: [
      ...current.events,
      ...told,
      event(
        uid,
        'retry',
        now,
        again ? `Reopened the saved draft in ${portal} to finish it` : `Started the submission in ${portal}`,
      ),
    ],
  };
  return pushUpdate(withCase(state, next), {
    id: `agent-${uid}-answer`,
      by: 'drafting',
    recordId: current.recordId,
    patch: {},
    note: `${issue.measure} answered: ${answer} (${source}). ${again ? 'Finishing the saved draft in' : 'Submitting to'} ${portal}.`,
    at: now,
  });
}

/** A score typed in the chat, like "QuickDASH was 61". */
function scoreFromChat(text: string): string | null {
  if (QUESTION.test(text)) return null;
  const match = text.match(/\b(\d{1,3}(?:\.\d+)?)\b/);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 0 && value <= 100 ? match[1] : null;
}

function event(uid: string, suffix: string, at: string, text: string, extra?: Partial<AgentEvent>): AgentEvent {
  return { id: `ev-${uid}-${suffix}`, at, text, ...extra };
}

function withCase(state: AgentState, next: AgentCase): AgentState {
  return { ...state, cases: { ...state.cases, [next.recordId]: next } };
}

function pushUpdate(state: AgentState, update: RecordUpdate): AgentState {
  return { ...state, recordLog: [...state.recordLog, update] };
}

function attachmentPhrase(names: string[]): string {
  return names.length === 1 ? names[0] : `${names.length} files`;
}

function pushToast(state: AgentState, toast: AgentToast): AgentState {
  return { ...state, toasts: [...state.toasts, toast].slice(-3) };
}

function markRead(messages: CommMessage[], predicate: (message: CommMessage) => boolean): CommMessage[] {
  let changed = false;
  const next = messages.map((message) => {
    if (!message.unread || !predicate(message)) return message;
    changed = true;
    return { ...message, unread: false };
  });
  return changed ? next : messages;
}

/** "Add the MRI images" becomes the packet label "MRI images". */
function packetItemFromNote(note: string): string {
  let text = note.trim().replace(/[.?!]+$/g, '').trim();
  text = text.replace(/^(please\s+)?(can you\s+|could you\s+)?/i, '');
  text = text.replace(/^(add|include|attach|put)\s+/i, '');
  text = text.replace(/^(the|a|an)\s+/i, '');
  text = text.replace(/\s+(to|in|into|on)\s+the\s+(packet|request|draft|chart)$/i, '');
  text = text.trim();
  if (!text) text = note.trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function listPhrase(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

const CHANGE_REQUEST = /^(please\s+)?(can you\s+|could you\s+)?(add|include|attach|put)\b/i;
const QUESTION = /\?\s*$|^(what|why|how|when|where|who|which|is|are|was|does|do|did|will|would|should|has|have)\b/i;

/** What the agent says back to a chat message it can't act on, based on where the request stands. */
function chatReply(state: AgentState, current: AgentCase, savedFiles: string[]): string {
  const portal = portalById(current.portalId).name;
  const saved = savedFiles.length
    ? `I saved ${listPhrase(savedFiles)} to ${firstName(current.snapshot.patientName)}'s chart. `
    : '';
  switch (current.stage) {
    case 'draft_ready': {
      const criteria = criteriaWithRules(current, state.setup.payerRules);
      const met = criteria.filter((row) => row.met).length;
      return `${saved}This draft meets ${met} of ${criteria.length} criteria and goes to ${portal}. Approve it to submit, or tell me what to change, like "add the MRI report".`;
    }
    case 'assembling':
      return `${saved}I'm updating the packet now. You'll be able to review it in a moment.`;
    case 'needs_info':
      return `${saved}I'm waiting on ${current.task?.assignedTo ?? 'the provider'} for ${current.missing ?? 'documentation'}. I'll rebuild the packet as soon as it's in.`;
    case 'submitting':
      return `${saved}I'm submitting to ${portal} right now. The packet can't change mid-submission.`;
    case 'awaiting_payer':
      return `${saved}It's with ${current.snapshot.payerName}${current.reference ? ` under reference ${current.reference}` : ''}. I'm watching ${watchPhrase(state.setup, portal)} for the answer.`;
    case 'blocked':
      if (current.issue?.kind === 'clinical_question') {
        return `${saved}${current.snapshot.payerName} requires a ${current.issue.measure} and the chart doesn't have one. I won't estimate it, because the answer is an attestation the payer can audit. Tell me the score, like "QuickDASH was 61", and I'll finish the saved draft.`;
      }
      return `${saved}I stopped before submitting because ${portal} can't find the member ID on file. Confirm the member ID and I'll resubmit.`;
    case 'denied':
      return `${saved}${current.snapshot.payerName} didn't approve it: ${current.denialReason ?? 'no reason given'}. I can draft an appeal or request a peer-to-peer review.`;
    case 'confirm_update':
      return `${saved}${current.snapshot.payerName} approved it. Check the details I read and confirm them to update the tracker.`;
    case 'approved':
      return `${saved}It's approved and recorded on the tracker.`;
    default:
      return `${saved}Nothing needs you right now. I'm watching utilization and the end date.`;
  }
}

function finishAssembling(state: AgentState, current: AgentCase, now: string, uid: string): AgentState {
  // Every request stops here. Below Autopilot it waits for the authorizer; on Autopilot a timer submits it.
  const requested = current.revisionNote ? packetItemFromNote(current.revisionNote) : null;
  const alreadyThere = requested
    ? current.packet.find((item) => item.toLowerCase() === requested.toLowerCase())
    : undefined;
  const added = requested && !alreadyThere ? requested : undefined;
  const withNote = added ? [...current.packet, added] : current.packet;
  const files = (current.pendingFiles ?? []).filter((name) => !withNote.includes(name));
  const packet = [...withNote, ...files];
  const newItems = [...(added ? [added] : []), ...files];
  const drafted =
    newItems.length > 0
      ? `Added ${listPhrase(newItems)} to the packet`
      : alreadyThere
        ? `${alreadyThere} is already in the packet`
        : current.nextEvent ?? 'Drafted the request and packet';
  return withCase(state, {
    ...current,
    stage: 'draft_ready',
    packet,
    revisionNote: undefined,
    pendingFiles: undefined,
    packetAdded: newItems[0] ?? alreadyThere,
    nextEvent: undefined,
    updatedAt: now,
    events: [...current.events, event(uid, 'drafted', now, drafted)],
  });
}

function finishSubmitting(state: AgentState, current: AgentCase, now: string, uid: string): AgentState {
  const portal = portalById(current.portalId).name;
  const reference =
    current.run?.reference ?? referenceFor(current.recordId, current.snapshot.payerName, `${current.round}-${uid}`);
  const extension = current.round === 'extension';
  const label = current.round === 'appeal' ? 'Appeal submitted' : extension ? 'Extension request submitted' : 'Submitted';
  const next: AgentCase = {
    ...current,
    stage: 'awaiting_payer',
    submitStep: SUBMIT_STEPS,
    reference,
    run: undefined,
    recordings: endRun(current, now, 'submitted'),
    live: !current.slowPayer,
    updatedAt: now,
    events: [...current.events, event(uid, 'submitted', now, `${label} to ${portal}. Reference ${reference}`)],
  };
  return pushUpdate(withCase(state, next), {
    id: `agent-${uid}-submitted`,
      by: 'drafting',
    recordId: current.recordId,
    // An extension is asked for while the approval is still in use, so the record stays Authorized.
    patch: extension ? {} : { state: 'Auth Requested' },
    note: `${label} to ${portal}. Reference ${reference}.`,
    at: now,
  });
}

/**
 * Records an approved extension: more visits, a later end date, and back to watching utilization.
 * A patient who asked whether more visits were approved gets an answer drafted, or sent on Autopilot.
 */
function settleExtension(
  state: AgentState,
  read: AgentCase,
  update: NonNullable<AgentCase['proposed']>,
  now: string,
  uid: string,
  level: AgentLevel,
): AgentState {
  const request = read.extension;
  if (!request) return state;
  const { patientName, payerName } = read.snapshot;
  const first = firstName(patientName);
  const thread = state.messages
    .filter((message) => message.channel === 'sms' && message.threadId === patientName)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const asked = thread.at(-1)?.direction === 'in';
  const text = extensionText(read);
  const events = [
    ...read.events,
    event(uid, 'recorded', now, `Recorded ${request.visits} more visits and the new end date`),
    ...(asked
      ? [
          event(
            uid,
            'text',
            now,
            level === 3
              ? `Texted ${first} that more visits are approved`
              : `Drafted a reply to ${first}'s question about more visits`,
          ),
        ]
      : []),
  ];
  let result = withCase(state, {
    ...read,
    stage: 'monitoring',
    round: 'initial',
    proposed: undefined,
    handled: undefined,
    extension: { ...request, approvedAt: now },
    updatedAt: now,
    events,
  });
  if (asked && level === 3) {
    const message: CommMessage = {
      id: `msg-${uid}-sms`,
      channel: 'sms',
      direction: 'out',
      from: CLINIC.name,
      preview: text,
      body: [text],
      receivedAt: now,
      unread: false,
      recordId: read.recordId,
      patientName,
      threadId: patientName,
      author: AGENT_NAMES.response,
    };
    result = { ...result, messages: [...result.messages, message] };
  } else if (asked) {
    result = { ...result, smsDrafts: { ...result.smsDrafts, [patientName]: { text, recordId: read.recordId } } };
  }
  result = pushUpdate(result, { id: `agent-${uid}-extended`, recordId: read.recordId, ...update, at: now });
  return pushToast(result, {
    id: `toast-${uid}`,
    title: `${payerName} approved ${request.visits} more visits for ${patientName}`,
    detail: `The tracker now shows ${request.visitsAuthorized + request.visits} visits, through ${request.endDate}.`,
    recordId: read.recordId,
    sourceId: read.sourceId,
  });
}

/** The tracker update an approved extension turns into. */
function extensionUpdate(current: AgentCase, request: ExtensionRequest, source: string): NonNullable<AgentCase['proposed']> {
  return {
    patch: { visitsAuthorized: request.visitsAuthorized + request.visits, endDate: request.endDate, status: 'Active' },
    note: `${current.snapshot.payerName} approved ${request.visits} more visits, through ${request.endDate}. Recorded from ${source}.`,
  };
}

/** Drafts the scheduling text, or sends it straight away on Autopilot. */
function noticePatient(state: AgentState, next: AgentCase, now: string, uid: string, send: boolean): AgentState {
  const { patientName } = next.snapshot;
  const text = patientText(next);
  if (!send) {
    return withCase(
      { ...state, smsDrafts: { ...state.smsDrafts, [patientName]: { text, recordId: next.recordId } } },
      {
        ...next,
        patientNotice: 'drafted',
        events: [...next.events, event(uid, 'text', now, `Drafted a text to ${firstName(patientName)} about scheduling`)],
      },
    );
  }
  const message: CommMessage = {
    id: `msg-${uid}-sms`,
    channel: 'sms',
    direction: 'out',
    from: CLINIC.name,
    preview: text,
    body: [text],
    receivedAt: now,
    unread: false,
    recordId: next.recordId,
    patientName,
    threadId: patientName,
    author: AGENT_NAMES.response,
  };
  return withCase(
    {
      ...state,
      messages: [...state.messages, message],
      smsPending: { ...state.smsPending, [patientName]: now },
    },
    {
      ...next,
      patientNotice: 'sent',
      events: [...next.events, event(uid, 'text', now, `Texted ${firstName(patientName)} about scheduling`)],
    },
  );
}

/**
 * What the patient hears after an approval. The scheduling text asks whether they are ready to book,
 * so a patient who already has a visit on the schedule is not sent one.
 */
function tellPatient(state: AgentState, next: AgentCase, now: string, uid: string, send: boolean): AgentState {
  if (!next.bookedVisit) return noticePatient(state, next, now, uid, send);
  return withCase(state, {
    ...next,
    events: [...next.events, event(uid, 'covered', now, `The visit ${next.bookedVisit} is covered. No scheduling text needed`)],
  });
}

function receiveReply(state: AgentState, current: AgentCase, now: string, uid: string, level: AgentLevel): AgentState {
  const { snapshot, outcome } = current;
  const portal = portalById(current.portalId).name;

  if (outcome.kind !== 'approved') {
    const reason = outcome.kind === 'denied' ? outcome.reason : outcome.ask;
    return withCase(state, {
      ...current,
      stage: 'denied',
      live: false,
      denialReason: reason,
      portalSourceAt: now,
      updatedAt: now,
      events: [...current.events, event(uid, 'reply', now, `Checked ${portal}: not approved`)],
    });
  }

  if (current.round === 'extension' && current.extension) {
    const request = current.extension;
    const letter = extensionMessage(current, request, `msg-${uid}`, now);
    const letterKind = outcome.via === 'email' ? 'an email' : 'a fax';
    const answer = `${request.visits} more visits approved`;
    const readExtension = letter
      ? event(uid, 'reply', now, `Read ${letterKind} from ${snapshot.payerName}: ${answer}`, { sourceId: letter.id })
      : event(uid, 'reply', now, `Checked ${portal}: ${answer}`);
    const proposed = extensionUpdate(current, request, letter ? letterKind : portal);
    const readCase: AgentCase = {
      ...current,
      live: false,
      sourceId: letter?.id,
      portalSourceAt: letter ? undefined : now,
      updatedAt: now,
    };
    const withLetter: AgentState = letter ? { ...state, messages: [letter, ...state.messages] } : state;
    if (level === 1 || (level === 2 && state.setup.agents.response.onApproval === 'confirm')) {
      return pushToast(
        withCase(withLetter, {
          ...readCase,
          stage: 'confirm_update',
          proposed,
          events: [
            ...current.events,
            readExtension,
            event(uid, 'proposed', now, 'Drafted the tracker update for you to confirm'),
          ],
        }),
        {
          id: `toast-${uid}`,
          title: `${snapshot.payerName} approved ${request.visits} more visits for ${snapshot.patientName}`,
          detail: `Read from ${letter ? sourceLabel(outcome.via) : portal}. Confirm the details to record them.`,
          recordId: current.recordId,
          sourceId: letter?.id,
        },
      );
    }
    return settleExtension(withLetter, { ...readCase, events: [...current.events, readExtension] }, proposed, now, uid, level);
  }

  const details = {
    authNumber: authNumberFor(current.recordId, snapshot.payerName, current.round),
    start: authDate(0),
    end: authDate(90),
    reference: current.reference ?? '',
  };
  const message = approvalMessage(current, details, `msg-${uid}`, now);
  const source = message ? sourceLabel(outcome.via) : portal;
  const article = outcome.via === 'email' ? 'an email' : 'a fax';
  const readEvent = message
    ? event(uid, 'reply', now, `Read ${article} from ${snapshot.payerName}: approved`, { sourceId: message.id })
    : event(uid, 'reply', now, `Checked ${portal}: approved`);

  const update: NonNullable<AgentCase['proposed']> = {
    patch: {
      authNumber: details.authNumber,
      startDate: details.start,
      endDate: details.end,
      state: 'Authorized',
      status: 'Active',
      confidence: 'Confirmed',
    },
    note: `Approved by ${snapshot.payerName}. Authorization ${details.authNumber} recorded from ${message ? `a ${source}` : source}.`,
  };
  const read: AgentCase = {
    ...current,
    live: false,
    sourceId: message?.id,
    portalSourceAt: message ? undefined : now,
    updatedAt: now,
  };

  let result: AgentState = message ? { ...state, messages: [message, ...state.messages] } : state;

  // On Assist, nothing reaches the record until a person checks what the agent read. On Level 2 the
  // payer response agent can be set to ask the same way.
  if (level === 1 || (level === 2 && state.setup.agents.response.onApproval === 'confirm')) {
    result = withCase(result, {
      ...read,
      stage: 'confirm_update',
      proposed: update,
      events: [...current.events, readEvent, event(uid, 'proposed', now, 'Drafted the tracker update for you to confirm')],
    });
    return pushToast(result, {
      id: `toast-${uid}`,
      title: `${snapshot.payerName} approved ${snapshot.patientName}`,
      detail: `Read from ${message ? source : portal}. Confirm the details to record them.`,
      recordId: current.recordId,
      sourceId: message?.id,
    });
  }

  const next: AgentCase = {
    ...read,
    stage: 'approved',
    events: [...current.events, readEvent, event(uid, 'recorded', now, 'Recorded the authorization number, dates, and state')],
  };
  result = tellPatient(result, next, now, uid, level === 3);
  result = pushUpdate(result, { id: `agent-${uid}-approved`, recordId: current.recordId, ...update, at: now });
  return pushToast(result, {
    id: `toast-${uid}`,
    title: `${snapshot.payerName} approved ${snapshot.patientName}`,
    detail: message
      ? `Read from ${source}. The record is updated${
          message.attachments?.length ? ` and ${attachmentPhrase(message.attachments)} filed to the chart` : ''
        }.`
      : `Read from ${portal}. The record is updated.`,
    recordId: current.recordId,
    sourceId: message?.id,
  });
}

/** The tracker fields a corrected reading changes: the authorization number, its dates, and the visits approved. */
function patchFromReading(fields: Array<{ label: string; value: string }>): RecordPatch {
  const patch: RecordPatch = {};
  for (const { label, value } of fields) {
    const clean = value.trim();
    if (/^authorization number$/i.test(label)) patch.authNumber = clean;
    else if (/^valid$/i.test(label)) {
      const [start, end] = clean.split(/\s+(?:to|through)\s+/i);
      if (start) patch.startDate = start.trim();
      if (end) patch.endDate = end.trim();
    } else if (/^valid through$/i.test(label)) patch.endDate = clean;
    else if (/^visits approved in total$/i.test(label) && Number(clean) > 0) patch.visitsAuthorized = Number(clean);
  }
  return patch;
}

/**
 * Agent 6.1: a person corrects what the agent read from a payer's answer. The message keeps the corrected
 * reading, and the request that was built on it follows: an update still waiting to be confirmed is changed,
 * and one already on the tracker is recorded again.
 */
function correctReading(
  state: AgentState,
  fields: Array<{ label: string; value: string }>,
  now: string,
  uid: string,
  messageId?: string,
  recordId?: string,
): AgentState {
  const current = recordId ? state.cases[recordId] : undefined;
  const message = state.messages.find((entry) => entry.id === (messageId ?? current?.sourceId));
  const before = message?.agentRead?.fields ?? [];
  const changed = fields.filter((field) => field.value.trim() && before.find((entry) => entry.label === field.label)?.value !== field.value.trim());
  if (changed.length === 0) return state;

  let next = state;
  if (message?.agentRead) {
    const read: AgentRead = {
      ...message.agentRead,
      fields: before.map((entry) => {
        const fixed = changed.find((field) => field.label === entry.label);
        return fixed ? { ...entry, value: fixed.value.trim() } : entry;
      }),
      corrected: [...new Set([...(message.agentRead.corrected ?? []), ...changed.map((field) => field.label)])],
    };
    next = { ...next, messages: next.messages.map((entry) => (entry.id === message.id ? { ...entry, agentRead: read } : entry)) };
  }

  // The request the message was matched to, when the request is still standing on that message.
  const held = current ?? (message?.recordId ? state.cases[message.recordId] : undefined);
  if (!held || (message && held.sourceId !== message.id)) return next;

  const patch = patchFromReading(changed);
  const reason = changed.find((field) => /^reason$/i.test(field.label))?.value.trim();
  const said = event(
    uid,
    'corrected',
    now,
    `You corrected what the agent read: ${changed.map((field) => `${field.label.toLowerCase()} is ${field.value.trim()}`).join(', ')}`,
    { byUser: true, sourceId: message?.id },
  );
  const proposed =
    held.proposed && Object.keys(patch).length > 0
      ? {
          patch: { ...held.proposed.patch, ...patch },
          note:
            patch.authNumber && held.proposed.patch.authNumber
              ? held.proposed.note.split(held.proposed.patch.authNumber).join(patch.authNumber)
              : held.proposed.note,
        }
      : held.proposed;
  next = withCase(next, {
    ...held,
    denialReason: reason && held.stage === 'denied' ? reason : held.denialReason,
    proposed,
    events: [...held.events, said],
  });
  // Already on the tracker: the record is corrected too, with a note that says a person did it.
  if ((held.stage === 'approved' || held.stage === 'monitoring') && Object.keys(patch).length > 0) {
    next = pushUpdate(next, {
      id: `agent-${uid}-corrected`,
      recordId: held.recordId,
      patch,
      note: `Corrected by the authorizer after checking the payer's ${message ? sourceLabel(message.channel) : 'portal status'}.`,
      at: now,
    });
  }
  return next;
}

export function agentReducer(state: AgentState, action: AgentAction): AgentState {
  switch (action.type) {
    case 'setup/patch':
      return { ...state, setup: { ...state.setup, ...action.patch } };

    case 'setup/open':
      return { ...state, setupModal: { open: true, step: action.step, agent: action.agent } };

    case 'setup/step':
      return { ...state, setupModal: { open: state.setupModal.open, step: action.step } };

    case 'setup/close':
      return { ...state, setupModal: { ...state.setupModal, open: false } };

    case 'tutorial/start': {
      // Replaying needs the scripted requests back at their starting points.
      const seeded = seedAgentData();
      return {
        ...state,
        ...seeded,
        smsPending: {},
        toasts: [],
        comm: { ...state.comm, open: false, messageId: null, threadId: null },
        setupModal: { open: false, step: 0 },
        tutorial: { active: true, step: 0 },
        focus: null,
        filter: null,
        epoch: state.epoch + 1,
        // The tour follows one request through the standard day, so a busy day ends with the reseed.
        busyDay: false,
        busyFull: false,
      };
    }

    case 'demo/busy-day': {
      const full = action.on && !!action.full;
      if (action.on === state.busyDay && full === state.busyFull) return state;
      // A fuller day only adds to a busy day already on. Going back to the plain one starts from off.
      if (action.on && !(state.busyFull && !full)) {
        const seed = busyDaySeed(full);
        const fresh = seed.cases.filter((entry) => !state.cases[entry.recordId]);
        return {
          ...state,
          busyDay: true,
          busyFull: full,
          cases: { ...state.cases, ...Object.fromEntries(fresh.map((entry) => [entry.recordId, entry])) },
          messages: [...seed.messages.filter((message) => !state.messages.some((entry) => entry.id === message.id)), ...state.messages],
          smsDrafts: { ...seed.smsDrafts, ...state.smsDrafts },
        };
      }
      // Turning it off takes back everything the busy day added, whatever has happened to it since.
      const patients = new Set(
        Object.values(state.cases)
          .filter((entry) => isBusyRecord(entry.recordId))
          .map((entry) => entry.snapshot.patientName),
      );
      const keep = <T,>(record: Record<string, T>, drop: (key: string, value: T) => boolean): Record<string, T> =>
        Object.fromEntries(Object.entries(record).filter(([key, value]) => !drop(key, value)));
      const messages = state.messages.filter((message) => !isBusyRecord(message.recordId) && !(message.threadId && patients.has(message.threadId)));
      return {
        ...state,
        busyDay: false,
        busyFull: false,
        cases: keep(state.cases, (recordId) => isBusyRecord(recordId)),
        messages,
        smsDrafts: keep(state.smsDrafts, (_patient, draft) => isBusyRecord(draft.recordId)),
        smsPending: keep(state.smsPending, (patient) => patients.has(patient)),
        recordLog: state.recordLog.filter((update) => !isBusyRecord(update.recordId)),
        toasts: state.toasts.filter((toast) => !isBusyRecord(toast.recordId)),
        comm:
          (state.comm.messageId && !messages.some((message) => message.id === state.comm.messageId)) ||
          (state.comm.threadId && patients.has(state.comm.threadId))
            ? { ...state.comm, messageId: null, threadId: null }
            : state.comm,
        focus: state.focus && isBusyRecord(state.focus.recordId) ? null : state.focus,
      };
    }

    case 'tutorial/step':
      return { ...state, tutorial: { active: true, step: action.step } };

    case 'tutorial/end':
      return {
        ...state,
        tutorial: { active: false, step: 0 },
        setup: { ...state.setup, tutorialSeen: true },
      };

    case 'cases/ensure': {
      let cases = state.cases;
      for (const record of action.records) {
        if (cases[record.id]) continue;
        // A busy day's records come with their requests. One still on the tracker as the day is turned off is on its way out.
        if (isBusyRecord(record.id)) continue;
        const created = initialCaseFor(record, action.now);
        if (!created) continue;
        if (cases === state.cases) cases = { ...state.cases };
        cases[record.id] = created;
      }
      return cases === state.cases ? state : { ...state, cases };
    }

    case 'cases/observe': {
      let cases = state.cases;
      for (const [recordId, visit] of Object.entries(action.visits)) {
        const current = cases[recordId];
        if (!current || (current.bookedVisit ?? null) === visit) continue;
        if (cases === state.cases) cases = { ...state.cases };
        cases[recordId] = { ...current, bookedVisit: visit ?? undefined };
      }
      return cases === state.cases ? state : { ...state, cases };
    }

    case 'case/approve': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'draft_ready') return state;
      const what = current.round === 'appeal' ? 'appeal' : current.round === 'extension' ? 'extension request' : 'draft';
      const issue = current.issue;
      const memberId = action.memberId?.trim().toUpperCase();
      const answer = action.answer?.trim();
      let ready = current;
      let result = state;
      let said = `You approved the ${what}`;
      const told: AgentEvent[] = [];
      // A problem the agent found before submitting can be settled in the same step as the approval.
      if (issue?.kind === 'member_not_found' && memberId) {
        // The portal only knows the ID it found. Anything else fails the same search again.
        ready = { ...current, memberId, issue: memberId === issue.foundId ? undefined : { ...issue, triedId: memberId } };
        said = `You confirmed member ID ${memberId} and approved the ${what}`;
        result = pushUpdate(result, {
          id: `agent-${action.uid}-member`,
      by: 'drafting',
          recordId: current.recordId,
          patch: { memberId },
          note: `Member ID changed from ${issue.triedId} to ${memberId} before submitting to ${portalById(current.portalId).name}.`,
          at: action.now,
        });
      } else if (issue?.kind === 'clinical_question' && answer) {
        const skipped = answer === 'Not collected';
        ready = {
          ...current,
          issue: undefined,
          answers: [
            ...issue.answered,
            {
              question: issue.question,
              answer,
              source: skipped ? 'Chose to submit without it' : 'Entered by the authorizer',
            },
          ],
        };
        said = skipped
          ? `You approved the ${what} with the ${issue.measure} marked "Not collected"`
          : `You answered the ${issue.measure} (${answer}) and approved the ${what}`;
        if (skipped) {
          told.push(event(action.uid, 'review', action.now, `${current.snapshot.payerName} will send this to clinical review`));
        }
      }
      return withCase(result, {
        ...ready,
        stage: 'submitting',
        submitStep: 0,
        run: startRun(ready, action.uid, action.now, action.paced),
        updatedAt: action.now,
        events: [...current.events, event(action.uid, 'approved', action.now, said, { byUser: true }), ...told],
      });
    }

    case 'case/extend': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'monitoring') return state;
      const { snapshot } = current;
      const portal = portalById(current.portalId).name;
      const said = event(action.uid, 'extend', action.now, action.said, { byUser: true });
      const base: AgentCase = {
        ...current,
        round: 'extension',
        extension: action.request,
        handled: undefined,
        criteria: extensionCriteria(snapshot, action.request),
        packet: extensionPacket(snapshot),
        packetAdded: undefined,
        updatedAt: action.now,
      };
      // Someone on the team already sent the request by hand. The agent finds it and takes over the watching.
      if (action.pending) {
        const reference = referenceFor(current.recordId, snapshot.payerName, `extension-${action.uid}`);
        const next: AgentCase = {
          ...base,
          stage: 'awaiting_payer',
          submitStep: SUBMIT_STEPS,
          reference,
          live: true,
          events: [
            ...current.events,
            said,
            event(action.uid, 'found', action.now, `Found the extension request in ${portal}. Status: in review. Reference ${reference}`),
            event(
              action.uid,
              'follow-up',
              action.now,
              `Asked ${snapshot.payerName} for a decision. Watching ${watchPhrase(state.setup, portal)} for the reply`,
            ),
          ],
        };
        return pushUpdate(withCase(state, next), {
          id: `agent-${action.uid}-follow-up`,
          recordId: current.recordId,
          patch: {},
          note: `Followed up with ${snapshot.payerName} on the extension request. Reference ${reference}.`,
          at: action.now,
        });
      }
      return withCase(state, {
        ...base,
        stage: 'assembling',
        submitStep: 0,
        reference: undefined,
        nextEvent: `Drafted the extension request for ${action.request.visits} more visits`,
        events: [...current.events, said],
      });
    }

    case 'case/delegate': {
      const current = state.cases[action.recordId];
      if (!current) return state;
      const next: AgentCase = {
        ...current,
        handled: { stage: current.stage, at: action.now, note: action.note },
        sideTask: action.task ? { id: `agent-task-${current.recordId}-${action.uid}`, ...action.task } : current.sideTask,
        live: action.live ? true : current.live,
        updatedAt: action.now,
        events: [
          ...current.events,
          event(action.uid, 'asked', action.now, action.said, { byUser: true }),
          ...action.did.map((text, index) => event(action.uid, `did-${index}`, action.now, text)),
        ],
      };
      const result = withCase(state, next);
      return action.recordNote
        ? pushUpdate(result, {
            id: `agent-${action.uid}-delegated`,
      by: 'drafting',
            recordId: current.recordId,
            patch: {},
            note: action.recordNote,
            at: action.now,
          })
        : result;
    }

    case 'case/fix-member': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'blocked' || !action.memberId.trim()) return state;
      const id = action.memberId.trim().toUpperCase();
      return resubmitWithMember(
        state,
        current,
        id,
        action.now,
        action.uid,
        event(action.uid, 'fixed', action.now, `You updated the member ID to ${id}`, { byUser: true }),
      );
    }

    case 'case/answer-question': {
      const current = state.cases[action.recordId];
      const answer = action.answer.trim();
      if (!current || current.stage !== 'blocked' || current.issue?.kind !== 'clinical_question' || !answer) return state;
      const { issue } = current;
      return resubmitWithAnswer(state, current, issue, answer, 'Entered by the authorizer', action.now, action.uid, [
        event(action.uid, 'answer', action.now, `You answered the ${issue.measure}: ${answer}`, { byUser: true }),
      ]);
    }

    case 'case/not-collected': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'blocked' || current.issue?.kind !== 'clinical_question') return state;
      const { issue } = current;
      return resubmitWithAnswer(state, current, issue, 'Not collected', 'Chose to submit without it', action.now, action.uid, [
        event(action.uid, 'answer', action.now, `You chose to answer "Not collected"`, { byUser: true }),
        event(action.uid, 'review', action.now, `${current.snapshot.payerName} will send this to clinical review`),
      ]);
    }

    case 'case/ask-provider': {
      const current = state.cases[action.recordId];
      // The question is found either mid-submission, or ahead of it when the agent checks before asking for review.
      if (!current || (current.stage !== 'blocked' && current.stage !== 'draft_ready')) return state;
      if (current.issue?.kind !== 'clinical_question') return state;
      const { snapshot, issue } = current;
      const ahead = current.stage === 'draft_ready';
      return withCase(state, {
        ...current,
        stage: 'needs_info',
        missing: issue.measure,
        task: {
          id: `agent-task-${current.recordId}-score`,
          name: `Record ${snapshot.patientName}'s ${issue.measure} from the initial evaluation. ${snapshot.payerName} requires it to submit the request`,
          assignedTo: snapshot.provider,
        },
        updatedAt: action.now,
        events: [
          ...current.events,
          event(
            action.uid,
            'ask',
            action.now,
            ahead
              ? `You approved the draft and asked ${snapshot.provider} for the ${issue.measure}`
              : `You asked ${snapshot.provider} for the ${issue.measure}`,
            { byUser: true },
          ),
          event(
            action.uid,
            'ask-task',
            action.now,
            ahead
              ? `Sent a task to ${snapshot.provider}. I'll submit as soon as the score is in`
              : `Sent a task to ${snapshot.provider}. I'll finish the saved draft when the score is in`,
          ),
        ],
      });
    }

    case 'case/ask-front-desk': {
      const current = state.cases[action.recordId];
      if (!current || (current.stage !== 'blocked' && current.stage !== 'draft_ready')) return state;
      if (current.issue?.kind !== 'member_not_found') return state;
      const { snapshot } = current;
      const portal = portalById(current.portalId).name;
      const ahead = current.stage === 'draft_ready';
      return withCase(state, {
        ...current,
        stage: 'needs_info',
        missing: `Current ${snapshot.payerName} insurance card`,
        task: {
          id: `agent-task-${current.recordId}-card`,
          name: `Get ${snapshot.patientName}'s current ${snapshot.payerName} card. ${portal} has no active coverage for member ID ${current.issue.triedId}`,
          assignedTo: 'Front desk',
        },
        updatedAt: action.now,
        events: [
          ...current.events,
          event(
            action.uid,
            'card',
            action.now,
            ahead
              ? 'You approved the draft and asked the front desk for the current card'
              : 'You asked the front desk for the current card',
            { byUser: true },
          ),
          event(
            action.uid,
            'card-task',
            action.now,
            ahead
              ? "Sent a task to the front desk. I'll submit as soon as the card is in"
              : 'Sent a task to the front desk. The submission resumes when the card is in',
          ),
        ],
      });
    }

    case 'case/mark-submitted': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'draft_ready') return state;
      const portal = portalById(current.portalId).name;
      const reference =
        action.reference.trim() || referenceFor(current.recordId, current.snapshot.payerName, `${current.round}-${action.uid}`);
      const extension = current.round === 'extension';
      const label = current.round === 'appeal' ? 'appeal' : extension ? 'extension request' : 'request';
      const next: AgentCase = {
        ...current,
        stage: 'awaiting_payer',
        submitStep: SUBMIT_STEPS,
        reference,
        live: !current.slowPayer,
        updatedAt: action.now,
        events: [
          ...current.events,
          event(action.uid, 'self-submitted', action.now, `You submitted the ${label} in ${portal}. Reference ${reference}`, {
            byUser: true,
          }),
          event(action.uid, 'watching', action.now, `Watching ${watchPhrase(state.setup, portal)} for the reply`),
        ],
      };
      return pushUpdate(withCase(state, next), {
        id: `agent-${action.uid}-self-submitted`,
      by: 'drafting',
        recordId: current.recordId,
        patch: extension ? {} : { state: 'Auth Requested' },
        note: `${extension ? 'Extension request submitted' : 'Submitted'} to ${portal} by the authorizer. Reference ${reference}.`,
        at: action.now,
      });
    }

    case 'case/payer-reply': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'awaiting_payer') return state;
      return receiveReply(state, current, action.now, action.uid, action.level);
    }

    case 'case/confirm-update': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'confirm_update' || !current.proposed) return state;
      const confirmed = event(action.uid, 'confirmed', action.now, 'You confirmed the update. Recorded on the tracker', {
        byUser: true,
      });
      if (current.round === 'extension' && current.extension) {
        // Confirming is the authorizer's own step, so the reply to the patient is drafted and never sent for them.
        return settleExtension(
          state,
          { ...current, events: [...current.events, confirmed] },
          current.proposed,
          action.now,
          action.uid,
          2,
        );
      }
      const next: AgentCase = {
        ...current,
        stage: 'approved',
        proposed: undefined,
        updatedAt: action.now,
        events: [...current.events, confirmed],
      };
      const result = tellPatient(withCase(state, next), next, action.now, action.uid, false);
      return pushUpdate(result, {
        id: `agent-${action.uid}-confirmed`,
        recordId: current.recordId,
        ...current.proposed,
        at: action.now,
      });
    }

    case 'case/chat': {
      const current = state.cases[action.recordId];
      const text = action.text.trim();
      if (!current || (!text && action.files.length === 0)) return state;
      const names = action.files.map((file) => file.name);
      const said = event(action.uid, 'chat', action.now, text, { byUser: true, chat: true, files: names.length ? names : undefined });
      const uploads = names.length ? [...(current.uploads ?? []), ...action.files] : current.uploads;
      const score = current.stage === 'blocked' && current.issue?.kind === 'clinical_question' ? scoreFromChat(text) : null;
      if (score && current.issue?.kind === 'clinical_question') {
        const { issue } = current;
        return resubmitWithAnswer(
          state,
          { ...current, uploads },
          issue,
          score,
          'Entered by the authorizer',
          action.now,
          action.uid,
          [said, event(action.uid, 'chat-ack', action.now, `Got it. Answering the ${issue.measure} with ${score} and finishing the saved draft.`)],
        );
      }
      // While a draft waits for review, anything that isn't a question is an instruction for the draft.
      const adds = CHANGE_REQUEST.test(text);
      const instruction = !!text && !adds && !QUESTION.test(text);
      const change = current.stage === 'draft_ready' && (adds || instruction || names.length > 0);
      if (change) {
        const asks = [...(adds ? [packetItemFromNote(text)] : []), ...names];
        const ack = asks.length
          ? `On it. ${instruction ? 'Updating the draft and adding' : 'Adding'} ${listPhrase(asks)} to the packet.`
          : 'On it. Updating the draft.';
        return withCase(state, {
          ...current,
          stage: 'assembling',
          uploads,
          draftEdits: undefined,
          revisionNote: adds ? text : undefined,
          nextEvent: instruction ? `Updated the draft: “${text}”` : undefined,
          pendingFiles: names.length ? names : undefined,
          packetAdded: undefined,
          updatedAt: action.now,
          events: [...current.events, said, event(action.uid, 'chat-ack', action.now, ack)],
        });
      }
      return withCase(state, {
        ...current,
        uploads,
        events: [...current.events, said, event(action.uid, 'chat-reply', action.now, chatReply(state, current, names))],
      });
    }

    case 'case/send-back': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'draft_ready') return state;
      return withCase(state, {
        ...current,
        stage: 'assembling',
        revisionNote: action.note,
        packetAdded: undefined,
        draftEdits: undefined,
        updatedAt: action.now,
        events: [
          ...current.events,
          event(action.uid, 'back', action.now, `You sent it back: “${action.note}”`, { byUser: true }),
        ],
      });
    }

    case 'case/edit-draft': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'draft_ready' || Object.keys(action.edits).length === 0) return state;
      const what = current.round === 'appeal' ? 'appeal' : current.round === 'extension' ? 'extension request' : 'request';
      return withCase(state, {
        ...current,
        draftEdits: { ...current.draftEdits, ...action.edits },
        events: [...current.events, event(action.uid, 'edited', action.now, `You edited the ${what} the agent drafted`, { byUser: true })],
      });
    }

    case 'case/reorder-packet': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'draft_ready') return state;
      // The same documents in a new order, and nothing added or dropped on the way.
      const same = action.packet.length === current.packet.length && [...action.packet].sort().join('\n') === [...current.packet].sort().join('\n');
      if (!same || action.packet.join('\n') === current.packet.join('\n')) return state;
      const last = current.events.at(-1);
      const said = 'You changed the order of the documents in the packet';
      return withCase(state, {
        ...current,
        packet: action.packet,
        // Moving several documents in a row is one change, so it is logged once.
        events: last?.text === said ? current.events : [...current.events, event(action.uid, 'reordered', action.now, said, { byUser: true })],
      });
    }

    case 'read/correct':
      return correctReading(state, action.fields, action.now, action.uid, action.messageId, action.recordId);

    case 'case/tick': {
      const current = state.cases[action.recordId];
      if (!current || caseTimerKey(current, autoSubmits(current, action.level, state.setup)) !== action.key) return state;
      if (current.stage === 'assembling') return finishAssembling(state, current, action.now, action.uid);
      if (current.stage === 'draft_ready') {
        return withCase(state, {
          ...current,
          stage: 'submitting',
          submitStep: 0,
          run: startRun(current, action.uid, action.now, action.paced),
          updatedAt: action.now,
          events: [
            ...current.events,
            event(action.uid, 'auto', action.now, 'Every criterion met. Submitting on Autopilot without review'),
          ],
        });
      }
      if (current.stage === 'submitting') {
        const issue = current.run?.issue;
        if (issue && current.submitStep === issue.step) return stopSubmitting(state, current, issue, action.now, action.uid);
        const step = current.submitStep + 1;
        if (step >= SUBMIT_STEPS) return finishSubmitting(state, current, action.now, action.uid);
        return withCase(state, { ...current, submitStep: step });
      }
      if (current.stage === 'awaiting_payer') return receiveReply(state, current, action.now, action.uid, action.level);
      return state;
    }

    case 'case/task-done': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'needs_info') return state;
      if (current.issue?.kind === 'clinical_question') {
        const { issue } = current;
        const provider = current.snapshot.provider;
        return resubmitWithAnswer(
          state,
          { ...current, task: undefined, missing: undefined },
          issue,
          issue.providerAnswer,
          `Recorded by ${provider}`,
          action.now,
          action.uid,
          [event(action.uid, 'score-in', action.now, `${provider} recorded the ${issue.measure}: ${issue.providerAnswer}`)],
        );
      }
      // The packet was already approved, so a new card goes straight back to the portal.
      if (current.issue) {
        return resubmitWithMember(
          state,
          { ...current, task: undefined, missing: undefined },
          current.issue.foundId,
          action.now,
          action.uid,
          event(action.uid, 'card-in', action.now, `Front desk added the current card: member ID ${current.issue.foundId}`),
        );
      }
      return withCase(state, {
        ...current,
        stage: 'assembling',
        missing: undefined,
        criteria: current.criteria.map((row) =>
          row.met ? row : { ...row, met: true, evidence: `Added by ${current.snapshot.provider} today` },
        ),
        packet: current.packet.includes('Supporting clinical notes')
          ? current.packet
          : [...current.packet, 'Supporting clinical notes'],
        nextEvent: 'Rebuilt the packet with the new documentation',
        updatedAt: action.now,
        events: [
          ...current.events,
          event(action.uid, 'task', action.now, `${current.snapshot.provider} added the documentation`),
        ],
      });
    }

    case 'case/denial-choice': {
      const current = state.cases[action.recordId];
      if (!current || current.stage !== 'denied') return state;
      if (action.choice === 'appeal') {
        return withCase(state, {
          ...current,
          stage: 'assembling',
          round: 'appeal',
          nextEvent: 'Drafted the appeal letter and attached the missing note',
          updatedAt: action.now,
          events: [...current.events, event(action.uid, 'appeal', action.now, 'You chose to appeal', { byUser: true })],
        });
      }
      const { snapshot } = current;
      const next: AgentCase = {
        ...current,
        stage: 'p2p_requested',
        task: {
          id: `agent-task-${current.recordId}-p2p`,
          name: `Peer-to-peer call with ${snapshot.payerName} for ${snapshot.patientName}. Pick a time by ${authDate(14)}`,
          assignedTo: snapshot.provider,
        },
        updatedAt: action.now,
        events: [
          ...current.events,
          event(action.uid, 'p2p', action.now, 'You chose a peer-to-peer review', { byUser: true }),
          event(action.uid, 'p2p-task', action.now, `Requested the review and sent a task to ${snapshot.provider}`),
        ],
      };
      return pushUpdate(withCase(state, next), {
        id: `agent-${action.uid}-p2p`,
        recordId: current.recordId,
        patch: { state: 'Peer-to-Peer Required' },
        note: `Peer-to-peer requested with ${snapshot.payerName}. Task sent to ${snapshot.provider}.`,
        at: action.now,
      });
    }

    case 'case/ready-to-schedule': {
      const current = state.cases[action.recordId];
      if (!current || current.patientNotice !== 'replied') return state;
      const first = firstName(current.snapshot.patientName);
      const next: AgentCase = {
        ...current,
        patientNotice: 'scheduled',
        updatedAt: action.now,
        events: [
          ...current.events,
          event(action.uid, 'ready', action.now, 'You moved it to Ready To Schedule', { byUser: true }),
        ],
      };
      return pushUpdate(withCase(state, next), {
        id: `agent-${action.uid}-ready`,
      by: 'drafting',
        recordId: current.recordId,
        patch: { state: 'Ready To Schedule' },
        note: `${first} confirmed by text. Ready to schedule.`,
        at: action.now,
      });
    }

    case 'comm/open': {
      const messageId = action.messageId ?? null;
      const threadId = action.threadId ?? null;
      return {
        ...state,
        comm: { open: true, channel: action.channel, messageId, threadId },
        messages: markRead(
          state.messages,
          (message) => message.id === messageId || (!!threadId && message.threadId === threadId),
        ),
      };
    }

    case 'comm/open-source': {
      const source = state.messages.find((message) => message.id === action.messageId);
      if (!source) return state;
      const threadId = source.channel === 'sms' ? source.threadId ?? null : null;
      return {
        ...state,
        comm: { open: true, channel: source.channel, messageId: threadId ? null : source.id, threadId },
        messages: markRead(
          state.messages,
          (message) => message.id === source.id || (!!threadId && message.threadId === threadId),
        ),
      };
    }

    case 'comm/close':
      return { ...state, comm: { ...state.comm, open: false } };

    case 'comm/select':
      return {
        ...state,
        comm: { ...state.comm, messageId: action.messageId },
        messages: markRead(state.messages, (message) => message.id === action.messageId),
      };

    case 'comm/thread':
      return {
        ...state,
        comm: { ...state.comm, threadId: action.threadId },
        messages: markRead(state.messages, (message) => !!action.threadId && message.threadId === action.threadId),
      };

    case 'sms/send': {
      const text = action.text.trim();
      if (!text) return state;
      const draft = state.smsDrafts[action.threadId];
      const message: CommMessage = {
        id: `msg-${action.uid}`,
        channel: 'sms',
        direction: 'out',
        from: CLINIC.name,
        preview: text,
        body: [text],
        receivedAt: action.now,
        unread: false,
        recordId: draft?.recordId,
        patientName: action.threadId,
        threadId: action.threadId,
        author: 'You',
      };
      const smsDrafts = { ...state.smsDrafts };
      delete smsDrafts[action.threadId];
      let next: AgentState = { ...state, messages: [...state.messages, message], smsDrafts };
      const linked = draft ? state.cases[draft.recordId] : undefined;
      if (linked && linked.patientNotice === 'drafted') {
        next = withCase(next, {
          ...linked,
          patientNotice: 'sent',
          updatedAt: action.now,
          events: [
            ...linked.events,
            event(action.uid, 'sent', action.now, `You texted ${firstName(action.threadId)}`, { byUser: true }),
          ],
        });
        next = { ...next, smsPending: { ...next.smsPending, [action.threadId]: action.now } };
      }
      return next;
    }

    case 'sms/reply': {
      if (`${action.threadId}:${state.smsPending[action.threadId]}` !== action.key) return state;
      const smsPending = { ...state.smsPending };
      delete smsPending[action.threadId];
      const linked = Object.values(state.cases).find(
        (entry) => entry.snapshot.patientName === action.threadId && entry.patientNotice === 'sent',
      );
      const viewing = state.comm.open && state.comm.channel === 'sms' && state.comm.threadId === action.threadId;
      const reply: CommMessage = {
        id: `msg-${action.uid}`,
        channel: 'sms',
        direction: 'in',
        from: action.threadId,
        preview: 'YES, mornings work best for me.',
        body: ['YES, mornings work best for me.'],
        receivedAt: action.now,
        unread: !viewing,
        recordId: linked?.recordId,
        patientName: action.threadId,
        threadId: action.threadId,
      };
      let next: AgentState = { ...state, messages: [...state.messages, reply], smsPending };
      // A plain YES needs no judgment, so where the agents finish such steps the request moves on by itself.
      const moved = !!linked && action.auto === true;
      if (linked) {
        const replied = event(action.uid, 'replied', action.now, `${firstName(action.threadId)} replied: ready to schedule`, {
          sourceId: reply.id,
        });
        next = withCase(next, {
          ...linked,
          patientNotice: moved ? 'scheduled' : 'replied',
          updatedAt: action.now,
          events: moved
            ? [...linked.events, replied, event(action.uid, 'ready', action.now, 'Moved the request to Ready To Schedule')]
            : [...linked.events, replied],
        });
        if (moved) {
          next = pushUpdate(next, {
            id: `agent-${action.uid}-ready`,
      by: 'drafting',
            recordId: linked.recordId,
            patch: { state: 'Ready To Schedule' },
            note: `${firstName(action.threadId)} confirmed by text. Ready to schedule.`,
            at: action.now,
          });
        }
      }
      if (viewing) return next;
      return pushToast(next, {
        id: `toast-${action.uid}`,
        title: `${firstName(action.threadId)} replied`,
        detail: moved
          ? 'Ready to schedule, and mornings work best. The agent moved the request to Ready To Schedule.'
          : 'Ready to schedule. Mornings work best.',
        recordId: linked?.recordId,
        sourceId: reply.id,
      });
    }

    case 'focus/record':
      return { ...state, focus: { recordId: action.recordId } };

    case 'focus/consume':
      return state.focus ? { ...state, focus: null } : state;

    case 'record/open':
      return state.openRecordId === action.recordId ? state : { ...state, openRecordId: action.recordId };

    case 'filter/set':
      return { ...state, filter: action.bucket };

    case 'toast/dismiss':
      return { ...state, toasts: state.toasts.filter((toast) => toast.id !== action.id) };

    default:
      return state;
  }
}

export interface ApproveOptions {
  paced?: boolean;
  memberId?: string;
  answer?: string;
}

export interface Delegation {
  /** The authorizer's side of it, logged as their line: "You asked me to …". */
  said: string;
  /** What the agent did, one line per step. */
  did: string[];
  /** Where things stand afterwards, shown in place of the flag. */
  note: string;
  /** Written to the record's notes as the agent. */
  recordNote?: string;
  /** Someone else who now has a task. */
  task?: { name: string; assignedTo: string };
  /** Prototype: the payer answers in a few seconds, as it does for requests submitted in this session. */
  live?: boolean;
}

export interface AgentActions {
  patchSetup: (patch: Partial<AgentSetup>) => void;
  openSetup: (step?: number, agent?: keyof AgentTeam) => void;
  setSetupStep: (step: number) => void;
  closeSetup: () => void;
  startTutorial: () => void;
  setTutorialStep: (step: number) => void;
  endTutorial: () => void;
  /** Demo: adds or takes away the extra requests of a busy day. */
  setBusyDay: (on: boolean) => void;
  ensureCases: (records: AuthRecord[]) => void;
  /** Tells the agents which requests have a visit on the schedule, keyed by record, with the date as shown. */
  observeVisits: (visits: Record<string, string | null>) => void;
  /**
   * Sends the draft out. `paced` overrides how fast the portal session runs, and a member ID or answer
   * settles a problem the agent found before submitting.
   */
  approve: (recordId: string, options?: ApproveOptions) => void;
  /** Starts an extension on an approval that is running out, or picks up one the team already sent. */
  extend: (recordId: string, request: ExtensionRequest, options: { said: string; pending?: boolean }) => void;
  /** Hands the agent a follow-up on something it flagged, and records what it did about it. */
  delegate: (recordId: string, order: Delegation) => void;
  /** On Assist, the authorizer submits in the portal and hands the reference back to the agent. */
  markSubmitted: (recordId: string, reference: string) => void;
  confirmUpdate: (recordId: string) => void;
  /** Prototype: delivers the payer's answer now instead of waiting for it. */
  simulateReply: (recordId: string) => void;
  /** Saves a member ID the authorizer confirmed and resubmits a stopped request. */
  fixMemberId: (recordId: string, memberId: string) => void;
  askFrontDesk: (recordId: string) => void;
  /** Fills the clinical question the chart couldn't answer and finishes the saved portal draft. */
  answerQuestion: (recordId: string, answer: string) => void;
  /** Submits without the answer, which sends the request to the payer's clinical review. */
  submitNotCollected: (recordId: string) => void;
  askProvider: (recordId: string) => void;
  sendBack: (recordId: string, note: string) => void;
  /** Agent 6.1: saves lines the authorizer rewrote in a document the agent drafted. */
  editDraft: (recordId: string, edits: Record<string, string>) => void;
  /** Agent 6.1: puts the packet's documents in the order the authorizer wants them sent. */
  reorderPacket: (recordId: string, packet: string[]) => void;
  /** Agent 6.1: corrects what the agent read from a payer's answer, named by its message or by the request it is on. */
  correctReading: (target: { messageId?: string; recordId?: string }, fields: Array<{ label: string; value: string }>) => void;
  /** A message typed to the agent, with any files attached to it. */
  sendChat: (recordId: string, text: string, files: UploadedFile[]) => void;
  completeTask: (recordId: string) => void;
  chooseDenialPath: (recordId: string, choice: 'appeal' | 'p2p') => void;
  markReadyToSchedule: (recordId: string) => void;
  openComm: (channel: Channel, target?: { messageId?: string; threadId?: string }) => void;
  /** Opens the original message behind an agent update, on whichever channel it arrived. */
  openSource: (messageId: string) => void;
  closeComm: () => void;
  selectMessage: (messageId: string | null) => void;
  selectThread: (threadId: string | null) => void;
  sendSms: (threadId: string, text: string) => void;
  focusRecord: (recordId: string) => void;
  consumeFocus: () => void;
  setOpenRecord: (recordId: string | null) => void;
  setFilter: (bucket: AgentBucket | null) => void;
  dismissToast: (id: string) => void;
}

export interface AgentContextValue {
  /** True in the Agent prototype version. */
  enabled: boolean;
  /** True once setup is finished, which is when the agent starts working the queue. */
  on: boolean;
  /** Level in effect. Only Agent 2 lets the clinic change it, so Agent always runs at 2. */
  level: AgentLevel;
  /** True where Agent settings offers the level choice. */
  levels: boolean;
  /**
   * True where the agents look ahead (Agent 4): they check coverage and the payer's questions before
   * asking for a review, and finish steps that need no judgment, like moving a request on after a patient says yes.
   */
  proactive: boolean;
  state: AgentState;
  actions: AgentActions;
}

export const AgentContext = createContext<AgentContextValue | null>(null);

export function useAgent(): AgentContextValue {
  const context = useContext(AgentContext);
  if (!context) throw new Error('useAgent must be used within AgentProvider');
  return context;
}

const RULE_FILLER = new Set([
  'the', 'and', 'for', 'with', 'from', 'must', 'needs', 'need', 'required', 'require', 'requires', 'include',
  'includes', 'attach', 'attached', 'always', 'any', 'all', 'last', 'within', 'days', 'before', 'after', 'report',
  'reports', 'note', 'notes', 'document', 'documented', 'documentation', 'request', 'requests', 'copy', 'have',
  'has', 'are', 'was', 'not', 'even', 'though', 'policy', 'they', 'them', 'their', 'this', 'that', 'every',
  'each', 'should', 'when', 'only', 'also',
]);

function ruleKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((word) => word.length >= 3 && !RULE_FILLER.has(word));
}

/**
 * Clinic rules join the payer's criteria while a request is still being built or reviewed.
 * Once it has been submitted, the list shows what was actually checked, so rules added later stay out.
 */
export function criteriaWithRules(agentCase: AgentCase, payerRules: Record<string, string[]>): Criterion[] {
  const base = agentCase.criteria.map((row) => ({ ...row, source: row.source ?? 'payer' as const }));
  if (!['assembling', 'needs_info', 'draft_ready'].includes(agentCase.stage)) return base;
  const rules = payerRules[agentCase.snapshot.payerName] ?? [];
  return [
    ...base,
    ...rules.map((rule, index) => {
      const keywords = ruleKeywords(rule);
      const match = agentCase.packet.find((item) => {
        const words = ruleKeywords(item);
        return keywords.some((keyword) => words.includes(keyword));
      });
      return {
        id: `rule-${index}`,
        label: rule,
        met: !!match,
        evidence: match ? `${match} · in the packet` : undefined,
        source: 'clinic' as const,
      };
    }),
  ];
}

/** A file from a payer reply that the agent filed under the patient's chart attachments. */
export interface ChartAttachment {
  id: string;
  name: string;
  receivedAt: string;
  /** Sender, e.g. "Aetna Prior Authorization". */
  from: string;
  channel: Channel;
  messageId: string;
}

/**
 * Files that arrive with a payer reply are filed to the chart without anyone asking.
 * They come from the inbox, so the chart list is derived from the messages instead of copied.
 */
export function chartAttachmentsFor(messages: CommMessage[], recordId: string): ChartAttachment[] {
  return messages
    .filter((message) => message.direction === 'in' && message.recordId === recordId)
    .flatMap((message) =>
      (message.attachments ?? []).map((name) => ({
        id: `${message.id}:${name}`,
        name,
        receivedAt: message.receivedAt,
        from: message.from,
        channel: message.channel,
        messageId: message.id,
      })),
    )
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

export function unreadCount(state: AgentState, channel: Channel): number {
  if (channel === 'email' && !state.setup.emailConnected) return 0;
  const inbound = state.messages.filter(
    (message) => message.channel === channel && message.direction === 'in' && message.unread,
  ).length;
  return channel === 'sms' ? inbound + Object.keys(state.smsDrafts).length : inbound;
}
