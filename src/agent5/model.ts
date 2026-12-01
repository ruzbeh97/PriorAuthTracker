import { watchPhrase } from '../agent/agentStore';
import { bucketFor, firstName, portalById, stageChip } from '../agent/scripts';
import type { AgentCase, AgentSetup, AgentStage, Criterion } from '../agent/types';
import { stageInfo, type AgentId } from '../agent3/model';
import type { AuthRecord } from '../types';
import { formatAuthDate } from '../utils';

/** The colour each agent carries on this page: water for drafting, flame for the payer's answer. */
export const AGENT_COLOR: Record<AgentId, string> = { drafting: '#2b8fe0', response: '#f0742b' };

/** The four colours of the agents' shared mark, for places that speak for both of them. */
export const MARK_COLORS: [string, string, string, string] = ['#c27023', '#2a9953', '#405bf2', '#ae42b0'];

/** Whose move a request is. The first four are the tracker's piles, and the last holds approvals the agent only watches. */
export type GroupId = 'needs-you' | 'working' | 'waiting-others' | 'resolved' | 'watching';

export type GroupTone = 'amber' | 'blue' | 'violet' | 'grey' | 'green' | 'plain';

export interface GroupInfo {
  id: GroupId;
  label: string;
  tone: GroupTone;
  /** What the group holds for each agent that has it. An agent without an entry never holds this group. */
  sub: Partial<Record<AgentId, string>>;
}

export const GROUPS: GroupInfo[] = [
  {
    id: 'needs-you',
    label: 'Needs your decision',
    tone: 'amber',
    sub: { drafting: 'Drafts to review and stopped submissions', response: 'Denials and approvals to confirm' },
  },
  {
    id: 'working',
    label: 'Agent working',
    tone: 'blue',
    sub: { drafting: 'Building packets and submitting', response: 'Checking on payer response' },
  },
  {
    id: 'waiting-others',
    label: 'Waiting on others',
    tone: 'grey',
    sub: { drafting: 'Tasks out to providers', response: 'Peer-to-peer calls with providers' },
  },
  { id: 'resolved', label: 'Resolved by agent', tone: 'green', sub: { response: 'Approved and recorded' } },
  {
    id: 'watching',
    label: 'Active approvals',
    tone: 'plain',
    sub: { response: 'Agent tracks visits used and end dates' },
  },
];

/** `agent6` folds the approvals the agent only watches into "Agent working". */
export function groupOf(stage: AgentStage, agent6 = false): GroupId {
  return bucketFor(stage) ?? (agent6 ? 'working' : 'watching');
}

/** Agent 6's wording: the drafting agent's decisions include extensions, and a task can go out to anyone. */
const AGENT6_SUB: Partial<Record<GroupId, Partial<Record<AgentId, string>>>> = {
  working: { response: 'Checking on payer response and tracking active approvals' },
  'needs-you': { drafting: 'Drafts to review, stopped submissions and extensions due' },
  'waiting-others': { response: 'Tasks out to providers and others' },
};

/** Agent 6's colours: blue for your decisions, violet where the agent works, and amber where others hold the request. */
const AGENT6_TONE: Partial<Record<GroupId, GroupTone>> = {
  'needs-you': 'blue',
  working: 'violet',
  'waiting-others': 'amber',
};

/** Agent 6 names the response agent's approved group the way its dashboard does. */
const AGENT6_LABEL: Partial<Record<GroupId, string>> = { resolved: 'Approved with next steps' };

export function groupsOf(agent: AgentId, agent6 = false): GroupInfo[] {
  const groups = GROUPS.filter((group) => group.sub[agent] !== undefined);
  if (!agent6) return groups;
  return groups.filter((group) => group.id !== 'watching').map((group) => {
    const sub = AGENT6_SUB[group.id]?.[agent];
    const named = { ...group, label: AGENT6_LABEL[group.id] ?? group.label, tone: AGENT6_TONE[group.id] ?? group.tone };
    return sub ? { ...named, sub: { ...group.sub, [agent]: sub } } : named;
  });
}

/** A request with the authorization it belongs to, which is what one table row shows. */
export interface Row {
  record: AuthRecord;
  agentCase: AgentCase;
}

const URGENCY: Partial<Record<AgentStage, number>> = {
  blocked: 0,
  denied: 1,
  confirm_update: 2,
  extension_due: 3,
  draft_ready: 4,
};

/** A request held where it was opened, so acting on it does not move it out from under the authorizer. */
export interface Pinned {
  recordId: string;
  stage: AgentStage;
}

/** The stage that decides a request's agent and group: the one it was opened at, while it stays open. */
export function placeOf(agentCase: AgentCase, pinned: Pinned | null = null): AgentStage {
  return pinned?.recordId === agentCase.recordId ? pinned.stage : agentCase.stage;
}

/** One agent's rows in one group: the most pressing first where they wait on the authorizer, then the newest. */
export function rowsIn(rows: Row[], agent: AgentId, group: GroupId, agent6 = false, pinned: Pinned | null = null): Row[] {
  return rows
    .filter(({ agentCase }) => {
      const place = placeOf(agentCase, pinned);
      return stageInfo(place).agent === agent && groupOf(place, agent6) === group;
    })
    .sort(
      (a, b) =>
        (URGENCY[a.agentCase.stage] ?? 9) - (URGENCY[b.agentCase.stage] ?? 9) ||
        Date.parse(b.agentCase.updatedAt) - Date.parse(a.agentCase.updatedAt),
    );
}

export function matches(row: Row, query: string): boolean {
  const terms = query.trim().toLowerCase();
  if (!terms) return true;
  const { record, agentCase } = row;
  return [
    record.patient.name,
    record.payer.name,
    agentCase.snapshot.service,
    agentCase.snapshot.codes,
    record.authNumber,
    record.assignedTo,
    stageChip(agentCase).label,
  ].some((value) => value.toLowerCase().includes(terms));
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export interface AgentStats {
  /** Requests the agent has finished its part of. */
  worked: number;
  /** Requests the agent is moving, or that wait on a provider. */
  queue: number;
  /** Requests waiting on the authorizer. */
  review: number;
  /** Approvals the agent only keeps an eye on. */
  watching: number;
  total: number;
  /** Share of `total` that is finished, as a whole percent. */
  completion: number;
  /** True while the agent is moving at least one request itself. */
  running: boolean;
}

export function agentStats(cases: AgentCase[], agent: AgentId): AgentStats {
  const held = cases.filter((agentCase) => stageInfo(agentCase.stage).agent === agent);
  const count = (group: GroupId) => held.filter((agentCase) => groupOf(agentCase.stage) === group).length;
  const review = count('needs-you');
  const queue = count('working') + count('waiting-others');
  // The drafting agent's part ends when a request is submitted, so its finished work is what the
  // payer response agent holds now. Approvals that were already active were never drafted here.
  const worked =
    agent === 'drafting'
      ? cases.filter((agentCase) => stageInfo(agentCase.stage).agent === 'response' && agentCase.stage !== 'monitoring').length
      : count('resolved');
  const total = worked + queue + review;
  return {
    worked,
    queue,
    review,
    watching: count('watching'),
    total,
    completion: total > 0 ? Math.round((worked / total) * 100) : 0,
    running: count('working') > 0,
  };
}

export interface HomeStats {
  review: number;
  /** Requests the agents are taking to an answer, which leaves out approvals they only watch. */
  tracked: number;
  approved: number;
  completion: number;
}

export function homeStats(cases: AgentCase[]): HomeStats {
  const tracked = cases.filter((agentCase) => agentCase.stage !== 'monitoring');
  const approved = tracked.filter((agentCase) => agentCase.stage === 'approved').length;
  return {
    review: tracked.filter((agentCase) => groupOf(agentCase.stage) === 'needs-you').length,
    tracked: tracked.length,
    approved,
    completion: tracked.length > 0 ? Math.round((approved / tracked.length) * 100) : 0,
  };
}

// Minutes a person would spend on a step the agents logged. These are estimates for the prototype.
const MINUTES_PER_STEP: Array<[RegExp, number]> = [
  [/^Matched .*criteria/, 6],
  [/^Drafted the (request|appeal|extension)/, 10],
  [/^(Appeal submitted|Submitted) to /, 8],
  [/^Checked /, 2],
  [/^(Read an? |Transcribed )/, 3],
  [/^Recorded /, 3],
  [/^Drafted (a text|the tracker update)/, 1],
];

/** Time the agents' logged steps would have taken by hand. */
export function minutesSaved(cases: AgentCase[]): number {
  let minutes = 0;
  for (const agentCase of cases) {
    for (const event of agentCase.events) {
      if (event.byUser || event.chat) continue;
      minutes += MINUTES_PER_STEP.find(([pattern]) => pattern.test(event.text))?.[1] ?? 0;
    }
  }
  return minutes;
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** A service name for the middle of a sentence: "Physical therapy visits" loses its capital, and "MRI of the knee" keeps it. */
export function inSentence(service: string): string {
  const [first = ''] = service.split(' ');
  if (first.length > 1 && first === first.toUpperCase()) return service;
  return service.charAt(0).toLowerCase() + service.slice(1);
}

/** What a round of work on a request is called in a sentence. */
export function roundName(agentCase: AgentCase): string {
  return agentCase.round === 'appeal' ? 'appeal' : agentCase.round === 'extension' ? 'extension request' : 'request';
}

/** "Where things stand" for one request, a sentence or two per paragraph. */
export function standing(row: Row, criteria: Criterion[], setup: AgentSetup): string[] {
  const { agentCase, record } = row;
  const { snapshot } = agentCase;
  const portal = portalById(agentCase.portalId).name;
  const what = roundName(agentCase);
  const service = inSentence(snapshot.service);
  const reference = agentCase.reference ? ` (reference ${agentCase.reference})` : '';

  switch (agentCase.stage) {
    case 'assembling':
      if (agentCase.round === 'appeal') return ['The drafting agent is writing the appeal and attaching the missing note.'];
      if (agentCase.round === 'extension') return ['The drafting agent is drafting the extension request from the chart.'];
      return [`The drafting agent is reading the chart and matching ${snapshot.payerName} criteria to it.`];
    case 'needs_info': {
      const lines = [`The request is on hold. Missing: ${agentCase.missing ?? 'documentation'}.`];
      if (agentCase.task) lines.push(`The drafting agent sent a task to ${agentCase.task.assignedTo}: ${agentCase.task.name}.`);
      return lines;
    }
    case 'draft_ready': {
      const met = criteria.filter((entry) => entry.met).length;
      const unmet = criteria.length - met;
      const drafted =
        agentCase.round === 'appeal'
          ? 'The drafting agent wrote the appeal and attached the missing note.'
          : `The drafting agent matched ${met} of ${criteria.length} ${snapshot.payerName} criteria to the chart and drafted the ${what} and packet for the ${service}.`;
      return [
        `${drafted} The packet has ${plural(agentCase.packet.length, 'document')}.${
          unmet > 0 ? ` ${plural(unmet, 'criterion is', 'criteria are')} not met.` : ''
        } Nothing has been sent.`,
      ];
    }
    case 'submitting':
      return [`The drafting agent is submitting the ${what} in ${portal}.`];
    case 'blocked':
      return [
        agentCase.issue?.kind === 'clinical_question'
          ? `The drafting agent paused before submitting. ${portal} needs a ${agentCase.issue.measure} and the chart does not have one.`
          : `The drafting agent stopped before submitting. ${portal} cannot find the member ID on file.`,
        `The ${what} is saved as a draft in ${portal}. Nothing was submitted.`,
      ];
    case 'awaiting_payer':
      return [
        `The ${what} was submitted to ${portal}${reference}. The payer response agent is checking ${watchPhrase(setup, portal)} for the answer.`,
      ];
    case 'confirm_update':
      return [
        `${snapshot.payerName} approved the ${what}. The payer response agent read the reply and drafted the tracker update. Nothing is on the tracker yet.`,
      ];
    case 'denied': {
      const lines = [
        `${snapshot.payerName} did not approve the ${what}${reference}. The payer's reason: ${agentCase.denialReason ?? 'not given'}.`,
      ];
      if (agentCase.recommendation) lines.push(agentCase.recommendation);
      return lines;
    }
    case 'p2p_requested':
      return [
        `A peer-to-peer review was requested.${agentCase.task ? ` Task sent to ${agentCase.task.assignedTo}: ${agentCase.task.name}.` : ''}`,
      ];
    case 'approved': {
      const first = firstName(snapshot.patientName);
      const recorded = record.authNumber
        ? `Authorization ${record.authNumber} is recorded for ${formatAuthDate(record.startDate, '--')} to ${formatAuthDate(record.endDate, '--')}.`
        : 'The agent is recording the authorization.';
      const notice: Record<NonNullable<AgentCase['patientNotice']>, string> = {
        drafted: `A text to ${first} about scheduling is drafted and waiting for you.`,
        sent: `${first} was texted about scheduling and has not replied yet.`,
        replied: `${first} replied and is ready to schedule.`,
        scheduled: 'The request was moved to Ready To Schedule.',
      };
      const lines = [`${snapshot.payerName} approved the ${what}. ${recorded}`];
      if (agentCase.patientNotice) lines.push(notice[agentCase.patientNotice]);
      return lines;
    }
    default: {
      const used = record.visitsCompleted + record.visitsScheduled;
      const dates = `${formatAuthDate(record.startDate, '--')} to ${formatAuthDate(record.endDate, '--')}`;
      return [
        `This approval is active${record.authNumber ? ` under ${record.authNumber}` : ''}, valid ${dates}.${
          record.visitsAuthorized > 0 ? ` ${used} of ${record.visitsAuthorized} visits are used or booked.` : ''
        }`,
      ];
    }
  }
}

/** "Next, you approve it." reads as "You approve it." under a heading that already says what it is. */
export function afterNext(text: string): string {
  const rest = text.replace(/^Next,\s*/, '');
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
