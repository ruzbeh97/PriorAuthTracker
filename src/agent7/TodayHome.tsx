import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { comingUp, dueLabel, urgencyOf, type DueItem, type Urgency } from '../agent3/alerts';
import { SECONDARY } from './Decide';
import { inSection, nextNeeding, statusOf, type Item } from './model';
import { ActivityLog, AgentHeader, CARD, CaughtUp, Connections, ItemDetail, ItemRow, LINK, Page, type HomeProps } from './parts';
import TodayHomePanel from './TodayHomePanel';
import { todayLabel } from './TodayHomeReplies';

/** Where on the page an open request is shown. */
type Place = 'needs' | 'coming' | 'progress' | 'other';

/**
 * An open request stays where it was opened, so deciding it does not move it out from under the
 * authorizer. `before` is what sat above it then, nearest first, to find the same spot again.
 */
interface Pin {
  id: string;
  place: Place;
  before: string[];
  /** The dated line it was opened from, kept in case acting on it takes the date away. */
  due?: DueItem;
}

const NEEDS_SHOWN = 8;
const COMING_SHOWN = 5;
/** `ItemDetail` puts the evidence and the decision side by side from this width. */
const SIDE_BY_SIDE = 824;

const DUE_TONE: Record<Urgency, string> = {
  late: 'text-[#b3261e]',
  day: 'text-[#b3261e]',
  soon: 'text-[#8a5a00]',
  later: 'text-text-secondary',
};

const SECTION_TITLE = 'text-base font-medium text-text-primary';
const MORE = `self-start ${LINK}`;

function above<T extends { id: string }>(list: T[], id: string): string[] {
  const index = list.findIndex((entry) => entry.id === id);
  return index === -1
    ? []
    : list
        .slice(0, index)
        .map((entry) => entry.id)
        .reverse();
}

/** The list with `held` put back under the nearest thing that used to sit above it. */
function holdPlace(list: Item[], held: Item, before: string[]): Item[] {
  const rest = list.filter((item) => item.id !== held.id);
  const anchor = before.map((id) => rest.findIndex((item) => item.id === id)).find((index) => index !== -1);
  const at = anchor === undefined ? 0 : anchor + 1;
  return [...rest.slice(0, at), held, ...rest.slice(at)];
}

/** Scrolls `node` into view inside `box`, keeping its first line on screen when it is taller than the box. */
function reveal(box: HTMLElement, node: HTMLElement) {
  const frame = box.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  const over = rect.top - frame.top - 12;
  const under = rect.bottom - frame.bottom + 16;
  if (over < 0) box.scrollBy({ top: over, behavior: 'smooth' });
  else if (under > 0) box.scrollBy({ top: Math.min(under, over), behavior: 'smooth' });
}

/**
 * 7.8: today's list on the left and the agent to talk to on the right. The list is where the work is
 * done; the panel answers questions about the day, or is the thread of the request that is open.
 */
export default function TodayHome({ items, records, open, onOpen, onOpenRequest, onOpenTable }: HomeProps) {
  const { state } = useAgent();
  const [date] = useState(todayLabel);
  const [pin, setPin] = useState<Pin | null>(null);
  /** The open request the panel has been turned away from, back to the day. */
  const [dayFor, setDayFor] = useState<string | null>(null);
  const [allNeeds, setAllNeeds] = useState(false);
  const [allComing, setAllComing] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [activity, setActivity] = useState(false);
  const [stacked, setStacked] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const progressSection = useRef<HTMLElement>(null);

  const due = useMemo(
    () =>
      comingUp(
        items.map((item) => item.agentCase),
        records,
        state.messages,
      ),
    [items, records, state.messages],
  );

  const openItem = items.find((item) => item.id === open) ?? null;
  const held = openItem && pin?.id === openItem.id ? pin : null;
  const place: Place | null = !openItem
    ? null
    : held
      ? held.place
      : openItem.section === 'needs'
        ? 'needs'
        : openItem.section === 'progress'
          ? 'progress'
          : 'other';

  const listed = (section: 'needs' | 'progress') => {
    const natural = inSection(items, section).filter((item) => !held || held.place === 'coming' || item.id !== held.id);
    return openItem && held?.place === section ? holdPlace(natural, openItem, held.before) : natural;
  };
  const needs = listed('needs');
  const progress = listed('progress');
  const shownNeeds = allNeeds ? needs : needs.filter((item, index) => index < NEEDS_SHOWN || item.id === open);

  const heldDue = held?.place === 'coming' && held.due && !due.some((entry) => entry.recordId === held.id) ? held.due : null;
  const coming = heldDue ? [...due, heldDue].sort((a, b) => a.due.getTime() - b.due.getTime()) : due;
  const shownComing = allComing ? coming : coming.filter((entry, index) => index < COMING_SHOWN || (place === 'coming' && entry.recordId === open));

  useEffect(() => {
    const node = column.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setStacked(entry.contentRect.width < SIDE_BY_SIDE));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (progressOpen && scroller.current && progressSection.current) reveal(scroller.current, progressSection.current);
  }, [progressOpen]);

  useEffect(() => {
    const row = open ? scroller.current?.querySelector<HTMLElement>('[data-open-request]') : null;
    if (scroller.current && row) reveal(scroller.current, row);
  }, [open, place]);

  const close = () => {
    onOpen(null);
    setPin(null);
  };

  const openIn = (item: Item, to: Place, from: 'list' | 'chat', entry?: DueItem) => {
    const list = to === 'needs' ? needs : to === 'progress' ? progress : [];
    setPin({ id: item.id, place: to, before: above(list, item.id), due: entry });
    if (to === 'needs' && needs.findIndex((row) => row.id === item.id) >= NEEDS_SHOWN) setAllNeeds(true);
    if (to === 'progress') setProgressOpen(true);
    setDayFor(from === 'chat' ? item.id : null);
    onOpen(item.id);
  };

  const openRecord = (recordId: string, from: 'list' | 'chat') => {
    const item = items.find((entry) => entry.id === recordId);
    if (!item) return;
    if (item.id === open && place) {
      setDayFor(from === 'chat' ? item.id : null);
      return;
    }
    openIn(item, item.section === 'needs' ? 'needs' : item.section === 'progress' ? 'progress' : 'other', from);
  };

  const openDue = (entry: DueItem) => {
    const item = items.find((row) => row.id === entry.recordId);
    if (!item) return;
    if (item.id === open && (place === 'coming' || place === 'needs')) {
      const row = scroller.current?.querySelector<HTMLElement>('[data-open-request]');
      if (place === 'coming') close();
      else if (scroller.current && row) reveal(scroller.current, row);
      return;
    }
    if (item.section === 'needs') openIn(item, 'needs', 'list');
    else openIn(item, 'coming', 'list', entry);
  };

  const detail = (item: Item) => {
    // After a decision made in the list, Next is the request under it, not the top of the list again.
    const below = place === 'needs' ? needs.slice(needs.findIndex((row) => row.id === item.id) + 1).find((row) => row.section === 'needs') : null;
    const next = item.section !== 'needs' ? (below ?? nextNeeding(items, item.id)) : null;
    return (
      <div className="flex flex-col gap-4 border-t border-outline bg-[#fafbff] px-4 py-4">
        <ItemDetail item={item} onOpenRequest={() => onOpenRequest(item.id)} stacked={stacked} />
        {next && (
          <button type="button" onClick={() => openRecord(next.id, 'list')} className={`${SECONDARY} self-end`}>
            Next: {next.record.patient.name}
            <ArrowRight className="h-4 w-4" strokeWidth={2} />
          </button>
        )}
      </div>
    );
  };

  const rows = (list: Item[], here: Place) => (
    <ul className={`flex flex-col divide-y divide-outline overflow-hidden ${CARD}`}>
      {list.map((item) => {
        const isOpen = open === item.id && place === here;
        return (
          <li key={item.id} className="@container" data-open-request={isOpen ? '' : undefined}>
            <ItemRow
              item={item}
              open={isOpen}
              selected={open === item.id && !isOpen}
              onClick={() => (isOpen ? close() : openIn(item, here, 'list'))}
            />
            {isOpen && detail(item)}
          </li>
        );
      })}
    </ul>
  );

  const progressShown = progressOpen || place === 'progress';

  return (
    <Page>
      <AgentHeader items={items} onOpenTable={onOpenTable} onOpenRecord={(recordId) => openRecord(recordId, 'list')} />
      <div className="flex min-h-0 flex-1">
        <div ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[#fafafb]">
          <div className="mx-auto w-full max-w-[872px] px-6 py-6">
            <div ref={column} className="flex flex-col gap-7">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-2xl font-medium leading-8 text-text-primary">Today</h2>
                <p className="text-sm leading-5 text-text-secondary">{date}</p>
              </div>

              <Connections items={items} onOpenRecord={(recordId) => openRecord(recordId, 'list')} />

              <section aria-label="Needs you" className="flex flex-col gap-2.5">
                <h3 className={SECTION_TITLE}>
                  Needs you {needs.length > 0 && <span className="font-normal tabular-nums text-text-secondary">{needs.length}</span>}
                </h3>
                {needs.length === 0 ? (
                  <div className={CARD}>
                    <CaughtUp items={items} />
                  </div>
                ) : (
                  rows(shownNeeds, 'needs')
                )}
                {needs.length > NEEDS_SHOWN && (
                  <button type="button" onClick={() => setAllNeeds((before) => !before)} aria-expanded={allNeeds} className={MORE}>
                    {allNeeds ? 'Show fewer' : `Show all ${needs.length}`}
                  </button>
                )}
              </section>

              {coming.length > 0 && (
                <section aria-label="Coming up" className="flex flex-col gap-2.5">
                  <h3 className={SECTION_TITLE}>Coming up</h3>
                  <ul className={`flex flex-col divide-y divide-outline overflow-hidden ${CARD}`}>
                    {shownComing.map((entry) => {
                      const isOpen = open === entry.recordId && place === 'coming';
                      const elsewhere = open === entry.recordId && !isOpen;
                      return (
                        <li key={entry.id} className="@container" data-open-request={isOpen ? '' : undefined}>
                          <button
                            type="button"
                            onClick={() => openDue(entry)}
                            aria-expanded={isOpen}
                            className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                              isOpen || elsewhere ? 'bg-[#f3f5ff]' : 'hover:bg-[#f7f8fc]'
                            }`}
                          >
                            <span className={`w-[92px] shrink-0 text-[13px] font-medium leading-5 ${DUE_TONE[urgencyOf(entry.due)]}`}>
                              {dueLabel(entry.due)}
                            </span>
                            <span className="flex min-w-0 flex-1 items-baseline gap-2">
                              <span className="shrink-0 text-sm font-medium leading-5 text-text-primary">{entry.patient}</span>
                              <span className="min-w-0 truncate text-[13px] leading-5 text-text-secondary">{entry.headline}</span>
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 shrink-0 text-text-secondary transition-transform ${isOpen ? 'rotate-90' : ''}`}
                              strokeWidth={2}
                            />
                          </button>
                          {isOpen && openItem && detail(openItem)}
                        </li>
                      );
                    })}
                  </ul>
                  {coming.length > COMING_SHOWN && (
                    <button type="button" onClick={() => setAllComing((before) => !before)} aria-expanded={allComing} className={MORE}>
                      {allComing ? 'Show fewer' : `Show all ${coming.length}`}
                    </button>
                  )}
                </section>
              )}

              {progress.length > 0 && (
                <section ref={progressSection} aria-label="In progress" className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    aria-expanded={progressShown}
                    onClick={() => {
                      if (progressShown && place === 'progress') close();
                      setProgressOpen(!progressShown);
                    }}
                    className="flex items-baseline gap-2 self-start rounded-lg text-left"
                  >
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 self-center text-text-secondary transition-transform ${progressShown ? '' : '-rotate-90'}`}
                      strokeWidth={2}
                    />
                    <h3 className={SECTION_TITLE}>
                      In progress <span className="font-normal tabular-nums text-text-secondary">{progress.length}</span>
                    </h3>
                    <span className="text-[13px] leading-5 text-text-secondary">{statusOf(items)}</span>
                  </button>
                  {progressShown && rows(progress, 'progress')}
                </section>
              )}

              {openItem && place === 'other' && (
                <section aria-label={openItem.section === 'done' ? 'Done' : 'Active approvals'} className="flex flex-col gap-2.5">
                  <div className="flex items-baseline gap-3">
                    <h3 className={SECTION_TITLE}>{openItem.section === 'done' ? 'Done' : openItem.section === 'watching' ? 'Active approvals' : 'Open now'}</h3>
                    <button type="button" onClick={onOpenTable} className={LINK}>
                      See the rest in the table
                    </button>
                  </div>
                  {rows([openItem], 'other')}
                </section>
              )}
            </div>
          </div>
        </div>

        <TodayHomePanel
          items={items}
          due={due}
          openItem={openItem}
          thread={dayFor !== open}
          onBack={() => setDayFor(open)}
          onThread={() => setDayFor(null)}
          onOpenRecord={(recordId) => openRecord(recordId, 'chat')}
          onActivity={() => setActivity(true)}
        />
      </div>

      {activity && (
        <ActivityLog
          items={items}
          onClose={() => setActivity(false)}
          onOpenRecord={(recordId) => {
            setActivity(false);
            openRecord(recordId, 'list');
          }}
        />
      )}
    </Page>
  );
}
