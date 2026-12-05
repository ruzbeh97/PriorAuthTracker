import { useMemo } from 'react';
import { autoSubmits, criteriaWithRules, useAgent } from '../agent/agentStore';
import { caseSummary, firstName, portalById, stageChip, type ChipTone } from '../agent/scripts';
import type { AgentCase, AgentLevel, AgentSetup, AgentStage, Criterion } from '../agent/types';
import { oneAgent } from '../agent/voice';
import { nextStep, withExtensionDue } from '../agent3/model';
import { afterNext, plural, type Row } from '../agent5/model';
import type { AuthRecord } from '../types';

// Agent 7 has one agent. Agent 6 sorts a request by which of two agents holds it; here a request is
// only ever in one of four places, named for who has the next move.

/** Where a request sits on an Agent 7 home. */
export type Section = 'needs' | 'progress' | 'done' | 'watching';

/** The kinds of decision that wait on the authorizer, most pressing first. */
export type Kind = 'stopped' | 'denied' | 'confirm' | 'extension' | 'draft' | 'patient';

/** Who a request in progress is waiting on. */
export type Holder = 'agent' | 'payer' | 'others' | 'patient';

/** Which half of the work a request is in: getting it sent, or dealing with what came back. */
export type Desk = 'send' | 'back';

export interface Item extends Row {
  id: string;
  section: Section;
  /** Set when the request waits on the authorizer. */
  kind: Kind | null;
  /** Set when the request is in progress. */
  holder: Holder | null;
  desk: Desk;
  /** The payer's criteria with the clinic's own rules counted in. */
  criteria: Criterion[];
}

export const KINDS: Kind[] = ['stopped', 'denied', 'confirm', 'extension', 'draft', 'patient'];

export const KIND_INFO: Record<Kind, { label: string; one: string; many: string; chip: string }> = {
  stopped: { label: 'Stopped submissions', one: 'stopped submission', many: 'stopped submissions', chip: 'Stopped' },
  denied: { label: 'Denials', one: 'denial', many: 'denials', chip: 'Denied' },
  confirm: { label: 'Approvals to confirm', one: 'approval to confirm', many: 'approvals to confirm', chip: 'Confirm' },
  extension: { label: 'Extensions due', one: 'extension due', many: 'extensions due', chip: 'Extension' },
  draft: { label: 'Drafts to review', one: 'draft to review', many: 'drafts to review', chip: 'Draft' },
  patient: { label: 'Patient texts', one: 'patient text', many: 'patient texts', chip: 'Patient' },
};

export const HOLDER_LABEL: Record<Holder, string> = {
  agent: 'Agent working',
  payer: 'Waiting on the payer',
  others: 'Waiting on a provider',
  patient: 'Waiting on the patient',
};

const SEND_STAGES: AgentStage[] = ['assembling', 'needs_info', 'draft_ready', 'submitting', 'blocked', 'extension_due'];

export function kindOf(agentCase: AgentCase, level: AgentLevel, setup: AgentSetup): Kind | null {
  switch (agentCase.stage) {
    case 'blocked':
      return 'stopped';
    case 'denied':
      return 'denied';
    case 'confirm_update':
      return 'confirm';
    case 'extension_due':
      return 'extension';
    case 'draft_ready':
      // On Autopilot a draft with every criterion met is the agent's to send.
      return autoSubmits(agentCase, level, setup) ? null : 'draft';
    case 'approved':
      return agentCase.patientNotice === 'drafted' || agentCase.patientNotice === 'replied' ? 'patient' : null;
    default:
      return null;
  }
}

function holderOf(agentCase: AgentCase): Holder | null {
  switch (agentCase.stage) {
    case 'assembling':
    case 'submitting':
    case 'draft_ready':
      return 'agent';
    case 'awaiting_payer':
      return 'payer';
    case 'needs_info':
    case 'p2p_requested':
      return 'others';
    case 'approved':
      return agentCase.patientNotice === 'sent' ? 'patient' : null;
    default:
      return null;
  }
}

export function itemFor(record: AuthRecord, stored: AgentCase, level: AgentLevel, setup: AgentSetup): Item {
  const agentCase = withExtensionDue(stored, record);
  const kind = kindOf(agentCase, level, setup);
  const holder = kind ? null : holderOf(agentCase);
  const section: Section = kind ? 'needs' : holder ? 'progress' : agentCase.stage === 'approved' ? 'done' : 'watching';
  return {
    id: record.id,
    record,
    agentCase,
    section,
    kind,
    holder,
    desk: SEND_STAGES.includes(agentCase.stage) ? 'send' : 'back',
    criteria: criteriaWithRules(agentCase, setup.payerRules),
  };
}

const KIND_ORDER = Object.fromEntries(KINDS.map((kind, index) => [kind, index])) as Record<Kind, number>;
const SECTION_ORDER: Record<Section, number> = { needs: 0, progress: 1, done: 2, watching: 3 };

/** Where a request falls when a list is put most pressing first: lower comes sooner. */
export function rankOf(item: Item): number {
  return SECTION_ORDER[item.section] * 10 + (item.kind ? KIND_ORDER[item.kind] : 0);
}

/** What needs the authorizer first, most pressing kind first, then the newest within each place. */
export function sortItems(items: Item[]): Item[] {
  return [...items].sort(
    (a, b) =>
      SECTION_ORDER[a.section] - SECTION_ORDER[b.section] ||
      (a.kind && b.kind ? KIND_ORDER[a.kind] - KIND_ORDER[b.kind] : 0) ||
      Date.parse(b.agentCase.updatedAt) - Date.parse(a.agentCase.updatedAt),
  );
}

/** Every request the agent holds, as the Agent 7 homes list them. */
export function useItems(records: AuthRecord[]): Item[] {
  const { state, level } = useAgent();
  return useMemo(
    () =>
      sortItems(
        records.flatMap((record) => {
          const stored = state.cases[record.id];
          return stored ? [itemFor(record, stored, level, state.setup)] : [];
        }),
      ),
    [records, state.cases, state.setup, level],
  );
}

export function inSection(items: Item[], section: Section): Item[] {
  return items.filter((item) => item.section === section);
}

export function ofKind(items: Item[], kind: Kind): Item[] {
  return items.filter((item) => item.kind === kind);
}

export interface Counts {
  needs: number;
  progress: number;
  done: number;
  watching: number;
  /** Requests the agent itself is moving right now. */
  working: number;
}

export function countItems(items: Item[]): Counts {
  const counts: Counts = { needs: 0, progress: 0, done: 0, watching: 0, working: 0 };
  for (const item of items) {
    counts[item.section] += 1;
    if (item.holder === 'agent') counts.working += 1;
  }
  return counts;
}

/** The chip a request carries: its kind where it waits on the authorizer, its stage everywhere else. */
export function chipOf(item: Item): { label: string; tone: ChipTone } {
  if (item.kind === 'patient') {
    return { label: item.agentCase.patientNotice === 'replied' ? 'Patient replied' : 'Text to send', tone: 'primary' };
  }
  return stageChip(item.agentCase);
}

/** The service and payer, for the line under a patient's name. */
export function subtitleOf(item: Item): string {
  return `${item.agentCase.snapshot.service} · ${item.agentCase.snapshot.payerName}`;
}

/** What the agent is asking, or where the request stands, in one line. */
export function headlineOf(item: Item): string {
  const { agentCase, criteria } = item;
  const { snapshot } = agentCase;
  const portal = portalById(agentCase.portalId).name;
  const first = firstName(snapshot.patientName);
  switch (item.kind) {
    case 'stopped':
      return agentCase.issue?.kind === 'clinical_question'
        ? `${portal} asks for a ${agentCase.issue.measure} the chart doesn't have.`
        : `${portal} can't find the member ID on file.`;
    case 'denied':
      return `${snapshot.payerName} did not approve it: ${agentCase.denialReason ?? 'no reason given'}`;
    case 'confirm':
      return `${snapshot.payerName} approved. Check the details before they go on the tracker.`;
    case 'extension':
      return agentCase.extensionDue ?? 'The approval is running out of visits or days.';
    case 'draft': {
      if (agentCase.round === 'appeal') return 'The appeal is drafted and ready for your review.';
      if (agentCase.round === 'extension') return 'The extension request is drafted and ready for your review.';
      const met = criteria.filter((entry) => entry.met).length;
      return `${met} of ${criteria.length} criteria met. Ready to send to ${portal}.`;
    }
    case 'patient':
      return agentCase.patientNotice === 'replied'
        ? `${first} replied and is ready to schedule.`
        : `Approved. A text to ${first} about scheduling is ready to send.`;
    default:
      return oneAgent(caseSummary(agentCase, criteria, { plain: true }));
  }
}

/** What happens next on a request, without the leading "Next,". */
export function nextOf(item: Item, setup: AgentSetup, level: AgentLevel): string {
  return oneAgent(afterNext(nextStep(item.agentCase, setup, level, { plain: true })));
}

/** "3 drafts to review, 2 denials, and 1 extension due", most pressing first. */
export function needsPhrase(items: Item[]): string {
  const parts = KINDS.flatMap((kind) => {
    const count = ofKind(items, kind).length;
    return count > 0 ? [plural(count, KIND_INFO[kind].one, KIND_INFO[kind].many)] : [];
  });
  if (parts.length <= 2) return parts.join(' and ');
  return `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
}

/** What the agent is doing, in a sentence, for the line under its name. */
export function statusOf(items: Item[]): string {
  const held = (holder: Holder) => items.filter((item) => item.holder === holder).length;
  const parts: string[] = [];
  const working = held('agent');
  const payer = held('payer');
  const others = held('others') + held('patient');
  if (working > 0) parts.push(`Working on ${plural(working, 'request')}`);
  if (payer > 0) parts.push(`${working > 0 ? 'waiting' : 'Waiting'} on payers for ${payer}`);
  if (others > 0) parts.push(`${parts.length > 0 ? 'waiting' : 'Waiting'} on others for ${others}`);
  const watching = inSection(items, 'watching').length;
  if (parts.length === 0) return watching > 0 ? `Caught up. Watching ${plural(watching, 'active approval')}.` : 'Caught up.';
  return `${parts.join(', ')}.`;
}

/** The first request waiting on the authorizer that isn't the one given, for moving on after a decision. */
export function nextNeeding(items: Item[], after: string | null): Item | null {
  const needs = inSection(items, 'needs');
  if (needs.length === 0) return null;
  const index = needs.findIndex((item) => item.id === after);
  return needs[index + 1] ?? needs.find((item) => item.id !== after) ?? null;
}
