import type { AuthRecord } from '../types';
import type { AgentCase } from '../agent/types';
import { isDenied } from './queue';

// Everything here is synthetic prototype data.
//
// Agent 4.2 reads the tracker's records with three corrections. The other versions read them as
// they are, so they can still be compared with how they looked before.

/** The date of birth every demo patient was written with. */
const SHARED_DOB = '01/14/1986';

/**
 * A date of birth for each demo patient, so no two share one. A patient with several
 * authorizations keeps the same date on all of them. People on Medicare are old enough to be.
 */
const DOB: Record<string, string> = {
  'Aisha Patel': '10/02/1996',
  'Andre Mitchell': '06/06/1992',
  'Brittany Cole': '02/14/1995',
  'Carmen Ruiz': '01/28/1984',
  'Derek Williams': '12/03/1956',
  'Diana Morales': '12/19/1993',
  'Elena Volkov': '07/16/1973',
  'Gerald Washington': '09/09/1947',
  'Helen Park': '10/18/1949',
  "James O'Brien": '02/08/1960',
  'Jordan Reyes': '07/11/1990',
  'Kevin Nguyen': '03/02/1980',
  'Lily Tran': '03/25/2004',
  'Marcus Thompson': '06/17/1964',
  'Maria Chen': '08/23/1967',
  'Nadia Al-Farsi': '11/30/1987',
  'Nadia Frost': '05/30/1961',
  'Omar Hassan': '05/21/1986',
  'Owen Bradley': '11/21/1989',
  'Pepe Johnson': '07/04/1982',
  'Priya Raman': '02/27/1958',
  'Priya Sharma': '08/09/1999',
  'Rachel Foster': '09/27/1969',
  'Robert Kim': '01/05/1955',
  'Rosa Delgado': '03/08/1974',
  'Sofia Ramirez': '05/13/1978',
  'Thomas Greene': '04/22/1950',
  'Victor Amos': '09/14/1970',
  'Xavier Nielson': '04/11/2001',
};

/** A patient's date of birth as Agent 4.2 shows it. One entered by hand is kept as it was typed. */
export function dobFor(name: string, dob: string): string {
  return dob === SHARED_DOB ? DOB[name] ?? dob : dob;
}

/**
 * Team notes that disagreed with the chart. Andre Mitchell's physical therapy evaluation is for low
 * back pain, and his note spoke of ACL rehab, so the note now tells the evaluation's story.
 */
const NOTE_TEXT: Record<string, string> = {
  n22a: 'Low back rehab - core stabilization phase complete, starting work conditioning',
};

interface Corrected {
  denied: boolean;
  record: AuthRecord;
}

/** Keeps a corrected record the same object for as long as the record behind it is, so nothing downstream reruns for no reason. */
const corrected = new WeakMap<AuthRecord, Corrected>();

function correct(record: AuthRecord, denied: boolean): AuthRecord {
  const dob = dobFor(record.patient.name, record.patient.dob);
  const renoted = record.notes.some((note) => NOTE_TEXT[note.id] && note.text !== NOTE_TEXT[note.id]);
  if (dob === record.patient.dob && !renoted && !denied) return record;
  return {
    ...record,
    patient: dob === record.patient.dob ? record.patient : { ...record.patient, dob },
    notes: renoted ? record.notes.map((note) => (NOTE_TEXT[note.id] ? { ...note, text: NOTE_TEXT[note.id] } : note)) : record.notes,
    // The payer said no. The tracker keeps "Auth Requested" through a denial, which read as if nothing had happened.
    state: denied ? 'Denied' : record.state,
  };
}

/** The tracker's records as Agent 4.2 reads them: distinct dates of birth, notes that match the chart, and Denied as a state. */
export function reviewedRecords(records: AuthRecord[], cases: Record<string, AgentCase>): AuthRecord[] {
  return records.map((record) => {
    const denied = isDenied(cases[record.id]);
    const known = corrected.get(record);
    if (known && known.denied === denied) return known.record;
    const next = correct(record, denied);
    corrected.set(record, { denied, record: next });
    return next;
  });
}
