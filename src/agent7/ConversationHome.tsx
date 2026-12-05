import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUp, ChevronDown, ChevronUp, History, Settings } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { AgentChip } from '../agent/ui';
import { keepThread, recallThread } from './ConversationHomeMemory';
import { AgentViewSwitch } from '../agent3/AgentDashboard';
import type { Urgency } from '../agent3/alerts';
import {
  THINK_MS,
  append,
  appendUser,
  focusOf,
  followUp,
  followUpDue,
  intentOf,
  latestCard,
  openedReply,
  openingThread,
  replyTo,
  suggestionLabel,
  type DueLine,
  type Intent,
  type LogLine,
  type Message,
  type Part,
  type Suggestion,
  type World,
} from './ConversationHomeScript';
import Decide, { SECONDARY } from './Decide';
import { chipOf, headlineOf, nextOf, subtitleOf, type Item } from './model';
import { ActivityLog, CARD, CaughtUp, Connections, Evidence, ItemRow, LINK, Mark, Page, type HomeProps } from './parts';
import { AGENT_HOME } from './view';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary/50';
const HEADER_BUTTON = `inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-black/5 hover:text-text-primary ${FOCUS}`;
const SAY = 'text-sm leading-6 text-text-primary';
const LINE = `flex w-full items-baseline gap-3 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-5 ${FOCUS}`;
const ROWS_SHOWN = 6;

const DUE_TONE: Record<Urgency, string> = {
  late: 'text-[#b3261e]',
  day: 'text-[#b3261e]',
  soon: 'text-[#8a5a00]',
  later: 'text-text-secondary',
};

/** What the pieces of a message can do: bring up a request, or open something outside the conversation. */
interface Handlers {
  onPick: (item: Item) => void;
  onRun: (run: 'activity' | 'table' | 'settings') => void;
  onOpenRequest: (recordId: string) => void;
}

/** A request the agent has brought up. It reads the request as it is now, so deciding it changes the card in place. */
function RequestCard({
  item,
  expanded,
  onToggle,
  onOpenRequest,
}: {
  item: Item;
  expanded: boolean;
  onToggle: () => void;
  onOpenRequest: () => void;
}) {
  const { state, level } = useAgent();
  const chip = chipOf(item);
  const name = item.record.patient.name;
  const needs = item.section === 'needs';

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={false}
        aria-label={`${name}, ${chip.label}. Show the request again`}
        className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#f7f8fc] ${CARD} ${FOCUS}`}
      >
        <span className="shrink-0 text-sm font-medium leading-5 text-text-primary">{name}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] leading-5 text-text-secondary">
          {needs ? headlineOf(item) : nextOf(item, state.setup, level)}
        </span>
        <AgentChip label={chip.label} tone={chip.tone} />
        <ChevronDown className="h-4 w-4 shrink-0 text-text-secondary" strokeWidth={2} />
      </button>
    );
  }

  return (
    <article aria-label={`${name}, ${chip.label}`} className={`@container flex flex-col overflow-hidden ${CARD}`}>
      <header className="flex items-center gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="text-[15px] font-medium leading-5 text-text-primary">{name}</h2>
          <p className="truncate text-[13px] leading-5 text-text-secondary">{subtitleOf(item)}</p>
        </div>
        <AgentChip label={chip.label} tone={chip.tone} />
        <button
          type="button"
          onClick={onToggle}
          aria-expanded
          aria-label={`Collapse ${name}'s request`}
          title="Collapse"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-black/5 hover:text-text-primary ${FOCUS}`}
        >
          <ChevronUp className="h-4 w-4" strokeWidth={2} />
        </button>
      </header>
      <div className="flex flex-col gap-2 border-t border-outline bg-[#fafbff] px-4 py-4">
        <p className="text-xs font-medium text-text-secondary">{needs ? 'Your decision' : 'What happens next'}</p>
        {!needs && <p className="text-[13px] leading-5 text-text-primary">{nextOf(item, state.setup, level)}</p>}
        <Decide item={item} />
      </div>
      <div className="border-t border-outline px-4 py-4">
        <Evidence item={item} onOpenRequest={onOpenRequest} />
      </div>
    </article>
  );
}

function Rows({ list, onPick }: { list: Item[]; onPick: (item: Item) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, ROWS_SHOWN);
  return (
    <div className="flex flex-col items-start gap-2">
      <ul className={`flex w-full flex-col divide-y divide-outline overflow-hidden ${CARD}`}>
        {shown.map((item) => (
          <li key={item.id}>
            <ItemRow item={item} onClick={() => onPick(item)} />
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className={`rounded ${LINK} ${FOCUS}`}>
          Show all {list.length}
        </button>
      )}
    </div>
  );
}

function Log({ lines, find, onPick }: { lines: LogLine[]; find: (id: string) => Item | undefined; onPick: (item: Item) => void }) {
  return (
    <ol className="-mx-2.5 flex flex-col">
      {lines.map((line, index) => {
        const item = line.recordId ? find(line.recordId) : undefined;
        const body = (
          <>
            <span className="min-w-0 flex-1 truncate text-text-primary">{line.text}</span>
            <span className="max-w-[40%] shrink-0 truncate text-text-secondary">{line.who}</span>
            <span className="w-[68px] shrink-0 text-right tabular-nums text-text-secondary">{line.when}</span>
          </>
        );
        return (
          <li key={line.id} className="flex flex-col">
            {(index === 0 || line.day !== lines[index - 1].day) && (
              <p className={`px-2.5 pb-1 text-xs font-medium text-text-secondary ${index === 0 ? '' : 'pt-3'}`}>{line.day}</p>
            )}
            {item ? (
              <button type="button" onClick={() => onPick(item)} title={line.text} className={`${LINE} transition-colors hover:bg-black/[0.04]`}>
                {body}
              </button>
            ) : (
              <div title={line.text} className={LINE}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Due({ lines, find, onPick }: { lines: DueLine[]; find: (id: string) => Item | undefined; onPick: (item: Item) => void }) {
  return (
    <ul className="-mx-2.5 flex flex-col">
      {lines.map((line) => {
        const item = find(line.recordId);
        return (
          <li key={line.id}>
            <button
              type="button"
              disabled={!item}
              onClick={() => item && onPick(item)}
              title={line.headline}
              className={`${LINE} transition-colors hover:bg-black/[0.04]`}
            >
              <span className={`w-[88px] shrink-0 font-medium ${DUE_TONE[line.urgency]}`}>{line.when}</span>
              <span className="shrink-0 font-medium text-text-primary">{line.patient}</span>
              <span className="min-w-0 flex-1 truncate text-text-secondary">{line.headline}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 self-center text-text-secondary" strokeWidth={2} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Parts({
  parts,
  items,
  find,
  cardExpanded,
  onToggleCard,
  handlers,
}: {
  parts: Part[];
  items: Item[];
  find: (id: string) => Item | undefined;
  cardExpanded: boolean;
  onToggleCard: () => void;
  handlers: Handlers;
}) {
  return parts.map((part, index) => {
    switch (part.type) {
      case 'text':
        return (
          <p key={index} className={SAY}>
            {part.text}
          </p>
        );
      case 'card': {
        const item = find(part.id);
        return item ? (
          <RequestCard
            key={index}
            item={item}
            expanded={cardExpanded}
            onToggle={onToggleCard}
            onOpenRequest={() => handlers.onOpenRequest(item.id)}
          />
        ) : (
          <p key={index} className="text-[13px] leading-5 text-text-secondary">
            This request is no longer with the agent.
          </p>
        );
      }
      case 'rows':
        return <Rows key={index} list={part.ids.flatMap((id) => find(id) ?? [])} onPick={handlers.onPick} />;
      case 'log':
        return <Log key={index} lines={part.lines} find={find} onPick={handlers.onPick} />;
      case 'due':
        return <Due key={index} lines={part.lines} find={find} onPick={handlers.onPick} />;
      case 'button':
        return (
          <button key={index} type="button" onClick={() => handlers.onRun(part.run)} className={`${SECONDARY} self-start ${FOCUS}`}>
            {part.label}
          </button>
        );
      case 'connections':
        return (
          <Connections
            key={index}
            items={items}
            onOpenRecord={(recordId) => {
              const item = find(recordId);
              if (item) handlers.onPick(item);
            }}
          />
        );
      default:
        return (
          <div key={index} className={CARD}>
            <CaughtUp items={items} />
          </div>
        );
    }
  });
}

function Thinking({ continues }: { continues: boolean }) {
  return (
    <div role="status" className={`flex items-center gap-3 ${continues ? '-mt-2' : ''}`}>
      <span className={continues ? 'invisible' : ''}>
        <Mark size={24} live />
      </span>
      <span className="sr-only">The agent is thinking</span>
      <span aria-hidden="true" className="flex items-center gap-1">
        {[0, 150, 300].map((delay) => (
          <span key={delay} style={{ animationDelay: `${delay}ms` }} className="h-1.5 w-1.5 animate-pulse rounded-full bg-text-secondary" />
        ))}
      </span>
    </div>
  );
}

/**
 * 7.5: the whole product is one conversation with the agent. It opens with the day in a sentence, brings
 * each decision into the thread as a card, and answers a few plain questions from the requests it holds.
 */
export default function ConversationHome({ items, records, open, onOpen, onOpenRequest, onOpenTable }: HomeProps) {
  const { state, level, actions } = useAgent();
  const world: World = useMemo(
    () => ({ items, records, messages: state.messages, setup: state.setup, level }),
    [items, records, state.messages, state.setup, level],
  );
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const find = (id: string) => byId.get(id);

  const [thread, setThread] = useState<Message[]>(() => recallThread() ?? openingThread(world, open));
  useEffect(() => keepThread(thread), [thread]);
  const [pending, setPending] = useState<Intent | null>(null);
  const [draft, setDraft] = useState('');
  const [activity, setActivity] = useState(false);
  /** Cards the authorizer opened or closed by hand, by message. Otherwise only the latest card is open. */
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // A request opened from outside the conversation, such as from a notification, is brought into it.
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    const item = open ? byId.get(open) : undefined;
    if (item && latestCard(thread)?.id !== item.id) setThread((before) => append(before, openedReply(item)));
  }

  const count = thread.length;
  const shown = latestCard(thread);
  const due = pending ? null : followUpDue(focusOf(thread), items);
  const thinking = pending !== null || due !== null;
  const working = items.some((item) => item.holder === 'agent');

  const answer = useEffectEvent((intent: Intent) => {
    const reply = replyTo(intent, world, thread);
    setThread((before) => append(before, reply));
    setPending(null);
    if (reply.open) onOpen(reply.open);
    if (reply.run === 'table') onOpenTable();
    if (reply.run === 'settings') actions.openSetup(0);
  });
  useEffect(() => {
    if (!pending) return;
    const handle = window.setTimeout(() => answer(pending), THINK_MS);
    return () => window.clearTimeout(handle);
  }, [pending]);

  const follow = useEffectEvent(() => {
    const focus = focusOf(thread);
    const reply = focus ? followUp(focus, world) : null;
    if (reply) setThread((before) => append(before, reply));
  });
  useEffect(() => {
    if (!due) return;
    const handle = window.setTimeout(() => follow(), THINK_MS);
    return () => window.clearTimeout(handle);
  }, [due, count]);

  // A long reply, such as a card, is read from its top, under the words that asked for it.
  // Anything shorter is brought to the bottom of the view.
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const last = node.querySelector<HTMLElement>('[data-latest]');
    const asked = node.querySelector<HTMLElement>('[data-asked]');
    const fromTop = last !== null && !thinking && last.offsetHeight > node.clientHeight - 120;
    node.scrollTo({ top: fromTop ? (asked ?? last).offsetTop - 16 : node.scrollHeight, behavior: 'smooth' });
  }, [count, thinking]);

  const ask = (intent: Intent, said: string) => {
    if (pending) return;
    setThread((before) => appendUser(before, said));
    setPending(intent);
  };
  const send = () => {
    const said = draft.trim();
    if (!said || pending) return;
    ask(intentOf(said, world), said);
    setDraft('');
    if (box.current) box.current.style.height = 'auto';
  };
  const grow = () => {
    const area = box.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, 144)}px`;
  };

  const handlers: Handlers = {
    onPick: (item) => ask({ kind: 'card', id: item.id }, item.record.patient.name),
    onRun: (run) => {
      if (run === 'activity') setActivity(true);
      else if (run === 'table') onOpenTable();
      else actions.openSetup(0);
    },
    onOpenRequest,
  };

  const chipsFor = (chips: Suggestion[]) =>
    chips.flatMap((chip) => {
      const label = suggestionLabel(chip, items, thread);
      return label ? [{ chip, label }] : [];
    });

  return (
    <Page>
      <div className="flex min-h-0 flex-1 flex-col bg-[#fafafb]">
        <header className="flex h-[52px] shrink-0 items-center gap-2 px-4">
          <Mark size={22} live={working} />
          <h1 className="min-w-0 flex-1 truncate pl-1 text-[15px] font-medium text-text-primary">Authorization agent</h1>
          <AgentViewSwitch view="agents" home={AGENT_HOME} onChange={(to) => to === 'table' && onOpenTable()} />
          <button type="button" onClick={() => setActivity(true)} className={HEADER_BUTTON}>
            <History className="h-4 w-4" strokeWidth={1.75} />
            Activity
          </button>
          <button
            type="button"
            onClick={() => actions.openSetup(0)}
            aria-label="Agent settings"
            title="Agent settings"
            className={`${HEADER_BUTTON} w-8 justify-center px-0`}
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>

        <div className="relative flex min-h-0 flex-1 flex-col">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-4 bg-linear-to-b from-[#fafafb] to-transparent" />
          <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto">
            <div role="log" aria-label="Conversation with the agent" className="mx-auto flex w-full max-w-[820px] flex-col gap-6 px-6 pb-8 pt-6">
              {thread.map((message, index) => {
                const latest = index === count - 1;
                if (message.from === 'user') {
                  return (
                    <div
                      key={message.id}
                      data-latest={latest || undefined}
                      data-asked={index === count - 2 || undefined}
                      className="flex justify-end pl-16"
                    >
                      <p className="whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#eceef6] px-4 py-2 text-sm leading-6 text-text-primary">
                        {message.text}
                      </p>
                    </div>
                  );
                }
                const chips = latest && !thinking ? chipsFor(message.chips) : [];
                const continues = index > 0 && thread[index - 1].from === 'agent' && !message.parts.some((part) => part.type === 'card');
                return (
                  <div key={message.id} data-latest={latest || undefined} className={`flex items-start gap-3 ${continues ? '-mt-2' : ''}`}>
                    <span className={`mt-0.5 shrink-0 ${continues ? 'invisible' : ''}`}>
                      <Mark size={24} />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-3">
                      <Parts
                        parts={message.parts}
                        items={items}
                        find={find}
                        cardExpanded={toggled[message.id] ?? shown?.messageId === message.id}
                        onToggleCard={() =>
                          setToggled((before) => ({ ...before, [message.id]: !(before[message.id] ?? shown?.messageId === message.id) }))
                        }
                        handlers={handlers}
                      />
                      {chips.length > 0 && (
                        <div role="group" aria-label="Suggestions" className="flex flex-wrap items-center gap-2 pt-1">
                          {chips.map(({ chip, label }) => {
                            const onward = chip.intent.kind === 'next' && label.startsWith('Next');
                            return (
                              <button
                                key={label}
                                type="button"
                                onClick={() => ask(chip.intent, label)}
                                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${FOCUS} ${
                                  onward
                                    ? 'border-primary bg-primary text-white hover:bg-primary-hover'
                                    : 'border-black/10 bg-white text-text-primary hover:border-primary/40 hover:bg-[#f3f5ff]'
                                }`}
                              >
                                {label}
                                {onward && <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {thinking && <Thinking continues={thread.at(-1)?.from === 'agent'} />}
            </div>
          </div>
        </div>

        <div className="relative shrink-0 px-6 pb-4 pt-1">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-6 h-6 bg-linear-to-t from-[#fafafb] to-transparent" />
          <div className="mx-auto flex w-full max-w-[820px] flex-col gap-1.5">
            <div className="flex items-end gap-2 rounded-[24px] border border-black/10 bg-white py-2 pl-5 pr-2 shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition-colors focus-within:border-primary">
              <textarea
                ref={box}
                rows={1}
                autoFocus
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  grow();
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    send();
                  }
                }}
                aria-label="Message the agent"
                placeholder="Ask the agent, or say what to do next"
                className="max-h-36 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-sm leading-6 text-text-primary outline-none placeholder:text-text-secondary"
              />
              <button
                type="button"
                onClick={send}
                disabled={draft.trim() === '' || pending !== null}
                aria-label="Send"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover disabled:bg-black/10 disabled:text-black/40 ${FOCUS}`}
              >
                <ArrowUp className="h-4 w-4" strokeWidth={2.25} />
              </button>
            </div>
            <p className="text-center text-xs leading-4 text-text-secondary">
              Prototype: the agent answers from a short script. All patients are made up.
            </p>
          </div>
        </div>
      </div>

      {activity && (
        <ActivityLog
          items={items}
          onClose={() => setActivity(false)}
          onOpenRecord={(recordId) => {
            setActivity(false);
            const item = byId.get(recordId);
            if (item) handlers.onPick(item);
          }}
        />
      )}
    </Page>
  );
}
