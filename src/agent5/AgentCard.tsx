import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Ellipsis, Search, Settings2, X } from 'lucide-react';
import AgentCharacter from '../agent/AgentCharacter';
import { useAgent } from '../agent/agentStore';
import { AGENTS_STEP, AGENT_LEVELS, LEVEL_STEP, levelName } from '../agent/scripts';
import type { AgentCase } from '../agent/types';
import { AGENTS, buildFeed, dayLabel, settingsFacts, statusLine, type AgentId, type FeedItem } from '../agent3/model';
import { FeedRow } from '../agent3/parts';
import { hasDraftingGroups, hasSettingsPage, usePrototypeVersion } from '../prototypeVersion';
import type { AuthRecord } from '../types';
import { AGENT_COLOR, agentStats, groupsOf, matches, plural, rowsIn, type GroupId, type Pinned, type Row } from './model';
import { AuthorizationCell, Emblem, GroupPill, OrderCell, PatientCell, StatusCell } from './parts';
import RowPanel from './RowPanel';
import { groupKey, reviewKey, type CardTab } from './view';

const COLUMNS = 8;
/**
 * Columns the table gives up, in this order, when its card is too narrow to hold them all. A column
 * shrinks to a hairline and empties instead of leaving the table, because the group rows span a fixed
 * number of columns and the cells after a missing one would slide into its place.
 */
const NARROW = {
  authorization: {
    cell: '@max-[980px]:w-px @max-[980px]:border-l-0 @max-[980px]:p-0',
    content: 'block @max-[980px]:hidden',
  },
  status: {
    cell: '@max-[800px]:w-px @max-[800px]:border-l-0 @max-[800px]:p-0',
    content: 'block @max-[800px]:hidden',
  },
};
const ICON_BUTTON =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-fg-secondary transition-colors hover:bg-black/5';
const PRIMARY_PILL =
  'inline-flex h-7 shrink-0 items-center justify-center rounded-full bg-primary px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-primary-hover';
const NEUTRAL_PILL =
  'inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-3.5 text-[13px] font-medium text-fg-primary transition-colors hover:bg-black/5';

function Stat({ label, value, title }: { label: string; value: string | number; title: string }) {
  return (
    <span title={title}>
      {label} <b className="font-medium text-fg-primary">{value}</b>
    </span>
  );
}

/** Settings for one agent, behind the dots at the end of its card. */
function CardMenu({ agent, onTab }: { agent: AgentId; onTab: (tab: CardTab) => void }) {
  const { level, actions } = useAgent();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items: Array<{ label: string; run: () => void }> = [
    { label: 'See how it is set up', run: () => onTab('settings') },
    { label: 'See its log', run: () => onTab('log') },
    ...(level === 2 ? [{ label: 'Edit settings', run: () => actions.openSetup(AGENTS_STEP, agent) }] : []),
    { label: 'Change level', run: () => actions.openSetup(LEVEL_STEP) },
  ];

  return (
    <div
      ref={menu}
      className="relative"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={`Actions for ${AGENTS[agent].name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((before) => !before)}
        className={ICON_BUTTON}
      >
        <Ellipsis className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 flex w-[190px] flex-col rounded-xl border border-black/10 bg-white p-1.5 shadow-[0px_8px_24px_rgba(0,0,0,0.14)]"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.run();
              }}
              className="flex h-8 items-center rounded-lg px-2.5 text-left text-[13px] text-fg-primary transition-colors hover:bg-black/5"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface TableHandlers {
  onToggleGroup: (group: GroupId) => void;
  onToggleRow: (recordId: string) => void;
  onReviewed: (agentCase: AgentCase) => void;
  /** Opens the request's own page. */
  onOpenRecord: (recordId: string) => void;
  onToggleSelect: (recordId: string) => void;
  onSelectMany: (recordIds: string[], selected: boolean) => void;
  renderAssignee: (record: AuthRecord) => ReactNode;
}

function RequestRow({
  row,
  open,
  selected,
  reviewed,
  handlers,
}: {
  row: Row;
  open: boolean;
  selected: boolean;
  reviewed: boolean;
  handlers: TableHandlers;
}) {
  const { record, agentCase } = row;
  const id = record.id;
  const name = record.patient.name;
  return (
    <>
      <tr
        data-tour={`agent-row-${id}`}
        onClick={() => handlers.onToggleRow(id)}
        className={`h-11 cursor-pointer border-b border-black/10 transition-colors ${
          open ? 'bg-[#f3f3f3]' : selected ? 'bg-primary/[0.06]' : 'bg-white hover:bg-[#fafafa]'
        }`}
      >
        <td className={`px-1 ${open ? 'shadow-[inset_4px_0_0_0_#b9c4fb]' : ''}`}>
          <button
            type="button"
            aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}
            aria-expanded={open}
            aria-controls={`request-${id}`}
            onClick={(event) => {
              event.stopPropagation();
              handlers.onToggleRow(id);
            }}
            className={ICON_BUTTON}
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} strokeWidth={2} />
          </button>
        </td>
        <td className="pl-3" onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            aria-label={`Select ${name}`}
            checked={selected}
            onChange={() => handlers.onToggleSelect(id)}
            className="block h-4 w-4 cursor-pointer accent-primary"
          />
        </td>
        <td className="px-2">
          <PatientCell row={row} />
        </td>
        <td className="truncate px-2 text-primary">{record.payer.name}</td>
        <td className="px-2">
          <OrderCell row={row} />
        </td>
        <td className={`px-2 ${NARROW.status.cell}`}>
          <span className={NARROW.status.content}>
            <StatusCell record={record} />
          </span>
        </td>
        <td className={`px-2 ${NARROW.authorization.cell}`}>
          <span className={NARROW.authorization.content}>
            <AuthorizationCell record={record} />
          </span>
        </td>
        <td className="px-2" onClick={(event) => event.stopPropagation()}>
          {handlers.renderAssignee(record)}
        </td>
      </tr>
      {open && (
        <tr id={`request-${id}`} className="border-b border-black/10">
          <td colSpan={COLUMNS} className="bg-[#fafafa] p-0">
            <RowPanel
              row={row}
              reviewed={reviewed}
              onReviewed={() => handlers.onReviewed(agentCase)}
              onOpenRequest={() => handlers.onOpenRecord(id)}
            />
          </td>
        </tr>
      )}
    </>
  );
}

/** One agent's requests, grouped by whose move they are. A row opens in place. */
function ActivityTable({
  agent,
  rows,
  query,
  openGroups,
  openRow,
  pinned,
  reviewed,
  selectedIds,
  handlers,
}: {
  agent: AgentId;
  rows: Row[];
  query: string;
  openGroups: Set<string>;
  openRow: string | null;
  pinned: Pinned | null;
  reviewed: Set<string>;
  selectedIds: Set<string>;
  handlers: TableHandlers;
}) {
  const searching = query.trim() !== '';
  // The open request stays listed whatever the search says, so typing never closes what is being read.
  const agent6 = hasDraftingGroups(usePrototypeVersion().version);
  const groups = groupsOf(agent, agent6).map((group) => ({
    group,
    rows: rowsIn(rows, agent, group.id, agent6, pinned).filter((row) => row.record.id === openRow || matches(row, query)),
  }));
  const ids = groups.flatMap((entry) => entry.rows.map((row) => row.record.id));
  const picked = ids.filter((id) => selectedIds.has(id)).length;
  const all = ids.length > 0 && picked === ids.length;

  return (
    <div className="mx-3 mb-3 overflow-hidden rounded-lg border border-black/10 bg-white">
      {/* A container, so the columns and an open request's panel can answer to the room the table has. */}
      <div className="@container overflow-x-auto">
        {/* The header cells set the column widths. */}
        <table className="w-full min-w-[680px] table-fixed border-collapse text-[13px] text-fg-secondary">
          <thead>
            <tr className="h-7 border-b border-black/10 bg-[#f5f5f5] text-left text-fg-primary">
              <th className="w-9" />
              <th className="w-9 pl-3">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={all}
                  ref={(input) => {
                    if (input) input.indeterminate = picked > 0 && !all;
                  }}
                  onChange={() => handlers.onSelectMany(ids, !all)}
                  className="block h-4 w-4 cursor-pointer accent-primary"
                />
              </th>
              <th className="w-[170px] border-l border-black/10 px-2 font-normal">Patient</th>
              <th className="w-[150px] border-l border-black/10 px-2 font-normal">Payer</th>
              <th className="truncate border-l border-black/10 px-2 font-normal">Utilization/Orders</th>
              <th className={`w-[120px] border-l border-black/10 px-2 font-normal ${NARROW.status.cell}`}>
                <span className={NARROW.status.content}>Status</span>
              </th>
              <th className={`w-[180px] border-l border-black/10 px-2 font-normal ${NARROW.authorization.cell}`}>
                <span className={NARROW.authorization.content}>Authorization</span>
              </th>
              <th className="w-20 border-l border-black/10 px-2 text-center font-normal">Assignee</th>
            </tr>
          </thead>
          <tbody className="[&>tr:last-child]:border-b-0 [&>tr:last-child>td]:border-b-0">
            {groups.map(({ group, rows: listed }) => {
              const empty = listed.length === 0;
              const open = !empty && (openGroups.has(groupKey(agent, group.id)) || searching);
              return (
                <Fragment key={group.id}>
                  <tr
                    data-tour={agent === 'drafting' && group.id === 'needs-you' ? 'agent-card-needs-you' : undefined}
                    onClick={empty ? undefined : () => handlers.onToggleGroup(group.id)}
                    className={empty ? '' : 'cursor-pointer'}
                  >
                    <td colSpan={COLUMNS} className="h-[41px] border-b border-black/10 bg-[#fafafa] px-2">
                      <div className={`flex items-center gap-2.5 ${empty ? 'opacity-55' : ''}`}>
                        <button
                          type="button"
                          disabled={empty}
                          aria-label={`${open ? 'Collapse' : 'Expand'} ${group.label}`}
                          aria-expanded={open}
                          onClick={(event) => {
                            event.stopPropagation();
                            handlers.onToggleGroup(group.id);
                          }}
                          className={`${ICON_BUTTON} disabled:hover:bg-transparent`}
                        >
                          <ChevronRight className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} strokeWidth={2} />
                        </button>
                        <GroupPill tone={group.tone} label={group.label} />
                        <span className="shrink-0 text-xs text-fg-secondary">
                          <b className="font-medium text-fg-primary">{listed.length}</b>{' '}
                          {listed.length === 1 ? 'authorization' : 'authorizations'}
                        </span>
                        <span className="min-w-0 truncate text-xs text-fg-tertiary">{group.sub[agent]}</span>
                      </div>
                    </td>
                  </tr>
                  {open &&
                    listed.map((row) => (
                      <RequestRow
                        key={row.record.id}
                        row={row}
                        open={row.record.id === openRow}
                        selected={selectedIds.has(row.record.id)}
                        reviewed={reviewed.has(reviewKey(row.agentCase))}
                        handlers={handlers}
                      />
                    ))}
                </Fragment>
              );
            })}
            {searching && ids.length === 0 && (
              <tr>
                <td colSpan={COLUMNS} className="h-11 px-4 text-center text-fg-tertiary">
                  No authorizations match “{query.trim()}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const LOG_PAGE = 30;

/** Everything the agent logged, by day. A line's patient opens that request in the table. */
function Log({ items, onShowRequest }: { items: FeedItem[]; onShowRequest: (recordId: string) => void }) {
  const [limit, setLimit] = useState(LOG_PAGE);
  const days: Array<{ label: string; items: FeedItem[] }> = [];
  for (const item of items.slice(0, limit)) {
    const label = dayLabel(item.at);
    const day = days.at(-1);
    if (day && day.label === label) day.items.push(item);
    else days.push({ label, items: [item] });
  }

  if (items.length === 0) return <p className="px-4 pb-6 pt-3 text-center text-[13px] text-fg-tertiary">Nothing logged yet.</p>;

  return (
    <div className="mx-3 mb-3 flex flex-col gap-3 rounded-lg border border-black/10 px-4 py-3">
      {days.map((day) => (
        <div key={day.label} className="flex flex-col">
          <p className="text-xs font-medium text-fg-secondary">{day.label}</p>
          <ol className="flex flex-col">
            {day.items.map((item) => (
              <FeedRow key={item.id} item={item} onOpenRecord={onShowRequest} />
            ))}
          </ol>
        </div>
      ))}
      {items.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((current) => current + LOG_PAGE)}
          className="self-start text-[13px] font-medium text-primary hover:underline"
        >
          Show more
        </button>
      )}
    </div>
  );
}

const BUBBLE: Record<AgentId, string> = { drafting: 'bg-[#eef7ff]', response: 'bg-[#fff4ea]' };

/** How the agent is set to behave, and what it would say if asked how things are going. */
function Settings({ agent, cases }: { agent: AgentId; cases: AgentCase[] }) {
  const { level, levels, state, actions } = useAgent();
  const perPayer = hasSettingsPage(usePrototypeVersion().version);
  const profile = AGENTS[agent];
  const facts = settingsFacts(agent, state.setup, level, { perPayer });
  const levelLine = AGENT_LEVELS.find((entry) => entry.level === level)?.agent[agent === 'drafting' ? 0 : 1];
  const character = levels && state.setup.showCharacter;

  return (
    <div className="mx-3 mb-3 flex items-center gap-5 rounded-lg border border-black/10 px-4 py-4">
      {character && <AgentCharacter variant={profile.variant} className="h-[132px] w-[102px] shrink-0" />}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-[13px] leading-5 text-fg-secondary">
          Agent {profile.number}. {profile.role}
        </p>
        <p className={`self-start rounded-lg px-3 py-2 text-[13px] leading-5 text-fg-primary ${BUBBLE[agent]}`}>
          {statusLine(agent, cases, state.setup, { perPayer })}
        </p>
        <ul className="flex flex-wrap items-center gap-1.5">
          {levels && levelLine && (
            <li className="rounded-md bg-[#e7eafd] px-2 py-0.5 text-xs leading-5 text-[#1d2a6b]">
              <span className="font-medium text-primary">
                Level {level} · {levelName(level)}:
              </span>{' '}
              {levelLine}
            </li>
          )}
          {facts.map((fact) => (
            <li key={fact} className="rounded-md border border-black/10 bg-white px-2 py-0.5 text-xs leading-5 text-fg-secondary">
              {fact}
            </li>
          ))}
        </ul>
      </div>
      {levels && (
        <button
          type="button"
          onClick={() => (level === 2 ? actions.openSetup(AGENTS_STEP, agent) : actions.openSetup(LEVEL_STEP))}
          className={`self-start ${NEUTRAL_PILL}`}
        >
          <Settings2 className="h-3.5 w-3.5" strokeWidth={2} />
          {level === 2 ? 'Edit settings' : 'Change level'}
        </button>
      )}
    </div>
  );
}

export interface AgentCardProps extends Omit<TableHandlers, 'onToggleGroup'> {
  agent: AgentId;
  /** Every request on the page. The card lists its own agent's, and counts the rest as handed on. */
  rows: Row[];
  open: boolean;
  tab: CardTab;
  openGroups: Set<string>;
  openRow: string | null;
  /** The open request's place when it was opened, which it keeps until it is closed. */
  pinned?: Pinned | null;
  reviewed: Set<string>;
  selectedIds: Set<string>;
  onToggle: () => void;
  onTab: (tab: CardTab) => void;
  onToggleGroup: (agent: AgentId, group: GroupId) => void;
  /** Opens a request in place, from a line of the log. */
  onShowRequest: (recordId: string) => void;
  onOpenTable: () => void;
}

/** One agent as a row that opens: its numbers, then its requests, its log, and how it is set up. */
export default function AgentCard({
  agent,
  rows,
  open,
  tab,
  openGroups,
  openRow,
  pinned = null,
  reviewed,
  selectedIds,
  onToggle,
  onTab,
  onToggleGroup,
  onShowRequest,
  onOpenTable,
  ...rest
}: AgentCardProps) {
  const [query, setQuery] = useState('');
  const profile = AGENTS[agent];
  const cases = useMemo(() => rows.map((row) => row.agentCase), [rows]);
  const stats = agentStats(cases, agent);
  const agent6 = hasDraftingGroups(usePrototypeVersion().version);
  const log = useMemo(() => buildFeed(cases, agent), [cases, agent]);
  const handlers: TableHandlers = { ...rest, onToggleGroup: (group) => onToggleGroup(agent, group) };
  const tabs: Array<{ id: CardTab; label: string }> = [
    { id: 'activity', label: 'Activity' },
    { id: 'log', label: `Log (${log.length})` },
    { id: 'settings', label: 'Settings' },
  ];
  const finished =
    agent === 'drafting'
      ? `${plural(stats.worked, 'request')} drafted and submitted, now with the payer response agent`
      : `${plural(stats.worked, 'request')} seen through to an approval on the tracker`;

  return (
    <section
      id={`agent-${agent}`}
      aria-label={profile.name}
      className={`rounded-[14px] border bg-white transition-colors ${open ? 'border-black/20' : 'border-black/10 hover:border-black/20'}`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-controls={`agent-${agent}-body`}
        aria-label={`${open ? 'Collapse' : 'Expand'} ${profile.name}. ${stats.running ? 'Working now' : 'Waiting'}. ${stats.review} need review.`}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
          event.preventDefault();
          onToggle();
        }}
        className="grid cursor-pointer grid-cols-[28px_minmax(0,1fr)_18px_28px] items-center gap-3.5 rounded-[14px] px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <span className="relative flex h-7 w-7 items-center justify-center" title={stats.running ? 'Working now' : 'Waiting'}>
          <Emblem color={AGENT_COLOR[agent]} size={28} />
          <span
            className={`absolute -bottom-[3px] -right-[3px] h-2.5 w-2.5 rounded-full ring-2 ring-white ${
              stats.running ? 'bg-[#18a06a]' : 'border-2 border-primary bg-white'
            }`}
          />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="flex min-w-0 items-baseline gap-1.5 text-sm leading-5">
            <b className="shrink-0 font-semibold text-fg-primary">{profile.name}:</b>
            <span className="min-w-0 truncate text-fg-secondary" title={profile.role}>
              {profile.role}
            </span>
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] leading-[18px] text-fg-tertiary">
            {agent6
              ? groupsOf(agent, true).map((group) => {
                  const count = rowsIn(rows, agent, group.id, true).length;
                  return <Stat key={group.id} label={group.label} value={count} title={group.sub[agent] ?? ''} />;
                })
              : (
                <>
              <Stat label="Worked" value={stats.worked} title={finished} />
              <Stat label="Queue" value={stats.queue} title={`${stats.queue} with the agent now or waiting on a provider`} />
              <Stat label="Review" value={stats.review} title={`${stats.review} waiting for your decision`} />
              <Stat
                label="Completion"
                value={`${stats.completion}%`}
                title={`${stats.worked} of ${stats.total} requests are finished. It stays below 100% while requests wait on you, the agent, or a provider.`}
              />
              {stats.watching > 0 && (
                <Stat
                  label="Watching"
                  value={stats.watching}
                  title={`${plural(stats.watching, 'active approval')} the agent watches for visits used and end dates`}
                />
              )}
                </>
              )}
          </span>
        </div>
        <ChevronDown
          aria-hidden="true"
          className={`h-[18px] w-[18px] text-fg-secondary transition-transform ${open ? 'rotate-180' : ''}`}
          strokeWidth={2}
        />
        <CardMenu agent={agent} onTab={onTab} />
      </div>

      {open && (
        <div id={`agent-${agent}-body`} className="border-t border-black/10 pt-1">
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-3 py-2">
            <div role="tablist" aria-label={`${profile.name} views`} className="flex items-center gap-2">
              {tabs.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === entry.id}
                  onClick={() => onTab(entry.id)}
                  className={`h-7 rounded-lg px-1.5 text-[13px] transition-colors ${
                    tab === entry.id ? 'bg-primary/10 text-primary' : 'text-fg-secondary hover:bg-black/5'
                  }`}
                >
                  {entry.label}
                </button>
              ))}
            </div>
            {tab === 'activity' && (
              <div className="flex items-center gap-1.5">
                {!agent6 && (
                  <button type="button" onClick={onOpenTable} className={PRIMARY_PILL}>
                    View in Prior Authorizations
                  </button>
                )}
                <label className="flex h-7 w-60 items-center gap-2 rounded-md bg-black/5 px-2 focus-within:ring-1 focus-within:ring-primary">
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={`Search ${profile.name} requests`}
                    placeholder="Search"
                    className="min-w-0 flex-1 bg-transparent text-[13px] text-fg-primary outline-none placeholder:text-fg-tertiary"
                  />
                  {query ? (
                    <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="text-fg-secondary">
                      <X className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  ) : (
                    <Search className="h-4 w-4 shrink-0 text-fg-secondary" strokeWidth={1.75} />
                  )}
                </label>
              </div>
            )}
          </div>

          {tab === 'activity' ? (
            <ActivityTable
              agent={agent}
              rows={rows}
              query={query}
              openGroups={openGroups}
              openRow={openRow}
              pinned={pinned}
              reviewed={reviewed}
              selectedIds={selectedIds}
              handlers={handlers}
            />
          ) : tab === 'log' ? (
            <Log items={log} onShowRequest={onShowRequest} />
          ) : (
            <Settings agent={agent} cases={cases} />
          )}
        </div>
      )}
    </section>
  );
}
