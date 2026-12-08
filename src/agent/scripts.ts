import { connectionsBreakIn } from './connections';
import type { AuthRecord } from '../types';
import { memberIdFor } from '../cart/clinical';
import { stateSinceFor } from '../utils';
import type {
  AgentBucket,
  AgentCase,
  AgentLevel,
  AgentSetup,
  AgentStage,
  AgentTeam,
  CaseSnapshot,
  Channel,
  CommMessage,
  Criterion,
  CustomPortal,
  ExtensionRequest,
  Outcome,
  PortalIssue,
  RecordUpdate,
  SmsDraft,
  SourceChannel,
} from './types';

import { AUTH_AGENT_NAME, ONE_AGENT_NAME } from './voice';

// Everything in this file is synthetic prototype data. Names come from the tracker's mock
// records, phone numbers use the reserved 555-01xx range, and email uses .example domains.

/** The two agents, named by the job each does, so a name on a note or message says which one acted. */
export const AGENT_NAMES = { drafting: 'Drafting Agent', response: 'Payer Response Agent' } as const;

/** The scripted request the tour follows from draft to patient text. */
export const TOUR_RECORD = 'cpt-2';

export function isAgentAuthor(author: string): boolean {
  return author === AGENT_NAMES.drafting || author === AGENT_NAMES.response || author === ONE_AGENT_NAME || author === AUTH_AGENT_NAME;
}

export const AGENT_LEVELS: Array<{ level: AgentLevel; name: string; agent: string[]; you: string[] }> = [
  {
    level: 1,
    name: 'Assist',
    agent: [
      'Matches payer criteria to the chart and drafts the request and packet',
      'Reads payer replies and drafts the tracker update',
    ],
    you: ['Submit each request in the portal yourself', 'Confirm every update before it is recorded'],
  },
  {
    level: 2,
    name: 'Approve to submit',
    agent: [
      'Drafts the request, then submits it in the portal once you approve',
      'Records payer replies on the tracker and drafts the patient text',
    ],
    you: ['Approve or send back every draft', 'Send the patient text'],
  },
  {
    level: 3,
    name: 'Autopilot',
    agent: [
      'Submits on its own when every payer criterion and clinic rule is met',
      'Records payer replies and texts the patient',
    ],
    you: [
      'Review drafts with a gap, appeals, and denials',
      'Fix portal problems the agent will not work around',
    ],
  },
];

/** Agent settings step for the level. It comes after Inboxes, Payer portals, and Payer rules so their numbers stay put. */
export const LEVEL_STEP = 3;

/** Agent settings step for the two Level 2 agents, right after the level. */
export const AGENTS_STEP = LEVEL_STEP + 1;

/** Agent settings step for the clinic's payer rules, after Inboxes and Payer portals. */
export const PAYER_RULES_STEP = 2;

/** Opens Agent 6's settings page on its Inboxes tab. The first-run dialog has no step with this number. */
export const INBOXES_STEP = AGENTS_STEP + 1;

/** Agent 6's demo starts with the eviCore sign-in failing and the fax inbox disconnected, until someone reconnects them. */
export const BROKEN_CONNECTIONS = ['evicore', 'fax'];

export function connectionBroken(setup: AgentSetup, id: string): boolean {
  return BROKEN_CONNECTIONS.includes(id) && !setup.reconnected.includes(id) && connectionsBreakIn() === 0;
}

/** Where the payer response agent can watch, in the order the settings list them. */
export const WATCH_CHANNELS: SourceChannel[] = ['portal', 'email', 'fax', 'voicemail'];

/** Documents the drafting agent can add to every packet. */
export const PACKET_DOCUMENTS = ['Visit note', 'Signed order', 'Imaging reports', 'Therapy plan of care', 'Prior treatment history'];

/** The payers the agents' settings can be set for, one name each. */
export const SETTINGS_PAYERS = ['Aetna', 'BCBS', 'Cigna', 'Humana', 'Medicare', 'UnitedHealthcare'];

const SAME_PAYER: Record<string, string> = { uhc: 'UnitedHealthcare' };

/**
 * The settings' payers, then any payer a portal the clinic added says it reaches, once each and in the
 * order they were typed.
 */
export function settingsPayers(customPortals: CustomPortal[]): string[] {
  const payers = [...SETTINGS_PAYERS];
  const seen = new Set(payers.map((payer) => payer.toLowerCase()));
  for (const portal of customPortals) {
    for (const typed of portal.covers.split(/,|\band\b/)) {
      const name = typed.trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key) || seen.has(SAME_PAYER[key]?.toLowerCase() ?? '')) continue;
      seen.add(key);
      payers.push(name);
    }
  }
  return payers;
}

const DEFAULT_PACKET = ['Visit note', 'Signed order'];

export const DEFAULT_AGENTS: AgentTeam = {
  response: {
    channels: [...WATCH_CHANNELS],
    checkEveryHours: 4,
    followUpDays: 5,
    onApproval: 'record',
    instructions: '',
    checkEvery: { value: 4, unit: 'hours' },
    followUpAfter: { value: 5, unit: 'days' },
    timingByPayer: {},
    notes: [],
  },
  drafting: {
    startWhen: 'order_signed',
    alwaysInclude: DEFAULT_PACKET,
    onMissing: 'task_provider',
    instructions: '',
    packetByPayer: Object.fromEntries(SETTINGS_PAYERS.map((payer) => [payer, DEFAULT_PACKET])),
    customDocuments: [],
    notes: [],
  },
};

/** What lands in "Needs your decision" at each level. */
export const NEEDS_YOU_SUB: Record<AgentLevel, string> = {
  1: 'Drafts to submit and updates to confirm',
  2: 'Drafts to review and denials',
  3: 'Gaps, appeals, denials, and portal problems',
};

export function levelName(level: AgentLevel): string {
  return AGENT_LEVELS.find((entry) => entry.level === level)?.name ?? '';
}

export const CLINIC = {
  name: 'Hale Orthopedics',
  email: 'auths@haleortho.example',
  fax: '(555) 010-0142',
  phone: '(555) 010-0100',
  text: '(555) 010-0155',
};

export interface Portal {
  id: string;
  name: string;
  /** Who this sign-in reaches, shown during setup. */
  covers: string;
  payers: string[];
  /** The portal's sign-in page, which the clinic can change in setup. */
  url: string;
}

/** Keyed by where a request is submitted, which is not always the payer on the card. */
export const PORTALS: Portal[] = [
  {
    id: 'availity',
    name: 'Availity',
    covers: 'Aetna, BCBS, Humana',
    payers: ['Aetna', 'BCBS', 'Humana'],
    url: 'https://www.availity.com',
  },
  {
    id: 'uhc',
    name: 'UnitedHealthcare Provider Portal',
    covers: 'UnitedHealthcare',
    payers: ['UHC', 'UnitedHealthcare'],
    url: 'https://www.uhcprovider.com',
  },
  { id: 'evicore', name: 'eviCore', covers: 'Reviews Cigna requests', payers: ['Cigna'], url: 'https://www.evicore.com' },
  { id: 'medicare', name: 'Medicare Advantage portal', covers: 'Medicare', payers: ['Medicare'], url: '' },
];

export function portalForPayer(payer: string): Portal {
  return PORTALS.find((portal) => portal.payers.includes(payer)) ?? PORTALS[0];
}

export function portalById(id: string): Portal {
  return PORTALS.find((portal) => portal.id === id) ?? PORTALS[0];
}

export function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (date.getTime() >= startOfToday) return formatClock(iso);
  if (date.getTime() >= startOfToday - 86_400_000) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** A tracker-style date this many days from today. */
export function authDate(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}/${day}/${date.getFullYear()}`;
}

function hash(value: string): number {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0;
  }
  return result;
}

const PAYER_PREFIX: Record<string, string> = {
  Aetna: 'AET',
  UnitedHealthcare: 'UHC',
  UHC: 'UHC',
  Cigna: 'EVC',
  BCBS: 'BCBS',
  Humana: 'HUM',
  Medicare: 'MCR',
};

export function authNumberFor(recordId: string, payer: string, round: string): string {
  const prefix = PAYER_PREFIX[payer] ?? payer.slice(0, 3).toUpperCase();
  const digits = String(1_000_000 + (hash(`${recordId}:${round}`) % 9_000_000));
  return `${prefix}-PA-${digits}`;
}

export function referenceFor(recordId: string, payer: string, round: string): string {
  const prefix = PAYER_PREFIX[payer] ?? payer.slice(0, 3).toUpperCase();
  const digits = String(1_000_000 + (hash(`ref:${recordId}:${round}`) % 9_000_000));
  return `${prefix}-R-${digits}`;
}

function payerFax(payer: string): string {
  return `(555) 010-01${String(10 + (hash(payer) % 80))}`;
}

function payerEmail(payer: string): string {
  return `priorauth@${payer.toLowerCase().replace(/[^a-z]/g, '')}-notices.example`;
}

export function firstName(fullName: string): string {
  return fullName.split(' ')[0] || fullName;
}

const THERAPY_BY_TAG: Record<string, string> = {
  PT: 'Physical therapy visits',
  OT: 'Occupational therapy visits',
  SLP: 'Speech therapy visits',
};

export function snapshotFor(record: AuthRecord): CaseSnapshot {
  const orders = record.orderCpts ?? [];
  let service = 'Requested service';
  if (record.customOrder) {
    service = record.customOrder.templateName || record.customOrder.orderType || 'Custom order';
  } else if (orders.length > 0) {
    const first = orders[0].orderTitle.replace(/ \([^)]+ Order\)$/, '');
    service = orders.length > 1 ? `${first} and ${orders.length - 1} more` : first;
  } else {
    const therapy = record.tags.map((tag) => THERAPY_BY_TAG[tag]).find(Boolean);
    if (therapy) service = therapy;
  }
  return {
    patientName: record.patient.name,
    payerName: record.payer.name,
    provider: record.provider,
    facility: record.facility,
    service,
    codes: orders.map((order) => order.code).filter(Boolean).join(', '),
  };
}

function genericCriteria(record: AuthRecord, allMet: boolean): Criterion[] {
  const orderBased = (record.orderCpts ?? []).length > 0;
  const rows: Array<[string, string]> = orderBased
    ? [
        ['Order signed by the ordering provider', `Order · ${record.provider}`],
        ['Diagnosis supports the service', 'Visit note · assessment'],
        ['Conservative treatment documented', 'Visit note · history'],
        ['Exam findings from the last 30 days', 'Visit note · exam'],
      ]
    : [
        ['Signed plan of care on file', `Plan of care · ${record.provider}`],
        ['Diagnosis supports the service', 'Evaluation · assessment'],
        ['Referral or order on file', 'Referral · scanned document'],
        ['Progress documented in the last 30 days', 'Latest progress note'],
      ];
  return rows.map(([label, evidence], index) => {
    const met = allMet || index !== 0;
    return { id: `c${index}`, label, met, evidence: met ? evidence : undefined };
  });
}

function genericPacket(record: AuthRecord): string[] {
  return (record.orderCpts ?? []).length > 0
    ? ['Visit note', 'Signed order', `${record.payer.name} request form`]
    : ['Evaluation', 'Plan of care', 'Latest progress note', `${record.payer.name} request form`];
}

function genericOutcome(recordId: string): Outcome {
  const via: SourceChannel[] = ['email', 'fax', 'portal'];
  return { kind: 'approved', via: via[hash(recordId) % via.length] };
}

function baseCase(record: AuthRecord, stage: AgentStage, now: string): AgentCase {
  return {
    recordId: record.id,
    stage,
    round: 'initial',
    snapshot: snapshotFor(record),
    criteria: genericCriteria(record, true),
    packet: genericPacket(record),
    portalId: portalForPayer(record.payer.name).id,
    submitStep: 0,
    outcome: genericOutcome(record.id),
    live: false,
    events: [],
    updatedAt: now,
  };
}

function firstOfThisMonth(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${month}/01/${date.getFullYear()}`;
}

/**
 * Requests that hit a portal problem when the agent submits them. Aisha Patel's plan renewed
 * this month with a new member ID, but the card in the chart is still the old one. Carmen Ruiz's
 * plan wants a QuickDASH score for upper extremity therapy, and her evaluation recorded range of
 * motion and grip strength but no score.
 */
function portalIssueFor(record: AuthRecord): PortalIssue | undefined {
  if (record.id === '21') {
    return {
      kind: 'clinical_question',
      step: 2,
      portalMessage: 'Answer all required questions to continue. Incomplete requests are saved as drafts for 30 days.',
      answered: [
        { question: 'Is this a new episode of care?', answer: 'Yes', source: `OT evaluation, ${authDate(-6)}` },
        {
          question: 'Visits requested',
          answer: '12 (2 times a week for 6 weeks)',
          source: 'Plan of care',
        },
        {
          question: 'Objective findings at evaluation',
          answer: 'Wrist extension 35°, flexion 40°. Grip 30% of the left hand',
          source: 'OT evaluation · exam',
        },
      ],
      question: 'QuickDASH score at the initial evaluation (0 to 100). Required for upper extremity requests.',
      measure: 'QuickDASH score',
      checked: [`OT evaluation, ${authDate(-6)}`, 'scanned intake forms', 'visit notes and flowsheets'],
      fallback: `Answering "Not collected" sends the request to ${record.payer.name} clinical review, which can take up to 14 days instead of a same-day decision.`,
      providerAnswer: '59',
    };
  }
  if (record.id !== '8') return undefined;
  const triedId = memberIdFor(record);
  return {
    kind: 'member_not_found',
    step: 1,
    portalMessage:
      'No active coverage found for this member ID and date of birth on the requested date of service. Check the member information and try again. (MBR-104)',
    triedId,
    foundId: `${triedId[0]}${String(100_000_000 + (hash(`renewal:${record.patient.name}`) % 900_000_000))}`,
    foundPlan: `${record.payer.name} Open Access Plus`,
    coverageStart: firstOfThisMonth(),
  };
}

const MONITORED_STATES = new Set([
  'Authorized',
  'Ready To Schedule',
  'Scheduled',
  'Schedule Attempt 1',
  'Schedule Attempt 2',
  'Schedule Attempt 3',
]);

/** The agent's starting position on a record it has not seen before. */
export function initialCaseFor(record: AuthRecord, now: string): AgentCase | null {
  if (record.state === 'Archived') return null;
  if (record.status === 'Expired' && record.state === 'Authorized') return null;
  const portal = portalForPayer(record.payer.name);

  if (record.state === 'Needs Authorization') {
    // Orders that arrive from a note or the create drawer are picked up live.
    if (record.orderSource) {
      return {
        ...baseCase(record, 'assembling', now),
        nextEvent: 'Matched payer criteria to the chart and drafted the request',
        events: [{ id: `${record.id}-e0`, at: now, text: `Picked up the request for ${record.patient.name}` }],
      };
    }
    if (record.tags.includes('Urgent')) {
      return {
        ...baseCase(record, 'draft_ready', now),
        issue: portalIssueFor(record),
        events: [
          { id: `${record.id}-e0`, at: minutesAgo(41), text: 'Matched payer criteria to the chart' },
          { id: `${record.id}-e1`, at: minutesAgo(40), text: 'Drafted the request and packet' },
        ],
      };
    }
    const criteria = genericCriteria(record, false);
    const missing = criteria.find((row) => !row.met)?.label ?? 'Supporting documentation';
    return {
      ...baseCase(record, 'needs_info', now),
      criteria,
      missing,
      task: {
        id: `agent-task-${record.id}`,
        name: `${missing} needed for ${record.patient.name}'s ${record.payer.name} authorization`,
        assignedTo: record.provider,
      },
      events: [
        { id: `${record.id}-e0`, at: minutesAgo(95), text: 'Matched payer criteria to the chart' },
        { id: `${record.id}-e1`, at: minutesAgo(94), text: `Missing: ${missing}. Sent a task to ${record.provider}` },
      ],
    };
  }

  if (record.state === 'Auth Requested') {
    return {
      ...baseCase(record, 'awaiting_payer', now),
      reference: referenceFor(record.id, record.payer.name, 'initial'),
      events: [
        { id: `${record.id}-e0`, at: stateSinceFor(record), text: `Submitted to ${portal.name}` },
        { id: `${record.id}-e1`, at: minutesAgo(14), text: `Checked ${portal.name}. No decision yet` },
      ],
    };
  }

  if (MONITORED_STATES.has(record.state)) {
    return {
      ...baseCase(record, 'monitoring', now),
      events: [{ id: `${record.id}-e0`, at: minutesAgo(180), text: 'Watching utilization and the end date' }],
    };
  }

  return null;
}

export function bucketFor(stage: AgentStage): AgentBucket | null {
  switch (stage) {
    case 'draft_ready':
    case 'denied':
    case 'blocked':
    case 'confirm_update':
    case 'extension_due':
      return 'needs-you';
    case 'assembling':
    case 'submitting':
    case 'awaiting_payer':
      return 'working';
    case 'needs_info':
    case 'p2p_requested':
      return 'waiting-others';
    case 'approved':
      return 'resolved';
    default:
      return null;
  }
}

const SOURCE_LABEL: Record<SourceChannel, string> = {
  email: 'email',
  fax: 'fax',
  sms: 'text',
  voicemail: 'voicemail',
  portal: 'portal',
};

export function sourceLabel(via: SourceChannel): string {
  return SOURCE_LABEL[via];
}

export const CHANNELS: Array<{ id: Channel; label: string; short: string; account: string }> = [
  { id: 'email', label: 'Email', short: 'Email', account: CLINIC.email },
  { id: 'fax', label: 'Fax', short: 'Fax', account: CLINIC.fax },
  { id: 'sms', label: 'Patient messages', short: 'Texts', account: CLINIC.text },
  { id: 'voicemail', label: 'Voicemail', short: 'Voice', account: CLINIC.phone },
];

export function channelLabel(channel: Channel): string {
  return CHANNELS.find((entry) => entry.id === channel)?.label ?? channel;
}

export type ChipTone = 'primary' | 'danger' | 'working' | 'waiting' | 'success' | 'neutral';

export function stageChip(agentCase: AgentCase): { label: string; tone: ChipTone } {
  switch (agentCase.stage) {
    case 'draft_ready':
      return {
        label:
          agentCase.round === 'appeal' ? 'Review appeal' : agentCase.round === 'extension' ? 'Review extension' : 'Review draft',
        tone: 'primary',
      };
    case 'denied':
      return { label: 'Denied', tone: 'danger' };
    case 'blocked':
      return {
        label: agentCase.issue?.kind === 'clinical_question' ? 'Needs an answer' : 'Submission stopped',
        tone: 'danger',
      };
    case 'confirm_update':
      return { label: 'Confirm update', tone: 'primary' };
    case 'extension_due':
      return { label: 'Extension due', tone: 'primary' };
    case 'assembling':
      return { label: 'Assembling', tone: 'working' };
    case 'submitting':
      return { label: 'Submitting', tone: 'working' };
    case 'awaiting_payer':
      return { label: 'Waiting on payer', tone: 'working' };
    case 'needs_info':
      return { label: 'Waiting on provider', tone: 'waiting' };
    case 'p2p_requested':
      return { label: 'Peer-to-peer', tone: 'waiting' };
    case 'approved':
      return { label: 'Approved', tone: 'success' };
    default:
      return { label: 'Watching', tone: 'neutral' };
  }
}

/**
 * `criteria` lets callers count the clinic's payer rules alongside the payer's own. `plain` names the
 * payer and how the approval arrived.
 */
export function caseSummary(
  agentCase: AgentCase,
  criteria: Criterion[] = agentCase.criteria,
  { plain = false }: { plain?: boolean } = {},
): string {
  const portal = portalById(agentCase.portalId).name;
  switch (agentCase.stage) {
    case 'assembling':
      if (agentCase.round === 'extension') return 'Drafting the extension request from the chart';
      return `Matching ${agentCase.snapshot.payerName} criteria to the chart`;
    case 'needs_info':
      return `Missing: ${agentCase.missing ?? 'documentation'}`;
    case 'draft_ready': {
      if (agentCase.round === 'appeal') return 'Appeal drafted for your review';
      if (agentCase.round === 'extension') return 'Extension request drafted for your review';
      const met = criteria.filter((row) => row.met).length;
      return `${met} of ${criteria.length} criteria met. Ready to send`;
    }
    case 'submitting':
      return `Submitting to ${portal}`;
    case 'awaiting_payer':
      return `Sent to ${portal}. Watching for a reply`;
    case 'approved':
      if (plain) {
        const how =
          agentCase.portalSourceAt || agentCase.outcome.via === 'portal'
            ? `in ${portal}`
            : `by ${sourceLabel(agentCase.outcome.via)}`;
        return `${agentCase.snapshot.payerName} approved it ${how}. The approval is recorded.`;
      }
      return agentCase.portalSourceAt
        ? `Approved. Read from ${portal}`
        : `Approved. Read from ${sourceLabel(agentCase.outcome.via)}`;
    case 'denied':
      return agentCase.denialReason ?? 'Denied by the payer';
    case 'blocked':
      return agentCase.issue?.kind === 'clinical_question'
        ? `Paused before submitting. ${portal} needs a ${agentCase.issue.measure} the chart doesn't have`
        : `Stopped before submitting. ${portal} can't find the member ID on file`;
    case 'confirm_update':
      return `${agentCase.snapshot.payerName} approved. Check the details before they are recorded`;
    case 'p2p_requested':
      return `Peer-to-peer requested. Task sent to ${agentCase.snapshot.provider}`;
    case 'extension_due':
      return agentCase.extensionDue ?? 'Running out of visits or days';
    default:
      return 'Watching utilization and the end date';
  }
}

export function patientText(agentCase: AgentCase): string {
  const first = firstName(agentCase.snapshot.patientName);
  // Kept free of clinical detail on purpose: texts are not a place for procedure names.
  return `Hi ${first}, this is ${CLINIC.name}. Your insurance approved the care ${agentCase.snapshot.provider} ordered. Are you ready to schedule? Reply YES and we'll call you with times.`;
}

interface ApprovalDetails {
  authNumber: string;
  start: string;
  end: string;
  reference: string;
}

function approvalFields(agentCase: AgentCase, details: ApprovalDetails) {
  return [
    { label: 'Decision', value: 'Approved' },
    { label: 'Authorization number', value: details.authNumber },
    { label: 'Valid', value: `${details.start} to ${details.end}` },
    { label: 'Service', value: agentCase.snapshot.codes || agentCase.snapshot.service },
  ];
}

/** The message a payer approval arrives in, or null when the answer was read from the portal. */
export function approvalMessage(
  agentCase: AgentCase,
  details: ApprovalDetails,
  id: string,
  now: string,
): CommMessage | null {
  const { snapshot } = agentCase;
  const via = agentCase.outcome.via;
  const agentRead = {
    decision: 'approved' as const,
    // Service names come from order titles, so they are quoted as written instead of reworded.
    summary: `${snapshot.payerName} approved the request for ${snapshot.patientName}: ${snapshot.service}.`,
    fields: approvalFields(agentCase, details),
  };
  if (via === 'email') {
    return {
      id,
      channel: 'email',
      direction: 'in',
      from: `${snapshot.payerName} Prior Authorization`,
      fromDetail: payerEmail(snapshot.payerName),
      subject: `Determination: approved. Reference ${details.reference}`,
      preview: `Your request for ${snapshot.patientName} has been approved.`,
      body: [
        `Reference: ${details.reference}`,
        `Your prior authorization request for ${snapshot.patientName} has been approved.`,
        `Authorization number: ${details.authNumber}`,
        `Service: ${snapshot.service}${snapshot.codes ? ` (${snapshot.codes})` : ''}`,
        `Valid from ${details.start} through ${details.end}.`,
        `Requesting provider: ${snapshot.provider}, ${snapshot.facility}.`,
        'This authorization confirms medical necessity only. Payment depends on eligibility on the date of service.',
      ],
      receivedAt: now,
      unread: true,
      recordId: agentCase.recordId,
      patientName: snapshot.patientName,
      attachments: ['Determination letter.pdf'],
      agentRead,
    };
  }
  if (via === 'fax') {
    return {
      id,
      channel: 'fax',
      direction: 'in',
      from: `${snapshot.payerName} Precertification`,
      fromDetail: payerFax(snapshot.payerName),
      subject: `Authorization approval: ${snapshot.patientName}`,
      preview: `Approved. Authorization ${details.authNumber}.`,
      body: [
        'NOTICE OF APPROVAL',
        `Reference: ${details.reference}`,
        `Patient: ${snapshot.patientName}`,
        `Requesting provider: ${snapshot.provider}`,
        `Facility: ${snapshot.facility}`,
        `Service: ${snapshot.service}${snapshot.codes ? ` (${snapshot.codes})` : ''}`,
        `Authorization number: ${details.authNumber}`,
        `Valid: ${details.start} through ${details.end}`,
        'The requested service meets medical necessity criteria and is approved as submitted.',
      ],
      receivedAt: now,
      unread: true,
      recordId: agentCase.recordId,
      patientName: snapshot.patientName,
      pages: 2,
      agentRead,
    };
  }
  return null;
}

/** What a payer looks for before it adds visits to an approval that is running out. */
export function extensionCriteria(snapshot: CaseSnapshot, request: ExtensionRequest): Criterion[] {
  return [
    { id: 'x0', label: 'Progress toward goals documented', met: true, evidence: 'Latest progress note' },
    { id: 'x1', label: 'Remaining goals need skilled care', met: true, evidence: 'Latest progress note · assessment' },
    { id: 'x2', label: 'Updated plan of care signed', met: true, evidence: `Plan of care · ${snapshot.provider}` },
    {
      id: 'x3',
      label: 'Asked for before the approved visits run out',
      met: true,
      evidence: `Tracker · ${request.visitsUsed} of ${request.visitsAuthorized} visits used`,
    },
  ];
}

export function extensionPacket(snapshot: CaseSnapshot): string[] {
  return ['Latest progress note', 'Plan of care', `${snapshot.payerName} request form`];
}

/** A reply to a patient who asked whether more visits were approved. Kept free of clinical detail, like every text. */
export function extensionText(agentCase: AgentCase): string {
  const first = firstName(agentCase.snapshot.patientName);
  return `Hi ${first}, this is ${CLINIC.name}. Your insurance approved more visits, so you can keep your appointments. Call us at ${CLINIC.phone} with any questions.`;
}

/** The message an approved extension arrives in, or null when the answer was read from the portal. */
export function extensionMessage(
  agentCase: AgentCase,
  request: ExtensionRequest,
  id: string,
  now: string,
): CommMessage | null {
  const { snapshot } = agentCase;
  const via = agentCase.outcome.via;
  const total = request.visitsAuthorized + request.visits;
  const reference = agentCase.reference ?? '';
  const agentRead = {
    decision: 'approved' as const,
    summary: `${snapshot.payerName} approved ${request.visits} more visits for ${snapshot.patientName}.`,
    fields: [
      { label: 'Decision', value: 'Approved' },
      { label: 'Visits added', value: String(request.visits) },
      { label: 'Visits approved in total', value: String(total) },
      { label: 'Valid through', value: request.endDate },
    ],
  };
  if (via === 'email') {
    return {
      id,
      channel: 'email',
      direction: 'in',
      from: `${snapshot.payerName} Prior Authorization`,
      fromDetail: payerEmail(snapshot.payerName),
      subject: `Determination: extension approved. Reference ${reference}`,
      preview: `${request.visits} more visits approved for ${snapshot.patientName}.`,
      body: [
        `Reference: ${reference}`,
        `Your request to extend the authorization for ${snapshot.patientName} has been approved.`,
        `Additional visits approved: ${request.visits}`,
        `Total visits authorized: ${total}`,
        `Valid through ${request.endDate}.`,
        `Requesting provider: ${snapshot.provider}, ${snapshot.facility}.`,
        'This authorization confirms medical necessity only. Payment depends on eligibility on the date of service.',
      ],
      receivedAt: now,
      unread: true,
      recordId: agentCase.recordId,
      patientName: snapshot.patientName,
      attachments: ['Determination letter.pdf'],
      agentRead,
    };
  }
  if (via === 'fax') {
    return {
      id,
      channel: 'fax',
      direction: 'in',
      from: `${snapshot.payerName} Precertification`,
      fromDetail: payerFax(snapshot.payerName),
      subject: `Extension approval: ${snapshot.patientName}`,
      preview: `Approved. ${request.visits} more visits through ${request.endDate}.`,
      body: [
        'NOTICE OF APPROVAL',
        `Reference: ${reference}`,
        `Patient: ${snapshot.patientName}`,
        `Requesting provider: ${snapshot.provider}`,
        `Facility: ${snapshot.facility}`,
        `Service: ${snapshot.service}`,
        `Additional visits approved: ${request.visits}`,
        `Total visits authorized: ${total}`,
        `Valid through: ${request.endDate}`,
        'The request for continued care meets medical necessity criteria and is approved as submitted.',
      ],
      receivedAt: now,
      unread: true,
      recordId: agentCase.recordId,
      patientName: snapshot.patientName,
      pages: 2,
      agentRead,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Seeded scenarios. Each one starts the prototype at a different point in the flow.
// ---------------------------------------------------------------------------

const ROSA_AUTH = 'AET-PA-0048217';
const ROSA_FAX_ID = 'msg-fax-rosa';
const NADIA_VM_ID = 'msg-vm-nadia';
const PRIYA_EMAIL_ID = 'msg-email-priya';

function seededCases(): AgentCase[] {
  return [
    {
      recordId: 'cpt-2',
      stage: 'draft_ready',
      round: 'initial',
      snapshot: {
        patientName: 'Owen Bradley',
        payerName: 'UnitedHealthcare',
        provider: 'Dana Whitfield PA-C',
        facility: 'Riverside Imaging',
        service: 'MRI of the knee',
        codes: '73721, 73560',
      },
      criteria: [
        { id: 'c0', label: 'Knee pain for 6 weeks or longer', met: true, evidence: 'Visit note 11/03 · history' },
        { id: 'c1', label: 'Conservative treatment tried first', met: true, evidence: 'PT progress summary · 8 visits over 6 weeks' },
        { id: 'c2', label: 'X-ray completed before MRI', met: true, evidence: 'X-ray report 10/21 · no fracture' },
        { id: 'c3', label: 'Exam suggests internal derangement', met: true, evidence: 'Visit note 11/03 · positive McMurray' },
      ],
      packet: ['Visit note 11/03', 'PT progress summary', 'X-ray report 10/21', 'UnitedHealthcare imaging request form'],
      portalId: 'uhc',
      submitStep: 0,
      outcome: { kind: 'approved', via: 'email' },
      live: false,
      events: [
        { id: 'cpt-2-e0', at: minutesAgo(26), text: "Picked up the order from Dana Whitfield PA-C's visit note" },
        { id: 'cpt-2-e1', at: minutesAgo(25), text: 'Matched 4 of 4 UnitedHealthcare imaging criteria to the chart' },
        { id: 'cpt-2-e2', at: minutesAgo(24), text: 'Drafted the request and packet' },
      ],
      updatedAt: minutesAgo(24),
    },
    {
      recordId: 'cpt-1',
      stage: 'approved',
      round: 'initial',
      snapshot: {
        patientName: 'Rosa Delgado',
        payerName: 'Aetna',
        provider: 'Marcus Hale MD',
        facility: 'Hale Orthopedics',
        service: 'Knee arthroscopy',
        codes: '29881',
      },
      criteria: [
        { id: 'c0', label: 'MRI confirms a meniscal tear', met: true, evidence: 'MRI report 10/14' },
        { id: 'c1', label: 'Mechanical symptoms documented', met: true, evidence: 'Visit note 10/28 · locking and catching' },
        { id: 'c2', label: 'Conservative treatment failed', met: true, evidence: 'PT discharge summary · 6 weeks' },
      ],
      packet: ['Visit note 10/28', 'MRI report 10/14', 'PT discharge summary', 'Aetna precertification form'],
      portalId: 'availity',
      submitStep: 4,
      reference: 'AET-R-4471902',
      outcome: { kind: 'approved', via: 'fax' },
      live: false,
      sourceId: ROSA_FAX_ID,
      patientNotice: 'drafted',
      events: [
        { id: 'cpt-1-e0', at: minutesAgo(60 * 27), text: 'You approved the draft' },
        { id: 'cpt-1-e1', at: minutesAgo(60 * 27 - 1), text: 'Submitted to Availity. Reference AET-R-4471902' },
        { id: 'cpt-1-e2', at: minutesAgo(60 * 3), text: 'Checked Availity. No decision yet' },
        { id: 'cpt-1-e3', at: minutesAgo(38), text: 'Read a fax from Aetna: approved', sourceId: ROSA_FAX_ID },
        { id: 'cpt-1-e4', at: minutesAgo(38), text: 'Recorded the authorization number, dates, and state' },
        { id: 'cpt-1-e5', at: minutesAgo(37), text: 'Drafted a text to Rosa about scheduling' },
      ],
      updatedAt: minutesAgo(37),
    },
    {
      recordId: 'cpt-3',
      stage: 'denied',
      round: 'initial',
      snapshot: {
        patientName: 'Nadia Frost',
        payerName: 'Cigna',
        provider: 'Marcus Hale MD',
        facility: 'MAIN OFFICE',
        service: 'Joint injection',
        codes: 'J1010, 20610',
      },
      criteria: [
        { id: 'c0', label: 'Diagnosis of knee osteoarthritis', met: true, evidence: 'Visit note 10/30 · assessment' },
        { id: 'c1', label: 'Pain limits daily activity', met: true, evidence: 'Visit note 10/30 · history' },
        { id: 'c2', label: 'Trial of oral anti-inflammatories', met: true, evidence: 'Visit note 10/02 · naproxen 500 mg, 4 weeks' },
      ],
      packet: ['Visit note 10/30', 'Visit note 10/02', 'Appeal letter', 'eviCore request form'],
      portalId: 'evicore',
      submitStep: 4,
      reference: 'EV-88213047',
      outcome: { kind: 'approved', via: 'fax' },
      live: false,
      sourceId: NADIA_VM_ID,
      denialReason: 'No documented trial of oral anti-inflammatory medication',
      recommendation:
        'The chart has it: naproxen was prescribed on 10/02 and stopped on 10/30 for lack of relief. That note was not in the first packet. An appeal with it attached answers the reviewer directly.',
      events: [
        { id: 'cpt-3-e0', at: minutesAgo(60 * 50), text: 'You approved the draft' },
        { id: 'cpt-3-e1', at: minutesAgo(60 * 50 - 1), text: 'Submitted to eviCore. Reference EV-88213047' },
        { id: 'cpt-3-e2', at: minutesAgo(80), text: 'Transcribed a voicemail from eviCore: not approved', sourceId: NADIA_VM_ID },
        { id: 'cpt-3-e3', at: minutesAgo(79), text: 'Found the missing documentation in the 10/02 visit note' },
      ],
      updatedAt: minutesAgo(79),
    },
    {
      recordId: 'cpt-5',
      stage: 'needs_info',
      round: 'initial',
      snapshot: {
        patientName: 'Priya Raman',
        payerName: 'Aetna',
        provider: 'Dana Whitfield PA-C',
        facility: 'Athelas Core Lab',
        service: 'Lab panel and imaging',
        codes: '85025, 80053, 75956',
      },
      criteria: [
        { id: 'c0', label: 'Orders signed by the ordering provider', met: true, evidence: 'Orders · Dana Whitfield PA-C' },
        { id: 'c1', label: 'Diagnosis supports each code', met: true, evidence: 'Visit note 11/12 · assessment' },
        { id: 'c2', label: 'Clinical notes support CPT 75956', met: false },
      ],
      packet: ['Visit note 11/12', 'Signed orders', 'Aetna precertification form'],
      portalId: 'availity',
      submitStep: 4,
      reference: 'AET-R-5521907',
      outcome: { kind: 'approved', via: 'portal' },
      live: false,
      sourceId: PRIYA_EMAIL_ID,
      missing: 'Clinical notes supporting CPT 75956',
      task: {
        id: 'agent-task-cpt-5',
        name: 'Add clinical notes supporting CPT 75956 for Priya Raman (Aetna asked)',
        assignedTo: 'Dana Whitfield PA-C',
      },
      events: [
        { id: 'cpt-5-e0', at: minutesAgo(60 * 22), text: 'Submitted to Availity. Reference AET-R-5521907' },
        { id: 'cpt-5-e1', at: minutesAgo(52), text: 'Read an email from Aetna: more information needed', sourceId: PRIYA_EMAIL_ID },
        { id: 'cpt-5-e2', at: minutesAgo(51), text: 'Sent a task to Dana Whitfield PA-C' },
      ],
      updatedAt: minutesAgo(51),
    },
  ];
}

function seededMessages(): CommMessage[] {
  const start = authDate(0);
  const end = authDate(90);
  return [
    {
      id: ROSA_FAX_ID,
      channel: 'fax',
      direction: 'in',
      from: 'Aetna Precertification',
      fromDetail: '(555) 010-0177',
      subject: 'Authorization approval: Rosa Delgado',
      preview: `Approved. Authorization ${ROSA_AUTH}.`,
      body: [
        'NOTICE OF APPROVAL',
        'Reference: AET-R-4471902',
        'Patient: Rosa Delgado',
        'Requesting provider: Marcus Hale MD',
        'Facility: Hale Orthopedics',
        'Service: Arthroscopy, knee, surgical (29881)',
        `Authorization number: ${ROSA_AUTH}`,
        `Valid: ${start} through ${end}`,
        'The requested service meets medical necessity criteria and is approved as submitted.',
      ],
      receivedAt: minutesAgo(38),
      unread: true,
      recordId: 'cpt-1',
      patientName: 'Rosa Delgado',
      pages: 2,
      agentRead: {
        decision: 'approved',
        summary: 'Aetna approved knee arthroscopy for Rosa Delgado.',
        fields: [
          { label: 'Decision', value: 'Approved' },
          { label: 'Authorization number', value: ROSA_AUTH },
          { label: 'Valid', value: `${start} to ${end}` },
          { label: 'Service', value: '29881' },
        ],
      },
    },
    {
      id: 'msg-fax-bulletin',
      channel: 'fax',
      direction: 'in',
      from: 'BCBS Provider Relations',
      fromDetail: '(555) 010-0121',
      subject: 'Provider bulletin: DME documentation',
      preview: 'Updated documentation checklist for knee orthoses.',
      body: [
        'PROVIDER BULLETIN',
        'Subject: Documentation for durable medical equipment requests',
        'Requests for knee orthoses must include the fitting note and the signed order.',
        'Requests received without both documents will be returned for more information.',
        'No action is needed for requests already approved.',
      ],
      receivedAt: minutesAgo(60 * 28),
      unread: false,
      pages: 1,
      agentRead: {
        decision: 'info',
        summary: 'General bulletin. Not about a specific authorization.',
        fields: [],
      },
    },
    {
      id: PRIYA_EMAIL_ID,
      channel: 'email',
      direction: 'in',
      from: 'Aetna Provider Services',
      fromDetail: 'priorauth@aetna-notices.example',
      subject: 'Additional information needed. Reference AET-R-5521907',
      preview: 'We need clinical notes to finish reviewing this request.',
      body: [
        'Reference: AET-R-5521907',
        'We are reviewing your prior authorization request for Priya Raman and need more information.',
        'Please send the ordering provider’s clinical notes supporting CPT 75956.',
        'If we do not receive them within 14 days, the request will be closed.',
        'You can upload documents in Availity or fax them to (555) 010-0177.',
      ],
      receivedAt: minutesAgo(52),
      unread: true,
      recordId: 'cpt-5',
      patientName: 'Priya Raman',
      agentRead: {
        decision: 'pended',
        summary: 'Aetna paused the review and asked for clinical notes.',
        fields: [
          { label: 'Decision', value: 'More information needed' },
          { label: 'Asked for', value: 'Clinical notes supporting CPT 75956' },
          { label: 'Respond by', value: authDate(14) },
        ],
      },
    },
    {
      id: 'msg-email-digest',
      channel: 'email',
      direction: 'in',
      from: 'Availity',
      fromDetail: 'notifications@availity.example',
      subject: 'Your weekly authorization summary',
      preview: '6 requests in review, 2 decisions this week.',
      body: [
        'Here is your weekly summary for Hale Orthopedics.',
        '6 requests are in review. 2 decisions were issued this week.',
        'Sign in to Availity to see the status of each request.',
      ],
      receivedAt: minutesAgo(60 * 30),
      unread: false,
      agentRead: {
        decision: 'info',
        summary: 'Weekly summary. No single authorization to update.',
        fields: [],
      },
    },
    {
      id: NADIA_VM_ID,
      channel: 'voicemail',
      direction: 'in',
      from: 'eviCore clinical review',
      fromDetail: '(555) 010-0163',
      preview: 'Request for Nadia Frost was not approved as submitted.',
      body: [
        'Hi, this message is for the authorization team at Hale Orthopedics.',
        'This is Maren with eviCore clinical review, calling about a request for Nadia Frost, case number EV-88213047, for a joint injection, codes J1010 and 20610.',
        'The request was not approved as submitted. The reviewer did not find documentation of a trial of oral anti-inflammatory medication.',
        'You can request a peer-to-peer within 14 days at 555-010-0163, option 2, or send an appeal with the missing documentation. Thank you.',
      ],
      receivedAt: minutesAgo(80),
      unread: true,
      recordId: 'cpt-3',
      patientName: 'Nadia Frost',
      durationSec: 47,
      agentRead: {
        decision: 'denied',
        summary: 'eviCore did not approve the joint injection for Nadia Frost.',
        fields: [
          { label: 'Decision', value: 'Not approved' },
          { label: 'Reason', value: 'No documented trial of oral anti-inflammatories' },
          { label: 'Peer-to-peer by', value: authDate(14) },
          { label: 'Case number', value: 'EV-88213047' },
        ],
      },
    },
    {
      id: 'msg-vm-marcus',
      channel: 'voicemail',
      direction: 'in',
      from: 'Marcus Thompson',
      fromDetail: '(555) 010-0188',
      preview: 'Asking whether more visits were approved.',
      body: [
        'Hi, this is Marcus Thompson. I have two physical therapy visits left and wanted to know if more were approved.',
        'You can call me back at this number. Thanks.',
      ],
      receivedAt: minutesAgo(60 * 25),
      unread: false,
      recordId: '9',
      patientName: 'Marcus Thompson',
      durationSec: 22,
      agentRead: {
        decision: 'info',
        summary: 'Patient is asking about an extension. No payer decision in this message.',
        fields: [],
      },
    },
    {
      id: 'msg-sms-marcus-1',
      channel: 'sms',
      direction: 'out',
      from: CLINIC.name,
      preview: 'Your next physical therapy visit is Thursday at 2:00 PM.',
      body: ['Hi Marcus, your next physical therapy visit is Thursday at 2:00 PM.'],
      receivedAt: minutesAgo(60 * 27),
      unread: false,
      recordId: '9',
      patientName: 'Marcus Thompson',
      threadId: 'Marcus Thompson',
      author: 'Jaime Mandela',
    },
    {
      id: 'msg-sms-marcus-2',
      channel: 'sms',
      direction: 'in',
      from: 'Marcus Thompson',
      preview: 'Thanks! Do I need a new approval for more visits?',
      body: ['Thanks! Do I need a new approval for more visits?'],
      receivedAt: minutesAgo(60 * 26),
      unread: true,
      recordId: '9',
      patientName: 'Marcus Thompson',
      threadId: 'Marcus Thompson',
    },
  ];
}

function seededRecordLog(): RecordUpdate[] {
  const blank = { authNumber: '', startDate: '', endDate: '' };
  return [
    { id: 'agent-seed-cpt-2', recordId: 'cpt-2', patch: blank, at: minutesAgo(26) },
    {
      id: 'agent-seed-cpt-1',
      recordId: 'cpt-1',
      patch: {
        authNumber: ROSA_AUTH,
        startDate: authDate(0),
        endDate: authDate(90),
        state: 'Authorized',
        status: 'Active',
        confidence: 'Confirmed',
      },
      note: `Approved by Aetna. Authorization ${ROSA_AUTH} recorded from a fax.`,
      at: minutesAgo(38),
    },
    {
      id: 'agent-seed-cpt-3',
      recordId: 'cpt-3',
      patch: blank,
      note: 'Not approved by eviCore (voicemail). Needs your decision.',
      at: minutesAgo(80),
    },
    {
      id: 'agent-seed-cpt-5',
      recordId: 'cpt-5',
      patch: blank,
      note: 'Aetna asked for clinical notes. Task sent to Dana Whitfield PA-C.',
      at: minutesAgo(52),
    },
  ];
}

function seededSmsDrafts(cases: AgentCase[]): Record<string, SmsDraft> {
  const rosa = cases.find((entry) => entry.recordId === 'cpt-1');
  return rosa ? { 'Rosa Delgado': { text: patientText(rosa), recordId: 'cpt-1' } } : {};
}

export function seedAgentData() {
  const cases = seededCases();
  return {
    cases: Object.fromEntries(cases.map((entry) => [entry.recordId, entry])) as Record<string, AgentCase>,
    messages: seededMessages(),
    recordLog: seededRecordLog(),
    smsDrafts: seededSmsDrafts(cases),
  };
}

export const SUBMIT_STEPS = 4;

export function submitStepLabels(agentCase: AgentCase): string[] {
  const portal = portalById(agentCase.portalId).name;
  return [
    `Signing in to ${portal}`,
    'Filling the request form from the chart',
    agentCase.run?.issue?.kind === 'clinical_question' || agentCase.run?.answers?.length
      ? `Answering clinical questions and attaching ${agentCase.packet.length} documents`
      : `Attaching ${agentCase.packet.length} documents`,
    'Submitting the request',
  ];
}
