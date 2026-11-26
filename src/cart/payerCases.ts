import type { AuthRecord } from '../types';
import { referenceFor } from '../agent/scripts';
import { formatAuthDate, formatAuthDateFromDate } from '../utils';
import { isPreAuth } from '../lifecycle';
import { clinicalProfile } from './clinical';
import type { PortalSubmission } from './packageState';

export type CaseDecision = 'Approved' | 'Denied' | 'Pending review';

export interface PayerCase {
  id: string;
  recordId: string;
  reference: string;
  authNumber: string;
  decision: CaseDecision;
  service: string;
  codes: string[];
  submittedOn: string;
  decidedOn: string;
  validFrom: string;
  validTo: string;
  approved: string;
  provider: string;
  expired: boolean;
  reason?: string;
}

/** Payer-side denials, tied to the tracker note where the clinic recorded them. */
const DENIALS: Record<string, { noteId: string; reason: string }> = {
  '8': {
    noteId: 'n8b',
    reason:
      'Services started before authorization was requested. Retro authorization is not available on this plan. Submit a new request for the remaining care with an updated plan of care.',
  },
};

function dateOf(timestamp: string | undefined, shiftDays = 0): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + shiftDays);
  return formatAuthDateFromDate(date);
}

function codesFor(record: AuthRecord): string[] {
  if (record.orderCpts?.length) return record.orderCpts.map((entry) => entry.code).filter(Boolean);
  return clinicalProfile(record).procedures.map((line) => line.code).filter(Boolean);
}

function approvedAmount(record: AuthRecord): string {
  if (record.visitsAuthorized > 0) return `${record.visitsAuthorized} visits`;
  const units = record.approvedUnitEntries?.length
    ? record.approvedUnitEntries.map((entry) => ({ code: entry.code ?? '', units: entry.units }))
    : (record.orderCpts ?? []).map((entry) => ({ code: entry.code, units: entry.units }));
  return units.map((entry) => `${entry.units || 1} × ${entry.code}`).join(', ');
}

function latestNote(record: AuthRecord): string | undefined {
  return [...record.notes].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0]?.timestamp;
}

/** Everything the payer has on file for this member: the clinic's records with the same payer. */
export function payerCasesFor(record: AuthRecord, allRecords: AuthRecord[], submission: PortalSubmission | null): PayerCase[] {
  const sameMember = allRecords.filter(
    (entry) =>
      entry.patient.name === record.patient.name &&
      entry.patient.dob === record.patient.dob &&
      entry.payer.name === record.payer.name,
  );
  const members = sameMember.some((entry) => entry.id === record.id) ? sameMember : [record, ...sameMember];

  const cases: PayerCase[] = [];
  for (const entry of members) {
    const base = {
      recordId: entry.id,
      service: clinicalProfile(entry).service,
      codes: codesFor(entry),
      provider: entry.provider,
      authNumber: '',
      submittedOn: '',
      decidedOn: '',
      validFrom: '',
      validTo: '',
      approved: '',
      expired: false,
    };
    const denial = DENIALS[entry.id];
    if (denial) {
      const decided = entry.notes.find((note) => note.id === denial.noteId)?.timestamp;
      cases.push({
        ...base,
        id: `${entry.id}-denied`,
        reference: referenceFor(entry.id, entry.payer.name, 'denied'),
        decision: 'Denied',
        submittedOn: dateOf(decided, -2),
        decidedOn: dateOf(decided),
        reason: denial.reason,
      });
    }

    const submittedHere = entry.id === record.id ? submission : null;
    if (submittedHere) {
      cases.push({
        ...base,
        id: `${entry.id}-submitted`,
        reference: submittedHere.reference,
        decision: 'Pending review',
        submittedOn: dateOf(submittedHere.at),
      });
    } else if (entry.state === 'Auth Requested') {
      cases.push({
        ...base,
        id: `${entry.id}-pending`,
        reference: referenceFor(entry.id, entry.payer.name, 'portal'),
        decision: 'Pending review',
        submittedOn: dateOf(latestNote(entry)),
      });
    } else if (!isPreAuth(entry) && entry.authNumber) {
      cases.push({
        ...base,
        id: `${entry.id}-approved`,
        reference: referenceFor(entry.id, entry.payer.name, 'portal'),
        authNumber: entry.authNumber,
        decision: 'Approved',
        decidedOn: formatAuthDate(entry.startDate, ''),
        validFrom: formatAuthDate(entry.startDate, ''),
        validTo: formatAuthDate(entry.endDate, ''),
        approved: approvedAmount(entry),
        expired: entry.status === 'Expired',
      });
    }
  }

  const rank = (item: PayerCase) => (item.decision === 'Pending review' ? 0 : 1);
  const sortDate = (item: PayerCase) => {
    const [month, day, year] = (item.decidedOn || item.submittedOn).split('/');
    return year ? `${year}${month}${day}` : '';
  };
  return cases.sort((a, b) => rank(a) - rank(b) || sortDate(b).localeCompare(sortDate(a)));
}
