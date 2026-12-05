import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { AgentChip } from '../agent/ui';
import { plural } from '../agent5/model';
import { LISTS, keyIsTaken, syncQueue, type ListView } from './CardHomeQueue';
import Decide, { PRIMARY, SECONDARY } from './Decide';
import { chipOf, countItems, headlineOf, inSection, nextOf, statusOf, subtitleOf, type Counts, type Item } from './model';
import { AgentHeader, CARD, CaughtUp, Connections, Evidence, ItemRow, Page, type HomeProps } from './parts';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const STEP = `inline-flex h-8 items-center gap-0.5 rounded-full px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-black/5 hover:text-text-primary disabled:pointer-events-none disabled:opacity-35 ${FOCUS}`;

/** Where the request on the card sits among what needs the authorizer, and the ways off it. */
interface Place {
  /** "3 of 33" while the request is one of those waiting, in the order they are worked through. */
  position: { at: number; of: number } | null;
  /** The list the request was opened from, for the way back to it. */
  from: ListView | null;
  previous: Item | null;
  /** The request Skip, the right arrow key, and "Next" bring up. */
  next: Item | null;
  /** How many requests need the authorizer now. */
  waiting: number;
}

function RequestCard({
  item,
  place,
  onEngage,
  onShow,
  onBackToList,
  onClose,
  onOpenRequest,
}: {
  item: Item;
  place: Place;
  /** Called when the authorizer touches the card, so the request holds its place from then on. */
  onEngage: () => void;
  onShow: (item: Item) => void;
  onBackToList: (list: ListView) => void;
  onClose: () => void;
  onOpenRequest: () => void;
}) {
  const { state, level } = useAgent();
  const chip = chipOf(item);
  const needsYou = item.section === 'needs';
  const { position, from, previous, next, waiting } = place;
  const fromList = from ? LISTS.find((list) => list.id === from) : undefined;
  const title = useRef<HTMLHeadingElement>(null);
  const forward = useRef<HTMLButtonElement>(null);
  const needed = useRef(needsYou);

  // The control just pressed is often gone afterwards, which leaves focus nowhere: the one that brought
  // this request up went with the last request, and the one that decided it goes with the decision.
  useEffect(() => {
    const decided = needed.current && !needsYou;
    needed.current = needsYou;
    if (document.activeElement !== document.body) return;
    if (decided && forward.current) forward.current.focus();
    else title.current?.focus({ preventScroll: true });
  }, [needsYou]);

  return (
    <article
      aria-labelledby="card-home-title"
      onPointerDownCapture={onEngage}
      onKeyDownCapture={onEngage}
      className={`@container flex flex-col shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_rgba(16,24,40,0.04)] ${CARD}`}
    >
      <div className="flex min-h-8 items-center gap-1 px-7 pt-4">
        <div className="flex min-w-0 flex-1 items-center">
          {needsYou && position ? (
            <p className="text-[13px] tabular-nums text-text-secondary">
              {position.at} of {position.of}
            </p>
          ) : (
            fromList && (
              <button type="button" onClick={() => onBackToList(fromList.id)} className={`${STEP} -ml-2.5`}>
                <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                {fromList.label}
              </button>
            )
          )}
        </div>
        {position && (
          <>
            <button type="button" disabled={!previous} onClick={() => previous && onShow(previous)} title="Previous request (left arrow)" className={STEP}>
              <ChevronLeft className="h-4 w-4" strokeWidth={2} />
              Previous
            </button>
            <button
              type="button"
              disabled={!next}
              onClick={() => next && onShow(next)}
              title={needsYou ? 'Leave this one for later (right arrow)' : 'Next request (right arrow)'}
              className={`${STEP} -mr-2.5`}
            >
              {needsYou ? 'Skip' : 'Next'}
              <ChevronRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </>
        )}
      </div>

      <div className="flex flex-col gap-4 px-7 pb-6 pt-2">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 id="card-home-title" ref={title} tabIndex={-1} className="text-[22px] font-medium leading-8 text-text-primary outline-none">
              {item.record.patient.name}
            </h2>
            <p className="text-sm leading-5 text-text-secondary">{subtitleOf(item)}</p>
          </div>
          <span className="mt-1">
            <AgentChip label={chip.label} tone={chip.tone} />
          </span>
        </div>
        <p className="max-w-[720px] text-base leading-6 text-text-primary">{headlineOf(item)}</p>
      </div>

      <div className="flex flex-col-reverse gap-6 border-t border-outline px-7 py-6 @min-[820px]:flex-row @min-[820px]:gap-8">
        <section aria-label="Where it stands" className="flex min-w-0 flex-1 flex-col gap-2.5 @min-[820px]:pt-4">
          <h3 className="text-sm font-medium leading-5 text-text-secondary">Where it stands</h3>
          <Evidence item={item} onOpenRequest={onOpenRequest} />
        </section>
        <div className="flex min-w-0 flex-col self-start rounded-xl bg-[#f5f6fb] @min-[820px]:w-[392px] @min-[820px]:shrink-0">
          {!needsYou && (
            <div className="flex flex-col gap-3 border-b border-black/[0.07] p-4">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-medium leading-5 text-text-primary">
                  <Check className="h-4 w-4 shrink-0 text-[#256b2a]" strokeWidth={2.5} />
                  {position ? 'Your part is done' : 'Not waiting on you'}
                </p>
                <p className="pl-[22px] text-[13px] leading-5 text-text-secondary">
                  {waiting > 0
                    ? position
                      ? `${plural(waiting, 'request still needs', 'requests still need')} you.`
                      : `${plural(waiting, 'request needs', 'requests need')} you.`
                    : position
                      ? 'That was the last one that needed you.'
                      : 'Nothing needs you right now.'}
                </p>
              </div>
              {next ? (
                <button ref={forward} type="button" onClick={() => onShow(next)} className={`${PRIMARY} h-10 self-start px-5 ${FOCUS}`}>
                  <span className="min-w-0 truncate">Next: {next.record.patient.name}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} />
                </button>
              ) : (
                <button ref={forward} type="button" onClick={onClose} className={`${SECONDARY} self-start ${FOCUS}`}>
                  Close
                </button>
              )}
            </div>
          )}
          <section aria-label={needsYou ? 'Your decision' : 'What happens next'} className="flex min-w-0 flex-col gap-2.5 p-4">
            <h3 className="text-sm font-medium leading-5 text-text-primary">{needsYou ? 'Your decision' : 'What happens next'}</h3>
            {!needsYou && <p className="text-[13px] leading-5 text-text-primary">{nextOf(item, state.setup, level)}</p>}
            <Decide item={item} />
          </section>
        </div>
      </div>
    </article>
  );
}

function SectionLinks({ counts, current, onPick }: { counts: Counts; current: ListView | null; onPick: (list: ListView) => void }) {
  const shown = LISTS.filter((list) => counts[list.id] > 0 || list.id === current);
  if (shown.length === 0) return null;
  return (
    <nav aria-label="Everything else" className="flex flex-wrap items-center gap-x-1 gap-y-1">
      {shown.map((list) => {
        const active = list.id === current;
        return (
          <button
            key={list.id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onPick(list.id)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors ${FOCUS} ${
              active ? 'bg-[#eceef6] font-medium text-text-primary' : 'text-text-secondary hover:bg-black/5 hover:text-text-primary'
            }`}
          >
            {list.label}
            <span className="tabular-nums opacity-70">{counts[list.id]}</span>
          </button>
        );
      })}
    </nav>
  );
}

/**
 * 7.2: one request at a time, most pressing first. The request in front of the authorizer fills the
 * page; they decide, see what happens next, and bring up the next one themselves. Everything that does
 * not need them is a quiet link away.
 */
export default function CardHome({ items, open, onOpen, onOpenRequest, onOpenTable }: HomeProps) {
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const [queue, setQueue] = useState<string[]>(() => syncQueue([], items, null));
  const [resume, setResume] = useState(0);
  const [view, setView] = useState<'card' | ListView>('card');
  const [from, setFrom] = useState<ListView | null>(null);
  const [seenOpen, setSeenOpen] = useState(open);
  const scroller = useRef<HTMLDivElement>(null);

  const first = queue.map((id) => byId.get(id)).find((item) => item?.section === 'needs') ?? inSection(items, 'needs')[0] ?? null;
  const current = (open ? byId.get(open) : undefined) ?? first;
  const currentId = current?.id ?? null;

  const order = syncQueue(queue, items, currentId);
  if (order !== queue) setQueue(order);
  const index = currentId ? order.indexOf(currentId) : -1;
  if (index >= 0 && index !== resume) setResume(index);
  // A request opened from somewhere else, such as the activity log or a toast, comes up on the card.
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open && view !== 'card') setView('card');
  }

  const counts = countItems(items);
  const at = (position: number) => byId.get(order[position] ?? '') ?? null;
  const previous = index > 0 ? at(index - 1) : null;
  // Past the end, Skip comes back round to whatever was skipped earlier. A request that is not one of
  // those waiting leads back to where the authorizer left off.
  const next = index < 0 ? at(Math.min(resume, order.length - 1)) : index + 1 < order.length ? at(index + 1) : index > 0 ? at(0) : null;

  const show = (item: Item, list: ListView | null = null) => {
    setFrom(list);
    setView('card');
    if (item.id !== open) onOpen(item.id);
  };
  // From a list, the way back leads to what needs the authorizer, not to a request they only looked at.
  const backToCard = () => {
    if (index < 0 && next) show(next);
    else setView('card');
  };
  const showId = (recordId: string) => {
    const item = byId.get(recordId);
    if (item) show(item);
  };

  // The first request is on the card without having been picked. Once the authorizer touches it, the
  // parent is told, so it stays on the card after they decide and a trip to its full page comes back to it.
  const hold = () => {
    if (currentId && currentId !== open) onOpen(currentId);
  };

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [view, currentId]);

  const previousId = view === 'card' ? (previous?.id ?? null) : null;
  const nextId = view === 'card' ? (next?.id ?? null) : null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (keyIsTaken(event)) return;
      const key = event.key.toLowerCase();
      const target = key === 'arrowright' || key === 'j' ? nextId : key === 'arrowleft' || key === 'k' ? previousId : null;
      if (!target) return;
      event.preventDefault();
      setFrom(null);
      onOpen(target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previousId, nextId, onOpen]);

  const list = view === 'card' ? null : LISTS.find((entry) => entry.id === view)!;
  const listed = list ? inSection(items, list.id) : [];
  const progress = statusOf(items);

  return (
    <Page>
      <AgentHeader items={items} status="One request at a time, most pressing first." onOpenTable={onOpenTable} onOpenRecord={showId} />
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto bg-[#fafafb]">
        <div className="mx-auto flex w-full max-w-[920px] flex-col gap-5 px-6 pb-10 pt-6">
          <Connections items={items} onOpenRecord={showId} />

          {/* With nothing on the card, the caught-up note below says all of this. */}
          {(list || current) && (
            <p className="text-base leading-6 text-text-secondary">
              <span className="font-medium text-text-primary">
                {counts.needs > 0 ? `${plural(counts.needs, 'request needs', 'requests need')} you.` : 'Nothing needs you.'}
              </span>{' '}
              {counts.progress > 0 && (
                <button
                  type="button"
                  onClick={() => setView('progress')}
                  title="See what is in progress"
                  className={`rounded text-left underline decoration-black/20 underline-offset-4 transition-colors hover:text-primary hover:decoration-primary ${FOCUS}`}
                >
                  {progress}
                </button>
              )}
            </p>
          )}

          {list ? (
            <section aria-label={list.label} className="flex flex-col gap-3">
              <button type="button" onClick={backToCard} className={`${SECONDARY} h-8 gap-1 self-start pl-2.5 pr-3.5 text-[13px] ${FOCUS}`}>
                <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                {counts.needs > 0 ? `Back to what needs you (${counts.needs})` : current ? `Back to ${current.record.patient.name}` : 'Back'}
              </button>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2">
                <SectionLinks counts={counts} current={list.id} onPick={setView} />
                <span className="flex-1" />
                <p className="text-[13px] text-text-secondary">{list.note}</p>
              </div>
              {listed.length === 0 ? (
                <p className={`px-4 py-8 text-center text-[13px] text-text-secondary ${CARD}`}>Nothing here right now.</p>
              ) : (
                <ul className={`flex flex-col divide-y divide-outline overflow-hidden ${CARD}`}>
                  {listed.map((item) => (
                    <li key={item.id}>
                      <ItemRow item={item} selected={item.id === currentId} onClick={() => show(item, list.id)} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <>
              {current ? (
                <RequestCard
                  key={current.id}
                  item={current}
                  place={{
                    position: index >= 0 ? { at: index + 1, of: order.length } : null,
                    from: index >= 0 ? null : from,
                    previous,
                    next,
                    waiting: counts.needs,
                  }}
                  onEngage={hold}
                  onShow={show}
                  onBackToList={setView}
                  onClose={() => onOpen(null)}
                  onOpenRequest={() => onOpenRequest(current.id)}
                />
              ) : (
                <div className={CARD}>
                  <CaughtUp items={items} />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="-ml-3">
                  <SectionLinks counts={counts} current={null} onPick={setView} />
                </div>
                <span className="flex-1" />
                {current && order.length > 1 && index >= 0 && (
                  <p className="text-xs text-text-secondary">Left and right arrow keys move between requests</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
