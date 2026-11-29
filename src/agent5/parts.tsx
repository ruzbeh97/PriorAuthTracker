import { useId } from 'react';
import { stageChip, type ChipTone } from '../agent/scripts';
import type { AuthRecord } from '../types';
import { formatAuthDate } from '../utils';
import type { GroupTone, Row } from './model';

// The agents' mark: four overlapping discs, each fading out from the centre.
const PETALS = [
  {
    d: 'M119.72 22.4954C92.8718 -4.3531 49.3417 -4.3531 22.4932 22.4954C-4.35537 49.344 -4.35537 92.8741 22.4932 119.723C49.3417 146.571 92.8718 146.571 119.72 119.723C146.569 92.8741 146.569 49.344 119.72 22.4954Z',
    from: [119.72, 119.723],
    to: [13.3127, 13.315],
  },
  {
    d: 'M197.502 119.723C224.351 92.8742 224.351 49.3441 197.502 22.4956C170.654 -4.353 127.123 -4.35301 100.275 22.4955C73.4264 49.3441 73.4264 92.8742 100.275 119.723C127.123 146.571 170.654 146.571 197.502 119.723Z',
    from: [100.275, 119.723],
    to: [203.564, 16.4339],
  },
  {
    d: 'M197.502 100.277C224.351 127.126 224.351 170.656 197.502 197.504C170.654 224.353 127.123 224.353 100.275 197.504C73.4264 170.656 73.4264 127.126 100.275 100.277C127.123 73.4287 170.654 73.4287 197.502 100.277Z',
    from: [100.275, 100.277],
    to: [206.156, 206.159],
  },
  {
    d: 'M119.72 197.505C92.8718 224.353 49.3417 224.353 22.4932 197.505C-4.35536 170.656 -4.35537 127.126 22.4932 100.277C49.3417 73.4288 92.8718 73.4288 119.72 100.277C146.569 127.126 146.569 170.656 119.72 197.505Z',
    from: [119.72, 100.277],
    to: [13.7059, 206.292],
  },
];

/** One colour tints the whole mark for a single agent. Four colours draw the mark the agents share. */
export function Emblem({
  color,
  size = 20,
  live = false,
}: {
  color: string | [string, string, string, string];
  size?: number;
  /** Lets the discs breathe in turn, for a step that is waiting to be taken. */
  live?: boolean;
}) {
  const id = useId();
  const colors = typeof color === 'string' ? [color, color, color, color] : color;
  return (
    <svg width={size} height={size} viewBox="-5 -5 230 230" aria-hidden="true" className="block shrink-0 overflow-visible">
      <defs>
        {PETALS.map((petal, index) => (
          <linearGradient
            key={petal.d}
            id={`${id}-${index}`}
            gradientUnits="userSpaceOnUse"
            x1={petal.from[0]}
            y1={petal.from[1]}
            x2={petal.to[0]}
            y2={petal.to[1]}
          >
            <stop offset="0" stopColor={colors[index]} stopOpacity="0.95" />
            <stop offset="1" stopColor={colors[index]} stopOpacity="0.05" />
          </linearGradient>
        ))}
      </defs>
      {PETALS.map((petal, index) => (
        <path
          key={petal.d}
          d={petal.d}
          opacity="0.75"
          fill={`url(#${id}-${index})`}
          className={live ? 'animate-pulse' : undefined}
          style={live ? { animationDuration: '3.2s', animationDelay: `${index * -0.8}s` } : undefined}
        />
      ))}
    </svg>
  );
}

const PILL_TONE: Record<GroupTone, string> = {
  amber: 'bg-[#fdf1d3] text-[#9a6407]',
  blue: 'bg-[#e4e9ff] text-[#3b4fd8]',
  violet: 'bg-[#ece6fb] text-[#6b3fd0]',
  grey: 'bg-black/5 text-fg-secondary',
  green: 'bg-[#e4f6ec] text-[#0f7a4f]',
  plain: 'bg-white text-fg-secondary ring-1 ring-inset ring-black/15',
};

export function GroupPill({ tone, label }: { tone: GroupTone; label: string }) {
  return (
    <span
      className={`inline-flex h-[22px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs leading-none ${PILL_TONE[tone]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

const STAGE_TEXT: Record<ChipTone, string> = {
  primary: 'text-primary',
  danger: 'text-[#b3261e]',
  working: 'text-[#3b4fd8]',
  waiting: 'text-[#8a5a00]',
  success: 'text-[#0f7a4f]',
  neutral: 'text-fg-tertiary',
};

/**
 * The patient, with the request's stage under the name so a denial reads differently from a draft.
 * The name is not a link of its own: like the rest of the row, it opens the request in place.
 */
export function PatientCell({ row }: { row: Row }) {
  const chip = stageChip(row.agentCase);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-[13px] leading-[18px] text-primary">{row.record.patient.name}</span>
      <span className={`truncate text-xs leading-4 ${STAGE_TEXT[chip.tone]}`}>{chip.label}</span>
    </span>
  );
}

/** Visits against the allowance as a short bar: done, booked, and anything past what was approved. */
function Visits({ record }: { record: AuthRecord }) {
  const done = record.visitsCompleted;
  const booked = record.visitsScheduled;
  const allowed = record.visitsAuthorized;
  const used = done + booked;
  const over = Math.max(0, used - allowed);
  const left = Math.max(0, allowed - used);
  const untouched = used === 0;

  return (
    <span
      className="flex items-center gap-2 text-xs leading-[19px] text-fg-tertiary"
      title={`${done} completed, ${booked} scheduled, ${over > 0 ? `${over} over` : `${left} available`}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-1.5 w-14 shrink-0 gap-0.5 overflow-hidden rounded-[3px] ${
          untouched ? 'bg-white ring-1 ring-inset ring-black/20' : 'bg-black/10'
        }`}
      >
        {done > 0 && <span className="bg-fg-secondary" style={{ flex: done }} />}
        {booked > 0 && <span className="bg-black/20" style={{ flex: booked }} />}
        {over > 0 && <span className="bg-[#d64545]" style={{ flex: over }} />}
        {left > 0 && !untouched && <span style={{ flex: left }} />}
      </span>
      <span className="truncate">
        {untouched
          ? allowed > 0
            ? `${allowed} visits approved`
            : 'No visits yet'
          : `${done} done, ${booked} scheduled${over === 0 && allowed > 0 ? `, ${left} left` : ''}`}
      </span>
      {over > 0 && <strong className="shrink-0 font-medium text-[#b3261e]">{over} over</strong>}
    </span>
  );
}

/** What is being authorized, with its procedure codes or how much of the approval is used. */
export function OrderCell({ row }: { row: Row }) {
  const { record, agentCase } = row;
  const { service, codes } = agentCase.snapshot;
  const ordered = (record.orderCpts ?? []).length > 0 || !!record.customOrder;
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-[13px] leading-[19px] text-fg-primary" title={service}>
        {service}
      </span>
      {ordered ? (
        <span className="truncate text-xs leading-[19px] tracking-[0.02em] text-fg-tertiary">{codes || 'No procedure code'}</span>
      ) : (
        <Visits record={record} />
      )}
    </span>
  );
}

const STATUS_DOT: Record<AuthRecord['status'], string> = {
  Active: 'bg-[#2a9953]',
  'Expiring Soon': 'bg-[#f2a33a]',
  'Needs Auth': 'bg-[#f2a33a]',
  Expired: 'bg-[#d64545]',
};

export function StatusCell({ record }: { record: AuthRecord }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px] text-fg-secondary">
      <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[record.status]}`} />
      {record.status}
    </span>
  );
}

function shortDate(value: string): string {
  return formatAuthDate(value, '--').replace(/\/\d\d(\d\d)$/, '/$1');
}

export function AuthorizationCell({ record }: { record: AuthRecord }) {
  if (!record.authNumber) return <span className="text-xs text-fg-tertiary">Not authorized yet</span>;
  return (
    <span className="flex min-w-0 flex-col leading-[17px]">
      <span className="truncate text-[13px] text-fg-secondary">{record.authNumber}</span>
      <span className="truncate text-xs text-fg-tertiary">
        {shortDate(record.startDate)} to {shortDate(record.endDate)}
      </span>
    </span>
  );
}
