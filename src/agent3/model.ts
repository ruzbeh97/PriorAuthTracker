import { watchPhrase } from '../agent/agentStore';
import { PACKET_DOCUMENTS, SETTINGS_PAYERS, firstName, portalById, settingsPayers } from '../agent/scripts';
import type { AgentCase, AgentEvent, AgentLevel, AgentSetup, AgentStage, AgentTeam, Interval } from '../agent/types';
import { coverageFor } from '../agent4/schedule';
import { EXPIRING_WITHIN_DAYS } from '../lifecycle';
import type { AuthRecord } from '../types';
import { formatAuthDate } from '../utils';

/** The two agents, keyed the same way as their settings. */
export type AgentId = keyof AgentTeam;

/** Who did something on a request: one of the agents, the authorizer, or someone outside the team. */
export type Actor = AgentId | 'you' | 'others';

export interface AgentProfile {
  id: AgentId;
  name: string;
  number: 1 | 2;
  variant: 'water' | 'flame';
  role: string;
}

export const AGENTS: Record<AgentId, AgentProfile> = {
  drafting: {
    id: 'drafting',
    name: 'Drafting agent',
    number: 1,
    variant: 'water',
    role: 'Matches payer criteria to the chart and builds the request and packet for you to approve.',
  },
  response: {
    id: 'response',
    name: 'Payer response agent',
    number: 2,
    variant: 'flame',
    role: "Waits for the payer's decision after a request is submitted, reads it, and updates the tracker.",
  },
};

export const AGENT_IDS: AgentId[] = ['drafting', 'response'];

export const ACTOR_LABEL: Record<Actor, string> = {
  drafting: AGENTS.drafting.name,
  response: AGENTS.response.name,
  you: 'You',
  others: 'Provider or patient',
};

/** Whose move a stage is. */
export type Turn = 'agent' | 'you' | 'others' | 'done' | 'watch';

export interface StageInfo {
  stage: AgentStage;
  /** The agent that holds a request while it is in this stage. */
  agent: AgentId;
  turn: Turn;
  label: string;
  short: string;
}

/** Every stage in the order a request moves through them. The first five belong to the drafting agent. */
export const STAGES: StageInfo[] = [
  { stage: 'assembling', agent: 'drafting', turn: 'agent', label: 'Building the packet', short: 'Building' },
  { stage: 'needs_info', agent: 'drafting', turn: 'others', label: 'Waiting on a provider', short: 'Waiting on provider' },
  { stage: 'draft_ready', agent: 'drafting', turn: 'you', label: 'Ready for your review', short: 'Ready for review' },
  { stage: 'submitting', agent: 'drafting', turn: 'agent', label: 'Submitting in the portal', short: 'Submitting' },
  { stage: 'blocked', agent: 'drafting', turn: 'you', label: 'Stopped, needs you', short: 'Stopped' },
  { stage: 'awaiting_payer', agent: 'response', turn: 'agent', label: 'Watching for the decision', short: 'Waiting on payer' },
  { stage: 'confirm_update', agent: 'response', turn: 'you', label: 'Approved, needs your confirmation', short: 'Confirm update' },
  { stage: 'denied', agent: 'response', turn: 'you', label: 'Denied, needs your call', short: 'Denied' },
  { stage: 'p2p_requested', agent: 'response', turn: 'others', label: 'Peer-to-peer requested', short: 'Peer-to-peer' },
  { stage: 'approved', agent: 'response', turn: 'done', label: 'Approved and recorded', short: 'Approved' },
  { stage: 'monitoring', agent: 'response', turn: 'watch', label: 'Watching utilization and end dates', short: 'Watching' },
];

/** Agent 6 only. It sits outside `STAGES`, so the versions without it list the stages they always had. */
export const EXTENSION_DUE: StageInfo = {
  stage: 'extension_due',
  agent: 'drafting',
  turn: 'you',
  label: 'Extension due',
  short: 'Extension due',
};

const STAGE_INFO = Object.fromEntries([...STAGES, EXTENSION_DUE].map((info) => [info.stage, info])) as Record<
  AgentStage,
  StageInfo
>;

export function stageInfo(stage: AgentStage): StageInfo {
  return STAGE_INFO[stage];
}

/** `extensionsDue` adds Agent 6's "Extension due" after the drafting agent's other stages. */
export function stagesOf(agent: AgentId, extensionsDue = false): StageInfo[] {
  const stages = STAGES.filter((info) => info.agent === agent);
  return extensionsDue && agent === EXTENSION_DUE.agent ? [...stages, EXTENSION_DUE] : stages;
}

/** A way to narrow an agent's requests: one stage, or a group of them that share whose move it is. */
export interface StageFilter {
  id: string;
  label: string;
  short: string;
  turn: Turn;
  stages: AgentStage[];
}

/**
 * Agent 6 groups the agents' stages by whose move it is, the way its agent list does. The response agent keeps
 * its own steps where only it moves the request, and calls a task out to anyone "Waiting on others".
 */
const GROUPED: Record<AgentId, Array<Omit<StageFilter, 'short'> & { short?: string }>> = {
  drafting: [
    { id: 'needs-you', label: 'Needs your decision', turn: 'you', stages: ['blocked', 'draft_ready', 'extension_due'] },
    { id: 'working', label: 'Agent working', turn: 'agent', stages: ['assembling', 'submitting'] },
    { id: 'waiting-others', label: 'Waiting on others', turn: 'others', stages: ['needs_info'] },
  ],
  response: [
    { id: 'needs-you', label: 'Needs your decision', turn: 'you', stages: ['confirm_update', 'denied'] },
    { id: 'working', label: 'Agent working', turn: 'agent', stages: ['awaiting_payer', 'monitoring'] },
    { id: 'waiting-others', label: 'Waiting on others', turn: 'others', stages: ['p2p_requested'] },
    { id: 'approved', label: 'Approved with next steps', turn: 'done', stages: ['approved'] },
  ],
};

export function filtersOf(agent: AgentId, extensionsDue = false, grouped = false): StageFilter[] {
  const stages = stagesOf(agent, extensionsDue);
  if (grouped) {
    const held = new Set(stages.map((info) => info.stage));
    return GROUPED[agent].map((group) => ({
      ...group,
      short: group.short ?? group.label,
      stages: group.stages.filter((stage) => held.has(stage)),
    }));
  }
  return stages.map((info) => ({ id: info.stage, label: info.label, short: info.short, turn: info.turn, stages: [info.stage] }));
}

/**
 * An approval needs an extension once every visit it has left is already booked, or once it ends
 * within two weeks. Approvals that don't count visits go by the end date alone.
 */
export function needsExtension(record: AuthRecord): boolean {
  const { tracksVisits, visitsLeft, daysLeft } = coverageFor(record);
  return (tracksVisits && visitsLeft <= record.visitsScheduled) || (daysLeft !== null && daysLeft <= EXPIRING_WITHIN_DAYS);
}

/** "24 of 24 visits used or booked. Ends 12/18/2026." */
function extensionDueLine(record: AuthRecord): string {
  const { tracksVisits, daysLeft } = coverageFor(record);
  const used = tracksVisits
    ? `${record.visitsCompleted + record.visitsScheduled} of ${record.visitsAuthorized} visits used or booked. `
    : '';
  const end = daysLeft === 0 ? 'today' : formatAuthDate(record.endDate, '');
  if (!end) return used.trim();
  return `${used}${daysLeft !== null && daysLeft < 0 ? `Ended ${end}` : `Ends ${end}`}.`;
}

/** Agent 6's view of a request: a watched approval that needs an extension is the authorizer's to ask for. */
export function withExtensionDue(agentCase: AgentCase, record: AuthRecord): AgentCase {
  if (agentCase.stage !== 'monitoring' || !needsExtension(record)) return agentCase;
  return { ...agentCase, stage: 'extension_due', extensionDue: extensionDueLine(record) };
}

export interface Phase {
  id: 'build' | 'review' | 'submit' | 'payer' | 'done';
  /** Matches the progress track on a request's page. */
  label: string;
  /** Plain-language name for the main page, where the count stands beside it. */
  title: string;
  /** Who moves a request through this phase. */
  owner: AgentId | 'you';
  /** The agent whose page lists the phase's requests. */
  agent: AgentId;
  stages: AgentStage[];
}

export const PHASES: Phase[] = [
  { id: 'build', label: 'Build', title: 'Being prepared', owner: 'drafting', agent: 'drafting', stages: ['assembling', 'needs_info'] },
  {
    id: 'review',
    label: 'Review',
    title: 'Ready for you',
    owner: 'you',
    agent: 'drafting',
    stages: ['draft_ready', 'extension_due'],
  },
  { id: 'submit', label: 'Submit', title: 'Being sent', owner: 'drafting', agent: 'drafting', stages: ['submitting', 'blocked'] },
  {
    id: 'payer',
    label: 'Payer',
    title: 'With the payer',
    owner: 'response',
    agent: 'response',
    stages: ['awaiting_payer', 'confirm_update', 'denied', 'p2p_requested'],
  },
  { id: 'done', label: 'Done', title: 'Approved', owner: 'response', agent: 'response', stages: ['approved'] },
];

/** Where a stage sits on the five-step track. Watched authorizations are past the end of it. */
export function phaseIndex(stage: AgentStage): number {
  const index = PHASES.findIndex((phase) => phase.stages.includes(stage));
  return index === -1 ? PHASES.length - 1 : index;
}

/** What the main page is showing. Kept by the tracker so a request's Back button returns to the same place. */
export type DashboardView =
  | { kind: 'home' }
  | {
      kind: 'agent';
      agent: AgentId;
      /** Stages the request list is narrowed to. */
      stages: AgentStage[] | null;
      /** Request whose progress is open beside the list. */
      selected: string | null;
      tab: 'requests' | 'activity';
    }
  | { kind: 'table' };

export type StageCounts = Record<AgentStage, number>;

export function countByStage(cases: AgentCase[]): StageCounts {
  const counts = Object.fromEntries(Object.keys(STAGE_INFO).map((stage) => [stage, 0])) as StageCounts;
  for (const agentCase of cases) counts[agentCase.stage] += 1;
  return counts;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** One line under a pipeline step: what is happening inside it. */
/**
 * `grouped` names a task out to anyone "waiting on others", for Agent 6. `withSends` counts the submissions the agent
 * is entering on the build step, for Agent 6's strip, which has no "Being sent" step.
 */
export function phaseNote(phase: Phase, counts: StageCounts, grouped = false, withSends = false): string {
  const notes: string[] = [];
  switch (phase.id) {
    case 'build':
      if (counts.assembling > 0) notes.push(`${counts.assembling} being drafted now`);
      if (withSends && counts.submitting > 0) notes.push(`${counts.submitting} being sent to the payer`);
      if (counts.needs_info > 0) notes.push(`${counts.needs_info} waiting on the provider for information`);
      return notes.join(' · ') || 'Nothing being prepared';
    case 'review':
      if (counts.draft_ready > 0) notes.push('Drafts waiting for your approval');
      if (counts.extension_due > 0) notes.push(`${plural(counts.extension_due, 'extension')} due`);
      return notes.join(' · ') || 'No drafts waiting';
    case 'submit':
      if (counts.submitting > 0) notes.push(`${counts.submitting} being entered in the payer portal`);
      if (counts.blocked > 0) notes.push(`${counts.blocked} stopped and need you`);
      return notes.join(' · ') || 'Nothing being sent';
    case 'payer': {
      const yours = counts.denied + counts.confirm_update;
      if (counts.awaiting_payer > 0) notes.push(`${counts.awaiting_payer} waiting for a decision`);
      if (yours > 0) notes.push(`${yours} need you`);
      if (counts.p2p_requested > 0) notes.push(`${counts.p2p_requested} ${grouped ? 'waiting on others' : 'peer-to-peer'}`);
      return notes.join(' · ') || 'Nothing with payers';
    }
    default:
      return 'Approved and saved to the tracker';
  }
}

const TURN_ORDER: Record<Turn, number> = { you: 0, agent: 1, others: 2, done: 3, watch: 4 };

/** Requests an agent holds, with the ones waiting on the authorizer first and the newest first within each group. */
export function casesOf(cases: AgentCase[], agent: AgentId): AgentCase[] {
  return cases
    .filter((agentCase) => stageInfo(agentCase.stage).agent === agent)
    .sort(
      (a, b) =>
        TURN_ORDER[stageInfo(a.stage).turn] - TURN_ORDER[stageInfo(b.stage).turn] ||
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    );
}

const URGENCY: Partial<Record<AgentStage, number>> = {
  blocked: 0,
  denied: 1,
  confirm_update: 2,
  extension_due: 3,
  draft_ready: 4,
};

/**
 * Requests waiting on the authorizer: stopped submissions and denials first, then approvals to
 * confirm, then extensions due, then drafts.
 */
export function needsYou(cases: AgentCase[]): AgentCase[] {
  return cases
    .filter((agentCase) => stageInfo(agentCase.stage).turn === 'you')
    .sort(
      (a, b) =>
        (URGENCY[a.stage] ?? 9) - (URGENCY[b.stage] ?? 9) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    );
}

export function waitingOnOthers(cases: AgentCase[]): AgentCase[] {
  return cases
    .filter((agentCase) => stageInfo(agentCase.stage).turn === 'others')
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** Requests an agent is moving right now, which is what the dashboard shows live. */
export function liveWork(cases: AgentCase[], agent: AgentId): AgentCase[] {
  return cases.filter((agentCase) =>
    agent === 'drafting'
      ? agentCase.stage === 'assembling' || agentCase.stage === 'submitting'
      : agentCase.stage === 'awaiting_payer' && agentCase.live,
  );
}

function draftingStatus(cases: AgentCase[], setup: AgentSetup, perPayer: boolean): string {
  const at = (stage: AgentStage) => cases.filter((agentCase) => agentCase.stage === stage);
  const submitting = at('submitting');
  const assembling = at('assembling');
  const blocked = at('blocked');
  const drafts = at('draft_ready');
  const due = at('extension_due');
  const waiting = at('needs_info');
  const lines: string[] = [];

  if (submitting.length > 0) {
    const [first] = submitting;
    lines.push(`I'm submitting ${first.snapshot.patientName}'s request in ${portalById(first.portalId).name}.`);
  }
  if (assembling.length > 0) {
    const [first] = assembling;
    lines.push(
      `I'm building ${first.snapshot.patientName}'s ${first.round === 'appeal' ? 'appeal' : 'packet'} from the chart.`,
    );
  }
  if (blocked.length > 0) {
    lines.push(
      blocked.length === 1
        ? `I stopped ${blocked[0].snapshot.patientName}'s submission and need you to step in.`
        : `I stopped ${blocked.length} submissions and need you to step in.`,
    );
  }
  if (drafts.length > 0) {
    lines.push(
      drafts.length === 1
        ? `${drafts[0].snapshot.patientName}'s draft is ready for your review.`
        : `${drafts.length} drafts are ready for your review.`,
    );
  }
  if (due.length > 0) {
    lines.push(
      due.length === 1
        ? `${due[0].snapshot.patientName}'s approval needs an extension. I'll draft it when you ask.`
        : `${due.length} approvals need an extension. I'll draft each one when you ask.`,
    );
  }
  if (waiting.length > 0) {
    const [first] = waiting;
    lines.push(
      waiting.length === 1
        ? `I'm waiting on ${first.task?.assignedTo ?? first.snapshot.provider} for ${first.snapshot.patientName}'s documentation.`
        : `I'm waiting on providers for ${waiting.length} requests.`,
    );
  }
  if (lines.length > 0) return lines.slice(0, 2).join(' ');
  if (perPayer) return "I'm caught up. I start the next draft when the next signed order comes in.";
  const trigger =
    setup.agents.drafting.startWhen === 'order_signed' ? 'an order is signed' : 'a request moves to Needs Authorization';
  return `I'm caught up. I start the next draft when ${trigger}.`;
}

function responseStatus(cases: AgentCase[], setup: AgentSetup): string {
  const at = (stage: AgentStage) => cases.filter((agentCase) => agentCase.stage === stage);
  const confirm = at('confirm_update');
  const denied = at('denied');
  const awaiting = at('awaiting_payer');
  const peer = at('p2p_requested');
  const watched = at('monitoring');
  const lines: string[] = [];

  if (confirm.length > 0) {
    const { payerName, patientName } = confirm[0].snapshot;
    lines.push(
      confirm.length === 1
        ? `${payerName} approved ${patientName}. Check what I read and I'll record it.`
        : `${confirm.length} approvals are waiting for you to confirm.`,
    );
  }
  if (denied.length > 0) {
    const { payerName, patientName } = denied[0].snapshot;
    lines.push(
      denied.length === 1
        ? `${payerName} didn't approve ${patientName}'s request. It needs your call.`
        : `${denied.length} denials need your call.`,
    );
  }
  if (awaiting.length > 0) {
    lines.push(
      `I'm watching ${plural(awaiting.length, 'request')} for a decision in ${watchPhrase(setup, 'the payer portals')}.`,
    );
  }
  if (peer.length > 0) {
    lines.push(
      peer.length === 1
        ? `${peer[0].snapshot.provider} has the peer-to-peer call for ${peer[0].snapshot.patientName}.`
        : `${peer.length} peer-to-peer reviews are with providers.`,
    );
  }
  if (lines.length > 0) return lines.slice(0, 2).join(' ');
  return watched.length > 0
    ? `Nothing is out with payers. I'm watching utilization on ${plural(watched.length, 'active authorization')}.`
    : 'Nothing is out with payers right now.';
}

/**
 * What an agent would say if asked how things are going, built from the requests it holds.
 * `perPayer` is for Agent 6, whose settings have no draft trigger to quote.
 */
export function statusLine(agent: AgentId, cases: AgentCase[], setup: AgentSetup, { perPayer = false }: { perPayer?: boolean } = {}): string {
  return agent === 'drafting' ? draftingStatus(cases, setup, perPayer) : responseStatus(cases, setup);
}

/**
 * What has to happen before a request moves again, and who does it. `plain` keeps the approved step
 * short, and says a watched approval needs nothing until it is flagged, as Agent 6 flags it.
 */
export function nextStep(
  agentCase: AgentCase,
  setup: AgentSetup,
  level: AgentLevel,
  { plain = false }: { plain?: boolean } = {},
): string {
  const { snapshot } = agentCase;
  const portal = portalById(agentCase.portalId).name;
  switch (agentCase.stage) {
    case 'assembling':
      return `Next, the ${agentCase.round === 'appeal' ? 'appeal' : 'draft'} comes to you for review.`;
    case 'needs_info':
      return `Next, ${agentCase.task?.assignedTo ?? snapshot.provider} adds the documentation and the drafting agent rebuilds the packet.`;
    case 'draft_ready':
      return level === 1
        ? `Next, you submit it in ${portal} and mark it submitted.`
        : `Next, you approve it and the drafting agent submits it in ${portal}.`;
    case 'submitting':
      return 'Next, the payer response agent takes over and watches for the decision.';
    case 'blocked':
      return agentCase.issue?.kind === 'clinical_question'
        ? `Next, you or ${snapshot.provider} give the ${agentCase.issue.measure} and the drafting agent finishes the saved draft.`
        : 'Next, you confirm the member ID and the drafting agent submits again.';
    case 'awaiting_payer':
      return `Next, ${snapshot.payerName} decides. The payer response agent is watching ${watchPhrase(setup, portal)}.`;
    case 'confirm_update':
      return 'Next, you confirm what the agent read and it is recorded on the tracker.';
    case 'denied':
      return 'Next, you choose an appeal or a peer-to-peer review.';
    case 'p2p_requested':
      return `Next, ${snapshot.provider} completes the peer-to-peer call.`;
    case 'approved':
      if (agentCase.patientNotice !== 'drafted') return 'Nothing is left to do on this request.';
      return plain
        ? `Next, send ${firstName(snapshot.patientName)} the scheduling text.`
        : `Next, you send ${firstName(snapshot.patientName)} the scheduling text the agent drafted.`;
    case 'extension_due':
      return 'Next, ask the drafting agent to draft the extension.';
    default:
      return plain
        ? 'No action required from you. The agent flags it when an extension is due.'
        : 'Next, the agent drafts an extension before visits or dates run out.';
  }
}

const CHECK_EVERY: Record<number, string> = { 1: 'every hour', 4: 'every 4 hours', 24: 'once a day' };

/** "Aetna and Cigna", or "4 payers" once the names would run long. */
function payersPhrase(payers: string[]): string {
  return payers.length <= 2 ? payers.join(' and ') : `${payers.length} payers`;
}

/** A document's name mid-sentence: "visit note", but "MRI report" keeps its capitals. */
function docPhrase(name: string): string {
  return /^[A-Z]{2}/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

function amount({ value, unit }: Interval): string {
  return `${value} ${value === 1 ? unit.slice(0, -1) : unit}`;
}

/** Agent 6's settings: a packet and timing for each payer, and instructions kept as a list. */
function perPayerFacts(agent: AgentId, setup: AgentSetup): string[] {
  const facts: string[] = [];
  if (agent === 'drafting') {
    const { packetByPayer, customDocuments, notes } = setup.agents.drafting;
    const docs = [
      ...PACKET_DOCUMENTS.map((name) => ({ key: name, name })),
      ...customDocuments.map((doc) => ({ key: doc.id, name: doc.name })),
    ];
    const lists = SETTINGS_PAYERS.map((payer) => packetByPayer[payer] ?? []);
    const common = docs.filter((doc) => lists.every((list) => list.includes(doc.key)));
    const more = SETTINGS_PAYERS.filter((_payer, index) => lists[index].length > common.length);
    if (common.length > 0) {
      const names = common.map((doc) => docPhrase(doc.name));
      facts.push(`Always adds ${names.length > 3 ? `${names.slice(0, 2).join(', ')}, and ${names.length - 2} more` : names.join(', ')}`);
    }
    if (more.length > 0) facts.push(`${common.length > 0 ? 'Adds more' : 'Adds documents'} for ${payersPhrase(more)}`);
    if (notes.length > 0) facts.push(`Follows ${plural(notes.length, 'written instruction')}`);
    return facts;
  }
  const { checkEvery, followUpAfter, timingByPayer, onApproval, notes } = setup.agents.response;
  const own = settingsPayers(setup.customPortals).filter((payer) => timingByPayer[payer]?.checkEvery || timingByPayer[payer]?.followUpAfter);
  facts.push(`Watches ${watchPhrase(setup, 'payer portals')}`);
  facts.push(`Checks portals ${checkEvery.value === 1 ? `every ${checkEvery.unit.slice(0, -1)}` : `every ${amount(checkEvery)}`}`);
  facts.push(`Follows up after ${amount(followUpAfter)}`);
  if (own.length > 0) facts.push(`Own timing for ${payersPhrase(own)}`);
  facts.push(onApproval === 'record' ? 'Records approvals on the tracker' : 'Asks you to confirm approvals');
  if (notes.length > 0) facts.push(`Follows ${plural(notes.length, 'written instruction')}`);
  return facts;
}

/** How an agent is set to behave, as short facts. The per-agent settings only apply on Level 2. */
export function settingsFacts(
  agent: AgentId,
  setup: AgentSetup,
  level: AgentLevel,
  { perPayer = false }: { perPayer?: boolean } = {},
): string[] {
  if (level !== 2) return [];
  if (perPayer) return perPayerFacts(agent, setup);
  const facts: string[] = [];
  if (agent === 'drafting') {
    const { startWhen, alwaysInclude, onMissing, instructions } = setup.agents.drafting;
    facts.push(
      `Starts when ${startWhen === 'order_signed' ? 'an order is signed' : 'a request moves to Needs Authorization'}`,
    );
    if (alwaysInclude.length > 0) facts.push(`Always adds ${alwaysInclude.join(', ').toLowerCase()}`);
    facts.push(
      onMissing === 'task_provider'
        ? 'Sends a task to the provider when the chart is missing something'
        : 'Asks you when the chart is missing something',
    );
    if (instructions.trim()) facts.push('Follows your written instructions');
    return facts;
  }
  const { checkEveryHours, followUpDays, onApproval, instructions } = setup.agents.response;
  facts.push(`Watches ${watchPhrase(setup, 'payer portals')}`);
  facts.push(`Checks portals ${CHECK_EVERY[checkEveryHours]}`);
  facts.push(`Follows up after ${followUpDays} business days`);
  facts.push(onApproval === 'record' ? 'Records approvals on the tracker' : 'Asks you to confirm approvals');
  if (instructions.trim()) facts.push('Follows your written instructions');
  return facts;
}

// Events carry no author, so the log's own wording decides whose line it is. Reading replies,
// checking portals, recording decisions, and texting the patient are the payer response agent's work.
const RESPONSE_EVENT =
  /^(Read an? |Checked |Transcribed |Recorded the authorization|Drafted the tracker update|Drafted a text|Texted |Watching |Requested the review)/;
const OTHERS_EVENT = / recorded the .+: |^Front desk added | added the documentation$| replied: /;
const CHAT_REPLY = /-chat-(ack|reply)$/;

export function actorOf(event: AgentEvent): Actor {
  if (event.byUser || event.text.startsWith('You ')) return 'you';
  if (OTHERS_EVENT.test(event.text)) return 'others';
  return RESPONSE_EVENT.test(event.text) ? 'response' : 'drafting';
}

/** Chat stays on the request's page. Everything else is part of the log. */
export function isLogEvent(event: AgentEvent): boolean {
  return !event.chat && !CHAT_REPLY.test(event.id);
}

export interface FeedItem {
  id: string;
  at: string;
  text: string;
  actor: Actor;
  sourceId?: string;
  /** Requests the line covers. One portal check logs the same line on every request it looked at. */
  cases: AgentCase[];
}

/** Every logged step across the given requests, newest first, with same-minute repeats folded into one line. */
export function buildFeed(cases: AgentCase[], actor?: Actor): FeedItem[] {
  const entries: Array<{ event: AgentEvent; agentCase: AgentCase; order: number; time: number; actor: Actor }> = [];
  for (const agentCase of cases) {
    agentCase.events.forEach((event, order) => {
      if (!isLogEvent(event)) return;
      const by = actorOf(event);
      if (actor && by !== actor) return;
      entries.push({ event, agentCase, order, time: Date.parse(event.at), actor: by });
    });
  }
  entries.sort((a, b) => b.time - a.time || b.order - a.order);

  const items: FeedItem[] = [];
  const repeats = new Map<string, FeedItem>();
  for (const entry of entries) {
    const key = `${entry.event.text}|${Math.floor(entry.time / 60_000)}`;
    const repeat = entry.event.sourceId ? undefined : repeats.get(key);
    if (repeat) {
      if (!repeat.cases.includes(entry.agentCase)) repeat.cases.push(entry.agentCase);
      continue;
    }
    const item: FeedItem = {
      id: `${entry.agentCase.recordId}:${entry.event.id}`,
      at: entry.event.at,
      text: entry.event.text,
      actor: entry.actor,
      sourceId: entry.event.sourceId,
      cases: [entry.agentCase],
    };
    items.push(item);
    if (!entry.event.sourceId) repeats.set(key, item);
  }
  return items;
}

function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

const DRAFTED_EVENT = /^Drafted the request|drafted the request$/;
const SUBMITTED_EVENT = /^(Appeal submitted|Submitted) to /;
const CHECKED_EVENT = /^Checked /;
/** A reply the agent read, which the log writes as the source, a colon, and the answer. */
const DECISION_EVENT = /^(Read an? |Transcribed |Checked )[^.]*: /;

/** What an agent got done since midnight, counted from its log: "3 drafts built · 1 submitted". */
export function todayLine(cases: AgentCase[], agent: AgentId): string {
  const since = startOfToday();
  const count = (pattern: RegExp) =>
    cases.reduce(
      (sum, agentCase) =>
        sum + agentCase.events.filter((event) => Date.parse(event.at) >= since && pattern.test(event.text)).length,
      0,
    );
  return agent === 'drafting'
    ? `${plural(count(DRAFTED_EVENT), 'draft')} built · ${count(SUBMITTED_EVENT)} submitted`
    : `${plural(count(CHECKED_EVENT), 'portal check')} · ${plural(count(DECISION_EVENT), 'decision')} read`;
}

/** "Today", "Yesterday", or a date, for grouping a log by day. */
export function dayLabel(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  const today = startOfToday();
  if (time >= today) return 'Today';
  if (time >= today - 86_400_000) return 'Yesterday';
  return new Date(time).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "Owen Bradley, Rosa Delgado, and 3 more" for a line that covers several requests. */
export function patientList(cases: AgentCase[], show = 2): string {
  const names = cases.map((agentCase) => agentCase.snapshot.patientName);
  if (names.length <= show) return names.join(' and ');
  return `${names.slice(0, show).join(', ')}, and ${names.length - show} more`;
}

/** What a draft is asking to send: an appeal, an extension, or a first request. */
export function draftName(agentCase: AgentCase): string {
  return agentCase.round === 'appeal' ? 'appeal' : agentCase.round === 'extension' ? 'extension request' : 'request';
}
