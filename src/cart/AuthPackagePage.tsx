import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  GripVertical,
  Image,
  Package,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { AuthRecord } from '../types';
import { referenceFor } from '../agent/scripts';
import { formatAuthDateFromDate } from '../utils';
import { clinicalProfile } from './clinical';
import {
  documentsFor,
  uploadedDocument,
  type DocumentGroup,
  type PacketDocument,
  type UploadedFile,
} from './documents';
import DocumentPreview from './DocumentPreview';
import PatientDetails from './PatientDetails';
import AuthDetailPanel from '../components/AuthDetailPanel';
import PayerPortal, { PACKET_BUNDLE_MIME, PACKET_DOC_MIME } from './PayerPortal';
import { payerCasesFor } from './payerCases';
import { PAYER_LETTER_MIME, payerLetterFor } from './payerLetter';
import {
  uploadProgress,
  type PackageState,
  type PackageUpdate,
  type PortalAttachment,
  type PortalState,
  type PortalSubmission,
} from './packageState';

const GROUP_ORDER: DocumentGroup[] = ['Visit notes', 'Orders', 'Attachments'];
const MIN_PORTAL = 380;
const MIN_WORKSPACE = 540;

function useUploadClock(attachments: PortalAttachment[]): number {
  const [now, setNow] = useState(0);
  const pending = attachments.some((item) => uploadProgress(item, now) < 1);
  useEffect(() => {
    if (!pending) return;
    const handle = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(handle);
  }, [pending]);
  return now;
}

function DocIcon({ doc, className }: { doc: PacketDocument; className: string }) {
  if (doc.preview.kind === 'card') return <CreditCard className={className} />;
  if (doc.preview.kind === 'file' && doc.preview.mime.startsWith('image/')) return <Image className={className} />;
  return <FileText className={className} />;
}

interface AuthPackagePageProps {
  record: AuthRecord;
  allRecords: AuthRecord[];
  pkg: PackageState;
  onChange: (recordId: string, update: PackageUpdate) => void;
  onDetailChange: ComponentProps<typeof AuthDetailPanel>['onDetailChange'];
  onReassignVisit: ComponentProps<typeof AuthDetailPanel>['onReassignVisit'];
  onAddNote: (recordId: string, text: string) => void;
  onDeleteNote: (recordId: string, noteId: string) => void;
  onBack: () => void;
  onSubmitted: (recordId: string, submission: PortalSubmission) => void;
}

export default function AuthPackagePage({
  record,
  allRecords,
  pkg,
  onChange,
  onDetailChange,
  onReassignVisit,
  onAddNote,
  onDeleteNote,
  onBack,
  onSubmitted,
}: AuthPackagePageProps) {
  const profile = useMemo(() => clinicalProfile(record), [record]);
  const chartDocs = useMemo(() => documentsFor(record, profile), [record, profile]);
  const documents = useMemo(() => [...chartDocs, ...pkg.uploads.map(uploadedDocument)], [chartDocs, pkg.uploads]);
  const update = useCallback((change: PackageUpdate) => onChange(record.id, change), [onChange, record.id]);
  const updatePortal = useCallback(
    (change: (portal: PortalState) => PortalState) => onChange(record.id, (current) => ({ ...current, portal: change(current.portal) })),
    [onChange, record.id],
  );

  const [selectedId, setSelectedId] = useState(chartDocs[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [sideTab, setSideTab] = useState<'documents' | 'authorization' | 'patient'>('documents');
  const [portalWidth, setPortalWidth] = useState(600);
  const [libraryDrop, setLibraryDrop] = useState(false);
  const [trayDrop, setTrayDrop] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const now = useUploadClock(pkg.portal.attachments);

  const cartDocs = pkg.cart.map((id) => documents.find((doc) => doc.id === id)).filter((doc): doc is PacketDocument => Boolean(doc));
  const inCart = new Set(pkg.cart);
  const totalPages = cartDocs.reduce((sum, doc) => sum + doc.pages, 0);
  const attachmentFor = (docId: string) => pkg.portal.attachments.find((item) => item.docId === docId);
  const progressFor = (docId: string) => {
    const attachment = attachmentFor(docId);
    return attachment ? uploadProgress(attachment, now) : 0;
  };
  const uploadedCount = cartDocs.filter((doc) => progressFor(doc.id) >= 1).length;
  const uploading = cartDocs.some((doc) => attachmentFor(doc.id) && progressFor(doc.id) < 1);
  const packetProgress = cartDocs.length ? cartDocs.reduce((sum, doc) => sum + progressFor(doc.id), 0) / cartDocs.length : 0;

  const needle = query.trim().toLowerCase();
  const visibleDocs = needle
    ? documents.filter((doc) => `${doc.title} ${doc.source} ${doc.group}`.toLowerCase().includes(needle))
    : documents;
  const ordered = GROUP_ORDER.flatMap((group) => visibleDocs.filter((doc) => doc.group === group));
  const selected = documents.find((doc) => doc.id === selectedId) ?? documents[0];
  const selectedIndex = ordered.findIndex((doc) => doc.id === selected?.id);

  const addToCart = (ids: string[]) =>
    update((current) => ({ ...current, cart: [...current.cart, ...ids.filter((id, at) => !current.cart.includes(id) && ids.indexOf(id) === at)] }));
  const removeFromCart = (id: string) => update((current) => ({ ...current, cart: current.cart.filter((entry) => entry !== id) }));
  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const stamp = Date.now();
    const addedAt = formatAuthDateFromDate(new Date());
    const added: UploadedFile[] = Array.from(files).map((file, index) => ({
      id: `upload-${stamp}-${index}`,
      name: file.name.replace(/\.[^.]+$/, ''),
      mime: file.type || 'application/octet-stream',
      url: URL.createObjectURL(file),
      size: file.size,
      addedAt,
    }));
    update((current) => ({ ...current, uploads: [...current.uploads, ...added] }));
    setSelectedId(added[0].id);
    setQuery('');
  };

  /** Saves a payer decision letter dragged out of the portal into the library, once per letter. */
  const addLetter = (caseId: string, toPacket: boolean) => {
    const item = payerCasesFor(record, allRecords, pkg.portal.submitted).find((entry) => entry.id === caseId);
    if (!item) return;
    const id = `letter-${caseId}`;
    if (!pkg.uploads.some((file) => file.id === id)) {
      const letter = payerLetterFor(item, record);
      const file: UploadedFile = {
        id,
        name: `${letter.title} ${item.reference}`,
        mime: 'application/pdf',
        url: URL.createObjectURL(letter.blob),
        size: letter.blob.size,
        addedAt: formatAuthDateFromDate(new Date()),
        source: `Downloaded from the ${record.payer.name} portal`,
      };
      update((current) => ({ ...current, uploads: [...current.uploads, file] }));
    }
    if (toPacket) addToCart([id]);
    setSelectedId(id);
    setQuery('');
    setSideTab('documents');
  };

  const startDrag = (event: React.DragEvent, docId: string) => {
    event.dataTransfer.setData(PACKET_DOC_MIME, docId);
    event.dataTransfer.setData('text/plain', docId);
    event.dataTransfer.effectAllowed = 'copyMove';
  };

  const startResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = portalWidth;
    const total = containerRef.current?.getBoundingClientRect().width ?? window.innerWidth;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      const next = startWidth - (moveEvent.clientX - startX);
      setPortalWidth(Math.round(Math.min(Math.max(next, MIN_PORTAL), Math.max(MIN_PORTAL, total - MIN_WORKSPACE))));
    };
    const stop = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', stop);
      target.removeEventListener('pointercancel', stop);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', stop);
    target.addEventListener('pointercancel', stop);
  };

  const handleSubmit = () => {
    const submission: PortalSubmission = {
      reference: referenceFor(record.id, record.payer.name, 'packet'),
      at: new Date().toISOString(),
      documents: pkg.portal.attachments.length,
    };
    updatePortal((current) => ({ ...current, submitted: submission }));
    onSubmitted(record.id, submission);
  };

  return (
    <div ref={containerRef} className="flex min-h-0 min-w-0 flex-1 gap-0">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-white">
        <header className="flex shrink-0 items-center gap-3 border-b border-outline px-4 py-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to authorizations"
            className="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-hover hover:text-text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-medium text-text-primary">
              Authorization packet for {record.patient.name}
            </p>
            <p className="truncate text-xs text-text-secondary">
              {record.payer.name} · {profile.service} · {record.state}
            </p>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className={`flex ${sideTab === 'authorization' ? 'w-[440px]' : 'w-[290px]'} shrink-0 flex-col border-r border-outline`}>
            <div role="tablist" className="flex shrink-0 gap-4 border-b border-outline px-3">
              {(['documents', 'authorization', 'patient'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={sideTab === tab}
                  onClick={() => setSideTab(tab)}
                  className={`-mb-px border-b-2 py-2.5 text-sm font-medium transition-colors ${
                    sideTab === tab ? 'border-primary text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab === 'documents' ? 'Documents' : tab === 'authorization' ? 'Authorization' : 'Patient'}
                </button>
              ))}
            </div>
            {sideTab === 'patient' ? (
              <PatientDetails record={record} />
            ) : sideTab === 'authorization' ? (
              <AuthDetailPanel
                embedded
                record={record}
                allRecords={allRecords}
                onReassignVisit={onReassignVisit}
                onDetailChange={onDetailChange}
                onAddNote={onAddNote}
                onDeleteNote={onDeleteNote}
              />
            ) : (
            <>
            <div className="flex shrink-0 items-center gap-2 px-3 pt-3 pb-2">
              <div className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-outline px-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search documents"
                  className="min-w-0 flex-1 bg-transparent text-xs text-text-primary outline-none placeholder:text-text-disabled"
                />
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-outline px-2 text-xs font-medium text-text-primary hover:bg-surface-hover"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => {
                  handleFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </div>

            <div
              onDragOver={(event) => {
                const types = event.dataTransfer.types;
                if (!types.includes('Files') && !types.includes(PAYER_LETTER_MIME)) return;
                event.preventDefault();
                setLibraryDrop(true);
              }}
              onDragLeave={() => setLibraryDrop(false)}
              onDrop={(event) => {
                const letterId = event.dataTransfer.getData(PAYER_LETTER_MIME);
                if (!letterId && !event.dataTransfer.types.includes('Files')) return;
                event.preventDefault();
                setLibraryDrop(false);
                if (letterId) addLetter(letterId, false);
                else handleFiles(event.dataTransfer.files);
              }}
              className={`min-h-0 flex-1 overflow-y-auto pb-3 ${libraryDrop ? 'bg-surface-tonal ring-2 ring-inset ring-primary/40' : ''}`}
            >
              {GROUP_ORDER.map((group) => {
                const docs = visibleDocs.filter((doc) => doc.group === group);
                const addedCount = docs.filter((doc) => inCart.has(doc.id)).length;
                return (
                  <div key={group} className="border-b border-outline px-2 pt-2.5 pb-2 last:border-b-0">
                    <div className="flex items-center gap-1.5 px-1.5 pb-1">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-text-secondary">{group}</p>
                      <span className="rounded-full bg-surface-variant px-1.5 text-[10px] font-medium text-text-secondary">{docs.length}</span>
                      {addedCount > 0 && <span className="ml-auto text-[11px] text-[#1e8e3e]">{addedCount} in packet</span>}
                    </div>
                    {docs.length === 0 && (
                      <p className="px-1.5 py-1 text-[11px] text-text-disabled">
                        {needle ? 'No matches' : `No ${group.toLowerCase()} on file`}
                      </p>
                    )}
                    {docs.map((doc) => {
                      const active = doc.id === selected?.id;
                      const added = inCart.has(doc.id);
                      return (
                        <div
                          key={doc.id}
                          draggable
                          onDragStart={(event) => startDrag(event, doc.id)}
                          onClick={() => setSelectedId(doc.id)}
                          className={`group flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 ${
                            active ? 'bg-surface-active' : 'hover:bg-surface-hover'
                          }`}
                        >
                          <DocIcon doc={doc} className={`h-4 w-4 shrink-0 ${active ? 'text-primary' : 'text-text-secondary'}`} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-text-primary">{doc.title}</p>
                            <p className="truncate text-[11px] text-text-secondary">
                              {doc.date} · {doc.pages} pg
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={added ? `Remove ${doc.title} from packet` : `Add ${doc.title} to packet`}
                            onClick={(event) => {
                              event.stopPropagation();
                              if (added) removeFromCart(doc.id);
                              else addToCart([doc.id]);
                            }}
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                              added ? 'bg-[#e6f4ea] text-[#1e8e3e]' : 'text-text-secondary hover:bg-white hover:text-primary'
                            }`}
                          >
                            {added ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              <p className="px-2 pt-3 text-center text-[11px] text-text-disabled">Drop files here to add them to attachments</p>
            </div>
            </>
            )}
            <div
              onDragOver={(event) => {
                const types = event.dataTransfer.types;
                if (!types.includes(PACKET_DOC_MIME) && !types.includes(PAYER_LETTER_MIME)) return;
                event.preventDefault();
                setTrayDrop(true);
              }}
              onDragLeave={() => setTrayDrop(false)}
              onDrop={(event) => {
                const docId = event.dataTransfer.getData(PACKET_DOC_MIME);
                const letterId = event.dataTransfer.getData(PAYER_LETTER_MIME);
                setTrayDrop(false);
                if (!docId && !letterId) return;
                event.preventDefault();
                if (letterId) addLetter(letterId, true);
                else addToCart([docId]);
              }}
              className="shrink-0 border-t border-outline p-2"
            >
              {cartDocs.length === 0 ? (
                <div
                  className={`flex items-center gap-2.5 rounded-lg border border-dashed p-2.5 transition-colors ${
                    trayDrop ? 'border-primary bg-surface-tonal' : 'border-neutral-200'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-variant">
                    <Package className="h-4.5 w-4.5 text-text-secondary" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-primary">Packet is empty</p>
                    <p className="text-[11px] text-text-secondary">Add files above or drag them here</p>
                  </div>
                </div>
              ) : (
                <div
                  draggable={!pkg.portal.submitted}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(PACKET_BUNDLE_MIME, 'packet');
                    event.dataTransfer.setData('text/plain', `${cartDocs.length} files`);
                    event.dataTransfer.effectAllowed = 'copy';
                  }}
                  title={cartDocs.map((doc, index) => `${index + 1}. ${doc.title}`).join('\n')}
                  className={`relative flex items-center gap-2.5 overflow-hidden rounded-lg border p-2.5 transition-colors ${
                    pkg.portal.submitted ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                  } ${trayDrop ? 'border-primary bg-surface-tonal' : 'border-outline bg-white hover:border-primary/40 hover:shadow-sm'}`}
                >
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-tonal">
                    <Package className="h-4.5 w-4.5 text-primary" />
                    <span className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-white">
                      {cartDocs.length}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-primary">
                      {cartDocs.length} file{cartDocs.length === 1 ? '' : 's'} in packet
                    </p>
                    {uploading ? (
                      <p className="text-[11px] text-primary">
                        Uploading {uploadedCount} of {cartDocs.length}…
                      </p>
                    ) : uploadedCount === cartDocs.length ? (
                      <p className="flex items-center gap-1 text-[11px] text-[#1e8e3e]">
                        <Check className="h-3 w-3" />
                        Uploaded to {record.payer.name}
                      </p>
                    ) : (
                      <p className="truncate text-[11px] text-text-secondary">
                        {totalPages} pages ·{' '}
                        {uploadedCount > 0 ? `${cartDocs.length - uploadedCount} not uploaded yet` : `Drag to the ${record.payer.name} portal`}
                      </p>
                    )}
                  </div>
                  {!pkg.portal.submitted && <GripVertical className="h-4 w-4 shrink-0 text-text-disabled-2" />}
                  {uploading && (
                    <span className="absolute bottom-0 left-0 h-0.5 bg-primary transition-[width]" style={{ width: `${Math.round(packetProgress * 100)}%` }} />
                  )}
                </div>
              )}
            </div>
          </aside>

          <section className="flex min-w-0 flex-1 flex-col">
            {selected && (
              <>
                <div className="flex shrink-0 items-center gap-2 border-b border-outline px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text-primary">{selected.title}</p>
                    <p className="truncate text-[11px] text-text-secondary">
                      {selected.source} · {selected.date} · {selected.pages} page{selected.pages === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Previous document"
                    disabled={selectedIndex <= 0}
                    onClick={() => setSelectedId(ordered[selectedIndex - 1].id)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-hover disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next document"
                    disabled={selectedIndex === -1 || selectedIndex >= ordered.length - 1}
                    onClick={() => setSelectedId(ordered[selectedIndex + 1].id)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-hover disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  {inCart.has(selected.id) ? (
                    <button
                      type="button"
                      onClick={() => removeFromCart(selected.id)}
                      className="group flex h-8 items-center gap-1.5 rounded-md bg-[#e6f4ea] px-3 text-xs font-medium text-[#1e8e3e] hover:bg-[#fdecea] hover:text-status-expired"
                    >
                      <Check className="h-3.5 w-3.5 group-hover:hidden" />
                      <X className="hidden h-3.5 w-3.5 group-hover:block" />
                      <span className="group-hover:hidden">In packet</span>
                      <span className="hidden group-hover:inline">Remove</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToCart([selected.id])}
                      className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-white hover:bg-primary-hover"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add to packet
                    </button>
                  )}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto bg-surface-variant p-5">
                  <DocumentPreview key={selected.id} document={selected} facility={record.facility} />
                </div>
              </>
            )}
          </section>
        </div>

      </div>

      <button
        type="button"
        aria-label="Resize portal"
        onPointerDown={startResize}
        onDoubleClick={() => setPortalWidth(600)}
        className="group flex w-2 shrink-0 cursor-col-resize items-center justify-center"
      >
        <span className="h-10 w-1 rounded-full bg-neutral-200 transition-colors group-hover:bg-primary" />
      </button>

      <div className="flex min-h-0 shrink-0 flex-col" style={{ width: portalWidth }}>
        <PayerPortal
          record={record}
          allRecords={allRecords}
          profile={profile}
          documents={documents}
          cart={cartDocs}
          portal={pkg.portal}
          now={now}
          onChange={updatePortal}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  );
}
