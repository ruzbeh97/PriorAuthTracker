import { Fragment, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { AuthRecord } from '../types';
import { useAgent } from '../agent/agentStore';
import { AGENTS_STEP, LEVEL_STEP } from '../agent/scripts';
import { AGENTS, AGENT_IDS, settingsFacts, todayLine, type AgentId } from '../agent3/model';
import Brief from './Brief';
import { AgentName, ConfidenceTag, ServiceLine, StateStatus, WhenTag } from './parts';
import { useQuickAction, type QuickAction } from './quick';
import { QuickStep } from './rows';
import { useUndoable } from './undo';
import { BatchNotice, Feed, MeasureCards, PageBody, PageFrame, PageHeader, ScopeSwitch, SignOffSeveral, Welcome } from './Shell';
import { Button, Checkbox, Chip, Disclosure, Emblem, Icon, IconButton } from './ui';
import { markDone, type AfdView } from './view';
import {
  AGENT_TITLE,
  inScope,
  needsYou,
  payerName,
  plural,
  polish,
  signOffLabel,
  usageLine,
  workItems,
  type Scope,
  type WorkItem,
} from './work';

const VIEWS = [
  { id: 'home' as const, label: 'Agents', icon: 'dashboard' },
  { id: 'table' as const, label: 'All Authorizations', icon: 'table_rows' },
];

type GroupId = 'needs' | 'soon' | 'working' | 'people' | 'active' | 'done';

/** The table's groups: whose move a request is. The first one is the only one that waits on the authorizer. */
const GROUPS: Array<{ id: GroupId; label: string; note: string; holds: (item: WorkItem) => boolean }> = [
  {
    id: 'needs',
    label: 'Needs Your Decision',
    note: 'From both agents. What is at risk comes first, then what only needs a sign-off.',
    holds: (item) => item.lane === 'risk' || item.lane === 'finish',
  },
  { id: 'soon', label: 'Coming Up', note: 'These can wait a day or two', holds: (item) => item.lane === 'soon' },
  {
    id: 'working',
    label: 'Agents Working',
    note: 'Building, submitting, and watching for a payer’s answer',
    holds: (item) => item.lane === 'track' && (item.group === 'working' || item.group === 'payer'),
  },
  {
    id: 'people',
    label: 'Waiting on Others',
    note: 'Tasks out to providers, and texts out to patients',
    holds: (item) => item.lane === 'track' && item.group === 'people',
  },
  {
    id: 'active',
    label: 'Active Approvals',
    note: 'The agents count visits and days, and raise one here before it runs out',
    holds: (item) => item.lane === 'track' && item.group === 'active',
  },
  { id: 'done', label: 'Wrapped Up', note: 'Approved and recorded', holds: (item) => item.lane === 'track' && item.group === 'done' },
];

function matches(item: WorkItem, query: string): boolean {
  const terms = query.trim().toLowerCase();
  if (!terms) return true;
  return [
    item.facts.patient,
    item.facts.payer,
    payerName(item.facts.payer),
    item.facts.service,
    item.record.state,
    item.record.authNumber,
    item.record.assignedTo,
    item.headline,
  ].some((value) => value.toLowerCase().includes(terms));
}

const COLUMNS = 8;
/** Columns the table gives up when it is narrow. Status is never one of them. */
const WIDE_ONLY = 'hidden @min-[1080px]:table-cell';
const HEAD = 'ds-label-s h-7 border-b border-l border-ds-line bg-ds-2 px-2 text-left text-fg-primary';

function RequestRow({
  item,
  open,
  done,
  onToggle,
  onActed,
  onOpenRecord,
  renderAssignee,
  pick,
  quick,
  onQuick,
  waiting,
  onUndo,
}: {
  item: WorkItem;
  open: boolean;
  done: boolean;
  onToggle: () => void;
  onActed: () => void;
  onOpenRecord: () => void;
  renderAssignee: (record: AuthRecord) => ReactNode;
  pick?: { checked: boolean; onChange: (checked: boolean) => void };
  /** The one step a routine item needs, offered on the row where the table is wide enough. */
  quick: QuickAction | null;
  onQuick: () => void;
  /** Set for the few seconds after the step is clicked, while it can still be taken back. */
  waiting?: string;
  onUndo: () => void;
}) {
  const name = item.facts.patient;
  return (
    <>
      <tr
        data-tour={`agent-row-${item.id}`}
        onClick={onToggle}
        className={`cursor-pointer border-b border-ds-line ${open ? 'bg-ds-accent-5' : 'hover:bg-ds-1'}`}
      >
        <td className={`px-1 py-1.5 align-top ${open ? 'shadow-[inset_6px_0_0_0_var(--color-ds-line-strong)]' : ''}`}>
          <IconButton
            icon={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
            label={`${open ? 'Close' : 'Open'} ${name}`}
            aria-expanded={open}
            aria-controls={`request-${item.id}`}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
          />
        </td>
        <td className="py-1.5 align-top" onClick={(event) => event.stopPropagation()}>
          {pick && <Checkbox label={`Select ${name}`} checked={pick.checked} onChange={pick.onChange} />}
        </td>
        <td className="px-2 py-2 align-top">
          <WhenTag item={item} done={done} />
        </td>
        <td className="px-2 py-2 align-top">
          <span className="ds-label-m block truncate text-fg-primary">{name}</span>
          <ServiceLine item={item} onTint={open} />
        </td>
        <td className="px-2 py-2 align-top">
          <span className="ds-body-s line-clamp-2 text-fg-primary">{polish(item.headline)}</span>
          <span className={`ds-support flex flex-wrap items-center gap-x-2 ${open ? 'text-fg-secondary' : 'text-fg-tertiary'}`}>
            {usageLine(item)}
            {item.confidence && item.lane !== 'track' && <ConfidenceTag level={item.confidence.level} short />}
          </span>
        </td>
        <td className="px-2 py-2 align-top">
          <StateStatus item={item} className="pt-1" />
        </td>
        <td className={`px-2 py-2 align-top ${WIDE_ONLY}`}>
          <span className="flex pt-1">
            <AgentName agent={item.agent} short />
          </span>
        </td>
        <td className="px-2 py-1.5 align-top" onClick={(event) => event.stopPropagation()}>
          <span className="flex items-center justify-end gap-2">
            {quick && (
              <span className="hidden @min-[1320px]:inline-flex">
                <QuickStep quick={quick} onQuick={onQuick} waiting={waiting} onUndo={onUndo} />
              </span>
            )}
            {renderAssignee(item.record)}
          </span>
        </td>
      </tr>
      {open && (
        <tr id={`request-${item.id}`} className="border-b border-ds-line">
          {/* The system's expansion container: an open row keeps a thick left edge down its panel. */}
          <td colSpan={COLUMNS} className="border-l-[6px] border-ds-line-strong bg-ds-base p-0">
            {/* Pinned to the table's visible width, so the panel never scrolls sideways with the columns. */}
            <div data-tour="agent-case" className="afd-open sticky left-0 w-[calc(100cqw-6px)] px-5 pb-6 pt-4">
              <div className={item.routine ? 'max-w-[760px]' : ''}>
                <Brief item={item} layout="row" acted={done} onActed={onActed} />
              </div>
              <div className="mt-4 border-t border-ds-line pt-3">
                <Button icon="open_in_new" title="The chart files, the agent’s browser, and the chat" onClick={onOpenRecord}>
                  Open Full Request
                </Button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** One agent as a line under the table: what it is doing, its log, and how it is set up. */
function AgentRow({ agent, items, onShow }: { agent: AgentId; items: WorkItem[]; onShow: (recordId: string) => void }) {
  const { level, levels, state, actions } = useAgent();
  const profile = AGENTS[agent];
  const held = items.filter((item) => item.agent === agent);
  const cases = useMemo(() => held.map((item) => item.agentCase), [held]);
  const all = useMemo(() => items.map((item) => item.agentCase), [items]);
  const live = held.some((item) => item.kind === 'working');
  const facts = settingsFacts(agent, state.setup, level);
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <Emblem size={28} className="mt-0.5" />
        <div className="min-w-[240px] flex-1">
          <h3 className="ds-label-m text-fg-primary">{AGENT_TITLE[agent]}</h3>
          <p className="ds-body-s text-fg-secondary">{profile.role}</p>
          <p className="ds-support text-fg-tertiary">
            {live ? 'Working now. ' : ''}
            {plural(held.length, 'request')} in its hands. Today: {todayLine(all, agent).replace(' · ', ', ')}.
          </p>
        </div>
        {levels && (
          <Button icon="settings" onClick={() => (level === 2 ? actions.openSetup(AGENTS_STEP, agent) : actions.openSetup(LEVEL_STEP))}>
            {level === 2 ? 'Edit Settings' : 'Change Level'}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 pl-11">
        {facts.length > 0 && (
          <Disclosure label="How It Is Set Up" count={facts.length}>
            <ul className="ds-body-s flex list-disc flex-col gap-0.5 pl-5 text-fg-secondary">
              {facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          </Disclosure>
        )}
        <Disclosure label="Log">
          <div className="max-w-[720px]">
            <Feed cases={cases} onOpenRecord={onShow} />
          </div>
        </Disclosure>
      </div>
    </li>
  );
}

/**
 * The operations console, redone: one table of every request, from both agents, grouped by whose
 * move it is. The decisions lead, with approvals about to lapse among them. A row opens in place
 * with what happened, what it means, and the options, each with what it will change. The figures
 * across the top are about the work, and the agents themselves sit underneath.
 */
export default function Console({
  records,
  view,
  onViewChange,
  onOpenTable,
  onOpenRecord,
  renderAssignee,
}: {
  /** Authorizations on the tracker. The agents' requests for these are what the page lists. */
  records: AuthRecord[];
  view: AfdView;
  onViewChange: Dispatch<SetStateAction<AfdView>>;
  onOpenTable: () => void;
  /** Opens a request's own page. */
  onOpenRecord: (recordId: string) => void;
  renderAssignee: (record: AuthRecord) => ReactNode;
}) {
  const { on, level, state } = useAgent();
  const quick = useQuickAction();
  const undoable = useUndoable();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [batch, setBatch] = useState<WorkItem[] | null>(null);
  const all = useMemo(() => workItems(records, state, level), [records, state, level]);
  const scoped = useMemo(() => all.filter((item) => inScope(item.record, view.scope)), [all, view.scope]);
  const scopeCounts = useMemo(
    () =>
      Object.fromEntries(
        (['mine', 'team', 'all'] as Scope[]).map((scope) => [scope, needsYou(all.filter((item) => inScope(item.record, scope))).length]),
      ) as Record<Scope, number>,
    [all],
  );
  // The tour follows one request through the table, so a search left in the box is set aside while it runs.
  const search = state.tutorial.active ? '' : query;
  const searching = search.trim() !== '';
  // The open request stays listed whatever the filters say, so narrowing the table never closes what is being read.
  const listed = scoped.filter(
    (item) => item.id === view.open || ((view.agentFilter === 'all' || item.agent === view.agentFilter) && matches(item, search)),
  );
  const openItem = listed.find((item) => item.id === view.open) ?? null;
  const batchable = listed.filter((item) => item.batchable && !view.done[item.id]);
  const chosen = batchable.filter((item) => picked.includes(item.id));
  // The tour walks through opening a request, so the shortcut around that is put away while it runs.
  const shortcuts = !state.tutorial.active;

  // The tour starts from the decisions, so it puts them on screen before pointing at them.
  const tourStart = state.tutorial.active && state.tutorial.step === 2;
  useEffect(() => {
    if (!tourStart) return;
    onViewChange((before) => ({
      ...before,
      scope: 'all',
      open: null,
      agentFilter: 'all',
      closedGroups: before.closedGroups.filter((id) => id !== 'needs'),
    }));
  }, [tourStart, onViewChange]);

  const toggleGroup = (id: GroupId) =>
    onViewChange((before) => {
      const closed = before.closedGroups.includes(id);
      const holdsOpen = !!openItem && GROUPS.find((group) => group.id === id)?.holds(openItem);
      return {
        ...before,
        closedGroups: closed ? before.closedGroups.filter((entry) => entry !== id) : [...before.closedGroups, id],
        // Folding the group the open request is in closes the request with it.
        open: !closed && holdsOpen ? null : before.open,
      };
    });
  const toggleRow = (id: string) => onViewChange((before) => ({ ...before, open: before.open === id ? null : id }));
  const acted = (done: WorkItem[]) => onViewChange((before) => done.reduce(markDone, before));

  return (
    <PageFrame title={on ? 'Agents' : undefined}>
      <PageHeader views={VIEWS} view="home" onView={(to) => to === 'table' && onOpenTable()} />
      <PageBody>
        {!on ? (
          <Welcome title="Meet your authorization agents">
            One drafts each request from the chart for you to approve. The other watches for the payer’s answer and records it on the
            tracker. Every request they hold is in one table, with the ones that need you at the top.
          </Welcome>
        ) : (
          <div className="mx-auto flex w-full max-w-[1800px] flex-col gap-5 px-6 pb-10 pt-6">
            <MeasureCards items={scoped} />

            {view.batchSent !== null && (
              <BatchNotice count={view.batchSent} onDismiss={() => onViewChange((before) => ({ ...before, batchSent: null }))} />
            )}

            <section aria-label="Authorizations" className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="ds-h4 mr-auto text-fg-primary">Authorizations</h2>
                <div role="group" aria-label="Show one agent’s requests" className="flex items-center gap-1.5">
                  <Chip selected={view.agentFilter === 'all'} onClick={() => onViewChange((before) => ({ ...before, agentFilter: 'all' }))}>
                    Both Agents
                  </Chip>
                  {AGENT_IDS.map((agent) => (
                    <Chip
                      key={agent}
                      selected={view.agentFilter === agent}
                      onClick={() => onViewChange((before) => ({ ...before, agentFilter: agent }))}
                    >
                      {AGENT_TITLE[agent]}
                    </Chip>
                  ))}
                </div>
                <ScopeSwitch
                  scope={view.scope}
                  counts={scopeCounts}
                  onChange={(scope) => onViewChange((before) => ({ ...before, scope, open: null }))}
                />
                <label className="flex h-7 w-56 items-center gap-1.5 rounded-md bg-ds-fill px-2 focus-within:outline focus-within:outline-2 focus-within:outline-ds-accent">
                  <Icon name="search" size={16} className="text-fg-secondary" />
                  <input
                    type="search"
                    name="authorization-search"
                    autoComplete="off"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label="Search authorizations"
                    placeholder="Search by patient, payer, or service…"
                    className="ds-body-s min-w-0 flex-1 bg-transparent text-fg-primary placeholder:text-ds-placeholder focus-visible:!outline-none"
                  />
                </label>
              </div>

              <div className="overflow-hidden rounded-lg border border-ds-line">
                {/* A container, so the columns and an open request's panel can answer to the room the table has. */}
                <div className="@container overflow-x-auto">
                  {/* Below this width the table scrolls sideways, so "What It Needs" always has room to say it. */}
                  <table className="w-full min-w-[880px] table-fixed border-collapse">
                    <thead>
                      <tr>
                        <th scope="col" className={`${HEAD} w-9 border-l-0`}>
                          <span className="sr-only">Open or close</span>
                        </th>
                        <th scope="col" className={`${HEAD} w-8 border-l-0 px-0`}>
                          <span className="sr-only">Select</span>
                        </th>
                        <th scope="col" className={`${HEAD} w-[120px]`}>
                          When
                        </th>
                        <th scope="col" className={`${HEAD} w-[184px]`}>
                          Patient
                        </th>
                        <th scope="col" className={HEAD}>
                          What It Needs
                        </th>
                        <th scope="col" className={`${HEAD} w-[166px]`}>
                          Status
                        </th>
                        <th scope="col" className={`${HEAD} w-[150px] ${WIDE_ONLY}`}>
                          Agent
                        </th>
                        <th scope="col" className={`${HEAD} w-[84px] text-right @min-[1320px]:w-[268px]`}>
                          Assignee
                        </th>
                      </tr>
                    </thead>
                    <tbody className="[&>tr:last-child]:border-b-0">
                      {GROUPS.map((group) => {
                        const rows = listed.filter(group.holds);
                        const empty = rows.length === 0;
                        const holdsOpen = !!openItem && group.holds(openItem);
                        const open = !empty && (searching || holdsOpen || !view.closedGroups.includes(group.id));
                        return (
                          <Fragment key={group.id}>
                            <tr className="border-b border-ds-line bg-ds-1">
                              <th
                                scope="colgroup"
                                colSpan={COLUMNS}
                                data-tour={group.id === 'needs' ? 'agent-card-needs-you' : undefined}
                                className="h-10 px-1 text-left font-normal"
                              >
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  {empty ? (
                                    <span aria-hidden="true" className="h-7 w-7" />
                                  ) : (
                                    <IconButton
                                      icon={open ? 'keyboard_arrow_down' : 'chevron_right'}
                                      label={`${open ? 'Fold' : 'Unfold'} ${group.label}`}
                                      aria-expanded={open}
                                      onClick={() => toggleGroup(group.id)}
                                    />
                                  )}
                                  <span className="ds-label-m text-fg-primary">{group.label}</span>
                                  <span className="ds-body-s tabular-nums text-fg-secondary">{rows.length}</span>
                                  <span className="ds-support hidden text-fg-tertiary @min-[900px]:inline">{group.note}</span>
                                  {group.id === 'needs' && batchable.length > 1 && (
                                    <Button
                                      kind="secondary"
                                      className="ml-auto mr-2"
                                      onClick={() => setBatch(chosen.length > 0 ? chosen : batchable)}
                                    >
                                      {signOffLabel(batchable.length, chosen.length)}
                                    </Button>
                                  )}
                                </div>
                              </th>
                            </tr>
                            {open &&
                              rows.map((item) => {
                                const done = !!view.done[item.id] && item.lane === 'track';
                                const action = shortcuts && !done ? quick(item) : null;
                                return (
                                  <RequestRow
                                    key={item.id}
                                    item={item}
                                    open={item.id === view.open}
                                    done={done}
                                    onToggle={() => toggleRow(item.id)}
                                    onActed={() => acted([item])}
                                    onOpenRecord={() => onOpenRecord(item.id)}
                                    renderAssignee={renderAssignee}
                                    quick={action}
                                    waiting={undoable.pending[item.id]}
                                    onUndo={() => undoable.undo(item.id)}
                                    onQuick={() =>
                                      action &&
                                      undoable.start(item.id, action.waiting, () => {
                                        action.run();
                                        acted([item]);
                                      })
                                    }
                                    pick={
                                      batchable.length > 1 && batchable.includes(item)
                                        ? {
                                            checked: picked.includes(item.id),
                                            onChange: (checked) =>
                                              setPicked((before) =>
                                                checked ? [...before, item.id] : before.filter((entry) => entry !== item.id),
                                              ),
                                          }
                                        : undefined
                                    }
                                  />
                                );
                              })}
                          </Fragment>
                        );
                      })}
                      {listed.length === 0 && (
                        <tr>
                          <td colSpan={COLUMNS} className="ds-body-s h-12 px-4 text-fg-secondary">
                            {searching
                              ? `No authorizations match “${search.trim()}”. Check the spelling, or search by payer or service instead.`
                              : 'No authorizations are in this view. Switch to All to see everyone’s.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            <section aria-label="Agents" className="flex flex-col gap-2">
              <h2 className="ds-h4 text-fg-primary">Agents</h2>
              <ul className="flex flex-col divide-y divide-ds-line rounded-lg border border-ds-line">
                {AGENT_IDS.map((agent) => (
                  <AgentRow
                    key={agent}
                    agent={agent}
                    items={scoped}
                    onShow={(recordId) => onViewChange((before) => ({ ...before, open: recordId, agentFilter: 'all' }))}
                  />
                ))}
              </ul>
            </section>

            {batch && (
              <SignOffSeveral
                items={batch}
                onClose={() => setBatch(null)}
                onSigned={(approved) => {
                  setPicked([]);
                  onViewChange((before) => ({ ...approved.reduce(markDone, before), batchSent: approved.length }));
                }}
              />
            )}
          </div>
        )}
      </PageBody>
    </PageFrame>
  );
}
