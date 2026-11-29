import { Fragment, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { AuthRecord } from '../types';
import { useAgent } from '../agent/agentStore';
import { snapshotFor } from '../agent/scripts';
import { AGENT_IDS } from '../agent3/model';
import { AgentName, ConfidenceTag, StateStatus, WhenTag } from '../afd/parts';
import { BatchNotice, ScopeSwitch } from '../afd/Shell';
import { Button, Chip, DotStatus, Icon, IconButton, Tag } from '../afd/ui';
import type { AfdView, Shown } from '../afd/view';
import { AGENT_TITLE, payerName, plural, polish, signOffLabel, usageLine, type WorkItem } from '../afd/work';
import { parseAuthDate } from '../utils';
import { RowState } from './parts';
import { GROUPS, bucketOf, stateOf, type GroupId, type Queue } from './queue';
import { SignOff } from './SignOff';

type TableGroup = GroupId | 'expired';

/** Which group a row sits in. An item that needs the authorizer is listed there, whatever step its request is on. */
function groupOf(row: Shown): TableGroup {
  if (row.lane === 'risk' || row.lane === 'finish') return 'needs';
  if (row.lane === 'soon') return 'soon';
  const bucket = bucketOf(row.item);
  if (bucket === 'expired') return 'expired';
  return GROUPS.find((group) => group.buckets.includes(bucket))?.id ?? 'active';
}

function has(values: string[], terms: string): boolean {
  return values.some((value) => value.toLowerCase().includes(terms));
}

function matches(item: WorkItem, terms: string): boolean {
  if (!terms) return true;
  return has([item.facts.patient, item.facts.payer, payerName(item.facts.payer), item.facts.service, item.record.authNumber], terms);
}

function matchesRecord(record: AuthRecord, terms: string): boolean {
  if (!terms) return true;
  return has([record.patient.name, record.payer.name, payerName(record.payer.name), record.authNumber], terms);
}

const THIS_YEAR = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const EARLIER_YEAR = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });

/** "Sep 10" for a day this year and "Dec 2025" for one before it, which is as much as a chip has room for. */
function endedOn(date: Date): string {
  return (date.getFullYear() === new Date().getFullYear() ? THIS_YEAR : EARLIER_YEAR).format(date);
}

const HEAD = 'ds-label-s sticky top-0 z-10 h-7 border-b border-l border-ds-line bg-ds-2 px-2 text-left text-fg-primary';
const CELL = 'px-2 py-2 align-top';
/** A patient's name and the care it is for both wrap, so neither is cut short. */
const WRAP = '[overflow-wrap:anywhere]';

/**
 * Every authorization in one table, grouped by whose move it is. It is Agent 5.1's table with two
 * differences: a row opens the same panel Today does, beside the table, so nothing below it is
 * pushed off the screen, and its counts are the ones Today and Measures show.
 */
export function Table({
  queue,
  rows,
  view,
  compact,
  onViewChange,
  onOpen,
  onActed,
  onOpenRecord,
  renderAssignee,
}: {
  queue: Queue;
  /** The queue's items in the order and place they are shown. */
  rows: Shown[];
  view: AfdView;
  /** True while an item is open beside the table, which leaves it room for three columns: when, who, and where it stands. */
  compact: boolean;
  onViewChange: Dispatch<SetStateAction<AfdView>>;
  /** Opens an item beside the table, or closes it when it is the one already open. */
  onOpen: (id: string | null) => void;
  onActed: (items: WorkItem[]) => void;
  /** Opens an authorization's own page, which is all an expired one has. */
  onOpenRecord: (recordId: string) => void;
  renderAssignee: (record: AuthRecord) => ReactNode;
}) {
  const { state } = useAgent();
  const [query, setQuery] = useState('');
  const [batch, setBatch] = useState<WorkItem[] | null>(null);
  const { counts, scopeCounts, ended } = queue;
  // The tour follows one request, so a search left in the box is set aside while it runs.
  const terms = state.tutorial.active ? '' : query.trim().toLowerCase();
  const narrowed = terms !== '' || view.agentFilter !== 'all';
  // The open item stays listed whatever the filters say, so narrowing the table never closes what is being read.
  const listed = rows.filter(
    (row) => row.item.id === view.open || ((view.agentFilter === 'all' || row.item.agent === view.agentFilter) && matches(row.item, terms)),
  );
  const openRow = listed.find((row) => row.item.id === view.open) ?? null;
  // No agent holds an expired authorization, so narrowing to one agent leaves these out.
  const expired = [
    ...listed.filter((row) => groupOf(row) === 'expired').map((row) => row.item.record),
    ...(view.agentFilter === 'all' ? ended.filter((record) => matchesRecord(record, terms)) : []),
  ];
  const batchable = rows.filter((row) => !row.done && row.item.batchable).map((row) => row.item);
  // The cells are chosen here and not hidden with CSS, because a heading that spans columns has to span exactly the ones that are drawn.
  const columns = compact ? 3 : 6;

  const toggleGroup = (id: TableGroup) =>
    onViewChange((before) => {
      const closed = before.closedGroups.includes(id);
      const holdsOpen = !!openRow && groupOf(openRow) === id;
      return {
        ...before,
        closedGroups: closed ? before.closedGroups.filter((entry) => entry !== id) : [...before.closedGroups, id],
        // Folding the group the open item is in closes the item with it.
        open: !closed && holdsOpen ? null : before.open,
        spot: !closed && holdsOpen ? null : before.spot,
      };
    });

  const heading = (id: TableGroup, label: string, note: string, total: number, shown: number, open: boolean, action?: ReactNode) => (
    <tr className="border-b border-ds-line bg-ds-1">
      <th scope="colgroup" colSpan={columns} className="h-10 p-0 text-left font-normal">
        {/* Held to the width that is on screen, so the heading and its button stay put when a narrow window scrolls the table sideways. */}
        <div className="sticky left-0 flex w-[100cqw] max-w-full flex-wrap items-center gap-x-2 gap-y-1 px-1">
          {shown === 0 ? (
            <span aria-hidden="true" className="h-7 w-7" />
          ) : (
            <IconButton
              icon={open ? 'keyboard_arrow_down' : 'chevron_right'}
              label={`${open ? 'Fold' : 'Unfold'} ${label}`}
              aria-expanded={open}
              onClick={() => toggleGroup(id)}
            />
          )}
          <span className="ds-label-m text-fg-primary">{label}</span>
          <span className="ds-body-s tabular-nums text-fg-secondary">{narrowed ? `${shown} of ${total}` : total}</span>
          {!compact && <span className="ds-support hidden text-fg-secondary @min-[900px]/table:inline">{note}</span>}
          {action}
        </div>
      </th>
    </tr>
  );

  const search = (
    <label
      className={`flex h-7 items-center gap-1.5 rounded-md bg-ds-fill px-2 focus-within:outline focus-within:outline-2 focus-within:outline-ds-accent ${
        compact ? 'w-44' : 'w-56'
      }`}
    >
      <Icon name="search" size={16} className="text-fg-secondary" />
      <input
        type="search"
        name="authorization-search"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search authorizations by patient or payer"
        placeholder="Search by patient or payer…"
        className="ds-body-s min-w-0 flex-1 bg-transparent text-fg-primary placeholder:text-ds-placeholder focus-visible:!outline-none"
      />
    </label>
  );

  const expiredOpen = expired.length > 0 && (terms !== '' || !view.closedGroups.includes('expired'));

  return (
    <section aria-label="All authorizations" className="@container/table flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-ds-line px-4 py-2">
        <h1 className="ds-h4 mr-auto text-fg-primary">All Authorizations</h1>
        {/* Beside an open item the search keeps the title company, so the filters take two lines and not three. */}
        {compact && search}
        <div role="group" aria-label="Show one agent’s requests" className="flex items-center gap-1.5">
          <Chip selected={view.agentFilter === 'all'} onClick={() => onViewChange((before) => ({ ...before, agentFilter: 'all' }))}>
            Both Agents
          </Chip>
          {AGENT_IDS.map((agent) => (
            <Chip key={agent} selected={view.agentFilter === agent} onClick={() => onViewChange((before) => ({ ...before, agentFilter: agent }))}>
              {AGENT_TITLE[agent]}
            </Chip>
          ))}
        </div>
        <ScopeSwitch
          scope={view.scope}
          counts={scopeCounts}
          onChange={(scope) => onViewChange((before) => ({ ...before, scope, open: null, spot: null }))}
        />
        {!compact && search}
      </div>

      {view.batchSent !== null && (
        <div className="shrink-0 border-b border-ds-line px-4 py-2">
          <BatchNotice count={view.batchSent} onDismiss={() => onViewChange((before) => ({ ...before, batchSent: null }))} />
        </div>
      )}

      <div className="min-h-0 flex-1 scroll-pt-8 overflow-auto overscroll-contain">
        {/* Below this width the full table scrolls sideways, so "What It Needs" always has room to say it. */}
        <table className={`w-full table-fixed border-collapse ${compact ? '' : 'min-w-[1040px]'}`}>
          <thead>
            <tr>
              <th scope="col" className={`${HEAD} border-l-0 ${compact ? 'w-[124px]' : 'w-[136px]'}`}>
                When
              </th>
              <th scope="col" className={`${HEAD} ${compact ? '' : 'w-[204px]'}`}>
                Patient
              </th>
              {!compact && (
                <th scope="col" className={HEAD}>
                  What It Needs
                </th>
              )}
              <th scope="col" className={`${HEAD} ${compact ? 'w-[180px]' : 'w-[224px]'}`}>
                State
              </th>
              {!compact && (
                <>
                  <th scope="col" className={`${HEAD} w-[148px]`}>
                    Agent
                  </th>
                  <th scope="col" className={`${HEAD} w-[84px]`}>
                    Assignee
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((group) => {
              const list = listed.filter((row) => groupOf(row) === group.id);
              const holdsOpen = !!openRow && groupOf(openRow) === group.id;
              const open = list.length > 0 && (terms !== '' || holdsOpen || !view.closedGroups.includes(group.id));
              return (
                <Fragment key={group.id}>
                  {heading(
                    group.id,
                    group.label,
                    group.note,
                    group.count(counts),
                    list.length,
                    open,
                    group.id === 'needs' && batchable.length > 1 && (
                      <Button kind="secondary" className="ml-auto mr-2" onClick={() => setBatch(batchable)}>
                        {signOffLabel(batchable.length, 0)}
                      </Button>
                    ),
                  )}
                  {open &&
                    list.map(({ item, done }) => {
                      const selected = item.id === view.open;
                      const sentence = polish(done ? item.status : item.headline);
                      return (
                        <tr
                          key={item.id}
                          data-tour={`agent-table-row-${item.id}`}
                          aria-current={selected ? 'true' : undefined}
                          onClick={() => onOpen(selected ? null : item.id)}
                          className={`cursor-pointer border-b border-ds-line ${selected ? 'bg-ds-accent-5' : 'hover:bg-ds-1'}`}
                        >
                          <td className={`${CELL} ${selected ? 'shadow-[inset_3px_0_0_0_var(--color-ds-accent)]' : ''}`}>
                            <WhenTag item={item} done={done} />
                          </td>
                          <td className={CELL}>
                            {/* The name is the row's button, which is how the keyboard opens it. */}
                            <button type="button" aria-expanded={selected} className={`ds-label-m block rounded text-left text-fg-primary hover:underline ${WRAP}`}>
                              {item.facts.patient}
                            </button>
                            <span className={`ds-support block text-fg-secondary ${WRAP}`}>
                              {item.facts.service}, {payerName(item.facts.payer)}
                            </span>
                          </td>
                          {!compact && (
                            <td className={CELL}>
                              <span className="ds-body-s line-clamp-3 text-fg-primary">{sentence}</span>
                              <span className="ds-support flex flex-wrap items-center gap-x-2 text-fg-secondary">
                                {/* An active approval's sentence is its visit count, so the line under it would only say it twice. */}
                                {!/visits? used/.test(sentence) && usageLine(item)}
                                {item.confidence && item.lane !== 'track' && <ConfidenceTag level={item.confidence.level} short />}
                              </span>
                            </td>
                          )}
                          <td className={CELL}>
                            {compact ? (
                              <RowState item={item} className="flex pt-0.5" />
                            ) : (
                              <span title={stateOf(item).label} className="flex min-w-0 pt-1">
                                <StateStatus item={item} />
                              </span>
                            )}
                          </td>
                          {!compact && (
                            <>
                              <td className={CELL}>
                                <span className="flex pt-1">
                                  <AgentName agent={item.agent} short />
                                </span>
                              </td>
                              <td className={CELL} onClick={(event) => event.stopPropagation()}>
                                <span className="flex pt-0.5">{renderAssignee(item.record)}</span>
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                </Fragment>
              );
            })}

            {(counts.expired > 0 || expired.length > 0) &&
              heading(
                'expired',
                'Expired, Nothing Booked',
                'The agents leave these alone. A row opens the authorization’s own page',
                counts.expired,
                expired.length,
                expiredOpen,
              )}
            {expiredOpen &&
              expired.map((record) => {
                const end = parseAuthDate(record.endDate);
                return (
                  <tr key={record.id} onClick={() => onOpenRecord(record.id)} className="cursor-pointer border-b border-ds-line hover:bg-ds-1">
                    <td className={CELL}>{end && <Tag>Ended {endedOn(end)}</Tag>}</td>
                    <td className={CELL}>
                      <button type="button" className={`ds-label-m block rounded text-left text-fg-primary hover:underline ${WRAP}`}>
                        {record.patient.name}
                      </button>
                      <span className={`ds-support block text-fg-secondary ${WRAP}`}>
                        {snapshotFor(record).service}, {payerName(record.payer.name)}
                      </span>
                    </td>
                    {!compact && (
                      <td className={CELL}>
                        <span className="ds-body-s block text-fg-primary">Nothing. The approval ran out, and no visit is booked against it.</span>
                        <span className="ds-support block text-fg-secondary">
                          {record.visitsAuthorized > 0 ? `${record.visitsCompleted} of ${plural(record.visitsAuthorized, 'visit')} used` : 'Approved, then ended'}
                        </span>
                      </td>
                    )}
                    <td className={CELL}>
                      <span className="flex pt-1">
                        <DotStatus>Expired</DotStatus>
                      </span>
                    </td>
                    {!compact && (
                      <>
                        <td className={CELL}>
                          <span className="ds-body-s block pt-1 text-fg-secondary">None</span>
                        </td>
                        <td className={CELL} onClick={(event) => event.stopPropagation()}>
                          <span className="flex pt-0.5">{renderAssignee(record)}</span>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}

            {listed.length + expired.length === 0 && (
              <tr>
                <td colSpan={columns} className="ds-body-s h-12 px-4 text-fg-secondary">
                  {terms !== ''
                    ? `No authorizations match “${query.trim()}”. Check the spelling, or search by the payer’s name instead.`
                    : view.agentFilter !== 'all'
                      ? `The ${AGENT_TITLE[view.agentFilter]} holds nothing in this view. Choose Both Agents to see everything.`
                      : 'No authorizations are in this view. Switch to All to see everyone’s.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {batch && (
        <SignOff
          items={batch}
          onClose={() => setBatch(null)}
          onSigned={(items) => {
            onActed(items);
            onViewChange((before) => ({ ...before, batchSent: items.length }));
          }}
        />
      )}
    </section>
  );
}
