import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { AuthRecord } from '../types';
import { demographicsFor, memberIdFor } from './clinical';

function Row({ label, value, copyable = false }: { label: string; value: string; copyable?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <div className="group flex items-start gap-2 py-1">
      <span className="w-[108px] shrink-0 text-xs leading-5 text-accent-700">{label}</span>
      <span className="min-w-0 flex-1 break-words text-xs leading-5 text-text-primary">{value}</span>
      {copyable && (
        <button
          type="button"
          aria-label={`Copy ${label}`}
          onClick={copy}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-text-secondary opacity-0 transition-opacity hover:bg-surface-hover hover:text-text-primary group-hover:opacity-100"
        >
          {copied ? <Check className="h-3 w-3 text-[#1e8e3e]" /> : <Copy className="h-3 w-3" />}
        </button>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-outline px-3 py-3 last:border-b-0">
      <h3 className="pb-1 text-[11px] font-medium uppercase tracking-wide text-text-secondary">{title}</h3>
      {children}
    </section>
  );
}

export default function PatientDetails({ record }: { record: AuthRecord }) {
  const demographics = demographicsFor(record);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Group title="General information">
        <Row label="Patient name" value={record.patient.name} copyable />
        <Row label="MRN" value={record.patient.mrn || '---'} copyable />
        <Row label="DOB" value={record.patient.dob} copyable />
        <Row label="Age" value={demographics.age} />
        <Row label="Gender" value={demographics.gender} />
        <Row label="Primary care" value={demographics.primaryCareProvider} />
        <Row label="Referral source" value={demographics.referralSource} />
        <Row label="Language" value={demographics.language} />
      </Group>
      <Group title="Contact information">
        <Row label="Phone" value={demographics.phone} copyable />
        <Row label="Email" value={demographics.email} copyable />
        <Row label="Home address" value={demographics.address} copyable />
        <Row label="Preferred contact" value={demographics.preferredContact} />
      </Group>
      <Group title="Insurance">
        <Row label="Payer" value={record.payer.name} />
        <Row label="Plan type" value={demographics.planType} />
        <Row label="Member ID" value={memberIdFor(record)} copyable />
        <Row label="Group" value={record.payer.planId} copyable />
        <Row label="Subscriber" value="Self" />
      </Group>
      <Group title="Care team">
        <Row label="Provider" value={record.provider} />
        <Row label="Facility" value={record.facility} />
        <Row label="Assigned to" value={record.assignedTo || '--'} />
      </Group>
    </div>
  );
}
