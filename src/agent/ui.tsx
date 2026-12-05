import { LoaderCircle, Mail, MessageSquare, Printer, Sparkles, Voicemail } from 'lucide-react';
import { Emblem } from '../afd/ui';
import { MARK_COLORS } from '../agent5/model';
import { Emblem as AgentEmblem } from '../agent5/parts';
import { isAgent7, isRedesign, usePrototypeVersion } from '../prototypeVersion';
import type { ChipTone } from './scripts';
import type { Channel, Decision } from './types';

/**
 * The agent's mark, matching the assistant icon in the app header. The redesigned versions use the
 * design system's Assistant Emblem everywhere an agent is shown, so the mark is the emblem there.
 */
export function AgentMark({ size = 20 }: { size?: number }) {
  const { version } = usePrototypeVersion();
  if (isRedesign(version)) return <Emblem size={size} />;
  // The Agent 7 versions have one agent, shown by the same emblem wherever it appears.
  if (isAgent7(version)) return <AgentEmblem color={MARK_COLORS} size={size} />;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-md bg-linear-to-br from-[#405bf2] to-primary"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Sparkles className="text-white" style={{ width: size * 0.6, height: size * 0.6 }} strokeWidth={2} />
    </span>
  );
}

const CHIP_TONES: Record<ChipTone, string> = {
  primary: 'bg-primary text-white',
  danger: 'bg-[#fde8e7] text-[#b3261e]',
  working: 'bg-[#e7eafd] text-primary',
  waiting: 'bg-[#fff1d6] text-[#8a5a00]',
  success: 'bg-[#e3f4e4] text-[#256b2a]',
  neutral: 'bg-outline text-text-secondary',
};

export function AgentChip({ label, tone }: { label: string; tone: ChipTone }) {
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium ${CHIP_TONES[tone]}`}
    >
      {tone === 'working' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />}
      {label}
    </span>
  );
}

const DECISION_CHIP: Record<Decision, { label: string; tone: ChipTone } | null> = {
  approved: { label: 'Approved', tone: 'success' },
  denied: { label: 'Not approved', tone: 'danger' },
  pended: { label: 'More info needed', tone: 'waiting' },
  info: null,
};

export function DecisionChip({ decision }: { decision: Decision }) {
  const chip = DECISION_CHIP[decision];
  return chip ? <AgentChip label={chip.label} tone={chip.tone} /> : null;
}

export function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
  const props = { className: className ?? 'h-4 w-4', strokeWidth: 1.75 };
  if (channel === 'email') return <Mail {...props} />;
  if (channel === 'fax') return <Printer {...props} />;
  if (channel === 'sms') return <MessageSquare {...props} />;
  return <Voicemail {...props} />;
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={`animate-spin ${className ?? 'h-4 w-4 text-primary'}`} strokeWidth={2} />;
}
