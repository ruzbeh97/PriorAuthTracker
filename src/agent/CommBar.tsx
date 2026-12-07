import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useVoice } from './voice';
import { ArrowLeft, ArrowUpRight, Check, Inbox, Paperclip, Pause, Play, Send, X } from 'lucide-react';
import { unreadCount, useAgent } from './agentStore';
import { CHANNELS, CLINIC, firstName, formatClock, formatWhen } from './scripts';
import type { AgentRead, Channel, CommMessage } from './types';
import { AgentMark, ChannelIcon, DecisionChip } from './ui';
import { ReadFields } from '../agent61/Source';
import { hasReadingCorrections, usePrototypeVersion } from '../prototypeVersion';

const LIST_NAME: Record<Channel, string> = {
  email: 'email',
  fax: 'faxes',
  sms: 'texts',
  voicemail: 'voicemail',
};

/** The inbox sits on the app frame, so each message is its own white card rather than a row in a white panel. */
const CARD_BUTTON =
  'flex w-full gap-2 rounded-xl bg-white px-3 py-2.5 text-left shadow-[0px_1px_4px_rgba(0,0,0,0.08)] transition-colors hover:bg-[#f6f7ff]';

function DetailCard({ children }: { children: ReactNode }) {
  return (
    <div className="mx-2 mt-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-[0px_1px_4px_rgba(0,0,0,0.08)]">
      {children}
    </div>
  );
}

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-white">
      {count}
    </span>
  );
}

/** Header button that opens email, fax, texts, and voicemail in one panel. */
export function CommButton({ onOpen }: { onOpen?: () => void }) {
  const { state, actions } = useAgent();
  const open = state.comm.open;
  const total = CHANNELS.reduce((sum, channel) => sum + unreadCount(state, channel.id), 0);

  return (
    <button
      type="button"
      data-tour="comm-button"
      title="Inbox: email, fax, texts, and voicemail"
      aria-label={total > 0 ? `Inbox, ${total} unread` : 'Inbox'}
      aria-pressed={open}
      onClick={() => {
        if (open) {
          actions.closeComm();
          return;
        }
        onOpen?.();
        actions.openComm(state.comm.channel);
      }}
      className={`flex h-7 w-8 items-center justify-center rounded-lg transition-colors ${
        open ? 'bg-primary/10 text-primary' : 'text-shell-fg-subtle hover:bg-black/5 hover:text-shell-fg'
      }`}
    >
      <span className="relative">
        <Inbox className="h-[18px] w-[18px]" strokeWidth={1.75} />
        {total > 0 && (
          <span className="absolute -right-2.5 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-white">
            {total}
          </span>
        )}
      </span>
    </button>
  );
}

function AgentReadCard({ read, recordId, messageId }: { read: AgentRead; recordId?: string; messageId: string }) {
  const { actions } = useAgent();
  // Agent 6.1: the reading can be corrected here, beside the original it was read from.
  const correctable = hasReadingCorrections(usePrototypeVersion().version);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-primary/20 bg-[#f6f7ff] p-3">
      <div className="flex items-center gap-2">
        <AgentMark size={18} />
        <span className="text-xs font-medium text-text-primary">What the agent read</span>
        <span className="ml-auto">
          <DecisionChip decision={read.decision} />
        </span>
      </div>
      <p className="text-[13px] leading-5 text-text-primary">{read.summary}</p>
      {correctable ? (
        <ReadFields
          compact
          fields={read.fields}
          hide={['Decision']}
          corrected={read.corrected}
          onSave={(fields) => actions.correctReading({ messageId }, fields)}
        />
      ) : (
        read.fields.length > 0 && (
          <dl className="flex flex-col gap-1">
            {read.fields.map((field) => (
              <div key={field.label} className="flex gap-2 text-xs leading-4">
                <dt className="w-[132px] shrink-0 text-text-secondary">{field.label}</dt>
                <dd className="min-w-0 flex-1 font-medium text-text-primary">{field.value}</dd>
              </div>
            ))}
          </dl>
        )
      )}
      {recordId && (
        <div>
          <button
            type="button"
            onClick={() => actions.focusRecord(recordId)}
            className="inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
          >
            Open authorization
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Sits on the same row as a filed attachment, to the right of the file chip. */
function ChartFiledNotice({ recordId }: { recordId: string }) {
  const { actions } = useAgent();
  return (
    <span className="ml-auto inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px]">
      <span className="font-medium text-[#256b2a]">Added to patient's chart</span>
      <button
        type="button"
        onClick={() => actions.focusRecord(recordId)}
        className="font-medium text-primary hover:underline"
      >
        View
      </button>
    </span>
  );
}

function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function VoicemailPlayer({ durationSec }: { durationSec: number }) {
  const [wantsPlay, setWantsPlay] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const finished = elapsed >= durationSec;
  const playing = wantsPlay && !finished;

  useEffect(() => {
    if (!playing) return;
    const handle = window.setInterval(() => {
      setElapsed((current) => Math.min(durationSec, current + 0.25));
    }, 250);
    return () => window.clearInterval(handle);
  }, [playing, durationSec]);

  const toggle = () => {
    if (finished) {
      setElapsed(0);
      setWantsPlay(true);
    } else {
      setWantsPlay(!playing);
    }
  };

  const Icon = playing ? Pause : Play;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3 rounded-lg border border-outline bg-white px-3 py-2">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause voicemail' : 'Play voicemail'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover"
        >
          <Icon className="h-4 w-4" strokeWidth={2} />
        </button>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/10">
          <div
            className="h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-linear"
            style={{ transform: `scaleX(${durationSec > 0 ? elapsed / durationSec : 0})` }}
          />
        </div>
        <span className="shrink-0 text-xs tabular-nums text-text-secondary">
          {formatDuration(elapsed)} / {formatDuration(durationSec)}
        </span>
      </div>
      <p className="text-[11px] leading-4 text-text-secondary">Audio is simulated in this prototype.</p>
    </div>
  );
}

function MessageDetail({ message }: { message: CommMessage }) {
  const { on, state, actions } = useAgent();
  const account = message.channel === 'email' ? state.setup.emailAddress : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <button
        type="button"
        onClick={() => actions.selectMessage(null)}
        className="flex shrink-0 items-center gap-1.5 border-b border-outline px-3 py-2 text-xs font-medium text-text-secondary hover:text-text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
        All {LIST_NAME[message.channel]}
      </button>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <div className="flex flex-col gap-0.5">
          {message.subject && <h3 className="text-sm font-medium leading-5 text-text-primary">{message.subject}</h3>}
          <p className="text-xs leading-4 text-text-secondary">
            From <span className="text-text-primary">{message.from}</span>
            {message.fromDetail ? ` · ${message.fromDetail}` : ''}
          </p>
          {account && <p className="text-xs leading-4 text-text-secondary">To {account}</p>}
          <p className="text-xs leading-4 text-text-secondary">
            {formatWhen(message.receivedAt)}
            {message.pages ? ` · ${message.pages} ${message.pages === 1 ? 'page' : 'pages'}` : ''}
          </p>
        </div>

        {on && message.agentRead && <AgentReadCard read={message.agentRead} recordId={message.recordId} messageId={message.id} />}

        {message.channel === 'voicemail' && <VoicemailPlayer durationSec={message.durationSec ?? 0} />}

        {message.channel === 'fax' ? (
          <div className="rounded-lg bg-surface-variant p-3">
            <div className="flex flex-col gap-2 rounded-sm border border-outline bg-white px-4 py-5 font-mono text-[11px] leading-[18px] text-text-primary shadow-[0px_1px_3px_rgba(0,0,0,0.08)]">
              <div className="flex justify-between border-b border-dashed border-black/20 pb-2 text-[10px] text-text-secondary">
                <span>FROM {message.fromDetail}</span>
                <span>TO {CLINIC.fax}</span>
              </div>
              {message.body.map((line, index) => (
                <p key={line} className={index === 0 ? 'pt-1 text-center text-xs font-bold tracking-wide' : ''}>
                  {line}
                </p>
              ))}
              <p className="pt-2 text-center text-[10px] text-text-secondary">Page 1 of {message.pages ?? 1}</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {message.channel === 'voicemail' && <p className="text-xs font-medium text-text-secondary">Transcript</p>}
            {message.body.map((paragraph) => (
              <p key={paragraph} className="text-[13px] leading-5 text-text-primary">
                {paragraph}
              </p>
            ))}
          </div>
        )}

        {(message.attachments ?? []).length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {message.attachments!.map((name) => (
              <span
                key={name}
                className="inline-flex h-6 items-center gap-1 rounded-md border border-outline bg-white px-2 text-xs text-text-primary"
              >
                <Paperclip className="h-3 w-3 text-text-secondary" strokeWidth={1.75} />
                {name}
              </span>
            ))}
            {on && message.direction === 'in' && message.recordId && message.patientName && (
              <ChartFiledNotice recordId={message.recordId} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function MessageList({ channel }: { channel: Channel }) {
  const { on, state, actions } = useAgent();
  const messages = useMemo(
    () =>
      state.messages
        .filter((message) => message.channel === channel)
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
    [state.messages, channel],
  );

  if (messages.length === 0) {
    return (
      <p className="p-4 text-[13px] leading-5 text-text-secondary">
        No {LIST_NAME[channel]} yet. Payer replies show up here as they arrive.
      </p>
    );
  }

  return (
    <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-1 pt-2">
      {messages.map((message) => (
        <li key={message.id}>
          <button
            type="button"
            onClick={() => actions.selectMessage(message.id)}
            className={CARD_BUTTON}
          >
            <span className="flex w-2 shrink-0 justify-center pt-1.5">
              {message.unread && <span className="h-2 w-2 rounded-full bg-primary" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline gap-2">
                <span
                  className={`min-w-0 flex-1 truncate text-[13px] leading-5 text-text-primary ${
                    message.unread ? 'font-medium' : ''
                  }`}
                >
                  {message.from}
                </span>
                <span className="shrink-0 text-[11px] text-text-secondary">
                  {message.durationSec ? `${formatDuration(message.durationSec)} · ` : ''}
                  {formatWhen(message.receivedAt)}
                </span>
              </span>
              {message.subject && (
                <span className="truncate text-[13px] leading-5 text-text-primary">{message.subject}</span>
              )}
              <span className="truncate text-xs leading-4 text-text-secondary">{message.preview}</span>
              {/* Matching a message to a patient and reading the decision is the agent's work. */}
              {on && (message.patientName || message.agentRead) && (
                <span className="mt-1 flex flex-wrap items-center gap-1.5">
                  {message.patientName && (
                    <span className="inline-flex h-6 items-center rounded-md bg-outline px-2 text-xs font-medium text-text-primary">
                      {message.patientName}
                    </span>
                  )}
                  {message.agentRead && <DecisionChip decision={message.agentRead.decision} />}
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function ConnectEmail() {
  const { state, actions } = useAgent();
  const [address, setAddress] = useState(state.setup.emailAddress);
  const valid = /^\S+@\S+\.\S+$/.test(address.trim());

  return (
    <div className="flex flex-col gap-3 p-4">
      <p className="text-sm font-medium text-text-primary">Connect your clinic's work email</p>
      <p className="text-[13px] leading-5 text-text-secondary">
        Payer notices land in this inbox. The agent reads each one as it arrives, and you can read them here too.
      </p>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-text-secondary">Work email</span>
        <input
          type="email"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          className="h-9 rounded-lg border border-outline px-3 text-[13px] text-text-primary outline-none focus:border-primary"
        />
      </label>
      <div>
        <button
          type="button"
          disabled={!valid}
          onClick={() => actions.patchSetup({ emailAddress: address.trim(), emailConnected: true })}
          className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-40"
        >
          Connect inbox
        </button>
      </div>
      <p className="text-[11px] leading-4 text-text-secondary">Prototype: no real mailbox is connected.</p>
    </div>
  );
}

interface Thread {
  id: string;
  messages: CommMessage[];
  hasDraft: boolean;
  latest: string;
  unread: boolean;
}

function useThreads(): Thread[] {
  const { state } = useAgent();
  return useMemo(() => {
    const byId = new Map<string, CommMessage[]>();
    for (const message of state.messages) {
      if (message.channel !== 'sms' || !message.threadId) continue;
      const list = byId.get(message.threadId) ?? [];
      list.push(message);
      byId.set(message.threadId, list);
    }
    for (const threadId of Object.keys(state.smsDrafts)) {
      if (!byId.has(threadId)) byId.set(threadId, []);
    }
    return [...byId.entries()]
      .map(([id, messages]) => {
        const sorted = [...messages].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
        const hasDraft = !!state.smsDrafts[id];
        return {
          id,
          messages: sorted,
          hasDraft,
          // A waiting draft sorts first; it is the thread that needs the authorizer.
          latest: hasDraft ? '9999' : sorted[sorted.length - 1]?.receivedAt ?? '',
          unread: sorted.some((message) => message.unread),
        };
      })
      .sort((a, b) => b.latest.localeCompare(a.latest));
  }, [state.messages, state.smsDrafts]);
}

function ThreadList({ threads }: { threads: Thread[] }) {
  const { state, actions } = useAgent();
  return (
    <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-1 pt-2">
      {threads.map((thread) => {
        const last = thread.messages[thread.messages.length - 1];
        const draft = state.smsDrafts[thread.id];
        return (
          <li key={thread.id}>
            <button
              type="button"
              onClick={() => actions.selectThread(thread.id)}
              className={CARD_BUTTON}
            >
              <span className="flex w-2 shrink-0 justify-center pt-1.5">
                {(thread.unread || thread.hasDraft) && <span className="h-2 w-2 rounded-full bg-primary" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-text-primary">
                    {thread.id}
                  </span>
                  {last && (
                    <span className="shrink-0 text-[11px] text-text-secondary">{formatWhen(last.receivedAt)}</span>
                  )}
                </span>
                <span className="truncate text-xs leading-4 text-text-secondary">
                  {draft ? draft.text : last?.preview}
                </span>
                {draft && (
                  <span className="mt-1 inline-flex h-6 w-fit items-center gap-1.5 rounded-md bg-[#e7eafd] px-2 text-xs font-medium text-primary">
                    Draft from the agent
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ThreadView({ thread }: { thread: Thread }) {
  const say = useVoice();
  const { state, actions } = useAgent();
  const draft = state.smsDrafts[thread.id];
  const [text, setText] = useState(draft?.text ?? '');
  const endRef = useRef<HTMLDivElement>(null);
  const pending = !!state.smsPending[thread.id];
  const first = firstName(thread.id);
  const linked = Object.values(state.cases).find(
    (entry) => entry.snapshot.patientName === thread.id && !!entry.patientNotice,
  );
  const recordId = draft?.recordId ?? linked?.recordId ?? thread.messages.find((message) => message.recordId)?.recordId;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.messages.length, pending, linked?.patientNotice]);

  const send = () => {
    if (!text.trim()) return;
    actions.sendSms(thread.id, text);
    setText('');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-outline px-3 py-2">
        <button
          type="button"
          onClick={() => actions.selectThread(null)}
          aria-label="All patient messages"
          className="flex h-6 w-6 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-text-primary">{thread.id}</span>
        {recordId && (
          <button
            type="button"
            onClick={() => actions.focusRecord(recordId)}
            className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary hover:underline"
          >
            Open authorization
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        {thread.messages.length === 0 && (
          <p className="text-xs leading-4 text-text-secondary">No texts with {first} yet.</p>
        )}
        {thread.messages.map((message) => {
          const outbound = message.direction === 'out';
          return (
            <div key={message.id} className={`flex flex-col gap-0.5 ${outbound ? 'items-end' : 'items-start'}`}>
              <p
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-5 ${
                  outbound ? 'bg-primary text-white' : 'bg-surface-variant text-text-primary'
                }`}
              >
                {message.body[0]}
              </p>
              <span className="px-1 text-[11px] leading-4 text-text-secondary">
                {outbound && message.author ? `${say(message.author)} · ` : ''}
                {formatWhen(message.receivedAt)}
                {formatWhen(message.receivedAt) !== formatClock(message.receivedAt)
                  ? ` ${formatClock(message.receivedAt)}`
                  : ''}
              </span>
            </div>
          );
        })}
        {pending && (
          <div className="flex items-start">
            <p className="flex items-center gap-1 rounded-2xl bg-surface-variant px-3 py-3" aria-label={`${first} is typing`}>
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-secondary [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-secondary [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-secondary" />
            </p>
          </div>
        )}
        {linked?.patientNotice === 'replied' && (
          <div className="flex flex-col gap-2 rounded-lg border border-primary/20 bg-[#f6f7ff] p-3">
            <div className="flex items-center gap-2">
              <AgentMark size={18} />
              <span className="text-xs font-medium text-text-primary">{first} is ready to schedule</span>
            </div>
            <div>
              <button
                type="button"
                onClick={() => actions.markReadyToSchedule(linked.recordId)}
                className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
              >
                Move to Ready To Schedule
              </button>
            </div>
          </div>
        )}
        {linked?.patientNotice === 'scheduled' && (
          <div className="flex items-center gap-2 rounded-lg bg-[#e3f4e4] px-3 py-2">
            <Check className="h-4 w-4 shrink-0 text-[#256b2a]" strokeWidth={2.5} />
            <p className="text-xs font-medium text-[#256b2a]">Moved to Ready To Schedule.</p>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="flex shrink-0 flex-col gap-1.5 border-t border-outline p-3">
        {draft && (
          <p className="flex items-center gap-1.5 text-xs text-text-secondary">
            <AgentMark size={14} />
            {say('Drafted by the Payer Response Agent.')} Edit it or send as is.
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                send();
              }
            }}
            placeholder={`Text ${first}`}
            rows={draft ? 4 : 2}
            className="min-w-0 flex-1 resize-none rounded-lg border border-outline bg-white px-3 py-2 text-[13px] leading-5 text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
          />
          <button
            type="button"
            data-tour="sms-send"
            disabled={!text.trim()}
            onClick={send}
            aria-label="Send text"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover disabled:opacity-40"
          >
            <Send className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  );
}

function SmsView() {
  const { state } = useAgent();
  const threads = useThreads();
  const open = threads.find((thread) => thread.id === state.comm.threadId);
  // Remounting when a draft arrives puts the agent's text in the composer.
  if (open) {
    return (
      <DetailCard>
        <ThreadView key={`${open.id}:${open.hasDraft ? 'draft' : 'open'}`} thread={open} />
      </DetailCard>
    );
  }
  return <ThreadList threads={threads} />;
}

/** Email, fax, patient texts, and voicemail in one place, so every agent update has a source. */
export function CommPanel() {
  const { state, actions } = useAgent();
  const { channel, messageId } = state.comm;
  const meta = CHANNELS.find((entry) => entry.id === channel) ?? CHANNELS[0];
  const emailOff = channel === 'email' && !state.setup.emailConnected;
  const account = channel === 'email' ? (emailOff ? 'Not connected' : state.setup.emailAddress) : meta.account;
  const selected =
    channel !== 'sms' && messageId
      ? state.messages.find((message) => message.id === messageId && message.channel === channel)
      : undefined;

  return (
    <section
      data-tour="comm-panel"
      aria-label="Inbox"
      className="my-2 flex w-[380px] shrink-0 flex-col"
    >
      <header className="flex shrink-0 items-center gap-2 px-2 pt-1">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium leading-5 text-text-primary">Inbox</h2>
          <p className="truncate text-xs leading-4 text-text-secondary">
            {meta.label} · {account}
          </p>
        </div>
        <button
          type="button"
          onClick={actions.closeComm}
          aria-label="Close"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-black/5"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </header>

      <div role="tablist" aria-label="Channels" className="mx-2 mt-1 flex shrink-0 gap-1 border-b border-black/10">
        {CHANNELS.map((entry) => {
          const active = entry.id === channel;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              data-tour={`comm-tab-${entry.id}`}
              aria-selected={active}
              title={entry.label}
              onClick={() => actions.openComm(entry.id)}
              className={`-mb-px flex flex-1 items-center justify-center gap-1.5 border-b-2 px-1 py-2 text-xs font-medium transition-colors ${
                active ? 'border-primary text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
              }`}
            >
              <ChannelIcon channel={entry.id} className="h-4 w-4" />
              {entry.short}
              <CountBadge count={unreadCount(state, entry.id)} />
            </button>
          );
        })}
      </div>

      {channel === 'sms' ? (
        <SmsView />
      ) : emailOff ? (
        <DetailCard>
          <ConnectEmail />
        </DetailCard>
      ) : selected ? (
        <DetailCard>
          <MessageDetail key={selected.id} message={selected} />
        </DetailCard>
      ) : (
        <MessageList channel={channel} />
      )}
    </section>
  );
}
