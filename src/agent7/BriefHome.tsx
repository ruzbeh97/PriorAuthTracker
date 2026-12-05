import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { useUndoable } from '../afd/undo';
import { useAgent } from '../agent/agentStore';
import { plural } from '../agent5/model';
import { Checklist, SentLine } from './BriefHomeBatch';
import {
  BATCH_WORDS,
  EMPTY_DESK,
  batchOf,
  briefSentences,
  checkLines,
  checkRow,
  closeRow,
  currentOf,
  greeting,
  groupDrafts,
  isBatchKind,
  itemDomId,
  listedIn,
  openRow,
  rowDomId,
  rowNote,
  rowOf,
  runBatch,
  without,
  type BatchContext,
  type BatchKind,
  type Desk,
  type RowId,
} from './BriefHomeModel';
import { PRIMARY, SECONDARY } from './Decide';
import { KINDS, KIND_INFO, countItems, nextNeeding, ofKind, statusOf, type Item, type Kind, type Section } from './model';
import { AgentHeader, CARD, CaughtUp, Connections, ItemDetail, ItemRow, Mark, Page, type HomeProps } from './parts';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

const RESTING: Array<{ id: Exclude<Section, 'needs'>; label: string }> = [
  { id: 'progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'watching', label: 'Active approvals' },
];

/** The requests of one row, each opening in place to its evidence and its decision. */
function Requests({
  row,
  list,
  openId,
  onToggle,
  onOpenRequest,
  after,
}: {
  row: RowId;
  list: Item[];
  openId: string | null;
  onToggle: (item: Item) => void;
  onOpenRequest: (recordId: string) => void;
  /** What to offer under the open request, such as the next one to decide. */
  after: (item: Item) => ReactNode;
}) {
  return (
    <ul className="flex flex-col divide-y divide-outline">
      {list.map((item) => {
        const isOpen = openId === item.id;
        return (
          <li key={item.id} id={itemDomId(row, item.id)} className="@container scroll-my-3">
            <ItemRow item={item} open={isOpen} onClick={() => onToggle(item)} />
            {isOpen && (
              <div className="flex flex-col gap-4 border-t border-outline bg-[#fafbff] px-4 py-4">
                <ItemDetail item={item} onOpenRequest={() => onOpenRequest(item.id)} />
                {after(item)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 7.3 Batch Brief: the agent's note for the day, then one row for each kind of decision instead of one
 * per request. Routine drafts, approvals, and patient texts go together from a checklist with an undo.
 * Anything that needs its own judgment is opened from its row and decided one at a time.
 */
export default function BriefHome({ items, open, onOpen, onOpenRequest, onOpenTable }: HomeProps) {
  const { state, level, proactive, actions } = useAgent();
  const undo = useUndoable();
  const [hello] = useState(greeting);
  const [desk, setDesk] = useState<Desk>(() => {
    const item = open ? items.find((entry) => entry.id === open) : undefined;
    return item ? openRow(EMPTY_DESK, rowOf(item), items, item.id) : EMPTY_DESK;
  });
  const [skipped, setSkipped] = useState<Partial<Record<BatchKind, string[]>>>({});
  const [sent, setSent] = useState<Partial<Record<BatchKind, number>>>({});
  // The element to bring into view after a move the authorizer asked for. A new object each time, so the same place can be asked for twice.
  const [target, setTarget] = useState<{ id: string } | null>(() => {
    const item = open ? items.find((entry) => entry.id === open) : undefined;
    return item ? { id: itemDomId(rowOf(item), item.id) } : null;
  });

  const context = useMemo<BatchContext>(
    () => ({ setup: state.setup, level, proactive, smsDrafts: state.smsDrafts }),
    [state.setup, level, proactive, state.smsDrafts],
  );

  // A batch is sent five seconds after it is approved, so it is checked against the requests as they are then.
  const latest = useRef({ items, context, actions });
  useEffect(() => {
    latest.current = { items, context, actions };
  });

  useEffect(() => {
    const element = target ? document.getElementById(target.id) : null;
    if (!element) return;
    element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // The button that was pressed is often gone by now, so the keyboard carries on from where the page moved to.
    if (document.activeElement === document.body) element.querySelector('button')?.focus({ preventScroll: true });
  }, [target]);

  // A request opened from somewhere else, such as the activity log or a toast, opens in its own row.
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    const item = open ? items.find((entry) => entry.id === open) : undefined;
    if (!item) {
      if (desk.openIn) setDesk({ ...desk, openIn: null });
    } else if (!(desk.openIn && listedIn(items, desk.openIn, desk).some((entry) => entry.id === open))) {
      setDesk(openRow(desk, rowOf(item), items, item.id));
    }
  }

  const counts = countItems(items);
  const together = batchOf('draft', items, context).length;
  const sentences = briefSentences(items, together);
  const lead = KINDS.find((kind) => ofKind(items, kind).length > 0);

  const reveal = (recordId: string) => {
    const item = items.find((entry) => entry.id === recordId);
    if (!item) return;
    const row = rowOf(item);
    setDesk((before) => openRow(before, row, items, item.id));
    setTarget({ id: itemDomId(row, item.id) });
    onOpen(item.id);
  };

  /** How a row is showing. A batch waiting out its undo keeps its checklist up, and a checklist with nothing left to tick is closed. */
  const modeOf = (row: RowId) => {
    const mode = desk.modes[row];
    if (!isBatchKind(row)) return mode;
    if (undo.pending[row]) return 'check';
    return mode === 'check' && batchOf(row, items, context).length === 0 ? undefined : mode;
  };

  const toggleRow = (row: RowId) => {
    if (isBatchKind(row) && undo.pending[row]) return;
    const mode = modeOf(row);
    if (desk.openIn === row) onOpen(null);
    setDesk((before) => (mode ? closeRow(before, row) : openRow(before, row, items, null)));
  };

  const toggleItem = (row: RowId, item: Item) => {
    const closing = open === item.id && desk.openIn === row;
    setDesk((before) => ({ ...before, openIn: closing ? null : row }));
    onOpen(closing ? null : item.id);
  };

  const review = (row: RowId) => {
    const first = currentOf(items, row)[0];
    setDesk((before) => openRow(before, row, items, first?.id ?? null));
    if (!first) return;
    setTarget({ id: itemDomId(row, first.id) });
    onOpen(first.id);
  };

  const check = (kind: BatchKind) => {
    if (desk.openIn === kind) onOpen(null);
    setDesk((before) => checkRow(before, kind));
    setTarget({ id: rowDomId(kind) });
  };

  const cancel = (kind: BatchKind) => setDesk((before) => closeRow(before, kind));

  const submit = (kind: BatchKind) => {
    const off = skipped[kind] ?? [];
    const ids = batchOf(kind, items, context)
      .map((item) => item.id)
      .filter((id) => !off.includes(id));
    if (ids.length === 0) return;
    setSent((before) => without(before, kind));
    undo.start(kind, BATCH_WORDS[kind].waiting(ids.length), () => {
      const now = latest.current;
      const count = runBatch(kind, ids, now.items, now.context, now.actions);
      setSkipped((before) => without(before, kind));
      setDesk((before) => closeRow(before, kind));
      if (count > 0) {
        setSent((before) => ({ ...before, [kind]: count }));
        setTarget({ id: rowDomId(kind) });
      }
    });
  };

  /** Leaves a row whose requests are all decided for the next request that needs the authorizer. */
  const moveOn = (from: RowId, to: Item) => {
    const row = rowOf(to);
    setDesk((before) => openRow(currentOf(items, from).length === 0 ? closeRow(before, from) : before, row, items, to.id));
    setTarget({ id: itemDomId(row, to.id) });
    onOpen(to.id);
  };

  const nextButton = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className={`${SECONDARY} ${FOCUS}`}>
      Next: {label}
      <ArrowRight className="h-4 w-4" strokeWidth={2} />
    </button>
  );

  const afterOf = (row: RowId, list: Item[]) => (item: Item) => {
    if (item.kind === row) return null;
    const elsewhere = nextNeeding(items, item.id);
    if (row === 'progress' || row === 'done' || row === 'watching') {
      if (item.section === 'needs' || !elsewhere) return null;
      return <div className="flex justify-end">{nextButton(elsewhere.record.patient.name, () => moveOn(row, elsewhere))}</div>;
    }
    const left = list.filter((entry) => entry.kind === row);
    const here = left.find((entry) => list.indexOf(entry) > list.indexOf(item)) ?? left[0];
    if (here) return <div className="flex justify-end">{nextButton(here.record.patient.name, () => toggleItem(row, here))}</div>;
    return (
      <div className="flex items-center justify-end gap-3">
        <p className="text-[13px] leading-5 text-text-secondary">
          That was the last of the {KIND_INFO[row].many}.{elsewhere ? '' : ' Nothing else needs you.'}
        </p>
        {elsewhere && nextButton(elsewhere.record.patient.name, () => moveOn(row, elsewhere))}
      </div>
    );
  };

  const kindRow = (kind: Kind) => {
    const current = currentOf(items, kind);
    const batchKind = isBatchKind(kind) ? kind : null;
    const batch = batchKind ? batchOf(batchKind, items, context) : [];
    const waiting = batchKind ? undo.pending[batchKind] : undefined;
    const done = batchKind ? sent[batchKind] : undefined;
    const mode = modeOf(kind);
    if (current.length === 0 && !mode && done === undefined) return null;

    const list = listedIn(items, kind, desk);
    const manual = kind === 'draft' && groupDrafts(current, context).manual;
    const label =
      current.length === 0
        ? null
        : batchKind && batch.length > 0
          ? BATCH_WORDS[batchKind].button(batch.length)
          : manual || current.length === 1
            ? 'Review'
            : `Review ${current.length}`;
    const act = () => {
      if (batchKind && batch.length > 0) check(batchKind);
      else if (manual) setDesk((before) => openRow(before, kind, items, null));
      else review(kind);
    };
    const showButton = label && !waiting && mode !== 'check' && !(mode === 'list' && !(batchKind && batch.length > 0));
    const confirmation = batchKind && done !== undefined && (
      <SentLine text={BATCH_WORDS[batchKind].done(done)} onDismiss={() => setSent((before) => without(before, batchKind))} />
    );
    const title = (
      <span className="text-[15px] font-medium leading-5 text-text-primary">
        {KIND_INFO[kind].label}
        {current.length > 0 && <span className="ml-1.5 font-normal tabular-nums text-text-secondary">{current.length}</span>}
      </span>
    );

    return (
      <li key={kind} id={rowDomId(kind)} className="scroll-my-3">
        <div className="flex items-center gap-4 px-4 py-3.5">
          {current.length > 0 || mode ? (
            <button
              type="button"
              aria-expanded={!!mode}
              onClick={() => toggleRow(kind)}
              className={`flex min-w-0 flex-1 items-start gap-2.5 rounded-lg text-left ${FOCUS}`}
            >
              <ChevronDown
                className={`mt-0.5 h-4 w-4 shrink-0 text-text-secondary transition-transform ${mode ? '' : '-rotate-90'}`}
                strokeWidth={2}
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                {title}
                <span className="text-[13px] leading-5 text-text-secondary">{rowNote(kind, current, context)}</span>
              </span>
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 pl-[26px]">
              {title}
              {confirmation}
            </div>
          )}
          {showButton && (
            <button
              type="button"
              onClick={act}
              aria-label={`${label}, ${KIND_INFO[kind].label.toLowerCase()}`}
              className={`${kind === lead ? PRIMARY : SECONDARY} ${FOCUS}`}
            >
              {label}
            </button>
          )}
        </div>
        {(current.length > 0 || mode) && confirmation && <div className="-mt-2 pb-3 pl-[42px] pr-4">{confirmation}</div>}
        {mode === 'check' && batchKind && (
          <Checklist
            kind={batchKind}
            lines={checkLines(batchKind, batch, context)}
            skipped={skipped[batchKind] ?? []}
            waiting={waiting}
            onToggle={(id) =>
              setSkipped((before) => {
                const off = before[batchKind] ?? [];
                return { ...before, [batchKind]: off.includes(id) ? off.filter((entry) => entry !== id) : [...off, id] };
              })
            }
            onToggleAll={(ticked) => setSkipped((before) => ({ ...before, [batchKind]: ticked ? [] : batch.map((item) => item.id) }))}
            onSubmit={() => submit(batchKind)}
            onCancel={() => cancel(batchKind)}
            onUndo={() => undo.undo(batchKind)}
            onView={reveal}
          />
        )}
        {mode === 'list' && (
          <div className="border-t border-outline">
            <Requests
              row={kind}
              list={list}
              openId={desk.openIn === kind ? open : null}
              onToggle={(item) => toggleItem(kind, item)}
              onOpenRequest={onOpenRequest}
              after={afterOf(kind, list)}
            />
          </div>
        )}
      </li>
    );
  };

  const kindRows = KINDS.flatMap((kind) => kindRow(kind) ?? []);
  const restingNote: Record<Exclude<Section, 'needs'>, string> = {
    progress: statusOf(items),
    done: 'Approved and recorded.',
    watching: 'The agent tracks visits used and end dates.',
  };

  return (
    <Page>
      <AgentHeader
        items={items}
        status={counts.needs > 0 ? `${plural(counts.needs, 'request needs', 'requests need')} you.` : undefined}
        onOpenTable={onOpenTable}
        onOpenRecord={reveal}
      />
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#fafafb]">
        <div className="mx-auto flex w-full max-w-[920px] flex-col gap-6 px-6 pb-10 pt-8">
          <Connections items={items} onOpenRecord={reveal} />

          <section aria-label="The agent's brief" className="flex items-start gap-3.5 px-1">
            <span className="mt-0.5 shrink-0">
              <Mark size={30} live={counts.working > 0} />
            </span>
            <div className="flex min-w-0 flex-col gap-1.5">
              <h2 className="text-[22px] font-medium leading-8 text-text-primary">{hello}.</h2>
              <p className="max-w-[700px] text-base leading-7 text-text-primary">{sentences.join(' ')}</p>
            </div>
          </section>

          {kindRows.length > 0 && (
            <section aria-label="Needs you">
              <ul className={`flex flex-col divide-y divide-outline overflow-hidden ${CARD}`}>{kindRows}</ul>
            </section>
          )}
          {counts.needs === 0 && (
            <div className={CARD}>
              <CaughtUp items={items} />
            </div>
          )}

          <div className="flex flex-col gap-1">
            {RESTING.map((entry) => {
              const current = currentOf(items, entry.id);
              const isOpen = desk.modes[entry.id] === 'list';
              if (current.length === 0 && !isOpen) return null;
              const list = listedIn(items, entry.id, desk);
              return (
                <section key={entry.id} id={rowDomId(entry.id)} aria-label={entry.label} className="flex scroll-mt-3 flex-col gap-2">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleRow(entry.id)}
                    className={`flex items-baseline gap-2 self-start rounded-lg py-1.5 pl-1 pr-2 text-left ${FOCUS}`}
                  >
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 self-center text-text-secondary transition-transform ${isOpen ? '' : '-rotate-90'}`}
                      strokeWidth={2}
                    />
                    <span className="text-sm font-medium text-text-primary">
                      {entry.label} ({current.length})
                    </span>
                    <span className="text-[13px] text-text-secondary">{restingNote[entry.id]}</span>
                  </button>
                  {isOpen && (
                    <div className={`mb-3 overflow-hidden ${CARD}`}>
                      <Requests
                        row={entry.id}
                        list={list}
                        openId={desk.openIn === entry.id ? open : null}
                        onToggle={(item) => toggleItem(entry.id, item)}
                        onOpenRequest={onOpenRequest}
                        after={afterOf(entry.id, list)}
                      />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </Page>
  );
}
