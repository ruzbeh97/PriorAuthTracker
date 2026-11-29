import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { AuthRecord } from '../types';
import { useAgent } from '../agent/agentStore';
import { AGENTS, AGENT_IDS, PHASES, countByStage, stagesOf, todayLine, type AgentId } from '../agent3/model';
import { Empty } from './parts';
import { useQuickAction } from './quick';
import { BoardRow } from './rows';
import { useUndoable } from './undo';
import { BatchNotice, Feed, MeasureCards, PageBody, PageFrame, PageHeader, ScopeSwitch, SignOffSeveral, Welcome } from './Shell';
import { Assignee, Button, Disclosure, DotStatus, Emblem, Spinner } from './ui';
import { markDone, type AfdView } from './view';
import {
  AGENT_TITLE,
  LANES,
  SCOPES,
  inScope,
  needsYou,
  plural,
  polish,
  signOffLabel,
  workItems,
  type Lane,
  type Scope,
  type WorkItem,
} from './work';

type BoardView = 'agents' | 'measures' | 'table';

const VIEWS: Array<{ id: BoardView; label: string; icon: string }> = [
  { id: 'agents', label: 'Agents', icon: 'dashboard' },
  { id: 'measures', label: 'Measures', icon: 'monitoring' },
  { id: 'table', label: 'All Authorizations', icon: 'table_rows' },
];

const EMPTY: Record<Exclude<Lane, 'track'>, string> = {
  risk: 'Nothing is at risk. An approval running out, a visit with no approval, or a draft that would bounce lands here.',
  finish: 'No sign-offs are waiting. Clean drafts, approvals to record, and texts to send land here.',
  soon: 'Nothing is coming up.',
};

/** What an agent is doing, in a sentence built from the requests it holds. */
function agentLine(agent: AgentId, items: WorkItem[]): string {
  const held = items.filter((item) => item.agent === agent);
  const live = held.filter((item) => item.kind === 'working');
  const yours = needsYou(held).length;
  const people = held.filter((item) => item.group === 'people').length;
  const parts: string[] = [];
  if (live.length > 0) {
    parts.push(live.length === 1 ? `Working on ${live[0].facts.first}’s request now.` : `Working on ${live.length} requests now.`);
  }
  if (agent === 'response') {
    const withPayers = held.filter((item) => item.group === 'payer').length;
    const active = held.filter((item) => item.group === 'active').length;
    if (withPayers > 0) parts.push(`Watching ${plural(withPayers, 'request')} for a payer’s answer.`);
    if (active > 0) parts.push(`Keeping count on ${plural(active, 'active approval')}.`);
  }
  if (yours > 0) parts.push(`${yours} ${yours === 1 ? 'waits' : 'wait'} on you.`);
  if (people > 0) parts.push(`${people} ${people === 1 ? 'waits' : 'wait'} on a provider or patient.`);
  if (parts.length > 0) return parts.join(' ');
  return agent === 'drafting' ? 'Caught up. The next draft starts when an order is signed.' : 'Nothing is out with payers right now.';
}

/** One agent, as supporting cast: what it is doing, and its requests by stage for anyone who asks. */
function AgentPanel({ agent, items, onOpenRecord }: { agent: AgentId; items: WorkItem[]; onOpenRecord: (recordId: string) => void }) {
  const profile = AGENTS[agent];
  const held = items.filter((item) => item.agent === agent);
  const cases = useMemo(() => items.map((item) => item.agentCase), [items]);
  const counts = useMemo(() => countByStage(held.map((item) => item.agentCase)), [held]);
  const live = held.filter((item) => item.kind === 'working');
  const stages = stagesOf(agent);

  return (
    <section aria-label={AGENT_TITLE[agent]} className="flex flex-col gap-3 rounded-xl border border-ds-line p-4">
      <div className="flex items-start gap-3">
        <Emblem size={28} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <h2 className="ds-label-m text-fg-primary">{AGENT_TITLE[agent]}</h2>
          <p className="ds-support text-fg-tertiary">{profile.role}</p>
        </div>
      </div>
      <p className="ds-body-s rounded-lg bg-ds-tonal px-3 py-2 text-fg-primary">{agentLine(agent, items)}</p>
      {live.length > 0 && (
        <ul className="flex flex-col">
          {live.slice(0, 3).map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpenRecord(item.id)}
                className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-ds-1"
              >
                <Spinner />
                <span className="ds-label-s min-w-0 flex-1 truncate text-fg-primary">{item.facts.patient}</span>
                <span className="ds-body-s shrink-0 truncate text-fg-tertiary">{polish(item.status)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Disclosure label="Requests by Stage" count={held.length}>
        <dl className="flex flex-col divide-y divide-ds-line rounded-lg border border-ds-line">
          {stages.map((info) => (
            <div key={info.stage} className="flex min-h-8 items-center justify-between gap-3 px-3 py-1">
              <dt className={`ds-body-s ${counts[info.stage] > 0 ? 'text-fg-primary' : 'text-fg-tertiary'}`}>{info.label}</dt>
              <dd className={`ds-body-s tabular-nums ${counts[info.stage] > 0 ? 'font-medium text-fg-primary' : 'text-fg-tertiary'}`}>
                {counts[info.stage]}
              </dd>
            </div>
          ))}
        </dl>
      </Disclosure>
      <p className="ds-support text-fg-tertiary">Today: {todayLine(cases, agent).replace(' · ', ', ')}.</p>
    </section>
  );
}

/** Requests that are out with a provider or a patient, so the authorizer can see who to nudge. */
function WaitingPanel({ items, onOpenRecord }: { items: WorkItem[]; onOpenRecord: (recordId: string) => void }) {
  const waiting = items.filter((item) => item.group === 'people' && item.lane === 'track');
  if (waiting.length === 0) return null;
  return (
    <section aria-label="Waiting on others" className="flex flex-col gap-1 rounded-xl border border-ds-line p-4">
      <h2 className="ds-label-m flex items-baseline gap-2 text-fg-primary">
        Waiting on Others
        <span className="ds-body-s tabular-nums text-fg-tertiary">{waiting.length}</span>
      </h2>
      <ul className="-mx-2 flex flex-col">
        {waiting.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpenRecord(item.id)}
              className="flex min-h-10 w-full flex-col rounded-lg px-2 py-1 text-left hover:bg-ds-1"
            >
              <span className="ds-label-s truncate text-fg-primary">{item.facts.patient}</span>
              <span className="ds-support truncate text-fg-tertiary">{polish(item.status)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The one pile that waits on the authorizer, read as a timetable: what is at risk first, then what only needs a sign-off. */
function Decisions({
  items,
  onOpenRecord,
  onApproved,
}: {
  items: WorkItem[];
  onOpenRecord: (recordId: string) => void;
  onApproved: (items: WorkItem[], several: boolean) => void;
}) {
  const { state } = useAgent();
  const quick = useQuickAction();
  const undoable = useUndoable();
  const [picked, setPicked] = useState<string[]>([]);
  const [batch, setBatch] = useState<WorkItem[] | null>(null);
  const waiting = needsYou(items);
  const batchable = waiting.filter((item) => item.batchable);
  const chosen = batchable.filter((item) => picked.includes(item.id));
  // The tour walks through opening a request, so the shortcut around that is put away while it runs.
  const shortcuts = !state.tutorial.active;
  const anyShortcut = shortcuts && items.some((item) => item.lane !== 'track' && item.batchable);

  const lane = (id: Exclude<Lane, 'track'>) => {
    const list = items.filter((item) => item.lane === id);
    if (id === 'soon' && list.length === 0) return null;
    return (
      <section aria-label={LANES[id].title}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-ds-line bg-ds-1 px-4 py-1.5">
          <h3 className="ds-label-s text-fg-primary">{LANES[id].title}</h3>
          <span className="ds-body-s tabular-nums text-fg-tertiary">{list.length}</span>
          <span className="ds-support text-fg-tertiary">{LANES[id].note}</span>
          {id === 'finish' && batchable.length > 1 && (
            <Button kind="secondary" className="ml-auto" onClick={() => setBatch(chosen.length > 0 ? chosen : batchable)}>
              {signOffLabel(batchable.length, chosen.length)}
            </Button>
          )}
        </div>
        {list.length === 0 ? (
          <Empty>{EMPTY[id]}</Empty>
        ) : (
          <ul className="flex flex-col divide-y divide-ds-line">
            {list.map((item) => {
              const action = shortcuts ? quick(item) : null;
              return (
                <BoardRow
                  key={item.id}
                  item={item}
                  onOpen={() => onOpenRecord(item.id)}
                  gutter={batchable.length > 1}
                  actionSlot={anyShortcut}
                  quick={action}
                  waiting={undoable.pending[item.id]}
                  onUndo={() => undoable.undo(item.id)}
                  onQuick={() =>
                    action &&
                    undoable.start(item.id, action.waiting, () => {
                      action.run();
                      onApproved([item], false);
                    })
                  }
                  pick={
                    id === 'finish' && batchable.length > 1 && item.batchable
                      ? {
                          checked: picked.includes(item.id),
                          onChange: (checked) =>
                            setPicked((before) => (checked ? [...before, item.id] : before.filter((entry) => entry !== item.id))),
                        }
                      : undefined
                  }
                />
              );
            })}
          </ul>
        )}
      </section>
    );
  };

  return (
    <section aria-label="Needs your decision" className="@container/list flex min-w-0 flex-col overflow-hidden rounded-xl border border-ds-line">
      <div data-tour="agent-card-needs-you" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="ds-h4 text-fg-primary">Needs Your Decision</h2>
          <p className="ds-body-s text-fg-tertiary">Ranked by what happens if each one waits. This is the only count that waits on you.</p>
        </div>
        <span className="ds-num-m text-fg-primary" aria-label={`${waiting.length} need your decision`}>
          {waiting.length}
        </span>
      </div>
      {lane('risk')}
      {lane('finish')}
      {lane('soon')}
      {batch && (
        <SignOffSeveral
          items={batch}
          onClose={() => setBatch(null)}
          onSigned={(approved) => {
            setPicked([]);
            onApproved(approved, true);
          }}
        />
      )}
    </section>
  );
}

const SCOPE_NAME: Record<Scope, string> = Object.fromEntries(SCOPES.map((entry) => [entry.id, entry.label])) as Record<Scope, string>;

/** The view for whoever runs the team: the measures the problem statement names, and where the work is sitting. */
function Measures({ items, scope }: { items: WorkItem[]; scope: Scope }) {
  const counts = useMemo(() => countByStage(items.map((item) => item.agentCase)), [items]);
  const owners = useMemo(() => {
    const byOwner = new Map<string, { risk: number; finish: number; soon: number }>();
    for (const item of items) {
      if (item.lane === 'track') continue;
      for (const name of item.assignees.length > 0 ? item.assignees : ['']) {
        const row = byOwner.get(name) ?? { risk: 0, finish: 0, soon: 0 };
        row[item.lane] += 1;
        byOwner.set(name, row);
      }
    }
    return [...byOwner.entries()].sort((a, b) => b[1].risk - a[1].risk || b[1].finish - a[1].finish || a[0].localeCompare(b[0]));
  }, [items]);
  const head = 'ds-label-s h-7 border-b border-ds-line bg-ds-2 px-3 text-left text-fg-primary';
  const cell = 'ds-body-s h-9 border-b border-ds-line px-3 text-fg-primary';

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-6 pb-10 pt-6">
      <header className="flex flex-col gap-1">
        <h1 className="ds-h3 text-fg-primary">Measures</h1>
        <p className="ds-body-m max-w-[72ch] text-fg-secondary">
          How the work is going, for whoever runs the team. These count {scope === 'all' ? 'every authorization' : `the authorizations under ${SCOPE_NAME[scope]}`} the
          agents hold.
        </p>
      </header>
      <MeasureCards items={items} wide />
      <div className="grid grid-cols-1 gap-6 @min-[1000px]:grid-cols-2">
        <section aria-label="Requests by step" className="flex min-w-0 flex-col gap-2">
          <h2 className="ds-label-m text-fg-primary">Requests by Step</h2>
          <div className="overflow-hidden rounded-lg border border-ds-line">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={head}>
                    Step
                  </th>
                  <th scope="col" className={head}>
                    Who Moves It
                  </th>
                  <th scope="col" className={`${head} text-right`}>
                    Requests
                  </th>
                </tr>
              </thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {PHASES.map((phase) => (
                  <tr key={phase.id}>
                    <td className={cell}>{phase.title}</td>
                    <td className={`${cell} text-fg-secondary`}>{phase.owner === 'you' ? 'You' : AGENT_TITLE[phase.owner]}</td>
                    <td className={`${cell} text-right tabular-nums`}>{phase.stages.reduce((sum, stage) => sum + counts[stage], 0)}</td>
                  </tr>
                ))}
                <tr>
                  <td className={cell}>Active approvals</td>
                  <td className={`${cell} text-fg-secondary`}>{AGENT_TITLE.response}</td>
                  <td className={`${cell} text-right tabular-nums`}>{counts.monitoring}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section aria-label="Decisions waiting, by assignee" className="flex min-w-0 flex-col gap-2">
          <h2 className="ds-label-m text-fg-primary">Decisions Waiting, by Assignee</h2>
          {owners.length === 0 ? (
            <p className="ds-body-s text-fg-tertiary">No decisions are waiting on anyone.</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-ds-line">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th scope="col" className={head}>
                      Assignee
                    </th>
                    <th scope="col" className={`${head} text-right`}>
                      At Risk
                    </th>
                    <th scope="col" className={`${head} text-right`}>
                      Ready to Finish
                    </th>
                    <th scope="col" className={`${head} text-right`}>
                      Coming Up
                    </th>
                  </tr>
                </thead>
                <tbody className="[&>tr:last-child>td]:border-b-0">
                  {owners.map(([name, row]) => (
                    <tr key={name || 'none'}>
                      <td className={cell}>
                        <Assignee name={name} showName />
                      </td>
                      <td className={`${cell} text-right tabular-nums`}>{row.risk}</td>
                      <td className={`${cell} text-right tabular-nums`}>{row.finish}</td>
                      <td className={`${cell} text-right tabular-nums`}>{row.soon}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * The status board, redone: the two agents and what they are doing, beside the one list that waits
 * on the authorizer. That list is ranked by consequence and includes approvals about to lapse,
 * drafts the agents caught a problem with, and texts still to send. Reporting on the agents has
 * moved to its own view.
 */
export default function Board({
  records,
  view,
  onViewChange,
  onOpenTable,
  onOpenRecord,
}: {
  /** Authorizations on the tracker. The agents' requests for these are what the board counts. */
  records: AuthRecord[];
  view: AfdView;
  onViewChange: Dispatch<SetStateAction<AfdView>>;
  onOpenTable: () => void;
  /** Opens a request's own page, which is where its evidence is checked. */
  onOpenRecord: (recordId: string) => void;
}) {
  const { on, level, state } = useAgent();
  const all = useMemo(() => workItems(records, state, level), [records, state, level]);
  const items = useMemo(() => all.filter((item) => inScope(item.record, view.scope)), [all, view.scope]);
  const cases = useMemo(() => items.map((item) => item.agentCase), [items]);
  const scopeCounts = useMemo(
    () =>
      Object.fromEntries(
        (['mine', 'team', 'all'] as Scope[]).map((scope) => [scope, needsYou(all.filter((item) => inScope(item.record, scope))).length]),
      ) as Record<Scope, number>,
    [all],
  );
  const open = items.filter((item) => item.agentCase.stage !== 'approved' && item.agentCase.stage !== 'monitoring').length;
  const portalCount = state.setup.portals.length;

  // The tour follows one request, which has to be on the board whoever it is assigned to.
  const tourStart = state.tutorial.active && state.tutorial.step === 2;
  useEffect(() => {
    if (tourStart) onViewChange((before) => ({ ...before, scope: 'all', boardTab: 'agents' }));
  }, [tourStart, onViewChange]);

  return (
    <PageFrame>
      <PageHeader
        views={VIEWS}
        view={view.boardTab}
        onView={(to) => (to === 'table' ? onOpenTable() : onViewChange((before) => ({ ...before, boardTab: to })))}
      />
      <PageBody>
        {!on ? (
          <Welcome title="Meet your authorization agents">
            One drafts each request from the chart for you to approve. The other watches for the payer’s answer and records it on the
            tracker. You see the few that need a decision, most pressing first.
          </Welcome>
        ) : view.boardTab === 'measures' ? (
          <Measures items={items} scope={view.scope} />
        ) : (
          <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-6 pb-10 pt-6">
            <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="ds-h3 text-fg-primary">Authorization Agents</h1>
                <p className="ds-body-s flex flex-wrap items-center gap-x-3 text-fg-secondary">
                  <DotStatus tone="success">On</DotStatus>
                  <span>
                    Working {plural(open, 'open request')}. Watching {plural(portalCount, 'portal')}, email, fax, and voicemail.
                  </span>
                </p>
              </div>
              <ScopeSwitch scope={view.scope} counts={scopeCounts} onChange={(scope) => onViewChange((before) => ({ ...before, scope }))} />
            </header>

            {view.batchSent !== null && (
              <BatchNotice count={view.batchSent} onDismiss={() => onViewChange((before) => ({ ...before, batchSent: null }))} />
            )}

            <div className="grid grid-cols-1 items-start gap-5 @min-[1100px]:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
              <Decisions
                items={items}
                onOpenRecord={onOpenRecord}
                onApproved={(approved, several) =>
                  onViewChange((before) => ({
                    ...approved.reduce(markDone, before),
                    batchSent: several ? approved.length : before.batchSent,
                  }))
                }
              />
              <div className="flex min-w-0 flex-col gap-5">
                {AGENT_IDS.map((agent) => (
                  <AgentPanel key={agent} agent={agent} items={items} onOpenRecord={onOpenRecord} />
                ))}
                <WaitingPanel items={items} onOpenRecord={onOpenRecord} />
              </div>
            </div>

            <section aria-label="Activity" className="flex flex-col gap-1">
              <h2 className="ds-label-m text-fg-primary">Activity</h2>
              <Feed cases={cases} onOpenRecord={onOpenRecord} page={8} />
            </section>
          </div>
        )}
      </PageBody>
    </PageFrame>
  );
}
