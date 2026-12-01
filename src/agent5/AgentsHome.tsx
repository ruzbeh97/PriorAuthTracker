import { useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { CircleCheck, ClipboardCheck, Clock, FileText, Plus, Settings2, X } from 'lucide-react';
import { OPEN_CREATE_AUTH_EVENT } from '../components/CreateAuthDrawer';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, levelName, stageChip } from '../agent/scripts';
import type { AgentCase } from '../agent/types';
import { AgentViewSwitch, Welcome } from '../agent3/AgentDashboard';
import { AGENTS, AGENT_IDS, needsYou, stageInfo, withExtensionDue, type AgentId } from '../agent3/model';
import QueryContainer from '../agent3/QueryContainer';
import { hasDraftingGroups, hasExtensionsDue, usePrototypeVersion } from '../prototypeVersion';
import type { AuthRecord } from '../types';
import AgentCard from './AgentCard';
import {
  AGENT_COLOR,
  MARK_COLORS,
  formatMinutes,
  groupOf,
  homeStats,
  placeOf,
  minutesSaved,
  plural,
  type GroupId,
  type Pinned,
  type Row,
} from './model';
import { Emblem } from './parts';
import { AGENT_LIST_TAB, groupKey, reviewKey, settled, shownFor, type AgentsView, type CardTab, type Shown } from './view';

const TEXT_BUTTON = 'text-[13px] font-medium text-primary hover:underline';

/** One number about the agents' work, across the top of the page. */
function CountCard({
  icon,
  label,
  value,
  title,
  active = false,
  children,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  title: string;
  active?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      title={title}
      className={`relative grid grid-cols-[18px_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 rounded-[14px] border px-3.5 py-3 ${
        active ? 'border-primary bg-primary/[0.06]' : 'border-black/10 bg-white'
      }`}
    >
      <span className="flex h-[18px] w-[18px] items-center justify-center text-fg-primary">{icon}</span>
      <span className="truncate text-xs leading-[19px] text-fg-tertiary">{label}</span>
      <b className="col-span-2 text-[22px] font-semibold leading-7 text-fg-primary">{value}</b>
      {children}
    </div>
  );
}

/** Everything waiting on the authorizer, across both agents, as one list beside them. */
function ReviewList({
  cases,
  openRow,
  onShow,
  onClose,
}: {
  cases: AgentCase[];
  openRow: string | null;
  onShow: (recordId: string) => void;
  onClose: () => void;
}) {
  const waiting = needsYou(cases);
  return (
    <aside
      aria-label="Needs review"
      className="order-first flex min-h-0 flex-col rounded-[14px] border border-black/10 bg-white p-4 @min-[1100px]:sticky @min-[1100px]:top-0 @min-[1100px]:order-none @min-[1100px]:max-h-[calc(100vh-200px)]"
    >
      <div className="mb-2 flex shrink-0 items-start justify-between gap-2">
        <h2 className="text-lg font-semibold leading-[23px] text-fg-primary">Needs review</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Needs review"
          className="flex h-7 w-7 items-center justify-center rounded-full text-fg-secondary transition-colors hover:bg-black/5"
        >
          <X className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>
      </div>
      {waiting.length === 0 ? (
        <p className="py-4 text-[13px] leading-5 text-fg-tertiary">
          Nothing is waiting on you. Drafts and payer decisions land here when an agent needs your call.
        </p>
      ) : (
        <div className="-mx-2 min-h-0 overflow-auto px-2">
          {AGENT_IDS.map((agent) => {
            const items = waiting.filter((agentCase) => stageInfo(agentCase.stage).agent === agent);
            if (items.length === 0) return null;
            return (
              <div key={agent} className="border-t border-black/10 py-2 first:border-t-0">
                <div className="mb-1.5 mt-0.5 flex items-center gap-2 text-[13px] leading-[21px] text-fg-primary">
                  <Emblem color={AGENT_COLOR[agent]} size={18} />
                  <b className="font-medium">{AGENTS[agent].name}</b>
                  <span className="ml-auto tabular-nums">{items.length}</span>
                </div>
                {items.map((agentCase) => (
                  <button
                    key={agentCase.recordId}
                    type="button"
                    onClick={() => onShow(agentCase.recordId)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-[7px] text-left transition-colors ${
                      agentCase.recordId === openRow ? 'bg-primary/[0.06]' : 'hover:bg-black/5'
                    }`}
                  >
                    <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md bg-black/5 text-fg-secondary">
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[13px] leading-[21px] text-fg-primary">{agentCase.snapshot.patientName}</span>
                      <span className="truncate text-xs leading-[19px] text-fg-tertiary">
                        {stageChip(agentCase).label} · {agentCase.snapshot.service} · {agentCase.snapshot.payerName}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

/**
 * The Agent 5 main page. It has Agent 3's two agents and requests, laid out as a list of agents:
 * each opens into a table of its requests grouped by whose move they are, and a request opens in
 * place with where it stands and the steps to take.
 */
export default function AgentsHome({
  records,
  view,
  onViewChange,
  onOpenTable,
  onOpenDashboard,
  layoutSwitch,
  onOpenRecord,
  selectedIds,
  onToggleSelect,
  onSelectMany,
  renderAssignee,
}: {
  /** Authorizations on the tracker. The agents' requests for these are what the page lists. */
  records: AuthRecord[];
  view: AgentsView;
  onViewChange: Dispatch<SetStateAction<AgentsView>>;
  onOpenTable: () => void;
  /** Where the list is a tab beside Agent 3's dashboard, goes back to the dashboard. */
  onOpenDashboard?: () => void;
  /** Switches the tab to the dashboard's page for an agent, shown beside the view switch. */
  layoutSwitch?: ReactNode;
  /** Opens a request's own page. */
  onOpenRecord: (recordId: string) => void;
  selectedIds: Set<string>;
  onToggleSelect: (recordId: string) => void;
  onSelectMany: (recordIds: string[], selected: boolean) => void;
  renderAssignee: (record: AuthRecord) => ReactNode;
}) {
  const { on, level, levels, state, actions } = useAgent();
  const { version } = usePrototypeVersion();
  const extensionsDue = hasExtensionsDue(version);
  const rows = useMemo<Row[]>(
    () =>
      records.flatMap((record) => {
        const agentCase = state.cases[record.id];
        if (!agentCase) return [];
        return [{ record, agentCase: extensionsDue ? withExtensionDue(agentCase, record) : agentCase }];
      }),
    [records, state.cases, extensionsDue],
  );
  const cases = useMemo(() => rows.map((row) => row.agentCase), [rows]);
  const agent6 = hasDraftingGroups(version);
  // Agent 6 keeps the open request in the group it was opened from until it is closed, so acting on a
  // denial does not send it into "Agent working", which is for what the agent watches on its own.
  const [pinned, setPinned] = useState<Pinned | null>(null);
  const openCase = agent6 && view.openRow ? cases.find((agentCase) => agentCase.recordId === view.openRow) : undefined;
  if ((openCase?.recordId ?? null) !== (pinned?.recordId ?? null)) {
    setPinned(openCase ? { recordId: openCase.recordId, stage: openCase.stage } : null);
  }
  const shown = shownFor(view, cases, agent6, pinned);
  const reviewed = useMemo(() => new Set(view.reviewed), [view.reviewed]);
  const stats = homeStats(cases);
  const saved = minutesSaved(cases);

  // The tour starts from the drafts, so it puts them on screen before pointing at them.
  const tourStart = state.tutorial.active && state.tutorial.step === 2;
  useEffect(() => {
    if (!tourStart) return;
    onViewChange((before) => ({
      ...before,
      openAgent: 'drafting',
      openRow: null,
      reviewList: false,
      tabs: { ...before.tabs, drafting: 'activity' },
      openGroups: [...new Set([...before.openGroups, groupKey('drafting', 'needs-you')])],
    }));
  }, [tourStart, onViewChange]);

  // Every change starts from what is on screen, which can be ahead of what was last clicked:
  // a request that moved to the other agent took its card with it.
  const change = (next: (base: AgentsView, onScreen: Shown) => AgentsView) =>
    onViewChange((before) => {
      const onScreen = shownFor(before, cases, agent6, pinned);
      return next(settled(before, onScreen), onScreen);
    });

  const toggleAgent = (agent: AgentId) =>
    change((base) => ({ ...base, openAgent: base.openAgent === agent ? null : agent, openRow: null }));

  /** Picking a tab opens the card it belongs to, which is how the card's menu reaches a closed card. */
  const setTab = (agent: AgentId, tab: CardTab) =>
    change((base) => ({
      ...base,
      openAgent: agent,
      openRow: base.openAgent === agent ? base.openRow : null,
      tabs: { ...base.tabs, [agent]: tab },
    }));

  const toggleGroup = (agent: AgentId, group: GroupId) =>
    change((base, onScreen) => {
      const key = groupKey(agent, group);
      if (!base.openGroups.includes(key)) return { ...base, openGroups: [...base.openGroups, key] };
      // Closing the group the open request is in closes the request with it.
      const { row } = onScreen;
      const place = row && placeOf(row, pinned);
      const holdsOpenRow = !!place && key === groupKey(stageInfo(place).agent, groupOf(place, agent6));
      return {
        ...base,
        openGroups: base.openGroups.filter((entry) => entry !== key),
        openRow: holdsOpenRow ? null : base.openRow,
      };
    });

  const toggleRow = (recordId: string) =>
    change((base) => ({ ...base, openRow: base.openRow === recordId ? null : recordId }));

  /** Opens a request in place wherever it is, from the review list or a line of a log. */
  const showRequest = (recordId: string) => {
    const agentCase = cases.find((entry) => entry.recordId === recordId);
    if (!agentCase) return;
    const agent = stageInfo(agentCase.stage).agent;
    change((base) => ({ ...base, openRow: recordId, tabs: { ...base.tabs, [agent]: 'activity' } }));
  };

  const markReviewed = (agentCase: AgentCase) =>
    change((base) => ({ ...base, reviewed: [...new Set([...base.reviewed, reviewKey(agentCase)])] }));

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-white">
      <header className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-outline bg-white px-4 py-2.5">
        {onOpenDashboard ? (
          <AgentViewSwitch
            view="second"
            second={{ ...AGENT_LIST_TAB, onSelect: () => {} }}
            onChange={(next) => (next === 'table' ? onOpenTable() : onOpenDashboard())}
          />
        ) : (
          <AgentViewSwitch view="agents" onChange={(next) => next === 'table' && onOpenTable()} />
        )}
        {layoutSwitch}
        <span className="flex-1" />
        {on && (
          <>
            <button type="button" onClick={actions.startTutorial} className={TEXT_BUTTON}>
              Replay tutorial
            </button>
            {levels && (
              <button
                type="button"
                data-tour="agent-level"
                onClick={() => actions.openSetup(LEVEL_STEP)}
                title="Change the agent level"
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-[#e7eafd] px-3 text-[13px] font-medium text-primary transition-colors hover:bg-[#dbe0fc]"
              >
                Level {level}
                <span className="font-normal text-[#1d2a6b]">· {levelName(level)}</span>
              </button>
            )}
          </>
        )}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CREATE_AUTH_EVENT))}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
        >
          <Plus className="h-3.5 w-3.5" />
          Create Authorization
        </button>
      </header>

      <QueryContainer
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        containerClassName="min-h-0 flex-1 overflow-y-auto"
      >
        {!on ? (
          <Welcome />
        ) : (
          <div className="mx-auto flex w-full max-w-[1800px] flex-col px-7 py-6">
            <div className="mb-4 grid grid-cols-2 gap-3 @min-[860px]:grid-cols-4">
              <CountCard
                icon={<Emblem color={MARK_COLORS} size={18} />}
                label="Active agents"
                value={`${AGENT_IDS.length}/${AGENT_IDS.length}`}
                title="Agents that are working or waiting for their next request, out of all agents"
              />
              <CountCard
                icon={<ClipboardCheck className="h-4 w-4" strokeWidth={1.75} />}
                label="Needs review"
                value={String(stats.review)}
                title="Requests waiting for your decision, across both agents"
                active={view.reviewList}
              >
                <button
                  type="button"
                  aria-expanded={view.reviewList}
                  aria-label={view.reviewList ? 'Close needs review list' : 'Open needs review list'}
                  onClick={() => change((base) => ({ ...base, reviewList: !base.reviewList }))}
                  className="absolute right-2.5 top-2.5 inline-flex h-7 items-center rounded-lg bg-primary/[0.08] px-2 text-[13px] font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  {view.reviewList ? 'Close' : 'Open'}
                </button>
              </CountCard>
              <CountCard
                icon={<CircleCheck className="h-4 w-4" strokeWidth={1.75} />}
                label="Completion"
                value={`${stats.completion}%`}
                title={`${stats.approved} of ${plural(stats.tracked, 'request')} the agents are working are approved and recorded`}
              />
              <CountCard
                icon={<Clock className="h-4 w-4" strokeWidth={1.75} />}
                label="Time saved"
                value={formatMinutes(saved)}
                title="An estimate of how long the steps the agents logged on these requests would have taken by hand"
              />
            </div>

            <div className={`grid items-start gap-5 ${view.reviewList ? '@min-[1100px]:grid-cols-[minmax(0,1fr)_360px]' : ''}`}>
              <section aria-label="Agents" className="flex min-w-0 flex-col gap-3">
                <div className="flex min-h-8 items-center justify-between gap-3">
                  <h1 className="text-lg font-semibold leading-[23px] text-fg-primary">Agents</h1>
                  <button
                    type="button"
                    onClick={() => actions.openSetup(0)}
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-black/5 px-3.5 text-[13px] font-medium text-fg-primary transition-colors hover:bg-black/10"
                  >
                    <Settings2 className="h-4 w-4" strokeWidth={1.75} />
                    Agent settings
                  </button>
                </div>
                {AGENT_IDS.map((agent) => (
                  <AgentCard
                    key={agent}
                    agent={agent}
                    rows={rows}
                    open={shown.agent === agent}
                    tab={view.tabs[agent]}
                    openGroups={shown.groups}
                    openRow={shown.row?.recordId ?? null}
                    pinned={pinned}
                    reviewed={reviewed}
                    selectedIds={selectedIds}
                    onToggle={() => toggleAgent(agent)}
                    onTab={(tab) => setTab(agent, tab)}
                    onToggleGroup={toggleGroup}
                    onToggleRow={toggleRow}
                    onReviewed={markReviewed}
                    onShowRequest={showRequest}
                    onOpenRecord={onOpenRecord}
                    onOpenTable={onOpenTable}
                    onToggleSelect={onToggleSelect}
                    onSelectMany={onSelectMany}
                    renderAssignee={renderAssignee}
                  />
                ))}
              </section>
              {view.reviewList && (
                <ReviewList
                  cases={cases}
                  openRow={shown.row?.recordId ?? null}
                  onShow={showRequest}
                  onClose={() => change((base) => ({ ...base, reviewList: false }))}
                />
              )}
            </div>
          </div>
        )}
      </QueryContainer>
    </div>
  );
}
