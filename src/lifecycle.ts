import type { AuthRecord, AuthStatus } from './types';
import { parseAuthDate } from './utils';

/** States before the payer has approved anything: no auth number, dates, or visits exist yet. */
export const PRE_AUTH_STATES = new Set<string>(['Needs Authorization', 'Auth Requested']);

export const EXPIRING_WITHIN_DAYS = 14;
export const LOW_VISITS_REMAINING = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function isPreAuth(record: Pick<AuthRecord, 'state'>): boolean {
  return PRE_AUTH_STATES.has(record.state);
}

/**
 * Status describes whether an approved authorization can still be used, so it follows from the
 * workflow state, the approved dates, and the visits left rather than being stored by hand.
 */
export function deriveStatus(record: AuthRecord, today: Date = new Date()): AuthStatus {
  if (isPreAuth(record)) return 'Needs Auth';
  if (record.state === 'Archived') return 'Expired';
  const end = parseAuthDate(record.endDate);
  if (!record.authNumber.trim() && !end) return 'Needs Auth';

  const daysLeft = end ? Math.round((startOfDay(end).getTime() - startOfDay(today).getTime()) / DAY_MS) : Infinity;
  const tracksVisits = !record.orderBased && !record.customOrder && record.trackingMode !== 'CPTs' && record.visitsAuthorized > 0;
  const visitsLeft = record.visitsAuthorized - record.visitsCompleted;

  if (daysLeft < 0 || (tracksVisits && visitsLeft <= 0)) return 'Expired';
  if (daysLeft <= EXPIRING_WITHIN_DAYS || (tracksVisits && visitsLeft <= LOW_VISITS_REMAINING)) return 'Expiring Soon';
  return 'Active';
}

export function withDerivedStatus(record: AuthRecord): AuthRecord {
  const status = deriveStatus(record);
  return status === record.status ? record : { ...record, status };
}
