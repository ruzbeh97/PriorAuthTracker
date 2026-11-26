import type { AuthRecord } from '../types';
import { formatAuthDateFromDate } from '../utils';

// Everything here is synthetic prototype data generated from the mock tracker records.

export type ClinicalCategory =
  | 'knee-surgery'
  | 'knee-imaging'
  | 'injection'
  | 'dme'
  | 'labs'
  | 'pt'
  | 'ot'
  | 'slp'
  | 'general';

export interface CodedItem {
  code: string;
  description: string;
}

export interface ProcedureLine extends CodedItem {
  units: string;
}

export interface ClinicalProfile {
  category: ClinicalCategory;
  therapy: boolean;
  service: string;
  requestType: string;
  serviceType: string;
  placeOfService: string;
  diagnoses: CodedItem[];
  procedures: ProcedureLine[];
  complaint: string;
  hpi: string;
  exam: string;
  conservative: string;
  assessment: string;
  plan: string;
  imagingStudy: string;
  imagingFindings: string;
}

export function hashOf(value: string): number {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0;
  }
  return result;
}

export function daysFromToday(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return formatAuthDateFromDate(date);
}

export function splitName(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return { first: parts[0] ?? '', last: '' };
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
}

function categoryFor(record: AuthRecord): ClinicalCategory {
  if (record.customOrder) return 'general';
  const orders = record.orderCpts ?? [];
  const codes = orders.map((order) => order.code);
  if (codes.some((code) => /^8\d{4}$/.test(code))) return 'labs';
  if (codes.some((code) => code.startsWith('L'))) return 'dme';
  if (codes.some((code) => code.startsWith('J') || code === '20610')) return 'injection';
  if (codes.includes('29881') || orders.some((order) => /arthroscopy/i.test(order.orderTitle))) return 'knee-surgery';
  if (codes.some((code) => code.startsWith('7'))) return 'knee-imaging';
  if (record.tags.includes('PT')) return 'pt';
  if (record.tags.includes('OT')) return 'ot';
  if (record.tags.includes('SLP')) return 'slp';
  return 'general';
}

const THERAPY_PROCEDURES: Record<'pt' | 'ot' | 'slp', ProcedureLine[]> = {
  pt: [
    { code: '97161', description: 'PT evaluation, low complexity', units: '1' },
    { code: '97110', description: 'Therapeutic exercise, each 15 minutes', units: '24' },
    { code: '97140', description: 'Manual therapy, each 15 minutes', units: '12' },
  ],
  ot: [
    { code: '97165', description: 'OT evaluation, low complexity', units: '1' },
    { code: '97530', description: 'Therapeutic activities, each 15 minutes', units: '24' },
  ],
  slp: [
    { code: '92610', description: 'Evaluation of swallowing function', units: '1' },
    { code: '92526', description: 'Treatment of swallowing dysfunction', units: '12' },
  ],
};

type Narrative = Omit<ClinicalProfile, 'category' | 'therapy' | 'service' | 'procedures'>;

const NARRATIVES: Record<ClinicalCategory, Narrative> = {
  'knee-surgery': {
    requestType: 'Outpatient',
    serviceType: 'Outpatient surgery',
    placeOfService: '22 - Outpatient hospital',
    diagnoses: [
      { code: 'M23.221', description: 'Derangement of posterior horn of medial meniscus, right knee' },
      { code: 'M25.561', description: 'Pain in right knee' },
    ],
    complaint: 'Right knee pain with locking and catching.',
    hpi: 'Twisting injury 14 weeks ago. Medial knee pain rated 6/10, mechanical locking twice a week, and swelling after stairs. Symptoms limit work and sleep.',
    exam: 'Medial joint line tenderness. Positive McMurray test. Trace effusion. Range of motion 0 to 115 degrees. Ligaments stable.',
    conservative: 'Completed 8 physical therapy visits over 6 weeks, a home exercise program, and scheduled NSAIDs. Mechanical symptoms persist.',
    assessment: 'Symptomatic medial meniscus tear confirmed on MRI, refractory to conservative care.',
    plan: 'Proceed with knee arthroscopy with partial medial meniscectomy. Post-operative physical therapy to follow.',
    imagingStudy: 'MRI right knee without contrast',
    imagingFindings: 'Complex tear of the posterior horn of the medial meniscus extending to the inferior articular surface. No ligament tear. Small joint effusion.',
  },
  'knee-imaging': {
    requestType: 'Outpatient',
    serviceType: 'Diagnostic imaging',
    placeOfService: '22 - Outpatient hospital',
    diagnoses: [
      { code: 'M25.561', description: 'Pain in right knee' },
      { code: 'S83.241A', description: 'Other tear of medial meniscus, right knee, initial encounter' },
    ],
    complaint: 'Right knee pain for 8 weeks.',
    hpi: 'Pain began after a twisting injury playing soccer. Rated 6/10 with intermittent locking and swelling after stairs. No improvement with rest.',
    exam: 'Medial joint line tenderness. Positive McMurray test. Trace effusion. Range of motion 0 to 120 degrees.',
    conservative: 'Completed 8 physical therapy visits over 6 weeks and 4 weeks of NSAIDs without lasting relief.',
    assessment: 'Suspected medial meniscus tear with mechanical symptoms after failed conservative treatment.',
    plan: 'MRI of the right knee without contrast to evaluate for internal derangement. Follow up after results.',
    imagingStudy: 'X-ray right knee, 2 views',
    imagingFindings: 'No fracture or dislocation. Joint spaces preserved. Small suprapatellar effusion.',
  },
  injection: {
    requestType: 'Outpatient',
    serviceType: 'Office procedure',
    placeOfService: '11 - Office',
    diagnoses: [{ code: 'M17.11', description: 'Unilateral primary osteoarthritis, right knee' }],
    complaint: 'Right knee osteoarthritis flare.',
    hpi: 'Progressive right knee pain over 6 months, worse with walking more than one block. Morning stiffness about 20 minutes.',
    exam: 'Crepitus with range of motion. Medial joint line tenderness. Mild effusion. No instability.',
    conservative: 'Failed 8 weeks of oral NSAIDs, home exercise program, and activity modification.',
    assessment: 'Symptomatic primary osteoarthritis of the right knee.',
    plan: 'Intra-articular corticosteroid injection, right knee.',
    imagingStudy: 'X-ray right knee, weight-bearing',
    imagingFindings: 'Moderate medial joint space narrowing with marginal osteophytes, consistent with osteoarthritis.',
  },
  dme: {
    requestType: 'Durable medical equipment',
    serviceType: 'Durable medical equipment',
    placeOfService: '12 - Home',
    diagnoses: [{ code: 'M23.51', description: 'Chronic instability of knee, right knee' }],
    complaint: 'Right knee instability.',
    hpi: 'Recurrent episodes of the knee giving way when changing direction. Two near-falls in the last month.',
    exam: 'Positive anterior drawer. Quadriceps strength 4/5. Gait antalgic.',
    conservative: 'Quadriceps strengthening program for 6 weeks with partial improvement.',
    assessment: 'Chronic knee instability requiring external support during activity.',
    plan: 'Adjustable knee orthosis, custom fitted. Continue strengthening program.',
    imagingStudy: 'X-ray right knee, 3 views',
    imagingFindings: 'No acute fracture. Mild degenerative change.',
  },
  labs: {
    requestType: 'Outpatient',
    serviceType: 'Laboratory and imaging',
    placeOfService: '22 - Outpatient hospital',
    diagnoses: [{ code: 'I71.20', description: 'Thoracic aortic aneurysm, without rupture, unspecified' }],
    complaint: 'Thoracic aortic aneurysm surveillance.',
    hpi: 'Known thoracic aortic aneurysm under annual surveillance. Planned endovascular evaluation.',
    exam: 'Blood pressure 138/84. Regular rate and rhythm. No abdominal bruit.',
    conservative: 'Blood pressure controlled on current medication. Annual imaging shows interval growth.',
    assessment: 'Thoracic aortic aneurysm with interval growth, pre-procedure workup.',
    plan: 'CBC, comprehensive metabolic panel, and endovascular imaging before intervention.',
    imagingStudy: 'CT angiography chest',
    imagingFindings: 'Descending thoracic aortic aneurysm measuring 5.4 cm, increased from 4.9 cm one year ago.',
  },
  pt: {
    requestType: 'Outpatient',
    serviceType: 'Physical therapy',
    placeOfService: '11 - Office',
    diagnoses: [
      { code: 'M54.50', description: 'Low back pain, unspecified' },
      { code: 'M62.81', description: 'Muscle weakness (generalized)' },
    ],
    complaint: 'Low back pain radiating to the left leg.',
    hpi: 'Low back pain for 10 weeks after lifting at work. Sitting tolerance 20 minutes. Oswestry Disability Index 42%.',
    exam: 'Lumbar flexion limited to 50%. Positive straight leg raise on the left at 60 degrees. Core strength 3+/5.',
    conservative: 'Home exercise program and NSAIDs for 4 weeks with limited improvement.',
    assessment: 'Lumbar radiculopathy with functional limitation. Good rehab potential.',
    plan: 'Physical therapy 2 times a week for 6 weeks: therapeutic exercise, manual therapy, and home program.',
    imagingStudy: 'X-ray lumbar spine, 2 views',
    imagingFindings: 'Mild degenerative disc disease at L4-L5. No fracture or spondylolisthesis.',
  },
  ot: {
    requestType: 'Outpatient',
    serviceType: 'Occupational therapy',
    placeOfService: '11 - Office',
    diagnoses: [
      { code: 'S52.501D', description: 'Fracture of lower end of right radius, subsequent encounter' },
      { code: 'M25.631', description: 'Stiffness of right wrist' },
    ],
    complaint: 'Right wrist stiffness after fracture.',
    hpi: 'Distal radius fracture 9 weeks ago, cast removed 3 weeks ago. Difficulty with buttons, writing, and lifting a pan.',
    exam: 'Wrist extension 35 degrees, flexion 40 degrees. Grip strength 30% of the left hand.',
    conservative: 'Home range-of-motion program since cast removal with slow progress.',
    assessment: 'Post-fracture wrist stiffness and weakness limiting self-care.',
    plan: 'Occupational therapy 2 times a week for 6 weeks: therapeutic activities and splinting as needed.',
    imagingStudy: 'X-ray right wrist, 3 views',
    imagingFindings: 'Healing distal radius fracture in anatomic alignment.',
  },
  slp: {
    requestType: 'Outpatient',
    serviceType: 'Speech therapy',
    placeOfService: '11 - Office',
    diagnoses: [{ code: 'R13.12', description: 'Dysphagia, oropharyngeal phase' }],
    complaint: 'Coughing with thin liquids.',
    hpi: 'Left MCA stroke 6 weeks ago. Coughing with thin liquids and a 6 lb weight loss since discharge.',
    exam: 'Delayed swallow initiation. Wet vocal quality after thin liquid trials.',
    conservative: 'Diet modified to nectar-thick liquids at discharge. Symptoms persist.',
    assessment: 'Oropharyngeal dysphagia with aspiration risk.',
    plan: 'Speech therapy 2 times a week for 6 weeks: swallowing treatment and caregiver training.',
    imagingStudy: 'Modified barium swallow study',
    imagingFindings: 'Penetration with thin liquids. No aspiration with nectar-thick liquids.',
  },
  general: {
    requestType: 'Outpatient',
    serviceType: 'Office visit',
    placeOfService: '11 - Office',
    diagnoses: [{ code: 'R69', description: 'Illness, unspecified' }],
    complaint: 'Follow-up visit.',
    hpi: 'Patient presents for evaluation of the condition documented in the order.',
    exam: 'See attached clinical documentation.',
    conservative: 'Conservative measures documented in prior visits.',
    assessment: 'Requested service is medically necessary per the ordering provider.',
    plan: 'Proceed with the requested service.',
    imagingStudy: 'Imaging study',
    imagingFindings: 'See report.',
  },
};

const THERAPY_SERVICE: Record<'pt' | 'ot' | 'slp', string> = {
  pt: 'Physical therapy, 12 visits',
  ot: 'Occupational therapy, 12 visits',
  slp: 'Speech therapy, 12 visits',
};

export function clinicalProfile(record: AuthRecord): ClinicalProfile {
  const category = categoryFor(record);
  const therapy = category === 'pt' || category === 'ot' || category === 'slp';
  const orders = record.orderCpts ?? [];
  const procedures: ProcedureLine[] = therapy
    ? THERAPY_PROCEDURES[category]
    : orders.map((order) => ({ code: order.code, description: order.orderTitle, units: order.units || '1' }));
  let service = 'Requested service';
  if (record.customOrder) service = record.customOrder.templateName || record.customOrder.orderType || service;
  else if (therapy) service = THERAPY_SERVICE[category];
  else if (orders.length > 0) {
    service = orders.length > 1 ? `${orders[0].orderTitle} and ${orders.length - 1} more` : orders[0].orderTitle;
  }
  return { category, therapy, service, procedures, ...NARRATIVES[category] };
}

/** Synthetic identifiers that look like the real thing without ever matching it. */
export function memberIdFor(record: AuthRecord): string {
  if (record.memberId) return record.memberId;
  const letter = (record.payer.name.match(/[A-Za-z]/)?.[0] ?? 'X').toUpperCase();
  return `${letter}${String(100_000_000 + (hashOf(`member:${record.patient.name}`) % 900_000_000))}`;
}

// Real NPIs never start with 0 and real EINs never start with 00, so these cannot belong to anyone.
export function npiFor(provider: string): string {
  return `00000${String(10_000 + (hashOf(`npi:${provider}`) % 90_000))}`;
}

export function taxIdFor(facility: string): string {
  return `00-000${String(1_000 + (hashOf(`tin:${facility}`) % 9_000))}`;
}

export interface Demographics {
  gender: string;
  age: string;
  primaryCareProvider: string;
  referralSource: string;
  language: string;
  phone: string;
  email: string;
  address: string;
  preferredContact: string;
  planType: string;
}

const STREETS = ['Maple Ave', 'Oak St', 'Cedar Ln', 'Birch Rd', 'Elm Ct', 'Willow Way'];
const REFERRAL_SOURCES = ['Walk-In', 'Physician referral', 'Self-referral', 'Urgent care'];

function ageFrom(dob: string): string {
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return '--';
  const today = new Date();
  let years = today.getFullYear() - born.getFullYear();
  if (today.getMonth() < born.getMonth() || (today.getMonth() === born.getMonth() && today.getDate() < born.getDate())) years -= 1;
  return String(years);
}

// 555-0100 through 555-0199 is reserved for fiction, and example.com never delivers mail.
export function demographicsFor(record: AuthRecord): Demographics {
  const seed = hashOf(`demo:${record.patient.name}:${record.patient.dob}`);
  const { first, last } = splitName(record.patient.name);
  const handle = [first, last].filter(Boolean).join('.').toLowerCase().replace(/[^a-z.]/g, '');
  return {
    gender: seed % 2 === 0 ? 'Female' : 'Male',
    age: ageFrom(record.patient.dob),
    primaryCareProvider: record.provider,
    referralSource: REFERRAL_SOURCES[seed % REFERRAL_SOURCES.length],
    language: 'English',
    phone: `(555) 555-01${String(seed % 100).padStart(2, '0')}`,
    email: `${handle || 'patient'}@example.com`,
    address: `${10 + (seed % 890)} ${STREETS[seed % STREETS.length]}, Springfield, ST 00000`,
    preferredContact: seed % 3 === 0 ? 'Email' : 'Mobile phone',
    planType: seed % 2 === 0 ? 'PPO' : 'HMO',
  };
}
