import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Contact,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  RotateCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { AuthRecord } from '../types';
import { CLINIC, portalForPayer } from '../agent/scripts';
import {
  daysFromToday,
  demographicsFor,
  memberIdFor,
  npiFor,
  splitName,
  taxIdFor,
  type ClinicalProfile,
  type CodedItem,
  type ProcedureLine,
} from './clinical';
import type { PacketDocument } from './documents';
import { attachDocuments, initialPackage, uploadProgress, type PortalPage, type PortalState } from './packageState';
import { payerCasesFor } from './payerCases';
import PortalAuthorizations from './PortalAuthorizations';

export const PACKET_DOC_MIME = 'application/x-packet-doc';
export const PACKET_BUNDLE_MIME = 'application/x-packet-bundle';

const BRAND: Record<string, string> = {
  availity: '#123d63',
  uhc: '#002677',
  evicore: '#1d5c4f',
  medicare: '#2b2f6b',
};

const REQUEST_TYPES = ['Outpatient', 'Inpatient', 'Durable medical equipment', 'Home health'];
const SERVICE_TYPES = [
  'Outpatient surgery',
  'Diagnostic imaging',
  'Office procedure',
  'Durable medical equipment',
  'Laboratory and imaging',
  'Physical therapy',
  'Occupational therapy',
  'Speech therapy',
  'Office visit',
];
const PLACES_OF_SERVICE = ['11 - Office', '12 - Home', '21 - Inpatient hospital', '22 - Outpatient hospital', '24 - Ambulatory surgical center'];

const FREQUENCIES = ['One time', '1x per week', '2x per week', '3x per week', '4x per week', '5x per week', 'Daily'];
const DURATIONS = ['1 day', '1 week', '2 weeks', '4 weeks', '6 weeks', '8 weeks', '12 weeks'];

const FIELD_LABELS: Record<string, string> = {
  memberLast: 'Member last name',
  memberFirst: 'Member first name',
  memberDob: 'Date of birth',
  memberSex: 'Sex',
  memberId: 'Member ID',
  providerName: 'Requesting provider',
  providerNpi: 'Provider NPI',
  requestType: 'Request type',
  serviceType: 'Service type',
  placeOfService: 'Place of service',
  startDate: 'Start date',
  endDate: 'End date',
  visitsRequested: 'Visits requested',
  frequency: 'Frequency',
  duration: 'Duration',
  clinicalSummary: 'Clinical summary',
  contactName: 'Contact name',
  contactPhone: 'Contact phone',
};
const REQUIRED = Object.keys(FIELD_LABELS);

/** The portal wants DD/MM/YYYY, while the chart (and so auto-fill) uses MM/DD/YYYY. */
function isDayFirstDate(value: string): boolean {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return false;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function formatErrors(values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  const dob = values.memberDob?.trim();
  if (dob && !isDayFirstDate(dob)) errors.memberDob = 'Invalid date. Enter as DD/MM/YYYY.';
  return errors;
}

function chartValues(record: AuthRecord, profile: ClinicalProfile): Record<string, string> {
  const { first, last } = splitName(record.patient.name);
  return {
    memberLast: last,
    memberFirst: first,
    memberDob: record.patient.dob,
    memberSex: demographicsFor(record).gender,
    memberId: memberIdFor(record),
    groupNumber: record.payer.planId,
    relationship: 'Self',
    providerName: record.provider,
    providerNpi: npiFor(record.provider),
    providerTaxId: taxIdFor(record.facility),
    facilityName: record.facility,
    providerPhone: CLINIC.phone,
    providerFax: CLINIC.fax,
    requestType: profile.requestType,
    serviceType: profile.serviceType,
    placeOfService: profile.placeOfService,
    urgency: record.tags.includes('Urgent') ? 'Urgent' : 'Standard',
    startDate: daysFromToday(0),
    endDate: daysFromToday(90),
    visitsRequested: profile.therapy ? '12' : '1',
    frequency: profile.therapy ? '2x per week' : 'One time',
    duration: profile.therapy ? '6 weeks' : '1 day',
    clinicalSummary: `${profile.complaint} ${profile.hpi} ${profile.conservative} ${profile.assessment} ${profile.plan}`,
    contactName: record.assignedTo,
    contactPhone: CLINIC.phone,
    contactEmail: CLINIC.email,
  };
}

function missingItems(portal: PortalState, now: number): string[] {
  const missing = REQUIRED.filter((key) => !portal.values[key]?.trim()).map((key) => FIELD_LABELS[key]);
  Object.keys(formatErrors(portal.values)).forEach((key) => missing.push(`${FIELD_LABELS[key]} format (DD/MM/YYYY)`));
  if (!portal.procedures.some((line) => line.code.trim())) missing.push('Procedure code');
  if (!portal.diagnoses.some((line) => line.code.trim())) missing.push('Diagnosis code');
  if (portal.attachments.length === 0) missing.push('Clinical attachments');
  else if (portal.attachments.some((item) => uploadProgress(item, now) < 1)) missing.push('Uploads still in progress');
  if (!portal.attested) missing.push('Attestation');
  return missing;
}

interface FormApi {
  values: Record<string, string>;
  autofilled: string[];
  showErrors: boolean;
  filledOnce: boolean;
  set: (name: string, value: string) => void;
  errors: Record<string, string>;
  /** Field currently showing the AutoFill suggestion, and the menu to render under it. */
  suggestFor: string | null;
  suggestion: React.ReactNode;
  focus: (name: string, element: HTMLElement) => void;
  blur: () => void;
}

function toneFor(form: FormApi, name: string, required: boolean, empty: boolean): string {
  if (form.showErrors && ((required && empty) || form.errors[name])) return 'border-[#c62828] bg-[#fff5f5]';
  if (form.autofilled.includes(name)) return 'border-[#9fb0ff] bg-[#eef1ff]';
  return 'border-[#b9c2cc] bg-white';
}

const INPUT =
  'w-full rounded-[3px] border px-2 py-1.5 text-[12px] text-[#1b2733] outline-none transition-colors focus:border-[#1a5f9e] focus:ring-2 focus:ring-[#1a5f9e]/20';

function Field({
  label,
  name,
  form,
  required = false,
  options,
  multiline = false,
  placeholder,
  className = '',
}: {
  label: string;
  name: string;
  form: FormApi;
  required?: boolean;
  options?: string[];
  multiline?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const value = form.values[name] ?? '';
  const classes = `${INPUT} ${toneFor(form, name, required, !value.trim())}`;
  return (
    <label data-field={name} className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <span className="text-[11px] font-semibold text-[#3d4b59]">
        {label}
        {required && <span className="text-[#c62828]"> *</span>}
      </span>
      {options ? (
        <select value={value} onChange={(event) => form.set(name, event.target.value)} className={classes}>
          <option value="">Select…</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : multiline ? (
        <textarea
          rows={6}
          value={value}
          placeholder={placeholder}
          onChange={(event) => form.set(name, event.target.value)}
          className={`${classes} resize-y leading-[18px]`}
        />
      ) : (
        <span className="relative block">
          <input
            value={value}
            placeholder={placeholder}
            autoComplete="off"
            onChange={(event) => form.set(name, event.target.value)}
            onFocus={(event) => form.focus(name, event.currentTarget)}
            onBlur={form.blur}
            onKeyDown={(event) => {
              if (event.key === 'Escape') form.blur();
            }}
            className={classes}
          />
          {form.suggestFor === name && form.suggestion}
        </span>
      )}
      {form.showErrors && form.errors[name] && (
        <span className="flex items-center gap-1 text-[11px] text-[#c62828]">
          <AlertCircle className="h-3 w-3 shrink-0" />
          {form.errors[name]}
        </span>
      )}
    </label>
  );
}

function Section({ step, title, children, anchor }: { step: number; title: string; children: React.ReactNode; anchor?: string }) {
  return (
    <section data-field={anchor} className="rounded border border-[#d5dbe1] bg-white">
      <header className="flex items-center gap-2 rounded-t border-b border-[#d5dbe1] bg-[#eef2f6] px-3 py-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1a5f9e] text-[10px] font-semibold text-white">{step}</span>
        <h3 className="text-[12px] font-semibold text-[#1b2733]">{title}</h3>
      </header>
      <div className="flex flex-col gap-3 p-3">{children}</div>
    </section>
  );
}

// The saved sign-in is display-only: the password box just shows masking dots, no credential exists.
const SAVED_USER_ID = 'haleortho-auths';
const MASKED_PASSWORD = '•'.repeat(12);

function LoginScreen({ payerName, brand, host, onSignIn }: { payerName: string; brand: string; host: string; onSignIn: () => void }) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [filled, setFilled] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const useSaved = () => {
    setUserId(SAVED_USER_ID);
    setPassword(MASKED_PASSWORD);
    setFilled(true);
    setSuggesting(false);
    setError('');
  };

  const signIn = (event: React.FormEvent) => {
    event.preventDefault();
    if (!userId.trim() || !password) {
      setError('Enter your user ID and password.');
      return;
    }
    setError('');
    setSigningIn(true);
    timer.current = window.setTimeout(onSignIn, 700);
  };

  const inputClass = (autofilled: boolean) =>
    `w-full rounded-[3px] border px-2.5 py-2 text-[13px] text-[#1b2733] outline-none transition-colors focus:border-[#1a5f9e] focus:ring-2 focus:ring-[#1a5f9e]/20 ${
      autofilled ? 'border-[#9fb0ff] bg-[#eef1ff]' : 'border-[#b9c2cc] bg-white'
    }`;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#f4f6f8] font-ui">
      <div className="px-4 py-3 text-white" style={{ backgroundColor: brand }}>
        <span className="text-[15px] font-semibold tracking-tight">{payerName}</span>
        <span className="pl-2 text-[11px] text-white/75">Provider portal</span>
      </div>
      <form onSubmit={signIn} className="mx-auto mt-10 flex w-full max-w-[340px] flex-col gap-3 rounded border border-[#d5dbe1] bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-[16px] font-semibold text-[#1b2733]">Provider sign in</h2>
          <p className="text-[11px] text-[#6b7785]">Use your organization's {payerName} account.</p>
        </div>
        {error && (
          <p className="flex items-center gap-1.5 rounded border border-[#f1b8b8] bg-[#fff5f5] px-2 py-1.5 text-[11px] text-[#8e1c1c]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-[#3d4b59]">User ID</span>
          <span className="relative block">
            <input
              autoFocus
              autoComplete="off"
              value={userId}
              onChange={(event) => {
                setUserId(event.target.value);
                setFilled(false);
              }}
              onFocus={() => setSuggesting(!userId)}
              onBlur={() => setSuggesting(false)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setSuggesting(false);
              }}
              className={inputClass(filled)}
            />
            {suggesting && !userId && (
              <div
                onMouseDown={(event) => event.preventDefault()}
                className="absolute top-full left-0 z-30 mt-1 w-[300px] overflow-hidden rounded-lg border border-black/10 bg-[#f6f6f6]/95 p-1 font-sans shadow-xl backdrop-blur"
              >
                <button
                  type="button"
                  onClick={useSaved}
                  className="flex w-full items-center gap-2.5 rounded-md bg-[#0a63e0] px-2.5 py-1.5 text-left text-white"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/90">
                    <KeyRound className="h-4 w-4 text-[#3b4a5c]" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 text-[13px] leading-4">
                    <span className="block truncate">{SAVED_USER_ID}</span>
                    <span className="block truncate text-white/80">{MASKED_PASSWORD.slice(0, 8)}</span>
                  </span>
                </button>
                <p className="px-2.5 pt-1.5 pb-1 text-[11px] text-[#6e6e73]">Saved password for {host}</p>
              </div>
            )}
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-[#3d4b59]">Password</span>
          <input
            type="password"
            autoComplete="off"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setFilled(false);
            }}
            onFocus={() => setSuggesting(false)}
            className={inputClass(filled)}
          />
        </label>
        <label className="flex items-center gap-2 text-[12px] text-[#3d4b59]">
          <input type="checkbox" defaultChecked />
          Remember my user ID
        </label>
        <button
          type="submit"
          disabled={signingIn}
          className="flex items-center justify-center gap-2 rounded px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-70"
          style={{ backgroundColor: brand }}
        >
          {signingIn && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {signingIn ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="text-center text-[11px] text-[#1a5f9e]">Forgot user ID or password?</p>
      </form>
      <p className="mt-4 flex items-center justify-center gap-1 text-[10px] text-[#8a96a3]">
        <Lock className="h-3 w-3" />
        Secure connection · For authorized provider use only
      </p>
    </div>
  );
}

interface PayerPortalProps {
  record: AuthRecord;
  allRecords: AuthRecord[];
  profile: ClinicalProfile;
  documents: PacketDocument[];
  cart: PacketDocument[];
  portal: PortalState;
  now: number;
  onChange: (update: (portal: PortalState) => PortalState) => void;
  onSubmit: () => void;
}

export default function PayerPortal({ record, allRecords, profile, documents, cart, portal, now, onChange, onSubmit }: PayerPortalProps) {
  const page: PortalPage = portal.page ?? (record.state === 'Needs Authorization' ? 'request' : 'authorizations');
  const onRequestPage = page === 'request';
  const cases = useMemo(() => payerCasesFor(record, allRecords, portal.submitted), [record, allRecords, portal.submitted]);
  const goTo = (next: PortalPage) => onChange((current) => ({ ...current, page: next }));
  const portalInfo = portalForPayer(record.payer.name);
  const brand = BRAND[portalInfo.id] ?? BRAND.availity;
  const payerName = record.payer.name;
  const host = `${payerName.toLowerCase().replace(/[^a-z0-9]/g, '') || portalInfo.id}.portal.example`;
  const [filling, setFilling] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [suggest, setSuggest] = useState<{ name: string; alignRight: boolean } | null>(null);
  const timer = useRef<number | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (portal.opened) return;
    const handle = window.setTimeout(() => onChange((current) => ({ ...current, opened: true })), 900);
    return () => window.clearTimeout(handle);
  }, [portal.opened, onChange]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const reveal = (name: string) => {
    formRef.current?.querySelector(`[data-field="${name}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const autofill = () => {
    if (filling || !portal.opened || !portal.signedIn || !onRequestPage || portal.submitted) return;
    const values = chartValues(record, profile);
    const steps: Array<() => void> = Object.entries(values).map(([name, value]) => () => {
      onChange((current) => ({
        ...current,
        values: { ...current.values, [name]: value },
        autofilled: current.autofilled.includes(name) ? current.autofilled : [...current.autofilled, name],
      }));
      reveal(name);
    });
    steps.push(() => {
      onChange((current) => ({
        ...current,
        procedures: profile.procedures.length > 0 ? profile.procedures.map((line) => ({ ...line })) : current.procedures,
        diagnoses: profile.diagnoses.map((line) => ({ ...line })),
        autofilled: [...new Set([...current.autofilled, 'procedures', 'diagnoses'])],
      }));
      reveal('procedures');
    });
    steps.push(() => {
      onChange((current) => attachDocuments(current, cart, Date.now()));
      reveal('attachments');
    });
    setFilling(true);
    let index = 0;
    const run = () => {
      steps[index]();
      index += 1;
      if (index < steps.length) {
        timer.current = window.setTimeout(run, 60);
      } else {
        timer.current = null;
        setFilling(false);
        window.setTimeout(() => reveal('attestation'), 400);
      }
    };
    run();
  };

  const reload = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setFilling(false);
    setDropActive(false);
    onChange((current) => ({ ...initialPackage().portal, signedIn: current.signedIn, page: current.page }));
  };

  const chart = chartValues(record, profile);
  const suggestionRows: Array<Array<[string, string]>> = [
    [
      ['name', record.patient.name],
      ['birth date', chart.memberDob],
      ['sex', chart.memberSex],
    ],
    [
      ['member ID', chart.memberId],
      ['group', chart.groupNumber],
    ],
    [
      ['provider', chart.providerName],
      ['NPI', chart.providerNpi],
    ],
    [
      ['phone', chart.contactPhone],
      ['email', chart.contactEmail],
    ],
  ];

  const suggestion = suggest && (
    <div
      onMouseDown={(event) => event.preventDefault()}
      className={`absolute top-full z-30 mt-1 flex flex-col gap-1.5 font-sans ${suggest.alignRight ? 'right-0 items-end' : 'left-0 items-start'}`}
    >
      <button
        type="button"
        onClick={() => {
          setSuggest(null);
          autofill();
        }}
        className="flex w-[264px] items-center gap-2.5 rounded-md bg-[#0a63e0] px-2.5 py-1.5 text-left text-white shadow-lg hover:bg-[#0858c9]"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-white/90">
          <Contact className="h-5 w-5 text-[#3b4a5c]" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 text-[13px] leading-4">
          <span className="block">AutoFill from chart</span>
          <span className="block truncate">{record.patient.name}</span>
        </span>
      </button>
      <div className="w-[320px] rounded-lg border border-black/10 bg-[#ececec]/95 p-3 text-[12px] shadow-xl backdrop-blur">
        <div className="flex flex-col gap-2.5">
          {suggestionRows.map((group, index) => (
            <dl key={index} className="grid grid-cols-[80px_1fr] gap-x-3">
              {group.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="border-r border-black/15 pr-3 text-right font-semibold leading-[18px] text-[#8a8a8e]">{label}</dt>
                  <dd className="truncate leading-[18px] text-[#1d1d1f]">{value}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setSuggest(null)}
            className="rounded-md border border-black/10 bg-white px-5 py-1 text-[13px] text-[#1d1d1f] shadow-sm hover:bg-[#f7f7f7]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setSuggest(null);
              autofill();
            }}
            className="rounded-md bg-[#0a63e0] px-5 py-1 text-[13px] text-white shadow-sm hover:bg-[#0858c9]"
          >
            AutoFill
          </button>
        </div>
      </div>
    </div>
  );

  const form: FormApi = {
    values: portal.values,
    autofilled: portal.autofilled,
    showErrors: portal.submitAttempted,
    filledOnce: portal.autofilled.length > 0,
    set: (name, value) =>
      onChange((current) => ({
        ...current,
        values: { ...current.values, [name]: value },
        autofilled: current.autofilled.filter((key) => key !== name),
      })),
    errors: formatErrors(portal.values),
    suggestFor: suggest && !filling && !portal.values[suggest.name]?.trim() ? suggest.name : null,
    suggestion,
    focus: (name, element) => {
      const host = element.closest('[data-portal-scroll]')?.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      setSuggest({ name, alignRight: host ? box.left - host.left > host.width / 2 : false });
    },
    blur: () => setSuggest(null),
  };

  const setProcedure = (index: number, key: keyof ProcedureLine, value: string) =>
    onChange((current) => ({
      ...current,
      procedures: current.procedures.map((line, at) => (at === index ? { ...line, [key]: value } : line)),
    }));
  const setDiagnosis = (index: number, key: keyof CodedItem, value: string) =>
    onChange((current) => ({
      ...current,
      diagnoses: current.diagnoses.map((line, at) => (at === index ? { ...line, [key]: value } : line)),
    }));

  const missing = missingItems(portal, now);
  const listsFilled = portal.autofilled.includes('procedures');

  const submit = () => {
    onChange((current) => ({ ...current, submitAttempted: true }));
    if (missing.length === 0) onSubmit();
    else formRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const acceptsDrop = (event: React.DragEvent) =>
    portal.opened &&
    portal.signedIn &&
    onRequestPage &&
    !portal.submitted &&
    (event.dataTransfer.types.includes(PACKET_BUNDLE_MIME) || event.dataTransfer.types.includes(PACKET_DOC_MIME));

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDropActive(false);
    if (event.dataTransfer.types.includes(PACKET_BUNDLE_MIME)) {
      onChange((current) => attachDocuments(current, cart, Date.now()));
    } else {
      const doc = documents.find((item) => item.id === event.dataTransfer.getData(PACKET_DOC_MIME));
      if (doc) onChange((current) => attachDocuments(current, [doc], Date.now()));
    }
    window.setTimeout(() => reveal('attachments'), 50);
  };

  return (
    <div
      onDragEnter={(event) => {
        if (acceptsDrop(event)) setDropActive(true);
      }}
      className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-outline bg-white"
    >
      {dropActive && (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={handleDrop}
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#1a5f9e]/10 p-6 backdrop-blur-[1px]"
        >
          <div className="pointer-events-none flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[#1a5f9e] bg-white/95 px-8 py-6 text-center shadow-lg">
            <UploadCloud className="h-8 w-8 text-[#1a5f9e]" />
            <p className="text-sm font-semibold text-[#1b2733]">Drop to upload to {payerName}</p>
            <p className="text-xs text-[#4a5866]">Files are attached to this authorization request</p>
          </div>
        </div>
      )}
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[#e3e6ea] px-3">
        <ChevronLeft className="h-4 w-4 text-[#9aa1a9]" />
        <ChevronRight className="h-4 w-4 text-[#c7ccd1]" />
        <button
          type="button"
          aria-label="Reload page"
          onClick={reload}
          className="flex h-6 w-6 items-center justify-center rounded-full text-[#6b7280] hover:bg-[#f1f3f4] hover:text-[#2b2f33]"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <div className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-full bg-[#f1f3f4] px-3 text-[12px] text-[#3c4043]">
          <Lock className="h-3 w-3 shrink-0 text-[#5f6368]" />
          <span className="truncate">
            {portal.opened && !portal.signedIn
              ? `https://${host}/login`
              : !onRequestPage
                ? `https://${host}/authorizations`
                : portal.submitted
                  ? `https://${host}/authorizations/${portal.submitted.reference}`
                  : `https://${host}/authorizations/new`}
          </span>
        </div>
      </div>
      {!portal.opened ? (
        <div className="flex flex-1 flex-col gap-3 bg-[#f4f6f8] p-6">
          <div className="h-10 animate-pulse rounded bg-[#dde2e7]" />
          <div className="h-5 w-1/2 animate-pulse rounded bg-[#e4e8ec]" />
          <div className="h-40 animate-pulse rounded bg-[#e9edf0]" />
          <div className="h-40 animate-pulse rounded bg-[#e9edf0]" />
        </div>
      ) : !portal.signedIn ? (
        <LoginScreen payerName={payerName} brand={brand} host={host} onSignIn={() => onChange((current) => ({ ...current, signedIn: true }))} />
      ) : (
        <div ref={formRef} data-portal-scroll className="min-h-0 flex-1 overflow-y-auto bg-[#f4f6f8] font-ui">
          <div className="text-white" style={{ backgroundColor: brand }}>
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="text-[15px] font-semibold tracking-tight">{payerName}</span>
              <span className="text-[11px] text-white/80">{record.facility} · Provider</span>
            </div>
            <nav className="flex gap-4 px-4 text-[11px] text-white/75">
              {(['Home', 'Eligibility', 'Authorizations', 'Request authorization', 'Claims', 'Remittance'] as const).map((item) => {
                const target: PortalPage | null =
                  item === 'Authorizations' ? 'authorizations' : item === 'Request authorization' ? 'request' : null;
                const active = target === page;
                return target ? (
                  <button
                    key={item}
                    type="button"
                    onClick={() => goTo(target)}
                    className={`border-b-2 pb-2 ${active ? 'border-white font-semibold text-white' : 'border-transparent hover:text-white'}`}
                  >
                    {item}
                  </button>
                ) : (
                  <span key={item} className="pb-2">
                    {item}
                  </span>
                );
              })}
            </nav>
          </div>

          {!onRequestPage ? (
            <PortalAuthorizations record={record} cases={cases} brand={brand} onRequest={() => goTo('request')} />
          ) : portal.submitted ? (
            <div className="mx-auto flex max-w-[560px] flex-col gap-4 p-6">
              <div className="flex flex-col items-center gap-2 rounded border border-[#cfe8d6] bg-white p-6 text-center">
                <CheckCircle2 className="h-10 w-10 text-[#1e8e3e]" strokeWidth={1.5} />
                <h2 className="text-[16px] font-semibold text-[#1b2733]">Request submitted</h2>
                <p className="text-[12px] text-[#4a5866]">
                  {record.payer.name} received the request for {record.patient.name}. A decision is usually made within{' '}
                  {portal.values.urgency === 'Urgent' ? '72 hours' : '5 business days'}.
                </p>
                <dl className="mt-2 grid w-full grid-cols-2 gap-2 text-left text-[12px]">
                  <div className="rounded bg-[#f4f6f8] px-3 py-2">
                    <dt className="text-[10px] uppercase tracking-wide text-[#6b7785]">Reference</dt>
                    <dd className="font-mono font-semibold text-[#1b2733]">{portal.submitted.reference}</dd>
                  </div>
                  <div className="rounded bg-[#f4f6f8] px-3 py-2">
                    <dt className="text-[10px] uppercase tracking-wide text-[#6b7785]">Status</dt>
                    <dd className="font-semibold text-[#8a5a00]">Pending review</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={() => goTo('authorizations')}
                  className="mt-1 text-[12px] font-semibold text-[#1a5f9e] hover:underline"
                >
                  View in Authorizations
                </button>
              </div>
              <div className="rounded border border-[#d5dbe1] bg-white p-3">
                <p className="pb-2 text-[11px] font-semibold text-[#3d4b59]">{portal.attachments.length} documents received</p>
                {portal.attachments.map((item) => (
                  <p key={item.docId} className="flex items-center gap-2 py-1 text-[12px] text-[#1b2733]">
                    <FileText className="h-3.5 w-3.5 text-[#6b7785]" />
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    <span className="text-[11px] text-[#6b7785]">{item.pages} pg</span>
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 p-4">
              <div>
                <p className="text-[11px] text-[#6b7785]">Authorizations / New request</p>
                <h2 className="text-[16px] font-semibold text-[#1b2733]">Prior authorization request</h2>
                <p className="text-[11px] text-[#6b7785]">Submitting to {record.payer.name}. Fields marked * are required.</p>
              </div>

              {portal.submitAttempted && missing.length > 0 && (
                <div className="flex gap-2 rounded border border-[#f1b8b8] bg-[#fff5f5] p-3 text-[12px] text-[#8e1c1c]">
                  <AlertCircle className="mt-px h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Fix {missing.length} item{missing.length === 1 ? '' : 's'} before submitting</p>
                    <p>{missing.join(', ')}</p>
                  </div>
                </div>
              )}

              <Section step={1} title="Member">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Last name" name="memberLast" form={form} required />
                  <Field label="First name" name="memberFirst" form={form} required />
                  <Field label="Date of birth" name="memberDob" form={form} required placeholder="DD/MM/YYYY" />
                  <Field label="Sex" name="memberSex" form={form} required options={['Female', 'Male', 'Unknown']} />
                  <Field label="Member ID" name="memberId" form={form} required />
                  <Field label="Group number" name="groupNumber" form={form} />
                  <Field label="Relationship to subscriber" name="relationship" form={form} options={['Self', 'Spouse', 'Child', 'Other']} />
                </div>
              </Section>

              <Section step={2} title="Requesting provider">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Provider name" name="providerName" form={form} required />
                  <Field label="NPI" name="providerNpi" form={form} required />
                  <Field label="Tax ID" name="providerTaxId" form={form} />
                  <Field label="Facility" name="facilityName" form={form} />
                  <Field label="Phone" name="providerPhone" form={form} />
                  <Field label="Fax" name="providerFax" form={form} />
                </div>
              </Section>

              <Section step={3} title="Service requested" anchor="procedures">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Request type" name="requestType" form={form} required options={REQUEST_TYPES} />
                  <Field label="Service type" name="serviceType" form={form} required options={SERVICE_TYPES} />
                  <Field label="Place of service" name="placeOfService" form={form} required options={PLACES_OF_SERVICE} />
                  <Field label="Urgency" name="urgency" form={form} options={['Standard', 'Urgent']} />
                  <Field label="Start date" name="startDate" form={form} required placeholder="MM/DD/YYYY" />
                  <Field label="End date" name="endDate" form={form} required placeholder="MM/DD/YYYY" />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Visits requested" name="visitsRequested" form={form} required placeholder="e.g. 12" />
                  <Field label="Frequency" name="frequency" form={form} required options={FREQUENCIES} />
                  <Field label="Duration" name="duration" form={form} required options={DURATIONS} />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-[#3d4b59]">
                    Procedures <span className="text-[#c62828]">*</span>
                  </span>
                  <div className="grid grid-cols-[88px_1fr_56px_24px] gap-1.5 text-[10px] uppercase tracking-wide text-[#6b7785]">
                    <span>CPT/HCPCS</span>
                    <span>Description</span>
                    <span>Units</span>
                    <span />
                  </div>
                  {portal.procedures.map((line, index) => {
                    const tone = toneFor(form, listsFilled ? 'procedures' : '', index === 0, !line.code.trim());
                    return (
                      <div key={index} className="grid grid-cols-[88px_1fr_56px_24px] items-center gap-1.5">
                        <input value={line.code} onChange={(event) => setProcedure(index, 'code', event.target.value)} className={`${INPUT} ${tone} font-mono`} />
                        <input value={line.description} onChange={(event) => setProcedure(index, 'description', event.target.value)} className={`${INPUT} ${tone}`} />
                        <input value={line.units} onChange={(event) => setProcedure(index, 'units', event.target.value)} className={`${INPUT} ${tone}`} />
                        <button
                          type="button"
                          aria-label="Remove procedure"
                          disabled={portal.procedures.length === 1}
                          onClick={() => onChange((current) => ({ ...current, procedures: current.procedures.filter((_, at) => at !== index) }))}
                          className="flex h-6 w-6 items-center justify-center rounded text-[#6b7785] hover:bg-[#e9edf0] disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onChange((current) => ({ ...current, procedures: [...current.procedures, { code: '', description: '', units: '1' }] }))}
                    className="self-start text-[11px] font-semibold text-[#1a5f9e] hover:underline"
                  >
                    + Add procedure
                  </button>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-[#3d4b59]">
                    Diagnoses (ICD-10) <span className="text-[#c62828]">*</span>
                  </span>
                  {portal.diagnoses.map((line, index) => {
                    const tone = toneFor(form, listsFilled ? 'diagnoses' : '', index === 0, !line.code.trim());
                    return (
                      <div key={index} className="grid grid-cols-[88px_1fr_24px] items-center gap-1.5">
                        <input value={line.code} onChange={(event) => setDiagnosis(index, 'code', event.target.value)} className={`${INPUT} ${tone} font-mono`} />
                        <input value={line.description} onChange={(event) => setDiagnosis(index, 'description', event.target.value)} className={`${INPUT} ${tone}`} />
                        <button
                          type="button"
                          aria-label="Remove diagnosis"
                          disabled={portal.diagnoses.length === 1}
                          onClick={() => onChange((current) => ({ ...current, diagnoses: current.diagnoses.filter((_, at) => at !== index) }))}
                          className="flex h-6 w-6 items-center justify-center rounded text-[#6b7785] hover:bg-[#e9edf0] disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onChange((current) => ({ ...current, diagnoses: [...current.diagnoses, { code: '', description: '' }] }))}
                    className="self-start text-[11px] font-semibold text-[#1a5f9e] hover:underline"
                  >
                    + Add diagnosis
                  </button>
                </div>
              </Section>

              <Section step={4} title="Clinical information">
                <Field
                  label="Clinical summary"
                  name="clinicalSummary"
                  form={form}
                  required
                  multiline
                  placeholder="Describe symptoms, findings, treatment tried, and why this service is needed."
                />
              </Section>

              <Section step={5} title="Attachments" anchor="attachments">
                <div
                  className={`flex flex-col items-center gap-1 rounded border-2 border-dashed px-3 py-4 text-center text-[12px] transition-colors ${
                    dropActive ? 'border-[#1a5f9e] bg-[#e8f1fa]' : 'border-[#b9c2cc] bg-[#fafbfc]'
                  } ${portal.submitAttempted && portal.attachments.length === 0 ? 'border-[#c62828]' : ''}`}
                >
                  <UploadCloud className="h-6 w-6 text-[#6b7785]" />
                  <p className="font-medium text-[#3d4b59]">Drag your packet here</p>
                  <p className="text-[11px] text-[#6b7785]">PDF, JPG or PNG · up to 25 MB per file</p>
                </div>
                {portal.attachments.length > 0 && (
                  <ul className="flex flex-col divide-y divide-[#e6eaee] rounded border border-[#d5dbe1]">
                    {portal.attachments.map((item) => {
                      const progress = uploadProgress(item, now);
                      return (
                        <li key={item.docId} className="flex items-center gap-2 px-2.5 py-2 text-[12px]">
                          <FileText className="h-4 w-4 shrink-0 text-[#6b7785]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[#1b2733]">{item.name}.pdf</p>
                            {progress < 1 ? (
                              <div className="mt-1 h-1 overflow-hidden rounded bg-[#e6eaee]">
                                <div className="h-full bg-[#1a5f9e]" style={{ width: `${Math.round(progress * 100)}%` }} />
                              </div>
                            ) : (
                              <p className="text-[11px] text-[#6b7785]">{item.pages} pages</p>
                            )}
                          </div>
                          {progress < 1 ? (
                            <span className="text-[11px] text-[#6b7785]">{Math.round(progress * 100)}%</span>
                          ) : (
                            <span className="flex items-center gap-1 text-[11px] text-[#1e8e3e]">
                              <Check className="h-3 w-3" />
                              Uploaded
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${item.name}`}
                            onClick={() =>
                              onChange((current) => ({ ...current, attachments: current.attachments.filter((entry) => entry.docId !== item.docId) }))
                            }
                            className="flex h-6 w-6 items-center justify-center rounded text-[#6b7785] hover:bg-[#e9edf0]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>

              <Section step={6} title="Contact and attestation">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Contact name" name="contactName" form={form} required />
                  <Field label="Contact phone" name="contactPhone" form={form} required />
                  <Field label="Contact email" name="contactEmail" form={form} className="col-span-2" />
                </div>
                <label
                  data-field="attestation"
                  className={`flex items-start gap-2 rounded border px-2.5 py-2 text-[12px] text-[#1b2733] ${
                    portal.submitAttempted && !portal.attested
                      ? 'border-[#c62828] bg-[#fff5f5]'
                      : form.filledOnce && !portal.attested
                        ? 'border-[#d79a00] bg-[#fffbea]'
                        : 'border-[#d5dbe1]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={portal.attested}
                    onChange={(event) => onChange((current) => ({ ...current, attested: event.target.checked }))}
                    className="mt-0.5"
                  />
                  I attest that the information in this request is accurate and supported by the patient's medical record.
                </label>
              </Section>

              <div className="flex items-center justify-end gap-2 pb-4">
                <span className="mr-auto text-[11px] text-[#6b7785]">Draft saves automatically</span>
                <button type="button" onClick={submit} className="rounded px-4 py-2 text-[12px] font-semibold text-white hover:opacity-90" style={{ backgroundColor: brand }}>
                  Submit request
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
