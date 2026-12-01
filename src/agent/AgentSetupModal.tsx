import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, FileStack, Globe, Link2, MailCheck, MessageSquareText, Pencil, Plus, X } from 'lucide-react';
import { hasAttentionActivity, hasPortalList, hasSettingsPage, isRedesign, usePrototypeVersion } from '../prototypeVersion';
import { useAgent } from './agentStore';
import AgentCharacter from './AgentCharacter';
import {
  AGENTS_STEP,
  AGENT_LEVELS,
  CLINIC,
  LEVEL_STEP,
  PACKET_DOCUMENTS,
  PORTALS,
  WATCH_CHANNELS,
  connectionBroken,
  type Portal,
} from './scripts';
import type { Channel, DraftingAgentSettings, ResponseAgentSettings, SourceChannel } from './types';
import { AgentMark, ChannelIcon, Spinner } from './ui';

const SETUP_STEPS = ['Inboxes', 'Payer portals'];
const SETTINGS_STEPS = [...SETUP_STEPS, 'Payer rules'];

const PRIMARY_BUTTON =
  'inline-flex h-9 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-40';
const SECONDARY_BUTTON =
  'inline-flex h-9 items-center justify-center rounded-full border border-outline bg-white px-5 text-sm font-medium text-text-primary transition-colors hover:bg-surface-variant';
const SMALL_BUTTON =
  'inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-outline bg-white px-3.5 text-[13px] font-medium text-text-primary transition-colors hover:bg-surface-variant disabled:opacity-40';

function ConnectedMark({ label = 'Connected' }: { label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#256b2a]">
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#256b2a] text-white">
        <Check className="h-3 w-3" strokeWidth={3} />
      </span>
      {label}
    </span>
  );
}

function BrokenMark({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#b3261e]">
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#b3261e] text-white">
        <X className="h-3 w-3" strokeWidth={3} />
      </span>
      {label}
    </span>
  );
}

/** Agent 6's demo connections that are broken, once setup is done. The first-run dialog shows everything working. */
function useBroken(id: string): boolean {
  const { state } = useAgent();
  const { version } = usePrototypeVersion();
  return hasAttentionActivity(version) && state.setup.complete && connectionBroken(state.setup, id);
}

function ChannelTile({ channel }: { channel: Channel }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e7eafd] text-primary">
      <ChannelIcon channel={channel} />
    </span>
  );
}

export function InboxesStep() {
  const { state, actions } = useAgent();
  const { emailAddress, emailConnected } = state.setup;
  const [address, setAddress] = useState(emailAddress);
  const valid = /^\S+@\S+\.\S+$/.test(address.trim());
  const faxBroken = useBroken('fax');
  const builtIn: Array<{ channel: Channel; label: string; detail: string }> = [
    { channel: 'fax', label: 'Fax', detail: CLINIC.fax },
    { channel: 'voicemail', label: 'Voicemail', detail: CLINIC.phone },
    { channel: 'sms', label: 'Patient texting', detail: CLINIC.text },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-medium text-text-primary">Where payer replies arrive</h3>
        <p className="text-[13px] leading-5 text-text-secondary">
          Payers answer by portal, email, fax, and phone. The agent reads each inbox so it can show you the original
          behind every update. You can read them yourself at any time.
        </p>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-outline p-3">
        <div className="flex items-center gap-3">
          <ChannelTile channel="email" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-text-primary">Clinic work email</p>
            <p className="truncate text-xs text-text-secondary">
              {emailConnected ? emailAddress : 'The address payers send authorization notices to'}
            </p>
          </div>
          {emailConnected && <ConnectedMark />}
        </div>
        {emailConnected ? (
          <div>
            <button
              type="button"
              onClick={() => actions.patchSetup({ emailConnected: false })}
              className="text-xs font-medium text-primary hover:underline"
            >
              Use a different address
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <input
              type="email"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              aria-label="Clinic work email"
              className="h-9 min-w-0 flex-1 rounded-lg border border-outline px-3 text-[13px] text-text-primary outline-none focus:border-primary"
            />
            <button
              type="button"
              data-tour="setup-email"
              disabled={!valid}
              onClick={() => actions.patchSetup({ emailAddress: address.trim(), emailConnected: true })}
              className={PRIMARY_BUTTON}
            >
              Connect inbox
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col rounded-xl border border-outline">
        {builtIn.map((row, index) => (
          <div
            key={row.channel}
            className={`flex items-center gap-3 px-3 py-2.5 ${index > 0 ? 'border-t border-outline' : ''}`}
          >
            <ChannelTile channel={row.channel} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-text-primary">{row.label}</p>
              <p className="text-xs text-text-secondary">{row.detail}</p>
            </div>
            {row.channel === 'fax' && faxBroken ? (
              <>
                <BrokenMark label="Disconnected" />
                <button
                  type="button"
                  onClick={() => actions.patchSetup({ reconnected: [...new Set([...state.setup.reconnected, 'fax'])] })}
                  className={SMALL_BUTTON}
                >
                  Reconnect
                </button>
              </>
            ) : (
              <ConnectedMark label="Already in Air" />
            )}
          </div>
        ))}
      </div>

      <p className="text-xs leading-4 text-text-secondary">Prototype: no real mailbox is connected.</p>
    </div>
  );
}

/** A web address the agent can open: http or https, with a host. */
function validUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.');
  } catch {
    return false;
  }
}

/** "https://www.availity.com/" reads as "availity.com". */
function shortUrl(value: string): string {
  return value.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}

function PortalUrl({ portal }: { portal: Portal }) {
  const { state, actions } = useAgent();
  const url = state.setup.portalUrls[portal.id] ?? portal.url;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(url);
  const ok = validUrl(draft);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(url || 'https://');
          setEditing(true);
        }}
        className={`group inline-flex max-w-full items-center gap-1 text-xs ${url ? 'text-primary' : 'font-medium text-[#8a5a00]'}`}
      >
        <Link2 className="h-3 w-3 shrink-0" strokeWidth={2} />
        <span className="truncate group-hover:underline">{url ? shortUrl(url) : 'Add the portal URL'}</span>
        <Pencil className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" strokeWidth={2} />
      </button>
    );
  }
  const save = () => {
    if (!ok) return;
    actions.patchSetup({ portalUrls: { ...state.setup.portalUrls, [portal.id]: draft.trim() } });
    setEditing(false);
  };
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <input
        value={draft}
        autoFocus
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setEditing(false);
          }
        }}
        aria-label={`${portal.name} URL`}
        placeholder="https://"
        aria-invalid={!ok}
        className="h-7 min-w-0 flex-1 rounded-md border border-outline px-2 text-xs text-text-primary outline-none focus:border-primary aria-[invalid=true]:border-[#b3261e]/50"
      />
      <button type="submit" disabled={!ok} className="h-7 rounded-full bg-primary px-3 text-xs font-medium text-white disabled:opacity-40">
        Save
      </button>
      <button type="button" onClick={() => setEditing(false)} className="h-7 px-1.5 text-xs font-medium text-text-secondary hover:text-text-primary">
        Cancel
      </button>
    </form>
  );
}

function PortalRow({ portal, withUrl = false, onRemove }: { portal: Portal; withUrl?: boolean; onRemove?: () => void }) {
  const { state, actions } = useAgent();
  const failing = useBroken(portal.id) && state.setup.portals.includes(portal.id);
  const connected = state.setup.portals.includes(portal.id) && !failing;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const signIn = () => {
    setBusy(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setBusy(false);
      setOpen(false);
      // Whatever was typed is discarded here. Only the fact of a connection is kept.
      actions.patchSetup({
        portals: [...new Set([...state.setup.portals, portal.id])],
        ...(failing ? { reconnected: [...new Set([...state.setup.reconnected, portal.id])] } : {}),
      });
    }, 700);
  };

  return (
    <div className="flex flex-col gap-2.5 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e7eafd] text-primary">
          <Globe className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-text-primary">{portal.name}</p>
          <p className="truncate text-xs text-text-secondary">{portal.covers}</p>
          {withUrl && <PortalUrl portal={portal} />}
        </div>
        {connected ? (
          <>
            <ConnectedMark />
            <button
              type="button"
              onClick={() =>
                actions.patchSetup({ portals: state.setup.portals.filter((id) => id !== portal.id) })
              }
              className="text-xs font-medium text-text-secondary hover:text-text-primary hover:underline"
            >
              Disconnect
            </button>
          </>
        ) : failing ? (
          !open && (
            <>
              <BrokenMark label="Sign-in failing" />
              <button type="button" onClick={() => setOpen(true)} className={SMALL_BUTTON}>
                Reconnect
              </button>
            </>
          )
        ) : (
          !open && (
            <>
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="text-xs font-medium text-text-secondary hover:text-text-primary hover:underline"
                >
                  Remove
                </button>
              )}
              <button type="button" onClick={() => setOpen(true)} className={SMALL_BUTTON}>
                Connect
              </button>
            </>
          )
        )}
      </div>
      {open && !connected && (
        <form
          className="flex items-end gap-2 pl-11"
          onSubmit={(event) => {
            event.preventDefault();
            signIn();
          }}
        >
          {/* Uncontrolled on purpose: the prototype never reads or keeps what is typed. */}
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-xs text-text-secondary">Username</span>
            <input
              type="text"
              autoComplete="off"
              className="h-8 min-w-0 rounded-lg border border-outline px-2.5 text-[13px] outline-none focus:border-primary"
            />
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-xs text-text-secondary">Password</span>
            <input
              type="password"
              autoComplete="off"
              className="h-8 min-w-0 rounded-lg border border-outline px-2.5 text-[13px] outline-none focus:border-primary"
            />
          </label>
          <button type="submit" disabled={busy} className={`${SMALL_BUTTON} w-[76px]`}>
            {busy ? <Spinner /> : 'Sign in'}
          </button>
        </form>
      )}
    </div>
  );
}

function PayerRuleGroup({
  payer,
  rules,
  onChange,
}: {
  payer: string;
  rules: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    if (!rules.some((rule) => rule.toLowerCase() === text.toLowerCase())) onChange([...rules, text]);
    setDraft('');
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-outline px-3 py-2.5">
      <div className="flex items-baseline gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">{payer}</p>
        <p className="shrink-0 text-xs text-text-secondary">
          {rules.length === 0 ? 'No clinic rules' : `${rules.length} ${rules.length === 1 ? 'rule' : 'rules'}`}
        </p>
      </div>
      {rules.length > 0 && (
        <ul className="flex flex-col">
          {rules.map((rule) => (
            <li key={rule} className="flex items-start gap-2 border-t border-outline py-2">
              <span className="min-w-0 flex-1 text-[13px] leading-5 text-text-primary">{rule}</span>
              <button
                type="button"
                onClick={() => onChange(rules.filter((entry) => entry !== rule))}
                className="shrink-0 text-xs font-medium text-text-secondary hover:text-text-primary hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') add();
          }}
          aria-label={`New rule for ${payer}`}
          placeholder="For example: X-ray report attached for every MRI request"
          className="h-8 min-w-0 flex-1 rounded-lg border border-outline px-2.5 text-[13px] text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
        />
        <button type="button" disabled={!draft.trim()} onClick={add} className={SMALL_BUTTON}>
          Add
        </button>
      </div>
    </div>
  );
}

/** Names the tracker's records use for one payer. The redesigned versions list such a payer once. */
const PAYER_ALIASES: Record<string, string[]> = { UnitedHealthcare: ['UnitedHealthcare', 'UHC'] };

export function PayerRulesStep() {
  const { state, actions } = useAgent();
  const { version } = usePrototypeVersion();
  const { payerRules } = state.setup;
  const merged = isRedesign(version);
  const aliasesOf = (payer: string) => (merged ? PAYER_ALIASES[payer] ?? [payer] : [payer]);
  const aliased = merged ? Object.values(PAYER_ALIASES).flatMap((names) => names.slice(1)) : [];
  const known = PORTALS.flatMap((portal) => portal.payers).filter((payer) => !aliased.includes(payer));
  const extra = Object.keys(payerRules)
    .filter((payer) => !known.includes(payer) && !aliased.includes(payer))
    .sort((a, b) => a.localeCompare(b));
  const payers = [...known, ...extra];
  const rulesFor = (payer: string) => [...new Set(aliasesOf(payer).flatMap((name) => payerRules[name] ?? []))];

  const save = (payer: string, next: string[]) => {
    const updated = { ...payerRules };
    // A rule applies under every name the payer goes by, so a request finds it whichever name its record uses.
    for (const name of aliasesOf(payer)) {
      if (next.length > 0) updated[name] = next;
      else delete updated[name];
    }
    actions.patchSetup({ payerRules: updated });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-medium text-text-primary">Clinic rules for each payer</h3>
        <p className="text-[13px] leading-5 text-text-secondary">
          These sit on top of the payer's own criteria. The agent checks them on requests still being built or
          reviewed. Changing a rule does not rewrite a request that has already been submitted.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        {payers.map((payer) => (
          <PayerRuleGroup key={payer} payer={payer} rules={rulesFor(payer)} onChange={(next) => save(payer, next)} />
        ))}
      </div>
    </div>
  );
}

export function LevelStep() {
  const { state, actions } = useAgent();
  const current = state.setup.level;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-medium text-text-primary">How much the agent does on its own</h3>
        <p className="text-[13px] leading-5 text-text-secondary">
          The level applies to the next step of every request. Requests already submitted carry on as they are.
        </p>
      </div>
      <div role="radiogroup" aria-label="Agent level" className="flex flex-col gap-2.5">
        {AGENT_LEVELS.map((entry) => {
          const selected = entry.level === current;
          return (
            <button
              key={entry.level}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => actions.patchSetup({ level: entry.level })}
              className={`flex flex-col gap-2.5 rounded-xl px-3.5 py-3 text-left transition-colors ${
                selected ? 'border-2 border-primary bg-[#f6f7ff]' : 'border border-outline hover:border-primary/40'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                    selected ? 'border-primary' : 'border-black/30'
                  }`}
                >
                  {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
                </span>
                <span className="text-sm font-medium text-text-primary">
                  Level {entry.level}: {entry.name}
                </span>
                {entry.level === 2 && <span className="text-xs text-text-secondary">Default</span>}
              </span>
              <span className="grid grid-cols-2 gap-4 pl-[26px]">
                {[
                  { title: 'The agent', items: entry.agent },
                  { title: 'You', items: entry.you },
                ].map((column) => (
                  <span key={column.title} className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-text-secondary">{column.title}</span>
                    {column.items.map((item) => (
                      <span key={item} className="text-[13px] leading-[18px] text-text-primary">
                        {item}
                      </span>
                    ))}
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={`inline-flex h-8 items-center rounded-full px-3 text-[13px] transition-colors ${
                selected
                  ? 'bg-primary font-medium text-white'
                  : 'border border-outline bg-white text-text-primary hover:border-primary/40'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ChipToggles({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const on = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() =>
                onChange(on ? selected.filter((entry) => entry !== option.value) : [...selected, option.value])
              }
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors ${
                on
                  ? 'border border-primary bg-[#f6f7ff] font-medium text-primary'
                  : 'border border-outline bg-white text-text-secondary hover:border-primary/40'
              }`}
            >
              {on && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AgentCard({
  icon,
  name,
  description,
  children,
}: {
  icon: ReactNode;
  name: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={name} className="flex flex-col gap-4 rounded-xl border border-outline p-4">
      <header className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e7eafd] text-primary">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-text-primary">{name}</p>
          <p className="text-[13px] leading-5 text-text-secondary">{description}</p>
        </div>
      </header>
      <div className="flex flex-col gap-3.5 pl-12">{children}</div>
    </section>
  );
}

function Instructions({
  agent,
  value,
  placeholder,
  onChange,
}: {
  agent: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5 border-t border-outline pt-3.5">
      <span className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
        <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.75} />
        Instructions for the {agent}
      </span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={4}
        placeholder={placeholder}
        className="w-full resize-y rounded-lg border border-outline bg-white px-3 py-2 text-[13px] leading-5 text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
      />
      <span className="text-[11px] leading-4 text-text-secondary">
        Plain language works. The agent follows these on top of the settings above, and asks you when they conflict
        with a payer's rules.
      </span>
    </label>
  );
}

function PagerArrow({ direction, disabled, onClick, label }: { direction: 'prev' | 'next'; disabled: boolean; onClick: () => void; label: string }) {
  const Icon = direction === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-outline bg-white text-text-primary transition-colors hover:border-primary hover:text-primary disabled:pointer-events-none disabled:opacity-30"
    >
      <Icon className="h-4 w-4" strokeWidth={2} />
    </button>
  );
}

const CHANNEL_LABEL: Record<SourceChannel, string> = {
  portal: 'Payer portals',
  email: 'Email',
  fax: 'Fax',
  voicemail: 'Voicemail',
  sms: 'Texts',
};

function AgentsStep() {
  const { state, actions } = useAgent();
  const { response, drafting } = state.setup.agents;
  const setResponse = (patch: Partial<ResponseAgentSettings>) =>
    actions.patchSetup({ agents: { ...state.setup.agents, response: { ...response, ...patch } } });
  const setDrafting = (patch: Partial<DraftingAgentSettings>) =>
    actions.patchSetup({ agents: { ...state.setup.agents, drafting: { ...drafting, ...patch } } });
  const [index, setIndex] = useState(state.setupModal.agent === 'response' ? 1 : 0);
  const names = ['Drafting agent', 'Payer response agent'];
  // The redesigned versions show the agents by the design system's emblem only, so there are no characters to show or hide.
  const characters = !isRedesign(usePrototypeVersion().version);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {characters && (
          <AgentCharacter
            key={index}
            variant={index === 0 ? 'water' : 'flame'}
            className="h-[136px] w-[105px] shrink-0"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-base font-medium text-text-primary">The two agents on Level 2</h3>
          <p className="text-[13px] leading-5 text-text-secondary">
            One agent drafts each request for your approval. The other takes over once it's submitted and watches for
            the payer's answer. Changes apply to the next step of every request.
          </p>
          {characters && (
          <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 self-start text-[13px] text-text-primary">
            <button
              type="button"
              role="switch"
              aria-checked={state.setup.showCharacter}
              onClick={() => actions.patchSetup({ showCharacter: !state.setup.showCharacter })}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                state.setup.showCharacter ? 'bg-primary' : 'bg-[#e6e6e6]'
              }`}
            >
              <span
                className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left] ${
                  state.setup.showCharacter ? 'left-[18px]' : 'left-0.5'
                }`}
              />
            </button>
            Show the characters on the tracker cards
          </label>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <PagerArrow
          direction="prev"
          disabled={index === 0}
          onClick={() => setIndex(0)}
          label={`Previous: ${names[0]}`}
        />
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <p className="text-[13px] text-text-primary">
            <span className="text-text-secondary">Agent {index + 1} of 2{characters ? ' · ' : ': '}</span>
            <span className="font-medium">{names[index]}</span>
          </p>
          <div role="tablist" aria-label="Agents" className="flex items-center gap-1.5">
            {names.map((name, dot) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={dot === index}
                aria-label={name}
                onClick={() => setIndex(dot)}
                className={`h-1.5 rounded-full transition-all ${dot === index ? 'w-5 bg-primary' : 'w-1.5 bg-black/20 hover:bg-black/40'}`}
              />
            ))}
          </div>
        </div>
        <PagerArrow direction="next" disabled={index === 1} onClick={() => setIndex(1)} label={`Next: ${names[1]}`} />
      </div>

      {index === 1 ? (
        <AgentCard
          icon={<MailCheck className="h-[18px] w-[18px]" strokeWidth={1.75} />}
          name="Payer response agent"
          description="Waits for the payer's decision after a request is submitted, reads it, and updates the tracker."
        >
          <ChipToggles
            label="Watch for replies in"
            options={WATCH_CHANNELS.map((channel) => ({ value: channel, label: CHANNEL_LABEL[channel] }))}
            selected={response.channels}
            onChange={(next) => setResponse({ channels: next as SourceChannel[] })}
          />
          {response.channels.length === 0 && (
            <p className="-mt-2 text-xs text-[#b3261e]">Pick at least one, or the agent can't see the payer's answer.</p>
          )}
          <Segmented
            label="Check payer portals"
            value={response.checkEveryHours}
            options={[
              { value: 1, label: 'Every hour' },
              { value: 4, label: 'Every 4 hours' },
              { value: 24, label: 'Once a day' },
            ]}
            onChange={(value) => setResponse({ checkEveryHours: value })}
          />
          <Segmented
            label="Follow up with the payer when there's no decision after"
            value={response.followUpDays}
            options={[
              { value: 3, label: '3 business days' },
              { value: 5, label: '5 business days' },
              { value: 7, label: '7 business days' },
            ]}
            onChange={(value) => setResponse({ followUpDays: value })}
          />
          <Segmented
            label="When the payer approves"
            value={response.onApproval}
            options={[
              { value: 'record', label: 'Record it on the tracker' },
              { value: 'confirm', label: 'Ask me to confirm first' },
            ]}
            onChange={(value) => setResponse({ onApproval: value })}
          />
          <Instructions
            agent="payer response agent"
            value={response.instructions}
            onChange={(value) => setResponse({ instructions: value })}
            placeholder="For example: If Humana hasn't decided after 3 days, call them instead of checking the portal. Send every denial to Emma Smith before drafting an appeal."
          />
        </AgentCard>
      ) : (
        <AgentCard
          icon={<FileStack className="h-[18px] w-[18px]" strokeWidth={1.75} />}
          name="Drafting agent"
          description="Matches payer criteria to the chart and builds the request and packet for you to approve."
        >
          <Segmented
            label="Start a draft when"
            value={drafting.startWhen}
            options={[
              { value: 'order_signed', label: 'An order is signed' },
              { value: 'needs_auth', label: 'A request moves to Needs Authorization' },
            ]}
            onChange={(value) => setDrafting({ startWhen: value })}
          />
          <ChipToggles
            label="Always add to the packet, when the chart has it"
            options={PACKET_DOCUMENTS.map((doc) => ({ value: doc, label: doc }))}
            selected={drafting.alwaysInclude}
            onChange={(next) => setDrafting({ alwaysInclude: next })}
          />
          <Segmented
            label="When the chart is missing something the payer needs"
            value={drafting.onMissing}
            options={[
              { value: 'task_provider', label: 'Send a task to the ordering provider' },
              { value: 'ask_me', label: 'Ask me first' },
            ]}
            onChange={(value) => setDrafting({ onMissing: value })}
          />
          <Instructions
            agent="drafting agent"
            value={drafting.instructions}
            onChange={(value) => setDrafting({ instructions: value })}
            placeholder="For example: For MRI requests, attach the most recent X-ray report. For therapy, list the visits already used this year in the request."
          />
        </AgentCard>
      )}
    </div>
  );
}

function AddPortal({ onDone }: { onDone: () => void }) {
  const { state, actions } = useAgent();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('https://');
  const [covers, setCovers] = useState('');
  const ok = name.trim() !== '' && validUrl(url);
  const field = 'h-8 min-w-0 rounded-lg border border-outline px-2.5 text-[13px] text-text-primary outline-none focus:border-primary';

  return (
    <form
      aria-label="Add a portal"
      className="flex flex-col gap-2.5 rounded-xl border border-primary/30 bg-[#f6f7ff] p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ok) return;
        const portal = { id: `custom-${crypto.randomUUID().slice(0, 8)}`, name: name.trim(), url: url.trim(), covers: covers.trim() };
        actions.patchSetup({ customPortals: [...state.setup.customPortals, portal] });
        onDone();
      }}
    >
      <p className="text-[13px] font-medium text-text-primary">Add a portal</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-text-secondary">Portal name</span>
          <input value={name} autoFocus onChange={(event) => setName(event.target.value)} placeholder="For example: Carelon" className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-text-secondary">Payers it reaches</span>
          <input value={covers} onChange={(event) => setCovers(event.target.value)} placeholder="Anthem, Wellpoint" className={field} />
        </label>
        <label className="col-span-2 flex flex-col gap-1">
          <span className="text-xs text-text-secondary">Portal URL</span>
          <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" className={field} />
          {url.trim() !== 'https://' && url.trim() !== '' && !validUrl(url) && (
            <span className="text-[11px] text-[#b3261e]">Enter the full address, starting with https://</span>
          )}
        </label>
      </div>
      <div className="flex items-center gap-2">
        <button type="submit" disabled={!ok} className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-[13px] font-medium text-white disabled:opacity-40">
          Add portal
        </button>
        <button type="button" onClick={onDone} className="h-8 px-2 text-[13px] font-medium text-text-secondary hover:text-text-primary">
          Cancel
        </button>
        <p className="ml-auto text-[11px] text-text-secondary">You sign in after it is added.</p>
      </div>
    </form>
  );
}

/** `full` lists every portal at full height, for a page with room for them. */
export function PortalsStep({ full = false }: { full?: boolean }) {
  const { state, actions } = useAgent();
  const { version } = usePrototypeVersion();
  const listed = hasPortalList(version);
  const [adding, setAdding] = useState(false);
  const custom: Portal[] = state.setup.customPortals.map((entry) => ({
    id: entry.id,
    name: entry.name,
    covers: entry.covers || 'Payers not listed',
    payers: [],
    url: entry.url,
  }));
  const portals = listed ? [...PORTALS, ...custom] : PORTALS;
  const showBroken = hasAttentionActivity(version) && state.setup.complete;
  const connectedCount = portals.filter(
    (portal) => state.setup.portals.includes(portal.id) && !(showBroken && connectionBroken(state.setup, portal.id)),
  ).length;
  const allConnected = connectedCount === portals.length;
  const remove = (id: string) =>
    actions.patchSetup({
      customPortals: state.setup.customPortals.filter((entry) => entry.id !== id),
      portals: state.setup.portals.filter((entry) => entry !== id),
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-medium text-text-primary">Where you submit requests</h3>
        <p className="text-[13px] leading-5 text-text-secondary">
          Sign in once to each portal you use. The agent fills in each request and submits it after you approve, then
          checks back for the answer. One sign-in can reach several payers.
        </p>
      </div>

      {listed ? (
        <div className="flex flex-col overflow-hidden rounded-xl border border-outline">
          <div className="flex items-center gap-2 border-b border-outline bg-[#fafafa] px-3 py-2">
            <p className="text-[13px] font-medium text-text-primary">
              {portals.length} {portals.length === 1 ? 'portal' : 'portals'}
            </p>
            <span className="text-xs text-text-secondary">· {connectedCount} connected</span>
            <button
              type="button"
              onClick={() => setAdding(true)}
              disabled={adding}
              className="ml-auto inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              Add portal
            </button>
          </div>
          {adding && (
            <div className="border-b border-outline p-2">
              <AddPortal onDone={() => setAdding(false)} />
            </div>
          )}
          <ul aria-label="Portals" className={full ? '' : 'max-h-[300px] overflow-y-auto overscroll-contain'}>
            {portals.map((portal, index) => (
              <li key={portal.id} className={index > 0 ? 'border-t border-outline' : ''}>
                <PortalRow
                  portal={portal}
                  withUrl
                  onRemove={portal.id.startsWith('custom-') ? () => remove(portal.id) : undefined}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-col rounded-xl border border-outline">
          {PORTALS.map((portal, index) => (
            <div key={portal.id} className={index > 0 ? 'border-t border-outline' : ''}>
              <PortalRow portal={portal} />
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          data-tour="setup-demo"
          disabled={allConnected}
          onClick={() =>
            actions.patchSetup({
              portals: portals.map((portal) => portal.id),
              ...(showBroken ? { reconnected: [...new Set([...state.setup.reconnected, ...portals.map((portal) => portal.id)])] } : {}),
            })
          }
          className={SMALL_BUTTON}
        >
          Use demo sign-ins for all
        </button>
        <p className="min-w-0 flex-1 text-xs leading-4 text-text-secondary">
          Prototype: do not enter real sign-ins. Nothing typed here is saved or sent.
        </p>
      </div>
    </div>
  );
}

/** First-run setup, and the same screens as Agent settings afterwards. */
export default function AgentSetupModal() {
  const { state, actions, levels } = useAgent();
  const { version } = usePrototypeVersion();
  // The redesigned versions speak of the agents in the plural everywhere, as their pages do.
  const redesign = isRedesign(version);
  const setUpTitle = redesign ? 'Set up the authorization agents' : 'Set up the authorization agent';
  const { open } = state.setupModal;
  const { setup } = state;
  const settings = setup.complete;
  const levelSteps = setup.level === 2 ? ['Agent level', 'Agents'] : ['Agent level'];
  const steps = settings ? (levels ? [...SETTINGS_STEPS, ...levelSteps] : SETTINGS_STEPS) : SETUP_STEPS;
  const step = Math.min(state.setupModal.step, steps.length - 1);
  const asPage = settings && hasSettingsPage(version);

  useEffect(() => {
    if (!open || asPage) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') actions.closeSetup();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, asPage, actions]);

  // Agent 6 shows settings as a page in the tracker; first-run setup stays here.
  if (!open || asPage) return null;

  const last = step === steps.length - 1;
  const canContinue = step === 0 ? setup.emailConnected : step === 1 ? setup.portals.length > 0 : true;
  const blocker =
    step === 0 ? 'Connect the clinic inbox to continue.' : step === 1 ? 'Connect at least one portal to continue.' : '';

  const finish = () => {
    if (!settings) actions.patchSetup({ complete: true });
    actions.closeSetup();
  };

  return createPortal(
    <div className={`fixed inset-0 z-[10010] flex items-center justify-center bg-black/40 p-6 ${redesign ? 'afd' : ''}`}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={settings ? 'Agent settings' : setUpTitle}
        data-tour="setup-modal"
        className="flex max-h-full w-[580px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0px_16px_48px_rgba(0,0,0,0.24)]"
      >
        <header className="flex shrink-0 items-center gap-2.5 px-5 pb-3 pt-4">
          <AgentMark size={24} />
          <h2 className="flex-1 text-base font-medium text-text-primary">{settings ? 'Agent settings' : setUpTitle}</h2>
          <button
            type="button"
            onClick={actions.closeSetup}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-variant"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>

        <nav aria-label="Setup steps" className="flex shrink-0 gap-2 px-5 pb-4">
          {steps.map((label, index) => {
            const reachable = settings || index <= step;
            return (
              <button
                key={label}
                type="button"
                disabled={!reachable}
                aria-current={index === step ? 'step' : undefined}
                onClick={() => actions.setSetupStep(index)}
                className="flex min-w-0 flex-1 flex-col gap-1.5 text-left disabled:cursor-default"
              >
                <span className={`h-1 rounded-full ${index <= step ? 'bg-primary' : 'bg-black/10'}`} />
                <span
                  className={`text-xs ${
                    index === step ? 'font-medium text-primary' : reachable ? 'text-text-primary' : 'text-text-secondary'
                  }`}
                >
                  {index + 1}. {label}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          {step === 0 && <InboxesStep />}
          {step === 1 && <PortalsStep />}
          {step === 2 && <PayerRulesStep />}
          {step === LEVEL_STEP && <LevelStep />}
          {step === AGENTS_STEP && <AgentsStep />}
        </div>

        <footer className="flex shrink-0 items-center gap-3 border-t border-outline px-5 py-3">
          {settings && (
            <button
              type="button"
              onClick={() => {
                actions.patchSetup({ complete: false });
                actions.closeSetup();
              }}
              className="text-[13px] font-medium text-[#b3261e] hover:underline"
            >
              {redesign ? 'Turn the agents off' : 'Turn the agent off'}
            </button>
          )}
          {!settings && !canContinue && <p className="text-xs text-text-secondary">{blocker}</p>}
          <span className="flex-1" />
          {step > 0 && (
            <button type="button" onClick={() => actions.setSetupStep(step - 1)} className={SECONDARY_BUTTON}>
              Back
            </button>
          )}
          {last ? (
            <button type="button" data-tour="setup-finish" onClick={finish} className={PRIMARY_BUTTON}>
              {settings ? 'Done' : redesign ? 'Turn the agents on' : 'Turn the agent on'}
            </button>
          ) : (
            <button
              type="button"
              data-tour="setup-next"
              disabled={!canContinue}
              onClick={() => actions.setSetupStep(step + 1)}
              className={PRIMARY_BUTTON}
            >
              Continue
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
