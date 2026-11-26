import { CheckCircle2, Clock, Download, FileText, GripVertical, XCircle } from 'lucide-react';
import type { AuthRecord } from '../types';
import { memberIdFor } from './clinical';
import type { CaseDecision, PayerCase } from './payerCases';
import { PAYER_LETTER_MIME, payerLetterFor } from './payerLetter';

const DECISION_STYLE: Record<CaseDecision, { chip: string; icon: typeof CheckCircle2 }> = {
  Approved: { chip: 'bg-[#e6f4ea] text-[#1e6b34]', icon: CheckCircle2 },
  Denied: { chip: 'bg-[#fdecea] text-[#a1251b]', icon: XCircle },
  'Pending review': { chip: 'bg-[#fff4d6] text-[#8a5a00]', icon: Clock },
};

function Item({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-[#6b7785]">{label}</dt>
      <dd className={`truncate text-[12px] text-[#1b2733] ${mono ? 'font-mono' : ''}`}>{value || '—'}</dd>
    </div>
  );
}

function CaseCard({ item, record, current, brand }: { item: PayerCase; record: AuthRecord; current: boolean; brand: string }) {
  const style = DECISION_STYLE[item.decision];
  const Icon = style.icon;
  return (
    <article className="rounded border bg-white" style={{ borderColor: current ? brand : '#d5dbe1' }}>
      <header className="flex items-center gap-2 border-b border-[#e6eaee] px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-[#1b2733]">{item.service}</p>
          <p className="truncate text-[11px] text-[#6b7785]">
            {item.codes.length > 0 ? item.codes.join(', ') : 'No codes'} · Ref {item.reference}
          </p>
        </div>
        {item.expired && <span className="rounded bg-[#eef0f2] px-1.5 py-0.5 text-[10px] font-semibold text-[#5b6672]">Expired</span>}
        <span className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${style.chip}`}>
          <Icon className="h-3 w-3" />
          {item.decision}
        </span>
      </header>
      <dl className="grid grid-cols-3 gap-x-3 gap-y-2 px-3 py-2.5">
        {item.decision === 'Approved' ? (
          <>
            <Item label="Auth number" value={item.authNumber} mono />
            <Item label="Approved" value={item.approved} />
            <Item label="Decision date" value={item.decidedOn} />
            <Item label="Valid from" value={item.validFrom} />
            <Item label="Valid through" value={item.validTo} />
            <Item label="Requesting provider" value={item.provider} />
          </>
        ) : item.decision === 'Denied' ? (
          <>
            <Item label="Submitted" value={item.submittedOn} />
            <Item label="Decision date" value={item.decidedOn} />
            <Item label="Requesting provider" value={item.provider} />
          </>
        ) : (
          <>
            <Item label="Submitted" value={item.submittedOn} />
            <Item label="Decision due" value="Within 5 business days" />
            <Item label="Requesting provider" value={item.provider} />
          </>
        )}
      </dl>
      {item.reason && (
        <div className="mx-3 mb-2.5 rounded border border-[#f1c4c0] bg-[#fff7f6] px-2.5 py-2 text-[12px] text-[#7a1f17]">
          <p className="text-[10px] font-semibold uppercase tracking-wide">Denial reason</p>
          <p className="mt-0.5">{item.reason}</p>
        </div>
      )}
      {item.decision !== 'Pending review' && <LetterRow item={item} record={record} />}
    </article>
  );
}

function withLetterUrl(item: PayerCase, record: AuthRecord, apply: (url: string, fileName: string) => void) {
  const letter = payerLetterFor(item, record);
  const url = URL.createObjectURL(letter.blob);
  apply(url, letter.fileName);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function LetterRow({ item, record }: { item: PayerCase; record: AuthRecord }) {
  const label = item.decision === 'Approved' ? 'Approval letter' : 'Denial letter';
  const download = () =>
    withLetterUrl(item, record, (url, fileName) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
    });

  return (
    <div className="border-t border-[#e6eaee] px-3 py-2">
      <div
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData(PAYER_LETTER_MIME, item.id);
          event.dataTransfer.effectAllowed = 'copy';
          withLetterUrl(item, record, (url, fileName) => {
            event.dataTransfer.setData('DownloadURL', `application/pdf:${fileName}:${url}`);
            event.dataTransfer.setData('text/plain', fileName);
          });
        }}
        title="Drag to the document library or your desktop"
        className="flex cursor-grab items-center gap-2 rounded border border-[#d5dbe1] bg-[#fafbfc] px-2 py-1.5 hover:border-[#1a5f9e] active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#9aa4ae]" />
        <FileText className="h-4 w-4 shrink-0 text-[#c62828]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-semibold text-[#1b2733]">{label}</p>
          <p className="truncate text-[10px] text-[#6b7785]">PDF · {item.decidedOn || 'Decision letter'}</p>
        </div>
        <button
          type="button"
          onClick={download}
          className="flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#1a5f9e] hover:bg-[#e8f1fa]"
        >
          <Download className="h-3.5 w-3.5" />
          Download
        </button>
      </div>
    </div>
  );
}

interface PortalAuthorizationsProps {
  record: AuthRecord;
  cases: PayerCase[];
  brand: string;
  onRequest: () => void;
}

export default function PortalAuthorizations({ record, cases, brand, onRequest }: PortalAuthorizationsProps) {
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-[#6b7785]">Authorizations / Member history</p>
          <h2 className="text-[16px] font-semibold text-[#1b2733]">Authorizations for {record.patient.name}</h2>
          <p className="text-[11px] text-[#6b7785]">
            Member ID {memberIdFor(record)} · DOB {record.patient.dob} · {cases.length} on file
          </p>
        </div>
        <button
          type="button"
          onClick={onRequest}
          className="shrink-0 rounded px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90"
          style={{ backgroundColor: brand }}
        >
          Request authorization
        </button>
      </div>

      {cases.length === 0 ? (
        <div className="flex flex-col items-center gap-1 rounded border border-dashed border-[#b9c2cc] bg-white px-4 py-8 text-center">
          <p className="text-[13px] font-semibold text-[#1b2733]">No authorizations on file</p>
          <p className="text-[12px] text-[#6b7785]">
            {record.payer.name} has no requests for this member yet. Start one from Request authorization.
          </p>
        </div>
      ) : (
        cases.map((item) => <CaseCard key={item.id} item={item} record={record} current={item.recordId === record.id} brand={brand} />)
      )}
    </div>
  );
}
