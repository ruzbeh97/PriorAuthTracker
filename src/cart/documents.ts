import type { AuthRecord } from '../types';
import { clinicalProfile, daysFromToday, hashOf, memberIdFor, type ClinicalProfile } from './clinical';

export type DocumentGroup = 'Visit notes' | 'Orders' | 'Attachments';

export type RequirementId =
  | 'visit-note'
  | 'order'
  | 'conservative'
  | 'imaging'
  | 'insurance'
  | 'evaluation'
  | 'plan-of-care'
  | 'progress'
  | 'referral';

export interface Requirement {
  id: RequirementId;
  label: string;
}

export interface PreviewSection {
  heading: string;
  lines: string[];
}

export type DocumentPreview =
  | {
      kind: 'letter';
      title: string;
      meta: Array<[string, string]>;
      sections: PreviewSection[];
      signature?: string;
    }
  | {
      kind: 'card';
      payer: string;
      memberName: string;
      memberId: string;
      group: string;
    }
  | {
      kind: 'file';
      url: string;
      mime: string;
    };

export interface PacketDocument {
  id: string;
  group: DocumentGroup;
  title: string;
  date: string;
  source: string;
  pages: number;
  meets: RequirementId[];
  preview: DocumentPreview;
}

/** A file the authorizer added from their computer. Only kept in this browser session. */
export interface UploadedFile {
  id: string;
  name: string;
  mime: string;
  url: string;
  size: number;
  addedAt: string;
  source?: string;
}

export function requirementsFor(record: AuthRecord, profile: ClinicalProfile = clinicalProfile(record)): Requirement[] {
  if (profile.therapy) {
    return [
      { id: 'evaluation', label: 'Initial evaluation' },
      { id: 'plan-of-care', label: 'Signed plan of care' },
      { id: 'progress', label: 'Progress note from the last 30 days' },
      { id: 'referral', label: 'Referral or prescription' },
      { id: 'insurance', label: 'Insurance card, front and back' },
    ];
  }
  const rows: Requirement[] = [
    { id: 'visit-note', label: 'Visit note from the last 30 days' },
    { id: 'order', label: 'Signed order' },
  ];
  if (['knee-surgery', 'knee-imaging', 'injection', 'dme'].includes(profile.category)) {
    rows.push({ id: 'conservative', label: 'Conservative treatment documented' });
  }
  if (['knee-surgery', 'knee-imaging', 'injection'].includes(profile.category)) {
    rows.push({ id: 'imaging', label: 'Prior imaging report' });
  }
  rows.push({ id: 'insurance', label: 'Insurance card, front and back' });
  return rows;
}

function patientMeta(record: AuthRecord, dateLabel: string, date: string): Array<[string, string]> {
  return [
    ['Patient', record.patient.name],
    ['DOB', record.patient.dob],
    ['MRN', record.patient.mrn ?? '--'],
    [dateLabel, date],
    ['Provider', record.provider],
  ];
}

function signature(record: AuthRecord, date: string): string {
  return `Electronically signed by ${record.provider} on ${date}`;
}

function orderDocuments(record: AuthRecord, profile: ClinicalProfile, offset: number): PacketDocument[] {
  const recentVisit = daysFromToday(-(4 + offset));
  const olderVisit = daysFromToday(-(38 + offset));
  const orderDate = daysFromToday(-(3 + offset));
  const diagnosisLines = profile.diagnoses.map((dx) => `${dx.code}  ${dx.description}`);
  const docs: PacketDocument[] = [
    {
      id: 'visit-recent',
      group: 'Visit notes',
      title: `Visit note ${recentVisit}`,
      date: recentVisit,
      source: `${record.provider} · ${record.facility}`,
      pages: 2,
      meets: ['visit-note'],
      preview: {
        kind: 'letter',
        title: 'Office visit note',
        meta: patientMeta(record, 'Date of service', recentVisit),
        sections: [
          { heading: 'Chief complaint', lines: [profile.complaint] },
          { heading: 'History of present illness', lines: [profile.hpi] },
          { heading: 'Examination', lines: [profile.exam] },
          { heading: 'Treatment to date', lines: [profile.conservative] },
          { heading: 'Assessment', lines: [profile.assessment, ...diagnosisLines] },
          { heading: 'Plan', lines: [profile.plan] },
        ],
        signature: signature(record, recentVisit),
      },
    },
    {
      id: 'visit-older',
      group: 'Visit notes',
      title: `Visit note ${olderVisit}`,
      date: olderVisit,
      source: `${record.provider} · ${record.facility}`,
      pages: 1,
      meets: [],
      preview: {
        kind: 'letter',
        title: 'Office visit note',
        meta: patientMeta(record, 'Date of service', olderVisit),
        sections: [
          { heading: 'Chief complaint', lines: [profile.complaint] },
          { heading: 'History of present illness', lines: ['Initial visit for this complaint. Symptoms began recently.'] },
          { heading: 'Plan', lines: ['Start conservative treatment and reassess in 4 to 6 weeks.'] },
        ],
        signature: signature(record, olderVisit),
      },
    },
    {
      id: 'order',
      group: 'Orders',
      title: 'Signed order',
      date: orderDate,
      source: record.provider,
      pages: 1,
      meets: ['order'],
      preview: {
        kind: 'letter',
        title: 'Order',
        meta: patientMeta(record, 'Order date', orderDate),
        sections: [
          {
            heading: 'Ordered services',
            lines: profile.procedures.length
              ? profile.procedures.map((line) => `${line.code}  ${line.description}  ×${line.units}`)
              : [profile.service],
          },
          { heading: 'Diagnoses', lines: diagnosisLines },
          { heading: 'Clinical indication', lines: [profile.assessment] },
        ],
        signature: signature(record, orderDate),
      },
    },
  ];
  if (['knee-surgery', 'knee-imaging', 'injection', 'dme'].includes(profile.category)) {
    const ptDate = daysFromToday(-(18 + offset));
    docs.push({
      id: 'conservative',
      group: 'Attachments',
      title: 'Physical therapy summary',
      date: ptDate,
      source: `Rehab services · ${record.facility}`,
      pages: 2,
      meets: ['conservative'],
      preview: {
        kind: 'letter',
        title: 'Physical therapy progress summary',
        meta: patientMeta(record, 'Report date', ptDate),
        sections: [
          { heading: 'Course of treatment', lines: [profile.conservative] },
          { heading: 'Response', lines: ['Partial short-term improvement. Symptoms return with activity. Plateau reached.'] },
          { heading: 'Recommendation', lines: ['Refer back to the ordering provider for further evaluation.'] },
        ],
        signature: `Signed by the treating physical therapist on ${ptDate}`,
      },
    });
  }
  if (['knee-surgery', 'knee-imaging', 'injection', 'labs'].includes(profile.category)) {
    const imagingDate = daysFromToday(-(26 + offset));
    docs.push({
      id: 'imaging',
      group: 'Attachments',
      title: `${profile.imagingStudy} report`,
      date: imagingDate,
      source: 'Radiology',
      pages: 1,
      meets: profile.category === 'labs' ? [] : ['imaging'],
      preview: {
        kind: 'letter',
        title: 'Radiology report',
        meta: patientMeta(record, 'Study date', imagingDate),
        sections: [
          { heading: 'Study', lines: [profile.imagingStudy] },
          { heading: 'Indication', lines: [profile.complaint] },
          { heading: 'Findings', lines: [profile.imagingFindings] },
          { heading: 'Impression', lines: [profile.imagingFindings.split('. ')[0] + '.'] },
        ],
        signature: `Read by the attending radiologist on ${imagingDate}`,
      },
    });
  }
  return docs;
}

function therapyDocuments(record: AuthRecord, profile: ClinicalProfile, offset: number): PacketDocument[] {
  const evalDate = daysFromToday(-(44 + offset));
  const pocDate = daysFromToday(-(43 + offset));
  const progressDate = daysFromToday(-(5 + offset));
  const dailyDate = daysFromToday(-(2 + offset));
  const referralDate = daysFromToday(-(50 + offset));
  const diagnosisLines = profile.diagnoses.map((dx) => `${dx.code}  ${dx.description}`);
  const discipline = profile.serviceType;
  return [
    {
      id: 'evaluation',
      group: 'Visit notes',
      title: `${discipline} evaluation`,
      date: evalDate,
      source: `${record.provider} · ${record.facility}`,
      pages: 3,
      meets: ['evaluation'],
      preview: {
        kind: 'letter',
        title: `${discipline} initial evaluation`,
        meta: patientMeta(record, 'Date of service', evalDate),
        sections: [
          { heading: 'Reason for referral', lines: [profile.complaint] },
          { heading: 'History', lines: [profile.hpi] },
          { heading: 'Objective findings', lines: [profile.exam] },
          { heading: 'Assessment', lines: [profile.assessment, ...diagnosisLines] },
          { heading: 'Goals', lines: ['Short term (3 weeks): reduce pain and improve tolerance by 50%.', 'Long term (6 weeks): return to prior level of function.'] },
        ],
        signature: signature(record, evalDate),
      },
    },
    {
      id: 'plan-of-care',
      group: 'Orders',
      title: 'Plan of care',
      date: pocDate,
      source: `${record.provider}, co-signed by referring physician`,
      pages: 2,
      meets: ['plan-of-care'],
      preview: {
        kind: 'letter',
        title: 'Plan of care',
        meta: patientMeta(record, 'Certification date', pocDate),
        sections: [
          { heading: 'Frequency and duration', lines: ['2 times a week for 6 weeks (12 visits).'] },
          { heading: 'Interventions', lines: profile.procedures.map((line) => `${line.code}  ${line.description}`) },
          { heading: 'Diagnoses', lines: diagnosisLines },
          { heading: 'Plan', lines: [profile.plan] },
        ],
        signature: `${signature(record, pocDate)}. Physician signature on file.`,
      },
    },
    {
      id: 'progress',
      group: 'Visit notes',
      title: `Progress note ${progressDate}`,
      date: progressDate,
      source: record.provider,
      pages: 2,
      meets: ['progress'],
      preview: {
        kind: 'letter',
        title: 'Progress note',
        meta: patientMeta(record, 'Date of service', progressDate),
        sections: [
          { heading: 'Subjective', lines: ['Reports gradual improvement with home exercises. Still limited with longer activity.'] },
          { heading: 'Objective', lines: [profile.exam] },
          { heading: 'Assessment', lines: ['Progressing toward goals. Continued skilled therapy is needed to reach long-term goals.'] },
          { heading: 'Plan', lines: ['Continue plan of care. Request additional visits.'] },
        ],
        signature: signature(record, progressDate),
      },
    },
    {
      id: 'daily',
      group: 'Visit notes',
      title: `Daily note ${dailyDate}`,
      date: dailyDate,
      source: record.provider,
      pages: 1,
      meets: [],
      preview: {
        kind: 'letter',
        title: 'Daily treatment note',
        meta: patientMeta(record, 'Date of service', dailyDate),
        sections: [
          { heading: 'Treatment', lines: profile.procedures.map((line) => `${line.code}  ${line.description}`) },
          { heading: 'Response', lines: ['Tolerated treatment well. No adverse reaction.'] },
        ],
        signature: signature(record, dailyDate),
      },
    },
    {
      id: 'referral',
      group: 'Orders',
      title: 'Physician referral',
      date: referralDate,
      source: 'Referring physician',
      pages: 1,
      meets: ['referral'],
      preview: {
        kind: 'letter',
        title: 'Referral for therapy services',
        meta: patientMeta(record, 'Referral date', referralDate),
        sections: [
          { heading: 'Referred for', lines: [`${discipline}, evaluate and treat.`] },
          { heading: 'Diagnoses', lines: diagnosisLines },
        ],
        signature: `Signed by the referring physician on ${referralDate}`,
      },
    },
  ];
}

export function documentsFor(record: AuthRecord, profile: ClinicalProfile = clinicalProfile(record)): PacketDocument[] {
  const offset = hashOf(record.id) % 4;
  const clinical = profile.therapy ? therapyDocuments(record, profile, offset) : orderDocuments(record, profile, offset);
  const scanned = daysFromToday(-(180 + offset));
  return [
    ...clinical,
    {
      id: 'insurance-card',
      group: 'Attachments',
      title: 'Insurance card',
      date: scanned,
      source: 'Scanned at check-in',
      pages: 1,
      meets: ['insurance'],
      preview: {
        kind: 'card',
        payer: record.payer.name,
        memberName: record.patient.name,
        memberId: memberIdFor(record),
        group: record.payer.planId,
      },
    },
  ];
}

export function uploadedDocument(file: UploadedFile): PacketDocument {
  return {
    id: file.id,
    group: 'Attachments',
    title: file.name,
    date: file.addedAt,
    source: file.source ?? 'Uploaded from your computer',
    pages: 1,
    meets: [],
    preview: { kind: 'file', url: file.url, mime: file.mime },
  };
}
