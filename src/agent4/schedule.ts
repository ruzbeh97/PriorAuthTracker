import type { AuthRecord } from '../types';
import { clinicalProfile, hashOf } from '../cart/clinical';
import { parseAuthDate } from '../utils';

// Everything here is synthetic prototype data. The tracker's mock records say how many visits are
// booked but not when, and they carry no fee schedule or payer turnaround, so this file makes up
// steady values for each: the same record always gets the same dates and amounts.

const DAY_MS = 86_400_000;

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function startOfToday(): Date {
  return startOfDay(new Date());
}

function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function addBusinessDays(from: Date, days: number): Date {
  const date = startOfDay(from);
  let left = days;
  while (left > 0) {
    date.setDate(date.getDate() + 1);
    if (!isWeekend(date)) left -= 1;
  }
  return date;
}

/** Business days from today to the date. Zero for today and for anything already past. */
export function businessDaysUntil(date: Date): number {
  const target = startOfDay(date).getTime();
  const cursor = startOfToday();
  let count = 0;
  while (cursor.getTime() < target) {
    cursor.setDate(cursor.getDate() + 1);
    if (!isWeekend(cursor)) count += 1;
  }
  return count;
}

export function calendarDaysUntil(date: Date): number {
  return Math.round((startOfDay(date).getTime() - startOfToday().getTime()) / DAY_MS);
}

export function calendarDaysSince(iso: string): number {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return 0;
  return Math.max(0, Math.round((startOfToday().getTime() - startOfDay(new Date(time)).getTime()) / DAY_MS));
}

/** "today", "tomorrow", or "Mon, Nov 30", for the middle of a sentence. */
export function dayPhrase(date: Date): string {
  const days = calendarDaysUntil(date);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "on Mon, Nov 30", or plain "today" and "tomorrow", which take no preposition. */
export function onDay(date: Date): string {
  const phrase = dayPhrase(date);
  return phrase === 'today' || phrase === 'tomorrow' ? phrase : `on ${phrase}`;
}

/** "Today", "Tomorrow", a weekday for the coming week, or "Dec 7". Short enough for a chip. */
export function dayChip(date: Date): string {
  const days = calendarDaysUntil(date);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1 && days < 7) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** "Nov 19" for a note or event in the past. */
export function shortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** Business days until the first booked visit, for the records the demo tells a story about. */
const FIRST_VISIT_IN: Record<string, number> = {
  '8': 1,
  '17': 2,
  '22': 2,
  '14': 2,
  '9': 3,
  '27': 4,
  '24': 4,
  '11': 6,
  // The busy day's records (see agent/busyDay.ts), which only exist while it is on.
  'busy-3': 1,
  'busy-4': 1,
  'busy-13': 6,
  'busy-17': 3,
};

/** Dates of the visits already on the schedule, soonest first, about two a week. */
export function bookedVisits(record: AuthRecord): Date[] {
  if (record.state === 'Archived' || record.visitsScheduled <= 0) return [];
  const first = FIRST_VISIT_IN[record.id] ?? 2 + (hashOf(`visit:${record.id}`) % 7);
  const today = startOfToday();
  return Array.from({ length: record.visitsScheduled }, (_, index) => addBusinessDays(today, first + index * 2));
}

export interface Coverage {
  /** True when the approval counts visits, as therapy approvals do. */
  tracksVisits: boolean;
  approved: boolean;
  visitsLeft: number;
  end: Date | null;
  /** Calendar days until the approval ends. Negative once it has. */
  daysLeft: number | null;
  booked: Date[];
  /** Booked visits the approval does not cover: past its end date, past its visit count, or with no approval at all. */
  uncovered: Date[];
  /** The last booked visit that is covered. */
  lastCovered: Date | null;
}

const APPROVED_STATES = new Set([
  'Authorized',
  'Ready To Schedule',
  'Scheduled',
  'Schedule Attempt 1',
  'Schedule Attempt 2',
  'Schedule Attempt 3',
]);

/** How the visits on the schedule line up with what the payer has approved. */
export function coverageFor(record: AuthRecord): Coverage {
  const booked = bookedVisits(record);
  const approved = APPROVED_STATES.has(record.state);
  const end = approved ? parseAuthDate(record.endDate) : null;
  const tracksVisits =
    approved && !record.orderBased && !record.customOrder && record.trackingMode !== 'CPTs' && record.visitsAuthorized > 0;
  const visitsLeft = tracksVisits ? Math.max(0, record.visitsAuthorized - record.visitsCompleted) : 0;
  const covered = approved
    ? booked.filter(
        (date, index) => (!tracksVisits || index < visitsLeft) && (!end || date.getTime() <= startOfDay(end).getTime()),
      )
    : [];
  return {
    tracksVisits,
    approved,
    visitsLeft,
    end,
    daysLeft: end ? calendarDaysUntil(end) : null,
    booked,
    uncovered: booked.filter((date) => !covered.includes(date)),
    lastCovered: covered.at(-1) ?? null,
  };
}

const VISIT_RATE: Record<string, number> = { PT: 130, OT: 125, SLP: 140 };

const SERVICE_VALUE: Record<string, number> = {
  'knee-surgery': 4850,
  'knee-imaging': 640,
  injection: 310,
  dme: 420,
  labs: 180,
};

export interface Worth {
  /** True for care that is paid by the visit. */
  perVisit: boolean;
  /** What the clinic expects to be paid: per visit, or for the whole service. */
  amount: number;
}

/** Roughly what the care is worth to the clinic. Made-up round numbers, always shown with "about". */
export function worthOf(record: AuthRecord): Worth {
  const category = clinicalProfile(record).category;
  const value = SERVICE_VALUE[category];
  if (value) return { perVisit: false, amount: value };
  const tag = record.tags.find((entry) => VISIT_RATE[entry]);
  if (tag) return { perVisit: true, amount: VISIT_RATE[tag] };
  return { perVisit: (record.orderCpts ?? []).length === 0 && !record.customOrder, amount: 120 };
}

export function dollars(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

const TURNAROUND_DAYS: Record<string, number> = {
  Aetna: 3,
  BCBS: 5,
  Cigna: 2,
  Humana: 3,
  Medicare: 4,
  UHC: 2,
  UnitedHealthcare: 2,
};

/** Business days a payer usually takes to answer once it has a complete request. */
export function turnaroundDays(payer: string): number {
  return TURNAROUND_DAYS[payer] ?? 3;
}

/** Visits to ask for when extending therapy: twice a week for six weeks, the same as a first request. */
export const EXTENSION_VISITS = 12;

/** How much longer an extension asks the approval to run. */
export const EXTENSION_DAYS = 60;
