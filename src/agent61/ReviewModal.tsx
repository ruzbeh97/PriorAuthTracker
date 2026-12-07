import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, FileText, Pencil, X } from 'lucide-react';
import { criteriaWithRules, useAgent } from '../agent/agentStore';
import { CLINIC, connectionBroken, portalById } from '../agent/scripts';
import type { AgentCase } from '../agent/types';
import { AUTH_AGENT_NAME, useDraftAuthor } from '../agent/voice';
import { caseDocumentsFor, draftLineKey, type CaseDocument } from '../agent2/caseDocuments';
import { draftName } from '../agent3/model';
import { Mark } from '../agent7/parts';
import DocumentPreview from '../cart/DocumentPreview';
import type { AuthRecord } from '../types';

// Agent 6's review was a read-only viewer: one flat list of documents, and a footer that sent the reader
// back to the request to act. This one is where the draft is finished. What the agent wrote is listed apart
// from the chart, every claim it makes links to the chart document behind it, the wording can be changed
// in place, and the draft is approved or sent back from here.

const PAGE_WIDTH = 600;
const DATE = /\s*\d{1,2}\/\d{1,2}(?:\/\d{4})?/g;

interface Cite {
  doc: CaseDocument | null;
  /** Said when a claim has no chart document behind it. */
  missing?: string;
}

/** The chart documents a line of a drafted document rests on. */
function citesFor(
  own: CaseDocument,
  heading: string,
  line: string,
  lineIndex: number,
  agentCase: AgentCase,
  packet: CaseDocument[],
  criteria: ReturnType<typeof criteriaWithRules>,
): Cite[] {
  const chart = packet.filter((doc) => !doc.drafted);
  if (/^medical necessity$/i.test(heading)) {
    const criterion = criteria[lineIndex];
    if (!criterion) return [];
    if (!criterion.met) return [{ doc: null, missing: 'Nothing in the chart documents this' }];
    const doc = chart.find((entry) => entry.supports.some((row) => row.id === criterion.id));
    // A claim the chart supports, with the document left out of what is being sent.
    return doc ? [{ doc }] : [{ doc: null, missing: 'The document is not in this packet' }];
  }
  if (/^enclos/i.test(heading)) {
    // The enclosures are the packet in order, less the document itself (and, in a letter, less the form).
    const letter = /appeal letter/i.test(own.title);
    const label = agentCase.packet.filter((item) => item !== own.title && !(letter && /form$/i.test(item)))[lineIndex];
    const doc = label ? packet[agentCase.packet.indexOf(label)] : undefined;
    return doc && !doc.drafted ? [{ doc }] : [];
  }
  if (/^why /i.test(heading)) {
    const text = line.toLowerCase();
    return chart
      .filter((doc) => {
        const base = doc.title.replace(DATE, '').trim().toLowerCase();
        return base.length >= 5 && text.includes(base);
      })
      .map((doc) => ({ doc }));
  }
  return [];
}

function Paper({ children }: { children: React.ReactNode }) {
  const [scale, setScale] = useState(1);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / PAGE_WIDTH)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={measure} className="w-full">
      <div
        style={{ zoom: scale, width: PAGE_WIDTH }}
        className="mx-auto flex min-h-[720px] flex-col bg-white px-10 py-9 font-ui text-[12px] leading-[18px] text-[#202020] shadow-[0px_1px_4px_rgba(0,0,0,0.12),0px_8px_24px_rgba(0,0,0,0.06)]"
      >
        {children}
      </div>
    </div>
  );
}

/** A document the agent wrote, with each claim linked to its chart document and every line open to rewriting. */
function DraftLetter({
  doc,
  facility,
  agentCase,
  packet,
  criteria,
  editing,
  edits,
  saved,
  citedId,
  onEdit,
  onCite,
}: {
  doc: CaseDocument;
  facility: string;
  agentCase: AgentCase;
  packet: CaseDocument[];
  criteria: ReturnType<typeof criteriaWithRules>;
  editing: boolean;
  /** Lines rewritten in this sitting and not saved yet. */
  edits: Record<string, string>;
  /** Lines rewritten and saved earlier. */
  saved: Record<string, string>;
  citedId: string | null;
  onEdit: (key: string, value: string) => void;
  onCite: (docId: string) => void;
}) {
  if (doc.preview.kind !== 'letter') return <DocumentPreview document={doc} facility={facility} />;
  const { title, meta, sections, signature } = doc.preview;
  return (
    <Paper>
      <div className="flex items-start justify-between border-b border-[#d8d8d8] pb-3">
        <div>
          <p className="text-[14px] font-semibold text-[#111]">{facility}</p>
          <p className="text-[10px] text-[#6b6b6b]">
            1200 Demo Way, Suite 100 · {CLINIC.phone} · Fax {CLINIC.fax}
          </p>
        </div>
        <p className="text-[10px] uppercase tracking-wide text-[#6b6b6b]">Draft · Not sent</p>
      </div>
      <h3 className="pt-4 text-[16px] font-semibold text-[#111]">{title}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-[#e2e2e2] bg-[#fafafa] px-3 py-2">
        {meta.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="w-[92px] shrink-0 text-[#6b6b6b]">{label}</dt>
            <dd className="min-w-0 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-1 flex-col gap-3">
        {sections.map((section, sectionIndex) => (
          <section key={section.heading}>
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[#3a3a3a]">{section.heading}</h4>
            {section.lines.map((line, lineIndex) => {
              const key = draftLineKey(doc.id, sectionIndex, lineIndex);
              const text = edits[key] ?? line;
              const mine = key in edits || key in saved;
              const cites = citesFor(doc, section.heading, line, lineIndex, agentCase, packet, criteria);
              return (
                <div key={key} className={`mt-0.5 ${mine ? '-ml-2 border-l-2 border-primary pl-1.5' : ''}`} title={mine ? 'You rewrote this line' : undefined}>
                  {editing ? (
                    <textarea
                      value={text}
                      rows={1}
                      aria-label={`${section.heading}, line ${lineIndex + 1}`}
                      onChange={(event) => onEdit(key, event.target.value)}
                      className="block w-full resize-none rounded-[3px] border border-primary/30 bg-[#f6f7ff] px-1.5 py-0.5 text-[12px] leading-[18px] text-[#202020] outline-none [field-sizing:content] focus:border-primary"
                    />
                  ) : (
                    <span>{text}</span>
                  )}
                  {cites.map((cite) =>
                    cite.doc ? (
                      <button
                        key={cite.doc.id}
                        type="button"
                        onClick={() => onCite(cite.doc!.id)}
                        aria-pressed={citedId === cite.doc.id}
                        title={`Open ${cite.doc.title} beside the draft`}
                        className={`ml-1.5 inline-flex items-center gap-0.5 rounded-[3px] px-1 align-baseline text-[10.5px] font-medium leading-[16px] transition-colors ${
                          citedId === cite.doc.id ? 'bg-primary text-white' : 'bg-[#eef1fe] text-primary hover:bg-[#dfe3fb]'
                        }`}
                      >
                        <FileText className="h-2.5 w-2.5" strokeWidth={2} />
                        {cite.doc.title}
                      </button>
                    ) : (
                      <span
                        key="missing"
                        className="ml-1.5 inline-flex items-center gap-0.5 rounded-[3px] bg-[#fff4d6] px-1 align-baseline text-[10.5px] font-medium leading-[16px] text-[#8a5a00]"
                      >
                        <CircleAlert className="h-2.5 w-2.5" strokeWidth={2} />
                        {cite.missing}
                      </span>
                    ),
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
      {signature && <p className="mt-8 border-t border-[#e2e2e2] pt-2 text-[11px] italic text-[#4a4a4a]">{signature}</p>}
    </Paper>
  );
}

const PRIMARY =
  'inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-black/40';
const SECONDARY =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-sm font-medium text-text-primary transition-colors hover:bg-black/5';

export default function ReviewModal({ agentCase, record, onClose }: { agentCase: AgentCase; record: AuthRecord; onClose: () => void }) {
  const { state, actions, level } = useAgent();
  const criteria = useMemo(() => criteriaWithRules(agentCase, state.setup.payerRules), [agentCase, state.setup.payerRules]);
  const author = useDraftAuthor();
  const { packet } = useMemo(() => caseDocumentsFor(record, agentCase, criteria, author), [record, agentCase, criteria, author]);
  const written = packet.filter((doc) => doc.drafted);
  const chart = packet.filter((doc) => !doc.drafted);
  const lead = written.find((doc) => /letter|appeal/i.test(doc.title)) ?? written[0] ?? packet[0];

  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** A chart document opened from a claim, shown beside the draft that cites it. */
  const [citedId, setCitedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');

  const selected = packet.find((doc) => doc.id === selectedId) ?? lead;
  const cited = selected?.drafted ? chart.find((doc) => doc.id === citedId) : undefined;
  const name = draftName(agentCase);
  const portal = portalById(agentCase.portalId);
  const connected = state.setup.portals.includes(portal.id);
  const failing = connected && connectionBroken(state.setup, portal.id);
  const dirty = Object.keys(edits).length > 0;
  const saved = agentCase.draftEdits ?? {};

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = () => {
    if (dirty) actions.editDraft(agentCase.recordId, edits);
    setEdits({});
    setEditing(false);
  };
  const approve = () => {
    if (dirty) actions.editDraft(agentCase.recordId, edits);
    actions.approve(agentCase.recordId, { paced: false });
    onClose();
  };
  const choose = (docId: string) => {
    setSelectedId(docId);
    setCitedId(null);
  };

  const listRow = (doc: CaseDocument) => {
    const current = doc.id === selected?.id;
    const beside = doc.id === cited?.id;
    return (
      <li key={doc.id}>
        <button
          type="button"
          aria-current={current}
          onClick={() => choose(doc.id)}
          className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
            current ? 'bg-[#eef1fe]' : beside ? 'bg-surface-variant' : 'hover:bg-surface-variant'
          }`}
        >
          {doc.drafted ? (
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
              <Mark size={16} />
            </span>
          ) : (
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" strokeWidth={1.75} />
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium leading-5 text-text-primary">{doc.title}</span>
            <span className="block truncate text-xs leading-4 text-text-secondary">
              {doc.drafted
                ? Object.keys(saved).some((key) => key.startsWith(`${doc.id}|`))
                  ? 'Edited by you'
                  : 'You can edit this'
                : beside
                  ? 'Open beside the draft'
                  : `${doc.source} · ${doc.date}`}
            </span>
          </span>
        </button>
      </li>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-6" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Review the ${name} for ${agentCase.snapshot.patientName}`}
        onClick={(event) => event.stopPropagation()}
        className="flex h-[min(880px,100%)] w-[min(1320px,100%)] flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-outline px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-medium text-text-primary">
              Review the {name} for {agentCase.snapshot.patientName}
            </h2>
            <p className="truncate text-xs text-text-secondary">
              {agentCase.snapshot.service} · {agentCase.snapshot.payerName} · Nothing has been sent.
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
          <nav aria-label="Documents" className="flex w-[256px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-outline p-2">
            {written.length > 0 && (
              <div className="flex flex-col gap-0.5 rounded-lg bg-[#f3f8fe] p-1">
                <p className="px-1.5 pb-0.5 pt-1 text-[11px] font-medium uppercase tracking-wide text-[#1f6fb5]">Written by the {AUTH_AGENT_NAME}</p>
                <ul className="flex flex-col gap-0.5">{written.map(listRow)}</ul>
              </div>
            )}
            <div className="flex flex-col gap-0.5 px-1">
              <p className="px-1.5 pb-0.5 text-[11px] font-medium uppercase tracking-wide text-text-secondary">
                From the chart, unchanged ({chart.length})
              </p>
              <ul className="flex flex-col gap-0.5">{chart.map(listRow)}</ul>
            </div>
          </nav>

          {selected ? (
            <div className="flex min-w-0 flex-1">
              <section className="flex min-w-0 flex-1 flex-col">
                <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-outline px-4 py-1.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text-primary">{selected.title}</p>
                    <p className="truncate text-xs text-text-secondary">
                      {selected.drafted
                        ? 'Written by the agent. A blue tag opens the document behind a claim.'
                        : `${selected.source} · ${selected.date} · ${selected.pages} pg · Straight from the chart`}
                    </p>
                  </div>
                  {selected.drafted && selected.preview.kind === 'letter' && agentCase.stage === 'draft_ready' &&
                    (editing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEdits({});
                            setEditing(false);
                          }}
                          className="h-8 px-2 text-[13px] font-medium text-text-secondary hover:text-text-primary"
                        >
                          Discard
                        </button>
                        <button type="button" onClick={save} className={`${SECONDARY} h-8`}>
                          {dirty ? 'Save changes' : 'Done'}
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setEditing(true)} className={`${SECONDARY} h-8`}>
                        <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                        Edit the wording
                      </button>
                    ))}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto bg-surface-variant p-4">
                  {selected.drafted ? (
                    <DraftLetter
                      doc={selected}
                      facility={record.facility}
                      agentCase={agentCase}
                      packet={packet}
                      criteria={criteria}
                      editing={editing}
                      edits={edits}
                      saved={saved}
                      citedId={cited?.id ?? null}
                      onEdit={(key, value) => setEdits((before) => ({ ...before, [key]: value }))}
                      onCite={(docId) => setCitedId((before) => (before === docId ? null : docId))}
                    />
                  ) : (
                    <DocumentPreview document={selected} facility={record.facility} />
                  )}
                </div>
              </section>

              {cited && (
                <section aria-label={`Cited document: ${cited.title}`} className="flex min-w-0 flex-1 flex-col border-l border-outline">
                  <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-outline px-4 py-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-text-primary">{cited.title}</p>
                      <p className="truncate text-xs text-text-secondary">
                        {cited.supports.length > 0 ? `Cited for: ${cited.supports.map((row) => row.label).join('; ')}` : `${cited.source} · ${cited.date}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCitedId(null)}
                      aria-label="Close the cited document"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto bg-surface-variant p-4">
                    <DocumentPreview document={cited} facility={record.facility} />
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-text-secondary">No documents yet.</div>
          )}
        </div>

        {asking ? (
          <footer className="flex shrink-0 items-end gap-2 border-t border-outline px-5 py-3">
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-xs font-medium text-text-secondary">What should the agent change? It redrafts and brings it back to you.</span>
              <textarea
                autoFocus
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                placeholder="For example: add the 10/21 X-ray report, and say the brace was tried for six weeks."
                className="w-full resize-none rounded-lg border border-black/15 bg-white px-3 py-2 text-sm leading-5 text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
              />
            </label>
            <button type="button" onClick={() => setAsking(false)} className={SECONDARY}>
              Cancel
            </button>
            <button
              type="button"
              disabled={!note.trim()}
              onClick={() => {
                actions.sendBack(agentCase.recordId, note.trim());
                onClose();
              }}
              className={PRIMARY}
            >
              Send back to the agent
            </button>
          </footer>
        ) : (
          <footer className="flex shrink-0 items-center gap-2 border-t border-outline px-5 py-3">
            <p className="mr-auto min-w-0 text-xs leading-4 text-text-secondary">
              {agentCase.stage !== 'draft_ready'
                ? 'This draft is no longer waiting for approval.'
                : level === 1
                  ? `On Assist you file this in ${portal.name} yourself, then mark it submitted on the request.`
                  : !connected || failing
                    ? `${portal.name} ${failing ? 'sign-in is failing' : 'is not connected'}, so the agent cannot send this yet.`
                    : dirty
                      ? 'Approving saves your edits and sends this version.'
                      : `Approving lets the agent file this in ${portal.name}. Nothing is sent until then.`}
            </p>
            {agentCase.stage === 'draft_ready' && (
              <button type="button" onClick={() => setAsking(true)} className={SECONDARY}>
                Ask for changes
              </button>
            )}
            {agentCase.stage !== 'draft_ready' || level === 1 ? (
              <button type="button" onClick={onClose} className={PRIMARY}>
                Back to the request
              </button>
            ) : connected && !failing ? (
              <button type="button" onClick={approve} className={PRIMARY}>
                {agentCase.round === 'appeal' ? 'Approve and send appeal' : 'Approve and submit'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (dirty) actions.editDraft(agentCase.recordId, edits);
                  actions.openSetup(1);
                  onClose();
                }}
                className={PRIMARY}
              >
                {failing ? 'Reconnect' : 'Connect'} {portal.name}
              </button>
            )}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
