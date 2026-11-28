import type { ReactNode } from 'react';
import {
  CalendarClock,
  Check,
  CircleCheck,
  CircleHelp,
  CircleX,
  ClipboardCheck,
  Clock,
  Eye,
  FileCheck2,
  Hourglass,
  MessageSquareText,
  OctagonAlert,
  ShieldAlert,
  ShieldCheck,
  TimerReset,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import type { AuthRecord } from '../types';
import { useAgent } from '../agent/agentStore';
import type { ChipTone } from '../agent/scripts';
import { AgentStatusCell } from '../agent/TrackerAgent';
import { AgentChip, Spinner } from '../agent/ui';
import { attentionFor, type AttentionItem, type Certainty, type Confidence, type Due, type ItemKind, type Tone } from './attention';
import { TONE_CHIP, toneOf } from './styles';

/** A date chip's tone, in the colours the tracker's stage chips use. */
const STAGE_TONE: Record<Tone, ChipTone> = {
  danger: 'danger',
  warning: 'waiting',
  primary: 'neutral',
  success: 'success',
  neutral: 'neutral',
};

const KIND_ICON: Record<ItemKind, LucideIcon> = {
  review: FileCheck2,
  stopped: OctagonAlert,
  denied: CircleX,
  confirm: ClipboardCheck,
  patient_text: MessageSquareText,
  patient_replied: MessageSquareText,
  expiring: Hourglass,
  extension_pending: TimerReset,
  visit_before_decision: CalendarClock,
  visit_before_docs: CalendarClock,
  working: Clock,
  with_payer: Clock,
  with_provider: UserRound,
  with_patient: MessageSquareText,
  watching: Eye,
  done: CircleCheck,
};

/** What kind of thing an item is, at a glance. The agent's live work spins. */
export function KindIcon({ item, size = 28 }: { item: AttentionItem; size?: number }) {
  const live = item.kind === 'working';
  const Icon = item.kind === 'review' && item.agentCase.issue ? ShieldAlert : KIND_ICON[item.kind];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-lg ${TONE_CHIP[toneOf(item)]}`}
      style={{ width: size, height: size }}
    >
      {live ? (
        <Spinner className="h-4 w-4 text-primary" />
      ) : (
        <Icon style={{ width: size * 0.57, height: size * 0.57 }} strokeWidth={1.75} />
      )}
    </span>
  );
}

/** When the item's consequence lands. */
export function DueChip({ due }: { due: Due }) {
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded px-1.5 text-[11px] font-medium ${TONE_CHIP[due.tone]}`}
    >
      {due.label}
    </span>
  );
}

/**
 * Whose turn a request is and by when, for a page with no list around it to say so. Nothing is
 * shown for a request the agents hold, where the stage says it all.
 */
export function Standing({ item }: { item: AttentionItem }) {
  if (item.section === 'track') return null;
  const now = item.section === 'now';
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <AgentChip label={now ? 'Needs you' : 'Coming up'} tone={now ? 'primary' : 'waiting'} />
      {item.due && <AgentChip label={item.due.label} tone={STAGE_TONE[item.due.tone]} />}
    </span>
  );
}

/**
 * The tracker's Agent column in Agent 4. A request that needs the authorizer says so in the Today
 * page's words, and one the agents hold shows its stage as it always has.
 */
export function TodayStatusCell({ record }: { record: AuthRecord }) {
  const { state, level, proactive } = useAgent();
  const agentCase = state.cases[record.id];
  const item = agentCase ? attentionFor(record, agentCase, state, level, proactive) : null;
  if (!item || item.section === 'track') return <AgentStatusCell recordId={record.id} />;
  const now = item.section === 'now';
  return (
    <div className="flex w-[218px] items-center gap-2" title={item.headline}>
      <AgentChip label={now ? 'Needs you' : 'Coming up'} tone={now ? 'primary' : 'waiting'} />
      <span className="min-w-0 flex-1 truncate text-xs text-text-secondary">{item.headline}</span>
    </div>
  );
}

/** A green tick for something the authorizer has dealt with. */
export function DoneTick({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#e3f4e4] text-[#256b2a]"
      style={{ width: size, height: size }}
    >
      <Check style={{ width: size * 0.57, height: size * 0.57 }} strokeWidth={2.25} />
    </span>
  );
}

const CERTAINTY: Record<Certainty, { label: string; Icon: LucideIcon; chip: string }> = {
  sure: { label: 'Confident', Icon: ShieldCheck, chip: 'bg-[#e3f4e4] text-[#256b2a]' },
  check: { label: 'Worth a check', Icon: ShieldAlert, chip: 'bg-[#fff1d6] text-[#8a5a00]' },
  unsure: { label: 'Not sure', Icon: CircleHelp, chip: 'bg-[#fde8e7] text-[#b3261e]' },
};

/** How far the agent would vouch for what it just said, and what that rests on. */
export function ConfidenceNote({ confidence }: { confidence: Confidence }) {
  const { label, Icon, chip } = CERTAINTY[confidence.level];
  return (
    <div className="flex items-start gap-2.5">
      <span
        className={`mt-px inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium ${chip}`}
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={2} />
        {label}
      </span>
      <p className="min-w-0 flex-1 text-[13px] leading-5 text-text-secondary">{confidence.text}</p>
    </div>
  );
}

/** One of the three parts every item is told in. */
export function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section className="flex gap-3">
      <span
        aria-hidden="true"
        className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e7eafd] text-[11px] font-semibold tabular-nums text-primary"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <h3 className="text-xs font-medium uppercase leading-5 tracking-wide text-text-secondary">{title}</h3>
        {children}
      </div>
    </section>
  );
}

/** A small heading inside the supporting context. */
export function ContextLabel({ children, count }: { children: string; count?: number }) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
      {children}
      {count !== undefined && <span className="font-normal tabular-nums">({count})</span>}
    </p>
  );
}
