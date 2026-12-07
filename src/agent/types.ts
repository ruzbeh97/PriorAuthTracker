import type { AuthRecord } from '../types';
import type { UploadedFile } from '../cart/documents';

/** Channels that live in the communication bar. */
export type Channel = 'email' | 'fax' | 'sms' | 'voicemail';

/** Where a payer answer can come from. The portal has no inbox, so it is not a Channel. */
export type SourceChannel = Channel | 'portal';

export type Decision = 'approved' | 'denied' | 'pended' | 'info';

export interface AgentRead {
  decision: Decision;
  summary: string;
  fields: Array<{ label: string; value: string }>;
  /** Agent 6.1: labels of the fields a person corrected, so the reading says which parts are theirs. */
  corrected?: string[];
}

export interface CommMessage {
  id: string;
  channel: Channel;
  direction: 'in' | 'out';
  from: string;
  /** Email address, fax number, or phone number of the sender. */
  fromDetail?: string;
  subject?: string;
  preview: string;
  /** Paragraphs of an email, lines of a fax letter, or a voicemail transcript. */
  body: string[];
  receivedAt: string;
  unread: boolean;
  /** Authorization the agent matched this message to. */
  recordId?: string;
  patientName?: string;
  pages?: number;
  durationSec?: number;
  attachments?: string[];
  agentRead?: AgentRead;
  /** Patient text threads are keyed by patient name. */
  threadId?: string;
  author?: string;
}

export type AgentStage =
  | 'assembling'
  | 'needs_info'
  | 'draft_ready'
  | 'submitting'
  | 'awaiting_payer'
  | 'approved'
  | 'denied'
  | 'p2p_requested'
  | 'blocked'
  | 'confirm_update'
  | 'monitoring'
  /**
   * A watched approval that is running out, as Agent 6 shows it. The store never moves a request here:
   * the views put a `monitoring` request in this stage when the tracker record says it needs an extension.
   */
  | 'extension_due';

/**
 * How much the agent does without asking. 1 drafts and suggests, 2 submits after approval,
 * 3 submits on its own when every criterion is met.
 */
export type AgentLevel = 1 | 2 | 3;

/**
 * Something the portal raised mid-submission that the agent will not work around on its own.
 * A member ID mismatch is the common one: guessing at coverage files the request under the wrong person.
 */
export interface MemberIssue {
  kind: 'member_not_found';
  /** Submit step the agent stops on. */
  step: number;
  /** The portal's error, word for word. */
  portalMessage: string;
  triedId: string;
  /** What a name and date of birth search turned up instead. */
  foundId: string;
  foundPlan: string;
  coverageStart: string;
}

/** One answer on a payer's clinical questionnaire, and where in the chart it came from. */
export interface PortalAnswer {
  question: string;
  answer: string;
  source: string;
}

/**
 * A required clinical question the chart can't answer. The agent won't guess: every answer is
 * an attestation the payer can audit against the record.
 */
export interface QuestionIssue {
  kind: 'clinical_question';
  step: number;
  portalMessage: string;
  /** Questions the agent answered from the chart before reaching the one it couldn't. */
  answered: PortalAnswer[];
  question: string;
  /** Short name of what is missing, like "QuickDASH score". */
  measure: string;
  /** Where the agent looked. */
  checked: string[];
  /** What happens if the request goes in without the answer. */
  fallback: string;
  /** What the provider's task comes back with in the prototype. */
  providerAnswer: string;
}

export type PortalIssue = MemberIssue | QuestionIssue;

/** One browser session the agent ran in a payer portal, kept so it can be replayed. */
export interface AgentRun {
  id: string;
  attempt: number;
  startedAt: string;
  /** Paced sessions move at a speed a person can follow in the agent's browser. */
  paced: boolean;
  /** The member ID the agent searched with, which is the record's at the time. */
  memberId?: string;
  packet: string[];
  reference: string;
  issue?: PortalIssue;
  /** Clinical questionnaire answers the agent fills in. */
  answers?: PortalAnswer[];
  endedAt?: string;
  result?: 'submitted' | 'stopped';
}

/** How the tracker groups cases for the scorecards. */
export type AgentBucket = 'needs-you' | 'working' | 'waiting-others' | 'resolved';

export interface Criterion {
  id: string;
  label: string;
  met: boolean;
  /** Where in the chart the agent found support. */
  evidence?: string;
  /** Payer policy unless the clinic added the rule for this payer. */
  source?: 'payer' | 'clinic';
}

export interface AgentEvent {
  id: string;
  at: string;
  text: string;
  /** Message the event is based on, so the authorizer can open the original. */
  sourceId?: string;
  byUser?: boolean;
  /** Typed in the agent chat, as opposed to logged from a button. */
  chat?: boolean;
  /** File names attached to a chat message. */
  files?: string[];
}

export type Outcome =
  | { kind: 'approved'; via: SourceChannel }
  | { kind: 'denied'; via: SourceChannel; reason: string }
  | { kind: 'pended'; via: SourceChannel; ask: string };

export interface CaseSnapshot {
  patientName: string;
  payerName: string;
  provider: string;
  facility: string;
  /** Plain description of what is being authorized. */
  service: string;
  codes: string;
}

export interface AgentTask {
  id: string;
  name: string;
  assignedTo: string;
}

/** More visits and a later end date on an approval that is running out. */
export interface ExtensionRequest {
  /** Visits asked for on top of the ones already approved. */
  visits: number;
  /** Visits approved so far, so the answer can be recorded as a new total. */
  visitsAuthorized: number;
  visitsUsed: number;
  /** End date asked for, in the tracker's date format. */
  endDate: string;
  /** Set once the payer says yes and the tracker is updated. */
  approvedAt?: string;
}

/** A choice the authorizer made on something the agent flagged, so the flag stays down. */
export interface HandledFlag {
  /** Stage the request was in. The choice stops applying once the request moves on. */
  stage: AgentStage;
  at: string;
  /** Where things stand now, in one line. Shown in place of the flag. */
  note: string;
}

export interface AgentCase {
  recordId: string;
  stage: AgentStage;
  round: 'initial' | 'appeal' | 'extension';
  snapshot: CaseSnapshot;
  criteria: Criterion[];
  packet: string[];
  /** Note from the last send-back, applied to the packet when assembling finishes. */
  revisionNote?: string;
  /** Packet item added from the latest send-back, so the review card can mark it. */
  packetAdded?: string;
  /** Portal the request goes to, which is not always the payer on the card. */
  portalId: string;
  submitStep: number;
  reference?: string;
  /** What the payer says when a submission made in this session is answered. */
  outcome: Outcome;
  /** Only requests submitted in this session get a simulated reply. */
  live: boolean;
  /**
   * Set on a request whose payer takes its usual days, so no reply comes back within the session
   * unless one is asked for. The requests seeded for a busy day carry it.
   */
  slowPayer?: boolean;
  /** What is missing, from the agent's own check or from the payer. */
  missing?: string;
  denialReason?: string;
  recommendation?: string;
  task?: AgentTask;
  /** Message the latest payer answer came from. */
  sourceId?: string;
  /** Set when the answer came from polling the portal instead of an inbox. */
  portalSourceAt?: string;
  patientNotice?: 'drafted' | 'sent' | 'replied' | 'scheduled';
  /** Logged when the current round of assembling finishes. */
  nextEvent?: string;
  /** Waits for the next submission, or is the reason the agent stopped when the stage is blocked. */
  issue?: PortalIssue;
  /** Member ID confirmed by a person after the portal could not find the one on file. */
  memberId?: string;
  /** Clinical questionnaire answers, once a person has filled the one the chart couldn't. */
  answers?: PortalAnswer[];
  /** The portal session in progress. */
  run?: AgentRun;
  recordings?: AgentRun[];
  /** Files the authorizer attached in the agent chat. They join the chart for this session only. */
  uploads?: UploadedFile[];
  /** Attached files the agent adds to the packet when the current round of assembling finishes. */
  pendingFiles?: string[];
  /** Tracker update the agent read from a reply, held until a person confirms it. */
  proposed?: { patch: RecordPatch; note: string };
  /** What an extension round asks for. Kept after approval so the result can be shown. */
  extension?: ExtensionRequest;
  /** Why the approval needs an extension, from the tracker record. Set only alongside the `extension_due` stage. */
  extensionDue?: string;
  /**
   * Agent 6.1: lines the authorizer rewrote in a document the agent drafted, keyed by document id, section and
   * line. They replace the agent's wording wherever the draft is shown, and are dropped when it is redrafted.
   */
  draftEdits?: Record<string, string>;
  /** Set when the authorizer has dealt with something the agent flagged at this stage. */
  handled?: HandledFlag;
  /** A task routed on the authorizer's say-so, alongside the agent's own `task`. */
  sideTask?: AgentTask;
  /** When the next booked visit is, ready for a sentence: "on Tue, Dec 1" or "tomorrow". Only Agent 4 fills this in. */
  bookedVisit?: string;
  events: AgentEvent[];
  updatedAt: string;
}

export type RecordPatch = Partial<
  Pick<
    AuthRecord,
    'authNumber' | 'startDate' | 'endDate' | 'state' | 'status' | 'confidence' | 'visitsAuthorized' | 'memberId'
  >
>;

/** An edit the agent makes to a tracker record, replayed by the tracker in order. */
export interface RecordUpdate {
  id: string;
  recordId: string;
  patch: RecordPatch;
  /** Written to the record's notes and activity as the agent. */
  note?: string;
  /** The agent that made the update. The payer response agent unless it says otherwise. */
  by?: 'drafting' | 'response';
  at: string;
}

export type TimeUnit = 'minutes' | 'hours' | 'days';

/** A length of time the clinic typed: "4 hours", "30 minutes". */
export interface Interval {
  value: number;
  unit: TimeUnit;
}

/** One payer's timing where it differs from the agent's defaults. A missing field uses the default. */
export interface PayerTiming {
  checkEvery?: Interval;
  followUpAfter?: Interval;
}

/** One instruction the clinic gave an agent, kept as its own line so it can be edited or deleted. */
export interface AgentNote {
  id: string;
  text: string;
}

/** The agent that watches for the payer's answer once a request is submitted. */
export interface ResponseAgentSettings {
  channels: SourceChannel[];
  /** Hours between portal checks. */
  checkEveryHours: 1 | 4 | 24;
  /** Business days without a decision before the agent follows up with the payer. */
  followUpDays: 3 | 5 | 7;
  onApproval: 'record' | 'confirm';
  /** Free-text instructions from the clinic, followed on top of the settings. */
  instructions: string;
  /** Agent 6: how often to check the portals, as the clinic typed it. */
  checkEvery: Interval;
  /** Agent 6: how long without a decision before following up with the payer. */
  followUpAfter: Interval;
  /** Agent 6: payers whose timing differs from the defaults, keyed by payer name. */
  timingByPayer: Record<string, PayerTiming>;
  /** Agent 6: the instructions as separate lines. `instructions` holds the same lines joined. */
  notes: AgentNote[];
}

/** The agent that builds the request and packet. */
export interface DraftingAgentSettings {
  startWhen: 'order_signed' | 'needs_auth';
  /** Documents added to every packet when the chart has them. */
  alwaysInclude: string[];
  onMissing: 'task_provider' | 'ask_me';
  instructions: string;
  /**
   * Agent 6: the documents added to each payer's packets, keyed by payer name. A built-in document is
   * listed by its name, one the clinic described by its id.
   */
  packetByPayer: Record<string, string[]>;
  /** Agent 6: document types the clinic described in its own words, for the agent to look for in the chart. */
  customDocuments: CustomDocument[];
  notes: AgentNote[];
}

export interface CustomDocument {
  id: string;
  /** The short name the agent gave it. */
  name: string;
  /** What the clinic wrote, which is what the agent matches against the chart. */
  description: string;
}

export interface AgentTeam {
  response: ResponseAgentSettings;
  drafting: DraftingAgentSettings;
}

export interface CustomPortal {
  id: string;
  name: string;
  url: string;
  /** Payers the portal reaches, as the clinic typed them. */
  covers: string;
}

export interface AgentSetup {
  emailAddress: string;
  emailConnected: boolean;
  /** Ids of the portals with a saved sign-in. */
  portals: string[];
  /** Web addresses the clinic set for portals, keyed by portal id. A built-in portal without one uses its own. */
  portalUrls: Record<string, string>;
  /** Portals the clinic added beyond the built-in ones. */
  customPortals: CustomPortal[];
  /** Agent 6's demo connections that start out broken (see `BROKEN_CONNECTIONS`), once someone has reconnected them. */
  reconnected: string[];
  complete: boolean;
  tutorialSeen: boolean;
  /** Requirements the clinic has learned for a payer, keyed by payer name. */
  payerRules: Record<string, string[]>;
  level: AgentLevel;
  /** How the two Level 2 agents behave. */
  agents: AgentTeam;
  /** Shows the agents' characters on the tracker's "Needs your decision" and "Agent working" cards. */
  showCharacter: boolean;
}

export interface AgentToast {
  id: string;
  title: string;
  detail: string;
  recordId?: string;
  sourceId?: string;
}

export interface SmsDraft {
  text: string;
  recordId: string;
}

export interface AgentState {
  setup: AgentSetup;
  cases: Record<string, AgentCase>;
  messages: CommMessage[];
  smsDrafts: Record<string, SmsDraft>;
  /** Threads where a patient reply is on its way, keyed to when the text was sent. */
  smsPending: Record<string, string>;
  recordLog: RecordUpdate[];
  toasts: AgentToast[];
  comm: { open: boolean; channel: Channel; messageId: string | null; threadId: string | null };
  /** `agent` picks which of the two agents the Agents step opens on. */
  setupModal: { open: boolean; step: number; agent?: keyof AgentTeam };
  tutorial: { active: boolean; step: number };
  /** A request to open a record in the tracker, cleared once the tracker applies it. */
  focus: { recordId: string } | null;
  openRecordId: string | null;
  filter: AgentBucket | null;
  /** Bumped when the demo data is reseeded, so the tracker starts from clean records. */
  epoch: number;
  /** True while the demo's busy day is on, which adds requests that need the authorizer. Agent 4.2 offers it, and Agent 6 always has it. */
  busyDay: boolean;
  /** True when the busy day carries Agent 6's ten extra requests: stopped submissions, approvals to confirm, and peer-to-peer reviews. */
  busyFull: boolean;
}
