import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronRight, LayoutDashboard, PanelTop, Plus, Rows3, Table2, type LucideIcon } from 'lucide-react';
import type { AuthRecord } from '../types';
import { OPEN_CREATE_AUTH_EVENT } from '../components/CreateAuthDrawer';
import { hasAgentEmblems, hasDraftingGroups, hasExtensionsDue, hasFullDay, usePrototypeVersion } from '../prototypeVersion';
import AgentCharacter, { WaitingWaterCharacter, WritingFlameCharacter } from '../agent/AgentCharacter';
import { criteriaWithRules, useAgent } from '../agent/agentStore';
import {
  LEVEL_STEP,
  NEEDS_YOU_SUB,
  SUBMIT_STEPS,
  caseSummary,
  formatWhen,
  levelName,
  stageChip,
  submitStepLabels,
} from '../agent/scripts';
import type { AgentCase, AgentStage } from '../agent/types';
import { AgentChip, Spinner } from '../agent/ui';
import AgentDetail from './AgentDetail';
import {
  AGENTS,
  PHASES,
  buildFeed,
  countByStage,
  liveWork,
  needsYou,
  phaseNote,
  stageInfo,
  filtersOf,
  stagesOf,
  statusLine,
  todayLine,
  waitingOnOthers,
  withExtensionDue,
  type Actor,
  type AgentId,
  type DashboardView,
  type StageCounts,
} from './model';
import { ActorAvatar, FeedRow, TurnDot } from './parts';
import QueryContainer from './QueryContainer';
import { CARD, PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_BUTTON } from './styles';

type OpenAgent = (agent: AgentId, stages: AgentStage[] | null) => void;
type OpenRecord = (recordId: string) => void;

const AGENTS_HOME = { label: 'Agents', Icon: LayoutDashboard };

/** Switches the main page between its home view and the authorization table. */
export function AgentViewSwitch({
  view,
  onChange,
  home = AGENTS_HOME,
  second,
}: {
  view: 'agents' | 'second' | 'table';
  onChange: (view: 'agents' | 'table') => void;
  /** The home view's tab. The agents dashboard unless an edition opens on something else. */
  home?: { label: string; Icon: LucideIcon };
  /** A second home view, for an edition whose home has two, so the table offers the same views the home does. */
  second?: { label: string; Icon: LucideIcon; onSelect: () => void };
}) {
  const views: Array<{ id: 'agents' | 'second' | 'table'; label: string; Icon: LucideIcon }> = [
    { id: 'agents', ...home },
    ...(second ? [{ id: 'second' as const, label: second.label, Icon: second.Icon }] : []),
    { id: 'table', label: 'All authorizations', Icon: Table2 },
  ];
  return (
    <div role="tablist" aria-label="Prior authorization view" className="inline-flex h-8 shrink-0 items-center rounded-full bg-[#eceef6] p-0.5">
      {views.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={view === id}
          onClick={() => (id === 'second' ? second?.onSelect() : onChange(id))}
          className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors ${
            view === id ? 'bg-white text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          {label}
        </button>
      ))}
    </div>
  );
}

export type AgentListLayout = 'list' | 'page';

const LIST_LAYOUTS: Array<{ id: AgentListLayout; label: string; Icon: LucideIcon }> = [
  { id: 'list', label: 'List', Icon: Rows3 },
  { id: 'page', label: 'Agent page', Icon: PanelTop },
];

/** How the agent list tab shows an agent: its expandable card, or the dashboard's page for it. */
export function AgentListLayoutSwitch({
  layout,
  onChange,
}: {
  layout: AgentListLayout;
  onChange: (layout: AgentListLayout) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Agent list layout" className="inline-flex h-8 shrink-0 items-center rounded-full border border-outline p-0.5">
      {LIST_LAYOUTS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={layout === id}
          onClick={() => onChange(id)}
          className={`inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
            layout === id ? 'bg-[#e7eafd] text-primary' : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          {label}
        </button>
      ))}
    </div>
  );
}

const OWNER_LABEL: Record<AgentId | 'you', string> = {
  drafting: AGENTS.drafting.name,
  response: AGENTS.response.name,
  you: 'You',
};

/** Every open request by the step it is on, with who moves it through that step. */
function Pipeline({ counts, onOpenAgent }: { counts: StageCounts; onOpenAgent: OpenAgent }) {
  const grouped = hasDraftingGroups(usePrototypeVersion().version);
  return (
    <section aria-label="Requests by step" className={`flex items-stretch overflow-x-auto ${CARD}`}>
      {PHASES.map((phase, index) => {
        const total = phase.stages.reduce((sum, stage) => sum + counts[stage], 0);
        return (
          <Fragment key={phase.id}>
            {index > 0 && <ChevronRight className="h-4 w-4 shrink-0 self-center text-black/25" strokeWidth={2} />}
            <button
              type="button"
              onClick={() => onOpenAgent(phase.agent, phase.stages)}
              className="flex min-w-[124px] flex-1 flex-col gap-0.5 px-4 py-3 text-left transition-colors first:rounded-l-[10px] hover:bg-[#f6f7ff]"
            >
              <span className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
                <ActorAvatar actor={phase.owner} size={16} />
                <span className="truncate">{OWNER_LABEL[phase.owner]}</span>
              </span>
              <span className="flex items-baseline gap-2">
                <span className="text-[28px] leading-9 tabular-nums text-text-primary">{total}</span>
                <span className="text-sm font-medium text-text-primary">{phase.title}</span>
              </span>
              <span className="line-clamp-2 text-xs leading-4 text-text-secondary">{phaseNote(phase, counts, grouped)}</span>
            </button>
          </Fragment>
        );
      })}
      <span className="my-3 w-px shrink-0 bg-outline" />
      <button
        type="button"
        onClick={() => onOpenAgent('response', ['monitoring'])}
        className="flex min-w-[124px] flex-1 flex-col gap-0.5 rounded-r-[10px] px-4 py-3 text-left transition-colors hover:bg-[#f6f7ff]"
      >
        <span className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
          <ActorAvatar actor="response" size={16} />
          <span className="truncate">After approval</span>
        </span>
        <span className="flex items-baseline gap-2">
          <span className="text-[28px] leading-9 tabular-nums text-text-secondary">{counts.monitoring}</span>
          <span className="text-sm font-medium text-text-secondary">Active approvals</span>
        </span>
        <span className="line-clamp-2 text-xs leading-4 text-text-secondary">Agent tracks visits used and end dates</span>
      </button>
    </section>
  );
}

/** A request an agent is moving right now, with the portal step it is on. */
function LiveWork({ agentCase, onOpenRecord }: { agentCase: AgentCase; onOpenRecord: OpenRecord }) {
  const submitting = agentCase.stage === 'submitting';
  const step = Math.min(agentCase.submitStep, SUBMIT_STEPS - 1);
  const detail = submitting
    ? `Step ${step + 1} of ${SUBMIT_STEPS} · ${submitStepLabels(agentCase)[step]}`
    : caseSummary(agentCase);
  return (
    <button
      type="button"
      onClick={() => onOpenRecord(agentCase.recordId)}
      className="mx-4 mt-2 flex items-start gap-2.5 rounded-lg border border-primary/25 bg-white px-3 py-2 text-left transition-colors hover:border-primary/60"
    >
      <Spinner className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[13px] font-medium leading-5 text-text-primary">{agentCase.snapshot.patientName}</span>
        <span className="truncate text-xs leading-4 text-text-secondary">{detail}</span>
        {submitting && (
          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-black/10">
            <span
              className="block h-full rounded-full bg-primary transition-[width] duration-500"
              style={{ width: `${((step + 1) / SUBMIT_STEPS) * 100}%` }}
            />
          </span>
        )}
      </span>
    </button>
  );
}

const BUBBLE: Record<AgentId, string> = { drafting: 'bg-[#eef7ff]', response: 'bg-[#fff4ea]' };

/** Keeps the agent's name out from under the part of its character that hangs over the card. */
const PERCH_ROOM: Record<AgentId, string> = {
  drafting: '@min-[1000px]:pr-[124px]',
  response: '@min-[1000px]:pr-[68px]',
};

/** One agent: what it says it is doing, what it is moving right now, and its requests by stage. */
function AgentCard({
  agent,
  cases,
  counts,
  character,
  onOpenAgent,
  onOpenRecord,
  onSeeAll,
}: {
  agent: AgentId;
  cases: AgentCase[];
  counts: StageCounts;
  character: boolean;
  onOpenAgent: OpenAgent;
  onOpenRecord: OpenRecord;
  /** Where "See all work" goes instead of the agent's page, for an edition with another view of the agents. */
  onSeeAll?: (agent: AgentId) => void;
}) {
  const { state } = useAgent();
  const profile = AGENTS[agent];
  const { version } = usePrototypeVersion();
  const stages = stagesOf(agent, hasExtensionsDue(version));
  const filters = filtersOf(agent, hasExtensionsDue(version), hasDraftingGroups(version));
  // Approved and watched authorizations stay on the agent's page but are no longer work in progress.
  const open = stages.reduce(
    (sum, info) => (info.turn === 'done' || info.turn === 'watch' ? sum : sum + counts[info.stage]),
    0,
  );
  const Perched = agent === 'drafting' ? WaitingWaterCharacter : WritingFlameCharacter;

  return (
    <section aria-label={profile.name} className={`relative flex min-w-0 flex-col ${CARD}`}>
      {/* The character rests on the card's top edge at the right, where its legs hang clear of the name. */}
      {character && (
        <Perched className="pointer-events-none absolute -right-px -top-[69px] hidden h-[110px] w-[217px] @min-[1000px]:block" />
      )}
      <button
        type="button"
        onClick={() => onOpenAgent(agent, null)}
        className={`group flex items-center gap-3 rounded-t-[10px] px-4 pt-4 text-left ${character ? PERCH_ROOM[agent] : ''}`}
      >
        <ActorAvatar actor={agent} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium leading-5 text-text-primary group-hover:text-primary">
            {profile.name}
          </span>
          <span className="block truncate text-xs leading-4 text-text-secondary">
            Agent {profile.number} · {open === 1 ? '1 open request' : `${open} open requests`}
          </span>
        </span>
      </button>

      <p className={`mx-4 mt-3 rounded-lg px-3 py-2 text-[13px] leading-5 text-text-primary ${BUBBLE[agent]}`}>
        {statusLine(agent, cases, state.setup)}
      </p>

      {liveWork(cases, agent)
        .slice(0, 2)
        .map((agentCase) => (
          <LiveWork key={agentCase.recordId} agentCase={agentCase} onOpenRecord={onOpenRecord} />
        ))}

      <ul className="flex flex-col px-2 py-2">
        {filters.map((info) => {
          const count = info.stages.reduce((sum, stage) => sum + counts[stage], 0);
          return (
            <li key={info.id}>
              <button
                type="button"
                disabled={count === 0}
                onClick={() => onOpenAgent(agent, info.stages)}
                className="group flex h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left transition-colors enabled:hover:bg-[#f6f7ff]"
              >
                <TurnDot turn={info.turn} agent={agent} active={count > 0} />
                <span className={`min-w-0 flex-1 truncate text-[13px] ${count > 0 ? 'text-text-primary' : 'text-text-secondary'}`}>
                  {info.label}
                </span>
                <span
                  className={`w-6 text-right text-sm tabular-nums ${
                    count > 0 ? 'font-medium text-text-primary' : 'text-text-secondary'
                  }`}
                >
                  {count}
                </span>
                <ChevronRight
                  className={`h-3.5 w-3.5 shrink-0 ${count > 0 ? 'text-text-secondary group-hover:text-primary' : 'text-transparent'}`}
                  strokeWidth={2}
                />
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center gap-2 border-t border-outline px-4 py-2.5">
        <span className="min-w-0 flex-1 truncate text-xs text-text-secondary">Today: {todayLine(cases, agent)}</span>
        <button
          type="button"
          onClick={() => (onSeeAll ? onSeeAll(agent) : onOpenAgent(agent, null))}
          className={`inline-flex shrink-0 items-center gap-1 ${TEXT_BUTTON}`}
        >
          See all work
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>
    </section>
  );
}

/** The one pile that waits on the authorizer, with the agent that is asking on each row. */
/** Agent 6's full day lists this many decisions before the list scrolls. */
const ROWS_SHOWN = 8;

function NeedsYouPanel({ cases, onOpenRecord }: { cases: AgentCase[]; onOpenRecord: OpenRecord }) {
  const { level, state } = useAgent();
  const waiting = needsYou(cases);
  const capped = hasFullDay(usePrototypeVersion().version);
  const listRef = useRef<HTMLUListElement>(null);

  // Rows run two or three lines, so the list is cut where the eighth row ends rather than at a fixed height.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const fit = () => {
      const last = list.children[ROWS_SHOWN - 1];
      list.style.maxHeight =
        capped && last && list.children.length > ROWS_SHOWN
          ? `${last.getBoundingClientRect().bottom - list.getBoundingClientRect().top + list.scrollTop}px`
          : '';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    return () => observer.disconnect();
  }, [capped, waiting.length]);

  return (
    <section
      aria-label="Needs your decision"
      className="flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-primary/35 bg-white shadow-[0px_4px_10px_0px_rgba(0,0,0,0.06)]"
    >
      <div data-tour="agent-card-needs-you" className="flex items-center gap-3 bg-[#eef1fe] px-4 py-3">
        <ActorAvatar actor="you" size={36} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-medium leading-5 text-text-primary">Needs your decision</h2>
          <p className="truncate text-xs leading-4 text-text-secondary">{NEEDS_YOU_SUB[level]}</p>
        </div>
        <span className="text-[28px] leading-9 tabular-nums text-text-primary">{waiting.length}</span>
      </div>

      {waiting.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] leading-5 text-text-secondary">
          Nothing needs you. Drafts and payer decisions land here when an agent needs your call.
        </p>
      ) : (
        <ul ref={listRef} className={`flex flex-col divide-y divide-outline ${capped ? 'overflow-y-auto overscroll-contain' : ''}`}>
          {waiting.map((agentCase) => {
            const chip = stageChip(agentCase);
            const { snapshot } = agentCase;
            return (
              <li key={agentCase.recordId}>
                <button
                  type="button"
                  data-tour={`agent-row-${agentCase.recordId}`}
                  onClick={() => onOpenRecord(agentCase.recordId)}
                  className="group flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#f6f7ff]"
                >
                  <ActorAvatar actor={stageInfo(agentCase.stage).agent} size={24} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 truncate text-sm font-medium text-text-primary">{snapshot.patientName}</span>
                      <AgentChip label={chip.label} tone={chip.tone} />
                    </span>
                    <span className="truncate text-xs leading-4 text-text-secondary">
                      {snapshot.service} · {snapshot.payerName}
                    </span>
                    <span className="line-clamp-2 text-[13px] leading-5 text-text-primary">
                      {caseSummary(agentCase, criteriaWithRules(agentCase, state.setup.payerRules))}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 pt-0.5 text-xs text-text-secondary">
                    {formatWhen(agentCase.updatedAt)}
                    <ChevronRight className="h-4 w-4 group-hover:text-primary" strokeWidth={2} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Requests that are out with a provider, so the authorizer can see who to nudge. */
function WaitingPanel({ cases, onOpenRecord }: { cases: AgentCase[]; onOpenRecord: OpenRecord }) {
  const waiting = waitingOnOthers(cases);
  if (waiting.length === 0) return null;

  return (
    <section aria-label="Waiting on others" className={`flex min-w-0 flex-col ${CARD}`}>
      <div className="flex items-baseline gap-2 px-4 pt-3.5">
        <h2 className="text-sm font-medium text-text-primary">Waiting on others</h2>
        <span className="text-sm tabular-nums text-text-secondary">{waiting.length}</span>
      </div>
      <ul className="flex flex-col px-2 pb-2 pt-1">
        {waiting.map((agentCase) => (
          <li key={agentCase.recordId}>
            <button
              type="button"
              onClick={() => onOpenRecord(agentCase.recordId)}
              className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[#f6f7ff]"
            >
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#d99a00]" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-medium leading-5 text-text-primary">
                  {agentCase.snapshot.patientName}
                </span>
                <span className="truncate text-xs leading-4 text-text-secondary">
                  {agentCase.task?.assignedTo ?? agentCase.snapshot.provider} · {caseSummary(agentCase)}
                </span>
              </span>
              <span className="shrink-0 pt-0.5 text-xs text-text-secondary">{formatWhen(agentCase.updatedAt)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FEED_FILTERS: Array<{ id: Actor | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'drafting', label: 'Drafting' },
  { id: 'response', label: 'Payer response' },
  { id: 'you', label: 'You' },
];

const FEED_PAGE = 10;

/** Everything the agents and the authorizer did, newest first, across every request. */
function ActivityPanel({
  cases,
  onOpenRecord,
  className,
}: {
  cases: AgentCase[];
  onOpenRecord: OpenRecord;
  className: string;
}) {
  const [filter, setFilter] = useState<Actor | 'all'>('all');
  const [limit, setLimit] = useState(FEED_PAGE);
  const items = useMemo(() => buildFeed(cases, filter === 'all' ? undefined : filter), [cases, filter]);

  return (
    <section aria-label="Activity" className={`flex min-w-0 flex-col ${CARD} ${className}`}>
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3.5">
        <h2 className="text-sm font-medium text-text-primary">Activity</h2>
        <span className="flex-1" />
        {/* Kept whole: when the labels do not fit beside the title, the row drops below it. */}
        <div role="tablist" aria-label="Show activity by" className="flex max-w-full shrink-0 flex-wrap items-center gap-1">
          {FEED_FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={filter === option.id}
              onClick={() => {
                setFilter(option.id);
                setLimit(FEED_PAGE);
              }}
              className={`h-6 whitespace-nowrap rounded-full px-2.5 text-xs font-medium transition-colors ${
                filter === option.id ? 'bg-[#e7eafd] text-primary' : 'text-text-secondary hover:bg-surface-variant'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-text-secondary">Nothing logged yet.</p>
      ) : (
        <ol className="px-4 pb-2 pt-1 @min-[720px]:columns-2 @min-[720px]:gap-8 @min-[1600px]:columns-1">
          {items.slice(0, limit).map((item) => (
            <FeedRow key={item.id} item={item} onOpenRecord={onOpenRecord} />
          ))}
        </ol>
      )}
      {items.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((current) => current + FEED_PAGE)}
          className={`mb-3 ml-4 self-start ${TEXT_BUTTON}`}
        >
          Show more
        </button>
      )}
    </section>
  );
}

function Home({
  cases,
  onOpenAgent,
  onOpenRecord,
  onSeeAll,
}: {
  cases: AgentCase[];
  onOpenAgent: OpenAgent;
  onOpenRecord: OpenRecord;
  onSeeAll?: (agent: AgentId) => void;
}) {
  const { levels, state } = useAgent();
  const counts = useMemo(() => countByStage(cases), [cases]);
  // Agent 6 draws its agents as marks, so its cards carry no characters.
  const emblems = hasAgentEmblems(usePrototypeVersion().version);
  const character = levels && state.setup.showCharacter && !emblems;
  const open = cases.length - counts.approved - counts.monitoring;
  const portalCount = state.setup.portals.length;

  return (
    <div className="mx-auto flex w-full max-w-[1800px] flex-col gap-4 px-5 pb-6 pt-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-medium leading-7 text-text-primary">Authorization agents</h1>
        <p className="flex flex-wrap items-center gap-x-2 text-[13px] leading-5 text-text-secondary">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#256b2a]">
            <span className="h-2 w-2 rounded-full bg-[#2e9e44]" />
            On
          </span>
          <span>
            Working {open === 1 ? '1 open request' : `${open} open requests`}. Watching {portalCount}{' '}
            {portalCount === 1 ? 'portal' : 'portals'}, email, fax, and voicemail.
          </span>
        </p>
      </div>

      <Pipeline counts={counts} onOpenAgent={onOpenAgent} />

      <div
        className={`grid grid-cols-1 items-start gap-4 @min-[720px]:grid-cols-2 @min-[1000px]:grid-cols-3 @min-[1600px]:grid-cols-[1fr_1fr_1fr_minmax(360px,0.85fr)] ${
          character ? '@min-[1000px]:mt-16' : ''
        }`}
      >
        <AgentCard
          agent="drafting"
          cases={cases}
          counts={counts}
          character={character}
          onOpenAgent={onOpenAgent}
          onOpenRecord={onOpenRecord}
          onSeeAll={onSeeAll}
        />
        {/* Below three columns the decisions lead, with the two agents stacked beside them. Agent 6 leads with them at every width. */}
        <div
          className={`order-first flex min-w-0 flex-col gap-4 @min-[720px]:row-span-2 @min-[1000px]:row-span-1 ${
            emblems ? '' : '@min-[1000px]:order-none'
          }`}
        >
          <NeedsYouPanel cases={cases} onOpenRecord={onOpenRecord} />
          <WaitingPanel cases={cases} onOpenRecord={onOpenRecord} />
        </div>
        <AgentCard
          agent="response"
          cases={cases}
          counts={counts}
          character={character}
          onOpenAgent={onOpenAgent}
          onOpenRecord={onOpenRecord}
          onSeeAll={onSeeAll}
        />
        <ActivityPanel
          cases={cases}
          onOpenRecord={onOpenRecord}
          className="@min-[720px]:col-span-2 @min-[1000px]:col-span-3 @min-[1600px]:col-span-1"
        />
      </div>
    </div>
  );
}

/** Shown until setup is finished, since the agents hold no requests before then. */
export function Welcome() {
  const { actions } = useAgent();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[640px] flex-col items-center justify-center gap-4 px-6 py-10 text-center">
      <div className="flex items-end gap-8">
        <AgentCharacter variant="water" className="h-[156px] w-[120px]" />
        <AgentCharacter variant="flame" className="h-[156px] w-[120px]" />
      </div>
      <h1 className="text-xl font-medium leading-7 text-text-primary">Meet your authorization agents</h1>
      <p className="text-sm leading-5 text-text-secondary">
        One drafts each request from the chart for you to approve. The other watches for the payer's answer and
        records it on the tracker. Connect your clinic inbox and payer portals to turn them on. It takes about a
        minute.
      </p>
      <div className="flex items-center gap-4 pt-1">
        <button type="button" onClick={() => actions.openSetup(0)} className={PRIMARY_BUTTON}>
          Set up
        </button>
        <button type="button" onClick={actions.startTutorial} className={TEXT_BUTTON}>
          Show me how it works
        </button>
      </div>
    </div>
  );
}

/** The Agent 3 main page: the two agents, what waits on the authorizer, and a way into each agent's work. */
export default function AgentDashboard({
  records,
  view,
  onViewChange,
  onOpenRecord,
  second,
  onSeeAll,
  listLayoutSwitch,
}: {
  /** Authorizations on the tracker. The agents' requests for these are what the dashboard counts. */
  records: AuthRecord[];
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  onOpenRecord: OpenRecord;
  /** Another home view offered beside the dashboard, for an edition that has one. */
  second?: { label: string; Icon: LucideIcon; onSelect: () => void };
  onSeeAll?: (agent: AgentId) => void;
  /** Set where the agent's page is shown as the second view's layout, which puts that tab on and its switch beside it. */
  listLayoutSwitch?: ReactNode;
}) {
  const { on, level, levels, state, actions } = useAgent();
  const extensionsDue = hasExtensionsDue(usePrototypeVersion().version);
  const cases = useMemo(
    () =>
      records.flatMap((record) => {
        const agentCase = state.cases[record.id];
        if (!agentCase) return [];
        return [extensionsDue ? withExtensionDue(agentCase, record) : agentCase];
      }),
    [records, state.cases, extensionsDue],
  );
  const openAgent: OpenAgent = (agent, stages) =>
    onViewChange({ kind: 'agent', agent, stages, selected: null, tab: 'requests' });

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-[#fafbfe]">
      <header className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-outline bg-white px-4 py-2.5">
        {/* From an agent's page, "Agents" goes back to the dashboard. */}
        <AgentViewSwitch
          view={listLayoutSwitch ? 'second' : 'agents'}
          second={second}
          onChange={(next) => onViewChange({ kind: next === 'table' ? 'table' : 'home' })}
        />
        {listLayoutSwitch}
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
            <button type="button" onClick={() => actions.openSetup(0)} className={SECONDARY_BUTTON}>
              Agent settings
            </button>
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
        ) : view.kind === 'agent' ? (
          <AgentDetail
            key={view.agent}
            cases={cases}
            records={records}
            view={view}
            onViewChange={onViewChange}
            onOpenRecord={onOpenRecord}
          />
        ) : (
          <Home cases={cases} onOpenAgent={openAgent} onOpenRecord={onOpenRecord} onSeeAll={onSeeAll} />
        )}
      </QueryContainer>
    </div>
  );
}
