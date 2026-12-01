import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleAlert, FileText, Settings2 } from 'lucide-react';
import AgentCharacter from '../agent/AgentCharacter';
import { StageTrack, SubmitProgress } from '../agent/AgentCasePanel';
import { criteriaWithRules, useAgent } from '../agent/agentStore';
import { hasBareAgentHeader, hasDraftingGroups, hasExtensionsDue, hasInlineDecisions, hasPlainWording, hasSettingsPage, usePrototypeVersion } from '../prototypeVersion';
import type { AuthRecord } from '../types';
import AgentChat from '../agent2/AgentChat';
import { DecisionCard } from '../agent2/AgentCasePage';
import {
  AGENTS_STEP,
  AGENT_LEVELS,
  LEVEL_STEP,
  caseSummary,
  formatWhen,
  levelName,
  portalById,
  stageChip,
} from '../agent/scripts';
import type { AgentCase, AgentStage } from '../agent/types';
import { AgentChip } from '../agent/ui';
import {
  ACTOR_LABEL,
  AGENTS,
  AGENT_IDS,
  actorOf,
  buildFeed,
  casesOf,
  countByStage,
  dayLabel,
  isLogEvent,
  nextStep,
  settingsFacts,
  stageInfo,
  filtersOf,
  statusLine,
  type AgentId,
  type DashboardView,
  type FeedItem,
} from './model';
import { ActorAvatar, FeedRow, MiniTrack, TurnDot } from './parts';
import PacketReview from './PacketReview';
import QueryContainer from './QueryContainer';
import { CARD, PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_LABEL, TEXT_BUTTON } from './styles';

type AgentView = Extract<DashboardView, { kind: 'agent' }>;
type OpenRecord = (recordId: string) => void;

const BUBBLE: Record<AgentId, string> = { drafting: 'bg-[#eef7ff]', response: 'bg-[#fff4ea]' };

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt>{label}</dt>
      <dd className="font-medium text-text-primary">{value}</dd>
    </div>
  );
}

/** One request's progress: where it stands, what moves it next, and every step taken so far. */
function RequestProgress({ agentCase, onOpenRecord }: { agentCase: AgentCase; onOpenRecord: OpenRecord }) {
  const { level, state, actions } = useAgent();
  const plain = hasPlainWording(usePrototypeVersion().version);
  const { snapshot } = agentCase;
  const criteria = criteriaWithRules(agentCase, state.setup.payerRules);
  const met = criteria.filter((row) => row.met).length;
  const chip = stageChip(agentCase);
  const yours = stageInfo(agentCase.stage).turn === 'you';
  // Newest first.
  const events = agentCase.events.filter(isLogEvent).reverse();
  const sessions = agentCase.recordings?.length ?? 0;

  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="min-w-0 truncate text-base font-medium leading-6 text-text-primary">{snapshot.patientName}</h2>
            <AgentChip label={chip.label} tone={chip.tone} />
          </div>
          <p className="truncate text-[13px] leading-5 text-text-secondary">
            {snapshot.service} · {snapshot.payerName}
            {snapshot.codes ? ` · ${snapshot.codes}` : ''}
          </p>
        </div>
        <button type="button" onClick={() => onOpenRecord(agentCase.recordId)} className={PRIMARY_BUTTON}>
          {yours ? 'Review' : 'Open request'}
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>

      {agentCase.stage !== 'monitoring' && agentCase.stage !== 'extension_due' && <StageTrack stage={agentCase.stage} />}

      <div className={`flex flex-col gap-2 rounded-lg p-3 ${yours ? 'bg-[#eef1fe]' : 'bg-surface-variant'}`}>
        <p className={SECTION_LABEL}>Where it stands</p>
        <p className="text-[13px] font-medium leading-5 text-text-primary">{caseSummary(agentCase, criteria, { plain })}</p>
        {agentCase.stage === 'submitting' && <SubmitProgress agentCase={agentCase} />}
        {agentCase.stage === 'denied' && agentCase.recommendation && (
          <p className="text-[13px] leading-5 text-text-primary">{agentCase.recommendation}</p>
        )}
        {agentCase.stage === 'blocked' && agentCase.issue && (
          <p className="text-[13px] leading-5 text-text-primary">
            <span className="text-text-secondary">The portal said: </span>
            {agentCase.issue.portalMessage}
          </p>
        )}
        <p className="text-[13px] leading-5 text-text-secondary">{nextStep(agentCase, state.setup, level, { plain })}</p>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 pt-1 text-xs leading-4 text-text-secondary">
          <Fact label="Portal" value={portalById(agentCase.portalId).name} />
          {agentCase.reference && <Fact label="Reference" value={agentCase.reference} />}
          <Fact label="Provider" value={snapshot.provider} />
          {sessions > 0 && <Fact label="Portal sessions" value={`${sessions} recorded`} />}
        </dl>
      </div>

      <div className="grid grid-cols-1 gap-6 @min-[620px]:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <p className={SECTION_LABEL}>Steps so far ({events.length})</p>
          <ol className="flex flex-col">
            {events.map((event, index) => {
              const actor = actorOf(event);
              return (
                <li key={event.id} className="relative flex items-start gap-2.5 pb-3 last:pb-0">
                  {index < events.length - 1 && (
                    <span className="absolute bottom-0 left-[10px] top-[22px] w-px bg-outline" aria-hidden="true" />
                  )}
                  <ActorAvatar actor={actor} size={20} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-5 text-text-primary">
                      {event.text}
                      {event.sourceId && (
                        <button
                          type="button"
                          onClick={() => actions.openSource(event.sourceId!)}
                          className="ml-1.5 font-medium text-primary hover:underline"
                        >
                          View source
                        </button>
                      )}
                    </p>
                    <p className="text-xs leading-4 text-text-secondary">
                      {ACTOR_LABEL[actor]} · {formatWhen(event.at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-2">
            <p className={SECTION_LABEL}>
              Payer criteria ({met} of {criteria.length} met)
            </p>
            <ul className="flex flex-col gap-1.5">
              {criteria.map((row) => (
                <li key={row.id} className="flex items-start gap-2">
                  {row.met ? (
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#256b2a] text-white">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ) : (
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#b3261e]" strokeWidth={2} />
                  )}
                  <span className="min-w-0 flex-1 text-[13px] leading-5 text-text-primary">
                    {row.label}
                    {row.source === 'clinic' && (
                      <span className="ml-1.5 rounded bg-[#eceef6] px-1 text-[11px] font-medium text-text-secondary">
                        Clinic rule
                      </span>
                    )}
                    <span className="block text-xs leading-4 text-text-secondary">
                      {row.met ? row.evidence : 'Not found in the chart'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-2">
            <p className={SECTION_LABEL}>Packet ({agentCase.packet.length})</p>
            <ul className="flex flex-col gap-1.5">
              {agentCase.packet.map((item) => (
                <li key={item} className="flex items-center gap-2 text-[13px] leading-5 text-text-primary">
                  <FileText className="h-4 w-4 shrink-0 text-text-secondary" strokeWidth={1.75} />
                  <span className="min-w-0 truncate">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One request worked in place: the request page's conversation with the agent, with the decision in front of you at its end. */
function RequestWorkspace({
  agentCase,
  record,
  onOpenRecord,
}: {
  agentCase: AgentCase;
  record: AuthRecord;
  onOpenRecord: OpenRecord;
}) {
  const chip = stageChip(agentCase);
  const { snapshot } = agentCase;
  const openRequest = () => onOpenRecord(agentCase.recordId);
  const [reviewing, setReviewing] = useState(false);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col gap-4 border-b border-outline p-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 truncate text-base font-medium leading-6 text-text-primary">{snapshot.patientName}</h2>
              <AgentChip label={chip.label} tone={chip.tone} />
            </div>
            <p className="truncate text-[13px] leading-5 text-text-secondary">
              {snapshot.service} · {snapshot.payerName}
              {snapshot.codes ? ` · ${snapshot.codes}` : ''}
            </p>
          </div>
          <button type="button" onClick={openRequest} className={SECONDARY_BUTTON}>
            Open full request
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
        {agentCase.stage !== 'monitoring' && agentCase.stage !== 'extension_due' && <StageTrack stage={agentCase.stage} />}
      </div>
      <AgentChat
        agentCase={agentCase}
        startAtDecision
        decision={
          <DecisionCard
            bare
            agentCase={agentCase}
            record={record}
            onWatchLive={openRequest}
            onReplay={openRequest}
            onOpenFiles={openRequest}
            onEvidence={openRequest}
            onReview={() => setReviewing(true)}
          />
        }
      />
      {reviewing && <PacketReview agentCase={agentCase} record={record} onClose={() => setReviewing(false)} />}
    </div>
  );
}

const LOG_PAGE = 30;

/** Everything one agent logged, by day. */
function AgentLog({ items, onOpenRecord }: { items: FeedItem[]; onOpenRecord: OpenRecord }) {
  const [limit, setLimit] = useState(LOG_PAGE);
  const days: Array<{ label: string; items: FeedItem[] }> = [];
  for (const item of items.slice(0, limit)) {
    const label = dayLabel(item.at);
    const day = days.at(-1);
    if (day && day.label === label) day.items.push(item);
    else days.push({ label, items: [item] });
  }

  if (items.length === 0) {
    return <p className={`px-4 py-8 text-center text-[13px] text-text-secondary ${CARD}`}>Nothing logged yet.</p>;
  }

  return (
    <section aria-label="Activity" className={`flex flex-col gap-3 px-5 py-4 ${CARD}`}>
      {days.map((day) => (
        <div key={day.label} className="flex flex-col">
          <p className={SECTION_LABEL}>{day.label}</p>
          <ol className="flex flex-col">
            {day.items.map((item) => (
              <FeedRow key={item.id} item={item} onOpenRecord={onOpenRecord} />
            ))}
          </ol>
        </div>
      ))}
      {items.length > limit && (
        <button type="button" onClick={() => setLimit((current) => current + LOG_PAGE)} className={`self-start ${TEXT_BUTTON}`}>
          Show more
        </button>
      )}
    </section>
  );
}

/** One agent's page: how it is set up, every request it holds, and each request's progress step by step. */
export default function AgentDetail({
  cases,
  records,
  view,
  onViewChange,
  onOpenRecord,
}: {
  cases: AgentCase[];
  /** The tracker's authorizations, which a request worked in place reads beside its case. */
  records: AuthRecord[];
  view: AgentView;
  onViewChange: (view: DashboardView) => void;
  onOpenRecord: OpenRecord;
}) {
  const { level, levels, state, actions } = useAgent();
  const { version } = usePrototypeVersion();
  const bareHeader = hasBareAgentHeader(version);
  const inline = hasInlineDecisions(version);
  const { agent } = view;
  const profile = AGENTS[agent];
  const held = useMemo(() => casesOf(cases, agent), [cases, agent]);
  const counts = useMemo(() => countByStage(held), [held]);
  const log = useMemo(() => buildFeed(cases, agent), [cases, agent]);
  const listed = view.stages ? held.filter((agentCase) => view.stages!.includes(agentCase.stage)) : held;
  // A request worked in place moves through the list as you act on it, so the one on screen stays on screen.
  const [pinned, setPinned] = useState<string | null>(null);
  const selected = listed.find((agentCase) => agentCase.recordId === (view.selected ?? (inline ? pinned : null))) ?? listed[0];
  if (inline && selected && !view.selected && selected.recordId !== pinned) setPinned(selected.recordId);
  const selectedRecord = selected && records.find((record) => record.id === selected.recordId);
  const facts = settingsFacts(agent, state.setup, level, { perPayer: hasSettingsPage(version) });
  const levelLine = AGENT_LEVELS.find((entry) => entry.level === level)?.agent[agent === 'drafting' ? 0 : 1];
  const character = levels && state.setup.showCharacter;
  const update = (patch: Partial<AgentView>) => onViewChange({ ...view, ...patch });

  const isOn = (stages: AgentStage[]) =>
    !!view.stages && view.stages.length === stages.length && stages.every((stage) => view.stages!.includes(stage));
  const toggleFilter = (stages: AgentStage[]) => update({ stages: isOn(stages) ? null : stages, selected: null });

  return (
    <div className="mx-auto flex w-full max-w-[1800px] flex-col gap-4 px-5 pb-6 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onViewChange({ kind: 'home' })}
          className="inline-flex h-7 items-center gap-1.5 rounded-full pl-1.5 pr-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-variant hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Agents
        </button>
        <span className="flex-1" />
        <div role="tablist" aria-label="Agent" className="flex items-center gap-1">
          {AGENT_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === agent}
              onClick={() => onViewChange({ kind: 'agent', agent: id, stages: null, selected: null, tab: 'requests' })}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full pl-1 pr-3 text-[13px] font-medium transition-colors ${
                id === agent ? 'bg-[#e7eafd] text-primary' : 'text-text-secondary hover:bg-surface-variant'
              }`}
            >
              <ActorAvatar actor={id} size={20} />
              {AGENTS[id].name}
            </button>
          ))}
        </div>
      </div>

      {!inline && (
        <section aria-label={profile.name} className={`flex items-center gap-5 px-5 py-4 ${CARD}`}>
          {character ? (
            <AgentCharacter variant={profile.variant} className="h-[132px] w-[102px] shrink-0" />
          ) : (
            <ActorAvatar actor={agent} size={64} />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-medium leading-7 text-text-primary">{profile.name}</h1>
              <span className="rounded-md bg-[#eceef6] px-1.5 text-xs font-medium leading-5 text-text-secondary">
                Agent {profile.number}
              </span>
            </div>
            <p className="text-[13px] leading-5 text-text-secondary">{profile.role}</p>
            <p className={`self-start rounded-lg px-3 py-2 text-[13px] leading-5 text-text-primary ${BUBBLE[agent]}`}>
              {statusLine(agent, cases, state.setup, { perPayer: hasSettingsPage(version) })}
            </p>
            {!bareHeader && (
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
                  <li key={fact} className="rounded-md border border-outline bg-white px-2 py-0.5 text-xs leading-5 text-text-secondary">
                    {fact}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {levels && (
            <button
              type="button"
              onClick={() => (level === 2 ? actions.openSetup(AGENTS_STEP, agent) : actions.openSetup(LEVEL_STEP))}
              className={`self-start ${SECONDARY_BUTTON}`}
            >
              <Settings2 className="h-3.5 w-3.5" strokeWidth={2} />
              {level === 2 ? 'Edit settings' : 'Change level'}
            </button>
          )}
        </section>
      )}

      <div role="tablist" aria-label="Show" className="flex items-center gap-5 border-b border-outline">
        {(
          [
            { id: 'requests', label: 'Requests', count: held.length },
            { id: 'activity', label: 'Activity', count: log.length },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={view.tab === tab.id}
            onClick={() => update({ tab: tab.id })}
            className={`-mb-px flex h-9 items-center gap-1.5 border-b-2 text-sm font-medium transition-colors ${
              view.tab === tab.id
                ? 'border-primary text-primary'
                : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {tab.label}
            <span className="font-normal tabular-nums">{tab.count}</span>
          </button>
        ))}
      </div>

      {view.tab === 'activity' ? (
        <AgentLog items={log} onOpenRecord={onOpenRecord} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={!view.stages}
              onClick={() => update({ stages: null, selected: null })}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${
                !view.stages
                  ? 'border-primary bg-[#e7eafd] text-primary'
                  : 'border-outline bg-white text-text-primary hover:border-primary/40'
              }`}
            >
              All
              <span className="font-normal tabular-nums">{held.length}</span>
            </button>
            {filtersOf(agent, hasExtensionsDue(version), hasDraftingGroups(version)).map((info) => {
              const active = isOn(info.stages);
              const count = info.stages.reduce((sum, stage) => sum + counts[stage], 0);
              return (
                <button
                  key={info.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFilter(info.stages)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${
                    active
                      ? 'border-primary bg-[#e7eafd] text-primary'
                      : count > 0
                        ? 'border-outline bg-white text-text-primary hover:border-primary/40'
                        : 'border-outline bg-white text-text-secondary hover:border-primary/40'
                  }`}
                >
                  <TurnDot turn={info.turn} agent={agent} active={count > 0} />
                  {info.short}
                  <span className="font-normal tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          {selected ? (
            <div className={`flex ${inline ? 'h-[calc(100vh-295px)] min-h-[520px] items-stretch overflow-hidden' : 'items-start'} ${CARD}`}>
              <ul
                aria-label="Requests"
                className={`flex w-[340px] shrink-0 flex-col divide-y divide-outline self-stretch border-r border-outline @max-[1000px]:w-[270px] ${inline ? 'overflow-y-auto overscroll-contain' : ''}`}
              >
                {listed.map((agentCase) => {
                  const chip = stageChip(agentCase);
                  const current = agentCase.recordId === selected.recordId;
                  return (
                    <li key={agentCase.recordId} className="first:overflow-hidden first:rounded-tl-[10px]">
                      <button
                        type="button"
                        aria-current={current}
                        onClick={() => update({ selected: agentCase.recordId })}
                        className={`flex w-full flex-col gap-1 border-l-2 px-3.5 py-2.5 text-left transition-colors ${
                          current ? 'border-primary bg-[#f3f5ff]' : 'border-transparent hover:bg-[#f8f9ff]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-text-primary">
                            {agentCase.snapshot.patientName}
                          </span>
                          <AgentChip label={chip.label} tone={chip.tone} />
                        </span>
                        <span className="truncate text-xs leading-4 text-text-secondary">
                          {agentCase.snapshot.service} · {agentCase.snapshot.payerName}
                        </span>
                        <span className="flex items-center gap-2 pt-0.5">
                          <MiniTrack stage={agentCase.stage} />
                          <span className="flex-1" />
                          <span className="text-xs leading-4 text-text-secondary">{formatWhen(agentCase.updatedAt)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <QueryContainer
                className={inline ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'sticky top-0 min-w-0 flex-1'}
                containerClassName={inline ? 'min-h-0 flex-1' : ''}
              >
                {inline && selectedRecord ? (
                  <RequestWorkspace key={selected.recordId} agentCase={selected} record={selectedRecord} onOpenRecord={onOpenRecord} />
                ) : (
                  <RequestProgress key={selected.recordId} agentCase={selected} onOpenRecord={onOpenRecord} />
                )}
              </QueryContainer>
            </div>
          ) : (
            <p className={`px-4 py-10 text-center text-[13px] text-text-secondary ${CARD}`}>
              {view.stages ? 'No requests in this stage right now.' : `The ${profile.name.toLowerCase()} holds no requests right now.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
