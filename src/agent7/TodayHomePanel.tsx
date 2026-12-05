import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUp, History } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import type { DueItem, Urgency } from '../agent3/alerts';
import AgentChat from '../agent2/AgentChat';
import { SECONDARY } from './Decide';
import { nextOf, subtitleOf, type Item } from './model';
import { Mark } from './parts';
import { SUGGESTIONS, greeting, replyTo, type Reply, type ReplyLine } from './TodayHomeReplies';

type Message = { id: number; from: 'user'; text: string } | { id: number; from: 'agent'; reply: Reply };

/** Long enough to read as the agent thinking, short enough not to be waited on. */
const THINKING_MS = 450;

const SMALL = `${SECONDARY} h-8 px-3.5 text-[13px]`;

const TAG_TONE: Record<Urgency, string> = {
  late: 'text-[#b3261e]',
  day: 'text-[#b3261e]',
  soon: 'text-[#8a5a00]',
  later: 'text-text-secondary',
};

function AgentSays({ live = false, children }: { live?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 shrink-0">
        <Mark size={20} live={live} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">{children}</div>
    </div>
  );
}

function Line({ line, onOpen }: { line: ReplyLine; onOpen: (recordId: string) => void }) {
  const body = (
    <>
      <span className="flex items-baseline gap-2">
        {line.title && <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-text-primary">{line.title}</span>}
        {line.title && line.tag && <span className={`shrink-0 text-xs leading-5 ${TAG_TONE[line.tone ?? 'later']}`}>{line.tag}</span>}
      </span>
      <span className={`text-[13px] leading-5 ${line.title ? 'text-text-secondary' : 'text-text-primary'}`}>{line.text}</span>
      {!line.title && line.tag && <span className="text-xs leading-4 text-text-secondary">{line.tag}</span>}
    </>
  );
  if (!line.recordId) return <li className="flex flex-col py-1.5">{body}</li>;
  const { recordId } = line;
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(recordId)}
        aria-label={`Open ${line.title ?? 'the request'}: ${line.text}`}
        className="-mx-2 flex w-[calc(100%+1rem)] flex-col rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#f3f5ff]"
      >
        {body}
      </button>
    </li>
  );
}

function AgentReply({ reply, onOpen, onActivity }: { reply: Reply; onOpen: (recordId: string) => void; onActivity: () => void }) {
  const { open } = reply;
  return (
    <AgentSays>
      <div className="flex flex-col gap-1.5">
        {reply.say.map((text) => (
          <p key={text} className="text-sm leading-6 text-text-primary">
            {text}
          </p>
        ))}
      </div>
      {reply.lines && (
        <ul className="flex flex-col divide-y divide-outline border-y border-outline">
          {reply.lines.map((line) => (
            <Line key={line.id} line={line} onOpen={onOpen} />
          ))}
        </ul>
      )}
      {(open || reply.activity) && (
        <div className="flex flex-wrap gap-2">
          {open && (
            <button type="button" onClick={() => onOpen(open.recordId)} className={`${SMALL} max-w-full`}>
              <span className="truncate">{open.label}</span>
            </button>
          )}
          {reply.activity && (
            <button type="button" onClick={onActivity} className={SMALL}>
              <History className="h-4 w-4" strokeWidth={1.75} />
              See all activity
            </button>
          )}
        </div>
      )}
    </AgentSays>
  );
}

function Composer({ disabled, onSend }: { disabled: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const canSend = text.trim().length > 0 && !disabled;
  const send = () => {
    if (!canSend) return;
    onSend(text);
    setText('');
  };
  return (
    <div className="shrink-0 px-3 pb-3 pt-1">
      <div className="flex items-end gap-1 rounded-2xl border border-outline bg-white py-1.5 pl-3 pr-1.5 transition-colors focus-within:border-primary">
        <textarea
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          aria-label="Ask the agent about today"
          placeholder="Ask about today, or name a patient"
          className="max-h-[96px] min-h-8 flex-1 resize-none bg-transparent py-1.5 text-sm leading-5 text-text-primary outline-none [field-sizing:content] placeholder:text-text-secondary"
        />
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          aria-label="Send"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover disabled:bg-black/10 disabled:text-text-secondary"
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}

/**
 * The agent, beside the day's list. With no request in front of the authorizer it talks about the day;
 * with one open in the list it is that request's thread.
 */
export default function TodayHomePanel({
  items,
  due,
  openItem,
  thread,
  onBack,
  onThread,
  onOpenRecord,
  onActivity,
}: {
  items: Item[];
  due: DueItem[];
  /** The request open in the list. */
  openItem: Item | null;
  /** True when the panel shows the open request's thread instead of the day. */
  thread: boolean;
  onBack: () => void;
  onThread: () => void;
  /** Opens a request in the list from the day's chat, which stays where it is. */
  onOpenRecord: (recordId: string) => void;
  onActivity: () => void;
}) {
  const { state, level } = useAgent();
  const [messages, setMessages] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const showThread = thread && openItem !== null;

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length, thinking, showThread]);

  const ask = (text: string) => {
    const said = text.trim();
    if (!said || thinking) return;
    const reply = replyTo(said, { items, due, open: openItem?.id ?? null });
    setMessages((before) => [...before, { id: before.length, from: 'user', text: said }]);
    setThinking(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setMessages((before) => [...before, { id: before.length, from: 'agent', reply }]);
      setThinking(false);
      if (reply.openNow) onOpenRecord(reply.openNow);
    }, THINKING_MS);
  };

  const lastAsked = messages.findLast((message) => message.from === 'user');
  const suggestions = SUGGESTIONS.filter((entry) => lastAsked?.from !== 'user' || lastAsked.text !== entry);

  return (
    <aside aria-label="Authorization agent" className="flex min-h-0 w-[400px] shrink-0 flex-col border-l border-outline bg-white">
      {showThread ? (
        <>
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-outline pl-2 pr-4">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-black/5 hover:text-text-primary"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              Back to today
            </button>
            <span className="h-4 w-px shrink-0 bg-outline" aria-hidden="true" />
            <p className="min-w-0 flex-1 truncate pl-1 text-[13px] leading-5 text-text-secondary">
              <span className="font-medium text-text-primary">{openItem.record.patient.name}</span> · {subtitleOf(openItem)}
            </p>
          </header>
          <AgentChat
            key={openItem.id}
            agentCase={openItem.agentCase}
            decision={
              <p className="text-[13px] leading-5 text-text-secondary">
                {openItem.section === 'needs' ? 'This one is waiting on you. Your decision is on the left.' : nextOf(openItem, state.setup, level)}
              </p>
            }
          />
        </>
      ) : (
        <>
          {openItem && (
            <div className="flex h-12 shrink-0 items-center gap-2 border-b border-outline px-4">
              <p className="min-w-0 flex-1 truncate text-[13px] leading-5 text-text-secondary">
                <span className="font-medium text-text-primary">{openItem.record.patient.name}</span> is open on the left
              </p>
              <button type="button" onClick={onThread} className="shrink-0 text-[13px] font-medium text-primary hover:underline">
                See its thread
              </button>
            </div>
          )}
          <div ref={scroller} aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-5">
            <AgentSays>
              <p className="text-sm leading-6 text-text-primary">{greeting(items)}</p>
            </AgentSays>
            {messages.map((message) =>
              message.from === 'user' ? (
                <p
                  key={message.id}
                  className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-[#eef0f8] px-3.5 py-2 text-sm leading-6 text-text-primary"
                >
                  {message.text}
                </p>
              ) : (
                <AgentReply key={message.id} reply={message.reply} onOpen={onOpenRecord} onActivity={onActivity} />
              ),
            )}
            {thinking ? (
              <AgentSays live>
                <p className="animate-pulse text-sm leading-6 text-text-secondary">Thinking</p>
              </AgentSays>
            ) : (
              <div role="group" aria-label="Suggestions" className="flex flex-wrap gap-1.5 pl-[30px]">
                {suggestions.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => ask(entry)}
                    className="inline-flex h-8 items-center rounded-full border border-outline bg-white px-3 text-[13px] text-text-secondary transition-colors hover:border-primary/40 hover:text-text-primary"
                  >
                    {entry}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Composer disabled={thinking} onSend={ask} />
        </>
      )}
    </aside>
  );
}
