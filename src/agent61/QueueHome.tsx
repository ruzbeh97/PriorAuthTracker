import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, Clock, History, Plus, X } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, NEEDS_YOU_SUB, formatWhen, levelName } from '../agent/scripts';
import { AgentChip } from '../agent/ui';
import { AUTH_AGENT_NAME, useVoice } from '../agent/voice';
import { AgentViewSwitch } from '../agent3/AgentDashboard';
import { dueLabel, type Alert, type AlertAction } from '../agent3/alerts';
import { buildFeed, dayLabel, patientList } from '../agent3/model';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_BUTTON } from '../agent3/styles';
import { plural } from '../agent5/model';
import { chipOf } from '../agent7/model';
import { Mark } from '../agent7/parts';
import { OPEN_CREATE_AUTH_EVENT } from '../components/CreateAuthDrawer';
import type { AuthRecord } from '../types';
import { INITIAL_QUEUE_VIEW, STEPS, entriesFor, headlineOf, nextAfter, stepForStages, stepInfo, useQueue, type Entry, type Queue, type QueueView, type StepId } from './model';
import Overview from './Overview';
import { Who, WhoName } from './parts';
import RequestPane from './RequestPane';
import { DASHBOARD_TAB, QUEUE_TAB } from './view';

// Agent 6.1's home: a short dashboard, and the queue behind it. Agent 6 asked for attention in three places
// at once: the step counts, "Needs your decision", and Activity. Here the dashboard says what needs the
// authorizer and how far the agent has got, and the queue is the one place the work is done, already in the
// order to work it. The step counts sit above the queue as its filters, and a request opens beside it, so
// nothing sends the reader to a second list of the same requests.

const URGENCY_TEXT = { late: 'text-[#b3261e]', day: 'text-[#b3261e]', soon: 'text-[#8a5a00]', later: 'text-text-secondary' } as const;

const PILL = 'inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 text-[13px] transition-colors';
const PILL_ON = 'border-primary bg-[#eef1fe] font-medium text-primary';
const PILL_OFF = 'border-outline bg-white text-text-primary hover:bg-[#f6f7ff]';

/** The queue's filters: everything that waits on the authorizer, its three kinds, and the steps that need nothing from them. */
function StepBar({ queue, step, onStep }: { queue: Queue; step: StepId; onStep: (step: StepId) => void }) {
  const group = (owner: 'you' | 'agent') =>
    STEPS.filter((info) => info.owner === owner).map((info) => {
      const pressed = step === info.id;
      const count = queue.counts[info.id];
      return (
        <button
          key={info.id}
          type="button"
          aria-pressed={pressed}
          onClick={() => onStep(pressed ? 'needs' : info.id)}
          title={pressed ? 'Back to everything that needs your decision' : info.sub}
          className={`${PILL} ${pressed ? PILL_ON : PILL_OFF}`}
        >
          {info.title}
          <span className={`tabular-nums ${pressed ? '' : owner === 'you' && count > 0 ? 'font-medium' : 'text-text-secondary'}`}>{count}</span>
        </button>
      );
    });
  const label = 'px-0.5 text-[11px] font-medium uppercase leading-4 tracking-wide text-text-secondary';
  return (
    <div role="group" aria-label="Show" className="flex shrink-0 flex-wrap items-end gap-x-6 gap-y-2 border-b border-outline bg-white px-4 py-2.5">
      <div className="flex flex-col gap-1">
        <p className={label}>Needs you</p>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" aria-pressed={step === 'needs'} onClick={() => onStep('needs')} className={`${PILL} ${step === 'needs' ? PILL_ON : PILL_OFF}`}>
            All
            <span className="tabular-nums font-medium">{queue.counts.needs}</span>
          </button>
          {group('you')}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <p className={label}>No action needed</p>
        <div className="flex flex-wrap items-center gap-1">{group('agent')}</div>
      </div>
    </div>
  );
}

function Row({ entry, selected, onSelect }: { entry: Entry; selected: boolean; onSelect: (id: string) => void }) {
  const say = useVoice();
  const chip = chipOf(entry);
  const { snapshot } = entry.agentCase;
  const dated = entry.due && entry.urgency && entry.urgency !== 'later';
  return (
    <li>
      <button
        type="button"
        data-tour={`agent-row-${entry.id}`}
        aria-current={selected}
        onClick={() => onSelect(entry.id)}
        className={`relative flex w-full flex-col gap-0.5 px-4 py-2.5 text-left transition-colors ${selected ? 'bg-[#eef1fe]' : 'hover:bg-[#f6f7ff]'}`}
      >
        {selected && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-primary" />}
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium text-text-primary">{snapshot.patientName}</span>
          <AgentChip label={chip.label} tone={chip.tone} />
          <span className="flex-1" />
          {dated ? (
            <span title={entry.due!.headline} className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${URGENCY_TEXT[entry.urgency!]}`}>
              <Clock className="h-3 w-3" strokeWidth={2.25} />
              {dueLabel(entry.due!.due)}
            </span>
          ) : (
            <span className="shrink-0 text-xs text-text-secondary">{formatWhen(entry.agentCase.updatedAt)}</span>
          )}
        </span>
        <span className="truncate text-xs leading-4 text-text-secondary">
          {snapshot.service} · {snapshot.payerName}
        </span>
        <span className="line-clamp-2 text-[13px] leading-5 text-text-primary">{say(dated ? entry.due!.headline : headlineOf(entry))}</span>
      </button>
    </li>
  );
}

function SubHeading({ title, count, note }: { title: string; count: number; note: string }) {
  return (
    <div className="border-t border-outline bg-[#fafbfe] px-4 pb-1.5 pt-3">
      <p className="flex items-baseline gap-1.5 text-xs font-medium uppercase tracking-wide text-text-secondary">
        {title}
        <span className="tabular-nums">{count}</span>
      </p>
      <p className="text-xs leading-4 text-text-secondary">{note}</p>
    </div>
  );
}

function Notice({ alert, onAction }: { alert: Alert; onAction: (action: AlertAction) => void }) {
  const { actions } = useAgent();
  const say = useVoice();
  return (
    <li className="flex flex-col gap-1 px-4 py-2.5">
      <p className="text-[13px] leading-5 text-text-primary">{say(alert.headline)}</p>
      <p className="text-xs leading-4 text-text-secondary">
        {alert.scope} · {formatWhen(alert.at)}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={() => onAction(alert.fix.action)} className={TEXT_BUTTON}>
          {alert.fix.label}
        </button>
        {alert.more && (
          <button type="button" onClick={() => onAction(alert.more!.action)} className="text-[13px] font-medium text-text-secondary hover:text-text-primary hover:underline">
            {alert.more.label}
          </button>
        )}
        {alert.sourceId && (
          <button type="button" onClick={() => actions.openSource(alert.sourceId!)} className="text-[13px] font-medium text-text-secondary hover:text-text-primary hover:underline">
            View source
          </button>
        )}
      </div>
    </li>
  );
}

/** Everything the agent and the authorizer did, newest first. Reference, not a list to work, so it stays out of the way. */
function ActivityDrawer({ queue, onOpen, onClose }: { queue: Queue; onOpen: (recordId: string) => void; onClose: () => void }) {
  const { actions } = useAgent();
  const say = useVoice();
  const feed = useMemo(() => buildFeed(queue.cases).slice(0, 80), [queue.cases]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 flex justify-end bg-black/15" onClick={onClose} role="presentation">
      <aside
        aria-label="Activity log"
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-[440px] max-w-full flex-col border-l border-outline bg-white shadow-[-8px_0_24px_rgba(0,0,0,0.08)]"
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-outline px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-medium leading-5 text-text-primary">Activity log</h2>
            <p className="text-xs leading-4 text-text-secondary">What the agent and you did. Nothing here needs doing.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the activity log"
            className="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <ul className="min-h-0 flex-1 divide-y divide-outline overflow-y-auto px-4">
          {feed.map((item, index) => {
            const day = dayLabel(item.at);
            const first = index === 0 || dayLabel(feed[index - 1].at) !== day;
            const only = item.cases.length === 1 ? item.cases[0] : null;
            return (
              <Fragment key={item.id}>
                {first && <li className="pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-text-secondary">{day}</li>}
                <li className="flex items-start gap-2.5 py-2">
                  <span className="mt-0.5">
                    <Who actor={item.actor} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-5 text-text-primary">
                      {say(item.text)}
                      {item.sourceId && (
                        <button type="button" onClick={() => actions.openSource(item.sourceId!)} className="ml-1.5 font-medium text-primary hover:underline">
                          View source
                        </button>
                      )}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
                      <span className="shrink-0 font-medium text-text-primary">
                        <WhoName actor={item.actor} />
                      </span>
                      <span aria-hidden="true">·</span>
                      {only ? (
                        <button type="button" onClick={() => onOpen(only.recordId)} className="min-w-0 truncate hover:text-primary hover:underline">
                          {only.snapshot.patientName}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate" title={item.cases.map((entry) => entry.snapshot.patientName).join(', ')}>
                          {item.cases.length} requests: {patientList(item.cases)}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{formatWhen(item.at)}</span>
                    </p>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}

/** Shown in place of the dashboard until the agent is set up. */
function Welcome() {
  const { actions } = useAgent();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col items-center justify-center gap-4 px-6 py-10 text-center">
      <Mark size={56} live />
      <h1 className="text-xl font-medium leading-7 text-text-primary">Meet your {AUTH_AGENT_NAME}</h1>
      <p className="text-sm leading-5 text-text-secondary">
        It takes each request from the signed order to the payer's answer: it builds the packet from the chart, submits it once you approve,
        watches for the reply, and records it on the tracker. It stops and asks whenever a decision is yours. Connect your clinic inbox and
        payer portals to turn it on. It takes about a minute.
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

/** The queue: the list on the left in the order to work it, and the request that is open beside it. */
function QueueScreen({
  queue,
  view,
  onViewChange,
  onOpenRequest,
  onAct,
}: {
  queue: Queue;
  view: QueueView;
  onViewChange: (view: QueueView) => void;
  onOpenRequest: (recordId: string) => void;
  onAct: (action: AlertAction) => void;
}) {
  const { level, state } = useAgent();
  const list = entriesFor(queue, view.step);
  const chosen = view.open ? (queue.entries.find((entry) => entry.id === view.open) ?? null) : null;
  // With nothing chosen the first request listed is on screen, so the queue opens on work rather than on a
  // prompt to pick some. The tour chooses its own request, so it starts with none.
  const selected = chosen ?? (state.tutorial.active ? null : (list[0] ?? null));
  const next = nextAfter(queue.needs, selected?.id ?? null);
  const all = view.step === 'needs';
  const info = all ? null : stepInfo(view.step as Exclude<StepId, 'needs'>);
  const select = (id: string) => onViewChange({ ...view, open: id, reveal: undefined });

  // A request opened from somewhere else, such as the dashboard or a notification, may be far down the list.
  const scroller = useRef<HTMLDivElement>(null);
  const noticed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [view.open]);
  useEffect(() => {
    if (view.reveal === 'notices') noticed.current?.scrollIntoView({ block: 'start' });
  }, [view.reveal]);

  return (
    <>
      <StepBar queue={queue} step={view.step} onStep={(step) => onViewChange({ screen: 'queue', step, open: null })} />

      <div className="@container flex min-h-0 flex-1 p-3">
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[10px] border border-outline bg-white shadow-[0px_4px_10px_0px_rgba(0,0,0,0.06)]">
          <div className="flex min-h-0 w-[340px] shrink-0 flex-col border-r border-outline @[1080px]:w-[400px]">
            <div data-tour="agent-card-needs-you" className={`flex shrink-0 items-center gap-3 border-b border-outline px-4 py-2.5 ${all ? 'bg-[#eef1fe]' : 'bg-white'}`}>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[15px] font-medium leading-5 text-text-primary">{info ? info.title : 'Needs your decision'}</h2>
                <p className="truncate text-xs leading-4 text-text-secondary" title={info?.sub}>
                  {info ? info.sub : `${NEEDS_YOU_SUB[level]}, most pressing first`}
                </p>
              </div>
              <span className="text-[22px] leading-7 tabular-nums text-text-primary">{list.length}</span>
            </div>

            <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {list.length === 0 ? (
                <p className="px-4 py-8 text-center text-[13px] leading-5 text-text-secondary">
                  {info ? info.empty : 'Nothing needs you. Drafts and payer answers land here when the agent needs your call.'}
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-outline">
                  {list.map((entry) => (
                    <Row key={entry.id} entry={entry} selected={entry.id === selected?.id} onSelect={select} />
                  ))}
                </ul>
              )}

              {all && queue.atRisk.length > 0 && (
                <>
                  <SubHeading
                    title="Dates at risk"
                    count={queue.atRisk.length}
                    note="Not your move yet, but a visit or a deadline is close. A nudge may help."
                  />
                  <ul className="flex flex-col divide-y divide-outline border-t border-outline">
                    {queue.atRisk.map((entry) => (
                      <Row key={entry.id} entry={entry} selected={entry.id === selected?.id} onSelect={select} />
                    ))}
                  </ul>
                </>
              )}

              {all && queue.notices.length > 0 && (
                <div ref={noticed}>
                  <SubHeading
                    title="Noticed by the agent"
                    count={queue.notices.length}
                    note={`${plural(queue.notices.length, 'pattern')} across requests, each with a way to act on it.`}
                  />
                  <ul className="flex flex-col divide-y divide-outline border-t border-outline">
                    {queue.notices.map((alert) => (
                      <Notice key={alert.id} alert={alert} onAction={onAct} />
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {selected ? (
            <RequestPane
              key={selected.id}
              entry={selected}
              next={next}
              onNext={() => next && onViewChange({ screen: 'queue', step: 'needs', open: next.id })}
              onOpenRequest={onOpenRequest}
              onPin={() => {
                if (view.open !== selected.id) select(selected.id);
              }}
            />
          ) : (
            <div data-tour="agent-case" className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-8 text-center">
              <p className="text-sm font-medium text-text-primary">{list.length > 0 ? 'Choose a request' : 'You are caught up'}</p>
              <p className="max-w-[360px] text-[13px] leading-5 text-text-secondary">
                {list.length > 0
                  ? 'It opens here with what the agent is asking and the evidence for it.'
                  : 'Nothing is waiting on you. Use the filters above to see what the agent and the payers are working on.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default function QueueHome({
  records,
  view,
  onViewChange,
  onOpenRequest,
  onOpenTable,
}: {
  /** Authorizations on the tracker. The agent's requests for these are what the dashboard counts and the queue lists. */
  records: AuthRecord[];
  view: QueueView;
  onViewChange: (view: QueueView) => void;
  /** Opens a request's own page. */
  onOpenRequest: (recordId: string) => void;
  onOpenTable: () => void;
}) {
  const { on, level, levels, actions } = useAgent();
  const say = useVoice();
  const queue = useQueue(records);
  const [logOpen, setLogOpen] = useState(false);
  const dashboard = view.screen === 'dashboard';

  /** Opens a request in the queue, on the view of the queue that lists it. */
  const openInQueue = (id: string) => {
    const entry = queue.entries.find((candidate) => candidate.id === id);
    // What waits on the authorizer, and a date at risk, are both in the queue's first view. Anything else is on its own step.
    const own: StepId = !entry || entry.section === 'needs' || queue.atRisk.includes(entry) ? 'needs' : entry.step;
    const listed = !dashboard && entriesFor(queue, view.step).some((candidate) => candidate.id === id);
    onViewChange({ screen: 'queue', step: listed ? view.step : own, open: id });
  };
  const act = (action: AlertAction) => {
    if (action.kind === 'record') openInQueue(action.recordId);
    else if (action.kind === 'setup') actions.openSetup(action.step, action.agent);
    else onViewChange({ screen: 'queue', step: stepForStages(action.stages), open: null });
  };

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-[#fafbfe]">
      <header className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-outline bg-white px-4 py-2.5">
        <AgentViewSwitch
          view={dashboard ? 'agents' : 'second'}
          home={DASHBOARD_TAB}
          second={{ ...QUEUE_TAB, onSelect: () => onViewChange({ ...view, screen: 'queue', reveal: undefined }) }}
          onChange={(nextView) => (nextView === 'table' ? onOpenTable() : onViewChange({ ...view, screen: 'dashboard', reveal: undefined }))}
        />
        <span className="flex-1" />
        {on && (
          <>
            <button type="button" onClick={() => setLogOpen(true)} className={`${TEXT_BUTTON} inline-flex items-center gap-1`}>
              <History className="h-3.5 w-3.5" strokeWidth={2} />
              Activity log
            </button>
            <button
              type="button"
              onClick={() => {
                // The tour starts on the dashboard, which is where its first request is always in view.
                onViewChange(INITIAL_QUEUE_VIEW);
                actions.startTutorial();
              }}
              className={TEXT_BUTTON}
            >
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

      {!on ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Welcome />
        </div>
      ) : (
        <>
          {queue.connections.length > 0 && (
            <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1.5 border-b border-[#f3c5c2] bg-[#fde8e7] px-4 py-2 text-[13px] leading-5 text-[#5c1512]">
              {queue.connections.map((alert) => (
                <div key={alert.id} className="flex min-w-[360px] flex-1 items-center gap-2.5">
                  <CircleAlert className="h-4 w-4 shrink-0 text-[#b3261e]" strokeWidth={2} />
                  <p className="min-w-0 flex-1 font-medium">{say(alert.headline)}</p>
                  <button
                    type="button"
                    onClick={() => act(alert.fix.action)}
                    className="inline-flex h-7 shrink-0 items-center rounded-full border border-[#b3261e]/40 bg-white px-3 text-[13px] font-medium text-[#b3261e] transition-colors hover:bg-[#fff5f4]"
                  >
                    {alert.fix.label}
                  </button>
                </div>
              ))}
            </div>
          )}

          {dashboard ? (
            <Overview
              queue={queue}
              onOpen={openInQueue}
              onStep={(step) => onViewChange({ screen: 'queue', step, open: null })}
              onNotices={() => onViewChange({ screen: 'queue', step: 'needs', open: null, reveal: 'notices' })}
            />
          ) : (
            <QueueScreen queue={queue} view={view} onViewChange={onViewChange} onOpenRequest={onOpenRequest} onAct={act} />
          )}

          {logOpen && (
            <ActivityDrawer
              queue={queue}
              onOpen={(recordId) => {
                openInQueue(recordId);
                setLogOpen(false);
              }}
              onClose={() => setLogOpen(false)}
            />
          )}
        </>
      )}
    </div>
  );
}
