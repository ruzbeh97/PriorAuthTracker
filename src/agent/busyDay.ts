import type { AuthRecord } from '../types';
import {
  approvalMessage,
  authDate,
  extensionCriteria,
  extensionPacket,
  minutesAgo,
  patientText,
} from './scripts';
import type { AgentCase, CaseSnapshot, CommMessage, Criterion, ExtensionRequest, SmsDraft } from './types';

// Everything in this file is synthetic prototype data: invented names, reserved 555-01xx phone
// numbers, and .example email domains.
//
// A normal demo day has seven authorizations that need the authorizer. A real one can have several
// times that, so this seeds eighteen more: five at risk and thirteen that only need a sign-off,
// across every payer, with different deadlines and different levels of confidence. Each service is
// one the demo's chart documents know how to describe, so a request and its chart agree.

/** Every record and request seeded for a busy day carries this in its id. */
export const BUSY_PREFIX = 'busy-';

export function isBusyRecord(recordId: string | undefined): boolean {
  return !!recordId && recordId.startsWith(BUSY_PREFIX);
}

type Service = 'knee-mri' | 'arthroscopy' | 'injection' | 'orthosis' | 'labs' | 'pt' | 'ot' | 'slp';

const SERVICES: Record<Service, { name: string; codes: string; tags: string[]; orders: Array<[title: string, code: string, units: string]> }> = {
  'knee-mri': {
    name: 'MRI of the knee',
    codes: '73721',
    tags: ['CPT AUTHORIZATION'],
    orders: [['MRI any joint of lower extremity', '73721', '1']],
  },
  arthroscopy: {
    name: 'Knee arthroscopy',
    codes: '29881',
    tags: ['CPT AUTHORIZATION'],
    orders: [['Arthroscopy, knee, surgical', '29881', '1']],
  },
  injection: {
    name: 'Joint injection',
    codes: 'J1010, 20610',
    tags: ['CPT AUTHORIZATION'],
    orders: [
      ['Injection, methylprednisolone acetate, 1 mg', 'J1010', '40'],
      ['Drain/inj joint/bursa w/o us', '20610', '1'],
    ],
  },
  orthosis: {
    name: 'Knee orthosis',
    codes: 'L1832',
    tags: ['CPT AUTHORIZATION'],
    orders: [['Knee orthosis, adjustable', 'L1832', '1']],
  },
  labs: {
    name: 'Lab panel and imaging',
    codes: '85025, 80053, 75956',
    tags: ['CPT AUTHORIZATION'],
    orders: [
      ['Complete CBC with auto differential', '85025', '1'],
      ['Comprehensive metabolic panel', '80053', '1'],
      ['Xray endovasc thor ao repr', '75956', '1'],
    ],
  },
  pt: { name: 'Physical therapy visits', codes: '', tags: ['PT'], orders: [] },
  ot: { name: 'Occupational therapy visits', codes: '', tags: ['OT'], orders: [] },
  slp: { name: 'Speech therapy visits', codes: '', tags: ['SLP'], orders: [] },
};

const PLAN_ID: Record<string, string> = {
  Aetna: '00332',
  BCBS: '00621',
  Cigna: '00187',
  Humana: '00556',
  Medicare: '00901',
  UnitedHealthcare: '02940',
};

/** Where each payer's requests are filed, and the prefix its reference numbers carry. */
const PORTAL: Record<string, { id: string; reference: string }> = {
  Aetna: { id: 'availity', reference: 'AET' },
  BCBS: { id: 'availity', reference: 'BCBS' },
  Humana: { id: 'availity', reference: 'HUM' },
  Cigna: { id: 'evicore', reference: 'EVC' },
  Medicare: { id: 'medicare', reference: 'MCR' },
  UnitedHealthcare: { id: 'uhc', reference: 'UHC' },
};

/** The form each portal calls its request by, as the packet lists it. */
function formFor(payer: string): string {
  if (payer === 'Cigna') return 'eviCore request form';
  return payer === 'Aetna' ? 'Aetna precertification form' : `${payer} request form`;
}

interface Person {
  /** The number in the record's id, which also seeds its reference numbers. */
  number: number;
  name: string;
  dob: string;
  mrn: string;
  payer: keyof typeof PLAN_ID;
  service: Service;
  provider: string;
  facility: string;
  assignedTo: string;
}

function recordFor(person: Person, fields: Partial<AuthRecord> = {}): AuthRecord {
  const id = `${BUSY_PREFIX}${person.number}`;
  const service = SERVICES[person.service];
  const orders = service.orders.map(([orderTitle, code, units], index) => ({
    orderId: `${id}-${String.fromCharCode(97 + index)}`,
    orderTitle,
    code,
    trackingType: 'Units' as const,
    units,
  }));
  return {
    id,
    patient: { name: person.name, dob: person.dob, mrn: person.mrn },
    authNumber: '',
    payer: { name: person.payer, planId: PLAN_ID[person.payer] },
    startDate: '',
    endDate: '',
    visitsAuthorized: 0,
    visitsCompleted: 0,
    visitsScheduled: 0,
    state: 'Needs Authorization',
    status: 'Needs Auth',
    facility: person.facility,
    provider: person.provider,
    assignedTo: person.assignedTo,
    tags: service.tags,
    notes: [],
    ...(orders.length > 0 ? { orderBased: true, orderCpts: orders } : {}),
    ...fields,
  };
}

function snapshotOf(person: Person): CaseSnapshot {
  const service = SERVICES[person.service];
  return {
    patientName: person.name,
    payerName: person.payer,
    provider: person.provider,
    facility: person.facility,
    service: service.name,
    codes: service.codes,
  };
}

function referenceOf(person: Person, round = 0): string {
  return `${PORTAL[person.payer].reference}-R-${String(6_204_117 + person.number * 37_913 + round * 1_009)}`;
}

function caseFor(person: Person, fields: Partial<AgentCase> & Pick<AgentCase, 'stage' | 'criteria' | 'packet' | 'events'>): AgentCase {
  return {
    recordId: `${BUSY_PREFIX}${person.number}`,
    round: 'initial',
    snapshot: snapshotOf(person),
    portalId: PORTAL[person.payer].id,
    submitStep: 0,
    outcome: { kind: 'approved', via: 'email' },
    live: false,
    // A real payer takes days. Only the tour's request and the ones around it answer within seconds.
    slowPayer: true,
    updatedAt: fields.events.at(-1)?.at ?? minutesAgo(30),
    ...fields,
  };
}

function criteria(rows: Array<[label: string, evidence: string | null]>): Criterion[] {
  return rows.map(([label, evidence], index) => ({ id: `c${index}`, label, met: evidence !== null, evidence: evidence ?? undefined }));
}

/** A clean draft the agent built from an order, with every criterion matched to a typed, dated note. */
function cleanDraft(person: Person, rows: Array<[string, string]>, packet: string[], builtMinutesAgo: number): AgentCase {
  const id = `${BUSY_PREFIX}${person.number}`;
  return caseFor(person, {
    stage: 'draft_ready',
    criteria: criteria(rows),
    packet: [...packet, formFor(person.payer)],
    events: [
      { id: `${id}-e0`, at: minutesAgo(builtMinutesAgo + 2), text: `Picked up the order from ${person.provider}'s visit note` },
      {
        id: `${id}-e1`,
        at: minutesAgo(builtMinutesAgo + 1),
        text: `Matched ${rows.length} of ${rows.length} ${person.payer} criteria to the chart`,
      },
      { id: `${id}-e2`, at: minutesAgo(builtMinutesAgo), text: 'Drafted the request and packet' },
    ],
  });
}

const KNEE_MRI_ROWS = (visit: string, xray: string): Array<[string, string]> => [
  ['Knee pain for 6 weeks or longer', `Visit note ${visit} · history`],
  ['Conservative treatment tried first', 'PT progress summary · 8 visits over 6 weeks'],
  ['X-ray completed before MRI', `X-ray report ${xray} · no fracture`],
  ['Exam suggests internal derangement', `Visit note ${visit} · positive McMurray`],
];

const ARTHROSCOPY_ROWS = (visit: string, mri: string): Array<[string, string]> => [
  ['MRI confirms a meniscal tear', `MRI report ${mri}`],
  ['Mechanical symptoms documented', `Visit note ${visit} · locking and catching`],
  ['Conservative treatment failed', 'PT discharge summary · 6 weeks'],
];

const INJECTION_ROWS = (visit: string, earlier: string): Array<[string, string]> => [
  ['Diagnosis of knee osteoarthritis', `Visit note ${visit} · assessment`],
  ['Pain limits daily activity', `Visit note ${visit} · history`],
  ['Trial of oral anti-inflammatories', `Visit note ${earlier} · naproxen 500 mg, 6 weeks`],
];

/** A therapy request rests on a referral that reached the chart as a scan, which is worth a second look. */
const THERAPY_ROWS = (provider: string): Array<[string, string]> => [
  ['Signed plan of care on file', `Plan of care · ${provider}`],
  ['Diagnosis supports the service', 'Evaluation · assessment'],
  ['Referral or order on file', 'Referral · scanned document'],
  ['Progress documented in the last 30 days', 'Latest progress note'],
];

const THERAPY_PACKET = ['Evaluation', 'Plan of care', 'Latest progress note'];

interface Seeded {
  record: AuthRecord;
  agentCase: AgentCase;
  messages?: CommMessage[];
  /** True when a text to the patient is drafted and waiting to be sent. */
  text?: boolean;
}

function denialLetter(person: Person, options: { id: string; channel: 'fax' | 'email'; reason: string; short: string; replyBy: string; minutes: number }): CommMessage {
  const { name, payer, provider } = person;
  const service = SERVICES[person.service];
  const reference = referenceOf(person);
  const fax = options.channel === 'fax';
  return {
    id: options.id,
    channel: options.channel,
    direction: 'in',
    from: fax ? `${payer} Clinical Review` : `${payer} Prior Authorization`,
    fromDetail: fax ? `(555) 010-01${30 + person.number}` : `priorauth@${payer.toLowerCase()}-notices.example`,
    subject: fax ? `Adverse determination: ${name}` : `Determination: not approved. Reference ${reference}`,
    preview: `Request for ${name} was not approved. ${options.short}.`,
    body: [
      ...(fax ? ['NOTICE OF ADVERSE DETERMINATION'] : []),
      `Reference: ${reference}`,
      `Patient: ${name}`,
      `Requesting provider: ${provider}`,
      `Service: ${service.name}${service.codes ? ` (${service.codes})` : ''}`,
      `The request is not approved as submitted. ${options.reason}.`,
      `You may send an appeal with the missing documentation, or ask for a peer-to-peer review, by ${options.replyBy}.`,
    ],
    receivedAt: minutesAgo(options.minutes),
    unread: true,
    recordId: `${BUSY_PREFIX}${person.number}`,
    patientName: name,
    ...(fax ? { pages: 2 } : {}),
    agentRead: {
      decision: 'denied',
      summary: `${payer} did not approve ${service.name.toLowerCase()} for ${name}.`,
      fields: [
        { label: 'Decision', value: 'Not approved' },
        { label: 'Reason', value: options.short },
        { label: 'Appeal by', value: options.replyBy },
        { label: 'Reference', value: reference },
      ],
    },
  };
}

function daysAgoNote(days: number, hour: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 15, 0, 0);
  return date.toISOString();
}

/** Five that are at risk: a denial, a draft that would bounce, a visit ahead of its answer, an approval running out, and care given with no approval. */
function atRisk(): Seeded[] {
  const lena: Person = {
    number: 1,
    name: 'Lena Ortiz',
    dob: '06/22/1979',
    mrn: 'MRN-02104-5521',
    payer: 'Humana',
    service: 'arthroscopy',
    provider: 'Marcus Hale MD',
    facility: 'Hale Orthopedics',
    assignedTo: 'Jaime Mandela',
  };
  const lenaFax = 'msg-busy-1-fax';
  const samuel: Person = {
    number: 2,
    name: 'Samuel Okafor',
    dob: '02/03/1968',
    mrn: 'MRN-02117-3304',
    payer: 'BCBS',
    service: 'orthosis',
    provider: 'Alicia Nunez',
    facility: 'Northside DME',
    assignedTo: 'Jaime Mandela',
  };
  const hannah: Person = {
    number: 3,
    name: 'Hannah Lindqvist',
    dob: '09/11/1991',
    mrn: 'MRN-02126-7718',
    payer: 'Aetna',
    service: 'ot',
    provider: 'Sarah Adams',
    facility: 'Riverside Clinic',
    assignedTo: 'Jaime Mandela',
  };
  const walter: Person = {
    number: 4,
    name: 'Walter Finch',
    dob: '03/09/1948',
    mrn: 'MRN-02133-9042',
    payer: 'Medicare',
    service: 'pt',
    provider: 'Jon Jones',
    facility: 'Sunnybrook Hospital',
    assignedTo: 'Jaime Mandela',
  };
  const imani: Person = {
    number: 5,
    name: 'Imani Brooks',
    dob: '12/30/1983',
    mrn: 'MRN-02141-2260',
    payer: 'UnitedHealthcare',
    service: 'slp',
    provider: 'Dr. Li',
    facility: 'Westside Rehab',
    assignedTo: 'Jaime Mandela',
  };

  return [
    {
      record: recordFor(lena, { state: 'Auth Requested', confidence: 'Pending' }),
      agentCase: caseFor(lena, {
        stage: 'denied',
        criteria: criteria(ARTHROSCOPY_ROWS('11/12', '11/05')),
        packet: ['Visit note 11/12', 'PT discharge summary', formFor('Humana')],
        submitStep: 4,
        reference: referenceOf(lena),
        sourceId: lenaFax,
        denialReason: 'The MRI report was not included with the request',
        recommendation:
          'The chart has it: the MRI report from 11/05 shows a complex tear of the medial meniscus. It was not in the first packet. An appeal with the report attached answers the reviewer directly.',
        events: [
          { id: 'busy-1-e0', at: minutesAgo(60 * 49), text: 'You approved the draft' },
          { id: 'busy-1-e1', at: minutesAgo(60 * 49 - 1), text: `Submitted to Availity. Reference ${referenceOf(lena)}` },
          { id: 'busy-1-e2', at: minutesAgo(95), text: 'Read a fax from Humana: not approved', sourceId: lenaFax },
          { id: 'busy-1-e3', at: minutesAgo(94), text: 'Found the MRI report in the chart, dated 11/05' },
        ],
      }),
      messages: [
        denialLetter(lena, {
          id: lenaFax,
          channel: 'fax',
          reason: 'The MRI report supporting the diagnosis was not included with the request',
          short: 'MRI report not included',
          replyBy: authDate(9),
          minutes: 95,
        }),
      ],
    },
    {
      record: recordFor(samuel),
      agentCase: caseFor(samuel, {
        stage: 'draft_ready',
        criteria: criteria([
          ['Order signed by the ordering provider', 'Signed order 11/20'],
          ['Instability documented on exam', 'Visit note 11/18 · exam'],
          ['Fitting note from the supplier', null],
        ]),
        packet: ['Visit note 11/18', 'Signed order 11/20', formFor('BCBS')],
        events: [
          { id: 'busy-2-e0', at: minutesAgo(72), text: "Picked up the order from Alicia Nunez's visit note" },
          { id: 'busy-2-e1', at: minutesAgo(71), text: 'Matched 2 of 3 BCBS criteria to the chart' },
          { id: 'busy-2-e2', at: minutesAgo(70), text: 'Drafted the request and packet' },
        ],
      }),
    },
    {
      record: recordFor(hannah, {
        state: 'Auth Requested',
        visitsScheduled: 2,
        confidence: 'Pending',
        notes: [{ id: 'busy-3-n0', text: 'Request submitted to Aetna through Availity', author: 'Emma Smith', timestamp: daysAgoNote(1, 11) }],
      }),
      agentCase: caseFor(hannah, {
        stage: 'awaiting_payer',
        criteria: criteria(THERAPY_ROWS('Sarah Adams')),
        packet: [...THERAPY_PACKET, formFor('Aetna')],
        submitStep: 4,
        reference: referenceOf(hannah),
        events: [
          { id: 'busy-3-e0', at: minutesAgo(60 * 26), text: `Submitted to Availity. Reference ${referenceOf(hannah)}` },
          { id: 'busy-3-e1', at: minutesAgo(35), text: 'Checked Availity. No decision yet' },
        ],
      }),
    },
    {
      record: recordFor(walter, {
        state: 'Authorized',
        status: 'Expiring Soon',
        authNumber: 'AUTH-MED_6120',
        startDate: authDate(-40),
        endDate: authDate(20),
        visitsAuthorized: 12,
        visitsCompleted: 11,
        visitsScheduled: 1,
        confidence: 'Confirmed',
        notes: [
          {
            id: 'busy-4-n0',
            text: 'Making steady progress. May need more visits to finish the program',
            author: 'Jon Jones',
            timestamp: daysAgoNote(3, 15),
          },
        ],
      }),
      agentCase: caseFor(walter, {
        stage: 'monitoring',
        criteria: criteria(THERAPY_ROWS('Jon Jones')),
        packet: [...THERAPY_PACKET, formFor('Medicare')],
        events: [{ id: 'busy-4-e0', at: minutesAgo(180), text: 'Watching utilization and the end date' }],
      }),
    },
    {
      record: recordFor(imani, {
        visitsCompleted: 2,
        notes: [
          {
            id: 'busy-5-n0',
            text: 'Started treatment after the swallow study. Authorization is not on file yet',
            author: 'Dr. Li',
            timestamp: daysAgoNote(4, 10),
          },
        ],
      }),
      agentCase: caseFor(imani, {
        stage: 'draft_ready',
        criteria: criteria([
          ['Signed plan of care on file', null],
          ['Diagnosis supports the service', 'Evaluation · assessment'],
          ['Referral or order on file', 'Referral 11/14 · from ENT'],
          ['Swallow study in the last 30 days', 'Modified barium swallow study 11/17'],
        ]),
        packet: ['Evaluation', 'Referral 11/14', 'Modified barium swallow study 11/17', formFor('UnitedHealthcare')],
        events: [
          { id: 'busy-5-e0', at: minutesAgo(58), text: 'Matched 3 of 4 UnitedHealthcare criteria to the chart' },
          { id: 'busy-5-e1', at: minutesAgo(57), text: 'Drafted the request and packet' },
        ],
      }),
    },
  ];
}

/** Thirteen that only need a sign-off: clean drafts, texts to send, and two drafts that are a judgment call. */
function readyToFinish(): Seeded[] {
  const drafts: Array<{ person: Person; rows: Array<[string, string]>; packet: string[]; minutes: number }> = [
    {
      person: {
        number: 6,
        name: 'Malik Barnes',
        dob: '04/17/1994',
        mrn: 'MRN-02155-6187',
        payer: 'Aetna',
        service: 'knee-mri',
        provider: 'Dana Whitfield PA-C',
        facility: 'Riverside Imaging',
        assignedTo: 'Jaime Mandela',
      },
      rows: KNEE_MRI_ROWS('11/19', '11/04'),
      packet: ['Visit note 11/19', 'PT progress summary', 'X-ray report 11/04'],
      minutes: 44,
    },
    {
      person: {
        number: 7,
        name: 'Joyce Tanaka',
        dob: '08/05/1972',
        mrn: 'MRN-02162-0419',
        payer: 'BCBS',
        service: 'arthroscopy',
        provider: 'Marcus Hale MD',
        facility: 'Hale Orthopedics',
        assignedTo: 'Jaime Mandela',
      },
      rows: ARTHROSCOPY_ROWS('11/21', '11/10'),
      packet: ['Visit note 11/21', 'MRI report 11/10', 'PT discharge summary'],
      minutes: 52,
    },
    {
      person: {
        number: 8,
        name: 'Peter Novak',
        dob: '01/26/1963',
        mrn: 'MRN-02170-8835',
        payer: 'Cigna',
        service: 'injection',
        provider: 'Marcus Hale MD',
        facility: 'MAIN OFFICE',
        assignedTo: 'Jaime Mandela',
      },
      rows: INJECTION_ROWS('11/20', '10/23'),
      packet: ['Visit note 11/20', 'Visit note 10/23'],
      minutes: 61,
    },
    {
      person: {
        number: 9,
        name: 'Luis Herrera',
        dob: '10/14/1988',
        mrn: 'MRN-02184-1276',
        payer: 'Humana',
        service: 'knee-mri',
        provider: 'Dana Whitfield PA-C',
        facility: 'Riverside Imaging',
        assignedTo: 'Jaime Mandela',
      },
      rows: KNEE_MRI_ROWS('11/24', '11/11'),
      packet: ['Visit note 11/24', 'PT progress summary', 'X-ray report 11/11'],
      minutes: 33,
    },
    {
      person: {
        number: 10,
        name: 'Grace Kowalski',
        dob: '05/02/1959',
        mrn: 'MRN-02191-4650',
        payer: 'UnitedHealthcare',
        service: 'injection',
        provider: 'Marcus Hale MD',
        facility: 'MAIN OFFICE',
        assignedTo: 'Jaime Mandela',
      },
      rows: INJECTION_ROWS('11/23', '10/19'),
      packet: ['Visit note 11/23', 'Visit note 10/19'],
      minutes: 29,
    },
    {
      person: {
        number: 11,
        name: 'Daniel Abara',
        dob: '11/02/1951',
        mrn: 'MRN-02203-7391',
        payer: 'Medicare',
        service: 'orthosis',
        provider: 'Alicia Nunez',
        facility: 'Northside DME',
        assignedTo: 'Jaime Mandela',
      },
      rows: [
        ['Order signed by the ordering provider', 'Signed order 11/24'],
        ['Instability documented on exam', 'Visit note 11/21 · exam'],
        ['Fitting note from the supplier', 'Fitting note 11/25'],
      ],
      packet: ['Visit note 11/21', 'Signed order 11/24', 'Fitting note 11/25'],
      minutes: 38,
    },
    {
      person: {
        number: 12,
        name: 'Mei Sato',
        dob: '07/19/1976',
        mrn: 'MRN-02216-5508',
        payer: 'Aetna',
        service: 'labs',
        provider: 'Dana Whitfield PA-C',
        facility: 'Athelas Core Lab',
        assignedTo: 'Jaime Mandela',
      },
      rows: [
        ['Orders signed by the ordering provider', 'Signed orders · Dana Whitfield PA-C'],
        ['Diagnosis supports each code', 'Visit note 11/23 · assessment'],
        ['Clinical notes support CPT 75956', 'Visit note 11/23 · plan'],
      ],
      packet: ['Visit note 11/23', 'Signed orders'],
      minutes: 47,
    },
  ];

  const tessa: Person = {
    number: 13,
    name: 'Tessa Moreau',
    dob: '03/28/1997',
    mrn: 'MRN-02228-3142',
    payer: 'Cigna',
    service: 'ot',
    provider: 'Dr. Li',
    facility: 'Westside Rehab',
    assignedTo: 'Jaime Mandela',
  };
  const arjun: Person = {
    number: 14,
    name: 'Arjun Mehta',
    dob: '09/06/1985',
    mrn: 'MRN-02237-9067',
    payer: 'BCBS',
    service: 'pt',
    provider: 'Jon Jones',
    facility: 'Sunnybrook Hospital',
    assignedTo: 'Jaime Mandela',
  };
  const ruth: Person = {
    number: 15,
    name: 'Ruth Coleman',
    dob: '12/12/1966',
    mrn: 'MRN-02245-2713',
    payer: 'Humana',
    service: 'arthroscopy',
    provider: 'Marcus Hale MD',
    facility: 'Hale Orthopedics',
    assignedTo: 'Jaime Mandela',
  };
  const caleb: Person = {
    number: 16,
    name: 'Caleb Winters',
    dob: '02/21/2001',
    mrn: 'MRN-02259-6824',
    payer: 'UnitedHealthcare',
    service: 'knee-mri',
    provider: 'Dana Whitfield PA-C',
    facility: 'Riverside Imaging',
    assignedTo: 'Jaime Mandela',
  };
  const noor: Person = {
    number: 17,
    name: 'Noor Haddad',
    dob: '06/08/1990',
    mrn: 'MRN-02264-4395',
    payer: 'Aetna',
    service: 'pt',
    provider: 'Sarah Adams',
    facility: 'Riverside Clinic',
    assignedTo: 'Jaime Mandela',
  };
  const evelyn: Person = {
    number: 18,
    name: 'Evelyn Shaw',
    dob: '07/27/1944',
    mrn: 'MRN-02271-1580',
    payer: 'Medicare',
    service: 'injection',
    provider: 'Marcus Hale MD',
    facility: 'MAIN OFFICE',
    assignedTo: 'Jaime Mandela',
  };

  const therapyDraft = (person: Person, minutes: number): AgentCase => {
    const id = `${BUSY_PREFIX}${person.number}`;
    return caseFor(person, {
      stage: 'draft_ready',
      criteria: criteria(THERAPY_ROWS(person.provider)),
      packet: [...THERAPY_PACKET, formFor(person.payer)],
      events: [
        { id: `${id}-e0`, at: minutesAgo(minutes + 1), text: `Matched 4 of 4 ${person.payer} criteria to the chart` },
        { id: `${id}-e1`, at: minutesAgo(minutes), text: 'Drafted the request and packet' },
      ],
    });
  };

  // Ruth's approval came by email, and Caleb's was read from the portal's status page.
  const ruthAuth = 'HUM-PA-4417302';
  const ruthEmail = 'msg-busy-15-email';
  const ruthCase = caseFor(ruth, {
    stage: 'approved',
    criteria: criteria(ARTHROSCOPY_ROWS('11/14', '11/03')),
    packet: ['Visit note 11/14', 'MRI report 11/03', 'PT discharge summary', formFor('Humana')],
    submitStep: 4,
    reference: referenceOf(ruth),
    sourceId: ruthEmail,
    patientNotice: 'drafted',
    events: [
      { id: 'busy-15-e0', at: minutesAgo(60 * 28), text: 'You approved the draft' },
      { id: 'busy-15-e1', at: minutesAgo(60 * 28 - 1), text: `Submitted to Availity. Reference ${referenceOf(ruth)}` },
      { id: 'busy-15-e2', at: minutesAgo(64), text: 'Read an email from Humana: approved', sourceId: ruthEmail },
      { id: 'busy-15-e3', at: minutesAgo(64), text: 'Recorded the authorization number, dates, and state' },
      { id: 'busy-15-e4', at: minutesAgo(63), text: 'Drafted a text to Ruth about scheduling' },
    ],
  });
  const ruthLetter = approvalMessage(
    ruthCase,
    { authNumber: ruthAuth, start: authDate(0), end: authDate(90), reference: referenceOf(ruth) },
    ruthEmail,
    minutesAgo(64),
  );

  const calebAuth = 'UHC-PA-5120846';
  const calebCase = caseFor(caleb, {
    stage: 'approved',
    criteria: criteria(KNEE_MRI_ROWS('11/17', '11/02')),
    packet: ['Visit note 11/17', 'PT progress summary', 'X-ray report 11/02', formFor('UnitedHealthcare')],
    submitStep: 4,
    reference: referenceOf(caleb),
    outcome: { kind: 'approved', via: 'portal' },
    portalSourceAt: minutesAgo(41),
    patientNotice: 'drafted',
    events: [
      { id: 'busy-16-e0', at: minutesAgo(60 * 30), text: 'You approved the draft' },
      { id: 'busy-16-e1', at: minutesAgo(60 * 30 - 1), text: `Submitted to UnitedHealthcare Provider Portal. Reference ${referenceOf(caleb)}` },
      { id: 'busy-16-e2', at: minutesAgo(41), text: 'Checked UnitedHealthcare Provider Portal: approved' },
      { id: 'busy-16-e3', at: minutesAgo(41), text: 'Recorded the authorization number, dates, and state' },
      { id: 'busy-16-e4', at: minutesAgo(40), text: 'Drafted a text to Caleb about scheduling' },
    ],
  });

  const extension: ExtensionRequest = { visits: 12, visitsAuthorized: 16, visitsUsed: 13, endDate: authDate(85) };
  const evelynEmail = 'msg-busy-18-email';

  return [
    ...drafts.map(({ person, rows, packet, minutes }) => ({ record: recordFor(person), agentCase: cleanDraft(person, rows, packet, minutes) })),
    // A visit is on the schedule for Tessa, so her draft carries a date. Nothing is booked for Arjun.
    { record: recordFor(tessa, { visitsScheduled: 1 }), agentCase: therapyDraft(tessa, 36) },
    { record: recordFor(arjun), agentCase: therapyDraft(arjun, 55) },
    {
      record: recordFor(ruth, {
        state: 'Authorized',
        status: 'Active',
        authNumber: ruthAuth,
        startDate: authDate(0),
        endDate: authDate(90),
        confidence: 'Confirmed',
        approvedUnitEntries: [{ id: 'busy-15-approved', units: '1', code: '29881' }],
      }),
      agentCase: ruthCase,
      messages: ruthLetter ? [ruthLetter] : [],
      text: true,
    },
    {
      record: recordFor(caleb, {
        state: 'Authorized',
        status: 'Active',
        authNumber: calebAuth,
        startDate: authDate(0),
        endDate: authDate(90),
        confidence: 'Confirmed',
        approvedUnitEntries: [{ id: 'busy-16-approved', units: '1', code: '73721' }],
      }),
      agentCase: calebCase,
      text: true,
    },
    {
      record: recordFor(noor, {
        state: 'Authorized',
        status: 'Expiring Soon',
        authNumber: 'AUTH-AET_5568',
        startDate: authDate(-45),
        endDate: authDate(25),
        visitsAuthorized: 16,
        visitsCompleted: 13,
        visitsScheduled: 2,
        confidence: 'Confirmed',
        notes: [
          {
            id: 'busy-17-n0',
            text: 'Tolerating the program well. Wants to finish it before returning to work',
            author: 'Sarah Adams',
            timestamp: daysAgoNote(2, 14),
          },
        ],
      }),
      agentCase: caseFor(noor, {
        stage: 'draft_ready',
        round: 'extension',
        extension,
        criteria: extensionCriteria(snapshotOf(noor), extension),
        packet: extensionPacket(snapshotOf(noor)),
        events: [
          { id: 'busy-17-e0', at: minutesAgo(200), text: 'Watching utilization and the end date' },
          { id: 'busy-17-e1', at: minutesAgo(51), text: 'You asked for an extension request', byUser: true },
          { id: 'busy-17-e2', at: minutesAgo(49), text: 'Drafted the extension request for 12 more visits' },
        ],
      }),
    },
    {
      record: recordFor(evelyn, { state: 'Auth Requested', confidence: 'Pending' }),
      agentCase: caseFor(evelyn, {
        stage: 'draft_ready',
        round: 'appeal',
        criteria: criteria([
          ['Diagnosis of knee osteoarthritis', 'Visit note 11/18 · assessment'],
          ['Pain limits daily activity', 'Visit note 11/18 · history'],
          ['Imaging in the last 12 months', 'X-ray report 11/18 · moderate joint space narrowing'],
        ]),
        packet: ['Visit note 11/18', 'X-ray report 11/18', 'Appeal letter', formFor('Medicare')],
        submitStep: 0,
        reference: referenceOf(evelyn),
        sourceId: evelynEmail,
        denialReason: 'The X-ray on file is more than 12 months old',
        recommendation:
          'A weight-bearing X-ray from 11/18 is in the chart and shows moderate medial joint space narrowing. It was taken after the first request went out, so the appeal attaches it.',
        events: [
          { id: 'busy-18-e0', at: minutesAgo(60 * 96), text: 'You approved the draft' },
          { id: 'busy-18-e1', at: minutesAgo(60 * 96 - 1), text: `Submitted to Medicare Advantage portal. Reference ${referenceOf(evelyn)}` },
          { id: 'busy-18-e2', at: minutesAgo(60 * 5), text: 'Read an email from Medicare: not approved', sourceId: evelynEmail },
          { id: 'busy-18-e3', at: minutesAgo(46), text: 'You chose to appeal', byUser: true },
          { id: 'busy-18-e4', at: minutesAgo(44), text: 'Drafted the appeal letter and attached the newer X-ray' },
        ],
      }),
      messages: [
        denialLetter(evelyn, {
          id: evelynEmail,
          channel: 'email',
          reason: 'The most recent imaging in the request is more than 12 months old',
          short: 'Imaging older than 12 months',
          replyBy: authDate(7),
          minutes: 60 * 5,
        }),
      ],
    },
  ];
}

function seeded(): Seeded[] {
  return [...atRisk(), ...readyToFinish()];
}

/** The tracker records for a busy day, dated from today like the rest of the demo. */
export function busyDayRecords(): AuthRecord[] {
  return seeded().map((entry) => entry.record);
}

/** What the agents hold for a busy day: a request for each record, the payer letters behind them, and the texts ready to send. */
export function busyDaySeed(): { cases: AgentCase[]; messages: CommMessage[]; smsDrafts: Record<string, SmsDraft> } {
  const entries = seeded();
  return {
    cases: entries.map((entry) => entry.agentCase),
    messages: entries.flatMap((entry) => entry.messages ?? []),
    smsDrafts: Object.fromEntries(
      entries
        .filter((entry) => entry.text)
        .map((entry) => [entry.agentCase.snapshot.patientName, { text: patientText(entry.agentCase), recordId: entry.agentCase.recordId }]),
    ),
  };
}
