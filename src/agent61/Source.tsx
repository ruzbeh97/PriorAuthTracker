import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, Globe, Pencil } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { CLINIC, channelLabel, formatWhen, portalById } from '../agent/scripts';
import type { AgentCase, CommMessage } from '../agent/types';
import { ChannelIcon } from '../agent/ui';

// Agent 6 showed a payer's answer three ways on one screen: the agent's summary, the fields it read, and a
// card that opened the original in a side panel. Here the original is shown where the decision is made, with
// the words the agent read marked in it, so the payer's reason is on screen once, in the payer's own words.

export interface Field {
  label: string;
  value: string;
}

interface Needle {
  label: string;
  text: string;
}

const WORD = /[a-z0-9]{4,}/g;
/** Words too common in a payer letter to say which line a reading came from. */
const COMMON = new Set(['with', 'from', 'that', 'this', 'were', 'will', 'have', 'been', 'request', 'requests', 'documented', 'documentation', 'report', 'notes']);

function words(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).filter((word) => !COMMON.has(word));
}

/** The exact strings to look for: an authorization number, each date of a range, a case number. */
function needlesFor(fields: Field[]): Needle[] {
  return fields.flatMap((field) => {
    if (/^(reason|asked for)$/i.test(field.label)) return [];
    const parts = /^valid$/i.test(field.label) ? field.value.split(/\s+(?:to|through)\s+/i) : [field.value];
    return parts.map((part) => ({ label: field.label, text: part.trim() })).filter((needle) => needle.text.length >= 3);
  });
}

/** A line with the agent's readings marked where they appear word for word. */
function markLine(line: string, needles: Needle[], seen: Set<string>): { nodes: ReactNode[]; hit: boolean } {
  const lower = line.toLowerCase();
  const hits = needles
    .flatMap((needle) => {
      if (seen.has(needle.text)) return [];
      const at = lower.indexOf(needle.text.toLowerCase());
      return at === -1 ? [] : [{ at, end: at + needle.text.length, needle }];
    })
    .sort((a, b) => a.at - b.at);
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const hit of hits) {
    if (hit.at < cursor) continue;
    seen.add(hit.needle.text);
    if (hit.at > cursor) nodes.push(line.slice(cursor, hit.at));
    nodes.push(
      <mark key={`${hit.at}-${hit.needle.label}`} title={`Read as: ${hit.needle.label}`} className="rounded-[3px] bg-[#ffe08a] px-0.5 text-inherit">
        {line.slice(hit.at, hit.end)}
      </mark>,
    );
    cursor = hit.end;
  }
  if (cursor < line.length) nodes.push(line.slice(cursor));
  return { nodes, hit: hits.length > 0 };
}

/** The line a reason or an ask was read from: the one that shares the most of its words, when it shares enough. */
function reasonLine(body: string[], fields: Field[]): { index: number; label: string } | null {
  const field = fields.find((entry) => /^(reason|asked for)$/i.test(entry.label));
  if (!field) return null;
  const wanted = words(field.value);
  if (wanted.length === 0) return null;
  let best = { index: -1, score: 0 };
  body.forEach((line, index) => {
    const have = new Set(words(line));
    const score = wanted.filter((word) => have.has(word) || [...have].some((other) => other.startsWith(word.slice(0, 5)))).length;
    if (score > best.score) best = { index, score };
  });
  return best.score >= Math.min(2, wanted.length) ? { index: best.index, label: field.label } : null;
}

const SOURCE_ARTICLE: Record<CommMessage['channel'], string> = { email: 'Email', fax: 'Fax', voicemail: 'Voicemail', sms: 'Text' };

/**
 * The payer's message, in place, with what the agent read from it marked. A fax keeps its page, a voicemail
 * shows its transcript. The whole message, and a voicemail's audio, are one click away in the inbox.
 */
export function SourceExcerpt({ message, fields }: { message: CommMessage; fields: Field[] }) {
  const { actions } = useAgent();
  const needles = needlesFor(fields);
  const reason = reasonLine(message.body, fields);
  const seen = new Set<string>();
  const fax = message.channel === 'fax';

  const lines = message.body.map((line, index) => {
    const { nodes, hit } = markLine(line, needles, seen);
    const whole = reason?.index === index;
    return (
      <p
        key={`${index}-${line}`}
        title={whole ? `Read as: ${reason.label}` : undefined}
        className={`${whole ? '-mx-1.5 rounded-[3px] bg-[#ffe08a]/70 px-1.5' : ''} ${fax && index === 0 ? 'pb-1 text-center text-xs font-bold tracking-wide' : ''} ${
          hit || whole ? '' : 'text-text-secondary'
        }`}
      >
        {nodes}
      </p>
    );
  });

  return (
    <figure className="flex flex-col overflow-hidden rounded-lg border border-outline bg-white">
      <figcaption className="flex items-center gap-2 border-b border-outline bg-[#fafafa] px-3 py-1.5">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center text-text-secondary">
          <ChannelIcon channel={message.channel} />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-text-secondary">
          <span className="font-medium text-text-primary">
            {SOURCE_ARTICLE[message.channel]} from {message.from}
          </span>{' '}
          · {formatWhen(message.receivedAt)}
          {message.pages ? ` · ${message.pages} ${message.pages === 1 ? 'page' : 'pages'}` : ''}
        </span>
        <button
          type="button"
          onClick={() => actions.openSource(message.id)}
          title={message.channel === 'voicemail' ? 'Open in the inbox to play the recording' : `Open the whole ${channelLabel(message.channel).toLowerCase()} in the inbox`}
          className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary hover:underline"
        >
          {message.channel === 'voicemail' ? 'Play in inbox' : 'Open in inbox'}
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </figcaption>
      {fax ? (
        <div className="bg-surface-variant p-2.5">
          <div className="flex flex-col gap-1 rounded-sm border border-outline bg-white px-4 py-3 font-mono text-[11px] leading-[18px] text-text-primary shadow-[0px_1px_3px_rgba(0,0,0,0.08)]">
            <div className="flex justify-between border-b border-dashed border-black/20 pb-1.5 text-[10px] text-text-secondary">
              <span>FROM {message.fromDetail}</span>
              <span>TO {CLINIC.fax}</span>
            </div>
            {lines}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 px-3 py-2.5 text-[13px] leading-5 text-text-primary">
          {message.subject && <p className="font-medium">{message.subject}</p>}
          {lines}
        </div>
      )}
      <p className="flex items-center gap-1.5 border-t border-outline px-3 py-1.5 text-[11px] leading-4 text-text-secondary">
        <span className="h-2.5 w-4 shrink-0 rounded-[2px] bg-[#ffe08a]" />
        Marked: the words the agent read. Everything else is in grey.
      </p>
    </figure>
  );
}

/** A payer answer the agent read off the portal's status page, where there is no message to show. */
export function PortalStatus({ agentCase, status }: { agentCase: AgentCase; status: string }) {
  const portal = portalById(agentCase.portalId);
  return (
    <figure className="flex flex-col overflow-hidden rounded-lg border border-outline bg-white">
      <figcaption className="flex items-center gap-2 border-b border-outline bg-[#fafafa] px-3 py-1.5 text-xs text-text-secondary">
        <Globe className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium text-text-primary">Status page in {portal.name}</span> · {formatWhen(agentCase.portalSourceAt ?? agentCase.updatedAt)}
        </span>
      </figcaption>
      <div className="flex flex-col gap-1 px-3 py-2.5 text-[13px] leading-5 text-text-primary">
        {agentCase.reference && <p className="text-text-secondary">Reference {agentCase.reference}</p>}
        <p>
          <mark className="rounded-[3px] bg-[#ffe08a] px-0.5 text-inherit">{status}</mark>
        </p>
      </div>
    </figure>
  );
}

const INPUT =
  'h-8 min-w-0 flex-1 rounded-lg border border-outline bg-white px-2.5 text-[13px] text-text-primary outline-none focus:border-primary';

/**
 * What the agent read, as fields a person can correct. Agent 6 showed the reading with no way to say it was
 * wrong. Saving a correction changes the message's reading and the request that was built on it.
 */
export function ReadFields({
  fields,
  corrected = [],
  hide = [],
  onSave,
  compact = false,
}: {
  fields: Field[];
  /** Labels a person already corrected. */
  corrected?: string[];
  /** Labels left out of the list because the screen already says them. They can still be corrected. */
  hide?: string[];
  onSave?: (fields: Field[]) => void;
  /** Narrow columns, for the inbox panel. */
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  // The decision itself is not a field to retype: a wrong decision is a different request state, not a typo.
  const editable = fields.filter((field) => !/^decision$/i.test(field.label));
  const shown = fields.filter((field) => !hide.includes(field.label));
  const changed = editable.filter((field) => (draft[field.label] ?? field.value).trim() !== field.value && (draft[field.label] ?? '').trim() !== '');

  if (editing && onSave) {
    return (
      <form
        className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-[#f6f7ff] p-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed.length > 0) onSave(changed.map((field) => ({ label: field.label, value: draft[field.label].trim() })));
          setEditing(false);
          setDraft({});
        }}
      >
        <p className="text-xs leading-4 text-text-secondary">
          Change what the agent got wrong. The request and the tracker follow your version, and the log says you corrected it.
        </p>
        {editable.map((field) => (
          <label key={field.label} className={`flex gap-2 ${compact ? 'flex-col gap-0.5' : 'items-center'}`}>
            <span className={`shrink-0 text-xs text-text-secondary ${compact ? '' : 'w-[148px]'}`}>{field.label}</span>
            <input
              value={draft[field.label] ?? field.value}
              onChange={(event) => setDraft((before) => ({ ...before, [field.label]: event.target.value }))}
              className={`${INPUT} ${/number|valid|by$/i.test(field.label) ? 'tabular-nums' : ''}`}
            />
          </label>
        ))}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="submit"
            disabled={changed.length === 0}
            className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-[13px] font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-40"
          >
            Save correction
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setDraft({});
            }}
            className="h-8 px-2 text-[13px] font-medium text-text-secondary hover:text-text-primary"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {shown.length > 0 && (
        <dl className={compact ? 'flex flex-col gap-1' : 'grid grid-cols-[minmax(0,148px)_minmax(0,1fr)] gap-x-3 gap-y-1'}>
          {shown.map((field) => (
            <div key={field.label} className={compact ? 'flex gap-2 text-xs leading-4' : 'contents text-[13px] leading-5'}>
              <dt className={`text-text-secondary ${compact ? 'w-[132px] shrink-0' : ''}`}>{field.label}</dt>
              <dd className="min-w-0 font-medium text-text-primary">
                {field.value}
                {corrected.includes(field.label) && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-[#e3f4e4] px-1 text-[10px] font-medium leading-4 text-[#256b2a]">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    Corrected by you
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {onSave && editable.length > 0 && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex items-center gap-1 self-start text-xs font-medium text-primary hover:underline"
        >
          <Pencil className="h-3 w-3" strokeWidth={2} />
          The agent read this wrong
        </button>
      )}
    </div>
  );
}
