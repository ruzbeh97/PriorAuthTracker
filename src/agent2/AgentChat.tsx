import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, FileText, ImagePlus, Paperclip, X } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { actorOf, stageInfo } from '../agent3/model';
import { AGENT_NAMES, formatWhen } from '../agent/scripts';
import type { AgentCase, AgentEvent } from '../agent/types';
import { AgentMark } from '../agent/ui';
import { useVoice } from '../agent/voice';
import { daysFromToday } from '../cart/clinical';
import type { UploadedFile } from '../cart/documents';

type Turn = { from: 'agent'; name: string; events: AgentEvent[] } | { from: 'user'; event: AgentEvent };

/** Back-to-back agent events read as one message, the way a person sends a few lines at once. */
function turnsFor(events: AgentEvent[], fallback: string, say: (text: string) => string): Turn[] {
  const turns: Turn[] = [];
  for (const entry of events) {
    if (entry.byUser) {
      turns.push({ from: 'user', event: entry });
      continue;
    }
    // Each line is said by one of the two agents. A line about the provider or patient is the agent holding the request.
    const actor = actorOf(entry);
    const name = actor === 'drafting' || actor === 'response' ? say(AGENT_NAMES[actor]) : fallback;
    const last = turns.at(-1);
    if (last?.from === 'agent' && last.name === name) last.events.push(entry);
    else turns.push({ from: 'agent', name, events: [entry] });
  }
  return turns;
}

function isImage(name: string, uploads: UploadedFile[]): UploadedFile | undefined {
  return uploads.find((file) => file.name === name && file.mime.startsWith('image/'));
}

function FileChip({ name, image, onRemove, light }: { name: string; image?: UploadedFile; onRemove?: () => void; light?: boolean }) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-lg py-1 pl-1 pr-2 text-xs ${
        light ? 'bg-white/15 text-white' : 'border border-outline bg-white text-text-primary'
      }`}
    >
      {image ? (
        <img src={image.url} alt="" className="h-6 w-6 shrink-0 rounded object-cover" />
      ) : (
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded ${light ? 'bg-white/15' : 'bg-surface-variant'}`}>
          <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
        </span>
      )}
      <span className="min-w-0 truncate">{name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${name}`}
          className="-mr-1 flex h-4 w-4 shrink-0 items-center justify-center rounded text-text-secondary hover:bg-surface-variant hover:text-text-primary"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

function AgentTurn({ name, events, children }: { name: string; events: AgentEvent[]; children?: ReactNode }) {
  const { actions } = useAgent();
  const say = useVoice();
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 shrink-0">
        <AgentMark size={24} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-xs text-text-secondary">
          <span className="font-medium text-text-primary">{name}</span>
          {events[0] && ` · ${formatWhen(events[0].at)}`}
        </p>
        {events.length > 0 && (
          <div className="flex flex-col gap-1 self-start rounded-2xl rounded-tl-md bg-surface-variant px-3 py-2">
            {events.map((entry) => (
              <p key={entry.id} className="text-[13px] leading-5 text-text-primary">
                {say(entry.text)}
                {entry.sourceId && (
                  <button
                    type="button"
                    onClick={() => actions.openSource(entry.sourceId!)}
                    className="ml-1 font-medium text-primary hover:underline"
                  >
                    View source
                  </button>
                )}
              </p>
            ))}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

function UserTurn({ event, uploads }: { event: AgentEvent; uploads: UploadedFile[] }) {
  return (
    <div className="flex flex-col items-end gap-1 pl-10">
      <p className="text-xs text-text-secondary">You · {formatWhen(event.at)}</p>
      <div
        className={`flex max-w-full flex-col gap-1.5 rounded-2xl rounded-tr-md px-3 py-2 text-[13px] leading-5 ${
          event.chat ? 'bg-primary text-white' : 'bg-[#e7eafd] text-[#1d2a6b]'
        }`}
      >
        {event.text && <p className="whitespace-pre-wrap">{event.text}</p>}
        {event.files && (
          <div className="flex flex-wrap gap-1">
            {event.files.map((name) => (
              <FileChip key={name} name={name} image={isImage(name, uploads)} light={event.chat} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function toUpload(file: File, index: number): UploadedFile {
  return {
    id: `chat-upload-${Date.now()}-${index}`,
    name: file.name,
    mime: file.type || 'application/octet-stream',
    url: URL.createObjectURL(file),
    size: file.size,
    addedAt: daysFromToday(0),
    source: 'Attached in the agent chat',
  };
}

/** Where you write to the agent about a request. `width` adds classes to its frame, to hold it to a narrower column. */
export function Composer({ agentCase, width = '' }: { agentCase: AgentCase; width?: string }) {
  const { actions } = useAgent();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const canSend = text.trim().length > 0 || files.length > 0;

  const grow = () => {
    const area = box.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, 120)}px`;
  };

  const pick = (list: FileList | null) => {
    if (!list?.length) return;
    const picked = [...list].map(toUpload);
    setFiles((current) => [...current, ...picked.filter((file) => !current.some((entry) => entry.name === file.name))]);
  };

  const send = () => {
    if (!canSend) return;
    actions.sendChat(agentCase.recordId, text, files);
    setText('');
    setFiles([]);
    if (box.current) box.current.style.height = 'auto';
  };

  const remove = (id: string) =>
    setFiles((current) => {
      const gone = current.find((file) => file.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return current.filter((file) => file.id !== id);
    });

  return (
    <div className={`shrink-0 border-t border-outline bg-white p-3 ${width}`}>
      <div className="flex flex-col rounded-2xl border border-outline bg-white transition-colors focus-within:border-primary">
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-2.5 pt-2.5">
            {files.map((file) => (
              <FileChip
                key={file.id}
                name={file.name}
                image={file.mime.startsWith('image/') ? file : undefined}
                onRemove={() => remove(file.id)}
              />
            ))}
          </div>
        )}
        <textarea
          ref={box}
          rows={1}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            grow();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          aria-label="Message the agent"
          placeholder={
            agentCase.stage === 'draft_ready' ? 'Ask a question or say what to add to the packet' : 'Message the agent'
          }
          className="max-h-[120px] w-full resize-none bg-transparent px-3 pt-2.5 text-[13px] leading-5 text-text-primary outline-none placeholder:text-text-secondary"
        />
        <div className="flex items-center gap-0.5 px-1.5 pb-1.5 pt-1">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            aria-label="Attach a file"
            title="Attach a file"
            className="flex h-8 w-8 items-center justify-center rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary"
          >
            <Paperclip className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => imageInput.current?.click()}
            aria-label="Add an image"
            title="Add an image"
            className="flex h-8 w-8 items-center justify-center rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary"
          >
            <ImagePlus className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <span className="flex-1" />
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            aria-label="Send"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover disabled:bg-black/10 disabled:text-text-secondary"
          >
            <ArrowUp className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      </div>
      <p className="mt-1.5 px-1 text-[11px] leading-4 text-text-secondary">
        Prototype: files stay in this browser tab and are not uploaded anywhere.
      </p>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.txt,.rtf,image/*"
        className="hidden"
        onChange={(event) => {
          pick(event.target.files);
          event.target.value = '';
        }}
      />
      <input
        ref={imageInput}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          pick(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
}

/** The Agent tab as a conversation: what the agent did, what you said, and the decision in front of you now. */
export default function AgentChat({
  agentCase,
  decision,
  startAtDecision = false,
}: {
  agentCase: AgentCase;
  decision: ReactNode;
  /**
   * Opens the conversation at the top of the decision instead of at its end. A decision that is
   * longer than the column would otherwise open on its last lines, with its options out of sight.
   */
  startAtDecision?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const decisionTop = useRef<HTMLDivElement>(null);
  const say = useVoice();
  const holder = say(AGENT_NAMES[stageInfo(agentCase.stage).agent]);
  const turns = turnsFor(agentCase.events, holder, say);
  const uploads = agentCase.uploads ?? [];
  const count = agentCase.events.length;

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    if (startAtDecision && decisionTop.current) {
      node.scrollTop = decisionTop.current.offsetTop - node.offsetTop - 12;
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [count, agentCase.stage, startAtDecision]);

  const decisionBlock = <div ref={decisionTop}>{decision}</div>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} data-tour="agent-case" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {turns.map((turn, index) =>
          turn.from === 'agent' ? (
            <AgentTurn key={turn.events[0].id} name={turn.name} events={turn.events}>
              {index === turns.length - 1 && decisionBlock}
            </AgentTurn>
          ) : (
            <UserTurn key={turn.event.id} event={turn.event} uploads={uploads} />
          ),
        )}
        {turns.at(-1)?.from !== 'agent' && <AgentTurn name={holder} events={[]}>{decisionBlock}</AgentTurn>}
      </div>
      <Composer agentCase={agentCase} />
    </div>
  );
}
