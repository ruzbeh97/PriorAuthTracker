import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, ChevronDown } from 'lucide-react';
import { CriteriaList } from '../agent/AgentCasePanel';
import { useAgent } from '../agent/agentStore';
import type { ChipTone } from '../agent/scripts';
import { AgentChip } from '../agent/ui';
import AgentChat from '../agent2/AgentChat';
import { plural } from '../agent5/model';
import Standing from '../agent5/Standing';
import Decide, { PRIMARY, SECONDARY } from './Decide';
import { TABS, inOneVoice, listOf, nextInList, tabOf, viewOf, type InboxView, type Tab } from './InboxHomeModel';
import { chipOf, countItems, headlineOf, inSection, nextNeeding, nextOf, statusOf, subtitleOf, type Item } from './model';
import { AgentHeader, CaughtUp, Connections, LINK, Page, type HomeProps } from './parts';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary/60';

/** The chip's colours as plain text, so a long inbox stays quiet. */
const TONE_TEXT: Record<ChipTone, string> = {
  primary: 'text-primary',
  danger: 'text-[#b3261e]',
  working: 'text-text-secondary',
  waiting: 'text-[#8a5a00]',
  success: 'text-[#256b2a]',
  neutral: 'text-text-secondary',
};

function typingIn(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function Entry({
  item,
  selected,
  settled,
  heading,
  onSelect,
}: {
  item: Item;
  selected: boolean;
  /** True once the request has moved on from the list it is shown in. */
  settled: boolean;
  /** A label above the entry, where the list changes from one kind of request to another. */
  heading?: string;
  onSelect: () => void;
}) {
  const chip = chipOf(item);
  const waiting = item.section === 'needs';
  return (
    <li>
      {heading && <p className="px-4 pb-1 pt-4 text-xs font-medium text-text-secondary">{heading}</p>}
      <button
        type="button"
        data-entry={item.id}
        aria-current={selected ? 'true' : undefined}
        onClick={onSelect}
        className={`flex w-full items-start gap-2.5 py-2.5 pl-4 pr-3 text-left transition-colors ${FOCUS} focus-visible:ring-inset ${
          selected ? 'bg-[#eef1fe] shadow-[inset_2px_0_0_var(--color-primary)]' : 'hover:bg-[#f5f6fa]'
        }`}
      >
        <span className="flex h-5 w-3 shrink-0 items-center justify-center" aria-hidden="true">
          {waiting ? (
            <span className="h-2 w-2 rounded-full bg-primary" />
          ) : settled ? (
            <Check className="h-3.5 w-3.5 text-[#256b2a]" strokeWidth={2.5} />
          ) : null}
        </span>
        <span className={`flex min-w-0 flex-1 flex-col gap-0.5 ${settled ? 'opacity-55' : ''}`}>
          <span className="flex items-center gap-2">
            <span className={`min-w-0 flex-1 truncate text-sm leading-5 text-text-primary ${waiting ? 'font-semibold' : ''}`}>
              {item.record.patient.name}
            </span>
            <span className={`shrink-0 text-xs leading-5 ${TONE_TEXT[chip.tone]}`}>{chip.label}</span>
          </span>
          <span className="line-clamp-2 text-[13px] leading-[18px] text-text-secondary">
            {settled && <span className="sr-only">Dealt with. </span>}
            {headlineOf(item)}
          </span>
        </span>
      </button>
    </li>
  );
}

function Criteria({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const met = item.criteria.filter((entry) => entry.met).length;
  if (item.criteria.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((before) => !before)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1 self-start rounded ${LINK} ${FOCUS}`}
      >
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? '' : '-rotate-90'}`} strokeWidth={2} />
        {item.agentCase.snapshot.payerName} criteria ({met} of {item.criteria.length} met)
      </button>
      {open && (
        <div className="rounded-lg border border-outline bg-white p-3">
          <CriteriaList agentCase={item.agentCase} />
        </div>
      )}
    </div>
  );
}

/** The agent's last turn in a thread: what it found, and the decision it is waiting for or what happens next. */
function Ask({
  item,
  next,
  decided,
  onNext,
}: {
  item: Item;
  next: Item | null;
  /** True when the authorizer has just dealt with this request, which makes moving on the main thing to do. */
  decided: boolean;
  onNext: (id: string) => void;
}) {
  const { state, level } = useAgent();
  const waiting = item.section === 'needs';
  return (
    <div className="@container mt-1 max-w-[880px] rounded-xl border border-outline bg-white p-4">
      <div className="flex flex-col gap-4 @min-[700px]:flex-row @min-[700px]:gap-5">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Standing row={item} criteria={item.criteria} plain />
          <Criteria item={item} />
        </div>
        <div className="flex min-w-0 flex-col gap-2 border-t border-outline pt-3 @min-[700px]:w-[320px] @min-[700px]:shrink-0 @min-[700px]:border-l @min-[700px]:border-t-0 @min-[700px]:pl-5 @min-[700px]:pt-0">
          <p className="text-xs font-medium text-text-secondary">{waiting ? 'Your decision' : 'What happens next'}</p>
          {/* For an active approval the decision below already says the same thing. */}
          {!waiting && item.section !== 'watching' && <p className="text-[13px] leading-5 text-text-primary">{nextOf(item, state.setup, level)}</p>}
          <Decide item={item} />
          {!waiting &&
            (next ? (
              <button type="button" onClick={() => onNext(next.id)} className={`${decided ? PRIMARY : SECONDARY} mt-2 max-w-full self-start ${FOCUS} ring-offset-2`}>
                <span className="min-w-0 truncate">Next: {next.record.patient.name}</span>
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} />
              </button>
            ) : (
              <p className="mt-1 text-[13px] leading-5 text-text-secondary">Nothing else needs you.</p>
            ))}
        </div>
      </div>
    </div>
  );
}

function Thread({
  item,
  next,
  decided,
  onNext,
  onOpenRequest,
}: {
  item: Item;
  next: Item | null;
  decided: boolean;
  onNext: (id: string) => void;
  onOpenRequest: () => void;
}) {
  const chip = chipOf(item);
  return (
    <section aria-label={`Thread about ${item.record.patient.name}`} className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
      <header className="flex shrink-0 items-center gap-4 border-b border-outline px-5 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="min-w-0 truncate text-base font-medium leading-6 text-text-primary">{item.record.patient.name}</h2>
            <AgentChip label={chip.label} tone={chip.tone} />
          </div>
          <p className="truncate text-[13px] leading-5 text-text-secondary">{subtitleOf(item)}</p>
        </div>
        <button
          type="button"
          onClick={onOpenRequest}
          title="The request's own page, with every chart file, the agent's browser, and the chat"
          className={`inline-flex shrink-0 items-center gap-0.5 rounded ${LINK} ${FOCUS}`}
        >
          Open the full request
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </header>
      <AgentChat agentCase={inOneVoice(item.agentCase)} decision={<Ask item={item} next={next} decided={decided} onNext={onNext} />} />
    </section>
  );
}

/**
 * 7.6: an inbox of requests on the left, and the open request's thread with the agent on the right.
 * Each thread ends with the agent's question and the buttons that answer it.
 */
export default function InboxHome({ items, open, onOpen, onOpenRequest, onOpenTable }: HomeProps) {
  const openItem = items.find((item) => item.id === open) ?? null;
  const [view, setView] = useState<InboxView>(() => viewOf(openItem ? tabOf(openItem) : 'needs', items));
  const inbox = useRef<HTMLUListElement>(null);

  const list = listOf(view, items);
  const counts = countItems(items);
  const tabCount: Record<Tab, number> = { needs: counts.needs, progress: counts.progress, done: counts.done + counts.watching };
  const first = inSection(items, 'needs')[0] ?? null;
  const selected = openItem ?? first;
  const selectedId = selected?.id ?? null;

  // A request opened from somewhere else, such as the activity log or a toast, brings its list with it.
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (openItem && !list.some((item) => item.id === openItem.id)) setView(viewOf(tabOf(openItem), items));
  }

  // The first request is opened for the authorizer, and remembered, so deciding it does not swap the thread.
  const unremembered = openItem ? null : selectedId;
  useEffect(() => {
    if (unremembered) onOpen(unremembered);
  }, [unremembered, onOpen]);

  useEffect(() => {
    if (!selectedId) return;
    inbox.current?.querySelector(`[data-entry="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, view]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || typingIn(event.target)) return;
      if (document.querySelector('[aria-modal="true"], [role="dialog"]')) return;
      const inList = event.target instanceof Node && !!inbox.current?.contains(event.target);
      const key = event.key.toLowerCase();
      const step = key === 'j' || (inList && key === 'arrowdown') ? 1 : key === 'k' || (inList && key === 'arrowup') ? -1 : 0;
      if (step === 0 || list.length === 0) return;
      const index = list.findIndex((item) => item.id === selectedId);
      const to = list[index === -1 ? 0 : Math.min(list.length - 1, Math.max(0, index + step))];
      event.preventDefault();
      onOpen(to.id);
      if (inList) inbox.current?.querySelector<HTMLElement>(`[data-entry="${CSS.escape(to.id)}"]`)?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const next = selected ? (nextInList(list, selected.id) ?? nextNeeding(items, selected.id)) : null;
  const decided = !!selected && view.tab === 'needs' && selected.section !== 'needs' && view.ids.includes(selected.id);

  return (
    <Page>
      <AgentHeader
        items={items}
        status={counts.needs > 0 ? `${plural(counts.needs, 'needs', 'need')} you. ${statusOf(items)}` : undefined}
        onOpenTable={onOpenTable}
        onOpenRecord={onOpen}
      />
      <div className="shrink-0 empty:hidden [&>ul]:grid [&>ul]:grid-cols-[repeat(auto-fit,minmax(440px,1fr))] [&>ul]:border-b [&>ul]:border-outline [&>ul]:bg-[#fafafb] [&>ul]:px-4 [&>ul]:py-2.5">
        <Connections items={items} onOpenRecord={onOpen} />
      </div>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Inbox" className="flex w-[360px] shrink-0 flex-col border-r border-outline bg-[#fafafb]">
          <div className="shrink-0 px-3 pb-2 pt-3">
            <div role="tablist" aria-label="Which requests to list" className="flex h-9 items-center rounded-full bg-[#eceef6] p-1">
              {TABS.map((tab) => {
                const active = view.tab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setView(viewOf(tab.id, items))}
                    className={`inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-medium transition-colors ${FOCUS} ${
                      active ? 'bg-white text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`tabular-nums ${active && tab.id === 'needs' && tabCount.needs > 0 ? 'text-primary' : 'font-normal text-text-secondary'}`}>
                      {tabCount[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {list.length === 0 ? (
            <p className="min-h-0 flex-1 px-5 py-6 text-[13px] leading-5 text-text-secondary">{TABS.find((tab) => tab.id === view.tab)?.empty}</p>
          ) : (
            <ul key={view.tab} ref={inbox} className="flex min-h-0 flex-1 flex-col divide-y divide-outline/70 overflow-y-auto">
              {list.map((item, index) => {
                const settled = tabOf(item) !== view.tab && item.section !== 'needs';
                const approvals = view.tab === 'done' && item.section === 'watching' && list[index - 1]?.section !== 'watching';
                return (
                  <Entry
                    key={item.id}
                    item={item}
                    selected={item.id === selectedId}
                    settled={settled}
                    heading={approvals ? 'Active approvals' : undefined}
                    onSelect={() => onOpen(item.id)}
                  />
                );
              })}
            </ul>
          )}
          {list.length > 1 && (
            <p className="shrink-0 border-t border-outline px-4 py-1.5 text-[11px] leading-4 text-text-secondary">
              Press J or K to move through the list.
            </p>
          )}
        </nav>
        {selected ? (
          <Thread key={selected.id} item={selected} next={next} decided={decided} onNext={onOpen} onOpenRequest={() => onOpenRequest(selected.id)} />
        ) : (
          <div className="flex min-w-0 flex-1 items-center justify-center bg-white">
            <CaughtUp items={items} />
          </div>
        )}
      </div>
    </Page>
  );
}
