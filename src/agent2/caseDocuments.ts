import type { AuthRecord } from '../types';
import type { AgentCase, Criterion } from '../agent/types';
import { AGENT_NAMES, portalById } from '../agent/scripts';
import { clinicalProfile, daysFromToday, memberIdFor, npiFor, type ClinicalProfile } from '../cart/clinical';
import { documentsFor, uploadedDocument, type PacketDocument } from '../cart/documents';

export interface CaseDocument extends PacketDocument {
  /** The agent wrote this document rather than pulling it from the chart. */
  drafted: boolean;
  /** Added to the packet after the authorizer sent the draft back. */
  added: boolean;
  /** Criteria this document is the evidence for. */
  supports: Criterion[];
}

export interface CaseDocuments {
  packet: CaseDocument[];
  /** Chart documents the agent left out of the packet. */
  others: CaseDocument[];
}

const DATE_IN_LABEL = /(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/;

/** Packet labels carry short dates like 11/03. Resolve them to the most recent such day. */
function dateFromLabel(label: string): string | null {
  const match = DATE_IN_LABEL.exec(label);
  if (!match) return null;
  const today = new Date();
  const month = Number(match[1]) - 1;
  const day = Number(match[2]);
  let year = match[3] ? Number(match[3]) : today.getFullYear();
  if (!match[3] && new Date(year, month, day) > today) year -= 1;
  return `${String(month + 1).padStart(2, '0')}/${String(day).padStart(2, '0')}/${year}`;
}

function retitle(doc: PacketDocument, title: string, label: string): PacketDocument {
  const date = dateFromLabel(label);
  if (!date || doc.preview.kind !== 'letter') return { ...doc, title };
  const swap = (value: string) => value.split(doc.date).join(date);
  return {
    ...doc,
    title,
    date,
    preview: {
      ...doc.preview,
      meta: doc.preview.meta.map(([key, value]) => [key, swap(value)] as [string, string]),
      signature: doc.preview.signature ? swap(doc.preview.signature) : undefined,
    },
  };
}

function evidenceDoc(criterion: Criterion): string {
  return (criterion.evidence ?? '').split(' · ')[0].trim().toLowerCase();
}

function supportsFor(label: string, criteria: Criterion[]): Criterion[] {
  const name = label.toLowerCase();
  return criteria.filter((criterion) => {
    if (!criterion.met) return false;
    const source = evidenceDoc(criterion);
    return !!source && (name.includes(source) || source.includes(name));
  });
}

function agentMeta(record: AuthRecord, date: string): Array<[string, string]> {
  return [
    ['Patient', record.patient.name],
    ['DOB', record.patient.dob],
    ['Member ID', memberIdFor(record)],
    ['Prepared', date],
    ['Payer', record.payer.name],
  ];
}

function requestForm(
  record: AuthRecord,
  agentCase: AgentCase,
  profile: ClinicalProfile,
  label: string,
  criteria: Criterion[],
  author: string,
): PacketDocument {
  const today = daysFromToday(0);
  const portal = portalById(agentCase.portalId).name;
  const enclosures = agentCase.packet.filter((item) => item !== label);
  const services = profile.procedures.length
    ? profile.procedures.map((line) => `${line.code}  ${line.description}  ×${line.units}`)
    : [agentCase.snapshot.codes || agentCase.snapshot.service];
  const submitted = agentCase.reference && agentCase.stage !== 'draft_ready' && agentCase.stage !== 'assembling';
  return {
    id: 'agent-request-form',
    group: 'Attachments',
    title: label,
    date: today,
    source: `Drafted by ${author} for ${portal}`,
    pages: 2,
    meets: [],
    preview: {
      kind: 'letter',
      title: `${record.payer.name} prior authorization request`,
      meta: agentMeta(record, today),
      sections: [
        {
          heading: 'Requesting provider',
          lines: [`${agentCase.snapshot.provider} · NPI ${npiFor(agentCase.snapshot.provider)}`, agentCase.snapshot.facility],
        },
        {
          heading: 'Service requested',
          lines: [
            agentCase.snapshot.service,
            ...services,
            profile.therapy ? '12 visits · 2x per week for 6 weeks' : 'One time',
            `Requested dates: ${today} to ${daysFromToday(90)}`,
          ],
        },
        { heading: 'Diagnoses', lines: profile.diagnoses.map((dx) => `${dx.code}  ${dx.description}`) },
        {
          heading: 'Medical necessity',
          lines: criteria.map((row) =>
            row.met ? `Met: ${row.label}. Documented in ${row.evidence}.` : `Not documented: ${row.label}.`,
          ),
        },
        { heading: 'Enclosures', lines: enclosures.length ? enclosures : ['None'] },
      ],
      signature: submitted
        ? `Submitted to ${portal} by ${author}. Reference ${agentCase.reference}.`
        : `Drafted by ${author} on ${today}. Nothing is sent until you approve.`,
    },
  };
}

function appealLetter(record: AuthRecord, agentCase: AgentCase, label: string, author: string): PacketDocument {
  const today = daysFromToday(0);
  const enclosures = agentCase.packet.filter((item) => item !== label && !/form$/i.test(item));
  return {
    id: 'agent-appeal-letter',
    group: 'Attachments',
    title: label,
    date: today,
    source: `Drafted by ${author} for ${agentCase.snapshot.provider}`,
    pages: 1,
    meets: [],
    preview: {
      kind: 'letter',
      title: 'Request for reconsideration',
      meta: agentMeta(record, today),
      sections: [
        {
          heading: 'Re',
          lines: [
            `${agentCase.snapshot.service}${agentCase.snapshot.codes ? ` (${agentCase.snapshot.codes})` : ''}`,
            `Reference ${agentCase.reference ?? 'pending'}`,
          ],
        },
        { heading: 'Reason given for the denial', lines: [agentCase.denialReason ?? 'Not stated'] },
        {
          heading: 'Why the request meets criteria',
          lines: [agentCase.recommendation ?? 'The enclosed records document each criterion in the plan policy.'],
        },
        { heading: 'Enclosed', lines: enclosures.length ? enclosures : ['Supporting records'] },
      ],
      signature: `Prepared by ${author} for signature by ${agentCase.snapshot.provider}`,
    },
  };
}

/** The key a rewritten line of a drafted document is stored under. */
export function draftLineKey(docId: string, section: number, line: number): string {
  return `${docId}|${section}|${line}`;
}

/** A drafted document with the authorizer's rewritten lines in place of the agent's. */
function withEdits(doc: PacketDocument, edits: Record<string, string> | undefined): PacketDocument {
  if (!edits || doc.preview.kind !== 'letter') return doc;
  const prefix = `${doc.id}|`;
  if (!Object.keys(edits).some((key) => key.startsWith(prefix))) return doc;
  return {
    ...doc,
    preview: {
      ...doc.preview,
      sections: doc.preview.sections.map((section, sectionIndex) => ({
        ...section,
        lines: section.lines.map((line, lineIndex) => edits[draftLineKey(doc.id, sectionIndex, lineIndex)] ?? line),
      })),
    },
  };
}

function genericDoc(record: AuthRecord, label: string): PacketDocument {
  const today = daysFromToday(0);
  return {
    id: `agent-doc-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    group: 'Attachments',
    title: label,
    date: dateFromLabel(label) ?? today,
    source: 'Chart',
    pages: 1,
    meets: [],
    preview: {
      kind: 'letter',
      title: label,
      meta: [
        ['Patient', record.patient.name],
        ['DOB', record.patient.dob],
        ['Provider', record.provider],
      ],
      sections: [{ heading: 'Summary', lines: [`${label} from ${record.patient.name}'s chart.`] }],
    },
  };
}

/** Which chart document a packet label refers to. */
function chartMatch(label: string, chart: PacketDocument[], used: Set<string>): PacketDocument | undefined {
  const name = label.toLowerCase();
  const pick = (...ids: string[]) => ids.map((id) => chart.find((doc) => doc.id === id && !used.has(doc.id))).find(Boolean);
  const exact = chart.find((doc) => doc.title.toLowerCase() === name && !used.has(doc.id));
  if (exact) return exact;
  if (name.includes('visit note')) return pick('visit-recent', 'visit-older');
  if (name.includes('progress note')) return pick('progress');
  if (name.includes('evaluation')) return pick('evaluation');
  if (name.includes('plan of care')) return pick('plan-of-care');
  if (name.includes('referral')) return pick('referral');
  if (name.includes('daily note')) return pick('daily');
  if (name.includes('order')) return pick('order');
  if (name.includes('insurance')) return pick('insurance-card');
  if (/(pt|physical therapy).*(summary|discharge)/.test(name)) return pick('conservative');
  if (/(x-ray|xray|mri|ct |imaging|radiology).*report|report.*(x-ray|mri)/.test(name)) return pick('imaging');
  return undefined;
}

function studyFromLabel(doc: PacketDocument, label: string): PacketDocument {
  if (doc.id !== 'imaging' || doc.preview.kind !== 'letter') return doc;
  const study = label.replace(DATE_IN_LABEL, '').replace(/report/i, '').trim();
  return {
    ...doc,
    preview: {
      ...doc.preview,
      sections: doc.preview.sections.map((section) => (section.heading === 'Study' ? { ...section, lines: [study] } : section)),
    },
  };
}

function seedOf(value: string): number {
  let seed = 0;
  for (const char of value) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  seed ^= seed >>> 16;
  seed = Math.imul(seed, 0x45d9f3b);
  return (seed ^ (seed >>> 16)) >>> 0;
}

/** Everyday chart history. None of it is evidence for the request, which is why the agent leaves it out. */
const HISTORY_KINDS: Array<{ title: string; group: PacketDocument['group']; source: (record: AuthRecord) => string; lines: string[] }> = [
  { title: 'Office visit note', group: 'Visit notes', source: (r) => `${r.provider} · ${r.facility}`, lines: ['Routine follow-up. No change to the plan.'] },
  { title: 'Telephone encounter', group: 'Visit notes', source: (r) => `${r.provider}`, lines: ['Patient called with a medication question. Advised and documented.'] },
  { title: 'Nursing note', group: 'Visit notes', source: (r) => r.facility, lines: ['Vitals taken. Patient tolerated the visit well.'] },
  { title: 'Lab results: CBC', group: 'Attachments', source: () => 'Lab interface', lines: ['All values within reference range.'] },
  { title: 'Lab results: Basic metabolic panel', group: 'Attachments', source: () => 'Lab interface', lines: ['All values within reference range.'] },
  { title: 'Lab results: Lipid panel', group: 'Attachments', source: () => 'Lab interface', lines: ['LDL mildly elevated. Recheck in 12 months.'] },
  { title: 'Medication list', group: 'Attachments', source: (r) => `Reconciled by ${r.provider}`, lines: ['Reconciled at the visit. No new interactions.'] },
  { title: 'Problem list', group: 'Attachments', source: (r) => `Updated by ${r.provider}`, lines: ['Reviewed and updated.'] },
  { title: 'Allergy list', group: 'Attachments', source: () => 'Intake', lines: ['No known drug allergies.'] },
  { title: 'Patient intake questionnaire', group: 'Attachments', source: () => 'Patient portal', lines: ['Completed before the visit.'] },
  { title: 'Consent to treat', group: 'Attachments', source: () => 'Signed at check-in', lines: ['Signed and witnessed.'] },
  { title: 'Prescription renewal', group: 'Orders', source: (r) => r.provider, lines: ['Renewed for 90 days.'] },
  { title: 'Patient portal message', group: 'Attachments', source: () => 'Patient portal', lines: ['Patient asked about scheduling. Front desk replied.'] },
  { title: 'Vital signs flowsheet', group: 'Attachments', source: (r) => r.facility, lines: ['Blood pressure and weight trend recorded.'] },
  { title: 'Discharge instructions', group: 'Attachments', source: (r) => r.facility, lines: ['Reviewed with the patient. Copy given.'] },
];

/** A chart builds up over years. Each patient gets 30 to 50 older documents, the same ones on every load. */
function chartHistory(record: AuthRecord): PacketDocument[] {
  const count = 30 + (seedOf(`count:${record.id}`) % 21);
  const docs: PacketDocument[] = [];
  let daysBack = 40;
  for (let index = 0; index < count; index += 1) {
    const seed = seedOf(`${record.id}:${index}`);
    const kind = HISTORY_KINDS[seed % HISTORY_KINDS.length];
    daysBack += 6 + (seed % 23);
    const date = daysFromToday(-daysBack);
    docs.push({
      id: `history-${index}`,
      group: kind.group,
      title: `${kind.title} ${date}`,
      date,
      source: kind.source(record),
      pages: 1 + (seed % 3),
      meets: [],
      preview: {
        kind: 'letter',
        title: kind.title,
        meta: [
          ['Patient', record.patient.name],
          ['DOB', record.patient.dob],
          ['Date', date],
        ],
        sections: [{ heading: 'Summary', lines: kind.lines }],
        signature: `Filed ${date}`,
      },
    });
  }
  return docs;
}

function sortValueOf(date: string): number {
  const [month, day, year] = date.split('/').map(Number);
  return year && month && day ? new Date(year, month - 1, day).getTime() : 0;
}

/** `author` is the name the agent's own drafts are signed with. It differs where one agent does all the work. */
export function caseDocumentsFor(
  record: AuthRecord,
  agentCase: AgentCase | undefined,
  criteria: Criterion[],
  author: string = AGENT_NAMES.drafting,
): CaseDocuments {
  const profile = clinicalProfile(record);
  const chart = [
    ...(agentCase?.uploads ?? []).map(uploadedDocument),
    ...documentsFor(record, profile),
    ...chartHistory(record),
  ];
  if (!agentCase) {
    return {
      packet: [],
      others: [...chart]
        .sort((a, b) => sortValueOf(b.date) - sortValueOf(a.date))
        .map((doc) => ({ ...doc, drafted: false, added: false, supports: [] })),
    };
  }

  const used = new Set<string>();
  const packet = agentCase.packet.map((label): CaseDocument => {
    const added = label === agentCase.packetAdded;
    const supports = supportsFor(label, criteria);
    if (/request form$|precertification form$/i.test(label)) {
      return { ...withEdits(requestForm(record, agentCase, profile, label, criteria, author), agentCase.draftEdits), drafted: true, added, supports };
    }
    if (/appeal letter/i.test(label)) {
      return { ...withEdits(appealLetter(record, agentCase, label, author), agentCase.draftEdits), drafted: true, added, supports };
    }
    const match = chartMatch(label, chart, used);
    if (match) used.add(match.id);
    // Dated labels name one specific note; generic ones read better with the chart's own title.
    const title = match && !DATE_IN_LABEL.test(label) ? match.title : label;
    const doc = match ? studyFromLabel(retitle(match, title, label), label) : genericDoc(record, label);
    return { ...doc, drafted: false, added, supports };
  });

  const others = chart
    .filter((doc) => !used.has(doc.id))
    .sort((a, b) => sortValueOf(b.date) - sortValueOf(a.date))
    .map((doc): CaseDocument => ({ ...doc, drafted: false, added: false, supports: [] }));
  return { packet, others };
}
