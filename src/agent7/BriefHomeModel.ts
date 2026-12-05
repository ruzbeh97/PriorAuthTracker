import type { AgentActions } from '../agent/agentStore';
import { connectionBroken } from '../agent/scripts';
import type { AgentLevel, AgentSetup, SmsDraft } from '../agent/types';
import { plural } from '../agent5/model';
import { formatAuthDate } from '../utils';
import { KINDS, KIND_INFO, inSection, needsPhrase, ofKind, subtitleOf, type Item, type Kind, type Section } from './model';

/** A row of the brief: one per kind of decision, then one per place a request can rest. */
export type RowId = Kind | Exclude<Section, 'needs'>;

/** The kinds where several requests can be decided in one move. The rest are always decided one by one. */
export type BatchKind = 'draft' | 'confirm' | 'patient';

export const BATCH_KINDS: BatchKind[] = ['draft', 'confirm', 'patient'];

export function isBatchKind(row: RowId): row is BatchKind {
  return row === 'draft' || row === 'confirm' || row === 'patient';
}

export function rowOf(item: Item): RowId {
  return item.kind ?? (item.section === 'needs' ? 'progress' : item.section);
}

/** What deciding in a batch has to know about the agent beyond the requests themselves. */
export interface BatchContext {
  setup: AgentSetup;
  level: AgentLevel;
  /** True where the agent checks coverage and the payer's questions before asking for a review. */
  proactive: boolean;
  smsDrafts: Record<string, SmsDraft>;
}

export interface DraftGroups {
  /** First requests with every criterion met and a working portal sign-in. Only these are approved together. */
  together: Item[];
  /** Appeals, extension requests, and drafts with a gap. */
  closer: Item[];
  /** Drafts whose payer portal has no working sign-in, so approving would send nothing. */
  waiting: Item[];
  /** True on Assist, where the authorizer files each request in the portal. */
  manual: boolean;
}

/**
 * Sorts the drafts into the ones safe to approve in one move and the ones that are not. Approving sends a
 * request to a payer, so anything unusual about a draft keeps it out of the batch.
 */
export function groupDrafts(drafts: Item[], context: BatchContext): DraftGroups {
  const groups: DraftGroups = { together: [], closer: [], waiting: [], manual: context.level === 1 };
  for (const item of drafts) {
    const { agentCase } = item;
    const routine =
      agentCase.round !== 'appeal' &&
      agentCase.round !== 'extension' &&
      item.criteria.every((entry) => entry.met) &&
      !(context.proactive && agentCase.issue);
    // A sign-in that is failing sends nothing, the same as one that was never saved.
    const connected = context.setup.portals.includes(agentCase.portalId) && !connectionBroken(context.setup, agentCase.portalId);
    if (!routine) groups.closer.push(item);
    else if (!connected) groups.waiting.push(item);
    else if (!groups.manual) groups.together.push(item);
  }
  return groups;
}

/** The requests of a kind that one press can decide together. */
export function batchOf(kind: BatchKind, items: Item[], context: BatchContext): Item[] {
  const list = ofKind(items, kind);
  switch (kind) {
    case 'draft':
      return groupDrafts(list, context).together;
    case 'confirm':
      return list.filter((item) => item.agentCase.stage === 'confirm_update' && !!item.agentCase.proposed);
    case 'patient':
      return list.filter((item) => item.agentCase.patientNotice === 'drafted' && !!textFor(item, context.smsDrafts));
  }
}

/** The drafted text to a request's patient, or null when there is none to send as it stands. */
export function textFor(item: Item, smsDrafts: Record<string, SmsDraft>): string | null {
  const draft = smsDrafts[item.agentCase.snapshot.patientName];
  return draft && draft.recordId === item.id && draft.text.trim() ? draft.text : null;
}

/** What the payer approved, as the agent read it and will record it. */
export function approvedLine(item: Item): string {
  const { agentCase } = item;
  const patch = agentCase.proposed?.patch;
  if (agentCase.round === 'extension' && agentCase.extension) {
    return `${plural(agentCase.extension.visits, 'more visit')}, through ${agentCase.extension.endDate}`;
  }
  if (!patch) return 'Approved';
  const parts: string[] = [];
  if (patch.authNumber) parts.push(`Authorization ${patch.authNumber}`);
  if (patch.startDate || patch.endDate) {
    parts.push(`valid ${formatAuthDate(patch.startDate ?? '', '--')} to ${formatAuthDate(patch.endDate ?? '', '--')}`);
  }
  if (patch.visitsAuthorized) parts.push(plural(patch.visitsAuthorized, 'visit'));
  if (parts.length === 0) return 'Approved';
  const line = parts.join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** One line of a batch checklist. */
export interface CheckLine {
  id: string;
  name: string;
  about: string;
  /** A few words on what makes this request safe to decide with the others. */
  fact?: string;
  /** What will be recorded, for approvals. */
  detail?: string;
  /** The text message that will be sent, for patient texts. */
  text?: string;
}

export function checkLines(kind: BatchKind, batch: Item[], context: BatchContext): CheckLine[] {
  return batch.map((item) => {
    const base = { id: item.id, name: item.record.patient.name, about: subtitleOf(item) };
    if (kind === 'draft') {
      const met = item.criteria.filter((entry) => entry.met).length;
      return { ...base, fact: `${met} of ${item.criteria.length} criteria met` };
    }
    if (kind === 'confirm') return { ...base, detail: approvedLine(item) };
    return { ...base, text: textFor(item, context.smsDrafts) ?? '' };
  });
}

/**
 * Decides the ticked requests of a batch, and says how many it decided. A request that stopped being
 * safe to batch while the undo was open is left alone.
 */
export function runBatch(
  kind: BatchKind,
  ids: string[],
  items: Item[],
  context: BatchContext,
  actions: Pick<AgentActions, 'approve' | 'confirmUpdate' | 'sendSms'>,
): number {
  const ready = new Map(batchOf(kind, items, context).map((item) => [item.id, item]));
  let count = 0;
  for (const id of ids) {
    const item = ready.get(id);
    if (!item) continue;
    if (kind === 'draft') {
      actions.approve(id, { paced: false });
    } else if (kind === 'confirm') {
      actions.confirmUpdate(id);
    } else {
      const text = textFor(item, context.smsDrafts);
      if (!text) continue;
      actions.sendSms(item.agentCase.snapshot.patientName, text);
    }
    count += 1;
  }
  return count;
}

/** Which rows are open and how, kept together so a row and the request open inside it change in one step. */
export interface Desk {
  /** `list` shows a row's requests, `check` its batch checklist. A row with neither is closed. */
  modes: Partial<Record<RowId, 'list' | 'check'>>;
  /**
   * The requests a row listed when it was opened, in that order. A request decided inside the row stays
   * listed there until the row is closed, so it does not move out from under the authorizer.
   */
  held: Partial<Record<RowId, string[]>>;
  /** The row the open request is shown in. */
  openIn: RowId | null;
}

export const EMPTY_DESK: Desk = { modes: {}, held: {}, openIn: null };

export function without<Shape extends object>(record: Shape, key: keyof Shape): Shape {
  return Object.fromEntries(Object.entries(record).filter(([entry]) => entry !== key)) as Shape;
}

export function currentOf(items: Item[], row: RowId): Item[] {
  return row === 'progress' || row === 'done' || row === 'watching' ? inSection(items, row) : ofKind(items, row);
}

/** The requests a row shows: the ones it held when opened, then any that arrived since. */
export function listedIn(items: Item[], row: RowId, desk: Desk): Item[] {
  const current = currentOf(items, row);
  const held = desk.modes[row] === 'list' ? desk.held[row] : undefined;
  if (!held) return current;
  const byId = new Map(items.map((item) => [item.id, item]));
  return [...held.flatMap((id) => byId.get(id) ?? []), ...current.filter((item) => !held.includes(item.id))];
}

export function openRow(desk: Desk, row: RowId, items: Item[], openId: string | null): Desk {
  const held = desk.modes[row] === 'list' && desk.held[row] ? desk.held[row] : currentOf(items, row).map((item) => item.id);
  return {
    modes: { ...desk.modes, [row]: 'list' },
    held: { ...desk.held, [row]: openId && !held.includes(openId) ? [...held, openId] : held },
    openIn: openId ? row : desk.openIn === row ? null : desk.openIn,
  };
}

export function checkRow(desk: Desk, row: BatchKind): Desk {
  return {
    modes: { ...desk.modes, [row]: 'check' },
    held: without(desk.held, row),
    openIn: desk.openIn === row ? null : desk.openIn,
  };
}

export function closeRow(desk: Desk, row: RowId): Desk {
  return {
    modes: without(desk.modes, row),
    held: without(desk.held, row),
    openIn: desk.openIn === row ? null : desk.openIn,
  };
}

export function rowDomId(row: RowId): string {
  return `brief-row-${row}`;
}

export function itemDomId(row: RowId, id: string): string {
  return `brief-item-${row}-${id}`;
}

/** The words a batch uses at each step, for the count the authorizer left ticked. */
export const BATCH_WORDS: Record<
  BatchKind,
  {
    button: (count: number) => string;
    intro: string;
    submit: (count: number) => string;
    waiting: (count: number) => string;
    done: (count: number) => string;
    caution: string;
  }
> = {
  draft: {
    button: (count) => `Approve ${count}`,
    intro: 'These are first requests with every criterion met. Untick any you would rather open on its own.',
    submit: (count) => `Approve and submit ${count}`,
    waiting: (count) => `Submitting ${plural(count, 'request')} in 5 seconds.`,
    done: (count) => `Submitted ${plural(count, 'request')}. The agent is sending ${count === 1 ? 'it' : 'them'} now.`,
    caution: 'Nothing is sent until you approve.',
  },
  confirm: {
    button: (count) => `Confirm ${count}`,
    intro: 'This is what the agent read from each payer. Untick any you want to check against the original first.',
    submit: (count) => `Confirm and record ${count}`,
    waiting: (count) => `Recording ${plural(count, 'approval')} in 5 seconds.`,
    done: (count) => `Recorded ${plural(count, 'approval')} on the tracker.`,
    caution: 'Nothing is on the tracker until you confirm.',
  },
  patient: {
    button: (count) => `Send ${plural(count, 'text')}`,
    intro: 'Each patient gets the text shown under their name. Untick any you want to edit first.',
    submit: (count) => `Send ${plural(count, 'text')}`,
    waiting: (count) => `Sending ${plural(count, 'text')} in 5 seconds.`,
    done: (count) => `Sent ${plural(count, 'text')}. The agent tells you when ${count === 1 ? 'the patient replies' : 'patients reply'}.`,
    caution: 'Nothing is sent until you press Send.',
  },
};

function verb(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What a kind's requests are and what its button does, in a sentence or two. */
export function rowNote(kind: Kind, list: Item[], context: BatchContext): string {
  const count = list.length;
  const one = count === 1;
  if (count === 0) return 'Nothing is left here. Close this row when you are done.';
  switch (kind) {
    case 'stopped':
      return `The payer portal asked for something the agent will not guess. ${one ? 'It needs' : 'Each one needs'} your answer.`;
    case 'denied':
      return one
        ? `${list[0].agentCase.snapshot.payerName} said no. You choose an appeal or a peer-to-peer call.`
        : 'The payers said no. For each one you choose an appeal or a peer-to-peer call.';
    case 'confirm':
      return one
        ? 'The payer approved this. Check what the agent read, then record it on the tracker.'
        : 'Payers approved these. Check what the agent read for each, then record them on the tracker together.';
    case 'extension':
      return one
        ? 'This approval is running out of visits or days. The agent drafts the extension request for your review.'
        : 'These approvals are running out of visits or days. The agent drafts each extension request for your review.';
    case 'draft': {
      const groups = groupDrafts(list, context);
      if (groups.manual) {
        return `On Assist you file ${one ? 'this' : 'each of these'} in the payer portal with the agent's packet, then mark it submitted.`;
      }
      const together = groups.together.length;
      const parts: string[] = [];
      if (together === count) {
        parts.push(
          one
            ? 'It meets every criterion. Look it over, then approve it and the agent submits it.'
            : `All ${count} meet every criterion. Look them over, then approve them together and the agent submits each one.`,
        );
      } else if (together > 0) {
        parts.push(
          together === 1
            ? '1 meets every criterion and is ready to approve.'
            : `${together} meet every criterion and can be approved together.`,
        );
      }
      if (groups.closer.length > 0) {
        parts.push(
          `${verb(groups.closer.length, 'needs', 'need')} a closer look${
            together === 0 ? `, so open ${groups.closer.length === 1 ? 'it' : 'each one'} on its own` : ''
          }.`,
        );
      }
      if (groups.waiting.length > 0) parts.push(`${verb(groups.waiting.length, 'waits', 'wait')} for a payer portal sign-in.`);
      return parts.join(' ');
    }
    case 'patient': {
      const drafted = batchOf('patient', list, context).length;
      const replied = list.filter((item) => item.agentCase.patientNotice === 'replied').length;
      const parts: string[] = [];
      if (drafted > 0) {
        parts.push(
          drafted === 1
            ? 'A scheduling text is drafted, with no clinical detail. Read it, then send.'
            : `${drafted} scheduling texts are drafted, with no clinical detail. Read them, then send them together.`,
        );
      }
      if (replied > 0) parts.push(`${verb(replied, 'patient has', 'patients have')} replied and can be moved to scheduling.`);
      if (parts.length === 0) parts.push(`${one ? 'This needs' : 'Each of these needs'} a look before anything goes to the patient.`);
      return parts.join(' ');
    }
  }
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function inProgress(items: Item[]): string {
  const held = (holder: Item['holder']) => items.filter((item) => item.holder === holder).length;
  const working = held('agent');
  const payer = held('payer');
  const others = held('others') + held('patient');
  const waits: string[] = [];
  if (payer > 0) waits.push(`on payers for ${payer}`);
  if (others > 0) waits.push(`on others for ${others}`);
  const parts: string[] = [];
  if (working > 0) parts.push(`working on ${plural(working, 'request')}`);
  if (waits.length > 0) parts.push(`waiting ${waits.join(' and ')}`);
  if (parts.length === 0) return '';
  return `I am ${parts.join(waits.length > 1 ? ', and ' : ' and ')}.`;
}

/**
 * The agent's note for the day, a sentence at a time: how much needs the authorizer, where to start,
 * what can go together, and what the agent is waiting on. `together` is how many drafts can be approved in one move.
 */
export function briefSentences(items: Item[], together: number): string[] {
  const needs = inSection(items, 'needs');
  const sentences: string[] = [];
  const progress = inProgress(items);

  if (needs.length === 0) {
    // The caught-up card under the brief says what is still in progress, so the brief says what is finished.
    sentences.push('Nothing needs you right now.');
    const done = inSection(items, 'done').length;
    if (done > 0) sentences.push(`${plural(done, 'request is', 'requests are')} approved and recorded.`);
    return sentences;
  }

  const kinds = KINDS.filter((kind) => ofKind(needs, kind).length > 0);
  const first = (['stopped', 'denied'] as Kind[]).flatMap((kind) => {
    const count = ofKind(needs, kind).length;
    if (count === 0) return [];
    return [count === 1 ? `the ${KIND_INFO[kind].one}` : `the ${count} ${KIND_INFO[kind].many}`];
  });
  const drafts = ofKind(needs, 'draft').length;
  const batch = together >= 2;

  if (kinds.length === 1) {
    sentences.push(`${needsPhrase(needs)} ${needs.length === 1 ? 'needs' : 'need'} you today.`);
  } else {
    const lead = `${plural(needs.length, 'request needs', 'requests need')} you today`;
    sentences.push(first.length > 0 || batch ? `${lead}.` : `${lead}: ${needsPhrase(needs)}.`);
    if (first.length > 0) sentences.push(`Start with ${first.join(' and ')}.`);
  }
  if (batch) {
    const which = together < drafts ? `${together} of the ${drafts} drafts` : drafts === 2 ? 'Both drafts' : `All ${drafts} drafts`;
    sentences.push(`${which} meet every criterion, so you can approve them together once you have looked them over.`);
  }
  if (progress) sentences.push(progress);
  return sentences;
}
