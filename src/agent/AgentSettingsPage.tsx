import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, Clock, FileStack, Info, ListChecks, MailCheck, Minus, Pencil, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { Emblem } from '../agent5/parts';
import { AGENT_COLOR, MARK_COLORS } from '../agent5/model';
import { useAgent } from './agentStore';
import { InboxesStep, LevelStep, PayerRulesStep, PortalsStep } from './AgentSetupModal';
import { AGENTS_STEP, INBOXES_STEP, LEVEL_STEP, PACKET_DOCUMENTS, PAYER_RULES_STEP, SETTINGS_PAYERS, WATCH_CHANNELS, settingsPayers } from './scripts';
import { Spinner } from './ui';
import { hasOneAgent, hasSettingsFeedback, usePrototypeVersion } from '../prototypeVersion';
import {
  DocumentReadingLine,
  DraftingNoteReading,
  FollowUpHint,
  PrecedenceNote,
  ResponseNoteReading,
  TimingSummary,
  UsualAnswer,
} from '../agent61/SettingsFeedback';
import { customPayers } from '../agent61/settingsModel';
import type {
  AgentNote,
  AgentTeam,
  CustomDocument,
  DraftingAgentSettings,
  Interval,
  ResponseAgentSettings,
  SourceChannel,
  TimeUnit,
} from './types';

type Tab = 'drafting' | 'response' | 'inboxes' | 'portals' | 'rules' | 'level';

/** The two agents, listed in the left bar. */
const AGENT_ROWS: Array<{ id: keyof AgentTeam; name: string; description: string }> = [
  {
    id: 'drafting',
    name: 'Drafting agent',
    description: 'Matches payer criteria to the chart and builds the request and packet for you to approve.',
  },
  {
    id: 'response',
    name: 'Payer response agent',
    description: "Waits for the payer's decision after a request is submitted, reads it, and updates the tracker.",
  },
];

/** The same two sets of settings where there is one agent: named for the half of its work each one covers. */
const ONE_AGENT_ROWS: typeof AGENT_ROWS = [
  {
    id: 'drafting',
    name: 'Building requests',
    description: 'How the agent matches payer criteria to the chart and builds the request and packet for you to approve.',
  },
  {
    id: 'response',
    name: 'Payer answers',
    description: "How the agent waits for the payer's decision after a request is submitted, reads it, and updates the tracker.",
  },
];

/** What the agents work through, as tabs above the content. */
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'inboxes', label: 'Inboxes' },
  { id: 'portals', label: 'Payer portals' },
  { id: 'rules', label: 'Payer rules' },
  { id: 'level', label: 'Agent level' },
];

const CHANNEL_LABEL: Record<SourceChannel, string> = {
  portal: 'Payer portals',
  email: 'Email',
  fax: 'Fax',
  voicemail: 'Voicemail',
  sms: 'Texts',
};

/** Column headings short enough for a narrow column. */
const PAYER_SHORT: Record<string, string> = { UnitedHealthcare: 'UHC', Medicare: 'Medicare' };

const PRIMARY = 'inline-flex h-8 items-center justify-center rounded-full bg-primary px-4 text-[13px] font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-40';
const DANGER = 'inline-flex h-8 items-center justify-center rounded-full bg-[#b3261e] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#8c1d17]';
const SECONDARY = 'inline-flex h-8 items-center justify-center rounded-full border border-outline bg-white px-4 text-[13px] font-medium text-text-primary transition-colors hover:bg-surface-variant';
const ICON_BUTTON = 'flex h-7 w-7 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-variant hover:text-text-primary';

function tabFor(step: number, agent: keyof AgentTeam | undefined): Tab {
  if (step === INBOXES_STEP) return 'inboxes';
  if (step === 1) return 'portals';
  if (step === PAYER_RULES_STEP) return 'rules';
  if (step === LEVEL_STEP) return 'level';
  if (step === AGENTS_STEP && agent === 'response') return 'response';
  return 'drafting';
}

function Card({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col rounded-[14px] border border-outline bg-white">
      <header className="flex items-start gap-3 border-b border-outline px-5 py-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline text-text-secondary">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium leading-5 text-text-primary">{title}</h2>
          <p className="text-[13px] leading-5 text-text-secondary">{subtitle}</p>
        </div>
      </header>
      <div className="flex flex-col gap-4 px-5 py-4">{children}</div>
    </section>
  );
}

function Label({ children }: { children: string }) {
  return <span className="text-xs font-medium text-text-secondary">{children}</span>;
}

/** A box that reads checked, unchecked, or partly checked when some payers have the document and some do not. */
function Tick({ state, label, onClick }: { state: 'on' | 'off' | 'some'; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === 'some' ? 'mixed' : state === 'on'}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`mx-auto flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-colors ${
        state === 'off' ? 'border-black/25 bg-white hover:border-primary' : 'border-primary bg-primary text-white'
      }`}
    >
      {state === 'on' && <Check className="h-3 w-3" strokeWidth={3} />}
      {state === 'some' && <Minus className="h-3 w-3" strokeWidth={3} />}
    </button>
  );
}

const LEADING_FILLER = /^(?:any|all|the|a|an|our|most recent|latest|recent)\s+/i;
const CLAUSE_BREAK = /[.,;:!?\n()]|\s[-–—]\s|\s(?:from|for|within|in the last|over the last|that|which|when|where|showing|dated|signed by|if|so)\s/i;

/** Stands in for the agent naming a document from its description: the first clause, at most five words. */
function nameFor(description: string): string {
  let clause = description.replace(/^["'\s]+|["'\s]+$/g, '').split(CLAUSE_BREAK)[0].trim();
  while (LEADING_FILLER.test(clause)) clause = clause.replace(LEADING_FILLER, '');
  const words = clause.split(/\s+/).filter(Boolean).slice(0, 5).join(' ') || 'Custom document';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Where the clinic describes a document type in its own words, and the agent names it. */
function DocumentForm({
  initial = '',
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  submitLabel: string;
  onSubmit: (description: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const [naming, setNaming] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  const submit = () => {
    const clean = text.trim();
    if (!clean || naming) return;
    setNaming(true);
    timer.current = window.setTimeout(() => onSubmit(clean), 450);
  };

  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-[#f6f7ff] p-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label className="flex items-start gap-2 rounded-lg border border-outline bg-white px-2.5 py-2 focus-within:border-primary">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} />
        <textarea
          value={text}
          autoFocus
          rows={2}
          disabled={naming}
          aria-label="Describe the document"
          placeholder="Describe the document, e.g. 'Physical therapy notes from the last 6 weeks'"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
            if (event.key === 'Escape') {
              event.stopPropagation();
              onCancel();
            }
          }}
          className="min-w-0 flex-1 resize-none bg-transparent text-[13px] leading-5 text-text-primary outline-none placeholder:text-text-secondary disabled:text-text-secondary"
        />
      </label>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-xs leading-4 text-text-secondary">
          {naming ? 'Naming it…' : 'The agent looks in each chart for a document that matches, and names it for this table.'}
        </p>
        <button type="button" onClick={onCancel} className="h-8 px-2 text-[13px] font-medium text-text-secondary hover:text-text-primary">
          Cancel
        </button>
        <button type="submit" disabled={!text.trim() || naming} className={`${PRIMARY} w-[92px] gap-1.5`}>
          {naming ? <Spinner /> : <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />}
          {!naming && submitLabel}
        </button>
      </div>
    </form>
  );
}

/**
 * Documents down the side, payers across the top: one click adds or drops a document for one payer, or
 * for all of them. Under the built-in documents sit the ones the clinic described.
 */
function PacketMatrix({ drafting, onChange }: { drafting: DraftingAgentSettings; onChange: (patch: Partial<DraftingAgentSettings>) => void }) {
  const { packetByPayer: value, customDocuments } = drafting;
  // Agent 6.1: a described document says back what the agent will look for.
  const feedback = hasSettingsFeedback(usePrototypeVersion().version);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const rows: Array<{ key: string; name: string; custom?: CustomDocument }> = [
    ...PACKET_DOCUMENTS.map((name) => ({ key: name, name })),
    ...customDocuments.map((doc) => ({ key: doc.id, name: doc.name, custom: doc })),
  ];
  const columns = SETTINGS_PAYERS.length + 2;

  const has = (payer: string, doc: string) => (value[payer] ?? []).includes(doc);
  const toggle = (payer: string, doc: string) =>
    onChange({
      packetByPayer: { ...value, [payer]: has(payer, doc) ? value[payer].filter((entry) => entry !== doc) : [...(value[payer] ?? []), doc] },
    });
  const toggleAll = (doc: string) => {
    const every = SETTINGS_PAYERS.every((payer) => has(payer, doc));
    onChange({
      packetByPayer: {
        ...value,
        ...Object.fromEntries(
          SETTINGS_PAYERS.map((payer) => {
            const list = (value[payer] ?? []).filter((entry) => entry !== doc);
            return [payer, every ? list : [...list, doc]];
          }),
        ),
      },
    });
  };
  // A new type goes to every payer, since most clinics want it everywhere; a click on a payer takes it out.
  const add = (description: string) => {
    const doc = { id: `doc-${crypto.randomUUID().slice(0, 8)}`, name: nameFor(description), description };
    onChange({
      customDocuments: [...customDocuments, doc],
      packetByPayer: { ...value, ...Object.fromEntries(SETTINGS_PAYERS.map((payer) => [payer, [...(value[payer] ?? []), doc.id]])) },
    });
    setAdding(false);
  };
  const rewrite = (id: string, description: string) => {
    onChange({ customDocuments: customDocuments.map((doc) => (doc.id === id ? { ...doc, name: nameFor(description), description } : doc)) });
    setEditing(null);
  };
  const remove = (id: string) =>
    onChange({
      customDocuments: customDocuments.filter((doc) => doc.id !== id),
      packetByPayer: Object.fromEntries(Object.entries(value).map(([payer, list]) => [payer, list.filter((entry) => entry !== id)])),
    });

  return (
    <div className="overflow-x-auto rounded-lg border border-outline">
      <table className="w-full min-w-[560px] border-collapse text-[13px]">
        <thead>
          <tr className="h-9 border-b border-outline bg-[#fafafa] text-xs text-text-secondary">
            <th className="min-w-[150px] px-3 text-left font-medium">Document</th>
            <th className="w-[76px] min-w-[76px] whitespace-nowrap border-x border-outline px-1 text-center font-medium text-text-primary">All payers</th>
            {SETTINGS_PAYERS.map((payer) => (
              <th key={payer} title={payer} className="w-[64px] min-w-[64px] whitespace-nowrap px-1 text-center font-medium">
                {PAYER_SHORT[payer] ?? payer}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, name, custom }) => {
            if (custom && editing === custom.id) {
              return (
                <tr key={key} className="border-b border-outline">
                  <td colSpan={columns} className="p-2">
                    <DocumentForm
                      initial={custom.description}
                      submitLabel="Save"
                      onSubmit={(description) => rewrite(custom.id, description)}
                      onCancel={() => setEditing(null)}
                    />
                  </td>
                </tr>
              );
            }
            const count = SETTINGS_PAYERS.filter((payer) => has(payer, key)).length;
            const all = count === SETTINGS_PAYERS.length ? 'on' : count === 0 ? 'off' : 'some';
            const read = feedback && custom;
            return (
              <Fragment key={key}>
              <tr className={`group h-10 ${read ? '' : 'border-b border-outline'}`}>
                <td className="w-full max-w-0 px-3">
                  {custom ? (
                    <div className="flex items-center gap-1.5 py-1.5">
                      <div className="min-w-0 flex-1" title={custom.description}>
                        <p className="flex items-center gap-1 truncate text-text-primary">
                          <Sparkles className="h-3 w-3 shrink-0 text-primary" strokeWidth={2} aria-label="Described by you" />
                          <span className="truncate">{name}</span>
                        </p>
                        <p className="truncate text-xs leading-4 text-text-secondary">{custom.description}</p>
                      </div>
                      <span className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setAdding(false);
                            setEditing(custom.id);
                          }}
                          aria-label={`Edit ${name}`}
                          title="Edit the description"
                          className={ICON_BUTTON}
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(custom.id)}
                          aria-label={`Delete ${name}`}
                          title="Delete"
                          className={`${ICON_BUTTON} hover:text-[#b3261e]`}
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                        </button>
                      </span>
                    </div>
                  ) : (
                    <span className="block truncate text-text-primary">{name}</span>
                  )}
                </td>
                <td className="border-x border-outline bg-[#fafbff]">
                  <Tick state={all} label={`${name} for all payers`} onClick={() => toggleAll(key)} />
                </td>
                {SETTINGS_PAYERS.map((payer) => (
                  <td key={payer}>
                    <Tick state={has(payer, key) ? 'on' : 'off'} label={`${name} for ${payer}`} onClick={() => toggle(payer, key)} />
                  </td>
                ))}
              </tr>
              {read && (
                <tr className="border-b border-outline">
                  <td colSpan={columns} className="px-3 pb-2">
                    <DocumentReadingLine description={custom.description} />
                  </td>
                </tr>
              )}
              </Fragment>
            );
          })}
          <tr>
            <td colSpan={columns} className={adding ? 'p-2' : 'px-1.5 py-1'}>
              {adding ? (
                <DocumentForm submitLabel="Add" onSubmit={add} onCancel={() => setAdding(false)} />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setAdding(true);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  Add document type
                </button>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function IntervalInput({
  value,
  muted,
  label,
  onChange,
}: {
  value: Interval;
  muted: boolean;
  label: string;
  onChange: (next: Interval) => void;
}) {
  const [text, setText] = useState(String(value.value));
  const [seen, setSeen] = useState(value.value);
  if (seen !== value.value) {
    setSeen(value.value);
    setText(String(value.value));
  }
  const tone = muted ? 'text-text-secondary' : 'text-text-primary font-medium';
  return (
    <span className="inline-flex h-8 items-center overflow-hidden rounded-lg border border-outline bg-white focus-within:border-primary">
      <input
        value={text}
        inputMode="numeric"
        aria-label={`${label}, number`}
        onChange={(event) => {
          const next = event.target.value.replace(/\D/g, '').slice(0, 3);
          setText(next);
          const amount = Number(next);
          if (next !== '' && amount > 0) onChange({ ...value, value: amount });
        }}
        onBlur={() => setText(String(value.value))}
        className={`h-full w-11 bg-transparent px-2 text-right text-[13px] tabular-nums outline-none ${tone}`}
      />
      <select
        value={value.unit}
        aria-label={`${label}, unit`}
        onChange={(event) => onChange({ ...value, unit: event.target.value as TimeUnit })}
        className={`h-full w-[84px] border-l border-outline bg-transparent pl-1.5 pr-1 text-[13px] outline-none ${tone}`}
      >
        <option value="minutes">{value.value === 1 ? 'minute' : 'minutes'}</option>
        <option value="hours">{value.value === 1 ? 'hour' : 'hours'}</option>
        <option value="days">{value.value === 1 ? 'day' : 'days'}</option>
      </select>
    </span>
  );
}

/**
 * The defaults on top, then every payer. A payer shows the defaults in grey until one of its values is
 * changed, and a reset puts it back on the defaults.
 */
function TimingTable({
  response,
  payers,
  onChange,
  advice,
}: {
  response: ResponseAgentSettings;
  payers: string[];
  onChange: (patch: Partial<ResponseAgentSettings>) => void;
  /** Agent 6.1: each payer's usual answer time and a suggested follow-up, and a way to that payer's rules. */
  advice?: { rules: Record<string, string[]>; onOpenRules: () => void };
}) {
  const { timingByPayer } = response;
  const [onlyCustom, setOnlyCustom] = useState(false);
  const custom = customPayers(response, payers);
  const shown = advice && onlyCustom && custom.length > 0 ? custom : payers;
  const setPayer = (payer: string, field: 'checkEvery' | 'followUpAfter', next: Interval) =>
    onChange({ timingByPayer: { ...timingByPayer, [payer]: { ...timingByPayer[payer], [field]: next } } });
  const reset = (payer: string) => {
    const rest = { ...timingByPayer };
    delete rest[payer];
    onChange({ timingByPayer: rest });
  };

  return (
    <>
    {advice && <TimingSummary response={response} payers={payers} onlyCustom={onlyCustom} onOnlyCustom={setOnlyCustom} onChange={onChange} />}
    <div className="overflow-x-auto rounded-lg border border-outline">
      <table className="w-full min-w-[560px] border-collapse text-[13px]">
        <thead>
          <tr className="h-9 border-b border-outline bg-[#fafafa] text-left text-xs text-text-secondary">
            <th className="px-3 font-medium">Payer</th>
            <th className="px-3 font-medium">Check the portal every</th>
            <th className="px-3 font-medium">Follow up when there's no decision after</th>
            {advice && <th className="px-3 font-medium">Its rules</th>}
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          <tr className="h-12 border-b border-outline bg-[#fafbff]">
            <td className="px-3">
              <span className="font-medium text-text-primary">All payers</span>
              <span className="block text-[11px] leading-4 text-text-secondary">Default</span>
            </td>
            <td className="px-3">
              <IntervalInput label="Default portal check" value={response.checkEvery} muted={false} onChange={(next) => onChange({ checkEvery: next })} />
            </td>
            <td className="px-3">
              <IntervalInput label="Default follow-up" value={response.followUpAfter} muted={false} onChange={(next) => onChange({ followUpAfter: next })} />
            </td>
            {advice && <td />}
            <td />
          </tr>
          {shown.map((payer) => {
            const own = timingByPayer[payer];
            return (
              <tr key={payer} className="h-12 border-b border-outline last:border-b-0">
                <td className="px-3">
                  <span className="text-text-primary">{payer}</span>
                  {own && <span className={advice ? 'ml-1.5 text-[11px] leading-4 text-primary' : 'block text-[11px] leading-4 text-primary'}>Custom</span>}
                  {advice && <UsualAnswer payer={payer} response={response} />}
                </td>
                <td className="px-3">
                  <IntervalInput
                    label={`${payer} portal check`}
                    value={own?.checkEvery ?? response.checkEvery}
                    muted={!own?.checkEvery}
                    onChange={(next) => setPayer(payer, 'checkEvery', next)}
                  />
                </td>
                <td className="px-3">
                  <span className="flex items-center gap-2">
                    <IntervalInput
                      label={`${payer} follow-up`}
                      value={own?.followUpAfter ?? response.followUpAfter}
                      muted={!own?.followUpAfter}
                      onChange={(next) => setPayer(payer, 'followUpAfter', next)}
                    />
                    {advice && <FollowUpHint payer={payer} response={response} onApply={(next) => setPayer(payer, 'followUpAfter', next)} />}
                  </span>
                </td>
                {advice && (
                  <td className="px-3">
                    <button type="button" onClick={advice.onOpenRules} title={`Open ${payer}'s rules`} className="whitespace-nowrap text-[13px] font-medium text-primary hover:underline">
                      {(advice.rules[payer] ?? []).length === 0 ? 'Add rules' : `${advice.rules[payer].length} ${advice.rules[payer].length === 1 ? 'rule' : 'rules'}`}
                    </button>
                  </td>
                )}
                <td className="pr-2">
                  {own && (
                    <button type="button" onClick={() => reset(payer)} aria-label={`Use the defaults for ${payer}`} title="Use the defaults" className={ICON_BUTTON}>
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}

function NoteRow({
  note,
  index,
  onSave,
  onDelete,
  reading,
}: {
  note: AgentNote;
  index: number;
  onSave: (text: string) => void;
  onDelete: () => void;
  /** Agent 6.1: how the agent reads the instruction, shown under it. */
  reading?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  const save = () => {
    if (!text.trim()) return;
    onSave(text.trim());
    setEditing(false);
  };

  return (
    <li className="group flex items-start gap-3 border-b border-outline px-3 py-2.5 last:border-b-0">
      <span className="mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#eef1fe] px-1 text-[11px] font-medium tabular-nums text-primary">
        {index + 1}
      </span>
      {editing ? (
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <textarea
            value={text}
            autoFocus
            rows={2}
            aria-label={`Edit instruction ${index + 1}`}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                save();
              }
              if (event.key === 'Escape') {
                event.stopPropagation();
                setText(note.text);
                setEditing(false);
              }
            }}
            className="w-full resize-y rounded-lg border border-primary bg-white px-2.5 py-1.5 text-[13px] leading-5 text-text-primary outline-none"
          />
          <div className="flex items-center gap-2">
            <button type="button" onClick={save} disabled={!text.trim()} className={PRIMARY}>
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setText(note.text);
                setEditing(false);
              }}
              className="h-8 px-2 text-[13px] font-medium text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          {reading ? (
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="text-[13px] leading-5 text-text-primary">{note.text}</p>
              {reading}
            </div>
          ) : (
            <p className="min-w-0 flex-1 text-[13px] leading-5 text-text-primary">{note.text}</p>
          )}
          <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
            <button type="button" onClick={() => setEditing(true)} aria-label={`Edit instruction ${index + 1}`} title="Edit" className={ICON_BUTTON}>
              <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <button type="button" onClick={onDelete} aria-label={`Delete instruction ${index + 1}`} title="Delete" className={`${ICON_BUTTON} hover:text-[#b3261e]`}>
              <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </span>
        </>
      )}
    </li>
  );
}

/** The clinic's instructions to one agent, each on its own line so it can be read, changed, or taken out. */
function Notes({
  notes,
  suggestions,
  placeholder,
  onChange,
  reading,
}: {
  notes: AgentNote[];
  suggestions: string[];
  placeholder: string;
  onChange: (next: AgentNote[]) => void;
  /** Agent 6.1: what to show under each instruction, so the clinic can see it was understood. */
  reading?: (note: AgentNote) => ReactNode;
}) {
  const [draft, setDraft] = useState('');
  const add = (text: string) => {
    const clean = text.trim();
    if (!clean || notes.some((note) => note.text.toLowerCase() === clean.toLowerCase())) return;
    onChange([...notes, { id: `note-${crypto.randomUUID().slice(0, 8)}`, text: clean }]);
    setDraft('');
  };
  const offered = suggestions.filter((text) => !notes.some((note) => note.text === text));

  return (
    <>
      {notes.length > 0 ? (
        <ol aria-label="Instructions" className="flex flex-col rounded-lg border border-outline">
          {notes.map((note, index) => (
            <NoteRow
              key={note.id}
              note={note}
              index={index}
              onSave={(text) => onChange(notes.map((entry) => (entry.id === note.id ? { ...entry, text } : entry)))}
              onDelete={() => onChange(notes.filter((entry) => entry.id !== note.id))}
              reading={reading?.(note)}
            />
          ))}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed border-outline px-3 py-3 text-[13px] text-text-secondary">
          No instructions yet. The agent works from the settings above and each payer's criteria.
        </p>
      )}
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add(draft);
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="New instruction"
          placeholder={placeholder}
          className="h-9 min-w-0 flex-1 rounded-lg border border-outline px-3 text-[13px] text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
        />
        <button type="submit" disabled={!draft.trim()} className={`${SECONDARY} gap-1 disabled:opacity-40`}>
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          Add
        </button>
      </form>
      {offered.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label>Suggestions</Label>
          <div className="flex flex-wrap gap-1.5">
            {offered.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => add(text)}
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-outline bg-white px-3 py-1 text-left text-[13px] text-text-primary transition-colors hover:border-primary/40 hover:bg-[#f6f7ff]"
              >
                <Plus className="h-3 w-3 shrink-0 text-text-secondary" strokeWidth={2} />
                {text}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}


function DraftingSettings({ drafting, onChange }: { drafting: DraftingAgentSettings; onChange: (patch: Partial<DraftingAgentSettings>) => void }) {
  const feedback = hasSettingsFeedback(usePrototypeVersion().version);
  return (
    <>
      <Card
        icon={<FileStack className="h-4 w-4" strokeWidth={1.75} />}
        title="Packet documents by payer"
        subtitle="What the agent adds to each payer's packet, on top of the payer's criteria, when the chart has it. Describe your own document types at the bottom."
      >
        <PacketMatrix drafting={drafting} onChange={onChange} />
      </Card>
      <Card
        icon={<ListChecks className="h-4 w-4" strokeWidth={1.75} />}
        title="How I will work"
        subtitle={
          feedback
            ? 'Your instructions, one per line. Under each one is how the agent reads it, so you can see it was understood before you save.'
            : "Your instructions, one per line. The agent follows them on top of the settings above, and asks you when one conflicts with a payer's rules."
        }
      >
        {feedback && <PrecedenceNote controls="the grid above" />}
        <Notes
          notes={drafting.notes}
          onChange={(next) => onChange({ notes: next })}
          placeholder="For example: For MRI requests, attach the most recent X-ray report"
          suggestions={[
            'For MRI requests, attach the most recent X-ray report',
            'For therapy, list the visits already used this year in the request',
            'Send every Medicare draft to me for review',
            ...(feedback ? ['Always include imaging reports for Cigna'] : []),
          ]}
          reading={feedback ? (note) => <DraftingNoteReading note={note} drafting={drafting} onChange={onChange} /> : undefined}
        />
      </Card>
    </>
  );
}

function ResponseSettings({
  response,
  payers,
  onOpenPortals,
  onChange,
  advice,
}: {
  response: ResponseAgentSettings;
  /** The timing table's rows: the usual payers, and any a portal the clinic added reaches. */
  payers: string[];
  onOpenPortals: () => void;
  onChange: (patch: Partial<ResponseAgentSettings>) => void;
  /** Agent 6.1: the clinic's rules per payer and a way to them, so timing and rules can be read together. */
  advice?: { rules: Record<string, string[]>; onOpenRules: () => void };
}) {
  const toggleChannel = (channel: SourceChannel) =>
    onChange({
      channels: response.channels.includes(channel)
        ? response.channels.filter((entry) => entry !== channel)
        : [...response.channels, channel],
    });

  return (
    <>
      <Card
        icon={<MailCheck className="h-4 w-4" strokeWidth={1.75} />}
        title="Replies"
        subtitle="Where the agent looks for the payer's answer, and what it does when the payer approves."
      >
        <div className="flex flex-col gap-1.5">
          <Label>Watch for replies in</Label>
          <div className="flex flex-wrap gap-1.5">
            {WATCH_CHANNELS.map((channel) => {
              const on = response.channels.includes(channel);
              return (
                <button
                  key={channel}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleChannel(channel)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors ${
                    on ? 'border border-primary bg-[#f6f7ff] font-medium text-primary' : 'border border-outline bg-white text-text-secondary hover:border-primary/40'
                  }`}
                >
                  {on && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                  {CHANNEL_LABEL[channel]}
                </button>
              );
            })}
          </div>
          {response.channels.length === 0 && (
            <p className="text-xs text-[#b3261e]">Pick at least one, or the agent can't see the payer's answer.</p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>When the payer approves</Label>
          <div role="radiogroup" aria-label="When the payer approves" className="inline-flex self-start rounded-full border border-outline p-0.5">
            {(
              [
                { value: 'record', label: 'Record it on the tracker' },
                { value: 'confirm', label: 'Ask me to confirm first' },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={response.onApproval === option.value}
                onClick={() => onChange({ onApproval: option.value })}
                className={`h-7 rounded-full px-3 text-[13px] transition-colors ${
                  response.onApproval === option.value ? 'bg-primary font-medium text-white' : 'text-text-primary hover:bg-surface-variant'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </Card>
      <Card
        icon={<Clock className="h-4 w-4" strokeWidth={1.75} />}
        title="Timing by payer"
        subtitle={
          <>
            Set the defaults once. Change a payer's numbers only where it differs; the rest follow the defaults.
            <span className="mt-1 flex items-center gap-1.5 text-xs leading-4">
              <Info className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={1.75} />
              <span>
                Need another payer? Add its portal in{' '}
                <button type="button" onClick={onOpenPortals} className="font-medium text-primary hover:underline">
                  Payer portals
                </button>{' '}
                and it shows up here.
              </span>
            </span>
          </>
        }
      >
        <TimingTable response={response} payers={payers} onChange={onChange} advice={advice} />
      </Card>
      <Card
        icon={<ListChecks className="h-4 w-4" strokeWidth={1.75} />}
        title="How I will work"
        subtitle={
          advice
            ? 'Your instructions, one per line. Under each one is how the agent reads it, so you can see it was understood before you save.'
            : "Your instructions, one per line. The agent follows them on top of the settings above, and asks you when one conflicts with a payer's rules."
        }
      >
        {advice && <PrecedenceNote controls="the timing table above" />}
        <Notes
          reading={advice ? (note) => <ResponseNoteReading note={note} response={response} payers={payers} onChange={onChange} /> : undefined}
          notes={response.notes}
          onChange={(next) => onChange({ notes: next })}
          placeholder="For example: Send every denial to Emma Smith before drafting an appeal"
          suggestions={[
            "If Humana hasn't decided after 3 days, call them instead of checking the portal",
            'Send every denial to Emma Smith before drafting an appeal',
            'Ask me before recording an approval with fewer visits than requested',
          ]}
        />
      </Card>
    </>
  );
}

function nearest<T extends number>(value: number, options: readonly T[]): T {
  return options.reduce((best, option) => (Math.abs(option - value) < Math.abs(best - value) ? option : best), options[0]);
}

const HOURS: Record<TimeUnit, number> = { minutes: 1 / 60, hours: 1, days: 24 };

/** The older fields other versions read, kept in step with what this page sets. */
function withSummaries(agents: AgentTeam): AgentTeam {
  const { drafting, response } = agents;
  return {
    drafting: {
      ...drafting,
      alwaysInclude: [
        ...PACKET_DOCUMENTS.map((name) => ({ key: name, name })),
        ...drafting.customDocuments.map((doc) => ({ key: doc.id, name: doc.name })),
      ]
        .filter(({ key }) => SETTINGS_PAYERS.every((payer) => drafting.packetByPayer[payer]?.includes(key)))
        .map(({ name }) => name),
      instructions: drafting.notes.map((note) => note.text).join('\n'),
    },
    response: {
      ...response,
      checkEveryHours: nearest(response.checkEvery.value * HOURS[response.checkEvery.unit], [1, 4, 24] as const),
      followUpDays: nearest((response.followUpAfter.value * HOURS[response.followUpAfter.unit]) / 24, [3, 5, 7] as const),
      instructions: response.notes.map((note) => note.text).join('\n'),
    },
  };
}

/** One agent in the left bar: its emblem on a tile of its colour, its name, and what it does. */
function AgentRow({
  row,
  single,
  selected,
  changed,
  onSelect,
}: {
  row: (typeof AGENT_ROWS)[number];
  /** There is one agent, so the row is a part of its work and carries the agent's own emblem. */
  single: boolean;
  selected: boolean;
  /** Its settings differ from the saved ones. */
  changed: boolean;
  onSelect: () => void;
}) {
  const color = AGENT_COLOR[row.id];
  return (
    <button
      type="button"
      aria-current={selected ? 'page' : undefined}
      onClick={onSelect}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors ${selected ? 'bg-[#e8eafd]' : 'hover:bg-surface-variant'}`}
    >
      {!single && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${color}1f` }}>
          <Emblem color={color} size={18} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13px] font-medium leading-5 text-text-primary">
          <span className="truncate">{row.name}</span>
          {changed && <span title="Unsaved changes" aria-label="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
        </span>
        <span className="block truncate text-xs leading-4 text-text-secondary">{row.description}</span>
      </span>
    </button>
  );
}

/** Agent 6's Agent settings: a page in the tracker with each agent's settings, and the connections they work through. */
export default function AgentSettingsPage() {
  const { state, actions } = useAgent();
  const { version } = usePrototypeVersion();
  const single = hasOneAgent(version);
  const rows = single ? ONE_AGENT_ROWS : AGENT_ROWS;
  const [tab, setTab] = useState<Tab>(() => tabFor(state.setupModal.step, state.setupModal.agent));
  const [draft, setDraft] = useState<AgentTeam>(state.setup.agents);
  const [leaving, setLeaving] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.setup.agents);

  const setDrafting = (patch: Partial<DraftingAgentSettings>) => setDraft((before) => ({ ...before, drafting: { ...before.drafting, ...patch } }));
  const setResponse = (patch: Partial<ResponseAgentSettings>) => setDraft((before) => ({ ...before, response: { ...before.response, ...patch } }));
  const save = () => {
    actions.patchSetup({ agents: withSummaries(draft) });
    actions.closeSetup();
  };
  const leave = () => (dirty ? setLeaving(true) : actions.closeSetup());

  // Escape is Back, and backs out of the leave prompt first. A dialog open over the page keeps Escape for itself.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (leaving) setLeaving(false);
      else if (dirty) setLeaving(true);
      else actions.closeSetup();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leaving, dirty, actions]);

  const selectedAgent = rows.find((row) => row.id === tab);
  const changed = (agent: keyof AgentTeam) => JSON.stringify(draft[agent]) !== JSON.stringify(state.setup.agents[agent]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-white">
      <header className="flex min-h-[52px] shrink-0 flex-wrap items-center gap-x-2.5 gap-y-2 border-b border-outline bg-white px-3 py-2">
        <button type="button" onClick={leave} aria-label="Back" className={ICON_BUTTON}>
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
        </button>
        <Emblem color={MARK_COLORS} size={22} />
        <h1 className="text-[15px] leading-5 text-text-primary">Agent settings</h1>
        {dirty && <span className="rounded-md bg-[#eef0f3] px-1.5 py-0.5 text-xs leading-4 text-text-secondary">Unsaved changes</span>}
        <span className="flex-1" />
        {leaving ? (
          <>
            <span className="text-[13px] text-text-primary">Leave without saving your changes?</span>
            <button type="button" onClick={() => setLeaving(false)} className={SECONDARY}>
              Keep editing
            </button>
            <button type="button" onClick={actions.closeSetup} className={DANGER}>
              Discard
            </button>
          </>
        ) : (
          <>
            <span className="text-[13px] text-text-secondary">Changes apply to new work.</span>
            <button type="button" onClick={leave} className={SECONDARY}>
              Cancel
            </button>
            <button type="button" onClick={save} disabled={!dirty} className={PRIMARY}>
              Save changes
            </button>
          </>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label={single ? 'How the agent works' : 'Agents'} className="flex w-[224px] shrink-0 xl:w-[264px] flex-col gap-1 overflow-y-auto border-r border-outline bg-white px-2.5 py-3">
          <h2 className="px-1.5 pb-1.5 text-[13px] font-medium leading-5 text-text-primary">{single ? 'How the agent works' : 'Agents'}</h2>
          {rows.map((row) => (
            <AgentRow key={row.id} row={row} single={single} selected={tab === row.id} changed={changed(row.id)} onSelect={() => setTab(row.id)} />
          ))}
        </nav>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[#f5f6fa]">
          <div className="mx-auto flex w-full max-w-[820px] flex-col gap-4 px-6 pb-10 pt-3">
            <div role="tablist" aria-label="Settings" className="flex flex-wrap items-center gap-1 border-b border-outline">
              {TABS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === entry.id}
                  onClick={() => setTab(entry.id)}
                  className={`-mb-px inline-flex h-9 items-center border-b-2 px-2 text-[13px] font-medium transition-colors ${
                    tab === entry.id ? 'border-primary text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {entry.label}
                </button>
              ))}
            </div>

            {selectedAgent && (
              <div className="flex items-center gap-3 px-1 pt-1">
                {!single && (
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${AGENT_COLOR[selectedAgent.id]}1f` }}
                  >
                    <Emblem color={AGENT_COLOR[selectedAgent.id]} size={24} />
                  </span>
                )}
                <div className="min-w-0">
                  <h2 className="text-lg font-medium leading-6 text-text-primary">{selectedAgent.name}</h2>
                  <p className="text-[13px] leading-5 text-text-secondary">{selectedAgent.description}</p>
                </div>
              </div>
            )}
            {selectedAgent && state.setup.level !== 2 && (
              <p className="flex items-start gap-2 rounded-lg bg-[#eef1fe] px-3 py-2 text-[13px] leading-5 text-[#1d2a6b]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} />
                <span>
                  These settings take effect on Level 2. {single ? 'The agent is' : 'The agents are'} on Level {state.setup.level} now.{' '}
                  <button type="button" onClick={() => setTab('level')} className="font-medium text-primary hover:underline">
                    Change the level
                  </button>
                </span>
              </p>
            )}
            {tab === 'drafting' && <DraftingSettings drafting={draft.drafting} onChange={setDrafting} />}
            {tab === 'response' && (
              <ResponseSettings
                response={draft.response}
                payers={settingsPayers(state.setup.customPortals)}
                onOpenPortals={() => setTab('portals')}
                onChange={setResponse}
                advice={hasSettingsFeedback(version) ? { rules: state.setup.payerRules, onOpenRules: () => setTab('rules') } : undefined}
              />
            )}
            {!selectedAgent && (
              <>
                <p className="flex items-center gap-1.5 px-1 text-xs text-text-secondary">
                  <Check className="h-3.5 w-3.5 text-[#256b2a]" strokeWidth={2.5} />
                  Connections and payer rules save as you make them.
                </p>
                <section className="rounded-[14px] border border-outline bg-white p-5">
                  {tab === 'inboxes' && <InboxesStep />}
                  {tab === 'portals' && <PortalsStep full />}
                  {tab === 'rules' && <PayerRulesStep />}
                  {tab === 'level' && <LevelStep />}
                </section>
              </>
            )}
            {tab === 'level' && (
              <button
                type="button"
                onClick={() => {
                  actions.patchSetup({ complete: false });
                  actions.closeSetup();
                }}
                className="inline-flex items-center gap-1 self-start px-1 text-[13px] font-medium text-[#b3261e] hover:underline"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
                {single ? 'Turn the agent off' : 'Turn the agents off'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
