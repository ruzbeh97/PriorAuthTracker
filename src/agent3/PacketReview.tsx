import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, FileText, X } from 'lucide-react';
import type { AuthRecord } from '../types';
import DocumentPreview from '../cart/DocumentPreview';
import { criteriaWithRules, useAgent } from '../agent/agentStore';
import type { AgentCase } from '../agent/types';
import { AgentMark } from '../agent/ui';
import { caseDocumentsFor } from '../agent2/caseDocuments';
import { useDraftAuthor } from '../agent/voice';
import { draftName } from './model';

/**
 * The documents the agent wrote and gathered for a draft, one at a time, so the authorizer can read
 * them before approving. An appeal opens on its letter.
 */
export default function PacketReview({
  agentCase,
  record,
  onClose,
}: {
  agentCase: AgentCase;
  record: AuthRecord;
  onClose: () => void;
}) {
  const { state } = useAgent();
  const criteria = useMemo(
    () => criteriaWithRules(agentCase, state.setup.payerRules),
    [agentCase, state.setup.payerRules],
  );
  const author = useDraftAuthor();
  const { packet } = useMemo(() => caseDocumentsFor(record, agentCase, criteria, author), [record, agentCase, criteria, author]);
  const letter = packet.find((doc) => doc.drafted && /letter|appeal/i.test(doc.title)) ?? packet.find((doc) => doc.drafted);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = packet.find((doc) => doc.id === selectedId) ?? letter ?? packet[0];
  const index = selected ? packet.indexOf(selected) : -1;
  const name = draftName(agentCase);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-6"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Review the ${name} for ${agentCase.snapshot.patientName}`}
        onClick={(event) => event.stopPropagation()}
        className="flex h-[min(860px,100%)] w-[min(1180px,100%)] flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-outline px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-medium text-text-primary">
              Review the {name} for {agentCase.snapshot.patientName}
            </h2>
            <p className="truncate text-xs text-text-secondary">
              {agentCase.snapshot.service} · {agentCase.snapshot.payerName} · {packet.length}{' '}
              {packet.length === 1 ? 'document' : 'documents'}. Nothing has been sent.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <ul aria-label="Documents" className="flex w-[280px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-outline p-2">
            {packet.map((doc) => (
              <li key={doc.id}>
                <button
                  type="button"
                  aria-current={doc.id === selected?.id}
                  onClick={() => setSelectedId(doc.id)}
                  className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    doc.id === selected?.id ? 'bg-[#eef1fe]' : 'hover:bg-surface-variant'
                  }`}
                >
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-5 text-text-primary">{doc.title}</span>
                    <span className="block truncate text-xs leading-4 text-text-secondary">
                      {doc.drafted ? 'Written by the agent' : `${doc.source} · ${doc.date}`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <section className="flex min-w-0 flex-1 flex-col">
            {selected ? (
              <>
                <div className="flex shrink-0 items-center gap-2 border-b border-outline px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text-primary">{selected.title}</p>
                    <p className="truncate text-xs text-text-secondary">
                      {selected.source} · {selected.date} · {selected.pages} pg
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Previous document"
                    disabled={index <= 0}
                    onClick={() => setSelectedId(packet[index - 1].id)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-xs tabular-nums text-text-secondary">
                    {index + 1} of {packet.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Next document"
                    disabled={index >= packet.length - 1}
                    onClick={() => setSelectedId(packet[index + 1].id)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex shrink-0 items-start gap-2 border-b border-[#dfe3fb] bg-[#f6f7ff] px-4 py-2 text-[13px] leading-5 text-text-primary">
                  <span className="mt-0.5">
                    <AgentMark size={16} />
                  </span>
                  <p>
                    {selected.drafted
                      ? 'The agent wrote this from the chart. Check it before you approve.'
                      : `Included as a supporting record for ${record.payer.name}.`}
                  </p>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto bg-surface-variant p-5">
                  <DocumentPreview document={selected} facility={record.facility} />
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-text-secondary">No documents yet.</div>
            )}
          </section>
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-outline px-5 py-3">
          <p className="mr-auto text-xs text-text-secondary">
            To change anything, tell the agent. Approve it from the request when you are ready.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            Back to the request
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
