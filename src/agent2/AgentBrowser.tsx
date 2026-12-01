import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  FileText,
  LoaderCircle,
  Lock,
  Pause,
  Play,
  RotateCw,
  UploadCloud,
} from 'lucide-react';
import type { AuthRecord } from '../types';
import { clinicalProfile } from '../cart/clinical';
import { formatClock, portalById } from '../agent/scripts';
import type { AgentCase, AgentRun } from '../agent/types';
import { AgentMark } from '../agent/ui';
import { browserUrl, buildScript, nextReplayNonce, viewAt, type BrowserScript, type BrowserView } from './browserScript';

const BRAND: Record<string, string> = {
  availity: '#123d63',
  uhc: '#002677',
  evicore: '#1d5c4f',
  medicare: '#2b2f6b',
};

const STEP_LABEL: Partial<Record<BrowserView['page'], string>> = {
  member: 'Member',
  service: 'Service',
  questions: 'Questions',
  attach: 'Attachments',
  review: 'Review',
};

/** Payers without a clinical questionnaire skip that step. */
function stepsFor(script: BrowserScript): BrowserView['page'][] {
  return script.questions.length > 0 ? ['member', 'service', 'questions', 'attach', 'review'] : ['member', 'service', 'attach', 'review'];
}

function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** A request to open a recording at a moment, from outside the browser. */
export interface ReplayRequest {
  runId: string;
  at: number;
  nonce: number;
}

// ---------------------------------------------------------------------------
// Portal pages
// ---------------------------------------------------------------------------

function Input({ label, target, view, field, wide }: { label: string; target: string; view: BrowserView; field: string; wide?: boolean }) {
  const value = view.fields[field] ?? '';
  const focused = view.typing === field || (view.cursor === target && view.clickAt !== null);
  return (
    <label className={`flex flex-col gap-1 ${wide ? 'col-span-2' : ''}`}>
      <span className="text-[11px] font-medium text-[#4b5563]">{label}</span>
      <span
        data-target={target}
        className={`flex h-8 items-center rounded border bg-white px-2 text-[12px] tabular-nums text-[#111827] ${
          focused ? 'border-[#2563eb] ring-2 ring-[#2563eb]/20' : 'border-[#cbd2d9]'
        }`}
      >
        {value}
        {view.typing === field && <span className="ml-px h-3.5 w-px animate-pulse bg-[#111827]" />}
      </span>
    </label>
  );
}

function Static({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-[#4b5563]">{label}</span>
      <span className="flex h-8 items-center rounded border border-[#e5e7eb] bg-[#f9fafb] px-2 text-[12px] text-[#374151]">{value}</span>
    </div>
  );
}

function Button({ target, children, brand, secondary }: { target: string; children: ReactNode; brand: string; secondary?: boolean }) {
  return (
    <span
      data-target={target}
      className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-[12px] font-medium ${
        secondary ? 'border border-[#cbd2d9] bg-white text-[#111827]' : 'text-white'
      }`}
      style={secondary ? undefined : { backgroundColor: brand }}
    >
      {children}
    </span>
  );
}

function Stepper({ script, view, brand }: { script: BrowserScript; view: BrowserView; brand: string }) {
  const steps = stepsFor(script);
  const current = steps.indexOf(view.page);
  return (
    <ol className="flex items-center gap-2 text-[11px]">
      {steps.map((page, index) => (
        <li key={page} className="flex items-center gap-1.5">
          <span
            className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
            style={{ backgroundColor: index <= current ? brand : '#cbd2d9' }}
          >
            {index < current ? <Check className="h-2.5 w-2.5" strokeWidth={4} /> : index + 1}
          </span>
          <span className={index === current ? 'font-medium text-[#111827]' : 'text-[#6b7280]'}>{STEP_LABEL[page]}</span>
          {index < steps.length - 1 && <span className="h-px w-4 bg-[#cbd2d9]" />}
        </li>
      ))}
    </ol>
  );
}

function MemberPage({ script, view, brand }: { script: BrowserScript; view: BrowserView; brand: string }) {
  const byName = view.searchBy === 'name';
  const result = view.memberResult;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex border-b border-[#e5e7eb] text-[12px]">
        <span className={`-mb-px border-b-2 px-3 py-1.5 ${byName ? 'border-transparent text-[#6b7280]' : 'font-medium text-[#111827]'}`} style={byName ? undefined : { borderColor: brand }}>
          Member ID
        </span>
        <span
          data-target="search-by-name"
          className={`-mb-px border-b-2 px-3 py-1.5 ${byName ? 'font-medium text-[#111827]' : 'border-transparent text-[#6b7280]'}`}
          style={byName ? { borderColor: brand } : undefined}
        >
          Name and date of birth
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {byName ? (
          <>
            <Input label="Last name" target="member-last" field="lastName" view={view} />
            <Input label="First name" target="member-first" field="firstName" view={view} />
          </>
        ) : (
          <Input label="Member ID" target="member-id" field="memberId" view={view} />
        )}
        <Input label="Date of birth" target="member-dob" field="dob" view={view} />
      </div>
      <div>
        <Button target="member-search" brand={brand}>
          {result === 'searching' && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
          Search
        </Button>
      </div>

      {result === 'not_found' && (
        <div className="flex items-start gap-2 rounded border border-[#f5c2c0] bg-[#fdecea] px-3 py-2 text-[12px] leading-4 text-[#8c1d18]">
          <CircleAlert className="mt-px h-4 w-4 shrink-0" strokeWidth={2} />
          {script.error}
        </div>
      )}
      {(result === 'match' || result === 'mismatch') && (
        <div className="overflow-hidden rounded border border-[#e5e7eb] text-[12px]">
          <div className="grid grid-cols-[1.4fr_1fr_1.3fr_1.4fr_auto] gap-2 bg-[#f3f4f6] px-3 py-1.5 text-[11px] font-medium text-[#4b5563]">
            <span>Member</span>
            <span>DOB</span>
            <span>Member ID</span>
            <span>Plan</span>
            <span />
          </div>
          <div className="grid grid-cols-[1.4fr_1fr_1.3fr_1.4fr_auto] items-center gap-2 px-3 py-2 text-[#111827]">
            <span className="font-medium">{script.member.name}</span>
            <span className="tabular-nums">{script.member.dob}</span>
            {result === 'mismatch' ? (
              <span data-target="found-id" className="flex flex-col">
                <span className="w-fit rounded bg-[#fff1d6] px-1 font-medium tabular-nums text-[#8a5a00]">{script.member.foundId}</span>
                <span className="text-[10px] text-[#8a5a00]">Not the ID searched</span>
              </span>
            ) : (
              <span className="tabular-nums">{view.fields.memberId}</span>
            )}
            <span className="flex flex-col">
              <span>{script.member.plan}</span>
              <span className="text-[10px] text-[#256b2a]">
                {result === 'mismatch' ? `Active from ${script.member.coverageStart}` : 'Active'}
              </span>
            </span>
            <Button target="member-select" brand={brand} secondary>
              Select
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ServicePage({ view, record, brand }: { view: BrowserView; record: AuthRecord; brand: string }) {
  const profile = clinicalProfile(record);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Static label="Request type" value={profile.requestType} />
        <Static label="Service type" value={profile.serviceType} />
        <Input label="Procedure codes (CPT)" target="cpt" field="cpt" view={view} wide />
        <Input label="Diagnosis codes (ICD-10)" target="dx" field="dx" view={view} />
        <Input label="Requested start date" target="start" field="start" view={view} />
        <Input label="Visits or units" target="units" field="units" view={view} />
        <Input label="Rendering provider NPI" target="npi" field="npi" view={view} />
      </div>
      <div className="flex justify-end">
        <Button target="service-next" brand={brand}>
          Next
        </Button>
      </div>
    </div>
  );
}

function QuestionsPage({ script, view, brand }: { script: BrowserScript; view: BrowserView; brand: string }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] leading-4 text-[#4b5563]">
        Answer every question. Answers must be supported by the medical record.
      </p>
      <ol className="flex flex-col gap-2.5">
        {script.questions.map((row, index) => {
          const field = `q-${index}`;
          const blank = !row.answer;
          const flagged = blank && view.questionError;
          const focused = view.typing === field || view.cursor === field;
          return (
            <li key={row.question} className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[#111827]">
                {index + 1}. {row.question} <span className="text-[#b3261e]">*</span>
              </span>
              <span
                data-target={field}
                className={`flex h-8 items-center rounded border bg-white px-2 text-[12px] text-[#111827] ${
                  flagged
                    ? 'border-[#b3261e] ring-2 ring-[#b3261e]/15'
                    : focused
                      ? 'border-[#2563eb] ring-2 ring-[#2563eb]/20'
                      : 'border-[#cbd2d9]'
                }`}
              >
                {view.fields[field] ?? ''}
                {view.typing === field && <span className="ml-px h-3.5 w-px animate-pulse bg-[#111827]" />}
              </span>
              {flagged && <span className="text-[11px] text-[#b3261e]">Required</span>}
            </li>
          );
        })}
      </ol>
      {view.questionError && (
        <div className="flex items-start gap-2 rounded border border-[#f5c2c0] bg-[#fdecea] px-3 py-2 text-[12px] leading-4 text-[#8c1d18]">
          <CircleAlert className="mt-px h-4 w-4 shrink-0" strokeWidth={2} />
          {script.error}
        </div>
      )}
      <div className="flex justify-end gap-2">
        {view.stopped && (
          <Button target="save-draft" brand={brand} secondary>
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
            Draft saved
          </Button>
        )}
        <Button target="questions-next" brand={brand}>
          Next
        </Button>
      </div>
    </div>
  );
}

function AttachPage({ script, view, brand, patient }: { script: BrowserScript; view: BrowserView; brand: string; patient: string }) {
  const queued = view.picked > 0 && !view.picker;
  return (
    <div className="relative flex flex-col gap-3">
      <div className="flex flex-col items-center gap-2 rounded border-2 border-dashed border-[#cbd2d9] bg-[#f9fafb] px-4 py-4 text-[12px] text-[#4b5563]">
        <UploadCloud className="h-6 w-6 text-[#9ca3af]" strokeWidth={1.5} />
        Drop clinical documents here, or
        <Button target="add-files" brand={brand} secondary>
          Add files
        </Button>
      </div>
      {queued && (
        <ul className="flex flex-col gap-1.5">
          {script.files.map((name, index) => {
            const progress = view.uploads[index];
            return (
              <li key={name} className="flex items-center gap-2 rounded border border-[#e5e7eb] px-2.5 py-1.5 text-[12px]">
                <FileText className="h-4 w-4 shrink-0 text-[#6b7280]" strokeWidth={1.5} />
                <span className="min-w-0 flex-1 truncate text-[#111827]">{name}</span>
                {progress >= 1 ? (
                  <span className="flex items-center gap-1 text-[11px] font-medium text-[#256b2a]">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    Uploaded
                  </span>
                ) : (
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[#e5e7eb]">
                    <span className="block h-full rounded-full" style={{ width: `${progress * 100}%`, backgroundColor: brand }} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex justify-end">
        <Button target="attach-next" brand={brand}>
          Next
        </Button>
      </div>

      {view.picker && (
        <div className="absolute inset-x-6 top-0 z-10 flex flex-col overflow-hidden rounded-lg border border-[#cbd2d9] bg-white text-[12px] shadow-xl">
          <div className="border-b border-[#e5e7eb] bg-[#f3f4f6] px-3 py-1.5 font-medium text-[#111827]">Choose files</div>
          <p className="px-3 pt-2 text-[11px] text-[#6b7280]">Agent workspace › Packets › {patient}</p>
          <ul className="flex flex-col p-2">
            {script.files.map((name, index) => (
              <li
                key={name}
                data-target={`pick-${index}`}
                className={`flex items-center gap-2 rounded px-2 py-1 ${index < view.picked ? 'bg-[#dbe7ff] text-[#111827]' : 'text-[#374151]'}`}
              >
                <FileText className="h-4 w-4 text-[#6b7280]" strokeWidth={1.5} />
                {name}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 border-t border-[#e5e7eb] px-3 py-2">
            <span className="inline-flex h-7 items-center rounded border border-[#cbd2d9] px-3 text-[12px]">Cancel</span>
            <span data-target="picker-open" className="inline-flex h-7 items-center rounded bg-[#2563eb] px-3 text-[12px] font-medium text-white">
              Open
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewPage({ script, view, record, brand }: { script: BrowserScript; view: BrowserView; record: AuthRecord; brand: string }) {
  const rows: Array<[string, string]> = [
    ['Member', `${script.member.name} · ${view.fields.memberId ?? ''}`],
    ['Service', `${view.fields.cpt ?? ''} · ${view.fields.units ?? ''} visits`],
    ['Diagnosis', view.fields.dx ?? ''],
    ['Rendering provider', `${record.provider} · NPI ${view.fields.npi ?? ''}`],
    ...(script.questions.length > 0
      ? [['Clinical questions', `${script.questions.length} of ${script.questions.length} answered`] as [string, string]]
      : []),
    ['Attachments', `${script.files.length} files`],
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className="divide-y divide-[#e5e7eb] rounded border border-[#e5e7eb] text-[12px]">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[140px_1fr] gap-2 px-3 py-1.5">
            <dt className="text-[#6b7280]">{label}</dt>
            <dd className="text-[#111827]">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[11px] leading-4 text-[#6b7280]">
        By submitting, you attest the information is accurate and supported by the medical record.
      </p>
      <div className="flex justify-end">
        <Button target="submit" brand={brand}>
          {view.submitting && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
          Submit request
        </Button>
      </div>
    </div>
  );
}

function PortalPage({ script, view, record, portalName, brand }: { script: BrowserScript; view: BrowserView; record: AuthRecord; portalName: string; brand: string }) {
  let body: ReactNode;
  switch (view.page) {
    case 'signin':
      body = (
        <div className="mx-auto mt-6 flex w-72 flex-col gap-3 rounded-lg border border-[#e5e7eb] p-5 shadow-sm">
          <p className="text-[15px] font-semibold text-[#111827]">Sign in to {portalName}</p>
          <Input label="Username" target="username" field="username" view={view} />
          <Input label="Password" target="password" field="password" view={view} />
          <Button target="signin" brand={brand}>
            {view.signingIn && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
            Sign in
          </Button>
        </div>
      );
      break;
    case 'home':
      body = (
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-[15px] font-semibold text-[#111827]">Provider dashboard</p>
            <p className="text-[12px] text-[#6b7280]">{record.facility}</p>
          </div>
          <div>
            <Button target="new-request" brand={brand}>
              Request a new authorization
            </Button>
          </div>
        </div>
      );
      break;
    case 'done':
      body = (
        <div className="mx-auto mt-6 flex max-w-sm flex-col items-center gap-2 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e3f4e4] text-[#256b2a]">
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
          <p className="text-[15px] font-semibold text-[#111827]">Request submitted</p>
          <p className="text-[12px] text-[#4b5563]">
            Reference <span className="font-medium tabular-nums text-[#111827]">{script.reference}</span>
          </p>
          <p className="text-[12px] text-[#6b7280]">Status: Pending review. Decisions are posted here and sent by fax.</p>
        </div>
      );
      break;
    default:
      body = (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold text-[#111827]">New authorization request</p>
            <Stepper script={script} view={view} brand={brand} />
          </div>
          {view.page === 'member' && <MemberPage script={script} view={view} brand={brand} />}
          {view.page === 'service' && <ServicePage view={view} record={record} brand={brand} />}
          {view.page === 'questions' && <QuestionsPage script={script} view={view} brand={brand} />}
          {view.page === 'attach' && <AttachPage script={script} view={view} brand={brand} patient={record.patient.name} />}
          {view.page === 'review' && <ReviewPage script={script} view={view} record={record} brand={brand} />}
        </div>
      );
  }
  return (
    <>
      <div className="flex h-10 shrink-0 items-center justify-between px-4 text-white" style={{ backgroundColor: brand }}>
        <span className="text-[13px] font-semibold tracking-tight">{portalName}</span>
        {view.page !== 'signin' && <span className="text-[11px] opacity-80">Hale Orthopedics</span>}
      </div>
      <div className="min-h-0 flex-1 px-6 py-4">{body}</div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Browser frame, cursor, and playback
// ---------------------------------------------------------------------------

function AddressBar({ url, children }: { url: string; children?: ReactNode }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[#e3e6ea] bg-[#f6f7f9] px-3">
      <ChevronLeft className="h-4 w-4 text-[#9aa1a9]" />
      <ChevronRight className="h-4 w-4 text-[#c7ccd1]" />
      <RotateCw className="h-3.5 w-3.5 text-[#9aa1a9]" />
      <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] text-[#4b5563] ring-1 ring-[#e3e6ea]">
        <Lock className="h-3 w-3 shrink-0 text-[#6b7280]" />
        <span className="truncate">{url}</span>
      </div>
      {children}
    </div>
  );
}

/** The payer portal's signed-out landing page, where the agent's browser rests before it opens a session. */
function PortalHome({ portalId, record }: { portalId: string; record: AuthRecord }) {
  const portal = portalById(portalId);
  const brand = BRAND[portal.id] ?? BRAND.availity;
  const url = portal.url || 'https://medicareadvantage.portal.example';
  const nav = ['Home', 'Eligibility', 'Prior authorization', 'Claims', 'Resources'];
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-white shadow-sm">
      <AddressBar url={url} />
      <div className="flex shrink-0 items-center gap-1 px-4 py-2 text-white" style={{ backgroundColor: brand }}>
        <span className="mr-3 truncate text-[13px] font-semibold tracking-tight">{portal.name}</span>
        <nav aria-label={`${portal.name} navigation`} className="flex min-w-0 items-center gap-3 overflow-hidden text-[11px] opacity-90">
          {nav.map((item) => (
            <span key={item} className="whitespace-nowrap">
              {item}
            </span>
          ))}
        </nav>
        <span className="ml-auto shrink-0 rounded border border-white/60 px-2 py-0.5 text-[11px]">Sign in</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#f9fafb] px-6 py-6">
        <div className="mx-auto flex max-w-xl flex-col gap-4">
          <div>
            <p className="text-[17px] font-semibold text-[#111827]">Welcome to {portal.name}</p>
            <p className="text-[12px] leading-4 text-[#6b7280]">Secure access for {record.facility} and other care providers.</p>
          </div>
          <div className="flex flex-col gap-3 rounded-lg border border-[#e5e7eb] bg-white p-5 shadow-sm">
            <p className="text-[14px] font-semibold text-[#111827]">Sign in</p>
            <span className="flex h-8 items-center rounded border border-[#cbd2d9] px-2 text-[12px] text-[#9ca3af]">Username</span>
            <span className="flex h-8 items-center rounded border border-[#cbd2d9] px-2 text-[12px] text-[#9ca3af]">Password</span>
            <span className="inline-flex h-8 items-center justify-center rounded text-[12px] font-medium text-white" style={{ backgroundColor: brand }}>
              Sign in
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[12px] text-[#374151]">
            {['Check eligibility', 'Submit a prior authorization', 'Check request status'].map((item) => (
              <span key={item} className="rounded border border-[#e5e7eb] bg-white px-3 py-2.5 leading-4">
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function BrowserFrame({ script, time, record, portalId, live }: { script: BrowserScript; time: number; record: AuthRecord; portalId: string; live: boolean }) {
  const view = viewAt(script, time);
  const stageRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const portal = portalById(portalId);
  const brand = BRAND[portal.id] ?? BRAND.availity;
  const clicking = view.clickAt !== null && time - view.clickAt < 450;

  // The cursor glides to whatever the agent is pointing at. Positions come from the page itself.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const cursor = cursorRef.current;
    if (!stage || !cursor) return;
    const target = view.cursor ? stage.querySelector<HTMLElement>(`[data-target="${view.cursor}"]`) : null;
    const box = stage.getBoundingClientRect();
    if (!target) {
      if (!cursor.style.transform) cursor.style.transform = `translate(${box.width / 2}px, ${box.height / 2}px)`;
      return;
    }
    const rect = target.getBoundingClientRect();
    const x = rect.left - box.left + Math.min(rect.width / 2, 48);
    const y = rect.top - box.top + rect.height * 0.6;
    cursor.style.transform = `translate(${x}px, ${y}px)`;
  });

  return (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-white shadow-sm ${
        view.stopped ? 'border-[#b3261e] ring-2 ring-[#b3261e]/20' : 'border-outline'
      }`}
    >
      <AddressBar url={browserUrl(script, view.page)}>
        {view.stopped ? (
          <span className="shrink-0 rounded-full bg-[#fde8e7] px-2 py-0.5 text-[11px] font-medium text-[#b3261e]">Agent stopped</span>
        ) : live ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#fde8e7] px-2 py-0.5 text-[11px] font-medium text-[#b3261e]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b3261e]" />
            Live
          </span>
        ) : null}
      </AddressBar>

      <div ref={stageRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <PortalPage script={script} view={view} record={record} portalName={portal.name} brand={brand} />
        <div
          ref={cursorRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-20 transition-transform duration-500 ease-out"
        >
          {clicking && <span className="absolute -left-3 -top-3 h-6 w-6 animate-ping rounded-full bg-primary/40" />}
          <svg width="18" height="22" viewBox="0 0 18 22" className="drop-shadow-md">
            <path d="M1 1 L1 17 L5.5 13 L8.5 20.5 L11.5 19.2 L8.6 12 L14.5 12 Z" fill="#4c5ef2" stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span className="absolute left-4 top-5 whitespace-nowrap rounded bg-primary px-1.5 py-px text-[10px] font-medium text-white shadow">
            Agent
          </span>
        </div>
      </div>

      <div
        className={`flex shrink-0 items-center gap-2 border-t px-3 py-2 text-[13px] ${
          view.captionTone === 'stop' ? 'border-[#f5c2c0] bg-[#fdecea] text-[#8c1d18]' : 'border-[#dfe3fb] bg-[#f6f7ff] text-text-primary'
        }`}
      >
        <AgentMark size={16} />
        <span className="min-w-0 flex-1 truncate">{view.caption || 'Starting the browser'}</span>
      </div>
    </div>
  );
}

function LiveSession({ run, record, portalId }: { run: AgentRun; record: AuthRecord; portalId: string }) {
  const script = useMemo(() => buildScript(run, record, portalById(portalId)), [run, record, portalId]);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.parse(run.startedAt);
    let frame = requestAnimationFrame(function tick() {
      setElapsed(Date.now() - started);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [run.startedAt]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <BrowserFrame script={script} time={Math.min(elapsed, script.length)} record={record} portalId={portalId} live />
      <p className="text-xs text-text-secondary">
        The agent is working in {portalById(portalId).name}. This session is being recorded.
      </p>
    </div>
  );
}

function RecordingPlayer({ run, record, portalId, startAt, autoplay }: { run: AgentRun; record: AuthRecord; portalId: string; startAt: number; autoplay: boolean }) {
  const script = useMemo(() => buildScript(run, record, portalById(portalId)), [run, record, portalId]);
  const length = script.length;
  const [time, setTime] = useState(() => Math.min(startAt, length));
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState(1);
  const timeRef = useRef(Math.min(startAt, length));

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const next = Math.min(length, timeRef.current + (now - last) * speed);
      last = now;
      timeRef.current = next;
      setTime(next);
      if (next >= length) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, length]);

  const seek = (value: number) => {
    timeRef.current = value;
    setTime(value);
  };

  const togglePlay = () => {
    if (!playing && timeRef.current >= length) seek(0);
    setPlaying((current) => !current);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <BrowserFrame script={script} time={time} record={record} portalId={portalId} live={false} />
      <div className="flex shrink-0 items-center gap-3 rounded-lg border border-outline bg-white px-3 py-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause recording' : 'Play recording'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white hover:bg-primary-hover"
        >
          {playing ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="ml-0.5 h-4 w-4" fill="currentColor" />}
        </button>
        <span className="w-20 shrink-0 text-xs tabular-nums text-text-secondary">
          {clock(time)} / {clock(length)}
        </span>
        <div className="relative flex min-w-0 flex-1 flex-col gap-1 pt-1">
          <input
            type="range"
            min={0}
            max={length}
            step={50}
            value={time}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label="Recording position"
            className="w-full accent-primary"
          />
          <div className="relative h-4">
            {script.marks.map((entry) => (
              <button
                key={`${entry.label}-${entry.at}`}
                type="button"
                onClick={() => seek(entry.at)}
                title={`Jump to ${entry.label}`}
                className={`absolute -translate-x-1/2 whitespace-nowrap text-[10px] leading-4 hover:underline ${
                  entry.tone === 'stop' ? 'font-medium text-[#b3261e]' : 'text-text-secondary'
                }`}
                style={{ left: `${Math.min(94, Math.max(4, (entry.at / length) * 100))}%` }}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSpeed((current) => (current === 1 ? 2 : current === 2 ? 0.5 : 1))}
          aria-label="Playback speed"
          className="h-7 w-11 shrink-0 rounded-md border border-outline text-xs font-medium tabular-nums text-text-primary hover:bg-surface-variant"
        >
          {speed}×
        </button>
      </div>
    </div>
  );
}

function recordingLabel(run: AgentRun): string {
  if (run.result === 'stopped') {
    return run.issue?.kind === 'clinical_question' ? 'Stopped at clinical questions' : 'Stopped at member search';
  }
  return 'Submitted';
}

/** The agent's own browser: live while it submits, and every past session as a recording. */
export default function AgentBrowser({
  agentCase,
  record,
  replay,
  home = false,
}: {
  agentCase: AgentCase;
  record: AuthRecord;
  replay: ReplayRequest | null;
  /** Rest on the portal's home page, rather than an empty message, until the agent opens a session. */
  home?: boolean;
}) {
  const recordings = agentCase.recordings ?? [];
  const [chosen, setChosen] = useState<{ runId: string; nonce: number } | null>(null);
  const live = agentCase.stage === 'submitting' ? agentCase.run : undefined;

  // The newest ask wins, whether it came from a button outside the browser or the session list.
  const request = replay && (!chosen || replay.nonce > chosen.nonce) ? replay : null;
  const selectedId = request?.runId ?? chosen?.runId ?? recordings.at(-1)?.id;
  const selected = recordings.find((run) => run.id === selectedId) ?? recordings.at(-1);
  const startAt = request ? request.at : chosen ? 0 : Number.MAX_SAFE_INTEGER;
  const playerKey = `${selected?.id}-${request?.nonce ?? chosen?.nonce ?? 'latest'}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 bg-surface-variant p-4">
      {recordings.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-text-secondary">Recordings</span>
          {recordings.map((run) => {
            const active = !live && run.id === selected?.id;
            return (
              <button
                key={run.id}
                type="button"
                onClick={() => setChosen({ runId: run.id, nonce: nextReplayNonce() })}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs ${
                  active ? 'border-primary bg-[#f6f7ff] text-primary' : 'border-outline bg-white text-text-primary hover:bg-surface-hover'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${run.result === 'stopped' ? 'bg-[#b3261e]' : 'bg-[#256b2a]'}`} />
                Attempt {run.attempt} · {recordingLabel(run)} · {formatClock(run.startedAt)}
              </button>
            );
          })}
        </div>
      )}

      {live ? (
        <LiveSession key={live.id} run={live} record={record} portalId={agentCase.portalId} />
      ) : selected ? (
        <RecordingPlayer
          key={playerKey}
          run={selected}
          record={record}
          portalId={agentCase.portalId}
          startAt={startAt}
          autoplay={!!request || !!chosen}
        />
      ) : home ? (
        <>
          <div className="flex shrink-0 items-center gap-2 rounded-lg border border-[#dfe3fb] bg-[#f6f7ff] px-3 py-1.5 text-xs leading-4 text-text-secondary">
            <AgentMark size={14} />
            <span className="min-w-0 flex-1">
              The agent hasn't opened {portalById(agentCase.portalId).name} for this request yet. When you approve the draft, you can
              watch it sign in, fill the form, and upload the packet here. Every session is recorded.
            </span>
          </div>
          <PortalHome portalId={agentCase.portalId} record={record} />
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <AgentMark size={28} />
          <p className="text-sm font-medium text-text-primary">The agent hasn't opened {portalById(agentCase.portalId).name} for this request yet</p>
          <p className="max-w-sm text-xs leading-4 text-text-secondary">
            When you approve the draft, you can watch it sign in, fill the form, and upload the packet here. Every session is
            recorded so you can replay it later.
          </p>
        </div>
      )}
    </div>
  );
}
