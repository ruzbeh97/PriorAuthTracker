import { useMemo, useState, type ComponentProps, type PointerEvent, type ReactNode } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, CreditCard, FileText, MonitorPlay, Plus, Search, X } from 'lucide-react';
import type { AuthRecord } from '../types';
import AuthDetailPanel from '../components/AuthDetailPanel';
import DocumentPreview from '../cart/DocumentPreview';
import PatientDetails from '../cart/PatientDetails';
import { clinicalProfile } from '../cart/clinical';
import { criteriaWithRules, useAgent } from '../agent/agentStore';
import {
  BlockedDecision,
  CaseBody,
  CriteriaList,
  CriteriaPeek,
  DraftDecision,
  SourceCard,
  StageTrack,
  SubmitProgress,
} from '../agent/AgentCasePanel';
import { phaseStart, runLength } from '../agent/portalRun';
import { useDraftAuthor, useVoice } from '../agent/voice';
import { hasBrowserOnDemand, hasExtensionsDue, hasPlainWording, hasSplitWorkspace, usePrototypeVersion } from '../prototypeVersion';
import { caseSummary, formatClock, stageChip } from '../agent/scripts';
import type { AgentCase, AgentRun, Criterion } from '../agent/types';
import { AgentChip, AgentMark } from '../agent/ui';
import { draftName, withExtensionDue } from '../agent3/model';
import { PRIMARY_BUTTON } from '../agent3/styles';
import { extensionRequestFor } from '../agent4/attention';
import AgentBrowser, { type ReplayRequest } from './AgentBrowser';
import AgentChat from './AgentChat';
import { nextReplayNonce } from './browserScript';
import { caseDocumentsFor, type CaseDocument } from './caseDocuments';

type Tab = 'agent' | 'files' | 'authorization' | 'patient';
type CenterView = 'documents' | 'browser';

const TAB_LABELS: Record<Tab, string> = { agent: 'Agent', files: 'Files', authorization: 'Authorization', patient: 'Patient' };

function SectionTitle({ children, count }: { children: string; count?: number }) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-text-secondary">
      {children}
      {count !== undefined && <span className="font-normal normal-case tracking-normal">({count})</span>}
    </p>
  );
}

function DocIcon({ doc }: { doc: CaseDocument }) {
  if (doc.drafted) return <AgentMark size={16} />;
  if (doc.preview.kind === 'card') return <CreditCard className="h-4 w-4 text-text-secondary" strokeWidth={1.75} />;
  return <FileText className="h-4 w-4 text-text-secondary" strokeWidth={1.75} />;
}

function DocRow({ doc, selected, onSelect }: { doc: CaseDocument; selected: boolean; onSelect: () => void }) {
  const say = useVoice();
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
        selected ? 'border-primary bg-[#f6f7ff]' : 'border-transparent hover:bg-surface-variant'
      }`}
    >
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
        <DocIcon doc={doc} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-text-primary">{doc.title}</span>
          {doc.added && (
            <span className="shrink-0 rounded bg-[#e3f4e4] px-1 text-[10px] font-medium leading-4 text-[#256b2a]">Added</span>
          )}
        </span>
        <span className="block truncate text-xs text-text-secondary">
          <span className="tabular-nums">{doc.date}</span>
          {' · '}
          {doc.drafted
            ? say('Drafted by the Drafting Agent')
            : doc.supports.length > 0
              ? `Evidence for ${doc.supports.length} criteri${doc.supports.length === 1 ? 'on' : 'a'}`
              : `${doc.source} · ${doc.pages} pg`}
        </span>
      </span>
    </button>
  );
}

/** Why chart documents can't be added right now. The agent only takes additions while a draft waits for review. */
function packetLockedReason(stage: AgentCase['stage']): string | null {
  switch (stage) {
    case 'assembling':
      return 'The agent is updating the packet. You can add more once the draft is ready.';
    case 'needs_info':
      return 'You can add documents once the agent has drafted the request.';
    case 'denied':
      return 'Draft an appeal to add documents to a new packet.';
    case 'monitoring':
    case 'extension_due':
      return null;
    default:
      return 'The packet was already submitted, so documents can no longer be added.';
  }
}

const SIDE_MIN = 320;
const SIDE_MAX = 760;

/** The edge between the side column and the documents, dragged to give either more room. */
function ResizeHandle({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  const start = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const fromX = event.clientX;
    const fromWidth = width;
    const move = (next: globalThis.PointerEvent) => {
      onResize(Math.min(SIDE_MAX, Math.max(SIDE_MIN, fromWidth + next.clientX - fromX)));
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
      document.body.style.removeProperty('cursor');
      document.body.style.removeProperty('user-select');
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the side panel"
      aria-valuenow={width}
      aria-valuemin={SIDE_MIN}
      aria-valuemax={SIDE_MAX}
      tabIndex={0}
      onPointerDown={start}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') onResize(Math.max(SIDE_MIN, width - 24));
        if (event.key === 'ArrowRight') onResize(Math.min(SIDE_MAX, width + 24));
      }}
      title="Drag to resize"
      className="group absolute inset-y-0 -right-1.5 z-10 flex w-3 cursor-col-resize justify-center outline-none"
    >
      <span className="h-full w-0.5 bg-transparent transition-colors group-hover:bg-primary/40 group-focus-visible:bg-primary group-active:bg-primary" />
    </div>
  );
}

/** Height of three chart rows, so the list opens showing the three most recent and scrolls for the rest. */
const CHART_LIST_HEIGHT = 'max-h-[164px]';

function ChartDocuments({
  docs,
  hasCase,
  selectedId,
  addable,
  lockedReason,
  onSelect,
  onAdd,
}: {
  docs: CaseDocument[];
  hasCase: boolean;
  selectedId: string | null;
  addable: boolean;
  lockedReason: string | null;
  onSelect: (id: string) => void;
  onAdd: (doc: CaseDocument) => void;
}) {
  const [query, setQuery] = useState('');
  const terms = query.trim().toLowerCase();
  const shown = terms
    ? docs.filter((doc) => `${doc.title} ${doc.source} ${doc.date}`.toLowerCase().includes(terms))
    : docs;

  return (
    <div className="flex flex-col gap-2">
      <SectionTitle count={docs.length}>{hasCase ? 'Also in the chart' : 'Chart documents'}</SectionTitle>
      {docs.length > 3 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${docs.length} documents`}
            aria-label="Search chart documents"
            className="h-8 w-full rounded-lg border border-outline pl-8 pr-8 text-[13px] text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-text-secondary hover:bg-surface-variant"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
      {hasCase && lockedReason && <p className="text-xs text-text-secondary">{lockedReason}</p>}
      <div className={`${CHART_LIST_HEIGHT} overflow-y-auto rounded-lg border border-outline p-1`}>
        {shown.length === 0 ? (
          <p className="px-2.5 py-3 text-[13px] text-text-secondary">No documents match “{query.trim()}”.</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {shown.map((doc) => (
              <li key={doc.id} className="group flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <DocRow doc={doc} selected={doc.id === selectedId} onSelect={() => onSelect(doc.id)} />
                </div>
                {hasCase && addable && (
                  <button
                    type="button"
                    onClick={() => onAdd(doc)}
                    aria-label={`Add ${doc.title} to the packet`}
                    title="Add to packet"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-outline bg-white text-text-secondary transition-colors hover:border-primary hover:text-primary"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {terms && shown.length > 0 && (
        <p className="text-xs text-text-secondary">
          {shown.length} of {docs.length} documents
        </p>
      )}
    </div>
  );
}

export function DecisionCard({
  agentCase,
  record,
  onWatchLive,
  onReplay,
  onOpenFiles,
  onEvidence,
  bare = false,
  onReview,
}: {
  agentCase: AgentCase;
  record: AuthRecord;
  onWatchLive: () => void;
  onReplay: (run: AgentRun, at: number) => void;
  onOpenFiles: () => void;
  onEvidence: (criterion: Criterion) => void;
  /** Leaves out the chip and step track, for a place that already shows them above the card. */
  bare?: boolean;
  /** Opens the draft's documents for reading, where the page has no viewer of its own. */
  onReview?: () => void;
}) {
  const { state, actions } = useAgent();
  const { version } = usePrototypeVersion();
  const say = useVoice();
  const plain = hasPlainWording(version);
  const chip = stageChip(agentCase);
  const criteria = criteriaWithRules(agentCase, state.setup.payerRules);
  const source = agentCase.sourceId ? state.messages.find((message) => message.id === agentCase.sourceId) : undefined;
  const stopped = agentCase.recordings?.findLast((run) => run.result === 'stopped');

  let body: React.ReactNode;
  if (agentCase.stage === 'draft_ready') {
    body = <DraftDecision agentCase={agentCase} chat />;
  } else if (agentCase.stage === 'submitting') {
    body = (
      <div className="flex flex-col gap-2">
        <SubmitProgress agentCase={agentCase} />
        <button
          type="button"
          onClick={onWatchLive}
          className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-primary hover:underline"
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b3261e]" />
          Watch it live in the agent's browser
        </button>
      </div>
    );
  } else if (agentCase.stage === 'blocked') {
    body = (
      <BlockedDecision
        agentCase={agentCase}
        onWatch={stopped?.issue ? () => onReplay(stopped, phaseStart(stopped, stopped.issue!.step)) : undefined}
      />
    );
  } else if (agentCase.stage === 'needs_info') {
    body = (
      <div className="flex flex-col gap-2">
        {source && <SourceCard message={source} />}
        {agentCase.task && (
          <div className="flex flex-col gap-1 rounded-lg bg-[#fff1d6] px-3 py-2.5">
            <p className="text-xs font-medium text-[#8a5a00]">Waiting on {agentCase.task.assignedTo}</p>
            <p className="text-[13px] leading-5 text-[#3d2900]">Task sent: {agentCase.task.name}</p>
          </div>
        )}
        <button
          type="button"
          onClick={() => actions.completeTask(agentCase.recordId)}
          className="self-start text-xs font-medium text-primary hover:underline"
        >
          Prototype: mark the task done
        </button>
      </div>
    );
  } else if (agentCase.stage === 'extension_due') {
    const request = extensionRequestFor(record);
    body = (
      <div className="flex flex-col gap-2">
        <p className="text-[13px] leading-5 text-text-primary">
          {say('The drafting agent')} can ask {agentCase.snapshot.payerName} for {request.visits} more visits through {request.endDate},
          built from the plan of care and the latest progress note. It drafts nothing until you ask, and nothing is sent
          until you approve the draft.
        </p>
        <button
          type="button"
          onClick={() => actions.extend(agentCase.recordId, request, { said: 'You asked for an extension request' })}
          className={`self-start ${PRIMARY_BUTTON}`}
        >
          Draft the extension
        </button>
      </div>
    );
  } else if (agentCase.stage === 'monitoring' && hasExtensionsDue(version)) {
    body = (
      <p className="text-[13px] leading-5 text-text-primary">
        No action required from you. The agent flags it when an extension is due.
      </p>
    );
  } else {
    body = <CaseBody agentCase={agentCase} record={record} />;
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl rounded-tl-md border border-primary/20 bg-[#f6f7ff] p-3">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-text-secondary">Where it stands</span>
        {!bare && (
          <span className="ml-auto">
            <AgentChip label={chip.label} tone={chip.tone} />
          </span>
        )}
      </div>
      {!bare && agentCase.stage !== 'monitoring' && agentCase.stage !== 'extension_due' && <StageTrack stage={agentCase.stage} />}
      <p className="text-[13px] font-medium leading-5 text-text-primary">{caseSummary(agentCase, criteria, { plain })}</p>
      {agentCase.stage === 'draft_ready' && onReview && (
        <button
          type="button"
          onClick={onReview}
          className="inline-flex h-8 items-center gap-1.5 self-start rounded-full border border-outline bg-white px-3.5 text-[13px] font-medium text-text-primary transition-colors hover:bg-surface-variant"
        >
          <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
          Review the {draftName(agentCase)}
        </button>
      )}
      {body}
      <CriteriaPeek agentCase={agentCase} onEvidence={onEvidence} onOpenFiles={onOpenFiles} />
    </section>
  );
}

/** What a decision card needs from the page around it. */
export interface DecisionHandlers {
  onWatchLive: () => void;
  onReplay: (run: AgentRun, at: number) => void;
  onOpenFiles: () => void;
  /** Shows the chart document behind one of the payer's criteria. */
  onEvidence: (criterion: Criterion) => void;
}

interface AgentCasePageProps {
  record: AuthRecord;
  allRecords: AuthRecord[];
  onDetailChange: ComponentProps<typeof AuthDetailPanel>['onDetailChange'];
  onReassignVisit: ComponentProps<typeof AuthDetailPanel>['onReassignVisit'];
  onAddNote: (recordId: string, text: string) => void;
  onDeleteNote: (recordId: string, noteId: string) => void;
  onBack: () => void;
  /** Label for the back button, when the page was not opened from the list of authorizations. */
  backLabel?: string;
  /** Replaces the "Where it stands" card at the top of the Agent tab. */
  renderDecision?: (agentCase: AgentCase, record: AuthRecord, handlers: DecisionHandlers) => ReactNode;
  /** Replaces the stage chip in the header. Returning nothing keeps the stage chip. */
  renderStatus?: (agentCase: AgentCase, record: AuthRecord) => ReactNode;
  /**
   * The Design System 3.0 versions: the page takes their type and tokens, gives the agent's column
   * more room, and opens an appeal letter in the viewer when it is the thing being approved.
   */
  redesign?: boolean;
}

export default function AgentCasePage({
  record,
  allRecords,
  onDetailChange,
  onReassignVisit,
  onAddNote,
  onDeleteNote,
  onBack,
  backLabel = 'Back to authorizations',
  renderDecision,
  renderStatus,
  redesign = false,
}: AgentCasePageProps) {
  const { on, state, actions } = useAgent();
  const { version: protoVersion } = usePrototypeVersion();
  const extensionsDue = hasExtensionsDue(protoVersion);
  const split = hasSplitWorkspace(protoVersion);
  const stored = on ? state.cases[record.id] : undefined;
  const agentCase = useMemo(
    () => (stored && extensionsDue ? withExtensionDue(stored, record) : stored),
    [stored, extensionsDue, record],
  );
  const criteria = useMemo(
    () => (agentCase ? criteriaWithRules(agentCase, state.setup.payerRules) : []),
    [agentCase, state.setup.payerRules],
  );
  const author = useDraftAuthor();
  const { packet, others } = useMemo(() => caseDocumentsFor(record, agentCase, criteria, author), [record, agentCase, criteria, author]);
  const ordered = useMemo(() => [...packet, ...others], [packet, others]);

  const [tab, setTab] = useState<Tab>('agent');
  const [sideWidth, setSideWidth] = useState<number | null>(null);
  // The redesign gives the agent's column room for a request's options without scrolling to reach them.
  const width = sideWidth ?? (tab === 'authorization' ? 440 : redesign ? 520 : 400);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // An appeal waiting for approval is read in the letter the agent wrote, so that is what the viewer opens on.
  const reviewingAppeal = redesign && agentCase?.stage === 'draft_ready' && agentCase.round === 'appeal';
  const appealLetter = reviewingAppeal ? packet.find((doc) => doc.drafted && /appeal letter/i.test(doc.title)) : undefined;
  const selected = ordered.find((doc) => doc.id === selectedId) ?? appealLetter ?? ordered[0];
  const selectedIndex = selected ? ordered.indexOf(selected) : -1;
  const inPacket = selected ? packet.includes(selected) : false;
  const canAsk = agentCase?.stage === 'draft_ready';
  const addLockedReason = !agentCase || canAsk ? null : packetLockedReason(agentCase.stage);
  const service = agentCase?.snapshot.service ?? clinicalProfile(record).service;

  const [view, setView] = useState<CenterView>(agentCase?.stage === 'submitting' || agentCase?.stage === 'blocked' ? 'browser' : 'documents');
  const [replay, setReplay] = useState<ReplayRequest | null>(null);
  const recordings = agentCase?.recordings ?? [];
  const live = agentCase?.stage === 'submitting';
  // Agent 6.1 keeps the browser pane closed until the agent is in a portal, or has stopped in one. Before
  // that it would only show a sign-in page. Null follows the agent; a choice by the authorizer is kept.
  const onDemand = hasBrowserOnDemand(protoVersion);
  const [browserOpen, setBrowserOpen] = useState<boolean | null>(null);
  const showBrowser = !onDemand || (browserOpen ?? (live || agentCase?.stage === 'blocked'));

  // A new portal session opens the browser, so the authorizer sees the agent start working.
  const runId = agentCase?.run?.id ?? null;
  const [seenRunId, setSeenRunId] = useState(runId);
  if (runId !== seenRunId) {
    setSeenRunId(runId);
    if (runId) {
      setView('browser');
      setBrowserOpen(true);
      setReplay(null);
    }
  }

  // When an appeal comes back drafted, the viewer turns to its letter, whatever was open before.
  const [seenAppeal, setSeenAppeal] = useState(reviewingAppeal);
  if (reviewingAppeal !== seenAppeal) {
    setSeenAppeal(reviewingAppeal);
    if (reviewingAppeal) {
      setSelectedId(null);
      setView('documents');
    }
  }

  const selectDoc = (id: string) => {
    setSelectedId(id);
    setView('documents');
  };

  const watchLive = () => {
    setView('browser');
    setBrowserOpen(true);
  };

  const replayRun = (run: AgentRun, at: number) => {
    setReplay({ runId: run.id, at, nonce: nextReplayNonce() });
    setView('browser');
    setBrowserOpen(true);
  };

  const showEvidence = (criterion: Criterion) => {
    const source = (criterion.evidence ?? '').split(' · ')[0].trim().toLowerCase();
    const doc =
      packet.find((item) => item.supports.some((row) => row.id === criterion.id)) ??
      ordered.find((item) => !!source && item.title.toLowerCase().includes(source));
    if (!doc) return;
    selectDoc(doc.id);
  };

  const askToAdd = (doc: CaseDocument) => {
    if (!agentCase) return;
    actions.sendChat(agentCase.recordId, `Add the ${doc.title} to the packet`, []);
  };

  const docsPane = selected ? (
        <>
          <div className="flex shrink-0 items-center gap-2 border-b border-outline px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-text-primary">{selected.title}</p>
              <p className="truncate text-xs text-text-secondary">
                {selected.source} · {selected.date} · {selected.pages} pg
              </p>
            </div>
            {agentCase && (
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                  inPacket ? 'bg-[#e7eafd] text-primary' : 'bg-surface-variant text-text-secondary'
                }`}
              >
                {inPacket ? 'In packet' : 'Not in packet'}
              </span>
            )}
            <button
              type="button"
              aria-label="Previous document"
              disabled={selectedIndex <= 0}
              onClick={() => selectDoc(ordered[selectedIndex - 1].id)}
              className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs tabular-nums text-text-secondary">
              {selectedIndex + 1} of {ordered.length}
            </span>
            <button
              type="button"
              aria-label="Next document"
              disabled={selectedIndex >= ordered.length - 1}
              onClick={() => selectDoc(ordered[selectedIndex + 1].id)}
              className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {agentCase && (
            <div className="flex shrink-0 items-start gap-2 border-b border-[#dfe3fb] bg-[#f6f7ff] px-4 py-2 text-[13px] leading-5 text-text-primary">
              <span className="mt-0.5">
                <AgentMark size={16} />
              </span>
              <div className="min-w-0 flex-1">
                {selected.drafted ? (
                  <p>The agent wrote this from the chart. Check it before you approve.</p>
                ) : selected.supports.length > 0 ? (
                  <>
                    <p>Included as evidence for:</p>
                    <ul className="list-disc pl-4 text-text-secondary">
                      {selected.supports.map((row) => (
                        <li key={row.id}>{row.label}</li>
                      ))}
                    </ul>
                  </>
                ) : inPacket ? (
                  <p>Included as a supporting record for {record.payer.name}.</p>
                ) : (
                  <p className="text-text-secondary">
                    Left out. {record.payer.name}'s criteria are covered without it.
                  </p>
                )}
              </div>
              {!inPacket && canAsk && (
                <button
                  type="button"
                  onClick={() => askToAdd(selected)}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-outline bg-white px-3 text-xs font-medium text-text-primary hover:bg-surface-variant"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add to packet
                </button>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto bg-surface-variant p-5">
            <DocumentPreview document={selected} facility={record.facility} />
          </div>
        </>
  ) : (
    <div className="flex flex-1 items-center justify-center text-sm text-text-secondary">No documents yet.</div>
  );

  return (
    <div className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-white ${redesign ? 'afd' : ''}`}>
      <header className="flex shrink-0 items-center gap-3 border-b border-outline px-4 py-2.5">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          title={backLabel}
          className="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-hover hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          {redesign ? (
            <>
              <h1 className="ds-h4 truncate text-fg-primary">{record.patient.name}</h1>
              {/* The State is shown once, as the request's status at the end of this bar. */}
              <p className="ds-support truncate text-fg-tertiary">
                {service}, {record.payer.name === 'UHC' ? 'UnitedHealthcare' : record.payer.name}
              </p>
            </>
          ) : (
            <>
              <p className="truncate text-base font-medium text-text-primary">{record.patient.name}</p>
              <p className="truncate text-xs text-text-secondary">
                {record.payer.name} · {service} · {record.state}
              </p>
            </>
          )}
        </div>
        {agentCase && (renderStatus?.(agentCase, record) ?? <AgentChip {...stageChip(agentCase)} />)}
      </header>

      <div className="flex min-h-0 flex-1">
        <aside style={{ width }} className="relative flex shrink-0 flex-col border-r border-outline">
          <ResizeHandle width={width} onResize={setSideWidth} />
          <div role="tablist" className="flex shrink-0 gap-4 border-b border-outline px-4">
            {(Object.keys(TAB_LABELS) as Tab[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`-mb-px border-b-2 py-2.5 text-sm font-medium transition-colors ${
                  tab === key ? 'border-primary text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                {TAB_LABELS[key]}
              </button>
            ))}
          </div>

          {tab === 'authorization' ? (
            <AuthDetailPanel
              embedded
              record={record}
              allRecords={allRecords}
              onReassignVisit={onReassignVisit}
              onDetailChange={onDetailChange}
              onAddNote={onAddNote}
              onDeleteNote={onDeleteNote}
            />
          ) : tab === 'patient' ? (
            <PatientDetails record={record} />
          ) : tab === 'agent' && agentCase ? (
            <AgentChat
              agentCase={agentCase}
              startAtDecision={redesign}
              decision={
                renderDecision ? (
                  renderDecision(agentCase, record, {
                    onWatchLive: watchLive,
                    onReplay: replayRun,
                    onOpenFiles: () => setTab('files'),
                    onEvidence: showEvidence,
                  })
                ) : (
                  <DecisionCard
                    agentCase={agentCase}
                    record={record}
                    onWatchLive={watchLive}
                    onReplay={replayRun}
                    onOpenFiles={() => setTab('files')}
                    onEvidence={showEvidence}
                  />
                )
              }
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
              {!agentCase && tab === 'agent' && (
                <section className="flex flex-col gap-2 rounded-xl border border-outline bg-surface-variant p-3">
                  <div className="flex items-center gap-2">
                    <AgentMark />
                    <span className="text-sm font-medium text-text-primary">Authorization agent</span>
                  </div>
                  {on ? (
                    <p className="text-[13px] leading-5 text-text-secondary">
                      The agent is not working on this authorization. It leaves expired and archived authorizations alone.
                    </p>
                  ) : (
                    <>
                      <p className="text-[13px] leading-5 text-text-secondary">
                        Set up the agent to have it build and submit packets for you.
                      </p>
                      <button
                        type="button"
                        onClick={() => actions.openSetup(0)}
                        className="self-start text-xs font-medium text-primary hover:underline"
                      >
                        Set up the agent
                      </button>
                    </>
                  )}
                </section>
              )}

              {tab === 'files' && (
              <>
              {agentCase && criteria.length > 0 && (
                <div className="flex flex-col gap-2">
                  <SectionTitle>{`${agentCase.snapshot.payerName} criteria, matched to the chart`}</SectionTitle>
                  <CriteriaList agentCase={agentCase} onEvidence={showEvidence} />
                </div>
              )}

              {agentCase && (
                <div className="flex flex-col gap-1">
                  <SectionTitle count={packet.length}>
                    {agentCase.round === 'appeal'
                      ? 'Appeal packet the agent built'
                      : agentCase.round === 'extension'
                        ? 'Extension packet the agent built'
                        : 'Packet the agent built'}
                  </SectionTitle>
                  {packet.map((doc) => (
                    <DocRow
                      key={doc.id}
                      doc={doc}
                      selected={view === 'documents' && doc.id === selected?.id}
                      onSelect={() => selectDoc(doc.id)}
                    />
                  ))}
                </div>
              )}

              {recordings.length > 0 && (
                <div className="flex flex-col gap-1">
                  <SectionTitle count={recordings.length}>Browser recordings</SectionTitle>
                  {recordings.map((run) => (
                    <button
                      key={run.id}
                      type="button"
                      onClick={() => replayRun(run, 0)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-surface-variant"
                    >
                      <MonitorPlay
                        className={`h-4 w-4 shrink-0 ${run.result === 'stopped' ? 'text-[#b3261e]' : 'text-text-secondary'}`}
                        strokeWidth={1.75}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-text-primary">
                          Attempt {run.attempt}: {run.result === 'stopped' ? 'stopped at member search' : 'submitted'}
                        </span>
                        <span className="block truncate text-xs text-text-secondary">
                          {formatClock(run.startedAt)} · {Math.round(runLength(run) / 1000)} sec
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-medium text-primary">Watch</span>
                    </button>
                  ))}
                </div>
              )}

              <ChartDocuments
                docs={others}
                hasCase={!!agentCase}
                selectedId={view === 'documents' ? selected?.id ?? null : null}
                addable={canAsk}
                lockedReason={addLockedReason}
                onSelect={selectDoc}
                onAdd={askToAdd}
              />
              </>
              )}
            </div>
          )}
        </aside>

        <section className="@container/ws flex min-w-0 flex-1 flex-col">
          {agentCase && split ? (
            <div className="flex min-h-0 flex-1 flex-col @[720px]/ws:flex-row">
              <div
                className={`flex min-h-0 min-w-0 flex-1 flex-col ${showBrowser ? 'border-b border-outline @[720px]/ws:border-b-0 @[720px]/ws:border-r' : ''}`}
              >
                <div className="flex h-9 shrink-0 items-center gap-2 border-b border-outline px-4 text-sm font-medium text-text-primary">
                  <span className="flex-1">Documents</span>
                  {!showBrowser &&
                    (recordings.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setBrowserOpen(true)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-black/15 bg-white px-3 text-[13px] font-medium text-text-primary transition-colors hover:bg-black/5"
                      >
                        <MonitorPlay className="h-3.5 w-3.5" strokeWidth={2} />
                        Agent's browser · {recordings.length} {recordings.length === 1 ? 'recording' : 'recordings'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-normal text-text-secondary">
                        <MonitorPlay className="h-3.5 w-3.5" strokeWidth={1.75} />
                        The agent's browser opens here when it is in the portal
                      </span>
                    ))}
                </div>
                {docsPane}
              </div>
              {showBrowser && (
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-outline px-4 text-sm font-medium text-text-primary">
                    Agent's browser
                    {live && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b3261e]" />}
                    {!live && recordings.length > 0 && <span className="text-xs font-normal text-text-secondary">({recordings.length})</span>}
                    {onDemand && !live && (
                      <button
                        type="button"
                        onClick={() => setBrowserOpen(false)}
                        className="ml-auto inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-black/5 hover:text-text-primary"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                        Hide
                      </button>
                    )}
                  </div>
                  <AgentBrowser key={recordings.length} agentCase={agentCase} record={record} replay={replay} home />
                </div>
              )}
            </div>
          ) : (
            <>
          {agentCase && (
            <div role="tablist" className="flex shrink-0 gap-4 border-b border-outline px-4">
              {(['documents', 'browser'] as CenterView[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={view === key}
                  onClick={() => setView(key)}
                  className={`-mb-px inline-flex items-center gap-1.5 border-b-2 py-2.5 text-sm font-medium transition-colors ${
                    view === key ? 'border-primary text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {key === 'documents' ? 'Documents' : "Agent's browser"}
                  {key === 'browser' && live && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b3261e]" />}
                  {key === 'browser' && !live && recordings.length > 0 && (
                    <span className="text-xs font-normal text-text-secondary">({recordings.length})</span>
                  )}
                </button>
              ))}
            </div>
          )}
          {agentCase && view === 'browser' ? (
            <AgentBrowser key={recordings.length} agentCase={agentCase} record={record} replay={replay} />
          ) : (
            docsPane
          )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
