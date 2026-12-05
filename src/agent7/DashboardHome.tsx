import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { comingUp } from '../agent3/alerts';
import { buildFeed } from '../agent3/model';
import { SECONDARY } from './Decide';
import { EMPTY_LIST, TILES, groupByKind, listFor, nextAfter, pinFor, tileDetail, type Pin } from './DashboardHomeModel';
import { ComingUp, RecentActivity } from './DashboardHomeSide';
import { KIND_INFO, countItems, type Item, type Section } from './model';
import { ActivityLog, AgentHeader, CARD, CaughtUp, Connections, ItemDetail, ItemRow, Page, type HomeProps } from './parts';

const COMING_UP_SHOWN = 5;
const ACTIVITY_SHOWN = 6;
/** The narrowest list column that still fits the evidence and the decision side by side. */
const SIDE_BY_SIDE_FROM = 822;

/**
 * 7.7: the dashboard cut down to one screen. Four numbers choose a list, a request opens in place to
 * its evidence and decision, and a thin column says what has a date coming up and what just happened.
 */
export default function DashboardHome({ items, records, open, onOpen, onOpenRequest, onOpenTable }: HomeProps) {
  const { state } = useAgent();
  const [tile, setTile] = useState<Section>(() => items.find((item) => item.id === open)?.section ?? 'needs');
  const [pinned, setPinned] = useState<Pin | null>(() => pinFor(items, open));
  const [activity, setActivity] = useState(false);
  const [wide, setWide] = useState(true);
  const [bring, setBring] = useState(0);

  // A request opened from somewhere else, such as a toast, brings its tile with it.
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open && pinned?.id !== open) {
      const arrived = pinFor(items, open);
      setPinned(arrived);
      if (arrived) setTile(arrived.section);
      setBring((before) => before + 1);
    }
  }

  const column = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = column.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= SIDE_BY_SIDE_FROM));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // A row the user clicked is already under the pointer. One opened from anywhere else is brought into view.
  const openRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    openRow.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [bring]);

  const cases = useMemo(() => items.map((item) => item.agentCase), [items]);
  const due = useMemo(() => comingUp(cases, records, state.messages).slice(0, COMING_UP_SHOWN), [cases, records, state.messages]);
  const feed = useMemo(() => buildFeed(cases).slice(0, ACTIVITY_SHOWN), [cases]);

  const pin = pinned && pinned.id === open ? pinned : null;
  const counts = countItems(items);
  const list = listFor(items, tile, pin);
  const groups = tile === 'needs' ? groupByKind(list, pin) : [];
  const needsOrder = groups.flatMap((group) => group.list);

  const choose = (section: Section) => {
    if (section === tile) return;
    setTile(section);
    setPinned(null);
    onOpen(null);
  };
  const toggle = (item: Item) => {
    if (open === item.id) {
      setPinned(null);
      onOpen(null);
      return;
    }
    setPinned(pinFor(items, item.id));
    onOpen(item.id);
  };
  const openRecord = (recordId: string) => {
    const arriving = open === recordId ? pin : pinFor(items, recordId);
    if (!arriving) return;
    setTile(arriving.section);
    setPinned(arriving);
    setBring((before) => before + 1);
    onOpen(recordId);
  };

  const rows = (shown: Item[]) => (
    <ul className={`flex flex-col divide-y divide-outline overflow-hidden ${CARD}`}>
      {shown.map((item, index) => {
        const isOpen = open === item.id;
        const next = isOpen && pin?.section === 'needs' && item.section !== 'needs' ? nextAfter(needsOrder, item.id) : null;
        // The first row of a group is brought into view with the group's heading above it.
        return (
          <li key={item.id} ref={isOpen ? openRow : undefined} className={`@container ${index === 0 ? 'scroll-mt-10' : 'scroll-mt-2'}`}>
            <ItemRow item={item} open={isOpen} onClick={() => toggle(item)} />
            {isOpen && (
              <div className="flex flex-col gap-4 border-t border-outline bg-[#fafbff] px-4 py-4">
                <ItemDetail item={item} onOpenRequest={() => onOpenRequest(item.id)} stacked={!wide} />
                {next && (
                  <button type="button" onClick={() => openRecord(next.id)} className={`${SECONDARY} self-end`}>
                    Next: {next.record.patient.name}
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  const heading = (label: string, count: number) => (
    <h2 className="px-1 text-[13px] font-medium leading-5 text-text-primary">
      {label} {count > 0 && <span className="font-normal tabular-nums text-text-secondary">{count}</span>}
    </h2>
  );

  return (
    <Page>
      <AgentHeader items={items} onOpenTable={onOpenTable} onOpenRecord={openRecord} />
      {/* A size container, so the side column can stay within the visible height while it sticks. */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#fafafb] [container-type:size]">
        <div className="mx-auto flex w-full max-w-[1232px] flex-col gap-6 px-4 py-6">
          <Connections items={items} onOpenRecord={openRecord} />

          <div role="group" aria-label="Show" className="grid grid-cols-4 gap-3">
            {TILES.map((entry) => {
              const chosen = tile === entry.id;
              const count = counts[entry.id];
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => choose(entry.id)}
                  className={`flex min-w-0 flex-col gap-0.5 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    chosen ? 'border-primary bg-white shadow-[inset_0_0_0_1px_var(--color-primary)]' : 'border-outline bg-white hover:border-black/25'
                  }`}
                >
                  <span className="flex items-baseline gap-2">
                    <span
                      className={`text-[28px] font-medium leading-9 tabular-nums ${
                        entry.id === 'needs' && count > 0 ? 'text-primary' : 'text-text-primary'
                      }`}
                    >
                      {count}
                    </span>
                    <span className="truncate text-sm font-medium leading-5 text-text-primary">{entry.label}</span>
                  </span>
                  <span className="text-[13px] leading-5 text-text-secondary">{tileDetail(entry.id, items)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-5">
            <div ref={column} className="flex min-w-0 flex-1 flex-col gap-5">
              {tile === 'needs' ? (
                groups.length === 0 ? (
                  <div className={CARD}>
                    <CaughtUp items={items} />
                  </div>
                ) : (
                  groups.map((group) => (
                    <section key={group.kind} aria-label={KIND_INFO[group.kind].label} className="flex flex-col gap-2">
                      {heading(KIND_INFO[group.kind].label, group.waiting)}
                      {rows(group.list)}
                    </section>
                  ))
                )
              ) : (
                <section aria-label={TILES.find((entry) => entry.id === tile)?.label}>
                  {list.length === 0 ? (
                    <p className={`px-4 py-8 text-center text-[13px] leading-5 text-text-secondary ${CARD}`}>{EMPTY_LIST[tile]}</p>
                  ) : (
                    rows(list)
                  )}
                </section>
              )}
            </div>

            <aside aria-label="Coming up and recent activity" className="sticky top-6 flex max-h-[calc(100cqh-3rem)] w-[320px] shrink-0 flex-col gap-4 overflow-y-auto">
              <ComingUp due={due} open={open} onOpenRecord={openRecord} />
              <RecentActivity feed={feed} onOpenRecord={openRecord} onSeeAll={() => setActivity(true)} />
            </aside>
          </div>
        </div>
      </div>
      {activity && (
        <ActivityLog
          items={items}
          onClose={() => setActivity(false)}
          onOpenRecord={(recordId) => {
            setActivity(false);
            openRecord(recordId);
          }}
        />
      )}
    </Page>
  );
}
